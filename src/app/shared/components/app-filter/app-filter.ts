import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormRecord,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { MultiSelect } from 'primeng/multiselect';
import { Popover } from 'primeng/popover';
import { Select } from 'primeng/select';
import {
  FilterApplyPayload,
  FilterBooleanField,
  FilterChangePayload,
  FilterControlValue,
  FilterDateField,
  FilterDateRangeField,
  FilterField,
  FilterFieldType,
  FilterFieldValue,
  FilterLiteralOption,
  FilterNumberField,
  FilterOption,
  FilterResetPayload,
  FilterSelectField,
  FilterSort,
  FilterSortField,
  FilterTextField,
  FilterValues,
  SortDirection,
} from './models/filter.model';
import {
  cloneFilterSort,
  cloneFilterValues,
  getEmptyFilterValue,
  isStringOrNumberArray,
  normalizeFilterSort,
  normalizeFilterValues,
  validateFilterFields,
} from './utils/filter.util';

/**
 * Global counter generating unique instance IDs for accessible HTML id attributes.
 */
let nextFilterInstanceId = 0;

/**
 * Option item prepared for PrimeNG Select/MultiSelect display with translated labels.
 */
interface DisplayOption<
  T extends string | number | boolean | null = string | number | boolean | null,
> {
  readonly label: string;
  readonly value: T;
  readonly disabled?: boolean;
}

/**
 * Reason why the Sort Popover is closing, used to coordinate focus restoration safely.
 */
type SortPopoverCloseReason = 'escape' | 'outside' | 'programmatic-lock' | null;

/**
 * Reusable, configuration-driven filter component with optional sorting.
 * Supports 7 field types with typed Reactive Forms, zoneless OnPush, WCAG AA a11y, and PrimeNG 21.
 */
