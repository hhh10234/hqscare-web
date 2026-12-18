import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationFilter } from './notification-query.model';

/**
 * Immutable snapshot of notification query state, active pagination, and current data/error status.
 */
export interface NotificationStateSnapshot {
  readonly contextToken: object;
  readonly filter: NotificationFilter;
  readonly pageNumber: number;
  readonly pageSize: number;
  readonly loading: boolean;
  readonly notificationsPage: PaginatedListOfNotificationDto | null;
  readonly error: NotificationError | null;
}
