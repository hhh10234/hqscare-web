/**
 * Regular expression strictly matching the YYYY-MM-DD calendar date format.
 */
export const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks whether an unknown value is a valid calendar date string in YYYY-MM-DD format.
 * Validates actual calendar days to reject non-existent dates like February 31.
 *
 * @param val - The value to inspect.
 * @returns True if the value is a valid YYYY-MM-DD calendar date string.
 */
export function isValidCalendarDateString(val: unknown): val is string {
  if (typeof val !== 'string' || !CALENDAR_DATE_REGEX.test(val)) {
    return false;
  }
  const parts = val.split('-');
  const yearStr = parts[0];
  const monthStr = parts[1];
  const dayStr = parts[2];
  if (yearStr === undefined || monthStr === undefined || dayStr === undefined) {
    return false;
  }
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const localDate = new Date(year, month - 1, day, 0, 0, 0, 0);
  return (
    localDate.getFullYear() === year &&
    localDate.getMonth() === month - 1 &&
    localDate.getDate() === day
  );
}

/**
 * Formats a JavaScript Date object into a YYYY-MM-DD calendar string using local time.
 * Never uses UTC conversion or toISOString() to preserve the local calendar date without timezone shift.
 *
 * @param date - The Date object to format.
 * @returns The formatted YYYY-MM-DD string, or null if input is null or undefined.
 */
export function formatLocalDate(date: Date | null | undefined): string | null {
  if (date === null || date === undefined || !(date instanceof Date) || isNaN(date.getTime())) {
    return null;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD calendar date string into a JavaScript Date at local midnight.
 *
 * @param dateStr - The YYYY-MM-DD string to parse.
 * @returns A Date instance representing local midnight, or null if the string is invalid.
 */
export function parseLocalDate(dateStr: string | null | undefined): Date | null {
  if (!isValidCalendarDateString(dateStr)) {
    return null;
  }
  const parts = dateStr.split('-');
  const yearStr = parts[0];
  const monthStr = parts[1];
  const dayStr = parts[2];
  if (yearStr === undefined || monthStr === undefined || dayStr === undefined) {
    return null;
  }
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/**
 * Compares two YYYY-MM-DD calendar date strings.
 *
 * @param a - First calendar date string.
 * @param b - Second calendar date string.
 * @returns Negative if a < b, 0 if a === b, positive if a > b.
 */
export function compareCalendarDates(a: string, b: string): number {
  return a.localeCompare(b);
}
