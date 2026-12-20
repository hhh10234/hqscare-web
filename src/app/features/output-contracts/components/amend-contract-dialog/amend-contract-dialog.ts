import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OutputContractDetailDto,
  OutputContractItemDto,
  StagedContractUploadReceipt,
  UpdateOutputContractItem,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import {
  CONTRACT_DOCUMENT_ACCEPT,
  CONTRACT_DOCUMENT_MAX_BYTES,
} from '@app/features/output-contracts/contract-create/contract-create';
import {
  ContractLookups,
  LookupOption,
} from '@app/features/output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '@app/features/output-contracts/services/output-contracts.service';
import {
  collectPages,
  LOOKUP_PAGE_SIZE,
  REASON_VALIDATORS,
} from '@app/features/output-contracts/utils/contract-format.util';
import { formatFileSize } from '@app/features/output-contracts/utils/file-download.util';
import { gradeSuggestions } from '@app/features/output-contracts/utils/grade-suggestions.util';

type AmendItemForm = FormGroup<{
  id: FormControl<string | null>;
  fruitTypeId: FormControl<string | null>;
  varietyId: FormControl<string | null>;
  unitId: FormControl<string | null>;
  qualityCriteria: FormControl<string>;
  grade: FormControl<string>;
  requiredQuantity: FormControl<string>;
  agreedUnitPrice: FormControl<string>;
  deliveryDeadline: FormControl<Date | null>;
}>;

/**
 * Rejects a required quantity below the quantity already accepted for the item (MSG-96).
 * @param accepted - Accepted quantity of the item, from the fulfillment progress.
 * @returns {ValidatorFn} Validator returning `belowAccepted`.
 */
function notBelowAccepted(accepted: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = parseDecimal(control.value);
    return value !== null && value < accepted ? { belowAccepted: true } : null;
  };
}

/**
 * Rejects an expiry date earlier than the signing date.
 * @returns {ValidatorFn} Group validator reporting `expiryBeforeSigning`.
 */
function expiryAfterSigning(): ValidatorFn {
  return (group) => {
    const signing: unknown = group.get('signingDate')?.value;
    const expiry: unknown = group.get('expiryDate')?.value;
    if (!(signing instanceof Date) || !(expiry instanceof Date)) return null;
    const a = formatLocalDate(signing);
    const b = formatLocalDate(expiry);
    return a && b && b < a ? { expiryBeforeSigning: true } : null;
  };
}

/**
 * Formats an optional number for a text input.
 * @param value - Stored number.
 * @returns {string} Input text, empty when missing.
 */
function numberText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Amends an open output contract with a mandatory reason and an optional appendix (UC-088).
 */
