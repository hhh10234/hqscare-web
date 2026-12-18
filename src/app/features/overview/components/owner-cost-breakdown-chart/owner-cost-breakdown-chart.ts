import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import { formatMonitoringVnd } from '@core/monitoring/utils/monitoring-locale.util';

interface CostBreakdownRow {
  readonly rowClass: string;
  readonly label: string;
  readonly colorClass: string;
  readonly amountClass: string;
  readonly amount: number;
  readonly status: string;
}

/**
 * Pure SVG data-driven horizontal bar chart and accessible companion table
 * displaying the three verified/recorded operational cost breakdown streams (FE07-024).
 * Enforces fail-closed warning display when attribution is inconsistent.
 */
@Component({
  selector: 'app-owner-cost-breakdown-chart',
  imports: [TranslatePipe, AppTableComponent, AppTableCellDirective],
  templateUrl: './owner-cost-breakdown-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerCostBreakdownChart {
  protected readonly costRows = computed<readonly CostBreakdownRow[]>(() => [
    {
      rowClass: 'data-consumables-row',
      label: 'Verified Consumable Cost',
      colorClass: 'bg-emerald-500',
      amountClass: 'data-consumable-amount',
      amount: this.consumableCost(),
      status: 'Verified',
    },
    {
      rowClass: 'data-labor-row',
      label: 'Recorded Labor Cost',
      colorClass: 'bg-blue-500',
      amountClass: 'data-labor-amount',
      amount: this.laborCost(),
      status: 'Recorded',
    },
    {
      rowClass: 'data-expenses-row',
      label: 'Direct Expenses',
      colorClass: 'bg-amber-500',
      amountClass: 'data-expenses-amount',
      amount: this.directExpenses(),
      status: 'Recorded',
    },
  ]);

  protected readonly costColumns: readonly AppTableColumn<CostBreakdownRow>[] = [
    { kind: 'custom', key: 'category', name: 'Expense Category', translateName: true },
    {
      kind: 'custom',
      key: 'amount',
      name: 'Amount (VND)',
      translateName: true,
      align: 'end',
      bodyClass: 'font-semibold text-surface-900 dark:text-surface-0',
    },
    {
      kind: 'custom',
      key: 'status',
      name: 'Status / Notes',
      translateName: true,
      align: 'end',
      bodyClass: 'text-xs text-surface-500',
    },
  ];

  /**
   * Preserves the class that identifies each category row.
   * @param row - The category being rendered.
   * @returns {string} Class identifying the category row.
   */
  protected readonly costRowClass = (row: CostBreakdownRow): string => row.rowClass;

  /** Verified consumable cost amount in VND. */
  readonly consumableCost = input<number>(0);

  /** Recorded labor cost amount in VND. */
  readonly laborCost = input<number>(0);

  /** Direct expenses amount in VND. */
  readonly directExpenses = input<number>(0);

  /** Flag indicating presence of unknown valuation items. */
  readonly hasUnknownCost = input<boolean>(false);

  /** Flag indicating presence of unrecorded labor tasks. */
  readonly hasUnrecordedLaborCost = input<boolean>(false);

  /** Cost attribution status string reported by the backend. */
  readonly costAttributionStatus = input<string | null | undefined>(null);

  /**
   * Evaluates if cost attribution is reported as inconsistent, activating fail-closed guard.
   */
  readonly isInconsistent = computed<boolean>(() => {
    const status = this.costAttributionStatus();
    return typeof status === 'string' && status.trim().toLowerCase() === 'inconsistent';
  });

  /**
   * Maximum non-zero cost across the three categories used as baseline scale.
   */
  readonly maxCost = computed<number>(() => {
    return Math.max(1, this.consumableCost(), this.laborCost(), this.directExpenses());
  });

  /**
   * Bar percentage width for verified consumable cost.
   */
  readonly consumableBarWidth = computed<number>(() => {
    return Math.min(100, Math.max(0, (this.consumableCost() / this.maxCost()) * 100));
  });

  /**
   * Bar percentage width for recorded labor cost.
   */
  readonly laborBarWidth = computed<number>(() => {
    return Math.min(100, Math.max(0, (this.laborCost() / this.maxCost()) * 100));
  });

  /**
   * Bar percentage width for direct expenses.
   */
  readonly directBarWidth = computed<number>(() => {
    return Math.min(100, Math.max(0, (this.directExpenses() / this.maxCost()) * 100));
  });

  /**
   * Evaluates whether recorded cost values may be incomplete.
   */
  readonly isDataIncomplete = computed<boolean>(() => {
    return this.hasUnknownCost() || this.hasUnrecordedLaborCost();
  });

  private readonly languageService = inject(LanguageService);

  /**
   * Formats a numeric monetary value reactively to the active application locale.
   *
   * @param {number} amount - The numeric monetary value in VND.
   * @returns {string} Formatted localized currency string.
   */
  formatVnd(amount: number): string {
    return formatMonitoringVnd(amount, this.languageService.currentLang());
  }
}
