import { describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import {
  NotificationsRefreshCoordinator,
  type RefreshExecutionHooks,
} from './notifications-refresh.coordinator';

describe('NotificationsRefreshCoordinator', () => {
  function createSamplePage(
    itemsCount = 1,
    pageNumber = 1,
    totalPages = 1,
  ): PaginatedListOfNotificationDto {
    return {
      items: Array.from({ length: itemsCount }, (_, i) => ({
        content: `Notification ${i}`,
        createdAt: '2026-11-10T10:00:00Z',
        eventType: 'Alert',
        id: `notif-${i}`,
        isRead: false,
        referenceRecordId: 'rec-1',
        referenceRecordType: 'CareTask',
      })),
      metadata: {
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
        pageNumber,
        pageSize: 10,
        totalCount: itemsCount,
        totalPages,
      },
    };
  }

  function createMockHooks(overrides: Partial<RefreshExecutionHooks> = {}): {
    hooks: RefreshExecutionHooks;
    fetchSpy: ReturnType<typeof vi.fn>;
    beginSpy: ReturnType<typeof vi.fn>;
    settleSuccessSpy: ReturnType<typeof vi.fn>;
    settleErrorSpy: ReturnType<typeof vi.fn>;
  } {
    const fetchSpy = vi.fn().mockResolvedValue(createSamplePage(1, 1, 1));
    const beginSpy = vi.fn().mockReturnValue({
      kind: 'proceed',
      params: { pageNumber: 1, pageSize: 10 },
      ticket: {
        contextToken: {},
        cycleId: 1,
        dispatchRevision: 0,
        generation: 1,
        targetPage: 1,
        userQueryEpoch: 1,
      },
    });
    const settleSuccessSpy = vi.fn().mockReturnValue('accepted');
    const settleErrorSpy = vi.fn().mockReturnValue({ kind: 'error' });

    const authToken = {};
    const hooks: RefreshExecutionHooks = {
      beginInternalRefresh: beginSpy,
      fetchNotifications: fetchSpy,
      getAuthContextToken: () => authToken,
      getUserQueryEpoch: () => 1,
      isAuthorized: () => true,
      isDestroyed: () => false,
      settleRefreshRawError: settleErrorSpy,
      settleRefreshSuccess: settleSuccessSpy,
      ...overrides,
    };

    return { hooks, fetchSpy, beginSpy, settleSuccessSpy, settleErrorSpy };
  }

  it('initializes in clean state', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    expect(coordinator.activeCycleId).toBeNull();
    expect(coordinator.isDirty).toBe(false);
  });

  it('cancels active cycle and clears dirty state', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks();

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).not.toBeNull();

    coordinator.cancelActiveCycle();
    expect(coordinator.activeCycleId).toBeNull();
    expect(coordinator.isDirty).toBe(false);
  });

  it('ignores membership changes when destroyed or unauthorized', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks({ isDestroyed: () => true });

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).toBeNull();

    const { hooks: unauthHooks } = createMockHooks({ isAuthorized: () => false });
    coordinator.onMembershipConfirmed(1, false, true, 'Unread', unauthHooks);
    expect(coordinator.activeCycleId).toBeNull();
  });

  it('ignores membership changes when requestEpoch mismatches current epoch', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks({ getUserQueryEpoch: () => 2 });

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).toBeNull();
  });

  it('ignores changes when item is not leaving active filter', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks();

    // In All filter, items never leave
    coordinator.onMembershipConfirmed(1, false, true, 'All', hooks);
    expect(coordinator.activeCycleId).toBeNull();

    // Already read item confirmed read in Unread filter (not leaving)
    coordinator.onMembershipConfirmed(1, true, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).toBeNull();
  });

  it('marks cycle dirty when another confirmation occurs during active cycle with same auth', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks();

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    const initialCycleId = coordinator.activeCycleId;
    expect(initialCycleId).not.toBeNull();
    expect(coordinator.isDirty).toBe(false);

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).toBe(initialCycleId);
    expect(coordinator.isDirty).toBe(true);
  });

  it('cancels active cycle when another confirmation arrives with different auth token', () => {
    const coordinator = new NotificationsRefreshCoordinator();
    let token = {};
    const { hooks } = createMockHooks({ getAuthContextToken: () => token });

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    const firstCycleId = coordinator.activeCycleId;
    expect(firstCycleId).not.toBeNull();

    token = {}; // new auth token
    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.activeCycleId).not.toBe(firstCycleId);
  });

  it('executes corrective second GET when items are empty on targetPage > 1', async () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const emptyPage = createSamplePage(0, 2, 1);
    const page1 = createSamplePage(3, 1, 1);

    const fetchSpy = vi.fn().mockResolvedValueOnce(emptyPage).mockResolvedValueOnce(page1);

    const beginSpy = vi
      .fn()
      .mockReturnValueOnce({
        kind: 'proceed',
        params: { pageNumber: 2, pageSize: 10 },
        ticket: {
          contextToken: {},
          cycleId: 1,
          dispatchRevision: 0,
          generation: 1,
          targetPage: 2,
          userQueryEpoch: 1,
        },
      })
      .mockReturnValueOnce({
        kind: 'proceed',
        params: { pageNumber: 1, pageSize: 10 },
        ticket: {
          contextToken: {},
          cycleId: 1,
          dispatchRevision: 0,
          generation: 2,
          targetPage: 1,
          userQueryEpoch: 1,
        },
      });

    const { hooks } = createMockHooks({
      beginInternalRefresh: beginSpy,
      fetchNotifications: fetchSpy,
    });

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);

    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    expect(beginSpy).toHaveBeenCalledTimes(2);
    expect(beginSpy).toHaveBeenCalledTimes(2);
  });

  it('executes follow-up cycle when cycle was marked dirty during execution', async () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks, fetchSpy } = createMockHooks();

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    // Mark dirty during active cycle
    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    expect(coordinator.isDirty).toBe(true);

    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    expect(coordinator.activeCycleId).toBeNull();
    expect(coordinator.isDirty).toBe(false);
  });

  it('catches and handles unhandled rejection in executeRefreshCycle', async () => {
    const coordinator = new NotificationsRefreshCoordinator();
    const { hooks } = createMockHooks({
      beginInternalRefresh: () => {
        throw new Error('Unexpected begin error');
      },
    });

    coordinator.onMembershipConfirmed(1, false, true, 'Unread', hooks);
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
});
