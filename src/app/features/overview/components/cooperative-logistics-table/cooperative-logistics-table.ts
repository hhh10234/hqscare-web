import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { CooperativeCampaignItemDemandSummaryResponse as CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Presentational component rendering the 6 logistics streams of cooperative input demand items.
 * Displays item demands with registration, allocation, purchase, delivery, and handover quantities.
 */
@Component({
  selector: 'app-cooperative-logistics-table',
  imports: [
    ButtonIcon,
    Tooltip,
    TranslatePipe,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    ButtonDirective,
  ],
  templateUrl: './cooperative-logistics-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeLogisticsTable {
  protected readonly columns: readonly AppTableColumn<CooperativeCampaignItemDemandSummaryDto>[] = [
    {
      kind: 'custom',
      key: 'product',
      name: 'Product Name',
      translateName: true,
      bodyClass: 'font-medium',
    },
    {
      kind: 'custom',
      key: 'campaign',
      name: 'Campaign Name',
      translateName: true,
      bodyClass: 'text-surface-600 dark:text-surface-400',
    },
    {
      kind: 'custom',
      key: 'requested',
      name: 'Requested',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-req-qty',
    },
    {
      kind: 'custom',
      key: 'allocated',
      name: 'Allocated',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-alloc-qty',
    },
    {
      kind: 'custom',
      key: 'purchased',
      name: 'Purchased',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-purch-qty',
    },
    {
      kind: 'custom',
      key: 'received',
      name: 'Supplier Delivered',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-recv-qty',
    },
    {
      kind: 'custom',
      key: 'handedOver',
      name: 'Handed Over',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-hand-qty',
    },
    {
      kind: 'custom',
      key: 'confirmed',
      name: 'Confirmed Received',
      translateName: true,
      align: 'end',
      bodyClass: 'font-mono data-conf-qty',
    },
    { kind: 'custom', key: 'actions', name: 'Action', translateName: true, align: 'center' },
  ];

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
