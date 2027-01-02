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
import { cropSeasonsCompareCropSeasons } from '@api/fn/crop-seasons/crop-seasons-compare-crop-seasons';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { dashboardsGetOrchardOperationalDashboard } from '@api/fn/dashboards/dashboards-get-orchard-operational-dashboard';
import { orchardsGetZones } from '@api/fn/orchards/orchards-get-zones';
import { CropSeasonComparisonResponse as CropSeasonComparisonDto } from '@api/models/crop-season-comparison-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import {
  extractProblemDetails,
  HandledHttpError,
  resolveErrorMessage,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import {
  SeasonBadgeRegistry,
  SeasonCompareError,
  SeasonCompareSnapshot,
  SeasonOption,
  ZoneOption,
} from '@core/monitoring/models/season-compare.model';
import { createSeasonBadgeRegistry } from '@app/features/monitoring/utils/season-badge.util';

type AuthTuple = readonly [SessionState, string | null, number, string | null, number];

type SeasonCompareReadSnapshot = SeasonCompareSnapshot & {
  readonly failedRead?: 'zones' | 'seasons';
};

/**
 * Creates an idle comparison snapshot with a fresh unique contextToken reference.
 *
 * @returns {SeasonCompareReadSnapshot} An idle snapshot.
 */
function createIdleSnapshot(): SeasonCompareReadSnapshot {
  return {
    contextToken: {},
    zones: [],
    selectedZoneId: null,
    seasons: [],
    selectedSeasonIds: [],
    comparison: null,
    badgeRegistry: new Map<string, string>(),
    status: 'idle',
    loading: false,
    error: null,
  };
}

/**
 * Service managing zone discovery, season multi-selection, and comparative analytics
 * for UC-085 Season Compare. Strictly restricted to OrchardOwner.
 */
