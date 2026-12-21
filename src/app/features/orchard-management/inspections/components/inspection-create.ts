import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { Select, SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import {
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_LIMITS,
  INSPECTION_OUTCOME_OPTIONS,
  INSPECTION_SCOPE_OPTIONS,
} from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  PlantingRowLookupOption,
  PlantLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { CareActionLookupOption } from '@app/features/orchard-management/models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import {
  dateNotInFutureVietnamValidator,
  isNonZeroUuid,
  maxVietnamTodayDate,
  optionalNonZeroUuidValidator,
  optionalTrimmedMaxLengthValidator,
  toCreateInspectionRequest,
} from '@app/features/orchard-management/utils/inspection-finding.util';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';

interface SelectButtonOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard field inspection creation form (`UC-063`).
 * Enforces Vietnam timezone (`UTC+7`) max date bounds, strict cascading `Zone | Row | Plant`
 * single-target submission, optional `plannedCareActionId` selection/manual UUID fallback,
 * and `HasUnsavedChanges` navigation protection.
 */
@Component({
  selector: 'app-inspection-create',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    SelectModule,
    SelectButtonModule,
    DatePickerModule,
    InputTextModule,
    TextareaModule,
    MessageModule,
    SkeletonModule,
    AppFormLabelComponent,
    ZoneMapPicker,
  ],
  templateUrl: './inspection-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class InspectionCreate implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private submission = 0;
  protected readonly submitToastPresented = signal(false);

  /** When true, hides standalone header/back-link and emits completion instead of navigating. */
  readonly embeddedModal = input(false);
  /** Optional planned care action UUID prefill when launched inside a modal. */
  readonly prefillCareActionId = input<string | null>(null);
  /** Emitted with the created inspection detail when running inside a modal dialog. */
  readonly completed = output<InspectionDetailDto>();
  /** Emitted when the user cancels inspection creation while inside a modal dialog. */
  readonly cancelled = output<void>();

  /** Feature service coordinating field inspection submission and orchard lookups. */
  readonly service = inject(InspectionService);
  /** Length and lookup limits. */
  readonly limits = INSPECTION_FINDING_LIMITS;
  /** Calendar min/max date picker bounds. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Maximum selectable inspection date based on today in Vietnam timezone (`UTC+7`). */
  readonly maxInspectionDate = computed(() => maxVietnamTodayDate());

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;
  private allowLeave = false;
  private rowLookupToken = 0;
  private plantLookupToken = 0;
  private initialCareActionPrefill: string | null = null;

  /** Tracks whether user modified any input field. */
  readonly dirty = signal(false);
  /** Tracks submit attempts so untouched required controls display validation errors. */
  readonly submitted = signal(false);
  /** Controls discard confirmation dialog visibility. */
  readonly discardVisible = signal(false);
  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Active target scope driving conditional selectors and payload sanitization. */
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly requiredRowSelect = viewChild<Select>('requiredRowSelect');
  private readonly plantRowSelect = viewChild<Select>('plantRowSelect');
  private readonly rowZoneSelect = viewChild<Select>('rowZoneSelect');
  private readonly plantZoneSelect = viewChild<Select>('plantZoneSelect');
  private readonly plantSelect = viewChild<Select>('plantSelect');

  readonly selectedScope = signal<InspectionScope>('Zone');
  readonly selectedZoneId = signal<string | null>(null);
  readonly rowOptions = signal<readonly PlantingRowLookupOption[]>([]);
  readonly rowsLoading = signal(false);
  readonly rowsErrorKey = signal<string | null>(null);
  readonly rowsTruncated = signal(false);

  readonly plantOptions = signal<readonly PlantLookupOption[]>([]);
  readonly plantsLoading = signal(false);
  readonly plantsErrorKey = signal<string | null>(null);
  readonly plantsTruncated = signal(false);
  readonly plantSearchTerm = signal('');

  /** Allows switching from care schedule select candidates to manual UUID input fallback. */
  readonly manualCareActionMode = signal(false);

  /** Structured server submission errors. */
  readonly submitErrorKey = signal<string | null>(null);
  readonly submitTraceId = signal<string | null>(null);
  readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly unmappedErrors = signal<readonly string[]>([]);

  readonly form = new FormGroup({
    inspectionDate: new FormControl<Date | null>(maxVietnamTodayDate(), [
      Validators.required,
      dateNotInFutureVietnamValidator,
    ]),
    scope: new FormControl<InspectionScope>('Zone', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    targetZoneId: new FormControl<string | null>(null, [Validators.required]),
    targetRowId: new FormControl<string | null>(null),
    targetPlantId: new FormControl<string | null>(null),
    plannedCareActionId: new FormControl<string | null>(null, [optionalNonZeroUuidValidator]),
    result: new FormControl<InspectionOutcome>('NoAbnormality', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [optionalTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.notesMaxLength)],
    }),
  });

  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);
  readonly mutableRowOptions = computed<PlantingRowLookupOption[]>(() => [...this.rowOptions()]);
  readonly mutablePlantOptions = computed<PlantLookupOption[]>(() => [...this.plantOptions()]);
  readonly careActionOptions = computed<CareActionLookupOption[]>(() => [
    ...this.service.careActions().options,
  ]);

  readonly scopeOptions = computed<SelectButtonOption<InspectionScope>[]>(() => {
    this.langTick();
    return INSPECTION_SCOPE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  readonly outcomeOptions = computed<SelectButtonOption<InspectionOutcome>[]>(() => {
    this.langTick();
    return INSPECTION_OUTCOME_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.resolveDiscard(false);
    });

    effect(() => {
      const careLookup = this.service.careActions();
      untracked(() => {
        if (careLookup.loaded && this.initialCareActionPrefill) {
          const prefill = this.initialCareActionPrefill;
          this.initialCareActionPrefill = null;
          const existsInSchedule = careLookup.options.some((opt) => opt.id === prefill);
          if (!existsInSchedule) {
            this.manualCareActionMode.set(true);
          }
          this.form.controls.plannedCareActionId.setValue(prefill);
        }
      });
    });

    effect(() => {
      const state = this.service.orchardState();
      const orchardId = this.service.orchardId();
      untracked(() => {
        if (state === 'ready' && orchardId) {
          void Promise.all([this.service.ensureZones(), this.service.ensureCareActions()]);
        }
      });
    });
  }

  ngOnInit(): void {
    const rawCareActionId = this.prefillCareActionId();
    if (isNonZeroUuid(rawCareActionId)) {
      const cleanId = rawCareActionId.trim();
      this.initialCareActionPrefill = cleanId;
      this.form.controls.plannedCareActionId.setValue(cleanId);
    }

    this.applyScopeValidators('Zone');
    void this.service.ensureOrchardReady();
  }

  /**
   * Indicates whether leaving the page should prompt for discard confirmation (`dirtyNavigationGuard`).
   *
   * @returns {boolean} True when user altered inputs or a submission is currently in flight.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed || this.allowLeave) {
      return false;
    }
    return this.dirty() || this.service.saving();
  }

  /**
   * Opens the discard confirmation modal dialog when navigating away with unsaved changes.
   *
   * @returns {Promise<boolean>} Resolves true to leave or false to stay.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.service.saving()) {
      return Promise.resolve(false);
    }
    if (!this.hasUnsavedChanges()) {
      return Promise.resolve(true);
    }
    if (this.discardResolve) {
      this.discardResolve(false);
      this.discardResolve = null;
    }
    this.discardVisible.set(true);
    return new Promise<boolean>((resolve) => {
      this.discardResolve = resolve;
    });
  }

  /**
   * Handles browser tab close / reload prompt while unsaved changes exist.
   *
   * @param event - Native `beforeunload` event.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Syncs discard confirmation dialog visibility updates (`Esc` or close icon) with guard resolution.
   *
   * @param visible - Next PrimeNG Dialog visibility state.
   * @returns {void}
   */
  onDiscardVisibleChange(visible: boolean): void {
    this.discardVisible.set(visible);
    if (!visible) {
      this.resolveDiscard(false);
    }
  }

  /**
   * Completes the pending discard guard promise and closes the modal.
   *
   * @param allow - True to discard changes and leave; false to stay on page.
   * @returns {void}
   */
  resolveDiscard(allow: boolean): void {
    const resolver = this.discardResolve;
    this.discardResolve = null;
    this.discardVisible.set(false);
    if (resolver) {
      resolver(allow);
    }
  }

  /**
   * Handles embedded modal Cancel clicks, prompting for unsaved edits before closing.
   *
   * @returns {Promise<void>} Completes once discard check settles.
   */
  async onCancelClick(): Promise<void> {
    if (await this.confirmDiscardChanges()) {
      this.allowLeave = true;
      this.cancelled.emit();
    }
  }

  /**
   * Switches target `scope` (`Zone | Row | Plant`), resets dependent child selections/caches cleanly,
   * and updates dynamic target validators.
   *
   * @param nextScope - Newly selected `InspectionScope`.
   * @returns {void}
   */
  onScopeChange(nextScope: InspectionScope): void {
    if (nextScope === this.selectedScope()) return;
    this.closeTargetOverlays(true, true);
    ++this.rowLookupToken;
    ++this.plantLookupToken;
    this.rowsLoading.set(false);
    this.plantsLoading.set(false);
    this.selectedScope.set(nextScope);
    if (this.form.controls.scope.value !== nextScope) {
      this.form.controls.scope.setValue(nextScope, { emitEvent: false });
    }
    this.selectedZoneId.set(null);
    this.rowOptions.set([]);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);
    this.plantOptions.set([]);
    this.plantsErrorKey.set(null);
    this.plantsTruncated.set(false);
    this.plantSearchTerm.set('');

    this.form.controls.targetZoneId.reset();
    this.form.controls.targetRowId.reset();
    this.form.controls.targetPlantId.reset();
    this.applyScopeValidators(nextScope);
    this.clearFieldServerErrors(['scope', 'targetZoneId', 'targetRowId', 'targetPlantId']);
    this.dirty.set(true);

    if (nextScope === 'Plant') {
      void this.loadActivePlants();
    }
  }

  /**
   * Updates `targetZoneId` when a zone is chosen or cleared from the visual map picker
   * and propagates cascading Row/Plant state updates.
   *
   * @param zoneId - Selected orchard zone UUID or null when cleared.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    this.form.controls.targetZoneId.setValue(zoneId);
    this.form.controls.targetZoneId.markAsDirty();
    this.form.controls.targetZoneId.markAsTouched();
    this.onZoneChange(zoneId);
  }

  /**
   * Handles cascading zone selection, resetting downstream row/plant controls and loading child rows/plants.
   *
   * @param zoneId - Selected orchard zone UUID or null when cleared.
   * @returns {void}
   */
  onZoneChange(zoneId: string | null): void {
    if (zoneId === this.selectedZoneId()) return;
    this.closeTargetOverlays(true);
    ++this.rowLookupToken;
    this.rowsLoading.set(false);
    this.selectedZoneId.set(zoneId);
    if (this.form.controls.targetZoneId.value !== zoneId) {
      this.form.controls.targetZoneId.setValue(zoneId, { emitEvent: false });
    }
    this.form.controls.targetRowId.reset();
    this.form.controls.targetPlantId.reset();
    this.rowOptions.set([]);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);
    this.clearFieldServerErrors(['targetZoneId', 'targetRowId', 'targetPlantId']);
    this.dirty.set(true);

    const scope = this.selectedScope();
    this.applyScopeValidators(scope);
    if (zoneId && (scope === 'Row' || scope === 'Plant')) {
      void this.loadRowsForZone(zoneId);
    }
    if (scope === 'Plant') {
      void this.loadActivePlants();
    }
  }

  /**
   * Handles cascading row selection: clears selected plant and refreshes plant candidates in `Plant` mode.
   *
   * @param rowId - Selected planting row UUID or null when cleared.
   * @returns {void}
   */
  onRowChange(rowId: string | null): void {
    if (this.form.controls.targetRowId.value !== rowId) {
      this.form.controls.targetRowId.setValue(rowId, { emitEvent: false });
    }
    this.clearFieldServerErrors(['targetRowId', 'targetPlantId']);
    this.dirty.set(true);
    if (this.selectedScope() === 'Plant') {
      this.plantSelect()?.hide();
      this.form.controls.targetPlantId.reset();
      void this.loadActivePlants();
    }
  }

  /**
   * Updates keyword search input for `Plant` scope without auto-firing excessive requests on each keystroke.
   *
   * @param event - DOM input event from search box.
   * @returns {void}
   */
  onPlantSearchInput(event: Event): void {
    const target = event.target instanceof HTMLInputElement ? event.target : null;
    this.plantSearchTerm.set(target?.value ?? '');
  }

  /**
   * Triggers active plant lookup (`orchardMapSearch`) scoped by current Zone, Row, and search term.
   *
   * @returns {void}
   */
  onSearchPlants(): void {
    void this.loadActivePlants();
  }

  /**
   * Toggles between choosing `plannedCareActionId` from Care Schedule options and entering a UUID manually.
   *
   * @returns {void}
   */
  toggleCareActionInputMode(): void {
    const nextManual = !this.manualCareActionMode();
    this.manualCareActionMode.set(nextManual);
    this.clearFieldServerErrors(['plannedCareActionId']);
    if (!nextManual) {
      const current = this.form.controls.plannedCareActionId.value;
      const existsInOptions =
        current !== null && this.careActionOptions().some((opt) => opt.id === current.trim());
      if (!existsInOptions) {
        this.form.controls.plannedCareActionId.setValue(null);
      }
    }
  }

  /**
   * Clears server-attributed field error for `fieldName` and marks draft dirty upon user edit.
   *
   * @param fieldName - Canonical form field key edited by user.
   * @returns {void}
   */
  onFieldEdited(fieldName: string): void {
    this.dirty.set(true);
    this.clearFieldServerErrors([fieldName]);
  }

  /**
   * Retries orchard context initialization on context load error.
   *
   * @returns {void}
   */
  onRetryOrchard(): void {
    void this.service.ensureOrchardReady(true);
  }

  /**
   * Retries loading orchard zones lookup.
   *
   * @returns {void}
   */
  onRetryZones(): void {
    void this.service.reloadZones();
  }

  /**
   * Retries loading optional Care Schedule candidates for `plannedCareActionId`.
   *
   * @returns {void}
   */
  onRetryCareActions(): void {
    void this.service.reloadCareActions();
  }

  /**
   * Retries loading planting rows for the active zone.
   *
   * @returns {void}
   */
  onRetryRows(): void {
    const zoneId = this.selectedZoneId();
    if (zoneId) {
      void this.loadRowsForZone(zoneId);
    }
  }

  /**
   * Closes body-mounted results and restores focus before a dependent target collapses.
   * @param returnFocus - Whether the target context is being reset.
   * @param scopeChanged - Whether the whole target scope is being replaced.
   */
  private closeTargetOverlays(returnFocus = false, scopeChanged = false): void {
    const row = this.requiredRowSelect() ?? this.plantRowSelect();
    const root = this.element.nativeElement;
    const active = this.document.activeElement;
    const focusedChild =
      !!root.querySelector('#inspection-create-row-fields')?.contains(active) ||
      !!root.querySelector('#inspection-create-plant-row-fields')?.contains(active);
    const restoreFocus =
      returnFocus &&
      (focusedChild ||
        !!row?.overlayVisible ||
        !!this.plantSelect()?.overlayVisible ||
        (scopeChanged && root.contains(active)));
    row?.hide();
    this.plantSelect()?.hide();
    if (restoreFocus) {
      if (scopeChanged)
        root
          .querySelector<HTMLElement>(
            'p-selectbutton button[aria-pressed="true"], p-selectbutton button',
          )
          ?.focus();
      else (this.rowZoneSelect() ?? this.plantZoneSelect())?.focus();
    }
  }

  /**
   * Determines whether an error belongs to the active target controls.
   * @param field - Local or server field path.
   * @returns {boolean} True when the field can display an inline error.
   */
  private isTargetFieldVisible(field: string): boolean {
    const scope = this.selectedScope();
    if (field === 'targetRowId') return scope === 'Row' && !!this.selectedZoneId();
    if (field === 'targetZoneId') return scope !== 'Plant';
    if (field === 'targetPlantId') return scope === 'Plant';
    return true;
  }

  /**
   * Links the visible message to its PrimeNG combobox.
   * @param field - Target control name.
   * @param id - Control input ID.
   * @returns {{ 'aria-invalid': boolean; 'aria-describedby': string | null }} Active validation attributes.
   */
  protected fieldErrorAria(field: keyof typeof this.form.controls, id: string) {
    const invalid = !!this.getFieldErrorKey(field);
    return { 'aria-invalid': invalid, 'aria-describedby': invalid ? id + '-error' : null };
  }

  /**
   * Resolves the client or server validation error key for `fieldName` respecting touched/dirty/submitted rules.
   *
   * @param fieldName - Control name inside `form`.
   * @returns {string | null} Localized translation key or null when valid/pristine.
   */
  getFieldErrorKey(fieldName: keyof typeof this.form.controls): string | null {
    if (!this.isTargetFieldVisible(fieldName)) return null;
    const ctrl = this.form.controls[fieldName];
    if ((ctrl.touched || ctrl.dirty) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return this.requiredMessageForField(fieldName);
      }
      if (ctrl.errors['futureDate']) {
        return 'Inspection date cannot be in the future.';
      }
      if (ctrl.errors['invalidUuid']) {
        return 'Planned care action identifier must be a valid non-zero UUID.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Notes must not exceed 1000 characters.';
      }
    }
    return this.serverFieldErrors()[fieldName] ?? null;
  }

  /**
   * Validates the inspection form and posts `POST /api/orchards/{orchardId}/inspections` (`UC-063`).
   *
   * @returns {Promise<void>} Completes once submission finishes or navigation succeeds.
   */
  async onSubmit(): Promise<void> {
    if (this.destroyed || this.service.saving()) {
      return;
    }

    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (!this.selectedZoneId()) this.form.controls.targetRowId.markAsUntouched();
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);

    if (this.form.invalid) {
      return;
    }

    const raw = this.form.getRawValue();
    if (!(raw.inspectionDate instanceof Date)) {
      return;
    }

    const payload = toCreateInspectionRequest({
      inspectionDate: raw.inspectionDate,
      scope: raw.scope,
      targetZoneId: raw.targetZoneId,
      targetRowId: raw.targetRowId,
      targetPlantId: raw.targetPlantId,
      plannedCareActionId: raw.plannedCareActionId,
      result: raw.result,
      notes: raw.notes,
    });

    const orchardId = this.service.orchardId();
    const submission = ++this.submission;
    this.submitToastPresented.set(false);
    /** @returns Whether this modal action still belongs to the active view. */
    const ownsSubmission = () => !this.destroyed && this.service.orchardId() === orchardId;
    const result = await this.service.create(payload, ownsSubmission);
    if (!ownsSubmission()) {
      return;
    }

    if (result.ok) {
      this.allowLeave = true;
      this.dirty.set(false);
      this.completed.emit(result.value);
      return;
    }

    if (result.error.kind === 'discarded') {
      return;
    }

    this.submitErrorKey.set(result.error.messageKey);
    this.submitTraceId.set(result.error.traceId ?? null);
    this.serverFieldErrors.set(result.error.fieldErrors);
    this.unmappedErrors.set([
      ...result.error.unmappedErrors,
      ...Object.entries(result.error.fieldErrors)
        .filter(([field]) => !this.isTargetFieldVisible(field))
        .map(([, message]) => message),
    ]);
    if (
      !result.globallyHandled &&
      (result.error.kind === 'conflict' ||
        this.unmappedErrors().length > 0 ||
        (Object.keys(this.serverFieldErrors()).length === 0 &&
          (this.embeddedModal() || result.error.kind === 'validation')))
    ) {
      this.submitToastPresented.set(true);
      this.modalToast.show({
        key: this.unmappedErrors()[0] ?? result.error.messageKey,
        traceId: result.error.traceId,
        owns: () => ownsSubmission() && submission === this.submission,
      });
    }
  }

  /**
   * Applies conditional `Validators.required` constraints matching the active `scope`.
   *
   * @param scope - Active `InspectionScope`.
   * @returns {void}
   */
  private applyScopeValidators(scope: InspectionScope): void {
    const zoneCtrl = this.form.controls.targetZoneId;
    const rowCtrl = this.form.controls.targetRowId;
    const plantCtrl = this.form.controls.targetPlantId;

    zoneCtrl.setValidators(scope === 'Zone' || scope === 'Row' ? [Validators.required] : []);
    rowCtrl.setValidators(scope === 'Row' && this.selectedZoneId() ? [Validators.required] : []);
    plantCtrl.setValidators(scope === 'Plant' ? [Validators.required] : []);

    zoneCtrl.updateValueAndValidity({ emitEvent: false });
    rowCtrl.updateValueAndValidity({ emitEvent: false });
    plantCtrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Loads planting rows inside `zoneId` with local token race protection.
   *
   * @param zoneId - Selected orchard zone UUID.
   * @returns {Promise<void>} Completes once row options update.
   */
  private async loadRowsForZone(zoneId: string): Promise<void> {
    const token = ++this.rowLookupToken;
    this.rowsLoading.set(true);
    this.rowsErrorKey.set(null);

    const res = await this.service.loadPlantingRows(
      zoneId,
      () => !this.destroyed && token === this.rowLookupToken && this.selectedZoneId() === zoneId,
    );
    if (this.destroyed || token !== this.rowLookupToken) {
      return;
    }

    this.rowsLoading.set(false);
    if (res.ok) {
      this.rowOptions.set(res.value.options);
      this.rowsTruncated.set(res.value.truncated);
    } else if (res.error.kind !== 'discarded') {
      this.rowOptions.set([]);
      this.rowsErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Searches active plants (`orchardMapSearch`) filtered by current Zone/Row/search term.
   *
   * @returns {Promise<void>} Completes once plant options update.
   */
  private async loadActivePlants(): Promise<void> {
    const token = ++this.plantLookupToken;
    this.plantsLoading.set(true);
    this.plantsErrorKey.set(null);

    const raw = this.form.getRawValue();
    const res = await this.service.searchActivePlants(
      {
        zoneId: raw.targetZoneId,
        rowId: raw.targetRowId,
        searchTerm: this.plantSearchTerm(),
      },
      () => !this.destroyed && token === this.plantLookupToken && this.selectedScope() === 'Plant',
    );
    if (this.destroyed || token !== this.plantLookupToken) {
      return;
    }

    this.plantsLoading.set(false);
    if (res.ok) {
      this.plantOptions.set(res.value.options);
      this.plantsTruncated.set(res.value.truncated);
    } else if (res.error.kind !== 'discarded') {
      this.plantOptions.set([]);
      this.plantsErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Removes server-mapped error entries for user-edited fields.
   *
   * @param fieldNames - Field keys to remove from `serverFieldErrors`.
   * @returns {void}
   */
  private clearFieldServerErrors(fieldNames: readonly string[]): void {
    const current = this.serverFieldErrors();
    let changed = false;
    const next = { ...current };
    for (const key of fieldNames) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this.serverFieldErrors.set(next);
    }
  }

  /**
   * Maps control `required` errors to domain-specific English translation keys.
   *
   * @param fieldName - Form control name.
   * @returns {string} Localized required error translation key.
   */
  private requiredMessageForField(fieldName: keyof typeof this.form.controls): string {
    switch (fieldName) {
      case 'inspectionDate':
        return 'Inspection date is required.';
      case 'scope':
        return 'Inspection scope is required.';
      case 'targetZoneId':
        return 'Select a target zone.';
      case 'targetRowId':
        return 'Select a target planting row.';
      case 'targetPlantId':
        return 'Select a target plant.';
      case 'result':
        return 'Inspection result is required.';
      default:
        return 'This field is required.';
    }
  }
}
