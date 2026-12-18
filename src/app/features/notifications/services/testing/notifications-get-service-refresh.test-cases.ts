import { describe, expect, it } from 'vitest';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import { notificationsOpenNotification } from '@api/fn/notifications/notifications-open-notification';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import {
  createDeferred,
  createSamplePage,
  extractNotificationId,
  type GetServiceTestContext,
} from './notifications-get-service.test-support';

/**
 * Registers bounded internal revalidation, corrective cycle, and single-flight race safety test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerGetServiceRefreshTests(getContext: () => GetServiceTestContext): void {
  describe('bounded internal revalidation and corrective cycle coordinator', () => {
    it('dispatches background refresh when filter is Unread and item is confirmed read', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial load under Unread filter
      const unreadPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'unr-1',
            content: 'Unread item',
            createdAt: '2026-11-08T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'rec-1',
            referenceRecordType: 'Harvest',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(unreadPage);
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      expect(service.filter()).toBe('Unread');
      expect(invokeMock).toHaveBeenCalledTimes(1);

      // 2. Open notification unr-1, which confirms isRead = true
      const dRefresh = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'unr-1',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          return dRefresh.promise;
        }
        return Promise.reject(new Error('unexpected invocation'));
      });

      const openOutcome = await service.openNotification({
        id: 'unr-1',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });
      expect(openOutcome.kind).toBe('success');

      // 3. Coordinator should have dispatched background refresh GET!
      expect(invokeMock).toHaveBeenCalledTimes(3);
      expect(invokeMock.mock.calls[2][0]).toBe(notificationsGetNotifications);
      expect(service.refreshLoading()).toBe(true);
      // Existing page remains visible while refresh is loading
      expect(service.notificationsPage()?.items[0].id).toBe('unr-1');

      // 4. Resolve background refresh with updated list
      const refreshedPage: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      dRefresh.resolve(refreshedPage);
      await new Promise((r) => setTimeout(r, 0));

      expect(service.refreshLoading()).toBe(false);
      expect(service.notificationsPage()).toBe(refreshedPage);
    });

    it('does not dispatch background refresh when filter is All', async () => {
      const { invokeMock, service } = getContext();
      const allPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'all-1',
            content: 'All item',
            createdAt: '2026-11-08T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'rec-1',
            referenceRecordType: 'Harvest',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(allPage);
      await service.loadNotifications({ kind: 'set-filter', filter: 'All' });

      invokeMock.mockResolvedValueOnce({
        id: 'all-1',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      await service.openNotification({
        id: 'all-1',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });

      // Exactly 2 API calls: 1 initial GET + 1 open POST. NO background refresh GET!
      expect(invokeMock).toHaveBeenCalledTimes(2);
      expect(service.refreshLoading()).toBe(false);
    });

    it('coalesces multiple confirmations during an active cycle into exactly one dirty follow-up cycle', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial Unread load
      invokeMock.mockResolvedValueOnce(createSamplePage('u-1'));
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      const dGet1 = createDeferred<PaginatedListOfNotificationDto>();
      const dGet2 = createDeferred<PaginatedListOfNotificationDto>();
      let getCount = 0;

      invokeMock.mockImplementation((fn: unknown, params: unknown) => {
        if (fn === notificationsOpenNotification) {
          const id = extractNotificationId(params);
          return Promise.resolve({
            id,
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCount++;
          return getCount === 1 ? dGet1.promise : dGet2.promise;
        }
        return Promise.reject(new Error('unexpected'));
      });

      // 2. Open item 1 -> triggers refresh GET 1
      await service.openNotification({
        id: 'u-1',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });

      expect(getCount).toBe(1);

      // 3. Open item 2 while GET 1 is in flight -> marks dirty flag, no parallel GET
      await service.openNotification({
        id: 'u-2',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-2',
      });

      expect(getCount).toBe(1);

      // 4. Resolve GET 1 -> coordinator consumes dirty flag and executes follow-up GET 2
      dGet1.resolve(createSamplePage('g1-result'));
      await new Promise((r) => setTimeout(r, 0));

      expect(getCount).toBe(2);

      // 5. Resolve GET 2
      dGet2.resolve(createSamplePage('g2-result'));
      await new Promise((r) => setTimeout(r, 0));

      expect(service.refreshLoading()).toBe(false);
    });

    it('dispatches corrective GET when empty page returned on pageNumber > 1 with safe integer totalPages', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial load on page 3
      invokeMock.mockResolvedValueOnce(createSamplePage('page3-item'));
      await service.loadNotifications({ kind: 'load', filter: 'Unread', pageNumber: 3 });

      const dEmptyPage1: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 3,
          pageSize: 20,
          totalCount: 20,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      const dCorrectivePage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'corr-item',
            content: 'Corrected page item',
            createdAt: '2026-11-08T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'rec-1',
            referenceRecordType: 'Harvest',
          },
        ],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 21,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      let getCall = 0;
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'page3-item',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCall++;
          return getCall === 1 ? Promise.resolve(dEmptyPage1) : Promise.resolve(dCorrectivePage);
        }
        return Promise.reject(new Error('unexpected'));
      });

      await service.openNotification({
        id: 'page3-item',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });

      await new Promise((r) => setTimeout(r, 0));

      // Corrective GET should have been called on page 2!
      expect(getCall).toBe(2);
      expect(service.pageNumber()).toBe(2);
      expect(service.notificationsPage()?.items[0].id).toBe('corr-item');
    });

    it.each([
      { input: -1, expected: 1 },
      { input: 1.5, expected: 1 },
      { input: Number.POSITIVE_INFINITY, expected: 1 },
      { input: Number.NaN, expected: 1 },
      { input: 0, expected: 1 },
      { input: 5, expected: 2 }, // min(pageNumber 3 - 1, totalPages 5) = 2
    ])(
      'R2 clamp table: clamps totalPages $input to targetPage $expected on empty corrective result',
      async ({ input, expected }) => {
        const { invokeMock, service } = getContext();
        invokeMock.mockResolvedValueOnce(createSamplePage('page3-item'));
        await service.loadNotifications({ kind: 'load', filter: 'Unread', pageNumber: 3 });

        const dEmptyWithCustomTotalPages: PaginatedListOfNotificationDto = {
          items: [],
          metadata: {
            pageNumber: 3,
            pageSize: 20,
            totalCount: 0,
            totalPages: input,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        };

        const dCorrectivePage: PaginatedListOfNotificationDto = {
          items: createSamplePage('clamped-corr-item').items,
          metadata: {
            pageNumber: expected,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };

        let getCall = 0;
        let requestedCorrPage: number | undefined;
        invokeMock.mockImplementation((fn: unknown, params?: unknown) => {
          if (fn === notificationsOpenNotification) {
            return Promise.resolve({
              id: 'page3-item',
              isRead: true,
              targetAvailability: 'Unavailable',
              target: null,
            });
          }
          if (fn === notificationsGetNotifications) {
            getCall++;
            if (getCall === 1) {
              return Promise.resolve(dEmptyWithCustomTotalPages);
            }
            if (
              typeof params === 'object' &&
              params !== null &&
              'pageNumber' in params &&
              typeof params.pageNumber === 'number'
            ) {
              requestedCorrPage = params.pageNumber;
            }
            return Promise.resolve(dCorrectivePage);
          }
          return Promise.reject(new Error('unexpected'));
        });

        await service.openNotification({
          id: 'page3-item',
          isRead: false,
          referenceRecordType: 'Harvest',
          referenceRecordId: 'rec-1',
        });

        await new Promise((r) => setTimeout(r, 0));

        expect(getCall).toBe(2);
        expect(requestedCorrPage).toBe(expected);
        expect(service.pageNumber()).toBe(expected);
      },
    );

    it('R2: preserves displayed pageNumber during corrective dispatch, retains it on error, and uses it for next public query', async () => {
      const { invokeMock, service } = getContext();
      invokeMock.mockResolvedValueOnce(createSamplePage('page3-orig'));
      await service.loadNotifications({ kind: 'load', filter: 'Unread', pageNumber: 3 });

      const dEmptyPage3: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 3,
          pageSize: 20,
          totalCount: 0,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      const dCorr = createDeferred<PaginatedListOfNotificationDto>();
      let getCall = 0;
      let requestedCorrParams: unknown;

      invokeMock.mockImplementation((fn: unknown, params?: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'page3-orig',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCall++;
          if (getCall === 1) {
            return Promise.resolve(dEmptyPage3);
          }
          requestedCorrParams = params;
          return dCorr.promise;
        }
        return Promise.reject(new Error('unexpected'));
      });

      await service.openNotification({
        id: 'page3-orig',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });

      // Wait microtask for first GET to resolve and corrective GET to be dispatched
      await new Promise((r) => setTimeout(r, 0));

      expect(getCall).toBe(2);
      expect(requestedCorrParams).toStrictEqual({
        pageNumber: 2,
        pageSize: 20,
        isRead: false,
      });
      // Corrective GET is in-flight: displayed pageNumber is preserved until resolution
      expect(service.pageNumber()).toBe(3);
      expect(service.refreshLoading()).toBe(true);

      // Corrective GET fails with an error
      dCorr.reject(new Error('corrective network failure'));
      await new Promise((r) => setTimeout(r, 0));

      // Assert pageNumber remains 3 (not prematurely mutated), refreshError is populated, refreshLoading is false
      expect(service.pageNumber()).toBe(3);
      expect(service.refreshLoading()).toBe(false);
      expect(service.refreshError()).not.toBeNull();

      // No third GET was ever initiated (bounded to at most 2 GETs)
      expect(getCall).toBe(2);

      // User initiates subsequent public load: uses current pageNumber 3
      let nextLoadParams: unknown;
      invokeMock.mockImplementationOnce((fn: unknown, params?: unknown) => {
        nextLoadParams = params;
        return Promise.resolve(createSamplePage('page3-new'));
      });

      await service.loadNotifications();
      expect(nextLoadParams).toStrictEqual({
        pageNumber: 3,
        pageSize: 20,
        isRead: false,
      });
    });

    it('R1: synchronously resets obsolete refreshLoading and error on valid public query, but preserves them on invalid intent', async () => {
      const { invokeMock, service } = getContext();
      invokeMock.mockResolvedValueOnce(createSamplePage('unread-p1'));
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      const dRefresh = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'unread-p1',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          return dRefresh.promise;
        }
        return Promise.reject(new Error('unexpected'));
      });

      await service.openNotification({
        id: 'unread-p1',
        isRead: false,
        referenceRecordType: 'Harvest',
        referenceRecordId: 'rec-1',
      });

      expect(service.refreshLoading()).toBe(true);

      // 1. Invalid numeric query intent preserves refreshLoading and does NOT cancel refresh
      const invalidOutcome = await service.loadNotifications({ kind: 'set-page', pageNumber: -1 });
      expect(invalidOutcome.kind).toBe('invalid');
      expect(service.refreshLoading()).toBe(true); // Preserved!

      // 2. Valid public loadNotifications synchronously clears obsolete refreshLoading
      const dNewLoad = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementationOnce(() => dNewLoad.promise);

      const loadPromise = service.loadNotifications({ kind: 'set-page', pageNumber: 2 });
      expect(service.refreshLoading()).toBe(false); // Synchronously cleared!

      // Settle the new load
      const newPage = createSamplePage('valid-page-2');
      dNewLoad.resolve(newPage);
      await loadPromise;
      expect(service.notificationsPage()?.items[0].id).toBe('valid-page-2');

      // Stale refresh finishes later (resolves or rejects) -> discarded, does NOT overwrite or leak error!
      dRefresh.reject(new Error('stale refresh failure'));
      await new Promise((r) => setTimeout(r, 0));

      expect(service.refreshError()).toBeNull();
      expect(service.refreshLoading()).toBe(false);
      expect(service.notificationsPage()?.items[0].id).toBe('valid-page-2');
    });

    it('R4: evaluates leaves-filter direction predicate strictly, triggering revalidation only when item leaves filter', async () => {
      const { invokeMock, service } = getContext();
      let getCalls = 0;
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'target-item',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCalls++;
          return Promise.resolve(createSamplePage('refreshed-page'));
        }
        return Promise.reject(new Error('unexpected'));
      });

      // 1. Filter 'Unread': original false -> server true: LEAVES filter! -> GET is triggered
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });
      getCalls = 0;
      await service.openNotification({
        id: 'target-item',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(1);

      // 2. Filter 'Unread': original true -> server false: ENTERS filter! -> NO GET triggered
      getCalls = 0;
      invokeMock.mockImplementationOnce((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'target-item',
            isRead: false,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        return Promise.reject(new Error('unexpected'));
      });
      await service.openNotification({
        id: 'target-item',
        isRead: true,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(0);

      // 3. Filter 'Read': original true -> server false: LEAVES filter! -> GET is triggered
      await service.loadNotifications({ kind: 'set-filter', filter: 'Read' });
      getCalls = 0;
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'target-item',
            isRead: false,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCalls++;
          return Promise.resolve(createSamplePage('refreshed-page'));
        }
        return Promise.reject(new Error('unexpected'));
      });
      await service.openNotification({
        id: 'target-item',
        isRead: true,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(1);

      // 4. Filter 'Read': original false -> server true: ENTERS filter! -> NO GET triggered
      getCalls = 0;
      invokeMock.mockImplementationOnce((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'target-item',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        return Promise.reject(new Error('unexpected'));
      });
      await service.openNotification({
        id: 'target-item',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(0);

      // 5. Filter 'All': boolean changes -> NO GET triggered
      await service.loadNotifications({ kind: 'set-filter', filter: 'All' });
      getCalls = 0;
      await service.openNotification({
        id: 'target-item',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(0);

      // 6. Unchanged boolean (original true, server true) -> NO GET triggered
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });
      getCalls = 0;
      invokeMock.mockImplementationOnce((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'target-item',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        return Promise.reject(new Error('unexpected'));
      });
      await service.openNotification({
        id: 'target-item',
        isRead: true,
        referenceRecordType: null,
        referenceRecordId: null,
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(getCalls).toBe(0);
    });

    it('R5: isolates cycle ownership by auth context, preventing old finally from launching follow-up GET in new context', async () => {
      const { sessionEpochSignal, invokeMock, service } = getContext();
      invokeMock.mockResolvedValueOnce(createSamplePage('init-unread'));
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      const dGet1 = createDeferred<PaginatedListOfNotificationDto>();
      let getCalls = 0;

      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'item-A',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCalls++;
          return dGet1.promise;
        }
        return Promise.reject(new Error('unexpected'));
      });

      // 1. Open item A: starts refresh cycle 1, GET 1 is dispatched and pending
      await service.openNotification({
        id: 'item-A',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });

      expect(getCalls).toBe(1);

      // 2. Open item B while GET 1 is in-flight: sets _cycleDirty = true
      invokeMock.mockImplementationOnce((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'item-B',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        return Promise.reject(new Error('unexpected'));
      });

      await service.openNotification({
        id: 'item-B',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });

      // 3. Auth context changes while GET 1 is still pending (session epoch increments)
      sessionEpochSignal.set(2);

      // 4. GET 1 settles (resolves)
      dGet1.resolve(createSamplePage('old-page'));
      await new Promise((r) => setTimeout(r, 0));

      // CRITICAL R5: Because auth context changed, finally block does NOT launch follow-up GET in new context!
      expect(getCalls).toBe(1); // No second GET!
      expect(service.refreshLoading()).toBe(false);
      expect(service.refreshError()).toBeNull();
    });

    it('R2-D: supports open-error retry after await returning successful detail on second attempt', async () => {
      const { invokeMock, service } = getContext();
      const target: NotificationOpenTarget = {
        id: 'retry-open-item',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-retry-1',
      };

      // 1. First attempt rejects
      invokeMock.mockRejectedValueOnce(new Error('temporary network error'));

      const firstOutcome = await service.openNotification(target);
      expect(firstOutcome.kind).toBe('error');
      expect(service.selectedId()).toBe('retry-open-item');
      expect(service.detailState()).toBe('error');

      // 2. Second attempt succeeds
      const successResult: OpenNotificationResultDto = {
        id: 'retry-open-item',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-retry-1',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Retry Task',
          careTask: createCareTaskBranch('task-retry-1', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Retry Task',
            totalLaborCost: 50000,
          }),
        },
      };
      invokeMock.mockResolvedValueOnce(successResult);

      const secondOutcome = await service.openNotification(target);
      expect(secondOutcome.kind).toBe('success');
      expect(service.selectedId()).toBe('retry-open-item');
      expect(service.detailState()).toBe('available');
      expect(service.safeDetail()?.recordId).toBe('task-retry-1');
    });

    it('R2-D: bounded corrective GET sequence handles empty/error without creating new confirmation and never issues a third GET', async () => {
      const { invokeMock, service } = getContext();
      // 1. Load page 3 on Unread filter
      invokeMock.mockResolvedValueOnce(createSamplePage('item-p3'));
      await service.loadNotifications({ kind: 'load', filter: 'Unread', pageNumber: 3 });

      const dEmptyPage: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 3,
          pageSize: 20,
          totalCount: 0,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      let getCalls = 0;
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'item-p3',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCalls++;
          if (getCalls === 1) {
            // First GET returns empty page
            return Promise.resolve(dEmptyPage);
          }
          if (getCalls === 2) {
            // Corrective GET returns error
            return Promise.reject(new Error('corrective error'));
          }
          return Promise.reject(new Error('unexpected third GET'));
        }
        return Promise.reject(new Error('unexpected'));
      });

      // 2. Open item to trigger refresh cycle
      await service.openNotification({
        id: 'item-p3',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });

      await new Promise((r) => setTimeout(r, 0));

      // Corrective GET 2 failed: exactly 2 GETs occurred, NEVER a third GET!
      expect(getCalls).toBe(2);
      expect(service.refreshLoading()).toBe(false);
      expect(service.refreshError()).not.toBeNull();
    });

    it('R3-3: bounded corrective sequence when second GET also returns empty page never issues a third GET and creates no new confirmation', async () => {
      const { invokeMock, service } = getContext();
      // 1. Load page 3 on Unread filter
      invokeMock.mockResolvedValueOnce(createSamplePage('item-empty-p3'));
      await service.loadNotifications({ kind: 'load', filter: 'Unread', pageNumber: 3 });

      const dEmptyPage1: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 3,
          pageSize: 20,
          totalCount: 0,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      const dEmptyPage2: PaginatedListOfNotificationDto = {
        items: [],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 0,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      let getCalls = 0;
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'item-empty-p3',
            isRead: true,
            targetAvailability: 'Unavailable',
            target: null,
          });
        }
        if (fn === notificationsGetNotifications) {
          getCalls++;
          if (getCalls === 1) {
            // First GET returns empty page
            return Promise.resolve(dEmptyPage1);
          }
          if (getCalls === 2) {
            // Corrective second GET returns empty page as well
            return Promise.resolve(dEmptyPage2);
          }
          return Promise.reject(new Error('unexpected third GET'));
        }
        return Promise.reject(new Error('unexpected'));
      });

      // 2. Open item to trigger refresh cycle
      await service.openNotification({
        id: 'item-empty-p3',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      });

      await new Promise((r) => setTimeout(r, 0));

      // Exactly 2 GETs occurred, NEVER a third GET!
      expect(getCalls).toBe(2);
      expect(service.refreshLoading()).toBe(false);
      expect(service.refreshError()).toBeNull();
      expect(service.notificationsPage()?.items.length).toBe(0);
      expect(service.notificationsPage()?.metadata?.pageNumber).toBe(2);
    });

    it('R4: pending open POST followed by valid set-page public query synchronously clears selection, and late confirmed POST suppresses revalidation without canceling user query', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial state: populate unread notifications page under Unread filter
      const unreadPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'race-unr-1',
            content: 'Unread item for race test',
            createdAt: '2026-11-09T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'ct-1',
            referenceRecordType: 'CareTask',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(unreadPage);
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      expect(service.filter()).toBe('Unread');
      const baselineGetCalls = invokeMock.mock.calls.filter(
        (c) => c[0] === notificationsGetNotifications,
      ).length;
      expect(baselineGetCalls).toBe(1);

      // 2. Start pending open POST (kept in flight via deferred)
      const dPost = createDeferred<unknown>();
      const dUserGet = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return dPost.promise;
        }
        if (fn === notificationsGetNotifications) {
          return dUserGet.promise;
        }
        return Promise.reject(new Error('unexpected invocation in race test'));
      });

      const openPromise = service.openNotification({
        id: 'race-unr-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-1',
      });

      expect(service.openLoading()).toBe(true);
      expect(service.selectedId()).toBe('race-unr-1');
      expect(service.detailState()).toBe('loading');

      // 3. Dispatch valid set-page query while POST is in flight
      const queryPromise = service.loadNotifications({ kind: 'set-page', pageNumber: 2 });

      // Synchronous assertion: all 5 selection signals reset immediately before awaiting anything
      expect(service.selectedId()).toBeNull();
      expect(service.detailState()).toBe('idle');
      expect(service.safeDetail()).toBeNull();
      expect(service.openError()).toBeNull();
      expect(service.openLoading()).toBe(false);

      // 4. Settle late confirmed POST with confirmed isRead = true
      dPost.resolve({
        id: 'race-unr-1',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          notificationId: 'race-unr-1',
          recordId: 'ct-1',
          recordType: 'CareTask',
          careTask: {
            id: 'ct-1',
            taskName: 'Pruning Task',
            status: 'Done',
            priority: 'Normal',
            executionDate: '2026-11-09T08:00:00Z',
            totalLaborCost: 50000,
            materialsCount: 0,
          },
        },
      });

      const openOutcome = await openPromise;
      expect(openOutcome.kind).toBe('discarded');

      // Late confirmed POST must NOT launch a refresh cycle because query epoch was advanced
      expect(service.refreshLoading()).toBe(false);
      expect(service.refreshError()).toBeNull();
      const getsAfterLatePost = invokeMock.mock.calls.filter(
        (c) => c[0] === notificationsGetNotifications,
      ).length;
      // Only 1 baseline GET + 1 pending user query GET; zero background refresh GETs dispatched
      expect(getsAfterLatePost - baselineGetCalls).toBe(1);

      // 5. Settle pending user query GET with page 2
      const page2: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'race-unr-2',
            content: 'Page 2 item',
            createdAt: '2026-11-09T01:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'ct-2',
            referenceRecordType: 'CareTask',
          },
        ],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 25,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };
      dUserGet.resolve(page2);

      const queryOutcome = await queryPromise;
      expect(queryOutcome.kind).toBe('success');
      if (queryOutcome.kind === 'success') {
        expect(queryOutcome.page.metadata?.pageNumber).toBe(2);
      }

      expect(service.pageNumber()).toBe(2);
      expect(service.notificationsPage()?.items[0].id).toBe('race-unr-2');
      expect(service.notificationsPage()?.metadata?.pageNumber).toBe(2);
      expect(service.refreshLoading()).toBe(false);
    });

    it('R4: pending open POST followed by invalid set-page preserves selection and loading, and late confirmed POST still launches expected bounded refresh', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial state: populate unread notifications page under Unread filter
      const unreadPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'neg-unr-1',
            content: 'Unread item for negative control',
            createdAt: '2026-11-09T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'ct-neg-1',
            referenceRecordType: 'CareTask',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(unreadPage);
      await service.loadNotifications({ kind: 'set-filter', filter: 'Unread' });

      const baselineGetCalls = invokeMock.mock.calls.filter(
        (c) => c[0] === notificationsGetNotifications,
      ).length;
      expect(baselineGetCalls).toBe(1);

      // 2. Start pending open POST (kept in flight via deferred)
      const dPost = createDeferred<unknown>();
      const dRefresh = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return dPost.promise;
        }
        if (fn === notificationsGetNotifications) {
          return dRefresh.promise;
        }
        return Promise.reject(new Error('unexpected invocation in negative control'));
      });

      const openPromise = service.openNotification({
        id: 'neg-unr-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-neg-1',
      });

      expect(service.openLoading()).toBe(true);
      expect(service.selectedId()).toBe('neg-unr-1');
      expect(service.detailState()).toBe('loading');

      // 3. Dispatch invalid query intent { kind: 'set-page', pageNumber: -1 }
      const invalidOutcome = await service.loadNotifications({ kind: 'set-page', pageNumber: -1 });

      // Actual invalid outcome observed with error payload
      expect(invalidOutcome.kind).toBe('invalid');
      if (invalidOutcome.kind === 'invalid') {
        expect(invalidOutcome.error).toBeDefined();
      }

      // Assert selection and in-flight loading are preserved immediately
      expect(service.selectedId()).toBe('neg-unr-1');
      expect(service.openLoading()).toBe(true);
      expect(service.detailState()).toBe('loading');
      expect(service.openError()).toBeNull();
      expect(service.safeDetail()).toBeNull();

      // Zero new GET calls dispatched by the invalid intent
      const getsAfterInvalid = invokeMock.mock.calls.filter(
        (c) => c[0] === notificationsGetNotifications,
      ).length;
      expect(getsAfterInvalid).toBe(baselineGetCalls);

      // 4. Settle late confirmed POST with confirmed isRead = true
      dPost.resolve({
        id: 'neg-unr-1',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          notificationId: 'neg-unr-1',
          recordId: 'ct-neg-1',
          recordType: 'CareTask',
          careTask: {
            id: 'ct-neg-1',
            taskName: 'Pruning Task Neg',
            status: 'Done',
            priority: 'Normal',
            executionDate: '2026-11-09T08:00:00Z',
            totalLaborCost: 50000,
            materialsCount: 0,
          },
        },
      });

      const openOutcome = await openPromise;
      expect(openOutcome.kind).toBe('success');

      // Because query epoch was NOT bumped by invalid intent, refresh cycle launches as expected
      expect(service.refreshLoading()).toBe(true);
      const getsAfterRefreshTriggered = invokeMock.mock.calls.filter(
        (c) => c[0] === notificationsGetNotifications,
      ).length;
      expect(getsAfterRefreshTriggered - baselineGetCalls).toBe(1);

      // 5. Settle refresh GET to conclude cleanly
      dRefresh.resolve({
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
      await new Promise((r) => setTimeout(r, 0));

      expect(service.refreshLoading()).toBe(false);
      expect(service.notificationsPage()?.items.length).toBe(0);
    });

    it('R4: existing available detail is synchronously reset across all 5 selection signals when a valid public query begins', async () => {
      const { invokeMock, service } = getContext();
      // 1. Initial state: populate page under All filter
      const allPage: PaginatedListOfNotificationDto = {
        items: [
          {
            id: 'avail-1',
            content: 'Notification with available care task',
            createdAt: '2026-11-09T00:00:00Z',
            eventType: 'QualityAlert',
            isRead: false,
            referenceRecordId: 'ct-avail-1',
            referenceRecordType: 'CareTask',
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };
      invokeMock.mockResolvedValueOnce(allPage);
      await service.loadNotifications({ kind: 'set-filter', filter: 'All' });

      // 2. Open notification to completion so detail reaches 'available'
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsOpenNotification) {
          return Promise.resolve({
            id: 'avail-1',
            isRead: true,
            targetAvailability: 'Available',
            target: {
              notificationId: 'avail-1',
              recordId: 'ct-avail-1',
              recordType: 'CareTask',
              careTask: {
                id: 'ct-avail-1',
                taskName: 'Harvesting Task',
                status: 'Done',
                priority: 'High',
                executionDate: '2026-11-09T09:00:00Z',
                totalLaborCost: 75000,
                materialsCount: 2,
              },
            },
          });
        }
        return Promise.reject(new Error('unexpected invocation'));
      });

      const openOutcome = await service.openNotification({
        id: 'avail-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-avail-1',
      });
      expect(openOutcome.kind).toBe('success');

      // Assert positive precondition across all 5 selection signals
      expect(service.selectedId()).toBe('avail-1');
      expect(service.detailState()).toBe('available');
      const safeDetail = service.safeDetail();
      expect(safeDetail).not.toBeNull();
      if (safeDetail) {
        expect(safeDetail.recordType).toBe('CareTask');
        expect(safeDetail.recordId).toBe('ct-avail-1');
      }
      expect(service.openError()).toBeNull();
      expect(service.openLoading()).toBe(false);

      // 3. Initiate valid public query set-page: 2 (deferred)
      const dQuery = createDeferred<PaginatedListOfNotificationDto>();
      invokeMock.mockImplementation((fn: unknown) => {
        if (fn === notificationsGetNotifications) {
          return dQuery.promise;
        }
        return Promise.reject(new Error('unexpected invocation during query'));
      });

      const queryPromise = service.loadNotifications({ kind: 'set-page', pageNumber: 2 });

      // Synchronously assert all 5 selection signals are reset immediately to idle/null/false
      expect(service.selectedId()).toBeNull();
      expect(service.detailState()).toBe('idle');
      expect(service.safeDetail()).toBeNull();
      expect(service.openError()).toBeNull();
      expect(service.openLoading()).toBe(false);

      // 4. Settle query to clean up
      dQuery.resolve({
        items: [],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 15,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      });

      const queryOutcome = await queryPromise;
      expect(queryOutcome.kind).toBe('success');
      expect(service.pageNumber()).toBe(2);
      expect(service.selectedId()).toBeNull();
      expect(service.detailState()).toBe('idle');
    });
  });
}
