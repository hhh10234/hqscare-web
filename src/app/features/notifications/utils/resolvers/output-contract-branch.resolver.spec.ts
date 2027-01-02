import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createOutputContractBranch } from '../testing/notification-output-contract.test-support';
import { resolveOutputContractBranch } from './output-contract-branch.resolver';

describe('output-contract-branch.resolver', () => {
  describe('positive resolution with privacy projection B2', () => {
    it('resolves an allowlisted contract projection with item-specific quantities and units', () => {
      const branch = {
        ...createOutputContractBranch('contract-100'),
        privateBuyerNote: 'private-note-sentinel',
      };
      const branchSnapshot = { ...branch };
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: branch },
      );

      const result = resolveOutputContractBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'OutputContract',
        'contract-100',
      );

      expect(result).not.toBeNull();
      expect(result?.recordId).toBe('contract-100');
      expect(result?.status).toBe('Active');
      expect(result?.title).toBe('Contract Title');

      if (result?.recordType === 'OutputContract') {
        expect(result.payload.contractCode).toBe('HQS-2026-CONT-01');
        expect(result.payload.deliveryDeadline).toBe('2026-06-30T00:00:00Z');
        expect(result.payload.id).toBe('contract-100');
        expect(result.payload.status).toBe('Active');
        expect('totalQuantity' in result.payload).toBe(false);
        expect('acceptedQuantity' in result.payload).toBe(false);
        expect(Object.keys(result.payload).sort()).toEqual(
          ['contractCode', 'deliveryDeadline', 'id', 'progress', 'status'].sort(),
        );
        expect(result.payload).not.toBe(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }

      expect(branch).toEqual(branchSnapshot);
      expect(Object.keys(branch).sort()).toEqual(
        ['contractCode', 'deliveryDeadline', 'id', 'privateBuyerNote', 'progress', 'status'].sort(),
      );
      expect(result?.payload.progress).toBe(branch.progress);
      expect(result?.payload.progress.fulfilledItemsCount).toBe(1);
      expect(result?.payload.progress.totalItemsCount).toBe(2);
      expect(
        result?.payload.progress.items.map((item) => [
          item.unitName,
          item.acceptedQuantity,
          item.shortfallQuantity,
        ]),
      ).toEqual([
        ['kg', 4500, 5500],
        ['thùng', 30, 0],
      ]);
      expect(result?.payload).not.toHaveProperty('privateBuyerNote');
    });
  });

  describe('role policy enforcement', () => {
    it('denies OrchardOwner (returns null) despite valid available target', () => {
      const branch = createOutputContractBranch('contract-100');
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: branch },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'OrchardOwner',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });

    it('denies unauthorized role (returns null)', () => {
      const branch = createOutputContractBranch('contract-100');
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: branch },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'SystemAdmin',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });
  });

  describe('branch property validation', () => {
    it('returns null when outputContract branch property is missing (undefined)', () => {
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: undefined },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });

    it('returns null when outputContract branch property is explicit null', () => {
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: null },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });
  });

  describe('identity matching validation', () => {
    it('returns null on isolated inner ID mismatch (outer ID matches)', () => {
      const branch = createOutputContractBranch('mismatched-inner-id');
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-100',
        'Active',
        'Contract Title',
        { outputContract: branch },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });

    it('returns null on isolated outer ID mismatch (inner ID matches)', () => {
      const branch = createOutputContractBranch('contract-100');
      const detail = createDetailEnvelope(
        'OutputContract',
        'mismatched-outer-id',
        'Active',
        'Contract Title',
        { outputContract: branch },
      );

      expect(
        resolveOutputContractBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'OutputContract',
          'contract-100',
        ),
      ).toBeNull();
    });
  });

  describe('distinct source strings and contract status preservation', () => {
    it('preserves distinct source strings, item progress and contract status independently of the envelope', () => {
      const branch = createOutputContractBranch('contract-spec-99', {
        contractCode: 'HQS-2026-OUTPUT-SPEC-99',
        deliveryDeadline: '2026-12-31T23:59:59Z',
        status: 'Completed',
      });
      const detail = createDetailEnvelope(
        'OutputContract',
        'contract-spec-99',
        'Active',
        'Envelope Title',
        { outputContract: branch },
      );

      const result = resolveOutputContractBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'OutputContract',
        'contract-spec-99',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'OutputContract') {
        expect(result.payload.status).toBe('Completed');
        expect(result.payload.contractCode).toBe('HQS-2026-OUTPUT-SPEC-99');
        expect(result.payload.deliveryDeadline).toBe('2026-12-31T23:59:59Z');
        expect('totalQuantity' in result.payload).toBe(false);
        expect('acceptedQuantity' in result.payload).toBe(false);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
