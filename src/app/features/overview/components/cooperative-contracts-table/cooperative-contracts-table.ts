import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CooperativeContractSummaryResponse as CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * Presentational component rendering the output contracts overview for cooperatives.
 * Adheres strictly to FE07-032 / B2 fail-closed handling: suppresses mixed-unit quantity aggregates
 * and displays an authoritative explanatory notice while preserving contract identity and status.
 */
@Component({
  selector: 'app-cooperative-contracts-table',
  imports: [
    AppTableTextComponent,
    ButtonIcon,
    Tooltip,
    TranslatePipe,
    AppTableComponent,
    AppTableCellDirective,
    ButtonDirective,
    Tag,
  ],
  templateUrl: './cooperative-contracts-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeContractsTable {
  protected readonly columns: readonly AppTableColumn<CooperativeContractSummaryDto>[] = [
    {
      kind: 'custom',
      key: 'contractNumber',
      width: '16rem',
      headerClass: 'text-lg',
      name: 'Contract Number',
      translateName: true,
      bodyClass: 'text-lg font-medium',
    },
    {
      kind: 'custom',
      key: 'buyerName',
      name: 'Buyer Name',
      translateName: true,
      width: '22rem',
      headerClass: 'text-lg',
      bodyClass: 'text-lg',
    },
    {
      kind: 'custom',
      key: 'contractDate',
      name: 'Contract Date',
      translateName: true,
      headerClass: 'text-lg',
      bodyClass: 'text-lg text-muted-color',
    },
    {
      kind: 'custom',
      key: 'deliveryDeadline',
      name: 'Delivery Deadline',
      translateName: true,
      headerClass: 'text-lg',
      bodyClass: 'text-lg text-muted-color tabular-nums',
    },
    { kind: 'custom', key: 'status', name: 'Status', translateName: true, headerClass: 'text-lg' },
    { kind: 'custom', key: 'progress', name: 'Fulfillment by contract item', translateName: true },
    {
      kind: 'custom',
      key: 'actions',
      name: 'Action',
      translateName: true,
      align: 'center',
      headerClass: 'text-lg',
    },
  ];

  /**
   * Bounded output contract items to display.
   */
  readonly contracts = input<readonly CooperativeContractSummaryDto[]>([]);

  /**
   * Loading state from parent dashboard.
   */
  readonly loading = input<boolean>(false);

  /**
   * Emitted when user selects a contract row.
   */
  readonly selectContract = output<CooperativeContractSummaryDto>();

  /**
   * Emitted when user clicks "View All Contracts" to view the paginated indicator.
   */
  readonly viewAll = output<void>();

  /** Formats an API calendar date without applying a timezone conversion.
   * @param value - Contract calendar date supplied by the API.
   * @returns Calendar date in dd/MM/yyyy format or the existing missing-value placeholder.
   */
  protected formatDate(value: string | null | undefined): string {
    return formatDrawerDateOnly(value);
  }

  /** Maps published output-contract states without exposing an unknown wire enum.
   * @param status - Status supplied by the cooperative contract summary.
   * @returns English translation key describing the known state or a neutral fallback.
   */
  protected statusLabel(status: string): string {
    switch (status) {
      case 'Open':
        return 'Contract open for deliveries';
      case 'Completed':
        return 'Completed';
      case 'ClosedShort':
        return 'Contract closed with a shortfall';
      case 'Cancelled':
        return 'Cancelled';
      default:
        return 'Technical status unavailable';
    }
  }

  /**
   * Resolves PrimeNG tag severity for contract status.
   *
   * @param {string} status - Contract status string.
   * @returns {'success' | 'info' | 'warn' | 'danger' | 'secondary'} Severity string.
   */
  getStatusSeverity(status: string): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    switch (status?.toLowerCase()) {
      case 'completed':
      case 'fulfilled':
        return 'success';
      case 'open':
      case 'active':
      case 'inprogress':
        return 'info';
      case 'closedshort':
      case 'pending':
        return 'warn';
      case 'cancelled':
      case 'terminated':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  /**
   * Selects a contract row.
   *
   * @param {CooperativeContractSummaryDto} contract - Contract item.
   * @returns {void}
   */
  onSelect(contract: CooperativeContractSummaryDto): void {
    this.selectContract.emit(contract);
  }

  /**
   * Triggers view-all paginated navigation.
   *
   * @returns {void}
   */
  onViewAll(): void {
    this.viewAll.emit();
  }
}
