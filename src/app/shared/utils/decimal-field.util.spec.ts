import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { decimalValidator, parseDecimal } from './decimal-field.util';

describe('decimal-field.util', () => {
  it('parses dot decimals and rejects malformed input', () => {
    expect(parseDecimal(' 12.5 ')).toBe(12.5);
    expect(parseDecimal(3)).toBe(3);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('1,5')).toBeNull();
    expect(parseDecimal('-1')).toBeNull();
    expect(parseDecimal('1e3')).toBeNull();
    expect(parseDecimal(Number.NaN)).toBeNull();
  });

  it('accepts up to the configured scale and rejects more digits', () => {
    const validator = decimalValidator({ scale: 4, allowZero: false });
    expect(validator(new FormControl('1.2345'))).toBeNull();
    expect(validator(new FormControl('1.23456'))).toEqual({ decimal: true });
  });

  it('rejects zero only when zero is not allowed', () => {
    expect(decimalValidator({ scale: 2, allowZero: false })(new FormControl('0'))).toEqual({
      decimal: true,
    });
    expect(decimalValidator({ scale: 2, allowZero: true })(new FormControl('0'))).toBeNull();
  });

  it('leaves empty values to the required validator and rejects negatives and overflow', () => {
    const validator = decimalValidator({ scale: 4, allowZero: true });
    expect(validator(new FormControl(''))).toBeNull();
    expect(validator(new FormControl(null))).toBeNull();
    expect(validator(new FormControl('-1'))).toEqual({ decimal: true });
    expect(validator(new FormControl('100000000000000'))).toEqual({ decimal: true });
  });
});
