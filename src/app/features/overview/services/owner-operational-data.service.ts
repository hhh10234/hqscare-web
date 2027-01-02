import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { Api } from '@api/api';
import { dashboardsGetOrchardOperationalDashboard } from '@api/fn/dashboards/dashboards-get-orchard-operational-dashboard';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  extractProblemDetails,
  HandledHttpError,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import {
  OperationalSnapshot,
  OwnerOperationalError,
  OwnerOperationalStateStatus,
} from '@core/monitoring/models/owner-operational-state.model';

type AuthTuple = readonly [SessionState, string | null, number, string | null, number];

/**
 * Creates an idle operational snapshot with a fresh unique contextToken reference.
 *
 * @returns {OperationalSnapshot} A pristine idle snapshot.
 */
function createIdleSnapshot(): OperationalSnapshot {
  return {
    contextToken: {},
    data: null,
    error: null,
    isOrchardNotFound: false,
    loading: false,
    state: 'idle',
  };
}

/**
 * Isolated data-access boundary service for Owner operational monitoring overview.
 * Invokes generated dashboardsGetOrchardOperationalDashboard, coordinates OnPush reactive state,
 * unwraps RFC 9457 / HTTP errors, and guards against stale cross-session / multi-tab resurrection.
 */
@Injectable()
export class OwnerOperationalDataService implements OnDestroy {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);

  private _isDestroyed = false;
  private _currentGeneration = 0;

  /**
   * Internal linkedSignal snapshot bound to active session state, role, and epoch.
   * Pure computation ensures a fresh unique contextToken reference on auth transition
   * without mutating local generation or discarding the initial request.
   */
  private readonly _snapshot = linkedSignal<AuthTuple, OperationalSnapshot>({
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
   * Computed authorization predicate confirming authenticated session and OrchardOwner role.
   */
  private readonly _isAuthorized = computed<boolean>(
    () =>
      this.authService.sessionState() === 'authenticated' &&
      this.authService.role() === SYSTEM_ROLES[1],
  );

  /**
   * Loaded orchard operational dashboard data, or null when unauthorized, idle, or loading.
   */
  readonly data: Signal<OrchardOperationalDashboardDto | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.data : null;
  });

  /**
   * Operational error state, or null when unauthorized, idle, or successful.
   */
  readonly error: Signal<OwnerOperationalError | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.error : null;
  });

  /**
   * Flag indicating whether HTTP 404 AND Dashboard.OrchardNotFound matched exactly.
   */
  readonly isOrchardNotFound: Signal<boolean> = computed<boolean>(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.isOrchardNotFound : false;
  });

  /**
   * True while an operational dashboard request is in flight.
   */
  readonly loading: Signal<boolean> = computed<boolean>(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.loading : false;
  });

  /**
   * Lifecycle status of the operational data-access boundary.
   */
  readonly state: Signal<OwnerOperationalStateStatus> = computed<OwnerOperationalStateStatus>(
    () => {
      const snap = this._snapshot();
      return this._isAuthorized() ? snap.state : 'idle';
    },
  );

  /**
   * Tears down service state, increments generation counter, and cleans in-memory references.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    this._currentGeneration++;
    const snap = this._snapshot();
    this._snapshot.set({
      ...createIdleSnapshot(),
      contextToken: snap.contextToken,
    });
  }

  /**
   * Resets the operational state to idle and increments the generation counter
   * to immediately discard pending in-flight requests.
   *
   * @returns {void}
   */
  clear(): void {
    this._currentGeneration++;
    const snap = this._snapshot();
    this._snapshot.set({
      ...createIdleSnapshot(),
      contextToken: snap.contextToken,
    });
  }

  /**
   * Loads the owner operational dashboard with the required boundedLimit parameter (5).
   * Discards execution if destroyed or unauthorized.
   *
   * @returns {Promise<void>} Resolves when asynchronous execution and state transition settle.
   */
  async getDashboard(): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    const originEpoch = this.authService.sessionEpoch();
    const originRevision = this.orchardContext.selectionRevision();
    const selected = this.orchardContext.orchardId()
      ? this.orchardContext.data()
      : await this.orchardContext.ensureInitialized();
    if (
      !selected ||
      this._isDestroyed ||
      !this._isAuthorized() ||
      this.authService.sessionEpoch() !== originEpoch ||
      this.orchardContext.selectionRevision() !== originRevision ||
      this.orchardContext.orchardId() !== selected.orchardId
    ) {
      return;
    }
    const snap = this._snapshot();
    const requestGeneration = ++this._currentGeneration;
    const requestContextToken = snap.contextToken;

    this._snapshot.set({
      contextToken: requestContextToken,
      data: null,
      error: null,
      isOrchardNotFound: false,
      loading: true,
      state: 'loading',
    });

    try {
      const dto = await this.api.invoke(dashboardsGetOrchardOperationalDashboard, {
        boundedLimit: 5,
        orchardId: selected.orchardId,
      });

      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestGeneration !== this._currentGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      this._snapshot.set({
        contextToken: currentSnap.contextToken,
        data: dto,
        error: null,
        isOrchardNotFound: false,
        loading: false,
        state: 'success',
      });
    } catch (err: unknown) {
      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestGeneration !== this._currentGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      if (err instanceof SessionDiscardedError) {
        this._snapshot.set({
          ...createIdleSnapshot(),
          contextToken: currentSnap.contextToken,
        });
        return;
      }

      if (err instanceof WaiterTimeoutError) {
        this._snapshot.set({
          contextToken: currentSnap.contextToken,
          data: null,
          error: { kind: 'timeout' },
          isOrchardNotFound: false,
          loading: false,
          state: 'error',
        });
        return;
      }

      if (err instanceof ValidationErrors) {
        const sanitizedValidationErrors =
          err.validationErrors?.map((v) => ({
            field: v.field,
            code: v.code,
          })) ?? null;

        this._snapshot.set({
          contextToken: currentSnap.contextToken,
          data: null,
          error: {
            kind: 'validation',
            errorCode: err.errorCode ?? null,
            traceId: err.traceId ?? null,
            validationErrors: sanitizedValidationErrors,
          },
          isOrchardNotFound: false,
          loading: false,
          state: 'error',
        });
        return;
      }

      if (err instanceof HandledHttpError) {
        const isOrchardNotFound =
          err.status === 404 &&
          err.problem?.errorCode === API_ERROR_CODES.Dashboard_OrchardNotFound;

        this._snapshot.set({
          contextToken: currentSnap.contextToken,
          data: null,
          error: {
            kind: 'http',
            status: err.status,
            errorCode: err.problem?.errorCode ?? err.errorCode ?? null,
            traceId: err.traceId ?? err.problem?.traceId ?? null,
          },
          isOrchardNotFound,
          loading: false,
          state: 'error',
        });
        return;
      }

      const problem = extractProblemDetails(err);
      if (problem) {
        this._snapshot.set({
          contextToken: currentSnap.contextToken,
          data: null,
          error: {
            kind: 'http',
            status: problem.status ?? 400,
            errorCode: problem.errorCode ?? null,
            traceId: problem.traceId ?? null,
          },
          isOrchardNotFound: false,
          loading: false,
          state: 'error',
        });
        return;
      }

      this._snapshot.set({
        contextToken: currentSnap.contextToken,
        data: null,
        error: {
          kind: 'unknown',
        },
        isOrchardNotFound: false,
        loading: false,
        state: 'error',
      });
    }
  }
}
