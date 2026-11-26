import { AbstractControl, FormControl, FormGroup } from '@angular/forms';
import { CreateOrchardOwnerCommand, UpdateOrchardOwnerRequest } from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { passwordPolicyValidator } from '@core/auth/utils/password-policy.util';
import { trimmedField } from '@shared/utils/trimmed-field.util';

/** Owner phone rule mirrored from the backend: 8–15 digits with an optional leading plus. */
export const OWNER_PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

/** Username rule mirrored from the backend; `@` is rejected so it never collides with an email. */
export const OWNER_USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

/** Simple email shape check; the backend remains the authority. */
export const OWNER_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Business error codes that belong to a specific owner form field. */
export const OWNER_FIELD_ERRORS: Readonly<Record<string, string>> = {
  [API_ERROR_CODES.User_UsernameAlreadyExists]: 'username',
  [API_ERROR_CODES.User_EmailAlreadyExists]: 'email',
  [API_ERROR_CODES.User_PhoneNumberAlreadyExists]: 'phoneNumber',
  [API_ERROR_CODES.MemberOrchard_AlreadyHasOwner]: 'orchardId',
  [API_ERROR_CODES.MemberOrchard_OrchardInactive]: 'orchardId',
  [API_ERROR_CODES.MemberOrchard_NotFound]: 'orchardId',
};

/**
 * Creates the UC-006 account creation form.
 * @returns {FormGroup} Typed controls for the create command.
 */
export function createOwnerForm() {
  return new FormGroup({
    username: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({
        min: 3,
        max: 50,
        required: true,
        pattern: OWNER_USERNAME_PATTERN,
      }),
    }),
    fullName: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 100, required: true }),
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 256, required: true, pattern: OWNER_EMAIL_PATTERN }),
    }),
    phoneNumber: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 20, required: true, pattern: OWNER_PHONE_PATTERN }),
    }),
    initialPassword: new FormControl('', {
      nonNullable: true,
      validators: passwordPolicyValidator,
    }),
  });
}

/**
 * Builds the normalized create command; the password is sent exactly as typed.
 * @param form - UC-006 form.
 * @returns {CreateOrchardOwnerCommand} Command with trimmed text and lowercase email.
 */
export function createOwnerPayload(
  form: ReturnType<typeof createOwnerForm>,
): CreateOrchardOwnerCommand {
  const raw = form.getRawValue();
  return {
    username: raw.username.trim(),
    fullName: raw.fullName.trim(),
    email: raw.email.trim().toLowerCase(),
    phoneNumber: raw.phoneNumber.trim(),
    initialPassword: raw.initialPassword,
  };
}

/**
 * Creates the UC-007 editable contact form.
 * @returns {FormGroup} Typed controls for full name, email and phone.
 */
export function editOwnerForm() {
  return new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 100, required: true }),
    }),
    phoneNumber: new FormControl('', {
      nonNullable: true,
      validators: trimmedField({ max: 20, required: true, pattern: OWNER_PHONE_PATTERN }),
    }),
  });
}

/**
 * Builds the UC-007 update body with the version read from the backend.
 * @param form - Contact form draft.
 * @param rowVersion - Opaque concurrency token from the last read.
 * @returns {UpdateOrchardOwnerRequest} Allowed fields only.
 */
export function updateOwnerPayload(
  form: ReturnType<typeof editOwnerForm>,
  rowVersion: string,
): UpdateOrchardOwnerRequest {
  const raw = form.getRawValue();
  return {
    fullName: raw.fullName.trim(),
    phoneNumber: raw.phoneNumber.trim(),
    rowVersion,
  };
}

/**
 * Resolves a visible local validation error for an owner field to an English i18n key.
 * @param control - Form control.
 * @param field - Field name used to pick the format message.
 * @returns {string | null} Error key, or null while clean/valid.
 */
export function ownerFieldError(control: AbstractControl, field: string): string | null {
  if (!control.invalid || !(control.touched || control.dirty)) return null;
  if (control.hasError('required')) return 'This field is required.';
  if (control.hasError('passwordPolicy')) return 'The password does not meet the policy.';
  if (field === 'username' && (control.hasError('minlength') || control.hasError('maxlength')))
    return 'Username must be 3 to 50 characters.';
  if (control.hasError('maxlength')) return 'This value is too long.';
  if (control.hasError('pattern')) {
    if (field === 'username') return 'Use letters, digits, dots, hyphens or underscores only.';
    if (field === 'email') return 'Enter a valid email address.';
    if (field === 'phoneNumber') return 'Enter 8 to 15 digits, optionally starting with +.';
  }
  return 'Submitted data is invalid.';
}

/**
 * Maps the backend effective status to an account-specific English i18n key.
 * @param status - Backend effective status: Active, Inactive or Locked.
 * @returns {string} Translation key; unknown values are returned unchanged.
 */
export function ownerStatusLabel(status: string): string {
  if (status === 'Active') return 'Account active';
  if (status === 'Inactive') return 'Account inactive';
  if (status === 'Locked') return 'Account locked';
  return status;
}

/**
 * Maps the backend effective status to a PrimeNG tag severity.
 * @param status - `Active`, `Inactive` or `Locked`.
 * @returns {'success' | 'warn' | 'secondary'} Tag severity.
 */
export function ownerStatusSeverity(status: string): 'success' | 'warn' | 'secondary' {
  if (status === 'Active') return 'success';
  if (status === 'Locked') return 'warn';
  return 'secondary';
}

/**
 * Builds up to two uppercase initials for an avatar.
 * @param name - Display name.
 * @returns {string} Initials, or an empty string for blank names.
 */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (first + last).toUpperCase();
}
