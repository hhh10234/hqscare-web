import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl } from '@angular/forms';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
} from '../constants/http-error.constants';
import {
  extractProblemDetails,
  HandledHttpError,
  isPasswordChangeRequiredProblem,
} from './http-error.util';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';

export interface FeatureError {
  readonly key: string;
  readonly traceId?: string;
  readonly fields: Readonly<Record<string, string>>;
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
  const problem = extractProblemDetails(error);
  const fields: Record<string, string> = {};
  const businessField =
    problem?.errorCode && Object.prototype.hasOwnProperty.call(businessFields, problem.errorCode)
      ? businessFields[problem.errorCode]
      : undefined;
  if (businessField)
    fields[businessField] =
      getBackendErrorMessageKey(problem?.errorCode) ?? 'Submitted data is invalid.';
  const status = error instanceof HttpErrorResponse ? error.status : problem?.status;
  let key = isPasswordChangeRequiredProblem(problem, status)
    ? PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY
    : (getBackendErrorMessageKey(problem?.errorCode) ??
      'The request could not be completed. Please try again.');
  for (const item of problem?.validationErrors ?? []) {
    const messageKey = getBackendErrorMessageKey(item.code) ?? 'Submitted data is invalid.';
    if (item.field && item.code && !item.code.startsWith('Common.'))
      fields[item.field] = messageKey;
    else key = messageKey;
  }
  if (error instanceof HttpErrorResponse && error.status === 404)
    key = 'Requested resource not found.';
  const conflict = problem?.errorCode === API_ERROR_CODES.Common_ConcurrencyConflict;
  return {
    key: conflict
      ? 'This record changed. Your draft has been kept. Load the latest version to compare.'
      : key,
    traceId: problem?.traceId,
    fields,
    conflict,
  };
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
