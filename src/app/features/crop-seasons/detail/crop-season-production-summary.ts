import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { CROP_SEASON_SKELETON_ROWS } from '@core/crop-seasons/constants/crop-season.constants';
import {
  CropSeasonFailure,
  ProductionSummaryViewState,
} from '@core/crop-seasons/models/crop-season.model';
import { formatCropSeasonCalendarDate } from '@core/crop-seasons/utils/crop-season.util';

/**
 * Presentation card for viewing a published season production summary,
 * previewing the harvested total, and confirming publication (`UC-087`).
 */
@Component({
  selector: 'app-crop-season-production-summary',
  imports: [
    DatePipe,
    DecimalPipe,
    TranslatePipe,
    Button,
    Dialog,
    ModalFocus,
    Message,
    Skeleton,
    Tag,
  ],
  templateUrl: './crop-season-production-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonProductionSummary {
  readonly state = input.required<ProductionSummaryViewState>();
  readonly summary = input<SeasonProductionSummaryDto | null>(null);
  readonly preview = input<SeasonProductionSummaryPreviewDto | null>(null);
  readonly error = input<CropSeasonFailure | null>(null);
  readonly previewLoading = input<boolean>(false);
  readonly publishing = input<boolean>(false);
  readonly publishConfirmVisible = input<boolean>(false);

  readonly retryLoad = output<void>();
  readonly previewRequested = output<void>();
  readonly openPublishConfirm = output<void>();
  readonly confirmPublish = output<void>();
  readonly cancelPublish = output<void>();

  protected readonly skeletonRows = CROP_SEASON_SKELETON_ROWS;

  /**
   * Formats a backend calendar date string safely without timezone shifts.
   *
   * @param dateStr - Backend `YYYY-MM-DD` date string.
   * @returns {string} Formatted `dd/MM/yyyy` text or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCropSeasonCalendarDate(dateStr);
  }

  /**
   * Handles PrimeNG dialog visibility updates and cancels confirmation when dismissed.
   *
   * @param visible - Updated visibility emitted by `p-dialog`.
   * @returns {void}
   */
  protected onDialogVisibleChange(visible: boolean): void {
    if (!visible && !this.publishing()) {
      this.cancelPublish.emit();
    }
  }
}
