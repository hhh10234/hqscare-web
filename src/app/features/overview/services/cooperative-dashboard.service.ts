import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { Api } from '@api/api';
import { dashboardsGetCooperativeCoordinationDashboard } from '@api/fn/dashboards/dashboards-get-cooperative-coordination-dashboard';
import { dashboardsGetCooperativeCoordinationIndicator } from '@api/fn/dashboards/dashboards-get-cooperative-coordination-indicator';
import { dashboardsGetRecordDetail } from '@api/fn/dashboards/dashboards-get-record-detail';
import { CooperativeCoordinationDashboardResponse as CooperativeCoordinationDashboardDto } from '@api/models/cooperative-coordination-dashboard-response';
import { PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto } from '@api/models/paginated-list-of-cooperative-indicator-item-response';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import {
  CooperativeCanonicalIndicator,
  CooperativeDashboardSnapshot,
  CooperativeError,
  CooperativeIndicatorSnapshot,
  CooperativeSafeRecordType,
  ValidatedCooperativeRecordDetail,
} from '@core/monitoring/models/cooperative-dashboard.model';
import {
  isCooperativeCanonicalIndicator,
  isCooperativeSafeRecordType,
  validateCooperativeRecordDetail,
} from '../utils/cooperative-record-detail.util';

type AuthTuple = readonly [SessionState, string | null, number];

/**
 * Creates an idle dashboard snapshot with a pristine contextToken reference.
 *
 * @returns {CooperativeDashboardSnapshot} Initial idle overview snapshot.
 */
function createIdleDashboardSnapshot(): CooperativeDashboardSnapshot {
  return {
    contextToken: {},
    data: null,
    loading: false,
    error: null,
    state: 'idle',
  };
}

/**
 * Creates an idle indicator snapshot with a pristine contextToken reference.
 *
 * @returns {CooperativeIndicatorSnapshot} Initial idle indicator snapshot.
 */
function createIdleIndicatorSnapshot(): CooperativeIndicatorSnapshot {
  return {
    contextToken: {},
    indicatorPage: null,
    loadingIndicator: false,
    indicatorError: null,
    selectedIndicator: null,
    recordDetail: null,
    loadingDetail: false,
    detailError: null,
  };
}

/**
 * Data coordination and query service for UC-084 Cooperative Coordination Monitoring.
 * Manages overview KPIs, logistics stream demands, paginated indicator details,
 * and safe detail drawer resolution with strict role guards and concurrency control.
 */
