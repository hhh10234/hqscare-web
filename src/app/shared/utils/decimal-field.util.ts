import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Largest magnitude accepted by backend decimal(18,4) and decimal(18,2) fields. */
export const MAX_DECIMAL_VALUE = 99_999_999_999_999;

/**
 * Options describing the decimal shape a field accepts.
 */
export interface DecimalFieldOptions {
  /** Maximum number of digits after the decimal separator. */
  readonly scale: number;
  /** Whether zero is accepted; negative values are never accepted. */
  readonly allowZero: boolean;
}

/**
 * Parses a user-entered decimal written with a dot separator.
 * @param value - Raw control value (string or number).
 * @returns {number | null} The parsed finite number, or null when empty or malformed.
 */
export function parseDecimal(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Builds a validator for non-negative decimals with a bounded scale. Empty values pass so
 * `Validators.required` stays the single source of the required rule.
 * @param options - Accepted scale and whether zero is allowed.
 * @returns {ValidatorFn} Validator reporting `decimal` when the value is not accepted.
 */
export function decimalValidator(options: DecimalFieldOptions): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw: unknown = control.value;
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === ''))
      return null;
    const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
    const match = /^\d+(?:\.(\d+))?$/.exec(text);
    if (!match) return { decimal: true };
    if ((match[1]?.length ?? 0) > options.scale) return { decimal: true };
    const parsed = Number(text);
    if (!Number.isFinite(parsed) || parsed > MAX_DECIMAL_VALUE) return { decimal: true };
    if (!options.allowZero && parsed === 0) return { decimal: true };
    return null;
  };
}
