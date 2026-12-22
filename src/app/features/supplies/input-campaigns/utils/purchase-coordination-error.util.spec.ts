import { HttpErrorResponse } from '@angular/common/http';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { purchaseCoordinationFailure } from './purchase-coordination-error.util';
describe('stable purchase/allocation error indices', () => {
  it('uses submitted item IDs for every purchase field and form fallback for unknown paths', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        errorCode: 'Unknown.Future',
        traceId: 'safe',
        detail: 'private prose',
        validationErrors: [
          ...[
            'campaignItemId',
            'purchasedQuantity',
            'unitPrice',
            'supplierReference',
            'expectedDeliveryDate',
          ].map((field) => ({
            field: `items[1].${field}`,
            code: 'Unknown.Future',
            message: 'private prose',
          })),
          { field: 'items[99].unitPrice', code: 'Unknown.Future' },
          { field: '', code: 'Unknown.Future' },
          { field: 'expectedVersion', code: 'InputCampaign.ExpectedVersion.InvalidFormat' },
        ],
      },
    });
    const result = purchaseCoordinationFailure(error, ['first', 'second']);
    expect(Object.keys(result?.rows['second'] ?? {})).toEqual([
      'campaignItemId',
      'purchasedQuantity',
      'unitPrice',
      'supplierReference',
      'expectedDeliveryDate',
    ]);
    expect(result?.fields['']).toBe('Submitted data is invalid.');
    expect(result?.fields['expectedVersion']).toBeDefined();
    expect(result?.traceId).toBe('safe');
    expect(JSON.stringify(result)).not.toContain('private prose');
  });
  it('maps offscreen allocation rows, preserves reason and rejects unrelated index paths', () => {
    const result = purchaseCoordinationFailure(
      new ValidationErrors([
        {
          field: 'allocations[0].allocatedQuantity',
          code: 'InputDemand.AllocatedQuantity.OutOfRange',
        },
        { field: 'allocations[0].demandId', code: 'Unknown.Future' },
        { field: 'reason', code: 'InputDemand.Reason.Required' },
        { field: 'items[0].unitPrice', code: 'Unknown.Future' },
      ]),
      ['offscreen'],
      'allocation',
    );
    expect(result?.rows['offscreen']).toEqual({
      allocatedQuantity: 'Enter a nonnegative quantity with at most four decimal places.',
      demandId: 'Submitted data is invalid.',
    });
    expect(result?.fields['reason']).toBe('Enter a reason with at most 500 characters.');
    expect(result?.fields['']).toBeDefined();
  });
  it('retains conflict, unknown outcomes and globally handled transport semantics', () => {
    expect(purchaseCoordinationFailure(new SessionDiscardedError())).toBeNull();
    expect(purchaseCoordinationFailure(new HttpErrorResponse({ status: 409 }))?.conflict).toBe(
      true,
    );
    expect(purchaseCoordinationFailure(new HttpErrorResponse({ status: 400 }))?.conflict).toBe(
      false,
    );
    expect(purchaseCoordinationFailure(new HttpErrorResponse({ status: 0 }))?.uncertain).toBe(true);
    expect(
      purchaseCoordinationFailure(
        new HandledHttpError({
          status: 503,
          problem: {
            traceId: 'trace',
            validationErrors: [{ field: 'reason', code: 'Unknown.Future' }],
          },
        }),
      )?.traceId,
    ).toBe('trace');
    expect(
      purchaseCoordinationFailure({
        status: 404,
        errorCode: 'Unknown.Future',
        validationErrors: [{ field: 'reason', code: 'Unknown.Future' }],
      })?.status,
    ).toBe(404);
  });
});
