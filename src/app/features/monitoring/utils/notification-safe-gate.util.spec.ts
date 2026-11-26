import { describe, expect, it } from 'vitest';
import { checkSafeEnvelopeGate } from './notification-safe-gate.util';
import { createDetailEnvelope } from './testing/notification-safe-envelope.test-support';
import { createCareTaskBranch } from './testing/notification-care-task.test-support';

describe('notification-safe-gate.util', () => {
  describe('checkSafeEnvelopeGate', () => {
    describe('isolated outer identity and type guards', () => {
      it('returns false when outer recordId differs from expectedReferenceId even when inner branch ID matches', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope(
          'CareTask',
          'task-outer-diff',
          'Scheduled',
          'Pruning Task',
          { careTask: branch },
        );
        const result = checkSafeEnvelopeGate(
          'Available',
          detail,
          'OrchardOwner',
          'CareTask',
          'task-100',
        );

        expect(result).toBe(false);
      });

      it('returns false when outer recordType differs from expectedReferenceType even when detail has matching CareTask', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });
        const result = checkSafeEnvelopeGate(
          'Available',
          detail,
          'OrchardOwner',
          'CropSeason',
          'task-100',
        );

        expect(result).toBe(false);
      });
    });

    describe('role policy integration', () => {
      it('returns false when CareTask is requested by CooperativeRepresentative', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });
        const result = checkSafeEnvelopeGate(
          'Available',
          detail,
          'CooperativeRepresentative',
          'CareTask',
          'task-100',
        );

        expect(result).toBe(false);
      });

      it('returns false when role is unrecognized or invalid', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(checkSafeEnvelopeGate('Available', detail, 'Admin', 'CareTask', 'task-100')).toBe(
          false,
        );
        expect(checkSafeEnvelopeGate('Available', detail, null, 'CareTask', 'task-100')).toBe(
          false,
        );
        expect(checkSafeEnvelopeGate('Available', detail, undefined, 'CareTask', 'task-100')).toBe(
          false,
        );
        expect(checkSafeEnvelopeGate('Available', detail, '', 'CareTask', 'task-100')).toBe(false);
      });

      it('returns true when envelope, identity, and role are all valid', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });
        const result = checkSafeEnvelopeGate(
          'Available',
          detail,
          'OrchardOwner',
          'CareTask',
          'task-100',
        );

        expect(result).toBe(true);
      });
    });

    describe('strict availability gate', () => {
      it('returns false when targetAvailability is not exact "Available"', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(checkSafeEnvelopeGate(null, detail, 'OrchardOwner', 'CareTask', 'task-100')).toBe(
          false,
        );
        expect(
          checkSafeEnvelopeGate(undefined, detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(checkSafeEnvelopeGate('', detail, 'OrchardOwner', 'CareTask', 'task-100')).toBe(
          false,
        );
        expect(
          checkSafeEnvelopeGate('Unavailable', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(
          checkSafeEnvelopeGate('NotFound', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(
          checkSafeEnvelopeGate('available', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(
          checkSafeEnvelopeGate('DELETED', detail, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
      });
    });

    describe('input boundaries and whitespace handling', () => {
      it('returns false when input parameters are missing, null, or whitespace', () => {
        const branch = createCareTaskBranch('task-100');
        const detail = createDetailEnvelope('CareTask', 'task-100', 'Scheduled', 'Pruning Task', {
          careTask: branch,
        });

        expect(
          checkSafeEnvelopeGate('Available', null, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(
          checkSafeEnvelopeGate('Available', undefined, 'OrchardOwner', 'CareTask', 'task-100'),
        ).toBe(false);
        expect(checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', null, 'task-100')).toBe(
          false,
        );
        expect(
          checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', undefined, 'task-100'),
        ).toBe(false);
        expect(checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', '', 'task-100')).toBe(
          false,
        );
        expect(checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', 'CareTask', null)).toBe(
          false,
        );
        expect(
          checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', 'CareTask', undefined),
        ).toBe(false);
        expect(checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', 'CareTask', '')).toBe(
          false,
        );
        expect(checkSafeEnvelopeGate('Available', detail, 'OrchardOwner', 'CareTask', '   ')).toBe(
          false,
        );
      });
    });
  });
});
