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
import { convertToParamMap } from '@angular/router';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { InspectionDetailResponse as InspectionDetailDto } from '@api/models/inspection-detail-response';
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
  INSPECTION_SCOPE_OPTIONS,
} from '@app/features/orchard-management/constants/inspection-finding.constants';
import {
  PlantingRowLookupOption,
  PlantLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  AbnormalInspectionOption,
  CreateFindingQueryPrefill,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import {
  dateNotInFutureVietnamValidator,
  formatInspectionFindingDate,
  formatInspectionTargetHierarchy,
  isNonZeroUuid,
  maxVietnamTodayDate,
  optionalTrimmedMaxLengthValidator,
  parseCreateFindingQueryPrefill,
  requiredTrimmedMaxLengthValidator,
  toCreateFindingRequest,
} from '@app/features/orchard-management/utils/inspection-finding.util';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';

interface SelectButtonOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard abnormal finding creation form (`UC-064`).
 * Accepts inspection and target prefill values from its host,
 * automatic parent Zone/Row resolution when prefilled from Row/Plant inspections, optional dropdown
 * selection of recent `AbnormalityFound` inspections when entered directly, strict single-target
 * submission (`Finding.InvalidScope`), Vietnam `UTC+7` max date validation, and `HasUnsavedChanges`.
 */
@Component({
  selector: 'app-finding-create',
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
  templateUrl: './finding-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class FindingCreate implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private submission = 0;
  protected readonly submitToastPresented = signal(false);

  /** When true, hides standalone header/back-link and emits completion instead of navigating. */
  readonly embeddedModal = input(false);
  /** Optional query-param style prefill values when opened inside a modal dialog. */
  readonly prefillParams = input<Readonly<Record<string, string>> | null>(null);
  /** Emitted with the created finding detail when submitted inside a modal dialog. */
  readonly completed = output<FindingDetailDto>();
  /** Emitted when the user cancels finding creation inside a modal dialog. */
  readonly cancelled = output<void>();

  /** Feature service coordinating finding creation and cascading target lookups. */
  readonly service = inject(FindingService);
  /** Field length and lookup bounds. */
  readonly limits = INSPECTION_FINDING_LIMITS;
  /** Calendar min/max date picker bounds. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Maximum selectable recorded date based on today in Vietnam (`UTC+7`). */
  readonly maxRecordedDate = computed(() => maxVietnamTodayDate());

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;
  private allowLeave = false;
  private initialPrefill: CreateFindingQueryPrefill | null = null;
  private prefillApplied = false;
  private rowLookupToken = 0;
  private plantLookupToken = 0;

  /** Tracks whether user explicitly edited any control. */
  readonly dirty = signal(false);
  /** Tracks form submission attempt for validation rendering. */
  readonly submitted = signal(false);
  /** Controls discard confirmation modal dialog visibility. */
  readonly discardVisible = signal(false);
  private discardResolve: ((allow: boolean) => void) | null = null;

  /** Optional inspection detail loaded when prefilled from `?inspectionResultId=`. */
  readonly linkedInspection = signal<InspectionDetailDto | null>(null);
  readonly prefillLoading = signal(false);

  /** Active affected scope driving conditional selectors and payload sanitization. */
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

  /** Structured server submission errors. */
  readonly submitErrorKey = signal<string | null>(null);
  readonly submitTraceId = signal<string | null>(null);
  readonly serverFieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly unmappedErrors = signal<readonly string[]>([]);

  readonly form = new FormGroup({
    recordedDate: new FormControl<Date | null>(maxVietnamTodayDate(), [
      Validators.required,
      dateNotInFutureVietnamValidator,
    ]),
    inspectionResultId: new FormControl<string | null>(null),
    affectedScope: new FormControl<InspectionScope>('Zone', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    affectedZoneId: new FormControl<string | null>(null, [Validators.required]),
    affectedRowId: new FormControl<string | null>(null),
    affectedPlantId: new FormControl<string | null>(null),
    description: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        requiredTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.descriptionMaxLength),
      ],
    }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [optionalTrimmedMaxLengthValidator(INSPECTION_FINDING_LIMITS.notesMaxLength)],
    }),
  });

  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);
  readonly mutableRowOptions = computed<PlantingRowLookupOption[]>(() => [...this.rowOptions()]);
  readonly mutablePlantOptions = computed<PlantLookupOption[]>(() => [...this.plantOptions()]);
  readonly abnormalInspectionOptions = computed<AbnormalInspectionOption[]>(() => [
    ...this.service.abnormalInspections().options,
  ]);

  readonly scopeOptions = computed<SelectButtonOption<InspectionScope>[]>(() => {
    this.langTick();
    return INSPECTION_SCOPE_OPTIONS.map((opt) => ({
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
      const state = this.service.orchardState();
      const orchardId = this.service.orchardId();
      untracked(() => {
        if (state === 'ready' && orchardId) {
          void Promise.all([this.service.ensureZones(), this.service.ensureAbnormalInspections()]);
          if (!this.prefillApplied && this.initialPrefill) {
            this.prefillApplied = true;
            void this.applyInitialPrefill(this.initialPrefill);
          }
        }
      });
    });
  }

  ngOnInit(): void {
    this.initialPrefill = parseCreateFindingQueryPrefill(
      convertToParamMap(this.prefillParams() ?? {}),
    );
    const initialScope = this.initialPrefill.scope ?? 'Zone';
    this.selectedScope.set(initialScope);
    this.form.controls.affectedScope.setValue(initialScope, { emitEvent: false });
    this.form.controls.inspectionResultId.setValue(this.initialPrefill.inspectionResultId, {
      emitEvent: false,
    });
    this.applyScopeValidators(initialScope);

    void this.service.ensureOrchardReady();
  }

  /**
   * Indicates whether navigating away should open the unsaved-changes discard confirmation dialog.
   *
   * @returns {boolean} True when user altered inputs or a submit is currently active.
   */
  hasUnsavedChanges(): boolean {
    if (this.destroyed || this.allowLeave) {
      return false;
    }
    return this.dirty() || this.service.saving();
  }

  /**
   * Prompts the user before discarding an unsaved finding draft.
   *
   * @returns {Promise<boolean>} Resolves true to discard and leave, false to stay.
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
   * Handles native browser `beforeunload` warning when draft edits exist.
   *
   * @param event - Native `BeforeUnloadEvent`.
   * @returns {void}
   */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  /**
   * Syncs discard modal dialog visibility (`Esc` / close button) with pending navigation guard promise.
   *
   * @param visible - Dialog visibility boolean.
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
   * @param allow - True to leave page, false to stay.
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
   * Handles choosing or clearing an optional `AbnormalityFound` inspection from the dropdown.
   * When chosen directly, pre-populates target scope and target Zone/Row/Plant cleanly.
   *
   * @param inspectionId - Selected inspection UUID or null when cleared.
   * @returns {void}
   */
  onLinkedInspectionChange(inspectionId: string | null): void {
    this.dirty.set(true);
    this.clearFieldServerErrors(['inspectionResultId']);
    if (!inspectionId) {
      this.linkedInspection.set(null);
      return;
    }

    const matched = this.abnormalInspectionOptions().find((opt) => opt.id === inspectionId);
    if (matched) {
      void this.applyTargetHierarchyPrefill({
        scope: matched.scope,
        zoneId: matched.targetZoneId,
        rowId: matched.targetRowId,
        plantId: matched.targetPlantId,
      });
    }
  }

  /**
   * Detaches any prefilled linked inspection reference (`inspectionResultId`) while preserving current form edits.
   *
   * @returns {void}
   */
  unlinkInspection(): void {
    this.form.controls.inspectionResultId.setValue(null);
    this.linkedInspection.set(null);
    this.dirty.set(true);
    this.clearFieldServerErrors(['inspectionResultId']);
  }

  /**
   * Switches `affectedScope` (`Zone | Row | Plant`), resets dependent child dropdowns and caches,
   * and updates dynamic `Validators.required`.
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
    if (this.form.controls.affectedScope.value !== nextScope) {
      this.form.controls.affectedScope.setValue(nextScope, { emitEvent: false });
    }
    this.selectedZoneId.set(null);
    this.rowOptions.set([]);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);
    this.plantOptions.set([]);
    this.plantsErrorKey.set(null);
    this.plantsTruncated.set(false);
    this.plantSearchTerm.set('');

    this.form.controls.affectedZoneId.reset();
    this.form.controls.affectedRowId.reset();
    this.form.controls.affectedPlantId.reset();
    this.applyScopeValidators(nextScope);
    this.clearFieldServerErrors([
      'affectedScope',
      'affectedZoneId',
      'affectedRowId',
      'affectedPlantId',
    ]);
    this.dirty.set(true);

    if (nextScope === 'Plant') {
      void this.loadActivePlants();
    }
  }

  /**
   * Updates `affectedZoneId` when a zone is chosen or cleared from the visual map picker
   * and propagates cascading Row/Plant state updates.
   *
   * @param zoneId - Selected orchard zone UUID or null when cleared.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    this.form.controls.affectedZoneId.setValue(zoneId);
    this.form.controls.affectedZoneId.markAsDirty();
    this.form.controls.affectedZoneId.markAsTouched();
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
    if (this.form.controls.affectedZoneId.value !== zoneId) {
      this.form.controls.affectedZoneId.setValue(zoneId, { emitEvent: false });
    }
    this.form.controls.affectedRowId.reset();
    this.form.controls.affectedPlantId.reset();
    this.rowOptions.set([]);
    this.rowsErrorKey.set(null);
    this.rowsTruncated.set(false);
    this.clearFieldServerErrors(['affectedZoneId', 'affectedRowId', 'affectedPlantId']);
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
   * Handles cascading row selection, clearing selected plant and refreshing active plants when in `Plant` mode.
   *
   * @param rowId - Selected planting row UUID or null when cleared.
   * @returns {void}
   */
  onRowChange(rowId: string | null): void {
    if (this.form.controls.affectedRowId.value !== rowId) {
      this.form.controls.affectedRowId.setValue(rowId, { emitEvent: false });
    }
    this.clearFieldServerErrors(['affectedRowId', 'affectedPlantId']);
    this.dirty.set(true);
    if (this.selectedScope() === 'Plant') {
      this.plantSelect()?.hide();
      this.form.controls.affectedPlantId.reset();
      void this.loadActivePlants();
    }
  }

  /**
   * Updates keyword search input for `Plant` scope without firing requests per keystroke.
   *
   * @param event - DOM input event.
   * @returns {void}
   */
  onPlantSearchInput(event: Event): void {
    const target = event.target instanceof HTMLInputElement ? event.target : null;
    this.plantSearchTerm.set(target?.value ?? '');
  }

  /**
   * Searches active plants (`orchardMapSearch`) filtered by current zone/row/keyword.
   *
   * @returns {void}
   */
  onSearchPlants(): void {
    void this.loadActivePlants();
  }

  /**
   * Clears server field error on edit and marks form dirty.
   *
   * @param fieldName - Form field edited by user.
   * @returns {void}
   */
  onFieldEdited(fieldName: string): void {
    this.dirty.set(true);
    this.clearFieldServerErrors([fieldName]);
  }

  /**
   * Retries orchard context initialization after failure.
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
   * Formats linked inspection hierarchy label for the prefill reference card.
   *
   * @param detail - Linked `InspectionDetailDto`.
   * @returns {string} Formatted hierarchy text.
   */
  formatLinkedTarget(detail: InspectionDetailDto): string {
    return formatInspectionTargetHierarchy(detail);
  }

  /**
   * Formats calendar date for linked inspection summary card.
   *
   * @param dateStr - Backend calendar date (`YYYY-MM-DD`).
   * @returns {string} Formatted `dd/MM/yyyy` date string.
   */
  formatDate(dateStr: string | null | undefined): string {
    return formatInspectionFindingDate(dateStr);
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
      !!root.querySelector('#finding-create-row-fields')?.contains(active) ||
      !!root.querySelector('#finding-create-plant-row-fields')?.contains(active);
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
    if (field === 'affectedRowId') return scope === 'Row' && !!this.selectedZoneId();
    if (field === 'affectedZoneId') return scope !== 'Plant';
    if (field === 'affectedPlantId') return scope === 'Plant';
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
   * Resolves localized client or server validation error key for `fieldName`.
   *
   * @param fieldName - Form control name inside `form`.
   * @returns {string | null} Localized translation key or null when valid.
   */
  getFieldErrorKey(fieldName: keyof typeof this.form.controls): string | null {
    if (!this.isTargetFieldVisible(fieldName)) return null;
    const ctrl = this.form.controls[fieldName];
    if ((ctrl.touched || ctrl.dirty) && ctrl.errors) {
      if (ctrl.errors['required']) {
        return this.requiredMessageForField(fieldName);
      }
      if (ctrl.errors['futureDate']) {
        return 'Recorded date cannot be in the future.';
      }
      if (ctrl.errors['maxlength']) {
        return fieldName === 'description'
          ? 'Description must not exceed 1000 characters.'
          : 'Notes must not exceed 1000 characters.';
      }
    }
    return this.serverFieldErrors()[fieldName] ?? null;
  }

  /**
   * Validates the finding form and submits `POST /api/orchards/{orchardId}/findings` (`UC-064`).
   *
   * @returns {Promise<void>} Completes once submission settles.
   */
  async onSubmit(): Promise<void> {
    if (this.destroyed || this.service.saving()) {
      return;
    }

    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (!this.selectedZoneId()) this.form.controls.affectedRowId.markAsUntouched();
    this.submitErrorKey.set(null);
    this.submitTraceId.set(null);
    this.serverFieldErrors.set({});
    this.unmappedErrors.set([]);

    if (this.form.invalid) {
      return;
    }

    const raw = this.form.getRawValue();
    if (!(raw.recordedDate instanceof Date)) {
      return;
    }

    const payload = toCreateFindingRequest({
      recordedDate: raw.recordedDate,
      affectedScope: raw.affectedScope,
      affectedZoneId: raw.affectedZoneId,
      affectedRowId: raw.affectedRowId,
      affectedPlantId: raw.affectedPlantId,
      inspectionResultId: raw.inspectionResultId,
      description: raw.description,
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
   * Applies query-param prefill (`?inspectionResultId=`, `?scope=`, `?zoneId=`, `?rowId=`, `?plantId=`)
   * without marking the form dirty, inferring missing ancestor IDs for a Row or Plant inspection.
   *
   * @param prefill - Parsed initial query parameters.
   * @returns {Promise<void>} Completes once initial prefill lookup resolution settles.
   */
  private async applyInitialPrefill(prefill: CreateFindingQueryPrefill): Promise<void> {
    const owns = (): boolean => !this.destroyed;
    let scope = prefill.scope;
    let zoneId = prefill.zoneId;
    let rowId = prefill.rowId;
    let plantId = prefill.plantId;

    if (prefill.inspectionResultId) {
      this.prefillLoading.set(true);
      const inspRes = await this.service.getInspectionById(prefill.inspectionResultId, owns);
      if (!owns()) {
        return;
      }
      this.prefillLoading.set(false);
      if (inspRes.ok) {
        this.linkedInspection.set(inspRes.value);
        scope = scope ?? inspRes.value.scope ?? null;
        zoneId =
          zoneId ?? (isNonZeroUuid(inspRes.value.targetZoneId) ? inspRes.value.targetZoneId : null);
        rowId =
          rowId ?? (isNonZeroUuid(inspRes.value.targetRowId) ? inspRes.value.targetRowId : null);
        plantId =
          plantId ??
          (isNonZeroUuid(inspRes.value.targetPlantId) ? inspRes.value.targetPlantId : null);
      }
    }

    await this.applyTargetHierarchyPrefill({ scope, zoneId, rowId, plantId });
  }

  /**
   * Populates cascading target controls (`Zone -> Row -> Plant`) from partial prefill identifiers,
   * looking up missing ancestor zone/row IDs as needed without setting `dirty = true`.
   *
   * @param target - Partial scope and target UUIDs.
   * @returns {Promise<void>} Completes once cascading dropdowns and control values are applied.
   */
  private async applyTargetHierarchyPrefill(target: {
    readonly scope: InspectionScope | null;
    readonly zoneId: string | null;
    readonly rowId: string | null;
    readonly plantId: string | null;
  }): Promise<void> {
    const rowGeneration = this.rowLookupToken;
    const plantGeneration = this.plantLookupToken;
    const scope = target.scope ?? this.selectedScope();
    this.selectedScope.set(scope);
    this.form.controls.affectedScope.setValue(scope, { emitEvent: false });
    this.applyScopeValidators(scope);

    let zoneId = target.zoneId;
    let rowId = target.rowId;
    const plantId = target.plantId;
    let resolvedPlantOption: PlantLookupOption | null = null;

    if (scope === 'Plant' && plantId && (!zoneId || !rowId)) {
      const plantRes = await this.service.getPlantById(plantId, () => !this.destroyed);
      if (
        this.destroyed ||
        this.rowLookupToken !== rowGeneration ||
        this.plantLookupToken !== plantGeneration
      ) {
        return;
      }
      if (plantRes.ok) {
        const loc = plantRes.value.location;
        zoneId = zoneId ?? (isNonZeroUuid(loc.zoneId) ? loc.zoneId : null);
        rowId = rowId ?? (isNonZeroUuid(loc.rowId) ? loc.rowId : null);
        resolvedPlantOption = {
          id: plantRes.value.id,
          zoneId: loc.zoneId,
          rowId: loc.rowId,
          positionCode: loc.positionCode,
          varietyName: plantRes.value.varietyName,
          rowName: loc.rowName,
          zoneName: loc.zoneName,
          label: `#${loc.positionCode} · ${plantRes.value.varietyName} (${loc.rowName} / ${loc.zoneName})`,
        };
      }
    } else if (scope === 'Row' && rowId && !zoneId) {
      zoneId = await this.service.findRowZoneId(rowId, () => !this.destroyed);
      if (
        this.destroyed ||
        this.rowLookupToken !== rowGeneration ||
        this.plantLookupToken !== plantGeneration
      ) {
        return;
      }
    }

    this.selectedZoneId.set(zoneId);
    this.applyScopeValidators(scope);
    this.form.controls.affectedZoneId.setValue(zoneId, { emitEvent: false });
    this.form.controls.affectedRowId.setValue(null, { emitEvent: false });
    this.form.controls.affectedPlantId.setValue(null, { emitEvent: false });

    if (zoneId && (scope === 'Row' || scope === 'Plant')) {
      const rows = this.loadRowsForZone(zoneId);
      const rowToken = this.rowLookupToken;
      await rows;
      if (
        this.destroyed ||
        this.rowLookupToken !== rowToken ||
        this.plantLookupToken !== plantGeneration
      ) {
        return;
      }
    }

    if ((scope === 'Row' || scope === 'Plant') && rowId) {
      this.form.controls.affectedRowId.setValue(rowId, { emitEvent: false });
    }

    if (scope === 'Plant') {
      const plants = this.loadActivePlants();
      const plantToken = this.plantLookupToken;
      await plants;
      if (this.destroyed || this.plantLookupToken !== plantToken) {
        return;
      }
      if (
        resolvedPlantOption &&
        !this.plantOptions().some((p) => p.id === resolvedPlantOption.id)
      ) {
        this.plantOptions.update((prev) => [resolvedPlantOption, ...prev]);
      }
      if (plantId) {
        this.form.controls.affectedPlantId.setValue(plantId, { emitEvent: false });
      }
    }
  }

  /**
   * Configures conditional `Validators.required` rules for the active `affectedScope`.
   *
   * @param scope - Active `InspectionScope`.
   * @returns {void}
   */
  private applyScopeValidators(scope: InspectionScope): void {
    const zoneCtrl = this.form.controls.affectedZoneId;
    const rowCtrl = this.form.controls.affectedRowId;
    const plantCtrl = this.form.controls.affectedPlantId;

    zoneCtrl.setValidators(scope === 'Zone' || scope === 'Row' ? [Validators.required] : []);
    rowCtrl.setValidators(scope === 'Row' && this.selectedZoneId() ? [Validators.required] : []);
    plantCtrl.setValidators(scope === 'Plant' ? [Validators.required] : []);

    zoneCtrl.updateValueAndValidity({ emitEvent: false });
    rowCtrl.updateValueAndValidity({ emitEvent: false });
    plantCtrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Fetches planting rows inside `zoneId` with generation token protection.
   *
   * @param zoneId - Selected zone UUID.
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
   * Fetches active plant lookup candidates (`orchardMapSearch`) filtered by zone, row, and keyword.
   *
   * @returns {Promise<void>} Completes once plant options settle.
   */
  private async loadActivePlants(): Promise<void> {
    const token = ++this.plantLookupToken;
    this.plantsLoading.set(true);
    this.plantsErrorKey.set(null);

    const raw = this.form.getRawValue();
    const res = await this.service.searchActivePlants(
      {
        zoneId: raw.affectedZoneId,
        rowId: raw.affectedRowId,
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
   * Removes server-mapped validation errors on user edit.
   *
   * @param fieldNames - Field keys to clear.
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
   * @param fieldName - Control key inside `form`.
   * @returns {string} Localized required error key.
   */
  private requiredMessageForField(fieldName: keyof typeof this.form.controls): string {
    switch (fieldName) {
      case 'recordedDate':
        return 'Recorded date is required.';
      case 'affectedScope':
        return 'Affected scope is required.';
      case 'affectedZoneId':
        return 'Select an affected zone.';
      case 'affectedRowId':
        return 'Select an affected planting row.';
      case 'affectedPlantId':
        return 'Select an affected plant.';
      case 'description':
        return 'Description is required.';
      default:
        return 'This field is required.';
    }
  }
}
