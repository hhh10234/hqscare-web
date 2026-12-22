import type { RecordMaterialStockReceiptRequest } from '@api/models';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { OrchardListState } from '@core/orchard-context/utils/orchard-list-query.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { inventoryItemsCreateItem } from '@api/fn/inventory-items/inventory-items-create-item';
import { inventoryItemsGetItem } from '@api/fn/inventory-items/inventory-items-get-item';
import { inventoryItemsGetItems } from '@api/fn/inventory-items/inventory-items-get-items';
import { inventoryItemsRecordMaterialReceipt } from '@api/fn/inventory-items/inventory-items-record-material-receipt';
import { inventoryItemsRecordStockAdjustment } from '@api/fn/inventory-items/inventory-items-record-stock-adjustment';
import { inventoryItemsRecordToolPurchase } from '@api/fn/inventory-items/inventory-items-record-tool-purchase';
import { inventoryItemsRecordToolStatusChange } from '@api/fn/inventory-items/inventory-items-record-tool-status-change';
import { inventoryItemsUpdateItem } from '@api/fn/inventory-items/inventory-items-update-item';
import { inventoryItemsUpdateItemStatus } from '@api/fn/inventory-items/inventory-items-update-item-status';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { INVENTORY_ITEM_DEFAULT_FILTER } from '../constants/inventory-item.constants';
import {
  InventoryItemFilter,
  InventoryItemFormValue,
  InventoryItemResult,
  InventoryOrchardState,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import {
  MaterialReceiptFormValue,
  StockAdjustmentFormValue,
  StockMovementResult,
  ToolPurchaseFormValue,
  ToolStatusChangeFormValue,
} from '@core/inventory/models/stock-movement.model';
import {
  InventoryItemUnitSelection,
  parseInventoryItemError,
} from '../utils/inventory-item-error.util';
import {
  buildInventoryItemsQuery,
  toCreateInventoryItemRequest,
  toUpdateInventoryItemRequest,
} from '../utils/inventory-item-form.util';
import { parseStockMovementError } from '../utils/stock-movement-error.util';
import {
  toMaterialReceiptRequest,
  toStockAdjustmentRequest,
  toToolPurchaseRequest,
  toToolStatusChangeRequest,
} from '@core/inventory/utils/stock-movement-form.util';

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/** Maintains orchard inventory within the current session. */
@Injectable({ providedIn: 'root' })
export class InventoryItemService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private contextToken = 0;
  private activeEpoch = this.authService.sessionEpoch();
  private listToken = 0;
  private detailToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<InventoryItemDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filter = signal<InventoryItemFilter>({ ...INVENTORY_ITEM_DEFAULT_FILTER });
  private readonly _loading = signal(false);
  private readonly _loadError = signal<ParsedInventoryItemError | null>(null);
  private readonly _selected = signal<InventoryItemDto | null>(null);
  private readonly _saving = signal(false);

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly selected = this._selected.asReadonly();
  readonly saving = this._saving.asReadonly();
  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Clears inventory state and invalidates outstanding work when the session changes.
   * @returns {number} Current session epoch after synchronization.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.listToken++;
      this.detailToken++;
      this.contextToken++;
      this._orchardState.set('idle');
      this.pendingMutations = 0;
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._filter.set({ ...INVENTORY_ITEM_DEFAULT_FILTER });
      this._loading.set(false);
      this._loadError.set(null);
      this._selected.set(null);
      this._saving.set(false);
    }
    return epoch;
  }

  /**
   * Initializes the owner context before loading its first inventory page.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context initialization and the first page settle.
   */
  init(state?: OrchardListState<InventoryItemFilter>): Promise<void> {
    return this.initializeContext(false, state);
  }

  /**
   * Retries the owner context and resets the inventory filters when ready.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after the retry and first page settle.
   */
  retryContext(state?: OrchardListState<InventoryItemFilter>): Promise<void> {
    return this.initializeContext(true, state);
  }

  /**
   * Coordinates context initialization with session and request guards.
   * @param retry - Whether to invalidate the cached context before initialization.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context and inventory work settle.
   */
  private async initializeContext(
    retry: boolean,
    state?: OrchardListState<InventoryItemFilter>,
  ): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    this.applyFilter(state?.filter ?? INVENTORY_ITEM_DEFAULT_FILTER, state?.page);
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) return;
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return;
    }
    this._orchardState.set('ready');
    await this.load();
  }

  /**
   * Loads the latest requested page while ignoring older requests and sessions.
   * @returns {Promise<void>} Settles after the response has been applied or discarded.
   */
  async load(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.listToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;
    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;
    try {
      const response = await this.api.invoke(
        inventoryItemsGetItems,
        buildInventoryItemsQuery(orchardId, this._filter(), this._pageIndex(), this._pageSize()),
      );
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      this._orchardState.set('ready');
      this._items.set(response.items);
      this._totalCount.set(response.metadata.totalCount);
      // A retire/filter change can empty the current page; move back to the last page that still has items.
      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      const parsed = parseInventoryItemError(err);
      if (parsed.kind !== 'discarded') {
        this._loadError.set(parsed);
        if (parsed.kind === 'orchardNotFound') this._orchardState.set('orchardNotFound');
      }
    } finally {
      if (token === this.listToken && epoch === this.authService.sessionEpoch()) {
        this._loading.set(false);
      }
    }
    if (reloadLastPage) await this.load();
  }

  /**
   * Applies new filters and returns to the first page.
   * @param filter - Requested inventory filters.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setFilter(filter: InventoryItemFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this.applyFilter(filter, page);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Applies filter and pagination state before starting the next request.
   * @param filter - Requested filters.
   * @param page - Optional pagination restored together with the filters.
   */
  private applyFilter(filter: InventoryItemFilter, page?: PageChangeEvent): void {
    this._filter.set({ ...filter });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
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
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Retrieves independent item detail for the active session.
   * @param itemId - Inventory item identifier.
   * @returns {Promise<InventoryItemResult<InventoryItemDto>>} Item detail or a parsed failure.
   */
  async getById(itemId: string): Promise<InventoryItemResult<InventoryItemDto>> {
    const epoch = this.synchronizeSession();
    const token = ++this.detailToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return { ok: false, error: this.parseError({ name: 'SessionDiscardedError' }) };
    try {
      const value = await this.api.invoke(inventoryItemsGetItem, { orchardId, itemId });
      if (epoch !== this.authService.sessionEpoch() || token !== this.detailToken) {
        return { ok: false, error: this.parseError({ name: 'SessionDiscardedError' }) };
      }
      this._selected.set(value);
      return { ok: true, value };
    } catch (err: unknown) {
      return {
        ok: false,
        error: this.parseError(
          epoch !== this.authService.sessionEpoch() || token !== this.detailToken
            ? { name: 'SessionDiscardedError' }
            : err,
        ),
      };
    }
  }

  /**
   * Creates an item and refreshes the inventory.
   * @param value - New item form values.
   * @returns {Promise<InventoryItemResult<string>>} Created identifier or a parsed failure.
   */
  create(value: InventoryItemFormValue): Promise<InventoryItemResult<string>> {
    const body = toCreateInventoryItemRequest(value);
    return this.mutate(async (orchardId) => {
      const response = await this.api.invoke(inventoryItemsCreateItem, { orchardId, body });
      return response.id;
    }, body);
  }

  /**
   * Saves an edit using the version originally read by the form.
   * @param itemId - Inventory item identifier.
   * @param value - Edited form values.
   * @param itemType - Immutable type read from the item.
   * @param rowVersion - Original concurrency version.
   * @returns {Promise<InventoryItemResult<void>>} Save outcome.
   */
  update(
    itemId: string,
    value: InventoryItemFormValue,
    itemType: InventoryItemType,
    rowVersion: string,
  ): Promise<InventoryItemResult<void>> {
    const body = toUpdateInventoryItemRequest(value, itemType, rowVersion);
    return this.mutate(async (orchardId) => {
      await this.api.invoke(inventoryItemsUpdateItem, { orchardId, itemId, body });
    }, body);
  }

  /**
   * Retires or reactivates an item with concurrency protection.
   * @param itemId - Inventory item identifier.
   * @param isActive - Desired active status.
   * @param rowVersion - Original concurrency version.
   * @returns {Promise<InventoryItemResult<void>>} Status change outcome.
   */
  setStatus(
    itemId: string,
    isActive: boolean,
    rowVersion: string,
  ): Promise<InventoryItemResult<void>> {
    return this.mutate(async (orchardId) => {
      await this.api.invoke(inventoryItemsUpdateItemStatus, {
        orchardId,
        itemId,
        body: { isActive, rowVersion },
      });
    });
  }

  /**
   * Records a consumable material stock receipt and reloads the inventory.
   * @param itemId - Target inventory item identifier.
   * @param value - Validated material receipt form values.
   * @param rowVersion - Concurrency token for the target item.
   * @param purchase - Explicit package and factor for this receipt only.
   * @returns {Promise<StockMovementResult<void>>} Completion status or classified movement failure.
   */
  recordMaterialReceipt(
    itemId: string,
    value: MaterialReceiptFormValue,
    rowVersion: string,
    purchase?: Pick<RecordMaterialStockReceiptRequest, 'packageUnitId' | 'quantityPerPackage'>,
  ): Promise<StockMovementResult<void>> {
    return this.runMutation(async (orchardId) => {
      await this.api.invoke(inventoryItemsRecordMaterialReceipt, {
        orchardId,
        itemId,
        body: { ...toMaterialReceiptRequest(value, rowVersion), ...purchase },
      });
    }, parseStockMovementError);
  }

  /**
   * Records a reusable tool purchase and reloads the inventory.
   * @param itemId - Target inventory item identifier.
   * @param value - Validated tool purchase form values.
   * @param rowVersion - Concurrency token for the target item.
   * @returns {Promise<StockMovementResult<void>>} Completion status or classified movement failure.
   */
  recordToolPurchase(
    itemId: string,
    value: ToolPurchaseFormValue,
    rowVersion: string,
  ): Promise<StockMovementResult<void>> {
    return this.runMutation(async (orchardId) => {
      await this.api.invoke(inventoryItemsRecordToolPurchase, {
        orchardId,
        itemId,
        body: toToolPurchaseRequest(value, rowVersion),
      });
    }, parseStockMovementError);
  }

  /**
   * Records a consumable material stock adjustment and reloads the inventory.
   * @param itemId - Target inventory item identifier.
   * @param value - Validated stock adjustment form values.
   * @param rowVersion - Concurrency token for the target item.
   * @returns {Promise<StockMovementResult<void>>} Completion status or classified movement failure.
   */
  recordStockAdjustment(
    itemId: string,
    value: StockAdjustmentFormValue,
    rowVersion: string,
  ): Promise<StockMovementResult<void>> {
    return this.runMutation(async (orchardId) => {
      await this.api.invoke(inventoryItemsRecordStockAdjustment, {
        orchardId,
        itemId,
        body: toStockAdjustmentRequest(value, rowVersion),
      });
    }, parseStockMovementError);
  }

  /**
   * Records a reusable tool status transition and reloads the inventory.
   * @param itemId - Target inventory item identifier.
   * @param value - Validated tool status change form values.
   * @param rowVersion - Concurrency token for the target item.
   * @returns {Promise<StockMovementResult<void>>} Completion status or classified movement failure.
   */
  recordToolStatusChange(
    itemId: string,
    value: ToolStatusChangeFormValue,
    rowVersion: string,
  ): Promise<StockMovementResult<void>> {
    return this.runMutation(async (orchardId) => {
      await this.api.invoke(inventoryItemsRecordToolStatusChange, {
        orchardId,
        itemId,
        body: toToolStatusChangeRequest(value, rowVersion),
      });
    }, parseStockMovementError);
  }

  /**
   * Coordinates mutation outcomes and saving state without leaking across sessions.
   * @param operation - Operation returning the mutation value given an active orchard id.
   * @param parse - Error parser converting unknown failures into domain-specific error structures.
   * @returns {Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E; readonly globallyHandled?: boolean; readonly ownsScope?: () => boolean }>} Outcome with value or parsed failure.
   */
  private async runMutation<T, E extends { readonly kind: string }>(
    operation: (orchardId: string) => Promise<T>,
    parse: (err: unknown) => E,
  ): Promise<
    | { readonly ok: true; readonly value: T }
    | {
        readonly ok: false;
        readonly error: E;
        readonly globallyHandled?: boolean;
        readonly ownsScope?: () => boolean;
      }
  > {
    const epoch = this.synchronizeSession();
    const orchardId = this.context.orchardId();
    if (!orchardId) {
      return {
        ok: false,
        error: this.withOrchardState(parse({ name: 'SessionDiscardedError' })),
      };
    }
    this.pendingMutations++;
    this._saving.set(true);
    try {
      const value = await operation(orchardId);
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: this.withOrchardState(parse({ name: 'SessionDiscardedError' })),
        };
      }
      await this.load();
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: this.withOrchardState(parse({ name: 'SessionDiscardedError' })),
        };
      }
      return { ok: true, value };
    } catch (err: unknown) {
      return {
        ok: false,
        ownsScope: () =>
          this.authService.sessionEpoch() === epoch && this.context.orchardId() === orchardId,
        ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
        error: this.withOrchardState(
          parse(
            epoch !== this.authService.sessionEpoch() ? { name: 'SessionDiscardedError' } : err,
          ),
        ),
      };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }

  /**
   * Coordinates mutation outcomes and saving state without leaking across sessions.
   * @param operation - Generated API invocation returning the mutation value.
   * @param units - Unit identifiers sent with the create or update request, if applicable.
   * @returns {Promise<InventoryItemResult<T>>} Successful value or sanitized failure.
   */
  private mutate<T>(
    operation: (orchardId: string) => Promise<T>,
    units?: InventoryItemUnitSelection,
  ): Promise<InventoryItemResult<T>> {
    return this.runMutation(operation, (err) => parseInventoryItemError(err, units));
  }

  /**
   * Tracks missing orchard state when an error indicates the orchard was not found.
   * @param parsed - Structured error payload with a kind discriminator.
   * @returns {E} The unchanged error payload.
   */
  private withOrchardState<E extends { readonly kind: string }>(parsed: E): E {
    if (parsed.kind === 'orchardNotFound') this._orchardState.set('orchardNotFound');
    return parsed;
  }

  /**
   * Records a missing orchard for current detail or write failures.
   * @param err - Current request failure or discarded-session marker.
   * @returns {ParsedInventoryItemError} Safe contextual error.
   */
  private parseError(err: unknown): ParsedInventoryItemError {
    return this.withOrchardState(parseInventoryItemError(err));
  }
}
