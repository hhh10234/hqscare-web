import { HttpErrorResponse } from '@angular/common/http';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { coordinationFailure, modalCoordinationToastKey } from './coordination-error.util';
describe('coordination safe error mapping', () => {
  it('maps calendar field errors by validation code and preserves registration-not-started root errors', () => {
    const result = coordinationFailure(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: 'Common.ValidationFailed',
          traceId: 'calendar-trace',
          validationErrors: [
            {
              field: 'registrationStartDate',
              code: 'InputCampaign.RegistrationStartDate.OutOfRange',
            },
            { field: 'expectedDeliveryDate', code: 'Unknown.Future', message: 'private' },
          ],
        },
      }),
    );
    expect(result?.fields['registrationStartDate']).toBe(
      'Registration must start on or before its deadline.',
    );
    expect(result?.fields['expectedDeliveryDate']).toBe('Submitted data is invalid.');
    expect(result?.traceId).toBe('calendar-trace');
    expect(
      coordinationFailure({ status: 400, errorCode: 'InputCampaign.RegistrationNotStarted' })?.key,
    ).toBe('Registration for this round has not started yet.');
  });
  it('maps indexed errors to submitted stable keys without exposing backend messages', () => {
    const result = coordinationFailure(
      new HttpErrorResponse({
        status: 400,
        error: {
          errorCode: 'Unknown.Future',
          traceId: 'safe-trace',
          detail: 'private server detail',
          validationErrors: [
            { field: 'items[1].estimatedUnitPrice', code: 'Unknown.Future', message: 'private' },
            { field: 'items[1].unitId', code: 'Unknown.Future' },
            { field: 'campaignName', code: 'InputCampaign.CampaignName.Required' },
            { field: '', code: 'Common.InvalidInputType' },
            { field: 'items[8].unitId', code: 'Unknown.Future' },
          ],
        },
      }),
      ['first', 'second'],
    );
    expect(result?.rows['second']).toEqual({
      estimatedUnitPrice: 'Submitted data is invalid.',
      unitId: 'Submitted data is invalid.',
    });
    expect(result?.fields['campaignName']).toBeDefined();
    expect(result?.fields['']).toBeDefined();
    expect(result?.traceId).toBe('safe-trace');
    expect(JSON.stringify(result)).not.toContain('private');
  });
  it('recognizes conflict and distinguishes transport uncertainty', () => {
    expect(
      coordinationFailure(
        new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
      )?.conflict,
    ).toBe(true);
    expect(coordinationFailure(new HttpErrorResponse({ status: 400, error: {} }))?.uncertain).toBe(
      false,
    );
    expect(coordinationFailure(new HttpErrorResponse({ status: 0 }))?.uncertain).toBe(true);
    expect(coordinationFailure(new Error('unknown'))?.uncertain).toBe(true);
  });
  it('keeps a Common error on its current row and notifies for a hidden or dictionary-only error', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        errors: { notes: ['raw-dictionary-message'] },
        validationErrors: [
          { field: 'items[0].unitId', code: 'Common.InvalidInputType' },
          { field: 'items[0].offeredQuantity', code: 'Common.InvalidInput' },
          { field: 'items[00].unitId', code: 'Common.InvalidInputType' },
        ],
      },
    });
    const result = coordinationFailure(error, ['row-a'], false);
    if (!result) throw new Error('Expected a validation failure');
    expect(result.rows['row-a']).toEqual({
      unitId: expect.any(String),
    });
    expect(modalCoordinationToastKey(error, result, ['notes'])).toBeTruthy();
    expect(JSON.stringify(result)).not.toContain('raw-dictionary-message');
  });
  it('accepts legacy wrappers and raw ProblemDetails but discards obsolete sessions', () => {
    expect(coordinationFailure(new SessionDiscardedError('old'))).toBeNull();
    expect(
      coordinationFailure(
        new ValidationErrors([{ field: 'reason', code: 'InputDemand.Reason.Required' }], {
          traceId: 'trace',
        }),
      )?.fields['reason'],
    ).toBe('Enter a reason with at most 500 characters.');
    expect(
      coordinationFailure(new HandledHttpError({ status: 500, problem: { traceId: 'trace' } }))
        ?.traceId,
    ).toBe('trace');
    expect(coordinationFailure({ status: 404, errorCode: 'InputCampaign.NotFound' })?.status).toBe(
      404,
    );
  });
  it('handles malformed bodies safely', () => {
    expect(
      coordinationFailure(new HttpErrorResponse({ status: 400, error: 'not json' }))?.key,
    ).toBeDefined();
    expect(
      coordinationFailure({ validationErrors: [null, 2, { field: 'unknown', code: 'unknown' }] })
        ?.fields[''],
    ).toBeDefined();
  });
});
