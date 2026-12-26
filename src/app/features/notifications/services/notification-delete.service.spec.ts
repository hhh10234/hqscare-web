import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { notificationsDeleteNotification } from '@api/fn/notifications/notifications-delete-notification';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import { NotificationDeleteService } from './notification-delete.service';

describe('NotificationDeleteService', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
  });

  it('reads the unread total of all pages from one row', async () => {
    invoke.mockResolvedValue({ items: [], metadata: { totalCount: 37 } });
    await expect(TestBed.inject(NotificationDeleteService).unreadTotal()).resolves.toBe(37);
    expect(invoke).toHaveBeenCalledExactlyOnceWith(notificationsGetNotifications, {
      pageNumber: 1,
      pageSize: 1,
      isRead: false,
    });
  });

  it('removes only the given notification', async () => {
    invoke.mockResolvedValue(undefined);
    await TestBed.inject(NotificationDeleteService).remove('notification-1', () => true);
    expect(invoke).toHaveBeenCalledExactlyOnceWith(
      notificationsDeleteNotification,
      { id: 'notification-1' },
      expect.anything(),
    );
  });
});
