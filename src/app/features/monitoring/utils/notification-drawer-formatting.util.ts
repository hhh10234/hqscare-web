import type { NotificationError } from '../models/notification-error.model';

/**
 * Formats numeric amounts using reactive locale representation, preserving numeric 0.
 *
 * @param val - Numerical amount to format.
 * @param currentLang - Active language code ('en' or 'vi').
 * @returns {string} Formatted localized numeric string or fallback placeholder.
 */
export function formatDrawerNumber(val: number | null | undefined, currentLang: string): string {
  if (val === null || val === undefined) {
    return '—';
  }
  const locale = currentLang === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.NumberFormat(locale).format(val);
}

/**
 * Formats wire YYYY-MM-DD or date-only string without timezone shifting.
 *
 * @param val - Wire date string.
 * @returns {string} Formatted dd/MM/yyyy date string or fallback placeholder.
 */
export function formatDrawerDateOnly(val: string | null | undefined): string {
  if (!val) {
    return '—';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(val);
  if (match) {
    const [, y, m, d] = match;
    return `${d}/${m}/${y}`;
  }
  return val;
}

/**
 * Formats ISO date time string to localized dd/MM/yyyy HH:mm in Vietnam time (+07:00).
 *
 * @param isoString - ISO formatted timestamp string.
 * @returns {string} Formatted localized date time string or fallback placeholder.
 */
export function formatDrawerDateTime(isoString: string | null | undefined): string {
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

/**
 * Maps safe error variant to user-facing translation key or fallback for detail drawer.
 *
 * @param error - The notification error descriptor.
 * @returns {string} Translation string for detail drawer errors.
 */
export function getDrawerErrorMessage(error: NotificationError | null): string {
  if (!error) {
    return 'Failed to load details';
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
      return 'Failed to load details';
    case 'http':
      if (error.status === 401 || error.status === 403) {
        return 'You do not have permission to view this notification';
      }
      if (error.status === 404) {
        return 'Notification not found';
      }
      return 'Failed to load details';
    case 'discarded':
    case 'unknown':
    default:
      return 'Failed to load details';
  }
}

/**
 * Evaluates whether an error condition supports detail retry in the drawer.
 *
 * @param error - The notification error descriptor.
 * @returns {boolean} True if detail retry is permitted.
 */
export function isDrawerRetryableError(error: NotificationError | null): boolean {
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
