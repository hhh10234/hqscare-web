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
import {
  formatMonitoringKg,
  formatMonitoringVnd,
} from '@core/monitoring/utils/monitoring-locale.util';

/**
 * Dynamic harvest grade row tracked uniquely by gradeId.
 */
export interface DynamicGradeRow {
  readonly gradeId: string;
  readonly gradeName: string;
}

interface MetricRow {
  readonly id: string;
  readonly label: string;
  readonly style?: 'section' | 'cost' | 'margin';
  readonly gradeId?: string;
}

const METRIC_ROWS: readonly MetricRow[] = [
  { id: 'general', label: 'General Information', style: 'section' },
  { id: 'status', label: 'Status' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'harvest', label: 'Harvest & Yield Performance', style: 'section' },
  { id: 'yield', label: 'Total Actual Yield' },
  { id: 'financial', label: 'Financial Overview', style: 'section' },
  { id: 'revenue', label: 'Total Recorded Revenue' },
  { id: 'labor', label: 'Labor Costs' },
  { id: 'consumable', label: 'Consumable Costs' },
  { id: 'expenses', label: 'Direct Expenses' },
  { id: 'cost', label: 'Estimated Operational Cost', style: 'cost' },
  { id: 'margin', label: 'Estimated Margin', style: 'margin' },
  { id: 'integrity', label: 'Data Quality & Integrity', style: 'section' },
  { id: 'attribution', label: 'Cost Attribution Status' },
  { id: 'unrecorded', label: 'Unrecorded Labor Tasks' },
];

/**
 * Detailed tabular comparison component for UC-085 Season Compare.
 * Provides accessible, side-by-side metric inspection across all compared seasons,
 * dynamic harvest grade distributions, and financial data-quality indicators.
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

  /**
   * Discovers unique dynamic grades across all seasons tracked by gradeId.
   * Preserves distinct rows for duplicate grade names across different gradeIds.
   */
  readonly allGrades = computed<readonly DynamicGradeRow[]>(() => {
    const map = new Map<string, string>();
    for (const s of this.seasons()) {
      for (const g of s.yieldMetrics.gradeDistributions || []) {
        if (g.gradeId && !map.has(g.gradeId)) {
          map.set(g.gradeId, g.gradeName || g.gradeId);
        }
      }
    }
    return Array.from(map.entries()).map(([gradeId, gradeName]) => ({ gradeId, gradeName }));
  });

  protected readonly columns = computed<readonly AppTableColumn<MetricRow>[]>(() => [
    {
      kind: 'custom',
      key: 'metric',
      name: 'Metric / Season',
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

  protected readonly metricRows = computed<readonly MetricRow[]>(() =>
    METRIC_ROWS.flatMap((row) =>
      row.id === 'yield'
        ? [
            row,
            ...this.allGrades().map((grade) => ({
              id: `grade:${grade.gradeId}`,
              label: grade.gradeName,
              gradeId: grade.gradeId,
            })),
          ]
        : [row],
    ),
  );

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
   * Finds specific dynamic grade metrics for a season by gradeId.
   *
   * @param {CropSeasonComparisonItemDto} season - The season object.
   * @param {string} gradeId - Target grade ID.
   * @returns {{ kg: string; pct: string } | null} Formatted grade data or null.
   */
  getGradeData(
    season: CropSeasonComparisonItemDto,
    gradeId: string,
  ): { kg: string; pct: string } | null {
    const found = season.yieldMetrics.gradeDistributions?.find((g) => g.gradeId === gradeId);
    if (!found) {
      return null;
    }
    return {
      kg: this.formatKg(found.totalKg),
      pct: `${found.percentage}%`,
    };
  }
}
