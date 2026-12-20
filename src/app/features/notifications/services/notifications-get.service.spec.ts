import { beforeEach, describe } from 'vitest';
import {
  type GetServiceHttpBackendContext,
  type GetServiceTestContext,
  setupGetServiceHttpBackendContext,
  setupGetServiceStandardContext,
} from './testing/notifications-get-service.test-support';
import { registerGetServiceAuthTests } from './testing/notifications-get-service-auth.test-cases';
import { registerGetServiceErrorsTests } from './testing/notifications-get-service-errors.test-cases';
import { registerGetServiceHttpTests } from './testing/notifications-get-service-http.test-cases';
import { registerGetServiceInitializationTests } from './testing/notifications-get-service-initialization.test-cases';
import { registerGetServiceLifecycleTests } from './testing/notifications-get-service-lifecycle.test-cases';
import { registerGetServiceOverlapTests } from './testing/notifications-get-service-overlap.test-cases';
import { registerGetServiceProjectionTests } from './testing/notifications-get-service-projection.test-cases';
import { registerGetServiceQueryTests } from './testing/notifications-get-service-query.test-cases';
import { registerGetServiceRefreshTests } from './testing/notifications-get-service-refresh.test-cases';

describe('NotificationsGetService with real NotificationsLoadStore', () => {
  let ctx: GetServiceTestContext;
  let httpCtx: GetServiceHttpBackendContext;

  beforeEach(() => {
    ctx = setupGetServiceStandardContext();
  });

  registerGetServiceInitializationTests(() => ctx);
  registerGetServiceErrorsTests(() => ctx);
  registerGetServiceOverlapTests(() => ctx);
  registerGetServiceAuthTests(() => ctx);
  registerGetServiceLifecycleTests(() => ctx);
  registerGetServiceQueryTests(() => ctx);
  registerGetServiceProjectionTests(() => ctx);
  registerGetServiceRefreshTests(() => ctx);
  registerGetServiceHttpTests(() => {
    httpCtx = setupGetServiceHttpBackendContext();
    return httpCtx;
  });
});

/**
 * TYPED QUERY INTENT BOUNDARY AND REACHABLE INVALID BRANCH WITNESS:
 *
 * NotificationsGetService.loadNotifications(intent) accepts a typed `NotificationQueryIntent`
 * (defaulting to `{ kind: 'load' }`) and forwards it directly to NotificationsLoadStore.beginLoad(intent).
 * The store resolves and validates the intent through `resolveNotificationQueryIntent`.
 * When numeric query parameters fail validation (e.g., pageNumber <= 0, non-integer pageNumber/pageSize,
 * or pageSize > 100), `beginLoad` returns `{ kind: 'invalid', error: ... }` without initiating an API call,
 * without incrementing the generation ticket, and without modifying active query or loading state.
 * Any preceding valid pending request retains ownership and settles normally upon completion.
 * The adapter's early return `if (begin.kind !== 'proceed') return begin;` returns the invalid outcome
 * directly to the caller, covered by explicit unit tests above.
 */
