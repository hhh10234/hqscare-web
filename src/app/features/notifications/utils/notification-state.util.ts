import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationFilter } from '../models/notification-query.model';
import type { NotificationStateSnapshot } from '../models/notification-state.model';

/**
 * Creates an initial idle notification state snapshot with default pagination and fresh context token.
 *
 * @returns {NotificationStateSnapshot} Fresh idle NotificationStateSnapshot instance.
 */
export function createIdleNotificationSnapshot(): NotificationStateSnapshot {
  return {
    contextToken: {},
    filter: 'All',
    pageNumber: 1,
    pageSize: 20,
    loading: false,
    notificationsPage: null,
    error: null,
  };
}

/**
 * Transitions state to loading for a new query, preserving context token and clearing stale page data.
 *
 * @param prev - Previous state snapshot.
 * @param filter - Desired notification filter.
 * @param pageNumber - Validated page number.
 * @param pageSize - Validated page size.
 * @returns {NotificationStateSnapshot} New NotificationStateSnapshot in loading state.
 */
export function transitionToLoading(
  prev: NotificationStateSnapshot,
  filter: NotificationFilter,
  pageNumber: number,
  pageSize: number,
): NotificationStateSnapshot {
  return {
    contextToken: prev.contextToken,
    filter,
    pageNumber,
    pageSize,
    loading: true,
    notificationsPage: null,
    error: null,
  };
}

/**
 * Transitions state to success upon receiving page data from server, preserving context and query parameters.
 *
 * @param prev - Previous state snapshot.
 * @param pageData - Paginated list of notifications returned from API.
 * @returns {NotificationStateSnapshot} New NotificationStateSnapshot in success state with exact page data reference.
 */
export function transitionToSuccess(
  prev: NotificationStateSnapshot,
  pageData: PaginatedListOfNotificationDto,
): NotificationStateSnapshot {
  return {
    contextToken: prev.contextToken,
    filter: prev.filter,
    pageNumber: prev.pageNumber,
    pageSize: prev.pageSize,
    loading: false,
    notificationsPage: pageData,
    error: null,
  };
}

/**
 * Transitions state to error upon request failure, clearing stale page data while preserving context and query parameters.
 *
 * @param prev - Previous state snapshot.
 * @param error - Sanitized and normalized NotificationError.
 * @returns {NotificationStateSnapshot} New NotificationStateSnapshot in error state.
 */
export function transitionToError(
  prev: NotificationStateSnapshot,
  error: NotificationError,
): NotificationStateSnapshot {
  return {
    contextToken: prev.contextToken,
    filter: prev.filter,
    pageNumber: prev.pageNumber,
    pageSize: prev.pageSize,
    loading: false,
    notificationsPage: null,
    error,
  };
}
