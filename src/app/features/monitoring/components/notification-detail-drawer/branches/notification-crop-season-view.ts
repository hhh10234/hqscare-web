import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import {
  formatDrawerDateOnly,
  formatDrawerNumber,
} from '@app/features/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed CropSeason detail payload.
 */
@Component({
  selector: 'app-crop-season-branch-view',
  imports: [TranslatePipe],
  templateUrl: './notification-crop-season-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonBranchView {
  private readonly _lang = inject(LanguageService);

  readonly branch = input.required<Extract<ResolvedSafeBranch, { recordType: 'CropSeason' }>>();

  readonly unrecordedLaborKey = '{{count}} tasks with unrecorded labor cost';

  /**
   * Formats wire YYYY-MM-DD or date-only string.
   *
   * @param val - Wire date string.
   * @returns {string} Formatted dd/MM/yyyy date string or placeholder.
   */
  formatDateOnly(val: string | null | undefined): string {
    return formatDrawerDateOnly(val);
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
