import {
  afterNextRender,
  AfterRenderRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { map, merge } from 'rxjs';
import { InventoryItemDto } from '@api/models/inventory-item-dto';
import { InventoryItemType } from '@api/models/inventory-item-type';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { RadioButton } from 'primeng/radiobutton';
import { Select } from 'primeng/select';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { INVENTORY_ITEM_LIMITS } from '../constants/inventory-item.constants';
import { InventoryItemField, ParsedInventoryItemError } from '../models/inventory-item.model';
import { InventoryItemService } from '../services/inventory-item.service';
import { InventoryLookupService } from '../services/inventory-lookup.service';
import {
  isValidConversionFactor,
  packageRuleError,
  toInventoryItemFormValue,
  withRetainedPackageUnit,
} from '../utils/inventory-item-form.util';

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
 * Validates the purchase package rule across the item type, stock unit, package unit and conversion factor.
 *
 * @param group - Inventory item form group.
 * @returns {ValidationErrors | null} `{ requiresPackageUnit: true }` or `{ invalidPackageSize: true }` when broken, otherwise null.
 */
function packageRuleValidator(group: AbstractControl): ValidationErrors | null {
  const factor = group.get('conversionFactor');
  if (group.get('itemType')?.value === 'ReusableTool' || !factor || factor.errors !== null) {
    return null;
  }
  const packageUnitId: unknown = group.get('purchasePackageUnitId')?.value;
  const stockUnitId: unknown = group.get('stockUnitId')?.value;
  const factorValue: unknown = factor.value;
  const rule = packageRuleError(
    typeof packageUnitId === 'string' ? packageUnitId : null,
    typeof stockUnitId === 'string' ? stockUnitId : '',
    typeof factorValue === 'number' ? factorValue : null,
  );
  return rule ? { [rule]: true } : null;
}

/**
 * Drawer form component for creating and editing orchard inventory items.
 */
@Component({
  selector: 'app-inventory-item-form',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Drawer,
    Button,
    InputText,
    InputNumber,
    Select,
    RadioButton,
    Message,
    AppFormLabelComponent,
  ],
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

  readonly saved = output<string | null>();
  readonly conflictDetected = output<ParsedInventoryItemError>();
  readonly itemGone = output<void>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly limits = INVENTORY_ITEM_LIMITS;

  protected readonly form = this.fb.group(
    {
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
    },
    { validators: [packageRuleValidator] },
  );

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
      label: `${unit.code} — ${unit.name}`,
    })),
  );

  protected readonly selectedUnitCode = computed(() => {
    const unitId = this.formValue().stockUnitId;
    if (!unitId) {
      return null;
    }
    const match = this.lookup.units().find((unit) => unit.id === unitId);
    return match ? match.code : null;
  });

  /** Translation key of the conversion hint; kept here because `}}` cannot appear inside a template interpolation. */
  protected readonly factorHintKey = '1 {{package}} = {{factor}} {{unit}}';

  /** Translation key of the legacy package text; kept here because it contains `{{text}}`. */
  protected readonly legacyPackageKey =
    'Old package description: "{{text}}". Choose a package unit to replace it; the description is removed when you save.';

  /** True when editing an item whose conversion factor the backend locked after the first receipt. */
  protected readonly factorLocked = computed(
    () => this.mode() === 'edit' && this.item()?.conversionFactorLocked === true,
  );

  protected readonly packageUnitOptions = computed(() => {
    const current = this.mode() === 'edit' ? this.item() : null;
    return withRetainedPackageUnit(
      this.unitOptions(),
      current?.purchasePackageUnitId ?? null,
      current?.purchasePackageUnitName ?? null,
    );
  });

  /** True when the selected package unit is the edited item's unit that is no longer active (only once units are loaded). */
  protected readonly selectedPackageUnitRetired = computed(() => {
    if (this.lookup.loading() || this.lookup.units().length === 0) {
      return false;
    }
    const unitId = this.formValue().purchasePackageUnitId;
    return this.packageUnitOptions().some((option) => option.id === unitId && option.retired);
  });

  /** Translation params of the legacy free-text package shown while editing an item without a package unit. */
  protected readonly legacyPackage = computed<{ text: string } | null>(() => {
    const current = this.item();
    if (this.mode() !== 'edit' || !current || current.purchasePackageUnitId !== null) {
      return null;
    }
    const text = current.purchasePackage?.trim();
    return text ? { text } : null;
  });

  private readonly selectedPackageUnitName = computed(() => {
    const unitId = this.formValue().purchasePackageUnitId;
    if (!unitId) {
      return null;
    }
    const match = this.lookup.units().find((unit) => unit.id === unitId);
    if (match) {
      return match.name;
    }
    const current = this.item();
    return this.mode() === 'edit' && current?.purchasePackageUnitId === unitId
      ? (current.purchasePackageUnitName ?? unitId)
      : null;
  });

  /** Help text under the conversion factor: lock notice, no-package rule, or the conversion of one package. */
  protected readonly factorHelp = computed(
    (): { key: string; params: Record<string, string | number> } => {
      if (this.factorLocked()) {
        return {
          key: 'Locked after the first stock receipt. You can still change the package unit.',
          params: {},
        };
      }
      if (!this.formValue().purchasePackageUnitId) {
        return { key: 'Without a package unit the factor is 1.', params: {} };
      }
      const unit = this.selectedUnitCode();
      const packageName = this.selectedPackageUnitName();
      if (!unit || !packageName) {
        return { key: 'Leave empty for 1.', params: {} };
      }
      return {
        key: this.factorHintKey,
        params: { package: packageName, factor: this.formValue().conversionFactor ?? 1, unit },
      };
    },
  );

  protected readonly serverErrors = signal<Partial<Record<InventoryItemField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });

    this.form.controls.itemType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => {
        if (type === 'ReusableTool') {
          this.form.patchValue({
            inputProductId: null,
            purchasePackageUnitId: null,
            conversionFactor: null,
          });
          this.clearFieldError('inputProductId');
          this.clearFieldError('purchasePackageUnitId');
          this.clearFieldError('conversionFactor');
        }
      });
  }

  /**
   * Resets form values, clears errors, and loads lookups when the drawer opens.
   */
  protected onDrawerShow(): void {
    this.resetForm();
    void this.lookup.ensureLoaded();
  }

  /**
   * Clears state and repopulates controls based on current mode and item.
   */
  protected resetForm(): void {
    this.openGeneration += 1;
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.submitted.set(false);

    if (this.mode() === 'edit') {
      const currentItem = this.item();
      if (currentItem) {
        this.form.reset(toInventoryItemFormValue(currentItem));
        this.form.controls.itemType.disable();
        if (currentItem.conversionFactorLocked) {
          this.form.controls.conversionFactor.disable();
        } else {
          this.form.controls.conversionFactor.enable();
        }
        return;
      }
    }

    this.form.controls.itemType.enable();
    this.form.controls.conversionFactor.enable();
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
   * Handles selection of a shared product, prefilling the item name when it is empty.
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
      this.form.patchValue({ itemName: product.productName });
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
   * Clears server errors tied to the package unit and the conversion factor after the package unit changes.
   */
  protected onPackageUnitChange(): void {
    this.clearFieldError('purchasePackageUnitId');
    this.clearFieldError('conversionFactor');
  }

  /**
   * Determines the translation key of the error to display for a field, prioritizing server errors.
   *
   * @param field - Field to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: InventoryItemField): string | null {
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    if (field === 'conversionFactor') {
      const rule = this.packageRuleKey();
      if (rule) {
        return rule;
      }
    }
    const control = this.form.controls[field];
    if (!control.invalid || (!control.touched && !this.submitted())) {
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
   * Resolves the translation key of a broken package rule once the user has touched the related controls or submitted.
   *
   * @returns {string | null} Translation key of the cross-field error, or null when none should be shown.
   */
  private packageRuleKey(): string | null {
    const factor = this.form.controls.conversionFactor;
    const packageUnit = this.form.controls.purchasePackageUnitId;
    if (factor.errors !== null || (!this.submitted() && !factor.touched && !packageUnit.touched)) {
      return null;
    }
    if (this.form.hasError('requiresPackageUnit')) {
      return 'Choose a package unit when the conversion factor is not 1.';
    }
    if (this.form.hasError('invalidPackageSize')) {
      return 'When the package unit is the stock unit, the conversion factor must be 1.';
    }
    return null;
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
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.focusErrorSummary();
      return;
    }

    const value = this.form.getRawValue();
    const isCreate = this.mode() === 'create';
    const generation = this.openGeneration;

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
      this.handleError(result.error);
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
      this.handleError(result.error);
    }
  }

  /**
   * Processes API failure outcomes according to error classification.
   *
   * @param error - Parsed error returned by the service.
   */
  private handleError(error: ParsedInventoryItemError): void {
    switch (error.kind) {
      case 'validation':
      case 'mapping':
      case 'unit':
      case 'unitLocked':
      case 'factorLocked':
      case 'duplicateName': {
        this.serverErrors.set(error.fieldErrors);
        this.formErrors.set(
          error.formErrors.length > 0 ? error.formErrors : ['Please check the highlighted fields.'],
        );
        this.focusErrorSummary();
        if (error.reloadLookups) {
          void this.lookup.reload();
        }
        break;
      }
      case 'retired': {
        this.formErrors.set(
          error.formErrors.length > 0 ? error.formErrors : ['Please check the highlighted fields.'],
        );
        this.focusErrorSummary();
        break;
      }
      case 'conflict': {
        this.formErrors.set(error.formErrors);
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
          this.formErrors.set(error.formErrors);
        }
        break;
      }
    }
  }

  /**
   * Dismisses the drawer without submitting or modifying data.
   */
  protected cancel(): void {
    this.visible.set(false);
  }

  /**
   * Focuses the error summary banner for accessibility after a failed submission.
   */
  private focusErrorSummary(): void {
    this.pendingFocusRenderRef?.destroy();
    this.pendingFocusRenderRef = afterNextRender(
      () => {
        this.pendingFocusRenderRef = null;
        this.errorSummary()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
