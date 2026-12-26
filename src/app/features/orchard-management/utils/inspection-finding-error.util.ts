import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { isProblemDetails } from '@core/http/utils/http-error.util';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/care-tasks/constants/care-task.constants';
import { INSPECTION_FINDING_LIMITS } from '../constants/inspection-finding.constants';
import {
  InspectionFindingFailure,
  InspectionFindingFailureKind,
} from '../models/inspection-finding.model';
import { PlannedResourceSnapshotKey } from '@core/care-tasks/models/care-task.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

const PHOTO_ATTACHMENT_ERROR_CODE_SET = new Set<string>(
  Object.values(CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES),
);

/**
 * Exhaustive domain mapping from all 50 `Inspection.*` and `Finding.*` backend error codes,
 * corrective task `CareTask.*` codes, and related lookup `404`/`400` codes via `[API_ERROR_CODES.*]`
 * to English translation keys.
 */
export const INSPECTION_FINDING_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  [API_ERROR_CODES.Finding_Reason_Invalid]: 'A reason is required. Maximum 500 characters.',
  [API_ERROR_CODES.Finding_AlreadyCancelled]: 'This finding has already been cancelled.',
  [API_ERROR_CODES.Finding_CancelHasTasks]:
    'A finding with linked corrective tasks cannot be cancelled.',
  // Inspection.*
  [API_ERROR_CODES.Inspection_LinkedFieldsLocked]:
    'A finding is linked. Reload to correct notes only.',
  [API_ERROR_CODES.Inspection_Reason_Invalid]: 'A reason is required. Maximum 500 characters.',
  [API_ERROR_CODES.Inspection_RowVersion_Invalid]:
    'The reviewed version is invalid. Reload the current state.',
  [API_ERROR_CODES.Inspection_CrossOrchardTarget]:
    'The selected target does not belong to this orchard.',
  [API_ERROR_CODES.Inspection_Date_Required]: 'Inspection date is required.',
  [API_ERROR_CODES.Inspection_DateRange_Invalid]: 'End date must be on or after start date.',
  [API_ERROR_CODES.Inspection_FutureDateNotAllowed]: 'Inspection date cannot be in the future.',
  [API_ERROR_CODES.Inspection_InvalidScope]:
    'Provide exactly one target matching the selected inspection scope.',
  [API_ERROR_CODES.Inspection_NotFound]: 'Inspection was not found.',
  [API_ERROR_CODES.Inspection_Notes_TooLong]: 'Notes must not exceed 1000 characters.',
  [API_ERROR_CODES.Inspection_PlannedCareActionId_Invalid]:
    'Planned care action identifier must be a valid non-zero UUID.',
  [API_ERROR_CODES.Inspection_Result_Invalid]: 'Select a valid inspection result.',
  [API_ERROR_CODES.Inspection_Result_Required]: 'Inspection result is required.',
  [API_ERROR_CODES.Inspection_Scope_Invalid]: 'Select a valid inspection scope.',
  [API_ERROR_CODES.Inspection_Scope_Required]: 'Inspection scope is required.',
  [API_ERROR_CODES.Inspection_TargetPlantId_Invalid]: 'Select a valid target plant.',
  [API_ERROR_CODES.Inspection_TargetRowId_Invalid]: 'Select a valid target planting row.',
  [API_ERROR_CODES.Inspection_TargetScope_InvalidTarget]:
    'Provide a valid target matching the selected inspection scope.',
  [API_ERROR_CODES.Inspection_TargetZoneId_Invalid]: 'Select a valid target zone.',

  // Finding.* (34 codes)
  [API_ERROR_CODES.Finding_AffectedPlantId_Invalid]: 'Select a valid affected plant.',
  [API_ERROR_CODES.Finding_AffectedRowId_Invalid]: 'Select a valid affected planting row.',
  [API_ERROR_CODES.Finding_AffectedScope_InvalidTarget]:
    'Provide a valid affected target matching the selected scope.',
  [API_ERROR_CODES.Finding_AffectedZoneId_Invalid]: 'Select a valid affected zone.',
  [API_ERROR_CODES.Finding_AlreadyResolved]:
    'This finding is already resolved and can no longer be modified.',
  [API_ERROR_CODES.Finding_CrossOrchardTarget]:
    'The selected target or linked inspection does not belong to this orchard.',
  [API_ERROR_CODES.Finding_DateRange_Invalid]: 'End date must be on or after start date.',
  [API_ERROR_CODES.Finding_Description_Required]: 'Description is required.',
  [API_ERROR_CODES.Finding_Description_TooLong]: 'Description must not exceed 1000 characters.',
  [API_ERROR_CODES.Finding_FindingId_Required]: 'Finding identifier is required.',
  [API_ERROR_CODES.Finding_InspectionResultId_Invalid]:
    'Linked inspection result identifier is invalid.',
  [API_ERROR_CODES.Finding_InvalidScope]:
    'Provide exactly one affected target matching the selected scope.',
  [API_ERROR_CODES.Finding_NotFound]: 'Finding was not found.',
  [API_ERROR_CODES.Finding_Notes_TooLong]: 'Notes must not exceed 1000 characters.',
  [API_ERROR_CODES.Finding_Observation_Required]: 'Observation is required.',
  [API_ERROR_CODES.Finding_Observation_TooLong]: 'Observation must not exceed 1000 characters.',
  [API_ERROR_CODES.Finding_ObservationDate_FutureDateNotAllowed]:
    'Observation date cannot be in the future.',
  [API_ERROR_CODES.Finding_ObservationDate_Required]: 'Observation date is required.',
  [API_ERROR_CODES.Finding_ObservationRequired]: 'Observation is required.',
  [API_ERROR_CODES.Finding_OrchardId_Required]: 'Orchard selection is required.',
  [API_ERROR_CODES.Finding_PhotoFile_Required]: 'Select a valid image file to upload.',
  [API_ERROR_CODES.Finding_PhotoId_Required]: 'Photo ID is required.',
  [API_ERROR_CODES.Finding_PhotoNotFound]: 'Finding photo was not found.',
  [API_ERROR_CODES.Finding_RecordedDate_FutureDateNotAllowed]:
    'Recorded date cannot be in the future.',
  [API_ERROR_CODES.Finding_RecordedDate_Required]: 'Recorded date is required.',
  [API_ERROR_CODES.Finding_ResolvedDate_FutureDateNotAllowed]:
    'Resolved date cannot be in the future.',
  [API_ERROR_CODES.Finding_ResolvedDate_Required]: 'Resolved date is required.',
  [API_ERROR_CODES.Finding_RowVersion_InvalidFormat]:
    'Finding version token format is invalid. Reload the latest finding.',
  [API_ERROR_CODES.Finding_RowVersion_Required]:
    'Finding version token is required. Reload the latest finding.',
  [API_ERROR_CODES.Finding_Scope_Invalid]: 'Select a valid affected scope.',
  [API_ERROR_CODES.Finding_Scope_Required]: 'Affected scope is required.',
  [API_ERROR_CODES.Finding_Status_Invalid]: 'Select a valid finding status.',
  [API_ERROR_CODES.Finding_StatusFilter_Conflicting]:
    'Unresolved-only filter cannot be combined with Resolved status.',
  [API_ERROR_CODES.Finding_TooManyPhotos]:
    'Maximum limit of 10 photos per finding has been reached.',

  // Corrective Care Task & Common / Lookup codes
  [API_ERROR_CODES.CareTask_ExecutionDate_Required]: 'Execution date is required.',
  [API_ERROR_CODES.CareTask_ExecutionDate_PastDateNotAllowed]:
    'Execution date cannot be earlier than today.',
  [API_ERROR_CODES.CareTask_FindingRowVersion_InvalidFormat]:
    'Finding version token format is invalid. Reload the latest finding.',
  [API_ERROR_CODES.CareTask_FindingRowVersion_Required]:
    'Finding version token is required. Reload the latest finding.',
  [API_ERROR_CODES.CareTask_Treatment_Required]: 'Chosen treatment is required.',
  [API_ERROR_CODES.CareTask_Treatment_TooLong]: 'Chosen treatment must not exceed 500 characters.',
  [API_ERROR_CODES.CareTask_TreatmentRequired]:
    'Corrective care tasks require an active finding and treatment.',
  [API_ERROR_CODES.CareTask_WorkInstructions_TooLong]:
    'Work instructions must not exceed 2000 characters.',
  [API_ERROR_CODES.CareTask_Notes_TooLong]: 'Notes must not exceed 1000 characters.',
  [API_ERROR_CODES.CareAction_NotFound]: 'Selected planned care action was not found.',
  [API_ERROR_CODES.Common_InspectionId_Invalid]: 'Inspection identifier is invalid.',
  [API_ERROR_CODES.Common_FindingId_Invalid]: 'Finding identifier is invalid.',
  [API_ERROR_CODES.Zone_NotFound]: 'Selected zone was not found.',
};

