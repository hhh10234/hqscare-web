import {
  HttpErrorResponse,
  HttpEvent,
  HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
  IS_LOGOUT_REQUEST,
  ORIGIN_SESSION_EPOCH,
  RESET_REQUEST_OWNERSHIP,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { LanguageService } from '@core/i18n/language.service';
import { SettlementState } from '@core/i18n/models/language.model';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { environment } from '@env/environment';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { from, of, throwError } from 'rxjs';
import { catchError, map, mergeMap, take, timeout } from 'rxjs/operators';
import { normalizeBlobError } from './utils/blob-error.util';
import { API_ERROR_CODES } from './api-error-codes';
import { PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY } from './constants/http-error.constants';
import {
  createSafeProblemFallback,
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isPasswordChangeRequiredProblem,
  parseRetryAfterHeader,
  resolveErrorMessage,
  ValidationErrors,
} from './utils/http-error.util';
import { isTargetApiUrl, isWorkerPortalRequestUrl } from './utils/http-url.util';

/**
 * Functional HTTP interceptor handling global error logging, session discard verification, and user-facing notifications.
 * Catches HTTP errors, waits for active i18n settlement, suppresses discarded session side effects, and displays PrimeNG toast messages.
 * Passes `/api/worker-portal/**` requests directly through so Worker Portal owns its error lifecycle and never touches User session state.
 *
 * @param req - The outgoing HttpRequest object being intercepted.
 * @param next - The HttpHandlerFn callback delegating to the next interceptor in the chain.
 * @returns {Observable<HttpEvent<unknown>>} An observable stream of the intercepted HTTP events.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const pageOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200';

  if (
    req.context.get(WORKER_PORTAL_REQUIRED_SCHEME) !== null ||
    isWorkerPortalRequestUrl(req.url, pageOrigin)
  ) {
    return next(req);
  }

  if (!isTargetApiUrl(req.url, environment.apiBaseUrl, pageOrigin)) {
    return next(req);
  }

  const router = inject(Router, { optional: true });
  const messageService = inject(MessageService, { optional: true });
  const languageService = inject(LanguageService, { optional: true });
  const translate = inject(TranslateService, { optional: true });
  const tokenStorage = inject(TokenStorageService);

  const pathname = new URL(req.url, pageOrigin).pathname;

  const isResetEndpoint =
    pathname === '/api/auth/password-reset/request' ||
    pathname === '/api/auth/password-reset/confirm';

  /**
   * Checks whether caller context still retains ownership of a password reset request.
   * Suppresses delayed error toasts when caller context unmounted or changed.
   *
   * @returns {boolean} True if ownership is confirmed, otherwise false.
   */
  const checkResetOwnership = (): boolean => {
    if (!isResetEndpoint) return true;
    try {
      return !!req.context.get(RESET_REQUEST_OWNERSHIP)?.();
    } catch {
      return false;
    }
  };

  /**
   * Checks whether the current session epoch has been invalidated, tombstoned, or revoked across browser tabs.
   *
   * @returns {boolean} True if the session has been discarded or superseded, otherwise false.
   */
  const checkSessionEpochDiscard = (): boolean => {
    const originEpoch = req.context.get(ORIGIN_SESSION_EPOCH);
    if (originEpoch === null) {
      return false;
    }
    const latestEpoch = tokenStorage.getSharedEpoch();
    const tombstone = tokenStorage.getTombstone();
    const revokedEpoch = tokenStorage.getRevokedEpoch();

    return (
      originEpoch !== latestEpoch ||
      tombstone !== null ||
      (revokedEpoch !== null && revokedEpoch >= originEpoch) ||
      tokenStorage.isRevoked()
    );
  };

  const isLogoutReq = req.context.get(IS_LOGOUT_REQUEST);

  /**
   * Checks notification ownership without changing authentication error handling.
   * @returns {boolean} Whether the feature still owns this request's presentation.
   */
  const checkFeatureOwnership = (): boolean => {
    const ownsRequest = req.context.get(FEATURE_REQUEST_OWNERSHIP);
    try {
      return ownsRequest === null || ownsRequest();
    } catch {
      return false;
    }
  };

  /**
   * Safely retrieves a localized string from TranslateService.
   * If TranslateService is absent, returns the English key directly.
   *
   * @param key - The translation key path or English sentence to look up.
   * @param interpolateParams - Optional interpolation parameters.
   * @returns {string} The resolved translation text or the English key.
   */
  const getTranslation = (key: string, interpolateParams?: Record<string, unknown>): string => {
    if (!translate) {
      return key;
    }
    const val = translate.instant(key, interpolateParams);
    return typeof val === 'string' && val.length > 0 ? val : key;
  };

  /**
   * Schedules a toast notification callback to run after the active language dictionary has successfully settled.
   * Ensures toasts are not displayed if the session was discarded or if i18n completely failed.
   *
   * @param action - Callback invoked with the settled language state to display the toast message.
   */
  const scheduleToast = (action: (settlement: SettlementState) => void): void => {
    if (!messageService || !translate || !checkResetOwnership() || !checkFeatureOwnership()) {
      return;
    }
    if (!languageService) {
      if (!isLogoutReq && checkSessionEpochDiscard()) {
        return;
      }
      action({ status: 'target-success', lang: 'vi', requestId: 0 });
      return;
    }
    languageService
      .waitForSettlement()
      .pipe(
        take(1),
        timeout({ first: 3000, with: () => of(null) }),
        catchError(() => of(null)),
      )
      .subscribe((settlement) => {
        if (
          !settlement ||
          settlement.status === 'all-failed' ||
          !checkResetOwnership() ||
          !checkFeatureOwnership() ||
          (!isLogoutReq && checkSessionEpochDiscard())
        ) {
          return;
        }
        action(settlement);
      });
  };

  return next(req).pipe(
    catchError((error: unknown) => {
      if (
        req.responseType !== 'blob' ||
        !req.context.get(FEATURE_FORM_ERRORS) ||
        !(error instanceof HttpErrorResponse) ||
        !(error.error instanceof Blob)
      )
        return throwError(() => error);
      return from(normalizeBlobError(error)).pipe(
        mergeMap((normalized) => throwError(() => normalized)),
      );
    }),
    map((event: HttpEvent<unknown>) => {
      if (event instanceof HttpResponse) {
        if (!isLogoutReq && checkSessionEpochDiscard()) {
          throw new SessionDiscardedError('Session epoch mismatch or revoked in response handler');
        }
      }
      return event;
    }),
    catchError((err: unknown) => {
      // A. Session Discarded Error: rethrow immediately, suppress side effects
      if (err instanceof SessionDiscardedError) {
        return throwError(() => err);
      }

      // B. Waiter Timeout Error: schedule warning toast and rethrow
      if (err instanceof WaiterTimeoutError) {
        scheduleToast(() => {
          messageService?.add({
            severity: 'warn',
            summary: getTranslation('Synchronization Timeout'),
            detail: getTranslation(
              'Multi-tab session synchronization timed out. Please retry manually or sign in again.',
            ),
          });
        });
        return throwError(() => err);
      }

      const problem =
        extractProblemDetails(err) ??
        createSafeProblemFallback(
          err instanceof HttpErrorResponse ? err.status : null,
          err instanceof HttpErrorResponse ? err.statusText : null,
        );

      // C. Logout Request Error: schedule warning toast and rethrow
      if (isLogoutReq) {
        const traceId = problem?.traceId;
        scheduleToast(() => {
          const summary = getTranslation('Sign Out Error');
          const detail = traceId
            ? getTranslation(
                'Server sign out failed (Trace ID: {{traceId}}). Local session was cleared.',
                { traceId },
              )
            : getTranslation('Server sign out failed. Local session was cleared.');

          messageService?.add({ severity: 'warn', summary, detail });
        });
        return throwError(() => err);
      }

      // D. Session Epoch Discard check before handling general errors
      if (checkSessionEpochDiscard()) {
        return throwError(
          () => new SessionDiscardedError('Session epoch mismatch or revoked in error handler'),
        );
      }

      // E. Non-HttpErrorResponse: rethrow as-is
      if (!(err instanceof HttpErrorResponse)) {
        return throwError(() => err);
      }

      // F. RANH GIỚI BẮT BUỘC - Refresh Endpoint:
      // Rethrow raw HttpErrorResponse immediately to preserve headers, status, and body for AuthService.handleRefreshError.
      // error.interceptor must never wrap or toast refresh endpoint errors.
      if (pathname === '/api/auth/refresh-token') {
        return throwError(() => err);
      }

      // Public mailbox reset owns its errors and never changes the ambient session.
      if (pathname === '/api/auth/access-reset/confirm') return throwError(() => err);

      // G. Classification for Caller / Presentation Layer

      const isPublicAuthEndpoint =
        pathname === '/api/auth/login' || pathname === '/api/auth/register' || isResetEndpoint;
      if (
        !isPublicAuthEndpoint &&
        req.context.get(FEATURE_FORM_ERRORS) &&
        (err.status === 400 || err.status === 404 || err.status === 409)
      ) {
        return throwError(() => err);
      }

      // HTTP 400 Bad Request
      if (err.status === 400) {
        const validationErrors = extractValidationErrors(problem);
        if (validationErrors.length > 0) {
          return throwError(
            () =>
              new ValidationErrors(validationErrors, {
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                detail: problem.detail,
              }),
          );
        }
        return throwError(() => problem);
      }

      // HTTP 401 Unauthorized
      if (err.status === 401) {
        if (pathname === '/api/auth/login' || isResetEndpoint) {
          return throwError(() => problem);
        }

        if (problem.errorCode === 'Auth.RefreshTokenReused') {
          scheduleToast(() => {
            if (checkSessionEpochDiscard()) return;
            const summary = getTranslation('Security Warning');
            let detail = getTranslation(
              'Insecure session detected or refresh token reused. You have been signed out.',
            );
            if (problem.traceId && !detail.includes(problem.traceId)) {
              detail += getTranslation(' (Trace ID: {{traceId}})', {
                traceId: problem.traceId,
              });
            }
            messageService?.add({ severity: 'error', summary, detail });
          });
          void router?.navigate([ROUTES_REGISTRY.login.router]);
          return throwError(
            () =>
              new HandledHttpError({
                status: 401,
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                problem,
              }),
          );
        }

        return throwError(() => err);
      }

      // HTTP 403 Forbidden
      if (err.status === 403) {
        if (isPasswordChangeRequiredProblem(problem, 403)) {
          if (!checkSessionEpochDiscard()) {
            tokenStorage.setMustChangePassword(true);
            void router?.navigate([ROUTES_REGISTRY.profile.router]);
          }
          scheduleToast(() => {
            if (checkSessionEpochDiscard()) return;
            const summary = getTranslation(PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY);
            const detail = resolveErrorMessage(problem, 403, translate);
            messageService?.add({ severity: 'warn', summary, detail });
          });
          return throwError(
            () =>
              new HandledHttpError({
                status: 403,
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                problem,
              }),
          );
        }

        if (problem.errorCode === 'User.AccountLockedTemporarily') {
          scheduleToast(() => {
            if (checkSessionEpochDiscard()) return;
            const summary = getTranslation('Temporary Lock');
            const detail = resolveErrorMessage(problem, 403, translate);
            messageService?.add({ severity: 'warn', summary, detail });
          });
          return throwError(
            () =>
              new HandledHttpError({
                status: 403,
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                problem,
              }),
          );
        }

        if (problem.errorCode === 'User.AccountLocked') {
          scheduleToast(() => {
            if (checkSessionEpochDiscard()) return;
            const summary = getTranslation('Account Locked');
            const detail = resolveErrorMessage(problem, 403, translate);
            messageService?.add({ severity: 'error', summary, detail });
          });
          return throwError(
            () =>
              new HandledHttpError({
                status: 403,
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                problem,
              }),
          );
        }

        scheduleToast(() => {
          if (checkSessionEpochDiscard()) return;
          const summary = getTranslation('You do not have permission to perform this action.');
          const detail = resolveErrorMessage(problem, 403, translate);
          messageService?.add({ severity: 'error', summary, detail });
        });
        return throwError(
          () =>
            new HandledHttpError({
              status: 403,
              traceId: problem.traceId,
              errorCode: problem.errorCode,
              problem,
            }),
        );
      }

      // HTTP 404 Not Found
      if (err.status === 404) {
        if (
          req.method === 'GET' &&
          pathname === '/api/orchardmap' &&
          problem.errorCode === API_ERROR_CODES.MemberOrchard_NotFoundForOwner
        ) {
          return throwError(
            () =>
              new HandledHttpError({
                status: 404,
                traceId: problem.traceId,
                errorCode: problem.errorCode,
                problem,
              }),
          );
        }
      }

      // HTTP 409 Conflict
      if (err.status === 409) {
        // Business error at register endpoint (e.g. User.EmailAlreadyExists): throw ProblemDetails directly to form without global toast
        if (pathname === '/api/auth/register') {
          return throwError(() => problem);
        }

        scheduleToast(() => {
          if (checkSessionEpochDiscard()) return;
          const summary = getTranslation('Data conflict.');
          const detail = resolveErrorMessage(problem, 409, translate);
          messageService?.add({ severity: 'error', summary, detail });
        });
        return throwError(
          () =>
            new HandledHttpError({
              status: 409,
              traceId: problem.traceId,
              errorCode: problem.errorCode,
              problem,
            }),
        );
      }

      // HTTP 429 Too Many Requests
      if (err.status === 429) {
        const retryAfter = parseRetryAfterHeader(err.headers.get('Retry-After'));
        scheduleToast(() => {
          if (checkSessionEpochDiscard()) return;
          const summary = getTranslation('Too Many Requests');
          let detail =
            retryAfter !== null
              ? getTranslation('Please try again in {{seconds}} seconds.', {
                  seconds: retryAfter,
                })
              : resolveErrorMessage(problem, 429, translate);

          if (problem?.traceId && !detail.includes(problem.traceId)) {
            detail += getTranslation(' (Trace ID: {{traceId}})', {
              traceId: problem.traceId,
            });
          }

          messageService?.add({ severity: 'warn', summary, detail });
        });
        return throwError(
          () =>
            new HandledHttpError({
              status: 429,
              traceId: problem.traceId,
              retryAfter,
              errorCode: problem.errorCode,
              problem,
            }),
        );
      }

      // 5xx Server Error & Status 0 Network Error
      if (err.status >= 500 || err.status === 0) {
        scheduleToast(() => {
          if (checkSessionEpochDiscard()) return;
          const summary =
            err.status === 0
              ? getTranslation('Could not connect to server. Please check your network connection.')
              : getTranslation('Internal server error. Please try again later.');
          const detail = resolveErrorMessage(problem, err.status, translate);
          messageService?.add({ severity: 'error', summary, detail });
        });
        return throwError(
          () =>
            new HandledHttpError({
              status: err.status,
              traceId: problem.traceId,
              errorCode: problem.errorCode,
              problem,
            }),
        );
      }

      // Other HTTP Errors
      scheduleToast(() => {
        if (checkSessionEpochDiscard()) return;
        const summary = getTranslation('An unexpected error occurred.');
        const detail = resolveErrorMessage(problem, err.status, translate);
        messageService?.add({ severity: 'error', summary, detail });
      });
      return throwError(
        () =>
          new HandledHttpError({
            status: err.status,
            traceId: problem.traceId,
            errorCode: problem.errorCode,
            problem,
          }),
      );
    }),
  );
};
