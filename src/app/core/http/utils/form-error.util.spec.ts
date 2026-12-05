import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, Validators } from '@angular/forms';
import { API_ERROR_CODES } from '../api-error-codes';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { controlError, featureError } from './form-error.util';
import { HandledHttpError } from './http-error.util';

describe('Feature error presentation', () => {
  it('maps duplicate orchard names to fields without exposing server messages', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        errorCode: 'MemberOrchard.NameAlreadyExists',
        traceId: 'safe-trace',
        title: 'Untrusted title',
      },
    });
    expect(
      featureError(error, { [API_ERROR_CODES.MemberOrchard_NameAlreadyExists]: 'orchardName' }),
    ).toEqual({
      key: 'This name is already in use.',
      traceId: 'safe-trace',
      fields: { orchardName: 'This name is already in use.' },
      conflict: false,
    });
    expect(featureError(error)?.conflict).toBe(false);
  });
  it('recognizes only the explicit concurrency code and preserves unknown-field errors and trace IDs', () => {
    expect(
      featureError(
        new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
      )?.conflict,
    ).toBe(true);
    const result = featureError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: 'Common.ValidationFailed',
          traceId: 'trace',
          validationErrors: [
            { field: 'unknownField', code: 'Future.Code', message: 'SECRET SERVER MESSAGE' },
            { field: '', code: 'Common.InvalidInputType' },
          ],
        },
      }),
    );
    expect(result?.fields['unknownField']).toBe('Submitted data is invalid.');
    expect(result?.key).toBe('Invalid input type.');
    expect(result?.traceId).toBe('trace');
    expect(JSON.stringify(result)).not.toContain('SECRET');
    expect(featureError(new Error('SECRET'))?.key).toBe(
      'The request could not be completed. Please try again.',
    );
  });
  it('does not redisplay handled errors or errors from a discarded session', () => {
    expect(featureError(new HandledHttpError({ status: 500 }))).toBeNull();
    expect(featureError(new SessionDiscardedError('discarded'))).toBeNull();
    expect(featureError(new HttpErrorResponse({ status: 404 }))?.key).toBe(
      'Requested resource not found.',
    );
  });
  it('shows local errors only after interaction', () => {
    const control = new FormControl('', Validators.required);
    expect(controlError(control)).toBeNull();
    control.markAsTouched();
    expect(controlError(control)).toBe('This field is required.');
    control.setValue('value');
    expect(controlError(control)).toBeNull();
  });
});
