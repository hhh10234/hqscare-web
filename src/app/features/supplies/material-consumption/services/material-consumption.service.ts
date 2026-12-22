import { OrchardListState } from '@core/orchard-context/utils/orchard-list-query.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import {
  cropSeasonsGetPaged,
  CropSeasonsGetPaged$Params,
} from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { inventoryItemsGetItems } from '@api/fn/inventory-items/inventory-items-get-items';
import { materialConsumptionGet } from '@api/fn/material-consumption/material-consumption-get';
import { MaterialConsumptionReportResponse as MaterialConsumptionReportDto } from '@api/models/material-consumption-report-response';
import { AuthService } from '@core/auth/auth.service';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { MATERIAL_CONSUMPTION_DEFAULT_FILTER } from '../constants/material-consumption.constants';
import { EXPENSE_LOOKUP_PAGE_SIZE } from '@core/operational-expenses/constants/operational-expense.constants';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  ConsumableItemOption,
  MaterialConsumptionFilter,
  MaterialConsumptionFilterKey,
  ParsedMaterialConsumptionError,
  SeasonFilterOption,
} from '../models/material-consumption.model';
import { parseMaterialConsumptionError } from '../utils/material-consumption-error.util';
import {
  buildMaterialConsumptionQuery,
  toItemOptions,
  toSeasonFilterOptions,
  validateMaterialConsumptionRange,
} from '../utils/material-consumption.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/** Loading state of one filter dropdown source. */
export interface MaterialLookupState<T> {
  readonly options: readonly T[];
  readonly loading: boolean;
  readonly failed: boolean;
  readonly truncated: boolean;
  readonly loaded: boolean;
}

/** Filter cleared after the backend rejected or no longer found its target. */
export interface MaterialFilterTargetError {
  readonly target: MaterialConsumptionFilterKey;
  readonly message: string | null;
}

/**
 * Creates an empty, not-yet-loaded dropdown source state.
 * @returns {MaterialLookupState<T>} Empty lookup state.
 */
function emptyLookup<T>(): MaterialLookupState<T> {
  return { options: [], loading: false, failed: false, truncated: false, loaded: false };
}

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/**
 * Returns a copy of the filter with one entity filter cleared.
 * @param filter - Current report filter.
 * @param target - Filter key to clear.
 * @returns {MaterialConsumptionFilter} Filter without the rejected target.
 */
function clearFilterTarget(
  filter: MaterialConsumptionFilter,
  target: MaterialConsumptionFilterKey,
): MaterialConsumptionFilter {
  switch (target) {
    case 'zoneId':
      return { ...filter, zoneId: null };
    case 'cropSeasonId':
      return { ...filter, cropSeasonId: null };
    case 'inventoryItemId':
      return { ...filter, inventoryItemId: null };
  }
}

