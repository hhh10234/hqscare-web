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
import { ChangeSupplyRequestItem, SupplyRequestDetailDto, SupplyRequestItemDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  shortLabelOf,
  LOOKUP_PAGE_SIZE,
  REASON_VALIDATORS,
  supplyStatusLabel,
  supplyStatusSeverity,
} from '@app/features/output-contracts/utils/contract-format.util';

type RequestItemForm = FormGroup<{
  id: FormControl<string | null>;
  contractItemId: FormControl<string | null>;
  quantityNeeded: FormControl<string>;
  memberPurchasePrice: FormControl<string>;
  downgradedMemberPrice: FormControl<string>;
  qualityCriteria: FormControl<string>;
  responseDeadline: FormControl<Date | null>;
  deliveryDeadline: FormControl<Date | null>;
}>;

type ChangeItemForm = FormGroup<{
  quantityNeeded: FormControl<string>;
  memberPurchasePrice: FormControl<string>;
  downgradedMemberPrice: FormControl<string>;
  qualityCriteria: FormControl<string>;
  responseDeadline: FormControl<Date | null>;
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

/** Allowed response deadlines of a published item: from `min` up to its delivery deadline `max`. */
interface DeadlineBounds {
  min: Date;
  max: Date | null;
}

/**
 * Keeps a changed response deadline inside the range a published item accepts.
 * @param bounds - Earliest and latest allowed day.
 * @returns {ValidatorFn} Control validator reporting `deadlineOutOfRange`.
 */
function deadlineInRange(bounds: DeadlineBounds): ValidatorFn {
  return (control) => {
    const value: unknown = control.value;
    if (!(value instanceof Date)) return null;
    const day = formatLocalDate(value) ?? '';
    const min = formatLocalDate(bounds.min) ?? '';
    const max = bounds.max ? (formatLocalDate(bounds.max) ?? '') : '';
    return day < min || (max !== '' && day > max) ? { deadlineOutOfRange: true } : null;
  };
}

@Component({
  selector: 'app-supply-request-panel',
  imports: [
    Tooltip,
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
  protected readonly changing = signal<SupplyRequestDetailDto | null>(null);
  /** Allowed response deadline range of each item in the change dialog, by item index. */
  protected readonly changeBounds = signal<DeadlineBounds[]>([]);
  protected readonly closing = signal<SupplyRequestDetailDto | null>(null);
  protected readonly saving = signal(false);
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
          validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
        }),
        memberPurchasePrice: new FormControl(numberText(seed.memberPurchasePrice), {
          nonNullable: true,
          validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
        }),
        downgradedMemberPrice: new FormControl(numberText(seed.downgradedMemberPrice), {
          nonNullable: true,
          validators: [decimalValidator({ scale: 2, allowZero: false })],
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
      { validators: [responseBeforeDelivery(), downgradedBelowMember()] },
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
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const items = value.items.map((item) => ({
      contractItemId: item.contractItemId,
      quantityNeeded: parseDecimal(item.quantityNeeded),
      memberPurchasePrice: parseDecimal(item.memberPurchasePrice),
      downgradedMemberPrice: parseDecimal(item.downgradedMemberPrice),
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

  /**
   * Opens the change dialog of a published request with every item prefilled.
   * @param request - Published supply request.
   * @returns {void}
   */
  protected openChange(request: SupplyRequestDetailDto): void {
    this.changeForm.reset();
    this.changeForm.controls.items.clear();
    const bounds = request.items.map((item) => this.deadlineBounds(item));
    this.changeBounds.set(bounds);
    for (const [index, item] of request.items.entries()) {
      const range = bounds[index] ?? { min: this.today, max: null };
      this.changeForm.controls.items.push(
        new FormGroup(
          {
            quantityNeeded: new FormControl(numberText(item.quantityNeeded), {
              nonNullable: true,
              validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
            }),
            memberPurchasePrice: new FormControl(numberText(item.memberPurchasePrice), {
              nonNullable: true,
              validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
            }),
            downgradedMemberPrice: new FormControl(numberText(item.downgradedMemberPrice), {
              nonNullable: true,
              validators: [decimalValidator({ scale: 2, allowZero: false })],
            }),
            qualityCriteria: new FormControl(item.qualityCriteria, {
              nonNullable: true,
              validators: [Validators.required, Validators.maxLength(1000)],
            }),
            responseDeadline: new FormControl<Date | null>(parseLocalDate(item.responseDeadline), [
              Validators.required,
              deadlineInRange(range),
            ]),
          },
          { validators: downgradedBelowMember() },
        ),
      );
    }
    this.dialogError.set(null);
    this.changing.set(request);
  }

  /**
   * Whether the edited row raises the item's terms version, so committed orchards must reconfirm:
   * the quality criteria changed or the member purchase price went down.
   * @param index - Row index in the change form.
   * @returns {boolean} True when the change asks committed orchards to reconfirm.
   */
  protected bumpsTerms(index: number): boolean {
    const item = this.changing()?.items[index];
    const row = this.changeForm.controls.items.at(index);
    if (!item || !row) return false;
    const value = row.getRawValue();
    if (value.qualityCriteria.trim() !== item.qualityCriteria.trim()) return true;
    const price = parseDecimal(value.memberPurchasePrice);
    return item.memberPurchasePrice !== null && price !== null && price < item.memberPurchasePrice;
  }

  /**
   * Range a published response deadline may move to: never earlier than today or the current
   * deadline (it can only be extended) and never later than the item's delivery deadline.
   * @param item - Published item.
   * @returns {DeadlineBounds} Earliest and latest allowed day.
   */
  private deadlineBounds(item: SupplyRequestItemDto): DeadlineBounds {
    const current = parseLocalDate(item.responseDeadline);
    const min = current && current > this.today ? current : this.today;
    return { min, max: parseLocalDate(item.deliveryDeadline) };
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
    const criteria = value.qualityCriteria.trim();
    const deadline = formatLocalDate(value.responseDeadline);
    const line: ChangeSupplyRequestItem = {
      id: item.id,
      quantityNeeded: quantity !== item.quantityNeeded ? quantity : null,
      memberPurchasePrice: price !== item.memberPurchasePrice ? price : null,
      downgradedMemberPrice:
        downgraded !== null && downgraded !== (item.downgradedMemberPrice ?? null)
          ? downgraded
          : null,
      qualityCriteria: criteria !== item.qualityCriteria ? criteria : null,
      responseDeadline: deadline !== item.responseDeadline.slice(0, 10) ? deadline : null,
    };
    const changed =
      line.quantityNeeded !== null ||
      line.memberPurchasePrice !== null ||
      line.downgradedMemberPrice !== null ||
      line.qualityCriteria !== null ||
      line.responseDeadline !== null;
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
      this.notice.set('Supply request changed. Orchards have been notified.');
      this.changing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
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
      this.notice.set('Supply request closed. Orchards can no longer commit to it.');
      this.closing.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
