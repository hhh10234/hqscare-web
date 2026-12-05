import { HttpErrorResponse } from '@angular/common/http';
import { extractProblemDetails } from './http-error.util';

/**
 * Decodes a file request's problem body without changing transport status or headers.
 * @param error - Final transport error after the existing refresh flow.
 * @returns {Promise<unknown>} A normalized HTTP error, or the original error on any decode failure.
 */
export async function normalizeBlobError(error: unknown): Promise<unknown> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) return error;
  try {
    const body: unknown = JSON.parse(await error.error.text());
    const problem = extractProblemDetails(body);
    if (!problem) return error;
    return new HttpErrorResponse({
      error: problem,
      headers: error.headers,
      status: error.status,
      statusText: error.statusText,
      url: error.url ?? undefined,
    });
  } catch {
    return error;
  }
}
