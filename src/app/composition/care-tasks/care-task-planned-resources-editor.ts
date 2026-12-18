import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormArray, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { CARE_TASK_LIMITS } from '@core/care-tasks/constants/care-task.constants';
import { PlannedResourceRowErrors } from '@core/care-tasks/models/care-task.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import {
  createPlannedResourceFormGroup,
  isPlannedQuantityOverAvailable,
  PlannedResourceFormGroup,
  resolveEffectiveAvailableQuantity,
} from '@core/care-tasks/utils/care-task.util';

/**
 * Reusable planned inventory resource editor bound to a `FormArray<PlannedResourceFormGroup>`.
 * Supports adding/removing rows, cross-row duplicate item validation, 4-decimal positive quantities,
 * retired item fallbacks, and per-row server validation error attribution via stable client row UIDs.
 */
@Component({
  selector: 'app-care-task-planned-resources-editor',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    DecimalPipe,
    ButtonModule,
    SelectModule,
    InputNumberModule,
    MessageModule,
    TagModule,
    AppFormLabelComponent,
  ],
  templateUrl: './care-task-planned-resources-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskPlannedResourcesEditor {
  private readonly fb = inject(NonNullableFormBuilder);
  private nextUidCounter = 0;

  /** Parent-owned reactive FormArray holding planned resource rows. */
  readonly resourcesArray = input.required<FormArray<PlannedResourceFormGroup>>();
  /** Active (plus merged retired) orchard inventory item options and loading state. */
  readonly inventoryLookup = input.required<LookupCollectionState<InventoryItemLookupOption>>();
  /** Server validation error map keyed by stable row `uid`. */
  readonly serverErrors = input<PlannedResourceRowErrors>({});
  /** True after user attempted form submission so untouched controls surface validation messages. */
  readonly submitted = input<boolean>(false);
  /** Enables the create form's validation styling and feedback on edited rows. */
  readonly highlightFieldErrors = input(false);
  /** Disables adding, removing, and editing resource rows while saving or locked. */
  readonly disabled = input<boolean>(false);
  /** Quantity this task already reserves per inventory item; added back to the available quantity when editing. */
  readonly reservedQuantityByItem = input<ReadonlyMap<string, number>>(new Map<string, number>());

  /** Emits when the user clicks retry after inventory item lookup failed. */
  readonly retryInventory = output<void>();
  /** Emits whenever the user adds, removes, or edits a planned resource row. */
  readonly changed = output<void>();

  /** Maximum decimal precision forwarded to PrimeNG InputNumber. */
  readonly maxQuantityDecimals = CARE_TASK_LIMITS.quantityDecimals;
  /** Translation key for the available quantity hint under a row's quantity. */
  protected readonly availableLabelKey = 'Available: {{value}} {{unit}}';
  /** Translation key for the non-blocking warning when the planned quantity exceeds availability. */
  protected readonly overAvailableWarningKey =
    'Planned quantity exceeds available stock ({{value}} {{unit}}). You can still save; the missing quantity will be recorded as a shortage.';

  private readonly rowsRevision = signal(0);

  /**
   * Mutable shallow copy of inventory options for PrimeNG Select mutation safety.
   */
  readonly mutableInventoryOptions = computed<InventoryItemLookupOption[]>(() => [
    ...this.inventoryLookup().options,
  ]);

  /**
   * Lookup map from inventory item UUID to option metadata for O(1) stock unit resolution.
   */
  private readonly inventoryOptionMap = computed<ReadonlyMap<string, InventoryItemLookupOption>>(
    () => {
      const map = new Map<string, InventoryItemLookupOption>();
      for (const option of this.inventoryLookup().options) {
        map.set(option.id, option);
      }
      return map;
    },
  );

  /**
   * Reactive snapshot of `resourcesArray.controls` re-evaluated whenever rows or control states change.
   */
  readonly rows = computed<readonly PlannedResourceFormGroup[]>(() => {
    this.rowsRevision();
    return [...this.resourcesArray().controls];
  });

  constructor() {
    effect((onCleanup) => {
      const arr = this.resourcesArray();
      const isDisabled = this.disabled();

      untracked(() => {
        if (isDisabled && arr.enabled) {
          arr.disable({ emitEvent: false });
        } else if (!isDisabled && arr.disabled) {
          arr.enable({ emitEvent: false });
        }
        this.rowsRevision.update((v) => v + 1);
      });

      const valueSub = arr.valueChanges.subscribe(() => {
        this.revalidateSiblingInventoryItems(arr);
      });
      const statusSub = arr.statusChanges.subscribe(() => {
        this.rowsRevision.update((v) => v + 1);
      });

      onCleanup(() => {
        valueSub.unsubscribe();
        statusSub.unsubscribe();
      });
    });
  }

  /**
   * Appends a new planned resource row with a stable client UID and sibling uniqueness validator.
   *
   * @returns {void}
   */
  addResourceRow(): void {
    if (this.disabled()) {
      return;
    }
    const arr = this.resourcesArray();
    const uid = `resource-${++this.nextUidCounter}-${Date.now()}`;
    const group = createPlannedResourceFormGroup(this.fb, uid, () =>
      arr.controls.map((ctrl) => ctrl.controls.inventoryItemId.value),
    );
    arr.push(group);
    arr.markAsDirty();
    this.revalidateSiblingInventoryItems(arr);
    this.changed.emit();
  }

  /**
   * Removes the planned resource row at `index` and revalidates remaining rows for duplicate items.
   *
   * @param index - Zero-based row index inside `resourcesArray`.
   * @returns {void}
   */
  removeResourceRow(index: number): void {
    if (this.disabled()) {
      return;
    }
    const arr = this.resourcesArray();
    if (index < 0 || index >= arr.length) {
      return;
    }
    arr.removeAt(index);
    arr.markAsDirty();
    arr.updateValueAndValidity({ emitEvent: false });
    this.revalidateSiblingInventoryItems(arr);
    this.changed.emit();
  }

  /**
   * Revalidates duplicate item rules across all rows and notifies parent when selection changes.
   *
   * @returns {void}
   */
  onRowInventoryItemChange(): void {
    this.revalidateSiblingInventoryItems(this.resourcesArray());
    this.changed.emit();
  }

  /** Rechecks the touched Select when it loses focus without a value change. */
  protected onRowInventoryItemBlur(): void {
    if (this.highlightFieldErrors()) {
      this.rowsRevision.update((revision) => revision + 1);
    }
  }

  /**
   * Refreshes row error view state and notifies parent when a row quantity changes.
   *
   * @returns {void}
   */
  onRowQuantityChange(): void {
    this.rowsRevision.update((v) => v + 1);
    this.changed.emit();
  }

  /** Refreshes touched feedback in the create form while keeping any unedited server error. */
  protected onRowQuantityBlur(): void {
    if (this.highlightFieldErrors()) {
      this.rowsRevision.update((revision) => revision + 1);
    } else {
      this.onRowQuantityChange();
    }
  }

  /**
   * Requests the parent container to retry loading orchard inventory items.
   *
   * @returns {void}
   */
  onRetryInventory(): void {
    this.retryInventory.emit();
  }

  /**
   * Resolves the stock unit name for the selected inventory item in a row, if known.
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {string} Stock unit display label or empty string.
   */
  selectedUnit(row: PlannedResourceFormGroup): string {
    this.rowsRevision();
    const itemId = row.controls.inventoryItemId.value;
    if (!itemId) {
      return '';
    }
    return this.inventoryOptionMap().get(itemId)?.stockUnitName ?? '';
  }

  /**
   * Resolves the available quantity to show for a row: inventory availability plus this task's own reservation.
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {number | null} Effective available quantity, or null when no item is selected or availability is unknown.
   */
  availableQuantity(row: PlannedResourceFormGroup): number | null {
    this.rowsRevision();
    const itemId = row.controls.inventoryItemId.value;
    if (!itemId) {
      return null;
    }
    return resolveEffectiveAvailableQuantity(
      this.inventoryOptionMap().get(itemId),
      this.reservedQuantityByItem().get(itemId) ?? 0,
    );
  }

  /**
   * Tells whether a row's planned quantity exceeds its effective available quantity (warning only, never blocks saving).
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {boolean} True when the planned quantity is greater than the effective available quantity.
   */
  isOverAvailable(row: PlannedResourceFormGroup): boolean {
    return isPlannedQuantityOverAvailable(
      row.controls.plannedQuantity.value,
      this.availableQuantity(row),
    );
  }

  /**
   * Resolves the localized client or server validation error key for `inventoryItemId` on a row.
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getItemErrorKey(row: PlannedResourceFormGroup): string | null {
    this.rowsRevision();
    const ctrl = row.controls.inventoryItemId;
    if (
      (ctrl.touched || this.submitted() || (this.highlightFieldErrors() && ctrl.dirty)) &&
      ctrl.errors
    ) {
      if (ctrl.errors['required']) {
        return 'Please select an inventory item.';
      }
      if (ctrl.errors['duplicateInventoryItem']) {
        return 'Each planned resource can only be listed once.';
      }
    }
    return this.serverErrors()[row.controls.uid.value]?.['inventoryItemId'] ?? null;
  }

  /**
   * Resolves the localized client or server validation error key for `plannedQuantity` on a row.
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getQuantityErrorKey(row: PlannedResourceFormGroup): string | null {
    this.rowsRevision();
    const ctrl = row.controls.plannedQuantity;
    if (
      (ctrl.touched || this.submitted() || (this.highlightFieldErrors() && ctrl.dirty)) &&
      ctrl.errors
    ) {
      if (ctrl.errors['required']) {
        return 'Please enter a planned quantity.';
      }
      if (ctrl.errors['invalidQuantity']) {
        return 'Planned quantity must be greater than 0 and have at most 4 decimal places.';
      }
    }
    return this.serverErrors()[row.controls.uid.value]?.['plannedQuantity'] ?? null;
  }

  /**
   * Resolves a row-level server validation message not bound to a single control (`_row`).
   *
   * @param row - Target planned resource row FormGroup.
   * @returns {string | null} Localized translation key or null when absent.
   */
  getRowGeneralErrorKey(row: PlannedResourceFormGroup): string | null {
    this.rowsRevision();
    return this.serverErrors()[row.controls.uid.value]?.['_row'] ?? null;
  }

  /**
   * Recomputes duplicate item validity on every row's `inventoryItemId` control without re-emitting events.
   *
   * @param arr - Parent FormArray holding planned resource rows.
   * @returns {void}
   */
  private revalidateSiblingInventoryItems(arr: FormArray<PlannedResourceFormGroup>): void {
    for (const ctrl of arr.controls) {
      ctrl.controls.inventoryItemId.updateValueAndValidity({ onlySelf: true, emitEvent: false });
    }
    this.rowsRevision.update((v) => v + 1);
  }
}
