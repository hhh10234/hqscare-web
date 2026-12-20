import { describe, expect, it } from 'vitest';
import { isBranchAllowedForRole } from './notification-safe-policy.util';

describe('notification-safe-policy.util', () => {
  describe('isBranchAllowedForRole', () => {
    describe('OrchardOwner role policy', () => {
      it('allows CareTask', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'CareTask')).toBe(true);
      });

      it('allows CropSeason', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'CropSeason')).toBe(true);
      });

      it('allows ExpectedCare', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'ExpectedCare')).toBe(true);
      });

      it('allows Finding', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'Finding')).toBe(true);
      });

      it('allows InventoryItem', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'InventoryItem')).toBe(true);
      });

      it('allows SeasonProductionSummary', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'SeasonProductionSummary')).toBe(true);
      });

      it('allows InputCampaign', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'InputCampaign')).toBe(true);
      });

      it('allows SupplementaryRequest', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'SupplementaryRequest')).toBe(true);
      });

      it('forbids OutputContract for OrchardOwner', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'OutputContract')).toBe(false);
      });
    });

    describe('CooperativeRepresentative role policy', () => {
      it('forbids CareTask for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'CareTask')).toBe(false);
      });

      it('forbids CropSeason for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'CropSeason')).toBe(false);
      });

      it('forbids ExpectedCare for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'ExpectedCare')).toBe(false);
      });

      it('forbids Finding for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'Finding')).toBe(false);
      });

      it('forbids InventoryItem for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'InventoryItem')).toBe(false);
      });

      it('allows SeasonProductionSummary for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'SeasonProductionSummary')).toBe(
          true,
        );
      });

      it('allows InputCampaign for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'InputCampaign')).toBe(true);
      });

      it('allows SupplementaryRequest for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'SupplementaryRequest')).toBe(
          true,
        );
      });

      it('allows OutputContract for CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'OutputContract')).toBe(true);
      });
    });

    describe('cross-role shared access rule', () => {
      it('authorizes SeasonProductionSummary for BOTH OrchardOwner and CooperativeRepresentative', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'SeasonProductionSummary')).toBe(true);
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'SeasonProductionSummary')).toBe(
          true,
        );
      });
    });

    describe('invalid, empty, and unknown roles', () => {
      it('returns false when role is null', () => {
        expect(isBranchAllowedForRole(null, 'CareTask')).toBe(false);
        expect(isBranchAllowedForRole(null, 'OutputContract')).toBe(false);
      });

      it('returns false when role is an empty string', () => {
        expect(isBranchAllowedForRole('', 'CareTask')).toBe(false);
      });

      it('returns false when role is a whitespace string', () => {
        expect(isBranchAllowedForRole('   ', 'CareTask')).toBe(false);
      });

      it('returns false for unrecognized roles', () => {
        expect(isBranchAllowedForRole('Admin', 'CareTask')).toBe(false);
        expect(isBranchAllowedForRole('Worker', 'CareTask')).toBe(false);
        expect(isBranchAllowedForRole('Anonymous', 'SeasonProductionSummary')).toBe(false);
        expect(isBranchAllowedForRole('Manager', 'OutputContract')).toBe(false);
      });
    });

    describe('case-sensitive and unknown record types', () => {
      it('returns false when recordType differs in casing', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'caretask')).toBe(false);
        expect(isBranchAllowedForRole('OrchardOwner', 'CARE_TASK')).toBe(false);
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'outputcontract')).toBe(false);
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'OUTPUTCONTRACT')).toBe(false);
        expect(isBranchAllowedForRole('OrchardOwner', 'seasonProductionSummary')).toBe(false);
      });

      it('returns false for unknown record types', () => {
        expect(isBranchAllowedForRole('OrchardOwner', 'UnknownType')).toBe(false);
        expect(isBranchAllowedForRole('CooperativeRepresentative', 'NonExistentBranch')).toBe(
          false,
        );
        expect(isBranchAllowedForRole('OrchardOwner', '')).toBe(false);
      });
    });
  });
});
