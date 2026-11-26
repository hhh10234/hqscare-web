import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { Message } from 'primeng/message';
import { LanguageService } from '@core/i18n/language.service';
import type { NotificationError } from '@app/features/monitoring/models/notification-error.model';
import type { DetailState } from '@app/features/monitoring/models/notification-open.model';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
  formatDrawerNumber,
  getDrawerErrorMessage,
  isDrawerRetryableError,
} from '@app/features/monitoring/utils/notification-drawer-formatting.util';
import { CareTaskBranchView } from './branches/notification-care-task-view';
import { CropSeasonBranchView } from './branches/notification-crop-season-view';
import { ExpectedCareBranchView } from './branches/notification-expected-care-view';
import { FindingBranchView } from './branches/notification-finding-view';
import { InputCampaignBranchView } from './branches/notification-input-campaign-view';
import { InventoryItemBranchView } from './branches/notification-inventory-item-view';
import { OutputContractBranchView } from './branches/notification-output-contract-view';
import { SeasonProductionSummaryBranchView } from './branches/notification-season-production-summary-view';
import { SupplementaryRequestBranchView } from './branches/notification-supplementary-request-view';
import { NotificationDrawerModalController } from './services/notification-drawer-modal.controller';

let nextDrawerInstanceId = 0;

/**
 * Presentational and focus-safe drawer component presenting validated notification details.
 * Implements the 7-point overlay control protocol with idempotent beginClose,
 * MutationObserver-based owned mask and container tracking, and serialized visual reopen.
 */
