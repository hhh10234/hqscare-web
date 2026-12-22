import { HttpContext } from '@angular/common/http';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { inputProductsCreate } from '@api/fn/input-products/input-products-create';
import { inputProductsDelete } from '@api/fn/input-products/input-products-delete';
import { inputProductsGetById } from '@api/fn/input-products/input-products-get-by-id';
import { inputProductsGetCategories } from '@api/fn/input-products/input-products-get-categories';
import { inputProductsGetPaged } from '@api/fn/input-products/input-products-get-paged';
import { inputProductsUpdate } from '@api/fn/input-products/input-products-update';
import { inputProductsUpdateStatus } from '@api/fn/input-products/input-products-update-status';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { AuthService } from '@core/auth/auth.service';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { INPUT_PRODUCT_DEFAULT_FILTER } from '../constants/input-product.constants';
import {
  InputProductFilter,
  InputProductFormValue,
  InputProductResult,
  ParsedInputProductError,
} from '../models/input-product.model';
import { parseInputProductError } from '../utils/input-product-error.util';
import {
  buildInputProductsQuery,
  toCreateInputProductCommand,
  toUpdateInputProductRequest,
} from '../utils/input-product-form.util';

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/** Maintains the shared input product catalogue within the current session. */
@Injectable({ providedIn: 'root' })
export class InputProductService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private activeEpoch = this.authService.sessionEpoch();
  private listToken = 0;
  private categoriesToken = 0;
  private detailToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<InputProductDto[]>([]);
  private readonly _categories = signal<readonly string[]>([]);
  private readonly _categoriesLoading = signal(false);
  private readonly _categoriesFailed = signal(false);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filter = signal<InputProductFilter>({ ...INPUT_PRODUCT_DEFAULT_FILTER });
  private readonly _loading = signal(false);
  private readonly _loadError = signal<ParsedInputProductError | null>(null);
  private readonly _selected = signal<InputProductDto | null>(null);
  private readonly _saving = signal(false);

  readonly items = this._items.asReadonly();
  readonly categories = this._categories.asReadonly();
  readonly categoriesLoading = this._categoriesLoading.asReadonly();
  readonly categoriesFailed = this._categoriesFailed.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly selected = this._selected.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly canManage = computed(
    () => this.authService.currentRole() === 'CooperativeRepresentative',
  );

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Clears catalogue state and invalidates outstanding work when the session changes.
   * @returns {number} Current session epoch after synchronization.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.listToken++;
      this.categoriesToken++;
      this.detailToken++;
      this.pendingMutations = 0;
      this._items.set([]);
      this._categories.set([]);
      this._categoriesLoading.set(false);
      this._categoriesFailed.set(false);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._filter.set({ ...INPUT_PRODUCT_DEFAULT_FILTER });
      this._loading.set(false);
      this._loadError.set(null);
      this._selected.set(null);
      this._saving.set(false);
    }
    return epoch;
  }

  /**
   * Loads all categories independently of pagination, retaining the last successful list on failure.
   * @returns {Promise<void>} Settles after applying or discarding the latest request outcome.
   */
  async loadCategories(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.categoriesToken;
    this._categoriesLoading.set(true);
    this._categoriesFailed.set(false);
    try {
      const categories = await this.api.invoke(inputProductsGetCategories);
      if (token !== this.categoriesToken || epoch !== this.authService.sessionEpoch()) return;
      this._categories.set(categories);
    } catch {
      if (token !== this.categoriesToken || epoch !== this.authService.sessionEpoch()) return;
      this._categoriesFailed.set(true);
    } finally {
      if (token === this.categoriesToken && epoch === this.authService.sessionEpoch()) {
        this._categoriesLoading.set(false);
      }
    }
  }

  /**
   * Loads the latest requested page while ignoring older requests and sessions.
   * @returns {Promise<void>} Settles after the response has been applied or discarded.
   */
  async load(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.listToken;
    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;
    try {
      const response = await this.api.invoke(
        inputProductsGetPaged,
        buildInputProductsQuery(this._filter(), this._pageIndex(), this._pageSize()),
      );
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      this._items.set(response.items);
      this._totalCount.set(response.metadata.totalCount);
      // A status change under a status filter can empty the current page; move back to the last page with items.
      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      const parsed = parseInputProductError(err);
      if (parsed.kind !== 'discarded') this._loadError.set(parsed);
    } finally {
      if (token === this.listToken && epoch === this.authService.sessionEpoch()) {
        this._loading.set(false);
      }
    }
    if (reloadLastPage) await this.load();
  }

  /**
   * Applies new filters and returns to the first page.
   * @param filter - Requested catalogue filters.
   * @param page - Validated pagination restored with the filters, when provided.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setFilter(filter: InputProductFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filter.set({ ...filter });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    return this.load();
  }

  /**
   * Applies pagination while retaining the current size for unsupported values.
   * @param event - Zero-based shared pagination event.
   * @returns {Promise<void>} Completes after reloading the requested page.
   */
  setPage(event: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._pageIndex.set(event.pageIndex);
    if (isPageSize(event.pageSize)) this._pageSize.set(event.pageSize);
    return this.load();
  }

  /**
   * Retrieves independent product detail for the active session.
   * @param id - Product identifier.
   * @returns {Promise<InputProductResult<InputProductDto>>} Product detail or a parsed failure.
   */
  async getById(id: string): Promise<InputProductResult<InputProductDto>> {
    const epoch = this.synchronizeSession();
    const token = ++this.detailToken;
    try {
      const value = await this.api.invoke(inputProductsGetById, { id });
      if (epoch !== this.authService.sessionEpoch() || token !== this.detailToken) {
        return { ok: false, error: parseInputProductError({ name: 'SessionDiscardedError' }) };
      }
      this._selected.set(value);
      return { ok: true, value };
    } catch (err: unknown) {
      return {
        ok: false,
        error: parseInputProductError(
          epoch !== this.authService.sessionEpoch() || token !== this.detailToken
            ? { name: 'SessionDiscardedError' }
            : err,
        ),
      };
    }
  }

  /**
   * Creates a product and refreshes the catalogue.
   * @param value - New product form values.
   * @returns {Promise<InputProductResult<string>>} Created identifier or a parsed failure.
   */
  create(value: InputProductFormValue): Promise<InputProductResult<string>> {
    return this.mutate('create', async () => {
      const response = await this.api.invoke(
        inputProductsCreate,
        { body: toCreateInputProductCommand(value) },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      );
      return response.id;
    });
  }

  /**
   * Saves an edit using the version originally read by the form.
   * @param id - Product identifier.
   * @param value - Edited form values.
   * @param rowVersion - Original concurrency version.
   * @returns {Promise<InputProductResult<void>>} Save outcome.
   */
  update(
    id: string,
    value: InputProductFormValue,
    rowVersion: string,
  ): Promise<InputProductResult<void>> {
    return this.mutate('update', async () => {
      await this.api.invoke(
        inputProductsUpdate,
        { id, body: toUpdateInputProductRequest(value, rowVersion) },
        new HttpContext().set(FEATURE_FORM_ERRORS, true),
      );
    });
  }

  /**
   * Retires or reactivates a product with concurrency protection.
   * @param id - Product identifier.
   * @param isActive - Desired active status.
   * @param rowVersion - Original concurrency version.
   * @returns {Promise<InputProductResult<void>>} Status change outcome.
   */
  setStatus(id: string, isActive: boolean, rowVersion: string): Promise<InputProductResult<void>> {
    return this.mutate('status', async () => {
      await this.api.invoke(inputProductsUpdateStatus, { id, body: { isActive, rowVersion } });
    });
  }

  /**
   * Removes a product and steps back when its page becomes empty.
   * @param id - Product identifier.
   * @param rowVersion - Original concurrency version.
   * @returns {Promise<InputProductResult<void>>} Removal outcome.
   */
  remove(id: string, rowVersion: string): Promise<InputProductResult<void>> {
    return this.mutate(
      'remove',
      async () => {
        await this.api.invoke(inputProductsDelete, { id, rowVersion });
      },
      () => {
        if (this._items().length === 1 && this._pageIndex() > 0) {
          this._pageIndex.update((index) => index - 1);
        }
        if (this._selected()?.id === id) this._selected.set(null);
      },
    );
  }

  /**
   * Coordinates mutation outcomes and saving state without leaking across sessions.
   * @param kind - Mutation type determining whether the category list can change.
   * @param operation - Generated API invocation returning the mutation value.
   * @param onSuccess - Optional local reconciliation before refreshing the list.
   * @returns {Promise<InputProductResult<T>>} Successful value or sanitized failure.
   */
  private async mutate<T>(
    kind: 'create' | 'update' | 'remove' | 'status',
    operation: () => Promise<T>,
    onSuccess?: () => void,
  ): Promise<InputProductResult<T>> {
    const epoch = this.synchronizeSession();
    this.pendingMutations++;
    this._saving.set(true);
    try {
      const value = await operation();
      if (epoch !== this.authService.sessionEpoch()) {
        return { ok: false, error: parseInputProductError({ name: 'SessionDiscardedError' }) };
      }
      onSuccess?.();
      if (kind !== 'status') void this.loadCategories();
      await this.load();
      if (epoch !== this.authService.sessionEpoch()) {
        return { ok: false, error: parseInputProductError({ name: 'SessionDiscardedError' }) };
      }
      return { ok: true, value };
    } catch (err: unknown) {
      return {
        ok: false,
        ownsScope: () => this.authService.sessionEpoch() === epoch,
        ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
        error: parseInputProductError(
          epoch !== this.authService.sessionEpoch() ? { name: 'SessionDiscardedError' } : err,
        ),
      };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }
}
