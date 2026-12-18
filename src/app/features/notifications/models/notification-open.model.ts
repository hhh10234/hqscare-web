import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';

/**
 * Reactive state machine state for selected notification detail presentation.
 */
export type DetailState = 'idle' | 'loading' | 'available' | 'unavailable' | 'error';

/**
 * Trusted notification open target containing identity and reference metadata.
 */
export type NotificationOpenTarget = Pick<
  NotificationDto,
  'id' | 'isRead' | 'referenceRecordType' | 'referenceRecordId'
>;
