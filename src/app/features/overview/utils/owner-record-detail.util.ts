import { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models/safe-record-detail-response';
import {
  CanonicalIndicator,
  SafeRecordType,
  ValidatedRecordDetail,
} from '@core/monitoring/models/owner-indicator.model';

/**
 * Array of all supported canonical indicator names for runtime bounds checks.
 */
export const CANONICAL_INDICATORS: readonly CanonicalIndicator[] = [
  'TodayWork',
  'UpcomingWork',
  'OverdueWork',
  'DueCare',
  'OverdueCare',
  'PendingVerification',
  'UnresolvedFindings',
  'InventoryShortages',
  'ActiveSeasons',
] as const;

/**
 * Whitelist array of safe record types permitted for detail queries and validation.
 */
export const SAFE_RECORD_TYPES: readonly SafeRecordType[] = [
  'CareTask',
  'ExpectedCare',
  'Finding',
  'InventoryItem',
  'CropSeason',
] as const;

/**
 * Type guard verifying if a string matches a supported canonical indicator.
 *
 * @param val - Candidate string to check.
 * @returns {val is CanonicalIndicator} True if valid canonical indicator.
 */
export function isCanonicalIndicator(val: string): val is CanonicalIndicator {
  return CANONICAL_INDICATORS.some((c) => c === val);
}

/**
 * Type guard verifying if a string matches a whitelisted safe record type.
 *
 * @param val - Candidate string to check.
 * @returns {val is SafeRecordType} True if valid safe record type.
 */
export function isSafeRecordType(val: string): val is SafeRecordType {
  return SAFE_RECORD_TYPES.some((t) => t === val);
}

interface SafeRecordCandidate {
  recordType?: unknown;
  recordId?: unknown;
  status?: unknown;
  title?: unknown;
  careTask?: SafeRecordDetailDto['careTask'];
  expectedCare?: SafeRecordDetailDto['expectedCare'];
  finding?: SafeRecordDetailDto['finding'];
  inventoryItem?: SafeRecordDetailDto['inventoryItem'];
  cropSeason?: SafeRecordDetailDto['cropSeason'];
}

/**
 * Type guard verifying if an unknown value is a non-null candidate object for safe owner record detail.
 *
 * @param {unknown} value - Value to inspect.
 * @returns {boolean} True if value is an object and not null.
 */
function isSafeRecordCandidate(value: unknown): value is SafeRecordCandidate {
  return typeof value === 'object' && value !== null;
}

/**
 * Validates an incoming safe record detail payload against expected requested type and identifier.
 * Ensures the payload matches the expected entity, possesses a non-null inner branch object,
 * and matches expectedId across outer recordId and inner branch id.
 *
 * @param detail - Raw candidate payload from backend or caller.
 * @param expectedType - The requested safe record type to validate against.
 * @param expectedId - The requested entity identifier to validate against.
 * @returns {ValidatedRecordDetail | null} The discriminated validated detail payload or null if invalid.
 */
export function validateSafeRecordDetail(
  detail: unknown,
  expectedType: SafeRecordType | string,
  expectedId: string,
): ValidatedRecordDetail | null {
  if (!isSafeRecordCandidate(detail)) {
    return null;
  }

  if (
    typeof expectedType !== 'string' ||
    typeof expectedId !== 'string' ||
    expectedId.trim() === ''
  ) {
    return null;
  }

  if (!isSafeRecordType(expectedType)) {
    return null;
  }

  if (detail.recordType !== expectedType || detail.recordId !== expectedId) {
    return null;
  }

  const status = typeof detail.status === 'string' ? detail.status : '';
  const title = typeof detail.title === 'string' ? detail.title : '';

  switch (expectedType) {
    case 'CareTask': {
      const task = detail.careTask;
      if (!task || typeof task !== 'object') {
        return null;
      }
      if (task.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'CareTask',
        recordId: expectedId,
        status,
        title,
        careTask: task,
      };
    }

    case 'ExpectedCare': {
      const care = detail.expectedCare;
      if (!care || typeof care !== 'object') {
        return null;
      }
      if (care.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'ExpectedCare',
        recordId: expectedId,
        status,
        title,
        expectedCare: care,
      };
    }

    case 'Finding': {
      const find = detail.finding;
      if (!find || typeof find !== 'object') {
        return null;
      }
      if (find.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'Finding',
        recordId: expectedId,
        status,
        title,
        finding: find,
      };
    }

    case 'InventoryItem': {
      const item = detail.inventoryItem;
      if (!item || typeof item !== 'object') {
        return null;
      }
      if (item.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'InventoryItem',
        recordId: expectedId,
        status,
        title,
        inventoryItem: item,
      };
    }

    case 'CropSeason': {
      const season = detail.cropSeason;
      if (!season || typeof season !== 'object') {
        return null;
      }
      if (season.id !== expectedId) {
        return null;
      }
      return {
        recordType: 'CropSeason',
        recordId: expectedId,
        status,
        title,
        cropSeason: season,
      };
    }

    default:
      return null;
  }
}
