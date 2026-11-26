import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { PublishedSeasonSummaryDto } from '@api/models/published-season-summary-dto';
import { UnpublishedOrchardSummaryDto } from '@api/models/unpublished-orchard-summary-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Presentational component rendering published season summaries and unpublished orchards.
 * Enables cooperatives to audit shared production outputs across member orchards.
 */
@Component({
  selector: 'app-cooperative-published-table',
  imports: [TranslatePipe, TableModule, ButtonDirective, Tag, Skeleton],
  templateUrl: './cooperative-published-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativePublishedTable {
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
