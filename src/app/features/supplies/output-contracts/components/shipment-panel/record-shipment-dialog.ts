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
import { TranslatePipe } from '@ngx-translate/core';
import {
  ShipmentProposalItemResponse as ShipmentProposalItemDto,
  ShipmentProposalLineResponse as ShipmentProposalLineDto,
  StagedContractUploadReceipt,
} from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  contractItemLabel,
  notBlank,
  shortLabelOf,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import { formatFileSize } from '@app/features/supplies/output-contracts/utils/file-download.util';
import { CONTRACT_DOCUMENT_MAX_BYTES } from '../contract-create';

/** One lot offered for the shipment with the position of its quantity control. */
interface ShipmentRow extends ShipmentProposalLineDto {
  readonly index: number;
}

/** One contract item with the lots that still have stock. */
interface ShipmentGroup extends Omit<ShipmentProposalItemDto, 'lines'> {
  readonly lines: readonly ShipmentRow[];
}

/**
 * Rejects a quantity above what is still in stock from the lot.
 * @param unshipped - Accepted quantity of the lot that is not shipped yet.
 * @returns {ValidatorFn} Validator reporting `aboveUnshipped`.
 */
function withinUnshipped(unshipped: number): ValidatorFn {
  return (control) => {
    const value = parseDecimal(control.value);
    return value !== null && value > unshipped ? { aboveUnshipped: true } : null;
  };
}

