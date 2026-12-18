import { effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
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
  private readonly _unitsTruncated = signal(false);
  private readonly _productsTruncated = signal(false);
  private readonly _loading = signal(false);
  private readonly _loadFailed = signal(false);

  readonly units = this._units.asReadonly();
  readonly products = this._products.asReadonly();
  readonly unitsTruncated = this._unitsTruncated.asReadonly();
  readonly productsTruncated = this._productsTruncated.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadFailed = this._loadFailed.asReadonly();

  constructor() {
    effect(() => this.synchronizeSession());
  }

  /** Clears cached lookups and invalidates pending results. */
  private reset(): void {
    this.generation++;
    this.loaded = false;
    this.pending = null;
    this._units.set([]);
    this._products.set([]);
    this._unitsTruncated.set(false);
    this._productsTruncated.set(false);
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
   * Fetches both lists in parallel and applies only current-session results.
   * @param epoch - Session epoch captured before dispatch.
   * @param generation - Lookup generation captured before dispatch.
   * @returns {Promise<void>} Completes after responses are applied or discarded.
   */
  private async load(epoch: number, generation: number): Promise<void> {
    try {
      const [units, products] = await Promise.all([
        this.api.invoke(unitsGetPaged, {
          PageNumber: 1,
          PageSize: LOOKUP_PAGE_SIZE,
          Status: 'Active',
        }),
        this.api.invoke(inputProductsGetPaged, {
          PageNumber: 1,
          PageSize: LOOKUP_PAGE_SIZE,
          Status: 'Active',
        }),
      ]);
      if (epoch !== this.auth.sessionEpoch() || generation !== this.generation) return;
      this._units.set(units.items);
      this._products.set(products.items);
      this._unitsTruncated.set(units.metadata.totalCount > units.items.length);
      this._productsTruncated.set(products.metadata.totalCount > products.items.length);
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
