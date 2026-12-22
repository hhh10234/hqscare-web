import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { UpdateProfileRequest as UpdateProfileCommand } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { passwordPolicyValidator } from '@core/auth/utils/password-policy.util';
import { trimmedField } from '@shared/utils/trimmed-field.util';

/** Phone rule mirrored from the backend: 8–15 digits with an optional leading plus. */
export const PROFILE_PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

/** Simple email shape check; the backend remains the authority. */
export const PROFILE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Business error codes that belong to a specific profile form field. */
export const PROFILE_FIELD_ERRORS: Readonly<Record<string, string>> = {
  [API_ERROR_CODES.User_InvalidEmailVerificationCode]: 'code',
  [API_ERROR_CODES.User_PhoneNumberAlreadyExists]: 'phoneNumber',
  [API_ERROR_CODES.User_EmailAlreadyExists]: 'email',
  [API_ERROR_CODES.User_InvalidEmailChangeCode]: 'code',
  [API_ERROR_CODES.User_InvalidCurrentPassword]: 'currentPassword',
  [API_ERROR_CODES.User_NewPassword_SameAsCurrent]: 'newPassword',
};

/**
 * Creates the personal information form; phone is required for orchard owners only.
 * @param phoneRequired - Whether the signed-in role must keep a phone number.
 * @returns {FormGroup} Typed full name and phone controls.
 */
export function personalForm(phoneRequired: boolean) {
  return new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 100, required: true }),
    }),
    phoneNumber: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({
        max: 20,
        required: phoneRequired,
        pattern: PROFILE_PHONE_PATTERN,
      }),
    }),
  });
}

/**
 * Builds the profile update command; a blank optional phone is sent as null.
 * @param form - Personal information form.
 * @param rowVersion - Opaque concurrency token from the last read.
 * @returns {UpdateProfileCommand} Normalized command.
 */
export function personalPayload(
  form: ReturnType<typeof personalForm>,
  rowVersion: string,
): UpdateProfileCommand {
  const raw = form.getRawValue();
  return {
    fullName: raw.fullName.trim(),
    phoneNumber: raw.phoneNumber.trim() || null,
    rowVersion,
  };
}

/**
 * Validates that the confirmation matches the new password.
 * @param group - Password form group.
 * @returns {ValidationErrors | null} `mismatch` when both are filled and differ.
 */
const passwordMatch: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const next: unknown = group.get('newPassword')?.value;
  const confirm: unknown = group.get('confirmPassword')?.value;
  return typeof next === 'string' && typeof confirm === 'string' && confirm && next !== confirm
    ? { mismatch: true }
    : null;
};

/**
 * Creates the change-password form with policy and confirmation checks.
 * @returns {FormGroup} Typed password controls.
 */
export function passwordForm() {
  return new FormGroup(
    {
      currentPassword: new FormControl('', {
        nonNullable: true,
        validators: trimmedField({ max: 256, required: true }),
      }),
      newPassword: new FormControl('', {
        nonNullable: true,
        validators: passwordPolicyValidator,
      }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: trimmedField({ max: 256, required: true }),
      }),
    },
    { validators: passwordMatch },
  );
}

/**
 * Creates the recovery email change form.
 * @returns {FormGroup} Typed email and code controls.
 */
export function emailForm() {
  return new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 256, required: true, pattern: PROFILE_EMAIL_PATTERN }),
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 6, required: true, pattern: /^[0-9]{6}$/ }),
    }),
  });
}

/**
 * Resolves a visible local validation error for a profile field to an English i18n key.
 * @param control - Form control.
 * @param field - Field name used to pick the format message.
 * @returns {string | null} Error key, or null while clean/valid.
 */
export function profileFieldError(control: AbstractControl, field: string): string | null {
  if (!control.invalid || !(control.touched || control.dirty)) return null;
  if (control.hasError('required')) return 'This field is required.';
  if (control.hasError('passwordPolicy')) return 'The password does not meet the policy.';
  if (control.hasError('maxlength')) return 'This value is too long.';
  if (control.hasError('pattern')) {
    if (field === 'email') return 'Enter a valid email address.';
    if (field === 'phoneNumber') return 'Enter 8 to 15 digits, optionally starting with +.';
    if (field === 'code') return 'Enter the 6-digit code.';
  }
  return 'Submitted data is invalid.';
}
