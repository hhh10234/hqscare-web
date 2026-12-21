import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { careTasksApproveWorkerRejoinRequest } from '@api/fn/care-tasks/care-tasks-approve-worker-rejoin-request';
import { careTasksCancel } from '@api/fn/care-tasks/care-tasks-cancel';
import { careTasksComplete } from '@api/fn/care-tasks/care-tasks-complete';
import { careTasksCreateOrReturnWorkerInvitation } from '@api/fn/care-tasks/care-tasks-create-or-return-worker-invitation';
import { careTasksCreateRoutine } from '@api/fn/care-tasks/care-tasks-create-routine';
import { careTasksDenyWorkerRejoinRequest } from '@api/fn/care-tasks/care-tasks-deny-worker-rejoin-request';
import { careTasksGetProgressUpdates } from '@api/fn/care-tasks/care-tasks-get-progress-updates';
import { careTasksGetById } from '@api/fn/care-tasks/care-tasks-get-by-id';
import { careTasksGetLaborCost } from '@api/fn/care-tasks/care-tasks-get-labor-cost';
import { careTasksGetPaged } from '@api/fn/care-tasks/care-tasks-get-paged';
import { careTasksGetPhoto$Jpeg } from '@api/fn/care-tasks/care-tasks-get-photo-jpeg';
import { careTasksGetPhoto$Png } from '@api/fn/care-tasks/care-tasks-get-photo-png';
import { careTasksGetPhoto$Webp } from '@api/fn/care-tasks/care-tasks-get-photo-webp';
import { careTasksGetWorkerInvitation } from '@api/fn/care-tasks/care-tasks-get-worker-invitation';
import { careTasksGetWorkerRejoinRequests } from '@api/fn/care-tasks/care-tasks-get-worker-rejoin-requests';
import { careTasksReschedule } from '@api/fn/care-tasks/care-tasks-reschedule';
import { careTasksReserveWorkerRejoinAdmission } from '@api/fn/care-tasks/care-tasks-reserve-worker-rejoin-admission';
import { careTasksRevokeWorkerInvitation } from '@api/fn/care-tasks/care-tasks-revoke-worker-invitation';
import { careTasksRework } from '@api/fn/care-tasks/care-tasks-rework';
import { careTasksSchedule } from '@api/fn/care-tasks/care-tasks-schedule';
import { careTasksStart } from '@api/fn/care-tasks/care-tasks-start';
import { careTasksUpdateDetails } from '@api/fn/care-tasks/care-tasks-update-details';
import { careTasksUpdateNotes } from '@api/fn/care-tasks/care-tasks-update-notes';
import { careTasksUploadPhoto } from '@api/fn/care-tasks/care-tasks-upload-photo';
import { careTasksVerify } from '@api/fn/care-tasks/care-tasks-verify';
import { cropSeasonsGetById } from '@api/fn/crop-seasons/crop-seasons-get-by-id';
import { cropSeasonsGetCareSchedule } from '@api/fn/crop-seasons/crop-seasons-get-care-schedule';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { inventoryItemsGetItems } from '@api/fn/inventory-items/inventory-items-get-items';
import { orchardMapSearch } from '@api/fn/orchard-map/orchard-map-search';
import { OrchardMapSearch$Params } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { orchardsGetCareSchedule } from '@api/fn/orchards/orchards-get-care-schedule';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { PaginatedListOfCareTaskProgressUpdateResponse as ProgressPage } from '@api/models/paginated-list-of-care-task-progress-update-response';
import { ApproveWorkerRejoinRequest as ApproveWorkerRejoinRequestDto } from '@api/models/approve-worker-rejoin-request';
import { AttachmentResponse as AttachmentDto } from '@api/models/attachment-response';
import { CancelCareTaskRequest as CancelCareTaskRequestDto } from '@api/models/cancel-care-task-request';
import { CancelCareTaskResponse as CancelCareTaskResponseDto } from '@api/models/cancel-care-task-response';
import { CareScheduleResponse as CareScheduleResponseDto } from '@api/models/care-schedule-response';
import { CareTaskActionResponse as CareTaskActionResponseDto } from '@api/models/care-task-action-response';
import { CareTaskDetailResponse as CareTaskDetailDto } from '@api/models/care-task-detail-response';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { CompleteCareTaskRequest as CompleteCareTaskRequestDto } from '@api/models/complete-care-task-request';
import { CreateCareTaskResponse as CreateCareTaskResponseDto } from '@api/models/create-care-task-response';
import { CreateRoutineCareTaskRequest as CreateRoutineCareTaskRequestDto } from '@api/models/create-routine-care-task-request';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { DenyWorkerRejoinRequest as DenyWorkerRejoinRequestDto } from '@api/models/deny-worker-rejoin-request';
import { RequestCareTaskReworkRequest as RequestCareTaskReworkRequestDto } from '@api/models/request-care-task-rework-request';
import { RescheduleCareTaskRequest as RescheduleCareTaskRequestDto } from '@api/models/reschedule-care-task-request';
import { RescheduleCareTaskResponse as RescheduleCareTaskResponseDto } from '@api/models/reschedule-care-task-response';
import { ReserveWorkerRejoinAdmissionRequest as ReserveWorkerRejoinAdmissionRequestDto } from '@api/models/reserve-worker-rejoin-admission-request';
import { RevokeWorkerInvitationResponse as RevokeWorkerInvitationResponseDto } from '@api/models/revoke-worker-invitation-response';
import { ScheduleCareTaskRequest as ScheduleCareTaskRequestDto } from '@api/models/schedule-care-task-request';
import { TaskLaborCostResponse as TaskLaborCostDto } from '@api/models/task-labor-cost-response';
import { UpdateCareTaskDetailsRequest as UpdateCareTaskDetailsRequestDto } from '@api/models/update-care-task-details-request';
import { UpdateCareTaskDetailsResponse as UpdateCareTaskDetailsResponseDto } from '@api/models/update-care-task-details-response';
import { UpdateCareTaskNotesRequest as UpdateCareTaskNotesRequestDto } from '@api/models/update-care-task-notes-request';
import { UpdateCareTaskNotesResponse as UpdateCareTaskNotesResponseDto } from '@api/models/update-care-task-notes-response';
import { VerifyCareTaskRequest as VerifyCareTaskRequestDto } from '@api/models/verify-care-task-request';
import { WorkerInvitationResponse as WorkerInvitationResponseDto } from '@api/models/worker-invitation-response';
import { WorkerRejoinAdmissionReservationResponse as WorkerRejoinAdmissionReservationDto } from '@api/models/worker-rejoin-admission-reservation-response';
import { WorkerRejoinDecisionResponse as WorkerRejoinDecisionResponseDto } from '@api/models/worker-rejoin-decision-response';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { getBackendErrorMessageKey } from '@core/http/constants/http-error.constants';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import {
  CARE_TASK_EXECUTION_LIMITS,
  CARE_TASK_LIMITS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareScheduleFilterState,
  CareTaskFailure,
  CareTaskFilterState,
  CareTaskOrchardState,
  CareTaskResult,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
  PlantingRowLookupOption,
  PlantSearchLookupResult,
  PlannedResourceSnapshotKey,
  WorkerRejoinRequestsPageResult,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { parseCareTaskBlobError, parseCareTaskError } from '../utils/care-task-error.util';
import {
  buildCareTasksPagedQuery,
  buildCropSeasonCareScheduleQuery,
  buildOrchardCareScheduleQuery,
  extractCropSeasonStageOptions,
  extractTaskRowVersionFromRejoinResponse,
  resolvePhotoAcceptContentType,
  toCropSeasonLookupOptions,
  toPlantingRowLookupOptions,
  toPlantLookupOptions,
} from '@core/care-tasks/utils/care-task.util';
import { toZoneLookupOptions } from '@core/crop-seasons/utils/crop-season.util';
import { toInventoryItemLookupOptions } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

const DEFAULT_FILTERS: CareTaskFilterState = {
  status: null,
  taskType: null,
  zoneId: null,
  cropSeasonId: null,
  fromDate: null,
  toDate: null,
  isOverdueOnly: false,
};

const DEFAULT_SCHEDULE_FILTERS: CareScheduleFilterState = {
  cropSeasonId: null,
  zoneId: null,
  stageId: null,
  careType: null,
  statuses: [],
  operationalStates: [],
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

const EMPTY_SEASON_LOOKUP: LookupCollectionState<CropSeasonLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_INVENTORY_LOOKUP: LookupCollectionState<InventoryItemLookupOption> = {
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
 * @returns {boolean} True when value is an allowed PageSize.
 */
function isSupportedPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/**
 * Creates a standardized discarded-session failure result without touching UI banners.
 *
 * @returns {CareTaskResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): CareTaskResult<never> {
  return {
    ok: false,
    error: parseCareTaskError({ name: 'SessionDiscardedError' }),
  };
}

/**
 * Builds an HttpContext configured for feature-managed form/inline error handling and ownership checking.
 *
 * @param owns - Optional mounted component ownership predicate verified before deferred error side effects.
 * @returns {HttpContext} Configured Angular HttpContext.
 */
function buildFeatureHttpContext(owns?: () => boolean): HttpContext {
  const ctx = new HttpContext().set(FEATURE_FORM_ERRORS, true);
  if (owns) {
    ctx.set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
  return ctx;
}

/**
 * Coordinates orchard care task schedule listing (`UC-051`), routine task creation (`UC-052`),
 * detail loading (`UC-053`), detail/note updates (`UC-053`), rescheduling (`UC-054`),
 * cancellation (`UC-055`), and cascading lookups with strict `OrchardContextService`,
 * `sessionEpoch`, and `orchardId` race safety.
 */
@Injectable({ providedIn: 'root' })
export class CareTaskService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private listToken = 0;
  private zonesToken = 0;
  private allSeasonsToken = 0;
  private activeSeasonsToken = 0;
  private seasonDetailToken = 0;
  private rowsToken = 0;
  private plantsToken = 0;
  private inventoryToken = 0;
  private detailToken = 0;
  private scheduleToken = 0;
  private scheduleStagesToken = 0;
  private invitationToken = 0;
  private rejoinRequestsToken = 0;
  private laborCostToken = 0;
  private pendingMutations = 0;
  private activePhotoUploads = 0;

  private readonly _items = signal<CareTaskSummaryDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filters = signal<CareTaskFilterState>(DEFAULT_FILTERS);
  private readonly _loading = signal(false);
  private readonly _loadError = signal<CareTaskFailure | null>(null);
  private readonly _scheduleData = signal<CareScheduleResponseDto | null>(null);
  private readonly _schedulePageIndex = signal(0);
  private readonly _schedulePageSize = signal<PageSize>(12);
  private readonly _scheduleFilters = signal<CareScheduleFilterState>(DEFAULT_SCHEDULE_FILTERS);
  private readonly _scheduleLoading = signal(false);
  private readonly _scheduleError = signal<CareTaskFailure | null>(null);
  private readonly _scheduleStages = signal<readonly CropSeasonStageLookupOption[]>([]);
  private readonly _scheduleStagesLoading = signal(false);
  private readonly _saving = signal(false);
  private readonly _uploadingPhotos = signal(false);
  private readonly _orchardState = signal<CareTaskOrchardState>('idle');
  private readonly _zones = signal<LookupCollectionState<ZoneLookupOption>>(EMPTY_ZONE_LOOKUP);
  private readonly _allCropSeasons =
    signal<LookupCollectionState<CropSeasonLookupOption>>(EMPTY_SEASON_LOOKUP);
  private readonly _activeCropSeasons =
    signal<LookupCollectionState<CropSeasonLookupOption>>(EMPTY_SEASON_LOOKUP);
  private readonly _inventoryItems =
    signal<LookupCollectionState<InventoryItemLookupOption>>(EMPTY_INVENTORY_LOOKUP);

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filters = this._filters.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly scheduleData = this._scheduleData.asReadonly();
  readonly schedulePageIndex = this._schedulePageIndex.asReadonly();
  readonly schedulePageSize = this._schedulePageSize.asReadonly();
  readonly scheduleFilters = this._scheduleFilters.asReadonly();
  readonly scheduleLoading = this._scheduleLoading.asReadonly();
  readonly scheduleError = this._scheduleError.asReadonly();
  readonly scheduleStages = this._scheduleStages.asReadonly();
  readonly scheduleStagesLoading = this._scheduleStagesLoading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly uploadingPhotos = this._uploadingPhotos.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardId = computed(() => this.context.orchardId());
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');
  readonly zones = this._zones.asReadonly();
  readonly allCropSeasons = this._allCropSeasons.asReadonly();
  readonly activeCropSeasons = this._activeCropSeasons.asReadonly();
  readonly inventoryItems = this._inventoryItems.asReadonly();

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
   * Synchronizes service state and request generation tokens when the session epoch or active orchard changes.
   * Clears stale caches immediately so out-of-order responses from previous orchards/sessions are discarded.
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
      this.zonesToken++;
      this.allSeasonsToken++;
      this.activeSeasonsToken++;
      this.seasonDetailToken++;
      this.rowsToken++;
      this.plantsToken++;
      this.inventoryToken++;
      this.detailToken++;
      this.scheduleToken++;
      this.scheduleStagesToken++;
      this.invitationToken++;
      this.rejoinRequestsToken++;
      this.laborCostToken++;
      this.pendingMutations = 0;
      this.activePhotoUploads = 0;
      this._orchardState.set('idle');
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._filters.set(DEFAULT_FILTERS);
      this._loading.set(false);
      this._loadError.set(null);
      this._scheduleData.set(null);
      this._schedulePageIndex.set(0);
      this._schedulePageSize.set(12);
      this._scheduleFilters.set(DEFAULT_SCHEDULE_FILTERS);
      this._scheduleLoading.set(false);
      this._scheduleError.set(null);
      this._scheduleStages.set([]);
      this._scheduleStagesLoading.set(false);
      this._saving.set(false);
      this._uploadingPhotos.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._allCropSeasons.set(EMPTY_SEASON_LOOKUP);
      this._activeCropSeasons.set(EMPTY_SEASON_LOOKUP);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.listToken++;
      this.zonesToken++;
      this.allSeasonsToken++;
      this.activeSeasonsToken++;
      this.seasonDetailToken++;
      this.rowsToken++;
      this.plantsToken++;
      this.inventoryToken++;
      this.detailToken++;
      this.scheduleToken++;
      this.scheduleStagesToken++;
      this.invitationToken++;
      this.rejoinRequestsToken++;
      this.laborCostToken++;
      this.activePhotoUploads = 0;
      this._uploadingPhotos.set(false);
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._filters.set(DEFAULT_FILTERS);
      this._loading.set(false);
      this._loadError.set(null);
      this._scheduleData.set(null);
      this._schedulePageIndex.set(0);
      this._scheduleFilters.set(DEFAULT_SCHEDULE_FILTERS);
      this._scheduleLoading.set(false);
      this._scheduleError.set(null);
      this._scheduleStages.set([]);
      this._scheduleStagesLoading.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._allCropSeasons.set(EMPTY_SEASON_LOOKUP);
      this._activeCropSeasons.set(EMPTY_SEASON_LOOKUP);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Checks whether captured session epoch, active orchard ID, and optional component ownership remain current.
   *
   * @param capturedEpoch - Session epoch captured before starting an async operation.
   * @param capturedOrchardId - Active orchard ID captured before starting an async operation.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {boolean} True when still valid to commit state updates.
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
   * Initializes orchard context, filter lookups (zones and crop seasons), and the initial schedule page.
   *
   * @param initialFilters - Optional pre-seeded filters (such as `?cropSeasonId=` from query params).
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once bootstrap and initial schedule loads settle.
   */
  init(
    initialFilters?: Partial<CareTaskFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(false, initialFilters, initialPage);
  }

  /**
   * Retries orchard context initialization after a bootstrap failure and reloads schedule/lookups.
   *
   * @param initialFilters - Optional pre-seeded filters preserved across retry.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once retry and list loading settle.
   */
  retryContext(
    initialFilters?: Partial<CareTaskFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(true, initialFilters, initialPage);
  }

  /**
   * Ensures the owner orchard context is ready without reloading the paginated care task list.
   *
   * @param retry - Whether to bypass cached context via `OrchardContextService.retry()`.
   * @returns {Promise<string | null>} Active orchard UUID, or null when unavailable/discarded.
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
   * Coordinates orchard bootstrap prior to loading zones, crop seasons, and the first schedule page.
   *
   * @param retry - Whether to force retrying orchard context bootstrap.
   * @param initialFilters - Optional initial filter overrides.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes when initial list loading finishes or exits on context error.
   */
  private async initializeAndLoadList(
    retry: boolean,
    initialFilters?: Partial<CareTaskFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    const ready = this.ensureOrchardReady(retry);
    void this.setFilters({ ...DEFAULT_FILTERS, ...initialFilters }, initialPage);
    if (!(await ready)) return;
    await Promise.all([this.ensureZones(), this.ensureAllCropSeasons(), this.load()]);
  }

  /**
   * Loads the current page of orchard care tasks while guarding against stale out-of-order responses.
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
        careTasksGetPaged,
        buildCareTasksPagedQuery(orchardId, this._filters(), this._pageIndex(), this._pageSize()),
        buildFeatureHttpContext(),
      );

      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }

      this._orchardState.set('ready');
      this._items.set(response.items);
      this._totalCount.set(response.metadata.totalCount);

      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const parsed = parseCareTaskError(err);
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
   * Applies schedule list filters, resets pagination to page 0, and reloads care tasks.
   *
   * @param filters - Normalized care task filter state.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes once filtered page loading finishes.
   */
  setFilters(filters: CareTaskFilterState, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filters.set({
      status: filters.status ?? null,
      taskType: filters.taskType ?? null,
      zoneId:
        typeof filters.zoneId === 'string' && filters.zoneId.trim().length > 0
          ? filters.zoneId.trim()
          : null,
      cropSeasonId:
        typeof filters.cropSeasonId === 'string' && filters.cropSeasonId.trim().length > 0
          ? filters.cropSeasonId.trim()
          : null,
      fromDate:
        typeof filters.fromDate === 'string' && filters.fromDate.trim().length > 0
          ? filters.fromDate.trim()
          : null,
      toDate:
        typeof filters.toDate === 'string' && filters.toDate.trim().length > 0
          ? filters.toDate.trim()
          : null,
      isOverdueOnly: filters.isOverdueOnly === true,
    });
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isSupportedPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Applies pagination updates and reloads the target care task page.
   *
   * @param event - Zero-based pagination event from `app-pagination`.
   * @returns {Promise<void>} Completes once the requested page loads.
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
   * Initializes orchard context, filter lookups, optional stage lookup, and the consolidated
   * Care Schedule timeline (`UC-051`).
   *
   * @param initialFilters - Optional pre-seeded filters (such as `?cropSeasonId=` & `?stageId=`).
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once bootstrap and initial timeline loading settle.
   */
  initCareSchedule(
    initialFilters?: Partial<CareScheduleFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadSchedule(false, initialFilters, initialPage);
  }

  /**
   * Retries orchard context initialization and reloads the Care Schedule timeline (`UC-051`).
   *
   * @param initialFilters - Optional pre-seeded filters preserved across retry.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once retry and timeline loading settle.
   */
  retryCareScheduleContext(
    initialFilters?: Partial<CareScheduleFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadSchedule(true, initialFilters, initialPage);
  }

  /**
   * Coordinates orchard bootstrap prior to loading zones, crop seasons, optional season stages,
   * and the first Care Schedule timeline page.
   *
   * @param retry - Whether to force retrying orchard context bootstrap.
   * @param initialFilters - Optional initial timeline filter overrides.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once initial timeline loading finishes or exits on context error.
   */
  private async initializeAndLoadSchedule(
    retry: boolean,
    initialFilters?: Partial<CareScheduleFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    const ready = this.ensureOrchardReady(retry);
    const filters = { ...DEFAULT_SCHEDULE_FILTERS, ...initialFilters };
    void this.setScheduleFilters(filters, initialPage);
    if (!(await ready)) return;
    await Promise.all([
      this.ensureZones(),
      this.ensureAllCropSeasons(),
      this.loadScheduleStages(this._scheduleFilters().cropSeasonId),
      this.loadCareSchedule(),
    ]);
  }

  /**
   * Loads the consolidated Care Schedule timeline (`UC-051`), routing to `cropSeasonsGetCareSchedule`
   * when `cropSeasonId` is active or `orchardsGetCareSchedule` for the whole orchard, while guarding
   * against stale out-of-order responses and handling `503 CareSchedule.ConsistentReadUnavailable`.
   *
   * @returns {Promise<void>} Completes once timeline state updates or stale response is discarded.
   */
  async loadCareSchedule(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.scheduleToken;
    if (!orchardId) {
      return;
    }

    this._scheduleLoading.set(true);
    this._scheduleError.set(null);
    let reloadLastPage = false;

    try {
      const filters = this._scheduleFilters();
      const pageIndex = this._schedulePageIndex();
      const pageSize = this._schedulePageSize();

      const response = filters.cropSeasonId
        ? await this.api.invoke(
            cropSeasonsGetCareSchedule,
            buildCropSeasonCareScheduleQuery(filters.cropSeasonId, filters, pageIndex, pageSize),
            buildFeatureHttpContext(),
          )
        : await this.api.invoke(
            orchardsGetCareSchedule,
            buildOrchardCareScheduleQuery(orchardId, filters, pageIndex, pageSize),
            buildFeatureHttpContext(),
          );

      if (token !== this.scheduleToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }

      this._orchardState.set('ready');
      this._scheduleData.set(response);

      const items = response.pagedTimeline?.items ?? [];
      const totalCount = response.pagedTimeline?.metadata?.totalCount ?? 0;
      const lastPage = Math.max(0, Math.ceil(totalCount / this._schedulePageSize()) - 1);
      if (items.length === 0 && this._schedulePageIndex() > lastPage) {
        this._schedulePageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.scheduleToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      } else if (parsed.kind !== 'discarded') {
        this._scheduleError.set(parsed);
      }
    } finally {
      if (token === this.scheduleToken && this.isOperationCurrent(epoch, orchardId)) {
        this._scheduleLoading.set(false);
      }
    }

    if (reloadLastPage) {
      await this.loadCareSchedule();
    }
  }

  /**
   * Resolves visible pending task names in batches from planned timeline entries.
   * @param rows - Visible care task summaries needing an action name.
   * @param owns - Whether the page still owns this lookup.
   * @returns {Promise<ReadonlyMap<string, string>>} Names keyed by the pending task ID.
   */
  async getPendingTaskNames(
    rows: readonly CareTaskSummaryDto[],
    owns: () => boolean,
  ): Promise<ReadonlyMap<string, string>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const names = new Map<string, string>();
    const remaining = new Set(rows.map((row) => row.id));
    if (!orchardId || remaining.size === 0) {
      return names;
    }

    const dates = rows
      .map((row) => row.expectedDate)
      .filter(isValidCalendarDateString)
      .sort();
    const hasCompleteDates = dates.length === rows.length;
    /** Confirms that the page and orchard still own the enrichment results. */
    const isCurrent = (): boolean => owns() && this.isOperationCurrent(epoch, orchardId);
    let hasNextPage = true;
    for (let pageNumber = 1; hasNextPage && remaining.size > 0 && isCurrent(); pageNumber++) {
      try {
        const response = await this.api.invoke(
          orchardsGetCareSchedule,
          {
            orchardId,
            status: 'Planned',
            fromDate: hasCompleteDates ? dates[0] : undefined,
            toDate: hasCompleteDates ? dates.at(-1) : undefined,
            pageNumber,
            pageSize: CARE_TASK_LIMITS.lookupPageSize,
          },
          buildFeatureHttpContext(isCurrent),
        );
        if (!isCurrent()) {
          break;
        }
        for (const item of response.pagedTimeline?.items ?? []) {
          const id = item.pendingCareTaskId;
          const name = item.careActionName;
          if (id && name?.trim() && remaining.delete(id)) {
            names.set(id, name);
          }
        }
        hasNextPage = response.pagedTimeline?.metadata?.hasNextPage === true;
      } catch {
        break;
      }
    }
    return isCurrent() ? names : new Map();
  }

  /**
   * Updates Care Schedule timeline filters, resets pagination to page 0, and reloads the timeline (`UC-051`).
   *
   * @param filters - Normalized Care Schedule filter state.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes once timeline refresh finishes.
   */
  setScheduleFilters(filters: CareScheduleFilterState, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    const normalizeId = (val: string | null): string | null =>
      typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
    const normalizedCropSeasonId = normalizeId(filters.cropSeasonId);
    this._scheduleFilters.set({
      cropSeasonId: normalizedCropSeasonId,
      zoneId: normalizeId(filters.zoneId),
      stageId: normalizedCropSeasonId ? normalizeId(filters.stageId) : null,
      careType: filters.careType,
      statuses: [...filters.statuses],
      operationalStates: [...filters.operationalStates],
      fromDate: normalizeId(filters.fromDate),
      toDate: normalizeId(filters.toDate),
    });
    this._schedulePageIndex.set(page?.pageIndex ?? 0);
    if (page && isSupportedPageSize(page.pageSize)) this._schedulePageSize.set(page.pageSize);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.loadCareSchedule();
  }

  /**
   * Updates Care Schedule pagination and reloads the requested timeline page (`UC-051`).
   *
   * @param event - Zero-based pagination event from `app-pagination`.
   * @returns {Promise<void>} Completes once requested timeline page settles.
   */
  setSchedulePage(event: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._schedulePageIndex.set(event.pageIndex);
    if (isSupportedPageSize(event.pageSize)) {
      this._schedulePageSize.set(event.pageSize);
    }
    return this._orchardState() === 'loading' ? Promise.resolve() : this.loadCareSchedule();
  }

  /**
   * Loads seasonal stages for the timeline `stageId` filter when a crop season is selected (`UC-051`).
   *
   * @param cropSeasonId - Selected crop season UUID or null to clear stage options.
   * @returns {Promise<void>} Completes once stage options settle or clear.
   */
  async loadScheduleStages(cropSeasonId: string | null): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.scheduleStagesToken;
    const trimmed = typeof cropSeasonId === 'string' ? cropSeasonId.trim() : '';
    if (!orchardId || !trimmed) {
      this._scheduleStages.set([]);
      this._scheduleStagesLoading.set(false);
      return;
    }

    this._scheduleStagesLoading.set(true);
    try {
      const season = await this.api.invoke(
        cropSeasonsGetById,
        { id: trimmed },
        buildFeatureHttpContext(),
      );
      if (token !== this.scheduleStagesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._scheduleStages.set(extractCropSeasonStageOptions(season));
    } catch {
      if (token !== this.scheduleStagesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._scheduleStages.set([]);
    } finally {
      if (token === this.scheduleStagesToken && this.isOperationCurrent(epoch, orchardId)) {
        this._scheduleStagesLoading.set(false);
      }
    }
  }

  /**
   * Ensures all orchard zones are loaded for the active orchard.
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
   * Forces reloading orchard zones via `orchardsGetAllZones` scoped to the active orchard ID.
   *
   * @returns {Promise<void>} Completes once zone lookup settles or is discarded.
   */
  async reloadZones(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.zonesToken;
    this._zones.set({ ...EMPTY_ZONE_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(orchardsGetAllZones, { orchardId });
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
   * Ensures crop seasons (all statuses) are loaded for schedule filtering.
   *
   * @returns {Promise<void>} Completes once crop season filter lookup settles.
   */
  ensureAllCropSeasons(): Promise<void> {
    this.synchronizeSession();
    if (this._allCropSeasons().loaded || this._allCropSeasons().loading) {
      return Promise.resolve();
    }
    return this.reloadAllCropSeasons();
  }

  /**
   * Forces reloading crop seasons (`Active` & `Closed`) scoped to the active orchard for list filtering.
   *
   * @returns {Promise<void>} Completes once lookup settles or is discarded.
   */
  async reloadAllCropSeasons(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.allSeasonsToken;
    this._allCropSeasons.set({ ...EMPTY_SEASON_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(cropSeasonsGetPaged, {
        memberOrchardId: orchardId,
        pageNumber: 1,
        pageSize: CARE_TASK_LIMITS.lookupPageSize,
      });
      if (token !== this.allSeasonsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._allCropSeasons.set({
        options: toCropSeasonLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.allSeasonsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._allCropSeasons.set({ ...EMPTY_SEASON_LOOKUP, failed: true });
    }
  }

  /**
   * Ensures active crop seasons are loaded for creating new routine care tasks (`UC-052`).
   *
   * @returns {Promise<void>} Completes once active crop seasons lookup settles.
   */
  ensureActiveCropSeasons(): Promise<void> {
    this.synchronizeSession();
    if (this._activeCropSeasons().loaded || this._activeCropSeasons().loading) {
      return Promise.resolve();
    }
    return this.reloadActiveCropSeasons();
  }

  /**
   * Forces reloading `Active` crop seasons for routine task creation (`CareTask.CropSeasonNotActive` guard).
   *
   * @returns {Promise<void>} Completes once lookup settles or is discarded.
   */
  async reloadActiveCropSeasons(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.activeSeasonsToken;
    this._activeCropSeasons.set({ ...EMPTY_SEASON_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(cropSeasonsGetPaged, {
        memberOrchardId: orchardId,
        status: 'Active',
        pageNumber: 1,
        pageSize: CARE_TASK_LIMITS.lookupPageSize,
      });
      if (token !== this.activeSeasonsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._activeCropSeasons.set({
        options: toCropSeasonLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.activeSeasonsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._activeCropSeasons.set({ ...EMPTY_SEASON_LOOKUP, failed: true });
    }
  }

  /**
   * Ensures active orchard inventory items are loaded for planned resource selection.
   *
   * @returns {Promise<void>} Completes once inventory lookup settles.
   */
  ensureInventoryItems(): Promise<void> {
    this.synchronizeSession();
    if (this._inventoryItems().loaded || this._inventoryItems().loading) {
      return Promise.resolve();
    }
    return this.reloadInventoryItems();
  }

  /**
   * Forces reloading active orchard inventory items (`status: 'Active'`).
   *
   * @returns {Promise<void>} Completes once inventory fetch settles or is discarded.
   */
  async reloadInventoryItems(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.inventoryToken;
    this._inventoryItems.set({ ...EMPTY_INVENTORY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(inventoryItemsGetItems, {
        orchardId,
        pageNumber: 1,
        pageSize: CARE_TASK_LIMITS.lookupPageSize,
        status: 'Active',
      });
      if (token !== this.inventoryToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._inventoryItems.set({
        options: toInventoryItemLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.inventoryToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._inventoryItems.set({ ...EMPTY_INVENTORY_LOOKUP, failed: true });
    }
  }

  /**
   * Fetches a crop season's stages and expected care items (`GET /api/crop-seasons/{id}`)
   * with generation and session/orchard race protection.
   *
   * @param cropSeasonId - Selected crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CropSeasonDetailDto>>} Crop season detail or classified failure.
   */
  async getCropSeasonById(
    cropSeasonId: string,
    owns?: () => boolean,
  ): Promise<CareTaskResult<CropSeasonDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.seasonDetailToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetById,
        { id: cropSeasonId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.seasonDetailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.seasonDetailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Fetches planting rows belonging to a zone (`GET /api/orchards/{orchardId}/zones/{zoneId}/rows`)
   * with generation and session/orchard race safety.
   *
   * @param zoneId - Selected zone UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @param pageNumber - One-based lookup page.
   * @returns {Promise<CareTaskResult<{ readonly options: readonly PlantingRowLookupOption[]; readonly truncated: boolean }>>}
   *   Row lookup options and truncation indicator, or classified failure.
   */
  async loadPlantingRows(
    zoneId: string,
    owns?: () => boolean,
    pageNumber = 1,
  ): Promise<
    CareTaskResult<{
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
          pageNumber,
          pageSize: CARE_TASK_LIMITS.lookupPageSize,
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
          truncated:
            res.metadata.totalCount >
            (pageNumber - 1) * CARE_TASK_LIMITS.lookupPageSize + res.items.length,
        },
      };
    } catch (err: unknown) {
      if (token !== this.rowsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Searches active plants (`GET /api/orchardmap/search`) filtered by optional zone, row, and search term,
   * preserving `truncatedTypes.includes('Plant')` alerts and enforcing generation/session race safety.
   *
   * @param query - Optional ZoneId, RowId, and SearchTerm filters.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<PlantSearchLookupResult>>} Matched active plant options and truncation flag.
   */
  async searchActivePlants(
    query: {
      readonly zoneId?: string | null;
      readonly rowId?: string | null;
      readonly searchTerm?: string | null;
    },
    owns?: () => boolean,
  ): Promise<CareTaskResult<PlantSearchLookupResult>> {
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
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Creates a new routine care task (`POST /api/care-tasks`).
   *
   * @param body - Validated `CreateRoutineCareTaskRequestDto`.
   * @param plannedResourceSnapshot - Submit-time row UID snapshot for resource error mapping.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CreateCareTaskResponseDto>>} Creation response or classified failure.
   */
  createRoutine(
    body: CreateRoutineCareTaskRequestDto,
    plannedResourceSnapshot: readonly PlannedResourceSnapshotKey[],
    owns?: () => boolean,
  ): Promise<CareTaskResult<CreateCareTaskResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksCreateRoutine, { body }, buildFeatureHttpContext(owns)),
      { plannedResourceSnapshot, dateFieldName: 'executionDate' },
      owns,
    );
  }

  /**
   * Schedules an existing mandatory care task using its latest concurrency token.
   *
   * @param id - UUID of the pending care task.
   * @param body - Validated schedule request from the owner.
   * @param plannedResourceSnapshot - Submit-time resource row keys for validation mapping.
   * @param owns - Optional predicate for the route, task, and orchard that initiated the request.
   * @returns {Promise<CareTaskResult<CreateCareTaskResponseDto>>} Schedule response or classified failure.
   */
  async schedule(
    id: string,
    body: ScheduleCareTaskRequestDto,
    plannedResourceSnapshot: readonly PlannedResourceSnapshotKey[],
    owns?: () => boolean,
  ): Promise<CareTaskResult<CreateCareTaskResponseDto>> {
    const result = await this.runMutation(
      () => this.api.invoke(careTasksSchedule, { id, body }, buildFeatureHttpContext(owns)),
      { plannedResourceSnapshot, dateFieldName: 'executionDate' },
      owns,
    );
    if (result.ok) return result;
    const { error } = result;
    if (
      error.errorCode !== API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient &&
      error.errorCode !== API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden
    ) {
      return result;
    }
    return {
      ok: false,
      error: {
        ...error,
        kind: 'error',
        messageKey: getBackendErrorMessageKey(error.errorCode) ?? error.messageKey,
      },
    };
  }

  /**
   * Reads worker updates without changing detail loading or mutation state.
   * @param id - Care task identifier.
   * @param pageNumber - One-based page in server order.
   * @param owns - Current panel request ownership predicate.
   * @returns {Promise<CareTaskResult<ProgressPage>>} Progress page or classified failure.
   */
  async getProgressUpdates(
    id: string,
    pageNumber = 1,
    owns?: () => boolean,
  ): Promise<CareTaskResult<ProgressPage>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) return discardedResult();

    try {
      const value = await this.api.invoke(
        careTasksGetProgressUpdates,
        { id, pageNumber, pageSize: 12 },
        buildFeatureHttpContext(owns),
      );
      if (!this.isOperationCurrent(epoch, orchardId, owns)) return discardedResult();
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) return discardedResult();
      return { ok: false, error: parseCareTaskError(err) };
    }
  }

  /**
   * Fetches full details and planned/reserved resources for a care task (`GET /api/care-tasks/{id}`).
   *
   * @param id - Care task UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CareTaskDetailDto>>} Care task detail DTO or classified failure.
   */
  async getById(id: string, owns?: () => boolean): Promise<CareTaskResult<CareTaskDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(careTasksGetById, { id }, buildFeatureHttpContext(owns));
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Updates execution method, instructions, notes, and planned resources of a `Scheduled` care task
   * (`PUT /api/care-tasks/{id}/details`).
   *
   * @param id - Care task UUID.
   * @param body - Request payload including latest `rowVersion`.
   * @param plannedResourceSnapshot - Submit-time row UID snapshot for resource error mapping.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<UpdateCareTaskDetailsResponseDto>>} Response or classified failure.
   */
  updateDetails(
    id: string,
    body: UpdateCareTaskDetailsRequestDto,
    plannedResourceSnapshot: readonly PlannedResourceSnapshotKey[],
    owns?: () => boolean,
  ): Promise<CareTaskResult<UpdateCareTaskDetailsResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksUpdateDetails, { id, body }, buildFeatureHttpContext(owns)),
      { plannedResourceSnapshot },
      owns,
    );
  }

  /**
   * Updates notes on a non-terminal care task (`PATCH /api/care-tasks/{id}/notes`).
   *
   * @param id - Care task UUID.
   * @param body - Notes and latest `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<UpdateCareTaskNotesResponseDto>>} Response or classified failure.
   */
  updateNotes(
    id: string,
    body: UpdateCareTaskNotesRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<UpdateCareTaskNotesResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksUpdateNotes, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Reschedules a `Scheduled` care task (`PATCH /api/care-tasks/{id}/reschedule`).
   *
   * @param id - Care task UUID.
   * @param body - New execution date, optional reason, and latest `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<RescheduleCareTaskResponseDto>>} Response or classified failure.
   */
  reschedule(
    id: string,
    body: RescheduleCareTaskRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<RescheduleCareTaskResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksReschedule, { id, body }, buildFeatureHttpContext(owns)),
      { dateFieldName: 'newExecutionDate' },
      owns,
    );
  }

  /**
   * Cancels a `Scheduled` or `InProgress` care task with a mandatory reason (`POST /api/care-tasks/{id}/cancel`).
   *
   * @param id - Care task UUID.
   * @param body - Cancellation reason and latest `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CancelCareTaskResponseDto>>} Response or classified failure.
   */
  cancel(
    id: string,
    body: CancelCareTaskRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<CancelCareTaskResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksCancel, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Transitions a `Scheduled` care task to `InProgress` (`POST /api/care-tasks/{id}/start`, `UC-057`).
   *
   * @param id - Care task UUID.
   * @param rowVersion - Latest concurrency token.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CareTaskActionResponseDto>>} Action response or classified failure.
   */
  startTask(
    id: string,
    rowVersion: string,
    owns?: () => boolean,
  ): Promise<CareTaskResult<CareTaskActionResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksStart,
          { id, body: { rowVersion } },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Uploads a private completion photo using `multipart/form-data` and a caller-provided UUIDv4 `Idempotency-Key`
   * (`POST /api/care-tasks/{id}/photos`, `UC-057`).
   *
   * @param id - Care task UUID.
   * @param file - Validated image `Blob` / `File`.
   * @param idempotencyKey - Stable per-attempt UUIDv4 `Idempotency-Key`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<AttachmentDto>>} Staged photo attachment DTO or classified failure.
   */
  async uploadPhoto(
    id: string,
    file: Blob,
    idempotencyKey: string,
    owns?: () => boolean,
  ): Promise<CareTaskResult<AttachmentDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.activePhotoUploads++;
    this._uploadingPhotos.set(true);

    try {
      const attachment = await this.api.invoke(
        careTasksUploadPhoto,
        {
          id,
          'Idempotency-Key': idempotencyKey,
          body: { file },
        },
        buildFeatureHttpContext(owns),
      );
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value: attachment };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    } finally {
      if (epoch === this.authService.sessionEpoch() && orchardId === this.context.orchardId()) {
        this.activePhotoUploads = Math.max(0, this.activePhotoUploads - 1);
        if (this.activePhotoUploads === 0) {
          this._uploadingPhotos.set(false);
        }
      }
    }
  }

  /**
   * Fetches an authenticated private completion photo as a `Blob` (`GET /api/care-tasks/{id}/photos/{photoId}`),
   * selecting the OpenAPI `Accept` variant matching `contentType` and safely parsing `Blob` ProblemDetails errors.
   *
   * @param id - Care task UUID.
   * @param photoId - Completion photo attachment UUID.
   * @param contentType - Photo MIME content type (`image/jpeg | image/png | image/webp`).
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<Blob>>} Downloaded image `Blob` or classified failure.
   */
  async getPhotoBlob(
    id: string,
    photoId: string,
    contentType: string | null | undefined,
    owns?: () => boolean,
  ): Promise<CareTaskResult<Blob>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    const accept = resolvePhotoAcceptContentType(contentType);
    const context = buildFeatureHttpContext(owns);

    try {
      let blob: Blob;
      if (accept === 'image/png') {
        blob = await this.api.invoke(careTasksGetPhoto$Png, { id, photoId }, context);
      } else if (accept === 'image/webp') {
        blob = await this.api.invoke(careTasksGetPhoto$Webp, { id, photoId }, context);
      } else {
        blob = await this.api.invoke(careTasksGetPhoto$Jpeg, { id, photoId }, context);
      }
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value: blob };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = await parseCareTaskBlobError(err);
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Submits an `InProgress` care task completion report with `1..10` staged photo attachment IDs
   * (`POST /api/care-tasks/{id}/complete`, `UC-057`).
   *
   * @param id - Care task UUID.
   * @param body - Photo attachment IDs, optional completion notes, and latest `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CareTaskActionResponseDto>>} Action response or classified failure.
   */
  completeTask(
    id: string,
    body: CompleteCareTaskRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<CareTaskActionResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksComplete, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Requests rework on a `Completed` care task with a mandatory reason (`POST /api/care-tasks/{id}/rework`, `UC-058`).
   *
   * @param id - Care task UUID.
   * @param body - Mandatory rework reason and latest `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CareTaskActionResponseDto>>} Action response or classified failure.
   */
  reworkTask(
    id: string,
    body: RequestCareTaskReworkRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<CareTaskActionResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksRework, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Verifies a `Completed` care task with verified date, labor cost, and material/tool reconciliation
   * (`POST /api/care-tasks/{id}/verify`, `UC-058`).
   *
   * @param id - Care task UUID.
   * @param body - Verification payload including resource reconciliations and latest `rowVersion`.
   * @param verifiedResourceIds - Submit-time `inventoryItemId` sequence for indexed error attribution.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<CareTaskActionResponseDto>>} Action response or classified failure.
   */
  verifyTask(
    id: string,
    body: VerifyCareTaskRequestDto,
    verifiedResourceIds: readonly string[],
    owns?: () => boolean,
  ): Promise<CareTaskResult<CareTaskActionResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(careTasksVerify, { id, body }, buildFeatureHttpContext(owns)),
      { verifiedResourceIds, dateFieldName: 'actualVerifiedDate' },
      owns,
    );
  }

  /**
   * Loads the active worker invitation state for a `Worker` care task (`GET /api/care-tasks/{id}/worker-invitation`, `UC-056`).
   * `404 WorkerPortal.InvitationNotFound` returns `error.kind === 'invitationNotFound'` for silent empty UI.
   *
   * @param id - Care task UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerInvitationResponseDto>>} Active invitation DTO or classified failure.
   */
  async getWorkerInvitation(
    id: string,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerInvitationResponseDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.invitationToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        careTasksGetWorkerInvitation,
        { id },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.invitationToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.invitationToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Creates or returns the active worker portal invitation link (`POST /api/care-tasks/{id}/worker-invitation`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param rowVersion - Latest care task concurrency token.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerInvitationResponseDto>>} Invitation DTO or classified failure.
   */
  createOrReturnWorkerInvitation(
    id: string,
    rowVersion: string | null,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerInvitationResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksCreateOrReturnWorkerInvitation,
          { id, body: { rowVersion } },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Revokes the active worker portal invitation (`POST /api/care-tasks/{id}/worker-invitation/revoke`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param rowVersion - Latest care task concurrency token.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<RevokeWorkerInvitationResponseDto>>} Revocation DTO or classified failure.
   */
  revokeWorkerInvitation(
    id: string,
    rowVersion: string | null,
    owns?: () => boolean,
  ): Promise<CareTaskResult<RevokeWorkerInvitationResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksRevokeWorkerInvitation,
          { id, body: { rowVersion } },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Loads paginated worker rejoin requests via `invoke$Response` so the required `X-Task-RowVersion`
   * response header is preserved even when `items` is empty (`GET /api/care-tasks/{id}/worker-rejoin-requests`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param pageNumber - 1-based page number.
   * @param pageSize - Requested page size (`1..100`).
   * @param fallbackDetailRowVersion - Caller's latest known `CareTaskDetailDto.rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerRejoinRequestsPageResult>>} Paginated items and extracted `taskRowVersion`.
   */
  async getWorkerRejoinRequests(
    id: string,
    pageNumber = 1,
    pageSize: number = CARE_TASK_EXECUTION_LIMITS.rejoinQueuePageSize,
    fallbackDetailRowVersion?: string | null,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerRejoinRequestsPageResult>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.rejoinRequestsToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const response = await this.api.invoke$Response(
        careTasksGetWorkerRejoinRequests,
        { id, pageNumber, pageSize },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.rejoinRequestsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const taskRowVersion = extractTaskRowVersionFromRejoinResponse(
        response.headers,
        response.body.items,
        fallbackDetailRowVersion,
      );
      return {
        ok: true,
        value: {
          page: response.body,
          taskRowVersion,
        },
      };
    } catch (err: unknown) {
      if (token !== this.rejoinRequestsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Reserves an owner-controlled rejoin admission seat (`POST /api/care-tasks/{id}/worker-rejoin-admission-reservations`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param body - Admission receipt ID and latest `taskRowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerRejoinAdmissionReservationDto>>} Reservation DTO or classified failure.
   */
  reserveWorkerRejoinAdmission(
    id: string,
    body: ReserveWorkerRejoinAdmissionRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerRejoinAdmissionReservationDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksReserveWorkerRejoinAdmission,
          { id, body },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Approves a pending worker rejoin request with dual concurrency tokens and selected worker ID
   * (`POST /api/care-tasks/{id}/worker-rejoin-requests/{requestId}/approve`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param requestId - Rejoin request UUID.
   * @param body - Selected worker UUID plus `requestRowVersion` and `taskRowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerRejoinDecisionResponseDto>>} Decision DTO or classified failure.
   */
  approveWorkerRejoinRequest(
    id: string,
    requestId: string,
    body: ApproveWorkerRejoinRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerRejoinDecisionResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksApproveWorkerRejoinRequest,
          { id, requestId, body },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Denies a pending worker rejoin request with dual concurrency tokens
   * (`POST /api/care-tasks/{id}/worker-rejoin-requests/{requestId}/deny`, `UC-056`).
   *
   * @param id - Care task UUID.
   * @param requestId - Rejoin request UUID.
   * @param body - Dual concurrency tokens (`requestRowVersion` and `taskRowVersion`).
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<WorkerRejoinDecisionResponseDto>>} Decision DTO or classified failure.
   */
  denyWorkerRejoinRequest(
    id: string,
    requestId: string,
    body: DenyWorkerRejoinRequestDto,
    owns?: () => boolean,
  ): Promise<CareTaskResult<WorkerRejoinDecisionResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          careTasksDenyWorkerRejoinRequest,
          { id, requestId, body },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Fetches task worker participation and recorded labor cost (`GET /api/orchards/{orchardId}/care-tasks/{taskId}/labor-cost`)
   * to supply `selectedWorkerId` candidates for rejoin approval and labor cost hints for verification.
   *
   * @param taskId - Care task UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<TaskLaborCostDto>>} Task labor cost DTO or classified failure.
   */
  async getLaborCost(
    taskId: string,
    owns?: () => boolean,
  ): Promise<CareTaskResult<TaskLaborCostDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.laborCostToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        careTasksGetLaborCost,
        { orchardId, taskId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.laborCostToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.laborCostToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Executes a care task write operation while guarding `saving`, `sessionEpoch`,
   * active `orchardId`, and ownership across `await`.
   *
   * @param operation - Asynchronous API mutation callback.
   * @param errorOptions - Optional error attribution hints (resource snapshot or date field).
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CareTaskResult<T>>} Mutation result or structured failure.
   */
  private async runMutation<T>(
    operation: () => Promise<T>,
    errorOptions?: {
      readonly plannedResourceSnapshot?: readonly PlannedResourceSnapshotKey[];
      readonly verifiedResourceIds?: readonly string[];
      readonly dateFieldName?: 'executionDate' | 'newExecutionDate' | 'actualVerifiedDate';
    },
    owns?: () => boolean,
  ): Promise<CareTaskResult<T>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await operation();
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCareTaskError(err, errorOptions);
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
}
