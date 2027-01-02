import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
import {
  ChangeSupplyRequestItem,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
  SupplyRequestItemResponse as SupplyRequestItemDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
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
  isAfterExpiry,
  shortLabelOf,
  LOOKUP_PAGE_SIZE,
  REASON_VALIDATORS,
  supplyStatusLabel,
  supplyStatusSeverity,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

type RequestItemForm = FormGroup<{
  id: FormControl<string | null>;
  contractItemId: FormControl<string | null>;
  quantityNeeded: FormControl<string>;
  memberPurchasePrice: FormControl<string>;
  downgradedMemberPrice: FormControl<string>;
  serviceFeePerUnit: FormControl<string>;
  qualityCriteria: FormControl<string>;
  responseDeadline: FormControl<Date | null>;
  deliveryDeadline: FormControl<Date | null>;
}>;

type ChangeItemForm = FormGroup<{
  quantityNeeded: FormControl<string>;
  memberPurchasePrice: FormControl<string>;
  downgradedMemberPrice: FormControl<string>;
  serviceFeePerUnit: FormControl<string>;
  qualityCriteria: FormControl<string>;
  responseDeadline: FormControl<Date | null>;
  deliveryDeadline: FormControl<Date | null>;
}>;

/**
 * Formats an optional number for a text input.
 * @param value - Stored number.
 * @returns {string} Input text, empty when missing.
 */
function numberText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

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

/**
 * Keeps the substandard purchase price (optional) strictly below the member purchase price (AMENDMENT-v0.7 §A4).
 * @returns {ValidatorFn} Group validator reporting `downgradedNotBelow`.
 */
function downgradedBelowMember(): ValidatorFn {
  return (group) => {
    const downgraded = parseDecimal(String(group.get('downgradedMemberPrice')?.value ?? ''));
    const member = parseDecimal(String(group.get('memberPurchasePrice')?.value ?? ''));
    if (downgraded === null || member === null) return null;
    return downgraded < member ? null : { downgradedNotBelow: true };
  };
}

/**
 * Keeps the service fee per unit at most the member purchase price (GBR-150).
 * @returns {ValidatorFn} Group validator reporting `feeAbovePrice`.
 */
function feeWithinMemberPrice(): ValidatorFn {
  return (group) => {
    const fee = parseDecimal(String(group.get('serviceFeePerUnit')?.value ?? ''));
    const member = parseDecimal(String(group.get('memberPurchasePrice')?.value ?? ''));
    return fee !== null && member !== null && fee > member ? { feeAbovePrice: true } : null;
  };
}

/** Days a deadline of a published item may move to; the day it already has always stays valid. */
interface DeadlineBounds {
  current: Date | null;
  min: Date;
  max: Date | null;
}

/** Allowed days of both deadlines of a published item. */
interface ItemDeadlineBounds {
  response: DeadlineBounds;
  delivery: DeadlineBounds;
}

/**
 * Keeps a changed deadline inside the range a published item accepts.
 * @param bounds - Current, earliest and latest allowed day.
 * @returns {ValidatorFn} Control validator reporting `deadlineOutOfRange`.
 */
function deadlineInRange(bounds: DeadlineBounds): ValidatorFn {
  return (control) => {
    const value: unknown = control.value;
    if (!(value instanceof Date)) return null;
    const day = formatLocalDate(value) ?? '';
    if (bounds.current && day === formatLocalDate(bounds.current)) return null;
    const min = formatLocalDate(bounds.min) ?? '';
    const max = bounds.max ? (formatLocalDate(bounds.max) ?? '') : '';
    return day < min || (max !== '' && day > max) ? { deadlineOutOfRange: true } : null;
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
    ModalFocus,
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
  private readonly modalToast = inject(ModalActionToastService);
  private modalAttempt = 0;
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly requests = signal<SupplyRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly editing = signal<SupplyRequestDetailDto | 'new' | null>(null);
  protected readonly publishing = signal<SupplyRequestDetailDto | null>(null);
  protected readonly changing = signal<SupplyRequestDetailDto | null>(null);
  /** Allowed deadline ranges of each item in the change dialog, by item index. */
  protected readonly changeBounds = signal<ItemDeadlineBounds[]>([]);
  protected readonly closing = signal<SupplyRequestDetailDto | null>(null);
  /** Draft waiting for the delete confirmation, or null. */
  protected readonly deleting = signal<SupplyRequestDetailDto | null>(null);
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

  protected readonly changeForm = new FormGroup({
    reason: new FormControl('', { nonNullable: true, validators: REASON_VALIDATORS }),
    items: new FormArray<ChangeItemForm>([]),
  });

  protected readonly closeForm = new FormGroup({
    reason: new FormControl('', { nonNullable: true, validators: REASON_VALIDATORS }),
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
      ctx.items,
    );
  }

  /**
   * Labels the unit of a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit label.
   */
  protected unitLabel(contractItemId: string): string {
    const ctx = this.context();
    return shortLabelOf(ctx.lookups.units, ctx.items.find((i) => i.id === contractItemId)?.unitId);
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
    memberPurchasePrice?: number | null;
    downgradedMemberPrice?: number | null;
    serviceFeePerUnit?: number | null;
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
        quantityNeeded: new FormControl(numberText(seed.quantityNeeded), {
          nonNullable: true,
          validators: [
            Validators.required,
            quantityValidator((control) =>
              this.unitLabel(control.parent?.get('contractItemId')?.value ?? ''),
            ),
          ],
        }),
        memberPurchasePrice: new FormControl(numberText(seed.memberPurchasePrice), {
          nonNullable: true,
          validators: [Validators.required, decimalValidator({ scale: 2, allowZero: false })],
        }),
        downgradedMemberPrice: new FormControl(numberText(seed.downgradedMemberPrice), {
          nonNullable: true,
          validators: [decimalValidator({ scale: 2, allowZero: false })],
        }),
        serviceFeePerUnit: new FormControl(numberText(seed.serviceFeePerUnit ?? 0), {
          nonNullable: true,
          validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
        }),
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
      {
        validators: [
          responseBeforeDelivery(),
          this.deliveryWithinContract(),
          downgradedBelowMember(),
          feeWithinMemberPrice(),
        ],
      },
    );
    row.controls.contractItemId.valueChanges.subscribe((id) => {
      row.controls.quantityNeeded.updateValueAndValidity();
      const item = this.context().items.find((i) => i.id === id);
      if (!item) return;
      if (!row.controls.qualityCriteria.value)
        row.controls.qualityCriteria.setValue(item.qualityCriteria);
      if (!row.controls.deliveryDeadline.value)
        row.controls.deliveryDeadline.setValue(parseLocalDate(item.deliveryDeadline));
    });
    row.controls.quantityNeeded.updateValueAndValidity();
    return row;
  }

  /**
   * Latest day the orchards may deliver an item: the deadline the cooperative agreed with the buyer.
   * @param contractItemId - Contract item of the row.
   * @returns {Date | null} Deadline of the contract item, or null when no item is chosen.
   */
  protected contractDeadline(contractItemId: string | null): Date | null {
    return parseLocalDate(
      this.context().items.find((i) => i.id === contractItemId)?.deliveryDeadline,
    );
  }

  /**
   * Rejects a delivery deadline later than the one of the contract item (GBR-122).
   * @returns {ValidatorFn} Group validator reporting `deliveryAfterContract`.
   */
  private deliveryWithinContract(): ValidatorFn {
    return (group) => {
      const delivery: unknown = group.get('deliveryDeadline')?.value;
      const limit = this.contractDeadline(group.get('contractItemId')?.value ?? null);
      return isAfterExpiry(delivery, limit) ? { deliveryAfterContract: true } : null;
    };
  }

  /**
   * Opens the editor for a new draft prefilled with every contract item.
   * @returns {void}
   */
  protected create(): void {
    this.modalAttempt++;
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
    this.modalAttempt++;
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
      memberPurchasePrice: parseDecimal(item.memberPurchasePrice),
      downgradedMemberPrice: parseDecimal(item.downgradedMemberPrice),
      serviceFeePerUnit: parseDecimal(item.serviceFeePerUnit) ?? 0,
      qualityCriteria: item.qualityCriteria.trim(),
      responseDeadline: formatLocalDate(item.responseDeadline),
      deliveryDeadline: formatLocalDate(item.deliveryDeadline),
    }));
    const scope = this.context().contractId;
    const targetAtSubmit = this.editing();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.editing() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      if (target === 'new') {
        await this.service.createSupplyRequest({
          id: this.context().contractId,
          body: { requestCode: value.requestCode.trim(), notes: value.notes.trim() || null, items },
        });
        void this.modalToast.show({
          key: 'Draft supply request created.',
          severity: 'success',
          owns: ownsScope,
        });
      } else {
        await this.service.updateSupplyRequest({
          id: target.id,
          body: {
            rowVersion: target.rowVersion,
            notes: value.notes.trim() || null,
            items: items.map((item, index) => ({ ...item, id: value.items[index]?.id ?? null })),
            removedItemIds: target.items
              .map((item) => item.id)
              .filter((id) => !value.items.some((row) => row.id === id)),
          },
        });
        void this.modalToast.show({
          key: 'Draft supply request saved.',
          severity: 'success',
          owns: ownsScope,
        });
      }
      if (this.destroy.destroyed) return;
      this.editing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Opens the publication confirmation for a draft.
   * @param request - Draft selected by the user.
   * @returns {void}
   */
  protected openPublish(request: SupplyRequestDetailDto): void {
    this.modalAttempt++;
    this.dialogError.set(null);
    this.publishing.set(request);
  }

  /**
   * Publishes the draft chosen in the confirmation dialog.
   * @returns {Promise<void>} Completion of the publish request.
   */
  protected async publish(): Promise<void> {
    const target = this.publishing();
    if (!target || this.saving()) return;
    const scope = this.context().contractId;
    const targetAtSubmit = this.publishing();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.publishing() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.publishSupplyRequest({
        id: target.id,
        body: { rowVersion: target.rowVersion },
      });
      if (this.destroy.destroyed) return;
      void this.modalToast.show({
        key: 'Supply request published to member orchards.',
        severity: 'success',
        owns: ownsScope,
      });
      this.publishing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Opens the change dialog of a published request with every item prefilled.
   * @param request - Published supply request.
   * @returns {void}
   */
  protected openChange(request: SupplyRequestDetailDto): void {
    this.modalAttempt++;
    this.changeForm.reset();
    this.changeForm.controls.items.clear();
    const bounds = request.items.map((item) => this.deadlineBounds(item));
    this.changeBounds.set(bounds);
    for (const [index, item] of request.items.entries()) {
      const range = bounds[index] ?? this.deadlineBounds(item);
      this.changeForm.controls.items.push(
        new FormGroup(
          {
            quantityNeeded: new FormControl(numberText(item.quantityNeeded), {
              nonNullable: true,
              validators: [
                Validators.required,
                quantityValidator(() => this.unitLabel(item.contractItemId)),
              ],
            }),
            memberPurchasePrice: new FormControl(numberText(item.memberPurchasePrice), {
              nonNullable: true,
              validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
            }),
            downgradedMemberPrice: new FormControl(numberText(item.downgradedMemberPrice), {
              nonNullable: true,
              validators: [decimalValidator({ scale: 2, allowZero: false })],
            }),
            serviceFeePerUnit: new FormControl(numberText(item.serviceFeePerUnit ?? 0), {
              nonNullable: true,
              validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
            }),
            qualityCriteria: new FormControl(item.qualityCriteria, {
              nonNullable: true,
              validators: [Validators.required, Validators.maxLength(1000)],
            }),
            responseDeadline: new FormControl<Date | null>(parseLocalDate(item.responseDeadline), [
              Validators.required,
              deadlineInRange(range.response),
            ]),
            deliveryDeadline: new FormControl<Date | null>(parseLocalDate(item.deliveryDeadline), [
              Validators.required,
              deadlineInRange(range.delivery),
            ]),
          },
          {
            validators: [responseBeforeDelivery(), downgradedBelowMember(), feeWithinMemberPrice()],
          },
        ),
      );
    }
    this.dialogError.set(null);
    this.changing.set(request);
  }

  /**
   * Whether the edited row raises the item's terms version, so committed orchards must reconfirm:
   * the quality criteria changed, the member purchase price went down or the service fee went up.
   * @param index - Row index in the change form.
   * @returns {boolean} True when the change asks committed orchards to reconfirm.
   */
  protected bumpsTerms(index: number): boolean {
    const item = this.changing()?.items[index];
    const row = this.changeForm.controls.items.at(index);
    if (!item || !row) return false;
    const value = row.getRawValue();
    if (value.qualityCriteria.trim() !== item.qualityCriteria.trim()) return true;
    const fee = parseDecimal(value.serviceFeePerUnit);
    if (fee !== null && fee > (item.serviceFeePerUnit ?? 0)) return true;
    const price = parseDecimal(value.memberPurchasePrice);
    return item.memberPurchasePrice !== null && price !== null && price < item.memberPurchasePrice;
  }

  /**
   * Ranges the deadlines of a published item may move to. The response deadline can only be
   * extended; the delivery deadline moves either way up to the one agreed with the buyer. The
   * form keeps the response deadline on or before the delivery deadline.
   * @param item - Published item.
   * @returns {ItemDeadlineBounds} Allowed days of both deadlines.
   */
  private deadlineBounds(item: SupplyRequestItemDto): ItemDeadlineBounds {
    const response = parseLocalDate(item.responseDeadline);
    return {
      response: {
        current: response,
        min: response && response > this.today ? response : this.today,
        max: null,
      },
      delivery: {
        current: parseLocalDate(item.deliveryDeadline),
        min: this.today,
        max: this.contractDeadline(item.contractItemId),
      },
    };
  }

  /**
   * First day a date picker offers: an older current day stays visible in the field.
   * @param bounds - Allowed days of the deadline.
   * @returns {Date} Earliest day of the picker.
   */
  protected pickerMin(bounds: DeadlineBounds | undefined): Date {
    if (!bounds) return this.today;
    return bounds.current && bounds.current < bounds.min ? bounds.current : bounds.min;
  }

  /**
   * Builds the change line of one item, sending only the values that differ.
   * @param item - Current item.
   * @param row - Edited row.
   * @returns {ChangeSupplyRequestItem | null} Change line, or null when the row is unchanged.
   */
  private changeLine(
    item: SupplyRequestItemDto,
    row: ChangeItemForm,
  ): ChangeSupplyRequestItem | null {
    const value = row.getRawValue();
    const quantity = parseDecimal(value.quantityNeeded);
    const price = parseDecimal(value.memberPurchasePrice);
    const downgraded = parseDecimal(value.downgradedMemberPrice);
    const fee = parseDecimal(value.serviceFeePerUnit);
    const criteria = value.qualityCriteria.trim();
    const deadline = formatLocalDate(value.responseDeadline);
    const delivery = formatLocalDate(value.deliveryDeadline);
    const line: ChangeSupplyRequestItem = {
      id: item.id,
      quantityNeeded: quantity !== item.quantityNeeded ? quantity : null,
      memberPurchasePrice: price !== item.memberPurchasePrice ? price : null,
      downgradedMemberPrice:
        downgraded !== null && downgraded !== (item.downgradedMemberPrice ?? null)
          ? downgraded
          : null,
      serviceFeePerUnit: fee !== (item.serviceFeePerUnit ?? 0) ? fee : null,
      qualityCriteria: criteria !== item.qualityCriteria ? criteria : null,
      responseDeadline: deadline !== item.responseDeadline.slice(0, 10) ? deadline : null,
      deliveryDeadline: delivery !== item.deliveryDeadline.slice(0, 10) ? delivery : null,
    };
    const changed =
      line.quantityNeeded !== null ||
      line.memberPurchasePrice !== null ||
      line.downgradedMemberPrice !== null ||
      line.serviceFeePerUnit !== null ||
      line.qualityCriteria !== null ||
      line.responseDeadline !== null ||
      line.deliveryDeadline !== null;
    return changed ? line : null;
  }

  /**
   * Sends the changed items of the published request with the reason.
   * @returns {Promise<void>} Completion of the change request.
   */
  protected async saveChange(): Promise<void> {
    const target = this.changing();
    if (!target || this.saving()) return;
    this.changeForm.markAllAsTouched();
    if (this.changeForm.invalid) return;
    const rows = this.changeForm.controls.items.controls;
    const items = target.items
      .map((item, index) => {
        const row = rows[index];
        return row ? this.changeLine(item, row) : null;
      })
      .filter((line): line is ChangeSupplyRequestItem => line !== null);
    if (!items.length) {
      this.dialogError.set({
        key: 'Nothing was changed. Edit at least one value before saving.',
        fields: {},
        conflict: false,
      });
      return;
    }
    const scope = this.context().contractId;
    const targetAtSubmit = this.changing();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.changing() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.changeSupplyRequest({
        id: target.id,
        body: {
          rowVersion: target.rowVersion,
          reason: this.changeForm.controls.reason.value.trim(),
          items,
        },
      });
      if (this.destroy.destroyed) return;
      void this.modalToast.show({
        key: 'Supply request changed. Orchards have been notified.',
        severity: 'success',
        owns: ownsScope,
      });
      this.changing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Opens the close dialog of a published request.
   * @param request - Published supply request.
   * @returns {void}
   */
  protected openClose(request: SupplyRequestDetailDto): void {
    this.modalAttempt++;
    this.closeForm.reset();
    this.dialogError.set(null);
    this.closing.set(request);
  }

  /**
   * Closes the published request so orchards can no longer commit.
   * @returns {Promise<void>} Completion of the close request.
   */
  protected async close(): Promise<void> {
    const target = this.closing();
    if (!target || this.saving()) return;
    this.closeForm.markAllAsTouched();
    if (this.closeForm.invalid) return;
    const scope = this.context().contractId;
    const targetAtSubmit = this.closing();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.closing() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.closeSupplyRequest({
        id: target.id,
        body: {
          rowVersion: target.rowVersion,
          reason: this.closeForm.controls.reason.value.trim(),
        },
      });
      if (this.destroy.destroyed) return;
      void this.modalToast.show({
        key: 'Supply request closed. Orchards can no longer commit to it.',
        severity: 'success',
        owns: ownsScope,
      });
      this.closing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Asks before deleting a draft.
   * @param request - Draft to delete.
   * @returns {void}
   */
  protected openDelete(request: SupplyRequestDetailDto): void {
    this.modalAttempt++;
    this.deleting.set(request);
  }

  /**
   * Deletes the confirmed draft.
   * @returns {Promise<void>} Completion of the delete request.
   */
  protected async deleteDraft(): Promise<void> {
    const target = this.deleting();
    if (!target || this.saving()) return;
    const scope = this.context().contractId;
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.deleting() === target;
    this.saving.set(true);
    try {
      await this.service.deleteSupplyRequest(target.id, target.rowVersion);
      if (this.destroy.destroyed) return;
      void this.modalToast.show({ key: 'Draft deleted.', severity: 'success', owns: ownsScope });
      this.deleting.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
