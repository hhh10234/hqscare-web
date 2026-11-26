import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import { formatDrawerDateOnly } from '@app/features/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed ExpectedCare detail payload.
 */
@Component({
  selector: 'app-expected-care-branch-view',
  imports: [TranslatePipe],
  templateUrl: './notification-expected-care-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpectedCareBranchView {
  readonly branch = input.required<Extract<ResolvedSafeBranch, { recordType: 'ExpectedCare' }>>();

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
