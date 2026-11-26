import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { normalizeNotificationError } from './notification-error.util';

describe('normalizeNotificationError boundaries', () => {
  describe('ValidationErrors boundary & mutation isolation', () => {
    it('handles empty validation error array with exact full output and fresh array identity', () => {
      const emptyInput: { field?: string; code?: string }[] = [];
      const emptyError = new ValidationErrors(emptyInput);

      const emptyRes1 = normalizeNotificationError(emptyError);
      const emptyRes2 = normalizeNotificationError(emptyError);

      if (emptyRes1.kind !== 'validation' || emptyRes2.kind !== 'validation') {
        throw new Error('Expected validation results');
      }

      expect(emptyRes1).toEqual({
        kind: 'validation',
        errorCode: null,
        traceId: null,
        validationErrors: [],
      });
      expect(emptyRes2).toEqual({
        kind: 'validation',
        errorCode: null,
        traceId: null,
        validationErrors: [],
      });
      expect(emptyRes1.validationErrors).toEqual([]);
      expect(emptyRes2.validationErrors).toEqual([]);
      expect(emptyRes1.validationErrors).not.toBe(emptyInput);
      expect(emptyRes2.validationErrors).not.toBe(emptyInput);
      expect(emptyRes1.validationErrors).not.toBe(emptyRes2.validationErrors);
    });

    it('isolates caller mutations and reflects external input mutations on subsequent calls', () => {
      const inputEntries = [{ field: 'title', code: 'REQUIRED' }];
      const error = new ValidationErrors(inputEntries);

      const res1 = normalizeNotificationError(error);
      if (res1.kind !== 'validation') {
        throw new Error('Expected validation result 1');
      }
      Object.assign(res1.validationErrors[0], { field: 'mutated' });

      const res2 = normalizeNotificationError(error);
      if (res2.kind !== 'validation') {
        throw new Error('Expected validation result 2');
      }

      expect(inputEntries[0].field).toBe('title');
      expect(res1.validationErrors[0].field).toBe('mutated');
      expect(res2.validationErrors[0].field).toBe('title');
      expect(res2.validationErrors[0]).not.toBe(res1.validationErrors[0]);
      expect(res2.validationErrors).not.toBe(inputEntries);

      inputEntries[0].field = 'tampered';
      const res3 = normalizeNotificationError(error);
      if (res3.kind !== 'validation') {
        throw new Error('Expected validation result 3');
      }

      expect(res3.validationErrors[0].field).toBe('tampered');
      expect(res2.validationErrors[0].field).toBe('title');
      expect(res1.validationErrors[0].field).toBe('mutated');
    });
  });

  describe('HandledHttpError boundary status & retryAfter', () => {
    it('preserves explicit retryAfter null and upper bound status 599', () => {
      const errorNullRetry = new HandledHttpError({ status: 400, retryAfter: null });
      expect(normalizeNotificationError(errorNullRetry)).toEqual({
        kind: 'handled',
        status: 400,
        retryAfter: null,
        errorCode: null,
        traceId: null,
      });

      const error599 = new HandledHttpError({ status: 599 });
      expect(normalizeNotificationError(error599)).toEqual({
        kind: 'handled',
        status: 599,
        retryAfter: null,
        errorCode: null,
        traceId: null,
      });
    });

    it('normalizes positive and negative Infinity status to null', () => {
      const errorPosInf = new HandledHttpError({ status: Infinity });
      expect(normalizeNotificationError(errorPosInf)).toEqual({
        kind: 'handled',
        status: null,
        retryAfter: null,
        errorCode: null,
        traceId: null,
      });

      const errorNegInf = new HandledHttpError({ status: -Infinity });
      expect(normalizeNotificationError(errorNegInf)).toEqual({
        kind: 'handled',
        status: null,
        retryAfter: null,
        errorCode: null,
        traceId: null,
      });
    });
  });

  describe('HttpErrorResponse missing body and malformed payload', () => {
    it('normalizes status 503 with absent body to null metadata', () => {
      const error503 = new HttpErrorResponse({ status: 503 });
      expect(normalizeNotificationError(error503)).toEqual({
        kind: 'http',
        status: 503,
        errorCode: null,
        traceId: null,
      });
    });

    it('normalizes status 404 with plain text non-json error body', () => {
      const error404 = new HttpErrorResponse({
        status: 404,
        error: 'plain text non-json error',
      });
      expect(normalizeNotificationError(error404)).toEqual({
        kind: 'http',
        status: 404,
        errorCode: null,
        traceId: null,
      });
    });
  });

  describe('Standalone ProblemDetails boundary status normalization', () => {
    it('normalizes status 99 to null while extracting problem metadata', () => {
      const payload99 = {
        status: 99,
        detail: 'Legacy sub-100 error',
        errorCode: 'SUB_100',
      };
      expect(normalizeNotificationError(payload99)).toEqual({
        kind: 'http',
        status: null,
        errorCode: 'SUB_100',
        traceId: null,
      });
    });

    it('normalizes status -Infinity to null while extracting problem metadata', () => {
      const payloadNegInf = {
        status: -Infinity,
        detail: 'Negative infinity status',
        errorCode: 'NEG_INF',
      };
      expect(normalizeNotificationError(payloadNegInf)).toEqual({
        kind: 'http',
        status: null,
        errorCode: 'NEG_INF',
        traceId: null,
      });
    });
  });
});
