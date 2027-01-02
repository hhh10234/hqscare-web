import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import {
  CropSeasonComparisonItemDto,
  SeasonBadgeRegistry,
} from '@core/monitoring/models/season-compare.model';
import {
  createSeasonBadgeRegistry,
  getSeasonBadge,
} from '@app/features/monitoring/utils/season-badge.util';
import { getSeasonColor } from '@app/features/monitoring/utils/season-palette.util';
import { formatDrawerDateOnly } from '@core/monitoring/utils/notification-drawer-formatting.util';
import {
  formatMonitoringKg,
  formatMonitoringVnd,
} from '@core/monitoring/utils/monitoring-locale.util';

interface MetricRow {
  readonly id: string;
  readonly label: string;
  readonly style?: 'section' | 'cost' | 'margin';
}

const METRIC_ROWS: readonly MetricRow[] = [
  { id: 'general', label: 'Comparison season information', style: 'section' },
  { id: 'status', label: 'Status' },
  { id: 'timeline', label: 'Comparison season dates' },
  { id: 'harvest', label: 'Comparison harvest results', style: 'section' },
  { id: 'yield', label: 'Comparison total harvested weight' },
  { id: 'financial', label: 'Comparison income and costs', style: 'section' },
  { id: 'revenue', label: 'Comparison recorded income' },
  { id: 'labor', label: 'Comparison recorded labor costs' },
  { id: 'consumable', label: 'Comparison verified consumable costs' },
  { id: 'expenses', label: 'Comparison direct season expenses' },
  { id: 'cost', label: 'Comparison estimated total cost', style: 'cost' },
  { id: 'margin', label: 'Comparison estimated income less costs', style: 'margin' },
  { id: 'integrity', label: 'Comparison data to check', style: 'section' },
  { id: 'attribution', label: 'Comparison cost allocation check' },
  { id: 'unrecorded', label: 'Comparison tasks without recorded labor costs' },
];

/**
 * Detailed tabular comparison component for UC-085 Season Compare.
 * Provides accessible, side-by-side metric inspection across all compared seasons,
 * and financial data-quality indicators.
 */
@Component({
  selector: 'app-season-compare-table',
  imports: [Tag, TranslatePipe, AppTableComponent, AppTableTextComponent, AppTableCellDirective],
  templateUrl: './season-compare-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonCompareTable {
  /**
   * Compared seasons from server.
   */
  readonly seasons = input<readonly CropSeasonComparisonItemDto[]>([]);

  /**
   * Authoritative badge registry mapping cropSeasonId to sequential non-recycling badges.
   */
  readonly badgeRegistry = input<SeasonBadgeRegistry | null>(null);

  /**
   * Internal non-recycling registry preserving sequential badge aliases across local reorder/subsetting
   * when no parent registry is provided.
   */
  private readonly _localRegistry = linkedSignal<
    readonly CropSeasonComparisonItemDto[],
    SeasonBadgeRegistry
  >({
    source: () => this.seasons(),
    computation: (seasons, previous) => createSeasonBadgeRegistry(seasons, previous?.value),
  });

  /**
   * Effective badge registry resolving parent input or accumulating local fallback.
   */
  readonly effectiveBadgeRegistry = computed<SeasonBadgeRegistry>(() => {
    return this.badgeRegistry() ?? this._localRegistry();
  });

  protected readonly columns = computed<readonly AppTableColumn<MetricRow>[]>(() => [
    {
      kind: 'custom',
      key: 'metric',
      name: 'Comparison item / season',
      headerClass: 'min-w-[190px] w-48',
      bodyClass: 'text-surface-500',
    },
    ...this.seasons().map((season): AppTableColumn<MetricRow> => ({
      kind: 'custom',
      key: season.cropSeasonId,
      name: season.seasonName,
      cellTemplateKey: 'season',
      headerClass: 'min-w-[200px]',
      class: 'border-l border-surface-200 dark:border-surface-700',
    })),
  ]);

  protected readonly seasonsById = computed(
    () => new Map(this.seasons().map((season) => [season.cropSeasonId, season])),
  );

  protected readonly metricRows = METRIC_ROWS;

  /**
   * Identifies a row whose heading spans the comparison.
   * @param row - The comparison row.
   * @returns {string | undefined} The heading key for section rows.
   */
  protected readonly sectionLabel = (row: MetricRow): string | undefined =>
    row.style === 'section' ? row.label : undefined;

  /**
   * Applies the shading used for section and total rows.
   * @param row - The comparison row.
   * @returns {string} Classes for the comparison row.
   */
  protected readonly metricRowClass = (row: MetricRow): string => {
    switch (row.style) {
      case 'section':
        return 'bg-surface-50/50 dark:bg-surface-800/30 text-surface-600 dark:text-surface-300';
      case 'cost':
        return 'bg-surface-50/30 dark:bg-surface-800/20 font-medium';
      case 'margin':
        return 'bg-surface-50/60 dark:bg-surface-800/40 font-semibold';
      default:
        return '';
    }
  };

  private readonly themeService = inject(ThemeService);

  /**
   * Retrieves color indicator for a season column or entity ID.
   *
   * @param {number | string} indexOrId - Season index or ID.
   * @returns {string} Hex color token.
   */
  getSeasonColor(indexOrId: number | string): string {
    return getSeasonColor(indexOrId, this.themeService.isDark());
  }

  /**
   * Retrieves non-color secondary identifier badge for a season column or ID.
   *
   * @param {number | string} indexOrId - Season index or unique cropSeasonId.
   * @returns {string} Non-color identifier, e.g. 'S-101', 'S-02', 'S1'.
   */
  getSeasonBadge(indexOrId: number | string): string {
    return getSeasonBadge(indexOrId, this.effectiveBadgeRegistry());
  }

  private readonly languageService = inject(LanguageService);

  /**
   * Formats a kilogram quantity reactively to the active locale.
   *
   * @param {number | null | undefined} kg - Weight in kg.
   * @returns {string} Formatted text or dash.
   */
  formatKg(kg: number | null | undefined): string {
    return formatMonitoringKg(kg, this.languageService.currentLang());
  }

  /**
   * Formats a Vietnamese Dong currency value reactively to the active locale.
   *
   * @param {number | null | undefined} vnd - Amount in VND.
   * @returns {string} Formatted text or dash.
   */
  formatVnd(vnd: number | null | undefined): string {
    return formatMonitoringVnd(vnd, this.languageService.currentLang());
  }

  /**
   * Format a wire calendar date without shifting it across timezones.
   * @param value - Calendar date received from the API.
   * @returns {string} Day/month/year text or a dash for missing dates.
   */
  formatDate(value: string | null | undefined): string {
    return formatDrawerDateOnly(value);
  }
}
