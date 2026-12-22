import { effect, inject, Injectable, signal } from '@angular/core';
import type { PaginatedListOfInputProductResponse, PaginatedListOfUnitResponse } from '@api/models';
import { Api } from '@api/api';
import { inputProductsGetById } from '@api/fn/input-products/input-products-get-by-id';
import { inputProductsGetPaged } from '@api/fn/input-products/input-products-get-paged';
import { unitsGetPaged } from '@api/fn/units/units-get-paged';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { AuthService } from '@core/auth/auth.service';
import { LOOKUP_PAGE_SIZE } from '../constants/inventory-item.constants';

/** Caches active inventory lookups for one session. */
@Injectable({ providedIn: 'root' })
export class InventoryLookupService {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private activeEpoch = this.auth.sessionEpoch();
  private generation = 0;
  private loaded = false;
  private pending: Promise<void> | null = null;

  private readonly _units = signal<UnitDto[]>([]);
  private readonly _products = signal<InputProductDto[]>([]);
  private readonly _loading = signal(false);
  private readonly _loadFailed = signal(false);

  readonly units = this._units.asReadonly();
  readonly products = this._products.asReadonly();
  // Only complete lists are published. Preserve the existing read-only lookup contract.
  readonly unitsTruncated = signal(false).asReadonly();
  readonly productsTruncated = signal(false).asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadFailed = this._loadFailed.asReadonly();

  constructor() {
    effect(() => this.synchronizeSession());
  }

  /**
   * Reads current unit links for a receipt without downloading the whole catalog.
   * @param id - Product linked to the inventory item.
   * @returns {Promise<InputProductDto>} The requested product in the current session.
   */
  async receiptProduct(id: string): Promise<InputProductDto> {
    const epoch = this.synchronizeSession();
    const product = await this.api.invoke(inputProductsGetById, { id });
    if (epoch !== this.auth.sessionEpoch() || product.id !== id)
      throw new Error('Stale inventory product');
    return product;
  }

  /** Clears cached lookups and invalidates pending results. */
  private reset(): void {
    this.generation++;
    this.loaded = false;
    this.pending = null;
    this._units.set([]);
    this._products.set([]);
    this._loading.set(false);
    this._loadFailed.set(false);
  }

  /**
   * Invalidates cached data synchronously when the session changes.
   * @returns {number} Current session epoch.
   */
  private synchronizeSession(): number {
    const epoch = this.auth.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.reset();
    }
    return epoch;
  }

  /**
   * Shares one active request pair and reuses successfully loaded lookups.
   * @returns {Promise<void>} Completes after both lists settle or cached data is available.
   */
  ensureLoaded(): Promise<void> {
    const epoch = this.synchronizeSession();
    if (this.pending) return this.pending;
    if (this.loaded) return Promise.resolve();
    const generation = ++this.generation;
    this._loading.set(true);
    this._loadFailed.set(false);
    this.pending = this.load(epoch, generation);
    return this.pending;
  }

  /**
   * Replaces both lookup caches with fresh active records.
   * @returns {Promise<void>} Completes after the replacement lookup request pair settles.
   */
  reload(): Promise<void> {
    this.synchronizeSession();
    this.reset();
    return this.ensureLoaded();
  }

  /**
   * Collects a complete active list while its session and request generation still own the load.
   * @param fetchPage - Generated request for one page.
   * @param epoch - Starting session.
   * @param generation - Starting lookup generation.
   * @returns {Promise<T[]>} Complete pages in server order.
   */
  private async allPages<
    T extends PaginatedListOfUnitResponse | PaginatedListOfInputProductResponse,
  >(fetchPage: (page: number) => Promise<T>, epoch: number, generation: number): Promise<T[]> {
    const pages: T[] = [];
    const ids = new Set<string>();
    for (let page = 1; ; page++) {
      const result = await fetchPage(page);
      const { items, metadata } = result;
      if (
        epoch !== this.auth.sessionEpoch() ||
        generation !== this.generation ||
        this._loadFailed()
      )
        return [];
      if (metadata.pageNumber !== page) throw new Error('Unexpected lookup page');
      pages.push(result);
      for (const item of items) {
        if (ids.has(item.id)) throw new Error('Duplicate inventory lookup record');
        ids.add(item.id);
      }
      if (page >= metadata.totalPages) {
        if (ids.size !== metadata.totalCount) throw new Error('Incomplete inventory lookup');
        return pages;
      }
      if (!items.length) throw new Error('Empty intermediate lookup page');
    }
  }

  /**
   * Fetches both lists in parallel and applies only current-session results.
   * @param epoch - Session epoch captured before dispatch.
   * @param generation - Lookup generation captured before dispatch.
   * @returns {Promise<void>} Completes after responses are applied or discarded.
   */
  private async load(epoch: number, generation: number): Promise<void> {
    try {
      const [units, products] = await Promise.all([
        this.allPages(
          (page) =>
            this.api.invoke(unitsGetPaged, {
              PageNumber: page,
              PageSize: LOOKUP_PAGE_SIZE,
              Status: 'Active',
            }),
          epoch,
          generation,
        ),
        this.allPages(
          (page) =>
            this.api.invoke(inputProductsGetPaged, {
              PageNumber: page,
              PageSize: LOOKUP_PAGE_SIZE,
              Status: 'Active',
            }),
          epoch,
          generation,
        ),
      ]);
      if (epoch !== this.auth.sessionEpoch() || generation !== this.generation) return;
      this._units.set(
        units.flatMap((page) => page.items).filter((unit) => unit.status === 'Active'),
      );
      this._products.set(
        products.flatMap((page) => page.items).filter((product) => product.status === 'Active'),
      );
      this.loaded = true;
    } catch {
      if (epoch !== this.auth.sessionEpoch() || generation !== this.generation) return;
      this._loadFailed.set(true);
    } finally {
      if (epoch === this.auth.sessionEpoch() && generation === this.generation) {
        this.pending = null;
        this._loading.set(false);
      }
    }
  }
}
