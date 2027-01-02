import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { PublishedSeasonSummaryResponse as PublishedSeasonSummaryDto } from '@api/models/published-season-summary-response';
import { UnpublishedOrchardSummaryResponse as UnpublishedOrchardSummaryDto } from '@api/models/unpublished-orchard-summary-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { LanguageService } from '@core/i18n/language.service';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * Presentational component rendering published season summaries and unpublished orchards.
 * Enables cooperatives to audit shared production outputs across member orchards.
 */
@Component({
  selector: 'app-cooperative-published-table',
  imports: [
    ButtonIcon,
    Tooltip,
    TranslatePipe,
    AppTableComponent,
    AppTableCellDirective,
    ButtonDirective,
    Tag,
    Skeleton,
  ],
  templateUrl: './cooperative-published-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativePublishedTable {
  protected readonly columns: readonly AppTableColumn<PublishedSeasonSummaryDto>[] = [
    {
      kind: 'data',
      field: 'seasonName',
      textSize: 'name',
      name: 'Season Name',
      translateName: true,
      bodyClass: 'font-medium',
    },
    {
      kind: 'data',
      field: 'orchardName',
      textSize: 'name',
      name: 'Orchard Name',
      translateName: true,
    },
    {
      kind: 'custom',
      key: 'yield',
      name: 'Total Yield (kg)',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono font-bold',
    },
    {
      kind: 'custom',
      key: 'publicationDate',
      name: 'Publication Date',
      translateName: true,
      bodyClass: 'text-surface-600 dark:text-surface-400',
    },
    { kind: 'custom', key: 'actions', name: 'Action', translateName: true, align: 'center' },
  ];

  private readonly languageService = inject(LanguageService);

  /**
   * Reactive language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  /**
   * Bounded published season summaries.
   */
  readonly publishedSummaries = input<readonly PublishedSeasonSummaryDto[]>([]);

  /**
   * Bounded unpublished orchards.
   */
  readonly unpublishedOrchards = input<readonly UnpublishedOrchardSummaryDto[]>([]);

  /**
   * Loading state from parent dashboard.
   */
  readonly loading = input<boolean>(false);

  /**
   * Emitted when user selects a published summary row.
   */
  readonly selectSummary = output<PublishedSeasonSummaryDto>();

  /**
   * Emitted when user clicks "View All Summaries".
   */
  readonly viewAllSummaries = output<void>();

  /**
   * Emitted when user clicks "View All Unpublished".
   */
  readonly viewAllUnpublished = output<void>();

  /** Formats a published calendar date without applying a timezone conversion.
   * @param value - Publication date supplied by the API.
   * @returns Calendar date in dd/MM/yyyy format or the existing missing-value placeholder.
   */
  protected formatDate(value: string | null | undefined): string {
    return formatDrawerDateOnly(value);
  }

  /**
   * Formats quantity number using active locale.
   *
   * @param {number} qty - Yield quantity in kg.
   * @returns {string} Formatted number string.
   */
  formatKg(qty: number): string {
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(qty);
  }

  /**
   * Selects a published summary row.
   *
   * @param {PublishedSeasonSummaryDto} summary - Published summary item.
   * @returns {void}
   */
  onSelect(summary: PublishedSeasonSummaryDto): void {
    this.selectSummary.emit(summary);
  }

  /**
   * Emits view-all published event.
   *
   * @returns {void}
   */
  onViewAllSummaries(): void {
    this.viewAllSummaries.emit();
  }

  /**
   * Emits view-all unpublished event.
   *
   * @returns {void}
   */
  onViewAllUnpublished(): void {
    this.viewAllUnpublished.emit();
  }
}
