import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { CropSeasonFailure } from '../models/crop-season.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from './orchard-error.util';

const ROOT_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  memberorchardid: 'memberOrchardId',
  zoneid: 'zoneId',
  varietyid: 'varietyId',
  baselinelifecycleid: 'baselineLifecycleId',
  currentlifecyclestageid: 'currentLifecycleStageId',
  initialseasonalstageid: 'initialSeasonalStageId',
  seasonname: 'seasonName',
  startdate: 'startDate',
  enddate: 'endDate',
  rowversion: 'rowVersion',
  onetimedates: 'oneTimeDates',
  expectedreviewdates: 'expectedReviewDates',
};

const FORM_INPUT_FIELDS = new Set<string>([
  'zoneId',
  'varietyId',
  'currentLifecycleStageId',
  'initialSeasonalStageId',
  'seasonName',
  'startDate',
  'endDate',
]);

/**
 * Strips leading JSONPath or JSON-pointer prefixes emitted by ASP.NET Core model binding.
 *
 * @param field - Raw field path string from ProblemDetails.
 * @returns {string} Trimmed relative field path without `$.` or `/` prefix.
 */
function stripFieldPrefix(field: string | undefined): string {
  let clean = field?.trim() ?? '';
  if (clean.startsWith('$.')) {
    clean = clean.substring(2);
  }
  if (clean.startsWith('/')) {
    clean = clean.substring(1);
  }
  return clean;
}

/**
 * Resolves a safe localized English translation key for an application error code or HTTP status.
 * Never returns raw server sentinel/detail strings.
 *
 * @param errorCode - Optional backend wire error code.
 * @param status - Parsed HTTP status code.
 * @returns {string} Safe English translation key.
 */
function resolveSafeErrorCodeMessage(errorCode: string | undefined, status: number): string {
  if (errorCode && errorCode.trim().length > 0) {
    const trimmed = errorCode.trim();
    const cleanCode = trimmed.startsWith('error.') ? trimmed.substring(6) : trimmed;

    if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, cleanCode)) {
      return ORCHARD_VALIDATION_ERROR_MESSAGES[cleanCode];
    }

    const coreKey = getBackendErrorMessageKey(cleanCode);
    if (coreKey) {
      return coreKey;
    }
  }

  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }

  return getHttpStatusMessageKey(status) ?? UNKNOWN_ERROR_MESSAGE;
}

/**
 * Builds a case-insensitive lookup map from UUID keys to their canonical casing.
 *
 * @param keys - Known entity IDs from the mounted care-plan form.
 * @returns {Map<string, string>} Lowercased-key to canonical-ID lookup map.
 */
function buildCanonicalIdLookup(keys: readonly string[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const id of keys ?? []) {
    if (typeof id === 'string' && id.trim().length > 0) {
      map.set(id.trim().toLowerCase(), id.trim());
    }
  }
  return map;
}

/**
 * Extracts a dictionary key from a dot or bracket-notation ASP.NET Core validation path
 * such as `oneTimeDates.<uuid>`, `oneTimeDates['<uuid>']`, or `expectedReviewDates["<uuid>"]`.
 *
 * @param path - Stripped relative validation field path.
 * @param prefix - Expected dictionary property prefix (`oneTimeDates` or `expectedReviewDates`).
 * @returns {string | null} Extracted inner key or null if path does not match.
 */
function extractDictionaryKey(
  path: string,
  prefix: 'oneTimeDates' | 'expectedReviewDates',
): string | null {
  const pattern = new RegExp(
    `^${prefix}(?:\\.([0-9a-fA-F-]+)|\\[['"]?([0-9a-fA-F-]+)['"]?\\])$`,
    'i',
  );
  const match = pattern.exec(path);
  if (!match) {
    return null;
  }
  return match[1] ?? match[2] ?? null;
}

/**
 * Classifies and maps any HTTP error from crop season or production summary endpoints
 * into structured UI failure metadata without leaking raw server strings.
 *
 * @param err - Raw error thrown by Angular HttpClient or HTTP error interceptor.
 * @param options - Optional known dictionary IDs for attributing `oneTimeDates` / `expectedReviewDates` errors.
 * @returns {CropSeasonFailure} Normalized failure payload ready for view state binding.
 */
