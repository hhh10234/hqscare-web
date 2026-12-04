import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { GeometryErrorFormatPipe } from '../geometry-error-format.pipe';
import { PlantingRowDto } from '@api/models/planting-row-dto';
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
    Tooltip,
    GeometryErrorFormatPipe,
  ],
  templateUrl: './row-panel.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowPanelPresenter {
  // Inputs
  public readonly selectedRow = input<PlantingRowDto | null>(null);
  public readonly isEditing = input<boolean>(false);
  public readonly isCreateMode = input<boolean>(false);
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

  // Outputs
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
    if (!this.isEditing() && !this.isSaveLocked() && !this.isAdmissionLocked()) {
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
}
