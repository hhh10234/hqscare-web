import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import {
  formatDrawerDateOnly,
  formatDrawerNumber,
} from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed OutputContract detail payload.
 */
@Component({
  selector: 'app-output-contract-branch-view',
  imports: [TranslatePipe],
  templateUrl: './notification-output-contract-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OutputContractBranchView {
  readonly branch = input.required<Extract<ResolvedSafeBranch, { recordType: 'OutputContract' }>>();
  private readonly language = inject(LanguageService);

  /** Formats a per-item quantity in the active language.
   * @param value - Backend quantity for this item only.
   * @returns Localized quantity without aggregating units.
   */
  protected number(value: number): string {
    return formatDrawerNumber(value, this.language.currentLang());
  }

  /**
   * Formats wire YYYY-MM-DD or date-only string.
   *
   * @param val - Wire date string.
   * @returns {string} Formatted dd/MM/yyyy date string or placeholder.
   */
  formatDateOnly(val: string | null | undefined): string {
    return formatDrawerDateOnly(val);
  }
}
