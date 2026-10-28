import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '../constants/roles.constants';
import { hasRole } from './role.util';

describe('role.util', () => {
  it('should define SYSTEM_ROLES with CooperativeRepresentative and OrchardOwner', () => {
    expect(SYSTEM_ROLES).toContain('CooperativeRepresentative');
    expect(SYSTEM_ROLES).toContain('OrchardOwner');
    expect(SYSTEM_ROLES).toHaveLength(2);
  });

  describe('hasRole', () => {
    it('should return true when allowedRoles is undefined or empty', () => {
      expect(hasRole('CooperativeRepresentative', undefined)).toBe(true);
      expect(hasRole('OrchardOwner', [])).toBe(true);
      expect(hasRole(null, undefined)).toBe(true);
      expect(hasRole(undefined, [])).toBe(true);
    });

    it('should return false when userRole is null, undefined, or empty string and allowedRoles is specified', () => {
      expect(hasRole(null, ['CooperativeRepresentative'])).toBe(false);
      expect(hasRole(undefined, ['OrchardOwner'])).toBe(false);
      expect(hasRole('', ['CooperativeRepresentative', 'OrchardOwner'])).toBe(false);
    });

    it('should return true when userRole matches one of allowedRoles', () => {
      expect(hasRole('CooperativeRepresentative', ['CooperativeRepresentative'])).toBe(true);
      expect(hasRole('OrchardOwner', ['CooperativeRepresentative', 'OrchardOwner'])).toBe(true);
    });

    it('should return false when userRole does not match allowedRoles', () => {
      expect(hasRole('OrchardOwner', ['CooperativeRepresentative'])).toBe(false);
      expect(hasRole('CooperativeRepresentative', ['OrchardOwner'])).toBe(false);
    });

    it('should safely handle unknown, strange, or malformed roles from backend without throwing', () => {
      expect(hasRole('UnknownRole', ['CooperativeRepresentative'])).toBe(false);
      expect(hasRole('Manager', ['CooperativeRepresentative', 'OrchardOwner'])).toBe(false);
      expect(hasRole('cooperativerepresentative', ['CooperativeRepresentative'])).toBe(false); // Case-sensitive check
      expect(hasRole('   ', ['CooperativeRepresentative'])).toBe(false);
    });
  });
});
