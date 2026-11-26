import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import {
  CareTaskFailure,
  PlannedResourceRowErrors,
  PlannedResourceSnapshotKey,
} from '../models/care-task.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from './orchard-error.util';

const ROOT_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  cropseasonid: 'cropSeasonId',
  cropseasonstageid: 'cropSeasonStageId',
  stageid: 'stageId',
  zoneid: 'zoneId',
  expectedcareid: 'expectedCareId',
  targetscope: 'targetScope',
  targetzoneid: 'targetZoneId',
  targetrowid: 'targetRowId',
  targetplantid: 'targetPlantId',
  specificplantids: 'specificPlantIds',
  executiondate: 'executionDate',
  newexecutiondate: 'newExecutionDate',
  executionmethod: 'executionMethod',
  workinstructions: 'workInstructions',
  notes: 'notes',
  reason: 'reason',
  cancellationreason: 'cancellationReason',
  rowversion: 'rowVersion',
  plannedresources: 'plannedResources',
  memberorchardid: 'memberOrchardId',
  id: 'id',
  fromdate: 'fromDate',
  todate: 'toDate',
  daterange: 'dateRange',
  caretype: 'careType',
  status: 'status',
  operationalstate: 'operationalState',
};

const FORM_INPUT_FIELDS = new Set<string>([
  'cropSeasonId',
  'cropSeasonStageId',
  'stageId',
  'zoneId',
  'expectedCareId',
  'targetScope',
  'targetZoneId',
  'targetRowId',
  'targetPlantId',
  'specificPlantIds',
  'executionDate',
  'newExecutionDate',
  'executionMethod',
  'workInstructions',
  'notes',
  'reason',
  'cancellationReason',
  'fromDate',
  'toDate',
  'dateRange',
  'careType',
  'status',
  'operationalState',
]);

const RESOURCE_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  inventoryitemid: 'inventoryItemId',
  plannedquantity: 'plannedQuantity',
};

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
 * Never returns raw server sentinel/detail strings when an error code or status fallback applies.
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
 * Stores a row-level error under a mutable planned resource error map keyed by stable row UID.
 *
 * @param target - Mutable resource error dictionary.
 * @param uid - Stable client row UID.
 * @param field - Canonical row field (`inventoryItemId`, `plannedQuantity`, or `_row`).
 * @param messageKey - Localized English translation key.
 * @returns {void}
 */
function assignResourceRowError(
  target: Record<string, Record<string, string>>,
  uid: string,
  field: string,
  messageKey: string,
): void {
  const existing = target[uid] ?? {};
  if (!Object.prototype.hasOwnProperty.call(existing, field)) {
    existing[field] = messageKey;
  }
  target[uid] = existing;
}

/**
 * Attempts to attribute an indexed `plannedResources[i].*` validation error to a submit-time row UID.
 *
 * @param path - Cleaned relative validation path.
 * @param messageKey - Resolved localized error key.
 * @param code - Optional backend validation error code.
 * @param snapshot - Submit-time planned resource UID snapshot.
 * @param resourceErrors - Mutable map receiving attributed row errors.
 * @returns {boolean} True when attributed to a snapshot row UID; false when unresolvable.
 */
function tryAssignPlannedResourceError(
  path: string,
  messageKey: string,
  code: string | undefined,
  snapshot: readonly PlannedResourceSnapshotKey[] | undefined,
  resourceErrors: Record<string, Record<string, string>>,
): boolean {
  if (!snapshot) {
    return false;
  }

  const match = /^plannedResources\[(\d+)\](?:\.(.+))?$/i.exec(path);
  if (!match) {
    return false;
  }

  const rowKey = snapshot[Number(match[1])];
  if (!rowKey) {
    return false;
  }

  const suffix = match[2];
  if (!suffix) {
    let inferred = '_row';
    if (
      code === API_ERROR_CODES.CareTask_PlannedResources_ItemIdRequired ||
      code === API_ERROR_CODES.CareTask_PlannedResources_DuplicateItem
    ) {
      inferred = 'inventoryItemId';
    } else if (
      code === API_ERROR_CODES.CareTask_PlannedResources_InvalidQuantity ||
      code === API_ERROR_CODES.CareTask_InvalidPlannedQuantity
    ) {
      inferred = 'plannedQuantity';
    }
    assignResourceRowError(resourceErrors, rowKey.uid, inferred, messageKey);
    return true;
  }

  const canonicalField = RESOURCE_FIELD_CANONICAL_NAMES[suffix.toLowerCase()];
  if (canonicalField) {
    assignResourceRowError(resourceErrors, rowKey.uid, canonicalField, messageKey);
    return true;
  }

  return false;
}

