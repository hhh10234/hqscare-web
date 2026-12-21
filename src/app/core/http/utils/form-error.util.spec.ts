import { HttpErrorResponse } from '@angular/common/http';
import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { API_ERROR_CODES } from '../api-error-codes';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { controlError, featureError, resolveValidationControl } from './form-error.util';
import { HandledHttpError, ValidationErrors } from './http-error.util';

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
      status: 409,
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
    expect(result?.hasUnmapped).toBe(true);
    expect(JSON.stringify(result)).not.toContain('SECRET');
    expect(featureError(new Error('SECRET'))?.key).toBe(
      'The request could not be completed. Please try again.',
    );
  });
  it('does not redisplay handled errors or errors from a discarded session', () => {
    expect(featureError(new HandledHttpError({ status: 500 }))).toBeNull();
    expect(featureError(new HandledHttpError({ status: 409, traceId: 'trace' }))).toBeNull();
    expect(featureError(new SessionDiscardedError('discarded'))).toBeNull();
    expect(featureError(new HttpErrorResponse({ status: 404 }))?.key).toBe(
      'Requested resource not found.',
    );
  });
  it('maps indexed Common validation to an enabled leaf and identifies mixed unmapped errors', () => {
    const name = new FormControl('');
    const disabled = new FormControl({ value: '', disabled: true });
    const form = new FormGroup({ rows: new FormArray([new FormGroup({ name, disabled })]) });
    const result = featureError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errors: {
            'rows[0].name': ['RAW DUPLICATE SENTINEL'],
            'rows[0].quantity': ['RAW DICTIONARY SENTINEL'],
            ['__proto__']: ['RAW UNSAFE SENTINEL'],
          },
          validationErrors: [
            { field: 'rows[0].name', code: 'Common.InvalidInputType' },
            { field: 'rows[4].name', code: 'Unknown.Code' },
            { field: 'rows[-1].name', code: 'Common.InvalidInputType' },
            { field: '__proto__', code: 'Common.InvalidInputType' },
          ],
        },
      }),
    );
    expect(result).toMatchObject({
      status: 400,
      hasUnmapped: true,
      fields: {
        'rows[0].name': 'Invalid input type.',
        'rows[4].name': 'Submitted data is invalid.',
        'rows[0].quantity': 'Submitted data is invalid.',
      },
    });
    expect(Object.keys(result?.fields ?? {})).toEqual([
      'rows[0].name',
      'rows[4].name',
      'rows[0].quantity',
    ]);
    expect(resolveValidationControl(form, 'rows[0].name')).toBe(name);
    expect(resolveValidationControl(form, 'rows[4].name')).toBeNull();
    expect(resolveValidationControl(form, 'rows[0].disabled')).toBeNull();
    expect(resolveValidationControl(form, 'rows[0]')).toBeNull();
    expect(JSON.stringify(result)).not.toContain('RAW');
  });

  it('maps dictionary-only validation to a real indexed control without marking it unmapped', () => {
    const quantity = new FormControl(0);
    const form = new FormGroup({ rows: new FormArray([new FormGroup({ quantity })]) });
    const result = featureError(
      new ValidationErrors([], {
        errors: { 'rows[0].quantity': ['RAW DICTIONARY SENTINEL'] },
        traceId: 'diagnostic-id',
      }),
    );

    expect(result).toEqual({
      key: 'Submitted data is invalid.',
      traceId: 'diagnostic-id',
      fields: { 'rows[0].quantity': 'Submitted data is invalid.' },
      status: 400,
      conflict: false,
    });
    const [path = ''] = Object.keys(result?.fields ?? {});
    expect(resolveValidationControl(form, path)).toBe(quantity);
  });

  it.each(['', 'rows[-1].quantity', '__proto__'])(
    'marks dictionary path %j as unmapped',
    (field) => {
      const result = featureError({
        status: 400,
        errors: { [field]: ['RAW UNMAPPED SENTINEL'] },
        validationErrors: [{ field: 'name', code: 'Common.InvalidInputType' }],
      });

      expect(result).toMatchObject({ key: 'Submitted data is invalid.', hasUnmapped: true });
      expect(result?.fields).toEqual({ name: 'Invalid input type.' });
    },
  );

  it('shows local errors only after interaction', () => {
    const control = new FormControl('', Validators.required);
    expect(controlError(control)).toBeNull();
    control.markAsTouched();
    expect(controlError(control)).toBe('This field is required.');
    control.setValue('value');
    expect(controlError(control)).toBeNull();
  });
});
