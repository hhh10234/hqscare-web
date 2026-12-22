import { trackModalSubmitFocus } from '@core/notifications/modal-submit-focus';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  AfterRenderRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { fromEvent, map, merge, startWith } from 'rxjs';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import type { UnitLinkResponse } from '@api/models';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { RadioButton } from 'primeng/radiobutton';
import { Select } from 'primeng/select';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { INVENTORY_ITEM_LIMITS } from '../constants/inventory-item.constants';
import {
  InventoryItemField,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import { INVENTORY_ITEM_ERROR_MESSAGES } from '../utils/inventory-item-error.util';
import {
  inventoryUnits,
  isValidConversionFactor,
  toInventoryItemFormValue,
} from '../utils/inventory-item-form.util';

const CONSUMABLE_FIELDS = ['inputProductId', 'purchasePackageUnitId', 'conversionFactor'] as const;
const INVENTORY_FIELDS = ['itemType', 'itemName', 'stockUnitId', ...CONSUMABLE_FIELDS] as const;
const UNIT_FIELDS = ['stockUnitId', 'purchasePackageUnitId'] as const;
const UNIT_NOT_FOUND_SUMMARY = INVENTORY_ITEM_ERROR_MESSAGES['Unit.NotFound'];
const HIGHLIGHTED_FIELDS_SUMMARY = 'Please check the highlighted fields.';
const CLIENT_ERROR_TARGETS = [
  ['itemType', '#itemTypeConsumable, #itemTypeTool'],
  ['inputProductId', '#inputProductId[role="combobox"]'],
  ['itemName', '#itemName'],
  ['stockUnitId', '#stockUnitId[role="combobox"]'],
  ['purchasePackageUnitId', '#purchasePackage[role="combobox"]'],
  ['conversionFactor', '#conversionFactor'],
] satisfies readonly (readonly [InventoryItemField, string])[];

type UnitSelectionRevision = Record<'itemType' | (typeof UNIT_FIELDS)[number], number>;

/**
 * Validates that an optional conversion factor is positive with at most four decimal places.
 *
 * @param control - Form control containing the conversion factor number or null.
 * @returns {ValidationErrors | null} Error object if invalid, otherwise null.
 */
function conversionFactorValidator(
  control: AbstractControl<number | null>,
): ValidationErrors | null {
  return isValidConversionFactor(control.value) ? null : { invalidConversionFactor: true };
}

/**
 * Modal form for creating and editing orchard inventory items.
 */
@Component({
  selector: 'app-inventory-item-form',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Dialog,
    Button,
    InputText,
    InputNumber,
    Select,
    RadioButton,
    Message,
    AppFormLabelComponent,
    ModalFocus,
  ],
  host: { '(document:keydown.escape)': 'closeOnEscape($event)' },
  templateUrl: './inventory-item-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryItemForm {
  protected readonly service = inject(InventoryItemService);
  protected readonly lookup = inject(InventoryLookupService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly mode = input<'create' | 'edit'>('create');
  readonly item = input<InventoryItemDto | null>(null);
  readonly escapeBlocked = input(false);

  readonly saved = output<string | null>();
  readonly closed = output<void>();
  readonly conflictDetected = output<ParsedInventoryItemError>();
  readonly itemGone = output<void>();

  protected readonly dialogMaskStyle = signal<Record<string, string> | undefined>(undefined);
  private readonly submitButton = viewChild<Button, ElementRef<HTMLElement>>('submitButton', {
    read: ElementRef,
  });
  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private readonly itemForm = viewChild<ElementRef<HTMLFormElement>>('itemForm');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;
  private previousProductId: string | null = null;
  private readonly unitSelectionRevision: UnitSelectionRevision = {
    itemType: 0,
    stockUnitId: 0,
    purchasePackageUnitId: 0,
  };
  private readonly document = inject(DOCUMENT);
  private readonly productPicker = viewChild<Select>('productPicker');
  private readonly packagePicker = viewChild<Select>('packagePicker');
  private readonly pickers = viewChildren(Select);
  private readonly consumableSubmitted = signal(false);

  protected readonly limits = INVENTORY_ITEM_LIMITS;

  protected readonly form = this.fb.group({
    itemType: this.fb.control<InventoryItemType>('ConsumableMaterial'),
    itemName: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(INVENTORY_ITEM_LIMITS.itemName),
      ],
    ],
    stockUnitId: ['', [Validators.required]],
    inputProductId: this.fb.control<string | null>(null),
    purchasePackageUnitId: this.fb.control<string | null>(null),
    conversionFactor: this.fb.control<number | null>(null, [conversionFactorValidator]),
  });

  protected readonly formValue = toSignal(
    merge(this.form.valueChanges, this.form.statusChanges).pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  private readonly original = computed(() => (this.mode() === 'edit' ? this.item() : null));
  protected readonly locked = computed(
    () =>
      this.original()?.conversionFactorLocked === true &&
      this.formValue().itemType === 'ConsumableMaterial',
  );
  private readonly product = computed(() =>
    this.lookup.products().find((p) => p.id === this.formValue().inputProductId),
  );
  protected readonly configuration = computed(() => inventoryUnits(this.product()?.unitLinks));
  protected readonly lookupPending = computed(
    () => this.lookup.loading() || this.lookup.loadFailed(),
  );

  protected readonly productOptions = computed(() => {
    const options = this.lookup.products().map((product) => ({
      id: product.id,
      label: product.manufacturer
        ? `${product.productName} · ${product.manufacturer}`
        : product.productName,
    }));
    const current = this.original();
    if (
      current?.inputProductId &&
      !options.some((option) => option.id === current.inputProductId)
    ) {
      return [
        ...options,
        {
          id: current.inputProductId,
          label: current.inputProductName || current.itemName,
          disabled: true,
        },
      ];
    }
    return options;
  });

  private readonly activeUnits = computed(() =>
    this.lookup.units().map((unit) => ({
      id: unit.id,
      label: unit.name,
    })),
  );

  protected readonly unitOptions = computed(() => {
    const config = this.configuration();
    const current = this.original();
    return this.unitChoices(
      config ? (config.base ? [config.base] : []) : null,
      current?.stockUnitId,
      current?.stockUnitName,
    );
  });

  protected readonly packageUnitOptions = computed(() => {
    const current = this.original();
    return this.unitChoices(
      this.configuration()?.purchases ?? null,
      current?.purchasePackageUnitId,
      current?.purchasePackageUnitName,
    );
  });

  /**
   * Keeps an unavailable stored unit visible without offering it for new selections.
   * @param links - Allowed links or null for unrestricted units.
   * @param id - Saved unit identifier.
   * @param name - Saved unit label.
   * @returns {Array<{id:string,label:string,disabled?:boolean}>} Named options including the current historical selection.
   */
  private unitChoices(
    links: readonly UnitLinkResponse[] | null,
    id?: string | null,
    name?: string | null,
  ) {
    const units =
      links?.map((link) => ({
        id: link.unitId,
        label: link.unitName,
      })) ?? this.activeUnits();
    if (!id || units.some((unit) => unit.id === id)) return units;
    return [...units, { id, label: name || '—', disabled: true }];
  }

  protected readonly packageDescription = computed(() => {
    const current = this.original();
    return current && current.inputProductId === this.formValue().inputProductId
      ? current.purchasePackage
      : this.product()?.purchasePackage;
  });

  private readonly selectedUnitName = computed(() => {
    const unitId = this.formValue().stockUnitId;
    if (!unitId) {
      return null;
    }
    return this.unitOptions().find((unit) => unit.id === unitId)?.label ?? null;
  });

  /** Translation key of the conversion hint; kept here because `}}` cannot appear inside a template interpolation. */
  protected readonly factorHintKey = '1 purchase package = {{factor}} {{unit}}';

  protected readonly factorHint = computed<{ factor: number; unit: string } | null>(() => {
    const factor = this.formValue().conversionFactor;
    const unit = this.selectedUnitName();
    if (factor === null || factor === undefined || !unit) {
      return null;
    }
    return { factor, unit };
  });

  protected readonly serverErrors = signal<Partial<Record<InventoryItemField, readonly string[]>>>(
    {},
  );
  private readonly apiFormErrors = signal<readonly string[]>([]);
  private readonly showFieldSummary = signal(false);
  protected readonly submitted = signal<boolean>(false);
  protected readonly formErrors = computed(() => {
    const errors = this.apiFormErrors();
    if (errors.length > 0 || !this.showFieldSummary()) return errors;

    // Re-evaluate local validation when changing or clearing a selection.
    this.formValue();
    return this.form.errors || INVENTORY_FIELDS.some((field) => this.hasError(field))
      ? [HIGHLIGHTED_FIELDS_SUMMARY]
      : [];
  });

  constructor() {
    effect(() => {
      if (this.visible()) {
        untracked(() => {
          this.resetForm();
          void this.lookup.reload();
        });
      }
    });

    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    const viewport = this.document.defaultView?.visualViewport;
    if (viewport) {
      merge(fromEvent(viewport, 'resize'), fromEvent(viewport, 'scroll'))
        .pipe(startWith(null), takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.dialogMaskStyle.set({
            '--inventory-dialog-viewport-height': `${viewport.height}px`,
            '--inventory-dialog-viewport-top': `${viewport.offsetTop}px`,
          });
        });
    }

    this.form.controls.itemType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => this.changeItemType(type));

    for (const field of UNIT_FIELDS) {
      const control: AbstractControl<string | null> = this.form.controls[field];
      control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.unitSelectionRevision[field] += 1;
        this.clearFieldError(field);
        this.clearUnitNotFoundSummary();
      });
    }
  }

  /** Removes the warning for a failed request that included two different units. */
  private clearUnitNotFoundSummary(): void {
    if (this.apiFormErrors().includes(UNIT_NOT_FOUND_SUMMARY)) {
      this.apiFormErrors.update((errors) =>
        errors.filter((error) => error !== UNIT_NOT_FOUND_SUMMARY),
      );
    }
  }

  /**
   * Applies the selected category while retaining the fields that both types share.
   * @param type - Inventory category selected by the user or loaded for editing.
   */
  private changeItemType(type: InventoryItemType): void {
    this.unitSelectionRevision.itemType += 1;
    this.clearUnitNotFoundSummary();
    this.consumableSubmitted.set(false);
    const { inputProductId, purchasePackageUnitId, conversionFactor } = this.form.controls;
    for (const field of CONSUMABLE_FIELDS) {
      const control = this.form.controls[field];
      control.markAsUntouched({ onlySelf: true });
      control.markAsPristine({ onlySelf: true });
      this.clearFieldError(field);
    }
    if (type === 'ReusableTool') {
      this.previousProductId = null;
      const productPicker = this.productPicker();
      const packagePicker = this.packagePicker();
      const active = this.document.activeElement;
      if (
        productPicker?.overlayVisible ||
        packagePicker?.overlayVisible ||
        active?.closest(
          '#inventory-consumable-product-fields, #inventory-consumable-package-fields',
        )
      ) {
        productPicker?.hide(false);
        packagePicker?.hide(false);
        this.document.getElementById('itemTypeTool')?.focus();
      }
      inputProductId.reset({ value: null, disabled: true }, { emitEvent: false });
      purchasePackageUnitId.reset({ value: null, disabled: true }, { emitEvent: false });
      conversionFactor.reset({ value: null, disabled: true }, { emitEvent: false });
      return;
    }
    inputProductId.enable({ emitEvent: false });
    purchasePackageUnitId.enable({ emitEvent: false });
    if (this.mode() === 'edit' && this.item()?.conversionFactorLocked) {
      conversionFactor.disable({ emitEvent: false });
    } else {
      conversionFactor.enable({ emitEvent: false });
    }
  }

  /**
   * Dismisses the active picker or form even when focus is outside its overlay.
   * @param event - Escape event that has reached the document.
   */
  protected closeOnEscape(event: Event): void {
    if (!this.visible() || this.escapeBlocked() || event.defaultPrevented) return;

    event.preventDefault();
    const openPicker = this.pickers().find((picker) => picker.overlayVisible);
    if (openPicker) {
      openPicker.hide(true);
      return;
    }
    this.cancel();
  }

  /**
   * Clears state and repopulates controls based on current mode and item.
   */
  private resetForm(): void {
    this.openGeneration += 1;
    this.previousProductId = this.original()?.inputProductId ?? null;
    this.serverErrors.set({});
    this.apiFormErrors.set([]);
    this.showFieldSummary.set(false);
    this.submitted.set(false);
    this.consumableSubmitted.set(false);

    if (this.mode() === 'edit') {
      const currentItem = this.item();
      if (currentItem) {
        this.form.reset(toInventoryItemFormValue(currentItem));
        this.form.controls.itemType.disable();
        return;
      }
    }

    this.form.controls.itemType.enable();
    this.form.reset({
      itemType: 'ConsumableMaterial',
      itemName: '',
      stockUnitId: '',
      inputProductId: null,
      purchasePackageUnitId: null,
      conversionFactor: null,
    });
  }

  /**
   * Applies the exact conversion for a newly chosen package.
   * @param id - Package selected in the picker.
   */
  protected onPackageChange(id: unknown): void {
    this.clearFieldError('purchasePackageUnitId');
    const config = this.configuration();
    if (!config || this.locked()) return;
    this.form.controls.conversionFactor.setValue(
      config.purchases.find((link) => link.unitId === id)?.conversionFactor ?? null,
    );
    this.clearFieldError('conversionFactor');
  }

  /**
   * Applies product units to unlocked drafts and fills an empty item name.
   *
   * @param value - Selected product identifier or null.
   */
  protected onProductChange(value: unknown): void {
    this.clearFieldError('inputProductId');
    const previous = this.lookup
      .products()
      .find((product) => product.id === this.previousProductId);
    this.previousProductId = typeof value === 'string' ? value : null;
    const config = this.configuration();
    if (!this.locked()) {
      const original = this.original();
      if (config) {
        const saved = config.purchases.find(
          (link) =>
            original !== null &&
            original.inputProductId === value &&
            original.stockUnitId === config.base?.unitId &&
            link.unitId === original.purchasePackageUnitId,
        );
        const purchase =
          saved ??
          config.purchases.find((link) => link.isDefaultPurchase) ??
          (config.purchases.length === 1 ? config.purchases[0] : null);
        this.form.patchValue({
          stockUnitId: config.base?.unitId ?? '',
          purchasePackageUnitId: purchase?.unitId ?? null,
          conversionFactor: purchase?.conversionFactor ?? null,
        });
      } else if (original && (value || null) === original.inputProductId) {
        this.form.patchValue({
          stockUnitId: original.stockUnitId,
          purchasePackageUnitId: original.purchasePackageUnitId,
          conversionFactor: original.conversionFactor,
        });
      } else if (inventoryUnits(previous?.unitLinks)) {
        this.form.patchValue({
          stockUnitId: '',
          purchasePackageUnitId: null,
          conversionFactor: null,
        });
      }
      this.clearFieldError('conversionFactor');
    }
    if (typeof value !== 'string' || !value) {
      return;
    }
    const product = this.lookup.products().find((item) => item.id === value);
    if (!product) {
      return;
    }
    if (!this.form.controls.itemName.value.trim()) {
      this.form.controls.itemName.setValue(product.productName);
      this.clearFieldError('itemName');
    }
  }

  /**
   * Removes server-reported validation errors for a specific field when the user modifies its input.
   *
   * @param field - Field name whose error should be cleared.
   */
  protected clearFieldError(field: InventoryItemField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  }

  /**
   * Determines the translation key of the error to display for a field, prioritizing server errors.
   *
   * @param field - Field to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: InventoryItemField): string | null {
    const dependent =
      field === 'inputProductId' ||
      field === 'purchasePackageUnitId' ||
      field === 'conversionFactor';
    if (dependent && this.form.controls.itemType.value !== 'ConsumableMaterial') return null;
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    const control = this.form.controls[field];
    const submitted = dependent ? this.consumableSubmitted() : this.submitted();
    if (field === 'inputProductId' && submitted && this.incompatibleProduct())
      return 'No compatible active purchase unit for this stock unit.';
    if (field === 'purchasePackageUnitId' && submitted && this.hasInvalidPackageUnit()) {
      return this.formValue().purchasePackageUnitId ? 'Invalid value.' : 'Choose a unit';
    }
    if (field === 'stockUnitId' && !submitted) return null;
    if (!control.invalid || (!control.touched && !control.dirty && !submitted)) {
      return null;
    }
    if (control.hasError('required') || control.hasError('pattern')) {
      switch (field) {
        case 'itemName':
          return 'Item name is required.';
        case 'stockUnitId':
          return 'Stock unit is required.';
        case 'itemType':
          return 'Item type is required.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('maxlength')) {
      switch (field) {
        case 'itemName':
          return 'Item name must not exceed 150 characters.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('invalidConversionFactor')) {
      return 'Conversion factor must be greater than 0 with at most 4 decimal places.';
    }
    return null;
  }

  private readonly unchangedUnits = computed(() => {
    const current = this.original();
    const draft = this.formValue();
    return (
      !!current &&
      current.inputProductId === draft.inputProductId &&
      current.stockUnitId === draft.stockUnitId &&
      current.purchasePackageUnitId === draft.purchasePackageUnitId &&
      current.conversionFactor === draft.conversionFactor
    );
  });

  private readonly incompatibleProduct = computed(() => {
    const config = this.configuration();
    const draft = this.formValue();
    if (this.unchangedUnits() || draft.itemType === 'ReusableTool') return false;
    if (draft.inputProductId && !this.product()) return true;
    const current = this.original();
    if (
      this.locked() &&
      current &&
      (current.stockUnitId !== draft.stockUnitId ||
        current.purchasePackageUnitId !== draft.purchasePackageUnitId ||
        current.conversionFactor !== draft.conversionFactor)
    )
      return true;
    return (
      !!config &&
      (config.base?.unitId !== draft.stockUnitId ||
        !config.purchases.length ||
        (this.locked() && this.hasInvalidPackageUnit()))
    );
  });

  /**
   * Checks linked package conversion or the legacy distinct-unit requirement.
   * @returns {boolean} Whether a consumable needs a different package selection.
   */
  private hasInvalidPackageUnit(): boolean {
    const { itemType, conversionFactor, purchasePackageUnitId, stockUnitId } =
      this.form.getRawValue();
    if (this.unchangedUnits()) return false;
    const config = this.configuration();
    if (config)
      return !config.purchases.some(
        (link) =>
          link.unitId === purchasePackageUnitId && link.conversionFactor === conversionFactor,
      );
    return (
      itemType === 'ConsumableMaterial' &&
      conversionFactor !== null &&
      conversionFactor !== 1 &&
      isValidConversionFactor(conversionFactor) &&
      (!purchasePackageUnitId || purchasePackageUnitId === stockUnitId)
    );
  }

  /**
   * Checks whether a field currently has an active error to display.
   *
   * @param field - Field to check.
   * @returns {boolean} True if an error should be displayed.
   */
  protected hasError(field: InventoryItemField): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier pointing to the active error or helper text.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID or null if no description exists.
   */
  protected getDescribedBy(field: InventoryItemField): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (
      field === 'inputProductId' ||
      field === 'stockUnitId' ||
      field === 'purchasePackageUnitId' ||
      field === 'conversionFactor' ||
      field === 'itemType'
    ) {
      return `${field}-help`;
    }
    return null;
  }

  /**
   * Validates and submits the inventory form, handling create and edit workflows and server errors.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (!this.visible() || this.service.saving() || this.lookupPending()) {
      return;
    }
    this.pendingFocusRenderRef?.destroy();
    this.pendingFocusRenderRef = null;
    this.submitted.set(true);
    this.consumableSubmitted.set(this.form.controls.itemType.value === 'ConsumableMaterial');
    this.form.markAllAsTouched();
    if (this.form.invalid || this.incompatibleProduct() || this.hasInvalidPackageUnit()) {
      this.apiFormErrors.set([]);
      this.showFieldSummary.set(true);
      this.focusClientError();
      return;
    }

    const value = this.form.getRawValue();
    const isCreate = this.mode() === 'create';
    const target = this.original()?.id;
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    /** @returns Whether this write still owns the mounted dialog. */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      target === this.original()?.id &&
      attempt === this.notificationAttempt;
    const submittedUnits = { ...this.unitSelectionRevision };

    const focus = trackModalSubmitFocus(this.submitButton()?.nativeElement, this.injector);
    try {
      if (isCreate) {
        const result = await this.service.create(value);
        if (!owns()) {
          return;
        }
        if (result.ok) {
          const summary = this.translate.instant('Item added');
          const detail = this.translate.instant('"{{name}}" was added to the orchard inventory.', {
            name: value.itemName.trim(),
          });
          this.messageService.add({ severity: 'success', summary, detail });
          this.visible.set(false);
          this.saved.emit(result.value);
          return;
        }
        this.handleError(
          result.error,
          submittedUnits,
          () => owns() && (result.ownsScope?.() ?? true),
          result.globallyHandled,
          focus?.restore,
        );
      } else {
        const currentItem = this.item();
        if (!currentItem) {
          return;
        }
        const result = await this.service.update(
          currentItem.id,
          value,
          currentItem.itemType,
          currentItem.rowVersion,
        );
        if (!owns()) {
          return;
        }
        if (result.ok) {
          const summary = this.translate.instant('Item updated');
          const detail = this.translate.instant('Changes saved.');
          this.messageService.add({ severity: 'success', summary, detail });
          this.visible.set(false);
          this.saved.emit(null);
          return;
        }
        this.handleError(
          result.error,
          submittedUnits,
          () => owns() && (result.ownsScope?.() ?? true),
          result.globallyHandled,
          focus?.restore,
        );
      }
    } finally {
      focus?.finish();
    }
  }

  /**
   * Processes API failure outcomes according to error classification.
   *
   * @param error - Parsed error returned by the service.
   * @param submittedUnits - Revisions of the unit selection at submission.
   * @param owns - Checks the operation still belongs to the active dialog.
   * @param globallyHandled - Whether the interceptor owns the error notification.
   * @param restoreFocus - Requests focus restoration for a form-level toast without an inline summary.
   */
  private handleError(
    error: ParsedInventoryItemError,
    submittedUnits: UnitSelectionRevision,
    owns: () => boolean,
    globallyHandled = false,
    restoreFocus?: (owns: () => boolean) => void,
  ): void {
    const isConflict = error.status === 409;
    if (isConflict && !globallyHandled) {
      const key =
        error.formErrors[0] ??
        Object.values(error.fieldErrors).find((messages) => messages.length > 0)?.[0] ??
        'Data conflict.';
      this.modalToast.show({ key, owns });
    }
    switch (error.kind) {
      case 'validation':
      case 'mapping':
      case 'unit':
      case 'unitLocked': {
        const fieldErrors = { ...error.fieldErrors };
        const itemTypeChanged = submittedUnits.itemType !== this.unitSelectionRevision.itemType;
        const stockUnitChanged =
          submittedUnits.stockUnitId !== this.unitSelectionRevision.stockUnitId;
        const packageUnitChanged =
          submittedUnits.purchasePackageUnitId !== this.unitSelectionRevision.purchasePackageUnitId;

        if (stockUnitChanged) delete fieldErrors.stockUnitId;
        if (packageUnitChanged) {
          delete fieldErrors.purchasePackageUnitId;
          delete fieldErrors.conversionFactor;
        }
        if (itemTypeChanged) {
          for (const field of CONSUMABLE_FIELDS) delete fieldErrors[field];
        }

        const formErrors =
          itemTypeChanged || stockUnitChanged || packageUnitChanged
            ? error.formErrors.filter((message) => message !== UNIT_NOT_FOUND_SUMMARY)
            : [...error.formErrors];
        for (const field of INVENTORY_FIELDS) {
          const messages = fieldErrors[field];
          if (!messages || this.form.controls[field].enabled) continue;
          formErrors.push(...messages);
          delete fieldErrors[field];
        }
        if (formErrors.length > 0 || Object.keys(fieldErrors).length > 0) {
          this.serverErrors.set(fieldErrors);
          this.apiFormErrors.set(error.kind === 'validation' || isConflict ? [] : formErrors);
          this.showFieldSummary.set(Object.keys(fieldErrors).length > 0);
          const key = formErrors.find((message) => message !== HIGHLIGHTED_FIELDS_SUMMARY);
          if (error.kind === 'validation' && key && !globallyHandled && !isConflict) {
            if (this.formErrors().length === 0) restoreFocus?.(owns);
            void this.modalToast.show({ key, traceId: error.traceId, owns });
          }
          if (this.formErrors().length > 0) this.focusErrorSummary();
        }
        if (error.reloadLookups) {
          void this.lookup.reload();
        }
        break;
      }
      case 'retired': {
        if (!isConflict) {
          this.apiFormErrors.set(
            error.formErrors.length > 0 ? error.formErrors : [HIGHLIGHTED_FIELDS_SUMMARY],
          );
          this.focusErrorSummary();
        }
        break;
      }
      case 'conflict': {
        this.conflictDetected.emit(error);
        break;
      }
      case 'notFound':
      case 'orchardNotFound': {
        this.visible.set(false);
        this.itemGone.emit();
        break;
      }
      case 'discarded': {
        break;
      }
      default: {
        if (error.formErrors.length > 0) {
          const key = error.formErrors[0];
          if (key && !globallyHandled && !isConflict) {
            if (this.formErrors().length === 0) restoreFocus?.(owns);
            void this.modalToast.show({ key, traceId: error.traceId, owns });
          }
        }
        break;
      }
    }
  }

  /**
   * Dismisses the dialog without submitting.
   */
  protected cancel(): void {
    this.visible.set(false);
  }

  /** Focuses the first available client error target after validation renders. */
  private focusClientError(): void {
    const generation = this.openGeneration;
    const active = this.document.activeElement;
    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;
        const form = this.itemForm()?.nativeElement;
        if (
          !form?.isConnected ||
          !this.visible() ||
          this.escapeBlocked() ||
          generation !== this.openGeneration ||
          this.document.activeElement !== active ||
          this.formErrors().length === 0
        ) {
          return;
        }
        for (const [field, selector] of CLIENT_ERROR_TARGETS) {
          const control = this.form.controls[field];
          if (
            control.disabled ||
            (!control.invalid &&
              !(field === 'inputProductId' && this.incompatibleProduct()) &&
              !(field === 'purchasePackageUnitId' && this.hasInvalidPackageUnit()))
          ) {
            continue;
          }
          for (const target of form.querySelectorAll<HTMLElement>(selector)) {
            if (
              target.matches(':disabled, [aria-disabled="true"], [readonly]') ||
              target.closest('[hidden], [inert]') ||
              target.checkVisibility?.({ visibilityProperty: true }) === false
            ) {
              continue;
            }
            target.focus();
            if (this.document.activeElement === target) {
              return;
            }
          }
        }
        this.errorSummary()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  /** Focuses the error summary banner for accessibility after a failed submission. */
  focusErrorSummary(): void {
    this.pendingFocusRenderRef?.destroy();
    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;
        if (this.visible() && this.formErrors().length > 0) {
          this.errorSummary()?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
