import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import {
  formatDrawerDateTime,
  formatDrawerNumber,
} from '@app/features/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed SeasonProductionSummary detail payload.
 */
@Component({
  selector: 'app-season-production-summary-branch-view',
  imports: [TranslatePipe],
  templateUrl: './notification-season-production-summary-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonProductionSummaryBranchView {
  private readonly _lang = inject(LanguageService);

  readonly branch =
    input.required<Extract<ResolvedSafeBranch, { recordType: 'SeasonProductionSummary' }>>();

  /**
   * Formats ISO timestamp string to localized dd/MM/yyyy HH:mm in Vietnam time.
   *
   * @param isoString - ISO formatted timestamp string.
   * @returns {string} Formatted localized date time string or placeholder.
   */
  formatDateTime(isoString: string | null | undefined): string {
    return formatDrawerDateTime(isoString);
  }

  /**
   * Formats numeric amounts using reactive locale representation.
   *
   * @param val - Numerical amount to format.
   * @returns {string} Formatted localized string or placeholder.
   */
  formatNumber(val: number | null | undefined): string {
    return formatDrawerNumber(val, this._lang.currentLang());
  }
}
