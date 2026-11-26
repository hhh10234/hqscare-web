import { SessionDiscardedError, WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { normalizeNotificationError } from './notification-error.util';

describe('normalizeNotificationError', () => {
  describe('SessionDiscardedError', () => {
    it('normalizes to discarded kind without extra properties', () => {
      const result = normalizeNotificationError(new SessionDiscardedError());
      expect(result).toEqual({ kind: 'discarded' });
    });
  });

  describe('WaiterTimeoutError', () => {
    it('normalizes to timeout kind without extra properties', () => {
      const result = normalizeNotificationError(new WaiterTimeoutError());
      expect(result).toEqual({ kind: 'timeout' });
    });
  });

  describe('ValidationErrors', () => {
    it('sanitizes validation entries and normalizes metadata', () => {
      const rawEntries = [
        { field: 'title', code: 'REQUIRED', message: 'Title is required', extra: 123 },
        { field: '', code: '' },
        { field: 'description' },
        { code: 'INVALID' },
      ];
      const error = new ValidationErrors(rawEntries, {
        errorCode: 'VAL_FAIL',
        traceId: 'trace-1',
      });

      const result = normalizeNotificationError(error);

      expect(result).toEqual({
        kind: 'validation',
        errorCode: 'VAL_FAIL',
        traceId: 'trace-1',
        validationErrors: [
          { field: 'title', code: 'REQUIRED' },
          { field: '', code: '' },
          { field: 'description' },
          { code: 'INVALID' },
        ],
      });
      if (result.kind === 'validation') {
        expect(Object.prototype.hasOwnProperty.call(result.validationErrors[2], 'code')).toBe(
          false,
        );
        expect(Object.prototype.hasOwnProperty.call(result.validationErrors[3], 'field')).toBe(
          false,
        );
      }
    });

    it('handles empty entries and nullish metadata with fresh references', () => {
      const inputList = [{ field: 'name', code: 'EMPTY' }];
      const error = new ValidationErrors(inputList);

      const result = normalizeNotificationError(error);

      expect(result).toEqual({
        kind: 'validation',
        errorCode: null,
        traceId: null,
        validationErrors: [{ field: 'name', code: 'EMPTY' }],
      });
      if (result.kind === 'validation') {
        expect(result.validationErrors).not.toBe(inputList);
        expect(result.validationErrors[0]).not.toBe(inputList[0]);
      }
    });
  });

  describe('HandledHttpError', () => {
    it('preserves retryAfter 0 and valid status codes', () => {
      const error = new HandledHttpError({
        status: 429,
        retryAfter: 0,
        errorCode: 'RATE_LIMIT',
        traceId: 'trace-429',
      });

      const result = normalizeNotificationError(error);

      expect(result).toEqual({
        kind: 'handled',
        status: 429,
        retryAfter: 0,
        errorCode: 'RATE_LIMIT',
        traceId: 'trace-429',
      });
    });

    it('preserves positive retryAfter and status 0', () => {
      const error = new HandledHttpError({ status: 0, retryAfter: 30 });
      const result = normalizeNotificationError(error);
      expect(result).toEqual({
        kind: 'handled',
        status: 0,
        retryAfter: 30,
        errorCode: null,
        traceId: null,
      });
    });

    it('normalizes invalid status codes and nullish retryAfter to null', () => {
      const invalidStatuses = [-1, 400.5, 600, NaN];
      for (const status of invalidStatuses) {
        const error = new HandledHttpError({ status });
        const result = normalizeNotificationError(error);
        expect(result).toEqual({
          kind: 'handled',
          status: null,
          retryAfter: null,
          errorCode: null,
          traceId: null,
        });
      }
    });

    it('uses top-level metadata only without falling back to nested problem', () => {
      const errorWithoutTopLevel = new HandledHttpError({
        status: 400,
        problem: { errorCode: 'NESTED_CODE', traceId: 'nested-trace' },
      });
      expect(normalizeNotificationError(errorWithoutTopLevel)).toEqual({
        kind: 'handled',
        status: 400,
        retryAfter: null,
        errorCode: null,
        traceId: null,
      });

      const errorWithConflictingTopLevel = new HandledHttpError({
        status: 400,
        errorCode: 'TOP_CODE',
        traceId: 'top-trace',
        problem: { errorCode: 'NESTED_CONFLICT', traceId: 'nested-conflict' },
      });
      expect(normalizeNotificationError(errorWithConflictingTopLevel)).toEqual({
        kind: 'handled',
        status: 400,
        retryAfter: null,
        errorCode: 'TOP_CODE',
        traceId: 'top-trace',
      });
    });
  });

  describe('Unknown fallback', () => {
    it('returns unknown kind without throwing on unknown inputs', () => {
      const unknowns = [
        'unexpected string error',
        12345,
        false,
        null,
        undefined,
        {},
        [1, 2, 3],
        new Error('Unexpected runtime exception'),
      ];

      for (const item of unknowns) {
        expect(() => {
          const result = normalizeNotificationError(item);
          expect(result).toEqual({ kind: 'unknown' });
        }).not.toThrow();
      }
    });
  });
});
