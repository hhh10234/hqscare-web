import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Skeleton } from 'primeng/skeleton';
import { CanonicalIndicator } from '@app/features/monitoring/models/owner-indicator.model';

const INDICATOR_TITLE_KEYS: Record<CanonicalIndicator, string> = {
  TodayWork: "Today's Work",
  UpcomingWork: 'Upcoming Work',
  OverdueWork: 'Overdue Work',
  DueCare: 'Due Care',
  OverdueCare: 'Overdue Care',
  PendingVerification: 'Pending Verification',
  UnresolvedFindings: 'Unresolved Findings',
  InventoryShortages: 'Inventory Shortages',
  ActiveSeasons: 'Active Seasons',
};

/**
 * Presentational dumb component rendering a single operational indicator card.
 * Displays title, authoritative total count, loading skeleton, and active selection state.
 */
@Component({
  selector: 'app-owner-indicator-card',
  imports: [TranslatePipe, Skeleton],
  templateUrl: './owner-indicator-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerIndicatorCard {
  /**
   * The canonical indicator type associated with this card.
   */
  readonly indicatorType = input.required<CanonicalIndicator>();

  /**
   * Authoritative item count for this indicator section, or null when unavailable.
   */
  readonly count = input<number | null>(null);

  /**
   * True when the parent dashboard is refreshing or loading data.
   */
  readonly loading = input<boolean>(false);

  /**
   * True when this indicator card is actively selected for pagination.
   */
  readonly selected = input<boolean>(false);

  /**
   * Emitted when user clicks or activates this indicator card.
   */
  readonly selectCard = output<void>();

  /**
   * Computed translation key for the card title returning natural English phrases.
   */
  readonly titleKey = computed<string>(() => INDICATOR_TITLE_KEYS[this.indicatorType()]);

  /**
   * Handles user click or activation of the indicator card.
   *
   * @returns {void}
   */
  onSelect(): void {
    this.selectCard.emit();
  }
}