/**
 * Classifies and maps any error from care task endpoints (`UC-051`..`UC-055`) into structured
 * UI failure metadata without leaking raw server strings.
 * Handles `409 Common.ConcurrencyConflict`, `409 CareTask.DetailsLockedAfterStart`,
 * `409 CareTask.InvalidStatusTransition`, `409 CareTask.CropSeasonNotActive`,
 * `409 CareTask.DuplicateAssignment`, `404` orchard/task errors, and `400`/`422` field +
 * `plannedResources[i].*` + `specificPlantIds` validation mappings.
 *
 * @param err - Raw error thrown by HttpClient or HTTP interceptor.
 * @param options - Optional snapshot keys for `plannedResources[i]` and active date field hint.
 * @returns {CareTaskFailure} Normalized failure payload ready for form/banner binding.
 */
export function parseCareTaskError(
  err: unknown,
  options?: {
    readonly plannedResourceSnapshot?: readonly PlannedResourceSnapshotKey[];
    readonly dateFieldName?: 'executionDate' | 'newExecutionDate';
  },
): CareTaskFailure {
  const emptyResources: PlannedResourceRowErrors = {};
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: '',
      fieldErrors: {},
      resourceErrors: emptyResources,
      unmappedErrors: [],
      uncertain: false,
    };
  }

  const errorCode = parsed.errorCode;
  const traceId = parsed.traceId;
  const fieldErrors: Record<string, string> = {};
  const resourceErrors: Record<string, Record<string, string>> = {};
  const unmappedErrors: string[] = [];

  if (errorCode === API_ERROR_CODES.CareTask_DetailsLockedAfterStart) {
    return {
      kind: 'detailsLocked',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.CareTask_InvalidStatusTransition) {
    return {
      kind: 'invalidTransition',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.CareTask_CropSeasonNotActive) {
    const messageKey = resolveSafeErrorCodeMessage(errorCode, parsed.status);
    fieldErrors['cropSeasonId'] = messageKey;
    return {
      kind: 'cropSeasonNotActive',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 503 ||
    errorCode === API_ERROR_CODES.CareSchedule_ConsistentReadUnavailable
  ) {
    return {
      kind: 'consistentReadUnavailable',
      messageKey: resolveSafeErrorCodeMessage(
        API_ERROR_CODES.CareSchedule_ConsistentReadUnavailable,
        503,
      ),
      errorCode: errorCode ?? API_ERROR_CODES.CareSchedule_ConsistentReadUnavailable,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: true,
    };
  }

  if (errorCode === API_ERROR_CODES.CareTask_DuplicateAssignment) {
    return {
      kind: 'duplicateAssignment',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 409 || errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    return {
      kind: 'conflict',
      messageKey:
        'This care task was updated by another session. Reload the latest data before saving.',
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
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
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 404 ||
    errorCode === API_ERROR_CODES.CareTask_NotFound ||
    errorCode === API_ERROR_CODES.CropSeason_NotFound
  ) {
    return {
      kind: 'notFound',
      messageKey: resolveSafeErrorCodeMessage(
        errorCode ?? API_ERROR_CODES.CareTask_NotFound,
        parsed.status,
      ),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    parsed.status === 403 ||
    errorCode === API_ERROR_CODES.Auth_Forbidden ||
    errorCode === API_ERROR_CODES.CareTask_OnlyOwnerCanVerify
  ) {
    return {
      kind: 'forbidden',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 403),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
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

    if (/^specificPlantIds(?:\[\d+\])?$/i.test(path)) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, 'specificPlantIds')) {
        fieldErrors['specificPlantIds'] = resolvedKey;
      }
      continue;
    }

    if (
      tryAssignPlannedResourceError(
        path,
        resolvedKey,
        item.code,
        options?.plannedResourceSnapshot,
        resourceErrors,
      )
    ) {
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

  if (errorCode === API_ERROR_CODES.CareTask_PastExecutionDateNotAllowed) {
    const dateField = options?.dateFieldName ?? 'executionDate';
    if (!Object.prototype.hasOwnProperty.call(fieldErrors, dateField)) {
      fieldErrors[dateField] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
    }
  } else if (
    errorCode === API_ERROR_CODES.CareTask_CancellationReasonRequired &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'cancellationReason')
  ) {
    fieldErrors['cancellationReason'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CareTask_CropSeasonRequired &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'cropSeasonId')
  ) {
    fieldErrors['cropSeasonId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(fieldErrors).length > 0 ||
    Object.keys(resourceErrors).length > 0 ||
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
      resourceErrors,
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
    resourceErrors,
    unmappedErrors,
    uncertain: parsed.status === 0 || parsed.status >= 500,
  };
}
