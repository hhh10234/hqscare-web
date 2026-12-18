import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tooltip } from 'primeng/tooltip';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  RowUnknownObservation,
  RowConflictObservation,
  resolveOrchardSaveErrorKey,
} from '../workspace-transition.gate';
import { GeometryErrorFormatPipe } from '../geometry-error-format.pipe';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import type { RowPositionListItem } from '../workspace-hierarchy.model';

/**
 * Presenter component for Planting Row details, vertex inspection, draft forms,
 * undo actions, and mutation controls in the Unified Orchard Map Workspace.
 *
 * Dumb presenter rendered in the external workspace side panel during Row mode.
 */
@Component({
  selector: 'app-row-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    TagModule,
    MessageModule,
    Select,
    Tooltip,
    GeometryErrorFormatPipe,
  ],
  templateUrl: './row-panel.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowPanelPresenter {
  // Inputs
  public readonly allZones = input<readonly ZoneDto[]>([]);
  public readonly selectedZoneId = input<string | null>(null);
  public readonly isZonesLoading = input<boolean>(false);
  public readonly zonesError = input<string | null>(null);
  public readonly selectedRow = input<PlantingRowDto | null>(null);
  public readonly isEditing = input<boolean>(false);
  public readonly isCreateMode = input<boolean>(false);
  public readonly isDirty = input<boolean>(false);
  public readonly draftRowName = input<string>('');
  public readonly canonicalVertices = input<readonly CanonicalVertex[]>([]);
  public readonly selectedVertexIndex = input<number | null>(null);
  public readonly lengthMeters = input<number>(0);
  public readonly canUndo = input<boolean>(false);
  public readonly canSave = input<boolean>(false);
  public readonly isSaving = input<boolean>(false);
  public readonly isSaveLocked = input<boolean>(false);
  public readonly saveState = input<string>('IDLE_PRISTINE');
  public readonly saveError = input<string | null>(null);
  public readonly traceId = input<string | null>(null);
  public readonly observeCandidate = output<string>();
  public readonly unknownObservation = input<RowUnknownObservation | null>(null);
  public readonly conflictObservation = input<RowConflictObservation | null>(null);
  public readonly fieldErrors = input<Record<string, string[]>>({});
  public readonly validation = input<GeometryValidationResult | null>(null);
  public readonly hasFarPositions = input<boolean>(false);
  public readonly farPositions = input<readonly FarPlantPosition[]>([]);
  public readonly isDeleting = input<boolean>(false);
  public readonly isAdmissionLocked = input<boolean>(false);
  public readonly selectedZoneHasNoRows = input<boolean>(false);
  public readonly rowPositions = input<readonly RowPositionListItem[]>([]);
  public readonly hasActivePlantsInRow = input<boolean>(false);
  public readonly isBulkClearingPositions = input<boolean>(false);
  public readonly showEmptyPositionsHint = input<boolean>(false);

  /** Human-readable translation key resolved from raw backend errorCode or message key. */
  public readonly resolvedSaveErrorKey = computed<string | null>(() =>
    resolveOrchardSaveErrorKey(this.saveError()),
  );

  /**
   * Reference to the actions template projected into the editor-footer slot.
   */
  public readonly actionsTemplate = viewChild.required<TemplateRef<unknown>>('actionsTemplate');

  // Outputs
  public readonly zoneChange = output<string | null>();
  public readonly retryZones = output<void>();
  public readonly rowNameChange = output<string>();
  public readonly startCreate = output<void>();
  public readonly startEdit = output<void>();
  public readonly save = output<void>();
  public readonly cancelEdit = output<void>();
  public readonly delete = output<void>();
  public readonly undo = output<void>();
  public readonly selectVertex = output<number | null>();
  public readonly reload = output<void>();
  public readonly acceptObservedState = output<string | undefined>();
  public readonly discardObservedState = output<void>();
  public readonly confirmConflictDraft = output<string | undefined>();
  public readonly acceptConflictObservedState = output<string | undefined>();
  public readonly finishDraw = output<void>();
  public readonly deleteVertex = output<number>();
  public readonly configurePositions = output<void>();
  public readonly autoLayout = output<void>();
  public readonly selectPosition = output<string>();
  public readonly clearAllPositions = output<void>();

  /**
   * Mutable shallow copy of zone options for PrimeNG Select typing compatibility.
   */
  public readonly zoneSelectOptions = computed<ZoneDto[]>(() => [...this.allZones()]);

  /**
   * Resolved display name of the parent zone owning the selected planting row.
   */
  public readonly selectedZoneName = computed<string | null>(() => {
    const zoneId = this.selectedRow()?.zoneId ?? this.selectedZoneId();
    return zoneId ? (this.allZones().find((z) => z.id === zoneId)?.zoneName ?? null) : null;
  });

  /**
   * Real-time reactive status badge synchronized across user editing, validation,
   * deletion, save/conflict/unknown states, far-position warnings, and configured baseline.
   */
  public readonly statusBadge = computed<{
    readonly labelKey: string;
    readonly severity: 'success' | 'info' | 'warn' | 'danger' | 'secondary';
  } | null>(() => {
    if (
      !this.isEditing() &&
      !this.selectedRow() &&
      this.saveState() !== 'CONFLICT_409' &&
      this.saveState() !== 'UNKNOWN_OUTCOME_LOCKED' &&
      !this.conflictObservation() &&
      !this.unknownObservation()
    ) {
      return null;
    }
    if (this.isDeleting()) {
      return { labelKey: 'Deleting...', severity: 'danger' };
    }
    if (this.isSaving() || this.saveState() === 'SAVING_LOCKED') {
      return { labelKey: 'Saving...', severity: 'info' };
    }
    if (this.saveState() === 'CONFLICT_409' || this.conflictObservation() !== null) {
      return { labelKey: 'Data Version Conflict', severity: 'warn' };
    }
    if (this.saveState() === 'UNKNOWN_OUTCOME_LOCKED' || this.unknownObservation() !== null) {
      return { labelKey: 'Server Connection Lost', severity: 'danger' };
    }
    if (this.isEditing()) {
      const hasDraftActivity =
        this.isDirty() || (this.isCreateMode() && this.canonicalVertices().length > 0);
      if (
        hasDraftActivity &&
        ((this.validation() && !this.validation()?.isValid) ||
          (this.canonicalVertices().length > 0 && this.canonicalVertices().length < 2))
      ) {
        return { labelKey: 'Invalid geometry', severity: 'danger' };
      }
      if (Object.keys(this.fieldErrors()).length > 0 || Boolean(this.saveError())) {
        return { labelKey: 'Operation Failed', severity: 'danger' };
      }
      if (hasDraftActivity) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: this.isCreateMode() ? 'Creating' : 'Editing', severity: 'info' };
    }
    if (this.saveError()) {
      return { labelKey: 'Operation Failed', severity: 'danger' };
    }
    if (this.hasFarPositions()) {
      return { labelKey: 'Geometry warnings', severity: 'warn' };
    }
    return { labelKey: 'Configured', severity: 'success' };
  });

  /**
   * Evaluates whether keeping the local conflicting draft and adopting the row version
   * is permissible: requires UPDATE operation in edit mode, non-absent observation with latestDetail,
   * and not actively saving. In VIEW mode (such as after a DELETE conflict) or absent rows, this is false.
   */
  public readonly canKeepConflictDraft = computed<boolean>(() => {
    const obs = this.conflictObservation();
    if (!obs || obs.isAbsent || !obs.latestDetail) {
      return false;
    }
    if (!this.isEditing() || this.isCreateMode() || this.isSaving()) {
      return false;
    }
    return true;
  });

  private readonly nameTouched = signal(false);

  /** Resolved server or required-on-blur error key for row name. */
  public readonly rowNameErrorKey = computed<string | null>(() => {
    const serverErr = this.fieldErrors()['rowName']?.[0];
    if (serverErr) {
      return serverErr;
    }
    if (this.nameTouched() && !this.draftRowName().trim()) {
      return 'Row name is required.';
    }
    return null;
  });

  constructor() {
    effect(() => {
      this.isEditing();
      this.selectedRow();
      untracked(() => this.nameTouched.set(false));
    });
  }

  /**
   * Emits zoneChange when a user switches the active parent zone inside the row panel.
   *
   * @param {string | null} zoneId - Selected parent zone UUID or null.
   */
  public onZoneChange(zoneId: string | null): void {
    if (
      !this.isSaving() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      !(this.isEditing() && !this.isCreateMode())
    ) {
      this.zoneChange.emit(zoneId);
    }
  }

  /**
   * Emits retryZones when retrying zone list loading inside the row panel.
   */
  public onRetryZones(): void {
    this.retryZones.emit();
  }

  /**
   * Handles user text input for row name.
   *
   * @param {string} name - The new row name.
   */
  public onNameChange(name: string): void {
    this.rowNameChange.emit(name);
  }

  /**
   * Marks row name as touched on blur so empty required feedback is surfaced immediately.
   */
  public onNameBlur(): void {
    this.nameTouched.set(true);
  }

  /**
   * Emits startCreate to enter row polyline drawing mode.
   */
  public onStartCreate(): void {
    const missingSelectedZone = this.allZones().length > 0 && !this.selectedZoneId();
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      !missingSelectedZone
    ) {
      this.startCreate.emit();
    }
  }

  /**
   * Emits startEdit to modify the currently selected row.
   */
  public onStartEdit(): void {
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      this.selectedRow()
    ) {
      this.startEdit.emit();
    }
  }

  /**
   * Emits save to persist the current row draft.
   */
  public onSave(): void {
    if (this.canSave() && !this.isSaving() && !this.isSaveLocked()) {
      this.save.emit();
    }
  }

  /**
   * Emits cancel to discard the draft and return to view mode.
   */
  public onCancel(): void {
    if (!this.isSaving()) {
      this.cancelEdit.emit();
    }
  }

  /**
   * Emits configurePositions to open Configure Positions (`UC-036`) for the selected planting row.
   *
   * @returns {void}
   */
  public onConfigurePositions(): void {
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isDeleting() &&
      !this.isAdmissionLocked() &&
      !this.isBulkClearingPositions() &&
      this.selectedRow()
    ) {
      this.configurePositions.emit();
    }
  }

  /**
   * Emits delete to remove the selected row.
   */
  public onDelete(): void {
    if (
      !this.isEditing() &&
      !this.isSaving() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      this.selectedRow()
    ) {
      this.delete.emit();
    }
  }

  /**
   * Emits undo to revert the last vertex modification.
   */
  public onUndo(): void {
    if (this.canUndo() && !this.isSaving() && !this.isSaveLocked()) {
      this.undo.emit();
    }
  }

  /**
   * Emits selectVertex to focus a specific vertex or null to clear selection.
   *
   * @param {number | null} index - Vertex index in the canonical array, or null for new vertex.
   */
  public onSelectVertex(index: number | null): void {
    this.selectVertex.emit(index);
  }

  /**
   * Emits reload to refresh state after a conflict or network failure.
   */
  public onReload(): void {
    this.reload.emit();
  }

  /**
   * Emits the displayed observation ID when a known-target operation can accept it.
   * @returns {void}
   */
  public onAcceptObservedState(): void {
    const observation = this.unknownObservation();
    if (!this.isCreateMode() && !this.isSaving() && observation && !observation.isTruncated) {
      this.acceptObservedState.emit(observation.observationId);
    }
  }

  /**
   * Emits discardObservedState to discard the local draft in UNKNOWN state.
   */
  public onDiscardObservedState(): void {
    this.discardObservedState.emit();
  }

  /**
   * Emits confirmConflictDraft with displayed observationId to adopt latest token and row version, keeping local polyline draft.
   */
  public onConfirmConflictDraft(): void {
    this.confirmConflictDraft.emit(this.conflictObservation()?.observationId);
  }

  /**
   * Emits acceptConflictObservedState with displayed observationId to discard conflicting draft and accept server version.
   */
  public onAcceptConflictObservedState(): void {
    this.acceptConflictObservedState.emit(this.conflictObservation()?.observationId);
  }

  /**
   * Emits finishDraw to complete active map polyline drawing and switch to modify mode.
   */
  public onFinishDraw(): void {
    this.finishDraw.emit();
  }

  /**
   * Emits deleteVertex to delete the selected vertex if count permits.
   */
  public onDeleteSelectedVertex(): void {
    const idx = this.selectedVertexIndex();
    if (
      idx !== null &&
      idx >= 0 &&
      idx < this.canonicalVertices().length &&
      this.canonicalVertices().length > 2
    ) {
      this.deleteVertex.emit(idx);
    }
  }

  /**
   * Emits autoLayout to configure auto-generated rows or copy from a saved version on an empty zone.
   */
  public onAutoLayout(): void {
    const hasValidEmptyZone = Boolean(this.selectedZoneId()) && this.selectedZoneHasNoRows();
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      hasValidEmptyZone
    ) {
      this.autoLayout.emit();
    }
  }

  /**
   * Emits the plant position UUID when a position item is clicked in the Planting Row drill-down list.
   *
   * @param {string} positionId - Selected plant position UUID.
   */
  public onSelectPosition(positionId: string): void {
    if (
      positionId &&
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isDeleting() &&
      !this.isAdmissionLocked() &&
      !this.isBulkClearingPositions()
    ) {
      this.selectPosition.emit(positionId);
    }
  }

  /**
   * Emits `clearAllPositions` to request clearing all empty positions on the selected planting row.
   */
  public onClearAllPositions(): void {
    if (
      this.selectedRow() &&
      this.rowPositions().length > 0 &&
      !this.hasActivePlantsInRow() &&
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isDeleting() &&
      !this.isAdmissionLocked() &&
      !this.isBulkClearingPositions()
    ) {
      this.clearAllPositions.emit();
    }
  }
}
