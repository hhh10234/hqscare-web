import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { OperationalExpenseResponse as OperationalExpenseDto } from '@api/models/operational-expense-response';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { EXPENSE_CATEGORY_LABELS } from '@core/operational-expenses/constants/operational-expense.constants';
import { ParsedOperationalExpenseError } from '@core/operational-expenses/models/operational-expense.model';
import { OperationalExpenseService } from '../services/operational-expense.service';
import {
  expenseLinkLabel,
  formatDateOnly,
} from '@core/operational-expenses/utils/operational-expense.util';

/**
 * Modal dialog presenting read-only details of an operational expense record (UC-075).
 */
@Component({
  selector: 'app-operational-expense-detail',
  imports: [DecimalPipe, TranslatePipe, Button, Dialog, Message, Skeleton, Tag],
  templateUrl: './operational-expense-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationalExpenseDetail {
  private readonly service = inject(OperationalExpenseService);

  readonly visible = model<boolean>(false);
  readonly expenseId = input<string | null>(null);
  readonly gone = output<void>();
  readonly orchardGone = output<void>();

  private openGeneration = 0;

  protected readonly expense = signal<OperationalExpenseDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<ParsedOperationalExpenseError | null>(null);

  protected readonly link = computed(() => {
    const e = this.expense();
    return e ? expenseLinkLabel(e) : null;
  });

  protected readonly categoryLabels = EXPENSE_CATEGORY_LABELS;
  protected readonly amountPattern = '{{amount}} đ';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  /**
   * Handles dialog display by initiating expense data loading.
   */
  protected onShow(): void {
    void this.load();
  }

  /**
   * Loads operational expense details for the current expense identifier.
   * @returns {Promise<void>} Resolves when the load completes or is discarded.
   */
  protected async load(): Promise<void> {
    const id = this.expenseId();
    if (!id) {
      return;
    }
    const generation = ++this.openGeneration;
    this.expense.set(null);
    this.error.set(null);
    this.loading.set(true);

    const result = await this.service.getById(id);
    if (generation !== this.openGeneration) {
      return;
    }
    this.loading.set(false);

    if (result.ok) {
      this.expense.set(result.value);
    } else if (result.error.kind === 'expenseNotFound') {
      this.visible.set(false);
      this.gone.emit();
    } else if (result.error.kind === 'orchardNotFound') {
      this.visible.set(false);
      this.orchardGone.emit();
    } else if (result.error.kind === 'discarded') {
      // Intentionally do nothing for discarded responses.
    } else {
      this.error.set(result.error);
    }
  }

  /**
   * Cleans up local state and discards in-flight requests when the dialog closes.
   */
  protected onHide(): void {
    this.openGeneration += 1;
    this.expense.set(null);
    this.error.set(null);
    this.loading.set(false);
  }

  /**
   * Closes the operational expense details dialog.
   */
  protected close(): void {
    this.visible.set(false);
  }

  /**
   * Formats a calendar date string into dd/MM/yyyy.
   * @param value - Calendar date string in yyyy-MM-dd format.
   * @returns {string} Formatted date string.
   */
  protected dateOf(value: string): string {
    return formatDateOnly(value);
  }
}
