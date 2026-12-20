import { buildNotificationsQueryParams } from './notification-query.util';
import type { NotificationFilter } from '../models/notification-query.model';
import type {
  NotificationIntentResult,
  NotificationQueryIntent,
  NotificationQueryState,
} from '../models/notification-intent.model';

/**
 * Resolves a caller query intent against the current query state into either valid API params or a local validation error.
 *
 * @param current - Required current query baseline state.
 * @param intent - Discriminated query intent to resolve.
 * @returns {NotificationIntentResult} Dispatched NotificationIntentResult containing either validated query params or local validation error.
 */
export function resolveNotificationQueryIntent(
  current: NotificationQueryState,
  intent: NotificationQueryIntent,
): NotificationIntentResult {
  let targetFilter: NotificationFilter;
  let targetPage: number;
  let targetSize: number;

  switch (intent.kind) {
    case 'load':
      targetFilter = intent.filter !== undefined ? intent.filter : current.filter;
      targetPage =
        intent.pageNumber !== undefined
          ? intent.pageNumber
          : intent.filter !== undefined && intent.filter !== current.filter
            ? 1
            : current.pageNumber;
      targetSize = intent.pageSize !== undefined ? intent.pageSize : current.pageSize;
      break;
    case 'set-filter':
      targetFilter = intent.filter;
      targetPage = 1;
      targetSize = current.pageSize;
      break;
    case 'set-page':
      targetFilter = current.filter;
      targetPage = intent.pageNumber;
      targetSize = current.pageSize;
      break;
  }

  const params = buildNotificationsQueryParams(targetFilter, targetPage, targetSize);
  if (params === null || targetSize > 100) {
    return {
      valid: false,
      error: {
        kind: 'validation',
        errorCode: null,
        traceId: null,
        validationErrors: [{ field: 'pagination', code: 'invalid' }],
      },
    };
  }

  return {
    valid: true,
    filter: targetFilter,
    pageNumber: targetPage,
    pageSize: targetSize,
    params,
  };
}