export function parseCropSeasonError(
  err: unknown,
  options?: {
    readonly knownCareActionIds?: readonly string[];
    readonly knownSeasonalStageIds?: readonly string[];
  },
): CropSeasonFailure {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: '',
      fieldErrors: {},
      oneTimeDateErrors: {},
      expectedReviewDateErrors: {},
      unmappedErrors: [],
      uncertain: false,
    };
  }

  const errorCode = parsed.errorCode;
  const traceId = parsed.traceId;
  const fieldErrors: Record<string, string> = {};
  const oneTimeDateErrors: Record<string, string> = {};
  const expectedReviewDateErrors: Record<string, string> = {};
  const unmappedErrors: string[] = [];

  if (errorCode === API_ERROR_CODES.CropSeason_ActiveSeasonAlreadyExists) {
    return {
      kind: 'activeAlreadyExists',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.CropSeason_CarePlanAlreadyApplied) {
    return {
      kind: 'carePlanAlreadyApplied',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished) {
    return {
      kind: 'alreadyPublished',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords) {
    return {
      kind: 'noHarvestRecords',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 409 || errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    return {
      kind: 'conflict',
      messageKey:
        'This crop season was updated by another session. Reload the latest data before saving.',
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.MemberOrchard_NotFound ||
    errorCode === API_ERROR_CODES.MemberOrchard_NotFoundForOwner
  ) {
    return {
      kind: 'orchardNotFound',
      messageKey: 'The orchard does not exist or you do not manage it.',
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.SeasonProductionSummary_NotFound) {
    return {
      kind: 'summaryNotFound',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 404),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 404 ||
    errorCode === API_ERROR_CODES.CropSeason_NotFound ||
    errorCode === API_ERROR_CODES.VarietyLifecycle_NotFound ||
    errorCode === API_ERROR_CODES.Zone_NotFound
  ) {
    return {
      kind: 'notFound',
      messageKey: resolveSafeErrorCodeMessage(
        errorCode ?? API_ERROR_CODES.CropSeason_NotFound,
        parsed.status,
      ),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 403 ||
    errorCode === API_ERROR_CODES.Auth_Forbidden ||
    errorCode === API_ERROR_CODES.SeasonProductionSummary_PublisherUnauthorized
  ) {
    return {
      kind: 'forbidden',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 403),
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  const careActionMap = buildCanonicalIdLookup(options?.knownCareActionIds);
  const seasonalStageMap = buildCanonicalIdLookup(options?.knownSeasonalStageIds);

  for (const item of parsed.validationErrors ?? []) {
    const resolvedKey = resolveValidationErrorText(item);
    const path = stripFieldPrefix(item.field);

    if (!path || path === '$') {
      if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }

    const oneTimeKey = extractDictionaryKey(path, 'oneTimeDates');
    if (oneTimeKey !== null) {
      const canonical = careActionMap.get(oneTimeKey.toLowerCase());
      if (canonical) {
        if (!Object.prototype.hasOwnProperty.call(oneTimeDateErrors, canonical)) {
          oneTimeDateErrors[canonical] = resolvedKey;
        }
      } else if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }

    const expectedReviewKey = extractDictionaryKey(path, 'expectedReviewDates');
    if (expectedReviewKey !== null) {
      const canonical = seasonalStageMap.get(expectedReviewKey.toLowerCase());
      if (canonical) {
        if (!Object.prototype.hasOwnProperty.call(expectedReviewDateErrors, canonical)) {
          expectedReviewDateErrors[canonical] = resolvedKey;
        }
      } else if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }

    const canonicalRoot = ROOT_FIELD_CANONICAL_NAMES[path.toLowerCase()];
    if (canonicalRoot && FORM_INPUT_FIELDS.has(canonicalRoot)) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, canonicalRoot)) {
        fieldErrors[canonicalRoot] = resolvedKey;
      }
      continue;
    }

    if (!unmappedErrors.includes(resolvedKey)) {
      unmappedErrors.push(resolvedKey);
    }
  }

  if (errorCode === API_ERROR_CODES.CropSeason_InvalidDates && !fieldErrors['endDate']) {
    fieldErrors['endDate'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CropSeason_InitialSeasonalStageMismatch &&
    !fieldErrors['initialSeasonalStageId']
  ) {
    fieldErrors['initialSeasonalStageId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CropSeason_LifecycleStageNotFound &&
    !fieldErrors['currentLifecycleStageId']
  ) {
    fieldErrors['currentLifecycleStageId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CropSeason_NoActivePlantsInZone &&
    !fieldErrors['zoneId']
  ) {
    fieldErrors['zoneId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CropSeason_VarietyMismatch &&
    !fieldErrors['varietyId']
  ) {
    fieldErrors['varietyId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(fieldErrors).length > 0 ||
    Object.keys(oneTimeDateErrors).length > 0 ||
    Object.keys(expectedReviewDateErrors).length > 0 ||
    unmappedErrors.length > 0;

  if (isValidation) {
    const messageKey =
      errorCode &&
      errorCode !== API_ERROR_CODES.Common_ValidationFailed &&
      errorCode !== 'Common.ValidationError'
        ? resolveSafeErrorCodeMessage(errorCode, parsed.status)
        : (unmappedErrors[0] ?? 'Submitted data is invalid. Review the highlighted fields.');

    return {
      kind: 'validation',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      oneTimeDateErrors,
      expectedReviewDateErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  return {
    kind: 'error',
    messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
    errorCode,
    traceId,
    fieldErrors,
    oneTimeDateErrors,
    expectedReviewDateErrors,
    unmappedErrors,
    uncertain: parsed.status === 0 || parsed.status >= 500,
  };
}
