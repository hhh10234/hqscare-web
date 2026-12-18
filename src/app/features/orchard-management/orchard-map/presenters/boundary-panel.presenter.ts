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
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { GeometryValidationResult, resolveOrchardSaveErrorKey } from '../workspace-transition.gate';
import { GeometryErrorFormatPipe } from '../geometry-error-format.pipe';
import type { BoundaryZoneListItem } from '../workspace-hierarchy.model';

/**
 * Presenter component for the boundary details, configuration metrics,
 * validation feedback, and action controls within the Orchard Map Workspace.
 *
 * Designed as a dumb presenter projected into the MapEditor side panel.
 */
@Component({
  selector: 'app-boundary-panel',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    ButtonModule,
    TagModule,
    MessageModule,
    Tooltip,
    GeometryErrorFormatPipe,
  ],
  templateUrl: './boundary-panel.presenter.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoundaryPanelPresenter {
  // Inputs
  public readonly isConfigured = input<boolean>(false);
  public readonly isEditing = input<boolean>(false);
  public readonly isDirty = input<boolean>(false);
  public readonly canSave = input<boolean>(false);
  public readonly isSaving = input<boolean>(false);
  public readonly isSaveLocked = input<boolean>(false);
  public readonly saveState = input<string>('IDLE');
  public readonly saveError = input<string | null>(null);
  public readonly validation = input<GeometryValidationResult | null>(null);
  public readonly fieldErrors = input<Record<string, string[]>>({});
  public readonly vertexCount = input<number>(0);
  public readonly holeCount = input<number>(0);
  public readonly isAdmissionLocked = input<boolean>(false);
  public readonly hasNoZones = input<boolean>(false);
  public readonly totalZonesCount = input<number>(0);
  public readonly zoneItems = input<readonly BoundaryZoneListItem[]>([]);
  public readonly hasActivePlants = input<boolean>(false);
  public readonly isBulkDeletingZones = input<boolean>(false);

  /** Human-readable translation key resolved from raw backend errorCode or message key. */
  public readonly resolvedSaveErrorKey = computed<string | null>(() =>
    resolveOrchardSaveErrorKey(this.saveError()),
  );

  /**
   * Reference to the actions template projected into the editor-footer slot.
   */
  public readonly actionsTemplate = viewChild.required<TemplateRef<unknown>>('actionsTemplate');

  /**
   * Evaluates whether geometry validation errors should be displayed in the panel.
   * Suppresses premature error feedback on pristine unconfigured orchards.
   */
  public readonly shouldShowValidationError = computed<boolean>(() => {
    if (!this.isConfigured() && !this.isEditing() && !this.isDirty()) {
      return false;
    }
    return Boolean(this.validation() && !this.validation()?.isValid);
  });

  /**
   * Real-time reactive status badge synchronized across user editing, validation,
   * save/conflict states, and configured baseline.
   */
  public readonly statusBadge = computed<{
    readonly labelKey: string;
    readonly severity: 'success' | 'info' | 'warn' | 'danger' | 'secondary';
  }>(() => {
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
      return { labelKey: this.isConfigured() ? 'Editing' : 'Creating', severity: 'info' };
    }
    if (this.saveError()) {
      return { labelKey: 'Operation Failed', severity: 'danger' };
    }
    if (this.isConfigured()) {
      return { labelKey: 'Configured', severity: 'success' };
    }
    return { labelKey: 'Not Configured', severity: 'warn' };
  });

  // Outputs
  public readonly save = output<void>();
  public readonly cancelEdit = output<void>();
  public readonly startEdit = output<void>();
  public readonly reload = output<void>();
  public readonly createZone = output<void>();
  public readonly relocate = output<void>();
  public readonly selectZone = output<string>();
  public readonly deleteAllZones = output<void>();

  /**
   * Emits the zone UUID when a zone row is clicked in the Boundary drill-down list.
   *
   * @param {string} zoneId - Selected zone UUID.
   */
  public onSelectZone(zoneId: string): void {
    if (
      zoneId &&
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      !this.isBulkDeletingZones()
    ) {
      this.selectZone.emit(zoneId);
    }
  }

  /**
   * Emits `deleteAllZones` to request cascading bulk deletion of all zones inside the orchard.
   */
  public onDeleteAllZones(): void {
    if (
      !this.hasActivePlants() &&
      this.zoneItems().length > 0 &&
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked() &&
      !this.isBulkDeletingZones()
    ) {
      this.deleteAllZones.emit();
    }
  }

  /**
   * Emits the relocate event to initiate relocating the configured orchard boundary & layout.
   */
  public onRelocate(): void {
    if (
      this.isConfigured() &&
      !this.isEditing() &&
      !this.isSaveLocked() &&
      !this.isAdmissionLocked()
    ) {
      this.relocate.emit();
    }
  }

  /**
   * Emits the createZone event to initiate creating a new zone.
   */
  public onCreateZone(): void {
    if (!this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.createZone.emit();
    }
  }

  /**
   * Emits the save event when the user confirms boundary changes.
   */
  public onSave(): void {
    if (this.canSave() && !this.isSaving() && !this.isSaveLocked()) {
      this.save.emit();
    }
  }

  /**
   * Emits the cancel / revert event to discard local boundary draft.
   */
  public onCancel(): void {
    if (!this.isSaving()) {
      this.cancelEdit.emit();
    }
  }

  /**
   * Emits the startEdit event to initiate boundary modification.
   */
  public onStartEdit(): void {
    if (!this.isEditing() && !this.isSaveLocked() && !this.isAdmissionLocked()) {
      this.startEdit.emit();
    }
  }

  /**
   * Emits the reload event to fetch the latest state from the server.
   */
  public onReload(): void {
    this.reload.emit();
  }
}
