import { HandledHttpError } from '@core/http/utils/http-error.util';
import { OrchardListState } from '@core/orchard-context/utils/orchard-list-query.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { careTasksGetExecutedTasks } from '@api/fn/care-tasks/care-tasks-get-executed-tasks';
import { careTasksGetLaborCost } from '@api/fn/care-tasks/care-tasks-get-labor-cost';
import { careTasksRecordLaborCost } from '@api/fn/care-tasks/care-tasks-record-labor-cost';
import { ExecutedCareTaskResponse as ExecutedCareTaskDto } from '@api/models/executed-care-task-response';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { AuthService } from '@core/auth/auth.service';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { LABOR_COST_DEFAULT_FILTER } from '@core/labor-costs/constants/labor-cost.constants';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  LaborCostFilter,
  LaborCostFormValue,
  LaborCostResult,
  ParsedLaborCostError,
} from '@core/labor-costs/models/labor-cost.model';
import { parseLaborCostError } from '../utils/labor-cost-error.util';
import {
  buildExecutedTasksQuery,
  toRecordLaborCostRequest,
  validateLaborCostDateRange,
} from '@core/labor-costs/utils/labor-cost.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/** Manages executed care task labor costs within the current session. */
@Injectable({ providedIn: 'root' })
export class LaborCostService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private contextToken = 0;
  private activeEpoch = this.authService.sessionEpoch();
  private listToken = 0;
  private detailToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<ExecutedCareTaskDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filter = signal<LaborCostFilter>({ ...LABOR_COST_DEFAULT_FILTER });
  private readonly _loading = signal(false);
  private readonly _loadError = signal<ParsedLaborCostError | null>(null);
  private readonly _filterError = signal<string | null>(null);
  private readonly _saving = signal(false);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filter = this._filter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly filterError = this._filterError.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Clears labor cost state and invalidates outstanding work when the session changes.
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
      this._filter.set({ ...LABOR_COST_DEFAULT_FILTER });
      this._loading.set(false);
      this._loadError.set(null);
      this._filterError.set(null);
      this._saving.set(false);
    }
    return epoch;
  }

  /**
   * Initializes the owner context before loading its first care tasks page.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context initialization and the first page settle.
   */
  init(state?: OrchardListState<LaborCostFilter>): Promise<void> {
    return this.initializeContext(false, state);
  }

  /**
   * Retries the owner context and resets the labor cost filters when ready.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after the retry and first page settle.
   */
  retryContext(state?: OrchardListState<LaborCostFilter>): Promise<void> {
    return this.initializeContext(true, state);
  }

  /**
   * Coordinates context initialization with session and request guards.
   * @param retry - Whether to invalidate the cached context before initialization.
   * @param state - Optional applied route filters and pagination.
   * @returns {Promise<void>} Completes after context and task list work settle.
   */
  private async initializeContext(
    retry: boolean,
    state?: OrchardListState<LaborCostFilter>,
  ): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    this.applyFilter(state?.filter ?? LABOR_COST_DEFAULT_FILTER, state?.page);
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
   * Loads the latest requested care tasks page while ignoring older requests and sessions.
   * @returns {Promise<void>} Settles after the response has been applied or discarded.
   */
  async load(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.listToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return;

    const rangeError = validateLaborCostDateRange(this._filter());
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
        careTasksGetExecutedTasks,
        buildExecutedTasksQuery(orchardId, this._filter(), this._pageIndex(), this._pageSize()),
      );
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      this._orchardState.set('ready');
      this._items.set(response.items);
      this._totalCount.set(response.metadata.totalCount);
      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || epoch !== this.authService.sessionEpoch()) return;
      const parsed = parseLaborCostError(err);
      if (parsed.kind !== 'discarded') {
        if (parsed.kind === 'orchardNotFound') {
          this._orchardState.set('orchardNotFound');
        } else {
          this._loadError.set(parsed);
        }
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
   * @param filter - Requested labor cost filters.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes after reloading the first page.
   */
  setFilter(filter: LaborCostFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this.applyFilter(filter, page);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Applies filter and pagination state before starting the next request.
   * @param filter - Requested filters.
   * @param page - Optional pagination restored together with the filters.
   */
  private applyFilter(filter: LaborCostFilter, page?: PageChangeEvent): void {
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
   * Retrieves the labor cost details for an executed care task.
   * @param taskId - Care task identifier.
   * @returns {Promise<LaborCostResult<TaskLaborCostDto>>} Task labor cost details or classified error.
   */
  async getLaborCost(taskId: string): Promise<LaborCostResult<TaskLaborCostDto>> {
    const epoch = this.synchronizeSession();
    const token = ++this.detailToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) return { ok: false, error: this.parseError({ name: 'SessionDiscardedError' }) };
    try {
      const value = await this.api.invoke(careTasksGetLaborCost, { orchardId, taskId });
      if (epoch !== this.authService.sessionEpoch() || token !== this.detailToken) {
        return { ok: false, error: this.parseError({ name: 'SessionDiscardedError' }) };
      }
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
   * Records or corrects the total labor cost for an executed care task and reloads the task list.
   * @param taskId - Care task identifier.
   * @param value - Validated form values containing cost amount, note, and optional correction reason.
   * @param current - Current task labor cost state used for concurrency token and correction detection.
   * @returns {Promise<LaborCostResult<void>>} Completion status or classified failure.
   */
  recordLaborCost(
    taskId: string,
    value: LaborCostFormValue,
    current: TaskLaborCostDto,
  ): Promise<LaborCostResult<void>> {
    return this.runMutation(async (orchardId) => {
      await this.api.invoke(careTasksRecordLaborCost, {
        orchardId,
        taskId,
        body: toRecordLaborCostRequest(value, current),
      });
    });
  }

  /**
   * Coordinates mutation outcomes and saving state without leaking across sessions.
   * @param operation - Generated API invocation returning the mutation value.
   * @returns {Promise<LaborCostResult<T>>} Outcome with value or parsed failure.
   */
  private async runMutation<T>(
    operation: (orchardId: string) => Promise<T>,
  ): Promise<LaborCostResult<T>> {
    const epoch = this.synchronizeSession();
    const orchardId = this.context.orchardId();
    if (!orchardId) {
      return {
        ok: false,
        error: this.parseError({ name: 'SessionDiscardedError' }),
      };
    }
    this.pendingMutations++;
    this._saving.set(true);
    try {
      const value = await operation(orchardId);
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: this.parseError({ name: 'SessionDiscardedError' }),
        };
      }
      await this.load();
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: this.parseError({ name: 'SessionDiscardedError' }),
        };
      }
      return { ok: true, value };
    } catch (err: unknown) {
      return {
        ok: false,
        ownsScope: () =>
          this.authService.sessionEpoch() === epoch && this.context.orchardId() === orchardId,
        ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
        error: this.parseError(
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
   * @returns {ParsedLaborCostError} Safe contextual error.
   */
  private parseError(err: unknown): ParsedLaborCostError {
    return this.withOrchardState(parseLaborCostError(err));
  }
}
