import { HttpErrorResponse } from '@angular/common/http';
import {
  extractProblemDetails,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { ParsedSeasonResultsError, SeasonResultsErrorKind } from '../models/season-results.model';

/** English i18n key shown when the selected season no longer exists for this owner. */
export const SEASON_RESULTS_NOT_FOUND_MESSAGE =
  'Crop season not found. It may have been deleted or does not belong to your orchard.';

/** English i18n key shown for any other failure while loading the results. */
export const SEASON_RESULTS_LOAD_FAILED_MESSAGE = 'Could not load the season results.';

/**
 * Recognizes cancellation or discard errors without exposing internal error messages.
 * @param err - Unknown error or nested HTTP error payload.
 * @returns {boolean} Whether the request belongs to a discarded attempt or session.
 */
function isDiscarded(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err.name === 'SessionDiscardedError' || err.name === 'AttemptCancelledError')
  );
}

/**
 * Classifies HTTP status and error metadata into a standardized parsed error representation.
 * @param status - HTTP response status code.
 * @param errorCode - Backend error code, if present.
 * @param traceId - Diagnostic trace identifier, if present.
 * @returns {ParsedSeasonResultsError} Parsed error structure with display-safe message.
 */
function classify(status: number, errorCode?: string, traceId?: string): ParsedSeasonResultsError {
  let kind: SeasonResultsErrorKind = 'unknown';
  let message = SEASON_RESULTS_LOAD_FAILED_MESSAGE;

  if (status === 404 && errorCode === 'CropSeason.NotFound') {
    kind = 'seasonNotFound';
    message = SEASON_RESULTS_NOT_FOUND_MESSAGE;
  } else if (status === 400) {
    kind = 'validation';
  } else if (status === 403) {
    kind = 'forbidden';
  } else if (status === 0 || status >= 500) {
    kind = 'network';
  }

  return {
    kind,
    status,
    message,
    ...(errorCode ? { errorCode } : {}),
    ...(traceId ? { traceId } : {}),
  };
}

/**
 * Normalizes unknown errors from season results operations into display-safe parsed error structures.
 * @param err - Unknown error caught from an API call or interceptor pipeline.
 * @returns {ParsedSeasonResultsError} Normalized error representation with safe message key.
 */
export function parseSeasonResultsError(err: unknown): ParsedSeasonResultsError {
  if (isDiscarded(err) || (err instanceof HttpErrorResponse && isDiscarded(err.error))) {
    return {
      kind: 'discarded',
      status: -1,
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    };
  }

  if (err instanceof ValidationErrors) {
    const firstValidationCode = err.validationErrors.find((v) => typeof v.code === 'string')?.code;
    const errorCode = err.errorCode ?? firstValidationCode;
    return {
      kind: 'validation',
      status: 400,
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
      ...(errorCode ? { errorCode } : {}),
      ...(err.traceId ? { traceId: err.traceId } : {}),
    };
  }

  if (err instanceof HandledHttpError) {
    return classify(
      err.status,
      err.errorCode ?? err.problem?.errorCode,
      err.traceId ?? err.problem?.traceId,
    );
  }

  if (!(err instanceof HttpErrorResponse) && isProblemDetails(err)) {
    const status = typeof err.status === 'number' ? err.status : 400;
    const firstValidationCode = err.validationErrors?.find((v) => typeof v.code === 'string')?.code;
    const errorCode = typeof err.errorCode === 'string' ? err.errorCode : firstValidationCode;
    const traceId = typeof err.traceId === 'string' ? err.traceId : undefined;
    return classify(status, errorCode, traceId);
  }

  if (err instanceof HttpErrorResponse) {
    const problem = extractProblemDetails(err);
    const firstValidationCode = problem?.validationErrors?.find(
      (v) => typeof v.code === 'string',
    )?.code;
    const errorCode = problem?.errorCode ?? firstValidationCode;
    const traceId = problem?.traceId;
    return classify(err.status, errorCode, traceId);
  }

  return {
    kind: 'unknown',
    status: 0,
    message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
  };
}
