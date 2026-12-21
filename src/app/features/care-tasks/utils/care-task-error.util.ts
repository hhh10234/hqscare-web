import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { isProblemDetails } from '@core/http/utils/http-error.util';
import {
  CARE_TASK_EXECUTION_LIMITS,
  CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareTaskFailure,
  PlannedResourceRowErrors,
  PlannedResourceSnapshotKey,
} from '@core/care-tasks/models/care-task.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

const EXECUTION_DATE_CODES = new Set<string>([
  API_ERROR_CODES.CareTask_ExecutionDateOutsideDueWindow,
  API_ERROR_CODES.CareTask_ExecutionDate_PastDateNotAllowed,
  API_ERROR_CODES.CareTask_PastExecutionDateNotAllowed,
]);

const PHOTO_ATTACHMENT_ERROR_CODE_SET = new Set<string>(
  Object.values(CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES),
);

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
  filesource: 'fileSource',
  photoattachmentids: 'photoAttachmentIds',
  completionnotes: 'completionNotes',
  reworkreason: 'reworkReason',
  actualverifieddate: 'actualVerifiedDate',
  totallaborcost: 'totalLaborCost',
  resourceverifications: 'resourceVerifications',
  admissionreceiptid: 'admissionReceiptId',
  selectedworkerid: 'selectedWorkerId',
  requestrowversion: 'requestRowVersion',
  taskrowversion: 'taskRowVersion',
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
  'fileSource',
  'photoAttachmentIds',
  'completionNotes',
  'reworkReason',
  'actualVerifiedDate',
  'totalLaborCost',
  'resourceVerifications',
  'admissionReceiptId',
  'selectedWorkerId',
]);

const RESOURCE_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  inventoryitemid: 'inventoryItemId',
  plannedquantity: 'plannedQuantity',
};

const VERIFY_RESOURCE_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  inventoryitemid: 'inventoryItemId',
  actualquantityused: 'actualQuantityUsed',
  returnedquantity: 'returnedQuantity',
  damagedquantity: 'damagedQuantity',
  lostquantity: 'lostQuantity',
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
 * Checks whether a backend wire error code identifies an uncataloged `CareTask.PhotoAttachment.*` code.
 *
 * @param errorCode - Backend wire error code.
 * @returns {boolean} True when code is one of the 14 OpenAPI photo attachment codes.
 */
function isCareTaskPhotoAttachmentErrorCode(errorCode: string | undefined): boolean {
  return errorCode !== undefined && PHOTO_ATTACHMENT_ERROR_CODE_SET.has(errorCode);
}

/**
 * Checks whether a backend wire error code indicates a storage subsystem failure (`Storage.*`).
 *
 * @param errorCode - Backend wire error code.
 * @returns {boolean} True when code belongs to `Storage.*`.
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
 * Checks whether a backend wire error code belongs to a Worker Portal transient `503` channel.
 *
 * @param errorCode - Backend wire error code.
 * @returns {boolean} True when code is a known `WorkerPortal.*` transient unavailability error.
 */
function isWorkerPortalUnavailableCode(errorCode: string | undefined): boolean {
  return (
    errorCode === API_ERROR_CODES.WorkerPortal_CommitAmbiguous ||
    errorCode === API_ERROR_CODES.WorkerPortal_CoordinationUnavailable ||
    errorCode === API_ERROR_CODES.WorkerPortal_RateLimitUnavailable ||
    errorCode === API_ERROR_CODES.WorkerPortal_SecurityStateUnavailable
  );
}

/**
 * Attempts to attribute an indexed `resourceVerifications[i].*` validation error
 * to a submit-time `inventoryItemId` key.
 *
 * @param path - Cleaned relative validation path.
 * @param messageKey - Resolved localized error key.
 * @param verifiedResourceIds - Submit-time array of `inventoryItemId`s matching `resourceVerifications[i]`.
 * @param resourceErrors - Mutable map receiving attributed row errors.
 * @param fieldErrors - Mutable top-level field error dictionary for row-agnostic fallback.
 * @returns {boolean} True when the validation path targeted `resourceVerifications`.
 */