/** Loads the material consumption report (UC-077) and its filter sources within the current session. */
@Injectable({ providedIn: 'root' })
export class MaterialConsumptionService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private contextToken = 0;
  private listToken = 0;
  private seasonsToken = 0;
  private itemsToken = 0;
  private activeEpoch = this.authService.sessionEpoch();

  private readonly _report = signal<MaterialConsumptionReportDto | null>(null);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(DEFAULT_PAGE_SIZE);
  private readonly _filter = signal<MaterialConsumptionFilter>({
    ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
  });
  private readonly _loading = signal(false);
  private readonly _loadError = signal<ParsedMaterialConsumptionError | null>(null);
  private readonly _filterError = signal<string | null>(null);
  private readonly _filterTargetError = signal<MaterialFilterTargetError | null>(null);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  private readonly _seasonOptions = signal<MaterialLookupState<SeasonFilterOption>>(emptyLookup());
  private readonly _itemOptions = signal<MaterialLookupState<ConsumableItemOption>>(emptyLookup());

  readonly report = this._report.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly filterError = this._filterError.asReadonly();
  readonly filterTargetError = this._filterTargetError.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly seasonOptions = this._seasonOptions.asReadonly();
  readonly itemOptions = this._itemOptions.asReadonly();
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Clears report and lookup state and invalidates outstanding work when the session changes.
   * @returns {number} Current session epoch after synchronization.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.listToken++;
      this.contextToken++;
      this.seasonsToken++;
      this.itemsToken++;
      this._report.set(null);
      this._pageIndex.set(0);
      this._pageSize.set(DEFAULT_PAGE_SIZE);
      this._filter.set({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER });
      this._loading.set(false);
      this._loadError.set(null);
      this._filterError.set(null);
      this._filterTargetError.set(null);
      this._orchardState.set('idle');
      this._seasonOptions.set(emptyLookup());
      this._itemOptions.set(emptyLookup());
    }
    return epoch;
  }

  /**
   * Initializes the owner context, then loads the unfiltered report and both filter sources.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context initialization and the first loads settle.
   */
  init(state?: OrchardListState<MaterialConsumptionFilter>): Promise<void> {
    return this.initializeContext(false, state);
  }

  /**
   * Retries the owner context and reloads the default report when ready.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after the retry and first loads settle.
   */
  retryContext(state?: OrchardListState<MaterialConsumptionFilter>): Promise<void> {
    return this.initializeContext(true, state);
  }

  /**
   * Coordinates context initialization with session and request guards.
   * @param retry - Whether to invalidate the cached context before initialization.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context, report and lookup work settle.
   */
  private async initializeContext(
    retry: boolean,
    state?: OrchardListState<MaterialConsumptionFilter>,
  ): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    await this.setFilter(state?.filter ?? MATERIAL_CONSUMPTION_DEFAULT_FILTER, state?.page);
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) return;
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return;
    }
    this._orchardState.set('ready');
    await Promise.all([
      this.load(),
      this.ensureItemOptions(),
      this.loadSeasonOptions(this._filter().zoneId),
    ]);
  }

  /**
   * Loads the latest requested report page while ignoring older requests and sessions.
   * @returns {Promise<void>} Settles after the response has been applied or discarded.
   */
  async load(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.listToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;

    const rangeError = validateMaterialConsumptionRange(this._filter());
    if (rangeError !== null) {
      this._filterError.set(rangeError);
      this._loading.set(false);
      return;
    }
    this._filterError.set(null);
    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;
    let reloadSource: MaterialConsumptionFilterKey | null = null;
    try {
      const response = await this.api.invoke(
        materialConsumptionGet,
        buildMaterialConsumptionQuery(
          orchardId,
          this._filter(),
          this._pageIndex(),
          this._pageSize(),
        ),
      );
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      this._orchardState.set('ready');
      this._report.set(response);
      const lastPage = Math.max(
        0,
        Math.ceil(response.rows.metadata.totalCount / this._pageSize()) - 1,
      );
      if (response.rows.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      const parsed = parseMaterialConsumptionError(err);
      switch (parsed.kind) {
        case 'discarded':
          break;
        case 'orchardNotFound':
          this._orchardState.set('orchardNotFound');
          break;
        case 'dateRange':
          this._filterError.set(parsed.message);
          this._report.set(null);
          break;
        case 'itemIsTool':
        case 'filterTargetNotFound':
          if (parsed.target !== undefined) {
            const target = parsed.target;
            this._filter.update((current) => clearFilterTarget(current, target));
            this._filterTargetError.set({ target, message: parsed.message });
            this._report.set(null);
            reloadSource = target;
          } else {
            this._loadError.set(parsed);
          }
          break;
        default:
          this._loadError.set(parsed);
      }
    } finally {
      if (token === this.listToken && epoch === this.authService.sessionEpoch()) {
        this._loading.set(false);
      }
    }
    if (reloadSource === 'inventoryItemId') {
      await this.reloadItemOptions();
    } else if (reloadSource === 'cropSeasonId') {
      await this.loadSeasonOptions(this._filter().zoneId);
    } else if (reloadSource === 'zoneId') {
      await this.loadSeasonOptions(null);
    }
    if (reloadLastPage) await this.load();
  }

  /**
   * Applies new filters and returns to the first page.
   * @param filter - Requested optional report filters.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setFilter(filter: MaterialConsumptionFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filter.set({ ...filter });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    this._filterTargetError.set(null);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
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
   * Reloads the current report page after a failure.
   * @returns {Promise<void>} Completes after the reload settles.
   */
  retry(): Promise<void> {
    return this.load();
  }

  /**
   * Loads crop season options of the orchard, optionally limited to one zone; older responses are discarded.
   * @param zoneId - Zone chosen in the filter, or null for every zone.
   * @returns {Promise<void>} Completes when the options have been applied or discarded.
   */
  async loadSeasonOptions(zoneId: string | null): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.seasonsToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;
    this._seasonOptions.set({ ...emptyLookup<SeasonFilterOption>(), loading: true });
    const params: CropSeasonsGetPaged$Params = {
      memberOrchardId: orchardId,
      pageNumber: 1,
      pageSize: EXPENSE_LOOKUP_PAGE_SIZE,
    };
    if (zoneId !== null) params.zoneId = zoneId;
    try {
      const res = await this.api.invoke(cropSeasonsGetPaged, params);
      if (epoch !== this.authService.sessionEpoch() || token !== this.seasonsToken) return;
      this._seasonOptions.set({
        options: toSeasonFilterOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (epoch !== this.authService.sessionEpoch() || token !== this.seasonsToken) return;
      this._seasonOptions.set({ ...emptyLookup<SeasonFilterOption>(), failed: true });
    }
  }

  /**
   * Loads consumable material options once per session unless already loaded or loading.
   * @returns {Promise<void>} Completes when the options are available or the load settles.
   */
  ensureItemOptions(): Promise<void> {
    this.synchronizeSession();
    const state = this._itemOptions();
    if (state.loaded || state.loading) return Promise.resolve();
    return this.reloadItemOptions();
  }

  /**
   * Fetches consumable materials of the orchard, including retired ones, for the material filter.
   * @returns {Promise<void>} Completes when the options have been applied or discarded.
   */
  async reloadItemOptions(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.itemsToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;
    this._itemOptions.set({ ...emptyLookup<ConsumableItemOption>(), loading: true });
    try {
      const res = await this.api.invoke(inventoryItemsGetItems, {
        orchardId,
        itemType: 'ConsumableMaterial',
        pageNumber: 1,
        pageSize: EXPENSE_LOOKUP_PAGE_SIZE,
      });
      if (epoch !== this.authService.sessionEpoch() || token !== this.itemsToken) return;
      this._itemOptions.set({
        options: toItemOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (epoch !== this.authService.sessionEpoch() || token !== this.itemsToken) return;
      this._itemOptions.set({ ...emptyLookup<ConsumableItemOption>(), failed: true });
    }
  }
}
