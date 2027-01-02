import { describe, expect, it } from 'vitest';
import type { SafeRecordDetailResponse } from '@api/models';
import { resolveSafeRecordBranch } from '../notification-safe-branch.util';

/** Creates the server-authorized read projection without inventing display names.
 * @param deletedAt - Withdrawal timestamp or null for an active commitment.
 * @returns Generated safe envelope.
 */
function commitmentDetail(deletedAt: string | null = null): SafeRecordDetailResponse {
  return {
    recordId: 'commitment-1',
    recordType: 'OutputCommitment',
    title: 'Output commitment',
    status: deletedAt ? 'Withdrawn' : 'Active',
    outputCommitment: {
      id: 'commitment-1',
      memberOrchardId: 'orchard-1',
      supplyRequestItemId: 'request-item-1',
      contractItemId: 'contract-item-1',
      unitId: 'unit-1',
      committedQuantity: 12,
      commitmentDate: '2026-12-20',
      deletedAt,
    },
  };
}

describe('OutputCommitment safe dispatch', () => {
  it.each([null, '2026-12-22T08:00:00Z'])(
    'preserves active or withdrawn history without mutation metadata: %s',
    (deletedAt) => {
      const detail = commitmentDetail(deletedAt);
      const result = resolveSafeRecordBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'OutputCommitment',
        'commitment-1',
      );
      expect(result?.recordType).toBe('OutputCommitment');
      expect(result?.status).toBe(deletedAt ? 'Withdrawn' : 'Active');
      if (result?.recordType !== 'OutputCommitment') throw new Error('Missing commitment branch');
      expect(result.payload).toEqual(detail.outputCommitment);
      expect(result.payload.deletedAt).toBe(deletedAt);
      expect(result).not.toHaveProperty('route');
      expect(result).not.toHaveProperty('canEdit');
    },
  );

  it.each(['OrchardOwner', 'SystemAdmin', null])(
    'denies role %s before reading a commitment payload',
    (role) => {
      const accessed: string[] = [];
      const detail = new Proxy(commitmentDetail(), {
        get(target, property, receiver) {
          if (property === 'outputCommitment') accessed.push(property);
          return Reflect.get(target, property, receiver);
        },
      });
      expect(
        resolveSafeRecordBranch('Available', detail, role, 'OutputCommitment', 'commitment-1'),
      ).toBeNull();
      expect(accessed).toEqual([]);
    },
  );

  it.each(['Unavailable', 'UnsupportedType', null, 'FutureAvailability'])(
    'does not resolve unavailable or unsupported targets: %s',
    (availability) => {
      expect(
        resolveSafeRecordBranch(
          availability,
          commitmentDetail(),
          'CooperativeRepresentative',
          'OutputCommitment',
          'commitment-1',
        ),
      ).toBeNull();
    },
  );

  it('requires matching reference, outer identity, type and inner payload identity', () => {
    const detail = commitmentDetail();
    const variants: SafeRecordDetailResponse[] = [
      { ...detail, recordId: 'other' },
      { ...detail, recordType: 'OutputContract' },
      { ...detail, outputCommitment: null },
      {
        ...detail,
        outputCommitment: detail.outputCommitment
          ? { ...detail.outputCommitment, id: 'other' }
          : null,
      },
    ];
    for (const candidate of variants) {
      expect(
        resolveSafeRecordBranch(
          'Available',
          candidate,
          'CooperativeRepresentative',
          'OutputCommitment',
          'commitment-1',
        ),
      ).toBeNull();
    }
    expect(
      resolveSafeRecordBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'OutputContract',
        'commitment-1',
      ),
    ).toBeNull();
    expect(
      resolveSafeRecordBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'OutputCommitment',
        'other',
      ),
    ).toBeNull();
  });
});
