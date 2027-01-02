import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BuyerReturnReason,
  BuyerShipmentLineResponse as BuyerShipmentLineDto,
  BuyerShipmentResponse as BuyerShipmentDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  contractItemLabel,
  shortLabelOf,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

/** Shipment line that can still be returned, with the quantity the buyer keeps so far. */
interface ReturnableLine extends BuyerShipmentLineDto {
  readonly kept: number;
}

/**
 * Rejects a returned quantity above what the buyer still keeps.
 * @param kept - Shipped quantity minus earlier returns.
 * @returns {ValidatorFn} Validator reporting `aboveKept`.
 */
function withinKept(kept: number): ValidatorFn {
  return (control) => {
    const value = parseDecimal(control.value);
    return value !== null && value > kept ? { aboveKept: true } : null;
  };
}

/** Records goods the buyer returned from one shipment (UC-096). */
@Component({
  selector: 'app-record-return-dialog',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    ModalFocus,
    Select,
    Textarea,
  ],
  templateUrl: './record-return-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordReturnDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  readonly context = input.required<ContractContext>();
  /** Shipment the goods came back from; null keeps the dialog closed. */
  readonly shipment = model<BuyerShipmentDto | null>(null);
  /** Emits after the return was recorded. */
  readonly recorded = output<void>();

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly nothingEntered = signal(false);
  /** Emits once translations are loaded and on language changes, so the reasons recompute. */
  private readonly translations = toSignal(this.translate.stream('Return reason'));
  /** Reasons with translated labels, which the list also reads out to screen readers. */
  protected readonly reasons = computed(() => {
    this.translations();
    const reasons: { value: BuyerReturnReason; key: string }[] = [
      { value: 'Quality', key: 'Quality below the contract' },
      { value: 'PesticideResidue', key: 'Pesticide residue' },
      { value: 'WrongSpecification', key: 'Wrong specification' },
      { value: 'Other', key: 'Other' },
    ];
    return reasons.map(({ value, key }) => ({
      value,
      label: String(this.translate.instant(key)),
    }));
  });
  protected readonly lines = computed<ReturnableLine[]>(() =>
    (this.shipment()?.lines ?? [])
      .map((line) => ({
        ...line,
        kept: Math.round((line.quantity - line.returnedQuantity) * 10_000) / 10_000,
      }))
      .filter((line) => line.kept > 0),
  );
  protected readonly minDate = computed(() => parseLocalDate(this.shipment()?.shipmentDate));

  protected readonly form = new FormGroup({
    returnDate: new FormControl<Date | null>(this.today, Validators.required),
    reasonGroup: new FormControl<BuyerReturnReason | null>(null, Validators.required),
    note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    quantities: new FormArray<FormControl<string>>([]),
  });

  constructor() {
    effect(() => {
      const lines = this.lines();
      if (!this.shipment()) return;
      untracked(() => this.open(lines));
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
      ctx.items,
    );
  }

  /**
   * Labels the unit of a contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit code.
   */
  protected unitLabel(contractItemId: string): string {
    const ctx = this.context();
    return shortLabelOf(ctx.lookups.units, ctx.items.find((i) => i.id === contractItemId)?.unitId);
  }

  /**
   * Resets the form with one empty quantity per returnable line.
   * @param lines - Lines of the shipment the buyer still keeps.
   * @returns {void}
   */
  private open(lines: readonly ReturnableLine[]): void {
    this.saveAttempt++;
    this.form.controls.quantities.clear();
    for (const line of lines) {
      this.form.controls.quantities.push(
        new FormControl('', {
          nonNullable: true,
          validators: [
            quantityValidator(() => this.unitLabel(line.contractItemId), true),
            withinKept(line.kept),
          ],
        }),
      );
    }
    this.form.reset({ returnDate: this.today, reasonGroup: null, note: '' });
    this.error.set(null);
    this.nothingEntered.set(false);
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.shipment.set(null);
  }

  /**
   * Validates and records the returned goods.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(): Promise<void> {
    const shipment = this.shipment();
    if (!shipment || this.saving()) return;
    this.form.markAllAsTouched();
    this.nothingEntered.set(false);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const lines = this.lines()
      .map((line, index) => ({
        shipmentLineId: line.id,
        quantity: parseDecimal(value.quantities[index]) ?? 0,
      }))
      .filter((line) => line.quantity > 0);
    if (!lines.length) {
      this.nothingEntered.set(true);
      return;
    }
    const contractId = this.context().contractId;
    const attempt = ++this.saveAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the result still belongs to this contract and session. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.saveAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === contractId;
    /** @returns Whether a failure still belongs to the open dialog. */
    const owns = (): boolean => ownsScope() && this.shipment() === shipment;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.recordReturn({
        id: contractId,
        shipmentId: shipment.id,
        body: {
          returnDate: formatLocalDate(value.returnDate),
          reasonGroup: value.reasonGroup,
          note: value.note.trim() || null,
          lines,
        },
      });
      if (!owns()) return;
      void this.modalToast.show({
        key: 'Returned goods recorded. The orchards have been notified.',
        severity: 'success',
        owns: ownsScope,
      });
      this.shipment.set(null);
      this.recorded.emit();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure?.conflict) this.error.set(failure);
      else if (failure)
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
