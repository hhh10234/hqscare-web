import type { NotificationsGetNotifications$Params } from '@api/fn/notifications/notifications-get-notifications';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationFilter } from './notification-query.model';

/**
 * Required current query state used as baseline for resolving intents.
 * Single-sourced from accepted NotificationStateSnapshot query fields.
 */
export interface NotificationQueryState {
  readonly filter: NotificationFilter;
  readonly pageNumber: number;
  readonly pageSize: number;
}

/**
 * Discriminated union of user/caller query intents.
 */
export type NotificationQueryIntent =
  | {
      readonly kind: 'load';
      readonly filter?: NotificationFilter;
      readonly pageNumber?: number;
      readonly pageSize?: number;
    }
  | { readonly kind: 'set-filter'; readonly filter: NotificationFilter }
  | { readonly kind: 'set-page'; readonly pageNumber: number };

/**
 * Discriminated union representing the pure resolution outcome.
 */
export type NotificationIntentResult =
  | {
      readonly valid: true;
      readonly filter: NotificationFilter;
      readonly pageNumber: number;
      readonly pageSize: number;
      readonly params: NotificationsGetNotifications$Params;
    }
  | { readonly valid: false; readonly error: NotificationError };
