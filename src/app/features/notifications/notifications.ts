import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Dialog } from 'primeng/dialog';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { NotificationDeleteService } from './services/notification-delete.service';
import { normalizeNotificationError } from './utils/notification-error.util';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { DevSampleBanner } from '@app/composition/monitoring/dev-sample-banner/dev-sample-banner';
import { NotificationDetailDrawer } from './components/notification-detail-drawer/notification-detail-drawer';
import {
  SYNTHETIC_NOTIFICATION_ITEMS,
  SYNTHETIC_NOTIFICATIONS_PAGE,
  SYNTHETIC_OWNER_RECORD_DETAIL,
} from '@core/monitoring/fixtures/monitoring-synthetic-data';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { DetailState, NotificationOpenTarget } from './models/notification-open.model';
import type { NotificationFilter } from './models/notification-query.model';
import type { ResolvedSafeBranch } from './models/notification-safe-branch.model';
import { MonitoringDevSampleService } from '@core/monitoring/services/monitoring-dev-sample.service';
import { NotificationsGetService } from './services/notifications-get.service';
import { NotificationsLoadStore } from './services/notifications-load.store';
import { NotificationsOpenStore } from './services/notifications-open.store';
import {
  formatNotificationPageDateTime,
  getNotificationEventTypeName,
  getNotificationPageErrorMessage,
  isNotificationEventTypeMapped,
  isNotificationPageRetryableError,
} from './utils/notification-page-presentation.util';
import { outputNotificationText } from './utils/output-notification-text.util';

/**
 * Generates synthetic safe branch projection matching notification reference record type in DEV-ONLY sample mode.
 *
 * @param {NotificationDto} notification - Selected notification record.
 * @returns {ResolvedSafeBranch} Corresponding safe branch projection.
 */
function getSyntheticSampleSafeBranch(notification: NotificationDto): ResolvedSafeBranch {
  switch (notification.referenceRecordType) {
    case 'InputCampaign':
      return {
        recordType: 'InputCampaign',
        recordId: notification.referenceRecordId ?? 'camp-01',
        status: 'Active',
        title: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu',
        payload: {
          id: notification.referenceRecordId ?? 'camp-01',
          campaignName: 'Chiến dịch thu mua Xoài Cát Hòa Lộc xuất khẩu',
          status: 'Active',
          startDate: '2026-10-01',
          endDate: '2026-12-31',
          itemsCount: 2,
          items: [],
        },
      };
    case 'CropSeason':
      return {
        recordType: 'CropSeason',
        recordId: notification.referenceRecordId ?? 'dev-season-2025-published',
        status: 'Completed',
        title: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
        payload: {
          id: notification.referenceRecordId ?? 'dev-season-2025-published',
          seasonName: 'Mùa Xoài Cát Hòa Lộc 2025 (Chính vụ)',
          status: 'Completed',
          startDate: '2025-01-15',
          endDate: '2025-06-25',
          zoneId: '00000000-0000-0000-0000-000000000001',
          zoneName: 'Khu A',
        },
      };
    case 'CareTask':
    default:
      return {
        recordType: 'CareTask',
        recordId: notification.referenceRecordId ?? 'sample-task-01',
        status: 'InProgress',
        title: 'Tưới nước và bón phân hữu cơ đợt 2',
        payload: {
          ...SYNTHETIC_OWNER_RECORD_DETAIL.careTask,
          id: notification.referenceRecordId ?? 'sample-task-01',
          taskName: 'Tưới nước và bón phân hữu cơ đợt 2',
          status: 'InProgress',
          executionDate: '2026-11-25',
        },
      };
  }
}

/**
 * Smart container page coordinating notification queries, filter controls,
 * pagination, and focus management across drawer open/close cycles.
 * Seamlessly isolates DEV-ONLY sample mode from live backend APIs.
 */
