import { AbstractControl, FormControl, FormGroup, ValidatorFn } from '@angular/forms';
import { isRecordId } from '@core/routing/utils/route-url.util';

/**
 * Creates a trimmed text validator for catalog fields.
 * @param max - Maximum trimmed length.
 * @param required - Whether whitespace-only values are rejected.
 * @returns {ValidatorFn} Local form validator.
 */
export function catalogText(max: number, required = false): ValidatorFn {
  return (control: AbstractControl) => {
    const value: unknown = control.value;
    if (typeof value !== 'string' || (required && !value.trim())) return { required: true };
    return value.trim().length > max ? { maxlength: true } : null;
  };
}

/**
 * Creates the editable name and description controls shared by the catalog forms.
 * @param nameMax - Resource-specific name limit.
 * @returns The typed name and description controls.
 */
function catalogNameControls(nameMax: number) {
  return {
    name: new FormControl('', { nonNullable: true, validators: catalogText(nameMax, true) }),
    description: new FormControl('', { nonNullable: true, validators: catalogText(500) }),
  };
}

/**
 * Creates the unit form with its required unit code.
 * @param nameMax - Unit name limit.
 * @returns The typed unit editor form.
 */
export function catalogForm(nameMax: number) {
  return new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: catalogText(50, true) }),
    ...catalogNameControls(nameMax),
    fruitTypeId: new FormControl('', { nonNullable: true }),
  });
}

/**
 * Creates a fruit type editor with no catalog code control.
 * @returns The typed fruit type editor form.
 */
export function fruitTypeForm() {
  return new FormGroup(catalogNameControls(150));
}

/**
 * Creates a unit editor with no catalog code input (units are created by name via `/api/units/by-name`).
 * @returns The typed unit editor form.
 */
export function unitForm() {
  return new FormGroup(catalogNameControls(100));
}

/**
 * Creates a variety editor with a required parent fruit type ID.
 * @returns The typed variety editor form.
 */
export function varietyForm() {
  return new FormGroup({
    ...catalogNameControls(150),
    fruitTypeId: new FormControl('', {
      nonNullable: true,
      validators: (control) =>
        typeof control.value === 'string' && isRecordId(control.value) ? null : { uuid: true },
    }),
  });
}
