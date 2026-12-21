import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TagModule } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { PlantOpenTasksConfirmation } from '../models/plant.model';
import {
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveTargetScopeLabelKey,
} from '@core/care-tasks/utils/care-task.util';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';

/**
 * Shared confirmation modal displaying open care or corrective tasks returned inside
 * `409 Plant.OpenTasksNotConfirmed` (`UC-039` Change Status & `UC-040` Replace Plant).
 */
@Component({
  selector: 'app-plant-open-tasks-dialog',
  imports: [
    Tooltip,
    AppTableComponent,
    AppTableCellDirective,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    MessageModule,
    TagModule,
  ],
  templateUrl: './plant-open-tasks-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlantOpenTasksDialog {
  /** Controls modal dialog visibility. */
  readonly visible = input<boolean>(false);
  /** Disables action controls and shows loading state while resubmitting mutation. */
  readonly saving = input<boolean>(false);
  /** Structured open-task payload extracted from RFC 9457 `409` ProblemDetails extensions. */
  readonly confirmation = input<PlantOpenTasksConfirmation | null>(null);
  /** Contextual workflow copy (`statusChange` for `UC-039`, `replace` for `UC-040`). */
  readonly mode = input<'statusChange' | 'replace'>('statusChange');

  /** Emits the server `openTasksVersion` token when the owner confirms proceeding. */
  readonly confirm = output<string>();
  /** Emits when the dialog is dismissed or cancelled without proceeding. */
  readonly dismiss = output<void>();

  /** Canonical `/care-tasks` base route for direct task detail links. */
  readonly careTasksBaseRoute = ROUTE_LINKS.orchardCareTasks.router;

  /**
   * Synchronizes PrimeNG dialog close requests with parent signal state when not saving.
   *
   * @param nextVisible - Next visibility flag emitted by `<p-dialog>`.
   * @returns {void}
   */
  onVisibleChange(nextVisible: boolean): void {
    if (!nextVisible && !this.saving()) {
      this.dismiss.emit();
    }
  }

  /**
   * Cancels confirmation and dismisses the dialog when no submission is running.
   *
   * @returns {void}
   */
  onCancelClick(): void {
    if (!this.saving()) {
      this.dismiss.emit();
    }
  }

  /**
   * Confirms proceeding with `openTasksVersion` when available and no request is in flight.
   *
   * @returns {void}
   */
  onConfirmClick(): void {
    const version = this.confirmation()?.openTasksVersion;
    if (!this.saving() && version) {
      this.confirm.emit(version);
    }
  }

  /**
   * Resolves localized label and PrimeNG severity for an open care task's type.
   *
   * @param taskType - Raw task type enum string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  taskTypeDisplay(taskType: string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolveCareTaskTypeDisplay(taskType);
  }

  /**
   * Resolves localized label and PrimeNG severity for an open care task's status.
   *
   * @param status - Raw care task status enum string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  taskStatusDisplay(status: string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolveCareTaskStatusDisplay(status);
  }

  /**
   * Resolves localized translation key for an open care task's target scope.
   *
   * @param targetScope - Raw target scope string (`Plant`, `SpecificPlants`, `Row`, `Zone`).
   * @returns {string} Localized translation key.
   */
  targetScopeLabelKey(targetScope: string): string {
    return resolveTargetScopeLabelKey(targetScope);
  }

  /**
   * Formats a `YYYY-MM-DD` calendar date string for Vietnamese/English UI presentation.
   *
   * @param value - ISO calendar date string.
   * @returns {string} Formatted date string or `—`.
   */
  formatDate(value: string): string {
    return formatCalendarDateDisplay(value);
  }
}
