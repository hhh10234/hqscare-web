import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { DetailState, NotificationOpenTarget } from '../models/notification-open.model';
import {
  type ResolvedSafeBranch,
  resolveSafeRecordBranch,
} from '../utils/notification-safe-branch.util';

/**
 * State snapshot representing open notification selection and detail loading state.
 */
export interface OpenSnapshot {
  readonly selectedId: string | null;
  readonly detailState: DetailState;
  readonly safeDetail: ResolvedSafeBranch | null;
  readonly openError: NotificationError | null;
  readonly openLoading: boolean;
  readonly contextToken: object;
}

/**
 * Type guard verifying whether an unknown response value conforms to the OpenNotificationResultDto envelope.
 *
 * @param value - Raw transport response payload to evaluate.
 * @returns {boolean} True if value possesses valid string id and boolean isRead properties.
 */
export function isOpenNotificationResultDto(value: unknown): value is OpenNotificationResultDto {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'isRead' in value &&
    typeof value.isRead === 'boolean'
  );
}

/**
 * Validates whether a response is a structurally valid OpenNotificationResultDto matching expected notification ID.
 *
 * @param response - Raw transport response payload to validate.
 * @param expectedId - Expected notification identifier.
 * @returns {boolean} True if the response is a valid envelope with matching id.
 */
export function isEnvelopeValid(
  response: unknown,
  expectedId: string,
): response is OpenNotificationResultDto {
  return isOpenNotificationResultDto(response) && response.id === expectedId;
}

/**
 * Projects a safe record branch from a valid server response and authenticated role.
 *
 * @param response - Validated open notification result DTO from server.
 * @param role - Authenticated role of the viewing user.
 * @param target - Target descriptor with reference metadata.
 * @returns {ResolvedSafeBranch | null} Validated safe branch projection, or null.
 */
export function projectOpenSafeBranch(
  response: OpenNotificationResultDto,
  role: string | null,
  target: NotificationOpenTarget,
): ResolvedSafeBranch | null {
  return resolveSafeRecordBranch(
    response.targetAvailability,
    response.target,
    role,
    target.referenceRecordType,
    target.referenceRecordId,
  );
}

/**
 * Creates an immutably updated OpenSnapshot representing successful detail resolution.
 *
 * @param current - Current open snapshot before state transition.
 * @param safeBranch - Resolved safe branch projection, or null if unavailable.
 * @returns {OpenSnapshot} New snapshot with updated detailState, safeDetail, and cleared loading/error.
 */
export function createSuccessOpenSnapshot(
  current: OpenSnapshot,
  safeBranch: ResolvedSafeBranch | null,
): OpenSnapshot {
  if (safeBranch !== null) {
    return {
      ...current,
      detailState: 'available',
      safeDetail: safeBranch,
      openError: null,
      openLoading: false,
    };
  }
  return {
    ...current,
    detailState: 'unavailable',
    safeDetail: null,
    openError: null,
    openLoading: false,
  };
}

/**
 * Creates an immutably updated OpenSnapshot representing an envelope validation error.
 *
 * @param current - Current open snapshot before state transition.
 * @param error - Notification error describing the envelope failure.
 * @returns {OpenSnapshot} New snapshot with unavailable detailState, null safeDetail, and envelope error.
 */
export function createEnvelopeErrorOpenSnapshot(
  current: OpenSnapshot,
  error: NotificationError,
): OpenSnapshot {
  return {
    ...current,
    detailState: 'unavailable',
    safeDetail: null,
    openError: error,
    openLoading: false,
  };
}

/**
 * Creates an initial idle open snapshot with cleared selection and fresh context token.
 *
 * @returns {OpenSnapshot} Fresh idle snapshot with null selection, idle state, and unique context token.
 */
export function createIdleOpenSnapshot(): OpenSnapshot {
  return {
    selectedId: null,
    detailState: 'idle',
    safeDetail: null,
    openError: null,
    openLoading: false,
    contextToken: {},
  };
}