const ROOT_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  inspectiondate: 'inspectionDate',
  scope: 'scope',
  targetzoneid: 'targetZoneId',
  targetrowid: 'targetRowId',
  targetplantid: 'targetPlantId',
  plannedcareactionid: 'plannedCareActionId',
  result: 'result',
  notes: 'notes',
  reason: 'reason',
  rowversion: 'rowVersion',
  recordeddate: 'recordedDate',
  affectedscope: 'affectedScope',
  affectedzoneid: 'affectedZoneId',
  affectedrowid: 'affectedRowId',
  affectedplantid: 'affectedPlantId',
  inspectionresultid: 'inspectionResultId',
  description: 'description',
  observationdate: 'observationDate',
  observation: 'observation',
  resolveddate: 'resolvedDate',
  concludingobservation: 'concludingObservation',
  executiondate: 'executionDate',
  chosentreatment: 'chosenTreatment',
  workinstructions: 'workInstructions',
  plannedresources: 'plannedResources',
  fromdate: 'fromDate',
  todate: 'toDate',
  daterange: 'dateRange',
  status: 'status',
  isunresolved: 'isUnresolved',
  findingrowversion: 'findingRowVersion',
};

const RESOURCE_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  inventoryitemid: 'inventoryItemId',
  plannedquantity: 'plannedQuantity',
};

