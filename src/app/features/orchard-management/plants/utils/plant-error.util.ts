import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { isRecord } from '@shared/utils/type-guards.util';
import {
  PlantFailure,
  PlantOccupiedPositionsConfirmation,
  PlantOpenTaskItem,
  PlantOpenTasksConfirmation,
} from '../models/plant.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

const ROOT_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  mode: 'mode',
  zoneid: 'zoneId',
  rowid: 'rowId',
  positionids: 'positionIds',
  varietyid: 'varietyId',
  plantingdate: 'plantingDate',
  initialstatus: 'initialStatus',
  statuseffectivedate: 'statusEffectiveDate',
  statusreason: 'statusReason',
  notes: 'notes',
  newstatus: 'newStatus',
  effectivedate: 'effectiveDate',
  reason: 'reason',
  rowversion: 'rowVersion',
  currentplantid: 'currentPlantId',
  confirmedopentasksversion: 'confirmedOpenTasksVersion',
  confirmationsnapshottoken: 'confirmationSnapshotToken',
  confirmremaining: 'confirmRemaining',
  orchardid: 'orchardId',
  plantpositionid: 'plantPositionId',
  id: 'id',
};

const FORM_INPUT_FIELDS = new Set<string>([
  'mode',
  'zoneId',
  'rowId',
  'positionIds',
  'varietyId',
  'plantingDate',
  'initialStatus',
  'statusEffectiveDate',
  'statusReason',
  'notes',
  'newStatus',
  'effectiveDate',
  'reason',
]);

/**
 * Strips leading JSONPath or JSON-pointer prefixes emitted by ASP.NET Core model binding.
 *
 * @param field - Raw validation field string from ProblemDetails.
 * @returns {string} Relative path without leading `$.` or `/`.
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
 * Resolves a safe English translation key for a backend wire error code or HTTP status.
 * Never returns raw server detail strings when an error code or status fallback applies.
 *
 * @param errorCode - Optional backend wire error code.
 * @param status - HTTP status code.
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
 * Unwraps raw ProblemDetails payload including RFC 9457 extension properties preserved when `FEATURE_FORM_ERRORS` is enabled.
 *
 * @param err - Raw error thrown by HttpClient or HTTP interceptor.
 * @returns {Record<string, unknown> | null} Parsed record containing RFC 9457 extension members, or null.
 */
function unwrapProblemExtensions(err: unknown): Record<string, unknown> | null {
  let raw: unknown = err instanceof HttpErrorResponse ? err.error : err;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return isRecord(raw) ? raw : null;
}

/**
 * Reads a property supporting camelCase and PascalCase keys from an extension record.
 *
 * @param record - Parsed ProblemDetails extension object.
 * @param camelKey - Expected camelCase key name.
 * @param pascalKey - Expected PascalCase fallback key name.
 * @returns {unknown} Found property value or undefined.
 */
function readExtensionField(
  record: Record<string, unknown>,
  camelKey: string,
  pascalKey: string,
): unknown {
  if (Object.prototype.hasOwnProperty.call(record, camelKey)) {
    return record[camelKey];
  }
  if (Object.prototype.hasOwnProperty.call(record, pascalKey)) {
    return record[pascalKey];
  }
  return undefined;
}

/**
 * Extracts a clean array of non-empty strings from an unknown candidate property.
 *
 * @param raw - Unknown array candidate.
 * @returns {string[]} Extracted string identifiers.
 */
function extractStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim().length > 0) {
      result.push(item.trim());
    }
  }
  return result;
}

/**
 * Extracts a non-negative finite integer from an unknown extension value.
 *
 * @param raw - Unknown numeric candidate.
 * @param fallback - Default value when absent or invalid.
 * @returns {number} Safe integer count.
 */
function extractCount(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : fallback;
}

/**
 * Parses `Plant.OccupiedPositionsConfirmationRequired` RFC 9457 extension payload (`UC-037`).
 *
 * @param err - Raw HTTP error containing ProblemDetails extensions.
 * @returns {PlantOccupiedPositionsConfirmation | undefined} Confirmation metadata when present.
 */
