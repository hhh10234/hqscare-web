import { formatDate, formatNumber } from '@angular/common';
import { CALENDAR_DATE_REGEX, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import {
  AppTableColumn,
  RowKeyFn,
  StringOrNumberPropertyKeys,
  TableAlign,
} from '../models/table.model';

/**
 * Resolves the unique identifier key for a table column.
 *
 * @param col - The column definition.
 * @returns The resolved unique string key.
 */
export function getColumnKey<T>(col: AppTableColumn<T>): string {
  if (col.kind === 'data') {
    return col.id ?? col.field;
  }
  return col.key;
}

/**
 * Validates that all column keys in the array are unique.
 * Throws a descriptive configuration error if any duplicates are found.
 *
 * @param columns - The array of column definitions to validate.
 */
export function validateColumnKeys<T>(columns: readonly AppTableColumn<T>[]): void {
  const seenKeys = new Set<string>();
  for (const col of columns) {
    const key = getColumnKey(col);
    if (seenKeys.has(key)) {
      throw new Error(
        `[AppTable] Duplicate column key detected: "${key}". Each column must have a unique identifier.`,
      );
    }
    seenKeys.add(key);
  }
}

/**
 * Regular expression matching ISO 8601 timestamps requiring explicit timezone specification (Z or offset).
 */
export const ISO_TIMESTAMP_WITH_TIMEZONE_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}(?::?\d{2})?)$/;

/**
 * Validates whether a string is a valid ISO 8601 timestamp with explicit timezone.
 * Rejects timestamps without timezone indicators and verifies actual calendar date validity.
 *
 * @param val - The string to validate.
 * @returns True if the string is a valid ISO timestamp with explicit timezone.
 */
export function isValidIsoTimestampString(val: string): boolean {
  const match = ISO_TIMESTAMP_WITH_TIMEZONE_REGEX.exec(val);
  if (!match) {
    return false;
  }
  const yearStr = match[1];
  const monthStr = match[2];
  const dayStr = match[3];
  const hourStr = match[4];
  const minuteStr = match[5];
  const secondStr = match[6];
  const tzStr = match[7];

  if (!yearStr || !monthStr || !dayStr || !hourStr || !minuteStr || !tzStr) {
    return false;
  }

  // 1. Validate calendar date (year, month, day) to reject invalid dates like Feb 31
  const dateStr = `${yearStr}-${monthStr}-${dayStr}`;
  if (!isValidCalendarDateString(dateStr)) {
    return false;
  }

  // 2. Validate time components
  const hour = Number.parseInt(hourStr, 10);
  const minute = Number.parseInt(minuteStr, 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return false;
  }
  if (secondStr !== undefined) {
    const second = Number.parseInt(secondStr, 10);
    if (second < 0 || second > 59) {
      return false;
    }
  }

  // 3. Validate timezone offset if not UTC 'Z'
  if (tzStr !== 'Z') {
    const rest = tzStr.slice(1).replace(':', '');
    const tzH = Number.parseInt(rest.slice(0, 2), 10);
    const tzM = rest.length >= 4 ? Number.parseInt(rest.slice(2, 4), 10) : 0;
    if (tzH < 0 || tzH > 23 || tzM < 0 || tzM > 59) {
      return false;
    }
  }

  // 4. Verify Date parser also produces a valid timestamp
  const parsed = new Date(val);
  return !isNaN(parsed.getTime());
}

/**
 * Maps a column alignment option to standard CSS logical alignment classes.
 *
 * @param align - The column alignment setting ('start' | 'center' | 'end').
 * @returns CSS logical alignment class string ('text-start' | 'text-center' | 'text-end').
 */
export function resolveCellAlignmentClass(align?: TableAlign): string {
  if (align === 'end') {
    return 'text-end';
  }
  if (align === 'center') {
    return 'text-center';
  }
  return 'text-start';
}

/**
 * Resolves the complete CSS class list for a table header cell (th), combining
 * column base class, header-specific class, and logical text alignment.
 *
 * @param col - The column definition.
 * @returns Space-separated CSS class string.
 */
export function resolveHeaderClasses<T>(col: AppTableColumn<T>): string {
  const parts: string[] = [];
  if (col.class) {
    parts.push(col.class);
  }
  if (col.headerClass) {
    parts.push(col.headerClass);
  }
  parts.push(resolveCellAlignmentClass(col.align));
  return parts.join(' ');
}

/**
 * Resolves the complete CSS class list for a table body cell (td), combining
 * column base class, body-specific class, tabular-nums for numeric columns, and logical text alignment.
 *
 * @param col - The column definition.
 * @returns Space-separated CSS class string.
 */
export function resolveBodyClasses<T>(col: AppTableColumn<T>): string {
  const parts: string[] = [];
  if (col.class) {
    parts.push(col.class);
  }
  if (col.bodyClass) {
    parts.push(col.bodyClass);
  }
  if (col.kind === 'data' && col.type === 'number') {
    parts.push('tabular-nums');
  }
  parts.push(resolveCellAlignmentClass(col.align));
  return parts.join(' ');
}

