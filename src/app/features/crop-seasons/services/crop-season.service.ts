import { cropSeasonsGetCareSchedule } from '@api/fn/crop-seasons/crop-seasons-get-care-schedule';
import { cropSeasonsTechnicalOptions } from '@api/fn/crop-seasons/crop-seasons-technical-options';
import { TechnicalOptions } from '@api/models/technical-options';
import { CloseCropSeasonResponse } from '@api/models/close-crop-season-response';
import { cropSeasonsClose } from '@api/fn/crop-seasons/crop-seasons-close';
import { CloseCropSeasonRequest } from '@api/models/close-crop-season-request';
import { cropSeasonsCancel } from '@api/fn/crop-seasons/crop-seasons-cancel';
import { CancelCropSeasonRequest } from '@api/models/cancel-crop-season-request';
import { cropSeasonsUpdate } from '@api/fn/crop-seasons/crop-seasons-update';
import { UpdateCropSeasonRequest } from '@api/models/update-crop-season-request';
import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { cropSeasonsAdjustCarePlan } from '@api/fn/crop-seasons/crop-seasons-adjust-care-plan';
import { cropSeasonsApplyCarePlan } from '@api/fn/crop-seasons/crop-seasons-apply-care-plan';
import { cropSeasonsCreate } from '@api/fn/crop-seasons/crop-seasons-create';
import { cropSeasonsGetById } from '@api/fn/crop-seasons/crop-seasons-get-by-id';
import { cropSeasonsGetCarePlanAdjustments } from '@api/fn/crop-seasons/crop-seasons-get-care-plan-adjustments';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { cropSeasonsGetPublishedSeasonProductionSummary } from '@api/fn/crop-seasons/crop-seasons-get-published-season-production-summary';
import { cropSeasonsGetSeasonProductionSummaryPreview } from '@api/fn/crop-seasons/crop-seasons-get-season-production-summary-preview';
import { cropSeasonsGetSeasonalCarePlan } from '@api/fn/crop-seasons/crop-seasons-get-seasonal-care-plan';
import { cropSeasonsPublishSeasonProductionSummary } from '@api/fn/crop-seasons/crop-seasons-publish-season-production-summary';
import { cropSeasonsSetExpectedYield } from '@api/fn/crop-seasons/crop-seasons-set-expected-yield';
import { SetExpectedYieldRequest } from '@api/models/set-expected-yield-request';
import { cropSeasonsRename } from '@api/fn/crop-seasons/crop-seasons-rename';
import { cropSeasonsReviewStage } from '@api/fn/crop-seasons/crop-seasons-review-stage';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { varietyLifecyclesGetById } from '@api/fn/variety-lifecycles/variety-lifecycles-get-by-id';
import { varietyLifecyclesGetCurrentByVariety } from '@api/fn/variety-lifecycles/variety-lifecycles-get-current-by-variety';
import { AdjustCarePlanRequest as AdjustCarePlanRequestDto } from '@api/models/adjust-care-plan-request';
import { AdjustCarePlanResponse as AdjustCarePlanResponseDto } from '@api/models/adjust-care-plan-response';
import { ApplySeasonalCarePlanRequest as ApplySeasonalCarePlanRequestDto } from '@api/models/apply-seasonal-care-plan-request';
import { ApplySeasonalCarePlanResponse as ApplySeasonalCarePlanResponseDto } from '@api/models/apply-seasonal-care-plan-response';
import { CreateCropSeasonRequest as CreateCropSeasonCommand } from '@api/models/create-crop-season-request';
import { CreateCropSeasonResponse as CreateCropSeasonResponseDto } from '@api/models/create-crop-season-response';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { PagedAdjustmentsResponse as PagedAdjustmentsDto } from '@api/models/paged-adjustments-response';
import { ReviewStageRequest as ReviewStageRequestDto } from '@api/models/review-stage-request';
import { ReviewStageResponse as ReviewStageResponseDto } from '@api/models/review-stage-response';
import { RenameCropSeasonRequest } from '@api/models/rename-crop-season-request';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { SeasonalCarePlanDetailResponse as SeasonalCarePlanDetailDto } from '@api/models/seasonal-care-plan-detail-response';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { CROP_SEASON_LIMITS } from '@core/crop-seasons/constants/crop-season.constants';
import {
  CropSeasonFailure,
  CropSeasonOrchardState,
  CropSeasonResult,
  ZoneLookupOption,
} from '@core/crop-seasons/models/crop-season.model';
import {
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { parseCropSeasonError } from '../utils/crop-season-error.util';
import {
  buildCropSeasonsPagedQuery,
  toZoneLookupOptions,
} from '@core/crop-seasons/utils/crop-season.util';
import { toVarietyLookupOptions } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

const EMPTY_ZONE_LOOKUP: LookupCollectionState<ZoneLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_VARIETY_LOOKUP: LookupCollectionState<VarietyLookupOption> = {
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
 * @returns {CropSeasonResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): CropSeasonResult<never> {
  return {
    ok: false,
    error: parseCropSeasonError({ name: 'SessionDiscardedError' }),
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
 * Coordinates orchard crop season reads/creations (`UC-047`), seasonal care plan application (`UC-048`),
 * season production summary preview/publish (`UC-087`), and zone/variety/lifecycle lookups
 * with strict `OrchardContextService`, `sessionEpoch`, and `orchardId` race safety.
 */
export interface CropSeasonListFilter {
  orchardId?: string | null;
  readonly zoneId: string | null;
  readonly varietyId: string | null;
  readonly status: CropSeasonStatus | null;
}

@Injectable({ providedIn: 'root' })
export class CropSeasonService {
  private readonly api = inject(Api);
  /** Reads the seasonal timeline without opening owner task management.
   * @param cropSeasonId Current season.
   * @param pageNumber One-based page.
   * @returns Schedule for the selected season.
   */
  technicalSchedule(cropSeasonId: string, pageNumber: number) {
    return this.api.invoke(cropSeasonsGetCareSchedule, { cropSeasonId, pageNumber });
  }
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private listToken = 0;
  private zonesToken = 0;
  private varietiesToken = 0;
  private currentLifecycleToken = 0;
  private lifecycleByIdToken = 0;
  private detailToken = 0;
  private readonly previewCount = signal(0);
  readonly previewAvailable = computed(() => this.previewCount() < 3);
  private carePlanToken = 0;
  private adjustmentsToken = 0;
  private publishedSummaryToken = 0;
  private previewSummaryToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<CropSeasonSummaryDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _zoneFilter = signal<string | null>(null);
  private readonly _varietyFilter = signal<string | null>(null);
  private readonly _statusFilter = signal<CropSeasonStatus | null>(null);
  private readonly _loading = signal(false);
  private readonly _loadError = signal<CropSeasonFailure | null>(null);
  private readonly _saving = signal(false);
  private readonly _orchardState = signal<CropSeasonOrchardState>('idle');
  private readonly _zones = signal<LookupCollectionState<ZoneLookupOption>>(EMPTY_ZONE_LOOKUP);
  private readonly _varieties =
    signal<LookupCollectionState<VarietyLookupOption>>(EMPTY_VARIETY_LOOKUP);

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly zoneFilter = this._zoneFilter.asReadonly();
  readonly varietyFilter = this._varietyFilter.asReadonly();
  readonly statusFilter = this._statusFilter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly technical = computed(
    () => this.authService.currentRole?.() === 'CooperativeRepresentative',
  );
  readonly choices = signal<TechnicalOptions | null>(null);
  private readonly selected = signal<string | null>(null);
  readonly recipient = computed(() =>
    this.choices()?.orchards.find((o) => o.id === this.selected()),
  );
  readonly orchardId = computed(() =>
    this.technical() ? this.selected() : this.context.orchardId(),
  );

  /** Loads only technical fields for a selection and invalidates previous requests.
   * @param id Orchard identifier.
   * @param reload Whether to refresh the season list.
   * @returns Current orchard identifier after loading.
   */
  async selectOrchard(id: string | null, reload = true): Promise<string | null> {
    if (!this.technical()) return null;
    const epoch = this.authService.sessionEpoch();
    this.selected.set(id);
    this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    this._zones.set(EMPTY_ZONE_LOOKUP);
    this._varieties.set(EMPTY_VARIETY_LOOKUP);
    this._varietyFilter.set(null);
    this._statusFilter.set(null);
    this.choices.update((value) => value && { ...value, plants: [] });
    try {
      const options = await this.api.invoke(cropSeasonsTechnicalOptions, {
        orchardId: id ?? undefined,
      });
      if (token !== this.contextToken || epoch !== this.authService.sessionEpoch()) return null;
      this.choices.set(options);
      if (!id && reload) {
        this._orchardState.set('ready');
        await Promise.all([this.ensureVarieties(), this.load()]);
        return null;
      }
      if (!id) {
        const initial = options.orchards.find((o) => o.active && o.ownerId);
        if (initial) return this.selectOrchard(initial.id, reload);
        this._orchardState.set('noOrchard');
        return null;
      }
      const zones = new Map(options.plants.map((p) => [p.zoneId, p.zoneName]));
      const varieties = new Map(options.plants.map((p) => [p.varietyId, p.varietyName]));
      const loaded = { loaded: true, loading: false, truncated: false, failed: false };
      this._zones.set({
        ...loaded,
        options: [...zones].map(([id, name]) => ({ id, name, label: name })),
      });
      this._varieties.set({
        ...loaded,
        options: [...varieties].map(([id, name]) => ({ id, name, label: name, fruitTypeName: '' })),
      });
      this._orchardState.set('ready');
      if (reload) await this.load();
      return this.isOperationCurrent(epoch, id) ? id : null;
    } catch {
      if (token === this.contextToken && epoch === this.authService.sessionEpoch())
        this._orchardState.set('error');
      return null;
    }
  }

  readonly orchardName = computed(() =>
    this.technical() ? (this.recipient()?.name ?? '') : (this.context.data()?.orchardName ?? ''),
  );
  readonly zones = this._zones.asReadonly();
  readonly varieties = this._varieties.asReadonly();

  constructor() {
    effect(() => {
      this.authService.sessionEpoch();
      this.orchardId();
      untracked(() => {
        this.synchronizeSession();
      });
    });
  }

  /**
   * Synchronizes service state and request generation tokens when the session epoch or active orchard changes.
   * Clears cross-session or cross-orchard caches immediately so stale in-flight responses are discarded.
   *
   * @returns {{ epoch: number; orchardId: string | null }} Synchronized epoch and orchard ID.
   */
  private synchronizeSession(): { epoch: number; orchardId: string | null } {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.orchardId();

    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.selected.set(null);
      this.choices.set(null);
      this.activeOrchardId = orchardId;
      this.contextToken++;
      this.listToken++;
      this.zonesToken++;
      this.varietiesToken++;
      this.currentLifecycleToken++;
      this.lifecycleByIdToken++;
      this.detailToken++;
      this.carePlanToken++;
      this.adjustmentsToken++;
      this.publishedSummaryToken++;
      this.previewSummaryToken++;
      this.pendingMutations = 0;
      this._orchardState.set('idle');
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._zoneFilter.set(null);
      this._varietyFilter.set(null);
      this._statusFilter.set(null);
      this._loading.set(false);
      this._loadError.set(null);
      this._saving.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._varieties.set(EMPTY_VARIETY_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.listToken++;
      this.zonesToken++;
      this.currentLifecycleToken++;
      this.lifecycleByIdToken++;
      this.detailToken++;
      this.carePlanToken++;
      this.adjustmentsToken++;
      this.publishedSummaryToken++;
      this.previewSummaryToken++;
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._zoneFilter.set(null);
      this._loading.set(false);
      this._loadError.set(null);
      this._zones.set(EMPTY_ZONE_LOOKUP);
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
      capturedOrchardId !== this.orchardId()
    ) {
      return false;
    }
    return owns ? owns() : true;
  }

  /**
   * Initializes orchard context, zone/variety lookups, and the first page of orchard crop seasons.
   *
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once bootstrap and initial list queries settle.
   */
  init(initialFilters?: CropSeasonListFilter, initialPage?: PageChangeEvent): Promise<void> {
    return this.initializeAndLoadList(false, initialFilters, initialPage);
  }

  /**
   * Retries orchard context initialization following a bootstrap error and reloads list/lookups when ready.
   *
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes once retry and initial list loading settle.
   */
  retryContext(
    initialFilters?: CropSeasonListFilter,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    return this.initializeAndLoadList(true, initialFilters, initialPage);
  }

  /**
   * Ensures the owner orchard context is ready without reloading the paginated crop season list.
   *
   * @param retry - Whether to bypass cached context via `OrchardContextService.retry()`.
   * @returns {Promise<string | null>} Active orchard UUID, or null when unavailable/discarded.
   */
  async ensureOrchardReady(retry = false, seasonId?: string): Promise<string | null> {
    if (this.technical()) {
      const epoch = this.authService.sessionEpoch();
      let id = this.selected();
      if (seasonId) {
        const token = ++this.contextToken;
        try {
          const detail = await this.api.invoke(cropSeasonsGetById, { id: seasonId });
          if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) return null;
          id = detail.memberOrchardId ?? null;
        } catch {
          if (epoch === this.authService.sessionEpoch() && token === this.contextToken)
            this._orchardState.set('error');
          return null;
        }
      }
      return this.selectOrchard(id, false);
    }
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
   * Coordinates orchard bootstrap prior to loading zones, varieties, and the initial crop seasons page.
   *
   * @param retry - Whether to force retrying orchard context bootstrap.
   * @param initialPage - Optional pagination restored from the route.
   * @returns {Promise<void>} Completes when initial list loading finishes or aborts on context error.
   */
  private async initializeAndLoadList(
    retry: boolean,
    initialFilters?: CropSeasonListFilter,
    initialPage?: PageChangeEvent,
  ): Promise<void> {
    if (this.technical()) {
      const orchard = initialFilters?.orchardId ?? null;
      const ready = this.selectOrchard(orchard, true);
      void this.setFilters(
        initialFilters ?? { zoneId: null, varietyId: null, status: null },
        initialPage,
      );
      await ready;
      return;
    }
    const ready = this.ensureOrchardReady(retry);
    void this.setFilters(
      initialFilters ?? { zoneId: null, varietyId: null, status: null },
      initialPage,
    );
    if (!(await ready)) return;
    await Promise.all([this.ensureZones(), this.ensureVarieties(), this.load()]);
  }

  /**
   * Loads the current page of orchard crop seasons while guarding against stale out-of-order responses.
   *
   * @returns {Promise<void>} Completes once page state updates or stale result is discarded.
   */
  async load(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.listToken;
    if (!orchardId && !this.technical()) {
      return;
    }

    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;

    try {
      const response = await this.api.invoke(
        cropSeasonsGetPaged,
        buildCropSeasonsPagedQuery(
          orchardId,
          this._zoneFilter(),
          this._varietyFilter(),
          this._statusFilter(),
          this._pageIndex(),
          this._pageSize(),
        ),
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
      const parsed = parseCropSeasonError(err);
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
   * Updates zone, variety, and status filters, resets pagination to page 0, and reloads crop seasons.
   *
   * @param filters - Selected filter values.
   * @param page - Optional pagination restored together with the filters.
   * @returns {Promise<void>} Completes once filtered page loading finishes.
   */
  setFilters(filters: CropSeasonListFilter, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    const normalizeId = (val: string | null): string | null =>
      typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
    this._zoneFilter.set(normalizeId(filters.zoneId));
    this._varietyFilter.set(normalizeId(filters.varietyId));
    this._statusFilter.set(
      filters.status === 'Active' || filters.status === 'Closed' || filters.status === 'Cancelled'
        ? filters.status
        : null,
    );
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isSupportedPageSize(page.pageSize)) this._pageSize.set(page.pageSize);
    return this._orchardState() === 'loading' ? Promise.resolve() : this.load();
  }

  /**
   * Applies shared pagination updates and reloads the requested page.
   *
   * @param event - Zero-based pagination event from `app-pagination`.
   * @returns {Promise<void>} Completes once the target page finishes loading.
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
   * @returns {Promise<void>} Completes once zone fetch settles or is discarded.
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
   * Ensures active varieties are loaded for crop season filtering and creation.
   *
   * @returns {Promise<void>} Completes once variety lookup options settle.
   */
  ensureVarieties(): Promise<void> {
    this.synchronizeSession();
    if (this._varieties().loaded || this._varieties().loading) {
      return Promise.resolve();
    }
    return this.reloadVarieties();
  }

  /**
   * Forces reloading active varieties from `varietiesGetPaged`.
   *
   * @returns {Promise<void>} Completes once variety fetch settles or is discarded.
   */
  async reloadVarieties(): Promise<void> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.varietiesToken;
    this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(varietiesGetPaged, {
        PageNumber: 1,
        PageSize: CROP_SEASON_LIMITS.lookupPageSize,
        Status: 'Active',
      });
      if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._varieties.set({
        options: toVarietyLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, failed: true });
    }
  }

  /**
   * Fetches the active lifecycle template for a variety during crop season creation (`UC-047`).
   * Uses `FEATURE_FORM_ERRORS` so `404 VarietyLifecycle.NotFound` is handled gracefully inline without global toasts.
   *
   * @param varietyId - Selected variety UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<VarietyLifecycleDetailDto>>} Active lifecycle detail or classified error.
   */
  async getCurrentLifecycleByVariety(
    varietyId: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<VarietyLifecycleDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.currentLifecycleToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        varietyLifecyclesGetCurrentByVariety,
        { varietyId, orchardId },
        buildFeatureHttpContext(owns),
      );
      if (
        token !== this.currentLifecycleToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (
        token !== this.currentLifecycleToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Fetches a pinned baseline lifecycle template by UUID for seasonal care plan application (`UC-048`).
   *
   * @param id - Baseline lifecycle UUID (`detail.baselineLifecycleId`).
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<VarietyLifecycleDetailDto>>} Baseline lifecycle template or classified failure.
   */
  async getLifecycleById(
    id: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<VarietyLifecycleDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.lifecycleByIdToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        varietyLifecyclesGetById,
        { id, orchardId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.lifecycleByIdToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.lifecycleByIdToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Creates a new orchard crop season (`POST /api/crop-seasons`).
   *
   * @param body - Validated `CreateCropSeasonCommand` payload.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<CreateCropSeasonResponseDto>>} Creation response or classified failure.
   */
  create(
    body: CreateCropSeasonCommand,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<CreateCropSeasonResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsCreate, { body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Reads row permissions without advancing the foreground detail token.
   * @param id - Visible season identifier.
   * @param owns - Current page and session guard.
   * @returns {Promise<CropSeasonDetailDto | null>} A current preview or no rights.
   */
  async previewActions(id: string, owns: () => boolean): Promise<CropSeasonDetailDto | null> {
    if (!owns() || !this.previewAvailable()) return null;
    this.previewCount.update((count) => count + 1);
    try {
      const value = await this.api.invoke(
        cropSeasonsGetById,
        { id },
        buildFeatureHttpContext(owns),
      );
      return owns() ? value : null;
    } catch {
      return null;
    } finally {
      this.previewCount.update((count) => count - 1);
    }
  }

  /**
   * Fetches full details and stages for a crop season (`GET /api/crop-seasons/{id}`).
   *
   * @param id - Crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<CropSeasonDetailDto>>} Crop season detail DTO or classified failure.
   */
  async getById(id: string, owns?: () => boolean): Promise<CropSeasonResult<CropSeasonDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetById,
        { id },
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
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Submits a versioned season update.
   * @param id - Season identifier.
   * @param body - Validated request from the displayed snapshot.
   * @param owns - Whether the editor is still current.
   * @returns {Promise<CropSeasonResult<void>>} Classified mutation outcome.
   */
  update(
    id: string,
    body: UpdateCropSeasonRequest,
    owns: () => boolean,
  ): Promise<CropSeasonResult<void>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsUpdate, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Sets or removes the expected yield of an active season (UC-100).
   * @param id - Season identifier.
   * @param body - Yield in kilograms, harvest period and row version.
   * @param owns - Whether the editor is still current.
   * @returns {Promise<CropSeasonResult<void>>} Classified mutation outcome.
   */
  setExpectedYield(
    id: string,
    body: SetExpectedYieldRequest,
    owns: () => boolean,
  ): Promise<CropSeasonResult<void>> {
    return this.runMutation(
      () =>
        this.api.invoke(cropSeasonsSetExpectedYield, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Submits a versioned season cancel.
   * @param id - Season identifier.
   * @param body - Validated request from the displayed snapshot.
   * @param owns - Whether the editor is still current.
   * @returns {Promise<CropSeasonResult<void>>} Classified mutation outcome.
   */
  cancel(
    id: string,
    body: CancelCropSeasonRequest,
    owns: () => boolean,
  ): Promise<CropSeasonResult<void>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsCancel, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Submits a versioned season close.
   * @param id - Season identifier.
   * @param body - Validated request from the displayed snapshot.
   * @param owns - Whether the editor is still current.
   * @returns {Promise<CropSeasonResult<CloseCropSeasonResponse>>} Classified mutation outcome.
   */
  close(
    id: string,
    body: CloseCropSeasonRequest,
    owns: () => boolean,
  ): Promise<CropSeasonResult<CloseCropSeasonResponse>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsClose, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Renames an active crop season using the version captured when editing began.
   *
   * @param id - Crop season UUID.
   * @param body - New display name and original row version.
   * @param owns - Current route and session ownership predicate.
   * @returns The completed mutation or a classified failure.
   */
  rename(
    id: string,
    body: RenameCropSeasonRequest,
    owns: () => boolean,
  ): Promise<CropSeasonResult<void>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsRename, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Applies the seasonal care plan to an active crop season (`POST /api/crop-seasons/{id}/care-plan`).
   *
   * @param id - Crop season UUID.
   * @param body - Request payload containing `rowVersion`, `oneTimeDates`, and `expectedReviewDates`.
   * @param knownCareActionIds - Known one-time care action IDs for field error attribution.
   * @param knownSeasonalStageIds - Known seasonal stage IDs for expected review date error attribution.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<ApplySeasonalCarePlanResponseDto>>} Applied care plan response or classified failure.
   */
  applyCarePlan(
    id: string,
    body: ApplySeasonalCarePlanRequestDto,
    knownCareActionIds: readonly string[],
    knownSeasonalStageIds: readonly string[],
    owns?: () => boolean,
  ): Promise<CropSeasonResult<ApplySeasonalCarePlanResponseDto>> {
    if (this.saving()) return Promise.resolve(discardedResult());
    return this.runMutation(
      () => this.api.invoke(cropSeasonsApplyCarePlan, { id, body }, buildFeatureHttpContext(owns)),
      { knownCareActionIds, knownSeasonalStageIds },
      owns,
    );
  }

  /**
   * Fetches the applied seasonal care plan overview (`GET /api/crop-seasons/{id}/care-plan`, `UC-049`).
   * Uses `FEATURE_FORM_ERRORS` to classify `409 CropSeason.CarePlanReadLimitExceeded` and `404 CropSeason.NoCarePlan` inline.
   *
   * @param id - Crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<SeasonalCarePlanDetailDto>>} Seasonal care plan overview or classified failure.
   */
  async getSeasonalCarePlan(
    id: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<SeasonalCarePlanDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.carePlanToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetSeasonalCarePlan,
        { id },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.carePlanToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.carePlanToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Fetches cursor-paginated care plan adjustment history (`GET /api/crop-seasons/{id}/care-plan/adjustments`, `UC-049`).
   * Omits null/empty `cursor` query parameters so backend cursor validation is never violated.
   *
   * @param id - Crop season UUID.
   * @param options - Optional bounded `limit` (1..50) and opaque `cursor`.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<PagedAdjustmentsDto>>} Cursor page of adjustment history or classified failure.
   */
  async getCarePlanAdjustments(
    id: string,
    options?: { readonly limit?: number; readonly cursor?: string | null },
    owns?: () => boolean,
  ): Promise<CropSeasonResult<PagedAdjustmentsDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.adjustmentsToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    const params: { id: string; limit?: number; cursor?: string } = { id };
    if (typeof options?.limit === 'number') {
      params.limit = options.limit;
    }
    if (typeof options?.cursor === 'string' && options.cursor.trim().length > 0) {
      params.cursor = options.cursor.trim();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetCarePlanAdjustments,
        params,
        buildFeatureHttpContext(owns),
      );
      if (token !== this.adjustmentsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.adjustmentsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Submits a seasonal care plan adjustment (`POST /api/crop-seasons/{id}/care-plan/adjustments`, `UC-049`).
   *
   * @param id - Crop season UUID.
   * @param body - Validated `AdjustCarePlanRequestDto` payload.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<AdjustCarePlanResponseDto>>} Adjustment receipt or classified failure.
   */
  adjustCarePlan(
    id: string,
    body: AdjustCarePlanRequestDto,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<AdjustCarePlanResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(cropSeasonsAdjustCarePlan, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Submits a stage review (`Keep` or `Transition`) for the active seasonal stage (`POST /api/crop-seasons/{id}/stages/{stageId}/reviews`, `UC-050`).
   *
   * @param id - Crop season UUID.
   * @param stageId - Active crop season stage UUID.
   * @param body - Validated `ReviewStageRequestDto` payload.
   * @param knownNextStageActionIds - Known one-time care action IDs of the next stage for error attribution.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<ReviewStageResponseDto>>} Review response or classified failure.
   */
  reviewStage(
    id: string,
    stageId: string,
    body: ReviewStageRequestDto,
    knownNextStageActionIds: readonly string[],
    owns?: () => boolean,
  ): Promise<CropSeasonResult<ReviewStageResponseDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          cropSeasonsReviewStage,
          { id, stageId, body },
          buildFeatureHttpContext(owns),
        ),
      { knownCareActionIds: knownNextStageActionIds },
      owns,
    );
  }

  /**
   * Checks whether a published season production summary exists (`GET /api/crop-seasons/{cropSeasonId}/production-summary`).
   * Uses `FEATURE_FORM_ERRORS` so `404 SeasonProductionSummary.NotFound` transitions to `'unpublished'` without error toasts.
   *
   * @param cropSeasonId - Crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<SeasonProductionSummaryDto>>} Published summary DTO or classified failure (`summaryNotFound` on 404).
   */
  async getPublishedProductionSummary(
    cropSeasonId: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<SeasonProductionSummaryDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.publishedSummaryToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetPublishedSeasonProductionSummary,
        { cropSeasonId },
        buildFeatureHttpContext(owns),
      );
      if (
        token !== this.publishedSummaryToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (
        token !== this.publishedSummaryToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Previews aggregated harvest grades and yield for an unpublished crop season (`GET /api/crop-seasons/{cropSeasonId}/production-summary/preview`).
   *
   * @param cropSeasonId - Crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<SeasonProductionSummaryPreviewDto>>} Preview DTO or classified failure.
   */
  async getProductionSummaryPreview(
    cropSeasonId: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<SeasonProductionSummaryPreviewDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.previewSummaryToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        cropSeasonsGetSeasonProductionSummaryPreview,
        { cropSeasonId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.previewSummaryToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.previewSummaryToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseCropSeasonError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Publishes the official production summary snapshot for a crop season (`POST /api/crop-seasons/{cropSeasonId}/production-summary/publish`).
   *
   * @param cropSeasonId - Crop season UUID.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<SeasonProductionSummaryDto>>} Published summary DTO or classified failure.
   */
  publishProductionSummary(
    cropSeasonId: string,
    owns?: () => boolean,
  ): Promise<CropSeasonResult<SeasonProductionSummaryDto>> {
    return this.runMutation(
      () =>
        this.api.invoke(
          cropSeasonsPublishSeasonProductionSummary,
          { cropSeasonId },
          buildFeatureHttpContext(owns),
        ),
      undefined,
      owns,
    );
  }

  /**
   * Executes a crop season or production summary write operation while guarding `saving`,
   * `sessionEpoch`, active `orchardId`, and ownership across `await`.
   *
   * @param operation - Asynchronous API mutation callback.
   * @param errorOptions - Optional known care-action/seasonal-stage keys for validation attribution.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {Promise<CropSeasonResult<T>>} Mutation result or structured failure.
   */
  private async runMutation<T>(
    operation: () => Promise<T>,
    errorOptions?: {
      readonly knownCareActionIds?: readonly string[];
      readonly knownSeasonalStageIds?: readonly string[];
    },
    owns?: () => boolean,
  ): Promise<CropSeasonResult<T>> {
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
      const parsed = parseCropSeasonError(err, errorOptions);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      if (err instanceof HandledHttpError || err instanceof WaiterTimeoutError) {
        return { ok: false, error: parsed, handledGlobally: true };
      }
      return { ok: false, error: parsed };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }
}
