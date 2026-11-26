import { describe, expect, it } from 'vitest';
import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import { normalizeNotificationError } from '@app/features/monitoring/utils/notification-error.util';
import {
  assertPublicState,
  type GetServiceTestContext,
} from './notifications-get-service.test-support';

/**
 * Registers error handling and owning normalizer wiring test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceErrorsTests(getContext: () => GetServiceTestContext): void {
  describe('error handling and owning normalizer wiring', () => {
    interface NormalizerCase {
      readonly name: string;
      readonly rawError: unknown;
      readonly expected: NotificationError;
    }

    const NORMALIZER_CASES: readonly NormalizerCase[] = [
      {
        name: 'WaiterTimeoutError',
        rawError: new WaiterTimeoutError('Request timeout'),
        expected: { kind: 'timeout' },
      },
      {
        name: 'HandledHttpError 404',
        rawError: new HandledHttpError({
          status: 404,
          retryAfter: null,
          errorCode: 'NOT_FOUND',
          traceId: 'trace-404',
        }),
        expected: {
          kind: 'handled',
          status: 404,
          retryAfter: null,
          errorCode: 'NOT_FOUND',
          traceId: 'trace-404',
        },
      },
      {
        name: 'HandledHttpError 500',
        rawError: new HandledHttpError({
          status: 500,
          retryAfter: 30,
          errorCode: 'SERVER_ERROR',
          traceId: 'trace-500',
        }),
        expected: {
          kind: 'handled',
          status: 500,
          retryAfter: 30,
          errorCode: 'SERVER_ERROR',
          traceId: 'trace-500',
        },
      },
      {
        name: 'ValidationErrors',
        rawError: new ValidationErrors([{ field: 'pageNumber', code: 'MIN_VALUE' }], {
          errorCode: 'VALIDATION_FAILED',
          traceId: 'trace-val',
        }),
        expected: {
          kind: 'validation',
          errorCode: 'VALIDATION_FAILED',
          traceId: 'trace-val',
          validationErrors: [{ field: 'pageNumber', code: 'MIN_VALUE' }],
        },
      },
      {
        name: 'Unknown runtime error',
        rawError: new Error('Unexpected network failure'),
        expected: { kind: 'unknown' },
      },
    ];

    it.each(NORMALIZER_CASES)(
      'normalizes $name through guarded settleRawError into domain error',
      async ({ rawError, expected }) => {
        const { invokeMock, service } = getContext();
        invokeMock.mockRejectedValue(rawError);
        const outcome = await service.loadNotifications();
        expect(outcome).toStrictEqual({ kind: 'error', error: expected });
        assertPublicState(service, { loading: false, page: null, error: expected });
      },
    );

    it('proves normalizer proxy witness detects invocation when normalizer is actually reached', () => {
      let probeReached = false;
      const probe = new Proxy(new Error('probe-error'), {
        getPrototypeOf(target) {
          probeReached = true;
          return Reflect.getPrototypeOf(target);
        },
      });
      expect(probeReached).toBe(false);
      const result = normalizeNotificationError(probe);
      expect(probeReached).toBe(true);
      expect(result).toStrictEqual({ kind: 'unknown' });
    });

    it('handles SessionDiscardedError by resetting snapshot to idle with no UI error', async () => {
      const { invokeMock, service } = getContext();
      invokeMock.mockRejectedValue(new SessionDiscardedError('Session expired during load'));
      const outcome = await service.loadNotifications();
      expect(outcome).toStrictEqual({ kind: 'discarded' });
      assertPublicState(service, {
        loading: false,
        page: null,
        error: null,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
      });
    });
  });
}
