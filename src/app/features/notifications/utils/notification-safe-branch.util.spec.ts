import { describe, expect, it } from 'vitest';
import type { SafeRecordDetailResponse as SafeRecordDetailDto } from '@api/models';
import type {
  ResolvedSafeBranch,
  SafeOutputContractProjection,
} from '../models/notification-safe-branch.model';
import { resolveSafeRecordBranch } from './notification-safe-branch.util';
import { createDetailEnvelope } from './testing/notification-safe-envelope.test-support';
import { createCareTaskBranch } from './testing/notification-care-task.test-support';
import { createCropSeasonBranch } from './testing/notification-crop-season.test-support';
import { createExpectedCareBranch } from './testing/notification-expected-care.test-support';
import { createFindingBranch } from './testing/notification-finding.test-support';
import { createInputCampaignBranch } from './testing/notification-input-campaign.test-support';
import { createInventoryItemBranch } from './testing/notification-inventory-item.test-support';
import { createOutputContractBranch } from './testing/notification-output-contract.test-support';
import { createSeasonProductionSummaryBranch } from './testing/notification-season-production-summary.test-support';
import { createSupplementaryRequestBranch } from './testing/notification-supplementary-request.test-support';

describe('notification-safe-branch.util (Facade Dispatch)', () => {
  describe('derived type compilation and discrimination guarantees', () => {
    it('permits instantiating a SafeOutputContractProjection structure', () => {
      const projection: SafeOutputContractProjection = {
        contractCode: 'CTR-2026-001',
        deliveryDeadline: '2026-12-31T00:00:00Z',
        id: 'contract-1',
        status: 'Active',
        progress: createOutputContractBranch('contract-1').progress,
      };
      expect(projection.contractCode).toBe('CTR-2026-001');
      expect(projection.id).toBe('contract-1');
    });

    it('permits type narrowing across ResolvedSafeBranch variants', () => {
      const sampleBranch: ResolvedSafeBranch = {
        payload: {
          contractCode: 'CTR-002',
          deliveryDeadline: '2026-11-30T00:00:00Z',
          id: 'contract-2',
          status: 'Pending',
          progress: createOutputContractBranch('contract-2').progress,
        },
        recordId: 'contract-2',
        recordType: 'OutputContract',
        status: 'Pending',
        title: 'Contract Update',
      };

      if (sampleBranch.recordType === 'OutputContract') {
        expect(sampleBranch.payload.contractCode).toBe('CTR-002');
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });

  describe('facade dispatch across all 9 branches', () => {
    const branchFactories: Record<string, (id: string) => Partial<SafeRecordDetailDto>> = {
      CareTask: (id) => ({ careTask: createCareTaskBranch(id) }),
      CropSeason: (id) => ({ cropSeason: createCropSeasonBranch(id) }),
      ExpectedCare: (id) => ({ expectedCare: createExpectedCareBranch(id) }),
      Finding: (id) => ({ finding: createFindingBranch(id) }),
      InputCampaign: (id) => ({ inputCampaign: createInputCampaignBranch(id) }),
      InventoryItem: (id) => ({ inventoryItem: createInventoryItemBranch(id) }),
      OutputContract: (id) => ({ outputContract: createOutputContractBranch(id) }),
      SeasonProductionSummary: (id) => ({
        seasonProductionSummary: createSeasonProductionSummaryBranch(id),
      }),
      SupplementaryRequest: (id) => ({
        supplementaryRequest: createSupplementaryRequestBranch(id),
      }),
    };
    it.each([
      ['CareTask', 'task-1', 'Task 1', 'OrchardOwner'],
      ['CropSeason', 'season-1', 'Season 1', 'OrchardOwner'],
      ['ExpectedCare', 'care-1', 'Care 1', 'OrchardOwner'],
      ['Finding', 'find-1', 'Finding 1', 'OrchardOwner'],
      ['InputCampaign', 'camp-1', 'Campaign 1', 'OrchardOwner'],
      ['InventoryItem', 'item-1', 'Item 1', 'OrchardOwner'],
      ['OutputContract', 'contract-1', 'Contract 1', 'CooperativeRepresentative'],
      ['SeasonProductionSummary', 'sps-1', 'Summary 1', 'OrchardOwner'],
      ['SupplementaryRequest', 'supp-1', 'Request 1', 'OrchardOwner'],
    ])('dispatches %s correctly', (recordType, recordId, title, role) => {
      const createBranch = branchFactories[recordType];
      if (!createBranch) throw new Error('Missing branch factory in dispatch test');
      const detail = createDetailEnvelope(
        recordType,
        recordId,
        'Active',
        title,
        createBranch(recordId),
      );
      const result = resolveSafeRecordBranch('Available', detail, role, recordType, recordId);
      expect(result).not.toBeNull();
      expect(result?.recordType).toBe(recordType);
    });

    describe('isolated outer identity and type guards', () => {
      it('returns null when outer recordId differs from expectedReferenceId even when inner branch ID matches', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope(
          'CareTask',
          'task-outer-diff',
          'Scheduled',
          'Pruning Task',
          { careTask: branch },
        );
        const result = resolveSafeRecordBranch(
          'Available',
          detail,
          'OrchardOwner',
          'CareTask',
          'task-100',
        );

        expect(result).toBeNull();
      });

      it('returns null when outer recordType differs from expectedReferenceType even when detail has matching CareTask', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });
        const result = resolveSafeRecordBranch(
          'Available',
          detail,
          'OrchardOwner',
          'CropSeason',
          'task-100',
        );

        expect(result).toBeNull();
      });
    });

    describe('role policy integration', () => {
      it('returns null when CareTask is requested by CooperativeRepresentative', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });
        const result = resolveSafeRecordBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'CareTask',
          'task-100',
        );

        expect(result).toBeNull();
      });

      it('returns null when role is unrecognized or invalid', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(
          resolveSafeRecordBranch('Available', detail, 'Admin', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, null, 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, undefined, 'CareTask', 'task-100'),
        ).toBeNull();
        expect(resolveSafeRecordBranch('Available', detail, '', 'CareTask', 'task-100')).toBeNull();
      });
    });

    describe('strict availability gate', () => {
      it('returns null when targetAvailability is not exact "Available"', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(
          resolveSafeRecordBranch(null, detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch(undefined, detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Unavailable', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('NotFound', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('available', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('DELETED', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
      });
    });

    describe('input boundaries and whitespace handling', () => {
      it('returns null when input parameters are missing, null, or whitespace', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(
          resolveSafeRecordBranch('Available', null, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', undefined, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', null, 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', undefined, 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', '', 'task-100'),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', 'CareTask', null),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', 'CareTask', undefined),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', 'CareTask', ''),
        ).toBeNull();
        expect(
          resolveSafeRecordBranch('Available', detail, 'OrchardOwner', 'CareTask', '   '),
        ).toBeNull();
      });
    });

    it('returns null when detail recordType is not recognized in switch', () => {
      const detail = createDetailEnvelope('UnknownType', 'id-1', 'Active', 'Unknown', {});
      const result = resolveSafeRecordBranch(
        'Available',
        detail,
        'OrchardOwner',
        'UnknownType',
        'id-1',
      );
      expect(result).toBeNull();
    });
  });
});
