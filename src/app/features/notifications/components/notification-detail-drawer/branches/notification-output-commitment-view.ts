import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
  formatDrawerNumber,
} from '@core/monitoring/utils/notification-drawer-formatting.util';

/** Displays an authorized commitment as read-only current or withdrawn history. */
@Component({
  selector: 'app-output-commitment-branch-view',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section data-output-commitment class="grid gap-3 min-w-0">
      @if (branch().status === 'Withdrawn' && branch().payload.deletedAt) {
        <p data-commitment-withdrawn>
          {{ 'Commitment withdrawn; shown for history only.' | translate }}
        </p>
        <p>{{ 'Withdrawal date' | translate }}: {{ dateTime(branch().payload.deletedAt) }}</p>
      } @else if (branch().status === 'Active' && !branch().payload.deletedAt) {
        <p data-commitment-active>{{ 'Active supply commitment' | translate }}</p>
      } @else {
        <p>{{ 'Commitment status unavailable' | translate }}</p>
      }
      <p>
        {{ 'Committed quantity' | translate }}: {{ number(branch().payload.committedQuantity) }}
      </p>
      <p>{{ 'Quantity unit is not provided in this detail.' | translate }}</p>
      <p>{{ 'Commitment date' | translate }}: {{ dateOnly(branch().payload.commitmentDate) }}</p>
    </section>
  `,
})
export class OutputCommitmentBranchView {
  readonly branch =
    input.required<Extract<ResolvedSafeBranch, { recordType: 'OutputCommitment' }>>();
  protected readonly dateOnly = formatDrawerDateOnly;
  protected readonly dateTime = formatDrawerDateTime;
  private readonly language = inject(LanguageService);

  /** Formats a quantity without inferring its missing unit.
   * @param value - Server-provided committed amount.
   * @returns Localized amount in the active language.
   */
  protected number(value: number): string {
    return formatDrawerNumber(value, this.language.currentLang());
  }
}
