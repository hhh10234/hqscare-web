import { injectWorkerPageNavigation } from '../utils/worker-page-query.util';
import { DatePipe, DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { parseLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { Tag } from 'primeng/tag';
import {
  resolveWorkerPortalLabelKey,
  WORKER_PORTAL_DEFAULT_PAGE_SIZE,
  WORKER_PORTAL_TARGET_SCOPE_KEYS,
  WORKER_PORTAL_TASK_STATUS_KEYS,
  WORKER_PORTAL_TASK_TYPE_KEYS,
} from '../constants/worker-portal.constants';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';
import { WorkerCompletionPanel } from '../worker-completion-panel/worker-completion-panel';
import { WorkerHistoryPanel } from '../worker-history-panel/worker-history-panel';
import { WorkerProgressPanel } from '../worker-progress-panel/worker-progress-panel';

/**
 * Worker Task Workspace (`UC-059`..`UC-062`) displayed during an active `WorkerTask` (`8h`) session.
 * Enforces strict data minimization (no labor costs, inventory prices/stock, owner contact PII, or peer worker lists).
 */
@Component({
  selector: 'app-worker-task-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppPaginationComponent,
    Button,
    DatePipe,
    Message,
    Skeleton,
    Tab,
    TabList,
    TabPanel,
    TabPanels,
    Tabs,
    Tag,
    TranslatePipe,
    WorkerCompletionPanel,
    WorkerHistoryPanel,
    WorkerProgressPanel,
  ],
  templateUrl: './worker-task-workspace.html',
  host: {
    '(window:blur)': 'onWorkspaceBlur()',
    '(window:focus)': 'onWorkspaceReturn()',
    '(document:visibilitychange)': 'onWorkspaceReturn()',
  },
})
export class WorkerTaskWorkspace {
  private readonly navigatePage = injectWorkerPageNavigation();
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private workspaceWasAway = false;
  protected readonly facade = inject(WorkerPortalFacadeService);
  protected readonly defaultPageSize = WORKER_PORTAL_DEFAULT_PAGE_SIZE;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly activeTab = signal<string | number | undefined>('overview');

  /** Parsed `CalendarDate` local `Date` for timezone-safe `YYYY-MM-DD` task execution date rendering. */
  protected readonly parsedExecutionDate = computed<Date | null>(() => {
    const raw = this.facade.taskDetail()?.executionDate;
    return parseLocalDate(raw);
  });

  /** Localized task type label key. */
  protected readonly taskTypeKey = computed<string>(() =>
    resolveWorkerPortalLabelKey(
      WORKER_PORTAL_TASK_TYPE_KEYS,
      this.facade.taskDetail()?.taskType,
      'WorkerPortal.TaskType.RoutineCare',
    ),
  );

  /** Localized task status label key (`WorkerPortal.TaskStatus.*`). */
  protected readonly taskStatusKey = computed<string>(() =>
    resolveWorkerPortalLabelKey(
      WORKER_PORTAL_TASK_STATUS_KEYS,
      this.facade.taskDetail()?.status,
      'WorkerPortal.TaskStatus.Scheduled',
    ),
  );

  /** Localized target scope label key (`Orchard | Zone | Row | Plant`). */
  protected readonly targetScopeKey = computed<string>(() =>
    resolveWorkerPortalLabelKey(
      WORKER_PORTAL_TARGET_SCOPE_KEYS,
      this.facade.taskDetail()?.target.scope,
      'WorkerPortal.TargetScope.Orchard',
    ),
  );

  /** PrimeNG tag severity derived from current task status. */
  protected readonly taskStatusSeverity = computed<
    'info' | 'warn' | 'success' | 'danger' | 'secondary' | 'contrast'
  >(() => {
    const status = this.facade.taskDetail()?.status;
    if (status === 'Verified') {
      return 'success';
    }
    if (status === 'Completed') {
      return 'info';
    }
    if (status === 'InProgress') {
      return 'warn';
    }
    if (status === 'Cancelled') {
      return 'danger';
    }
    return 'secondary';
  });

  /** Records a departure so focus and visibility events share the same return. */
  protected onWorkspaceBlur(): void {
    this.workspaceWasAway = true;
  }

  /** Reads the visible task once after the browser leaves and then returns. */
  protected onWorkspaceReturn(): void {
    if (this.document.visibilityState === 'hidden') {
      this.onWorkspaceBlur();
      return;
    }
    if (this.workspaceWasAway) {
      this.workspaceWasAway = false;
      void this.facade.readTaskOnReturn(this.activeTab() === 'history');
    }
  }

  /**
   * Selects a workspace tab and updates completion reports when History is entered.
   * @param tab - Workspace tab value.
   */
  protected onTabChange(tab: string | number | undefined): void {
    if (this.activeTab() === tab) {
      return;
    }
    this.activeTab.set(tab);
    if (tab === 'history') {
      void this.facade.readVisibleHistory();
    }
  }

  /**
   * Opens an existing tab and moves focus to its content after it becomes visible.
   * @param tab - Tab selected by the workspace shortcut.
   * @param panel - Focusable content container in the selected tab.
   */
  protected onOpenPanel(tab: 'progress' | 'completion' | 'history', panel: HTMLElement): void {
    this.onTabChange(tab);
    afterNextRender(
      {
        write: () => {
          if (this.activeTab() === tab && panel.isConnected) {
            panel.focus();
          }
        },
      },
      { injector: this.injector },
    );
  }

  /**
   * Handles pagination change on the planned resources list (`UC-059`).
   *
   * @param {PageChangeEvent} event - Pagination change event from `<app-pagination>`.
   * @returns {Promise<void>}
   */
  protected async onResourcesPageChange(event: PageChangeEvent): Promise<void> {
    if (!this.navigatePage('Resource', event)) {
      await this.facade.loadResourcesPage(event.pageIndex + 1);
    }
  }

  /**
   * Handles pagination change on the target plants list (`UC-059`).
   *
   * @param {PageChangeEvent} event - Pagination change event from `<app-pagination>`.
   * @returns {Promise<void>}
   */
  protected async onTargetPlantsPageChange(event: PageChangeEvent): Promise<void> {
    if (!this.navigatePage('Plant', event)) {
      await this.facade.loadTargetPlantsPage(event.pageIndex + 1);
    }
  }
}
