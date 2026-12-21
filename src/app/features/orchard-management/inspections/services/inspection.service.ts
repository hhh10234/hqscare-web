import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { inspectionsCorrect } from '@api/fn/inspections/inspections-correct';
import { CorrectOrchardInspectionRequest } from '@api/models/correct-orchard-inspection-request';
import { inspectionsCreate } from '@api/fn/inspections/inspections-create';
import { inspectionsGetById } from '@api/fn/inspections/inspections-get-by-id';
import { inspectionsGetPaged } from '@api/fn/inspections/inspections-get-paged';
import { orchardMapSearch, OrchardMapSearch$Params } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { orchardsGetCareSchedule } from '@api/fn/orchards/orchards-get-care-schedule';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { CreateInspectionRequest } from '@api/models/create-inspection-request';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { InspectionSummaryResponse as InspectionSummaryDto } from '@api/models/inspection-summary-response';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
  INSPECTION_OPTIONAL_CARE_SCHEDULE,
} from '@core/constants/http-context.constants';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { INSPECTION_FINDING_LIMITS } from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  PlantingRowLookupOption,
  PlantSearchLookupResult,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  CareActionLookupOption,
  InspectionFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { LookupCollectionState } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  toPlantingRowLookupOptions,
  toPlantLookupOptions,
} from '@core/care-tasks/utils/care-task.util';
import { toZoneLookupOptions } from '@core/crop-seasons/utils/crop-season.util';
import { parseInspectionFindingError } from '@app/features/orchard-management/utils/inspection-finding-error.util';
import {
  buildInspectionsPagedQuery,
  extractCareActionLookupOptions,
} from '@app/features/orchard-management/utils/inspection-finding.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

const DEFAULT_FILTERS: InspectionFilterState = {
  scope: null,
  result: null,
  fromDate: null,
  toDate: null,
};

const EMPTY_ZONE_LOOKUP: LookupCollectionState<ZoneLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_CARE_ACTION_LOOKUP: LookupCollectionState<CareActionLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

/**
 * Checks whether a numeric page size matches one of the shared pagination options.
 *
 * @param value - Page size emitted by pagination controls.
 * @returns {boolean} True when value is an allowed `PageSize`.
 */
function isSupportedPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/**
 * Creates a standardized discarded-session failure result without updating UI banners.
 *
 * @returns {InspectionFindingResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): InspectionFindingResult<never> {
  return {
    ok: false,
    error: parseInspectionFindingError({ name: 'SessionDiscardedError' }),
  };
}

/**
 * Builds an `HttpContext` configured for feature-managed form errors and mounted ownership verification.
 *
 * @param owns - Optional mounted component ownership predicate evaluated across async responses.
 * @returns {HttpContext} Configured Angular `HttpContext`.
 */
