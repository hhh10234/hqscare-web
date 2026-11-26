import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Presentational component rendering the 6 logistics streams of cooperative input demand items.
 * Displays item demands with registration, allocation, purchase, delivery, and handover quantities.
 */
@Component({
  selector: 'app-cooperative-logistics-table',
  imports: [TranslatePipe, TableModule, ButtonDirective, Skeleton],
  templateUrl: './cooperative-logistics-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeLogisticsTable {
  private readonly languageService = inject(LanguageService);

  /**
   * Reactive language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  /**
   * Input demand items to display.
   */
  readonly items = input<readonly CooperativeCampaignItemDemandSummaryDto[]>([]);

  /**
   * Loading state while parent fetch is pending.
   */
  readonly loading = input<boolean>(false);

  /**
   * Emitted when user selects a logistics item row.
   */
  readonly selectItem = output<CooperativeCampaignItemDemandSummaryDto>();

  /**
   * Formats quantity number using active locale.
   *
   * @param {number | null | undefined} qty - Quantity value.
   * @returns {string} Formatted number string.
   */
  formatQty(qty: number | null | undefined): string {
    if (qty == null) {
      return '0';
    }
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(qty);
  }

  /**
   * Emits the selected item for drawer inspection.
   *
   * @param {CooperativeCampaignItemDemandSummaryDto} item - The selected item.
   * @returns {void}
   */
  onSelect(item: CooperativeCampaignItemDemandSummaryDto): void {
    this.selectItem.emit(item);
  }
}
