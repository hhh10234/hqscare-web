import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged } from 'rxjs';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { CreateOutputContractItem, StagedContractUploadReceipt } from '@api/models';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import {
  FeatureError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { INCOMPLETE_LIST_MESSAGE } from '@core/http/constants/http-error.constants';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { HARVEST_MASS_UNIT_FACTORS } from '@core/harvests/constants/harvest-record.constants';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { SupplyOrderHint } from '@app/features/supplies/supply-capacity/supply-order-hint';
import { ContractLookups, EMPTY_LOOKUPS, LookupOption } from '../models/contract-lookups.model';
import {
  isAfterExpiry,
  massUnits,
  shortLabelOf,
  TOLERANCE_VALIDATORS,
} from '../utils/contract-format.util';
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
  requiredQuantity: FormControl<string>;
  agreedUnitPrice: FormControl<string>;
  deliveryDeadline: FormControl<Date | null>;
  tolerancePercent: FormControl<string>;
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

/**
 * Rejects an item whose delivery deadline falls after the contract expires.
 * @returns {ValidatorFn} Group validator reporting `deadlineAfterExpiry`.
 */
function deadlinesWithinContract(): ValidatorFn {
  return (group) => {
    const items = group.get('items');
    const rows: AbstractControl[] = items instanceof FormArray ? items.controls : [];
    const expiry: unknown = group.get('expiryDate')?.value;
    return rows.some((row) => isAfterExpiry(row.get('deliveryDeadline')?.value, expiry))
      ? { deadlineAfterExpiry: true }
      : null;
  };
}

/**
 * Rejects a signing date after today.
 * @param control - Signing date control.
 * @returns {ValidationErrors | null} `future` when the date has not come yet.
 */
function notAfterToday(control: AbstractControl): ValidationErrors | null {
  const day = control.value instanceof Date ? formatLocalDate(control.value) : null;
  return day && day > (formatLocalDate(new Date()) ?? '') ? { future: true } : null;
}

@Component({
  selector: 'app-contract-create',
  imports: [
    TranslatePipe,
    SupplyOrderHint,
    ReactiveFormsModule,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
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
  private readonly modalToast = inject(ModalActionToastService);
  private saveAttempt = 0;
  private draftRevision = 0;
  private readonly serverErrors = signal<
    ReadonlyMap<string, { control: FormControl; value: unknown; key: string }>
  >(new Map());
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
  /** Whether a catalog has more rows than the form reads; reading it again would not help. */
  protected readonly lookupsIncomplete = signal(false);
  protected readonly incompleteListMessage = INCOMPLETE_LIST_MESSAGE;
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
  protected readonly activeUnits = computed(() => massUnits(this.lookups().units));
  protected readonly activeFruitTypes = computed(() =>
    this.lookups().fruitTypes.filter((f) => f.active),
  );

  /** Opened in a new tab, so the contract being entered is kept (UC-023 Step 2). */
  protected readonly capacityUrl = ROUTE_LINKS.supplyCapacity.router;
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
      signingDate: new FormControl<Date | null>(null, [Validators.required, notAfterToday]),
      expiryDate: new FormControl<Date | null>(null, Validators.required),
      notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
      penaltyTerms: new FormControl('', {
        nonNullable: true,
        validators: [Validators.maxLength(2000)],
      }),
      items: new FormArray<ItemForm>([]),
    },
    { validators: [expiryAfterSigning(), deadlinesWithinContract()] },
  );

  constructor() {
    this.addItem();
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.draftRevision++;
      this.serverErrors.update(
        (errors) =>
          new Map(
            [...errors].filter(
              ([path, entry]) =>
                this.editableField(path) === entry.control &&
                Object.is(entry.value, entry.control.value),
            ),
          ),
      );
    });
    this.destroy.onDestroy(() => this.discardResolve?.(false));
    void this.loadLookups();
  }

  /**
   * Resolves an API path to a control rendered in the current contract draft.
   * @param path - Exact validation path from the API.
   * @returns The editable control, or null when the path cannot be presented.
   */
  private editableField(path: string): FormControl | null {
    const control = resolveValidationControl(this.form, path);
    if (!control) return null;
    const varietyRow = /^items\[([0-9]+)\]\.varietyId$/.exec(path);
    if (
      varietyRow &&
      !this.form.controls.items.at(Number(varietyRow[1]))?.controls.fruitTypeId.value
    )
      return null;
    return control;
  }

  /**
   * Resolves a server message when the control has no local validation message.
   * @param control - Control rendered by the contract form.
   * @returns The safe message key, or null.
   */
  protected serverError(control: FormControl): string | null {
    if (
      control.invalid ||
      (control === this.form.controls.expiryDate && this.form.hasError('expiryBeforeSigning'))
    )
      return null;
    return (
      [...this.serverErrors().values()].find((entry) => entry.control === control)?.key ?? null
    );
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
    this.lookupsIncomplete.set(false);
    try {
      const lookups = await this.service.lookups();
      if (!this.destroy.destroyed && ticket === this.lookupSequence) this.lookups.set(lookups);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.lookupSequence) return;
      if (error instanceof IncompleteListError) this.lookupsIncomplete.set(true);
      else this.lookupsFailed.set(true);
    }
  }

  /**
   * Whether an item is due after the contract expires.
   * @param item - Item row form.
   * @returns {boolean} True when both dates are known and the deadline is later.
   */
  protected dueAfterExpiry(item: ItemForm): boolean {
    this.formTick();
    return isAfterExpiry(item.controls.deliveryDeadline.value, this.form.controls.expiryDate.value);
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
   * Converts the quantity of an item to kilograms for the supply advice.
   * @param item - Item row form.
   * @returns {number | null} Kilograms, or null while quantity or unit is missing.
   */
  protected quantityKg(item: ItemForm): number | null {
    const { requiredQuantity, unitId } = item.controls;
    const unit = shortLabelOf(this.lookups().units, unitId.value).trim().toUpperCase();
    const factor = Object.entries(HARVEST_MASS_UNIT_FACTORS).find(([code]) => code === unit)?.[1];
    const quantity = requiredQuantity.valid ? parseDecimal(requiredQuantity.value) : null;
    return quantity && factor ? quantity * factor : null;
  }

  /**
   * Reads the delivery deadline of an item for the supply advice.
   * @param item - Item row form.
   * @returns {string | null} ISO date, or null while it is missing or refused.
   */
  protected deliverBy(item: ItemForm): string | null {
    const { deliveryDeadline } = item.controls;
    return deliveryDeadline.valid ? formatLocalDate(deliveryDeadline.value) : null;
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
      requiredQuantity: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          quantityValidator((control) =>
            shortLabelOf(this.lookups().units, control.parent?.get('unitId')?.value),
          ),
        ],
      }),
      agreedUnitPrice: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, decimalValidator({ scale: 2, allowZero: true })],
      }),
      deliveryDeadline: new FormControl<Date | null>(null, Validators.required),
      tolerancePercent: new FormControl('0', {
        nonNullable: true,
        validators: TOLERANCE_VALIDATORS,
      }),
    });
    item.controls.unitId.valueChanges.subscribe(() =>
      item.controls.requiredQuantity.updateValueAndValidity(),
    );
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
    if (this.saving() || this.uploading()) return;
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files) return;
    const files = Array.from(input.files);
    input.value = '';
    this.uploadError.set(null);
    const ownsSession = this.service.captureMutationScope?.();
    let notified = false;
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
          const failure = featureError(error);
          if (failure && this.embeddedModal() && !notified) {
            notified = true;
            void this.modalToast.show({
              key: failure.key,
              traceId: failure.traceId,
              owns: () =>
                !this.destroy.destroyed && this.embeddedModal() && (ownsSession?.() ?? true),
            });
          } else if (failure && !this.embeddedModal()) this.uploadError.set(failure.key);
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
    if (this.saving()) return;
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
    this.serverErrors.set(new Map());
    const value = this.form.getRawValue();
    const items: CreateOutputContractItem[] = value.items.map((item) => ({
      fruitTypeId: item.fruitTypeId,
      varietyId: item.fruitTypeId ? item.varietyId : null,
      unitId: item.unitId,
      qualityCriteria: item.qualityCriteria.trim(),
      requiredQuantity: parseDecimal(item.requiredQuantity),
      agreedUnitPrice: parseDecimal(item.agreedUnitPrice),
      deliveryDeadline: formatLocalDate(item.deliveryDeadline),
      tolerancePercent: parseDecimal(item.tolerancePercent) ?? 0,
    }));
    const documents = this.documents();
    const attempt = ++this.saveAttempt;
    const revision = this.draftRevision;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether the write still belongs to the current dialog. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.saveAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.draftRevision === revision &&
      this.documents() === documents;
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
          penaltyTerms: value.penaltyTerms.trim() || null,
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
      if (ownsSession?.() !== false) this.created.emit(created.id);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (!failure) return;
      if (failure.status === 409 || failure.conflict) {
        this.modalToast.show({ key: failure.key, owns });
        return;
      }
      if (failure.status === 400 || Object.keys(failure.fields).length > 0) {
        let hasUnmapped = failure.hasUnmapped ?? false;
        const fields = new Map<string, { control: FormControl; value: unknown; key: string }>();
        for (const [path, key] of Object.entries(failure.fields)) {
          const control = this.editableField(path);
          if (control) fields.set(path, { control, value: control.value, key });
          else hasUnmapped = true;
        }
        this.serverErrors.set(fields);
        if (hasUnmapped || fields.size === 0) this.modalToast.show({ key: failure.key, owns });
        return;
      }
      if (this.embeddedModal()) this.modalToast.show({ key: failure.key, owns });
      else this.error.set(failure);
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
