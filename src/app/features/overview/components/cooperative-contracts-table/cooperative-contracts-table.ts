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
      kind: 'data',
      field: 'contractNumber',
      textSize: 'code',
      name: 'Contract Number',
      translateName: true,
      bodyClass: 'font-mono font-medium',
    },
    { kind: 'data', field: 'buyerName', textSize: 'name', name: 'Buyer Name', translateName: true },
    {
      kind: 'data',
      field: 'contractDate',
      name: 'Contract Date',
      translateName: true,
      bodyClass: 'text-surface-600 dark:text-surface-400',
    },
    {
      kind: 'custom',
      key: 'deliveryDeadline',
      name: 'Delivery Deadline',
      translateName: true,
      bodyClass: 'text-surface-600 dark:text-surface-400 font-mono',
    },
    { kind: 'custom', key: 'status', name: 'Status', translateName: true },
    { kind: 'custom', key: 'actions', name: 'Action', translateName: true, align: 'center' },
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
      case 'active':
      case 'inprogress':
        return 'info';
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
