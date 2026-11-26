import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';
import { CareActionRecurrence } from '@api/models/care-action-recurrence';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { Button } from 'primeng/button';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import {
  CARE_ACTION_RECURRENCE_OPTIONS,
  VARIETY_LIFECYCLE_LIMITS,
} from '../constants/variety-lifecycle.constants';
import { InventoryItemLookupOption, NodeErrorMap } from '../models/variety-lifecycle.model';
import {
  CareActionFormGroup,
  createCareActionFormGroup,
  createGrowthStageFormGroup,
  createSeasonalStageFormGroup,
  GrowthStageFormGroup,
  SeasonalStageFormGroup,
  syncCareActionRecurrenceControls,
} from '../utils/variety-lifecycle.util';

/**
 * Interactive 3-level hierarchy editor (Growth Stage -> Seasonal Stage -> Care Action)
 * supporting non-contiguous positive stage orders, parent-scoped order uniqueness,
 * conditional Recurring/OneTime controls, and per-node UID error attribution.
 */
@Component({
  selector: 'app-variety-lifecycle-tree-editor',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    InputText,
    InputNumber,
    Textarea,
    Select,
    SelectButton,
    Tag,
    Message,
    Tooltip,
    AppFormLabelComponent,
  ],
  templateUrl: './variety-lifecycle-tree-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VarietyLifecycleTreeEditor {
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parent reactive array of growth stage form groups. */
  readonly stagesArray = input.required<FormArray<GrowthStageFormGroup>>();
  /** Inventory item lookup options (active orchard items plus retired fallbacks if editing). */
  readonly inventoryOptions = input<readonly InventoryItemLookupOption[]>([]);
  /** Whether orchard inventory items are currently loading. */
  readonly inventoryLoading = input<boolean>(false);
  /** Whether loading orchard inventory items failed. */
  readonly inventoryFailed = input<boolean>(false);
  /** Whether inventory items exceeded the single-page lookup limit. */
  readonly inventoryTruncated = input<boolean>(false);
  /** Server-side validation errors keyed by stable node UID and field name. */
  readonly nodeErrors = input<NodeErrorMap>({});
  /** Whether the parent form has been submitted, revealing untouched control errors. */
  readonly submitted = input<boolean>(false);
  /** Disables all structural and field interactions while saving or locked. */
  readonly disabled = input<boolean>(false);
  /** Factory generating unique stable client node UIDs. */
  readonly createUid = input.required<() => string>();

  /** Emits when the user retries loading orchard inventory items. */
  readonly retryInventory = output<void>();
  /** Emits whenever rows are added, removed, or recurrence transitions modify the tree. */
  readonly treeMutated = output<void>();
  /** Emits when a node field is edited so stale server errors for that field clear. */
  readonly nodeFieldEdited = output<{ uid: string; field: string }>();

  protected readonly limits = VARIETY_LIFECYCLE_LIMITS;
  protected readonly recurrenceOptions = CARE_ACTION_RECURRENCE_OPTIONS.map((option) => ({
    ...option,
  }));
  private readonly treeRevision = signal(0);

  /** Mutable inventory options list compatible with PrimeNG Select `[options]` input typing. */
  protected readonly selectInventoryOptions = computed<InventoryItemLookupOption[]>(() => [
    ...this.inventoryOptions(),
  ]);

  /** Live snapshot of growth stage groups for Angular `@for` rendering in zoneless mode. */
  protected readonly growthStages = computed<readonly GrowthStageFormGroup[]>(() => {
    this.treeRevision();
    return [...this.stagesArray().controls];
  });

  /**
   * Returns a reactive snapshot of seasonal stage groups for a growth stage under zoneless tracking.
   *
   * @param stageGroup - Parent growth stage form group.
   * @returns {readonly SeasonalStageFormGroup[]} Current seasonal stage controls snapshot.
   */
  protected seasonalStagesOf(stageGroup: GrowthStageFormGroup): readonly SeasonalStageFormGroup[] {
    this.treeRevision();
    return [...stageGroup.controls.seasonalStages.controls];
  }

  /**
   * Returns a reactive snapshot of care action groups for a seasonal stage under zoneless tracking.
   *
   * @param seasonalGroup - Parent seasonal stage form group.
   * @returns {readonly CareActionFormGroup[]} Current care action controls snapshot.
   */
  protected careActionsOf(seasonalGroup: SeasonalStageFormGroup): readonly CareActionFormGroup[] {
    this.treeRevision();
    return [...seasonalGroup.controls.careActions.controls];
  }

  /**
   * Computes the next suggested positive integer order exceeding existing orders in an array.
   *
   * @param orders - Current sibling stage order values.
   * @returns {number} Next positive integer starting at 1.
   */
  private nextSuggestedOrder(orders: readonly (number | null)[]): number {
    let maxOrder = 0;
    for (const order of orders) {
      if (typeof order === 'number' && Number.isInteger(order) && order > maxOrder) {
        maxOrder = order;
      }
    }
    return maxOrder < VARIETY_LIFECYCLE_LIMITS.int32Max ? maxOrder + 1 : 1;
  }

  /**
   * Re-runs validation on all `stageOrder` controls in the top-level growth stage array
   * so duplicate-order diagnostics immediately update across affected siblings.
   *
   * @returns {void}
   */
  protected revalidateGrowthOrders(): void {
    for (const ctrl of this.stagesArray().controls) {
      ctrl.controls.stageOrder.updateValueAndValidity({ onlySelf: true, emitEvent: false });
    }
  }

  /**
   * Re-runs validation on all `stageOrder` controls within one growth stage's seasonal stages.
   *
   * @param stageGroup - Parent growth stage form group.
   * @returns {void}
   */
  protected revalidateSeasonalOrders(stageGroup: GrowthStageFormGroup): void {
    for (const ctrl of stageGroup.controls.seasonalStages.controls) {
      ctrl.controls.stageOrder.updateValueAndValidity({ onlySelf: true, emitEvent: false });
    }
  }

  /**
   * Appends a new growth stage containing one empty seasonal stage starter row.
   *
   * @returns {void}
   */
  protected addGrowthStage(): void {
    if (this.disabled()) {
      return;
    }
    const array = this.stagesArray();
    const createUidFn = this.createUid();
    /**
     * Collects top-level growth stage orders in this lifecycle array for sibling uniqueness checks.
     *
     * @returns {readonly (number | null)[]} Sibling growth stage order list.
     */
    const getSiblingOrders = (): readonly (number | null)[] =>
      array.controls.map((c) => c.controls.stageOrder.value);

    const nextOrder = this.nextSuggestedOrder(getSiblingOrders());
    const group = createGrowthStageFormGroup(
      this.fb,
      createUidFn(),
      getSiblingOrders,
      createUidFn,
      {
        stageOrder: nextOrder,
        seasonalStages: [
          {
            uid: createUidFn(),
            stageOrder: 1,
            stageName: '',
            careActions: [],
          },
        ],
      },
    );
    array.push(group);
    array.markAsDirty();
    this.revalidateGrowthOrders();
    this.treeRevision.update((v) => v + 1);
    this.treeMutated.emit();
  }

  /**
   * Removes the growth stage at the given index and revalidates remaining stage orders.
   *
   * @param index - Zero-based growth stage index.
   * @returns {void}
   */
  protected removeGrowthStage(index: number): void {
    if (this.disabled()) {
      return;
    }
    const array = this.stagesArray();
    if (index < 0 || index >= array.length) {
      return;
    }
    array.removeAt(index);
    array.markAsDirty();
    this.revalidateGrowthOrders();
    this.treeRevision.update((v) => v + 1);
    this.treeMutated.emit();
  }

  /**
   * Appends a new seasonal stage inside the specified growth stage.
   *
   * @param stageGroup - Parent growth stage form group.
   * @returns {void}
   */
  protected addSeasonalStage(stageGroup: GrowthStageFormGroup): void {
    if (this.disabled()) {
      return;
    }
    const seasonalArray = stageGroup.controls.seasonalStages;
    const createUidFn = this.createUid();
    /**
     * Collects seasonal stage orders within this growth stage for sibling uniqueness checks.
     *
     * @returns {readonly (number | null)[]} Sibling seasonal stage order list.
     */
    const getSiblingOrders = (): readonly (number | null)[] =>
      seasonalArray.controls.map((c) => c.controls.stageOrder.value);

    const nextOrder = this.nextSuggestedOrder(getSiblingOrders());
    seasonalArray.push(
      createSeasonalStageFormGroup(this.fb, createUidFn(), getSiblingOrders, createUidFn, {
        stageOrder: nextOrder,
        careActions: [],
      }),
    );
    seasonalArray.markAsDirty();
    this.revalidateSeasonalOrders(stageGroup);
    this.treeRevision.update((v) => v + 1);
    this.nodeFieldEdited.emit({ uid: stageGroup.controls.uid.value, field: 'seasonalStages' });
    this.treeMutated.emit();
  }

  /**
   * Removes a seasonal stage from its parent growth stage and revalidates sibling seasonal orders.
   *
   * @param stageGroup - Parent growth stage form group.
   * @param seasonalIndex - Zero-based index of the seasonal stage to remove.
   * @returns {void}
   */
  protected removeSeasonalStage(stageGroup: GrowthStageFormGroup, seasonalIndex: number): void {
    if (this.disabled()) {
      return;
    }
    const seasonalArray = stageGroup.controls.seasonalStages;
    if (seasonalIndex < 0 || seasonalIndex >= seasonalArray.length) {
      return;
    }
    seasonalArray.removeAt(seasonalIndex);
    seasonalArray.markAsDirty();
    this.revalidateSeasonalOrders(stageGroup);
    this.treeRevision.update((v) => v + 1);
    this.nodeFieldEdited.emit({ uid: stageGroup.controls.uid.value, field: 'seasonalStages' });
    this.treeMutated.emit();
  }

  /**
   * Appends a new care action row initialized to `'Recurring'` inside a seasonal stage.
   *
   * @param seasonalGroup - Parent seasonal stage form group.
   * @returns {void}
   */
  protected addCareAction(seasonalGroup: SeasonalStageFormGroup): void {
    if (this.disabled()) {
      return;
    }
    const actionsArray = seasonalGroup.controls.careActions;
    const createUidFn = this.createUid();
    actionsArray.push(
      createCareActionFormGroup(this.fb, createUidFn(), {
        recurrence: 'Recurring',
      }),
    );
    actionsArray.markAsDirty();
    this.treeRevision.update((v) => v + 1);
    this.nodeFieldEdited.emit({ uid: seasonalGroup.controls.uid.value, field: 'careActions' });
    this.treeMutated.emit();
  }

  /**
   * Removes a care action row from its parent seasonal stage.
   *
   * @param seasonalGroup - Parent seasonal stage form group.
   * @param actionIndex - Zero-based index of the care action to remove.
   * @returns {void}
   */
  protected removeCareAction(seasonalGroup: SeasonalStageFormGroup, actionIndex: number): void {
    if (this.disabled()) {
      return;
    }
    const actionsArray = seasonalGroup.controls.careActions;
    if (actionIndex < 0 || actionIndex >= actionsArray.length) {
      return;
    }
    actionsArray.removeAt(actionIndex);
    actionsArray.markAsDirty();
    this.treeRevision.update((v) => v + 1);
    this.treeMutated.emit();
  }

  /**
   * Synchronizes conditional validation and resets opposing inputs when care action recurrence switches.
   *
   * @param actionGroup - Care action form group whose recurrence changed.
   * @param rawValue - Candidate value emitted by `p-selectbutton`.
   * @returns {void}
   */
  protected onRecurrenceChange(actionGroup: CareActionFormGroup, rawValue: unknown): void {
    const recurrence: CareActionRecurrence = rawValue === 'OneTime' ? 'OneTime' : 'Recurring';
    syncCareActionRecurrenceControls(actionGroup, recurrence);
    actionGroup.controls.recurrence.markAsDirty();
    this.treeRevision.update((v) => v + 1);
    const uid = actionGroup.controls.uid.value;
    this.nodeFieldEdited.emit({ uid, field: 'recurrence' });
    this.nodeFieldEdited.emit({ uid, field: 'cycleIntervalDays' });
    this.nodeFieldEdited.emit({ uid, field: 'milestone' });
    this.treeMutated.emit();
  }

  /**
   * Handles live input on growth stage order, propagating numeric edits and revalidating sibling uniqueness.
   *
   * @param stageGroup - Edited growth stage form group.
   * @param rawValue - Live InputNumber value.
   * @returns {void}
   */
  protected onGrowthOrderInput(stageGroup: GrowthStageFormGroup, rawValue: unknown): void {
    const parsed = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null;
    if (stageGroup.controls.stageOrder.value !== parsed) {
      stageGroup.controls.stageOrder.setValue(parsed);
      stageGroup.controls.stageOrder.markAsDirty();
    }
    this.revalidateGrowthOrders();
    this.onFieldEdited(stageGroup.controls.uid.value, 'stageOrder');
  }

  /**
   * Handles live input on seasonal stage order, revalidating sibling uniqueness inside its growth stage.
   *
   * @param stageGroup - Parent growth stage form group.
   * @param seasonalGroup - Edited seasonal stage form group.
   * @param rawValue - Live InputNumber value.
   * @returns {void}
   */
  protected onSeasonalOrderInput(
    stageGroup: GrowthStageFormGroup,
    seasonalGroup: SeasonalStageFormGroup,
    rawValue: unknown,
  ): void {
    const parsed = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null;
    if (seasonalGroup.controls.stageOrder.value !== parsed) {
      seasonalGroup.controls.stageOrder.setValue(parsed);
      seasonalGroup.controls.stageOrder.markAsDirty();
    }
    this.revalidateSeasonalOrders(stageGroup);
    this.onFieldEdited(seasonalGroup.controls.uid.value, 'stageOrder');
  }

  /**
   * Notifies the parent form that a specific node field changed so stale server error entries clear.
   *
   * @param uid - Node UID.
   * @param field - Field identifier.
   * @returns {void}
   */
  protected onFieldEdited(uid: string, field: string): void {
    this.nodeFieldEdited.emit({ uid, field });
  }

  /**
   * Evaluates whether a node field should currently display validation or server error styling/message.
   *
   * @param control - Reactive control backing the field.
   * @param uid - Stable node UID.
   * @param field - Canonical field name.
   * @returns {boolean} True when either client validation (after touch/dirty/submit) or a server error applies.
   */
  protected hasNodeFieldError(control: FormControl<unknown>, uid: string, field: string): boolean {
    if (this.getServerFieldError(uid, field) !== null) {
      return true;
    }
    return control.invalid && (control.touched || control.dirty || this.submitted());
  }

  /**
   * Resolves the highest-priority localized error key for a node field.
   *
   * @param control - Reactive control backing the field.
   * @param uid - Stable node UID.
   * @param field - Canonical field name.
   * @param rules - Mapping of Angular error keys to localized translation keys.
   * @returns {string | null} Localized translation key when invalid/errored, else null.
   */
  protected resolveNodeFieldError(
    control: FormControl<unknown>,
    uid: string,
    field: string,
    rules: Readonly<Record<string, string>>,
  ): string | null {
    const server = this.getServerFieldError(uid, field);
    if (server !== null) {
      return server;
    }
    if (!control.invalid || (!control.touched && !control.dirty && !this.submitted())) {
      return null;
    }
    const errors = control.errors;
    if (!errors) {
      return null;
    }
    for (const [errKey, messageKey] of Object.entries(rules)) {
      if (Object.prototype.hasOwnProperty.call(errors, errKey)) {
        return messageKey;
      }
    }
    return 'Submitted data is invalid.';
  }

  /**
   * Retrieves a node-level server error string (outside individual controls, e.g. missing seasonal stages).
   *
   * @param uid - Stable node UID.
   * @param field - Field or container key.
   * @returns {string | null} Localized error key or null.
   */
  protected getServerFieldError(uid: string, field: string): string | null {
    const map = this.nodeErrors();
    if (!Object.prototype.hasOwnProperty.call(map, uid)) {
      return null;
    }
    const nodeMap = map[uid];
    if (!nodeMap || !Object.prototype.hasOwnProperty.call(nodeMap, field)) {
      return null;
    }
    return nodeMap[field] ?? null;
  }

  /**
   * Computes an `aria-describedby` attribute string linking an error element ID when visible.
   *
   * @param control - Control to inspect.
   * @param uid - Stable node UID.
   * @param field - Field name.
   * @param errorId - DOM ID of the matching `<p-message>` element.
   * @returns {string | null} `errorId` when error is shown, or null.
   */
  protected getDescribedBy(
    control: FormControl<unknown>,
    uid: string,
    field: string,
    errorId: string,
  ): string | null {
    return this.hasNodeFieldError(control, uid, field) ? errorId : null;
  }
}
