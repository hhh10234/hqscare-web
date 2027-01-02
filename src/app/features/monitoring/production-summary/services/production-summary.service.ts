import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  OnDestroy,
  Signal,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Api } from '@api/api';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { cropSeasonsGetPublishedSeasonProductionSummary } from '@api/fn/crop-seasons/crop-seasons-get-published-season-production-summary';
import { cropSeasonsGetSeasonProductionSummaryPreview } from '@api/fn/crop-seasons/crop-seasons-get-season-production-summary-preview';
import { cropSeasonsPublishSeasonProductionSummary } from '@api/fn/crop-seasons/crop-seasons-publish-season-production-summary';
import { dashboardsGetOrchardOperationalDashboard } from '@api/fn/dashboards/dashboards-get-orchard-operational-dashboard';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { isRecord } from '@shared/utils/type-guards.util';
import {
  extractProblemDetails,
  HandledHttpError,
  resolveErrorMessage,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import {
  NormalizedProductionSummary,
  ProductionSummaryError,
  ProductionSummaryMode,
  ProductionSummarySnapshot,
} from '@core/monitoring/models/production-summary.model';

export interface SeasonOptionItem {
  readonly id: string;
  readonly name: string;
}

type ProductionSummaryState = ProductionSummarySnapshot & {
  readonly error: (ProductionSummaryError & { readonly traceId?: string }) | null;
};

type AuthTuple = readonly [SessionState, string | null, number, string | null, number];

/**
 * Normalizes HTTP status code from any error object type.
 * Accurately detects actual ValidationErrors from core error interceptor as HTTP 400 (R3).
 *
 * @param {unknown} err - The error object to inspect.
 * @returns {number} Normalized HTTP status code or 0.
 */
function extractHttpStatus(err: unknown): number {
  if (
    err instanceof ValidationErrors ||
    (err instanceof Error && err.name === 'ValidationErrors')
  ) {
    return 400;
  }
  if (err instanceof HandledHttpError) {
    return err.status;
  }
  if (err instanceof HttpErrorResponse) {
    return err.status;
  }
  if (isRecord(err)) {
    const status = err['status'];
    if (typeof status === 'number') {
      return status;
    }
  }
  return 0;
}

/**
 * Creates an idle initial snapshot for Production Summary.
 *
 * @returns {ProductionSummaryState} An idle snapshot.
 */
function createIdleSnapshot(): ProductionSummaryState {
  return {
    contextToken: {},
    cropSeasonId: null,
    mode: 'preview',
    summary: null,
    loading: false,
    publishing: false,
    error: null,
    publishSuccess: false,
  };
}

/**
 * Transforms a published DTO into a normalized summary entity.
 *
 * @param {SeasonProductionSummaryDto} dto - Raw published summary DTO.
 * @returns {NormalizedProductionSummary} Normalized entity.
 */
function normalizePublishedDto(dto: SeasonProductionSummaryDto): NormalizedProductionSummary {
  return {
    cropSeasonId: dto.cropSeasonId,
    seasonName: dto.seasonName,
    orchardId: dto.orchardId,
    orchardName: dto.orchardName,
    zoneId: dto.zoneId,
    zoneName: dto.zoneName,
    totalYield: dto.totalYield,
    isPublished: true,
    publicationDate: dto.publicationDate,
    publishedAt: dto.publishedAt,
    harvestRecordsCount: null,
  };
}

/**
 * Transforms a preview DTO into a normalized summary entity.
 *
 * @param {SeasonProductionSummaryPreviewDto} dto - Raw preview summary DTO.
 * @returns {NormalizedProductionSummary} Normalized entity.
 */
function normalizePreviewDto(dto: SeasonProductionSummaryPreviewDto): NormalizedProductionSummary {
  return {
    cropSeasonId: dto.cropSeasonId,
    seasonName: dto.seasonName,
    orchardId: dto.orchardId,
    orchardName: dto.orchardName,
    zoneId: dto.zoneId,
    zoneName: dto.zoneName,
    totalYield: dto.totalYield,
    isPublished: false,
    publicationDate: null,
    publishedAt: null,
    harvestRecordsCount: dto.harvestRecordsCount,
  };
}

/**
 * Service managing season production summary preview, inspection, and publication for UC-087.
 * Enforces strict role boundaries: OrchardOwner can preview and publish; CooperativeRepresentative
 * has read-only access to published summaries.
 */
@Injectable()
export class ProductionSummaryService implements OnDestroy {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);

  private _isDestroyed = false;
  private _seasonsGeneration = 0;
  private _loadGeneration = 0;
  private _publishGeneration = 0;
  private _lastAuthTuple: AuthTuple | null = null;

  /**
   * Internal linkedSignal snapshot bound to active session state, role, and epoch.
   */
  private readonly _snapshot = linkedSignal<AuthTuple, ProductionSummaryState>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => createIdleSnapshot(),
  });

  /**
   * Discovered season options for dropdown selection, linked to auth context.
   */
  readonly availableSeasons = linkedSignal<AuthTuple, readonly SeasonOptionItem[]>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => [],
  });

  /**
   * True while seasons discovery request is in flight, linked to auth context.
   */
  readonly seasonsLoading = linkedSignal<AuthTuple, boolean>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => false,
  });

  /**
   * Seasons discovery error string or null, linked to auth context.
   */
  readonly seasonsError = linkedSignal<AuthTuple, string | null>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => null,
  });

  /**
   * True if user is authenticated with OrchardOwner role.
   */
  readonly isOwner = computed<boolean>(
    () =>
      this.authService.sessionState() === 'authenticated' &&
      this.authService.role() === SYSTEM_ROLES[1],
  );

  /**
   * True if user is authenticated with CooperativeRepresentative role.
   */
  readonly isCooperative = computed<boolean>(
    () =>
      this.authService.sessionState() === 'authenticated' &&
      this.authService.role() === SYSTEM_ROLES[0],
  );

  /**
   * True if user has authorization to view production summary feature.
   */
  readonly isAuthorized = computed<boolean>(() => this.isOwner() || this.isCooperative());

  /**
   * Currently active normalized summary data.
   */
  readonly summary: Signal<NormalizedProductionSummary | null> = computed(() => {
    return this.isAuthorized() ? this._snapshot().summary : null;
  });

  /**
   * True while data is loading.
   */
  readonly loading: Signal<boolean> = computed(() => {
    return this.isAuthorized() ? this._snapshot().loading : false;
  });

  /**
   * True while publication request is in flight.
   */
  readonly publishing: Signal<boolean> = computed(() => {
    return this.isAuthorized() ? this._snapshot().publishing : false;
  });

  /**
   * Current operational error or null.
   */
  readonly error: Signal<ProductionSummaryError | null> = computed(() => {
    return this.isAuthorized() ? this._snapshot().error : null;
  });

  /**
   * True if summary was successfully published in this session.
   */
  readonly publishSuccess: Signal<boolean> = computed(() => {
    return this.isAuthorized() ? this._snapshot().publishSuccess : false;
  });

  /**
   * Active display mode ('preview' or 'published').
   */
  readonly mode: Signal<ProductionSummaryMode> = computed(() => {
    return this.isAuthorized() ? this._snapshot().mode : 'preview';
  });

  /**
   * True if user can publish the currently displayed summary.
   * Requires OrchardOwner, non-loading, non-publishing, preview mode, and harvestRecordsCount > 0 (R3).
   */
  readonly canPublish = computed<boolean>(() => {
    const s = this.summary();
    const count = s?.harvestRecordsCount;
    return (
      this.isOwner() &&
      s != null &&
      !s.isPublished &&
      !this.loading() &&
      !this.publishing() &&
      this.mode() === 'preview' &&
      count !== null &&
      count !== undefined &&
      count > 0
    );
  });

  constructor() {
    // Watch session state, role, and epoch to immediately reset discovery state (R2)
    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.role();
      const epoch = this.authService.sessionEpoch();
      const orchardId = this.orchardContext.orchardId();
      const revision = this.orchardContext.selectionRevision();
      const tuple: AuthTuple = [state, role, epoch, orchardId, revision];

      if (this._lastAuthTuple !== null) {
        if (
          state !== this._lastAuthTuple[0] ||
          role !== this._lastAuthTuple[1] ||
          epoch !== this._lastAuthTuple[2] ||
          orchardId !== this._lastAuthTuple[3] ||
          revision !== this._lastAuthTuple[4]
        ) {
          this._seasonsGeneration++;
          this._loadGeneration++;
          this._publishGeneration++;
          this.availableSeasons.set([]);
          this.seasonsLoading.set(false);
          this.seasonsError.set(null);
        }
      }
      this._lastAuthTuple = tuple;
    });
  }

  /**
   * Lifecycle cleanup hook resetting generations and snapshot.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    this._seasonsGeneration++;
    this._loadGeneration++;
    this._publishGeneration++;
    this.availableSeasons.set([]);
    this.seasonsLoading.set(false);
    this.seasonsError.set(null);
    this._snapshot.set(createIdleSnapshot());
  }

  /**
   * Resets all summary state.
   */
  clear(): void {
    this._seasonsGeneration++;
    this._loadGeneration++;
    this._publishGeneration++;
    this.availableSeasons.set([]);
    this.seasonsLoading.set(false);
    this.seasonsError.set(null);
    this._snapshot.set(createIdleSnapshot());
  }

  /**
   * Clears the selected season and invalidates its pending requests while retaining discovery.
   */
  clearSelection(): void {
    this._loadGeneration++;
    this._publishGeneration++;
    this._snapshot.set({ ...createIdleSnapshot(), contextToken: this._snapshot().contextToken });
  }

  /**
   * Discovers available crop seasons for dropdown selection.
   * OrchardOwner uses cropSeasonsGetPaged with full metadata pagination.
   * CooperativeRepresentative does not perform owner historical discovery.
   *
   * @returns {Promise<void>} Resolves when seasons settle.
   */
  async loadAvailableSeasons(): Promise<void> {
    if (this._isDestroyed || !this.isAuthorized()) {
      return;
    }

    // Cooperative Representative uses published-only sources, not Owner historical discovery
    if (this.isCooperative()) {
      this.availableSeasons.set([]);
      this.seasonsLoading.set(false);
      this.seasonsError.set(null);
      return;
    }

    if (!this.isOwner()) {
      return;
    }

    const epoch = this.authService.sessionEpoch();
    const revision = this.orchardContext.selectionRevision();
    const selected = this.orchardContext.orchardId()
      ? this.orchardContext.data()
      : await this.orchardContext.ensureInitialized();
    if (
      !selected ||
      this._isDestroyed ||
      !this.isOwner() ||
      this.authService.sessionEpoch() !== epoch ||
      this.orchardContext.selectionRevision() !== revision ||
      this.orchardContext.orchardId() !== selected.orchardId
    )
      return;

    const currentToken = this._snapshot().contextToken;
    const requestGen = ++this._seasonsGeneration;

    this.seasonsLoading.set(true);
    this.seasonsError.set(null);

    try {
      const dash = await this.api.invoke(dashboardsGetOrchardOperationalDashboard, {
        boundedLimit: 5,
        orchardId: selected.orchardId,
      });

      if (
        this._isDestroyed ||
        requestGen !== this._seasonsGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized() ||
        !this.isOwner()
      ) {
        return;
      }

      if (dash.orchardId && dash.orchardId !== selected.orchardId) {
        throw new Error('Dashboard orchard does not match the selected orchard.');
      }
      const capturedOrchardId = dash.orchardId;
      if (!capturedOrchardId) {
        this.availableSeasons.set([]);
        this.seasonsLoading.set(false);
        this.seasonsError.set(null);
        return;
      }

      const seasonItems: SeasonOptionItem[] = [];
      let currentPage = 1;
      let hasMore = true;

      while (hasMore) {
        const paged = await this.api.invoke(cropSeasonsGetPaged, {
          memberOrchardId: capturedOrchardId,
          pageNumber: currentPage,
          pageSize: 50,
        });

        if (
          this._isDestroyed ||
          requestGen !== this._seasonsGeneration ||
          this._snapshot().contextToken !== currentToken ||
          !this.isAuthorized() ||
          !this.isOwner()
        ) {
          return;
        }

        if (paged.items && paged.items.length > 0) {
          for (const item of paged.items) {
            const id = item.id ?? '';
            if (id && !seasonItems.some((s) => s.id === id)) {
              seasonItems.push({
                id,
                name: item.seasonName
                  ? `${item.seasonName} (${item.varietyName || item.status})`
                  : id,
              });
            }
          }
        }

        hasMore = paged.metadata?.hasNextPage === true;
        currentPage++;
      }

      this.availableSeasons.set(seasonItems);
      this.seasonsLoading.set(false);
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._seasonsGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const status = extractHttpStatus(err);
      const safeMessage = resolveErrorMessage(
        problem,
        status > 0 ? status : undefined,
        this.translate,
      );

      this.seasonsLoading.set(false);
      this.seasonsError.set(safeMessage);
    }
  }

  /**
   * Loads production summary for a crop season.
   * OrchardOwner recovers only an AlreadyPublished preview conflict through the published endpoint.
   * CooperativeRepresentative strictly queries published summary endpoint.
   *
   * @param {string} cropSeasonId - Identifier of crop season.
   * @param {ProductionSummaryMode} [preferredMode] - Optional preferred mode.
   * @returns {Promise<void>} Resolves when load settles.
   */
  async loadSummary(cropSeasonId: string, preferredMode?: ProductionSummaryMode): Promise<void> {
    if (this._isDestroyed || !this.isAuthorized() || !cropSeasonId) {
      return;
    }

    const currentToken = this._snapshot().contextToken;
    const requestGen = ++this._loadGeneration;
    this._publishGeneration++;

    // Guard: Clear previous summary immediately to avoid stale metric display
    this._snapshot.set({
      ...this._snapshot(),
      cropSeasonId,
      summary: null,
      loading: true,
      publishing: false,
      error: null,
      publishSuccess: false,
    });

    try {
      let normalized: NormalizedProductionSummary;
      let activeMode: ProductionSummaryMode = 'preview';

      if (this.isOwner()) {
        if (preferredMode === 'published') {
          const published = await this.callGetPublishedSummary(cropSeasonId);
          normalized = normalizePublishedDto(published);
          activeMode = 'published';
        } else {
          try {
            const preview = await this.callGetSummaryPreview(cropSeasonId);
            normalized = normalizePreviewDto(preview);
            activeMode = 'preview';
          } catch (err: unknown) {
            const problem =
              err instanceof HandledHttpError ? err.problem : extractProblemDetails(err);
            if (
              extractHttpStatus(err) !== 409 ||
              problem?.errorCode !== API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished
            ) {
              throw err;
            }

            // Guard context before fallback GET
            if (
              this._isDestroyed ||
              requestGen !== this._loadGeneration ||
              this._snapshot().contextToken !== currentToken ||
              !this.isAuthorized()
            ) {
              return;
            }
            // An existing immutable publication replaces the unavailable preview.
            const published = await this.callGetPublishedSummary(cropSeasonId);
            normalized = normalizePublishedDto(published);
            activeMode = 'published';
          }
        }
      } else {
        // CooperativeRepresentative is strictly read-only on published summaries
        const published = await this.callGetPublishedSummary(cropSeasonId);
        normalized = normalizePublishedDto(published);
        activeMode = 'published';
      }

      if (
        this._isDestroyed ||
        requestGen !== this._loadGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized()
      ) {
        return;
      }

      this._snapshot.set({
        ...this._snapshot(),
        summary: normalized,
        mode: activeMode,
        loading: false,
        error: null,
      });
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._loadGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return;
      }

      const httpErr = err instanceof HandledHttpError ? err : null;
      const problem = httpErr?.problem ?? extractProblemDetails(err);
      const status = extractHttpStatus(err);
      const safeMessage =
        status === 400 &&
        problem?.errorCode === API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords
          ? this.translate.instant('No harvest records exist for this crop season yet.')
          : resolveErrorMessage(problem, status > 0 ? status : undefined, this.translate);

      this._snapshot.set({
        ...this._snapshot(),
        summary: null,
        loading: false,
        error: {
          kind: 'http',
          status: status > 0 ? status : undefined,
          errorCode: problem?.errorCode,
          traceId: httpErr?.traceId ?? problem?.traceId,
          message: safeMessage,
        },
      });
    }
  }

  /**
   * Publishes the season production summary. Restricted strictly to OrchardOwner.
   * Enforces double-submit guards, checks eligible preview state (including harvestRecordsCount > 0),
   * reconciles 409 conflicts via GET, and recovers ambiguous network/5xx errors via GET without replaying POST (R3).
   * Safe against actual ValidationErrors (HTTP 400) without triggering GET reconciliation.
   *
   * @param {string} cropSeasonId - Identifier of crop season to publish.
   * @returns {Promise<boolean>} True if publish succeeded or was verified.
   */
  async publishSummary(cropSeasonId: string): Promise<boolean> {
    const current = this._snapshot();
    // Guard: Enforce this.canPublish() and valid season ID matching requested season
    if (
      this._isDestroyed ||
      !this.canPublish() ||
      !cropSeasonId ||
      current.summary?.cropSeasonId !== cropSeasonId
    ) {
      return false;
    }

    const currentToken = current.contextToken;
    const requestGen = ++this._publishGeneration;

    this._snapshot.set({
      ...current,
      publishing: true,
      error: null,
    });

    try {
      const publishedDto = await this.callPublishSummary(cropSeasonId);

      if (
        this._isDestroyed ||
        requestGen !== this._publishGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized()
      ) {
        return false;
      }

      const normalized = normalizePublishedDto(publishedDto);

      this._snapshot.set({
        ...this._snapshot(),
        summary: normalized,
        mode: 'published',
        publishing: false,
        publishSuccess: true,
        error: null,
      });

      return true;
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._publishGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return false;
      }

      const httpErr = err instanceof HandledHttpError ? err : null;
      const problem = httpErr?.problem ?? extractProblemDetails(err);
      const status = extractHttpStatus(err);

      // Handle 409 Conflict, status 0 (network loss), or 5xx ambiguous error via GET reconciliation without replaying POST
      if (status === 409 || status === 0 || status >= 500) {
        try {
          const publishedDto = await this.callGetPublishedSummary(cropSeasonId);
          if (
            publishedDto &&
            !this._isDestroyed &&
            requestGen === this._publishGeneration &&
            this._snapshot().contextToken === currentToken &&
            this.isAuthorized()
          ) {
            const normalized = normalizePublishedDto(publishedDto);
            this._snapshot.set({
              ...this._snapshot(),
              summary: normalized,
              mode: 'published',
              publishing: false,
              publishSuccess: true,
              error: null,
            });
            return true;
          }
        } catch {
          // If reconciliation GET fails, proceed to record safe error state
        }
      }

      // Check context again before committing error snapshot!
      if (
        this._isDestroyed ||
        requestGen !== this._publishGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return false;
      }

      const safeMessage = resolveErrorMessage(
        problem,
        status > 0 ? status : undefined,
        this.translate,
      );

      this._snapshot.set({
        ...this._snapshot(),
        publishing: false,
        error: {
          kind: 'http',
          status: status > 0 ? status : undefined,
          errorCode: problem?.errorCode,
          message: safeMessage,
        },
      });

      return false;
    }
  }

  /**
   * Invokes the crop seasons get season production summary preview API endpoint.
   *
   * @param {string} cropSeasonId - Identifier of target crop season.
   * @returns {Promise<SeasonProductionSummaryPreviewDto>} Preview summary DTO.
   */
  callGetSummaryPreview(cropSeasonId: string): Promise<SeasonProductionSummaryPreviewDto> {
    return this.api.invoke(
      cropSeasonsGetSeasonProductionSummaryPreview,
      { cropSeasonId },
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

  /**
   * Invokes the crop seasons get published season production summary API endpoint.
   *
   * @param {string} cropSeasonId - Identifier of target crop season.
   * @returns {Promise<SeasonProductionSummaryDto>} Published summary DTO.
   */
  callGetPublishedSummary(cropSeasonId: string): Promise<SeasonProductionSummaryDto> {
    return this.api.invoke(
      cropSeasonsGetPublishedSeasonProductionSummary,
      { cropSeasonId },
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

  /**
   * Invokes the crop seasons publish season production summary API endpoint.
   *
   * @param {string} cropSeasonId - Identifier of target crop season to publish.
   * @returns {Promise<SeasonProductionSummaryDto>} Newly published summary DTO.
   */
  callPublishSummary(cropSeasonId: string): Promise<SeasonProductionSummaryDto> {
    return this.api.invoke(cropSeasonsPublishSeasonProductionSummary, { cropSeasonId });
  }
}
