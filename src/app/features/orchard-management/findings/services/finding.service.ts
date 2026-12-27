import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { findingsCorrect } from '@api/fn/findings/findings-correct';
import { findingsCancel } from '@api/fn/findings/findings-cancel';
import { CorrectFindingRequest } from '@api/models/correct-finding-request';
import { CancelFindingRequest } from '@api/models/cancel-finding-request';
import { findingsAddObservation } from '@api/fn/findings/findings-add-observation';
import { findingsCreate } from '@api/fn/findings/findings-create';
import { findingsCreateCorrectiveTask } from '@api/fn/findings/findings-create-corrective-task';
import { findingsGetById } from '@api/fn/findings/findings-get-by-id';
import { findingsGetPaged } from '@api/fn/findings/findings-get-paged';
import { findingsGetPhoto$Jpeg } from '@api/fn/findings/findings-get-photo-jpeg';
import { findingsGetPhoto$Png } from '@api/fn/findings/findings-get-photo-png';
import { findingsGetPhoto$Webp } from '@api/fn/findings/findings-get-photo-webp';
import { findingsResolve } from '@api/fn/findings/findings-resolve';
import { findingsUploadPhoto } from '@api/fn/findings/findings-upload-photo';
import { inspectionsGetById } from '@api/fn/inspections/inspections-get-by-id';
import { inspectionsGetPaged } from '@api/fn/inspections/inspections-get-paged';
import { inventoryItemsGetItems } from '@api/fn/inventory-items/inventory-items-get-items';
import { orchardMapSearch, OrchardMapSearch$Params } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { plantsGetById } from '@api/fn/plants/plants-get-by-id';
import { AddFindingObservationRequest } from '@api/models/add-finding-observation-request';
import { CareTaskCreatedResponse as CareTaskCreatedResponseDto } from '@api/models/care-task-created-response';
import { CreateCorrectiveCareTaskRequest } from '@api/models/create-corrective-care-task-request';
import { CreateFindingRequest } from '@api/models/create-finding-request';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { FindingObservationResponse as FindingObservationDto } from '@api/models/finding-observation-response';
import { FindingPhotoAttachmentResponse as FindingPhotoAttachmentDto } from '@api/models/finding-photo-attachment-response';
import { FindingSummaryResponse as FindingSummaryDto } from '@api/models/finding-summary-response';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { ResolveFindingRequest } from '@api/models/resolve-finding-request';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { INSPECTION_FINDING_LIMITS } from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  PlannedResourceSnapshotKey,
  PlantingRowLookupOption,
  PlantSearchLookupResult,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  AbnormalInspectionOption,
  FindingFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '@app/features/orchard-management/models/inspection-finding.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  resolvePhotoAcceptContentType,
  toPlantingRowLookupOptions,
  toPlantLookupOptions,
} from '@core/care-tasks/utils/care-task.util';
import { toZoneLookupOptions } from '@core/crop-seasons/utils/crop-season.util';
import {
  ParseInspectionFindingErrorOptions,
  parseInspectionFindingBlobError,
  parseInspectionFindingError,
} from '@app/features/orchard-management/utils/inspection-finding-error.util';
import {
  buildFindingsPagedQuery,
  normalizeFindingFilterState,
  toAbnormalInspectionOptions,
} from '@app/features/orchard-management/utils/inspection-finding.util';
import { toInventoryItemLookupOptions } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

