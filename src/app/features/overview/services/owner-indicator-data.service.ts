import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { Api } from '@api/api';
import { dashboardsGetOrchardOperationalIndicator } from '@api/fn/dashboards/dashboards-get-orchard-operational-indicator';
import { dashboardsGetRecordDetail } from '@api/fn/dashboards/dashboards-get-record-detail';
import { PaginatedListOfOrchardIndicatorItemResponse as PaginatedListOfOrchardIndicatorItemDto } from '@api/models/paginated-list-of-orchard-indicator-item-response';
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
  CanonicalIndicator,
  IndicatorSnapshot,
  OwnerDetailError,
  OwnerIndicatorError,
  SafeRecordType,
  ValidatedRecordDetail,
} from '@core/monitoring/models/owner-indicator.model';
import { OwnerOperationalError } from '@core/monitoring/models/owner-operational-state.model';
import {
  isCanonicalIndicator,
  isSafeRecordType,
  validateSafeRecordDetail,
} from '../utils/owner-record-detail.util';

type AuthTuple = readonly [SessionState, string | null, number, string | null, number];

/**
 * Creates an idle indicator and detail snapshot with a pristine contextToken reference.
 *
 * @returns {IndicatorSnapshot} Fresh idle snapshot.
 */
function createIdleIndicatorSnapshot(): IndicatorSnapshot {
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
 * Domain service managing operational indicator pagination and safe record detail resolution.
 * Coordinates independent indicator/detail request generations, bounds validation,
 * snapshot-first signal evaluation, and error sanitization for Owner Monitoring.
 */
@Injectable()
export class OwnerIndicatorDataService implements OnDestroy {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);

  private _isDestroyed = false;
  private _indicatorGeneration = 0;
  private _detailGeneration = 0;

  /**
   * Internal linkedSignal snapshot bound to active session state, role, and epoch.
   * Ensures state reset on auth transition without losing reactive context token.
   */
  private readonly _snapshot = linkedSignal<AuthTuple, IndicatorSnapshot>({
    source: () =>
      [
        this.authService.sessionState(),
        this.authService.role(),
        this.authService.sessionEpoch(),
        this.orchardContext.orchardId(),
        this.orchardContext.selectionRevision(),
      ] as const,
    computation: () => createIdleIndicatorSnapshot(),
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
   * Loaded paginated indicator list, or null when idle/unauthorized/loading.
   */
  readonly indicatorPage: Signal<PaginatedListOfOrchardIndicatorItemDto | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.indicatorPage : null;
  });

  /**
   * True while an indicator pagination request is in flight.
   */
  readonly loadingIndicator: Signal<boolean> = computed<boolean>(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.loadingIndicator : false;
  });

  /**
   * Error state for indicator pagination, or null when successful/idle.
   */
  readonly indicatorError: Signal<OwnerIndicatorError | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.indicatorError : null;
  });

  /**
   * Currently selected canonical indicator, or null.
   */
  readonly selectedIndicator: Signal<CanonicalIndicator | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.selectedIndicator : null;
  });

  /**
   * Loaded and validated safe record detail payload, or null when closed/idle.
   */
  readonly recordDetail: Signal<ValidatedRecordDetail | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.recordDetail : null;
  });

  /**
   * True while a record detail query is in flight.
   */
  readonly loadingDetail: Signal<boolean> = computed<boolean>(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.loadingDetail : false;
  });

  /**
   * Error state for safe record detail resolution, or null when successful/idle.
   */
  readonly detailError: Signal<OwnerDetailError | null> = computed(() => {
    const snap = this._snapshot();
    return this._isAuthorized() ? snap.detailError : null;
  });

  /**
   * Lifecycle teardown cleaning in-memory state and invalidating active request generations.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    this._indicatorGeneration++;
    this._detailGeneration++;
    const snap = this._snapshot();
    this._snapshot.set({
      ...createIdleIndicatorSnapshot(),
      contextToken: snap.contextToken,
    });
  }

  /**
   * Resets both indicator and detail lanes to idle state, invalidating any pending requests.
   *
   * @returns {void}
   */
  clear(): void {
    this._indicatorGeneration++;
    this._detailGeneration++;
    const snap = this._snapshot();
    this._snapshot.set({
      ...createIdleIndicatorSnapshot(),
      contextToken: snap.contextToken,
    });
  }

  /**
   * Clears the current record detail drawer state and increments detail generation.
   *
   * @returns {void}
   */
  clearRecordDetail(): void {
    this._detailGeneration++;
    const snap = this._snapshot();
    this._snapshot.set({
      ...snap,
      recordDetail: null,
      detailError: null,
      loadingDetail: false,
    });
  }

  /**
   * Loads a paginated list for a specified canonical indicator.
   * Validates parameters, executes API invoke, performs envelope validation,
   * and prevents race conditions across request generations.
   *
   * @param indicator - The canonical indicator type to load.
   * @param pageNumber - Positive 1-based integer page index.
   * @param pageSize - Integer page size between 1 and 100.
   * @returns {Promise<void>} Resolves when state update settles.
   */
  async loadIndicator(
    indicator: CanonicalIndicator | string,
    pageNumber: number,
    pageSize: number,
  ): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    if (!isCanonicalIndicator(indicator)) {
      this._indicatorGeneration++;
      const snap = this._snapshot();
      this._snapshot.set({
        ...snap,
        indicatorPage: null,
        indicatorError: {
          kind: 'validation',
          errorCode: API_ERROR_CODES.Dashboard_Indicator_Invalid,
          validationErrors: [
            { field: 'indicator', code: API_ERROR_CODES.Dashboard_Indicator_Invalid },
          ],
        },
        loadingIndicator: false,
      });
      return;
    }

    let validationError: OwnerOperationalError | null = null;
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      validationError = {
        kind: 'validation',
        errorCode: API_ERROR_CODES.Common_PageNumber_OutOfRange,
        validationErrors: [
          { field: 'pageNumber', code: API_ERROR_CODES.Common_PageNumber_OutOfRange },
        ],
      };
    } else if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      validationError = {
        kind: 'validation',
        errorCode: API_ERROR_CODES.Common_PageSize_OutOfRange,
        validationErrors: [{ field: 'pageSize', code: API_ERROR_CODES.Common_PageSize_OutOfRange }],
      };
    }

    if (validationError) {
      this._indicatorGeneration++;
      const snap = this._snapshot();
      this._snapshot.set({
        ...snap,
        indicatorPage: null,
        indicatorError: validationError,
        loadingIndicator: false,
      });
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
    const requestGeneration = ++this._indicatorGeneration;
    const requestContextToken = snap.contextToken;

    this._snapshot.set({
      ...snap,
      selectedIndicator: indicator,
      indicatorPage: null,
      indicatorError: null,
      loadingIndicator: true,
    });

    try {
      const res = await this.api.invoke(dashboardsGetOrchardOperationalIndicator, {
        indicator,
        pageNumber,
        pageSize,
        orchardId: selected.orchardId,
      });

      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestGeneration !== this._indicatorGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      if (
        !res ||
        !Array.isArray(res.items) ||
        res.items.length > pageSize ||
        res.items.some((item) => item == null) ||
        !res.metadata ||
        !Number.isInteger(res.metadata.pageNumber) ||
        res.metadata.pageNumber !== pageNumber ||
        !Number.isInteger(res.metadata.pageSize) ||
        res.metadata.pageSize !== pageSize ||
        res.metadata.pageSize > 100 ||
        !Number.isInteger(res.metadata.totalCount) ||
        res.metadata.totalCount < 0 ||
        !Number.isInteger(res.metadata.totalPages) ||
        res.metadata.totalPages < 0 ||
        typeof res.metadata.hasNextPage !== 'boolean' ||
        typeof res.metadata.hasPreviousPage !== 'boolean'
      ) {
        this._snapshot.set({
          ...currentSnap,
          indicatorPage: null,
          indicatorError: { kind: 'unknown' },
          loadingIndicator: false,
        });
        return;
      }

      this._snapshot.set({
        ...currentSnap,
        indicatorPage: res,
        indicatorError: null,
        loadingIndicator: false,
      });
    } catch (err: unknown) {
      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestGeneration !== this._indicatorGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      if (err instanceof SessionDiscardedError) {
        this._snapshot.set({
          ...currentSnap,
          indicatorPage: null,
          indicatorError: null,
          loadingIndicator: false,
          selectedIndicator: null,
        });
        return;
      }

      this._snapshot.set({
        ...currentSnap,
        indicatorPage: null,
        indicatorError: this.mapError(err),
        loadingIndicator: false,
      });
    }
  }

  /**
   * Loads safe record detail for the drawer presentation.
   * Validates parameters, executes API invoke, performs entity identity and branch validation,
   * and prevents race conditions across detail generations.
   *
   * @param recordType - The whitelisted safe record type or candidate string.
   * @param recordId - The entity identifier string.
   * @returns {Promise<void>} Resolves when detail state settles.
   */
  async loadRecordDetail(recordType: SafeRecordType | string, recordId: string): Promise<void> {
    if (this._isDestroyed || !this._isAuthorized()) {
      return;
    }

    let detailValidationError: OwnerOperationalError | null = null;
    if (!isSafeRecordType(recordType)) {
      detailValidationError = {
        kind: 'validation',
        errorCode: API_ERROR_CODES.Dashboard_RecordType_Invalid,
        validationErrors: [
          { field: 'recordType', code: API_ERROR_CODES.Dashboard_RecordType_Invalid },
        ],
      };
    } else if (typeof recordId !== 'string' || recordId.trim() === '') {
      detailValidationError = {
        kind: 'validation',
        errorCode: API_ERROR_CODES.Dashboard_RecordId_Required,
        validationErrors: [
          { field: 'recordId', code: API_ERROR_CODES.Dashboard_RecordId_Required },
        ],
      };
    }

    if (detailValidationError) {
      this._detailGeneration++;
      const snap = this._snapshot();
      this._snapshot.set({
        ...snap,
        recordDetail: null,
        detailError: detailValidationError,
        loadingDetail: false,
      });
      return;
    }

    const snap = this._snapshot();
    const requestDetailGen = ++this._detailGeneration;
    const requestContextToken = snap.contextToken;

    this._snapshot.set({
      ...snap,
      recordDetail: null,
      detailError: null,
      loadingDetail: true,
    });

    try {
      const res = await this.api.invoke(dashboardsGetRecordDetail, {
        recordType,
        recordId,
      });

      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestDetailGen !== this._detailGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      const validated = validateSafeRecordDetail(res, recordType, recordId);
      if (!validated) {
        this._snapshot.set({
          ...currentSnap,
          recordDetail: null,
          detailError: { kind: 'unknown' },
          loadingDetail: false,
        });
        return;
      }

      this._snapshot.set({
        ...currentSnap,
        recordDetail: validated,
        detailError: null,
        loadingDetail: false,
      });
    } catch (err: unknown) {
      const currentSnap = this._snapshot();
      if (
        this._isDestroyed ||
        requestDetailGen !== this._detailGeneration ||
        currentSnap.contextToken !== requestContextToken ||
        !this._isAuthorized()
      ) {
        return;
      }

      if (err instanceof SessionDiscardedError) {
        this._snapshot.set({
          ...currentSnap,
          recordDetail: null,
          detailError: null,
          loadingDetail: false,
        });
        return;
      }

      this._snapshot.set({
        ...currentSnap,
        recordDetail: null,
        detailError: this.mapError(err),
        loadingDetail: false,
      });
    }
  }

  /**
   * Pure mapping utility translating unexpected runtime errors into structured OwnerOperationalError.
   *
   * @param err - Unknown caught error instance.
   * @returns {OwnerOperationalError} Standardized operational error.
   */
  mapError(err: unknown): OwnerOperationalError {
    if (err instanceof WaiterTimeoutError) {
      return { kind: 'timeout' };
    }

    if (err instanceof ValidationErrors) {
      const sanitizedValidationErrors =
        err.validationErrors?.map((v) => ({
          field: v.field,
          code: v.code,
        })) ?? null;

      return {
        kind: 'validation',
        errorCode: err.errorCode ?? null,
        traceId: err.traceId ?? null,
        validationErrors: sanitizedValidationErrors,
      };
    }

    if (err instanceof HandledHttpError) {
      return {
        kind: 'http',
        status: err.status,
        errorCode: err.problem?.errorCode ?? err.errorCode ?? null,
        traceId: err.traceId ?? err.problem?.traceId ?? null,
      };
    }

    const problem = extractProblemDetails(err);
    if (problem) {
      return {
        kind: 'http',
        status: problem.status ?? 400,
        errorCode: problem.errorCode ?? null,
        traceId: problem.traceId ?? null,
      };
    }

    return { kind: 'unknown' };
  }
}
