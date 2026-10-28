import { ThemeMode } from '../models/theme.model';

/**
 * Type guard validating whether an unknown value conforms to the ThemeMode union type.
 *
 * @param value - The arbitrary value to validate.
 * @returns True if the value is 'light', 'dark', or 'system', otherwise false.
 */
export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}
