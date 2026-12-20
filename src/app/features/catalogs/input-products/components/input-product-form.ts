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
import { isInputProductVersionConflict } from '../utils/input-product-error.util';
import { toInputProductFormValue } from '../utils/input-product-form.util';

/**
 * Drawer form component for creating and editing shared input products in the catalog.
 */
@Component({
  selector: 'app-input-product-form',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Drawer,
    Button,
    InputText,
    InputNumber,
    Textarea,
    Message,
    Select,
    AppFormLabelComponent,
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
  protected readonly categoryOptions = computed(() => {
    const categories = [
      'Phân bón',
      'Thuốc BVTV',
      'Cải tạo đất',
      'Chế phẩm sinh học',
      'Giá thể',
      'Khác',
    ];
    const current = this.mode() === 'edit' ? this.product()?.category : null;
    return current && !categories.includes(current) ? [...categories, current] : categories;
  });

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

  protected readonly serverErrors = signal<Partial<Record<InputProductField, readonly string[]>>>(
    {},
  );
  protected readonly formErrors = signal<readonly string[]>([]);
  protected readonly submitted = signal<boolean>(false);

  constructor() {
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
    this.serverErrors.set({});
    this.formErrors.set([]);
    this.submitted.set(false);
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
   * Determines the translation key of the error to display for a field, prioritizing server errors.
   *
   * @param field - Field to evaluate.
   * @returns {string | null} Translation key of the error or null if valid.
   */
  protected getFieldError(field: InputProductField): string | null {
    const server = this.serverErrors()[field];
    if (server && server.length > 0) {
      return server[0];
    }
    const control = this.form.controls[field];
    if (!control.invalid || (!control.touched && !this.submitted())) {
      return null;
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
    if (field === 'category' || field === 'purchasePackage' || field === 'manufacturer') {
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
      if (this.destroyRef.destroyed || generation !== this.openGeneration) {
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
      this.handleError(result.error);
    } else {
      const prod = this.product();
      if (!prod) {
        return;
      }
      const result = await this.service.update(prod.id, value, prod.rowVersion);
      if (this.destroyRef.destroyed || generation !== this.openGeneration) {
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
      this.handleError(result.error, this.mode() === 'edit' && this.product()?.id === prod.id);
    }
  }

  /**
   * Displays the current API failure and removes superseded field errors on version conflicts.
   *
   * @param error - Parsed error returned by the service.
   * @param isCurrentEdit - Whether the failed request updated the current edited product.
   */
  private handleError(error: ParsedInputProductError, isCurrentEdit = false): void {
    switch (error.kind) {
      case 'validation':
      case 'duplicate':
        this.serverErrors.set(error.fieldErrors);
        this.formErrors.set(
          error.formErrors.length > 0 ? error.formErrors : ['Please check the highlighted fields.'],
        );
        this.focusErrorSummary();
        break;
      case 'conflict':
        if (isCurrentEdit && isInputProductVersionConflict(error)) {
          this.serverErrors.set({});
          this.formErrors.set(error.formErrors);
          this.conflictDetected.emit(error);
        } else {
          this.formErrors.set(['The request could not be completed. Please try again.']);
          this.focusErrorSummary();
        }
        break;
      case 'notFound':
        this.visible.set(false);
        this.productGone.emit();
        break;
      case 'discarded':
        break;
      default:
        if (error.formErrors.length > 0) {
          this.formErrors.set(error.formErrors);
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