const NON_CONTROL_FIELDS = new Set<string>(['rowVersion', 'findingRowVersion']);

/**
 * Optional mapping hints passed into `parseInspectionFindingError` so form-specific
 * field names and submit-time planned resource rows align accurately.
 */
export interface ParseInspectionFindingErrorOptions {
  /** Whether target ID lookups map to `'target*'` (`InspectionCreate`) or `'affected*'` (`FindingCreate`). */
  readonly targetPrefix?: 'target' | 'affected';
  /** Maps `Finding.Observation.TooLong` to either inline `observation` or Resolve dialog `concludingObservation`. */
  readonly observationField?: 'observation' | 'concludingObservation';
  /** Submit-time UID snapshot for attributing indexed `plannedResources[i].*` validation errors. */
  readonly plannedResourceSnapshot?: readonly PlannedResourceSnapshotKey[];
}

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
 * Resolves a localized English translation key for an inspection/finding error code or HTTP status.
 *
 * @param errorCode - Optional backend wire error code.
 * @param status - HTTP status code.
 * @returns {string} Safe English translation key.
 */
export function resolveInspectionFindingErrorMessageKey(
  errorCode: string | undefined,
  status: number,
): string {
  if (errorCode && errorCode.trim().length > 0) {
    const trimmed = errorCode.trim();
    const cleanCode = trimmed.startsWith('error.') ? trimmed.substring(6) : trimmed;

    if (Object.prototype.hasOwnProperty.call(INSPECTION_FINDING_ERROR_MESSAGES, cleanCode)) {
      return INSPECTION_FINDING_ERROR_MESSAGES[cleanCode];
    }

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
 * Checks whether a wire error code belongs to `Storage.*` transient or quota failures.
 *
 * @param errorCode - Backend wire error code.
 * @returns {boolean} True when code identifies a storage error.
 */
function isStorageErrorCode(errorCode: string | undefined): boolean {
  return (
    errorCode === API_ERROR_CODES.Storage_BlobUnavailable ||
    errorCode === API_ERROR_CODES.Storage_CapacityUnknownOrExceeded ||
    errorCode === API_ERROR_CODES.Storage_CommitAmbiguous ||
    errorCode === API_ERROR_CODES.Storage_DailyIngestionCeilingExceeded ||
    errorCode === API_ERROR_CODES.Storage_DatabaseUnavailable ||
    errorCode === API_ERROR_CODES.Storage_DecoderBusy ||
    errorCode === API_ERROR_CODES.Storage_IngressBusy ||
    errorCode === API_ERROR_CODES.Storage_LockCancelled ||
    errorCode === API_ERROR_CODES.Storage_LockFailed ||
    errorCode === API_ERROR_CODES.Storage_LockTimeout
  );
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
 * Maps top-level `errorCode` directly to a known form control when `validationErrors` omits explicit field entries.
 *
 * @param errorCode - Backend wire error code.
 * @param status - HTTP status code.
 * @param options - Context hints (`targetPrefix`, `observationField`).
 * @param fieldErrors - Mutable top-level field error map.
 * @returns {void}
 */
function applyRootCodeFieldFallback(
  errorCode: string | undefined,
  status: number,
  options: ParseInspectionFindingErrorOptions | undefined,
  fieldErrors: Record<string, string>,
): void {
  if (!errorCode) {
    return;
  }
  const targetPrefix = options?.targetPrefix ?? 'target';
  const zoneField = targetPrefix === 'affected' ? 'affectedZoneId' : 'targetZoneId';
  const rowField = targetPrefix === 'affected' ? 'affectedRowId' : 'targetRowId';
  const plantField = targetPrefix === 'affected' ? 'affectedPlantId' : 'targetPlantId';
  const scopeField = targetPrefix === 'affected' ? 'affectedScope' : 'scope';
  const obsField = options?.observationField ?? 'observation';

  const assignIfAbsent = (field: string): void => {
    if (!Object.prototype.hasOwnProperty.call(fieldErrors, field)) {
      fieldErrors[field] = resolveInspectionFindingErrorMessageKey(errorCode, status);
    }
  };

  if (
    errorCode === API_ERROR_CODES.Inspection_Date_Required ||
    errorCode === API_ERROR_CODES.Inspection_FutureDateNotAllowed
  ) {
    assignIfAbsent('inspectionDate');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_Scope_Required ||
    errorCode === API_ERROR_CODES.Inspection_Scope_Invalid ||
    errorCode === API_ERROR_CODES.Inspection_InvalidScope ||
    errorCode === API_ERROR_CODES.Inspection_TargetScope_InvalidTarget
  ) {
    assignIfAbsent('scope');
  } else if (errorCode === API_ERROR_CODES.Inspection_TargetZoneId_Invalid) {
    assignIfAbsent('targetZoneId');
  } else if (errorCode === API_ERROR_CODES.Inspection_TargetRowId_Invalid) {
    assignIfAbsent('targetRowId');
  } else if (errorCode === API_ERROR_CODES.Inspection_TargetPlantId_Invalid) {
    assignIfAbsent('targetPlantId');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_PlannedCareActionId_Invalid ||
    errorCode === API_ERROR_CODES.CareAction_NotFound
  ) {
    assignIfAbsent('plannedCareActionId');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_Result_Required ||
    errorCode === API_ERROR_CODES.Inspection_Result_Invalid
  ) {
    assignIfAbsent('result');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_Reason_Invalid ||
    errorCode === API_ERROR_CODES.Finding_Reason_Invalid
  ) {
    assignIfAbsent('reason');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_RowVersion_Invalid ||
    errorCode === API_ERROR_CODES.Finding_RowVersion_InvalidFormat ||
    errorCode === API_ERROR_CODES.Finding_RowVersion_Required
  ) {
    assignIfAbsent('rowVersion');
  } else if (
    errorCode === API_ERROR_CODES.Inspection_Notes_TooLong ||
    errorCode === API_ERROR_CODES.Finding_Notes_TooLong ||
    errorCode === API_ERROR_CODES.CareTask_Notes_TooLong
  ) {
    assignIfAbsent('notes');
  } else if (
    errorCode === API_ERROR_CODES.Finding_RecordedDate_Required ||
    errorCode === API_ERROR_CODES.Finding_RecordedDate_FutureDateNotAllowed
  ) {
    assignIfAbsent('recordedDate');
  } else if (
    errorCode === API_ERROR_CODES.Finding_Scope_Required ||
    errorCode === API_ERROR_CODES.Finding_Scope_Invalid ||
    errorCode === API_ERROR_CODES.Finding_InvalidScope ||
    errorCode === API_ERROR_CODES.Finding_AffectedScope_InvalidTarget
  ) {
    assignIfAbsent('affectedScope');
  } else if (errorCode === API_ERROR_CODES.Finding_AffectedZoneId_Invalid) {
    assignIfAbsent('affectedZoneId');
  } else if (errorCode === API_ERROR_CODES.Finding_AffectedRowId_Invalid) {
    assignIfAbsent('affectedRowId');
  } else if (errorCode === API_ERROR_CODES.Finding_AffectedPlantId_Invalid) {
    assignIfAbsent('affectedPlantId');
  } else if (errorCode === API_ERROR_CODES.Finding_InspectionResultId_Invalid) {
    assignIfAbsent('inspectionResultId');
  } else if (
    errorCode === API_ERROR_CODES.Finding_Description_Required ||
    errorCode === API_ERROR_CODES.Finding_Description_TooLong
  ) {
    assignIfAbsent('description');
  } else if (
    errorCode === API_ERROR_CODES.Finding_ObservationDate_Required ||
    errorCode === API_ERROR_CODES.Finding_ObservationDate_FutureDateNotAllowed
  ) {
    assignIfAbsent('observationDate');
  } else if (
    errorCode === API_ERROR_CODES.Finding_Observation_Required ||
    errorCode === API_ERROR_CODES.Finding_ObservationRequired ||
    errorCode === API_ERROR_CODES.Finding_Observation_TooLong
  ) {
    assignIfAbsent(obsField);
  } else if (
    errorCode === API_ERROR_CODES.Finding_ResolvedDate_Required ||
    errorCode === API_ERROR_CODES.Finding_ResolvedDate_FutureDateNotAllowed
  ) {
    assignIfAbsent('resolvedDate');
  } else if (
    errorCode === API_ERROR_CODES.CareTask_ExecutionDate_Required ||
    errorCode === API_ERROR_CODES.CareTask_ExecutionDate_PastDateNotAllowed
  ) {
    assignIfAbsent('executionDate');
  } else if (
    errorCode === API_ERROR_CODES.CareTask_Treatment_Required ||
    errorCode === API_ERROR_CODES.CareTask_Treatment_TooLong ||
    errorCode === API_ERROR_CODES.CareTask_TreatmentRequired
  ) {
    assignIfAbsent('chosenTreatment');
  } else if (errorCode === API_ERROR_CODES.CareTask_WorkInstructions_TooLong) {
    assignIfAbsent('workInstructions');
  } else if (errorCode === API_ERROR_CODES.Zone_NotFound) {
    assignIfAbsent(zoneField);
  } else if (errorCode === API_ERROR_CODES.PlantingRow_NotFound) {
    assignIfAbsent(rowField);
  } else if (errorCode === API_ERROR_CODES.Plant_NotFound) {
    assignIfAbsent(plantField);
  } else if (
    errorCode === API_ERROR_CODES.Inspection_CrossOrchardTarget ||
    errorCode === API_ERROR_CODES.Finding_CrossOrchardTarget
  ) {
    assignIfAbsent(scopeField);
  }
}

/**
 * Normalizes any HTTP or interceptor error from inspection/finding endpoints into an
 * `InspectionFindingFailure` with localized message keys, field errors, resource row errors, and traceId.
 *
 * @param err - Raw HTTP, ProblemDetails, or interceptor error.
 * @param options - Optional context mapping hints.
 * @returns {InspectionFindingFailure} Classified error metadata for UI banners and form fields.
 */
export function parseInspectionFindingError(
  err: unknown,
  options?: ParseInspectionFindingErrorOptions,
): InspectionFindingFailure {
  const parsed = parseOrchardError(err);

  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: '',
      errorCode: parsed.errorCode,
      traceId: parsed.traceId,
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: false,
    };
  }

  const rawCode = parsed.errorCode?.trim();
  const errorCode =
    rawCode && rawCode.length > 0
      ? rawCode.startsWith('error.')
        ? rawCode.substring(6)
        : rawCode
      : undefined;
  const traceId = parsed.traceId;
  const fieldErrors: Record<string, string> = {};
  const resourceErrors: Record<string, Record<string, string>> = {};
  const unmappedErrors: string[] = [];

  if (errorCode === API_ERROR_CODES.Finding_AlreadyResolved) {
    return {
      kind: 'alreadyResolved',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Finding_TooManyPhotos) {
    return {
      kind: 'tooManyPhotos',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode !== undefined && PHOTO_ATTACHMENT_ERROR_CODE_SET.has(errorCode)) {
    return {
      kind: 'photoAttachmentError',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (isStorageErrorCode(errorCode) || parsed.status === 507) {
    return {
      kind: 'storageUnavailable',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain:
        parsed.status >= 500 ||
        errorCode === API_ERROR_CODES.Storage_CommitAmbiguous ||
        errorCode === API_ERROR_CODES.Storage_DatabaseUnavailable,
    };
  }

  if (
    errorCode === API_ERROR_CODES.Finding_AlreadyCancelled ||
    errorCode === API_ERROR_CODES.Finding_CancelHasTasks
  ) {
    return {
      kind: 'conflict',
      messageKey: INSPECTION_FINDING_ERROR_MESSAGES[errorCode],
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
        errorCode === API_ERROR_CODES.Inspection_LinkedFieldsLocked
          ? 'A finding is linked. Reload to correct notes only.'
          : 'This record was updated by another session. Reload the latest data before saving.',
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
    errorCode === API_ERROR_CODES.Inspection_NotFound ||
    errorCode === API_ERROR_CODES.Finding_NotFound ||
    errorCode === API_ERROR_CODES.Finding_PhotoNotFound
  ) {
    return {
      kind: 'notFound',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, 404),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 403 || errorCode === API_ERROR_CODES.Auth_Forbidden) {
    return {
      kind: 'forbidden',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, 403),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  for (const item of parsed.validationErrors ?? []) {
    const cleanItemCode = item.code?.trim();
    const resolvedKey =
      cleanItemCode &&
      Object.prototype.hasOwnProperty.call(INSPECTION_FINDING_ERROR_MESSAGES, cleanItemCode)
        ? INSPECTION_FINDING_ERROR_MESSAGES[cleanItemCode]
        : resolveValidationErrorText(item);
    const path = stripFieldPrefix(item.field);

    if (!path || path === '$') {
      if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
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
    if (canonicalRoot && !NON_CONTROL_FIELDS.has(canonicalRoot)) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, canonicalRoot)) {
        fieldErrors[canonicalRoot] = resolvedKey;
      }
      continue;
    }

    if (!unmappedErrors.includes(resolvedKey)) {
      unmappedErrors.push(resolvedKey);
    }
  }

  applyRootCodeFieldFallback(errorCode, parsed.status, options, fieldErrors);

  if (
    parsed.status === 404 &&
    errorCode !== API_ERROR_CODES.CareAction_NotFound &&
    errorCode !== API_ERROR_CODES.InventoryItem_NotFound &&
    errorCode !== API_ERROR_CODES.Zone_NotFound &&
    errorCode !== API_ERROR_CODES.PlantingRow_NotFound &&
    errorCode !== API_ERROR_CODES.Plant_NotFound
  ) {
    return {
      kind: 'notFound',
      messageKey: resolveInspectionFindingErrorMessageKey(errorCode, 404),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(fieldErrors).length > 0 ||
    Object.keys(resourceErrors).length > 0 ||
    unmappedErrors.length > 0;

  let kind: InspectionFindingFailureKind = 'error';
  if (isValidation) {
    kind = 'validation';
  }

  const messageKey =
    errorCode &&
    errorCode !== API_ERROR_CODES.Common_ValidationFailed &&
    errorCode !== API_ERROR_CODES.Common_Validation &&
    errorCode !== 'Common.ValidationError'
      ? resolveInspectionFindingErrorMessageKey(errorCode, parsed.status)
      : (unmappedErrors[0] ?? 'Submitted data is invalid. Review the highlighted fields.');

  return {
    kind,
    messageKey,
    errorCode,
    traceId,
    fieldErrors,
    resourceErrors,
    unmappedErrors,
    uncertain: !isValidation && (parsed.status === 0 || parsed.status >= 500),
  };
}

/**
 * Safely parses RFC 9457 `ProblemDetails` returned inside a `Blob`-typed error response
 * (from `Findings_GetPhoto` with `responseType: 'blob'`), capped at 64 KiB before classification.
 *
 * @param err - Raw HTTP or interceptor error.
 * @returns {Promise<InspectionFindingFailure>} Classified error metadata.
 */
export async function parseInspectionFindingBlobError(
  err: unknown,
): Promise<InspectionFindingFailure> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    const blob = err.error;
    if (blob.size > 0 && blob.size <= INSPECTION_FINDING_LIMITS.photoBlobErrorMaxBytes) {
      try {
        const text = await blob.text();
        const json: unknown = JSON.parse(text);
        if (isProblemDetails(json)) {
          return parseInspectionFindingError(
            new HttpErrorResponse({
              error: json,
              headers: err.headers,
              status: err.status,
              statusText: err.statusText,
              url: err.url ?? undefined,
            }),
          );
        }
      } catch {
        // Ignore unparseable or non-JSON blob payloads and fall back to status classification.
      }
    }

    return parseInspectionFindingError(
      new HttpErrorResponse({
        error: null,
        headers: err.headers,
        status: err.status,
        statusText: err.statusText,
        url: err.url ?? undefined,
      }),
    );
  }

  return parseInspectionFindingError(err);
}