/**
 * Resolves a stable string or number row key from a data item.
 *
 * @param item - The data record object.
 * @param rowKey - The property key or extractor function.
 * @returns A non-empty string or finite number representing row identity.
 */
export function resolveRowKeyValue<T>(
  item: T,
  rowKey: StringOrNumberPropertyKeys<T> | RowKeyFn<T>,
): string | number {
  if (typeof rowKey === 'function') {
    const fnKey = rowKey(item);
    if (typeof fnKey === 'string' && fnKey.trim().length > 0) {
      return fnKey;
    }
    if (typeof fnKey === 'number' && Number.isFinite(fnKey)) {
      return fnKey;
    }
    throw new Error(
      `[AppTable] Invalid rowKey value "${String(fnKey)}" on row record. Expected a non-empty string or finite number.`,
    );
  }

  const propKey: unknown = item[rowKey];
  if (typeof propKey === 'string' && propKey.trim().length > 0) {
    return propKey;
  }
  if (typeof propKey === 'number' && Number.isFinite(propKey)) {
    return propKey;
  }

  throw new Error(
    `[AppTable] Invalid rowKey value "${String(propKey)}" on row record. Expected a non-empty string or finite number.`,
  );
}

/**
 * Extracts raw cell value from a row based on column specification.
 *
 * @param item - The data record.
 * @param col - The column definition.
 * @returns The raw property value for data columns, or undefined for custom columns.
 */
export function getCellValue<T>(item: T, col: AppTableColumn<T>): unknown {
  if (col.kind === 'custom') {
    return undefined;
  }
  return item[col.field];
}

/**
 * Formats a raw cell value into an accessible display string according to column type, locale, and null placeholder rules.
 *
 * @param value - The raw cell value to format.
 * @param col - The column definition containing formatting rules.
 * @param locale - The active locale code for number and date formatting.
 * @param cellPlaceholder - Fallback string when value is null, undefined, invalid, or type mismatch.
 * @returns Formatted display string.
 */
export function formatCellValue<T>(
  value: unknown,
  col: AppTableColumn<T>,
  locale: string,
  cellPlaceholder: string,
): string {
  if (value === null || value === undefined) {
    return cellPlaceholder;
  }

  if (typeof value === 'string' && value === '') {
    return '';
  }

  if (col.kind === 'custom') {
    return cellPlaceholder;
  }

  switch (col.type) {
    case 'boolean': {
      if (typeof value === 'boolean') {
        return value ? col.trueLabel : col.falseLabel;
      }
      return cellPlaceholder;
    }

    case 'number': {
      if (typeof value === 'number' && Number.isFinite(value)) {
        try {
          return formatNumber(value, locale, col.numberFormat ?? '1.0-2');
        } catch {
          try {
            return formatNumber(value, 'en-US', col.numberFormat ?? '1.0-2');
          } catch {
            return String(value);
          }
        }
      }
      return cellPlaceholder;
    }

    case 'date': {
      if (typeof value === 'string') {
        if (CALENDAR_DATE_REGEX.test(value)) {
          if (!isValidCalendarDateString(value)) {
            return cellPlaceholder;
          }
          const parts = value.split('-');
          const year = parts[0];
          const month = parts[1];
          const day = parts[2];
          if (col.dateFormat) {
            try {
              const localDate = new Date(
                Number.parseInt(year, 10),
                Number.parseInt(month, 10) - 1,
                Number.parseInt(day, 10),
              );
              return formatDate(localDate, col.dateFormat, locale);
            } catch {
              return `${day}/${month}/${year}`;
            }
          }
          return `${day}/${month}/${year}`;
        }

        if (isValidIsoTimestampString(value)) {
          const parsed = new Date(value);
          if (!isNaN(parsed.getTime())) {
            try {
              return formatDate(parsed, col.dateFormat ?? 'dd/MM/yyyy HH:mm', locale, '+0700');
            } catch {
              try {
                return formatDate(parsed, col.dateFormat ?? 'dd/MM/yyyy HH:mm', 'en-US', '+0700');
              } catch {
                return cellPlaceholder;
              }
            }
          }
        }

        return cellPlaceholder;
      }

      if (value instanceof Date && !isNaN(value.getTime())) {
        try {
          return formatDate(value, col.dateFormat ?? 'dd/MM/yyyy HH:mm', locale, '+0700');
        } catch {
          try {
            return formatDate(value, col.dateFormat ?? 'dd/MM/yyyy HH:mm', 'en-US', '+0700');
          } catch {
            return cellPlaceholder;
          }
        }
      }

      return cellPlaceholder;
    }

    case 'text':
    default: {
      if (typeof value === 'object') {
        return cellPlaceholder;
      }
      if (typeof value === 'number') {
        return Number.isFinite(value) ? String(value) : cellPlaceholder;
      }
      if (typeof value === 'boolean') {
        return String(value);
      }
      return String(value);
    }
  }
}
