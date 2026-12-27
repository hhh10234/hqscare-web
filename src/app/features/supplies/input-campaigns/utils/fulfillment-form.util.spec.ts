import { FormControl } from '@angular/forms';
import { ValidationErrors } from '@core/http/utils/http-error.util';
import { bindFulfillmentErrors, fulfillmentRow, scaled } from './fulfillment-form.util';

describe('Fulfillment quantities and error placement', () => {
  it('adds decimal quantities exactly in stock precision', () => {
    expect(scaled(0.1) + scaled(0.2)).toBe(scaled(0.3));
    expect(scaled(3)).toBe(30000n);
    expect(scaled(0.0001)).toBe(1n);
    expect(scaled(0)).toBe(0n);
  });

  it.each([-1, 0.00001, NaN, Infinity, 1e-8])('rejects unsupported quantity %s', (value) => {
    expect(() => scaled(value)).toThrow('Invalid quantity');
  });

  it('keeps controls independent and restores non-null values on reset', () => {
    const item = {
      id: 'item',
      inputProductId: 'product',
      productName: 'Compost',
      unitCode: 'KG',
      unitName: 'Kilogram',
      unitId: 'kg',
      estimatedUnitPrice: 12,
      expectedDeliveryDate: null,
      offeredQuantity: null,
      purchasedQuantity: null,
      supplierReference: null,
      unitPrice: null,
    };
    const first = fulfillmentRow(item, 'first', 4);
    const second = fulfillmentRow(item, 'second', 7, []);
    first.quantity.setValue('2');
    expect(second.quantity.value).toBe('');
    expect(first.stock).toEqual([]);
    expect(second.limit).toBe(7);
    first.quantity.reset();
    expect(first.quantity.value).toBe('');
  });

  it('binds submitted order and leaves a fallback for missing rows or fields', () => {
    const header = new FormControl('', { nonNullable: true });
    const quantity = new FormControl('', { nonNullable: true });
    const fields = new Map([['reason', header]]);
    const lines = [new Map<string, FormControl<string>>(), new Map([['quantity', quantity]])];
    const known = new ValidationErrors([{ field: 'lines[1].quantity', code: 'Unknown' }], {
      errors: { reason: ['Required'] },
    });
    expect(bindFulfillmentErrors(known, fields, lines)).toBe(true);
    expect(header.touched).toBe(true);
    expect(quantity.touched).toBe(true);
    expect(quantity.errors).toEqual({ message: 'Submitted data is invalid.' });
    for (const field of ['lines[0].quantity', 'lines[5].quantity', 'missing']) {
      expect(
        bindFulfillmentErrors(new ValidationErrors([{ field, code: 'Unknown' }]), fields, lines),
      ).toBe(false);
    }
    expect(bindFulfillmentErrors(null, fields, lines)).toBe(false);
  });
});
