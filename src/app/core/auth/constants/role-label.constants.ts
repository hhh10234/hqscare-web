import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';

/**
 * Type representing recognized wire system roles.
 */
export type SystemRole = (typeof SYSTEM_ROLES)[number];

/**
 * Centralized mapping dictionary between backend system roles and their English i18n translation keys.
 */
export const ROLE_I18N_KEYS: Record<SystemRole, string> = {
  CooperativeRepresentative: 'Cooperative Representative',
  OrchardOwner: 'Orchard Owner',
} as const;
