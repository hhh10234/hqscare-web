import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { ROLE_I18N_KEYS, SystemRole } from '../constants/role-label.constants';

/**
 * Type guard verifying whether an arbitrary string matches a recognized SystemRole.
 *
 * @param {string} role - The candidate role string.
 * @returns {boolean} True if candidate is a recognized SystemRole.
 */
function isSystemRole(role: string): role is SystemRole {
  return SYSTEM_ROLES.some((r) => r === role);
}

/**
 * Splits a PascalCase or camelCase role string into words separated by spaces.
 *
 * @param {string} role - The raw role string to separate.
 * @returns {string} The formatted role string with spaces between words.
 */
export function splitRoleWords(role: string): string {
  return role.replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
}

/**
 * Resolves the centralized i18n translation key or formatted fallback display string for a given role.
 *
 * @param {string | null | undefined} role - The backend role string.
 * @returns {string} The i18n translation key or formatted space-separated role string, or empty string if absent.
 */
export function getRoleDisplayKey(role?: string | null): string {
  if (!role || typeof role !== 'string') {
    return '';
  }
  const trimmed = role.trim();
  if (!trimmed) {
    return '';
  }
  if (isSystemRole(trimmed)) {
    return ROLE_I18N_KEYS[trimmed];
  }
  return splitRoleWords(trimmed);
}