/** Records one shipment to the buyer from the proposed lots (UC-095). */
@Component({
  selector: 'app-record-shipment-dialog',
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
    Textarea,
  ],
  templateUrl: './record-shipment-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordShipmentDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  readonly visible = model(false);
  /** Emits after the shipment was recorded. */
  readonly recorded = output<void>();

  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly groups = signal<ShipmentGroup[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<FeatureError | null>(null);
  protected readonly uploads = signal<StagedContractUploadReceipt[]>([]);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  /** The server asked to confirm a shipment above the tolerance (MSG-121). */
  protected readonly confirmAbove = signal(false);
  /** Set when saving without any quantity above zero. */
  protected readonly nothingEntered = signal(false);
  protected readonly size = formatFileSize;

  protected readonly form = new FormGroup({
    shipmentCode: new FormControl('', {
      nonNullable: true,
      validators: [notBlank, Validators.maxLength(50)],
    }),
    shipmentDate: new FormControl<Date | null>(this.today, Validators.required),
    note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    quantities: new FormArray<FormControl<string>>([]),
  });
  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  /** Quantity entered per contract item, in the same order as the groups. */
  protected readonly entered = computed(() => {
    const quantities = this.formValue().quantities ?? [];
    return this.groups().map((group) =>
      group.lines.reduce((sum, line) => sum + (parseDecimal(quantities[line.index]) ?? 0), 0),
    );
  });

  /** Day the last of the entered lots reached the cooperative; null when no lot is entered. */
  protected readonly lastArrival = computed(() => {
    const quantities = this.formValue().quantities ?? [];
    const days = this.groups()
      .flatMap((group) => group.lines)
      .filter((line) => (parseDecimal(quantities[line.index]) ?? 0) > 0)
      .map((line) => line.arrivedOn?.slice(0, 10) ?? '');
    return days.length ? days.reduce((last, day) => (day > last ? day : last)) : null;
  });

  /** Whether the goods would leave before they reached the cooperative. */
  protected readonly tooEarly = computed(() => {
    const shipped = formatLocalDate(this.formValue().shipmentDate ?? null);
    const arrival = this.lastArrival();
    return !!shipped && !!arrival && shipped < arrival;
  });

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      untracked(() => this.open());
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
   * Resets the form and loads the proposed lots each time the dialog opens.
   * @returns {void}
   */
  private open(): void {
    this.saveAttempt++;
    this.form.reset({ shipmentCode: '', shipmentDate: this.today, note: '' });
    this.uploads.set([]);
    this.uploadError.set(null);
    void this.load();
  }

  /**
   * Loads the lots in stock and prefills the proposed quantities.
   * @returns {Promise<void>} Completion of the proposal request.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.loadError.set(null);
    this.error.set(null);
    this.confirmAbove.set(false);
    this.nothingEntered.set(false);
    this.groups.set([]);
    this.form.controls.quantities.clear();
    try {
      const proposal = await this.service.shipmentProposal({ id: this.context().contractId });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      let index = 0;
      const groups: ShipmentGroup[] = [];
      for (const item of proposal.items) {
        const lines: ShipmentRow[] = [];
        for (const line of item.lines) {
          this.form.controls.quantities.push(
            new FormControl(line.proposedQuantity > 0 ? String(line.proposedQuantity) : '', {
              nonNullable: true,
              validators: [
                quantityValidator(() => this.unitLabel(item.contractItemId), true),
                withinUnshipped(line.unshippedQuantity),
              ],
            }),
          );
          lines.push({ ...line, index: index++ });
        }
        groups.push({ ...item, lines });
      }
      this.groups.set(groups);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence)
        this.loadError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Stages the selected delivery notes one by one.
   * @param event - Change event of the file input.
   * @returns {Promise<void>} Completion of all uploads.
   */
  protected async upload(event: Event): Promise<void> {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files) return;
    const files = Array.from(input.files);
    input.value = '';
    this.uploadError.set(null);
    this.uploading.set(true);
    try {
      for (const file of files) {
        if (file.size === 0 || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
          this.uploadError.set('Each document must be between 1 byte and 10 MB.');
          continue;
        }
        try {
          const receipt = await this.service.uploadShipmentDocument(
            file,
            this.context().contractId,
          );
          if (this.destroy.destroyed) return;
          this.uploads.update((list) => [...list, receipt]);
        } catch (error: unknown) {
          const failure = featureError(error);
          if (failure) this.uploadError.set(failure.key);
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  /**
   * Drops a staged document; the server expires unclaimed uploads.
   * @param id - Staging receipt ID.
   * @returns {void}
   */
  protected removeUpload(id: string): void {
    this.uploads.update((list) => list.filter((upload) => upload.id !== id));
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving() && !this.uploading()) this.visible.set(false);
  }

  /**
   * Validates and records the shipment.
   * @param confirmAboveTolerance - True after the user accepted going above the tolerance.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async submit(confirmAboveTolerance = false): Promise<void> {
    if (this.saving() || this.uploading() || this.loading()) return;
    this.form.markAllAsTouched();
    this.nothingEntered.set(false);
    if (this.form.invalid || this.tooEarly()) return;
    const value = this.form.getRawValue();
    const lines = this.groups()
      .flatMap((group) => group.lines)
      .map((line) => ({
        deliveryLotId: line.deliveryLotId,
        quantity: parseDecimal(value.quantities[line.index]) ?? 0,
      }))
      .filter((line) => line.quantity > 0);
    if (!lines.length) {
      this.nothingEntered.set(true);
      return;
    }
    const uploads = this.uploads();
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
    const owns = (): boolean => ownsScope() && this.visible();
    this.saving.set(true);
    this.error.set(null);
    this.confirmAbove.set(false);
    try {
      await this.service.recordShipment({
        id: contractId,
        body: {
          shipmentCode: value.shipmentCode.trim(),
          shipmentDate: formatLocalDate(value.shipmentDate),
          note: value.note.trim() || null,
          lines,
          uploadIds: uploads.map((upload) => upload.id),
          uploadRowVersions: Object.fromEntries(
            uploads.map((upload) => [upload.id, upload.rowVersion]),
          ),
          confirmAboveTolerance,
        },
      });
      if (!owns()) return;
      void this.modalToast.show({
        key: 'Shipment recorded.',
        severity: 'success',
        owns: ownsScope,
      });
      this.visible.set(false);
      this.recorded.emit();
    } catch (error: unknown) {
      if (!owns()) return;
      if (
        extractProblemDetails(error)?.errorCode === API_ERROR_CODES.BuyerShipment_AboveTolerance
      ) {
        this.confirmAbove.set(true);
        return;
      }
      const failure = featureError(error);
      if (failure?.conflict) this.error.set(failure);
      else if (failure)
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
