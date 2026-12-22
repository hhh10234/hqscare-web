import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import { notificationsDeleteNotification } from '@api/fn/notifications/notifications-delete-notification';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import { FEATURE_FORM_ERRORS, FEATURE_REQUEST_OWNERSHIP } from '@core/constants/http-context.constants';

@Injectable({
  providedIn: 'root',
})
export class NotificationDeleteService {
  private readonly api = inject(Api);

  /**
   * Remove one notification from the authenticated recipient's inbox.
   * @param id - Notification identifier from the live list.
   * @param ownsRequest - Whether the initiating inbox still owns error presentation.
   * @returns {Promise<void>} Resolves after the server confirms deletion.
   */
  remove(id: string, ownsRequest: () => boolean): Promise<void> {
    return this.api.invoke(
      notificationsDeleteNotification,
      { id },
      new HttpContext()
        .set(FEATURE_FORM_ERRORS, true)
        .set(FEATURE_REQUEST_OWNERSHIP, ownsRequest),
    );
  }

  /**
   * Read the unread total across all pages.
   * @returns {Promise<number>} Filtered total reported by the server.
   */
  async unreadTotal(): Promise<number> {
    const page = await this.api.invoke(notificationsGetNotifications, {
      pageNumber: 1,
      pageSize: 1,
      isRead: false,
    });
    return page.metadata.totalCount;
  }
}