function buildFeatureHttpContext(owns?: () => boolean): HttpContext {
  const ctx = new HttpContext().set(FEATURE_FORM_ERRORS, true);
  if (owns) {
    ctx.set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
  return ctx;
}

/**
 * Coordinates orchard field inspection listing (`Inspections_GetPaged`), recording (`Inspections_Create`),
 * detail loading (`Inspections_GetById`), and cascading Zone/Row/Plant plus planned care action lookups
 * (`UC-063`) with strict `sessionEpoch` and `orchardId` race safety.
 */
@Injectable({ providedIn: 'root' })
export class InspectionService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private listToken = 0;
  private detailToken = 0;
  private zonesToken = 0;
  private careActionsToken = 0;
  private rowsToken = 0;
  private plantsToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<InspectionSummaryDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filters = signal<InspectionFilterState>(DEFAULT_FILTERS);
  private readonly _loading = signal(false);
  private readonly _loadError = signal<InspectionFindingFailure | null>(null);
  private readonly _saving = signal(false);
  private readonly _orchardState = signal<InspectionFindingOrchardState>('idle');
  private readonly _zones = signal<LookupCollectionState<ZoneLookupOption>>(EMPTY_ZONE_LOOKUP);
  private readonly _careActions =
    signal<LookupCollectionState<CareActionLookupOption>>(EMPTY_CARE_ACTION_LOOKUP);

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filters = this._filters.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardId = computed(() => this.context.orchardId());
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');
  readonly zones = this._zones.asReadonly();
  readonly careActions = this._careActions.asReadonly();

  constructor() {
    effect(() => {
      this.authService.sessionEpoch();
      this.context.orchardId();
      untracked(() => {
        this.synchronizeSession();
      });
    });
  }

  /**
   * Synchronizes service state and generation tokens when the session epoch or active orchard changes.
   *
   * @returns {{ epoch: number; orchardId: string | null }} Synchronized epoch and orchard ID.
   */
  private synchronizeSession(): { epoch: number; orchardId: string | null } {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.context.orchardId();

    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.activeOrchardId = orchardId;
      this.contextToken++;
      this.listToken++;
      this.detailToken++;
      this.zonesToken++;
      this.careActionsToken++;
      this.rowsToken++;
      this.plantsToken++;
      this.pendingMutations = 0;
      this._orchardState.set('idle');
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._filters.set(DEFAULT_FILTERS);
      this._loading.set(false);
      this._loadError.set(null);
      this._saving.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._careActions.set(EMPTY_CARE_ACTION_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.listToken++;
      this.detailToken++;
      this.zonesToken++;
      this.careActionsToken++;
      this.rowsToken++;
      this.plantsToken++;
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._filters.set(DEFAULT_FILTERS);
      this._loading.set(false);
      this._loadError.set(null);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._careActions.set(EMPTY_CARE_ACTION_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Verifies that captured session epoch, active orchard ID, and optional ownership remain current.
   *
   * @param capturedEpoch - Session epoch captured prior to `await`.
   * @param capturedOrchardId - Active orchard ID captured prior to `await`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {boolean} True when still safe to apply response state.
   */
  private isOperationCurrent(
    capturedEpoch: number,
    capturedOrchardId: string | null,
    owns?: () => boolean,
  ): boolean {
    if (
      capturedEpoch !== this.authService.sessionEpoch() ||
      capturedOrchardId !== this.context.orchardId()
    ) {
      return false;
    }
    return owns ? owns() : true;
  }

  /**
   * Initializes orchard context and loads the initial paginated inspections list (`UC-063`).
   *
   * @param initialFilters - Optional pre-seeded list filters.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once bootstrap and list loading settle.
   */
  init(
    initialFilters?: Partial<InspectionFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(false, initialFilters, initialPage);
  }

  /**
   * Retries orchard context initialization after failure and reloads inspections.
   *
   * @param initialFilters - Optional pre-seeded filters preserved across retry.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once retry and list loading settle.
   */
  retryContext(
    initialFilters?: Partial<InspectionFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(true, initialFilters, initialPage);
  }

  /**
   * Ensures `OrchardContextService` is initialized and active `orchardId` is resolved.
   *
   * @param retry - Whether to call `OrchardContextService.retry()`.
   * @returns {Promise<string | null>} Active orchard UUID or null when unavailable/discarded.
   */
  async ensureOrchardReady(retry = false): Promise<string | null> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return null;
    }
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return null;
    }
    this.activeOrchardId = data.orchardId;
    this._orchardState.set('ready');
    return data.orchardId;
  }

  /**
   * Bootstraps orchard context and loads the initial page of inspections.
   *
   * @param retry - Whether to bypass cached context via retry.
   * @param initialFilters - Optional initial filter overrides.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes when initial list loading settles or exits on context failure.
   */
  private async initializeAndLoadList(
    retry: boolean,
    initialFilters?: Partial<InspectionFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    const ready = this.ensureOrchardReady(retry);
    void this.setFilters({ ...DEFAULT_FILTERS, ...initialFilters }, initialPage);
    if (!(await ready)) return;
    await this.load();
  }

  /**
   * Loads the current page of field inspections while guarding against stale out-of-order responses.
   *
   * @returns {Promise<void>} Completes once page state updates or stale result is discarded.
   */
  async load(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.listToken;
    if (!orchardId) {
      return;
    }

    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;

    try {
      const response = await this.api.invoke(
        inspectionsGetPaged,
        {
          orchardId,
          ...buildInspectionsPagedQuery(this._filters(), this._pageIndex(), this._pageSize()),
        },
        buildFeatureHttpContext(),
      );

      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }

      this._orchardState.set('ready');
      this._items.set(response.items ?? []);
      const totalCount = response.metadata?.totalCount ?? 0;
      this._totalCount.set(totalCount);

      const lastPage = Math.max(0, Math.ceil(totalCount / this._pageSize()) - 1);
      if ((response.items?.length ?? 0) === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const parsed = parseInspectionFindingError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      } else if (parsed.kind !== 'discarded') {
        this._loadError.set(parsed);
      }
    } finally {
      if (token === this.listToken && this.isOperationCurrent(epoch, orchardId)) {
        this._loading.set(false);
      }
    }

    if (reloadLastPage) {
      await this.load();
    }
  }

  /**
   * Applies inspection list filters, resets pagination to page 0, and reloads inspections.
   *
   * @param filters - Normalized inspection filter state.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes once filtered page loading finishes.
   */
  setFilters(filters: InspectionFilterState, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filters.set({
      scope: filters.scope ?? null,
      result: filters.result ?? null,
      fromDate:
        typeof filters.fromDate === 'string' && filters.fromDate.trim().length > 0
          ? filters.fromDate.trim()
          : null,
      toDate:
        typeof filters.toDate === 'string' && filters.toDate.trim().length > 0
          ? filters.toDate.trim()
          : null,
    });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isSupportedPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Updates pagination page/size and reloads field inspections.
   *
   * @param event - Zero-based pagination event from `app-pagination`.
   * @returns {Promise<void>} Completes once target page loads.
   */
  setPage(event: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._pageIndex.set(event.pageIndex);
    if (isSupportedPageSize(event.pageSize)) {
      this._pageSize.set(event.pageSize);
    }
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Loads full inspection details (`GET /api/orchards/{orchardId}/inspections/{inspectionId}`).
   *
   * @param inspectionId - Field inspection UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<InspectionDetailDto>>} Detail DTO or classified failure.
   */
  async getById(
    inspectionId: string,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<InspectionDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        inspectionsGetById,
        { orchardId, inspectionId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseInspectionFindingError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Records a new orchard field inspection (`POST /api/orchards/{orchardId}/inspections`, `UC-063`).
   *
   * @param body - Validated single-target `CreateInspectionRequest` payload.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<InspectionDetailDto>>} Created inspection DTO or classified failure.
   */
  async create(
    body: CreateInspectionRequest,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<InspectionDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await this.api.invoke(
        inspectionsCreate,
        { orchardId, body },
        buildFeatureHttpContext(owns),
      );
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseInspectionFindingError(err, { targetPrefix: 'target' });
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return err instanceof HandledHttpError
        ? { ok: false, error: parsed, globallyHandled: true }
        : { ok: false, error: parsed };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations = Math.max(0, this.pendingMutations - 1);
        if (this.pendingMutations === 0) {
          this._saving.set(false);
        }
      }
    }
  }

  /**
   * Saves a versioned correction and refreshes the current filtered page.
   * @param inspectionId - Reviewed inspection identifier.
   * @param body - Correction with original links and version.
   * @param owns - Whether the reviewed detail is still active.
   * @returns The outcome for the active editor.
   */
  async correct(
    inspectionId: string,
    body: CorrectOrchardInspectionRequest,
    owns: () => boolean,
  ): Promise<InspectionFindingResult<void>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || this.saving() || !owns()) return discardedResult();
    this.pendingMutations++;
    this._saving.set(true);
    try {
      await this.api.invoke(
        inspectionsCorrect,
        { orchardId, inspectionId, body },
        buildFeatureHttpContext(owns),
      );
      if (!this.isOperationCurrent(epoch, orchardId)) return discardedResult();
      void this.load();
      return owns() ? { ok: true, value: undefined } : discardedResult();
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) return discardedResult();
      const error = parseInspectionFindingError(err);
      return err instanceof HandledHttpError
        ? { ok: false, error, globallyHandled: true }
        : { ok: false, error };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }

  /**
   * Ensures orchard zones are loaded for cascading inspection target selection.
   *
   * @returns {Promise<void>} Completes once zone lookup options settle.
   */
  ensureZones(): Promise<void> {
    this.synchronizeSession();
    if (this._zones().loaded || this._zones().loading) {
      return Promise.resolve();
    }
    return this.reloadZones();
  }

  /**
   * Forces reloading all orchard zones via `orchardsGetAllZones`.
   *
   * @returns {Promise<void>} Completes once zone lookup options settle or are discarded.
   */
  async reloadZones(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.zonesToken;
    this._zones.set({ ...EMPTY_ZONE_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        orchardsGetAllZones,
        { orchardId },
        buildFeatureHttpContext(),
      );
      if (token !== this.zonesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._zones.set({
        options: toZoneLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: false,
        loaded: true,
      });
    } catch {
      if (token !== this.zonesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._zones.set({ ...EMPTY_ZONE_LOOKUP, failed: true });
    }
  }

  /**
   * Non-blocking lookup ensuring planned care action candidates are loaded from `Orchards_GetCareSchedule`
   * for the optional `plannedCareActionId` selector on `InspectionCreate`.
   *
   * @returns {Promise<void>} Completes once lookup options settle.
   */
  ensureCareActions(): Promise<void> {
    this.synchronizeSession();
    if (this._careActions().loaded || this._careActions().loading) {
      return Promise.resolve();
    }
    return this.reloadCareActions();
  }

  /**
   * Reloads optional planned care action candidates from `Orchards_GetCareSchedule` (`pageSize = 100`).
   * Gracefully records lookup failure without blocking field inspection submission.
   *
   * @returns {Promise<void>} Completes once lookup options settle or are discarded.
   */
  async reloadCareActions(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.careActionsToken;
    this._careActions.set({ ...EMPTY_CARE_ACTION_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        orchardsGetCareSchedule,
        {
          orchardId,
          pageNumber: 1,
          pageSize: INSPECTION_FINDING_LIMITS.lookupPageSize,
        },
        buildFeatureHttpContext().set(INSPECTION_OPTIONAL_CARE_SCHEDULE, true),
      );
      if (token !== this.careActionsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const totalCount = res.pagedTimeline?.metadata?.totalCount ?? 0;
      const itemsLength = res.pagedTimeline?.items?.length ?? 0;
      this._careActions.set({
        options: extractCareActionLookupOptions(res),
        loading: false,
        failed: false,
        truncated: totalCount > itemsLength,
        loaded: true,
      });
    } catch {
      if (token !== this.careActionsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._careActions.set({ ...EMPTY_CARE_ACTION_LOOKUP, failed: true });
    }
  }

  /**
   * Fetches planting rows inside a selected zone (`GET /api/orchards/{orchardId}/zones/{zoneId}/rows`).
   *
   * @param zoneId - Selected orchard zone UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<{ readonly options: readonly PlantingRowLookupOption[]; readonly truncated: boolean }>>}
   *   Row options with truncation flag, or classified failure.
   */
  async loadPlantingRows(
    zoneId: string,
    owns?: () => boolean,
  ): Promise<
    InspectionFindingResult<{
      readonly options: readonly PlantingRowLookupOption[];
      readonly truncated: boolean;
    }>
  > {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.rowsToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const res = await this.api.invoke(
        plantingRowsGetRows,
        {
          orchardId,
          zoneId,
          pageNumber: 1,
          pageSize: INSPECTION_FINDING_LIMITS.lookupPageSize,
        },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.rowsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return {
        ok: true,
        value: {
          options: toPlantingRowLookupOptions(res.items),
          truncated: res.metadata.totalCount > res.items.length,
        },
      };
    } catch (err: unknown) {
      if (token !== this.rowsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseInspectionFindingError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Searches active plants (`GET /api/orchardmap/search`) scoped by optional zone, row, and keyword.
   *
   * @param query - Optional zone, row, and search keyword filters.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<PlantSearchLookupResult>>} Active plant options and truncation status.
   */
  async searchActivePlants(
    query: {
      readonly zoneId?: string | null;
      readonly rowId?: string | null;
      readonly searchTerm?: string | null;
    },
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<PlantSearchLookupResult>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.plantsToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    const params: OrchardMapSearch$Params = {
      ObjectTypes: ['Plant'],
      LifecycleStatuses: ['Active'],
    };
    if (typeof query.zoneId === 'string' && query.zoneId.trim().length > 0) {
      params.ZoneId = query.zoneId.trim();
    }
    if (typeof query.rowId === 'string' && query.rowId.trim().length > 0) {
      params.RowId = query.rowId.trim();
    }
    if (typeof query.searchTerm === 'string' && query.searchTerm.trim().length > 0) {
      params.SearchTerm = query.searchTerm.trim();
    }

    try {
      const res = await this.api.invoke(orchardMapSearch, params, buildFeatureHttpContext(owns));
      if (token !== this.plantsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return {
        ok: true,
        value: {
          options: toPlantLookupOptions(res.plants),
          truncated: res.truncatedTypes.includes('Plant'),
        },
      };
    } catch (err: unknown) {
      if (token !== this.plantsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseInspectionFindingError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }
}
