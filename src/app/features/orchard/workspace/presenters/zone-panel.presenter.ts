import type { ZoneCreateObservation } from '../orchard-zone.coordinator';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { GeometryValidationResult, resolveOrchardSaveErrorKey } from '../workspace-transition.gate';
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

  /** Human-readable translation key resolved from raw backend errorCode or message key. */
  public readonly resolvedSaveErrorKey = computed<string | null>(() =>
    resolveOrchardSaveErrorKey(this.saveError()),
  );

  /**
   * Real-time reactive status badge synchronized across user editing, validation,
   * deletion, save/conflict states, and configured baseline.
   */
  public readonly statusBadge = computed<{
    readonly labelKey: string;
    readonly severity: 'success' | 'info' | 'warn' | 'danger' | 'secondary';
  } | null>(() => {
    if (
      !this.isEditing() &&
      !this.selectedZone() &&
      this.saveState() !== 'CONFLICT_409' &&
      this.saveState() !== 'UNKNOWN_OUTCOME_LOCKED'
    ) {
      return null;
    }
    if (this.isDeleting()) {
      return { labelKey: 'Deleting...', severity: 'danger' };
    }
    if (this.isSaving() || this.saveState() === 'SAVING_LOCKED') {
      return { labelKey: 'Saving...', severity: 'info' };
    }
    if (this.saveState() === 'CONFLICT_409') {
      return { labelKey: 'Data Version Conflict', severity: 'warn' };
    }
    if (this.saveState() === 'UNKNOWN_OUTCOME_LOCKED') {
      return { labelKey: 'Server Connection Lost', severity: 'danger' };
    }
    if (this.isEditing()) {
      if (
        (this.isDirty() || this.vertexCount() > 0) &&
        this.validation() &&
        !this.validation()?.isValid
      ) {
        return { labelKey: 'Invalid geometry', severity: 'danger' };
      }
      if (Object.keys(this.fieldErrors()).length > 0 || Boolean(this.saveError())) {
        return { labelKey: 'Operation Failed', severity: 'danger' };
      }
      if (this.isDirty()) {
        return { labelKey: 'Unsaved changes', severity: 'warn' };
      }
      return { labelKey: this.isCreateMode() ? 'Creating' : 'Editing', severity: 'info' };
    }
    if (this.saveError()) {
      return { labelKey: 'Operation Failed', severity: 'danger' };
    }
    return { labelKey: 'Configured', severity: 'success' };
  });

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
  public readonly autoLayout = output<void>();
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
   * Emits the autoLayout event to open auto-layout generation or version copy for the selected empty zone.
   */
  public onAutoLayout(): void {
    if (!this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.autoLayout.emit();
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