function tryAssignVerificationResourceError(
  path: string,
  messageKey: string,
  verifiedResourceIds: readonly string[] | undefined,
  resourceErrors: Record<string, Record<string, string>>,
  fieldErrors: Record<string, string>,
): boolean {
  const match = /^resourceVerifications\[(\d+)\](?:\.(.+))?$/i.exec(path);
  if (!match) {
    return false;
  }

  const itemId = verifiedResourceIds?.[Number(match[1])];
  if (!itemId) {
    if (!Object.prototype.hasOwnProperty.call(fieldErrors, 'resourceVerifications')) {
      fieldErrors['resourceVerifications'] = messageKey;
    }
    return true;
  }

  const suffix = match[2];
  const canonicalField = suffix
    ? (VERIFY_RESOURCE_FIELD_CANONICAL_NAMES[suffix.toLowerCase()] ?? '_row')
    : '_row';
  assignResourceRowError(resourceErrors, itemId, canonicalField, messageKey);
  return true;
}

/**
 * Classifies and maps any error from care task endpoints (`UC-051`..`UC-058`, `UC-056 O1`..`O7`)
 * into structured UI failure metadata without leaking raw server strings.
 *
 * @param err - Raw error thrown by HttpClient or HTTP interceptor.
 * @param options - Optional snapshot keys (`plannedResourceSnapshot`, `verifiedResourceIds`, `dateFieldName`).
 * @returns {CareTaskFailure} Normalized failure payload ready for form/banner binding.
 */
