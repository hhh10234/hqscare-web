import { afterEach, beforeEach, describe } from 'vitest';
import {
  type DrawerTestContext,
  setupDrawerTestContext,
  teardownDrawerTestContext,
} from './testing/notification-drawer.test-support';
import { registerDrawerErrorsTests } from './testing/notification-drawer-errors.test-cases';
import { registerDrawerGuardsTests } from './testing/notification-drawer-ownership.test-cases';
import { registerDrawerInitializationTests } from './testing/notification-drawer-render.test-cases';
import { registerDrawerLifecycleTests } from './testing/notification-drawer-lifecycle.test-cases';
import { registerDrawerProjectionTests } from './testing/notification-drawer-render-02.test-cases';

describe('NotificationDetailDrawer', () => {
  let ctx: DrawerTestContext;

  beforeEach(async () => {
    ctx = await setupDrawerTestContext();
  });

  afterEach(() => {
    teardownDrawerTestContext(ctx);
  });

  registerDrawerInitializationTests(() => ctx);
  registerDrawerErrorsTests(() => ctx);
  registerDrawerGuardsTests(() => ctx);
  registerDrawerLifecycleTests(() => ctx);
  registerDrawerProjectionTests(() => ctx);
});
