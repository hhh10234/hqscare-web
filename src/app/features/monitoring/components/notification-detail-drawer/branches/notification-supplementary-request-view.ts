import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import { formatDrawerNumber } from '@app/features/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed SupplementaryRequest detail payload.
 */
@Component({
  selector: 'app-supplementary-request-branch-view',
  imports: [TranslatePipe],
  templateUrl: './notification-supplementary-request-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplementaryRequestBranchView {
  private readonly _lang = inject(LanguageService);

  readonly branch =
    input.required<Extract<ResolvedSafeBranch, { recordType: 'SupplementaryRequest' }>>();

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