@Injectable()
export class CooperativeDashboardService implements OnDestroy {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);

  private _isDestroyed = false;
  private _dashboardGeneration = 0;
  private _indicatorGeneration = 0;
  private _detailGeneration = 0;

  /**
   * Internal linkedSignal for dashboard overview snapshot bound to active auth session.
   */
  private readonly _dashboardSnapshot = linkedSignal<AuthTuple, CooperativeDashboardSnapshot>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
      ] as const,
    computation: () => createIdleDashboardSnapshot(),
  });

  /**
   * Internal linkedSignal for indicator pagination and detail resolution bound to active auth session.
   */
  private readonly _indicatorSnapshot = linkedSignal<AuthTuple, CooperativeIndicatorSnapshot>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
      ] as const,
    computation: () => createIdleIndicatorSnapshot(),
  });

  /**
   * Computed authorization predicate confirming authenticated session and CooperativeRepresentative role.
   */
  private readonly _isAuthorized = computed<boolean>(
    () =>
      this.authService.sessionState() === 'authenticated' &&
      this.authService.role() === SYSTEM_ROLES[0],
  );

  /**
   * Authoritative cooperative coordination dashboard overview data, or null when loading/unauthorized.
   */
  readonly data: Signal<CooperativeCoordinationDashboardDto | null> = computed(() => {
    const snap = this._dashboardSnapshot();
    return this._isAuthorized() ? snap.data : null;
  });

  /**
   * True while cooperative overview fetch is in flight.
   */
  readonly loading: Signal<boolean> = computed(() => {
    const snap = this._dashboardSnapshot();
    return this._isAuthorized() ? snap.loading : false;
  });

  /**
   * Cooperative overview operational error, or null when successful/idle.
   */
  readonly error: Signal<CooperativeError | null> = computed(() => {
    const snap = this._dashboardSnapshot();
    return this._isAuthorized() ? snap.error : null;
  });

  /**
   * Currently selected canonical indicator, or null if none active.
   */
  readonly selectedIndicator: Signal<CooperativeCanonicalIndicator | null> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.selectedIndicator : null;
  });

  /**
   * Paginated items and metadata for the active indicator.
   */
  readonly indicatorPage: Signal<PaginatedListOfCooperativeIndicatorItemDto | null> = computed(
    () => {
      const snap = this._indicatorSnapshot();
      return this._isAuthorized() ? snap.indicatorPage : null;
    },
  );

  /**
   * True while indicator pagination request is in flight.
   */
  readonly loadingIndicator: Signal<boolean> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.loadingIndicator : false;
  });

  /**
   * Indicator query error, or null when successful/idle.
   */
  readonly indicatorError: Signal<CooperativeError | null> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.indicatorError : null;
  });

  /**
   * Validated safe record detail payload for the detail drawer.
   */
  readonly recordDetail: Signal<ValidatedCooperativeRecordDetail | null> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.recordDetail : null;
  });

  /**
   * True while safe record detail query is in flight.
   */
  readonly loadingDetail: Signal<boolean> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.loadingDetail : false;
  });

  /**
   * Safe record detail error, or null when successful/idle.
   */
  readonly detailError: Signal<CooperativeError | null> = computed(() => {
    const snap = this._indicatorSnapshot();
    return this._isAuthorized() ? snap.detailError : null;
  });

  /**
   * Lifecycle cleanup hook resetting generations and snapshots.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    this._dashboardGeneration++;
    this._dashboardSnapshot.set(createIdleDashboardSnapshot());
    this.clearIndicator();
  }

  /** Clears indicator selection and invalidates its pending page and detail requests. */
  clearIndicator(): void {
    this._indicatorGeneration++;
    this._detailGeneration++;
    this._indicatorSnapshot.set(createIdleIndicatorSnapshot());
  }

  /**
   * Resets all overview and indicator state.
   */
  clear(): void {
    this._dashboardGeneration++;
    this._indicatorGeneration++;
    this._detailGeneration++;
    this._dashboardSnapshot.set(createIdleDashboardSnapshot());
    this._indicatorSnapshot.set(createIdleIndicatorSnapshot());
  }

  /**
   * Clears record detail state and increments detail generation counter.
   */
  clearRecordDetail(): void {
    this._detailGeneration++;
    const snap = this._indicatorSnapshot();
    this._indicatorSnapshot.set({
      ...snap,
      recordDetail: null,
      loadingDetail: false,
      detailError: null,
    });
  }

  /**
   * Loads the cooperative coordination dashboard overview (boundedLimit 5).
   *
   * @returns {Promise<void>} Resolves when overview request settles.
   */
  async loadDashboard(): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    const currentToken = this._dashboardSnapshot().contextToken;
    const requestGen = ++this._dashboardGeneration;

    this._dashboardSnapshot.set({
      contextToken: currentToken,
      data: null,
      loading: true,
      error: null,
      state: 'loading',
    });

    try {
      const dto = await this.api.invoke(dashboardsGetCooperativeCoordinationDashboard, {
        boundedLimit: 5,
      });

      if (
        this._isDestroyed ||
        requestGen !== this._dashboardGeneration ||
        this._dashboardSnapshot().contextToken !== currentToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      this._dashboardSnapshot.set({
        contextToken: currentToken,
        data: dto,
        loading: false,
        error: null,
        state: 'success',
      });
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._dashboardGeneration ||
        this._dashboardSnapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const httpErr = err instanceof HandledHttpError ? err : null;

      this._dashboardSnapshot.set({
        contextToken: currentToken,
        data: null,
        loading: false,
        error: {
          kind: 'http',
          status: httpErr?.status,
          errorCode: problem?.errorCode,
          message: problem?.detail ?? httpErr?.message,
        },
        state: 'error',
      });
    }
  }

  /**
   * Loads a page of items for a canonical cooperative indicator.
   *
   * @param {CooperativeCanonicalIndicator} indicator - Whitelisted indicator name.
   * @param {number} pageNumber - Page number (1-based).
   * @param {number} pageSize - Number of items per page.
   * @returns {Promise<void>} Resolves when indicator query settles.
   */
  async loadIndicator(
    indicator: CooperativeCanonicalIndicator | string,
    pageNumber = 1,
    pageSize = 20,
  ): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    if (!isCooperativeCanonicalIndicator(indicator)) {
      return;
    }

    const safePageNumber = Math.max(1, Math.floor(pageNumber));
    const safePageSize = Math.max(1, Math.floor(pageSize));

    const currentToken = this._indicatorSnapshot().contextToken;
    const requestGen = ++this._indicatorGeneration;

    this._indicatorSnapshot.set({
      ...this._indicatorSnapshot(),
      selectedIndicator: indicator,
      indicatorPage: null,
      loadingIndicator: true,
      indicatorError: null,
    });

    try {
      const page = await this.api.invoke(dashboardsGetCooperativeCoordinationIndicator, {
        indicator,
        pageNumber: safePageNumber,
        pageSize: safePageSize,
      });

      if (
        this._isDestroyed ||
        requestGen !== this._indicatorGeneration ||
        this._indicatorSnapshot().contextToken !== currentToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      this._indicatorSnapshot.set({
        ...this._indicatorSnapshot(),
        indicatorPage: page,
        loadingIndicator: false,
        indicatorError: null,
      });
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._indicatorGeneration ||
        this._indicatorSnapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const httpErr = err instanceof HandledHttpError ? err : null;

      this._indicatorSnapshot.set({
        ...this._indicatorSnapshot(),
        indicatorPage: null,
        loadingIndicator: false,
        indicatorError: {
          kind: 'http',
          status: httpErr?.status,
          errorCode: problem?.errorCode,
          message: problem?.detail ?? httpErr?.message,
        },
      });
    }
  }

  /**
   * Resolves safe typed record detail for a specific entity.
   *
   * @param {CooperativeSafeRecordType} recordType - Supported record type.
   * @param {string} recordId - Identifier of entity to fetch.
   * @returns {Promise<void>} Resolves when detail query settles.
   */
  async loadRecordDetail(recordType: CooperativeSafeRecordType, recordId: string): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    if (!isCooperativeSafeRecordType(recordType) || !recordId || recordId.trim() === '') {
      return;
    }

    const currentToken = this._indicatorSnapshot().contextToken;
    const requestGen = ++this._detailGeneration;

    this._indicatorSnapshot.set({
      ...this._indicatorSnapshot(),
      recordDetail: null,
      loadingDetail: true,
      detailError: null,
    });

    try {
      const raw = await this.api.invoke(dashboardsGetRecordDetail, {
        recordType,
        recordId,
      });

      if (
        this._isDestroyed ||
        requestGen !== this._detailGeneration ||
        this._indicatorSnapshot().contextToken !== currentToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      const validated = validateCooperativeRecordDetail(raw, recordType, recordId);
      if (!validated) {
        this._indicatorSnapshot.set({
          ...this._indicatorSnapshot(),
          recordDetail: null,
          loadingDetail: false,
          detailError: {
            kind: 'client',
            message: 'Invalid record detail payload received.',
          },
        });
        return;
      }

      this._indicatorSnapshot.set({
        ...this._indicatorSnapshot(),
        recordDetail: validated,
        loadingDetail: false,
        detailError: null,
      });
    } catch (err: unknown) {
      if (
        this._isDestroyed ||
        requestGen !== this._detailGeneration ||
        this._indicatorSnapshot().contextToken !== currentToken
      ) {
        return;
      }

      const problem = extractProblemDetails(err);
      const httpErr = err instanceof HandledHttpError ? err : null;

      this._indicatorSnapshot.set({
        ...this._indicatorSnapshot(),
        recordDetail: null,
        loadingDetail: false,
        detailError: {
          kind: 'http',
          status: httpErr?.status,
          errorCode: problem?.errorCode,
          message: problem?.detail ?? httpErr?.message,
        },
      });
    }
  }
}
