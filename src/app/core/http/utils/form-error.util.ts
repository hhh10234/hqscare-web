import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormArray, FormControl, FormGroup } from '@angular/forms';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
} from '../constants/http-error.constants';
import {
  extractProblemDetails,
  HandledHttpError,
  IncompleteListError,
  isPasswordChangeRequiredProblem,
  ValidationErrors,
} from './http-error.util';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';

export interface FeatureError {
  readonly key: string;
  readonly traceId?: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly status?: number;
  readonly hasUnmapped?: boolean;
  readonly conflict: boolean;
}

/**
 * Maps untrusted API errors to safe translation keys without using server messages.
 * @param error - Error returned by the generated client and interceptors.
 * @param businessFields - Known business codes mapped to editable field names.
 * @returns {FeatureError | null} Presentation data, or null for already handled/discarded errors.
 */
export function featureError(
  error: unknown,
  businessFields: Readonly<Record<string, string>> = {},
): FeatureError | null {
  if (error instanceof HandledHttpError || error instanceof SessionDiscardedError) return null;
  if (error instanceof IncompleteListError)
    return { key: error.message, fields: {}, conflict: false };
  const problem = extractProblemDetails(error);
  const fields: Record<string, string> = {};
  const invalidKey = 'Submitted data is invalid.';
  const businessField =
    problem?.errorCode && Object.prototype.hasOwnProperty.call(businessFields, problem.errorCode)
      ? businessFields[problem.errorCode]
      : undefined;
  if (businessField && isFieldPath(businessField))
    fields[businessField] = getBackendErrorMessageKey(problem?.errorCode) ?? invalidKey;
  const status =
    error instanceof HttpErrorResponse
      ? error.status
      : error instanceof ValidationErrors
        ? 400
        : (problem?.status ?? undefined);
  let key = isPasswordChangeRequiredProblem(problem, status)
    ? PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY
    : (getBackendErrorMessageKey(problem?.errorCode) ??
      'The request could not be completed. Please try again.');
  const validation = problem?.validationErrors ?? [];
  const dictionaryFields = Object.keys(problem?.errors ?? {});
  let hasUnmapped = false;
  for (const item of validation) {
    const messageKey = getBackendErrorMessageKey(item.code) ?? invalidKey;
    if (item.field && isFieldPath(item.field)) {
      if (!Object.hasOwn(fields, item.field)) fields[item.field] = messageKey;
    } else {
      if (!hasUnmapped) key = messageKey;
      hasUnmapped = true;
    }
  }
  for (const field of dictionaryFields) {
    if (!isFieldPath(field)) {
      if (!hasUnmapped) key = invalidKey;
      hasUnmapped = true;
    } else if (!Object.hasOwn(fields, field)) {
      fields[field] = invalidKey;
    }
  }
  if (dictionaryFields.length > 0 && validation.length === 0) key = invalidKey;
  if (status === 409 && !getBackendErrorMessageKey(problem?.errorCode)) key = 'Data conflict.';
  if (error instanceof HttpErrorResponse && error.status === 404)
    key = 'Requested resource not found.';
  const conflict = problem?.errorCode === API_ERROR_CODES.Common_ConcurrencyConflict;
  return {
    key: conflict
      ? 'This record changed. Your draft has been kept. Load the latest version to compare.'
      : key,
    traceId: problem?.traceId,
    fields,
    status,
    ...(hasUnmapped ? { hasUnmapped } : {}),
    conflict,
  };
}

/**
 * Checks the syntax of a structured validation path.
 * @param path - Exact path from the API or a trusted business mapping.
 * @returns Whether the path consists of safe property names and numeric indices.
 */
function isFieldPath(path: string): boolean {
  return (
    /^[a-zA-Z_][a-zA-Z0-9_]*(?:\[(?:0|[1-9][0-9]*)\])*(?:\.[a-zA-Z_][a-zA-Z0-9_]*(?:\[(?:0|[1-9][0-9]*)\])*)*$/.test(
      path,
    ) &&
    !path
      .split(/[.[\]]/)
      .some((segment) => Object.hasOwn(Object.prototype, segment) || segment === 'prototype')
  );
}

/**
 * Resolves an exact validation path against the current form tree.
 * @param form - Current reactive form.
 * @param path - Exact property and bracket-index path.
 * @returns The enabled leaf control, or null for a non-editable or missing target.
 */
export function resolveValidationControl(form: AbstractControl, path: string): FormControl | null {
  if (!isFieldPath(path)) return null;
  let control = form;
  for (const segment of path.match(/[a-zA-Z_][a-zA-Z0-9_]*|\[[0-9]+\]/g) ?? []) {
    if (segment.startsWith('[')) {
      const index = Number(segment.slice(1, -1));
      if (!(control instanceof FormArray) || index >= control.length) return null;
      control = control.at(index);
    } else {
      if (!(control instanceof FormGroup) || !Object.hasOwn(control.controls, segment)) return null;
      control = control.controls[segment];
    }
  }
  return control instanceof FormControl && control.enabled ? control : null;
}

/**
 * Resolves visible local validation failures to English translation keys.
 * @param control - Typed form control with validators.
 * @returns {string | null} Visible local error key, or null while clean/valid.
 */
export function controlError(control: AbstractControl): string | null {
  if (!control.invalid || !(control.touched || control.dirty)) return null;
  if (control.hasError('required')) return 'This field is required.';
  if (control.hasError('maxlength')) return 'This value is too long.';
  if (control.hasError('area'))
    return 'Enter a non-negative area with at most four decimal places and no loss of precision.';
  if (control.hasError('uuid')) return 'Enter a valid record ID.';
  return 'Submitted data is invalid.';
}
