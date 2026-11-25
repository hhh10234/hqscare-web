import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { RegisterMemberOrchardCommand, UpdateMemberOrchardInformationRequest } from '@api/models';

/**
 * Validates trimmed text without mutating the user's draft.
 * @param max - Maximum trimmed character count.
 * @param required - Whether nonblank content is required.
 * @returns {ValidatorFn} A typed reactive-form validator.
 */
export function trimmedText(max: number, required = false): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: unknown = control.value;
    if (typeof value !== 'string') return { required: true };
    if (required && !value.trim()) return { required: true };
    return value.trim().length > max ? { maxlength: true } : null;
  };
}

/**
 * Parses a four-place decimal only when JSON number serialization preserves its decimal value.
 * @param text - Decimal input without locale grouping characters.
 * @returns {number | null | undefined} Number, null for blank, or undefined for invalid/lossy input.
 */
export function parseArea(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d+(\.\d{1,4})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.split('.');
  const scaled = BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
  if (scaled > 999999999999999999n) return undefined;
  const number = Number(value);
  const serialized = JSON.stringify(number);
  if (!Number.isFinite(number) || !/^\d+(\.\d{1,4})?$/.test(serialized)) return undefined;
  const [outWhole, outFraction = ''] = serialized.split('.');
  const output = BigInt(outWhole) * 10000n + BigInt(outFraction.padEnd(4, '0'));
  return output === scaled ? number : undefined;
}

/**
 * Creates the administrative orchard form with typed nullable transport conversion deferred to submit.
 * @returns {FormGroup} The typed orchard controls.
 */
export function orchardForm() {
  return new FormGroup({
    orchardCode: new FormControl('', { nonNullable: true, validators: trimmedText(50, true) }),
    orchardName: new FormControl('', { nonNullable: true, validators: trimmedText(150, true) }),
    address: new FormControl('', { nonNullable: true, validators: trimmedText(250, true) }),
    approximateArea: new FormControl('', {
      nonNullable: true,
      validators: (control) =>
        typeof control.value === 'string' && parseArea(control.value) !== undefined
          ? null
          : { area: true },
    }),
    contactInformation: new FormControl('', { nonNullable: true, validators: trimmedText(250) }),
  });
}

/**
 * Builds normalized orchard fields, preserving required nullable keys.
 * @param form - Orchard form to serialize.
 * @returns {Omit<RegisterMemberOrchardCommand, "targetOwnerId">} Normalized orchard fields.
 */
function orchardPayload(
  form: Pick<ReturnType<typeof orchardForm>, 'getRawValue'>,
): Omit<RegisterMemberOrchardCommand, 'targetOwnerId'> {
  const raw = form.getRawValue();
  const area = parseArea(raw.approximateArea);
  if (area === undefined) throw new Error('Invalid area');
  return {
    orchardCode: raw.orchardCode.trim(),
    orchardName: raw.orchardName.trim(),
    address: raw.address.trim(),
    approximateArea: area,
    contactInformation: raw.contactInformation.trim() || null,
  };
}

/**
 * Builds the information-only update without accidentally sending orchardCode or status.
 * @param form - Administrative form draft.
 * @param rowVersion - Opaque version read from the backend.
 * @returns {UpdateMemberOrchardInformationRequest} Allowed update fields only.
 */
export function informationPayload(
  form: Pick<ReturnType<typeof orchardForm>, 'getRawValue'>,
  rowVersion: string,
): UpdateMemberOrchardInformationRequest {
  const value = orchardPayload(form);
  return {
    orchardName: value.orchardName,
    address: value.address,
    approximateArea: value.approximateArea,
    contactInformation: value.contactInformation,
    rowVersion,
  };
}

/**
 * Adds the selected recipient account ID to the generated registration command.
 * @param form - Orchard draft to normalize.
 * @param targetOwnerId - Account selected from the available-owner endpoint.
 * @returns {RegisterMemberOrchardCommand} Explicit registration fields and recipient ID.
 */
export function registrationPayload(
  form: Pick<ReturnType<typeof orchardForm>, 'getRawValue'>,
  targetOwnerId: string,
): RegisterMemberOrchardCommand {
  return { ...orchardPayload(form), targetOwnerId };
}
