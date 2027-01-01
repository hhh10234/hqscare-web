import { AbstractControl, ValidatorFn } from '@angular/forms';
import { decimalValidator } from './decimal-field.util';

const TONNE = 'TAN';
/** A tonne with three decimals is exact to one kilogram, like a quintal with two. */
const TONNE_DECIMALS = 3;
const OTHER_DECIMALS = 2;

/**
 * Builds the validator of a quantity in the supply of a contract. The server applies the same rule (GBR-163).
 * @param unitCode - Reads the unit each time the field is checked, because it can be chosen later. It is also called while the
 * control is being built, before the control has a parent.
 * @param allowZero - Whether zero is accepted.
 * @returns {ValidatorFn} Validator reporting `decimal` when the quantity is not accepted.
 */
export function quantityValidator(
  unitCode: (control: AbstractControl) => string | null | undefined,
  allowZero = false,
): ValidatorFn {
  return (control) =>
    decimalValidator({
      scale: unitCode(control)?.trim().toUpperCase() === TONNE ? TONNE_DECIMALS : OTHER_DECIMALS,
      allowZero,
    })(control);
}
