import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-dto';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Presentational dumb component displaying active crop seasons in an interactive PrimeNG table.
 * Implements strict financial nullability rules, negative margin formatting,
 * and emits row selection events for safe record detail resolution.
 */
@Component({
  selector: 'app-owner-season-table',
  imports: [TableModule, Tag, ButtonDirective, TranslatePipe],
  templateUrl: './owner-season-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerSeasonTable {
  private readonly languageService = inject(LanguageService);

  /**
   * Reactive application language signal.
   */
  readonly currentLang = this.languageService.currentLang;

  /**
   * List of current active crop seasons across orchard zones.
   */
  readonly seasons = input<CurrentSeasonZoneSummaryDto[]>([]);

  /**
   * True while dashboard data is actively loading.
   */
  readonly loading = input<boolean>(false);

  /**
   * Emitted when user selects a crop season row to view detail.
   */
  readonly selectSeason = output<CurrentSeasonZoneSummaryDto>();

  /**
   * Formats a numeric currency or count amount using active runtime locale.
   *
   * @param {number} amount - The numerical monetary or count value.
   * @returns {string} Formatted number representation.
   */
  formatNumber(amount: number): string {
    const locale = this.currentLang() === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.NumberFormat(locale).format(amount);
  }

  /**
   * Returns absolute value of a number.
   *
   * @param {number} val - Numerical value.
   * @returns {number} Absolute value.
   */
  abs(val: number): number {
    return Math.abs(val);
  }

  /**
   * Resolves estimated operational cost obeying financial nullability rules.
   * Returns null when cost is unknown or flagged with hasUnknownCost.
   *
   * @param {CurrentSeasonZoneSummaryDto} season - The current season summary item.
   * @returns {number | null} The cost or null.
   */
  getOperationalCost(season: CurrentSeasonZoneSummaryDto): number | null {
    if (season.hasUnknownCost || season.estimatedOperationalCost == null) {
      return null;
    }
    return season.estimatedOperationalCost;
  }

  /**
   * Resolves estimated margin obeying financial nullability rules.
   * Returns null when margin is unknown or flagged with hasUnknownCost.
   *
   * @param {CurrentSeasonZoneSummaryDto} season - The current season summary item.
   * @returns {number | null} The margin or null.
   */
  getMargin(season: CurrentSeasonZoneSummaryDto): number | null {
    if (season.hasUnknownCost || season.estimatedMargin == null) {
      return null;
    }
    return season.estimatedMargin;
  }

  /**
   * Checks whether estimated margin is definitively negative.
   *
   * @param {CurrentSeasonZoneSummaryDto} season - The current season summary item.
   * @returns {boolean} True if margin is known and negative.
   */
  isMarginNegative(season: CurrentSeasonZoneSummaryDto): boolean {
    return !season.hasUnknownCost && season.estimatedMargin != null && season.estimatedMargin < 0;
  }

  /**
   * Handles row selection for detailed view.
   *
   * @param {CurrentSeasonZoneSummaryDto} season - Selected season item.
   * @returns {void}
   */
  onRowSelect(season: CurrentSeasonZoneSummaryDto): void {
    this.selectSeason.emit(season);
  }
}