@Component({
  selector: 'app-amend-contract-dialog',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Select,
    Textarea,
  ],
  templateUrl: './amend-contract-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmendContractDialog {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  readonly contract = input.required<OutputContractDetailDto>();
  readonly lookups = input.required<ContractLookups>();
  /** Accepted quantity per contract item ID, read from the fulfillment progress. */
  readonly accepted = input.required<Readonly<Record<string, number>>>();
  readonly visible = model(false);
  readonly amended = output<OutputContractDetailDto>();

  protected readonly accept = CONTRACT_DOCUMENT_ACCEPT;
  protected readonly size = formatFileSize;
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  /** Contract items already used by a supply or supplementary request: product and unit locked. */
  protected readonly inUse = signal<ReadonlySet<string>>(new Set());
  /** Grade names already used for each variety, offered while typing the grade. */
  protected readonly grades = gradeSuggestions((varietyId) =>
    this.service.gradeSuggestions({ varietyId }),
  );
  protected readonly appendix = signal<StagedContractUploadReceipt | null>(null);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<FeatureError | null>(null);

  protected readonly form = new FormGroup(
    {
      buyerName: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(200)],
      }),
      signingDate: new FormControl<Date | null>(null, Validators.required),
      expiryDate: new FormControl<Date | null>(null, Validators.required),
      notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
      items: new FormArray<AmendItemForm>([]),
      reason: new FormControl('', { nonNullable: true, validators: REASON_VALIDATORS }),
    },
    { validators: expiryAfterSigning() },
  );

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      untracked(() => {
        this.reset(this.contract());
        void this.loadUsage();
      });
    });
  }

  /**
   * Accepted quantity of a contract item.
   * @param id - Contract item UUID, or null for a new row.
   * @returns {number} Accepted quantity, zero when none.
   */
  protected acceptedOf(id: string | null): number {
    return id ? (this.accepted()[id] ?? 0) : 0;
  }

  /**
   * Whether a row is a contract item already used by a request.
   * @param item - Item row.
   * @returns {boolean} True when its product and unit are locked.
   */
  protected locked(item: AmendItemForm): boolean {
    const id = item.controls.id.value;
    return !!id && this.inUse().has(id);
  }

  /**
   * Fruit types offered on a row: active ones, plus the current one of an existing item.
   * @param item - Item row.
   * @returns {LookupOption[]} Fruit type options.
   */
  protected fruitTypesFor(item: AmendItemForm): LookupOption[] {
    const current = item.controls.fruitTypeId.value;
    return this.lookups().fruitTypes.filter((f) => f.active || f.id === current);
  }

  /**
   * Units offered on a row: active ones, plus the current one of an existing item.
   * @param item - Item row.
   * @returns {LookupOption[]} Unit options.
   */
  protected unitsFor(item: AmendItemForm): LookupOption[] {
    const current = item.controls.unitId.value;
    return this.lookups().units.filter((u) => u.active || u.id === current);
  }

  /**
   * Varieties of the fruit type chosen on a row; keeps an inactive variety already on the contract.
   * @param item - Item row.
   * @returns {LookupOption[]} Variety options.
   */
  protected varietiesFor(item: AmendItemForm): LookupOption[] {
    const fruitTypeId = item.controls.fruitTypeId.value;
    const current = item.controls.varietyId.value;
    return this.lookups().varieties.filter(
      (v) => v.parentId === fruitTypeId && (v.active || v.id === current),
    );
  }

  /**
   * Builds one item row from an existing contract item, or an empty new row.
   * @param seed - Existing contract item.
   * @returns {AmendItemForm} Item row form.
   */
  private itemRow(seed?: OutputContractItemDto): AmendItemForm {
    const accepted = seed ? (this.accepted()[seed.id] ?? 0) : 0;
    const item: AmendItemForm = new FormGroup({
      id: new FormControl<string | null>(seed?.id ?? null),
      fruitTypeId: new FormControl<string | null>(seed?.fruitTypeId ?? null, Validators.required),
      varietyId: new FormControl<string | null>(seed?.varietyId ?? null),
      unitId: new FormControl<string | null>(seed?.unitId ?? null, Validators.required),
      qualityCriteria: new FormControl(seed?.qualityCriteria ?? '', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(1000)],
      }),
      grade: new FormControl(seed?.grade ?? '', {
        nonNullable: true,
        validators: [Validators.maxLength(100)],
      }),
      requiredQuantity: new FormControl(numberText(seed?.requiredQuantity), {
        nonNullable: true,
        validators: [
          Validators.required,
          decimalValidator({ scale: 4, allowZero: false }),
          notBelowAccepted(accepted),
        ],
      }),
      agreedUnitPrice: new FormControl(numberText(seed?.agreedUnitPrice), {
        nonNullable: true,
        validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
      }),
      deliveryDeadline: new FormControl<Date | null>(
        parseLocalDate(seed?.deliveryDeadline),
        Validators.required,
      ),
    });
    item.controls.fruitTypeId.valueChanges.subscribe(() => item.controls.varietyId.setValue(null));
    item.controls.varietyId.valueChanges.subscribe((id) => void this.grades.load(id));
    void this.grades.load(item.controls.varietyId.value);
    return item;
  }

  /**
   * Fills the form from the current contract.
   * @param contract - Contract being amended.
   * @returns {void}
   */
  private reset(contract: OutputContractDetailDto): void {
    this.form.reset({
      buyerName: contract.buyerName ?? '',
      signingDate: parseLocalDate(contract.signingDate),
      expiryDate: parseLocalDate(contract.expiryDate),
      notes: contract.notes ?? '',
      reason: '',
    });
    this.form.controls.items.clear();
    for (const item of contract.items ?? []) this.form.controls.items.push(this.itemRow(item));
    this.inUse.set(new Set());
    this.appendix.set(null);
    this.uploadError.set(null);
    this.error.set(null);
  }

  /**
   * Finds the contract items used by supply or supplementary requests and locks their product.
   * @returns {Promise<void>} Completion of the lookups.
   */
  private async loadUsage(): Promise<void> {
    const contract = this.contract();
    const itemIds = new Set((contract.items ?? []).map((i) => i.id));
    try {
      const [requests, supplementary] = await Promise.all([
        collectPages((pageNumber) =>
          this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
        collectPages((pageNumber) =>
          this.service.listSupplementaryRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
      ]);
      if (this.destroy.destroyed) return;
      const used = new Set<string>();
      for (const request of requests)
        if (request.outputContractId === contract.id)
          for (const item of request.items) used.add(item.contractItemId);
      for (const request of supplementary)
        if (itemIds.has(request.contractItemId)) used.add(request.contractItemId);
      this.inUse.set(used);
      for (const row of this.form.controls.items.controls) {
        if (!this.locked(row)) continue;
        row.controls.fruitTypeId.disable({ emitEvent: false });
        row.controls.varietyId.disable({ emitEvent: false });
        row.controls.unitId.disable({ emitEvent: false });
      }
    } catch {
      // The backend still rejects a change to an item in use (MSG-14); the form stays editable.
    }
  }

  protected addItem(): void {
    this.form.controls.items.push(this.itemRow());
  }

  /**
   * Removes a row unless it is the last one or an item already in use.
   * @param index - Row index.
   * @returns {void}
   */
  protected removeItem(index: number): void {
    const row = this.form.controls.items.at(index);
    if (this.form.controls.items.length > 1 && !this.locked(row))
      this.form.controls.items.removeAt(index);
  }

  /**
   * Stages one appendix document (replaces a previously chosen one).
   * @param event - File input change event.
   * @returns {Promise<void>} Completion of the upload.
   */
  protected async upload(event: Event): Promise<void> {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files?.[0]) return;
    const file = input.files[0];
    input.value = '';
    this.uploadError.set(null);
    if (file.size === 0 || file.size > CONTRACT_DOCUMENT_MAX_BYTES) {
      this.uploadError.set('Each document must be between 1 byte and 10 MB.');
      return;
    }
    this.uploading.set(true);
    try {
      const receipt = await this.service.uploadAmendmentAppendix(file, this.contract().id ?? '');
      if (!this.destroy.destroyed) this.appendix.set(receipt);
    } catch (error: unknown) {
      if (!this.destroy.destroyed)
        this.uploadError.set(featureError(error)?.key ?? 'The document could not be uploaded.');
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  protected close(visible: boolean): void {
    if (!visible && !this.saving() && !this.uploading()) this.visible.set(false);
  }

  /**
   * Sends the amendment with the reason, removed items and optional appendix.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    if (this.saving() || this.uploading()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const contract = this.contract();
    const value = this.form.getRawValue();
    const items: UpdateOutputContractItem[] = value.items.map((item) => ({
      id: item.id,
      fruitTypeId: item.fruitTypeId,
      varietyId: item.varietyId,
      unitId: item.unitId,
      qualityCriteria: item.qualityCriteria.trim(),
      grade: item.grade.trim() || null,
      requiredQuantity: parseDecimal(item.requiredQuantity),
      agreedUnitPrice: parseDecimal(item.agreedUnitPrice),
      deliveryDeadline: formatLocalDate(item.deliveryDeadline),
    }));
    const kept = new Set(items.map((i) => i.id));
    const removedItemIds = (contract.items ?? []).map((i) => i.id).filter((id) => !kept.has(id));
    const appendix = this.appendix();
    this.saving.set(true);
    this.error.set(null);
    try {
      const detail = await this.service.amendContract({
        id: contract.id ?? '',
        body: {
          rowVersion: contract.rowVersion ?? '',
          buyerName: value.buyerName.trim(),
          signingDate: formatLocalDate(value.signingDate),
          expiryDate: formatLocalDate(value.expiryDate),
          notes: value.notes.trim() || null,
          items,
          removedItemIds,
          reason: value.reason.trim(),
          appendixUploadId: appendix?.id ?? null,
          uploadRowVersions: appendix ? { [appendix.id]: appendix.rowVersion } : {},
        },
      });
      if (this.destroy.destroyed) return;
      this.visible.set(false);
      this.amended.emit(detail);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
