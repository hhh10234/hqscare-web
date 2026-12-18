import { describe, expect, it } from 'vitest';
import { getRoleDisplayKey, splitRoleWords } from './role-label.util';

describe('role-label.util', () => {
  describe('splitRoleWords', () => {
    it('should split PascalCase and camelCase words with spaces', () => {
      expect(splitRoleWords('WarehouseSupervisor')).toBe('Warehouse Supervisor');
      expect(splitRoleWords('orchardWorker')).toBe('orchard Worker');
      expect(splitRoleWords('Admin')).toBe('Admin');
    });

    it('should handle single words and empty strings', () => {
      expect(splitRoleWords('User')).toBe('User');
      expect(splitRoleWords('')).toBe('');
    });
  });

  describe('getRoleDisplayKey', () => {
    it('should map CooperativeRepresentative to centralized i18n key', () => {
      expect(getRoleDisplayKey('CooperativeRepresentative')).toBe('Cooperative Representative');
    });

    it('should map OrchardOwner to centralized i18n key', () => {
      expect(getRoleDisplayKey('OrchardOwner')).toBe('Orchard Owner');
    });

    it('should split words for unknown PascalCase roles', () => {
      expect(getRoleDisplayKey('FieldAuditor')).toBe('Field Auditor');
      expect(getRoleDisplayKey('SeniorManager')).toBe('Senior Manager');
    });

    it('should return empty string for null, undefined, empty, or whitespace-only inputs', () => {
      expect(getRoleDisplayKey(null)).toBe('');
      expect(getRoleDisplayKey(undefined)).toBe('');
      expect(getRoleDisplayKey('')).toBe('');
      expect(getRoleDisplayKey('   ')).toBe('');
    });
  });
});
