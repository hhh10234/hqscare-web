import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createFindingBranch } from '../testing/notification-finding.test-support';
import { resolveFindingBranch } from './finding-branch.resolver';

describe('finding-branch.resolver', () => {
  it('resolves valid Finding branch for OrchardOwner with exact payload and identity', () => {
    const branch = createFindingBranch('find-100');
    const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Finding Title', {
      finding: branch,
    });
    const result = resolveFindingBranch('Available', detail, 'OrchardOwner', 'Finding', 'find-100');

    expect(result).not.toBeNull();
    if (result?.recordType === 'Finding') {
      expect(result.recordType).toBe('Finding');
      expect(result.recordId).toBe('find-100');
      expect(result.status).toBe('Active');
      expect(result.title).toBe('Finding Title');
      expect(result.payload).toEqual(branch);
    } else {
      throw new Error('Unexpected branch variant in test assertion');
    }
  });

  it('denies valid Finding branch for CooperativeRepresentative (fail closed)', () => {
    const branch = createFindingBranch('find-100');
    const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Finding Title', {
      finding: branch,
    });
    expect(
      resolveFindingBranch('Available', detail, 'CooperativeRepresentative', 'Finding', 'find-100'),
    ).toBeNull();
  });

  it('returns null when finding branch is absent from detail envelope', () => {
    const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Finding Title', {
      finding: undefined,
    });
    expect(
      resolveFindingBranch('Available', detail, 'OrchardOwner', 'Finding', 'find-100'),
    ).toBeNull();
  });

  it('returns null when finding branch is explicitly null on detail envelope', () => {
    const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Finding Title', {
      finding: null,
    });
    expect(
      resolveFindingBranch('Available', detail, 'OrchardOwner', 'Finding', 'find-100'),
    ).toBeNull();
  });

  it('returns null when finding inner ID mismatches expectedReferenceId', () => {
    const branch = createFindingBranch('find-different');
    const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Finding Title', {
      finding: branch,
    });
    expect(
      resolveFindingBranch('Available', detail, 'OrchardOwner', 'Finding', 'find-100'),
    ).toBeNull();
  });

  it('returns null when finding outer recordId mismatches expectedReferenceId', () => {
    const branch = createFindingBranch('find-100');
    const detail = createDetailEnvelope('Finding', 'find-other', 'Active', 'Finding Title', {
      finding: branch,
    });
    expect(
      resolveFindingBranch('Available', detail, 'OrchardOwner', 'Finding', 'find-100'),
    ).toBeNull();
  });

  describe('null field preservation on Finding DTO', () => {
    it('preserves null affectedScope and null notes on Finding DTO with deep equality', () => {
      const branch = createFindingBranch('find-100', {
        affectedScope: null,
        notes: null,
      });
      const detail = createDetailEnvelope('Finding', 'find-100', 'Active', 'Title', {
        finding: branch,
      });
      const result = resolveFindingBranch(
        'Available',
        detail,
        'OrchardOwner',
        'Finding',
        'find-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'Finding') {
        expect(result.payload.affectedScope).toBeNull();
        expect(result.payload.notes).toBeNull();
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
