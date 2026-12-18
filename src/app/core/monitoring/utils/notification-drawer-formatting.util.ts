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
 * Formats percentage numeric amounts using reactive locale representation, preserving numeric 0.
 *
 * @param val - Numerical percentage value to format (e.g. 66.67 or 0).
 * @param currentLang - Active language code ('en' or 'vi').
 * @returns {string} Formatted localized percentage string (e.g. '66,67%' or '66.67%') or '—'.
 */
export function formatDrawerPercentage(
  val: number | null | undefined,
  currentLang: string,
): string {
  if (val === null || val === undefined) {
    return '—';
  }
  const locale = currentLang === 'en' ? 'en-US' : 'vi-VN';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(val)}%`;
}

/**
 * Checks whether record type discriminant maps to a known English translation key.
 *
 * @param recordType - The record type candidate string.
 * @returns {boolean} True if known mapped record type, false otherwise.
 */
export function isDrawerRecordTypeMapped(recordType: string | null | undefined): boolean {
  if (!recordType) {
    return false;
  }
  switch (recordType) {
    case 'InputCampaign':
    case 'OutputContract':
    case 'SupplementaryRequest':
    case 'SeasonProductionSummary':
    case 'CareTask':
    case 'ExpectedCare':
    case 'Finding':
    case 'InventoryItem':
    case 'CropSeason':
      return true;
    default:
      return false;
  }
}

/**
 * Maps record type discriminants to English translation keys.
 * Falls back to raw wire string for unknown types.
 *
 * @param recordType - The record type candidate string.
 * @returns {string} Translation key or raw fallback string.
 */
export function formatDrawerRecordType(recordType: string | null | undefined): string {
  if (!recordType) {
    return '—';
  }
  switch (recordType) {
    case 'InputCampaign':
      return 'Input Campaign';
    case 'OutputContract':
      return 'Output Contract';
    case 'SupplementaryRequest':
      return 'Supplementary Request';
    case 'SeasonProductionSummary':
      return 'Season Production Summary';
    case 'CareTask':
      return 'Care Task';
    case 'ExpectedCare':
      return 'Expected Care';
    case 'Finding':
      return 'Finding';
    case 'InventoryItem':
      return 'Inventory Item';
    case 'CropSeason':
      return 'Crop Season';
    default:
      return recordType;
  }
}

/**
 * Checks whether status candidate maps to a known contextual translation key.
 *
 * @param status - Candidate status string.
 * @param recordType - Contextual record type discriminator.
 * @returns {boolean} True if known mapped contextual status, false otherwise.
 */
export function isDrawerStatusMapped(
  status: string | null | undefined,
  recordType?: string | null,
): boolean {
  if (!status) {
    return false;
  }
  if (recordType === 'SeasonProductionSummary' && status === 'Published') {
    return true;
  }
  if (recordType === 'CareTask') {
    switch (status) {
      case 'Scheduled':
      case 'InProgress':
      case 'Completed':
      case 'Verified':
      case 'Cancelled':
        return true;
      default:
        return false;
    }
  }
  return false;
}

/**
 * Maps known contextual entity statuses to English translation keys.
 * Preserves raw fallback for unmapped statuses.
 *
 * @param status - Candidate status string.
 * @param recordType - Contextual record type discriminator.
 * @returns {string} Translation key or raw fallback string.
 */
export function formatDrawerStatus(
  status: string | null | undefined,
  recordType?: string | null,
): string {
  if (!status) {
    return '—';
  }
  if (recordType === 'SeasonProductionSummary' && status === 'Published') {
    return 'Already published';
  }
  if (recordType === 'CareTask') {
    switch (status) {
      case 'Scheduled':
        return 'Scheduled';
      case 'InProgress':
        return 'In Progress';
      case 'Completed':
        return 'Completed';
      case 'Verified':
        return 'Verified';
      case 'Cancelled':
        return 'Cancelled';
      default:
        return status;
    }
  }
  return status;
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
