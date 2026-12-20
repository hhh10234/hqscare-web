import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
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
import { INVENTORY_ITEM_LIMITS } from '../constants/inventory-item.constants';
import {
  InventoryItemField,
  ParsedInventoryItemError,
} from '@core/inventory/models/inventory-item.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import { INVENTORY_ITEM_ERROR_MESSAGES } from '../utils/inventory-item-error.util';
import {
  isValidConversionFactor,
  toInventoryItemFormValue,
} from '../utils/inventory-item-form.util';

const CONSUMABLE_FIELDS = ['inputProductId', 'purchasePackageUnitId', 'conversionFactor'] as const;
const INVENTORY_FIELDS = ['itemType', 'itemName', 'stockUnitId', ...CONSUMABLE_FIELDS] as const;
const UNIT_FIELDS = ['stockUnitId', 'purchasePackageUnitId'] as const;
const UNIT_NOT_FOUND_SUMMARY = INVENTORY_ITEM_ERROR_MESSAGES['Unit.NotFound'];
const HIGHLIGHTED_FIELDS_SUMMARY = 'Please check the highlighted fields.';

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
  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private readonly itemNameInput = viewChild<ElementRef<HTMLInputElement>>('itemNameInput');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;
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

  protected readonly productOptions = computed(() =>
    this.lookup.products().map((product) => ({
      id: product.id,
      label: product.manufacturer
        ? `${product.productName} · ${product.manufacturer}`
        : product.productName,
    })),
  );

  protected readonly unitOptions = computed(() =>
    this.lookup.units().map((unit) => ({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      label: unit.name,
    })),
  );

  protected readonly packageUnitOptions = computed(() => {
    const units = this.unitOptions();
    const current = this.mode() === 'edit' ? this.item() : null;
    const id = current?.purchasePackageUnitId;
    const name = current?.purchasePackageUnitName;
    if (!id || !name || units.some((unit) => unit.id === id)) return units;
    return [...units, { id, code: name, name, label: name }];
  });

  protected readonly packageDescription = computed(() => {
    const item = this.mode() === 'edit' ? this.item() : null;
    const selected = this.lookup
      .products()
      .find((product) => product.id === this.formValue().inputProductId);
    return item?.purchasePackage || selected?.purchasePackage || null;
  });

  protected readonly selectedUnitCode = computed(() => {
    const unitId = this.formValue().stockUnitId;
    if (!unitId) {
      return null;
    }
    const match = this.lookup.units().find((unit) => unit.id === unitId);
    return match ? match.code : null;
  });

  /** Translation key of the conversion hint; kept here because `}}` cannot appear inside a template interpolation. */
  protected readonly factorHintKey = '1 purchase package = {{factor}} {{unit}}';

  protected readonly factorHint = computed<{ factor: number; unit: string } | null>(() => {
    const factor = this.formValue().conversionFactor;
    const unit = this.selectedUnitCode();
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
    return INVENTORY_FIELDS.some((field) => this.hasError(field))
      ? [HIGHLIGHTED_FIELDS_SUMMARY]
      : [];
  });

  constructor() {
    effect(() => {
      if (this.visible()) {
        untracked(() => {
          this.resetForm();
          void this.lookup.ensureLoaded();
        });
      }
    });

    afterRenderEffect({
      write: () => {
        if (this.visible()) {
          this.itemNameInput()?.nativeElement.focus({ preventScroll: true });
        }
      },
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
   * Prefills the item name from the selected shared product when the name is empty.
   *
   * @param value - Selected product identifier or null.
   */
  protected onProductChange(value: unknown): void {
    this.clearFieldError('inputProductId');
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

  /**
   * Checks whether a non-unit conversion factor has a distinct purchase package unit.
   * @returns {boolean} Whether a consumable needs a different package selection.
   */
  private hasInvalidPackageUnit(): boolean {
    const { itemType, conversionFactor, purchasePackageUnitId, stockUnitId } =
      this.form.getRawValue();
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
    if (this.service.saving()) {
      return;
    }
    this.submitted.set(true);
    this.consumableSubmitted.set(this.form.controls.itemType.value === 'ConsumableMaterial');
    this.form.markAllAsTouched();
    if (this.form.invalid || this.hasInvalidPackageUnit()) {
      this.apiFormErrors.set([]);
      this.showFieldSummary.set(true);
      this.focusErrorSummary();
      return;
    }

    const value = this.form.getRawValue();
    const isCreate = this.mode() === 'create';
    const generation = this.openGeneration;
    const submittedUnits = { ...this.unitSelectionRevision };

    if (isCreate) {
      const result = await this.service.create(value);
      if (generation !== this.openGeneration) {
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
      this.handleError(result.error, submittedUnits);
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
      if (generation !== this.openGeneration) {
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
      this.handleError(result.error, submittedUnits);
    }
  }

  /**
   * Processes API failure outcomes according to error classification.
   *
   * @param error - Parsed error returned by the service.
   * @param submittedUnits - Revisions of the unit selection at submission.
   */
  private handleError(
    error: ParsedInventoryItemError,
    submittedUnits: UnitSelectionRevision,
  ): void {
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
        if (packageUnitChanged) delete fieldErrors.purchasePackageUnitId;
        if (itemTypeChanged) {
          for (const field of CONSUMABLE_FIELDS) delete fieldErrors[field];
        }

        const formErrors =
          itemTypeChanged || stockUnitChanged || packageUnitChanged
            ? error.formErrors.filter((message) => message !== UNIT_NOT_FOUND_SUMMARY)
            : error.formErrors;
        if (formErrors.length > 0 || Object.keys(fieldErrors).length > 0) {
          this.serverErrors.set(fieldErrors);
          this.apiFormErrors.set(formErrors);
          this.showFieldSummary.set(formErrors.length === 0);
          if (this.formErrors().length > 0) this.focusErrorSummary();
        }
        if (error.reloadLookups) {
          void this.lookup.reload();
        }
        break;
      }
      case 'retired': {
        this.apiFormErrors.set(
          error.formErrors.length > 0 ? error.formErrors : [HIGHLIGHTED_FIELDS_SUMMARY],
        );
        this.focusErrorSummary();
        break;
      }
      case 'conflict': {
        this.apiFormErrors.set(error.formErrors);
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
          this.apiFormErrors.set(error.formErrors);
          this.focusErrorSummary();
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

  /**
   * Focuses the error summary banner for accessibility after a failed submission.
   */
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