const DEFAULT_FILTERS: FindingFilterState = {
  status: null,
  isUnresolved: false,
  affectedScope: null,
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

const EMPTY_INVENTORY_LOOKUP: LookupCollectionState<InventoryItemLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_ABNORMAL_INSPECTIONS_LOOKUP: LookupCollectionState<AbnormalInspectionOption> = {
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
 * Creates a standardized discarded-session failure result without modifying UI banners.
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
 * Builds an `HttpContext` configured for feature-managed form errors and ownership checking.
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
 * Coordinates orchard abnormal findings (`UC-064`–`UC-066`):
 * paginated list, creation (with inspection/target cascading lookups), detail fetch,
 * private photo upload (`Idempotency-Key`) and `Blob` download, observations, resolution (`rowVersion` OCC),
 * and corrective care task creation with `shortageWarnings`.
 */
@Injectable({ providedIn: 'root' })
export class FindingService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private listToken = 0;
  private detailToken = 0;
  private zonesToken = 0;
  private inventoryToken = 0;
  private abnormalInspectionsToken = 0;
  private rowsToken = 0;
  private plantsToken = 0;
  private linkedInspectionToken = 0;
  private plantDetailToken = 0;
  private rowAncestorToken = 0;
  private pendingMutations = 0;
  private activePhotoUploads = 0;

  private readonly _items = signal<FindingSummaryDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _filters = signal<FindingFilterState>(DEFAULT_FILTERS);
  private readonly _loading = signal(false);
  private readonly _loadError = signal<InspectionFindingFailure | null>(null);
  private readonly _saving = signal(false);
  private readonly _uploadingPhotos = signal(false);
  private readonly _orchardState = signal<InspectionFindingOrchardState>('idle');
  private readonly _zones = signal<LookupCollectionState<ZoneLookupOption>>(EMPTY_ZONE_LOOKUP);
  private readonly _inventoryItems =
    signal<LookupCollectionState<InventoryItemLookupOption>>(EMPTY_INVENTORY_LOOKUP);
  private readonly _abnormalInspections = signal<LookupCollectionState<AbnormalInspectionOption>>(
    EMPTY_ABNORMAL_INSPECTIONS_LOOKUP,
  );

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly filters = this._filters.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly uploadingPhotos = this._uploadingPhotos.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardId = computed(() => this.context.orchardId());
  readonly ownerEpoch = computed(() =>
    this.authService.sessionState() === 'authenticated' &&
    this.authService.role() === 'OrchardOwner' &&
    this.orchardId()
      ? this.authService.sessionEpoch()
      : null,
  );

  /**
   * Writes an owner correction or cancellation using the reviewed version.
   * @param findingId - Reviewed finding identifier.
   * @param body - Generated request for the selected action.
   * @param owns - Whether the editor still owns the reviewed record.
   * @returns {Promise<InspectionFindingResult<void>>} Write result without a detail payload.
   */
  amend(
    findingId: string,
    body: CorrectFindingRequest | CancelFindingRequest,
    owns: () => boolean,
  ): Promise<InspectionFindingResult<void>> {
    if (this.ownerEpoch() === null || this.saving()) return Promise.resolve(discardedResult());
    return this.runMutation(
      (orchardId) => {
        const context = buildFeatureHttpContext(owns);
        return 'description' in body
          ? this.api.invoke(findingsCorrect, { orchardId, findingId, body }, context)
          : this.api.invoke(findingsCancel, { orchardId, findingId, body }, context);
      },
      undefined,
      owns,
    );
  }
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');
  readonly zones = this._zones.asReadonly();
  readonly inventoryItems = this._inventoryItems.asReadonly();
  readonly abnormalInspections = this._abnormalInspections.asReadonly();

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
   * Synchronizes cached lookups and bumps request generation tokens when epoch or orchard changes.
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
      this.inventoryToken++;
      this.abnormalInspectionsToken++;
      this.rowsToken++;
      this.plantsToken++;
      this.linkedInspectionToken++;
      this.plantDetailToken++;
      this.rowAncestorToken++;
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
      this._saving.set(false);
      this._uploadingPhotos.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
      this._abnormalInspections.set(EMPTY_ABNORMAL_INSPECTIONS_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.listToken++;
      this.detailToken++;
      this.zonesToken++;
      this.inventoryToken++;
      this.abnormalInspectionsToken++;
      this.rowsToken++;
      this.plantsToken++;
      this.linkedInspectionToken++;
      this.plantDetailToken++;
      this.rowAncestorToken++;
      this.activePhotoUploads = 0;
      this._uploadingPhotos.set(false);
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._filters.set(DEFAULT_FILTERS);
      this._loading.set(false);
      this._loadError.set(null);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
      this._abnormalInspections.set(EMPTY_ABNORMAL_INSPECTIONS_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Verifies that captured session epoch, active orchard ID, and optional ownership remain current.
   *
   * @param capturedEpoch - Session epoch captured prior to `await`.
   * @param capturedOrchardId - Active orchard ID captured prior to `await`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {boolean} True when still safe to commit state changes.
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
   * Initializes orchard context and loads the initial page of abnormal findings (`UC-064`).
   *
   * @param initialFilters - Optional pre-seeded filters normalized against filter conflicts.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once bootstrap and initial list loading settle.
   */
  init(initialFilters?: Partial<FindingFilterState>, initialPage?: PageChangeEvent): Promise<void> {
    return this.initializeAndLoadList(false, initialFilters, initialPage);
  }

  /**
   * Retries orchard context initialization after failure and reloads abnormal findings.
   *
   * @param initialFilters - Optional filters preserved across retry.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once retry and list loading settle.
   */
  retryContext(
    initialFilters?: Partial<FindingFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(true, initialFilters, initialPage);
  }

  /**
   * Ensures `OrchardContextService` is initialized and active `orchardId` is resolved.
   *
   * @param retry - Whether to bypass cached context via `OrchardContextService.retry()`.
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
   * Bootstraps orchard context and loads the initial page of findings.
   *
   * @param retry - Whether to call `OrchardContextService.retry()`.
   * @param initialFilters - Optional filter overrides.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once list load settles or exits on context failure.
   */
  private async initializeAndLoadList(
    retry: boolean,
    initialFilters?: Partial<FindingFilterState>,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    const ready = this.ensureOrchardReady(retry);
    void this.setFilters(
      normalizeFindingFilterState({ ...DEFAULT_FILTERS, ...initialFilters }),
      initialPage,
    );
    if (!(await ready)) return;
    await this.load();
  }

  /**
   * Loads the current page of abnormal findings (`GET /api/orchards/{orchardId}/findings`),
   * discarding out-of-order responses and auto-adjusting out-of-range page numbers.
   *
   * @returns {Promise<void>} Completes once list state updates or stale response is discarded.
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
        findingsGetPaged,
        {
          orchardId,
          ...buildFindingsPagedQuery(this._filters(), this._pageIndex(), this._pageSize()),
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
   * Normalizes and applies abnormal finding filters (`Finding.StatusFilter.Conflicting` guard),
   * resets pagination to page 0, and reloads the findings table.
   *
   * @param filters - Requested finding filter state.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes once filtered page loading finishes.
   */
  setFilters(filters: FindingFilterState, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._filters.set(
      normalizeFindingFilterState({
        status: filters.status ?? null,
        isUnresolved: filters.isUnresolved === true,
        affectedScope: filters.affectedScope ?? null,
        fromDate:
          typeof filters.fromDate === 'string' && filters.fromDate.trim().length > 0
            ? filters.fromDate.trim()
            : null,
        toDate:
          typeof filters.toDate === 'string' && filters.toDate.trim().length > 0
            ? filters.toDate.trim()
            : null,
      }),
    );
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isSupportedPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Updates pagination page/size and reloads abnormal findings.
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
   * Fetches full details for a finding including private photos, observations, truncation flags,
   * linked corrective tasks, and latest `rowVersion` (`GET /api/orchards/{orchardId}/findings/{findingId}`).
   *
   * @param findingId - Finding UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<FindingDetailDto>>} Finding detail DTO or classified failure.
   */
  async getById(
    findingId: string,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<FindingDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        findingsGetById,
        { orchardId, findingId },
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
   * Records a new abnormal finding (`POST /api/orchards/{orchardId}/findings`, `UC-064`).
   *
   * @param body - Validated single-target `CreateFindingRequest` payload.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<FindingDetailDto>>} Created finding DTO or classified failure.
   */
  create(
    body: CreateFindingRequest,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<FindingDetailDto>> {
    return this.runMutation(
      (orchardId) =>
        this.api.invoke(findingsCreate, { orchardId, body }, buildFeatureHttpContext(owns)),
      { targetPrefix: 'affected' },
      owns,
    );
  }

  /**
   * Uploads a private photo to an unresolved finding (`POST /api/orchards/{orchardId}/findings/{findingId}/photos`, `UC-064`),
   * passing `Idempotency-Key` and tracking active upload state cleanly across epoch/orchard shifts.
   *
   * @param findingId - Finding UUID.
   * @param file - Validated static JPEG/PNG/WEBP image `Blob` / `File`.
   * @param idempotencyKey - Stable per-attempt UUIDv4 `Idempotency-Key`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<FindingPhotoAttachmentDto>>} Uploaded attachment DTO or classified failure.
   */
  async uploadPhoto(
    findingId: string,
    file: Blob,
    idempotencyKey: string,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<FindingPhotoAttachmentDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.activePhotoUploads++;
    this._uploadingPhotos.set(true);

    try {
      const attachment = await this.api.invoke(
        findingsUploadPhoto,
        {
          orchardId,
          findingId,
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
      const parsed = parseInspectionFindingError(err);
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
   * Downloads an authenticated private finding photo `Blob` (`GET /api/orchards/{orchardId}/findings/{findingId}/photos/{photoId}`),
   * routing to `$Jpeg`, `$Png`, or `$Webp` according to `contentType` and parsing bounded RFC 9457 `Blob` errors.
   *
   * @param findingId - Finding UUID.
   * @param photoId - Attachment photo UUID.
   * @param contentType - Attachment MIME type (`image/jpeg | image/png | image/webp`).
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<Blob>>} Downloaded image `Blob` or classified failure.
   */
  async getPhotoBlob(
    findingId: string,
    photoId: string,
    contentType: string | null | undefined,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<Blob>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    const accept = resolvePhotoAcceptContentType(contentType);
    const context = buildFeatureHttpContext(owns);

    try {
      let blob: Blob;
      if (accept === 'image/png') {
        blob = await this.api.invoke(
          findingsGetPhoto$Png,
          { orchardId, findingId, photoId },
          context,
        );
      } else if (accept === 'image/webp') {
        blob = await this.api.invoke(
          findingsGetPhoto$Webp,
          { orchardId, findingId, photoId },
          context,
        );
      } else {
        blob = await this.api.invoke(
          findingsGetPhoto$Jpeg,
          { orchardId, findingId, photoId },
          context,
        );
      }
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value: blob };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = await parseInspectionFindingBlobError(err);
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
   * Appends a dated field observation to an unresolved finding with OCC `rowVersion`
   * (`POST /api/orchards/{orchardId}/findings/{findingId}/observations`, `UC-065`).
   *
   * @param findingId - Finding UUID.
   * @param body - Observation date, text, and latest finding `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<FindingObservationDto>>} Created observation with `updatedFindingRowVersion`.
   */
  addObservation(
    findingId: string,
    body: AddFindingObservationRequest,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<FindingObservationDto>> {
    return this.runMutation(
      (orchardId) =>
        this.api.invoke(
          findingsAddObservation,
          { orchardId, findingId, body },
          buildFeatureHttpContext(owns),
        ),
      { observationField: 'observation' },
      owns,
    );
  }

  /**
   * Marks an unresolved finding as `Resolved` (`POST /api/orchards/{orchardId}/findings/{findingId}/resolve`, `UC-065`).
   *
   * @param findingId - Finding UUID.
   * @param body - Resolution date (`resolvedDate`), optional `concludingObservation`, and `rowVersion`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<FindingDetailDto>>} Updated resolved finding DTO or classified failure.
   */
  resolve(
    findingId: string,
    body: ResolveFindingRequest,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<FindingDetailDto>> {
    return this.runMutation(
      (orchardId) =>
        this.api.invoke(
          findingsResolve,
          { orchardId, findingId, body },
          buildFeatureHttpContext(owns),
        ),
      { observationField: 'concludingObservation' },
      owns,
    );
  }

  /**
   * Creates a corrective care task linked to an unresolved finding (`POST /api/orchards/{orchardId}/findings/{findingId}/corrective-tasks`, `UC-066`).
   * Preserves `updatedFindingRowVersion` and `shortageWarnings` on success and attributes `plannedResources[i].*` errors by UID snapshot.
   *
   * @param findingId - Finding UUID.
   * @param body - Corrective task payload including `findingRowVersion` and `plannedResources`.
   * @param plannedResourceSnapshot - Submit-time row UID snapshot matching `body.plannedResources` indexes.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<CareTaskCreatedResponseDto>>} Created corrective task DTO or classified failure.
   */
  createCorrectiveTask(
    findingId: string,
    body: CreateCorrectiveCareTaskRequest,
    plannedResourceSnapshot: readonly PlannedResourceSnapshotKey[],
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<CareTaskCreatedResponseDto>> {
    return this.runMutation(
      (orchardId) =>
        this.api.invoke(
          findingsCreateCorrectiveTask,
          { orchardId, findingId, body },
          buildFeatureHttpContext(owns),
        ),
      { plannedResourceSnapshot },
      owns,
    );
  }

  /**
   * Ensures all orchard zones are loaded for cascading affected target selection.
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
   * Ensures active orchard inventory items are loaded for `CareTaskPlannedResourcesEditor` in `FindingCorrectiveTaskPanel`.
   *
   * @returns {Promise<void>} Completes once inventory lookup options settle.
   */
  ensureInventoryItems(): Promise<void> {
    this.synchronizeSession();
    if (this._inventoryItems().loaded || this._inventoryItems().loading) {
      return Promise.resolve();
    }
    return this.reloadInventoryItems();
  }

  /**
   * Reloads active orchard inventory items (`status: 'Active'`, `pageSize = 100`).
   *
   * @returns {Promise<void>} Completes once inventory lookup options settle or are discarded.
   */
  async reloadInventoryItems(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.inventoryToken;
    this._inventoryItems.set({ ...EMPTY_INVENTORY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        inventoryItemsGetItems,
        {
          orchardId,
          pageNumber: 1,
          pageSize: INSPECTION_FINDING_LIMITS.lookupPageSize,
          status: 'Active',
        },
        buildFeatureHttpContext(),
      );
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
   * Non-blocking lookup ensuring recent `AbnormalityFound` inspections are loaded
   * for optional selection in the finding form (`UC-064`).
   *
   * @returns {Promise<void>} Completes once abnormal inspection options settle.
   */
  ensureAbnormalInspections(): Promise<void> {
    this.synchronizeSession();
    if (this._abnormalInspections().loaded || this._abnormalInspections().loading) {
      return Promise.resolve();
    }
    return this.reloadAbnormalInspections();
  }

  /**
   * Reloads recent `AbnormalityFound` inspections (`pageSize = 100`, non-blocking if empty or failed).
   *
   * @returns {Promise<void>} Completes once abnormal inspection lookup settles or is discarded.
   */
  async reloadAbnormalInspections(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.abnormalInspectionsToken;
    this._abnormalInspections.set({ ...EMPTY_ABNORMAL_INSPECTIONS_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        inspectionsGetPaged,
        {
          orchardId,
          result: 'AbnormalityFound',
          pageNumber: 1,
          pageSize: INSPECTION_FINDING_LIMITS.lookupPageSize,
        },
        buildFeatureHttpContext(),
      );
      if (token !== this.abnormalInspectionsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const items = res.items ?? [];
      const totalCount = res.metadata?.totalCount ?? items.length;
      this._abnormalInspections.set({
        options: toAbnormalInspectionOptions(items),
        loading: false,
        failed: false,
        truncated: totalCount > items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.abnormalInspectionsToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._abnormalInspections.set({ ...EMPTY_ABNORMAL_INSPECTIONS_LOOKUP, failed: true });
    }
  }

  /**
   * Fetches planting rows inside a selected zone (`GET /api/orchards/{orchardId}/zones/{zoneId}/rows`).
   *
   * @param zoneId - Selected orchard zone UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<{ readonly options: readonly PlantingRowLookupOption[]; readonly truncated: boolean }>>}
   *   Row lookup options with truncation indicator, or classified failure.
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
   * @param query - Optional zone, row, and search term filters.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<PlantSearchLookupResult>>} Matched plant options and truncation status.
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

  /**
   * Fetches an inspection record (`Inspections_GetById`) so `FindingCreate` can restore
   * prefill target metadata when linked via `?inspectionResultId=`.
   *
   * @param inspectionId - Linked inspection UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<InspectionDetailDto>>} Inspection detail or classified failure.
   */
  async getInspectionById(
    inspectionId: string,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<InspectionDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.linkedInspectionToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        inspectionsGetById,
        { orchardId, inspectionId },
        buildFeatureHttpContext(owns),
      );
      if (
        token !== this.linkedInspectionToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (
        token !== this.linkedInspectionToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      return { ok: false, error: parseInspectionFindingError(err) };
    }
  }

  /**
   * Fetches full plant location details (`Plants_GetById`) to infer ancestor `zoneId` and `rowId`
   * when `FindingCreate` is prefilled with only `plantId`.
   *
   * @param plantId - Affected plant UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<PlantDetailDto>>} Plant detail DTO or classified failure.
   */
  async getPlantById(
    plantId: string,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<PlantDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.plantDetailToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        plantsGetById,
        { id: plantId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.plantDetailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.plantDetailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: false, error: parseInspectionFindingError(err) };
    }
  }

  /**
   * Resolves the ancestor `zoneId` of a planting row (`OrchardMap_Search` with `ObjectTypes: ['Row']`)
   * when `FindingCreate` is prefilled with `scope === 'Row'` and `rowId` without `zoneId`.
   *
   * @param rowId - Planting row UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<string | null>} Ancestor zone UUID if matched cleanly, else null.
   */
  async findRowZoneId(rowId: string, owns?: () => boolean): Promise<string | null> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.rowAncestorToken;
    if (!orchardId || (owns && !owns())) {
      return null;
    }

    try {
      const res = await this.api.invoke(
        orchardMapSearch,
        { ObjectTypes: ['Row'] },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.rowAncestorToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return null;
      }
      const matched = res.rows.find((row) => row.id === rowId);
      return matched?.zoneId ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Executes a finding write operation while guarding `saving`, `sessionEpoch`, `orchardId`,
   * and component ownership across `await`.
   *
   * @param operation - Asynchronous API mutation callback receiving active `orchardId`.
   * @param errorOptions - Optional error attribution hints.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<InspectionFindingResult<T>>} Mutation result or classified failure.
   */
  private async runMutation<T>(
    operation: (orchardId: string) => Promise<T>,
    errorOptions?: ParseInspectionFindingErrorOptions,
    owns?: () => boolean,
  ): Promise<InspectionFindingResult<T>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await operation(orchardId);
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseInspectionFindingError(err, errorOptions);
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
