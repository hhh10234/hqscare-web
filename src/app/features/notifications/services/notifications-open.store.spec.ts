import { beforeEach, describe } from 'vitest';
import {
  type OpenStoreTestContext,
  setupOpenStoreTestContext,
} from './testing/notifications-open-store.test-support';
import { registerOpenStoreEnvelopeValidationTests } from './testing/notifications-open-store-envelope.test-cases';
import { registerOpenStoreErrorHandlingTests } from './testing/notifications-open-store-errors.test-cases';
import { registerOpenStoreGuardTests } from './testing/notifications-open-store-guards.test-cases';
import { registerOpenStoreInitializationTests } from './testing/notifications-open-store-initialization.test-cases';
import { registerOpenStoreLifecycleTests } from './testing/notifications-open-store-lifecycle.test-cases';
import { registerOpenStoreSingleFlightTests } from './testing/notifications-open-store-overlap.test-cases';
import { registerOpenStoreRebindingTests } from './testing/notifications-open-store-race.test-cases';

describe('NotificationsOpenStore', () => {
  let ctx: OpenStoreTestContext;

  beforeEach(() => {
    ctx = setupOpenStoreTestContext();
  });

  registerOpenStoreInitializationTests(() => ctx);
  registerOpenStoreGuardTests(() => ctx);
  registerOpenStoreSingleFlightTests(() => ctx);
  registerOpenStoreRebindingTests(() => ctx);
  registerOpenStoreEnvelopeValidationTests(() => ctx);
  registerOpenStoreErrorHandlingTests(() => ctx);
  registerOpenStoreLifecycleTests(() => ctx);
});
