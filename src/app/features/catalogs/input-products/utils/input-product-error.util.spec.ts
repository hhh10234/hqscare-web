import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { INPUT_PRODUCT_ERROR_MESSAGES, parseInputProductError } from './input-product-error.util';

describe('parseInputProductError', () => {
  it('maps validation errors to fields and unknown fields to form errors', () => {
    const problem = {
      status: 400,
      errorCode: 'Common.ValidationFailed',
      traceId: 'trace-validation',
      validationErrors: [
        { field: 'productName', code: 'InputProduct.ProductName.Required' },
        { field: 'productName', code: 'InputProduct.ProductName.TooLong' },
        { field: 'category', code: 'InputProduct.Category.Required' },
        { field: 'purchasePackage', code: 'InputProduct.PurchasePackage.Required' },
        { field: 'brand', code: 'InputProduct.Brand.TooLong' },
        { field: 'manufacturer', code: 'InputProduct.Manufacturer.TooLong' },
        { field: 'activeIngredient', code: 'InputProduct.ActiveIngredient.TooLong' },
        { field: 'rowVersion', code: 'InputProduct.RowVersion.InvalidFormat' },
        { field: '', code: 'Unknown.Code' },
        { field: 'id' },
        { field: 'isActive' },
        { field: 'items[0].productName' },
      ],
    } satisfies ProblemDetails;
    const parsed = parseInputProductError(new ValidationErrors(problem.validationErrors, problem));
    expect(parsed).toMatchObject({
      kind: 'validation',
      status: 400,
      traceId: 'trace-validation',
      errorCode: 'Common.ValidationFailed',
    });
    expect(parsed.fieldErrors).toEqual({
      productName: ['Product name is required.', 'Product name must not exceed 150 characters.'],
      category: ['Category is required.'],
      purchasePackage: ['Purchase package is required.'],
      brand: ['Brand must not exceed 100 characters.'],
      manufacturer: ['Manufacturer must not exceed 150 characters.'],
      activeIngredient: ['Active ingredient must not exceed 250 characters.'],
    });
    expect(parsed.formErrors).toEqual([
      'The product version is missing or invalid. Reload and try again.',
      'Invalid value.',
      'Invalid value.',
      'Invalid value.',
      'Invalid value.',
    ]);
  });

  it('maps NameAlreadyExists to productName and manufacturer fields', () => {
    const problem = {
      errorCode: 'InputProduct.NameAlreadyExists',
      traceId: 'trace-duplicate',
    } satisfies ProblemDetails;
    const parsed = parseInputProductError(new HandledHttpError({ status: 409, problem }));
    const key = INPUT_PRODUCT_ERROR_MESSAGES['InputProduct.NameAlreadyExists'];
    expect(parsed).toEqual({
      kind: 'duplicate',
      status: 409,
      errorCode: problem.errorCode,
      traceId: problem.traceId,
      fieldErrors: { productName: [key], manufacturer: [key] },
      formErrors: [key],
    });
  });

  it('classifies ConcurrencyConflict, InUse, AlreadyInactive and NotFound into distinct kinds', () => {
    for (const [code, kind, status] of [
      ['Common.ConcurrencyConflict', 'conflict', 409],
      ['InputProduct.InUse', 'inUse', 409],
      ['InputProduct.AlreadyInactive', 'statusChanged', 409],
      ['InputProduct.AlreadyActive', 'statusChanged', 409],
      ['InputProduct.NotFound', 'notFound', 404],
    ] as const) {
      expect(
        parseInputProductError(new HandledHttpError({ status, errorCode: code })),
      ).toMatchObject({
        kind,
        status,
        errorCode: code,
        formErrors: [INPUT_PRODUCT_ERROR_MESSAGES[code]],
      });
    }
  });

  it('requires transport status 409 to classify a version conflict', () => {
    const problem = { status: 409, errorCode: 'Common.ConcurrencyConflict' };
    expect(
      parseInputProductError(new HttpErrorResponse({ status: 400, error: problem })),
    ).toMatchObject({
      kind: 'validation',
      status: 400,
      formErrors: ['Invalid value.'],
    });
    expect(parseInputProductError(new HandledHttpError({ status: 500, problem }))).toMatchObject({
      kind: 'network',
      status: 500,
      formErrors: [],
    });
    expect(parseInputProductError(new HttpErrorResponse({ status: 409, error: {} }))).toMatchObject(
      {
        kind: 'unknown',
        status: 409,
        formErrors: [],
      },
    );
  });

  it('returns discarded for SessionDiscardedError', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      const error = Object.assign(new Error('private cancellation detail'), { name });
      expect(parseInputProductError(error)).toEqual({
        kind: 'discarded',
        status: -1,
        fieldErrors: {},
        formErrors: [],
      });
      expect(parseInputProductError(new HttpErrorResponse({ error }))).toMatchObject({
        kind: 'discarded',
        status: -1,
      });
    }
  });

  it('never uses the backend message text', () => {
    const problem = {
      status: 400,
      title: 'BACKEND_SENTINEL',
      detail: 'BACKEND_SENTINEL',
      validationErrors: [
        { field: 'brand', code: 'Unknown.Code', message: 'BACKEND_SENTINEL' },
        { field: 'category', message: 'BACKEND_SENTINEL' },
        { field: 'manufacturer', code: 'toString', message: 'BACKEND_SENTINEL' },
      ],
    } satisfies ProblemDetails;
    for (const error of [
      new ValidationErrors(problem.validationErrors, problem),
      new HttpErrorResponse({ status: 400, error: problem }),
      new HandledHttpError({ status: 409, problem, message: 'BACKEND_SENTINEL' }),
      { status: 400, detail: 'BACKEND_SENTINEL' },
    ]) {
      expect(JSON.stringify(parseInputProductError(error))).not.toContain('BACKEND_SENTINEL');
    }
    expect(
      parseInputProductError(new ValidationErrors(problem.validationErrors)).fieldErrors,
    ).toEqual({
      brand: ['Invalid value.'],
      category: ['Invalid value.'],
      manufacturer: ['Invalid value.'],
    });
  });

  it('classifies status fallbacks and unknown errors without inventing form text', () => {
    for (const [status, kind] of [
      [404, 'notFound'],
      [403, 'forbidden'],
      [0, 'network'],
      [500, 'network'],
      [503, 'network'],
      [401, 'unknown'],
      [429, 'unknown'],
      [409, 'unknown'],
    ] as const) {
      expect(
        parseInputProductError(new HandledHttpError({ status, errorCode: 'Future.Code' })),
      ).toMatchObject({ status, kind, fieldErrors: {}, formErrors: [] });
      expect(parseInputProductError(new HttpErrorResponse({ status }))).toMatchObject({
        status,
        kind,
      });
    }
    for (const error of [null, undefined, 'unexpected', new Error('private')]) {
      expect(parseInputProductError(error)).toEqual({
        kind: 'unknown',
        status: 0,
        fieldErrors: {},
        formErrors: [],
      });
    }
  });

  it('preserves interceptor metadata precedence and handles raw JSON problem payloads', () => {
    const problem = {
      errorCode: 'InputProduct.InUse',
      traceId: 'problem-trace',
    } satisfies ProblemDetails;
    expect(
      parseInputProductError(
        new HandledHttpError({
          status: 409,
          problem,
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'outer-trace',
        }),
      ),
    ).toMatchObject({
      kind: 'conflict',
      traceId: 'outer-trace',
      errorCode: 'Common.ConcurrencyConflict',
    });
    expect(
      parseInputProductError(
        new HttpErrorResponse({ status: 409, error: JSON.stringify(problem) }),
      ),
    ).toMatchObject({ kind: 'inUse', traceId: 'problem-trace', errorCode: 'InputProduct.InUse' });
  });

  it('maps bare 400 problems and empty validation entries to safe form banners', () => {
    const problem = {
      status: 400,
      errorCode: 'InputProduct.RowVersion.Required',
      traceId: 'trace-bare',
    } satisfies ProblemDetails;
    expect(parseInputProductError(problem)).toMatchObject({
      kind: 'validation',
      status: 400,
      traceId: 'trace-bare',
      formErrors: ['The product version is missing or invalid. Reload and try again.'],
    });
    for (const error of [
      new ValidationErrors([]),
      { status: 400 },
      new HttpErrorResponse({ status: 400, error: 'invalid JSON' }),
    ]) {
      expect(parseInputProductError(error)).toMatchObject({
        kind: 'validation',
        formErrors: ['Invalid value.'],
      });
    }
    expect(
      parseInputProductError(
        new HttpErrorResponse({
          status: 400,
          error: {
            errors: { productName: ['BACKEND_SENTINEL'], '': ['BACKEND_SENTINEL'] },
          },
        }),
      ),
    ).toMatchObject({
      fieldErrors: { productName: ['Invalid value.'] },
      formErrors: ['Invalid value.'],
    });
  });
});
