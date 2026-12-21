import { injectWorkerPageNavigation } from '../utils/worker-page-query.util';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  untracked,
} from '@angular/core';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { TranslatePipe } from '@ngx-translate/core';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { WORKER_PORTAL_DEFAULT_PAGE_SIZE } from '../constants/worker-portal.constants';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';

/**
 * Displays current completion summary and historical completion/rework iterations (`UC-062`, `FE-WP-013`).
 * Renders private photos strictly via Bearer `Blob` object URLs and enforces `X-History-RowVersion` continuity.
 */
@Component({
  selector: 'app-worker-history-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppPaginationComponent, Button, DatePipe, Message, Skeleton, TranslatePipe],
  templateUrl: './worker-history-panel.html',
})
export class WorkerHistoryPanel implements OnDestroy {
  private readonly navigatePage = injectWorkerPageNavigation();
  protected readonly facade = inject(WorkerPortalFacadeService);
  protected readonly defaultPageSize = WORKER_PORTAL_DEFAULT_PAGE_SIZE;
  protected readonly photoCountKey = 'Photos: {{count}}';
  protected readonly attemptTitleKey = 'Submission #{{ordinal}}';

  protected readonly firstPage = computed(() => this.facade.historyMeta().pageNumber === 1);
  protected readonly entries = computed(() => {
    const unique = new Map(this.facade.historyItems().map((item) => [item.historyOrdinal, item]));
    return [...unique.values()].sort((a, b) => b.historyOrdinal - a.historyOrdinal);
  });
  protected readonly confirmedAbsent = computed(
    () =>
      this.facade.currentCompletionAbsent() &&
      !this.facade.currentCompletion() &&
      !this.facade.currentCompletionLoading() &&
      !this.facade.currentCompletionError() &&
      !this.facade.historyLoading() &&
      !this.facade.historyError() &&
      !!this.facade.historyRowVersion(),
  );
  protected readonly empty = computed(
    () =>
      this.firstPage() &&
      this.confirmedAbsent() &&
      this.facade.historyMeta().totalCount === 0 &&
      !this.entries().length,
  );
  protected readonly errors = computed(() => {
    const current = this.facade.currentCompletionError();
    const history = this.facade.historyError();
    const keys = new Set([current?.messageKey, history?.messageKey]);
    return [...keys]
      .filter((key) => key !== undefined)
      .map((key) => ({
        key,
        current:
          current !== null &&
          current.messageKey === key &&
          this.facade.canRetryWorkspaceRead(current),
        history:
          history !== null &&
          history.messageKey === key &&
          this.facade.canRetryWorkspaceRead(history),
      }));
  });

  private openedVersion: string | null = null;
  private generation = this.facade.session.sessionGeneration();
  private taskId = this.facade.session.taskPrincipal()?.taskId;

  constructor() {
    effect(() => {
      const generation = this.facade.session.sessionGeneration();
      const taskId = this.facade.session.taskPrincipal()?.taskId;
      if (generation !== this.generation || taskId !== this.taskId) {
        this.generation = generation;
        this.taskId = taskId;
        this.openedVersion = null;
      }
      if (!taskId || !this.firstPage()) return;
      const newest = this.entries()[0];
      if (!newest || !this.confirmedAbsent()) return;
      const version = this.facade.historyRowVersion();
      if (this.openedVersion === version) return;
      if (this.facade.selectedHistoryDetail()) {
        this.openedVersion = version;
        return;
      }
      if (this.writePending()) return;
      untracked(() => void this.requestDetail(newest));
    });
  }

  ngOnDestroy(): void {
    if (this.facade.selectedHistoryDetail()) this.facade.closeHistoryDetail();
  }

  /**
   * Retries only eligible reads represented by this message.
   * @param current - Whether to retry the current report.
   * @param history - Whether to retry the history page.
   */
  protected retry(current: boolean, history: boolean): void {
    if (current && !this.facade.currentCompletionLoading())
      void this.facade.retryCurrentCompletionRead();
    if (history && !this.facade.historyLoading()) void this.facade.retryHistoryRead();
  }

  /**
   * Handles pagination change on current completion protected photos.
   *
   * @param {PageChangeEvent} event - Pagination change event.
   * @returns {Promise<void>}
   */
  protected async onCurrentPhotoPageChange(event: PageChangeEvent): Promise<void> {
    if (!this.navigatePage('CurrentPhoto', event)) {
      await this.facade.loadCurrentCompletionPhotosPage(event.pageIndex + 1);
    }
  }

  /**
   * Handles pagination change on the completion history list preserving `X-History-RowVersion`.
   *
   * @param {PageChangeEvent} event - Pagination change event.
   * @returns {Promise<void>}
   */
  protected async onHistoryPageChange(event: PageChangeEvent): Promise<void> {
    if (!this.navigatePage('History', event)) {
      await this.facade.loadCompletionHistoryPage(event.pageIndex + 1);
    }
  }

  /**
   * Toggles inline details for a specific historical completion ordinal.
   *
   * @param {WorkerCompletionHistoryItemDto} item - Selected historical item.
   * @returns {Promise<void>} Resolves after closing or requesting the selected report.
   */
  protected async onOpenHistoryItem(item: WorkerCompletionHistoryItemDto): Promise<void> {
    if (this.facade.selectedHistoryDetail()?.item.historyOrdinal === item.historyOrdinal) {
      this.openedVersion = this.facade.historyRowVersion();
      this.facade.closeHistoryDetail();
      return;
    }
    if (!this.writePending()) await this.requestDetail(item);
  }

  /**
   * Tracks the write guards used by the facade.
   * @returns Whether a write prevents detail reads.
   */
  private writePending(): boolean {
    return (
      this.facade.progressSubmitting() ||
      this.facade.completeSubmitting() ||
      this.facade.photoQueue().some((photo) => photo.status === 'uploading')
    );
  }

  /**
   * Records only requests accepted synchronously by the facade.
   * @param item - Report to open.
   * @returns The pending detail read.
   */
  private requestDetail(item: WorkerCompletionHistoryItemDto): Promise<void> {
    const pending = this.facade.openHistoryDetail(item, 1);
    if (this.facade.selectedHistoryDetail()?.item === item) {
      this.openedVersion = this.facade.historyRowVersion();
    }
    return pending;
  }

  /**
   * Handles pagination change inside the open historical completion detail.
   *
   * @param {PageChangeEvent} event - Pagination change event.
   * @returns {Promise<void>}
   */
  protected async onHistoryDetailPhotoPageChange(event: PageChangeEvent): Promise<void> {
    const detail = this.facade.selectedHistoryDetail();
    if (!detail) {
      return;
    }
    await this.facade.openHistoryDetail(detail.item, event.pageIndex + 1);
  }
}
