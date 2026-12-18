import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationStateSnapshot } from '../models/notification-state.model';
import {
  createIdleNotificationSnapshot,
  transitionToError,
  transitionToLoading,
  transitionToSuccess,
} from './notification-state.util';

describe('notification-state.util', () => {
  /**
   * Creates an empty paginated notification list DTO fixture.
   * @returns {PaginatedListOfNotificationDto} Empty page fixture.
   */
  const createEmptyPageDto = (): PaginatedListOfNotificationDto => ({
    items: [],
    metadata: {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 0,
      totalPages: 0,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  });

  /**
   * Creates a populated paginated notification list DTO fixture.
   * @returns {PaginatedListOfNotificationDto} Populated page fixture.
   */
  const createPopulatedPageDto = (): PaginatedListOfNotificationDto => {
    const item1: NotificationDto = {
      id: 'notif-200',
      content: 'Second chronological event with record reference',
      createdAt: '2026-11-09T01:15:00.000Z',
      eventType: 'QualityAlert',
      isRead: false,
      referenceRecordId: 'REC-999',
      referenceRecordType: 'HarvestReport',
    };
    const item2: NotificationDto = {
      id: 'notif-100',
      content: 'First chronological event without record reference',
      createdAt: '2026-11-09T01:00:00.000Z',
      eventType: 'SystemNotice',
      isRead: true,
      referenceRecordId: null,
      referenceRecordType: null,
    };
    return {
      items: [item1, item2],
      metadata: {
        pageNumber: 2,
        pageSize: 20,
        totalCount: 42,
        totalPages: 3,
        hasPreviousPage: true,
        hasNextPage: true,
      },
    };
  };

  const sampleError: NotificationError = {
    kind: 'http',
    status: 500,
    errorCode: 'ERR_INTERNAL',
    traceId: 'trace-123',
  };

  const priorError: NotificationError = {
    kind: 'timeout',
  };

  describe('createIdleNotificationSnapshot', () => {
    it('creates exact full initial idle snapshot matching contract defaults', () => {
      const snap = createIdleNotificationSnapshot();

      expect(snap).toEqual({
        contextToken: expect.any(Object),
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
        loading: false,
        notificationsPage: null,
        error: null,
      });
      expect(typeof snap.contextToken).toBe('object');
      expect(snap.contextToken).not.toBeNull();
    });

    it('returns fresh snapshot object and fresh contextToken identity on each call', () => {
      const snap1 = createIdleNotificationSnapshot();
      const snap2 = createIdleNotificationSnapshot();

      expect(snap1).not.toBe(snap2);
      expect(snap1.contextToken).not.toBe(snap2.contextToken);
      expect(snap1).toEqual(snap2);
    });
  });

  describe('transitionToLoading', () => {
    it('creates exact full snapshot with new non-default query while preserving context token', () => {
      const prev = Object.freeze(createIdleNotificationSnapshot());
      const originalCopy = { ...prev };

      const result = transitionToLoading(prev, 'Unread', 3, 50);

      expect(result).toEqual({
        contextToken: prev.contextToken,
        filter: 'Unread',
        pageNumber: 3,
        pageSize: 50,
        loading: true,
        notificationsPage: null,
        error: null,
      });
      expect(result).not.toBe(prev);
      expect(result.contextToken).toBe(prev.contextToken);
      expect(prev).toEqual(originalCopy);
    });

    it('clears existing stale page and prior error when transitioning from active snapshot', () => {
      const activeSnapshot: NotificationStateSnapshot = Object.freeze({
        contextToken: {},
        filter: 'Read',
        pageNumber: 1,
        pageSize: 20,
        loading: false,
        notificationsPage: createPopulatedPageDto(),
        error: priorError,
      });
      const originalCopy = { ...activeSnapshot };

      const result = transitionToLoading(activeSnapshot, 'All', 2, 20);

      expect(result).toEqual({
        contextToken: activeSnapshot.contextToken,
        filter: 'All',
        pageNumber: 2,
        pageSize: 20,
        loading: true,
        notificationsPage: null,
        error: null,
      });
      expect(result.notificationsPage).toBeNull();
      expect(result.error).toBeNull();
      expect(result.contextToken).toBe(activeSnapshot.contextToken);
      expect(activeSnapshot).toEqual(originalCopy);
    });
  });

  describe('transitionToSuccess', () => {
    it('creates exact full snapshot preserving context and query while clearing loading and error', () => {
      const pageData = createPopulatedPageDto();
      const loadingSnapshot: NotificationStateSnapshot = Object.freeze({
        contextToken: {},
        filter: 'Unread',
        pageNumber: 2,
        pageSize: 20,
        loading: true,
        notificationsPage: null,
        error: priorError,
      });
      const originalCopy = { ...loadingSnapshot };

      const result = transitionToSuccess(loadingSnapshot, pageData);

      expect(result).toEqual({
        contextToken: loadingSnapshot.contextToken,
        filter: 'Unread',
        pageNumber: 2,
        pageSize: 20,
        loading: false,
        notificationsPage: pageData,
        error: null,
      });
      expect(result).not.toBe(loadingSnapshot);
      expect(result.contextToken).toBe(loadingSnapshot.contextToken);
      expect(result.notificationsPage).toBe(pageData);
      expect(result.notificationsPage?.items[0].id).toBe('notif-200');
      expect(result.notificationsPage?.items[0].referenceRecordId).toBe('REC-999');
      expect(result.notificationsPage?.items[0].referenceRecordType).toBe('HarvestReport');
      expect(result.notificationsPage?.items[1].id).toBe('notif-100');
      expect(result.notificationsPage?.items[1].referenceRecordId).toBeNull();
      expect(result.notificationsPage?.items[1].referenceRecordType).toBeNull();
      expect(result.notificationsPage?.metadata.totalCount).toBe(42);
      expect(result.loading).toBe(false);
      expect(result.error).toBeNull();
      expect(loadingSnapshot).toEqual(originalCopy);
    });

    it('preserves exact empty page reference with valid metadata structure', () => {
      const emptyPage = createEmptyPageDto();
      const loadingSnapshot: NotificationStateSnapshot = Object.freeze({
        contextToken: {},
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
        loading: true,
        notificationsPage: null,
        error: null,
      });
      const originalCopy = { ...loadingSnapshot };

      const result = transitionToSuccess(loadingSnapshot, emptyPage);

      expect(result).toEqual({
        contextToken: loadingSnapshot.contextToken,
        filter: 'All',
        pageNumber: 1,
        pageSize: 20,
        loading: false,
        notificationsPage: emptyPage,
        error: null,
      });
      expect(result.notificationsPage).toBe(emptyPage);
      expect(result.notificationsPage?.items).toEqual([]);
      expect(result.notificationsPage?.metadata.totalCount).toBe(0);
      expect(loadingSnapshot).toEqual(originalCopy);
    });
  });

  describe('transitionToError', () => {
    it('creates exact full snapshot clearing loading and existing page while preserving context and query', () => {
      const activeSnapshot: NotificationStateSnapshot = Object.freeze({
        contextToken: {},
        filter: 'Unread',
        pageNumber: 2,
        pageSize: 20,
        loading: true,
        notificationsPage: createPopulatedPageDto(),
        error: null,
      });
      const originalCopy = { ...activeSnapshot };

      const result = transitionToError(activeSnapshot, sampleError);

      expect(result).toEqual({
        contextToken: activeSnapshot.contextToken,
        filter: 'Unread',
        pageNumber: 2,
        pageSize: 20,
        loading: false,
        notificationsPage: null,
        error: sampleError,
      });
      expect(result).not.toBe(activeSnapshot);
      expect(result.contextToken).toBe(activeSnapshot.contextToken);
      expect(result.error).toBe(sampleError);
      expect(result.notificationsPage).toBeNull();
      expect(result.loading).toBe(false);
      expect(activeSnapshot).toEqual(originalCopy);
    });
  });
});
