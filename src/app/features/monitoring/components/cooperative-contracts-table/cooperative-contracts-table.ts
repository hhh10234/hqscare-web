import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CooperativeContractSummaryDto } from '@api/models/cooperative-contract-summary-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';

/**
 * Presentational component rendering the output contracts overview for cooperatives.
 * Adheres strictly to FE07-032 / B2 fail-closed handling: suppresses mixed-unit quantity aggregates
 * and displays an authoritative explanatory notice while preserving contract identity and status.
 */
@Component({
  selector: 'app-cooperative-contracts-table',
  imports: [TranslatePipe, TableModule, ButtonDirective, Tag, Skeleton],
  templateUrl: './cooperative-contracts-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeContractsTable {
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
