import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  SettlementDeductionResponse as SettlementDeductionDto,
  SettlementLineKind,
  SettlementPaymentMethod,
  SettlementStatementResponse as SettlementStatementDto,
  SettlementStatementStatus,
} from '@api/models';

/** Statement fields both the cooperative and the orchard owner read. */
export type SettlementStatementView = Pick<
  SettlementStatementDto,
  | 'lines'
  | 'deductions'
  | 'saleAmount'
  | 'deductionAmount'
  | 'payableAmount'
  | 'outstandingBalance'
  | 'paymentDate'
  | 'paymentMethod'
  | 'paymentReference'
>;

/** Translation keys of the statement statuses. */
export const STATEMENT_STATUS_LABELS: Record<SettlementStatementStatus, string> = {
  Draft: 'Draft',
  Issued: 'Awaiting orchard confirmation',
  Confirmed: 'Orchard confirmed',
  Disputed: 'Orchard disputes',
  Paid: 'Paid to orchard',
  Cancelled: 'Cancelled',
};

/** Tag severities of the statement statuses. */
export const STATEMENT_STATUS_SEVERITIES: Record<
  SettlementStatementStatus,
  'success' | 'info' | 'warn' | 'danger' | 'secondary'
> = {
  Draft: 'secondary',
  Issued: 'warn',
  Confirmed: 'info',
  Disputed: 'danger',
  Paid: 'success',
  Cancelled: 'secondary',
};

/** Translation keys of the statement line kinds. */
const LINE_LABELS: Record<SettlementLineKind, string> = {
  Sale: 'Sold to the buyer',
  Substandard: 'Substandard fruit bought',
  Unshipped: 'Accepted but not sold',
  SurplusReturned: 'Surplus given back to the orchard',
};

/**
 * Translation key of a payment method.
 * @param method - Payment method of a paid statement.
 * @returns {string} English translation key, or a dash when not paid.
 */
export function paymentMethodLabel(method: SettlementPaymentMethod | null): string {
  if (method === 'Cash') return 'Cash';
  if (method === 'BankTransfer') return 'Bank transfer';
  return '—';
}

/** Read-only content of a settlement statement: lines, deductions, totals and payment. */
@Component({
  selector: 'app-settlement-statement',
  imports: [DatePipe, DecimalPipe, TranslatePipe],
  templateUrl: './settlement-statement.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettlementStatementContent {
  readonly statement = input.required<SettlementStatementView>();
  /** False while the cooperative edits the deductions of a draft in its own form. */
  readonly showDeductions = input(true);
  protected readonly methodLabel = paymentMethodLabel;
  protected readonly lineLabels = LINE_LABELS;
  /** Deductions that count; excluded input advances are left out of the statement. */
  protected readonly deductions = computed<SettlementDeductionDto[]>(() =>
    this.statement().deductions.filter((deduction) => !deduction.isExcluded),
  );

  /**
   * Translation key of the text shown for a deduction.
   * @param deduction - Deduction of the statement.
   * @returns {string} Fixed label for the service fee, otherwise the stored description.
   */
  protected deductionLabel(deduction: SettlementDeductionDto): string {
    return deduction.kind === 'ServiceFee' ? 'Cooperative service fee' : deduction.description;
  }
}
