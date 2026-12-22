import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { NotificationFilter } from '../models/notification-query.model';

/**
 * Builds strongly typed query parameters for the notifications list API.
 *
 * @param filter - Notification read-state filter ('All' | 'Unread' | 'Read').
 * @param pageNumber - Optional 1-based page number (must be a finite positive integer).
 * @param pageSize - Optional page size (must be a finite positive integer).
 * @returns {NotificationsGetNotifications$Params | null} Strongly typed query parameters object, or null if any provided numeric parameter is invalid.
 */
export function buildNotificationsQueryParams(
  filter: NotificationFilter,
  pageNumber?: number,
  pageSize?: number,
): NotificationsGetNotifications$Params | null {
  if (pageNumber !== undefined && (!Number.isInteger(pageNumber) || pageNumber <= 0)) {
    return null;
  }
  if (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize <= 0)) {
    return null;
  }

  const params: NotificationsGetNotifications$Params = {};

  if (pageNumber !== undefined) {
    params.pageNumber = pageNumber;
  }
  if (pageSize !== undefined) {
    params.pageSize = pageSize;
  }

  if (filter === 'Unread') {
    params.isRead = false;
  } else if (filter === 'Read') {
    params.isRead = true;
  }
  // When filter === 'All', isRead property is completely omitted

  return params;
}
