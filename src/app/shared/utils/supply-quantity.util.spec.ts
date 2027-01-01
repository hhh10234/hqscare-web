import { FormControl } from '@angular/forms';
import { quantityValidator } from './supply-quantity.util';

describe('quantityValidator', () => {
  it.each([
    ['KG', '10.25', true],
    ['KG', '10.255', false],
    ['TA', '1.255', false],
    [' tan ', '1.234', true],
    ['TAN', '1.2345', false],
    [undefined, '1.255', false],
  ])('for %s takes %s: %s', (unit, text, valid) => {
    expect(
      new FormControl(
        text,
        quantityValidator(() => unit),
      ).valid,
    ).toBe(valid);
  });

  it('refuses zero unless it is allowed', () => {
    expect(
      new FormControl(
        '0',
        quantityValidator(() => 'KG'),
      ).valid,
    ).toBe(false);
    expect(
      new FormControl(
        '0',
        quantityValidator(() => 'KG', true),
      ).valid,
    ).toBe(true);
  });

  it('follows the unit chosen later', () => {
    let unit = 'TAN';
    const control = new FormControl(
      '1.234',
      quantityValidator(() => unit),
    );
    expect(control.valid).toBe(true);
    unit = 'KG';
    control.updateValueAndValidity();
    expect(control.valid).toBe(false);
  });
});
