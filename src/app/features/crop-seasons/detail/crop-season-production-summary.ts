import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryGradeItemResponse as SeasonProductionSummaryGradeItemDto } from '@api/models/season-production-summary-grade-item-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { SeasonProductionSummaryPreviewGradeResponse as SeasonProductionSummaryPreviewGradeDto } from '@api/models/season-production-summary-preview-grade-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { merge, startWith, switchMap } from 'rxjs';
import { CROP_SEASON_SKELETON_ROWS } from '@core/crop-seasons/constants/crop-season.constants';
import {
  CropSeasonFailure,
  ProductionSummaryViewState,
} from '@core/crop-seasons/models/crop-season.model';
import { formatCropSeasonCalendarDate } from '@core/crop-seasons/utils/crop-season.util';

const GRADE_COLUMN_KEYS = ['Grade', 'Quantity', 'Percentage'] as const;

/**
 * Presentation card for viewing a published season production summary,
 * previewing harvest grade aggregates, and confirming publication (`UC-087`).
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
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
  ],
  templateUrl: './crop-season-production-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonProductionSummary {
  private readonly translate = inject(TranslateService);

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

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...GRADE_COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  /** Grade table column configuration for published summaries. */
  protected readonly publishedColumns = computed<
    readonly AppTableColumn<SeasonProductionSummaryGradeItemDto>[]
  >(() => {
    const labels = this.columnLabels();
    return [
      { kind: 'custom', name: this.labelFor(labels, 'Grade'), key: 'gradeName' },
      { kind: 'custom', name: this.labelFor(labels, 'Quantity'), key: 'quantity', align: 'end' },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Percentage'),
        key: 'percentage',
        align: 'end',
      },
    ];
  });

  /** Grade table column configuration for preview summaries. */
  protected readonly previewColumns = computed<
    readonly AppTableColumn<SeasonProductionSummaryPreviewGradeDto>[]
  >(() => {
    const labels = this.columnLabels();
    return [
      { kind: 'custom', name: this.labelFor(labels, 'Grade'), key: 'gradeName' },
      { kind: 'custom', name: this.labelFor(labels, 'Quantity'), key: 'quantity', align: 'end' },
      {
        kind: 'custom',
        name: this.labelFor(labels, 'Percentage'),
        key: 'percentage',
        align: 'end',
      },
    ];
  });

  /**
   * Computes a stable row identifier for published summary grade breakdown rows.
   *
   * @param row - Published production summary grade DTO.
   * @returns {string} Unique grade item identifier.
   */
  protected readonly publishedRowKeyFn = (row: SeasonProductionSummaryGradeItemDto): string =>
    row.id || row.harvestGradeId;

  /**
   * Computes a stable row identifier for preview summary grade breakdown rows.
   *
   * @param row - Preview production summary grade DTO.
   * @returns {string} Unique harvest grade identifier.
   */
  protected readonly previewRowKeyFn = (row: SeasonProductionSummaryPreviewGradeDto): string =>
    row.harvestGradeId || row.gradeName;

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

  /**
   * Safely extracts a translated table heading from a translation dictionary object.
   *
   * @param labels - Emitted dictionary from TranslateService.
   * @param key - Column English header key.
   * @returns {string} Translated column header label.
   */
  private labelFor(labels: unknown, key: string): string {
    if (typeof labels === 'object' && labels !== null && !Array.isArray(labels)) {
      const value = Object.getOwnPropertyDescriptor(labels, key)?.value;
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }
}
