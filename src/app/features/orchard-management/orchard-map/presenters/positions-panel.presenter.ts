import { CommonModule, DecimalPipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { RegisterPlantsRegistrationMode } from '@api/models/register-plants-registration-mode';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePicker, DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { Select, SelectPassThrough } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import {
  interpolateLonLatAlongRowLine,
  type LineStringCoordinates,
  OrchardPositionCoordinator,
  PositionConfigureMode,
  projectLonLatOntoRowLine,
  type RowLineProjection,
} from '../orchard-position.coordinator';

interface ConfigureModeOption {
  readonly value: PositionConfigureMode;
  readonly label: string;
  readonly disabled: boolean;
}

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Contextual side-panel presenter for `/orchard-management/orchard-map?mode=positions` unifying physical plant
 * positions (`UC-036`), bulk/selected registration (`UC-037`), position lifecycle history
 * (`UC-043`), and active/ended plant replacement (`UC-040`).
 */
@Component({
  selector: 'app-positions-panel',
  standalone: true,
  imports: [
    CommonModule,
    DecimalPipe,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
    DatePickerModule,
    DialogModule,
    ModalFocus,
    InputNumberModule,
    MessageModule,
    Select,
    SelectButtonModule,
    SkeletonModule,
    TagModule,
    TextareaModule,
    Tooltip,
  ],
  templateUrl: './positions-panel.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PositionsPanelPresenter {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly registerEffectiveDate = viewChild<DatePicker>('registerEffectiveDate');
  private readonly registerStatusSelect = viewChild<Select>('registerStatusSelect');
  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });

  // Inputs
  public readonly coordinator = input.required<OrchardPositionCoordinator>();
  public readonly allZones = input<readonly ZoneDto[]>([]);
  public readonly availableRows = input<readonly PlantingRowDto[]>([]);
  public readonly selectedZoneId = input<string | null>(null);
  public readonly selectedRowId = input<string | null>(null);
  public readonly activeRowCoordinates = input<LineStringCoordinates | null>(null);
  public readonly activeRowVersion = input<string | null>(null);
  public readonly isAdmissionLocked = input<boolean>(false);

  /** Reference to the footer actions template projected into `[editor-footer]`. */
  public readonly actionsTemplate = viewChild.required<TemplateRef<unknown>>('actionsTemplate');

  // Outputs
  public readonly openHistory = output<string>();
  public readonly startCorrectCoordinates = output<string>();
  public readonly openRegister = output<readonly string[] | undefined>();
  public readonly closeReplaceForm = output<void>();
  public readonly cancelWorkflow = output<void>();
  public readonly positionsMutated = output<void>();
  public readonly returnToRow = output<void>();

  /** Constants & static bounds for templates. */
  public readonly plantsRoute = ROUTE_LINKS.orchardPlants.router;
  public readonly dateBounds = computed(() => this.coordinator().dateBounds);
  public readonly maxBatchPositions = computed<number>(() => this.coordinator().maxBatchPositions);
  public readonly maxTodayDate = computed<Date>(() => this.coordinator().getTodayVietnamMaxDate());
  public readonly skeletonRows = computed(() => this.coordinator().skeletonRows);
  public readonly registerVarietySelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'positions-reg-variety-filter', name: 'positionsRegVarietyFilter' } },
  };
  public readonly replaceVarietySelectPt: SelectPassThrough = {
    pcFilter: {
      root: { id: 'positions-replace-variety-filter', name: 'positionsReplaceVarietyFilter' },
    },
  };

  /** Active varieties options copy for PrimeNG Select. */
  public readonly varietyOptions = computed(() => [...this.coordinator().varietiesState().options]);

  /** Resolved parent zone display name for active position sub-workflows. */
  public readonly activeZoneName = computed<string | null>(() => {
    const zId = this.selectedZoneId() ?? this.coordinator().selectedZoneId();
    return zId ? (this.allZones().find((z) => z.id === zId)?.zoneName ?? null) : null;
  });

  /** Resolved planting row display name for active position sub-workflows. */
  public readonly activeRowName = computed<string | null>(() => {
    const rId = this.selectedRowId() ?? this.coordinator().selectedRowId();
    return rId ? (this.availableRows().find((r) => r.id === rId)?.rowName ?? null) : null;
  });

  /** Resolved position code (`#N`) for the position being relocated in `correctCoordinates`. */
  public readonly editingPositionCode = computed<number | null>(() => {
    const coord = this.coordinator();
    const posId = coord.selectedPositionId();
    if (!posId) {
      return null;
    }
    return coord.positions().find((p) => p.id === posId)?.positionCode ?? null;
  });

  /** Matching loaded list item for the position currently displayed in `history` sub-view. */
  public readonly selectedHistoryListPosition = computed<PlantPositionListItemDto | null>(() => {
    const coord = this.coordinator();
    const posId = coord.history()?.location?.positionId ?? coord.selectedPositionId();
    if (!posId) {
      return null;
    }
    return coord.positions().find((p) => p.id === posId) ?? null;
  });

  /** Projection of the current coordinate-correction draft point onto the active row polyline. */
  public readonly rowProjection = computed<RowLineProjection | null>(() => {
    const coord = this.coordinator();
    const lon = coord.draftLongitude();
    const lat = coord.draftLatitude();
    const rowCoords = this.activeRowCoordinates();
    if (lon === null || lat === null || !rowCoords || rowCoords.length < 2) {
      return null;
    }
    return projectLonLatOntoRowLine(rowCoords, [lon, lat]);
  });

  /** Count of empty positions in the active row. */
  public readonly emptyCount = computed<number>(() => this.coordinator().emptyPositions().length);

  /** Real-time reactive status badge synchronized across positions list and sub-workflows. */
  public readonly statusBadge = computed<{
    readonly labelKey: string;
    readonly severity: 'success' | 'info' | 'warn' | 'danger' | 'secondary';
  } | null>(() => {
    const coord = this.coordinator();
    const view = coord.subView();
    if (coord.isSaving()) {
      return { labelKey: 'Saving...', severity: 'info' };
    }
    if (view === 'list') {
      return null;
    }
    if (view === 'configure') {
      if (coord.isPreviewLoading()) {
        return { labelKey: 'Previewing...', severity: 'info' };
      }
      if (coord.configureError() || Object.keys(coord.configureFieldErrors()).length > 0) {
        return { labelKey: 'Operation Failed', severity: 'danger' };
      }
      if (coord.previewResponse()) {
        return { labelKey: 'Preview Ready', severity: 'success' };
      }
      if (coord.isDirty()) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: 'Configure Positions', severity: 'info' };
    }
    if (view === 'correctCoordinates') {
      if (coord.coordError() || Object.keys(coord.coordFieldErrors()).length > 0) {
        return { labelKey: 'Invalid geometry', severity: 'danger' };
      }
      if (coord.isDirty()) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: 'Editing', severity: 'info' };
    }
    if (view === 'register') {
      if (coord.registrationResult()) {
        return { labelKey: 'Configured', severity: 'success' };
      }
      if (coord.requiresReplacementPositionIds().length > 0) {
        return { labelKey: 'Data Version Conflict', severity: 'warn' };
      }
      if (coord.registerErrorKey()) {
        return { labelKey: 'Operation Failed', severity: 'danger' };
      }
      if (coord.isDirty()) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: 'Register Plants', severity: 'info' };
    }
    // view === 'history'
    if (coord.historyLoading() && !coord.history()) {
      return { labelKey: 'Loading...', severity: 'info' };
    }
    if (coord.historyInvalidId() || coord.historyError()) {
      return { labelKey: 'Operation Failed', severity: 'danger' };
    }
    if (coord.replaceExpanded()) {
      if (coord.replaceErrorKey()) {
        return { labelKey: 'Operation Failed', severity: 'danger' };
      }
      if (coord.isDirty()) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: 'Editing', severity: 'info' };
    }
    return { labelKey: 'Position history', severity: 'secondary' };
  });

  /** Localized options for `Generate` vs `Append` position configuration mode. */
  public readonly configureModeOptions = computed<ConfigureModeOption[]>(() => {
    this.langTick();
    const coord = this.coordinator();
    return [
      {
        value: 'Generate',
        label: this.translate.instant('Generate New'),
        disabled: coord.isGenerateDisabled(),
      },
      {
        value: 'Append',
        label: this.translate.instant('Append Positions'),
        disabled: coord.isAppendDisabled(),
      },
    ];
  });

  /** Localized registration mode options (`AllEmptyInRow` | `SelectedPositions`). */
  public readonly registerModeOptions = computed<
    SelectLabeledOption<RegisterPlantsRegistrationMode>[]
  >(() => {
    this.langTick();
    return this.coordinator().registerModeOptions.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Localized initial status options for plant registration. */
  public readonly initialStatusOptions = computed<SelectLabeledOption<PlantLifecycleStatus>[]>(
    () => {
      this.langTick();
      return this.coordinator().initialStatusOptions.map((opt) => ({
        value: opt.value,
        label: this.translate.instant(opt.labelKey),
      }));
    },
  );

  /**
   * Opens position lifecycle history & plant replacement (`UC-043`/`UC-040`).
   *
   * @param {string} positionId - Plant position UUID.
   * @returns {void}
   */
  public onOpenHistory(positionId: string): void {
    this.openHistory.emit(positionId);
  }

  /**
   * Opens coordinate correction (`UC-036`) for the chosen position.
   *
   * @param {string} positionId - Plant position UUID.
   * @returns {void}
   */
  public onStartCorrectCoordinates(positionId: string): void {
    this.startCorrectCoordinates.emit(positionId);
  }

  /**
   * Opens coordinate correction (`UC-036`) targeting the currently selected position in history view.
   *
   * @returns {void}
   */
  public onStartCorrectCoordinatesForSelectedPosition(): void {
    const posId = this.coordinator().selectedPositionId();
    if (posId) {
      this.startCorrectCoordinates.emit(posId);
    }
  }

  /**
   * Confirms position batch layout configuration, syncs workspace caches, and returns to the parent Planting Row panel.
   *
   * @returns {Promise<void>} Resolves when configuration mutation and transition complete.
   */
  public async onConfirmConfigure(): Promise<void> {
    await this.coordinator().confirmConfigure();
    if (this.coordinator().subView() === 'list') {
      this.positionsMutated.emit();
      this.returnToRow.emit();
    }
  }

  /**
   * Saves relocated coordinates, refreshes workspace overlays, and returns directly to the position's detail view.
   *
   * @returns {Promise<void>} Resolves when save and follow-up navigation settle.
   */
  public async onSaveCoordinates(): Promise<void> {
    const posId = this.coordinator().selectedPositionId();
    await this.coordinator().saveCoordinates();
    if (this.coordinator().subView() === 'list') {
      this.positionsMutated.emit();
      if (posId) {
        this.openHistory.emit(posId);
      } else {
        this.returnToRow.emit();
      }
    }
  }

  /**
   * Toggles row-line snapping for map drags/clicks and snaps immediately when enabled off-line.
   *
   * @param {boolean} enabled - True to snap to the planting row line; false for free coordinates.
   * @returns {void}
   */
  public onSnapToRowChange(enabled: boolean): void {
    const next = Boolean(enabled);
    this.coordinator().setSnapToRow(next);
    if (next) {
      const proj = this.rowProjection();
      if (proj && proj.offsetMeters > 0.01) {
        this.coordinator().setDraftCoordinates(proj.snappedLonLat[0], proj.snappedLonLat[1]);
      }
    }
  }

  /**
   * Updates the draft coordinates along the row from the native range slider input event.
   *
   * @param {Event} event - DOM input event fired by the range slider.
   * @returns {void}
   */
  public onAlongRowSliderEvent(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const distanceMeters = Number(target.value);
    this.onAlongRowDistanceInput(distanceMeters);
  }

  /**
   * Moves the active coordinate-correction draft point to the interpolated WGS84 coordinate
   * corresponding to `distanceMeters` along the active row polyline.
   *
   * @param {number | null} distanceMeters - Target distance from the start of the planting row in meters.
   * @returns {void}
   */
  public onAlongRowDistanceInput(distanceMeters: number | null): void {
    if (distanceMeters === null || !Number.isFinite(distanceMeters)) {
      return;
    }
    const rowCoords = this.activeRowCoordinates();
    if (!rowCoords) {
      return;
    }
    const coords = interpolateLonLatAlongRowLine(rowCoords, distanceMeters);
    if (coords) {
      this.coordinator().setDraftCoordinates(coords[0], coords[1]);
    }
  }

  /**
   * Projects the current coordinate draft directly onto the nearest point on the planting row polyline.
   *
   * @returns {void}
   */
  public onSnapOntoRowNow(): void {
    const proj = this.rowProjection();
    if (proj) {
      this.coordinator().setDraftCoordinates(proj.snappedLonLat[0], proj.snappedLonLat[1]);
    }
  }

  /**
   * Opens `UC-037` Register Plants sub-view, optionally targeting specific position IDs.
   *
   * @param {readonly string[]} [positionIds] - Optional pre-selected position IDs.
   * @returns {void}
   */
  public onOpenRegister(positionIds?: readonly string[]): void {
    this.openRegister.emit(positionIds);
  }

  /**
   * Opens `UC-037` Register Plants sub-view targeting the currently selected position when present.
   *
   * @returns {void}
   */
  public onOpenRegisterForSelectedPosition(): void {
    const posId = this.coordinator().selectedPositionId();
    this.openRegister.emit(posId ? [posId] : undefined);
  }

  /**
   * Submits active plant registration and notifies the parent workspace when registration succeeds
   * so map summary overlays and variety labels stay synchronized.
   *
   * @returns {Promise<void>} Resolves once registration settles.
   */
  public async onSubmitRegister(): Promise<void> {
    await this.coordinator().submitRegister();
    if (this.coordinator().registrationResult()) {
      this.positionsMutated.emit();
    }
  }

  /**
   * Navigates back to the parent Planting Row panel when not actively saving.
   *
   * @returns {void}
   */
  public onReturnToRow(): void {
    if (!this.coordinator().isSaving()) {
      this.returnToRow.emit();
    }
  }

  /**
   * Requests closing the inline Replace Plant form without discarding the active position history view.
   *
   * @returns {void}
   */
  public onCloseReplaceForm(): void {
    if (!this.coordinator().isSaving()) {
      this.closeReplaceForm.emit();
    }
  }

  /**
   * Triggers panel Cancel (`Hủy`) handling (`A2`).
   *
   * @returns {void}
   */
  public onCancel(): void {
    if (!this.coordinator().isSaving()) {
      this.cancelWorkflow.emit();
    }
  }

  /**
   * Handles PrimeNG SelectButton changes for configuration mode.
   *
   * @param {unknown} value - Selected configuration mode candidate.
   * @returns {void}
   */
  public onConfigureModeChange(value: unknown): void {
    if (value === 'Generate' || value === 'Append') {
      this.coordinator().setConfigureMode(value);
    }
  }

  /**
   * Handles PrimeNG InputNumber changes for configuration position count.
   *
   * @param {number | null} value - Entered integer position count.
   * @returns {void}
   */
  public onConfigureCountChange(value: number | null): void {
    if (typeof value === 'number' && Number.isFinite(value)) {
      this.coordinator().setConfigureCount(Math.trunc(value));
    } else {
      this.coordinator().setConfigureCount(0);
    }
  }

  /**
   * Handles PrimeNG SelectButton changes for registration mode.
   *
   * @param {unknown} value - Selected registration mode candidate.
   * @returns {void}
   */
  public onRegisterModeSelect(value: unknown): void {
    if (value === 'AllEmptyInRow' || value === 'SelectedPositions') {
      if (value === 'AllEmptyInRow') {
        const group = this.document.getElementById('positions-register-selection-fields');
        if (group?.contains(this.document.activeElement)) {
          this.document
            .querySelector<HTMLElement>('[data-testid="positions-register-mode-select"] button')
            ?.focus();
        }
      }
      this.coordinator().onRegisterModeChange(value);
    }
  }

  /**
   * Closes status-date options and restores focus before changing the lifecycle branch.
   * @param status - Selected lifecycle status.
   */
  protected onRegisterStatusSelect(status: PlantLifecycleStatus): void {
    const group = this.document.getElementById('positions-register-status-fields');
    const returnFocus = group?.contains(this.document.activeElement);
    this.registerEffectiveDate()?.hideOverlay();
    if (status === 'Active' && returnFocus) this.registerStatusSelect()?.focus();
    this.coordinator().onRegisterInitialStatusChange(status);
  }

  /**
   * Returns whether a position checkbox is selected in `'SelectedPositions'` mode.
   *
   * @param {string} positionId - Plant position UUID.
   * @returns {boolean} True when selected.
   */
  public isPositionChecked(positionId: string): boolean {
    return this.coordinator().registerSelectedPositionIds().includes(positionId);
  }

  /**
   * Handles occupied-positions modal close gesture.
   *
   * @param {boolean} visible - Next dialog visibility state.
   * @returns {void}
   */
  public onOccupiedDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      this.coordinator().cancelSkipOccupied();
    }
  }

  /**
   * Opens hybrid deletion confirmation dialog for an individual plant position.
   *
   * @param {string} positionId - Plant position UUID.
   * @returns {void}
   */
  public onRequestDeletePosition(positionId: string): void {
    if (!this.isAdmissionLocked()) {
      this.coordinator().requestDeletePosition(positionId);
    }
  }

  /**
   * Syncs dialog visibility when user dismisses the position deletion modal.
   *
   * @param {boolean} visible - Next dialog visibility state.
   * @returns {void}
   */
  public onDeletePositionDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      this.coordinator().cancelDeletePosition();
    }
  }

  /**
   * Opens hybrid deletion confirmation dialog for the empty position active in history/detail view.
   *
   * @returns {void}
   */
  public onRequestDeleteSelectedPosition(): void {
    const pos = this.selectedHistoryListPosition();
    if (pos && !pos.hasPlant && pos.rowVersion) {
      this.onRequestDeletePosition(pos.id);
    }
  }

  /**
   * Confirms deletion of the pending plant position, notifies parent workspace, and returns to the parent Planting Row panel.
   *
   * @returns {Promise<void>}
   */
  public async onConfirmDeletePosition(): Promise<void> {
    const result = await this.coordinator().confirmDeletePosition();
    if (result) {
      this.positionsMutated.emit();
      this.returnToRow.emit();
    }
  }

  /**
   * Formats a `YYYY-MM-DD` calendar date string cleanly (`DD/MM/YYYY`).
   *
   * @param {string | null | undefined} value - ISO calendar date string.
   * @returns {string} Formatted date string or `'—'`.
   */
  public formatDate(value: string | null | undefined): string {
    return this.coordinator().formatDateDisplay(value);
  }

  /**
   * Resolves PrimeNG tag display metadata for a plant lifecycle status.
   *
   * @param {PlantLifecycleStatus} status - Plant lifecycle status.
   * @returns {{ severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast'; labelKey: string }} Display metadata.
   */
  public lifecycleDisplay(status: PlantLifecycleStatus) {
    return this.coordinator().resolveLifecycleDisplay(status);
  }
}
