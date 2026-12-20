import { describe, expect, it } from 'vitest';
import type { SafeSupplementaryRequestDetailResponse as SafeSupplementaryRequestDetailDto } from '@api/models';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createSupplementaryRequestBranch } from '../testing/notification-supplementary-request.test-support';
import { resolveSupplementaryRequestBranch } from './supplementary-request-branch.resolver';

describe('supplementary-request-branch.resolver', () => {
  it('resolves valid SupplementaryRequest branch for OrchardOwner with exact full payload preservation', () => {
    const branch = createSupplementaryRequestBranch('supp-req-owner-01');
    const expectedSnapshot: SafeSupplementaryRequestDetailDto = {
      additionalQuantity: 500,
      id: 'supp-req-owner-01',
      memberOrchardId: 'orchard-member-01',
      reason: 'Supplementary fertilizer for rainy season care',
      requestCode: 'REQ-SUPP-2026-001',
      status: 'PendingApproval',
    };
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-owner-01',
      'Submitted',
      'Supplementary Request #001',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SupplementaryRequest',
      'supp-req-owner-01',
    );

    if (result?.recordType === 'SupplementaryRequest') {
      expect(result.recordId).toBe('supp-req-owner-01');
      expect(result.recordType).toBe('SupplementaryRequest');
      expect(result.status).toBe('Submitted');
      expect(result.title).toBe('Supplementary Request #001');
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.id).not.toBe(result.payload.memberOrchardId);
      expect(result.payload.id).toBe('supp-req-owner-01');
      expect(result.payload.memberOrchardId).toBe('orchard-member-01');
      expect(result.payload.additionalQuantity).toBe(500);
      expect(result.payload.reason).toBe('Supplementary fertilizer for rainy season care');
      expect(result.payload.requestCode).toBe('REQ-SUPP-2026-001');
      expect(result.payload.status).toBe('PendingApproval');
    } else {
      throw new Error('Expected result to be SupplementaryRequest variant');
    }
  });

  it('resolves valid SupplementaryRequest branch for CooperativeRepresentative with distinct fields', () => {
    const branch = createSupplementaryRequestBranch('supp-req-coop-99', {
      additionalQuantity: 1200,
      memberOrchardId: 'orchard-member-coop-99',
      reason: 'Emergency pesticide allocation',
      requestCode: 'REQ-COOP-EMERG-99',
      status: 'Approved',
    });
    const expectedSnapshot: SafeSupplementaryRequestDetailDto = {
      additionalQuantity: 1200,
      id: 'supp-req-coop-99',
      memberOrchardId: 'orchard-member-coop-99',
      reason: 'Emergency pesticide allocation',
      requestCode: 'REQ-COOP-EMERG-99',
      status: 'Approved',
    };
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-coop-99',
      'UnderReview',
      'Cooperative Emergency Supplementary Request',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'CooperativeRepresentative',
      'SupplementaryRequest',
      'supp-req-coop-99',
    );

    if (result?.recordType === 'SupplementaryRequest') {
      expect(result.recordId).toBe('supp-req-coop-99');
      expect(result.recordType).toBe('SupplementaryRequest');
      expect(result.status).toBe('UnderReview');
      expect(result.title).toBe('Cooperative Emergency Supplementary Request');
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.id).not.toBe(result.payload.memberOrchardId);
      expect(result.payload.id).toBe('supp-req-coop-99');
      expect(result.payload.memberOrchardId).toBe('orchard-member-coop-99');
      expect(result.payload.additionalQuantity).toBe(1200);
      expect(result.payload.reason).toBe('Emergency pesticide allocation');
      expect(result.payload.requestCode).toBe('REQ-COOP-EMERG-99');
      expect(result.payload.status).toBe('Approved');
    } else {
      throw new Error('Expected result to be SupplementaryRequest variant');
    }
  });

  it('preserves zero additionalQuantity boundary without falsy conversion', () => {
    const branch = createSupplementaryRequestBranch('supp-req-zero-qty', {
      additionalQuantity: 0,
      memberOrchardId: 'orchard-member-zero',
      reason: 'Zero quantity adjustment record',
      requestCode: 'REQ-SUPP-ZERO-01',
      status: 'Draft',
    });
    const expectedSnapshot: SafeSupplementaryRequestDetailDto = {
      additionalQuantity: 0,
      id: 'supp-req-zero-qty',
      memberOrchardId: 'orchard-member-zero',
      reason: 'Zero quantity adjustment record',
      requestCode: 'REQ-SUPP-ZERO-01',
      status: 'Draft',
    };
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-zero-qty',
      'Pending',
      'Zero Quantity Supplementary Request',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SupplementaryRequest',
      'supp-req-zero-qty',
    );

    if (result?.recordType === 'SupplementaryRequest') {
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.additionalQuantity).toBe(0);
      expect(result.payload.id).toBe('supp-req-zero-qty');
      expect(result.payload.memberOrchardId).toBe('orchard-member-zero');
      expect(result.payload.reason).toBe('Zero quantity adjustment record');
      expect(result.payload.requestCode).toBe('REQ-SUPP-ZERO-01');
      expect(result.payload.status).toBe('Draft');
    } else {
      throw new Error('Expected result to be SupplementaryRequest variant');
    }
  });

  it('preserves explicit null reason without empty string conversion', () => {
    const branch = createSupplementaryRequestBranch('supp-req-null-reason', {
      additionalQuantity: 250,
      memberOrchardId: 'orchard-member-null-reason',
      reason: null,
      requestCode: 'REQ-SUPP-NULL-02',
      status: 'Processed',
    });
    const expectedSnapshot: SafeSupplementaryRequestDetailDto = {
      additionalQuantity: 250,
      id: 'supp-req-null-reason',
      memberOrchardId: 'orchard-member-null-reason',
      reason: null,
      requestCode: 'REQ-SUPP-NULL-02',
      status: 'Processed',
    };
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-null-reason',
      'Completed',
      'Null Reason Supplementary Request',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'CooperativeRepresentative',
      'SupplementaryRequest',
      'supp-req-null-reason',
    );

    if (result?.recordType === 'SupplementaryRequest') {
      expect(result.payload).toBe(branch);
      expect(result.payload).toEqual(expectedSnapshot);
      expect(branch).toEqual(expectedSnapshot);
      expect(result.payload.reason).toBeNull();
      expect(result.payload.additionalQuantity).toBe(250);
      expect(result.payload.id).toBe('supp-req-null-reason');
      expect(result.payload.memberOrchardId).toBe('orchard-member-null-reason');
      expect(result.payload.requestCode).toBe('REQ-SUPP-NULL-02');
      expect(result.payload.status).toBe('Processed');
    } else {
      throw new Error('Expected result to be SupplementaryRequest variant');
    }
  });

  it('fails closed (returns null) for unauthorized SystemAdmin role', () => {
    const branch = createSupplementaryRequestBranch('supp-req-admin-denied');
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-admin-denied',
      'Submitted',
      'Supplementary Request Title',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'SystemAdmin',
      'SupplementaryRequest',
      'supp-req-admin-denied',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when supplementaryRequest branch is missing', () => {
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-missing',
      'Submitted',
      'Supplementary Request Title',
    );
    detail.supplementaryRequest = undefined;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SupplementaryRequest',
      'supp-req-missing',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when supplementaryRequest branch is explicitly null', () => {
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-null-branch',
      'Submitted',
      'Supplementary Request Title',
    );
    detail.supplementaryRequest = null;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'CooperativeRepresentative',
      'SupplementaryRequest',
      'supp-req-null-branch',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when branch id does not match expectedReferenceId', () => {
    const branch = createSupplementaryRequestBranch('supp-req-inner-mismatch');
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-outer-id',
      'Submitted',
      'Supplementary Request Title',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'OrchardOwner',
      'SupplementaryRequest',
      'supp-req-outer-id',
    );

    expect(result).toBeNull();
  });

  it('fails closed (returns null) when envelope recordId does not match expectedReferenceId', () => {
    const branch = createSupplementaryRequestBranch('supp-req-expected-id');
    const detail = createDetailEnvelope(
      'SupplementaryRequest',
      'supp-req-outer-mismatch',
      'Submitted',
      'Supplementary Request Title',
    );
    detail.supplementaryRequest = branch;

    const result = resolveSupplementaryRequestBranch(
      'Available',
      detail,
      'CooperativeRepresentative',
      'SupplementaryRequest',
      'supp-req-expected-id',
    );

    expect(result).toBeNull();
  });
});
