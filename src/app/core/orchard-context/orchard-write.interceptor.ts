import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { isTargetApiUrl } from '@core/http/utils/http-url.util';
import { environment } from '@env/environment';
import { defer, finalize } from 'rxjs';
import { ORCHARD_WRITE_STATE } from './orchard-write-state';

/**
 * Holds the active orchard while an owner API write is subscribed, including refresh/replay.
 * Does not attach credentials, retry requests, inspect payloads, or change auth/error semantics.
 * @param request - Original HTTP request.
 * @param next - Remaining HTTP pipeline.
 * @returns {Observable<HttpEvent<unknown>>} The unchanged request stream with a scoped write hold.
 */
export const orchardWriteInterceptor: HttpInterceptorFn = (request, next) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200';
  if (
    !['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) ||
    !isTargetApiUrl(request.url, environment.apiBaseUrl, origin)
  ) {
    return next(request);
  }
  const pathname = new URL(request.url, origin).pathname;
  if (
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/worker-portal' ||
    pathname.startsWith('/api/worker-portal/')
  ) {
    return next(request);
  }
  const auth = inject(AuthService);
  if (auth.sessionState() !== 'authenticated' || auth.currentRole() !== 'OrchardOwner') {
    return next(request);
  }
  const state = inject(ORCHARD_WRITE_STATE);
  const epoch = auth.sessionEpoch();
  return defer(() => {
    if (state.switching()) {
      throw new Error('An orchard switch is in progress.');
    }
    state.pending.update((counts) => new Map(counts).set(epoch, (counts.get(epoch) ?? 0) + 1));
    return defer(() => next(request)).pipe(
      finalize(() => {
        state.pending.update((counts) => {
          const nextCounts = new Map(counts);
          const remaining = (counts.get(epoch) ?? 1) - 1;
          if (remaining > 0) {
            nextCounts.set(epoch, remaining);
          } else {
            nextCounts.delete(epoch);
          }
          return nextCounts;
        });
      }),
    );
  });
};
