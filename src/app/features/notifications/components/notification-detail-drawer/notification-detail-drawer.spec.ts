import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('focuses only the owned drawer shell and keeps Escape scoped to it', async () => {
    const { fixture, host, getDrawerInstance } = ctx;
    const entered = vi.fn();
    document.addEventListener('focusin', entered);

    try {
      host.selectedId.set('notif-shell-focus');
      await fixture.whenStable();
      const drawer = getDrawerInstance();
      const shell = drawer.cachedContainerRef;
      if (!shell) throw new Error('Expected the owned drawer container');

      expect(drawer.hasValidOwnedRefs).toBe(true);
      expect(shell.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(shell);
      expect(entered.mock.calls.map(([event]) => event.target)).toEqual([shell]);

      const escape = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      shell.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(true);
      expect(host.closeRequestEmitted).toBe(true);
      expect(drawer.currentOverlayState).toBe('closing');
      expect(drawer.isContainerKeydownListenerActive).toBe(false);
    } finally {
      document.removeEventListener('focusin', entered);
    }
  });

  it('keeps opener focus if container ownership is ambiguous at open', async () => {
    const { fixture, host, getDrawerInstance } = ctx;
    const drawer = getDrawerInstance();
    const duplicate = document.createElement('div');
    duplicate.className = `app-notif-detail-drawer-container-${drawer.instanceId}`;
    const opener = document.createElement('button');
    document.body.append(duplicate, opener);

    try {
      opener.focus();
      host.selectedId.set('notif-ambiguous-shell');
      await fixture.whenStable();

      expect(drawer.isEffectiveVisible).toBe(true);
      expect(drawer.hasValidOwnedRefs).toBe(false);
      expect(drawer.isContainerKeydownListenerActive).toBe(false);
      expect(document.activeElement).toBe(opener);
    } finally {
      duplicate.remove();
      opener.remove();
    }
  });
});
