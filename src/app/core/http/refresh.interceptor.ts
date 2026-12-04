import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { TokenStorageService } from '@core/auth/token-storage.service';
import {
  ATTACHED_BEARER_TOKEN,
  HAS_BEEN_REPLAYED,
  ORIGIN_SESSION_EPOCH,
  SKIP_REFRESH,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import {
  isExcludedAuthEndpoint,
  isTargetApiUrl,
  isWorkerPortalRequestUrl,
} from './utils/http-url.util';

/**
 * Functional HTTP interceptor handling 401 Unauthorized responses by initiating a single-flight token refresh.
 * Enforces a maximum of one replay per request, verifies multi-tab session epoch integrity, and replays the request with the new token.
 * Completely bypasses `/api/worker-portal/**` requests so Worker 401s never trigger User refresh or logout (`ADR-FE-009` `R1`–`R2`).
 *
 * @param req - The outgoing HttpRequest object being intercepted.
 * @param next - The HttpHandlerFn callback delegating to the next interceptor in the chain.
 * @returns {Observable<HttpEvent<unknown>>} An observable stream of the intercepted HTTP events.
 */
export const refreshInterceptor: HttpInterceptorFn = (req, next) => {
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

  const authService = inject(AuthService);
  const tokenStorage = inject(TokenStorageService);

  return next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
        return throwError(() => err);
      }

      if (req.context.get(SKIP_REFRESH)) {
        return throwError(() => err);
      }

      try {
        const resolvedReq = new URL(req.url, pageOrigin);
        if (isExcludedAuthEndpoint(resolvedReq.pathname)) {
          return throwError(() => err);
        }
      } catch {
        return throwError(() => err);
      }

      // Max 1 replay check: if already replayed, fail-closed and logout
      if (req.context.get(HAS_BEEN_REPLAYED)) {
        const originEpoch = req.context.get(ORIGIN_SESSION_EPOCH) ?? authService.currentEpoch;
        const currentSharedEpoch = tokenStorage.getSharedEpoch();
        if (originEpoch !== currentSharedEpoch || originEpoch !== authService.currentEpoch) {
          return throwError(
            () => new SessionDiscardedError('Session epoch mismatch on replayed request'),
          );
        }
        void authService.logout(originEpoch);
        return throwError(() => err);
      }

      // Shared storage check before queuing refresh
      const originEpoch = req.context.get(ORIGIN_SESSION_EPOCH) ?? authService.currentEpoch;
      const latestSharedEpoch = tokenStorage.getSharedEpoch();
      const tombstone = tokenStorage.getTombstone();
      const revokedEpoch = tokenStorage.getRevokedEpoch();

      if (
        originEpoch !== latestSharedEpoch ||
        tombstone !== null ||
        (revokedEpoch !== null && revokedEpoch >= originEpoch) ||
        tokenStorage.isRevoked()
      ) {
        return throwError(
          () => new SessionDiscardedError('Session epoch mismatch or revoked before refresh'),
        );
      }

      const authHeader = req.headers.get('Authorization');
      const failedToken = authHeader?.startsWith('Bearer ')
        ? authHeader.substring(7)
        : (req.context.get(ATTACHED_BEARER_TOKEN) ?? tokenStorage.accessToken());

      // Single-flight refresh token via AuthService
      return from(authService.refreshToken(failedToken)).pipe(
        switchMap((newToken) => {
          // Pre-replay verification: verify session state hasn't changed during refresh
          const postRefreshSharedEpoch = tokenStorage.getSharedEpoch();
          const postRefreshTombstone = tokenStorage.getTombstone();
          const postRefreshRevokedEpoch = tokenStorage.getRevokedEpoch();

          if (
            originEpoch !== postRefreshSharedEpoch ||
            postRefreshTombstone !== null ||
            (postRefreshRevokedEpoch !== null && postRefreshRevokedEpoch >= originEpoch) ||
            tokenStorage.isRevoked()
          ) {
            return throwError(
              () => new SessionDiscardedError('Session epoch mismatch or revoked during refresh'),
            );
          }

          req.context.set(HAS_BEEN_REPLAYED, true);
          req.context.set(ATTACHED_BEARER_TOKEN, newToken);

          const clonedReq = req.clone({
            setHeaders: {
              Authorization: `Bearer ${newToken}`,
            },
          });

          return next(clonedReq).pipe(
            catchError((replayErr: unknown) => {
              if (replayErr instanceof HttpErrorResponse && replayErr.status === 401) {
                const currentSharedEpoch = tokenStorage.getSharedEpoch();
                if (
                  originEpoch !== currentSharedEpoch ||
                  originEpoch !== authService.currentEpoch
                ) {
                  return throwError(
                    () => new SessionDiscardedError('Session epoch mismatch on replay 401'),
                  );
                }
                void authService.logout(originEpoch);
              }
              return throwError(() => replayErr);
            }),
          );
        }),
      );
    }),
  );
};
