import { describe, expect, it } from 'vitest';
import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { NotificationReadBarrier } from './notification-read-barrier';

describe('NotificationReadBarrier', () => {
  function createTestPage(
    items: { id: string; isRead: boolean }[],
  ): PaginatedListOfNotificationDto {
    const notificationItems: NotificationDto[] = items.map((item) => ({
      content: 'Sample content',
      createdAt: '2026-11-10T10:00:00Z',
      eventType: 'QualityAlert',
      id: item.id,
      isRead: item.isRead,
      referenceRecordId: 'rec-1',
      referenceRecordType: 'CareTask',
    }));

    return {
      items: notificationItems,
      metadata: {
        hasNextPage: false,
        hasPreviousPage: false,
        pageNumber: 1,
        pageSize: 10,
        totalCount: items.length,
        totalPages: 1,
      },
    };
  }

  it('initializes with revision 0, null active dispatch, and empty map', () => {
    const barrier = new NotificationReadBarrier();
    expect(barrier.confirmationRevision).toBe(0);
    expect(barrier.activeDispatchRevision).toBeNull();
    expect(barrier.size).toBe(0);
  });

  it('increments confirmationRevision strictly monotonically on recordConfirmation', () => {
    const barrier = new NotificationReadBarrier();
    const rev1 = barrier.recordConfirmation('notif-1', true);
    expect(rev1).toBe(1);
    expect(barrier.confirmationRevision).toBe(1);

    const rev2 = barrier.recordConfirmation('notif-2', false);
    expect(rev2).toBe(2);
    expect(barrier.confirmationRevision).toBe(2);
    expect(barrier.size).toBe(2);
  });

  it('preserves monotonic confirmationRevision across reset calls', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true);
    barrier.recordConfirmation('notif-2', true);
    expect(barrier.confirmationRevision).toBe(2);
    expect(barrier.size).toBe(2);

    barrier.reset();
    expect(barrier.size).toBe(0);
    expect(barrier.activeDispatchRevision).toBeNull();
    expect(barrier.confirmationRevision).toBe(2);

    const rev3 = barrier.recordConfirmation('notif-3', false);
    expect(rev3).toBe(3);
    expect(barrier.confirmationRevision).toBe(3);
    expect(barrier.size).toBe(1);
  });

  it('tracks beginDispatch and activeDispatchRevision', () => {
    const barrier = new NotificationReadBarrier();
    barrier.beginDispatch(5);
    expect(barrier.activeDispatchRevision).toBe(5);
  });

  it('clears active dispatch when matching revision is provided', () => {
    const barrier = new NotificationReadBarrier();
    barrier.beginDispatch(3);
    expect(barrier.activeDispatchRevision).toBe(3);

    barrier.clearActiveDispatch(3);
    expect(barrier.activeDispatchRevision).toBeNull();
  });

  it('does not clear active dispatch when mismatching revision is provided', () => {
    const barrier = new NotificationReadBarrier();
    barrier.beginDispatch(3);

    barrier.clearActiveDispatch(2);
    expect(barrier.activeDispatchRevision).toBe(3);
  });

  it('prunes entries older than or equal to activeDispatchRevision', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true); // rev 1
    barrier.recordConfirmation('notif-2', true); // rev 2
    barrier.recordConfirmation('notif-3', true); // rev 3

    barrier.beginDispatch(2);
    // entries with rev <= 2 pruned; entry with rev 3 retained
    expect(barrier.size).toBe(1);

    const page = createTestPage([{ id: 'notif-3', isRead: false }]);
    const overlayed = barrier.applyOverlay(page, 2);
    expect(overlayed.items?.[0].isRead).toBe(true);
  });

  it('prunes all entries when activeDispatchRevision is null', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true);
    barrier.recordConfirmation('notif-2', true);
    expect(barrier.size).toBe(2);

    barrier.prune();
    expect(barrier.size).toBe(0);
  });

  it('applies overlay only when confirmation occurred after dispatch and isRead differs', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true); // rev 1
    barrier.beginDispatch(0); // keep rev 1 active

    const page = createTestPage([
      { id: 'notif-1', isRead: false },
      { id: 'notif-2', isRead: false },
    ]);

    const overlayed = barrier.applyOverlay(page, 0);
    expect(overlayed).not.toBe(page);
    expect(overlayed.items?.[0].isRead).toBe(true);
    expect(overlayed.items?.[1].isRead).toBe(false);
  });

  it('preserves original page reference when no items require overlay changes', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true); // rev 1
    barrier.beginDispatch(0);

    const page = createTestPage([
      { id: 'notif-1', isRead: true }, // already matches confirmed status
      { id: 'notif-2', isRead: false },
    ]);

    const overlayed = barrier.applyOverlay(page, 0);
    expect(overlayed).toBe(page);
  });

  it('preserves original page reference when page is empty or null items', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true);

    const emptyPage: PaginatedListOfNotificationDto = {
      items: [],
      metadata: {
        hasNextPage: false,
        hasPreviousPage: false,
        pageNumber: 1,
        pageSize: 10,
        totalCount: 0,
        totalPages: 0,
      },
    };

    expect(barrier.applyOverlay(emptyPage, 0)).toBe(emptyPage);
  });

  it('does not overlay when confirmation revision is older than or equal to dispatchRevision', () => {
    const barrier = new NotificationReadBarrier();
    barrier.recordConfirmation('notif-1', true); // rev 1
    barrier.beginDispatch(1);

    const page = createTestPage([{ id: 'notif-1', isRead: false }]);

    // dispatched at revision 1, confirmation was at revision 1 => server authority wins
    const overlayed = barrier.applyOverlay(page, 1);
    expect(overlayed).toBe(page);
    expect(overlayed.items?.[0].isRead).toBe(false);
  });
});
