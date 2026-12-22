import { describe, expect, it } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationOpenTarget } from '../models/notification-open.model';
import type { ResolvedSafeBranch } from '../models/notification-safe-branch.model';
import { createCareTaskBranch } from '../utils/testing/notification-care-task.test-support';
import {
  createEnvelopeErrorOpenSnapshot,
  createIdleOpenSnapshot,
  createSuccessOpenSnapshot,
  isEnvelopeValid,
  isOpenNotificationResultDto,
  type OpenSnapshot,
  projectOpenSafeBranch,
} from './notification-open-settle.util';

describe('notification-open-settle.util', () => {
  describe('isOpenNotificationResultDto', () => {
    it('returns true for structurally valid result dto', () => {
      expect(isOpenNotificationResultDto({ id: 'notif-1', isRead: true })).toBe(true);
      expect(isOpenNotificationResultDto({ id: 'notif-2', isRead: false, otherProp: 123 })).toBe(
        true,
      );
    });

    it('returns false for null or undefined or primitives', () => {
      expect(isOpenNotificationResultDto(null)).toBe(false);
      expect(isOpenNotificationResultDto(undefined)).toBe(false);
      expect(isOpenNotificationResultDto('string')).toBe(false);
      expect(isOpenNotificationResultDto(123)).toBe(false);
      expect(isOpenNotificationResultDto(true)).toBe(false);
    });

    it('returns false when id is missing or not a string', () => {
      expect(isOpenNotificationResultDto({ isRead: true })).toBe(false);
      expect(isOpenNotificationResultDto({ id: 123, isRead: true })).toBe(false);
      expect(isOpenNotificationResultDto({ id: null, isRead: true })).toBe(false);
    });

    it('returns false when isRead is missing or not a boolean', () => {
      expect(isOpenNotificationResultDto({ id: 'notif-1' })).toBe(false);
      expect(isOpenNotificationResultDto({ id: 'notif-1', isRead: 'true' })).toBe(false);
      expect(isOpenNotificationResultDto({ id: 'notif-1', isRead: 1 })).toBe(false);
      expect(isOpenNotificationResultDto({ id: 'notif-1', isRead: null })).toBe(false);
    });
  });

  describe('isEnvelopeValid', () => {
    it('returns true when envelope is valid and ID matches expected', () => {
      expect(isEnvelopeValid({ id: 'notif-1', isRead: true }, 'notif-1')).toBe(true);
    });

    it('returns false when ID mismatches expected', () => {
      expect(isEnvelopeValid({ id: 'notif-1', isRead: true }, 'notif-2')).toBe(false);
    });

    it('returns false when response is not a valid envelope', () => {
      expect(isEnvelopeValid(null, 'notif-1')).toBe(false);
      expect(isEnvelopeValid({ id: 'notif-1' }, 'notif-1')).toBe(false);
    });
  });

  describe('projectOpenSafeBranch', () => {
    it('delegates to resolveSafeRecordBranch correctly for available CareTask', () => {
      const branch = createCareTaskBranch('task-1');
      const response: OpenNotificationResultDto = {
        id: 'notif-1',
        isRead: true,
        target: {
          careTask: branch,
          recordId: 'task-1',
          recordType: 'CareTask',
          status: 'Active',
          title: 'Care Task Title',
        },
        targetAvailability: 'Available',
      };
      const target: NotificationOpenTarget = {
        id: 'notif-1',
        isRead: false,
        referenceRecordId: 'task-1',
        referenceRecordType: 'CareTask',
      };

      const result = projectOpenSafeBranch(response, 'OrchardOwner', target);
      expect(result).not.toBeNull();
      expect(result?.recordType).toBe('CareTask');
      expect(result?.recordId).toBe('task-1');
    });

    it('returns null when target availability is not Available', () => {
      const branch = createCareTaskBranch('task-1');
      const response: OpenNotificationResultDto = {
        id: 'notif-1',
        isRead: true,
        target: {
          careTask: branch,
          recordId: 'task-1',
          recordType: 'CareTask',
          status: 'Active',
          title: 'Care Task Title',
        },
        targetAvailability: 'Unavailable',
      };
      const target: NotificationOpenTarget = {
        id: 'notif-1',
        isRead: false,
        referenceRecordId: 'task-1',
        referenceRecordType: 'CareTask',
      };

      const result = projectOpenSafeBranch(response, 'OrchardOwner', target);
      expect(result).toBeNull();
    });
  });

  describe('createSuccessOpenSnapshot', () => {
    const baseSnapshot: OpenSnapshot = {
      contextToken: {},
      detailState: 'loading',
      openError: { kind: 'unknown' },
      openLoading: true,
      safeDetail: null,
      selectedId: 'notif-1',
    };

    it('creates available snapshot when safeBranch is provided', () => {
      const branch: ResolvedSafeBranch = {
        payload: createCareTaskBranch('task-1'),
        recordId: 'task-1',
        recordType: 'CareTask',
        status: 'Active',
        title: 'Task 1',
      };

      const snapshot = createSuccessOpenSnapshot(baseSnapshot, branch);
      expect(snapshot.detailState).toBe('available');
      expect(snapshot.safeDetail).toBe(branch);
      expect(snapshot.openLoading).toBe(false);
      expect(snapshot.openError).toBeNull();
      expect(snapshot.selectedId).toBe('notif-1');
      expect(snapshot.contextToken).toBe(baseSnapshot.contextToken);
    });

    it('creates unavailable snapshot when safeBranch is null', () => {
      const snapshot = createSuccessOpenSnapshot(baseSnapshot, null);
      expect(snapshot.detailState).toBe('unavailable');
      expect(snapshot.safeDetail).toBeNull();
      expect(snapshot.openLoading).toBe(false);
      expect(snapshot.openError).toBeNull();
      expect(snapshot.selectedId).toBe('notif-1');
      expect(snapshot.contextToken).toBe(baseSnapshot.contextToken);
    });
  });

  describe('createEnvelopeErrorOpenSnapshot', () => {
    it('creates unavailable snapshot with envelope error', () => {
      const baseSnapshot: OpenSnapshot = {
        contextToken: {},
        detailState: 'loading',
        openError: null,
        openLoading: true,
        safeDetail: null,
        selectedId: 'notif-1',
      };

      const error: NotificationError = { kind: 'unknown' };
      const snapshot = createEnvelopeErrorOpenSnapshot(baseSnapshot, error);

      expect(snapshot.detailState).toBe('unavailable');
      expect(snapshot.safeDetail).toBeNull();
      expect(snapshot.openError).toBe(error);
      expect(snapshot.openLoading).toBe(false);
      expect(snapshot.selectedId).toBe('notif-1');
    });
  });

  describe('createIdleOpenSnapshot', () => {
    it('creates fresh idle open snapshot', () => {
      const snapshot = createIdleOpenSnapshot();
      expect(snapshot.selectedId).toBeNull();
      expect(snapshot.detailState).toBe('idle');
      expect(snapshot.safeDetail).toBeNull();
      expect(snapshot.openError).toBeNull();
      expect(snapshot.openLoading).toBe(false);
      expect(typeof snapshot.contextToken).toBe('object');
    });
  });
});
