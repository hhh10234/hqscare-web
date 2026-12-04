import type { ZoneCreateObservation } from '../orchard-zone.coordinator';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { ZoneDto } from '@api/models/zone-dto';
import { GeometryValidationResult } from '../workspace-transition.gate';
import { GeometryErrorFormatPipe } from '../geometry-error-format.pipe';

/**
 * Presenter component for Zone creation, editing, detail view, and action controls
 * within the Unified Orchard Map Workspace.
 *
 * Dumb presenter projected into the MapEditor side panel during Zone mode.
 */
@Component({
  selector: 'app-zone-panel',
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
  templateUrl: './zone-panel.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZonePanelPresenter {
  // Inputs
  public readonly allZones = input<readonly ZoneDto[]>([]);
  public readonly selectedZone = input<ZoneDto | null>(null);
  public readonly isEditing = input<boolean>(false);
  public readonly isCreateMode = input<boolean>(false);
  public readonly draftZoneName = input<string>('');
  public readonly isDirty = input<boolean>(false);
  public readonly canSave = input<boolean>(false);
  public readonly isSaving = input<boolean>(false);
  public readonly isSaveLocked = input<boolean>(false);
  public readonly saveState = input<string>('IDLE');
  public readonly createObservation = input<ZoneCreateObservation | null>(null);
  public readonly isRecoveryPending = input(false);
  public readonly saveError = input<string | null>(null);
  public readonly fieldErrors = input<Record<string, string[]>>({});
  public readonly validation = input<GeometryValidationResult | null>(null);
  public readonly vertexCount = input<number>(0);
  public readonly holeCount = input<number>(0);
  public readonly isDeleting = input<boolean>(false);
  public readonly isAdmissionLocked = input<boolean>(false);
  public readonly hasNoRows = input<boolean>(false);
  public readonly isRowsLoading = input<boolean>(false);
  public readonly rowsError = input<string | null>(null);
  public readonly totalRowsCount = input<number>(0);

  /**
   * Reference to the actions template projected into the editor-footer slot.
   */
  public readonly actionsTemplate = viewChild.required<TemplateRef<unknown>>('actionsTemplate');

  // Outputs
  public readonly zoneNameChange = output<string>();
  public readonly startCreate = output<void>();
  public readonly startEdit = output<void>();
  public readonly save = output<void>();
  public readonly cancelEdit = output<void>();
  public readonly delete = output<void>();
  public readonly observeCandidate = output<string>();
  public readonly reload = output<void>();
  public readonly createRow = output<void>();
  public readonly viewRows = output<void>();
  public readonly retryRows = output<void>();

  /**
   * Emits the createRow event to initiate creating a new row within the selected zone.
   */
  public onCreateRow(): void {
    if (!this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.createRow.emit();
    }
  }

  /**
   * Emits the viewRows event to view rows in the planting rows mode for the selected zone.
   */
  public onViewRows(): void {
    if (!this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.viewRows.emit();
    }
  }

  /**
   * Emits the retryRows event to reload rows for the selected zone.
   */
  public onRetryRows(): void {
    this.retryRows.emit();
  }

  /**
   * Handles user text input for zone name and emits the trimmed or raw string.
   *
   * @param name The new zone name value.
   */
  public onNameChange(name: string): void {
    this.zoneNameChange.emit(name);
  }

  /**
   * Emits the startCreate event to enter new zone drawing mode.
   */
  public onStartCreate(): void {
    if (!this.isEditing() && !this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.startCreate.emit();
    }
  }

  /**
   * Emits the startEdit event to edit the currently selected zone.
   */
  public onStartEdit(): void {
    if (
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      this.selectedZone()
    ) {
      this.startEdit.emit();
    }
  }

  /**
   * Emits the save event to persist the current zone draft.
   */
  public onSave(): void {
    if (this.canSave() && !this.isSaving() && !this.isSaveLocked()) {
      this.save.emit();
    }
  }

  /**
   * Emits the cancel event to exit edit/create mode and discard draft.
   */
  public onCancel(): void {
    if (!this.isSaving()) {
      this.cancelEdit.emit();
    }
  }

  /**
   * Emits the delete event to request deletion of the selected zone.
   */
  public onDelete(): void {
    if (
      !this.isEditing() &&
      !this.isSaving() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      this.selectedZone()
    ) {
      this.delete.emit();
    }
  }

  /**
   * Emits the reload event to fetch the latest state from the server.
   */
  public onReload(): void {
    this.reload.emit();
  }
}
