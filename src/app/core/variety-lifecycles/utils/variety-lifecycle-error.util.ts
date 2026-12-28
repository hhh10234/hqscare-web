import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import { LifecycleSnapshotKeys, VarietyLifecycleFailure } from '../models/variety-lifecycle.model';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';

const ROOT_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  protocolcode: 'protocolCode',
  protocolname: 'protocolName',
  standardcode: 'standardCode',
  standardversion: 'standardVersion',
  technicalreference: 'technicalReference',
  scopetype: 'scopeType',
  designatedorchardids: 'designatedOrchardIds',
  publishimmediately: 'publishImmediately',
  approvertechnicaltitle: 'approverTechnicalTitle',
  approvercredentialref: 'approverCredentialRef',
  changesummary: 'changeSummary',
  varietyid: 'varietyId',
  effectivedate: 'effectiveDate',
  reason: 'reason',
  rowversion: 'rowVersion',
  stages: 'stages',
};

const STAGE_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  stageorder: 'stageOrder',
  stagename: 'stageName',
  vietgapclauseref: 'vietGapClauseRef',
  technicalguidance: 'technicalGuidance',
  seasonalstages: 'seasonalStages',
};

const SEASONAL_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  stageorder: 'stageOrder',
  stagename: 'stageName',
  vietgapclauseref: 'vietGapClauseRef',
  expecteddurationdays: 'expectedDurationDays',
  careactions: 'careActions',
};

const ACTION_FIELD_CANONICAL_NAMES: Readonly<Record<string, string>> = {
  caretype: 'careType',
  recurrence: 'recurrence',
  cycleintervaldays: 'cycleIntervalDays',
  milestone: 'milestone',
  defaultinputproductid: 'defaultInputProductId',
  enforcementlevel: 'enforcementLevel',
  allowedtolerancedays: 'allowedToleranceDays',
  vietgapcriterioncode: 'vietGapCriterionCode',
  recommendeddosage: 'recommendedDosage',
  preharvestcutoffdays: 'preHarvestCutoffDays',
  defaultquantity: 'defaultQuantity',
  instructions: 'instructions',
};

/**
 * Strips leading JSONPath / JSON-pointer field prefixes emitted by ASP.NET Core model binding.
 *
 * @param field - Raw field path string from ProblemDetails.
 * @returns {string} Trimmed relative path without `$.` or `/` prefix.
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
 * Resolves a safe English translation key for an application error code or HTTP status.
 * Never returns raw server sentinel text when a known code or status fallback exists.
 *
 * @param errorCode - Optional backend error code.
 * @param status - Parsed HTTP status code.
 * @returns {string} Safe English translation key.
 */