@Injectable()
export class SeasonCompareService implements OnDestroy {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);
  private readonly translate = inject(TranslateService);

  private _isDestroyed = false;
  private _zonesGeneration = 0;
  private _seasonsGeneration = 0;
  private _compareGeneration = 0;
  private _orchardId: string | null = null;
  private _lastAuthTuple: AuthTuple | null = null;

  /**
   * Internal linkedSignal snapshot bound to active session state, role, and epoch.
   */
  private readonly _snapshot = linkedSignal<AuthTuple, SeasonCompareReadSnapshot>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => {
      this._orchardId = null;
      return createIdleSnapshot();
    },
  });

  /**
   * Computed authorization predicate confirming authenticated session and OrchardOwner role.
   */
  readonly isAuthorized = computed<boolean>(
    () =>
      this.authService.sessionState() === 'authenticated' &&
      this.authService.role() === SYSTEM_ROLES[1],
  );

  /**
   * Available zones for the current orchard.
   */
  readonly zones: Signal<readonly ZoneOption[]> = computed(() => {
    return this.isAuthorized() ? this._snapshot().zones : [];
  });

  /**
   * Currently selected zone ID.
   */
  readonly selectedZoneId: Signal<string | null> = computed(() => {
    return this.isAuthorized() ? this._snapshot().selectedZoneId : null;
  });

  /**
   * Discovered seasons for the selected zone.
   */
  readonly seasons: Signal<readonly SeasonOption[]> = computed(() => {
    return this.isAuthorized() ? this._snapshot().seasons : [];
  });

  /**
   * True when fewer than 2 seasons are discovered for selected zone (Dependency B1).
   */
  readonly hasB1Warning = computed<boolean>(() => {
    return (
      this.isAuthorized() &&
      !!this.selectedZoneId() &&
      this.seasons().length > 0 &&
      this.seasons().length < 2 &&
      this.status() !== 'loading-seasons'
    );
  });

  /**
   * Currently selected season IDs (min 2, max 20).
   */
  readonly selectedSeasonIds: Signal<readonly string[]> = computed(() => {
    return this.isAuthorized() ? this._snapshot().selectedSeasonIds : [];
  });

  /**
   * Comparison result DTO, or null when idle/loading.
   */
  readonly comparison: Signal<CropSeasonComparisonDto | null> = computed(() => {
    return this.isAuthorized() ? this._snapshot().comparison : null;
  });

  /**
   * Authoritative non-recycling season badge registry for current zone/auth context.
   */
  readonly badgeRegistry: Signal<SeasonBadgeRegistry> = computed(() => {
    return this.isAuthorized() ? this._snapshot().badgeRegistry : new Map<string, string>();
  });

  /**
   * True while any operation is in flight.
   */
  readonly loading: Signal<boolean> = computed(() => {
    return this.isAuthorized() ? this._snapshot().loading : false;
  });

  /**
   * Current workflow status.
   */
  readonly status = computed(() => {
    return this.isAuthorized() ? this._snapshot().status : 'idle';
  });

  /**
   * Operational error or null.
   */
  readonly error: Signal<SeasonCompareError | null> = computed(() => {
    return this.isAuthorized() ? this._snapshot().error : null;
  });

  readonly failedRead = computed(() => (this.error() ? this._snapshot().failedRead : undefined));

  /**
   * Determines if comparison is ready to be requested (2 to 20 seasons selected).
   */
  readonly canCompare = computed<boolean>(() => {
    const count = this.selectedSeasonIds().length;
    return count >= 2 && count <= 20;
  });

  constructor() {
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
          this._orchardId = null;
          this._zonesGeneration++;
          this._seasonsGeneration++;
          this._compareGeneration++;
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
    this._zonesGeneration++;
    this._seasonsGeneration++;
    this._compareGeneration++;
    this._orchardId = null;
    this._snapshot.set(createIdleSnapshot());
  }

  /**
   * Resets all comparison and selection state.
   */
  clear(): void {
    this._zonesGeneration++;
    this._seasonsGeneration++;
    this._compareGeneration++;
    this._orchardId = null;
    this._snapshot.set(createIdleSnapshot());
  }

  /**
   * Authoritatively loads zones available for the current orchard via orchardsGetZones
   * with full metadata pagination. Does not use bounded 5-item fallbacks.
   *
   * @returns {Promise<void>} Resolves when zones are loaded.
   */
  async loadZones(): Promise<void> {
    if (this._isDestroyed || !this.isAuthorized()) {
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
      !this.isAuthorized() ||
      this.authService.sessionEpoch() !== epoch ||
      this.orchardContext.selectionRevision() !== revision ||
      this.orchardContext.orchardId() !== selected.orchardId
    )
      return;

    const currentToken = this._snapshot().contextToken;
    const requestGen = ++this._zonesGeneration;

    this._snapshot.set({
      ...this._snapshot(),
      loading: true,
      status: 'loading-zones',
      error: null,
    });

    try {
      const dash = await this.api.invoke(dashboardsGetOrchardOperationalDashboard, {
        boundedLimit: 5,
        orchardId: selected.orchardId,
      });

      if (
        this._isDestroyed ||
        requestGen !== this._zonesGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized()
      ) {
        return;
      }

      if (dash.orchardId && dash.orchardId !== selected.orchardId) {
        throw new Error('Dashboard orchard does not match the selected orchard.');
      }
      this._orchardId = dash.orchardId ?? null;
      const capturedOrchardId = this._orchardId;
      if (!capturedOrchardId) {
        this._snapshot.set({
          ...this._snapshot(),
          zones: [],
          loading: false,
          status: 'idle',
          error: null,
        });
        return;
      }

      const zoneOptions: ZoneOption[] = [];

      // Authoritative zone discovery via orchardsGetZones with pagination (no bounded fallback)
      let currentPage = 1;
      let hasMore = true;

      while (hasMore) {
        const zonesPaged = await this.api.invoke(orchardsGetZones, {
          orchardId: capturedOrchardId,
          pageNumber: currentPage,
          pageSize: 50,
        });

        if (
          this._isDestroyed ||
          requestGen !== this._zonesGeneration ||
          this._snapshot().contextToken !== currentToken ||
          !this.isAuthorized() ||
          this._orchardId !== capturedOrchardId
        ) {
          return;
        }

        if (zonesPaged.items && zonesPaged.items.length > 0) {
          for (const z of zonesPaged.items) {
            const id = z.id ?? '';
            if (id && !zoneOptions.some((existing) => existing.id === id)) {
              zoneOptions.push({
                id,
                name: z.zoneName?.trim() || this.translate.instant('Not available'),
              });
            }
          }
        }

        hasMore = zonesPaged.metadata?.hasNextPage === true;
        currentPage++;
      }

      if (
        this._isDestroyed ||
        requestGen !== this._zonesGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized()
      ) {
        return;
      }

      this._snapshot.set({
        ...this._snapshot(),
        zones: zoneOptions,
        loading: false,
        status: 'idle',
        error: null,
      });

      // Auto-select first zone if available and none selected (guarded against stale context)
      if (
        zoneOptions.length > 0 &&
        !this._snapshot().selectedZoneId &&
        !this._isDestroyed &&
        requestGen === this._zonesGeneration &&
        this._snapshot().contextToken === currentToken &&
        this.isAuthorized()
      ) {
        void this.selectZone(zoneOptions[0].id);
      }
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._zonesGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const httpErr = err instanceof HandledHttpError ? err : null;
      const safeMessage = resolveErrorMessage(problem, httpErr?.status, this.translate);

      this._snapshot.set({
        ...this._snapshot(),
        zones: [],
        loading: false,
        status: 'error',
        failedRead: 'zones',
        error: {
          kind: 'http',
          status: httpErr?.status,
          errorCode: problem?.errorCode,
          message: safeMessage,
          traceId: problem?.traceId,
        },
      });
    }
  }

  /**
   * Selects a zone, clearing seasons and previous comparison (FE07-040),
   * and authoritatively loads available seasons for this zone via cropSeasonsGetPaged
   * passing captured memberOrchardId with full metadata pagination.
   *
   * @param {string} zoneId - Identifier of selected zone.
   * @returns {Promise<void>} Resolves when zone seasons load settles.
   */
  async selectZone(zoneId: string): Promise<void> {
    if (this._isDestroyed || !this.isAuthorized() || !zoneId) {
      return;
    }

    const currentToken = this._snapshot().contextToken;
    const capturedOrchardId = this._orchardId;
    if (!capturedOrchardId) {
      return;
    }

    const requestGen = ++this._seasonsGeneration;
    this._compareGeneration++;

    // FE07-040: WHEN chọn Zone, FE SHALL xóa selection seasons và kết quả của Zone trước
    this._snapshot.set({
      ...this._snapshot(),
      selectedZoneId: zoneId,
      seasons: [],
      selectedSeasonIds: [],
      comparison: null,
      badgeRegistry: new Map<string, string>(),
      loading: true,
      status: 'loading-seasons',
      error: null,
    });

    try {
      const seasonOptions: SeasonOption[] = [];
      let currentPage = 1;
      let hasMore = true;

      while (hasMore) {
        const paged = await this.api.invoke(cropSeasonsGetPaged, {
          memberOrchardId: capturedOrchardId,
          zoneId,
          pageNumber: currentPage,
          pageSize: 50,
        });

        if (
          this._isDestroyed ||
          requestGen !== this._seasonsGeneration ||
          this._snapshot().contextToken !== currentToken ||
          !this.isAuthorized() ||
          this._orchardId !== capturedOrchardId
        ) {
          return;
        }

        if (paged.items && paged.items.length > 0) {
          for (const item of paged.items) {
            const id = item.id ?? '';
            if (id && !seasonOptions.some((existing) => existing.id === id)) {
              seasonOptions.push({
                id,
                name: item.seasonName ?? 'Unnamed Season',
                status: item.status ?? 'Unknown',
                startDate: item.startDate ?? '',
                endDate: item.endDate ?? null,
                variety: item.varietyName ?? '',
              });
            }
          }
        }

        hasMore = paged.metadata?.hasNextPage === true;
        currentPage++;
      }

      // Pre-select up to 4 seasons if >= 2 available
      const initialSelection =
        seasonOptions.length >= 2 ? seasonOptions.slice(0, 4).map((s) => s.id) : [];

      // Seed/accumulate registry from discovered seasons catalog
      const updatedRegistry = createSeasonBadgeRegistry(
        seasonOptions,
        this._snapshot().badgeRegistry,
      );

      this._snapshot.set({
        ...this._snapshot(),
        seasons: seasonOptions,
        selectedSeasonIds: initialSelection,
        badgeRegistry: updatedRegistry,
        loading: false,
        status: 'idle',
        error: null,
      });

      // If initial selection has at least 2 seasons, auto trigger compare
      if (initialSelection.length >= 2) {
        void this.compareSeasons();
      }
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._seasonsGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const httpErr = err instanceof HandledHttpError ? err : null;
      const safeMessage = resolveErrorMessage(problem, httpErr?.status, this.translate);

      this._snapshot.set({
        ...this._snapshot(),
        seasons: [],
        selectedSeasonIds: [],
        comparison: null,
        loading: false,
        status: 'error',
        failedRead: 'seasons',
        error: {
          kind: 'http',
          status: httpErr?.status,
          errorCode: problem?.errorCode,
          message: safeMessage,
          traceId: problem?.traceId,
        },
      });
    }
  }

  /**
   * Toggles a season selection (clamped to max 20).
   * Validates membership against currently loaded seasons and settles pending comparison loading.
   *
   * @param {string} seasonId - The season identifier to toggle.
   */
  toggleSeason(seasonId: string): void {
    if (!this.isAuthorized() || !seasonId) {
      return;
    }

    const availableIds = new Set(this._snapshot().seasons.map((s) => s.id));
    // Fail closed: discovery must not be empty, and seasonId must belong to discovered seasons
    if (availableIds.size === 0 || !availableIds.has(seasonId)) {
      return;
    }

    const current = this._snapshot().selectedSeasonIds;
    const isSelected = current.includes(seasonId);

    let updated: string[];
    if (isSelected) {
      updated = current.filter((id) => id !== seasonId);
    } else {
      if (current.length >= 20) {
        return; // Max 20 seasons per SPEC FE07-040
      }
      updated = [...current, seasonId];
    }

    this._compareGeneration++;
    this._snapshot.set({
      ...this._snapshot(),
      selectedSeasonIds: updated,
      error: null,
      comparison: null,
      loading: false,
      status: 'idle',
    });
  }

  /**
   * Sets the explicit list of selected season IDs (clamped to 20).
   * Validates membership against currently loaded seasons and settles pending comparison loading.
   *
   * @param {readonly string[]} seasonIds - New selection of season IDs.
   */
  setSelectedSeasons(seasonIds: readonly string[]): void {
    if (!this.isAuthorized()) {
      return;
    }

    const availableIds = new Set(this._snapshot().seasons.map((s) => s.id));
    if (availableIds.size === 0) {
      this._compareGeneration++;
      this._snapshot.set({
        ...this._snapshot(),
        selectedSeasonIds: [],
        comparison: null,
        loading: false,
        status: 'idle',
      });
      return;
    }

    const uniqueIds = Array.from(new Set(seasonIds));
    const validIds = uniqueIds.filter((id) => availableIds.has(id)).slice(0, 20);

    this._compareGeneration++;
    this._snapshot.set({
      ...this._snapshot(),
      selectedSeasonIds: validIds,
      error: null,
      comparison: null,
      loading: false,
      status: 'idle',
    });
  }

  /**
   * Executes comparison between selected seasons in current zone.
   * Guards race conditions by verifying context token, selected zone ID, and exact selection match.
   *
   * @returns {Promise<void>} Resolves when comparison settles.
   */
  async compareSeasons(): Promise<void> {
    if (this._isDestroyed || !this.isAuthorized()) {
      return;
    }

    const zoneId = this._snapshot().selectedZoneId;
    const seasonIds = this._snapshot().selectedSeasonIds;

    if (!zoneId || seasonIds.length < 2 || seasonIds.length > 20) {
      return;
    }

    const currentToken = this._snapshot().contextToken;
    const requestGen = ++this._compareGeneration;

    this._snapshot.set({
      ...this._snapshot(),
      loading: true,
      status: 'loading-comparison',
      error: null,
    });

    try {
      const dto = await this.api.invoke(cropSeasonsCompareCropSeasons, {
        zoneId,
        seasonIds: Array.from(seasonIds),
      });

      if (
        this._isDestroyed ||
        requestGen !== this._compareGeneration ||
        this._snapshot().contextToken !== currentToken ||
        !this.isAuthorized()
      ) {
        return;
      }

      // Strict race condition validation against current zone and selection
      const isStillMatching =
        this._snapshot().selectedZoneId === zoneId &&
        this._snapshot().selectedSeasonIds.length === seasonIds.length &&
        this._snapshot().selectedSeasonIds.every((id, idx) => id === seasonIds[idx]);

      if (!isStillMatching) {
        return;
      }

      const updatedRegistry = createSeasonBadgeRegistry(
        dto.seasons ?? [],
        this._snapshot().badgeRegistry,
      );

      this._snapshot.set({
        ...this._snapshot(),
        comparison: dto,
        badgeRegistry: updatedRegistry,
        loading: false,
        status: 'success',
        error: null,
      });
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._compareGeneration ||
        this._snapshot().contextToken !== currentToken
      ) {
        return;
      }

      const httpErr = err instanceof HandledHttpError ? err : null;
      const problem = extractProblemDetails(httpErr?.problem ?? err);
      const status =
        err instanceof ValidationErrors ? 400 : (httpErr?.status ?? problem?.status ?? undefined);
      const safeMessage = resolveErrorMessage(problem, status, this.translate);

      const invalidSeasonIndexes: number[] = [];
      if (status === 400) {
        for (const validation of problem?.validationErrors ?? []) {
          if (validation.code !== API_ERROR_CODES.CropSeason_SeasonId_Required) continue;
          const match = /^seasonIds\[(0|[1-9]\d*)\]$/.exec(validation.field ?? '');
          if (!match) continue;
          const index = Number(match[1]);
          if (
            Number.isSafeInteger(index) &&
            index < seasonIds.length &&
            !invalidSeasonIndexes.includes(index)
          ) {
            invalidSeasonIndexes.push(index);
          }
        }
      }

      // Validation refers to the captured request order, never to a later selection or a 404.
      this._snapshot.set({
        ...this._snapshot(),
        comparison: null,
        loading: false,
        status: 'error',
        failedRead: undefined,
        error: {
          kind: invalidSeasonIndexes.length > 0 ? 'validation' : 'http',
          invalidSeasonIndexes,
          status,
          errorCode: problem?.errorCode,
          message:
            invalidSeasonIndexes.length > 0
              ? this.translate.instant('Reselect the indicated seasons and compare again.')
              : safeMessage,
          traceId: problem?.traceId,
        },
      });
    }
  }
}
