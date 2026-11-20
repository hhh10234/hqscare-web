import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createCareTaskBranch } from '../testing/notification-care-task.test-support';
import { resolveCareTaskBranch } from './care-task-branch.resolver';

describe('care-task-branch.resolver', () => {
  describe('positive CareTask resolution for OrchardOwner', () => {
    it('successfully resolves a valid CareTask branch for OrchardOwner', () => {
      const branch = createCareTaskBranch('task-100');
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      const result = resolveCareTaskBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CareTask',
        'task-100',
      );

      expect(result).not.toBeNull();
      expect(result?.recordType).toBe('CareTask');
      expect(result?.recordId).toBe('task-100');
      expect(result?.status).toBe('Scheduled');
      expect(result?.title).toBe('Pruning Task');
      expect(result?.payload).toEqual(branch);
    });
  });

  describe('role and type guards', () => {
    it('returns null when CareTask is requested by CooperativeRepresentative', () => {
      const branch = createCareTaskBranch('task-100');
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      const result = resolveCareTaskBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'CareTask',
        'task-100',
      );

      expect(result).toBeNull();
    });

    it('returns null when detail recordType is not CareTask', () => {
      const branch = createCareTaskBranch('task-100');
      const detail = createDetailEnvelope('CropSeason', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      const result = resolveCareTaskBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CropSeason',
        'task-100',
      );

      expect(result).toBeNull();
    });
  });

  describe('inner branch missing, null, and ID mismatch', () => {
    it('returns null when careTask property is null', () => {
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: null,
      });
      expect(
        resolveCareTaskBranch('Available', detail, 'OrchardOwner', 'CareTask', 'task-100'),
      ).toBeNull();
    });

    it('returns null when careTask property is undefined / absent', () => {
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {});
      expect(
        resolveCareTaskBranch('Available', detail, 'OrchardOwner', 'CareTask', 'task-100'),
      ).toBeNull();
    });

    it('returns null when inner branch id does not match expectedReferenceId', () => {
      const branch = createCareTaskBranch('task-inner-mismatch');
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      expect(
        resolveCareTaskBranch('Available', detail, 'OrchardOwner', 'CareTask', 'task-100'),
      ).toBeNull();
    });
  });

  describe('zero and null preservation on generated DTO fields', () => {
    it('preserves numeric zero and null fields on SafeCareTaskDetailDto payload', () => {
      const branch = createCareTaskBranch('task-100', {
        materialsCount: 0,
        totalLaborCost: 0,
        priority: null,
      });
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      const result = resolveCareTaskBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CareTask',
        'task-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'CareTask') {
        expect(result.payload.materialsCount).toBe(0);
        expect(result.payload.totalLaborCost).toBe(0);
        expect(result.payload.priority).toBeNull();
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });

    it('preserves null totalLaborCost field on SafeCareTaskDetailDto payload', () => {
      const branch = createCareTaskBranch('task-100', {
        totalLaborCost: null,
      });
      const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
        careTask: branch,
      });
      const result = resolveCareTaskBranch(
        'Available',
        detail,
        'OrchardOwner',
        'CareTask',
        'task-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'CareTask') {
        expect(result.payload.totalLaborCost).toBeNull();
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
