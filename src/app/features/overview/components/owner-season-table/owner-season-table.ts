import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { CurrentSeasonZoneSummaryResponse as CurrentSeasonZoneSummaryDto } from '@api/models/current-season-zone-summary-response';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective, ButtonIcon } from 'primeng/button';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Presentational dumb component displaying active crop seasons in an interactive shared table.
 * Implements strict financial nullability rules, negative margin formatting,
 * and emits row selection events for safe record detail resolution.
 */
@Component({
  selector: 'app-owner-season-table',
  imports: [
    ButtonIcon,
    Tooltip,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    Tag,
    ButtonDirective,
    TranslatePipe,
  ],
  templateUrl: './owner-season-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerSeasonTable {
  protected readonly columns: readonly AppTableColumn<CurrentSeasonZoneSummaryDto>[] = [
    {
      kind: 'custom',
      key: 'season',
      name: 'Season Name',
      translateName: true,
      bodyClass: 'font-medium text-surface-900 dark:text-surface-0',
    },
    {
      kind: 'data',
      field: 'zoneName',
      textSize: 'name',
      name: 'Zone',
      translateName: true,
      bodyClass: 'text-surface-700 dark:text-surface-300',
    },
    {
      kind: 'custom',
      key: 'stage',
      name: 'Current Stage',
      translateName: true,
      bodyClass: 'text-surface-700 dark:text-surface-300',
    },
    {
      kind: 'custom',
      key: 'yield',
      name: 'Actual Yield (kg)',
      translateName: true,
      align: 'end',
      bodyClass: 'font-medium text-surface-900 dark:text-surface-0 data-yield-cell',
    },
    {
      kind: 'custom',
      key: 'revenue',
      name: 'Recorded Revenue (VND)',
      translateName: true,
      align: 'end',
      bodyClass: 'font-medium text-surface-900 dark:text-surface-0 data-revenue-cell',
    },
    {
      kind: 'custom',
      key: 'cost',
      name: 'Estimated Cost (Provisional) (VND)',
      translateName: true,
      align: 'end',
      bodyClass: 'text-surface-700 dark:text-surface-300 data-cost-cell',
    },
    {
      kind: 'custom',
      key: 'margin',
      name: 'Estimated Margin (Provisional) (VND)',
      translateName: true,
      align: 'end',
      bodyClass: 'font-semibold data-margin-cell',
    },
    {
      kind: 'custom',
      key: 'actions',
      name: 'Actions',
      translateName: true,
      align: 'center',
      excludeFromRowActivation: true,
      width: '6rem',
    },
  ];

  /**
   * Identifies the season and zone shown in a dashboard row.
   * @param season - The dashboard row.
   * @returns {string} Stable identifier for the season and zone.
   */
  protected readonly seasonRowKey = (season: CurrentSeasonZoneSummaryDto): string =>
    `${season.cropSeasonId}:${season.zoneId}`;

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