@Component({
  selector: 'app-notification-detail-drawer',
  imports: [
    Drawer,
    ButtonDirective,
    TranslatePipe,
    Message,
    CareTaskBranchView,
    CropSeasonBranchView,
    ExpectedCareBranchView,
    FindingBranchView,
    InputCampaignBranchView,
    InventoryItemBranchView,
    OutputContractBranchView,
    SeasonProductionSummaryBranchView,
    SupplementaryRequestBranchView,
  ],
  templateUrl: './notification-detail-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationDetailDrawer implements OnDestroy {
  private readonly languageService = inject(LanguageService);
  private readonly _modalController = new NotificationDrawerModalController();

  /**
   * Translation key for tasks with unrecorded labor cost warning.
   */
  readonly unrecordedLaborKey = '{{count}} tasks with unrecorded labor cost';

  /**
   * Unique instance identifier used to namespace modal masks and container classes.
   */
  readonly instanceId = `notif-detail-${++nextDrawerInstanceId}`;

  /**
   * Notification ID currently selected for detail display, or null when closed.
   */
  readonly selectedId = input<string | null>(null);

  /**
   * Current detail loading and availability state from open store.
   */
  readonly detailState = input<DetailState>('idle');

  /**
   * Discriminated safe branch projection corresponding to an authorized notification record.
   */
  readonly safeDetail = input<ResolvedSafeBranch | null>(null);

  /**
   * Optional error payload when detail retrieval fails.
   */
  readonly openError = input<NotificationError | null>(null);

  /**
   * True while a detail query is in flight.
   */
  readonly openLoading = input<boolean>(false);

  /**
   * Monotonic close cycle sequence identifier managed by container page.
   */
  readonly closeCycle = input<number>(0);

  /**
   * Emitted when user initiates drawer close (via X button, backdrop, or Escape).
   */
  readonly closeRequest = output<void>();

  /**
   * Emitted when user clicks retry in error state.
   */
  readonly retryRequest = output<void>();

  /**
   * Emitted when modal mask and container are fully detached from DOM for an armed close cycle.
   */
  readonly teardownComplete = output<{ closeCycle: number }>();

  /**
   * Reference to the underlying PrimeNG Drawer component instance.
   */
  private readonly primeDrawer = viewChild(Drawer);

  /**
   * Explicit visual overlay lifecycle state.
   */
  protected overlayState: 'closed' | 'open' | 'closing' = 'closed';

  /**
   * Effective visibility bound to the PrimeNG Drawer visible input.
   */
  protected effectiveVisible = signal<boolean>(false);

  private _isDestroyed = false;
  private _closeRequestEmittedThisOpenCycle = false;
  private _lastOpenedId: string | null = null;
  private _pendingVisualSelection: string | null = null;
  private _containerKeydownListener: ((event: KeyboardEvent) => void) | null = null;
  private _boundContainerRef: HTMLElement | null = null;
  private _addedContainerTabIndex = false;

  constructor() {
    effect(() => {
      const selectedId = this.selectedId();
      this.closeCycle();

      if (this._isDestroyed) {
        return;
      }

      if (selectedId !== null) {
        if (this.overlayState === 'closed') {
          this._lastOpenedId = selectedId;
          this._pendingVisualSelection = null;
          this.overlayState = 'open';
          this._closeRequestEmittedThisOpenCycle = false;
          this.effectiveVisible.set(true);
        } else if (this.overlayState === 'closing') {
          this._lastOpenedId = selectedId;
          this._pendingVisualSelection = selectedId;
        } else if (this.overlayState === 'open') {
          if (this._lastOpenedId !== selectedId) {
            this.detachScopedKeydownListener();
            this._lastOpenedId = selectedId;
            this._pendingVisualSelection = selectedId;
            this.overlayState = 'closing';
            this.armCloseCycle();
            this.effectiveVisible.set(false);
          }
        }
      } else {
        if (this.overlayState === 'open') {
          this.detachScopedKeydownListener();
          this._lastOpenedId = null;
          this._pendingVisualSelection = null;
          this.overlayState = 'closing';
          this.armCloseCycle();
          this.effectiveVisible.set(false);
        } else if (this.overlayState === 'closing') {
          this._lastOpenedId = null;
          this._pendingVisualSelection = null;
        }
      }
    });
  }

  /**
   * Scoped container CSS class name referencing instanceId for DOM query and ownership assertion.
   *
   * @returns {string} The scoped container CSS class with responsive desktop/mobile widths.
   */
  get containerClass(): string {
    return `w-full md:!w-[450px] !max-w-[100vw] app-notif-detail-drawer-container-${this.instanceId}`;
  }

  /**
   * Scoped mask style map injecting instanceId custom property for modal mask ownership assertion.
   *
   * @returns {Record<string, string>} Scoped CSS custom properties.
   */
  get maskStyle(): Record<string, string> {
    return {
      '--app-notif-detail-mask-id': this.instanceId,
    };
  }

  /**
   * Cached container element captured on show.
   *
   * @returns {HTMLElement | null} The container reference or null.
   */
  get cachedContainerRef(): HTMLElement | null {
    return this._modalController.capturedContainer;
  }

  /**
   * Cached modal mask element captured on show.
   *
   * @returns {HTMLElement | null} The mask reference or null.
   */
  get cachedMaskRef(): HTMLElement | null {
    return this._modalController.capturedMask;
  }

  /**
   * Whether exact 2 owned references were captured without ambiguity.
   *
   * @returns {boolean} True if references are valid and unambiguous.
   */
  get hasValidOwnedRefs(): boolean {
    return this._modalController.hasValidOwnedRefs;
  }

  /**
   * Current overlay state for testing assertions.
   *
   * @returns {'closed' | 'open' | 'closing'} The current overlay state.
   */
  get currentOverlayState(): 'closed' | 'open' | 'closing' {
    return this.overlayState;
  }

  /**
   * Current effective visibility for testing assertions.
   *
   * @returns {boolean} The effective visibility signal value.
   */
  get isEffectiveVisible(): boolean {
    return this.effectiveVisible();
  }

  /**
   * Reference to the underlying PrimeNG Drawer component instance for testing inspection.
   *
   * @returns {Drawer | undefined} The Drawer instance or undefined.
   */
  get primeDrawerRef(): Drawer | undefined {
    return this.primeDrawer();
  }

  /**
   * Reference to the container element currently bound to the capture keydown listener.
   *
   * @returns {HTMLElement | null} The bound container element or null.
   */
  get boundContainerRef(): HTMLElement | null {
    return this._boundContainerRef;
  }

  /**
   * Whether the capture keydown listener is currently active on the container.
   *
   * @returns {boolean} True if the listener is active, false otherwise.
   */
  get isContainerKeydownListenerActive(): boolean {
    return this._containerKeydownListener !== null;
  }

  /**
   * Teardown hook disconnecting active DOM observers, finalizing owned mask, and cleaning up state.
   */
  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }
    this._isDestroyed = true;
    this.detachScopedKeydownListener();
    this._pendingVisualSelection = null;
    this._lastOpenedId = null;
    this._modalController.destroy(this.primeDrawer());
    this.overlayState = 'closed';
  }

  /**
   * Captures the two owned DOM elements (container and modal mask) upon drawer open.
   * Fails closed if references are missing or ambiguous per approved focus protocol.
   * Attaches scoped capture keydown listener and moves initial focus to close control or container.
   */
  onDrawerShow(): void {
    if (this._isDestroyed || this.overlayState !== 'open' || typeof document === 'undefined') {
      return;
    }
    const captured = this._modalController.captureOwnedRefs(
      this.instanceId,
      this.primeDrawer() ?? null,
    );
    if (!captured || !this._modalController.capturedContainer) {
      this.detachScopedKeydownListener();
      return;
    }

    const container = this._modalController.capturedContainer;

    // Bind CAPTURE listener before setting focus
    this.attachScopedKeydownListener(container);

    // Initial focus resolution: preference to enabled close button in header, fallback to container
    const closeControl = container.querySelector<HTMLElement>(
      '[data-pc-section="pcclosebutton"] button:not([disabled]), button.p-drawer-close-button:not([disabled]), [data-pc-section="header"] button:not([disabled])',
    );

    if (closeControl) {
      closeControl.focus();
    } else {
      if (!container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1');
        this._addedContainerTabIndex = true;
      }
      container.focus();
    }
  }

  /**
   * Idempotent close handler.
   * Arms close cycle, updates overlayState to 'closing', sets effectiveVisible to false,
   * and emits closeRequest at most once per open cycle if user-initiated.
   *
   * @param isUserInitiated - Whether the close was initiated by user action (defaults to true).
   */
  beginClose(isUserInitiated = true): void {
    if (this._isDestroyed || this.overlayState === 'closed') {
      return;
    }

    this.detachScopedKeydownListener();

    if (this.overlayState === 'open') {
      this.overlayState = 'closing';
      this.armCloseCycle();
      this.effectiveVisible.set(false);

      if (isUserInitiated && !this._closeRequestEmittedThisOpenCycle) {
        this._closeRequestEmittedThisOpenCycle = true;
        this.closeRequest.emit();
      }
    } else if (this.overlayState === 'closing') {
      if (isUserInitiated && !this._closeRequestEmittedThisOpenCycle) {
        this._closeRequestEmittedThisOpenCycle = true;
        this.closeRequest.emit();
      }
    }
  }

  /**
   * Handler for PrimeNG Drawer onHide event.
   */
  onPrimeDrawerHide(): void {
    this.beginClose(true);
  }

  /**
   * Handler for PrimeNG Drawer visibleChange event.
   *
   * @param visible - New visibility state emitted by PrimeNG Drawer.
   */
  onVisibleChange(visible: boolean): void {
    if (!visible) {
      this.beginClose(true);
    }
  }

  /**
   * Formats numeric amounts using reactive locale representation, preserving numeric 0.
   *
   * @param val - Numerical amount to format.
   * @returns {string} Formatted localized string or placeholder.
   */
  formatNumber(val: number | null | undefined): string {
    return formatDrawerNumber(val, this.languageService.currentLang());
  }

  /**
   * Formats wire YYYY-MM-DD or date-only string without timezone shifting.
   *
   * @param val - Wire date string.
   * @returns {string} Formatted dd/MM/yyyy date string or placeholder.
   */
  formatDateOnly(val: string | null | undefined): string {
    return formatDrawerDateOnly(val);
  }

  /**
   * Formats ISO date time string to localized dd/MM/yyyy HH:mm in Vietnam time.
   *
   * @param isoString - ISO formatted timestamp string.
   * @returns {string} Formatted date time or placeholder.
   */
  formatDateTime(isoString: string | null | undefined): string {
    return formatDrawerDateTime(isoString);
  }

  /**
   * Maps safe error variant to translation key.
   *
   * @param error - The error payload.
   * @returns {string} Translation key for the error message.
   */
  getErrorMessage(error: NotificationError | null): string {
    return getDrawerErrorMessage(error);
  }

  /**
   * Determines if the error variant supports retry.
   *
   * @param error - The error payload.
   * @returns {boolean} True if retry is permitted.
   */
  isRetryableError(error: NotificationError | null): boolean {
    return isDrawerRetryableError(error);
  }

  /**
   * Arms a closing cycle with captured immutable token, elements, and Drawer instance.
   * Delegates observation to modal controller and settles completion or pending reopen.
   */
  private armCloseCycle(): void {
    const cycleToken = this.closeCycle();
    const armed = this._modalController.armCloseCycle(cycleToken, (capturedCycle) => {
      if (this._isDestroyed) {
        return;
      }
      this.detachScopedKeydownListener();
      this.overlayState = 'closed';
      const hasPendingReopen = this._pendingVisualSelection !== null;
      if (!hasPendingReopen) {
        this.teardownComplete.emit({ closeCycle: capturedCycle });
      } else {
        this.checkAndProcessPendingReopen();
      }
    });

    if (!armed) {
      this.detachScopedKeydownListener();
      this.overlayState = 'closed';
      this.checkAndProcessPendingReopen();
    }
  }

  /**
   * Processes a pending visual reopen request if one was queued while closing.
   */
  private checkAndProcessPendingReopen(): void {
    if (this._isDestroyed || this.overlayState !== 'closed') {
      return;
    }
    const pending = this._pendingVisualSelection;
    if (pending !== null) {
      this._pendingVisualSelection = null;
      this.overlayState = 'open';
      this._closeRequestEmittedThisOpenCycle = false;
      this.effectiveVisible.set(true);
    }
  }

  /**
   * Binds the scoped capture keydown listener to intercept Escape key events before child or bubble handlers.
   *
   * @param container - The owned drawer container element.
   */
  private attachScopedKeydownListener(container: HTMLElement): void {
    this.detachScopedKeydownListener();
    this._boundContainerRef = container;
    this._containerKeydownListener = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.beginClose(true);
      }
    };
    container.addEventListener('keydown', this._containerKeydownListener, { capture: true });
  }

  /**
   * Detaches the scoped capture keydown listener and restores any dynamically added tabindex on the container.
   */
  private detachScopedKeydownListener(): void {
    if (this._boundContainerRef) {
      if (this._addedContainerTabIndex) {
        this._boundContainerRef.removeAttribute('tabindex');
        this._addedContainerTabIndex = false;
      }
      if (this._containerKeydownListener) {
        this._boundContainerRef.removeEventListener('keydown', this._containerKeydownListener, {
          capture: true,
        });
      }
    }
    this._containerKeydownListener = null;
    this._boundContainerRef = null;
    this._addedContainerTabIndex = false;
  }
}
