import { FormControl } from '@angular/forms';
import { trimmedField } from './trimmed-field.util';

describe('trimmedField', () => {
  const check = (value: unknown, options: Parameters<typeof trimmedField>[0]) =>
    trimmedField(options)(new FormControl(value));

  it('treats blank optional values as valid and blank required values as required', () => {
    expect(check('   ', { max: 5 })).toBeNull();
    expect(check('   ', { max: 5, required: true })).toEqual({ required: true });
    expect(check(null, { max: 5 })).toEqual({ required: true });
  });

  it('measures length after trimming', () => {
    expect(check('  abc  ', { max: 3 })).toBeNull();
    expect(check('abcd', { max: 3 })).toEqual({ maxlength: true });
    expect(check(' ab ', { max: 10, min: 3 })).toEqual({ minlength: true });
  });

  it('applies the pattern to the trimmed value', () => {
    expect(check(' 0912345678 ', { max: 20, pattern: /^\+?[0-9]{8,15}$/ })).toBeNull();
    expect(check('09-1234', { max: 20, pattern: /^\+?[0-9]{8,15}$/ })).toEqual({ pattern: true });
  });
});
