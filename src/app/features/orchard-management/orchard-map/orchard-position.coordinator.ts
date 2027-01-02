import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { ClearRowPositionsResponse as ClearRowPositionsResponseDto } from '@api/models/clear-row-positions-response';
import { DeletePlantPositionResponse as DeletePlantPositionResponseDto } from '@api/models/delete-plant-position-response';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { PlantPositionHistoryResponse as PlantPositionHistoryDto } from '@api/models/plant-position-history-response';
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { PlantPositionPreviewResponse } from '@api/models/plant-position-preview-response';
import { RegisterPlantsRegistrationMode } from '@api/models/register-plants-registration-mode';
import { RegisterPlantsResponse as RegisterPlantsResponseDto } from '@api/models/register-plants-response';
import { AuthService } from '@core/auth/auth.service';
import {
  compareCalendarDates,
  formatLocalDate,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import {
  PLANT_DATE_BOUNDS,
  PLANT_INITIAL_STATUS_OPTIONS,
  PLANT_LIMITS,
  PLANT_REGISTER_MODE_OPTIONS,
  PLANT_SKELETON_ROWS,
} from '../plants/constants/plant.constants';
import { PositionCoordinateDraft } from './components/plant-position-point.controller';
export type { LineStringCoordinates } from './models/orchard-geo.model';
export {
  interpolateLonLatAlongRowLine,
  projectLonLatOntoRowLine,
  type RowLineProjection,
} from './utils/row-line-projection.util';
import {
  PlantFailure,
  PlantOccupiedPositionsConfirmation,
  PlantOpenTasksConfirmation,
  PlantReplaceBranch,
} from '../plants/models/plant.model';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import {
  OrchardPositionFailure,
  OrchardPositionService,
} from './services/orchard-position.service';
import { PlantService } from '../plants/services/plant.service';
import {
  isCalendarDateNotInFutureVietnam,
  resolvePlantLifecycleDisplay,
  resolvePositionReplaceBranch,
  selectedPositionIdsValidator,
  todayVietnamMaxDate,
  toRegisterPlantsRequest,
  toReplacePlantRequest,
} from '../plants/utils/plant.util';
import {
  formatCalendarDateDisplay,
  requiredTrimmedValidator,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';

/**
 * Active sub-workflow displayed inside the unified Positions side panel (`UC-036`/`UC-037`/`UC-040`/`UC-043`).
 */
export type PositionSubView = 'list' | 'configure' | 'correctCoordinates' | 'register' | 'history';

/**
 * Supported position layout generation modes for `UC-036`.
 */
export type PositionConfigureMode = 'Generate' | 'Append';

/**
 * Options passed when opening position history (`UC-043`/`UC-040`).
 */
export interface OpenPositionHistoryOptions {
  /** Callback invoked when loaded history reveals a parent `(zoneId, rowId)` location. */
  readonly onLocationResolved?: (zoneId: string, rowId: string) => Promise<void>;
}

/**
 * Validates that a picked calendar Date is not later than today in Vietnam (`UTC+7`).
 *
 * @param {AbstractControl} control - Angular form control holding a `Date | null`.
 * @returns {ValidationErrors | null} `{ futureDate: true }` when later than today in Vietnam.
 */
function plantDateNotInFutureValidator(control: AbstractControl): ValidationErrors | null {
  const val: unknown = control.value;
  if (!(val instanceof Date)) {
    return null;
  }
  return isCalendarDateNotInFutureVietnam(val) ? null : { futureDate: true };
}

/**
 * Sorts plant positions deterministically ascending by `positionCode`, then `id`.
 *
 * @param {readonly PlantPositionListItemDto[]} items - Unsorted row positions.
 * @returns {PlantPositionListItemDto[]} Sorted copy of row positions.
 */
function sortPositionsByCode(
  items: readonly PlantPositionListItemDto[],
): PlantPositionListItemDto[] {
  return [...items].sort((a, b) => {
    if (a.positionCode !== b.positionCode) {
      return a.positionCode - b.positionCode;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Stateful workspace coordinator orchestrating row plant positions (`UC-036`), bulk/targeted
 * plant registration (`UC-037`), position lifecycle history (`UC-043`), and plant replacement
 * (`UC-040`) inside `/orchard-management/orchard-map?mode=positions`.
 */
@Injectable()
export class OrchardPositionCoordinator {
  private readonly positionService = inject(OrchardPositionService);
  private readonly plantService = inject(PlantService);
  private readonly contextService = inject(OrchardContextService);
  private readonly authService = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService);
  private readonly modalToast = inject(ModalActionToastService);
  private deleteAttempt = 0;
  private positionMutationAttempt = 0;
  private readonly destroyRef = inject(DestroyRef);

  private destroyed = false;
  private contextGeneration = 0;
  private positionsLoadToken = 0;
  private previewRequestToken = 0;
  private historyLoadToken = 0;
  private activeDetailToken = 0;
  private activeEpoch = this.authService.sessionEpoch();

  private readonly owns = (): boolean => !this.destroyed;

  /** Shared plant constants and lookup option definitions exposed for sibling presenter templates. */
  public readonly dateBounds = PLANT_DATE_BOUNDS;
  public readonly maxBatchPositions = PLANT_LIMITS.maxBatchPositions;
  public readonly skeletonRows = PLANT_SKELETON_ROWS;
  public readonly registerModeOptions = PLANT_REGISTER_MODE_OPTIONS;
  public readonly initialStatusOptions = PLANT_INITIAL_STATUS_OPTIONS;

  private readonly _isSaving = signal<boolean>(false);

  // Scope & List State
  public readonly currentOrchardId = signal<string | null>(null);
  public readonly selectedZoneId = signal<string | null>(null);
  public readonly selectedRowId = signal<string | null>(null);
  public readonly positions = signal<readonly PlantPositionListItemDto[]>([]);
  public readonly loadedRowPositionsSnapshot = signal<{
    readonly orchardId: string;
    readonly rowId: string;
    readonly positions: readonly PlantPositionListItemDto[];
  } | null>(null);
  public readonly isLoading = signal<boolean>(false);
  public readonly loadError = signal<string | null>(null);
  public readonly loadTraceId = signal<string | null>(null);
  public readonly selectedPositionId = signal<string | null>(null);
  public readonly subView = signal<PositionSubView>('list');

  /** Combined mutation-in-progress flag spanning `UC-036`, `UC-037`, and `UC-040`. */
  public readonly isSaving = computed<boolean>(
    () => this._isSaving() || this.plantService.saving(),
  );

  // Configure State (UC-036)
  public readonly configureMode = signal<PositionConfigureMode>('Generate');
  public readonly configureCount = signal<number>(10);
  public readonly previewResponse = signal<PlantPositionPreviewResponse | null>(null);
  public readonly isPreviewLoading = signal<boolean>(false);
  public readonly configureDirty = signal<boolean>(false);
  public readonly configureSubmitted = signal<boolean>(false);
  public readonly configureError = signal<string | null>(null);
  public readonly configureTraceId = signal<string | null>(null);
  public readonly configureFieldErrors = signal<Readonly<Record<string, string>>>({});
  public readonly configureUnmappedErrors = signal<readonly string[]>([]);

  public readonly isAppendDisabled = computed<boolean>(() => this.positions().length === 0);
  public readonly hasAnyPlantedPosition = computed<boolean>(() =>
    this.positions().some((pos) => pos.hasPlant),
  );
  public readonly isGenerateDisabled = computed<boolean>(() => this.hasAnyPlantedPosition());
  public readonly canRunPreview = computed<boolean>(() => {
    if (
      !this.selectedZoneId() ||
      !this.selectedRowId() ||
      this.isSaving() ||
      this.isPreviewLoading()
    ) {
      return false;
    }
    const mode = this.configureMode();
    if (mode === 'Append' && this.isAppendDisabled()) {
      return false;
    }
    if (mode === 'Generate' && this.isGenerateDisabled()) {
      return false;
    }
    const count = this.configureCount();
    return Number.isInteger(count) && count >= 1 && count <= PLANT_LIMITS.maxBatchPositions;
  });
  public readonly canConfirmConfigure = computed<boolean>(() => {
    const preview = this.previewResponse();
    if (!preview || this.isSaving() || this.isPreviewLoading()) {
      return false;
    }
    return !preview.cannotReduceDueToHistory && !preview.cannotRegenerateDueToPlants;
  });

  // Coordinate Correction State (UC-036)
  public readonly draftLongitude = signal<number | null>(null);
  public readonly draftLatitude = signal<number | null>(null);
  public readonly snapToRow = signal<boolean>(true);
  private readonly coordInitialLon = signal<number | null>(null);
  private readonly coordInitialLat = signal<number | null>(null);
  private readonly coordRowVersion = signal<string | null>(null);
  public readonly coordSubmitted = signal<boolean>(false);
  public readonly coordError = signal<string | null>(null);
  public readonly coordTraceId = signal<string | null>(null);
  public readonly coordFieldErrors = signal<Readonly<Record<string, string>>>({});
  public readonly coordUnmappedErrors = signal<readonly string[]>([]);

  public readonly editingPosition = computed<PlantPositionListItemDto | null>(() => {
    const id = this.selectedPositionId();
    if (!id) {
      return null;
    }
    return this.positions().find((pos) => pos.id === id) ?? null;
  });

  public readonly isCoordinatesDirty = computed<boolean>(() => {
    if (this.subView() !== 'correctCoordinates') {
      return false;
    }
    const lon = this.draftLongitude();
    const lat = this.draftLatitude();
    const initLon = this.coordInitialLon();
    const initLat = this.coordInitialLat();
    if (lon === null || lat === null || initLon === null || initLat === null) {
      return false;
    }
    return lon !== initLon || lat !== initLat;
  });

  public readonly positionCoordinateDraft = computed<PositionCoordinateDraft | null>(() => {
    if (this.subView() !== 'correctCoordinates') {
      return null;
    }
    const pos = this.editingPosition();
    const lon = this.draftLongitude();
    const lat = this.draftLatitude();
    if (!pos || lon === null || lat === null || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      return null;
    }
    return {
      positionId: pos.id,
      positionCode: pos.positionCode,
      coordinates: [lon, lat],
    };
  });

  // Register Plants State (UC-037)
  public readonly registerDirty = signal<boolean>(false);
  public readonly registerSubmitted = signal<boolean>(false);
  public readonly registerModeSignal = signal<RegisterPlantsRegistrationMode>('AllEmptyInRow');
  public readonly registerInitialStatusSignal = signal<PlantLifecycleStatus>('Active');
  public readonly registerSelectedPositionIds = signal<readonly string[]>([]);
  public readonly registerErrorKey = signal<string | null>(null);
  public readonly registerTraceId = signal<string | null>(null);
  public readonly registerFieldErrors = signal<Readonly<Record<string, string>>>({});
  public readonly registerUnmappedErrors = signal<readonly string[]>([]);
  public readonly occupiedDialogVisible = signal<boolean>(false);
  public readonly occupiedConfirmation = signal<PlantOccupiedPositionsConfirmation | null>(null);
  public readonly requiresReplacementPositionIds = signal<readonly string[]>([]);
  public readonly registrationResult = signal<RegisterPlantsResponseDto | null>(null);

  private readonly effectiveAfterPlantingValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const val: unknown = control.value;
    if (!(val instanceof Date)) {
      return null;
    }
    const plantingVal = this.registerForm?.controls.plantingDate.value;
    if (!(plantingVal instanceof Date)) {
      return null;
    }
    const effStr = formatLocalDate(val);
    const plantStr = formatLocalDate(plantingVal);
    if (!effStr || !plantStr) {
      return null;
    }
    return compareCalendarDates(effStr, plantStr) >= 0 ? null : { beforePlantingDate: true };
  };

  /** Reactive registration form (`UC-037`) mirroring `AllEmptyInRow` / `SelectedPositions` validation rules. */
  public readonly registerForm = new FormGroup({
    mode: new FormControl<RegisterPlantsRegistrationMode>('AllEmptyInRow', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    positionIds: new FormControl<string[]>([], { nonNullable: true }),
    varietyId: new FormControl<string | null>(null, [Validators.required]),
    plantingDate: new FormControl<Date | null>(todayVietnamMaxDate(), [
      Validators.required,
      plantDateNotInFutureValidator,
    ]),
    initialStatus: new FormControl<PlantLifecycleStatus>('Active', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    statusEffectiveDate: new FormControl<Date | null>(null),
    statusReason: new FormControl<string>('', { nonNullable: true }),
    notes: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(PLANT_LIMITS.notesMaxLength)],
    }),
  });

  // History & Replace State (UC-043 / UC-040)
  public readonly history = signal<PlantPositionHistoryDto | null>(null);
  public readonly historyLoading = signal<boolean>(false);
  public readonly historyNotFound = signal<boolean>(false);
  public readonly historyInvalidId = signal<boolean>(false);
  public readonly historyError = signal<PlantFailure | null>(null);
  public readonly activePlantDetail = signal<PlantDetailDto | null>(null);
  public readonly activeDetailLoading = signal<boolean>(false);
  public readonly activeDetailErrorKey = signal<string | null>(null);

  public readonly replaceExpanded = signal<boolean>(false);
  public readonly replaceDirty = signal<boolean>(false);
  public readonly replaceSubmitted = signal<boolean>(false);
  public readonly replaceErrorKey = signal<string | null>(null);
  public readonly replaceTraceId = signal<string | null>(null);
  public readonly replaceFieldErrors = signal<Readonly<Record<string, string>>>({});
  public readonly replaceUnmappedErrors = signal<readonly string[]>([]);
  public readonly openTasksDialogVisible = signal<boolean>(false);
  public readonly openTasksConfirmation = signal<PlantOpenTasksConfirmation | null>(null);

  // Hybrid Position Deletion & Clear Row State
  public readonly deletePositionDialogVisible = signal<boolean>(false);
  public readonly pendingDeletePosition = signal<PlantPositionListItemDto | null>(null);
  public readonly deletePositionError = signal<string | null>(null);
  public readonly clearRowDialogVisible = signal<boolean>(false);
  public readonly clearRowError = signal<string | null>(null);

  public readonly isHistoryPositionDeleted = computed<boolean>(
    () => this.history()?.isPositionDeleted === true,
  );

  public readonly replaceBranch = computed<PlantReplaceBranch>(() =>
    resolvePositionReplaceBranch(this.history(), this.activePlantDetail()),
  );

  public readonly minReplaceDateStr = computed<string | null>(() => {
    const branch = this.replaceBranch();
    if (branch.kind === 'activePlant') {
      return branch.minPlantingDate;
    }
    if (branch.kind === 'endedPosition') {
      return branch.latestEndedEffectiveDate;
    }
    return null;
  });

  public readonly minReplaceDate = computed<Date>(() => {
    const str = this.minReplaceDateStr();
    return (str ? parseLocalDate(str) : null) ?? PLANT_DATE_BOUNDS.min;
  });

  private readonly minReplaceDateValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const val: unknown = control.value;
    if (!(val instanceof Date)) {
      return null;
    }
    const minStr = this.minReplaceDateStr();
    const pickedStr = formatLocalDate(val);
    if (!minStr || !pickedStr) {
      return null;
    }
    return compareCalendarDates(pickedStr, minStr) >= 0 ? null : { beforeMinReplaceDate: true };
  };

  /** Reactive replacement form (`UC-040`) supporting Branch A (`activePlant`) and Branch B (`endedPosition`). */
  public readonly replaceForm = new FormGroup({
    varietyId: new FormControl<string | null>(null, [Validators.required]),
    plantingDate: new FormControl<Date | null>(todayVietnamMaxDate(), [
      Validators.required,
      plantDateNotInFutureValidator,
      this.minReplaceDateValidator,
    ]),
    reason: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.maxLength(PLANT_LIMITS.reasonMaxLength)],
    }),
  });

  /** Indicates whether the currently active sub-workflow has unsaved user edits (`A2`). */
  public readonly isDirty = computed<boolean>(() => {
    const activeSubView = this.subView();
    if (activeSubView === 'configure') {
      return this.configureDirty() || this.previewResponse() !== null;
    }
    if (activeSubView === 'correctCoordinates') {
      return this.isCoordinatesDirty();
    }
    if (activeSubView === 'register') {
      return this.registerDirty();
    }
    if (activeSubView === 'history') {
      return this.replaceExpanded() && this.replaceDirty();
    }
    return false;
  });

  /** Active position IDs highlighted as multi-selection on the map (`UC-037`). */
  public readonly mapMultiSelectedPositionIds = computed<readonly string[]>(() => {
    if (this.subView() !== 'register' || this.registerModeSignal() !== 'SelectedPositions') {
      return [];
    }
    return this.registerSelectedPositionIds();
  });

  /** Lookup helper exposing active varieties state from `PlantService`. */
  public readonly varietiesState = this.plantService.varieties;

  /** Lookup helper exposing empty configured positions sorted by `positionCode`. */
  public readonly emptyPositions = computed<readonly PlantPositionListItemDto[]>(() =>
    this.positions().filter((pos) => !pos.hasPlant),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    effect(() => {
      const epoch = this.authService.sessionEpoch();
      untracked(() => {
        if (epoch !== this.activeEpoch) {
          this.activeEpoch = epoch;
          this.resetContext();
        }
      });
    });

    this.registerForm.valueChanges.subscribe(() => {
      this.registerDirty.set(true);
    });
    this.registerForm.controls.plantingDate.valueChanges.subscribe(() => {
      this.registerForm.controls.statusEffectiveDate.updateValueAndValidity({ emitEvent: false });
      this.clearRegisterServerFieldErrors(['plantingDate', 'statusEffectiveDate']);
    });
    this.registerForm.controls.varietyId.valueChanges.subscribe(() => {
      this.clearRegisterServerFieldErrors(['varietyId']);
    });
    this.registerForm.controls.statusEffectiveDate.valueChanges.subscribe(() => {
      this.clearRegisterServerFieldErrors(['statusEffectiveDate']);
    });
    this.registerForm.controls.statusReason.valueChanges.subscribe(() => {
      this.clearRegisterServerFieldErrors(['statusReason']);
    });
    this.registerForm.controls.notes.valueChanges.subscribe(() => {
      this.clearRegisterServerFieldErrors(['notes']);
    });

    this.replaceForm.valueChanges.subscribe(() => {
      this.replaceDirty.set(true);
    });
    this.replaceForm.controls.varietyId.valueChanges.subscribe(() => {
      this.clearReplaceServerFieldErrors(['varietyId']);
    });
    this.replaceForm.controls.plantingDate.valueChanges.subscribe(() => {
      this.clearReplaceServerFieldErrors(['plantingDate']);
    });
    this.replaceForm.controls.reason.valueChanges.subscribe(() => {
      this.clearReplaceServerFieldErrors(['reason']);
    });
  }

  /**
   * Synchronizes coordinator `(orchardId, zoneId, rowId)` context and loads row positions (`getPositions`).
   * Clears any stale preview/coordinate/registration/history drafts when switching rows, zones, or orchards
   * unless `preserveHistoryContext` is set during deep-link location settlement.
   *
   * @param {string | null} orchardId - Active orchard identifier.
   * @param {string | null} zoneId - Selected zone identifier.
   * @param {string | null} rowId - Selected planting row identifier.
   * @param {{ preserveHistoryContext?: boolean }} [options] - Optional preservation flags.
   * @returns {Promise<boolean>} True if row positions loaded cleanly; false if skipped, reset, or failed.
   */
  public async setContext(
    orchardId: string | null,
    zoneId: string | null,
    rowId: string | null,
    options?: { readonly preserveHistoryContext?: boolean },
  ): Promise<boolean> {
    if (this._isSaving()) {
      return false;
    }

    const preserveHistory = options?.preserveHistoryContext === true;
    const scopeChanged =
      this.currentOrchardId() !== orchardId ||
      this.selectedZoneId() !== zoneId ||
      this.selectedRowId() !== rowId;

    if (!preserveHistory) {
      this.contextGeneration++;
    }
    this.positionsLoadToken++;
    if (!preserveHistory) {
      this.previewRequestToken++;
    }

    this.currentOrchardId.set(orchardId);
    this.selectedZoneId.set(zoneId);
    this.selectedRowId.set(rowId);

    if (scopeChanged && !preserveHistory) {
      this.resetSubWorkflowsState();
      this.subView.set('list');
      this.selectedPositionId.set(null);
      this.positions.set([]);
      this.loadError.set(null);
      this.loadTraceId.set(null);
    }

    if (!orchardId || !zoneId || !rowId) {
      this.isLoading.set(false);
      return false;
    }

    return this.fetchRowPositions(orchardId, zoneId, rowId);
  }

  /**
   * Reloads physical plant positions for the active `(orchardId, zoneId, rowId)` context.
   *
   * @returns {Promise<boolean>} True if reload succeeded cleanly; false otherwise.
   */
  public async reloadPositions(): Promise<boolean> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    if (!orchardId || !zoneId || !rowId) {
      return false;
    }
    return this.fetchRowPositions(orchardId, zoneId, rowId);
  }

  /**
   * Resets all context, list data, and active sub-workflow drafts/errors cleanly.
   *
   * @returns {void}
   */
  public resetContext(): void {
    this.contextGeneration++;
    this.positionsLoadToken++;
    this.previewRequestToken++;
    this.historyLoadToken++;
    this.activeDetailToken++;
    this._isSaving.set(false);
    this.isPreviewLoading.set(false);
    this.currentOrchardId.set(null);
    this.selectedZoneId.set(null);
    this.selectedRowId.set(null);
    this.positions.set([]);
    this.loadedRowPositionsSnapshot.set(null);
    this.isLoading.set(false);
    this.loadError.set(null);
    this.loadTraceId.set(null);
    this.selectedPositionId.set(null);
    this.subView.set('list');
    this.resetSubWorkflowsState();
  }

  /**
   * Cancels the currently active sub-workflow (`configure`, `correctCoordinates`, `register`, `history` replace)
   * and returns the coordinator to `'list'` without touching row selection (`A2`).
   *
   * @returns {boolean} True when cancellation succeeded; false if blocked by an in-flight mutation.
   */
  public cancelActiveWorkflow(): boolean {
    if (this.isSaving()) {
      return false;
    }
    this.previewRequestToken++;
    this.resetSubWorkflowsState();
    this.subView.set('list');
    return true;
  }

  /**
   * Selects or clears an active plant position identifier inside the coordinator.
   *
   * @param {string | null} positionId - Plant position identifier or `null`.
   * @returns {void}
   */
  public selectPosition(positionId: string | null): void {
    this.selectedPositionId.set(positionId);
  }

  /**
   * Opens the `UC-036` Configure Positions sub-view cleanly (`isDirty() === false`).
   *
   * @returns {void}
   */
  public openConfigure(): void {
    if (this.isSaving() || !this.selectedRowId()) {
      return;
    }
    this.resetSubWorkflowsState();
    const defaultMode: PositionConfigureMode =
      this.positions().length > 0 && this.hasAnyPlantedPosition() ? 'Append' : 'Generate';
    this.configureMode.set(defaultMode);
    this.configureCount.set(10);
    this.configureDirty.set(false);
    this.subView.set('configure');
  }

  /**
   * Switches position configuration mode (`Generate` | `Append`), invalidating any stale preview token.
   *
   * @param {PositionConfigureMode} mode - Requested configuration mode.
   * @returns {void}
   */
  public setConfigureMode(mode: PositionConfigureMode): void {
    if (mode === 'Append' && this.isAppendDisabled()) {
      return;
    }
    if (mode === 'Generate' && this.isGenerateDisabled()) {
      return;
    }
    if (this.configureMode() !== mode) {
      this.configureDirty.set(true);
    }
    this.configureMode.set(mode);
    this.invalidatePreview();
  }

  /**
   * Updates target position count (`1..500`), invalidating any stale preview token immediately.
   *
   * @param {number} count - Requested integer position count.
   * @returns {void}
   */
  public setConfigureCount(count: number): void {
    if (this.configureCount() !== count) {
      this.configureDirty.set(true);
    }
    this.configureCount.set(count);
    this.invalidatePreview();
  }

  /**
   * Invalidates transient layout preview response and snapshot token.
   *
   * @returns {void}
   */
  public invalidatePreview(): void {
    this.previewRequestToken++;
    this.previewResponse.set(null);
    this.configureError.set(null);
    this.configureTraceId.set(null);
    this.configureFieldErrors.set({});
    this.configureUnmappedErrors.set([]);
  }

  /**
   * Requests a layout preview (`PlantPositions_PreviewPositions`) for the active row (`UC-036`).
   *
   * @returns {Promise<void>} Resolves when preview response settles.
   */
  public async runPreview(): Promise<void> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    if (!orchardId || !zoneId || !rowId || this.isSaving() || this.isPreviewLoading()) {
      return;
    }

    this.configureSubmitted.set(true);
    this.configureError.set(null);
    this.configureTraceId.set(null);
    this.configureFieldErrors.set({});
    this.configureUnmappedErrors.set([]);
    this.previewResponse.set(null);

    const mode = this.configureMode();
    if (mode === 'Append' && this.isAppendDisabled()) {
      this.configureError.set(
        'Appending positions requires existing positions on the planting row.',
      );
      return;
    }
    if (mode === 'Generate' && this.isGenerateDisabled()) {
      this.configureError.set('Cannot regenerate positions for a row that already has plants.');
      return;
    }

    const count = this.configureCount();
    if (!Number.isInteger(count) || count < 1 || count > PLANT_LIMITS.maxBatchPositions) {
      this.configureFieldErrors.set({
        count: 'Requested plant position count is out of allowed range.',
      });
      return;
    }

    const token = ++this.previewRequestToken;
    const gen = this.contextGeneration;
    this.isPreviewLoading.set(true);

    const res = await this.positionService.previewPositions(
      orchardId,
      zoneId,
      rowId,
      { mode, count },
      this.owns,
    );

    if (!this.owns() || gen !== this.contextGeneration || token !== this.previewRequestToken) {
      return;
    }

    this.isPreviewLoading.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return;
      }
      this.applyConfigureFailure(res.error);
      return;
    }

    this.previewResponse.set(res.value);
    if (res.value.cannotRegenerateDueToPlants) {
      this.configureError.set('Cannot regenerate positions for a row that already has plants.');
    } else if (res.value.cannotReduceDueToHistory) {
      this.configureError.set(
        'Reducing the number of positions on a planting row is not supported.',
      );
    }
  }

  /**
   * Commits previewed positions (`PlantPositions_ConfigurePositions`) using `layoutSnapshotToken`.
   * Invalidates `previewResponse` cleanly on `409 PlantPosition.LayoutStale` / concurrency conflict.
   *
   * @returns {Promise<void>} Resolves when configuration mutation settles.
   */
  public async confirmConfigure(): Promise<void> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    const preview = this.previewResponse();
    if (!orchardId || !zoneId || !rowId || !preview || !this.canConfirmConfigure()) {
      return;
    }

    const gen = this.contextGeneration;
    const epoch = this.authService.sessionEpoch();
    const attempt = ++this.positionMutationAttempt;
    this._isSaving.set(true);
    this.configureError.set(null);
    this.configureTraceId.set(null);
    this.configureFieldErrors.set({});
    this.configureUnmappedErrors.set([]);

    const res = await this.positionService.configurePositions(
      orchardId,
      zoneId,
      rowId,
      {
        mode: preview.mode,
        count: preview.count,
        layoutSnapshotToken: preview.layoutSnapshotToken,
      },
      this.owns,
    );

    if (!this.owns() || gen !== this.contextGeneration) {
      this._isSaving.set(false);
      return;
    }

    this._isSaving.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return;
      }
      if (res.error.kind === 'layoutStale' || res.error.kind === 'conflict') {
        this.previewResponse.set(null);
        this.applyConfigureFailure(res.error);
        if (!res.globallyHandled) this.notifyPositionFailureToast(res.error);
        await this.reloadPositions();
        return;
      }
      this.applyConfigureFailure(res.error);
      if (!res.error.uncertain && res.error.unmappedErrors.length === 0) {
        this.configureError.set(null);
        this.configureTraceId.set(null);
        if (!res.globallyHandled) {
          this.modalToast.show({
            key: this.resolveFailureToastDetailKey(res.error),
            traceId: res.error.traceId,
            messages: this.messageService,
            owns: () =>
              this.owns() &&
              gen === this.contextGeneration &&
              epoch === this.authService.sessionEpoch() &&
              attempt === this.positionMutationAttempt &&
              this.subView() === 'configure',
          });
        }
      }
      return;
    }

    this.previewResponse.set(null);
    this.configureDirty.set(false);
    this.configureSubmitted.set(false);
    this.subView.set('list');
    this.notifySuccess('Success', 'Plant positions configured successfully.');
    await this.reloadPositions();
  }

  /**
   * Opens coordinate correction (`UC-036`) for `positionId` starting cleanly (`isDirty() === false`).
   *
   * @param {string} [positionId] - Optional position ID; defaults to `selectedPositionId()`.
   * @returns {boolean} True if target position existed and coordinate editor opened.
   */
  public openCorrectCoordinates(positionId?: string): boolean {
    if (this.isSaving()) {
      return false;
    }
    const targetId = positionId ?? this.selectedPositionId();
    if (!targetId) {
      return false;
    }
    const pos = this.positions().find((p) => p.id === targetId);
    if (!pos) {
      return false;
    }

    this.resetSubWorkflowsState();
    this.selectedPositionId.set(pos.id);
    const lon = pos.coordinates?.longitude ?? null;
    const lat = pos.coordinates?.latitude ?? null;
    this.coordInitialLon.set(lon);
    this.coordInitialLat.set(lat);
    this.draftLongitude.set(lon);
    this.draftLatitude.set(lat);
    this.coordRowVersion.set(pos.rowVersion);
    this.snapToRow.set(true);
    this.subView.set('correctCoordinates');
    return true;
  }

  /**
   * Toggles whether map drag and click-to-move gestures snap smoothly along the active row line.
   *
   * @param {boolean} enabled - True to snap to the planting row polyline; false for free positioning.
   * @returns {void}
   */
  public setSnapToRow(enabled: boolean): void {
    this.snapToRow.set(enabled);
  }

  /**
   * Updates both draft longitude and latitude from map drag or click-to-move (`[lng, lat]`).
   *
   * @param {number} longitude - New longitude in degrees `[-180, 180]`.
   * @param {number} latitude - New latitude in degrees `[-90, 90]`.
   * @returns {void}
   */
  public setDraftCoordinates(longitude: number, latitude: number): void {
    this.draftLongitude.set(longitude);
    this.draftLatitude.set(latitude);
    this.clearCoordFieldErrors(['longitude', 'latitude', 'coordinates']);
  }

  /**
   * Updates draft longitude from panel number input.
   *
   * @param {number | null} longitude - Longitude value or null when cleared.
   * @returns {void}
   */
  public updateDraftLongitude(longitude: number | null): void {
    this.draftLongitude.set(longitude);
    this.clearCoordFieldErrors(['longitude', 'coordinates']);
  }

  /**
   * Updates draft latitude from panel number input.
   *
   * @param {number | null} latitude - Latitude value or null when cleared.
   * @returns {void}
   */
  public updateDraftLatitude(latitude: number | null): void {
    this.draftLatitude.set(latitude);
    this.clearCoordFieldErrors(['latitude', 'coordinates']);
  }

  /**
   * Saves updated WGS84 coordinates (`PlantPositions_CorrectPositionCoordinates`) with optimistic `rowVersion`.
   * Reloads fresh row positions on `409 ConcurrencyConflict` (`err.kind === 'conflict'`).
   *
   * @returns {Promise<void>} Resolves when coordinate save settles.
   */
  public async saveCoordinates(): Promise<void> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    const pos = this.editingPosition();
    const rowVersion = this.coordRowVersion() ?? pos?.rowVersion ?? null;
    if (!orchardId || !zoneId || !rowId || !pos || !rowVersion || this.isSaving()) {
      return;
    }

    this.coordSubmitted.set(true);
    this.coordError.set(null);
    this.coordTraceId.set(null);
    this.coordFieldErrors.set({});
    this.coordUnmappedErrors.set([]);

    const lon = this.draftLongitude();
    const lat = this.draftLatitude();
    const clientFieldErrors: Record<string, string> = {};
    if (lon === null || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      clientFieldErrors['longitude'] = 'Longitude must be between -180 and 180.';
    }
    if (lat === null || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      clientFieldErrors['latitude'] = 'Latitude must be between -90 and 90.';
    }
    if (Object.keys(clientFieldErrors).length > 0 || lon === null || lat === null) {
      this.coordFieldErrors.set(clientFieldErrors);
      return;
    }

    const gen = this.contextGeneration;
    this._isSaving.set(true);

    const res = await this.positionService.correctCoordinates(
      orchardId,
      zoneId,
      rowId,
      pos.id,
      {
        coordinates: { longitude: lon, latitude: lat },
        rowVersion,
      },
      this.owns,
    );

    if (!this.owns() || gen !== this.contextGeneration) {
      this._isSaving.set(false);
      return;
    }

    this._isSaving.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return;
      }
      this.coordError.set(res.error.messageKey);
      this.coordTraceId.set(res.error.traceId ?? null);
      this.coordFieldErrors.set(res.error.fieldErrors);
      this.coordUnmappedErrors.set(res.error.unmappedErrors);
      if (!res.globallyHandled) this.notifyPositionFailureToast(res.error);
      if (res.error.kind === 'conflict') {
        await this.reloadPositions();
        const refreshed = this.positions().find((p) => p.id === pos.id);
        if (refreshed) {
          this.coordRowVersion.set(refreshed.rowVersion);
          this.coordInitialLon.set(refreshed.coordinates.longitude);
          this.coordInitialLat.set(refreshed.coordinates.latitude);
          this.draftLongitude.set(refreshed.coordinates.longitude);
          this.draftLatitude.set(refreshed.coordinates.latitude);
        }
      }
      return;
    }

    this.coordInitialLon.set(lon);
    this.coordInitialLat.set(lat);
    this.coordSubmitted.set(false);
    this.subView.set('list');
    this.notifySuccess('Success', 'Plant position coordinates updated successfully.');
    await this.reloadPositions();
  }

  /**
   * Opens the `UC-037` Register Plants sub-view (`AllEmptyInRow` or pre-selected positions) cleanly.
   *
   * @param {readonly string[]} [prefillPositionIds] - Optional initial position IDs for `SelectedPositions` mode.
   * @returns {void}
   */
  public openRegister(prefillPositionIds?: readonly string[]): void {
    if (this.isSaving() || !this.selectedRowId()) {
      return;
    }
    this.resetSubWorkflowsState();
    const initialIds = prefillPositionIds ? [...prefillPositionIds] : [];
    const initialMode: RegisterPlantsRegistrationMode =
      initialIds.length > 0 ? 'SelectedPositions' : 'AllEmptyInRow';

    this.registerModeSignal.set(initialMode);
    this.registerInitialStatusSignal.set('Active');
    this.configureRegisterPositionValidators(initialMode);
    this.onRegisterInitialStatusChange('Active');

    this.registerForm.reset(
      {
        mode: initialMode,
        positionIds: initialIds,
        varietyId: null,
        plantingDate: todayVietnamMaxDate(),
        initialStatus: 'Active',
        statusEffectiveDate: null,
        statusReason: '',
        notes: '',
      },
      { emitEvent: false },
    );
    this.registerSelectedPositionIds.set(initialIds);
    this.registerForm.markAsPristine();
    this.registerDirty.set(false);
    this.registerSubmitted.set(false);
    this.subView.set('register');
    void this.plantService.ensureVarieties();
  }

  /**
   * Retries loading active varieties from `PlantService`.
   *
   * @returns {Promise<void>} Completes when reload finishes.
   */
  public async retryVarieties(): Promise<void> {
    await this.plantService.reloadVarieties();
  }

  /**
   * Switches between `'AllEmptyInRow'` and `'SelectedPositions'` during registration (`UC-037`).
   *
   * @param {RegisterPlantsRegistrationMode} mode - Requested registration mode.
   * @returns {void}
   */
  public onRegisterModeChange(mode: RegisterPlantsRegistrationMode): void {
    if (this.registerModeSignal() !== mode) {
      this.registerDirty.set(true);
      const positions = this.registerForm.controls.positionIds;
      positions.markAsUntouched();
      positions.markAsPristine();
    }
    this.registerModeSignal.set(mode);
    this.registerForm.controls.mode.setValue(mode, { emitEvent: false });
    this.configureRegisterPositionValidators(mode);
    this.resetRegisterConflictState();
    this.clearRegisterServerFieldErrors(['mode', 'zoneId', 'rowId', 'positionIds']);
  }

  /**
   * Updates conditional validators for `statusEffectiveDate` and `statusReason` when initial status changes.
   *
   * @param {PlantLifecycleStatus} status - Selected initial plant lifecycle status.
   * @returns {void}
   */
  public onRegisterInitialStatusChange(status: PlantLifecycleStatus): void {
    if (this.registerInitialStatusSignal() !== status) {
      this.registerDirty.set(true);
      this.registerForm.controls.statusEffectiveDate.markAsUntouched();
      this.registerForm.controls.statusEffectiveDate.markAsPristine();
      this.registerForm.controls.statusReason.markAsUntouched();
      this.registerForm.controls.statusReason.markAsPristine();
    }
    this.registerInitialStatusSignal.set(status);
    this.registerForm.controls.initialStatus.setValue(status, { emitEvent: false });

    const effCtrl = this.registerForm.controls.statusEffectiveDate;
    const reasonCtrl = this.registerForm.controls.statusReason;

    if (status === 'Active') {
      effCtrl.clearValidators();
      effCtrl.reset(null, { emitEvent: false });
      reasonCtrl.clearValidators();
      reasonCtrl.reset('', { emitEvent: false });
    } else {
      effCtrl.setValidators([
        Validators.required,
        plantDateNotInFutureValidator,
        this.effectiveAfterPlantingValidator,
      ]);
      reasonCtrl.setValidators([
        requiredTrimmedValidator,
        Validators.maxLength(PLANT_LIMITS.reasonMaxLength),
      ]);
    }

    effCtrl.updateValueAndValidity({ emitEvent: false });
    reasonCtrl.updateValueAndValidity({ emitEvent: false });
    this.clearRegisterServerFieldErrors(['initialStatus', 'statusEffectiveDate', 'statusReason']);
  }

  /**
   * Sets checkbox/map selection state for a single position during plant registration (`UC-037`).
   *
   * @param {string} positionId - Target plant position identifier.
   * @param {boolean} checked - True to include position; false to exclude.
   * @returns {void}
   */
  public setRegisterPositionSelected(positionId: string, checked: boolean): void {
    const current = this.registerForm.controls.positionIds.value;
    const next = checked
      ? current.includes(positionId)
        ? current
        : [...current, positionId]
      : current.filter((id) => id !== positionId);
    this.setRegisterPositions(next, true);
  }

  /**
   * Toggles a clicked map position inside registration mode (`SelectedPositions`), ignoring
   * non-empty positions when user attempts bulk empty selection on the map.
   *
   * @param {string} positionId - Clicked plant position identifier on map.
   * @returns {void}
   */
  public toggleRegisterPositionFromMap(positionId: string): void {
    const pos = this.positions().find((p) => p.id === positionId);
    if (!pos) {
      return;
    }
    this.selectedPositionId.set(positionId);
    if (this.registerModeSignal() === 'AllEmptyInRow') {
      if (pos.hasPlant) {
        return;
      }
      this.onRegisterModeChange('SelectedPositions');
      this.setRegisterPositions([positionId], true);
      return;
    }
    const isChecked = this.registerSelectedPositionIds().includes(positionId);
    this.setRegisterPositionSelected(positionId, !isChecked);
  }

  /**
   * Selects all empty positions in the loaded row (up to 500 backend limit) for `SelectedPositions`.
   *
   * @returns {void}
   */
  public selectAllEmptyPositionsForRegister(): void {
    const emptyIds = this.emptyPositions()
      .slice(0, PLANT_LIMITS.maxBatchPositions)
      .map((p) => p.id);
    this.setRegisterPositions(emptyIds, true);
  }

  /**
   * Clears all checked positions in `SelectedPositions` registration mode.
   *
   * @returns {void}
   */
  public clearSelectedPositionsForRegister(): void {
    this.setRegisterPositions([], true);
  }

  /**
   * Validates and submits plant registration (`UC-037`), supporting optional `409` occupied confirmation.
   *
   * @param {boolean} [confirmRemaining=false] - True when confirming skipping occupied positions.
   * @param {string | null} [snapshotToken=null] - Server confirmation snapshot token.
   * @returns {Promise<void>} Completes when submission settles.
   */
  public async submitRegister(
    confirmRemaining = false,
    snapshotToken: string | null = null,
  ): Promise<void> {
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    if (!zoneId || !rowId || this.isSaving()) {
      return;
    }

    this.registerSubmitted.set(true);
    this.registerForm.markAllAsTouched();
    this.registerErrorKey.set(null);
    this.registerTraceId.set(null);
    this.registerFieldErrors.set({});
    this.registerUnmappedErrors.set([]);

    if (!confirmRemaining) {
      this.occupiedDialogVisible.set(false);
      this.occupiedConfirmation.set(null);
      this.requiresReplacementPositionIds.set([]);
    }

    this.configureRegisterPositionValidators(this.registerModeSignal());
    if (this.registerForm.invalid) {
      return;
    }

    const raw = this.registerForm.getRawValue();
    if (!raw.varietyId || !raw.plantingDate) {
      return;
    }

    const gen = this.contextGeneration;
    const epoch = this.authService.sessionEpoch();
    const attempt = ++this.positionMutationAttempt;
    const payload = toRegisterPlantsRequest({
      mode: raw.mode,
      zoneId,
      rowId,
      positionIds: raw.positionIds,
      varietyId: raw.varietyId,
      plantingDate: raw.plantingDate,
      initialStatus: raw.initialStatus,
      statusEffectiveDate: raw.statusEffectiveDate,
      statusReason: raw.statusReason,
      notes: raw.notes,
      confirmRemaining,
      confirmationSnapshotToken: snapshotToken,
    });

    const result = await this.plantService.registerPlants(payload, this.owns);
    if (!this.owns() || gen !== this.contextGeneration) {
      return;
    }

    if (!result.ok) {
      if (result.error.kind === 'discarded' || result.error.kind === 'orchardNotFound') {
        return;
      }

      if (
        result.error.kind === 'occupiedConfirmationRequired' &&
        result.error.occupiedConfirmation
      ) {
        this.occupiedConfirmation.set(result.error.occupiedConfirmation);
        this.occupiedDialogVisible.set(true);
        return;
      }

      if (result.error.kind === 'positionRequiresReplacement') {
        this.occupiedDialogVisible.set(false);
        this.occupiedConfirmation.set(null);
        this.requiresReplacementPositionIds.set([
          ...(result.error.requiresReplacementPositionIds ?? []),
        ]);
        this.registerErrorKey.set(result.error.messageKey);
        this.registerTraceId.set(result.error.traceId ?? null);
        if (!result.globallyHandled) this.notifyPlantFailureToast(result.error);
        return;
      }

      if (
        result.error.kind === 'staleConfirmationSnapshot' ||
        result.error.kind === 'allPositionsOccupied'
      ) {
        this.occupiedDialogVisible.set(false);
        this.occupiedConfirmation.set(null);
        this.registerErrorKey.set(result.error.messageKey);
        this.registerTraceId.set(result.error.traceId ?? null);
        if (!result.globallyHandled) this.notifyPlantFailureToast(result.error);
        await this.reloadPositions();
        return;
      }

      this.occupiedDialogVisible.set(false);
      this.registerFieldErrors.set(result.error.fieldErrors);
      this.registerUnmappedErrors.set(result.error.unmappedErrors);
      this.registerErrorKey.set(result.error.messageKey);
      this.registerTraceId.set(result.error.traceId ?? null);
      if (!result.error.uncertain && result.error.unmappedErrors.length === 0) {
        this.registerErrorKey.set(null);
        this.registerTraceId.set(null);
        if (!result.globallyHandled) {
          this.modalToast.show({
            key: this.resolveFailureToastDetailKey(result.error),
            traceId: result.error.traceId,
            messages: this.messageService,
            owns: () =>
              this.owns() &&
              gen === this.contextGeneration &&
              epoch === this.authService.sessionEpoch() &&
              attempt === this.positionMutationAttempt &&
              this.subView() === 'register',
          });
        }
      }
      return;
    }

    this.registerForm.markAsPristine();
    this.registerDirty.set(false);
    this.occupiedDialogVisible.set(false);
    this.occupiedConfirmation.set(null);
    this.requiresReplacementPositionIds.set([]);
    this.registrationResult.set(result.value);
    this.notifySuccess('Success', 'Plants registered successfully.');
    await this.reloadPositions();
  }

  /**
   * Confirms skipping occupied positions and resubmits registration with `confirmationSnapshotToken`.
   *
   * @returns {Promise<void>} Completes when resubmission settles.
   */
  public async confirmSkipOccupied(): Promise<void> {
    const token = this.occupiedConfirmation()?.confirmationSnapshotToken ?? null;
    if (!token || this.isSaving()) {
      return;
    }
    await this.submitRegister(true, token);
  }

  /**
   * Closes the `409` occupied positions confirmation modal without clearing form inputs.
   *
   * @returns {void}
   */
  public cancelSkipOccupied(): void {
    if (!this.isSaving()) {
      this.occupiedDialogVisible.set(false);
      this.occupiedConfirmation.set(null);
    }
  }

  /**
   * Prepares another batch registration from the completed summary banner.
   *
   * @returns {void}
   */
  public startAnotherRegistration(): void {
    this.registrationResult.set(null);
    this.registerSubmitted.set(false);
    this.resetRegisterConflictState();
    this.setRegisterPositions([], false);
    this.registerForm.controls.notes.setValue('', { emitEvent: false });
    this.registerForm.controls.statusReason.setValue('', { emitEvent: false });
    this.registerForm.markAsPristine();
    this.registerDirty.set(false);
  }

  /**
   * Resolves validation or server field error translation key for `registerForm`.
   *
   * @param {string} field - Form control key.
   * @returns {string | null} Translation key or null when valid.
   */
  public getRegisterFieldErrorKey(
    field:
      | 'mode'
      | 'positionIds'
      | 'varietyId'
      | 'plantingDate'
      | 'initialStatus'
      | 'statusEffectiveDate'
      | 'statusReason'
      | 'notes',
  ): string | null {
    const ctrl = this.registerForm.controls[field];
    if ((ctrl.touched || ctrl.dirty) && ctrl.errors) {
      if (ctrl.errors['required'] || ctrl.errors['requiredTrimmed']) {
        switch (field) {
          case 'mode':
            return 'Registration mode is required.';
          case 'positionIds':
            return 'Select at least one plant position.';
          case 'varietyId':
            return 'Select a plant variety.';
          case 'plantingDate':
            return 'Planting date is required.';
          case 'initialStatus':
            return 'Initial status is required.';
          case 'statusEffectiveDate':
            return 'Status effective date is required.';
          case 'statusReason':
            return 'Status reason is required.';
          default:
            return 'This field is required.';
        }
      }
      if (ctrl.errors['futureDate']) {
        return field === 'statusEffectiveDate'
          ? 'Status effective date cannot be in the future.'
          : 'Planting date cannot be in the future.';
      }
      if (ctrl.errors['beforePlantingDate']) {
        return 'Status effective date cannot be earlier than the planting date.';
      }
      if (ctrl.errors['duplicatePositionIds']) {
        return 'Duplicate positions are not allowed.';
      }
      if (ctrl.errors['maxPositionsExceeded']) {
        return 'At most 500 positions can be registered in one request.';
      }
      if (ctrl.errors['maxlength']) {
        return field === 'statusReason'
          ? 'Status reason cannot exceed 500 characters.'
          : 'Notes cannot exceed 500 characters.';
      }
    }
    return this.registerFieldErrors()[field] ?? null;
  }

  /**
   * Switches sub-view to `'history'` and loads `PlantPositionHistoryDto` (`UC-043`) plus active
   * occupant detail (`UC-040`) when applicable. Automatically invokes `onLocationResolved` when the
   * response location identifies a parent `(zoneId, rowId)`.
   *
   * @param {string} positionId - Plant position UUID to inspect.
   * @param {OpenPositionHistoryOptions} [options] - Optional location sync callback for deep links.
   * @returns {Promise<void>} Resolves once history and optional occupant detail finish loading.
   */
  public async openHistory(
    positionId: string,
    options?: OpenPositionHistoryOptions,
  ): Promise<void> {
    if (this.isSaving() || !positionId.trim()) {
      return;
    }

    this.resetSubWorkflowsState();
    this.selectedPositionId.set(positionId);
    this.subView.set('history');
    this.historyInvalidId.set(false);
    void this.plantService.ensureVarieties();

    await this.loadHistoryInternal(positionId, false, options);
  }

  /**
   * Surfaces invalid position ID state inside `'history'` sub-view after an invalid legacy redirect
   * without calling backend endpoints.
   *
   * @returns {void}
   */
  public showInvalidDeepLinkPositionHistory(): void {
    this.resetSubWorkflowsState();
    this.selectedPositionId.set(null);
    this.historyInvalidId.set(true);
    this.subView.set('history');
  }

  /**
   * Retries reloading the currently selected position history and active plant detail.
   *
   * @returns {Promise<void>} Completes when retry finishes.
   */
  public async retryHistory(): Promise<void> {
    const posId = this.selectedPositionId();
    if (!posId) {
      return;
    }
    await this.loadHistoryInternal(posId, false);
  }

  /**
   * Retries fetching `PlantDetailDto` for the active occupant plant in Branch A (`UC-040`).
   *
   * @returns {Promise<void>} Completes when detail retry finishes.
   */
  public async retryActivePlantDetail(): Promise<void> {
    const activeItem = this.history()?.plants.find((p) => p.lifecycleStatus === 'Active');
    if (activeItem) {
      await this.loadActivePlantDetail(activeItem.plantId);
    }
  }

  /**
   * Expands the Replace Plant form (`UC-040`) cleanly (`isDirty() === false`) inside `'history'`.
   *
   * @returns {void}
   */
  public openReplaceForm(): void {
    const branch = this.replaceBranch();
    if (branch.kind === 'emptyPosition' || this.isHistoryPositionDeleted() || this.isSaving()) {
      return;
    }

    this.replaceSubmitted.set(false);
    this.replaceErrorKey.set(null);
    this.replaceTraceId.set(null);
    this.replaceFieldErrors.set({});
    this.replaceUnmappedErrors.set([]);
    this.openTasksConfirmation.set(null);
    this.openTasksDialogVisible.set(false);

    this.configureReplaceReasonValidator(branch.kind);
    this.replaceForm.reset(
      {
        varietyId: null,
        plantingDate: todayVietnamMaxDate(),
        reason: '',
      },
      { emitEvent: false },
    );
    this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
    this.replaceForm.markAsPristine();
    this.replaceDirty.set(false);
    this.replaceExpanded.set(true);
    void this.plantService.ensureVarieties();
  }

  /**
   * Collapses the Replace Plant form cleanly without closing the position history view.
   *
   * @returns {void}
   */
  public cancelReplaceForm(): void {
    if (this.isSaving()) {
      return;
    }
    this.replaceExpanded.set(false);
    this.replaceForm.markAsPristine();
    this.replaceDirty.set(false);
    this.replaceSubmitted.set(false);
    this.replaceErrorKey.set(null);
    this.replaceTraceId.set(null);
    this.replaceFieldErrors.set({});
    this.replaceUnmappedErrors.set([]);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.deletePositionDialogVisible.set(false);
    this.pendingDeletePosition.set(null);
    this.deletePositionError.set(null);
    this.clearRowDialogVisible.set(false);
    this.clearRowError.set(null);
  }

  /**
   * Submits `POST /api/plants/positions/{positionId}/replacements` (`UC-040`).
   * Handles Branch A vs Branch B tokens, `409 Plant.OpenTasksNotConfirmed`, and conflict reloads.
   *
   * @param {string | null} [confirmedOpenTasksVersion=null] - Confirmed open tasks concurrency version.
   * @returns {Promise<void>} Resolves once replacement mutation and reload settle.
   */
  public async submitReplace(confirmedOpenTasksVersion: string | null = null): Promise<void> {
    const posId = this.selectedPositionId();
    const branch = this.replaceBranch();
    if (
      !posId ||
      branch.kind === 'emptyPosition' ||
      this.isHistoryPositionDeleted() ||
      this.isSaving()
    ) {
      return;
    }
    if (branch.kind === 'activePlant' && !branch.rowVersion) {
      return;
    }

    this.configureReplaceReasonValidator(branch.kind);
    this.replaceSubmitted.set(true);
    this.replaceErrorKey.set(null);
    this.replaceTraceId.set(null);
    this.replaceFieldErrors.set({});
    this.replaceUnmappedErrors.set([]);
    this.replaceForm.markAllAsTouched();

    if (this.replaceForm.invalid) {
      return;
    }

    const raw = this.replaceForm.getRawValue();
    if (!raw.varietyId || !raw.plantingDate) {
      return;
    }

    const gen = this.contextGeneration;
    const epoch = this.authService.sessionEpoch();
    const attempt = ++this.positionMutationAttempt;
    const body =
      branch.kind === 'activePlant'
        ? toReplacePlantRequest({
            currentPlantId: branch.activePlantId,
            rowVersion: branch.rowVersion,
            varietyId: raw.varietyId,
            plantingDate: raw.plantingDate,
            reason: raw.reason,
            confirmedOpenTasksVersion,
          })
        : toReplacePlantRequest({
            currentPlantId: null,
            rowVersion: null,
            varietyId: raw.varietyId,
            plantingDate: raw.plantingDate,
            reason: raw.reason,
            confirmedOpenTasksVersion: null,
          });

    const res = await this.plantService.replacePlant(posId, body, this.owns);
    if (!this.owns() || gen !== this.contextGeneration) {
      return;
    }

    if (!res.ok) {
      const err = res.error;
      if (err.kind === 'discarded' || err.kind === 'orchardNotFound') {
        return;
      }
      if (err.kind === 'openTasksNotConfirmed' && err.openTasksConfirmation) {
        this.openTasksConfirmation.set(err.openTasksConfirmation);
        this.openTasksDialogVisible.set(true);
        return;
      }

      this.openTasksDialogVisible.set(false);
      this.openTasksConfirmation.set(null);
      this.replaceFieldErrors.set(err.fieldErrors);
      this.replaceUnmappedErrors.set(err.unmappedErrors);
      this.replaceErrorKey.set(err.messageKey);
      this.replaceTraceId.set(err.traceId ?? null);
      if (
        !err.uncertain &&
        err.unmappedErrors.length === 0 &&
        err.kind !== 'currentPlantChanged' &&
        err.kind !== 'conflict' &&
        err.kind !== 'noPlantToReplace' &&
        err.kind !== 'activePlantAlreadyExistsAtPosition'
      ) {
        this.replaceErrorKey.set(null);
        this.replaceTraceId.set(null);
        if (!res.globallyHandled) {
          this.modalToast.show({
            key: this.resolveFailureToastDetailKey(err),
            traceId: err.traceId,
            messages: this.messageService,
            owns: () =>
              this.owns() &&
              gen === this.contextGeneration &&
              epoch === this.authService.sessionEpoch() &&
              attempt === this.positionMutationAttempt &&
              this.selectedPositionId() === posId,
          });
        }
      }

      if (
        err.kind === 'currentPlantChanged' ||
        err.kind === 'conflict' ||
        err.kind === 'noPlantToReplace' ||
        err.kind === 'activePlantAlreadyExistsAtPosition'
      ) {
        await Promise.all([this.loadHistoryInternal(posId, true), this.reloadPositions()]);
      }
      return;
    }

    this.replaceForm.markAsPristine();
    this.replaceDirty.set(false);
    this.replaceExpanded.set(false);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.deletePositionDialogVisible.set(false);
    this.pendingDeletePosition.set(null);
    this.deletePositionError.set(null);
    this.clearRowDialogVisible.set(false);
    this.clearRowError.set(null);
    this.notifySuccess('Success', 'Plant replaced successfully.');

    await Promise.all([this.loadHistoryInternal(posId, true), this.reloadPositions()]);
  }

  /**
   * Dismisses the `409 Plant.OpenTasksNotConfirmed` modal without submitting replacement.
   *
   * @returns {void}
   */
  public dismissOpenTasksDialog(): void {
    if (!this.isSaving()) {
      this.openTasksDialogVisible.set(false);
      this.openTasksConfirmation.set(null);
    }
  }

  /**
   * Resolves validation or server field error translation key for `replaceForm`.
   *
   * @param {'varietyId' | 'plantingDate' | 'reason'} field - Replacement form field name.
   * @returns {string | null} Translation key or null when valid.
   */
  public getReplaceFieldErrorKey(field: 'varietyId' | 'plantingDate' | 'reason'): string | null {
    const ctrl = this.replaceForm.controls[field];
    if ((ctrl.touched || this.replaceSubmitted()) && ctrl.errors) {
      if (ctrl.errors['required'] || ctrl.errors['requiredTrimmed']) {
        if (field === 'varietyId') {
          return 'Select a plant variety.';
        }
        if (field === 'plantingDate') {
          return 'Planting date is required.';
        }
        return 'Replacement reason is required when replacing an active plant.';
      }
      if (ctrl.errors['futureDate']) {
        return 'Planting date cannot be in the future.';
      }
      if (ctrl.errors['beforeMinReplaceDate']) {
        return this.replaceBranch().kind === 'activePlant'
          ? 'Replacement planting date cannot be earlier than the active plant planting date.'
          : 'Replacement planting date cannot be earlier than the previous plant status effective date.';
      }
      if (ctrl.errors['maxlength']) {
        return 'Replacement reason must not exceed 500 characters.';
      }
    }
    return this.replaceFieldErrors()[field] ?? null;
  }

  /**
   * Resolves `#code` human-friendly position label for banners and lists.
   *
   * @param {string} positionId - Plant position UUID.
   * @returns {string} `#positionCode` when loaded, else raw UUID.
   */
  public displayPositionLabel(positionId: string): string {
    const match = this.positions().find((p) => p.id === positionId);
    return match ? `#${match.positionCode}` : positionId;
  }

  /**
   * Opens confirmation dialog to delete an individual plant position.
   * Guards against deleting a position currently occupied by an active plant.
   *
   * @param {string} positionId - Plant position UUID to delete.
   * @returns {void}
   */
  public requestDeletePosition(positionId: string): void {
    if (this.isSaving()) {
      return;
    }
    const target = this.positions().find((p) => p.id === positionId);
    if (!target || target.hasPlant || !target.rowVersion) {
      return;
    }
    this.deletePositionError.set(null);
    this.pendingDeletePosition.set(target);
    this.deletePositionDialogVisible.set(true);
  }

  /**
   * Dismisses the single-position deletion confirmation modal cleanly.
   *
   * @returns {void}
   */
  public cancelDeletePosition(): void {
    if (this.isSaving()) {
      return;
    }
    this.deletePositionDialogVisible.set(false);
    this.pendingDeletePosition.set(null);
    this.deletePositionError.set(null);
  }

  /**
   * Executes hybrid position deletion (`PlantPositions_DeletePosition`).
   * Distinguishes `HardDeleted` vs `SoftDeleted` outcomes in user feedback and refreshes row positions.
   *
   * @returns {Promise<DeletePlantPositionResponseDto | null>} Server summary on success, else null.
   */
  public async confirmDeletePosition(): Promise<DeletePlantPositionResponseDto | null> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    const target = this.pendingDeletePosition();
    if (!orchardId || !zoneId || !rowId || !target?.rowVersion || this.isSaving()) {
      return null;
    }

    const gen = this.contextGeneration;
    const attempt = ++this.deleteAttempt;
    this._isSaving.set(true);
    this.deletePositionError.set(null);

    const res = await this.positionService.deletePosition(
      orchardId,
      zoneId,
      rowId,
      target.id,
      target.rowVersion,
      this.owns,
    );

    if (!this.owns() || gen !== this.contextGeneration) {
      this._isSaving.set(false);
      return null;
    }

    this._isSaving.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return null;
      }
      const failure = res.error;
      if (failure.uncertain || failure.kind === 'conflict' || failure.kind === 'notFound') {
        this.deletePositionError.set(failure.messageKey);
      } else if (!res.globallyHandled) {
        this.modalToast.show({
          key: this.resolveFailureToastDetailKey(failure),
          traceId: failure.traceId,
          messages: this.messageService,
          owns: () =>
            this.owns() &&
            gen === this.contextGeneration &&
            attempt === this.deleteAttempt &&
            this.deletePositionDialogVisible() &&
            this.pendingDeletePosition() === target,
        });
      }
      if (res.error.kind === 'conflict' || res.error.kind === 'notFound') {
        await this.reloadPositions();
      }
      return null;
    }

    this.deletePositionDialogVisible.set(false);
    this.pendingDeletePosition.set(null);
    this.deletePositionError.set(null);
    if (this.selectedPositionId() === target.id) {
      this.selectedPositionId.set(null);
    }
    if (this.subView() === 'history') {
      this.cancelActiveWorkflow();
    }

    const detailKey =
      res.value.deletionMode === 'SoftDeleted'
        ? 'Plant position removed from map; historical plant records are preserved.'
        : 'Plant position permanently deleted.';
    this.notifySuccess('Success', detailKey);
    await this.reloadPositions();
    return res.value;
  }

  /**
   * Opens confirmation dialog to clear all plant positions from the active planting row.
   *
   * @returns {void}
   */
  public requestClearRowPositions(): void {
    if (this.isSaving() || this.positions().length === 0 || this.hasAnyPlantedPosition()) {
      return;
    }
    this.clearRowError.set(null);
    this.clearRowDialogVisible.set(true);
  }

  /**
   * Dismisses the clear-all-positions confirmation dialog cleanly.
   *
   * @returns {void}
   */
  public cancelClearRowPositions(): void {
    if (this.isSaving()) {
      return;
    }
    this.clearRowDialogVisible.set(false);
    this.clearRowError.set(null);
  }

  /**
   * Clears all configured positions on the selected planting row (`PlantPositions_ClearRowPositions`).
   *
   * @param {string} rowVersion - Latest optimistic concurrency token of the planting row.
   * @returns {Promise<ClearRowPositionsResponseDto | null>} Server clear result or null.
   */
  public async confirmClearRowPositions(
    rowVersion: string,
  ): Promise<ClearRowPositionsResponseDto | null> {
    const orchardId = this.currentOrchardId();
    const zoneId = this.selectedZoneId();
    const rowId = this.selectedRowId();
    if (!orchardId || !zoneId || !rowId || !rowVersion.trim() || this.isSaving()) {
      return null;
    }

    const gen = this.contextGeneration;
    this._isSaving.set(true);
    this.clearRowError.set(null);

    const res = await this.positionService.clearRowPositions(
      orchardId,
      zoneId,
      rowId,
      rowVersion.trim(),
      this.owns,
    );

    if (!this.owns() || gen !== this.contextGeneration) {
      this._isSaving.set(false);
      return null;
    }

    this._isSaving.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return null;
      }
      this.clearRowError.set(res.error.messageKey);
      if (!res.globallyHandled) this.notifyPositionFailureToast(res.error);
      if (res.error.kind === 'conflict' || res.error.kind === 'businessConflict') {
        await this.reloadPositions();
      }
      return null;
    }

    this.clearRowDialogVisible.set(false);
    this.clearRowError.set(null);
    this.selectedPositionId.set(null);
    this.positions.set([]);
    this.loadedRowPositionsSnapshot.set({ orchardId, rowId, positions: [] });
    const summary = this.translate.instant('Success') || 'Success';
    const detail =
      this.translate.instant('Cleared {{count}} plant position(s) from the row.', {
        count: res.value.deletedCount,
      }) || `Cleared ${res.value.deletedCount} plant position(s) from the row.`;
    this.messageService.add({ severity: 'success', summary, detail });
    return res.value;
  }

  /**
   * Fetches physical positions for `(orchardId, zoneId, rowId)` with token & context guards.
   *
   * @param {string} orchardId - Active member orchard UUID.
   * @param {string} zoneId - Selected zone UUID.
   * @param {string} rowId - Selected planting row UUID.
   * @returns {Promise<boolean>} True if positions loaded cleanly; false otherwise.
   */
  private async fetchRowPositions(
    orchardId: string,
    zoneId: string,
    rowId: string,
  ): Promise<boolean> {
    const token = ++this.positionsLoadToken;
    const gen = this.contextGeneration;
    this.isLoading.set(true);
    this.loadError.set(null);
    this.loadTraceId.set(null);

    const res = await this.positionService.getPositions(orchardId, zoneId, rowId, this.owns);

    if (
      !this.owns() ||
      gen !== this.contextGeneration ||
      token !== this.positionsLoadToken ||
      this.currentOrchardId() !== orchardId ||
      this.selectedZoneId() !== zoneId ||
      this.selectedRowId() !== rowId
    ) {
      return false;
    }

    this.isLoading.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded') {
        return false;
      }
      this.positions.set([]);
      this.loadError.set(res.error.messageKey);
      this.loadTraceId.set(res.error.traceId ?? null);
      return false;
    }

    const sorted = sortPositionsByCode(res.value.positions);
    this.positions.set(sorted);
    this.loadedRowPositionsSnapshot.set({ orchardId, rowId, positions: sorted });

    const currentSelected = this.selectedPositionId();
    if (
      currentSelected &&
      this.subView() !== 'history' &&
      !sorted.some((p) => p.id === currentSelected)
    ) {
      this.selectedPositionId.set(null);
    }
    return true;
  }

  /**
   * Loads `PlantPositionHistoryDto` (`UC-043`) and optionally syncs parent `(zoneId, rowId)` scope.
   *
   * @param {string} positionId - Plant position UUID.
   * @param {boolean} preserveExisting - Retains current history snapshot while refreshing.
   * @param {OpenPositionHistoryOptions} [options] - Optional location resolution callback.
   * @returns {Promise<void>} Resolves once history and optional active plant detail settle.
   */
  private async loadHistoryInternal(
    positionId: string,
    preserveExisting: boolean,
    options?: OpenPositionHistoryOptions,
  ): Promise<void> {
    const token = ++this.historyLoadToken;
    const gen = this.contextGeneration;
    if (!preserveExisting || this.history() === null) {
      this.historyLoading.set(true);
    }
    this.historyError.set(null);
    this.historyNotFound.set(false);
    this.activeDetailErrorKey.set(null);

    const res = await this.plantService.getPositionHistory(positionId, this.owns);
    if (
      !this.owns() ||
      gen !== this.contextGeneration ||
      token !== this.historyLoadToken ||
      this.selectedPositionId() !== positionId
    ) {
      return;
    }

    this.historyLoading.set(false);
    if (!res.ok) {
      if (res.error.kind === 'discarded' || res.error.kind === 'orchardNotFound') {
        return;
      }
      if (res.error.kind === 'notFound') {
        this.history.set(null);
        this.historyNotFound.set(true);
        return;
      }
      this.historyError.set(res.error);
      return;
    }

    this.history.set(res.value);

    const locZoneId = res.value.location?.zoneId;
    const locRowId = res.value.location?.rowId;
    const orchardId = this.currentOrchardId() ?? this.contextService.orchardId();
    if (
      locZoneId &&
      locRowId &&
      (this.selectedZoneId() !== locZoneId || this.selectedRowId() !== locRowId)
    ) {
      if (options?.onLocationResolved) {
        await options.onLocationResolved(locZoneId, locRowId);
      } else if (orchardId) {
        this.currentOrchardId.set(orchardId);
        this.selectedZoneId.set(locZoneId);
        this.selectedRowId.set(locRowId);
        await this.fetchRowPositions(orchardId, locZoneId, locRowId);
      }
    }

    if (
      !this.owns() ||
      token !== this.historyLoadToken ||
      this.selectedPositionId() !== positionId
    ) {
      return;
    }

    const activeItem = res.value.plants.find((p) => p.lifecycleStatus === 'Active');
    if (activeItem) {
      this.configureReplaceReasonValidator('activePlant');
      await this.loadActivePlantDetail(activeItem.plantId);
    } else {
      this.activeDetailToken++;
      this.activePlantDetail.set(null);
      this.activeDetailLoading.set(false);
      this.configureReplaceReasonValidator(
        res.value.plantCount === 0 ? 'emptyPosition' : 'endedPosition',
      );
    }
    this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Fetches full detail (`rowVersion`, `plantingDate`) of the active occupant plant in Branch A (`UC-040`).
   *
   * @param {string} activePlantId - Active plant UUID.
   * @returns {Promise<void>} Completes once active detail finishes loading.
   */
  private async loadActivePlantDetail(activePlantId: string): Promise<void> {
    const token = ++this.activeDetailToken;
    this.activeDetailLoading.set(true);
    this.activeDetailErrorKey.set(null);

    const res = await this.plantService.getById(activePlantId, this.owns);
    if (!this.owns() || token !== this.activeDetailToken) {
      return;
    }
    this.activeDetailLoading.set(false);
    if (res.ok) {
      this.activePlantDetail.set(res.value);
      this.replaceForm.controls.plantingDate.updateValueAndValidity({ emitEvent: false });
      return;
    }
    if (res.error.kind !== 'discarded' && res.error.kind !== 'orchardNotFound') {
      this.activeDetailErrorKey.set(res.error.messageKey);
    }
  }

  /**
   * Resets all transient sub-workflow state (configure, coordinates, register, history/replace).
   *
   * @returns {void}
   */
  private resetSubWorkflowsState(): void {
    this.previewResponse.set(null);
    this.isPreviewLoading.set(false);
    this.configureDirty.set(false);
    this.configureSubmitted.set(false);
    this.configureError.set(null);
    this.configureTraceId.set(null);
    this.configureFieldErrors.set({});
    this.configureUnmappedErrors.set([]);

    this.draftLongitude.set(null);
    this.draftLatitude.set(null);
    this.snapToRow.set(true);
    this.coordInitialLon.set(null);
    this.coordInitialLat.set(null);
    this.coordRowVersion.set(null);
    this.coordSubmitted.set(false);
    this.coordError.set(null);
    this.coordTraceId.set(null);
    this.coordFieldErrors.set({});
    this.coordUnmappedErrors.set([]);

    this.resetRegisterConflictState();
    this.registrationResult.set(null);
    this.registerSubmitted.set(false);
    this.registerDirty.set(false);
    this.registerSelectedPositionIds.set([]);
    this.registerForm.reset(
      {
        mode: 'AllEmptyInRow',
        positionIds: [],
        varietyId: null,
        plantingDate: todayVietnamMaxDate(),
        initialStatus: 'Active',
        statusEffectiveDate: null,
        statusReason: '',
        notes: '',
      },
      { emitEvent: false },
    );
    this.registerForm.markAsPristine();

    this.historyLoadToken++;
    this.activeDetailToken++;
    this.history.set(null);
    this.historyLoading.set(false);
    this.historyNotFound.set(false);
    this.historyInvalidId.set(false);
    this.historyError.set(null);
    this.activePlantDetail.set(null);
    this.activeDetailLoading.set(false);
    this.activeDetailErrorKey.set(null);

    this.replaceExpanded.set(false);
    this.replaceDirty.set(false);
    this.replaceSubmitted.set(false);
    this.replaceErrorKey.set(null);
    this.replaceTraceId.set(null);
    this.replaceFieldErrors.set({});
    this.replaceUnmappedErrors.set([]);
    this.openTasksDialogVisible.set(false);
    this.openTasksConfirmation.set(null);
    this.deletePositionDialogVisible.set(false);
    this.pendingDeletePosition.set(null);
    this.deletePositionError.set(null);
    this.clearRowDialogVisible.set(false);
    this.clearRowError.set(null);
    this.replaceForm.reset(
      {
        varietyId: null,
        plantingDate: todayVietnamMaxDate(),
        reason: '',
      },
      { emitEvent: false },
    );
    this.replaceForm.markAsPristine();
  }

  /**
   * Configures `positionIds` batch validators according to active registration mode (`UC-037`).
   *
   * @param {RegisterPlantsRegistrationMode} mode - Selected registration mode.
   * @returns {void}
   */
  private configureRegisterPositionValidators(mode: RegisterPlantsRegistrationMode): void {
    const ctrl = this.registerForm.controls.positionIds;
    if (mode === 'SelectedPositions') {
      ctrl.setValidators([selectedPositionIdsValidator()]);
    } else {
      ctrl.clearValidators();
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Reconfigures `reason` validator on `replaceForm` for Branch A (required) vs Branch B (optional).
   *
   * @param {PlantReplaceBranch['kind']} branchKind - Active replacement branch kind.
   * @returns {void}
   */
  private configureReplaceReasonValidator(branchKind: PlantReplaceBranch['kind']): void {
    const ctrl = this.replaceForm.controls.reason;
    if (branchKind === 'activePlant') {
      ctrl.setValidators([
        requiredTrimmedValidator,
        Validators.maxLength(PLANT_LIMITS.reasonMaxLength),
      ]);
    } else {
      ctrl.setValidators([Validators.maxLength(PLANT_LIMITS.reasonMaxLength)]);
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Updates selected registration `positionIds` array and signal consistently.
   *
   * @param {readonly string[]} ids - Next selected position UUIDs.
   * @param {boolean} markDirty - Whether to flag form dirty.
   * @returns {void}
   */
  private setRegisterPositions(ids: readonly string[], markDirty: boolean): void {
    this.registerForm.controls.positionIds.setValue([...ids], { emitEvent: false });
    this.registerSelectedPositionIds.set([...ids]);
    this.registerForm.controls.positionIds.updateValueAndValidity({ emitEvent: false });
    this.resetRegisterConflictState();
    this.clearRegisterServerFieldErrors(['positionIds']);
    if (markDirty) {
      this.registerDirty.set(true);
      this.registerForm.controls.positionIds.markAsDirty();
    }
  }

  /**
   * Clears transient `409` occupied confirmation & replacement conflict banners for registration.
   *
   * @returns {void}
   */
  private resetRegisterConflictState(): void {
    this.occupiedDialogVisible.set(false);
    this.occupiedConfirmation.set(null);
    this.requiresReplacementPositionIds.set([]);
    this.registerErrorKey.set(null);
    this.registerTraceId.set(null);
    this.registerFieldErrors.set({});
    this.registerUnmappedErrors.set([]);
  }

  /**
   * Applies configure preview/commit failure details onto coordinator state.
   *
   * @param {OrchardPositionFailure} failure - Normalized error descriptor.
   * @returns {void}
   */
  private applyConfigureFailure(failure: OrchardPositionFailure): void {
    this.configureError.set(failure.messageKey);
    this.configureTraceId.set(failure.traceId ?? null);
    this.configureFieldErrors.set(failure.fieldErrors);
    this.configureUnmappedErrors.set(failure.unmappedErrors);
  }

  /**
   * Clears specified field keys from coordinate-correction server errors.
   *
   * @param {readonly string[]} fields - Keys to remove.
   * @returns {void}
   */
  private clearCoordFieldErrors(fields: readonly string[]): void {
    const current = this.coordFieldErrors();
    let changed = false;
    const next: Record<string, string> = { ...current };
    for (const key of fields) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this.coordFieldErrors.set(next);
    }
  }

  /**
   * Clears specified field keys from registration server errors.
   *
   * @param {readonly string[]} fields - Keys to remove.
   * @returns {void}
   */
  private clearRegisterServerFieldErrors(fields: readonly string[]): void {
    const current = this.registerFieldErrors();
    let changed = false;
    const next: Record<string, string> = { ...current };
    for (const key of fields) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this.registerFieldErrors.set(next);
    }
  }

  /**
   * Clears specified field keys from replacement server errors.
   *
   * @param {readonly string[]} fields - Keys to remove.
   * @returns {void}
   */
  private clearReplaceServerFieldErrors(fields: readonly string[]): void {
    const current = this.replaceFieldErrors();
    let changed = false;
    const next: Record<string, string> = { ...current };
    for (const key of fields) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this.replaceFieldErrors.set(next);
    }
  }

  /**
   * Returns today's calendar maximum date bound in Vietnam timezone (`UTC+7`).
   *
   * @returns {Date} Today's max Date instance.
   */
  public getTodayVietnamMaxDate(): Date {
    return todayVietnamMaxDate();
  }

  /**
   * Formats a `YYYY-MM-DD` calendar string (`DD/MM/YYYY`) for presenter templates.
   *
   * @param {string | null | undefined} value - Calendar date string.
   * @returns {string} Formatted calendar display string.
   */
  public formatDateDisplay(value: string | null | undefined): string {
    return formatCalendarDateDisplay(value);
  }

  /**
   * Resolves PrimeNG tag display metadata for a plant lifecycle status.
   *
   * @param {PlantLifecycleStatus} status - Plant lifecycle status.
   * @returns {{ severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast'; labelKey: string }} Tag metadata.
   */
  public resolveLifecycleDisplay(status: PlantLifecycleStatus) {
    return resolvePlantLifecycleDisplay(status);
  }

  /**
   * Emits a localized success toast notification via PrimeNG `MessageService`.
   *
   * @param {string} summaryKey - Translation key for toast summary.
   * @param {string} detailKey - Translation key for toast body detail.
   * @returns {void}
   */
  private notifySuccess(summaryKey: string, detailKey: string): void {
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant(summaryKey) || summaryKey,
      detail: this.translate.instant(detailKey) || detailKey,
    });
  }

  /**
   * Resolves the most actionable failure message key (field validation message first) for toast body display.
   *
   * @param {object} failure - Normalized position or plant failure descriptor.
   * @returns {string} Translation key for toast detail.
   */
  private resolveFailureToastDetailKey(failure: {
    readonly kind: string;
    readonly messageKey: string;
    readonly fieldErrors: Readonly<Record<string, string>>;
    readonly unmappedErrors: readonly string[];
  }): string {
    if (failure.kind === 'validation') {
      const firstFieldErr = Object.values(failure.fieldErrors)[0];
      if (firstFieldErr) {
        return firstFieldErr;
      }
      if (failure.unmappedErrors[0]) {
        return failure.unmappedErrors[0];
      }
    }
    return failure.messageKey;
  }

  /**
   * Emits a localized error toast notification via PrimeNG `MessageService`.
   *
   * @param {string} detailKey - Translation key for toast body detail.
   * @returns {void}
   */
  private emitErrorToast(detailKey: string): void {
    const summary = this.translate.instant('Error') || 'Error';
    const detail = this.translate.instant(detailKey) || detailKey;
    this.messageService.add({
      severity: 'error',
      summary,
      detail,
    });
  }

  /**
   * Emits an error toast for feature-handled `400`/`404`/`409` position failures (`FEATURE_FORM_ERRORS = true`),
   * skipping errors already handled globally by `errorInterceptor` or discarded due to stale context.
   *
   * @param {OrchardPositionFailure} failure - Normalized position failure payload.
   * @returns {void}
   */
  private notifyPositionFailureToast(failure: OrchardPositionFailure): void {
    if (
      failure.kind === 'discarded' ||
      failure.kind === 'forbidden' ||
      failure.kind === 'error' ||
      failure.uncertain
    ) {
      return;
    }
    this.emitErrorToast(this.resolveFailureToastDetailKey(failure));
  }

  /**
   * Emits an error toast for feature-handled `400`/`404`/`409` plant registration/replacement failures,
   * skipping interactive confirmation dialogs (`409` occupied/open tasks) and globally handled failures.
   *
   * @param {PlantFailure} failure - Normalized plant failure payload.
   * @returns {void}
   */
  private notifyPlantFailureToast(failure: PlantFailure): void {
    if (
      failure.kind === 'discarded' ||
      failure.kind === 'orchardNotFound' ||
      failure.kind === 'forbidden' ||
      failure.kind === 'error' ||
      failure.kind === 'occupiedConfirmationRequired' ||
      failure.kind === 'openTasksNotConfirmed' ||
      failure.uncertain
    ) {
      return;
    }
    this.emitErrorToast(this.resolveFailureToastDetailKey(failure));
  }
}
