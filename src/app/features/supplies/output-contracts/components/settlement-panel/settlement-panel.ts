import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SettlementStatementResponse as SettlementStatementDto } from '@api/models';
import {
  STATEMENT_STATUS_LABELS,
  STATEMENT_STATUS_SEVERITIES,
} from '@core/components/settlement-statement/settlement-statement';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import { StatementDialog } from './statement-dialog';
import { StatementPaymentDialog } from './statement-payment-dialog';

/** Settlement statements of an ended contract: prepare, issue, cancel and pay (UC-097, UC-099). */
@Component({
  selector: 'app-settlement-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    DecimalPipe,
    Button,
    Dialog,
    Message,
    ModalFocus,
    Tag,
    StatementDialog,
    StatementPaymentDialog,
  ],
  templateUrl: './settlement-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettlementPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private sequence = 0;
  private saveAttempt = 0;
  readonly context = input.required<ContractContext>();

  protected readonly statements = signal<SettlementStatementDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly saving = signal(false);
  protected readonly issuing = signal(false);
  protected readonly openedId = signal<string | null>(null);
  protected readonly paying = signal<SettlementStatementDto | null>(null);
  protected readonly statusLabels = STATEMENT_STATUS_LABELS;
  protected readonly statusSeverities = STATEMENT_STATUS_SEVERITIES;
  protected readonly drafts = computed(() => this.statements().filter((s) => s.status === 'Draft'));
  /** Statement shown in the dialog, kept in step with the reloaded list. */
  protected readonly opened = computed(
    () => this.statements().find((s) => s.id === this.openedId()) ?? null,
  );

  constructor() {
    effect(() => {
      const ended = this.context().ended === true;
      untracked(() => {
        this.openedId.set(null);
        if (ended) void this.load();
        else this.statements.set([]);
      });
    });
  }

  /**
   * Loads the statements of the contract, ignoring superseded responses.
   * @returns {Promise<void>} Completion of the list request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const statements = await this.service.listStatements({ id: this.context().contractId });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.statements.set(statements);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.loadFailed.set(true);
      this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Calculates draft statements for every orchard that has something to settle.
   * @returns {Promise<void>} Completion of the calculation and reload.
   */
  protected prepare(): Promise<void> {
    return this.run(
      (id) => this.service.prepareStatements({ id }),
      'Draft statements prepared. Review them before issuing.',
    );
  }

  /**
   * Issues every draft to its orchard.
   * @returns {Promise<void>} Completion of the request and reload.
   */
  protected async issueAll(): Promise<void> {
    const statements = this.drafts().map(({ id, rowVersion }) => ({ id, rowVersion }));
    if (!statements.length) return;
    await this.run(
      (id) => this.service.issueStatements({ id, body: { statements } }),
      'Statements issued. The orchards have been notified.',
    );
    if (!this.destroy.destroyed) this.issuing.set(false);
  }

  /**
   * Closes the issue confirmation unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected closeIssue(visible: boolean): void {
    if (!visible && !this.saving()) this.issuing.set(false);
  }

  /**
   * Runs one mutation of the panel and reloads the statements.
   * @param send - Request to send for the current contract.
   * @param notice - Translation key of the success toast.
   * @returns {Promise<void>} Completion of the request and reload.
   */
  private async run(send: (contractId: string) => Promise<unknown>, notice: string): Promise<void> {
    if (this.saving()) return;
    const contractId = this.context().contractId;
    const attempt = ++this.saveAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the result still belongs to this contract and session. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.saveAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === contractId;
    this.saving.set(true);
    try {
      await send(contractId);
      if (!ownsScope()) return;
      void this.modalToast.show({ key: notice, severity: 'success', owns: ownsScope });
    } catch (error: unknown) {
      if (!ownsScope()) return;
      const failure = featureError(error);
      if (failure)
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns: ownsScope });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
    // A refused request usually means the figures or a status changed, so the list is reloaded too.
    if (ownsScope()) await this.load();
  }
}