@Component({
  selector: 'app-notifications',
  imports: [
    RouterLink,
    AppFilterComponent,
    DevSampleBanner,
    NotificationDetailDrawer,
    ButtonDirective,
    Button,
    Dialog,
    ModalFocus,
    TranslatePipe,
    Message,
  ],
  templateUrl: './notifications.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onDeleteEscape($event)' },
  providers: [NotificationsGetService, NotificationsLoadStore, NotificationsOpenStore],
})
export class Notifications implements OnInit, OnDestroy {
  readonly facade = inject(NotificationsGetService);
  readonly devSampleService = inject(MonitoringDevSampleService);
  private readonly listRoute = injectListRouteQuery();
  protected readonly recordId = isRecordId;
  protected readonly seasonList = ROUTE_LINKS.orchardCropSeasons.router;
  private readonly router = inject(Router, { optional: true });
  private readonly activeRoute = inject(ActivatedRoute, { optional: true });
  private readonly routed =
    !!this.router && !!this.activeRoute && this.activeRoute !== this.router.routerState.root;
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly deletion = inject(NotificationDeleteService);
  private readonly messages = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly inbox = computed(() => ({
    epoch: this.authService.sessionEpoch(),
    role: this.authService.role(),
    state: this.authService.sessionState(),
    sample: this.devSampleService.isSampleModeActive(),
  }));
  protected readonly deleteTarget = linkedSignal({
    source: this.inbox,
    computation: (): NotificationDto | null => null,
  });
  protected readonly deleting = linkedSignal({
    source: this.inbox,
    computation: (): string | null => null,
  });
  protected readonly unreadTotal = signal<number | null>(null);

  /**
   * Tracks local filter selection in DEV-ONLY sample mode, bound to mode and session epoch.
   */
  readonly sampleFilter = linkedSignal<readonly [boolean, number], 'all' | 'unread' | 'read'>({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => 'all',
  });

  /**
   * Tracks local notifications list with interactive read settlement in DEV-ONLY sample mode.
   */
  readonly sampleNotifications = linkedSignal<
    readonly [boolean, number],
    readonly NotificationDto[]
  >({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => SYNTHETIC_NOTIFICATION_ITEMS.map((item) => ({ ...item })),
  });

  /**
   * Tracks simulated notification selection in DEV-ONLY sample mode, bound to mode and session epoch.
   */
  readonly sampleSelectedNotification = linkedSignal<
    readonly [boolean, number],
    NotificationDto | null
  >({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => null,
  });

