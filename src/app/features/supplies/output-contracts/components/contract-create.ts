import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { CreateOutputContractItem, StagedContractUploadReceipt } from '@api/models';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ContractLookups, EMPTY_LOOKUPS, LookupOption } from '../models/contract-lookups.model';
import { OutputContractsService } from '../services/output-contracts.service';

/** File extensions accepted by the commercial document staging endpoint. */
export const CONTRACT_DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.docx,.xlsx';

/** Largest file accepted by the staging endpoint, in bytes. */
export const CONTRACT_DOCUMENT_MAX_BYTES = 10_000_000;

type ItemForm = FormGroup<{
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
 * Rejects an expiry date earlier than the signing date of the same form.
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

@Component({
  selector: 'app-contract-create',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Select,
    Textarea,
  ],
  templateUrl: './contract-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractCreate implements HasUnsavedChanges {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly fruitSelects = viewChildren<Select>('fruitSelect');
  private readonly varietySelects = viewChildren<Select>('varietySelect');
  protected readonly itemKeys = new WeakMap<ItemForm, number>();
  private nextItemKey = 0;
  private lookupSequence = 0;
  private discardResolve: ((allow: boolean) => void) | null = null;
  protected readonly accept = CONTRACT_DOCUMENT_ACCEPT;
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly lookups = signal<ContractLookups>(EMPTY_LOOKUPS);
  protected readonly lookupsFailed = signal(false);
  protected readonly documents = signal<StagedContractUploadReceipt[]>([]);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly formTick = signal(0);
  protected readonly error = signal<FeatureError | null>(null);

  /** When true, hides standalone header/back navigation and emits modal events. */
  readonly embeddedModal = input(true);
  /** Emitted with the newly created contract UUID when saved in embedded modal mode. */
  readonly created = output<string>();
  /** Emitted when Cancel is confirmed inside an embedded modal dialog. */
  readonly cancelled = output<void>();
  protected readonly activeUnits = computed(() => this.lookups().units.filter((u) => u.active));
  protected readonly activeFruitTypes = computed(() =>
    this.lookups().fruitTypes.filter((f) => f.active),
  );

  protected readonly form = new FormGroup(
    {
      contractCode: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(50)],
      }),
      buyerName: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(200)],
      }),
      signingDate: new FormControl<Date | null>(null, Validators.required),
      expiryDate: new FormControl<Date | null>(null, Validators.required),
      notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
      items: new FormArray<ItemForm>([]),
    },
    { validators: expiryAfterSigning() },
  );

  constructor() {
    this.addItem();
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    void this.loadLookups();
  }

  /** Reports whether unsaved contract edits, staged uploads, or an active request exist. */
  hasUnsavedChanges(): boolean {
    return (
      !this.destroy.destroyed &&
      (this.saving() || this.uploading() || this.form.dirty || this.documents().length > 0)
    );
  }

  /** Opens discard confirmation when unsaved contract changes exist. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.saving() || this.uploading()) {
      return Promise.resolve(false);
    }
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }

  /** Settles the discard confirmation dialog. */
  protected resolveDiscard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }

  /** Requests cancellation through the dialog host when writes have settled. */
  protected requestCancel(): void {
    if (!this.saving() && !this.uploading()) this.cancelled.emit();
  }

  /**
   * Loads catalogs used by the item pickers.
   * @returns {Promise<void>} Completion of the lookup request.
   */
  protected async loadLookups(): Promise<void> {
    const ticket = ++this.lookupSequence;
    this.lookupsFailed.set(false);
    try {
      const lookups = await this.service.lookups();
      if (!this.destroy.destroyed && ticket === this.lookupSequence) this.lookups.set(lookups);
    } catch {
      if (!this.destroy.destroyed && ticket === this.lookupSequence) this.lookupsFailed.set(true);
    }
  }

  /**
   * Lists active varieties belonging to the fruit type chosen on an item row.
   * @param item - Item row form.
   * @returns {LookupOption[]} Selectable varieties.
   */
  protected varietiesFor(item: ItemForm): LookupOption[] {
    const fruitTypeId = item.controls.fruitTypeId.value;
    return this.lookups().varieties.filter((v) => v.active && v.parentId === fruitTypeId);
  }

  /**
   * Appends an empty contract item row.
   * @returns {void}
   */
  protected addItem(): void {
    const item: ItemForm = new FormGroup({
      fruitTypeId: new FormControl<string | null>(null, Validators.required),
      varietyId: new FormControl<string | null>(null),
      unitId: new FormControl<string | null>(null, Validators.required),
      qualityCriteria: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(1000)],
      }),
      grade: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
      requiredQuantity: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
      }),
      agreedUnitPrice: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
      }),
      deliveryDeadline: new FormControl<Date | null>(null, Validators.required),
    });
    this.itemKeys.set(item, this.nextItemKey++);
    item.controls.fruitTypeId.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        const index = this.form.controls.items.controls.indexOf(item);
        const picker = this.varietySelects()[index];
        const focused =
          picker?.overlayVisible || picker?.el.nativeElement.contains(document.activeElement);
        picker?.hide();
        if (focused) this.fruitSelects()[index]?.focus();
        this.error.set(null);
        item.controls.varietyId.reset(null);
      });
    this.form.controls.items.push(item);
  }

  /**
   * Removes a contract item row while keeping at least one row.
   * @param index - Row index.
   * @returns {void}
   */
  protected removeItem(index: number): void {
    if (this.form.controls.items.length > 1) {
      this.varietySelects()[index]?.hide();
      this.form.controls.items.removeAt(index);
    }
  }

  /**
   * Stages the selected files one by one and keeps their receipts.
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
          const receipt = await this.service.uploadCommercialDocument(file);
          if (this.destroy.destroyed) return;
          this.documents.update((list) => [...list, receipt]);
        } catch (error: unknown) {
          this.uploadError.set(featureError(error)?.key ?? 'The document could not be uploaded.');
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.uploading.set(false);
    }
  }

  /**
   * Drops a staged document from this contract; the server expires unclaimed uploads.
   * @param id - Staging receipt ID.
   * @returns {void}
   */
  protected removeDocument(id: string): void {
    this.documents.update((list) => list.filter((doc) => doc.id !== id));
  }

  /**
   * Formats a byte count for display.
   * @param bytes - File size in bytes.
   * @returns {string} Size in KB or MB.
   */
  protected fileSize(bytes: number): string {
    return bytes >= 1_000_000
      ? `${(bytes / 1_000_000).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1000))} KB`;
  }

  /**
   * Validates and submits the contract, then opens its detail page.
   * @returns {Promise<void>} Completion of the create request.
   */
  protected async save(): Promise<void> {
    if (this.saving() || this.uploading()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const items: CreateOutputContractItem[] = value.items.map((item) => ({
      fruitTypeId: item.fruitTypeId,
      varietyId: item.fruitTypeId ? item.varietyId : null,
      unitId: item.unitId,
      qualityCriteria: item.qualityCriteria.trim(),
      grade: item.grade.trim() || null,
      requiredQuantity: parseDecimal(item.requiredQuantity),
      agreedUnitPrice: parseDecimal(item.agreedUnitPrice),
      deliveryDeadline: formatLocalDate(item.deliveryDeadline),
    }));
    const documents = this.documents();
    this.saving.set(true);
    this.error.set(null);
    try {
      const created = await this.service.createContract({
        body: {
          contractCode: value.contractCode.trim(),
          buyerName: value.buyerName.trim(),
          signingDate: formatLocalDate(value.signingDate),
          expiryDate: formatLocalDate(value.expiryDate),
          notes: value.notes.trim() || null,
          items,
          commercialUploadIds: documents.map((doc) => doc.id),
          uploadRowVersions: Object.fromEntries(documents.map((doc) => [doc.id, doc.rowVersion])),
        },
      });
      if (this.destroy.destroyed) return;
      // The generated DTO marks every field optional; treat a missing ID as an unusable reply.
      if (!created.id) {
        this.error.set({
          key: 'The request could not be completed. Please try again.',
          fields: {},
          conflict: false,
        });
        return;
      }
      this.form.markAsPristine();
      this.documents.set([]);
      this.created.emit(created.id);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
