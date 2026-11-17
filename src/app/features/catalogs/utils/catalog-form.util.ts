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
 * Creates typed catalog controls without declaring duplicate API models.
 * @param nameMax - Resource-specific name limit.
 * @param variety - Whether a parent fruit type is required for creation.
 * @returns {FormGroup} Catalog editor form.
 */
export function catalogForm(nameMax: number, variety = false) {
  return new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: catalogText(50, true) }),
    name: new FormControl('', { nonNullable: true, validators: catalogText(nameMax, true) }),
    description: new FormControl('', { nonNullable: true, validators: catalogText(500) }),
    fruitTypeId: new FormControl('', {
      nonNullable: true,
      validators: variety
        ? (control) =>
            typeof control.value === 'string' && isRecordId(control.value) ? null : { uuid: true }
        : [],
    }),
  });
}