@Component({
  selector: 'app-filter',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    InputText,
    InputNumber,
    Select,
    MultiSelect,
    DatePicker,
    Popover,
    Button,
  ],
  templateUrl: './app-filter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppFilterComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Reference to PrimeNG Popover for sorting controls.
   */
  @ViewChild('sortPopover') readonly sortPopover?: Popover;

  /**
   * Reference to PrimeNG Select for sort field inside the Sort Popover.
   */
  @ViewChild('sortFieldSelect') readonly sortFieldSelect?: Select;

  /**
   * Reference to PrimeNG Select for sort direction inside the Sort Popover.
   */
  @ViewChild('sortDirectionSelect') readonly sortDirectionSelect?: Select;

  /**
   * Reference to the Sort trigger button host element of this instance.
   */
  @ViewChild('sortButton', { read: ElementRef }) readonly sortButtonRef?: ElementRef<HTMLElement>;

  /**
   * Unique numeric identifier for this component instance to ensure globally unique HTML IDs.
   */
  readonly instanceId: number = ++nextFilterInstanceId;

  // Inputs
  readonly fields = input.required<readonly FilterField[]>();
  readonly initialValues = input<Record<string, unknown> | null | undefined>(null);
  readonly initialSort = input<FilterSort | null | undefined>(null);
  /**
   * Optional sortable columns. When null, sorting offers every filter field.
   * Treated as static configuration: changing it at runtime does not re-validate the current sort.
   */
  readonly sortFields = input<readonly FilterSortField[] | null>(null);
  /** Puts the buttons beside the fields on wide screens; suits a list with at most three fields. */
  readonly singleRow = input(false);
  readonly showSort = input(true);
  readonly showReset = input(true);
  readonly showApply = input(true);
  readonly applyLabelKey = input('Apply');
  readonly syncInitialValues = input(false);
  readonly loading = input<boolean>(false);
  readonly disabled = input<boolean>(false);

  // Outputs
  readonly valuesChange = output<FilterChangePayload>();
  readonly filterApply = output<FilterApplyPayload>();
  readonly filterReset = output<FilterResetPayload>();

  /**
   * Columns accepted as sort targets: the explicit sortFields input, or every filter field when it is not provided.
   */
  private readonly sortableFields = computed<readonly FilterSortField[]>(() =>
    this.showSort()
      ? (this.sortFields() ?? this.fields().map((f) => ({ key: f.key, labelKey: f.labelKey })))
      : [],
  );

  /**
   * Strongly-typed reactive form record managing controls for all declared fields.
   */
  readonly form = new FormRecord<FormControl<FilterControlValue>>({});

  /**
   * Current draft sort state. Can be null when no sorting is active.
   */
  readonly draftSort = signal<FilterSort | null>(null);

  /**
   * Baseline sort state derived from latest initialSort from parent, used on reset.
   */
  private baselineSort: FilterSort | null = null;

  /**
   * Tracks previous initialSort input value to detect genuine parent input changes and prevent re-add resurrection.
   */
  private previousInitialSortInput: FilterSort | null | undefined = undefined;

  /**
   * Tracks whether the sort selection has been modified by the user.
   */
  readonly sortDirty = signal<boolean>(false);

  /**
   * Reactive form control for sort field selection in the popover.
   */
  readonly sortFieldControl = new FormControl<string | null>(null);

  /**
   * Reactive form control for sort direction selection in the popover.
   */
  readonly sortDirectionControl = new FormControl<SortDirection>('ASC');

  /**
   * Baseline values resolved upon initialization or pristine updates, used for resetting.
   */
  private baselineValues: FilterValues = {};
  private previousInitialValues: Record<string, unknown> | null | undefined;

  /**
   * Tracks previous field types to detect and reconcile dynamic type changes on the same key.
   */
  private readonly previousFieldTypes = new Map<string, FilterFieldType>();

  /**
   * Flag indicating whether initial setup has completed to prevent emissions during initialization.
   */
  private readonly isInitialized = signal<boolean>(false);

  /**
   * Tracks the reason the Sort Popover is closing so focus only returns to the trigger on Escape.
   */
  private sortPopoverCloseReason: SortPopoverCloseReason = null;

  /**
   * Cleanup callback for the document pointerdown listener while the Sort Popover is open.
   */
  private removeSortPointerDownListener: (() => void) | null = null;

  /**
   * Cleanup callback for the document focusin listener while the Sort Popover is open.
   */
  private removeSortFocusInListener: (() => void) | null = null;

  /**
   * Cleanup callback for the document keydown listener while the Sort Popover is open.
   */
  private removeSortKeyDownListener: (() => void) | null = null;

  /**
   * Flag tracking whether this component instance has been destroyed.
   */
  private isDestroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.sortPopoverCloseReason = null;
      this.cleanupSortPopoverListeners();
    });

    // Reconcile disabled / loading states with form controls and popover
    effect(() => {
      const isDisabled = this.disabled();
      const isLoading = this.loading();
      const currentFields = this.fields();
      const showSort = this.showSort();

      if (!this.isInitialized()) {
        return;
      }

      if (!showSort || isDisabled || isLoading || currentFields.length === 0) {
        this.sortPopoverCloseReason = 'programmatic-lock';
        this.sortFieldSelect?.hide();
        this.sortDirectionSelect?.hide();
        this.sortPopover?.hide();
        if (!showSort) {
          this.cleanupSortPopoverListeners();
          this.sortDirty.set(false);
        }
      }

      for (const field of currentFields) {
        const control = this.form.get(field.key);
        if (!control) {
          continue;
        }
        const effectiveDisabled = isDisabled || isLoading || (field.disabled ?? false);
        if (effectiveDisabled && control.enabled) {
          control.disable({ emitEvent: false });
        } else if (!effectiveDisabled && control.disabled) {
          control.enable({ emitEvent: false });
        }
      }

      this.syncSortControlStates();
    });

    // Reconcile dynamic changes to fields input
    effect(() => {
      const currentFields = this.fields();
      if (!this.isInitialized()) {
        return;
      }
      this.reconcileFields(currentFields);
    });

    // Reconcile dynamic changes to initialValues input
    effect(() => {
      const newInitValues = this.initialValues();
      const syncInitialValues = this.syncInitialValues();
      const currentFields = this.fields();
      if (!this.isInitialized()) {
        return;
      }
      const initialValuesChanged = newInitValues !== this.previousInitialValues;
      this.previousInitialValues = newInitValues;
      this.reconcileInitialValues(
        currentFields,
        newInitValues,
        syncInitialValues,
        initialValuesChanged,
      );
    });

    // Reconcile dynamic changes to initialSort input (only on genuine input change, untracking fields)
    effect(() => {
      const newInitSort = this.initialSort();
      if (!this.isInitialized()) {
        return;
      }
      if (newInitSort !== this.previousInitialSortInput) {
        this.previousInitialSortInput = newInitSort;
        const sortableFields = untracked(() => this.sortableFields());
        this.reconcileInitialSort(sortableFields, newInitSort);
      }
    });
  }

  /**
   * Angular lifecycle initialization hook.
   */
  ngOnInit(): void {
    const currentFields = this.fields();
    validateFilterFields(currentFields);

    for (const field of currentFields) {
      this.previousFieldTypes.set(field.key, field.type);
    }

    // Compute baseline values according to key-presence rules
    this.previousInitialValues = this.initialValues();
    this.baselineValues = normalizeFilterValues(currentFields, this.previousInitialValues);

    // Compute baseline sort and capture initial input reference
    this.previousInitialSortInput = this.initialSort();
    this.baselineSort = cloneFilterSort(
      normalizeFilterSort(this.sortableFields(), this.initialSort()),
    );
    this.draftSort.set(cloneFilterSort(this.baselineSort));
    this.syncSortControls(this.draftSort());

    // Build form controls with baseline values
    this.buildFormControls(currentFields, this.baselineValues);

    // Subscribe to form value changes (user interaction emits draft values)
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.isInitialized()) {
        return;
      }
      this.emitValuesChange();
    });

    this.isInitialized.set(true);
  }

  /**
   * Synchronizes enabled / disabled states of the sort controls based on effective disabled status and sort selection.
   */
  private syncSortControlStates(): void {
    const isGlobalDisabled = !this.showSort() || this.disabled() || this.loading();
    const hasFields = this.fields().length > 0;
    const hasActiveSort = this.draftSort() !== null;

    // Field control: enabled only if not global disabled and fields exist
    if ((isGlobalDisabled || !hasFields) && this.sortFieldControl.enabled) {
      this.sortFieldControl.disable({ emitEvent: false });
    } else if (!isGlobalDisabled && hasFields && this.sortFieldControl.disabled) {
      this.sortFieldControl.enable({ emitEvent: false });
    }

    // Direction control: enabled only if not global disabled and an active sort field is selected
    if ((isGlobalDisabled || !hasActiveSort) && this.sortDirectionControl.enabled) {
      this.sortDirectionControl.disable({ emitEvent: false });
    } else if (!isGlobalDisabled && hasActiveSort && this.sortDirectionControl.disabled) {
      this.sortDirectionControl.enable({ emitEvent: false });
    }
  }

  /**
   * Synchronizes the internal Popover form controls to match the current draft sort.
   *
   * @param sort - The current sort state or null.
   */
  private syncSortControls(sort: FilterSort | null): void {
    if (sort) {
      this.sortFieldControl.setValue(sort.sortBy, { emitEvent: false });
      this.sortDirectionControl.setValue(sort.sortType, { emitEvent: false });
    } else {
      this.sortFieldControl.setValue(null, { emitEvent: false });
      this.sortDirectionControl.setValue('ASC', { emitEvent: false });
    }
    this.syncSortControlStates();
  }

  /**
   * Builds form controls for the specified fields and values without emitting events.
   *
   * @param fields - The declared filter field configurations.
   * @param values - The initial/baseline values to populate.
   */
  private buildFormControls(fields: readonly FilterField[], values: FilterValues): void {
    const isGlobalDisabled = this.disabled() || this.loading();

    for (const field of fields) {
      const initialVal = this.toInternalControlValue(field, values[field.key]);
      const validators = this.createValidatorsForField(field);
      const isFieldDisabled = isGlobalDisabled || (field.disabled ?? false);

      const control = new FormControl<FilterControlValue>(
        {
          value: initialVal,
          disabled: isFieldDisabled,
        },
        { validators },
      );

      this.form.addControl(field.key, control, { emitEvent: false });
    }
  }

  /**
   * Reconciles the form controls when the fields configuration list is updated.
   *
   * @param fields - The updated filter field configurations.
   */
  private reconcileFields(fields: readonly FilterField[]): void {
    validateFilterFields(fields);
    const existingKeys = new Set(Object.keys(this.form.controls));
    const newKeys = new Set(fields.map((f) => f.key));

    // Remove controls for deleted fields
    for (const existingKey of existingKeys) {
      if (!newKeys.has(existingKey)) {
        this.form.removeControl(existingKey, { emitEvent: false });
        this.previousFieldTypes.delete(existingKey);
      }
    }

    // Add or update controls for current fields
    const isGlobalDisabled = this.disabled() || this.loading();
    const currentInitValues = this.initialValues();

    for (const field of fields) {
      const existingControl = this.form.get(field.key);
      const validators = this.createValidatorsForField(field);
      const prevType = this.previousFieldTypes.get(field.key);

      if (!existingControl) {
        // Field added: check initialValues own key presence first before fallback defaultValue
        let rawVal: unknown;
        if (
          currentInitValues !== null &&
          currentInitValues !== undefined &&
          Object.prototype.hasOwnProperty.call(currentInitValues, field.key)
        ) {
          rawVal = currentInitValues[field.key];
        } else {
          rawVal =
            field.defaultValue !== undefined ? field.defaultValue : getEmptyFilterValue(field);
        }

        const normalizedVal = normalizeFilterValues([field], { [field.key]: rawVal })[field.key];
        this.baselineValues[field.key] = normalizedVal;

        const initialVal = this.toInternalControlValue(field, normalizedVal);
        const control = new FormControl<FilterControlValue>(
          {
            value: initialVal,
            disabled: isGlobalDisabled || (field.disabled ?? false),
          },
          { validators },
        );

        this.form.addControl(field.key, control, { emitEvent: false });
        this.previousFieldTypes.set(field.key, field.type);
      } else {
        // Field exists: check if type changed on same key
        if (prevType !== undefined && prevType !== field.type) {
          const wasDirty = existingControl.dirty;
          const wasTouched = existingControl.touched;
          const currentInternalVal = existingControl.value;
          const currentPublicVal = this.toPublicFieldValueByType(prevType, currentInternalVal);
          const newNormalized = normalizeFilterValues([field], { [field.key]: currentPublicVal })[
            field.key
          ];
          const newInternalVal = this.toInternalControlValue(field, newNormalized);

          existingControl.setValue(newInternalVal, { emitEvent: false });
          if (wasDirty) {
            existingControl.markAsDirty();
          }
          if (wasTouched) {
            existingControl.markAsTouched();
          }
          this.previousFieldTypes.set(field.key, field.type);
        }

        existingControl.setValidators(validators);
        existingControl.updateValueAndValidity({ emitEvent: false });

        // Clean up select/multi-select if selected value is no longer valid in updated options
        if (existingControl instanceof FormControl) {
          this.cleanupStaleOptions(field, existingControl);
        }
      }
    }

    // Update baselineSort against current sortable fields (re-adding field updates baseline for explicit reset)
    this.baselineSort = cloneFilterSort(
      normalizeFilterSort(
        this.sortableFields(),
        untracked(() => this.initialSort()),
      ),
    );

    // Reconcile draftSort: if active sort field is no longer sortable, reset draftSort to null
    const currentSort = this.draftSort();
    if (currentSort !== null) {
      if (!this.sortableFields().some((f) => f.key === currentSort.sortBy)) {
        this.draftSort.set(null);
        this.syncSortControls(null);
      }
    }
    // If currentSort is null, keep it as null! Zero resurrection!

    this.syncSortControlStates();
  }

  /**
   * Checks whether the current value in a select/multi-select control is still present in its options list.
   * Clears or filters the value if it has become stale.
   *
   * @param field - The field definition.
   * @param control - The form control instance.
   */
  private cleanupStaleOptions(field: FilterField, control: FormControl<FilterControlValue>): void {
    if (field.type === 'select') {
      const currentVal = control.value;
      if (currentVal !== null && currentVal !== undefined) {
        const stillExists = field.options.some((opt) => opt.value === currentVal);
        if (!stillExists) {
          control.setValue(null, { emitEvent: false });
          control.updateValueAndValidity({ emitEvent: false });
        }
      }
    } else if (field.type === 'multi-select') {
      const currentVal = control.value;
      if (Array.isArray(currentVal)) {
        const validValues = currentVal.filter((item) =>
          field.options.some((opt) => opt.value === item),
        );
        if (validValues.length !== currentVal.length) {
          control.setValue(validValues, { emitEvent: false });
          control.updateValueAndValidity({ emitEvent: false });
        }
      }
    }
  }

  /**
   * Reconciles baseline values and pristine form state when initialValues input changes from outside.
   *
   * @param fields - Current fields configurations.
   * @param newInitValues - The newly passed initial values.
   * @param syncInitialValues - Whether the parent controls the committed values.
   * @param initialValuesChanged - Whether the committed input has changed.
   */
  private reconcileInitialValues(
    fields: readonly FilterField[],
    newInitValues: Record<string, unknown> | null | undefined,
    syncInitialValues: boolean,
    initialValuesChanged: boolean,
  ): void {
    const updatedBaseline = normalizeFilterValues(fields, newInitValues);
    this.baselineValues = updatedBaseline;

    if (syncInitialValues ? initialValuesChanged : this.form.pristine) {
      for (const field of fields) {
        const control = this.form.get(field.key);
        if (control) {
          const internalVal = this.toInternalControlValue(field, updatedBaseline[field.key]);
          if (syncInitialValues) {
            control.reset(internalVal, { emitEvent: false });
          } else {
            control.setValue(internalVal, { emitEvent: false });
          }
        }
      }
    }
  }

  /**
   * Reconciles baseline sort and pristine sort state when initialSort input changes from outside.
   *
   * @param sortableFields - Current sortable columns.
   * @param newInitSort - The newly passed initial sort.
   */
  private reconcileInitialSort(
    sortableFields: readonly FilterSortField[],
    newInitSort: FilterSort | null | undefined,
  ): void {
    const normalized = normalizeFilterSort(sortableFields, newInitSort);
    this.baselineSort = cloneFilterSort(normalized);

    // Only update draftSort if sort is pristine (user has not modified draftSort)
    if (!this.sortDirty()) {
      this.draftSort.set(cloneFilterSort(normalized));
      this.syncSortControls(this.draftSort());
    }
  }

  /**
   * Converts a public FilterFieldValue into the internal representation used by the reactive control.
   *
   * @param field - The field definition.
   * @param publicVal - The public value.
   * @returns The internal value for the form control.
   */
  private toInternalControlValue(field: FilterField, publicVal: unknown): FilterControlValue {
    if (field.type === 'date') {
      if (typeof publicVal === 'string') {
        return parseLocalDate(publicVal) ?? (field.invalidDateMessageKey ? publicVal : null);
      }
      return null;
    }
    if (field.type === 'date-range') {
      if (Array.isArray(publicVal) && publicVal.length === 2) {
        const d1 = typeof publicVal[0] === 'string' ? parseLocalDate(publicVal[0]) : null;
        const d2 = typeof publicVal[1] === 'string' ? parseLocalDate(publicVal[1]) : null;
        return [d1, d2];
      }
      return null;
    }
    if (
      typeof publicVal === 'string' ||
      typeof publicVal === 'number' ||
      typeof publicVal === 'boolean'
    ) {
      return publicVal;
    }
    if (isStringOrNumberArray(publicVal)) {
      return publicVal;
    }
    return null;
  }

  /**
   * Converts an internal control value to the public FilterFieldValue based on field type.
   *
   * @param type - The field type discriminator.
   * @param internalVal - The control's current value.
   * @returns The normalized public value.
   */
  private toPublicFieldValueByType(type: FilterFieldType, internalVal: unknown): FilterFieldValue {
    if (type === 'date') {
      if (internalVal instanceof Date) {
        return formatLocalDate(internalVal);
      }
      return null;
    }
    if (type === 'date-range') {
      if (Array.isArray(internalVal) && internalVal.length === 2) {
        const d1 = internalVal[0] instanceof Date ? formatLocalDate(internalVal[0]) : null;
        const d2 = internalVal[1] instanceof Date ? formatLocalDate(internalVal[1]) : null;
        if (d1 === null && d2 === null) {
          return null;
        }
        return [d1, d2];
      }
      return null;
    }
    if (typeof internalVal === 'string') {
      return internalVal.trim().length === 0 ? null : internalVal;
    }
    if (typeof internalVal === 'number' && Number.isFinite(internalVal)) {
      return internalVal;
    }
    if (typeof internalVal === 'boolean') {
      return internalVal;
    }
    if (isStringOrNumberArray(internalVal)) {
      return internalVal;
    }
    return null;
  }

  /**
   * Converts an internal control value to the public FilterFieldValue.
   *
   * @param field - The field definition.
   * @param internalVal - The control's current value.
   * @returns The normalized public value.
   */
  private toPublicFieldValue(field: FilterField, internalVal: unknown): FilterFieldValue {
    if (field.type === 'date' && field.invalidDateMessageKey && typeof internalVal === 'string') {
      return internalVal;
    }
    return this.toPublicFieldValueByType(field.type, internalVal);
  }

  /**
   * Extracts the current public values dictionary from the form controls.
   *
   * @returns A fresh, normalized FilterValues record.
   */
  getPublicValues(): FilterValues {
    const rawForm = this.form.getRawValue();
    const result: Record<string, unknown> = {};

    for (const field of this.fields()) {
      const internalVal = rawForm[field.key];
      result[field.key] = this.toPublicFieldValue(field, internalVal);
    }

    return normalizeFilterValues(this.fields(), result);
  }

  /**
   * Computes the practical validity of the form.
   * Accounts for Angular's DISABLED status when all controls are disabled.
   *
   * @returns True if the form is valid or has no invalid enabled controls.
   */
  isFormPracticallyValid(): boolean {
    if (this.form.valid) {
      return true;
    }
    let hasEnabledInvalid = false;
    for (const control of Object.values(this.form.controls)) {
      if (control.enabled && control.invalid) {
        hasEnabledInvalid = true;
        break;
      }
    }
    return !hasEnabledInvalid;
  }

  /**
   * Handles user submission via button click or Enter key.
   * Validates form and emits filterApply payload containing both filter values and active sort.
   */
  onApply(): void {
    if (this.disabled() || this.loading()) {
      return;
    }

    if (!this.isFormPracticallyValid()) {
      this.form.markAllAsTouched();
      return;
    }

    const publicValues = cloneFilterValues(this.getPublicValues());
    const publicSort = cloneFilterSort(this.draftSort());
    this.filterApply.emit({
      values: publicValues,
      sort: publicSort,
    });
  }

  /**
   * Handles user reset action.
   * Restores form controls and sort state to baseline, resets touched/dirty states, and emits reset events.
   */
  onReset(): void {
    if (this.disabled() || this.loading()) {
      return;
    }

    // Reapply baseline values to form controls
    for (const field of this.fields()) {
      const control = this.form.get(field.key);
      if (control) {
        const internalVal = this.toInternalControlValue(field, this.baselineValues[field.key]);
        control.setValue(internalVal, { emitEvent: false });
        control.markAsPristine();
        control.markAsUntouched();
      }
    }

    this.form.markAsPristine();
    this.form.markAsUntouched();
    this.form.updateValueAndValidity({ emitEvent: false });

    // Reset sort to baselineSort
    this.draftSort.set(cloneFilterSort(this.baselineSort));
    this.sortDirty.set(false);
    this.syncSortControls(this.draftSort());

    const valid = this.isFormPracticallyValid();

    // Deep-clone independent payloads for filterReset and valuesChange
    const resetValuesForReset = cloneFilterValues(this.getPublicValues());
    const resetValuesForChange = cloneFilterValues(this.getPublicValues());
    const resetSortForReset = cloneFilterSort(this.draftSort());
    const resetSortForChange = cloneFilterSort(this.draftSort());

    // Emit order: filterReset first, then valuesChange. Never emit filterApply.
    this.filterReset.emit({
      values: resetValuesForReset,
      sort: resetSortForReset,
    });
    this.valuesChange.emit({
      values: resetValuesForChange,
      valid,
      dirty: false,
      sort: resetSortForChange,
    });
  }

  /**
   * Intercepts form-level Enter keydown events.
   * Isolates overlays (Select, MultiSelect, DatePicker, Popover) and buttons from triggering form submit.
   *
   * @param event - The native KeyboardEvent.
   */
  onFormKeydownEnter(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLElement) {
      if (
        target.closest('.p-select') ||
        target.closest('.p-select-overlay') ||
        target.closest('.p-multiselect') ||
        target.closest('.p-multiselect-overlay') ||
        target.closest('.p-datepicker') ||
        target.closest('.p-popover') ||
        target.closest('.p-autocomplete') ||
        target.closest('.p-autocomplete-overlay')
      ) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (target instanceof HTMLButtonElement && target.type === 'button') {
        event.stopPropagation();
        return;
      }
    }
  }

  /**
   * Handles native submission from the built-in Apply action or an explicit projected submit button.
   *
   * @param event - The submission Event.
   */
  onFormSubmit(event?: Event): void {
    event?.preventDefault();
    const hasExplicitSubmitter =
      event instanceof SubmitEvent && event.submitter?.getAttribute('type') === 'submit';
    if (this.showApply() || hasExplicitSubmitter) {
      this.onApply();
    }
  }

  /**
   * Handles sort field selection inside the Popover.
   *
   * @param newFieldKey - The selected field key, or null.
   */
  onSortFieldChange(newFieldKey: string | null): void {
    if (this.disabled() || this.loading()) {
      return;
    }

    if (newFieldKey === null || newFieldKey === '') {
      this.onClearSort();
      return;
    }

    if (this.draftSort()?.sortBy === newFieldKey) {
      return;
    }

    const fieldExists = this.sortableFields().some((f) => f.key === newFieldKey);
    if (!fieldExists) {
      return;
    }

    const currentSort = this.draftSort();
    const sortType: SortDirection = currentSort ? currentSort.sortType : 'ASC';
    const newSort: FilterSort = {
      sortBy: newFieldKey,
      sortType,
    };

    this.draftSort.set(newSort);
    this.sortDirty.set(true);
    this.syncSortControls(newSort);
    this.emitValuesChange();
  }

  /**
   * Handles sort direction toggle inside the Popover.
   *
   * @param newDirection - The selected sort direction ('ASC' | 'DESC').
   */
  onSortDirectionChange(newDirection: SortDirection): void {
    if (this.disabled() || this.loading()) {
      return;
    }

    const currentSort = this.draftSort();
    if (!currentSort) {
      return;
    }

    if (currentSort.sortType === newDirection) {
      return;
    }

    const newSort: FilterSort = {
      sortBy: currentSort.sortBy,
      sortType: newDirection,
    };

    this.draftSort.set(newSort);
    this.sortDirty.set(true);
    this.syncSortControls(newSort);
    this.emitValuesChange();
  }

  /**
   * Clears active sorting, reverting draft sort to null.
   */
  onClearSort(): void {
    if (this.disabled() || this.loading()) {
      return;
    }

    if (this.draftSort() === null) {
      return;
    }

    this.draftSort.set(null);
    this.sortDirty.set(true);
    this.syncSortControls(null);
    this.emitValuesChange();
  }

  /**
   * Handles Sort Popover onShow lifecycle to reset close reason and register document listeners.
   */
  onSortPopoverShow(): void {
    this.cleanupSortPopoverListeners();
    this.sortPopoverCloseReason = null;

    if (typeof document === 'undefined') {
      return;
    }

    const onOutsidePointerOrClick = (event: Event): void => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.isConnected &&
        !this.isElementInsideSortPopoverOrTrigger(target)
      ) {
        this.sortPopoverCloseReason = 'outside';
      }
    };

    const onFocusIn = (event: FocusEvent): void => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.isConnected &&
        !this.isElementInsideSortPopoverOrTrigger(target)
      ) {
        this.sortPopoverCloseReason = 'outside';
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' && event.code !== 'Escape') {
        return;
      }
      if (!this.sortPopover?.overlayVisible) {
        return;
      }

      const target = event.target instanceof Element ? event.target : null;
      if (
        target !== null &&
        target !== document.body &&
        target !== document.documentElement &&
        target.isConnected &&
        !this.isElementInsideSortPopoverOrTrigger(target)
      ) {
        return;
      }

      const activeEl = document.activeElement;
      if (
        activeEl !== null &&
        activeEl !== document.body &&
        activeEl !== document.documentElement &&
        activeEl.isConnected &&
        !this.isElementInsideSortPopoverOrTrigger(activeEl)
      ) {
        return;
      }

      const openSelect = this.getOpenSortSelect(target ?? activeEl);
      if (openSelect !== null) {
        this.sortPopoverCloseReason = null;
        event.preventDefault();
        event.stopPropagation();
        openSelect.hide(true);
        return;
      }

      this.sortPopoverCloseReason = 'escape';
    };

    document.addEventListener('pointerdown', onOutsidePointerOrClick, true);
    document.addEventListener('click', onOutsidePointerOrClick, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('keydown', onKeyDown, true);

    this.removeSortPointerDownListener = (): void => {
      document.removeEventListener('pointerdown', onOutsidePointerOrClick, true);
      document.removeEventListener('click', onOutsidePointerOrClick, true);
    };
    this.removeSortFocusInListener = (): void => {
      document.removeEventListener('focusin', onFocusIn, true);
    };
    this.removeSortKeyDownListener = (): void => {
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }

  /**
   * Handles Sort Popover onHide lifecycle to clean up listeners and restore focus to the trigger when closed via Escape.
   */
  onSortPopoverHide(): void {
    if (this.sortPopover?.overlayVisible) {
      return;
    }

    const closeReason = this.sortPopoverCloseReason;
    this.sortPopoverCloseReason = null;
    this.cleanupSortPopoverListeners();

    if (this.sortFieldSelect?.overlayVisible) {
      this.sortFieldSelect.hide(false);
    }
    if (this.sortDirectionSelect?.overlayVisible) {
      this.sortDirectionSelect.hide(false);
    }

    if (closeReason !== 'escape') {
      return;
    }

    if (this.isDestroyed || this.disabled() || this.loading() || this.fields().length === 0) {
      return;
    }

    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    const isFocusStillUnclaimedOrInsideSort =
      activeEl === null ||
      activeEl === document.body ||
      activeEl === document.documentElement ||
      !activeEl.isConnected ||
      this.isElementInsideSortPopoverOrTrigger(activeEl);

    if (!isFocusStillUnclaimedOrInsideSort) {
      return;
    }

    const triggerBtn = this.getSortTriggerButton();
    if (triggerBtn && triggerBtn.isConnected && !triggerBtn.disabled) {
      triggerBtn.focus();
    }
  }

  /**
   * Removes document-level capture listeners registered for the Sort Popover lifecycle.
   */
  private cleanupSortPopoverListeners(): void {
    if (this.removeSortPointerDownListener) {
      this.removeSortPointerDownListener();
      this.removeSortPointerDownListener = null;
    }
    if (this.removeSortFocusInListener) {
      this.removeSortFocusInListener();
      this.removeSortFocusInListener = null;
    }
    if (this.removeSortKeyDownListener) {
      this.removeSortKeyDownListener();
      this.removeSortKeyDownListener = null;
    }
  }

  /**
   * Returns the currently open nested Select inside the Sort Popover, prioritizing the targeted Select instance.
   *
   * @param targetEl - Optional DOM element to prioritize the matching Select instance.
   * @returns {Select | null} The open Select instance or null when both are closed.
   */
  private getOpenSortSelect(targetEl?: Element | null): Select | null {
    if (targetEl) {
      if (
        this.isElementInsideOwnedSelect(targetEl, this.sortDirectionSelect) &&
        this.sortDirectionSelect?.overlayVisible
      ) {
        return this.sortDirectionSelect;
      }
      if (
        this.isElementInsideOwnedSelect(targetEl, this.sortFieldSelect) &&
        this.sortFieldSelect?.overlayVisible
      ) {
        return this.sortFieldSelect;
      }
    }
    if (this.sortDirectionSelect?.overlayVisible) {
      return this.sortDirectionSelect;
    }
    if (this.sortFieldSelect?.overlayVisible) {
      return this.sortFieldSelect;
    }
    return null;
  }

  /**
   * Resolves the native HTMLButtonElement for the Sort Popover trigger of this component instance.
   *
   * @returns {HTMLButtonElement | null} The native button element or null if unavailable.
   */
  private getSortTriggerButton(): HTMLButtonElement | null {
    const hostEl = this.sortButtonRef?.nativeElement;
    if (!hostEl) {
      return null;
    }
    if (hostEl instanceof HTMLButtonElement) {
      return hostEl;
    }
    const innerBtn = hostEl.querySelector('button');
    return innerBtn instanceof HTMLButtonElement ? innerBtn : null;
  }

  /**
   * Checks whether a DOM element belongs to a specific PrimeNG Select instance or its appended overlay.
   *
   * @param el - The DOM element to check.
   * @param select - The owned PrimeNG Select instance.
   * @returns {boolean} True if the element is inside the Select host or its overlay container.
   */
  private isElementInsideOwnedSelect(el: Element, select?: Select): boolean {
    if (!select) {
      return false;
    }
    const hostEl: unknown = select.el?.nativeElement;
    if (hostEl instanceof Element && (hostEl === el || hostEl.contains(el))) {
      return true;
    }
    const overlayHost: unknown = select.overlayViewChild?.el?.nativeElement;
    if (overlayHost instanceof Element && (overlayHost === el || overlayHost.contains(el))) {
      return true;
    }
    const overlayRoot: unknown = select.overlayViewChild?.overlayViewChild?.nativeElement;
    if (overlayRoot instanceof Element && (overlayRoot === el || overlayRoot.contains(el))) {
      return true;
    }
    const overlayContent: unknown = select.overlayViewChild?.contentViewChild?.nativeElement;
    if (
      overlayContent instanceof Element &&
      (overlayContent === el || overlayContent.contains(el))
    ) {
      return true;
    }
    const itemsEl: unknown = select.itemsViewChild?.nativeElement;
    if (itemsEl instanceof Element) {
      if (itemsEl === el || itemsEl.contains(el)) {
        return true;
      }
      const overlayPanel = itemsEl.closest('.p-select-overlay, .p-overlay');
      if (overlayPanel && (overlayPanel === el || overlayPanel.contains(el))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Checks whether a DOM element is inside this instance's Sort trigger button, Sort Popover container, or owned nested Select overlays.
   *
   * @param el - The DOM element to inspect.
   * @returns {boolean} True if the element belongs to this instance's Sort Popover interaction scope.
   */
  private isElementInsideSortPopoverOrTrigger(el: Element): boolean {
    const triggerBtn = this.getSortTriggerButton();
    if (triggerBtn && triggerBtn.contains(el)) {
      return true;
    }
    const triggerHost = this.sortButtonRef?.nativeElement;
    if (triggerHost && triggerHost.contains(el)) {
      return true;
    }
    const popoverHost: unknown = this.sortPopover?.el?.nativeElement;
    if (popoverHost instanceof Element && popoverHost.contains(el)) {
      return true;
    }
    const popoverContainer = this.sortPopover?.container;
    if (popoverContainer && popoverContainer.contains(el)) {
      return true;
    }
    if (this.isElementInsideOwnedSelect(el, this.sortFieldSelect)) {
      return true;
    }
    if (this.isElementInsideOwnedSelect(el, this.sortDirectionSelect)) {
      return true;
    }
    return false;
  }

  /**
   * Emits the current draft values and validity via the valuesChange output.
   */
  private emitValuesChange(): void {
    const values = cloneFilterValues(this.getPublicValues());
    const valid = this.isFormPracticallyValid();
    const dirty = this.form.dirty || this.sortDirty();
    const sort = cloneFilterSort(this.draftSort());

    this.valuesChange.emit({
      values,
      valid,
      dirty,
      sort,
    });
  }

  /**
   * Generates validators for a specific field based on its configuration.
   *
   * @param field - The filter field configuration.
   * @returns An array of validator functions.
   */
  private createValidatorsForField(field: FilterField): ValidatorFn[] {
    const validators: ValidatorFn[] = [];

    // Required validator tailored to field type (0 and false are valid!)
    if (field.required) {
      validators.push(this.createRequiredValidator(field));
    }

    switch (field.type) {
      case 'text':
        validators.push(this.createTextBoundsValidator(field));
        break;
      case 'number':
        validators.push(this.createNumberBoundsValidator(field));
        break;
      case 'date':
        validators.push(this.createDateBoundsValidator(field));
        break;
      case 'date-range':
        validators.push(this.createDateRangeValidator(field));
        break;
    }

    return validators;
  }

  /**
   * Creates a required validator adhering to proper empty/present semantics.
   *
   * @param field - The field definition.
   * @returns A ValidatorFn checking presence.
   */
  private createRequiredValidator(field: FilterField): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const val = control.value;
      if (val === null || val === undefined) {
        return { required: true };
      }

      if (field.type === 'text') {
        if (typeof val !== 'string' || val.trim().length === 0) {
          return { required: true };
        }
      } else if (field.type === 'number') {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          return { required: true };
        }
      } else if (field.type === 'select') {
        if (val === '') {
          return { required: true };
        }
      } else if (field.type === 'multi-select') {
        if (!Array.isArray(val) || val.length === 0) {
          return { required: true };
        }
      } else if (field.type === 'date') {
        if (!(val instanceof Date) || isNaN(val.getTime())) {
          return { required: true };
        }
      } else if (field.type === 'date-range') {
        if (!Array.isArray(val) || val.length !== 2) {
          return { required: true };
        }
        const hasStart = val[0] instanceof Date;
        const hasEnd = val[1] instanceof Date;
        if (field.allowPartial) {
          if (!hasStart && !hasEnd) {
            return { required: true };
          }
        } else {
          if (!hasStart || !hasEnd) {
            return { required: true };
          }
        }
      } else if (field.type === 'boolean') {
        if (typeof val !== 'boolean') {
          return { required: true };
        }
      }

      return null;
    };
  }

  /**
   * Creates bounds validators for text fields (minLength, maxLength).
   *
   * @param field - Text field configuration.
   * @returns A ValidatorFn.
   */
  private createTextBoundsValidator(field: FilterTextField): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const val = control.value;
      if (typeof val !== 'string' || val.length === 0) {
        return null;
      }
      if (field.minLength !== undefined && val.length < field.minLength) {
        return { minLength: { requiredLength: field.minLength, actualLength: val.length } };
      }
      if (field.maxLength !== undefined && val.length > field.maxLength) {
        return { maxLength: { requiredLength: field.maxLength, actualLength: val.length } };
      }
      return null;
    };
  }

  /**
   * Creates bounds validators for number fields (min, max, integerOnly).
   *
   * @param field - Number field configuration.
   * @returns A ValidatorFn.
   */
  private createNumberBoundsValidator(field: FilterNumberField): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const val = control.value;
      if (val === null || val === undefined || typeof val !== 'number' || !Number.isFinite(val)) {
        return null;
      }
      if (field.min !== undefined && val < field.min) {
        return { min: { min: field.min, actual: val } };
      }
      if (field.max !== undefined && val > field.max) {
        return { max: { max: field.max, actual: val } };
      }
      if (field.integerOnly && !Number.isInteger(val)) {
        return { integerOnly: true };
      }
      return null;
    };
  }

  /**
   * Creates bounds validators for single date fields (minDate, maxDate).
   *
   * @param field - Date field configuration.
   * @returns A ValidatorFn.
   */
  private createDateBoundsValidator(field: FilterDateField): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const val = control.value;
      if (field.invalidDateMessageKey && typeof val === 'string' && val.trim()) {
        return { invalidDate: true };
      }
      if (!(val instanceof Date) || isNaN(val.getTime())) {
        return null;
      }
      const formatted = formatLocalDate(val);
      if (!formatted) {
        return null;
      }
      if (field.minDate !== undefined && formatted < field.minDate) {
        return { minDate: { min: field.minDate, actual: formatted } };
      }
      if (field.maxDate !== undefined && formatted > field.maxDate) {
        return { maxDate: { max: field.maxDate, actual: formatted } };
      }
      return null;
    };
  }

  /**
   * Creates validation logic for date range fields (partial range check, order check, bounds).
   *
   * @param field - Date range field configuration.
   * @returns A ValidatorFn.
   */
  private createDateRangeValidator(field: FilterDateRangeField): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const val = control.value;
      if (!Array.isArray(val) || val.length !== 2) {
        return null;
      }

      const d1 = val[0] instanceof Date && !isNaN(val[0].getTime()) ? val[0] : null;
      const d2 = val[1] instanceof Date && !isNaN(val[1].getTime()) ? val[1] : null;

      // Both null is valid unless field is required (handled by required validator)
      if (d1 === null && d2 === null) {
        return null;
      }

      // Check partial date range
      if (!field.allowPartial && (d1 === null || d2 === null)) {
        return { partialDateRange: true };
      }

      const str1 = d1 ? formatLocalDate(d1) : null;
      const str2 = d2 ? formatLocalDate(d2) : null;

      // Check date order
      if (str1 && str2 && str1 > str2) {
        return { dateRangeOrder: true };
      }

      // Check minDate bound on both start and end
      if (field.minDate !== undefined) {
        if (str1 && str1 < field.minDate) {
          return { minDate: { min: field.minDate, actual: str1 } };
        }
        if (str2 && str2 < field.minDate) {
          return { minDate: { min: field.minDate, actual: str2 } };
        }
      }

      // Check maxDate bound on both start and end
      if (field.maxDate !== undefined) {
        if (str1 && str1 > field.maxDate) {
          return { maxDate: { max: field.maxDate, actual: str1 } };
        }
        if (str2 && str2 > field.maxDate) {
          return { maxDate: { max: field.maxDate, actual: str2 } };
        }
      }

      return null;
    };
  }

  // --- Template Helper Methods ---

  /**
   * Returns a unique HTML element ID for the field control.
   *
   * @param field - The field definition.
   * @returns A string ID unique to this instance and field.
   */
  getFieldId(field: FilterField): string {
    return field.inputId ?? `filter-${this.instanceId}-${field.key}`;
  }

  /**
   * Returns a unique HTML element ID for the field label.
   *
   * @param field - The field definition.
   * @returns A string ID unique to this instance and field label.
   */
  getFieldLabelId(field: FilterField): string {
    return `${this.getFieldId(field)}-label`;
  }

  /**
   * Returns a unique HTML element ID for the sort field control in Popover.
   *
   * @returns A string ID.
   */
  getSortFieldId(): string {
    return `filter-${this.instanceId}-sort-field`;
  }

  /**
   * Returns a unique HTML element ID for the sort field label in Popover.
   *
   * @returns A string ID.
   */
  getSortFieldLabelId(): string {
    return `filter-${this.instanceId}-sort-field-label`;
  }

  /**
   * Returns a unique HTML element ID for the sort direction control in Popover.
   *
   * @returns A string ID.
   */
  getSortDirectionId(): string {
    return `filter-${this.instanceId}-sort-direction`;
  }

  /**
   * Returns a unique HTML element ID for the sort direction label in Popover.
   *
   * @returns A string ID.
   */
  getSortDirectionLabelId(): string {
    return `filter-${this.instanceId}-sort-direction-label`;
  }

  /**
   * Returns a unique HTML element ID for the sort Popover container.
   *
   * @returns A string ID.
   */
  getSortPopoverId(): string {
    return `filter-${this.instanceId}-sort-popover`;
  }

  /**
   * Returns the error container ID for a field.
   *
   * @param field - The field definition.
   * @returns A string error ID.
   */
  getErrorId(field: FilterField): string {
    return `filter-${this.instanceId}-${field.key}-error`;
  }

  /**
   * Checks whether a field control is currently invalid and has been touched or modified.
   *
   * @param field - The field definition.
   * @returns True if error messages should be displayed.
   */
  isFieldInvalid(field: FilterField): boolean {
    const control = this.form.get(field.key);
    return control !== null && control.invalid && (control.touched || control.dirty);
  }

  /**
   * PrimeNG PassThrough configuration for InputNumber to bind ARIA attributes to the native input.
   *
   * @param field - The number field configuration.
   * @returns PassThrough options object.
   */
  getInputNumberPt(field: FilterField) {
    const isInvalid = this.isFieldInvalid(field);
    return {
      pcInputText: {
        root: {
          'aria-invalid': isInvalid ? 'true' : 'false',
          'aria-describedby': isInvalid ? this.getErrorId(field) : null,
        },
      },
    };
  }

  /**
   * Validates the exact localized text before it can become a DateOnly request.
   * @param field - The date field receiving the text.
   * @param event - The picker input event.
   */
  updateDateInput(field: FilterDateField, event: Event): void {
    if (!field.invalidDateMessageKey || !(event.target instanceof HTMLInputElement)) return;
    const control = this.form.get(field.key);
    if (!control) return;
    const text = event.target.value.trim();
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    const parsed = match ? parseLocalDate(`${match[3]}-${match[2]}-${match[1]}`) : null;
    const nextValue = parsed ?? (text || null);
    const currentValue = control.value;
    if (
      currentValue === nextValue ||
      (currentValue instanceof Date && parsed?.getTime() === currentValue.getTime())
    )
      return;
    control.markAsDirty();
    control.setValue(nextValue, { emitModelToViewChange: typeof nextValue !== 'string' });
  }

  /**
   * PrimeNG PassThrough configuration for DatePicker to bind ARIA attributes to the native input.
   *
   * @param field - The date field configuration.
   * @returns PassThrough options object.
   */
  getDatePickerPt(field: FilterDateField | FilterDateRangeField) {
    const externalErrorId = field.type === 'date' ? field.externalErrorId : undefined;
    const errorIds = [this.isFieldInvalid(field) ? this.getErrorId(field) : null, externalErrorId]
      .filter(Boolean)
      .join(' ');
    return {
      pcInputText: {
        root: {
          'aria-invalid': errorIds
            ? 'true'
            : field.type === 'date' && field.invalidDateMessageKey
              ? null
              : 'false',
          'aria-describedby': errorIds || null,
        },
      },
    };
  }

  /**
   * PrimeNG PassThrough configuration for Select to bind ARIA attributes to the native combobox element.
   *
   * @param field - The select or boolean field configuration.
   * @returns PassThrough options object.
   */
  getSelectPt(field: FilterField) {
    const isInvalid = this.isFieldInvalid(field);
    return {
      root: {
        'aria-invalid': isInvalid ? 'true' : 'false',
        'aria-describedby': isInvalid ? this.getErrorId(field) : null,
      },
      label: {
        'aria-invalid': isInvalid ? 'true' : 'false',
        'aria-describedby': isInvalid ? this.getErrorId(field) : null,
      },
    };
  }

  /**
   * PrimeNG PassThrough configuration for MultiSelect to bind ARIA attributes to the native combobox element.
   *
   * @param field - The multi-select field configuration.
   * @returns PassThrough options object.
   */
  getMultiSelectPt(field: FilterField) {
    const isInvalid = this.isFieldInvalid(field);
    return {
      root: {
        'aria-invalid': isInvalid ? 'true' : 'false',
        'aria-describedby': isInvalid ? this.getErrorId(field) : null,
      },
      hiddenInput: {
        'aria-invalid': isInvalid ? 'true' : 'false',
        'aria-describedby': isInvalid ? this.getErrorId(field) : null,
      },
      label: {
        'aria-invalid': isInvalid ? 'true' : 'false',
        'aria-describedby': isInvalid ? this.getErrorId(field) : null,
      },
    };
  }

  /**
   * PrimeNG PassThrough configuration for Sort button to attach ARIA dialog attributes to the native button.
   *
   * @param isExpanded - Whether the popover overlay is currently visible.
   * @returns PassThrough options object.
   */
  getSortButtonPt(isExpanded: boolean) {
    return {
      root: {
        'aria-haspopup': 'dialog',
        'aria-expanded': isExpanded ? 'true' : 'false',
        'aria-controls': this.getSortPopoverId(),
      },
    };
  }

  /**
   * Prepares Select/MultiSelect options, translating only keyed labels.
   *
   * @param options - The field's options.
   * @returns {DisplayOption<T>[]} Options with literal or translated display labels.
   */
  getTranslatedOptions<T extends string | number>(
    options: readonly (FilterOption<T> | FilterLiteralOption<T>)[],
  ): DisplayOption<T>[] {
    return options.map((opt) => ({
      label: 'label' in opt ? opt.label : this.translate.instant(opt.labelKey),
      value: opt.value,
      disabled: opt.disabled,
    }));
  }

  /**
   * Prepares options for a Select field with a leading "All" option (value: null).
   *
   * @param field - The select field.
   * @returns Options array including the All option.
   */
  getSelectOptionsWithAll(field: FilterSelectField): DisplayOption<string | number | null>[] {
    const allLabel = this.translate.instant(field.allLabelKey ?? 'All');
    const translated = this.getTranslatedOptions(field.options);
    return [{ label: allLabel, value: null }, ...translated];
  }

  /**
   * Prepares tri-state options for a boolean field (All = null, Yes = true, No = false).
   *
   * @param field - The boolean field configuration.
   * @returns Three display options.
   */
  getBooleanOptions(field: FilterBooleanField): DisplayOption<boolean | null>[] {
    const allLabel = field.allLabelKey
      ? this.translate.instant(field.allLabelKey)
      : this.translate.instant('All');
    const trueLabel = field.trueLabelKey
      ? this.translate.instant(field.trueLabelKey)
      : this.translate.instant('Yes');
    const falseLabel = field.falseLabelKey
      ? this.translate.instant(field.falseLabelKey)
      : this.translate.instant('No');

    return [
      { label: allLabel, value: null },
      { label: trueLabel, value: true },
      { label: falseLabel, value: false },
    ];
  }

  /**
   * Prepares the sortable column options for the Sort Popover with translated labels.
   *
   * @returns Array of options with field keys as values.
   */
  getSortFieldOptions(): DisplayOption<string>[] {
    return this.sortableFields().map((f) => ({
      label: this.translate.instant(f.labelKey),
      value: f.key,
    }));
  }

  /**
   * Prepares direction options for the Sort Popover (ASC and DESC).
   *
   * @returns Array of sort direction options.
   */
  getSortDirectionOptions(): DisplayOption<SortDirection>[] {
    return [
      { label: this.translate.instant('Ascending (A-Z, Oldest)'), value: 'ASC' },
      { label: this.translate.instant('Descending (Z-A, Newest)'), value: 'DESC' },
    ];
  }

  /**
   * Parses minDate string into a Date instance for DatePicker.
   *
   * @param field - Date or date range field.
   * @returns A Date object or undefined.
   */
  getMinDate(field: FilterDateField | FilterDateRangeField): Date | undefined {
    if (field.minDate) {
      const parsed = parseLocalDate(field.minDate);
      return parsed !== null ? parsed : undefined;
    }
    return undefined;
  }

  /**
   * Parses maxDate string into a Date instance for DatePicker.
   *
   * @param field - Date or date range field.
   * @returns A Date object or undefined.
   */
  getMaxDate(field: FilterDateField | FilterDateRangeField): Date | undefined {
    if (field.maxDate) {
      const parsed = parseLocalDate(field.maxDate);
      return parsed !== null ? parsed : undefined;
    }
    return undefined;
  }
}
