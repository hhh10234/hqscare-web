import { OrchardListState } from '@core/orchard-context/utils/orchard-list-query.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { operationalCostSummaryGet } from '@api/fn/operational-cost-summary/operational-cost-summary-get';
import { CostSummaryScope } from '@api/models/cost-summary-scope';
import { OperationalCostSummaryResponse as OperationalCostSummaryDto } from '@api/models/operational-cost-summary-response';
import { AuthService } from '@core/auth/auth.service';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { COST_SUMMARY_DEFAULT_SCOPE } from '../constants/cost-summary.constants';
import { CostSummaryFilter, ParsedCostSummaryError } from '../models/cost-summary.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { parseCostSummaryError } from '../utils/cost-summary-error.util';
import {
  buildCostSummaryQuery,
  currentMonthRange,
  validateCostSummaryRange,
} from '../utils/cost-summary.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/**
 * Builds the initial filter: default scope, current local month and no target.
 * @returns {CostSummaryFilter} Fresh default filter.
 */
function defaultCostSummaryFilter(): CostSummaryFilter {
  return { scope: COST_SUMMARY_DEFAULT_SCOPE, ...currentMonthRange(new Date()), targetId: null };
}

/** Loads the operational cost summary (UC-076) of the current orchard within the current session. */
@Injectable({ providedIn: 'root' })
export class CostSummaryService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private contextToken = 0;
  private listToken = 0;
  private activeEpoch = this.authService.sessionEpoch();

  private readonly _report = signal<OperationalCostSummaryDto | null>(null);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(DEFAULT_PAGE_SIZE);
  private readonly _filter = signal<CostSummaryFilter>(defaultCostSummaryFilter());
  private readonly _loading = signal(false);
  private readonly _loadError = signal<ParsedCostSummaryError | null>(null);
  private readonly _filterError = signal<string | null>(null);
  private readonly _targetError = signal<string | null>(null);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');

  readonly report = this._report.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly filterError = this._filterError.asReadonly();
  readonly targetError = this._targetError.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Clears all summary state and invalidates outstanding work when the session changes.
   * @returns {number} Current session epoch after synchronization.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.listToken++;
      this.contextToken++;
      this._report.set(null);
      this._pageIndex.set(0);
      this._pageSize.set(DEFAULT_PAGE_SIZE);
      this._filter.set(defaultCostSummaryFilter());
      this._loading.set(false);
      this._loadError.set(null);
      this._filterError.set(null);
      this._targetError.set(null);
      this._orchardState.set('idle');
    }
    return epoch;
  }

  /**
   * Initializes the owner context before loading the summary of the current month.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context initialization and the first load settle.
   */
  init(state?: OrchardListState<CostSummaryFilter>): Promise<void> {
    return this.initializeContext(false, state);
  }

  /**
   * Retries the owner context and reloads the default summary when ready.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after the retry and first load settle.
   */
  retryContext(state?: OrchardListState<CostSummaryFilter>): Promise<void> {
    return this.initializeContext(true, state);
  }

  /**
   * Coordinates context initialization with session and request guards.
   * @param retry - Whether to invalidate the cached context before initialization.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context and summary work settle.
   */
  private async initializeContext(
    retry: boolean,
    state?: OrchardListState<CostSummaryFilter>,
  ): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    await this.setFilter(state?.filter ?? defaultCostSummaryFilter(), state?.page);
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
   * Loads the latest requested summary page while ignoring older requests and sessions.
   * @returns {Promise<void>} Settles after the response has been applied or discarded.
   */
  async load(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.listToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;

    const rangeError = validateCostSummaryRange(this._filter());
    if (rangeError !== null) {
      this._filterError.set(rangeError);
      this._loading.set(false);
      return;
    }
    this._filterError.set(null);
    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;
    try {
      const response = await this.api.invoke(
        operationalCostSummaryGet,
        buildCostSummaryQuery(orchardId, this._filter(), this._pageIndex(), this._pageSize()),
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
      const parsed = parseCostSummaryError(err);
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
        case 'targetNotFound':
          this._filter.update((current) => ({ ...current, targetId: null }));
          this._targetError.set(parsed.message);
          this._report.set(null);
          break;
        default:
          this._loadError.set(parsed);
      }
    } finally {
      if (token === this.listToken && epoch === this.authService.sessionEpoch()) {
        this._loading.set(false);
      }
    }
    if (reloadLastPage) await this.load();
  }

  /**
   * Switches the grouping scope, clears the target and returns to the first page.
   * @param scope - Requested grouping scope.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setScope(scope: CostSummaryScope): Promise<void> {
    this.synchronizeSession();
    this._filter.update((current) => ({ ...current, scope, targetId: null }));
    this._pageIndex.set(0);
    this._targetError.set(null);
    return this.load();
  }

  /**
   * Applies new filters and returns to the first page.
   * @param filter - Requested scope, date range and optional target.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setFilter(filter: CostSummaryFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filter.set({ ...filter });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    this._targetError.set(null);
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
   * Reloads the current summary page after a failure.
   * @returns {Promise<void>} Completes after the reload settles.
   */
  retry(): Promise<void> {
    return this.load();
  }
}
