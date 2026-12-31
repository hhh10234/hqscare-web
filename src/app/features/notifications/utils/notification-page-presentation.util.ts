import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import { OUTPUT_EVENT_LABELS } from './output-notification-text.util';

/**
 * Immutable lookup map matching wire event type codes to human-readable labels.
 */
export const NOTIFICATION_EVENT_TYPE_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ['SystemAlert', 'System Alert'],
  ['CareTaskAssigned', 'Care Task Assigned'],
  ['CareTaskUpdated', 'Care Task Updated'],
  ['CampaignPublished', 'Campaign Published'],
  ['FindingReported', 'Finding Reported'],
  ['ContractUpdated', 'Contract Updated'],
  ['CareTaskOverdue', 'CareTaskOverdue'],
  ['CareTaskDue', 'CareTaskDue'],
  ['SummaryPublished', 'SummaryPublished'],
  ['SeasonPlanAssigned', 'Season plan assigned'],
  ['SeasonFeedback', 'Season feedback'],
  ['SeasonAcknowledgmentPending', 'Awaiting orchard owner acknowledgment'],
  ['ProtocolPublished', 'Protocol assigned'],
  ['ProtocolExceptionReviewed', 'Schedule exception reviewed'],
  ...OUTPUT_EVENT_LABELS,
]);

/**
 * Checks whether wire event type maps to a known/intentionally mapped translatable notification event label.
 *
 * @param {string | null | undefined} eventType - The raw wire event type identifier.
 * @returns {boolean} True if known/intentionally mapped event type, false otherwise.
 */
export function isNotificationEventTypeMapped(eventType: string | null | undefined): boolean {
  if (!eventType) {
    return false;
  }
  return NOTIFICATION_EVENT_TYPE_MAP.has(eventType);
}

/**
 * Maps wire event type to user-facing display label with fallback to raw string.
 *
 * @param {string | null | undefined} eventType - The raw wire event type identifier.
 * @returns {string} Mapped event label or raw string.
 */
export function getNotificationEventTypeName(eventType: string | null | undefined): string {
  if (!eventType) {
    return '';
  }
  return NOTIFICATION_EVENT_TYPE_MAP.get(eventType) ?? eventType;
}

/**
 * Maps NotificationError variant to user-facing translation message for notifications page.
 *
 * @param error - The notification error descriptor.
 * @returns {string} Error message string for notifications page list.
 */
export function getNotificationPageErrorMessage(error: NotificationError | null): string {
  if (!error) {
    return 'Failed to load notifications';
  }
  switch (error.kind) {
    case 'timeout':
      return 'Request timed out';
    case 'validation':
      return 'Notification data is invalid';
    case 'handled':
      if (error.status === 429) {
        return 'Too many requests, please try again later';
      }
      return 'Failed to load notifications';
    case 'http':
      if (error.status === 401 || error.status === 403) {
        return 'You do not have permission to view this notification';
      }
      if (error.status === 404) {
        return 'Notification not found';
      }
      return 'Failed to load notifications';
    case 'discarded':
    case 'unknown':
    default:
      return 'Failed to load notifications';
  }
}

/**
 * Evaluates whether an error condition supports retry on the notifications page.
 *
 * @param error - The notification error descriptor.
 * @returns {boolean} True if retry action is permitted.
 */
export function isNotificationPageRetryableError(error: NotificationError | null): boolean {
  if (!error) {
    return true;
  }
  if (error.kind === 'http') {
    return error.status !== 401 && error.status !== 403 && error.status !== 404;
  }
  if (error.kind === 'discarded') {
    return false;
  }
  return true;
}

/**
 * Formats ISO timestamp string to localized dd/MM/yyyy HH:mm in Vietnam time (+07:00).
 *
 * @param isoString - ISO formatted timestamp string.
 * @returns {string} Localized date time string or fallback placeholder.
 */
export function formatNotificationPageDateTime(isoString: string | null | undefined): string {
  if (!isoString) {
    return '—';
  }
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) {
      return isoString;
    }
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}
