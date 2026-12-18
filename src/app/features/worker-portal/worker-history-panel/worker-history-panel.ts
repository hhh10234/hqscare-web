import { injectWorkerPageNavigation } from '../utils/worker-page-query.util';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { TranslatePipe } from '@ngx-translate/core';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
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
  imports: [AppPaginationComponent, Button, DatePipe, Dialog, Message, Skeleton, TranslatePipe],
  templateUrl: './worker-history-panel.html',
})
export class WorkerHistoryPanel {
  private readonly navigatePage = injectWorkerPageNavigation();
  protected readonly facade = inject(WorkerPortalFacadeService);
  protected readonly defaultPageSize = WORKER_PORTAL_DEFAULT_PAGE_SIZE;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly attemptTitleKey = 'Submission #{{ordinal}}';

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
   * Opens detail view for a specific historical completion ordinal.
   *
   * @param {WorkerCompletionHistoryItemDto} item - Selected historical item.
   * @returns {Promise<void>}
   */
  protected async onOpenHistoryItem(item: WorkerCompletionHistoryItemDto): Promise<void> {
    await this.facade.openHistoryDetail(item, 1);
  }

  /**
   * Handles pagination change inside the open historical completion detail dialog.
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

  /**
   * Handles PrimeNG dialog visibility change and revokes detail `blob:` URLs on close.
   *
   * @param {boolean} visible - Next dialog open state.
   * @returns {void}
   */
  protected onDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      this.facade.closeHistoryDetail();
    }
  }
}
