import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  OnDestroy,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Drawer } from 'primeng/drawer';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import {
  CooperativeError,
  ValidatedCooperativeRecordDetail,
} from '@app/features/monitoring/models/cooperative-dashboard.model';
import { LanguageService } from '@core/i18n/language.service';

let nextCoopDrawerInstanceId = 0;

/**
 * Presentational and focus-safe drawer component presenting validated cooperative record details.
 * Implements the idempotent beginClose protocol, monitoring modal mask and container teardown
 * via MutationObserver before safely restoring focus to trigger or container fallback.
 */
@Component({
  selector: 'app-cooperative-record-detail-drawer',
  imports: [Drawer, Tag, Message, RouterLink, TranslatePipe],
  templateUrl: './cooperative-record-detail-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeRecordDetailDrawer implements OnDestroy {
  private readonly languageService = inject(LanguageService);

  /**
   * Unique instance identifier used to namespace modal masks and container classes.
   */
  readonly instanceId = `coop-detail-${++nextCoopDrawerInstanceId}`;

  /**
   * Discriminated safe cooperative record detail payload to render, or null when closed.
   */
  readonly detail = input<ValidatedCooperativeRecordDetail | null>(null);

  /**
   * Optional error payload from detail query failure.
   */
  readonly error = input<CooperativeError | null>(null);

  /**
   * True while a detail query is in flight.
   */
  readonly loading = input<boolean>(false);

  /**
   * Controls drawer open/close visibility.
   */
  readonly visible = input<boolean>(false);

  /**
   * Emitted when user closes drawer or focus teardown triggers close.
   */
  readonly drawerClose = output<void>();

  /**
   * Reactive application language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  private _isDestroyed = false;
  private _hasEverOpened = false;
  private _isClosingInProgress = false;
  private _closeGeneration = 0;
  private _savedTriggerElement: HTMLElement | null = null;
  private _cachedContainerRef: HTMLElement | null = null;
  private _cachedMaskRef: HTMLElement | null = null;
  private _hasValidOwnedRefs = false;
  private _observer: MutationObserver | null = null;

  constructor() {
    effect(() => {
      const isVisible = this.visible();
      if (isVisible) {
        this._hasEverOpened = true;
        this._hasValidOwnedRefs = false;
        this._cachedContainerRef = null;
        this._cachedMaskRef = null;
        if (this._observer) {
          this._observer.disconnect();
          this._observer = null;
        }
        this._isClosingInProgress = false;
        this._closeGeneration++;
        if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
          this._savedTriggerElement = document.activeElement;
        }
      } else if (this._hasEverOpened && !this._isClosingInProgress) {
        this.beginClose(false);
      }
    });
  }

  /**
   * Container CSS class name referencing instanceId for DOM query and ownership assertion.
   *
   * @returns {string} The scoped container CSS class.
   */
  get containerClass(): string {
    return `app-coop-record-drawer-container-${this.instanceId}`;
  }

  /**
   * Mask style map injecting instanceId custom property for modal mask ownership assertion.
   *
   * @returns {Record<string, string>} Scoped CSS custom properties.
   */
  get maskStyle(): Record<string, string> {
    return {
      '--app-coop-detail-mask-id': this.instanceId,
    };
  }

  /**
   * Teardown hook disconnecting active DOM observers.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
  }

  /**
   * Formats numeric amounts using reactive locale representation.
   *
   * @param {number | null | undefined} val - Numerical amount to format.
   * @returns {string} Formatted string.
   */
  formatNumber(val: number | null | undefined): string {
    if (val == null) {
      return '0';
    }
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(val);
  }

  /**
   * Captures the two owned DOM elements (container and modal mask) upon drawer open.
   *
   * @returns {void}
   */
  onDrawerShow(): void {
    if (typeof document === 'undefined') {
      return;
    }

    this._hasValidOwnedRefs = false;
    this._cachedContainerRef = null;
    this._cachedMaskRef = null;

    const matchingContainers = document.body.querySelectorAll(`.${this.containerClass}`);
    const matchingMasks: HTMLElement[] = [];
    for (const child of Array.from(document.body.children)) {
      if (
        child instanceof HTMLElement &&
        child.style.getPropertyValue('--app-coop-detail-mask-id').trim() === this.instanceId
      ) {
        matchingMasks.push(child);
      }
    }

    if (matchingContainers.length === 1 && matchingMasks.length === 1) {
      const container = matchingContainers[0];
      const mask = matchingMasks[0];
      if (container instanceof HTMLElement && mask instanceof HTMLElement) {
        this._cachedContainerRef = container;
        this._cachedMaskRef = mask;
        this._hasValidOwnedRefs = true;
        return;
      }
    }

    this._hasValidOwnedRefs = false;
    this._cachedContainerRef = null;
    this._cachedMaskRef = null;
  }

  /**
   * Idempotent close handler.
   *
   * @param {boolean} [emitEvent=true] - Whether to emit the drawerClose output.
   * @returns {void}
   */
  beginClose(emitEvent = true): void {
    if (this._isClosingInProgress) {
      return;
    }
    this._isClosingInProgress = true;
    const currentCloseGen = ++this._closeGeneration;

    const checkDisconnectionAndRestore = (): void => {
      if (
        this._isDestroyed ||
        currentCloseGen !== this._closeGeneration ||
        (this.visible() && !this._isClosingInProgress)
      ) {
        return;
      }

      if (!this._hasValidOwnedRefs || !this._cachedContainerRef || !this._cachedMaskRef) {
        if (this._observer) {
          this._observer.disconnect();
          this._observer = null;
        }
        this._isClosingInProgress = false;
        return;
      }

      const containerConnected = this._cachedContainerRef.isConnected;
      const maskConnected = this._cachedMaskRef.isConnected;

      if (!containerConnected && !maskConnected) {
        if (this._observer) {
          this._observer.disconnect();
          this._observer = null;
        }
        this._isClosingInProgress = false;

        if (this._savedTriggerElement?.isConnected) {
          this._savedTriggerElement.focus();
        } else {
          const fallback = document.getElementById('cooperative-dashboard-container');
          if (fallback) {
            fallback.focus();
          } else if (document.body) {
            document.body.focus();
          }
        }
      }
    };

    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
      if (this._observer) {
        this._observer.disconnect();
        this._observer = null;
      }

      this._observer = new MutationObserver(() => {
        checkDisconnectionAndRestore();
      });

      this._observer.observe(document.body, {
        childList: true,
        subtree: true,
      });

      checkDisconnectionAndRestore();
      queueMicrotask(() => {
        checkDisconnectionAndRestore();
      });
    }

    if (emitEvent) {
      this.drawerClose.emit();
    }
  }

  /**
   * Handles internal onHide event from PrimeNG Drawer.
   *
   * @returns {void}
   */
  onDrawerHide(): void {
    this.beginClose();
  }
}
