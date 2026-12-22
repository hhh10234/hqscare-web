import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { SettlementStatementResponse as SettlementStatementDto } from '@api/models';
import {
  SettlementStatementContent,
  STATEMENT_STATUS_LABELS,
  STATEMENT_STATUS_SEVERITIES,
} from '@core/components/settlement-statement/settlement-statement';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  notBlank,
  REASON_VALIDATORS,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import {
  isViewable,
  saveBlob,
  VIEW_BLOCKED_KEY,
  viewFile,
} from '@app/features/supplies/output-contracts/utils/file-download.util';

type OtherDeductionForm = FormGroup<{
  description: FormControl<string>;
  amount: FormControl<string>;
}>;

/** Shows one statement; a draft can be edited and issued, an unpaid one can be cancelled. */
@Component({
  selector: 'app-statement-dialog',
  imports: [
    TranslatePipe,
    FormsModule,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Checkbox,
    Dialog,
    InputText,
    Message,
    ModalFocus,
    Tag,
    Textarea,
    SettlementStatementContent,
  ],
  templateUrl: './statement-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatementDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  readonly context = input.required<ContractContext>();
  /** Statement shown; null keeps the dialog closed. */
  readonly statement = input<SettlementStatementDto | null>(null);
  /** Emits when the user closes the dialog. */
  readonly closed = output<void>();
  /** Emits after the statement changed on the server. */
  readonly changed = output<void>();

  protected readonly saving = signal(false);
  protected readonly downloading = signal(false);
  protected readonly viewing = signal(false);
  protected readonly viewable = isViewable;
  protected readonly error = signal<FeatureError | null>(null);
  /** Input advances the cooperative chose not to deduct in this statement. */
  protected readonly excluded = signal<ReadonlySet<string>>(new Set());
  /** True while the reason to cancel an issued statement is being entered. */
  protected readonly cancelling = signal(false);
  protected readonly statusLabels = STATEMENT_STATUS_LABELS;
  protected readonly statusSeverities = STATEMENT_STATUS_SEVERITIES;
  protected readonly inputAdvances = computed(() =>
    (this.statement()?.deductions ?? []).filter((d) => d.kind === 'InputAdvance'),
  );
  protected readonly serviceFee = computed(
    () => this.statement()?.deductions.find((d) => d.kind === 'ServiceFee') ?? null,
  );
  protected readonly cancellable = computed(() => {
    const status = this.statement()?.status;
    return status === 'Issued' || status === 'Confirmed' || status === 'Disputed';
  });

  protected readonly others = new FormArray<OtherDeductionForm>([]);
  protected readonly form = new FormGroup({ others: this.others });
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: REASON_VALIDATORS,
  });

  constructor() {
    effect(() => {
      const statement = this.statement();
      untracked(() => this.open(statement));
    });
  }

  /**
   * Prefills the deduction form from the statement.
   * @param statement - Statement shown, or null when the dialog closes.
   * @returns {void}
   */
  private open(statement: SettlementStatementDto | null): void {
    this.saveAttempt++;
    this.error.set(null);
    this.cancelling.set(false);
    this.reason.reset('');
    this.others.clear();
    const deductions = statement?.deductions ?? [];
    this.excluded.set(
      new Set(
        deductions
          .filter((d) => d.isExcluded && d.inputHandoverLineId)
          .map((d) => d.inputHandoverLineId ?? ''),
      ),
    );
    for (const d of deductions)
      if (d.kind === 'Other') this.addOther(d.description, String(d.amount));
    this.form.markAsPristine();
  }

  /**
   * Appends one other deduction.
   * @param description - Initial description.
   * @param amount - Initial amount in VND.
   * @returns {void}
   */
  protected addOther(description = '', amount = ''): void {
    this.others.push(
      new FormGroup({
        description: new FormControl(description, {
          nonNullable: true,
          validators: [notBlank, Validators.maxLength(200)],
        }),
        amount: new FormControl(amount, {
          nonNullable: true,
          validators: [Validators.required, decimalValidator({ scale: 0, allowZero: false })],
        }),
      }),
    );
    this.form.markAsDirty();
  }

  /**
   * Removes one other deduction.
   * @param index - Row index.
   * @returns {void}
   */
  protected removeOther(index: number): void {
    this.others.removeAt(index);
    this.form.markAsDirty();
  }

  /**
   * Includes or leaves out one input advance.
   * @param lineId - Input handover line UUID.
   * @param deduct - Whether the advance is deducted in this statement.
   * @returns {void}
   */
  protected toggleAdvance(lineId: string, deduct: boolean): void {
    this.excluded.update((current) => {
      const next = new Set(current);
      if (deduct) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
    this.form.markAsDirty();
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.closed.emit();
  }

  /**
   * Saves the deductions of the draft and shows the recalculated totals.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async saveDeductions(): Promise<void> {
    const statement = this.statement();
    if (statement?.status !== 'Draft') return;
    this.others.markAllAsTouched();
    if (this.others.invalid) return;
    await this.run(
      (id) =>
        this.service.updateDeductions({
          id,
          statementId: statement.id,
          body: {
            rowVersion: statement.rowVersion,
            excludedInputHandoverLineIds: [...this.excluded()],
            otherDeductions: this.others.getRawValue().map((row) => ({
              description: row.description.trim(),
              amount: parseDecimal(row.amount),
            })),
          },
        }),
      'Deductions saved.',
      false,
    );
  }

  /**
   * Issues the draft to its orchard; unsaved deductions must be saved first.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async issue(): Promise<void> {
    const statement = this.statement();
    if (statement?.status !== 'Draft' || this.form.dirty) return;
    const { id: statementId, rowVersion } = statement;
    await this.run(
      (id) =>
        this.service.issueStatements({
          id,
          body: { statements: [{ id: statementId, rowVersion }] },
        }),
      'Statements issued. The orchards have been notified.',
      true,
    );
  }

  /**
   * Cancels the issued statement with the entered reason.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async cancelStatement(): Promise<void> {
    const statement = this.statement();
    if (!statement || !this.cancellable()) return;
    this.reason.markAsTouched();
    if (this.reason.invalid) return;
    await this.run(
      (id) =>
        this.service.cancelStatement({
          id,
          statementId: statement.id,
          body: { rowVersion: statement.rowVersion, reason: this.reason.value.trim() },
        }),
      'Statement cancelled. The orchard has been notified.',
      true,
    );
  }

  /**
   * Downloads the payment receipt of a paid statement.
   * @returns {Promise<void>} Completion of the download.
   */
  protected downloadReceipt(): Promise<void> {
    return this.openReceipt(this.downloading, async (fileName, load) => {
      const blob = await load();
      if (!this.destroy.destroyed) saveBlob(blob, fileName);
    });
  }

  /**
   * Shows the payment receipt of a paid statement in a new tab.
   * @returns {Promise<void>} Completion of the request.
   */
  protected viewReceipt(): Promise<void> {
    return this.openReceipt(this.viewing, async (fileName, load) => {
      if (!(await viewFile(fileName, this.translate.instant('Loading…'), load)))
        this.error.set({ key: VIEW_BLOCKED_KEY, fields: {}, conflict: false });
    });
  }

  /**
   * Reads the payment receipt for a download or a view and reports a failure in the dialog.
   * @param busy - Signal that marks the running action.
   * @param use - Uses the file through its name and the given loader.
   * @returns {Promise<void>} Completion of the action.
   */
  private async openReceipt(
    busy: WritableSignal<boolean>,
    use: (fileName: string, load: () => Promise<Blob>) => Promise<void>,
  ): Promise<void> {
    const statement = this.statement();
    const attachmentId = statement?.paymentAttachmentId;
    if (!statement || !attachmentId || this.downloading() || this.viewing()) return;
    busy.set(true);
    this.error.set(null);
    try {
      await use(statement.paymentAttachmentFileName ?? 'receipt', () =>
        this.service.downloadAttachment({ id: this.context().contractId, attachmentId }),
      );
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) busy.set(false);
    }
  }

  /**
   * Sends one change of the statement.
   * @param send - Request to send for the current contract.
   * @param notice - Translation key of the success toast.
   * @param closeAfter - Whether the dialog closes after success.
   * @returns {Promise<void>} Completion of the request.
   */
  private async run(
    send: (contractId: string) => Promise<unknown>,
    notice: string,
    closeAfter: boolean,
  ): Promise<void> {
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
    this.error.set(null);
    try {
      await send(contractId);
      if (!ownsScope()) return;
      void this.modalToast.show({ key: notice, severity: 'success', owns: ownsScope });
      this.form.markAsPristine();
      if (closeAfter) this.closed.emit();
      this.changed.emit();
    } catch (error: unknown) {
      if (!ownsScope()) return;
      this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
