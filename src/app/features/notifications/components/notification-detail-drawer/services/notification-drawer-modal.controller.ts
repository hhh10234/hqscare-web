import { Injectable } from '@angular/core';

/**
 * Structural contract for PrimeNG Drawer modal instance required by controller.
 */
export interface PrimeDrawerModalTarget {
  destroyModal(): void;
  mask?: HTMLElement | null;
}

/**
 * Controller encapsulating PrimeNG Drawer modal DOM capture, MutationObserver lifecycle,
 * and detachment coordination for notification detail drawer.
 */
@Injectable()
export class NotificationDrawerModalController {
  private _capturedContainer: HTMLElement | null = null;
  private _capturedMask: HTMLElement | null = null;
  private _capturedPrimeDrawer: PrimeDrawerModalTarget | null = null;
  private _hasValidOwnedRefs = false;
  private _observerGeneration = 0;
  private _currentCloseCycle = 0;
  private _observer: MutationObserver | null = null;
  private _isDestroyed = false;

  /**
   * Cached container element captured during onDrawerShow.
   *
   * @returns {HTMLElement | null} Scoped container element or null.
   */
  get capturedContainer(): HTMLElement | null {
    return this._capturedContainer;
  }

  /**
   * Cached modal mask element captured during onDrawerShow.
   *
   * @returns {HTMLElement | null} Scoped mask element or null.
   */
  get capturedMask(): HTMLElement | null {
    return this._capturedMask;
  }

  /**
   * Cached PrimeNG Drawer instance reference.
   *
   * @returns {Drawer | null} Captured Drawer instance or null.
   */
  get capturedPrimeDrawer(): PrimeDrawerModalTarget | null {
    return this._capturedPrimeDrawer;
  }

  /**
   * Whether exact 2 owned references (container and mask) were validated without ambiguity.
   *
   * @returns {boolean} True if references are unambiguously valid.
   */
  get hasValidOwnedRefs(): boolean {
    return this._hasValidOwnedRefs;
  }

  /**
   * Whether controller has been destroyed.
   *
   * @returns {boolean} True if destroyed.
   */
  get isDestroyed(): boolean {
    return this._isDestroyed;
  }

  /**
   * Captures the two owned DOM elements (container and modal mask) upon drawer open.
   * Validates exact 1:1 ownership matching instanceId, failing closed on ambiguity.
   *
   * @param instanceId - Scoped unique identifier for the drawer instance.
   * @param primeDrawer - Reference to the PrimeNG Drawer component instance.
   * @returns {boolean} True if valid owned references were captured.
   */
  captureOwnedRefs(instanceId: string, primeDrawer: PrimeDrawerModalTarget | null): boolean {
    if (this._isDestroyed || typeof document === 'undefined') {
      this.clearRefs();
      return false;
    }

    this.clearRefs();
    this._capturedPrimeDrawer = primeDrawer;

    const matchingContainers = document.body.querySelectorAll(
      `.app-notif-detail-drawer-container-${instanceId}`,
    );
    const matchingMasks: HTMLElement[] = [];
    for (const child of Array.from(document.body.children)) {
      if (
        child instanceof HTMLElement &&
        child.style.getPropertyValue('--app-notif-detail-mask-id').trim() === instanceId
      ) {
        matchingMasks.push(child);
      }
    }

    if (matchingContainers.length === 1 && matchingMasks.length === 1) {
      const container = matchingContainers[0];
      const mask = matchingMasks[0];
      if (container instanceof HTMLElement && mask instanceof HTMLElement) {
        this._capturedContainer = container;
        this._capturedMask = mask;
        this._hasValidOwnedRefs = true;
        return true;
      }
    }

    this.clearRefs();
    return false;
  }

  /**
   * Arms close cycle observer tracking container and mask detachment from DOM.
   * Dispatches the single onDetached completion callback when mask element is detached.
   *
   * @param cycleToken - Monotonic close cycle sequence identifier.
   * @param onDetached - Single completion callback invoked when DOM elements are fully detached.
   * @returns {boolean} True if active observation was armed; false if no valid refs exist.
   */
  armCloseCycle(cycleToken: number, onDetached: (closeCycle: number) => void): boolean {
    this._currentCloseCycle = cycleToken;
    const capturedCycle = cycleToken;
    const capturedGeneration = ++this._observerGeneration;

    const capturedContainer = this._capturedContainer;
    const capturedMask = this._capturedMask;
    const capturedPrimeDrawer = this._capturedPrimeDrawer;
    const hasValidRefs = this._hasValidOwnedRefs && !!capturedContainer && !!capturedMask;

    let cycleCompleted = false;

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    if (!hasValidRefs) {
      this.clearRefs();
      return false;
    }

    const checkDisconnection = (): void => {
      if (
        this._isDestroyed ||
        cycleCompleted ||
        this._currentCloseCycle !== capturedCycle ||
        this._observerGeneration !== capturedGeneration
      ) {
        return;
      }

      const containerConnected = capturedContainer.isConnected;
      if (containerConnected) {
        return;
      }

      let ownershipMismatch = false;
      if (
        capturedPrimeDrawer &&
        capturedPrimeDrawer.mask &&
        capturedPrimeDrawer.mask !== capturedMask
      ) {
        ownershipMismatch = true;
      }

      if (ownershipMismatch) {
        return;
      }

      if (
        this._currentCloseCycle === capturedCycle &&
        this._observerGeneration === capturedGeneration
      ) {
        if (capturedPrimeDrawer && capturedPrimeDrawer.mask === capturedMask) {
          try {
            capturedPrimeDrawer.destroyModal();
          } catch {
            // Ignore modal destruction errors
          }
        }
        if (capturedMask.isConnected && capturedMask.parentNode) {
          try {
            capturedMask.parentNode.removeChild(capturedMask);
          } catch {
            // Ignore DOM removal errors during modal teardown
          }
        }
      }

      const maskConnected = capturedMask.isConnected;
      if (!maskConnected) {
        cycleCompleted = true;
        if (this._observer) {
          this._observer.disconnect();
          this._observer = null;
        }

        this.clearRefs();
        onDetached(capturedCycle);
      }
    };

    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
      this._observer = new MutationObserver(() => {
        checkDisconnection();
      });
      this._observer.observe(document.body, { childList: true, subtree: true });

      checkDisconnection();
      queueMicrotask(() => {
        checkDisconnection();
      });
    }

    return true;
  }

  /**
   * Resets captured container and mask references and invalidates validity flag.
   */
  clearRefs(): void {
    this._capturedContainer = null;
    this._capturedMask = null;
    this._capturedPrimeDrawer = null;
    this._hasValidOwnedRefs = false;
  }

  /**
   * Disconnects DOM observers, cleans up modal references, and marks controller destroyed.
   *
   * @param currentDrawer - Optional active PrimeNG Drawer instance to finalize modal on.
   */
  destroy(currentDrawer?: PrimeDrawerModalTarget | null): void {
    if (this._isDestroyed) {
      return;
    }

    this._isDestroyed = true;
    this._observerGeneration++;

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    const mask = this._capturedMask;
    if (currentDrawer && mask && currentDrawer.mask === mask) {
      try {
        currentDrawer.destroyModal();
      } catch {
        // Ignore modal destroy errors during component teardown
      }
      if (mask.isConnected && mask.parentNode) {
        try {
          mask.parentNode.removeChild(mask);
        } catch {
          // Ignore DOM removal errors during teardown
        }
      }
    }

    this.clearRefs();
  }
}
