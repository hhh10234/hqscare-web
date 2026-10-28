import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import {
  ATTACHED_BEARER_TOKEN,
  LOGOUT_CREDENTIAL_SNAPSHOT,
  ORIGIN_SESSION_EPOCH,
} from '@core/constants/http-context.constants';
import { isExcludedAuthEndpoint, isTargetApiUrl } from './utils/http-url.util';

/**
 * Functional HTTP interceptor attaching Bearer authorization tokens to outgoing API requests.
 * Skips non-target origins and public auth endpoints, sets session epoch context, and handles logout credential snapshots.
 *
 * @param req - The outgoing HttpRequest object being intercepted.
 * @param next - The HttpHandlerFn callback delegating to the next interceptor in the chain.
 * @returns {Observable<HttpEvent<unknown>>} An observable stream of the intercepted HTTP events.
 */
export const bearerInterceptor: HttpInterceptorFn = (req, next) => {
  const pageOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200';

  if (!isTargetApiUrl(req.url, environment.apiBaseUrl, pageOrigin)) {
    return next(req);
  }

  try {
    const resolvedReq = new URL(req.url, pageOrigin);
    if (isExcludedAuthEndpoint(resolvedReq.pathname)) {
      return next(req);
    }
  } catch {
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
