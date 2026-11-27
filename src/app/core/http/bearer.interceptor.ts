import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import {
  ATTACHED_BEARER_TOKEN,
  LOGOUT_CREDENTIAL_SNAPSHOT,
  ORIGIN_SESSION_EPOCH,
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
} from '@core/constants/http-context.constants';
import { throwError } from 'rxjs';
import {
  isExcludedAuthEndpoint,
  isTargetApiUrl,
  isWorkerPortalBootstrapEndpoint,
  isWorkerPortalEndpoint,
  isWorkerPortalEndpointAllowedForScheme,
  WorkerPortalAuthIsolationError,
} from './utils/http-url.util';

/**
 * Functional HTTP interceptor attaching Bearer authorization tokens to outgoing API requests.
 * Enforces strict fail-closed principal isolation for `/api/worker-portal/**` (`ADR-FE-009` `R1`–`R2`)
 * and skips non-target origins and public User auth endpoints.
 *
 * @param req - The outgoing HttpRequest object being intercepted.
 * @param next - The HttpHandlerFn callback delegating to the next interceptor in the chain.
 * @returns {Observable<HttpEvent<unknown>>} An observable stream of the intercepted HTTP events.
 */
export const bearerInterceptor: HttpInterceptorFn = (req, next) => {
  const pageOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200';

  const requiredWorkerScheme = req.context.get(WORKER_PORTAL_REQUIRED_SCHEME);
  const urlMatchesTargetApi = isTargetApiUrl(req.url, environment.apiBaseUrl, pageOrigin);
  let resolvedPathname: string | null;
  try {
    resolvedPathname = new URL(req.url, pageOrigin).pathname;
  } catch {
    resolvedPathname = null;
  }

  const isWorkerPortalPath = resolvedPathname !== null && isWorkerPortalEndpoint(resolvedPathname);

  if (requiredWorkerScheme !== null || isWorkerPortalPath) {
    if (!urlMatchesTargetApi || resolvedPathname === null || !isWorkerPortalPath) {
      return throwError(
        () =>
          new WorkerPortalAuthIsolationError(
            'Worker Portal request rejected because URL does not target the configured Worker Portal API origin.',
          ),
      );
    }

    const workerToken = req.context.get(WORKER_PORTAL_BEARER_TOKEN);
    if (isWorkerPortalBootstrapEndpoint(resolvedPathname)) {
      if (
        requiredWorkerScheme !== 'bootstrap' ||
        req.method.toUpperCase() !== 'POST' ||
        (typeof workerToken === 'string' && workerToken.trim().length > 0)
      ) {
        return throwError(
          () =>
            new WorkerPortalAuthIsolationError(
              'Worker Portal bootstrap request must specify bootstrap scheme without any Bearer token.',
            ),
        );
      }

      const cleanReq = req.headers.has('Authorization')
        ? req.clone({ headers: req.headers.delete('Authorization') })
        : req;
      return next(cleanReq);
    }

    if (
      requiredWorkerScheme === null ||
      requiredWorkerScheme === 'bootstrap' ||
      typeof workerToken !== 'string' ||
      workerToken.trim().length === 0 ||
      !isWorkerPortalEndpointAllowedForScheme(resolvedPathname, req.method, requiredWorkerScheme)
    ) {
      return throwError(
        () =>
          new WorkerPortalAuthIsolationError(
            'Worker Portal request rejected because Bearer token or required scheme is invalid for this endpoint.',
          ),
      );
    }

    const clonedWorkerReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${workerToken.trim()}`,
      },
    });
    return next(clonedWorkerReq);
  }

  if (!urlMatchesTargetApi || resolvedPathname === null) {
    return next(req);
  }

  if (isExcludedAuthEndpoint(resolvedPathname)) {
    return next(req);
  }

  const authService = inject(AuthService);
  const tokenStorage = inject(TokenStorageService);

  const originEpoch = req.context.get(ORIGIN_SESSION_EPOCH) ?? authService.currentEpoch;
  req.context.set(ORIGIN_SESSION_EPOCH, originEpoch);

  const logoutSnapshot = req.context.get(LOGOUT_CREDENTIAL_SNAPSHOT);
  if (logoutSnapshot?.accessToken) {
    req.context.set(ATTACHED_BEARER_TOKEN, logoutSnapshot.accessToken);
    const cloned = req.clone({
      setHeaders: {
        Authorization: `Bearer ${logoutSnapshot.accessToken}`,
      },
    });
    return next(cloned);
  }

  const token = tokenStorage.accessToken();
  if (token) {
    req.context.set(ATTACHED_BEARER_TOKEN, token);
    const cloned = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
    return next(cloned);
  }

  return next(req);
};
