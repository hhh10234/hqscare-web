import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { GeometryValidationResult } from '../workspace-transition.gate';

/**
 * Presenter component for the boundary details, configuration metrics,
 * validation feedback, and action controls within the Orchard Map Workspace.
 *
 * Designed as a dumb presenter projected into the MapEditor side panel.
 */
@Component({
  selector: 'app-boundary-panel',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ButtonModule, TagModule, MessageModule],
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

  // Outputs
  public readonly save = output<void>();
  public readonly cancelEdit = output<void>();
  public readonly startEdit = output<void>();
  public readonly reload = output<void>();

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
