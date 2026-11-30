import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Options for {@link trimmedField}. */
export interface TrimmedFieldOptions {
  readonly max: number;
  readonly min?: number;
  readonly required?: boolean;
  readonly pattern?: RegExp;
}

/**
 * Validates trimmed text length and an optional pattern without mutating the draft.
 * Blank optional values are valid.
 * @param options - Length bounds, required flag and optional pattern.
 * @returns {ValidatorFn} Validator returning `required`, `minlength`, `maxlength` or `pattern`.
 */
export function trimmedField(options: TrimmedFieldOptions): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (typeof raw !== 'string') return { required: true };
    const value = raw.trim();
    if (!value) return options.required ? { required: true } : null;
    if (options.min !== undefined && value.length < options.min) return { minlength: true };
    if (value.length > options.max) return { maxlength: true };
    if (options.pattern && !options.pattern.test(value)) return { pattern: true };
    return null;
  };
}
