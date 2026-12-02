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
import { PlantingRowDto } from '@api/models/planting-row-dto';
import { ZoneDto } from '@api/models/zone-dto';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  RowUnknownObservation,
  RowConflictObservation,
} from '../workspace-transition.gate';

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
  public readonly draftRowCode = input<string>('');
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
  public readonly unknownObservation = input<RowUnknownObservation | null>(null);
  public readonly conflictObservation = input<RowConflictObservation | null>(null);
  public readonly fieldErrors = input<Record<string, string[]>>({});
  public readonly validation = input<GeometryValidationResult | null>(null);
  public readonly hasFarPositions = input<boolean>(false);
  public readonly farPositions = input<readonly FarPlantPosition[]>([]);
  public readonly isDeleting = input<boolean>(false);
  public readonly isAdmissionLocked = input<boolean>(false);

  /**
   * Reference to the actions template projected into the editor-footer slot.
   */
  public readonly actionsTemplate = viewChild.required<TemplateRef<unknown>>('actionsTemplate');

  // Outputs
  public readonly zoneChange = output<string | null>();
  public readonly retryZones = output<void>();
  public readonly rowCodeChange = output<string>();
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
  public readonly applyManualCoordinate = output<{ index: number; coordinate: [number, number] }>();
  public readonly deleteManualVertex = output<number>();
  public readonly managePositions = output<void>();

  // Local state for manual coordinate buffer
  public readonly manualLon = signal<number | null>(null);
  public readonly manualLat = signal<number | null>(null);

  private lastTrackedRowId: string | null = null;
  private lastTrackedRowVersion: string | null = null;
  private lastTrackedVertexIndex: number | null = null;
  private lastTrackedVertexId: string | null = null;
  private lastTrackedVertexLon: number | null = null;
  private lastTrackedVertexLat: number | null = null;

  /**
   * Mutable shallow copy of zone options for PrimeNG Select typing compatibility.
   */
  public readonly zoneSelectOptions = computed<ZoneDto[]>(() => [...this.allZones()]);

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

  constructor() {
    effect(() => {
      const idx = this.selectedVertexIndex();
      const vertices = this.canonicalVertices();
      const row = this.selectedRow();
      const currentRowId = row?.id ?? null;
      const currentRowVersion = row?.rowVersion ?? null;

      untracked(() => {
        const rowChanged =
          currentRowId !== this.lastTrackedRowId ||
          currentRowVersion !== this.lastTrackedRowVersion;
        const indexChanged = idx !== this.lastTrackedVertexIndex;

        if (idx !== null && idx >= 0 && idx < vertices.length) {
          const v = vertices[idx];
          const vertexCoordChanged =
            v.id !== this.lastTrackedVertexId ||
            v.lon !== this.lastTrackedVertexLon ||
            v.lat !== this.lastTrackedVertexLat;

          if (rowChanged || indexChanged || vertexCoordChanged) {
            this.lastTrackedRowId = currentRowId;
            this.lastTrackedRowVersion = currentRowVersion;
            this.lastTrackedVertexIndex = idx;
            this.lastTrackedVertexId = v.id ?? null;
            this.lastTrackedVertexLon = v.lon;
            this.lastTrackedVertexLat = v.lat;

            this.manualLon.set(v.lon);
            this.manualLat.set(v.lat);
          }
        } else {
          if (rowChanged || indexChanged || this.lastTrackedVertexIndex !== null) {
            this.lastTrackedRowId = currentRowId;
            this.lastTrackedRowVersion = currentRowVersion;
            this.lastTrackedVertexIndex = null;
            this.lastTrackedVertexId = null;
            this.lastTrackedVertexLon = null;
            this.lastTrackedVertexLat = null;

            this.manualLon.set(null);
            this.manualLat.set(null);
          }
        }
      });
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
   * Handles user text input for row code in create mode.
   *
   * @param {string} code - The new row code.
   */
  public onCodeChange(code: string): void {
    this.rowCodeChange.emit(code);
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
   * Emits managePositions to open Plant Positions panel mode for the selected planting row.
   *
   * @returns {void}
   */
  public onManagePositions(): void {
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      this.selectedRow()
    ) {
      this.managePositions.emit();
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
   * Emits selectVertex to focus a specific vertex or null for new vertex.
   *
   * @param {number | null} index - Vertex index in the canonical array, or null for new vertex.
   */
  public onSelectVertex(index: number | null): void {
    this.selectVertex.emit(index);
    if (index !== null && index >= 0 && index < this.canonicalVertices().length) {
      const v = this.canonicalVertices()[index];
      this.lastTrackedVertexIndex = index;
      this.lastTrackedVertexId = v.id ?? null;
      this.lastTrackedVertexLon = v.lon;
      this.lastTrackedVertexLat = v.lat;
      this.manualLon.set(v.lon);
      this.manualLat.set(v.lat);
    } else {
      this.lastTrackedVertexIndex = null;
      this.lastTrackedVertexId = null;
      this.lastTrackedVertexLon = null;
      this.lastTrackedVertexLat = null;
      this.manualLon.set(null);
      this.manualLat.set(null);
    }
  }

  /**
   * Emits reload to refresh state after a conflict or network failure.
   */
  public onReload(): void {
    this.reload.emit();
  }

  /**
   * Emits acceptObservedState with displayed observationId to adopt candidate server state after an UNKNOWN save outcome.
   */
  public onAcceptObservedState(): void {
    this.acceptObservedState.emit(this.unknownObservation()?.observationId);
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
   * Emits applyManualCoordinate to insert or update a vertex coordinate at the chosen index.
   */
  public onApplyManualCoordinate(): void {
    const lon = this.manualLon();
    const lat = this.manualLat();
    if (lon !== null && lat !== null && Number.isFinite(lon) && Number.isFinite(lat)) {
      const idx = this.selectedVertexIndex() ?? this.canonicalVertices().length;
      this.applyManualCoordinate.emit({ index: idx, coordinate: [lon, lat] });
      this.manualLon.set(null);
      this.manualLat.set(null);
    }
  }

  /**
   * Emits deleteManualVertex to delete the selected vertex if count permits.
   */
  public onDeleteSelectedVertex(): void {
    const idx = this.selectedVertexIndex();
    if (idx !== null && idx >= 0 && this.canonicalVertices().length > 2) {
      this.deleteManualVertex.emit(idx);
    }
  }
}
