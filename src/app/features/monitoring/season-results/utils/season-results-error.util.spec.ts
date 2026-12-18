import { HttpErrorResponse } from '@angular/common/http';
import { ProblemDetails } from '@api/models/problem-details';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import {
  parseSeasonResultsError,
  SEASON_RESULTS_LOAD_FAILED_MESSAGE,
  SEASON_RESULTS_NOT_FOUND_MESSAGE,
} from './season-results-error.util';

describe('parseSeasonResultsError', () => {
  it('maps HandledHttpError 404 CropSeason.NotFound to seasonNotFound with traceId', () => {
    const err = new HandledHttpError({
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-404-1',
    });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'seasonNotFound',
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-404-1',
      message: SEASON_RESULTS_NOT_FOUND_MESSAGE,
    });
  });

  it('maps a raw HttpErrorResponse 404 with CropSeason.NotFound problem details to seasonNotFound', () => {
    const err = new HttpErrorResponse({
      status: 404,
      error: {
        errorCode: 'CropSeason.NotFound',
        traceId: 'trace-404-raw',
      },
    });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'seasonNotFound',
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-404-raw',
      message: SEASON_RESULTS_NOT_FOUND_MESSAGE,
    });
  });

  it('maps a 404 without an error code to unknown', () => {
    const err = new HttpErrorResponse({ status: 404 });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'unknown',
      status: 404,
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });

  it('maps ValidationErrors with CropSeason.Id.Required to validation', () => {
    const err = new ValidationErrors([{ field: 'cropSeasonId', code: 'CropSeason.Id.Required' }], {
      errorCode: 'CropSeason.Id.Required',
      traceId: 'trace-val-1',
    });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'validation',
      status: 400,
      errorCode: 'CropSeason.Id.Required',
      traceId: 'trace-val-1',
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });

  it('maps a raw HttpErrorResponse 400 to validation', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-400-raw',
      },
    });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'validation',
      status: 400,
      errorCode: 'Common.ValidationFailed',
      traceId: 'trace-400-raw',
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });

  it('maps 403 to forbidden', () => {
    const err = new HandledHttpError({ status: 403, traceId: 'trace-403' });
    const parsed = parseSeasonResultsError(err);
    expect(parsed).toEqual({
      kind: 'forbidden',
      status: 403,
      traceId: 'trace-403',
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });

  it('maps status 0 and 500 to network', () => {
    const err0 = new HttpErrorResponse({ status: 0 });
    expect(parseSeasonResultsError(err0)).toEqual({
      kind: 'network',
      status: 0,
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });

    const err500 = new HandledHttpError({ status: 500, traceId: 'trace-500' });
    expect(parseSeasonResultsError(err500)).toEqual({
      kind: 'network',
      status: 500,
      traceId: 'trace-500',
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });

  it('maps a bare ProblemDetails object using its status', () => {
    const problem403: ProblemDetails = {
      status: 403,
      traceId: 'trace-bare-403',
    };
    expect(parseSeasonResultsError(problem403)).toEqual({
      kind: 'forbidden',
      status: 403,
      traceId: 'trace-bare-403',
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });

    const problem404: ProblemDetails = {
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-bare-404',
    };
    expect(parseSeasonResultsError(problem404)).toEqual({
      kind: 'seasonNotFound',
      status: 404,
      errorCode: 'CropSeason.NotFound',
      traceId: 'trace-bare-404',
      message: SEASON_RESULTS_NOT_FOUND_MESSAGE,
    });
  });

  it('returns discarded for cancelled attempts and discarded sessions', () => {
    for (const name of ['SessionDiscardedError', 'AttemptCancelledError']) {
      expect(parseSeasonResultsError({ name })).toEqual({
        kind: 'discarded',
        status: -1,
        message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
      });
      expect(parseSeasonResultsError(new HttpErrorResponse({ error: { name } }))).toEqual({
        kind: 'discarded',
        status: -1,
        message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
      });
    }
  });

  it('returns unknown for non-HTTP errors', () => {
    expect(parseSeasonResultsError(new Error('Unexpected runtime failure'))).toEqual({
      kind: 'unknown',
      status: 0,
      message: SEASON_RESULTS_LOAD_FAILED_MESSAGE,
    });
  });
});
