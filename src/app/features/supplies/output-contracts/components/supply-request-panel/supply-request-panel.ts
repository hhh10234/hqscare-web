import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SupplyRequestDetailResponse as SupplyRequestDetailDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  labelOf,
  LOOKUP_PAGE_SIZE,
  supplyStatusLabel,
  supplyStatusSeverity,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

type RequestItemForm = FormGroup<{
  id: FormControl<string | null>;
  contractItemId: FormControl<string | null>;
  quantityNeeded: FormControl<string>;
  qualityCriteria: FormControl<string>;
  responseDeadline: FormControl<Date | null>;
  deliveryDeadline: FormControl<Date | null>;
}>;

/**
 * Rejects a response deadline later than the delivery deadline of the same row.
 * @returns {ValidatorFn} Group validator reporting `responseAfterDelivery`.
 */
function responseBeforeDelivery(): ValidatorFn {
  return (group) => {
    const response: unknown = group.get('responseDeadline')?.value;
    const delivery: unknown = group.get('deliveryDeadline')?.value;
    if (!(response instanceof Date) || !(delivery instanceof Date)) return null;
    const a = formatLocalDate(response);
    const b = formatLocalDate(delivery);
    return a && b && a > b ? { responseAfterDelivery: true } : null;
  };
}

@Component({
  selector: 'app-supply-request-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
  ],
  templateUrl: './supply-request-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyRequestPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly requests = signal<SupplyRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly editing = signal<SupplyRequestDetailDto | 'new' | null>(null);
  protected readonly publishing = signal<SupplyRequestDetailDto | null>(null);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly statusLabel = supplyStatusLabel;
  protected readonly statusSeverity = supplyStatusSeverity;
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));

  protected readonly form = new FormGroup({
    requestCode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(50)],
    }),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    items: new FormArray<RequestItemForm>([]),
  });

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    effect(() => {
      this.context();
      untracked(() => void this.load());
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string | null): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
    );
  }

  /**
   * Labels the unit of a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit label.
   */
  protected unitLabel(contractItemId: string): string {
    const ctx = this.context();
    return labelOf(ctx.lookups.units, ctx.items.find((i) => i.id === contractItemId)?.unitId);
  }

  /** Contract items offered by the item picker. */
  protected itemOptions(): { id: string; label: string }[] {
    return this.context().items.map((item) => ({ id: item.id, label: this.itemLabel(item.id) }));
  }

  /**
   * Loads every supply request and keeps the ones of this contract.
   * @returns {Promise<void>} Completion of the list requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const contractId = this.context().contractId;
    this.loading.set(true);
    this.error.set(null);
    try {
      const all = await collectPages((pageNumber) =>
        this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.requests.set(all.filter((r) => r.outputContractId === contractId));
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Builds one item row, prefilled from an existing request item or a contract item.
   * @param seed - Values to start from.
   * @returns {RequestItemForm} Item row form.
   */
  private itemRow(seed: {
    id?: string | null;
    contractItemId?: string | null;
    quantityNeeded?: number | null;
    qualityCriteria?: string;
    responseDeadline?: string | null;
    deliveryDeadline?: string | null;
  }): RequestItemForm {
    const row: RequestItemForm = new FormGroup(
      {
        id: new FormControl<string | null>(seed.id ?? null),
        contractItemId: new FormControl<string | null>(
          seed.contractItemId ?? null,
          Validators.required,
        ),
        quantityNeeded: new FormControl(
          seed.quantityNeeded === null || seed.quantityNeeded === undefined
            ? ''
            : String(seed.quantityNeeded),
          {
            nonNullable: true,
            validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
          },
        ),
        qualityCriteria: new FormControl(seed.qualityCriteria ?? '', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(1000)],
        }),
        responseDeadline: new FormControl<Date | null>(
          parseLocalDate(seed.responseDeadline),
          Validators.required,
        ),
        deliveryDeadline: new FormControl<Date | null>(
          parseLocalDate(seed.deliveryDeadline),
          Validators.required,
        ),
      },
      { validators: responseBeforeDelivery() },
    );
    row.controls.contractItemId.valueChanges.subscribe((id) => {
      const item = this.context().items.find((i) => i.id === id);
      if (!item) return;
      if (!row.controls.qualityCriteria.value)
        row.controls.qualityCriteria.setValue(item.qualityCriteria);
      if (!row.controls.deliveryDeadline.value)
        row.controls.deliveryDeadline.setValue(parseLocalDate(item.deliveryDeadline));
    });
    return row;
  }

  /**
   * Opens the editor for a new draft prefilled with every contract item.
   * @returns {void}
   */
  protected create(): void {
    this.form.reset();
    this.form.controls.requestCode.enable();
    this.form.controls.items.clear();
    for (const item of this.context().items) {
      this.form.controls.items.push(
        this.itemRow({
          contractItemId: item.id,
          quantityNeeded: item.requiredQuantity,
          qualityCriteria: item.qualityCriteria,
          deliveryDeadline: item.deliveryDeadline,
        }),
      );
    }
    if (!this.form.controls.items.length) this.addItem();
    this.dialogError.set(null);
    this.editing.set('new');
  }

  /**
   * Opens the editor for an existing draft.
   * @param request - Draft supply request.
   * @returns {void}
   */
  protected edit(request: SupplyRequestDetailDto): void {
    this.form.reset({ requestCode: request.requestCode, notes: request.notes ?? '' });
    this.form.controls.requestCode.disable();
    this.form.controls.items.clear();
    for (const item of request.items) this.form.controls.items.push(this.itemRow(item));
    this.dialogError.set(null);
    this.editing.set(request);
  }

  /**
   * Appends an empty item row.
   * @returns {void}
   */
  protected addItem(): void {
    this.form.controls.items.push(this.itemRow({}));
  }

  /**
   * Removes an item row while keeping at least one.
   * @param index - Row index.
   * @returns {void}
   */
  protected removeItem(index: number): void {
    if (this.form.controls.items.length > 1) this.form.controls.items.removeAt(index);
  }

  /**
   * Closes the editor unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closeEditor(visible: boolean): void {
    if (!visible && !this.saving()) this.editing.set(null);
  }

  /**
   * Creates or updates the draft from the editor.
   * @returns {Promise<void>} Completion of the save request.
   */
  protected async save(): Promise<void> {
    const target = this.editing();
    if (!target || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const items = value.items.map((item) => ({
      contractItemId: item.contractItemId,
      quantityNeeded: parseDecimal(item.quantityNeeded),
      qualityCriteria: item.qualityCriteria.trim(),
      responseDeadline: formatLocalDate(item.responseDeadline),
      deliveryDeadline: formatLocalDate(item.deliveryDeadline),
    }));
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      if (target === 'new') {
        await this.service.createSupplyRequest({
          id: this.context().contractId,
          body: { requestCode: value.requestCode.trim(), notes: value.notes.trim() || null, items },
        });
        this.notice.set('Draft supply request created.');
      } else {
        await this.service.updateSupplyRequest({
          id: target.id,
          body: {
            rowVersion: target.rowVersion,
            notes: value.notes.trim() || null,
            items: items.map((item, index) => ({ ...item, id: value.items[index]?.id ?? null })),
          },
        });
        this.notice.set('Draft supply request saved.');
      }
      if (this.destroy.destroyed) return;
      this.editing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Publishes the draft chosen in the confirmation dialog.
   * @returns {Promise<void>} Completion of the publish request.
   */
  protected async publish(): Promise<void> {
    const target = this.publishing();
    if (!target || this.saving()) return;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.publishSupplyRequest({
        id: target.id,
        body: { rowVersion: target.rowVersion },
      });
      if (this.destroy.destroyed) return;
      this.notice.set('Supply request published to member orchards.');
      this.publishing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
