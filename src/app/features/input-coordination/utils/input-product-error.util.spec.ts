import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { inputProductFailure } from './input-product-error.util';

describe('Input product failure presentation', () => {
  it('retains validation fields and traceId from globally handled errors without raw messages', () => {
    const result = inputProductFailure(
      new HandledHttpError({
        status: 400,
        problem: {
          errorCode: API_ERROR_CODES.Common_ValidationFailed,
          traceId: 'safe-trace',
          validationErrors: [
            {
              field: 'category',
              code: API_ERROR_CODES.InputProduct_Category_TooLong,
              message: 'RAW PRIVATE MESSAGE',
            },
            { field: 'searchTerm', code: API_ERROR_CODES.Common_SearchTerm_TooLong },
            { field: 'status', code: API_ERROR_CODES.InputProduct_Status_InvalidValue },
            { field: '', code: 'Future.Unknown.Code', message: 'SECRET' },
          ],
        },
      }),
    );
    expect(result?.fields).toEqual({
      category: 'This value is too long.',
      searchTerm: 'This value is too long.',
      status: 'Invalid list filters. Reset the filters and try again.',
    });
    expect(result?.traceId).toBe('safe-trace');
    expect(JSON.stringify(result)).not.toContain('RAW');
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });
  it('distinguishes not-found, unknown, malformed and network errors safely', () => {
    expect(
      inputProductFailure(
        new HttpErrorResponse({ status: 404, error: { errorCode: 'InputProduct.NotFound' } }),
      )?.notFound,
    ).toBe(true);
    expect(
      inputProductFailure(new HandledHttpError({ status: 404, problem: { traceId: 't' } }))?.key,
    ).toBe('This input product is no longer available.');
    for (const error of [
      null,
      new Error('SECRET'),
      new HttpErrorResponse({ status: 500, error: 'bad json' }),
      new HttpErrorResponse({
        status: 0,
        error: { errorCode: 'Unknown.Future', detail: 'SECRET' },
      }),
    ]) {
      const failure = inputProductFailure(error);
      expect(failure?.key).toBeTruthy();
      expect(JSON.stringify(failure)).not.toContain('SECRET');
      expect(failure?.notFound).toBe(false);
    }
  });
  it('uses a safe fallback for unknown field codes and ignores unmapped fields', () => {
    const failure = inputProductFailure(
      new HttpErrorResponse({
        status: 400,
        error: {
          validationErrors: [
            { field: 'category', code: 'Future.Category.Code' },
            { field: 'items[0].name', message: 'SECRET' },
          ],
        },
      }),
    );
    expect(failure?.fields).toEqual({ category: 'Submitted data is invalid.' });
  });
  it('discards invalidated-session failures', () => {
    expect(inputProductFailure(new SessionDiscardedError())).toBeNull();
  });
});