export function parseCareTaskError(
  err: unknown,
  options?: {
    readonly plannedResourceSnapshot?: readonly PlannedResourceSnapshotKey[];
    readonly verifiedResourceIds?: readonly string[];
    readonly dateFieldName?: 'executionDate' | 'newExecutionDate' | 'actualVerifiedDate';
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

  if (parsed.status === 409 && errorCode === API_ERROR_CODES.WorkerPortal_TaskAlreadyAssigned) {
    return {
      kind: 'conflict',
      messageKey:
        'This task is already assigned. Check who accepted it before approving a rejoin request.',
      errorCode,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 503 && errorCode === API_ERROR_CODES.WorkerPortal_ProjectionUnavailable) {
    return {
      kind: 'error',
      messageKey: 'The report is unchanged. Please try requesting rework again shortly.',
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 404 && errorCode === API_ERROR_CODES.WorkerPortal_InvitationNotFound) {
    return {
      kind: 'invitationNotFound',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 404),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.CareTask_InvitationNotAllowed) {
    return {
      kind: 'invitationNotAllowed',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 409),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.WorkerPortal_RequestExpired ||
    errorCode === API_ERROR_CODES.WorkerPortal_RequestNotPending
  ) {
    return {
      kind: 'requestNotPending',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 409),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.WorkerPortal_AdmissionSeatBusy ||
    errorCode === API_ERROR_CODES.WorkerPortal_AdmissionReceiptUnavailable
  ) {
    return {
      kind: 'admissionBusy',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 409),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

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

  if (errorCode === API_ERROR_CODES.CareTask_ToolQuantityMismatch) {
    const messageKey = resolveSafeErrorCodeMessage(errorCode, 400);
    fieldErrors['resourceVerifications'] = messageKey;
    return {
      kind: 'toolQuantityMismatch',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.InventoryItem_InsufficientSourcePool) {
    const messageKey = resolveSafeErrorCodeMessage(errorCode, 400);
    fieldErrors['resourceVerifications'] = messageKey;
    return {
      kind: 'insufficientSourcePool',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (isCareTaskPhotoAttachmentErrorCode(errorCode) || parsed.status === 410) {
    return {
      kind: 'photoAttachmentError',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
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
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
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

  if (parsed.status === 503 && isWorkerPortalUnavailableCode(errorCode)) {
    return {
      kind: 'error',
      messageKey: resolveSafeErrorCodeMessage(errorCode, 503),
      errorCode,
      traceId,
      fieldErrors,
      resourceErrors,
      unmappedErrors,
      uncertain: true,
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

  if (
    parsed.status === 409 &&
    (errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient ||
      errorCode === API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden ||
      errorCode === API_ERROR_CODES.CareTask_NextOccurrenceDateOutOfRange)
  ) {
    return {
      kind: 'error',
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
    errorCode === API_ERROR_CODES.Worker_NotFound ||
    errorCode === API_ERROR_CODES.WorkerPortal_RequestNotFound
  ) {
    const messageKey = resolveSafeErrorCodeMessage(errorCode, 404);
    if (errorCode === API_ERROR_CODES.Worker_NotFound) {
      fieldErrors['selectedWorkerId'] = messageKey;
    }
    return {
      kind: 'notFound',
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

  const dateField = options?.dateFieldName ?? 'executionDate';
  for (const item of parsed.validationErrors ?? []) {
    if (item.code && EXECUTION_DATE_CODES.has(item.code) && dateField !== 'actualVerifiedDate') {
      fieldErrors[dateField] = resolveSafeErrorCodeMessage(item.code, parsed.status);
      continue;
    }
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

    if (/^photoAttachmentIds(?:\[\d+\])?$/i.test(path)) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, 'photoAttachmentIds')) {
        fieldErrors['photoAttachmentIds'] = resolvedKey;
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

    if (
      tryAssignVerificationResourceError(
        path,
        resolvedKey,
        options?.verifiedResourceIds,
        resourceErrors,
        fieldErrors,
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

  if (errorCode && EXECUTION_DATE_CODES.has(errorCode) && dateField !== 'actualVerifiedDate') {
    fieldErrors[dateField] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.CareTask_VerificationDateOutOfRange ||
      errorCode === API_ERROR_CODES.CareTask_ActualVerifiedDate_FutureDate) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'actualVerifiedDate')
  ) {
    fieldErrors['actualVerifiedDate'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.CareTask_TotalLaborCost_Invalid ||
      errorCode === API_ERROR_CODES.CareTask_InvalidLaborCost) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'totalLaborCost')
  ) {
    fieldErrors['totalLaborCost'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.CareTask_CompletionReportRequired ||
      errorCode === API_ERROR_CODES.CareTask_PhotoAttachmentIds_Required ||
      errorCode === API_ERROR_CODES.CareTask_PhotoAttachmentIds_ExceedsLimit) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'photoAttachmentIds')
  ) {
    fieldErrors['photoAttachmentIds'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CareTask_CompletionNotes_MaxLength &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'completionNotes')
  ) {
    fieldErrors['completionNotes'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.CareTask_ReworkReasonRequired ||
      errorCode === API_ERROR_CODES.CareTask_ReworkReason_Required ||
      errorCode === API_ERROR_CODES.CareTask_ReworkReason_MaxLength) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'reworkReason')
  ) {
    fieldErrors['reworkReason'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.CareTask_InvalidResourceQuantity &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'resourceVerifications')
  ) {
    fieldErrors['resourceVerifications'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.WorkerPortal_SelectedWorkerId_Required &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'selectedWorkerId')
  ) {
    fieldErrors['selectedWorkerId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_Required ||
      errorCode === API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_TooLong) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'admissionReceiptId')
  ) {
    fieldErrors['admissionReceiptId'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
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

/**
 * Safely parses `application/problem+json` inside a `Blob`-typed error response
 * (used by `CareTasks_GetPhoto` with `responseType: 'blob'`) before classifying via `parseCareTaskError`.
 *
 * @param err - Raw HTTP or interceptor error.
 * @returns {Promise<CareTaskFailure>} Normalized `CareTaskFailure`.
 */
export async function parseCareTaskBlobError(err: unknown): Promise<CareTaskFailure> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    const blob = err.error;
    if (blob.size > 0 && blob.size <= CARE_TASK_EXECUTION_LIMITS.photoBlobErrorMaxBytes) {
      try {
        const text = await blob.text();
        const json: unknown = JSON.parse(text);
        if (isProblemDetails(json)) {
          return parseCareTaskError(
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
        // Ignore unparseable or non-JSON blob payloads and fall back to status mapping.
      }
    }

    return parseCareTaskError(
      new HttpErrorResponse({
        error: null,
        headers: err.headers,
        status: err.status,
        statusText: err.statusText,
        url: err.url ?? undefined,
      }),
    );
  }

  return parseCareTaskError(err);
}
