import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { ResolvedSafeBranch } from '@app/features/monitoring/models/notification-safe-branch.model';
import { formatDrawerDateOnly } from '@app/features/monitoring/utils/notification-drawer-formatting.util';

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
