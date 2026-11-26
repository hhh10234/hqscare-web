import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Skeleton } from 'primeng/skeleton';
import { CooperativeCanonicalIndicator } from '@app/features/monitoring/models/cooperative-dashboard.model';

const COOPERATIVE_INDICATOR_TITLE_KEYS: Record<CooperativeCanonicalIndicator, string> = {
  ActiveCampaigns: 'Active Campaigns',
  OutputContracts: 'Output Contracts',
  OpenSupplementaryRequests: 'Open Supplementary Requests',
  PublishedSummaries: 'Published Summaries',
  UnpublishedOrchards: 'Unpublished Orchards',
  ItemDemands: 'Item Demands',
};

/**
 * Presentational dumb component rendering a single cooperative indicator card.
 * Displays title, authoritative total count, loading skeleton, and active selection state.
 */
@Component({
  selector: 'app-cooperative-indicator-card',
  imports: [TranslatePipe, Skeleton],
  templateUrl: './cooperative-indicator-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CooperativeIndicatorCard {
  /**
   * The canonical indicator type associated with this card.
   */
  readonly indicatorType = input.required<CooperativeCanonicalIndicator>();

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
  readonly titleKey = computed<string>(
    () => COOPERATIVE_INDICATOR_TITLE_KEYS[this.indicatorType()],
  );

  /**
   * Handles user click or activation of the indicator card.
   *
   * @returns {void}
   */
  onSelect(): void {
    this.selectCard.emit();
  }
}
