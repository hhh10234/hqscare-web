import { SafeTaskResourceDetailResponse as SafeTaskResourceDetailDto } from '@api/models/safe-task-resource-detail-response';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonDirective } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import {
  OwnerDetailError,
  ValidatedRecordDetail,
} from '@core/monitoring/models/owner-indicator.model';
import {
  formatDrawerDateOnly,
  formatDrawerRecordType,
  formatDrawerStatus,
  isDrawerRecordTypeMapped,
  isDrawerStatusMapped,
} from '@core/monitoring/utils/notification-drawer-formatting.util';
import { LanguageService } from '@core/i18n/language.service';
import {
  careObligationStatusLabel,
  careObligationLevelLabel,
  careObligationTaskRoute,
  careObligationTaskAction,
} from '@core/monitoring/utils/care-obligation-presentation.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  ownerSystemLabel,
  ownerTaskName,
} from '@app/features/overview/utils/owner-presentation.util';

let nextDrawerInstanceId = 0;

/**
 * Presentational and focus-safe drawer component presenting validated record details.
 * Implements the idempotent beginClose protocol, monitoring modal mask and container teardown
 * via MutationObserver before safely restoring focus to trigger or container fallback.
 */
@Component({
  selector: 'app-owner-record-detail-drawer',
  imports: [
    AppTableComponent,
    AppTableCellDirective,
    Drawer,
    ModalFocus,
    Tag,
    Message,
    ButtonDirective,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './owner-record-detail-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerRecordDetailDrawer implements OnDestroy {
  protected readonly obligationStatus = careObligationStatusLabel;
  protected readonly obligationLevel = careObligationLevelLabel;
  protected readonly taskRoute = careObligationTaskRoute;
  protected readonly taskAction = careObligationTaskAction;
  protected readonly obligationDate = formatDrawerDateOnly;
  protected readonly systemLabel = ownerSystemLabel;
  protected readonly taskNameKey = ownerTaskName;
  protected readonly productionSummaryRoute = ROUTE_LINKS.monitoringProductionSummary.router;

  protected readonly materialColumns: readonly AppTableColumn<SafeTaskResourceDetailDto>[] = [
    {
      kind: 'data',
      field: 'itemName',
      textSize: 'name',
      name: 'Item Name',
      translateName: true,
      bodyClass: 'font-medium text-surface-900 dark:text-surface-0',
    },
    {
      kind: 'custom',
      key: 'plannedQuantity',
      name: 'Planned',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'reservedQuantity',
      name: 'Reserved',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'actualQuantityUsed',
      name: 'Actual Used',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'returnedQuantity',
      name: 'Returned',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'damagedQuantity',
      name: 'Damaged',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
    {
      kind: 'custom',
      key: 'lostQuantity',
      name: 'Lost',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono',
    },
  ];

  private readonly hostEl = inject(ElementRef);

  /**
   * Unique instance identifier used to namespace modal masks and container classes.
   */
  readonly instanceId = `owner-detail-${++nextDrawerInstanceId}`;

  /**
   * Discriminated safe record detail payload to render, or null when closed.
   */
  readonly detail = input<ValidatedRecordDetail | null>(null);

  /**
   * Optional error payload from detail query failure.
   */
  readonly error = input<OwnerDetailError | null>(null);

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

  private readonly languageService = inject(LanguageService);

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
   * Cached container element captured on show.
   *
   * @returns {HTMLElement | null} The container reference or null.
   */
  get cachedContainerRef(): HTMLElement | null {
    return this._cachedContainerRef;
  }

  /**
   * Cached modal mask element captured on show.
   *
   * @returns {HTMLElement | null} The mask reference or null.
   */
  get cachedMaskRef(): HTMLElement | null {
    return this._cachedMaskRef;
  }

  /**
   * Whether exact 2 owned references were captured without ambiguity.
   *
   * @returns {boolean} True if references are valid and unambiguous.
   */
  get hasValidOwnedRefs(): boolean {
    return this._hasValidOwnedRefs;
  }

  /**
   * Container CSS class name referencing instanceId for DOM query and ownership assertion.
   *
   * @returns {string} The scoped container CSS class.
   */
  get containerClass(): string {
    return `app-owner-record-drawer-container-${this.instanceId}`;
  }

  /**
   * Mask style map injecting instanceId custom property for modal mask ownership assertion.
   *
   * @returns {Record<string, string>} Scoped CSS custom properties.
   */
  get maskStyle(): Record<string, string> {
    return {
      '--app-owner-detail-mask-id': this.instanceId,
    };
  }

  /**
   * Teardown hook disconnecting active DOM observers and preventing dangling callbacks.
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
   * @returns {string} Formatted string or dash.
   */
  formatNumber(val: number | null | undefined): string {
    if (val === null || val === undefined) {
      return '—';
    }
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(val);
  }

  /**
   * Checks whether record type discriminant maps to a known English translation key.
   *
   * @param {string | null | undefined} recordType - Candidate record type string.
   * @returns {boolean} True if mapped to a known translation key, false otherwise.
   */
  isRecordTypeMapped(recordType: string | null | undefined): boolean {
    return isDrawerRecordTypeMapped(recordType);
  }

  /**
   * Maps record type discriminants to English translation keys for template translation.
   *
   * @param {string | null | undefined} recordType - Wire record type.
   * @returns {string} Translation key or fallback placeholder.
   */
  formatRecordType(recordType: string | null | undefined): string {
    return formatDrawerRecordType(recordType);
  }

  /**
   * Checks whether status candidate maps to a known contextual translation key.
   *
   * @param {string | null | undefined} status - Candidate status string.
   * @param {string | null | undefined} [recordType] - Contextual record type discriminator.
   * @returns {boolean} True if mapped to a known translation key, false otherwise.
   */
  isStatusMapped(status: string | null | undefined, recordType?: string | null): boolean {
    return isDrawerStatusMapped(status, recordType);
  }

  /**
   * Maps known contextual statuses to English translation keys for template translation.
   *
   * @param {string | null | undefined} status - Candidate status wire value.
   * @param {string | null | undefined} [recordType] - Contextual record type discriminator.
   * @returns {string} Translation key or fallback placeholder.
   */
  formatStatus(status: string | null | undefined, recordType?: string | null): string {
    return formatDrawerStatus(status, recordType);
  }

  /**
   * Captures the two owned DOM elements (container and modal mask) upon drawer open.
   * Fails closed if references are missing or ambiguous per approved focus protocol.
   *
   * @returns {void}
   */
  onDrawerShow(): void {
    if (typeof document === 'undefined') {
      return;
    }

    // Clear stale ownership references on show/reopen
    this._hasValidOwnedRefs = false;
    this._cachedContainerRef = null;
    this._cachedMaskRef = null;

    const matchingContainers = document.body.querySelectorAll(`.${this.containerClass}`);
    const matchingMasks: HTMLElement[] = [];
    for (const child of Array.from(document.body.children)) {
      if (
        child instanceof HTMLElement &&
        child.style.getPropertyValue('--app-owner-detail-mask-id').trim() === this.instanceId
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

    // Fail closed if ambiguous or missing
    this._hasValidOwnedRefs = false;
    this._cachedContainerRef = null;
    this._cachedMaskRef = null;
  }

  /**
   * Idempotent close handler.
   * Attaches a MutationObserver to document.body, tracks mask & container disconnection,
   * increments close generation, and restores focus once both elements have left the DOM.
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

      // If capture failed closed or missing, abort focus restore safely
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
          const fallback = document.getElementById('owner-dashboard-container');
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

      // Immediate check + microtask for all environments
      checkDisconnectionAndRestore();
      queueMicrotask(() => {
        checkDisconnectionAndRestore();
      });
    }

    // Arm observer BEFORE emitting drawerClose
    if (emitEvent) {
      this.drawerClose.emit();
    }
  }

  /**
   * Handles internal onHide event from PrimeNG Drawer.
   * Delegates idempotently to beginClose.
   *
   * @returns {void}
   */
  onDrawerHide(): void {
    this.beginClose();
  }
}
