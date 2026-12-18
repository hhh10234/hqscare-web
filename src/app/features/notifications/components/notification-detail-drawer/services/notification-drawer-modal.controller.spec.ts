import { describe, expect, it, vi } from 'vitest';
import {
  NotificationDrawerModalController,
  type PrimeDrawerModalTarget,
} from './notification-drawer-modal.controller';

describe('NotificationDrawerModalController', () => {
  function createMockDrawer(maskElement?: HTMLElement): PrimeDrawerModalTarget {
    return {
      destroyModal: vi.fn(),
      mask: maskElement,
    };
  }

  it('initializes with null references and invalid refs state', () => {
    const controller = new NotificationDrawerModalController();
    expect(controller.capturedContainer).toBeNull();
    expect(controller.capturedMask).toBeNull();
    expect(controller.capturedPrimeDrawer).toBeNull();
    expect(controller.hasValidOwnedRefs).toBe(false);
    expect(controller.isDestroyed).toBe(false);
  });

  it('fails capture when matching elements are missing or ambiguous', () => {
    const controller = new NotificationDrawerModalController();
    const result = controller.captureOwnedRefs('test-id-1', null);
    expect(result).toBe(false);
    expect(controller.hasValidOwnedRefs).toBe(false);

    // Create 2 containers (ambiguous)
    const c1 = document.createElement('div');
    c1.className = 'app-notif-detail-drawer-container-ambig';
    const c2 = document.createElement('div');
    c2.className = 'app-notif-detail-drawer-container-ambig';
    document.body.appendChild(c1);
    document.body.appendChild(c2);

    const m = document.createElement('div');
    m.style.setProperty('--app-notif-detail-mask-id', 'ambig');
    document.body.appendChild(m);

    expect(controller.captureOwnedRefs('ambig', null)).toBe(false);

    c1.remove();
    c2.remove();
    m.remove();
  });

  it('successfully captures exact 1:1 matching container and mask', () => {
    const controller = new NotificationDrawerModalController();
    const instanceId = 'test-inst-123';

    const container = document.createElement('div');
    container.className = `app-notif-detail-drawer-container-${instanceId}`;
    const mask = document.createElement('div');
    mask.style.setProperty('--app-notif-detail-mask-id', instanceId);

    document.body.appendChild(container);
    document.body.appendChild(mask);

    const drawer = createMockDrawer(mask);
    const captured = controller.captureOwnedRefs(instanceId, drawer);

    expect(captured).toBe(true);
    expect(controller.hasValidOwnedRefs).toBe(true);
    expect(controller.capturedContainer).toBe(container);
    expect(controller.capturedMask).toBe(mask);
    expect(controller.capturedPrimeDrawer).toBe(drawer);

    container.remove();
    mask.remove();
  });

  it('armCloseCycle returns false when no valid refs exist', () => {
    const controller = new NotificationDrawerModalController();
    const onDetachedSpy = vi.fn();

    const armed = controller.armCloseCycle(1, onDetachedSpy);
    expect(armed).toBe(false);
    expect(onDetachedSpy).not.toHaveBeenCalled();
  });

  it('arms close cycle and invokes onDetached when mask is disconnected', async () => {
    const controller = new NotificationDrawerModalController();
    const instanceId = 'test-inst-detach';

    const container = document.createElement('div');
    container.className = `app-notif-detail-drawer-container-${instanceId}`;
    const mask = document.createElement('div');
    mask.style.setProperty('--app-notif-detail-mask-id', instanceId);

    document.body.appendChild(container);
    document.body.appendChild(mask);

    const drawer = createMockDrawer(mask);
    controller.captureOwnedRefs(instanceId, drawer);

    const onDetachedSpy = vi.fn();
    const armed = controller.armCloseCycle(42, onDetachedSpy);
    expect(armed).toBe(true);

    // Disconnect container first
    container.remove();
    // Allow mutation observer/microtask to process
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(drawer.destroyModal).toHaveBeenCalled();
    // Now disconnect mask
    mask.remove();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(onDetachedSpy).toHaveBeenCalledWith(42);
    expect(controller.hasValidOwnedRefs).toBe(false);
    expect(controller.capturedContainer).toBeNull();
    expect(controller.capturedMask).toBeNull();
  });

  it('cleans up and destroys modal on destroy()', () => {
    const controller = new NotificationDrawerModalController();
    const instanceId = 'test-inst-destroy';

    const container = document.createElement('div');
    container.className = `app-notif-detail-drawer-container-${instanceId}`;
    const mask = document.createElement('div');
    mask.style.setProperty('--app-notif-detail-mask-id', instanceId);

    document.body.appendChild(container);
    document.body.appendChild(mask);

    const drawer = createMockDrawer(mask);
    controller.captureOwnedRefs(instanceId, drawer);

    controller.destroy(drawer);

    expect(controller.isDestroyed).toBe(true);
    expect(drawer.destroyModal).toHaveBeenCalled();
    expect(controller.hasValidOwnedRefs).toBe(false);

    if (container.isConnected) container.remove();
    if (mask.isConnected) mask.remove();
  });
});
