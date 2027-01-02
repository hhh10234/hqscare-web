import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';
import { NormalizedProductionSummary } from '@core/monitoring/models/production-summary.model';
import { formatMonitoringKg } from '@core/monitoring/utils/monitoring-locale.util';

/**
 * Presentational details card and publication action component for UC-087 Production Summary.
 * Coordinates metadata inspection, publication status flags, and modal confirmation dialog.
 */
@Component({
  selector: 'app-production-summary-details',
  imports: [ButtonDirective, Dialog, ModalFocus, Tag, TranslatePipe, DatePipe],
  templateUrl: './production-summary-details.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductionSummaryDetails {
  /**
   * The active production summary record.
   */
  readonly summary = input<NormalizedProductionSummary | null>(null);

  /**
   * True if current user has the OrchardOwner role.
   */
  readonly isOwner = input<boolean>(false);

  /**
   * True while publication request is pending.
   */
  readonly publishing = input<boolean>(false);

  /**
   * True if current summary is eligible for publication.
   */
  readonly canPublish = input<boolean>(true);

  /**
   * True if publication just completed successfully.
   */
  readonly publishSuccess = input<boolean>(false);

  /**
   * Emitted when user confirms publication of summary.
   */
  readonly publishTriggered = output<string>();

  /**
   * Controls visibility of the confirmation modal dialog.
   */
  readonly isConfirmDialogOpen = signal<boolean>(false);

  /**
   * Opens the confirmation dialog.
   */
  openPublishDialog(): void {
    if (this.canPublish()) {
      this.isConfirmDialogOpen.set(true);
    }
  }

  /**
   * Closes the confirmation dialog without publishing.
   */
  closePublishDialog(): void {
    this.isConfirmDialogOpen.set(false);
  }

  /**
   * Confirms publication and emits the event.
   */
  confirmPublish(): void {
    const seasonId = this.summary()?.cropSeasonId;
    if (seasonId && this.canPublish()) {
      this.isConfirmDialogOpen.set(false);
      this.publishTriggered.emit(seasonId);
    }
  }

  /**
   * Format the publication calendar date without timezone conversion.
   * @param value - Date-only publication value.
   * @returns {string} Day/month/year text or a dash.
   */
  protected formatDate(value: string | null | undefined): string {
    return formatDrawerDateOnly(value);
  }

  private readonly languageService = inject(LanguageService);

  /**
   * Formats a kilogram quantity reactively to the active locale.
   *
   * @param {number | null | undefined} kg - Weight in kg.
   * @returns {string} Formatted text or dash.
   */
  formatKg(kg: number | null | undefined): string {
    return formatMonitoringKg(kg, this.languageService.currentLang());
  }
}
