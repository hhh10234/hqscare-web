import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { VietGapPermittedStatus } from '@api/models/viet-gap-permitted-status';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { merge } from 'rxjs';
import { Textarea } from 'primeng/textarea';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import {
  INPUT_PRODUCT_LIMITS,
  VIETGAP_PRODUCT_STATUSES,
} from '../constants/input-product.constants';
import { InputProductField, ParsedInputProductError } from '../models/input-product.model';
import { InputProductService } from '../services/input-product.service';
import { categoryExists, categoryNames } from '../utils/input-product-category.util';
import { isInputProductVersionConflict } from '../utils/input-product-error.util';
import { productUnitWriteKey } from '@app/features/catalogs/utils/catalog-error.util';
import { productUnitsChanged, toInputProductFormValue } from '../utils/input-product-form.util';
import { ProductUnitDraft, validProductUnits } from '../utils/input-product-unit.util';
import { InputProductUnitEditor } from './input-product-unit-editor';

/**
 * Drawer form component for creating and editing shared input products in the catalog.
 */
@Component({
  selector: 'app-input-product-form',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Drawer,
    ModalFocus,
    Button,
    InputText,
    InputNumber,
    Textarea,
    Message,
    Select,
    AppFormLabelComponent,
    InputProductUnitEditor,
  ],
  templateUrl: './input-product-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputProductForm {
  protected readonly service = inject(InputProductService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly messageService = inject(MessageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);
  readonly mode = input<'create' | 'edit'>('create');
  readonly product = input<InputProductDto | null>(null);

  readonly saved = output<string | null>();
  readonly conflictDetected = output<ParsedInputProductError>();
  readonly productGone = output<void>();

  private readonly errorSummary = viewChild<ElementRef<HTMLElement>>('errorSummary');
  private pendingFocusRenderRef: AfterRenderRef | null = null;
  private openGeneration = 0;

  protected readonly limits = INPUT_PRODUCT_LIMITS;
  protected readonly packageTypes = [
    'Bao',
    'Gói',
    'Hộp',
    'Chai',
    'Bình',
    'Can',
    'Túi',
    'Thùng',
    'Lọ',
    'Cuộn',
    'Cái',
    'Bộ',
  ];
  protected readonly packageUnits = ['kg', 'g', 'lít', 'ml', 'cái'];
  protected readonly packageType = this.fb.control('');
  protected readonly packageSize = new FormControl<number | null>(null);
  protected readonly packageUnit = this.fb.control('');
  protected readonly packageTypeOptions = computed(() => {
    const previous = this.mode() === 'edit' ? this.product()?.purchasePackage : null;
    return previous && !this.packageTypes.includes(previous)
      ? [previous, ...this.packageTypes]
      : this.packageTypes;
  });
  protected readonly packageHasStandardType = toSignal(this.packageType.valueChanges, {
    initialValue: '',
  });

  protected readonly permittedStatuses = VIETGAP_PRODUCT_STATUSES;
  protected readonly form = this.fb.group({
    unitLinks: this.fb.control<readonly ProductUnitDraft[]>([]),
    productName: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(INPUT_PRODUCT_LIMITS.productName),
      ],
    ],
    category: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(INPUT_PRODUCT_LIMITS.category),
      ],
    ],
    purchasePackage: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(INPUT_PRODUCT_LIMITS.purchasePackage),
      ],
    ],
    brand: ['', [Validators.maxLength(INPUT_PRODUCT_LIMITS.brand)]],
    manufacturer: ['', [Validators.maxLength(INPUT_PRODUCT_LIMITS.manufacturer)]],
    activeIngredient: ['', [Validators.maxLength(INPUT_PRODUCT_LIMITS.activeIngredient)]],
    registrationCode: '',
    vietGapPermittedStatus: new FormControl<VietGapPermittedStatus | null>(null),
    preHarvestIntervalDays: new FormControl<number | null>(null, [
      Validators.min(0),
      Validators.pattern(/^\d+$/),
    ]),
    reEntryIntervalHours: new FormControl<number | null>(null, [
      Validators.min(0),
      Validators.pattern(/^\d+$/),
    ]),
    usageRestrictionNote: '',
  });

  protected readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  private readonly previousCategory = signal<string | null>(null);
  protected readonly addingCategory = computed(() => this.previousCategory() !== null);
  private readonly categoryValue = computed(() => this.formValue().category ?? '');
  private readonly knownCategories = computed(() =>
    categoryNames(
      [
        'Phân bón',
        'Thuốc BVTV',
        'Cải tạo đất',
        'Chế phẩm sinh học',
        'Giá thể',
        'Khác',
        ...this.service.categories(),
      ],
      this.mode() === 'edit' ? (this.product()?.category ?? '') : '',
      this.previousCategory() ?? this.categoryValue(),
    ),
  );
  protected readonly categoryOptions = computed(() =>
    this.knownCategories().map((name) => ({ name })),
  );
  private readonly duplicateCategory = computed(
    () => this.addingCategory() && categoryExists(this.categoryValue(), this.knownCategories()),
  );
  protected readonly categoryCheckPending = computed(
    () =>
      this.addingCategory() &&
      (this.service.categoriesLoading() || this.service.categoriesFailed()),
  );

  protected readonly serverErrors = signal<Partial<Record<InputProductField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  constructor() {
    const units = this.form.controls.unitLinks;
    // Unchanged historical links are omitted from the write, including incomplete legacy data.
    units.addValidators(() =>
      !units.dirty || validProductUnits(units.value) ? null : { invalidUnits: true },
    );
    this.packageType.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.packageSize.reset(null, { emitEvent: false });
      this.packageUnit.reset('', { emitEvent: false });
      this.updatePurchasePackage();
    });
    merge(this.packageSize.valueChanges, this.packageUnit.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.updatePurchasePackage());
    this.destroyRef.onDestroy(() => {
      this.pendingFocusRenderRef?.destroy();
      this.pendingFocusRenderRef = null;
    });
  }

  /**
   * Resets the form state and error displays when the drawer is shown.
   */
  protected onDrawerShow(): void {
    this.resetForm();
  }

  /**
   * Clears errors and repopulates the form controls based on the current mode and product.
   */
  protected resetForm(): void {
    this.openGeneration += 1;
    this.previousCategory.set(null);
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.submitted.set(false);
    this.pendingFocusRenderRef?.destroy();
    this.form.reset();
    this.packageType.reset();
    if (this.mode() === 'edit') {
      const prod = this.product();
      if (prod) {
        this.form.reset(toInputProductFormValue(prod));
        this.packageType.setValue(prod.purchasePackage);
        return;
      }
    }
    this.form.reset({
      productName: '',
      category: '',
      purchasePackage: '',
      brand: '',
      manufacturer: '',
      activeIngredient: '',
    });
  }

  /** Updates the request value from the packaging selections. */
  private updatePurchasePackage(): void {
    const type = this.packageType.value;
    const size = this.packageSize.value;
    const unit = this.packageUnit.value;
    const value =
      size === null && !unit
        ? type
        : size !== null && size > 0 && unit
          ? `${type} ${size} ${unit}`
          : '';
    this.form.controls.purchasePackage.setValue(value);
    this.clearFieldError('purchasePackage');
  }

  /** Switch editors while keeping uncommitted names out of the options. */
  protected toggleCategory(): void {
    if (!this.service.canManage() || this.service.saving()) return;
    const control = this.form.controls.category;
    const previous = this.previousCategory();
    this.previousCategory.set(previous === null ? control.value : null);
    control.reset(previous ?? '');
    this.clearFieldError('category');
  }

  /**
   * Apply an editor change without altering the purchase package or other fields.
   * @param rows - Current selections for this product.
   */
  protected changeUnits(rows: readonly ProductUnitDraft[]): void {
    if (!this.service.canManage() || this.service.saving()) return;
    const control = this.form.controls.unitLinks;
    control.markAsDirty();
    control.setValue(rows);
    this.clearFieldError('unitLinks');
  }

  /**
   * Clears the server-side error for a specific field as the user edits its input.
   *
   * @param field - Field name whose server error should be removed.
   */
  protected clearFieldError(field: InputProductField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  }

  /**
   * Determines the translation key of the error to display for a field, prioritizing local errors.
   *
   * @param field - Field to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: InputProductField): string | null {
    const server = this.serverErrors()[field];
    const control = this.form.controls[field];
    if (field === 'category' && this.duplicateCategory()) {
      return 'This category already exists. Select it from the list.';
    }
    if (
      !control.invalid ||
      (!control.touched && !this.submitted() && !(field === 'category' && control.dirty))
    ) {
      return server?.[0] ?? null;
    }
    if (control.hasError('required') || control.hasError('pattern')) {
      switch (field) {
        case 'productName':
          return 'Product name is required.';
        case 'category':
          return 'Category is required.';
        case 'purchasePackage':
          return 'Purchase package is required.';
        default:
          return 'Invalid value.';
      }
    }
    if (control.hasError('maxlength')) {
      switch (field) {
        case 'productName':
          return 'Product name must not exceed 150 characters.';
        case 'category':
          return 'Category must not exceed 50 characters.';
        case 'purchasePackage':
          return 'Purchase package must not exceed 100 characters.';
        case 'brand':
          return 'Brand must not exceed 100 characters.';
        case 'manufacturer':
          return 'Manufacturer must not exceed 150 characters.';
        case 'activeIngredient':
          return 'Active ingredient must not exceed 250 characters.';
        default:
          return 'Invalid value.';
      }
    }
    return null;
  }

  /**
   * Checks whether a field currently has an active error to display.
   *
   * @param field - Field to check.
   * @returns {boolean} True if an error should be displayed.
   */
  protected hasError(field: InputProductField): boolean {
    return this.getFieldError(field) !== null;
  }

  /**
   * Computes the ARIA describedby identifier pointing to the active error or helper text.
   *
   * @param field - Target form field.
   * @returns {string | null} DOM element ID or null if no description exists.
   */
  protected getDescribedBy(field: InputProductField): string | null {
    if (this.hasError(field)) {
      return `${field}-error`;
    }
    if (field === 'purchasePackage' || field === 'manufacturer') {
      return `${field}-help`;
    }
    return null;
  }

  /**
   * Validates and submits the product form, handling create and edit workflows and server errors.
   *
   * @returns {Promise<void>} Resolves once submission handling completes.
   */
  protected async submit(): Promise<void> {
    if (!this.visible() || !this.service.canManage() || this.service.saving()) {
      return;
    }
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.duplicateCategory()) {
      this.formErrors.set(['Please check the highlighted fields.']);
      this.focusErrorSummary();
      return;
    }
    if (this.categoryCheckPending()) return;

    this.serverErrors.set({});
    this.formErrors.set([]);
    const { unitLinks, ...fields } = this.form.getRawValue();
    const isCreate = this.mode() === 'create';
    const original = isCreate ? undefined : this.product()?.unitLinks;
    const value =
      this.form.controls.unitLinks.dirty && productUnitsChanged(unitLinks, original)
        ? { ...fields, unitLinks }
        : fields;
    const generation = this.openGeneration;
    const attempt = ++this.notificationAttempt;
    const productId = this.product()?.id;
    /**
     * Ignore responses after closing or switching products.
     * @returns {boolean} Whether the current drawer still owns this write.
     */
    const owns = (): boolean =>
      !this.destroyRef.destroyed &&
      this.visible() &&
      generation === this.openGeneration &&
      attempt === this.notificationAttempt &&
      productId === this.product()?.id;

    if (isCreate) {
      const result = await this.service.create(value);
      if (!owns()) {
        return;
      }
      if (result.ok) {
        const summary = this.translate.instant('Product added');
        const detail = this.translate.instant('"{{name}}" is now in the catalog.', {
          name: value.productName.trim(),
        });
        this.messageService.add({ severity: 'success', summary, detail });
        this.visible.set(false);
        this.saved.emit(result.value);
        return;
      }
      this.handleError(
        result.error,
        () => owns() && (result.ownsScope?.() ?? true),
        result.globallyHandled,
      );
    } else {
      const prod = this.product();
      if (!prod) {
        return;
      }
      const result = await this.service.update(prod.id, value, prod.rowVersion);
      if (!owns()) {
        return;
      }
      if (result.ok) {
        const summary = this.translate.instant('Product updated');
        const detail = this.translate.instant('Changes saved.');
        this.messageService.add({ severity: 'success', summary, detail });
        this.visible.set(false);
        this.saved.emit(null);
        return;
      }
      this.handleError(
        result.error,
        () => owns() && (result.ownsScope?.() ?? true),
        result.globallyHandled,
        this.mode() === 'edit' && this.product()?.id === prod.id,
      );
    }
  }

  /**
   * Displays the current API failure and removes superseded field errors on version conflicts.
   *
   * @param error - Parsed error returned by the service.
   * @param owns - Whether the write still belongs to this drawer.
   * @param globallyHandled - Whether the interceptor owns the notification.
   * @param isCurrentEdit - Whether the failed request updated the current edited product.
   */
  private handleError(
    error: ParsedInputProductError,
    owns: () => boolean,
    globallyHandled = false,
    isCurrentEdit = false,
  ): void {
    switch (error.kind) {
      case 'validation':
      case 'duplicate': {
        this.serverErrors.set(error.fieldErrors);
        if (Object.keys(error.fieldErrors).length > 0) {
          this.formErrors.set(['Please check the highlighted fields.']);
          this.focusErrorSummary();
        }
        const key = error.formErrors.find(
          (message) => message !== 'Please check the highlighted fields.',
        );
        if (!globallyHandled && (key || error.status === 409)) {
          this.modalToast.show({ key: key ?? 'Data conflict.', owns });
        }
        break;
      }
      case 'conflict':
        if (isCurrentEdit && isInputProductVersionConflict(error)) {
          this.serverErrors.set({});
          this.formErrors.set(error.formErrors);
          if (!globallyHandled) this.modalToast.show({ key: 'Data conflict.', owns });
          this.conflictDetected.emit(error);
        } else {
          if (!globallyHandled)
            this.modalToast.show({
              key: error.formErrors[0] ?? 'The request could not be completed. Please try again.',
              traceId: error.traceId,
              owns,
            });
        }
        break;
      case 'notFound': {
        const key = productUnitWriteKey(error.status, error.errorCode);
        if (key && !(isCurrentEdit && error.errorCode === 'InputProduct.NotFound')) {
          this.serverErrors.set({ unitLinks: [key] });
          this.formErrors.set(['Please check the highlighted fields.']);
          this.focusErrorSummary();
          break;
        }
        if (!globallyHandled) {
          this.modalToast.show({
            key: error.formErrors[0] ?? 'The request could not be completed. Please try again.',
            owns,
          });
        }
        this.visible.set(false);
        this.productGone.emit();
        break;
      }
      case 'discarded':
        break;
      default:
        if (globallyHandled && productUnitWriteKey(error.status, error.errorCode)) {
          this.formErrors.set(error.formErrors);
          this.focusErrorSummary();
        }
        if (!globallyHandled && (error.formErrors[0] || error.status === 409)) {
          this.modalToast.show({ key: error.formErrors[0] ?? 'Data conflict.', owns });
        }
        break;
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
