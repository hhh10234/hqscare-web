import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { OrchardSettlementStatementResponse as OrchardSettlementStatementDto } from '@api/models';
import {
  SettlementStatementContent,
  STATEMENT_STATUS_LABELS,
  STATEMENT_STATUS_SEVERITIES,
} from '@core/components/settlement-statement/settlement-statement';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { REASON_VALIDATORS } from '../utils/supply-format.util';

/** Answer the owner is about to give to a statement. */
export interface StatementAnswer {
  readonly action: 'Confirm' | 'Dispute';
  readonly statement: OrchardSettlementStatementDto;
}

/** Statements the cooperative sent to the owner's orchard: review, confirm or dispute (UC-098). */
@Component({
  selector: 'app-my-settlements',
  imports: [
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    Button,
    Dialog,
    Message,
    ModalFocus,
    Tag,
    Textarea,
    SettlementStatementContent,
  ],
  templateUrl: './my-settlements.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MySettlements {
  private readonly service = inject(OutputSupplyService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private sequence = 0;
  private orchardId: string | null = null;
  protected readonly statements = signal<OrchardSettlementStatementDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly noOrchard = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  /** Statements whose lines and deductions are shown. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly answer = signal<StatementAnswer | null>(null);
  protected readonly answerError = signal<FeatureError | null>(null);
  protected readonly saving = signal(false);
  protected readonly statusLabels = STATEMENT_STATUS_LABELS;
  protected readonly statusSeverities = STATEMENT_STATUS_SEVERITIES;
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: REASON_VALIDATORS,
  });

  constructor() {
    void this.load();
  }

  /**
   * Loads the statements of the owner's orchard; the ones waiting for an answer open by default.
   * @returns {Promise<void>} Completion of the reads.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.noOrchard.set(false);
    try {
      const orchardId = this.orchardId ?? (await this.service.orchardId());
      this.orchardId = orchardId;
      const statements = await this.service.settlementStatements(orchardId);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.statements.set(statements);
      this.expanded.set(new Set(statements.filter((s) => s.status === 'Issued').map((s) => s.id)));
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Shows or hides the content of one statement.
   * @param id - Statement UUID.
   * @returns {void}
   */
  protected toggle(id: string): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /**
   * Opens the confirm or dispute dialog.
   * @param action - Answer to give.
   * @param statement - Issued statement.
   * @returns {void}
   */
  protected open(
    action: StatementAnswer['action'],
    statement: OrchardSettlementStatementDto,
  ): void {
    this.reason.reset('');
    this.answerError.set(null);
    this.answer.set({ action, statement });
  }

  /**
   * Closes the answer dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.answer.set(null);
  }

  /**
   * Sends the owner's answer; a dispute needs a reason.
   * @returns {Promise<void>} Completion of the request and reload.
   */
  protected async send(): Promise<void> {
    const answer = this.answer();
    const orchardId = this.orchardId;
    if (!answer || !orchardId || this.saving()) return;
    if (answer.action === 'Dispute') {
      this.reason.markAsTouched();
      if (this.reason.invalid) return;
    }
    this.saving.set(true);
    this.answerError.set(null);
    try {
      await this.service.respondToStatement(orchardId, answer.statement.id, {
        action: answer.action,
        reason: answer.action === 'Dispute' ? this.reason.value.trim() : null,
        rowVersion: answer.statement.rowVersion,
      });
      if (this.destroy.destroyed) return;
      this.answer.set(null);
      void this.modalToast.show({
        key:
          answer.action === 'Confirm'
            ? 'Statement confirmed. The cooperative will pay you.'
            : 'Dispute sent to the cooperative.',
        severity: 'success',
        owns: () => !this.destroy.destroyed,
      });
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.answerError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
