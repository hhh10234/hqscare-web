import { DatePipe, DecimalPipe, formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OutputContractDetailResponse as OutputContractDetailDto,
  OutputContractItemResponse as OutputContractItemDto,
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
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  contractItemLabel,
  shortLabelOf,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

type TrancheForm = FormGroup<{
  quantity: FormControl<string>;
  deadline: FormControl<Date | null>;
}>;

/** Why the schedule can or cannot be saved yet. */
interface ScheduleHint {
  readonly ready: boolean;
  readonly key: string;
  readonly params: { readonly qty: string; readonly unit: string };
}

/** Splits the quantity of one contract item into deliveries with their own deadline (UC-101). */
@Component({
  selector: 'app-delivery-schedule-dialog',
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
  ],
  templateUrl: './delivery-schedule-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryScheduleDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly locale = inject(LOCALE_ID);
  private saveAttempt = 0;
  readonly context = input.required<ContractContext>();
  readonly rowVersion = input.required<string>();
  /** Contract item being scheduled; null keeps the dialog closed. */
  readonly item = model<OutputContractItemDto | null>(null);
  /** Emits the contract returned by the server. */
  readonly saved = output<OutputContractDetailDto>();

  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly rows = new FormArray<TrancheForm>([]);
  protected readonly form = new FormGroup({ rows: this.rows });
  private readonly value = toSignal(this.rows.valueChanges, { initialValue: [] });

  protected readonly label = computed(() =>
    contractItemLabel(this.item() ?? undefined, this.context().lookups, this.context().items),
  );
  protected readonly unit = computed(() =>
    shortLabelOf(this.context().lookups.units, this.item()?.unitId),
  );
  protected readonly maxDate = computed(() => parseLocalDate(this.item()?.deliveryDeadline));
  /** Number of leading tranches already shipped in full; they can no longer change (MSG-135). */
  protected readonly locked = computed(() => {
    const tranches = this.item()?.deliveryTranches ?? [];
    const open = tranches.findIndex((tranche) => tranche.shippedQuantity < tranche.quantity);
    return open < 0 ? tranches.length : open;
  });
  /** Required quantity minus the quantities entered so far. */
  protected readonly difference = computed(() => {
    this.value();
    const total = this.rows
      .getRawValue()
      .reduce((sum, row) => sum + (parseDecimal(row.quantity) ?? 0), 0);
    return Math.round(((this.item()?.requiredQuantity ?? 0) - total) * 10_000) / 10_000;
  });
  /** Whether every deadline is later than the one before it. */
  protected readonly ordered = computed(() => {
    this.value();
    const days = this.rows.getRawValue().map((row) => formatLocalDate(row.deadline));
    return days.every((day, index) => {
      const previous = index > 0 ? days[index - 1] : null;
      return !day || !previous || day > previous;
    });
  });
  /** What still keeps the schedule from being saved, shown next to the button; ready once nothing does. */
  protected readonly saveHint = computed<ScheduleHint>(() => {
    this.value();
    const difference = this.rows.length ? this.difference() : 0;
    const qty = formatNumber(
      difference ? Math.abs(difference) : (this.item()?.requiredQuantity ?? 0),
      this.locale,
      '1.0-4',
    );
    const params = { qty, unit: this.unit() };
    if (difference > 0) return { ready: false, key: 'Short by {{qty}} {{unit}}', params };
    if (difference < 0) return { ready: false, key: 'Over by {{qty}} {{unit}}', params };
    if (this.rows.invalid)
      return { ready: false, key: 'Enter the quantity and deadline of every delivery.', params };
    if (!this.ordered())
      return {
        ready: false,
        key: 'Each delivery deadline must be later than the one before it.',
        params,
      };
    return { ready: true, key: 'All {{qty}} {{unit}} are scheduled', params };
  });

  constructor() {
    effect(() => {
      const item = this.item();
      if (!item) return;
      untracked(() => this.open(item));
    });
  }

  /**
   * Prefills the rows from the current schedule, or proposes two empty deliveries.
   * @param item - Contract item being scheduled.
   * @returns {void}
   */
  private open(item: OutputContractItemDto): void {
    this.saveAttempt++;
    this.error.set(null);
    this.rows.clear();
    const tranches = item.deliveryTranches ?? [];
    for (const [index, tranche] of tranches.entries()) {
      const row = this.row(String(tranche.quantity), parseLocalDate(tranche.deadline));
      if (index < this.locked()) row.disable();
      this.rows.push(row);
    }
    if (!tranches.length) {
      this.rows.push(this.row('', null));
      this.rows.push(this.row('', parseLocalDate(item.deliveryDeadline)));
    }
  }

  /**
   * Builds one tranche row.
   * @param quantity - Initial quantity text.
   * @param deadline - Initial deadline.
   * @returns {TrancheForm} Row form.
   */
  private row(quantity: string, deadline: Date | null): TrancheForm {
    return new FormGroup({
      quantity: new FormControl(quantity, {
        nonNullable: true,
        validators: [Validators.required, quantityValidator(() => this.unit())],
      }),
      deadline: new FormControl<Date | null>(deadline, Validators.required),
    });
  }

  /**
   * Appends an empty delivery.
   * @returns {void}
   */
  protected add(): void {
    this.rows.push(this.row('', null));
  }

  /**
   * Removes a delivery that is not shipped in full.
   * @param index - Row index.
   * @returns {void}
   */
  protected remove(index: number): void {
    if (index >= this.locked()) this.rows.removeAt(index);
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.item.set(null);
  }

  /**
   * Saves the schedule; no rows means one delivery by the deadline of the item.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    const item = this.item();
    if (!item || this.saving()) return;
    if (!this.saveHint().ready) return;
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
    const owns = (): boolean => ownsScope() && this.item() === item;
    this.saving.set(true);
    this.error.set(null);
    try {
      const detail = await this.service.setDeliverySchedule({
        id: contractId,
        itemId: item.id,
        body: {
          rowVersion: this.rowVersion(),
          tranches: this.rows.getRawValue().map((row) => ({
            quantity: parseDecimal(row.quantity),
            deadline: formatLocalDate(row.deadline),
          })),
        },
      });
      if (!owns()) return;
      void this.modalToast.show({
        key: 'Delivery schedule saved.',
        severity: 'success',
        owns: ownsScope,
      });
      this.item.set(null);
      this.saved.emit(detail);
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