export function extractOccupiedPositionsConfirmation(
  err: unknown,
): PlantOccupiedPositionsConfirmation | undefined {
  const ext = unwrapProblemExtensions(err);
  if (!ext) {
    return undefined;
  }
  const occupiedPositionIds = extractStringArray(
    readExtensionField(ext, 'occupiedPositionIds', 'OccupiedPositionIds'),
  );
  const occupiedCount = extractCount(
    readExtensionField(ext, 'occupiedCount', 'OccupiedCount'),
    occupiedPositionIds.length,
  );
  const remainingEmptyCount = extractCount(
    readExtensionField(ext, 'remainingEmptyCount', 'RemainingEmptyCount'),
    0,
  );
  const rawToken = readExtensionField(
    ext,
    'confirmationSnapshotToken',
    'ConfirmationSnapshotToken',
  );
  const confirmationSnapshotToken = typeof rawToken === 'string' ? rawToken.trim() : '';

  return {
    occupiedPositionIds,
    occupiedCount,
    remainingEmptyCount,
    confirmationSnapshotToken,
  };
}

/**
 * Parses `Plant.PositionRequiresReplacement` RFC 9457 extension list (`UC-037`).
 *
 * @param err - Raw HTTP error containing ProblemDetails extensions.
 * @returns {string[]} Position UUIDs requiring UC-040 replacement workflow.
 */
export function extractRequiresReplacementPositionIds(err: unknown): string[] {
  const ext = unwrapProblemExtensions(err);
  if (!ext) {
    return [];
  }
  return extractStringArray(
    readExtensionField(ext, 'requiresReplacementPositionIds', 'RequiresReplacementPositionIds'),
  );
}

/**
 * Parses `Plant.OpenTasksNotConfirmed` RFC 9457 extension payload (`UC-039` & `UC-040`).
 *
 * @param err - Raw HTTP error containing ProblemDetails extensions.
 * @returns {PlantOpenTasksConfirmation | undefined} Open tasks confirmation details when present.
 */
export function extractOpenTasksConfirmation(err: unknown): PlantOpenTasksConfirmation | undefined {
  const ext = unwrapProblemExtensions(err);
  if (!ext) {
    return undefined;
  }
  const rawTasks = readExtensionField(ext, 'openTasks', 'OpenTasks');
  const openTasks: PlantOpenTaskItem[] = [];
  if (Array.isArray(rawTasks)) {
    for (const entry of rawTasks) {
      if (!isRecord(entry)) {
        continue;
      }
      const rawId = readExtensionField(entry, 'id', 'Id');
      const rawTaskType = readExtensionField(entry, 'taskType', 'TaskType');
      const rawScope = readExtensionField(entry, 'targetScope', 'TargetScope');
      const rawStatus = readExtensionField(entry, 'status', 'Status');
      const rawDate = readExtensionField(entry, 'executionDate', 'ExecutionDate');
      if (typeof rawId !== 'string' || rawId.trim().length === 0) {
        continue;
      }
      openTasks.push({
        id: rawId.trim(),
        taskType: typeof rawTaskType === 'string' ? rawTaskType.trim() : '',
        targetScope: typeof rawScope === 'string' ? rawScope.trim() : '',
        status: typeof rawStatus === 'string' ? rawStatus.trim() : '',
        executionDate: typeof rawDate === 'string' ? rawDate.trim() : '',
      });
    }
  }

  const openTaskCount = extractCount(
    readExtensionField(ext, 'openTaskCount', 'OpenTaskCount'),
    openTasks.length,
  );
  const rawVersion = readExtensionField(ext, 'openTasksVersion', 'OpenTasksVersion');
  const openTasksVersion = typeof rawVersion === 'string' ? rawVersion.trim() : '';

  return {
    openTasks,
    openTaskCount,
    openTasksVersion,
  };
}

/**
 * Classifies and maps errors from plant endpoints (`UC-037`, `UC-038`, `UC-039`, `UC-040`, `UC-043`)
 * into structured UI failure metadata, preserving RFC 9457 `409` extension fields without leaking raw server strings.
 *
 * @param err - Raw error thrown by HttpClient or HTTP interceptor.
 * @param options - Optional field targeting hints for date and reason codes across forms.
 * @returns {PlantFailure} Normalized failure payload ready for banners, field messages, and dialogs.
 */
