import { SYSTEM_ROLES } from '../constants/roles.constants';

/**
 * Union type representing all authorized system roles.
 */
export type SystemRole = (typeof SYSTEM_ROLES)[number];
