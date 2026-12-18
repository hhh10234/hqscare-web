import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Minimum password length enforced by the backend password policy. */
export const PASSWORD_MIN_LENGTH = 8;

/** Special characters accepted by the backend password policy. */
export const PASSWORD_SPECIAL_CHARACTERS = '! ? * . @ # $ % ^ & + =';

/** Individual policy rules, mirrored from the backend validator for early feedback only. */
export const PASSWORD_RULES = [
  { key: 'minLength', label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { key: 'uppercase', label: 'An uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { key: 'lowercase', label: 'A lowercase letter', test: (v: string) => /[a-z]/.test(v) },
  { key: 'digit', label: 'A digit', test: (v: string) => /[0-9]/.test(v) },
  {
    key: 'special',
    label: 'A special character (! ? * . @ # $ % ^ & + =)',
    test: (v: string) => /[!?*.@#$%^&+=]/.test(v),
  },
] as const;

/**
 * Validates a password against the backend policy without trimming the value.
 * @param control - Password control.
 * @returns {ValidationErrors | null} `required` or `passwordPolicy` errors, or null when valid.
 */
export const passwordPolicyValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value.length === 0) return { required: true };
  return PASSWORD_RULES.every((rule) => rule.test(value)) ? null : { passwordPolicy: true };
};

/**
 * Lists which policy rules a draft password satisfies, for a live checklist.
 * @param value - Draft password.
 * @returns {{ key: string; label: string; met: boolean }[]} Rule labels (English i18n keys) with status.
 */
export function passwordRuleStatus(value: string): { key: string; label: string; met: boolean }[] {
  return PASSWORD_RULES.map((rule) => ({
    key: rule.key,
    label: rule.label,
    met: rule.test(value),
  }));
}