export function parsePlantError(
  err: unknown,
  options?: {
    readonly effectiveDateField?: 'statusEffectiveDate' | 'effectiveDate' | 'plantingDate';
    readonly reasonField?: 'statusReason' | 'reason';
  },
): PlantFailure {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: '',
      fieldErrors: {},
      unmappedErrors: [],
      uncertain: false,
    };
  }

  const errorCode = parsed.errorCode;
  const traceId = parsed.traceId;
  const fieldErrors: Record<string, string> = {};
  const unmappedErrors: string[] = [];

  if (errorCode === API_ERROR_CODES.Plant_OccupiedPositionsConfirmationRequired) {
    return {
      kind: 'occupiedConfirmationRequired',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
      occupiedConfirmation: extractOccupiedPositionsConfirmation(err),
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_PositionRequiresReplacement) {
    return {
      kind: 'positionRequiresReplacement',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
      requiresReplacementPositionIds: extractRequiresReplacementPositionIds(err),
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_StaleConfirmationSnapshot) {
    return {
      kind: 'staleConfirmationSnapshot',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_AllPositionsOccupied) {
    return {
      kind: 'allPositionsOccupied',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_OpenTasksNotConfirmed) {
    return {
      kind: 'openTasksNotConfirmed',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
      openTasksConfirmation: extractOpenTasksConfirmation(err),
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_CurrentPlantChanged) {
    return {
      kind: 'currentPlantChanged',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.Plant_CannotChangeTerminalPlant ||
    errorCode === API_ERROR_CODES.Plant_CannotEndNonActivePlant
  ) {
    return {
      kind: 'cannotChangeTerminalPlant',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_NoPlantToReplace) {
    return {
      kind: 'noPlantToReplace',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Plant_ActivePlantAlreadyExistsAtPosition) {
    return {
      kind: 'activePlantAlreadyExistsAtPosition',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Variety_Inactive) {
    const messageKey = resolveSafeErrorCodeMessage(errorCode, parsed.status);
    fieldErrors['varietyId'] = messageKey;
    return {
      kind: 'varietyInactive',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.MemberOrchard_OrchardInactive) {
    return {
      kind: 'orchardInactive',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 409 || errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    return {
      kind: 'conflict',
      messageKey:
        'This plant record was updated by another session. Reload the latest data before saving.',
      errorCode,
      traceId,
      fieldErrors,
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
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 404 ||
    errorCode === API_ERROR_CODES.Plant_NotFound ||
    errorCode === API_ERROR_CODES.PlantPosition_NotFound
  ) {
    return {
      kind: 'notFound',
      messageKey: resolveSafeErrorCodeMessage(errorCode ?? API_ERROR_CODES.Plant_NotFound, 404),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 403 || errorCode === API_ERROR_CODES.Auth_Forbidden) {
    return {
      kind: 'forbidden',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 403),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  for (const item of parsed.validationErrors ?? []) {
    const resolvedKey = resolveValidationErrorText(item);
    const path = stripFieldPrefix(item.field);

    if (!path || path === '$') {
      if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }

    if (/^positionIds(?:\[\d+\])?$/i.test(path)) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, 'positionIds')) {
        fieldErrors['positionIds'] = resolvedKey;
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

  const effectiveDateField = options?.effectiveDateField ?? 'statusEffectiveDate';
  const reasonField = options?.reasonField ?? 'statusReason';

  if (
    (errorCode === API_ERROR_CODES.Plant_PlantingDateInFuture ||
      errorCode === API_ERROR_CODES.Plant_ReplacementPlantingDateBeforeOldPlantEffectiveDate) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'plantingDate')
  ) {
    fieldErrors['plantingDate'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.Plant_StatusEffectiveDateBeforePlantingDate ||
      errorCode === API_ERROR_CODES.Plant_StatusEffectiveDateInFuture) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, effectiveDateField)
  ) {
    fieldErrors[effectiveDateField] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.Plant_StatusEffectiveDateMismatchWithPlantingDate &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'statusEffectiveDate')
  ) {
    fieldErrors['statusEffectiveDate'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.Plant_StatusReasonRequired ||
      errorCode === API_ERROR_CODES.Plant_StatusReasonNotAllowedForActiveStatus) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, reasonField)
  ) {
    fieldErrors[reasonField] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.Plant_RowHasNoPositions &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'rowId')
  ) {
    fieldErrors['rowId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(fieldErrors).length > 0 ||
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
    unmappedErrors,
    uncertain: parsed.status === 0 || parsed.status >= 500,
  };
}