function resolveSafeErrorCodeMessage(errorCode: string | undefined, status: number): string {
  if (errorCode && errorCode.trim().length > 0) {
    const cleanCode = errorCode.trim().startsWith('error.')
      ? errorCode.trim().substring(6)
      : errorCode.trim();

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
 * Stores a field error under a mutable node error map indexed by stable UID.
 *
 * @param target - Mutable node error dictionary.
 * @param uid - Stable local node UID.
 * @param field - Canonical camelCase field key.
 * @param messageKey - Localized English error key.
 * @returns {void}
 */
function assignNodeError(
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
 * Parses a nested stage/seasonal/care-action validation path into the matching node UID and field,
 * or returns false when the path cannot be resolved against the submitted snapshot.
 *
 * @param path - Cleaned relative field path (after removing `$.`).
 * @param messageKey - Resolved localized error key.
 * @param code - Optional backend validation error code.
 * @param snapshot - Submitted tree UID snapshot.
 * @param nodeErrors - Mutable map receiving attributed node errors.
 * @returns {boolean} True if attributed to a specific node in the snapshot; false otherwise.
 */
function tryAssignNestedTreeError(
  path: string,
  messageKey: string,
  code: string | undefined,
  snapshot: LifecycleSnapshotKeys | undefined,
  nodeErrors: Record<string, Record<string, string>>,
): boolean {
  if (!snapshot) {
    return false;
  }

  const stageMatch = /^stages\[(\d+)\](?:\.(.+))?$/i.exec(path);
  if (!stageMatch) {
    return false;
  }

  const stageNode = snapshot.stages[Number(stageMatch[1])];
  if (!stageNode) {
    return false;
  }

  const stageSuffix = stageMatch[2];
  if (!stageSuffix) {
    assignNodeError(nodeErrors, stageNode.uid, '_stage', messageKey);
    return true;
  }

  const normalizedStageField = STAGE_FIELD_CANONICAL_NAMES[stageSuffix.toLowerCase()];
  if (normalizedStageField) {
    assignNodeError(nodeErrors, stageNode.uid, normalizedStageField, messageKey);
    return normalizedStageField !== 'seasonalStages';
  }

  const seasonalMatch = /^seasonalStages\[(\d+)\](?:\.(.+))?$/i.exec(stageSuffix);
  if (!seasonalMatch) {
    return false;
  }

  const seasonalNode = stageNode.seasonalStages[Number(seasonalMatch[1])];
  if (!seasonalNode) {
    return false;
  }

  const seasonalSuffix = seasonalMatch[2];
  if (!seasonalSuffix) {
    assignNodeError(nodeErrors, seasonalNode.uid, '_seasonal', messageKey);
    return true;
  }

  const normalizedSeasonalField = SEASONAL_FIELD_CANONICAL_NAMES[seasonalSuffix.toLowerCase()];
  if (normalizedSeasonalField) {
    assignNodeError(nodeErrors, seasonalNode.uid, normalizedSeasonalField, messageKey);
    return normalizedSeasonalField !== 'careActions';
  }

  const actionMatch = /^careActions\[(\d+)\](?:\.(.+))?$/i.exec(seasonalSuffix);
  if (!actionMatch) {
    return false;
  }

  const actionNode = seasonalNode.careActions[Number(actionMatch[1])];
  if (!actionNode) {
    return false;
  }

  const actionSuffix = actionMatch[2];
  if (!actionSuffix) {
    const inferredField =
      code === API_ERROR_CODES.VarietyLifecycle_RecurringRule_Invalid
        ? 'cycleIntervalDays'
        : code === API_ERROR_CODES.VarietyLifecycle_OneTimeRule_Invalid
          ? 'milestone'
          : '_action';
    assignNodeError(nodeErrors, actionNode.uid, inferredField, messageKey);
    return true;
  }

  const normalizedActionField = ACTION_FIELD_CANONICAL_NAMES[actionSuffix.toLowerCase()];
  if (normalizedActionField) {
    assignNodeError(nodeErrors, actionNode.uid, normalizedActionField, messageKey);
    return true;
  }

  return false;
}

/**
 * Classifies and maps any error from variety lifecycle HTTP endpoints into structured UI failure metadata.
 * Maps nested array validation errors (`stages[i].seasonalStages[j].careActions[k].*`) via stable submit-time UIDs,
 * separates concurrency conflicts (`409`), historical version blocks, duplicate active template errors,
 * missing orchard/template `404`s, and prevents raw backend detail/sentinel strings from leaking to UI banners.
 *
 * @param err - Raw error thrown by Angular HttpClient or auth/HTTP interceptor pipeline.
 * @param snapshot - Optional submit-time tree UID snapshot matching submitted array positions.
 * @returns {VarietyLifecycleFailure} Normalized failure payload ready for view state binding.
 */
export function parseVarietyLifecycleError(
  err: unknown,
  snapshot?: LifecycleSnapshotKeys,
): VarietyLifecycleFailure {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return {
      kind: 'discarded',
      messageKey: '',
      rootFieldErrors: {},
      nodeErrors: {},
      unmappedErrors: [],
      uncertain: false,
    };
  }

  const errorCode = parsed.errorCode;
  const traceId = parsed.traceId;
  const rootFieldErrors: Record<string, string> = {};
  if (errorCode === API_ERROR_CODES.VarietyLifecycle_ProhibitedInputProduct) {
    return {
      kind: 'validation',
      messageKey: 'Prohibited products cannot be assigned to a VietGAP care action.',
      errorCode,
      traceId,
      rootFieldErrors,
      nodeErrors: {},
      unmappedErrors: [],
      uncertain: false,
    };
  }
  const nodeErrors: Record<string, Record<string, string>> = {};
  const unmappedErrors: string[] = [];

  if (errorCode === API_ERROR_CODES.VarietyLifecycle_CannotUpdateHistoricalVersion) {
    return {
      kind: 'historicalReadOnly',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      rootFieldErrors,
      nodeErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.VarietyLifecycle_ActiveLifecycleAlreadyExists) {
    return {
      kind: 'activeAlreadyExists',
      messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      rootFieldErrors,
      nodeErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 409 || errorCode === API_ERROR_CODES.Common_ConcurrencyConflict) {
    return {
      kind: 'conflict',
      messageKey:
        errorCode === API_ERROR_CODES.VarietyLifecycle_ImpactChanged
          ? 'Review the current publication impact before publishing.'
          : errorCode === API_ERROR_CODES.VarietyLifecycle_ScopeConflict
            ? 'The protocol dates or orchard scopes conflict. Contact the cooperative.'
            : errorCode === API_ERROR_CODES.CropSeason_ProtocolNotEffective
              ? 'This protocol is not effective for the orchard. Reload the protocol before continuing.'
              : 'This lifecycle template was updated by another session. Reload the latest version before saving.',
      errorCode,
      traceId,
      rootFieldErrors,
      nodeErrors,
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
      rootFieldErrors,
      nodeErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 404 || errorCode === API_ERROR_CODES.VarietyLifecycle_NotFound) {
    return {
      kind: 'notFound',
      messageKey: resolveSafeErrorCodeMessage(
        errorCode ?? API_ERROR_CODES.VarietyLifecycle_NotFound,
        parsed.status,
      ),
      errorCode,
      traceId,
      rootFieldErrors,
      nodeErrors,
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
      rootFieldErrors,
      nodeErrors,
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

    const rootCanonical = ROOT_FIELD_CANONICAL_NAMES[path.toLowerCase()];
    if (rootCanonical) {
      if (rootCanonical === 'rowVersion') {
        if (!unmappedErrors.includes(resolvedKey)) {
          unmappedErrors.push(resolvedKey);
        }
      } else {
        if (!Object.prototype.hasOwnProperty.call(rootFieldErrors, rootCanonical)) {
          rootFieldErrors[rootCanonical] = resolvedKey;
        }
        if (rootCanonical === 'stages' && !unmappedErrors.includes(resolvedKey)) {
          unmappedErrors.push(resolvedKey);
        }
      }
      continue;
    }

    const attributedToNode = tryAssignNestedTreeError(
      path,
      resolvedKey,
      item.code,
      snapshot,
      nodeErrors,
    );
    if (!attributedToNode && !unmappedErrors.includes(resolvedKey)) {
      unmappedErrors.push(resolvedKey);
    }
  }

  if (errorCode === API_ERROR_CODES.VarietyLifecycle_EffectiveDatePrecedesCurrent) {
    if (!Object.prototype.hasOwnProperty.call(rootFieldErrors, 'effectiveDate')) {
      rootFieldErrors['effectiveDate'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
    }
  } else if (errorCode === API_ERROR_CODES.VarietyLifecycle_StagesRequired) {
    if (!Object.prototype.hasOwnProperty.call(rootFieldErrors, 'stages')) {
      rootFieldErrors['stages'] = resolveSafeErrorCodeMessage(errorCode, parsed.status);
    }
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(rootFieldErrors).length > 0 ||
    Object.keys(nodeErrors).length > 0 ||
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
      rootFieldErrors,
      nodeErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  return {
    kind: 'error',
    messageKey: resolveSafeErrorCodeMessage(errorCode, parsed.status),
    errorCode,
    traceId,
    rootFieldErrors,
    nodeErrors,
    unmappedErrors,
    uncertain: parsed.status === 0 || parsed.status >= 500,
  };
}
