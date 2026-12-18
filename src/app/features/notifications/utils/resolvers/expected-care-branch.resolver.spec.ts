import { describe, expect, it } from 'vitest';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import { createExpectedCareBranch } from '../testing/notification-expected-care.test-support';
import { resolveExpectedCareBranch } from './expected-care-branch.resolver';

describe('expected-care-branch.resolver', () => {
  describe('positive resolution for OrchardOwner', () => {
    it('resolves ExpectedCare branch for OrchardOwner with valid envelope and matching ID', () => {
      const branch = createExpectedCareBranch('care-100');
      const detail = createDetailEnvelope('ExpectedCare', 'care-100', 'Pending', 'Pest Spraying', {
        expectedCare: branch,
      });
      const result = resolveExpectedCareBranch(
        'Available',
        detail,
        'OrchardOwner',
        'ExpectedCare',
        'care-100',
      );

      expect(result).not.toBeNull();
      expect(result?.recordType).toBe('ExpectedCare');
      expect(result?.recordId).toBe('care-100');
      expect(result?.status).toBe('Pending');
      expect(result?.title).toBe('Pest Spraying');
      expect(result?.payload).toEqual(branch);
    });
  });

  describe('role denial integration (HTX denial for ExpectedCare)', () => {
    it('denies ExpectedCare resolution when requested by CooperativeRepresentative', () => {
      const branch = createExpectedCareBranch('care-100');
      const detail = createDetailEnvelope('ExpectedCare', 'care-100', 'Pending', 'Pest Spraying', {
        expectedCare: branch,
      });
      expect(
        resolveExpectedCareBranch(
          'Available',
          detail,
          'CooperativeRepresentative',
          'ExpectedCare',
          'care-100',
        ),
      ).toBeNull();
    });
  });

  describe('inner branch missing, null, and ID mismatch for ExpectedCare', () => {
    it('returns null when expectedCare branch payload is absent (undefined)', () => {
      const detailUndefined = createDetailEnvelope(
        'ExpectedCare',
        'care-100',
        'Pending',
        'Title',
        {},
      );
      expect(
        resolveExpectedCareBranch(
          'Available',
          detailUndefined,
          'OrchardOwner',
          'ExpectedCare',
          'care-100',
        ),
      ).toBeNull();
    });

    it('returns null when expectedCare branch payload is explicitly null', () => {
      const detailNull = createDetailEnvelope('ExpectedCare', 'care-100', 'Pending', 'Title', {
        expectedCare: null,
      });
      expect(
        resolveExpectedCareBranch(
          'Available',
          detailNull,
          'OrchardOwner',
          'ExpectedCare',
          'care-100',
        ),
      ).toBeNull();
    });

    it('returns null when ExpectedCare inner branch id does not match expectedReferenceId', () => {
      const branch = createExpectedCareBranch('care-inner-diff');
      const detail = createDetailEnvelope('ExpectedCare', 'care-100', 'Pending', 'Title', {
        expectedCare: branch,
      });
      expect(
        resolveExpectedCareBranch('Available', detail, 'OrchardOwner', 'ExpectedCare', 'care-100'),
      ).toBeNull();
    });
  });

  describe('isolated outer identity guard for ExpectedCare', () => {
    it('returns null when outer recordId differs for ExpectedCare even with matching inner id', () => {
      const branch = createExpectedCareBranch('care-100');
      const detail = createDetailEnvelope('ExpectedCare', 'care-outer-diff', 'Pending', 'Title', {
        expectedCare: branch,
      });
      expect(
        resolveExpectedCareBranch('Available', detail, 'OrchardOwner', 'ExpectedCare', 'care-100'),
      ).toBeNull();
    });
  });

  describe('null field preservation on ExpectedCare DTO', () => {
    it('preserves null stageName on ExpectedCare DTO with deep equality', () => {
      const branch = createExpectedCareBranch('care-100', { stageName: null });
      const detail = createDetailEnvelope('ExpectedCare', 'care-100', 'Pending', 'Title', {
        expectedCare: branch,
      });
      const result = resolveExpectedCareBranch(
        'Available',
        detail,
        'OrchardOwner',
        'ExpectedCare',
        'care-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'ExpectedCare') {
        expect(result.payload.stageName).toBeNull();
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
