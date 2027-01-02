import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from 'primeng/button';
import {
  careObligationStatusLabel,
  careObligationLevelLabel,
  careObligationTaskRoute,
  careObligationTaskAction,
} from '@core/monitoring/utils/care-obligation-presentation.util';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';

/**
 * OnPush standalone view rendering confirmed ExpectedCare detail payload.
 */
@Component({
  selector: 'app-expected-care-branch-view',
  imports: [TranslatePipe, RouterLink, ButtonDirective],
  templateUrl: './notification-expected-care-view.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpectedCareBranchView {
  protected readonly obligationStatus = careObligationStatusLabel;
  protected readonly obligationLevel = careObligationLevelLabel;
  protected readonly taskRoute = careObligationTaskRoute;
  protected readonly taskAction = careObligationTaskAction;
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
