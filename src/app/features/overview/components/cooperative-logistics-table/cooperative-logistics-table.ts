import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { CooperativeCampaignItemDemandSummaryResponse as CooperativeCampaignItemDemandSummaryDto } from '@api/models/cooperative-campaign-item-demand-summary-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { AppTableComponent } from '@shared/components/app-table/app-table';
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
      width: '18rem',
      headerClass: 'text-lg',
      bodyClass: 'text-lg font-medium',
    },
    {
      kind: 'custom',
      key: 'campaign',
      name: 'Joint purchase campaign',
      translateName: true,
      width: '18rem',
      headerClass: 'text-lg',
      bodyClass: 'text-lg text-muted-color',
    },
    {
      kind: 'custom',
      key: 'requested',
      name: 'Requested',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-req-qty',
    },
    {
      kind: 'custom',
      key: 'allocated',
      name: 'Allocated',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-alloc-qty',
    },
    {
      kind: 'custom',
      key: 'purchased',
      name: 'Purchased',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-purch-qty',
    },
    {
      kind: 'custom',
      key: 'received',
      name: 'Received from supplier',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-recv-qty',
    },
    {
      kind: 'custom',
      key: 'handedOver',
      name: 'Handed Over',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-hand-qty',
    },
    {
      kind: 'custom',
      key: 'confirmed',
      name: 'Members confirmed receipt',
      translateName: true,
      align: 'end',
      headerClass: 'text-lg',
      bodyClass: 'text-lg tabular-nums data-conf-qty',
    },
    {
      kind: 'custom',
      key: 'actions',
      name: 'Action',
      translateName: true,
      align: 'center',
      headerClass: 'text-lg',
    },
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
   * @returns {string | null} Localized number, or null when the quantity was not supplied.
   */
  formatQty(qty: number | null | undefined): string | null {
    if (qty == null) {
      return null;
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