  /**
   * Currently active UI filter tab derived directly from sample filter or facade filter state.
   */
  readonly activeFilter = computed<'all' | 'unread' | 'read'>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return this.sampleFilter();
    }
    const storeFilter = this.facade.filter();
    return storeFilter === 'Unread' ? 'unread' : storeFilter === 'Read' ? 'read' : 'all';
  });

  /**
   * Effective notifications page, filtering synthetic data in sample mode.
   */
  readonly notificationsPage = computed<PaginatedListOfNotificationDto | null>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const filter = this.sampleFilter();
      const items = this.sampleNotifications().filter((it) => {
        if (filter === 'unread') {
          return !it.isRead;
        }
        if (filter === 'read') {
          return it.isRead;
        }
        return true;
      });
      return {
        ...SYNTHETIC_NOTIFICATIONS_PAGE,
        items,
        totalCount: items.length,
        metadata: {
          ...SYNTHETIC_NOTIFICATIONS_PAGE.metadata,
          totalCount: items.length,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      };
    }
    return this.facade.notificationsPage();
  });

  /**
   * Overall loading state for notification page list.
   */
  readonly loading = computed<boolean>(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.facade.loading();
  });

  /**
   * Operational error state for notification page list.
   */
  readonly error = computed<NotificationError | null>(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.facade.error();
  });

  /**
   * Refresh loading indicator for background sync.
   */
  readonly refreshLoading = computed<boolean>(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.facade.refreshLoading();
  });

  /**
   * Refresh error banner for background sync.
   */
  readonly refreshError = computed<NotificationError | null>(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.facade.refreshError();
  });

  /**
   * Currently selected notification ID.
   */
  readonly selectedId = computed<string | null>(() => {
    return this.devSampleService.isSampleModeActive()
      ? (this.sampleSelectedNotification()?.id ?? null)
      : this.facade.selectedId();
  });

  /**
   * Detail state for drawer presentation.
   */
  readonly detailState = computed<DetailState>(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleSelectedNotification()
        ? 'available'
        : 'idle'
      : this.facade.detailState();
  });

  /**
   * Safe branch projection for drawer presentation.
   */
  readonly safeDetail = computed<ResolvedSafeBranch | null>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const selected = this.sampleSelectedNotification();
      return selected ? getSyntheticSampleSafeBranch(selected) : null;
    }
    return this.facade.safeDetail();
  });

  /**
   * Open error payload for drawer.
   */
  readonly openError = computed<NotificationError | null>(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.facade.openError();
  });

  /**
   * Open loading indicator for drawer.
   */
  readonly openLoading = computed<boolean>(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.facade.openLoading();
  });

  /**
   * Monotonically increasing close cycle sequence identifier.
   */
  closeCycleSequence = 0;

  /**
   * Currently pending close cycle token awaiting teardown completion.
   */
  pendingCloseCycle: number | null = null;

  /**
   * Reason for the drawer close transition, governing focus restoration behavior.
   */
  closeReason: 'user-dismiss' | 'context-reset' | null = null;

  /**
   * Captured trigger element that initiated notification open, used for focus restoration.
   */
  activeTriggerElement: HTMLElement | null = null;

  /**
   * Frozen 4-tuple target descriptor for the currently selected notification.
   */
  currentOpenTarget: NotificationOpenTarget | null = null;

  private _isDestroyed = false;
  private _lastAuthState: string | null = null;
  private _lastAuthRole: string | null = null;
  private routeQuery: { filter: NotificationFilter; pageNumber: number; pageSize: number } | null =
    null;
  private _lastAuthEpoch: number | null = null;
  private _previousSampleMode: boolean | null = null;

  constructor() {
    effect((cleanup) => {
      const page = this.notificationsPage();
      this.unreadTotal.set(null);
      if (!page || this.inbox().sample) return;
      if (this.activeFilter() === 'unread') {
        this.unreadTotal.set(page.metadata.totalCount);
        return;
      }
      let active = true;
      cleanup(() => {
        active = false;
      });
      void this.deletion.unreadTotal().then(
        (total) => {
          if (active && page === this.notificationsPage()) this.unreadTotal.set(total);
        },
        () => {
          // Leave the optional count hidden when the query fails.
        },
      );
    });

    // Watch sample mode transitions to invalidate live requests upon entry and reload live context upon exit (R1)
    effect(() => {
      const isSample = this.devSampleService.isSampleModeActive();
      if (this._previousSampleMode === null) {
        this._previousSampleMode = isSample;
        return;
      }
      if (!this._previousSampleMode && isSample) {
        // Entry into SAMPLE mode: close selection/drawer, clear transient live state and sample selections
        this._previousSampleMode = isSample;
        this.closeReason = 'context-reset';
        this.currentOpenTarget = null;
        this.activeTriggerElement = null;
        this.pendingCloseCycle = null;
        this.sampleSelectedNotification.set(null);
        this.facade.clear();
      } else if (this._previousSampleMode && !isSample) {
        // Exit from SAMPLE mode: reset sample state and reload authoritative notifications
        this._previousSampleMode = isSample;
        this.closeReason = 'context-reset';
        this.currentOpenTarget = null;
        this.activeTriggerElement = null;
        this.pendingCloseCycle = null;
        this.sampleSelectedNotification.set(null);
        this.facade.closeSelection();
        void this.facade.loadNotifications({ kind: 'load', ...this.routeQuery });
      } else {
        this._previousSampleMode = isSample;
      }
    });

    effect(() => {
      const state = this.authService.sessionState();
      const role = this.authService.role();
      const epoch = this.authService.sessionEpoch();

      if (this._lastAuthState !== null) {
        if (
          state !== this._lastAuthState ||
          role !== this._lastAuthRole ||
          epoch !== this._lastAuthEpoch
        ) {
          this.closeReason = 'context-reset';
          this.currentOpenTarget = null;
          this.activeTriggerElement = null;
          this.pendingCloseCycle = null;
          this.sampleSelectedNotification.set(null);
        }
      }

      this._lastAuthState = state;
      this._lastAuthRole = role;
      this._lastAuthEpoch = epoch;

      if (state !== 'authenticated') {
        this.closeReason = 'context-reset';
        this.currentOpenTarget = null;
        this.activeTriggerElement = null;
        this.pendingCloseCycle = null;
        this.sampleSelectedNotification.set(null);
      }
    });
  }

  /**
   * Component initialization lifecycle hook loading initial notifications.
   */
  ngOnInit(): void {
    if (this.routed) {
      this.listRoute.watch((params) => {
        const value = readSingleListParam(params, 'Status');
        const filter = value === 'Unread' || value === 'Read' ? value : 'All';
        const rawSize = readSingleListParam(params, 'PageSize') ?? '';
        const pageSize = /^[1-9]\d?$|^100$/.test(rawSize) ? Number(rawSize) : 20;
        const pageNumber =
          readListPageIndex(readSingleListParam(params, 'PageNumber'), pageSize) + 1;
        const previous = this.routeQuery;
        if (
          previous?.filter === filter &&
          previous.pageNumber === pageNumber &&
          previous.pageSize === pageSize
        )
          return;
        this.routeQuery = { filter, pageNumber, pageSize };
        if (!this.devSampleService.isSampleModeActive()) {
          this.closeReason = 'context-reset';
          this.currentOpenTarget = null;
          if (previous) this.facade.closeSelection();
          void this.facade.loadNotifications({ kind: 'load', filter, pageNumber, pageSize });
        }
      });
    } else if (!this.devSampleService.isSampleModeActive()) {
      void this.facade.loadNotifications({ kind: 'load' });
    }
  }

  /**
   * Component teardown lifecycle hook clearing DOM element and selection references.
   */
  ngOnDestroy(): void {
    this._isDestroyed = true;
    this.activeTriggerElement = null;
    this.currentOpenTarget = null;
    this.closeReason = null;
    this.pendingCloseCycle = null;
    this.sampleSelectedNotification.set(null);
  }

  /**
   * Handles filter tab change, resetting selection without stealing focus and triggering new query.
   *
   * @param {'all' | 'unread' | 'read'} filter - Selected filter tab.
   */
  onFilterChange(filter: 'all' | 'unread' | 'read'): void {
    if (this.activeFilter() === filter) {
      return;
    }
    this.closeReason = 'context-reset';
    this.currentOpenTarget = null;

    if (this.devSampleService.isSampleModeActive()) {
      this.sampleFilter.set(filter);
      this.sampleSelectedNotification.set(null);
      return;
    }

    const queryFilter: NotificationFilter =
      filter === 'unread' ? 'Unread' : filter === 'read' ? 'Read' : 'All';
    if (this.routed) {
      this.listRoute.update({
        Status: queryFilter === 'All' ? null : queryFilter,
        PageNumber: null,
      });
    } else {
      this.facade.closeSelection();
      void this.facade.loadNotifications({ kind: 'set-filter', filter: queryFilter });
    }
  }

  /**
   * Handles pagination page number change, resetting selection and loading target page.
   *
   * @param {number} newPage - Target 1-based page number.
   */
  onPageChange(newPage: number): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    this.closeReason = 'context-reset';
    this.currentOpenTarget = null;
    if (this.routed) {
      if (
        !Number.isSafeInteger(newPage) ||
        newPage < 1 ||
        newPage * (this.routeQuery?.pageSize ?? 20) > 2_147_483_647
      )
        return;
      this.listRoute.update({ PageNumber: newPage, PageSize: this.routeQuery?.pageSize ?? 20 });
    } else {
      this.facade.closeSelection();
      void this.facade.loadNotifications({ kind: 'set-page', pageNumber: newPage });
    }
  }

  /**
   * Retries notification list loading after an initial or query failure.
   */
  onRetryLoad(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    this.closeReason = 'context-reset';
    this.currentOpenTarget = null;
    this.facade.closeSelection();
    void this.facade.loadNotifications({ kind: 'load' });
  }

  /**
   * Retries notification list loading after an internal background refresh error.
   */
  onRetryRefresh(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    this.closeReason = 'context-reset';
    this.currentOpenTarget = null;
    this.facade.closeSelection();
    void this.facade.loadNotifications({ kind: 'load' });
  }

  /**
   * Confirm deletion only for a row still owned by the current live inbox.
   * @param item - Selected list entry.
   */
  protected confirmDelete(item: NotificationDto): void {
    const inbox = this.inbox();
    if (
      inbox.sample ||
      inbox.state !== 'authenticated' ||
      this.deleting() ||
      this.selectedId() ||
      this.deleteTarget() ||
      !this.facade.notificationsPage()?.items.includes(item)
    )
      return;
    this.deleteTarget.set(item);
  }

  /**
   * Keep Escape inside the active deletion prompt.
   * @param event - Document keyboard event.
   */
  protected onDeleteEscape(event: Event): void {
    if (!this.deleteTarget()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.cancelDelete();
  }

  /** Dismiss only an unanswered prompt. */
  protected cancelDelete(): void {
    if (this.deleteTarget() && !this.deleting()) this.deleteTarget.set(null);
  }

  /** Revalidate the inbox selection before starting a single deletion. */
  protected acceptDelete(): void {
    const item = this.deleteTarget();
    if (!item || this._isDestroyed || this.deleting()) return;
    if (this.selectedId() || !this.facade.notificationsPage()?.items.includes(item)) {
      this.cancelDelete();
      return;
    }
    void this.deleteNotification(item.id);
  }

  /**
   * Reload the current query after deletion or a stale selection.
   * @param id - Confirmed notification identifier.
   * @returns {Promise<void>} Resolves when the mutation and list reload settle.
   */
  private async deleteNotification(id: string): Promise<void> {
    const inbox = this.inbox();
    this.deleting.set(id);
    try {
      try {
        await this.deletion.remove(id, () => !this._isDestroyed && inbox === this.inbox());
        if (this._isDestroyed || inbox !== this.inbox()) return;
        this.messages.add({
          severity: 'success',
          summary: this.translate.instant('Notification deleted.'),
        });
      } catch (raw) {
        if (this._isDestroyed || inbox !== this.inbox()) return;
        const error = normalizeNotificationError(raw);
        if (error.kind === 'discarded' || error.kind === 'handled' || error.kind === 'timeout')
          return;
        const status = error.kind === 'http' ? error.status : null;
        const key =
          status === 404
            ? 'The notification was not found.'
            : status === 409
              ? 'Data conflict. Refresh the data and review your selection before trying again.'
              : 'Unable to delete this notification.';
        this.messages.add({ severity: 'error', summary: this.translate.instant(key) });
        if (status !== 404 && status !== 409) return;
      }
      const result = await this.facade.loadNotifications();
      if (this._isDestroyed || inbox !== this.inbox() || result.kind !== 'success') return;
      const { metadata, items } = result.page;
      if (!items.length && metadata.pageNumber > 1) {
        this.onPageChange(Math.max(1, Math.min(metadata.pageNumber - 1, metadata.totalPages)));
      }
    } finally {
      if (inbox === this.inbox()) {
        this.deleteTarget.set(null);
        this.deleting.set(null);
      }
    }
  }

  /**
   * Opens detail for the selected notification row, capturing the trigger element without type cast.
   * In DEV-ONLY sample mode, executes local state transition without calling backend API.
   *
   * @param {NotificationDto} item - The notification record to open.
   * @param {MouseEvent} event - Click event originating from the row trigger button.
   */
  onOpen(item: NotificationDto, event: MouseEvent): void {
    if (this.deleting() || this.deleteTarget()) return;
    this.activeTriggerElement =
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null;

    if (this.devSampleService.isSampleModeActive()) {
      this.sampleNotifications.update((list) =>
        list.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      this.sampleSelectedNotification.set({ ...item, isRead: true });
      this.closeCycleSequence++;
      this.pendingCloseCycle = this.closeCycleSequence;
      this.closeReason = null;
      return;
    }

    const target: NotificationOpenTarget = Object.freeze({
      id: item.id,
      isRead: item.isRead,
      referenceRecordType: item.referenceRecordType,
      referenceRecordId: item.referenceRecordId,
    });
    this.currentOpenTarget = target;
    this.closeCycleSequence++;
    this.pendingCloseCycle = this.closeCycleSequence;
    this.closeReason = null;
    void this.facade.openNotification(target);
  }

  /**
   * Handles drawer close initiated by user action, delegating to facade and arming focus restoration.
   */
  onCloseRequest(): void {
    this.closeReason = 'user-dismiss';
    this.pendingCloseCycle = this.closeCycleSequence;
    this.currentOpenTarget = null;

    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedNotification.set(null);
      return;
    }

    this.facade.closeSelection();
  }

  /**
   * Consumes teardown completion emitted by drawer, restoring focus only for user-dismiss actions.
   *
   * @param {{ closeCycle: number }} event - Disconnection completion payload with cycle token.
   */
  onTeardownComplete(event: { closeCycle: number }): void {
    if (this._isDestroyed) {
      return;
    }
    if (this.selectedId() !== null) {
      return;
    }
    if (this.pendingCloseCycle === null || this.pendingCloseCycle !== event.closeCycle) {
      return;
    }
    this.pendingCloseCycle = null;
    const reason = this.closeReason;
    this.closeReason = null;

    if (reason === 'user-dismiss') {
      if (this.activeTriggerElement && this.activeTriggerElement.isConnected) {
        this.activeTriggerElement.focus();
      } else if (typeof document !== 'undefined') {
        const fallback = document.getElementById('notificationsListContainer');
        if (fallback instanceof HTMLElement) {
          fallback.focus();
        }
      }
    }
  }

  /**
   * Retries detail retrieval for the current selection after validating row reference identity.
   */
  onRetryDetail(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    const target = this.currentOpenTarget;
    if (!target) {
      return;
    }
    if (this.facade.selectedId() !== target.id) {
      this.closeReason = 'context-reset';
      this.currentOpenTarget = null;
      this.facade.closeSelection();
      return;
    }
    const page = this.facade.notificationsPage();
    const matchingItem = page?.items.find((it) => it.id === target.id);
    if (
      !matchingItem ||
      matchingItem.referenceRecordType !== target.referenceRecordType ||
      matchingItem.referenceRecordId !== target.referenceRecordId
    ) {
      this.closeReason = 'context-reset';
      this.currentOpenTarget = null;
      this.facade.closeSelection();
      return;
    }
    void this.facade.openNotification(target);
  }

  /**
   * Determines whether the event type maps to a known/intentionally mapped translatable label.
   *
   * @param {string | null | undefined} eventType - The raw wire event type identifier.
   * @returns {boolean} True if event type has a known/intentionally mapped translation key, false if unmapped raw string.
   */
  isEventTypeNameMapped(eventType: string | null | undefined): boolean {
    return isNotificationEventTypeMapped(eventType);
  }

  /**
   * Maps wire event type to localized translation key with plain-text fallback.
   *
   * @param eventType - The raw wire event type identifier.
   * @returns {string} Translation key or raw fallback.
   */
  getEventTypeName(eventType: string | null | undefined): string {
    return getNotificationEventTypeName(eventType);
  }

  /**
   * Text of a notification; output coordination sentences are translated from the stored English.
   *
   * @param {{ eventType?: string | null; content: string }} item - Notification row.
   * @returns {string} Text to display.
   */
  getContent(item: { readonly eventType?: string | null; readonly content: string }): string {
    return outputNotificationText(item.eventType, item.content, (key, params) =>
      String(this.translate.instant(key, params)),
    );
  }

  /**
   * Maps NotificationError variant to user-facing translation key.
   *
   * @param error - The error payload.
   * @returns {string} Translation key.
   */
  getErrorMessage(error: NotificationError | null): string {
    return getNotificationPageErrorMessage(error);
  }

  /**
   * Determines if the error variant supports retry.
   *
   * @param error - The error payload.
   * @returns {boolean} True if retry is permitted.
   */
  isRetryableError(error: NotificationError | null): boolean {
    return isNotificationPageRetryableError(error);
  }

  /**
   * Formats ISO timestamp string to localized dd/MM/yyyy HH:mm in Vietnam time.
   *
   * @param isoString - ISO formatted timestamp string.
   * @returns {string} Formatted localized date time string or placeholder.
   */
  formatDateTime(isoString: string | null | undefined): string {
    return formatNotificationPageDateTime(isoString);
  }
}
