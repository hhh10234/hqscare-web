import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Tag } from 'primeng/tag';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import {
  CropSeasonComparisonItemDto,
  SeasonBadgeRegistry,
  SvgBarDatum,
} from '@app/features/monitoring/models/season-compare.model';
import {
  createSeasonBadgeRegistry,
  getSeasonBadge,
} from '@app/features/monitoring/utils/season-badge.util';
import { getSeasonColor } from '@app/features/monitoring/utils/season-palette.util';
import { formatMonitoringKg } from '@app/features/monitoring/utils/monitoring-locale.util';

export interface YieldChartTooltipData {
  readonly seasonName: string;
  readonly badge: string;
  readonly formattedValue: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Pure SVG data-driven comparative yield chart for UC-085 Season Compare.
 * Compares actual yield (kg) and grade distributions with stable season coloring.
 */
@Component({
  selector: 'app-season-compare-yield-chart',
  imports: [Tag, TranslatePipe],
  templateUrl: './season-compare-yield-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonCompareYieldChart {
  private readonly languageService = inject(LanguageService);
  private readonly themeService = inject(ThemeService);

  /**
   * Active tooltip for interactive inspection on hover and keyboard focus.
   */
  readonly activeTooltip = signal<YieldChartTooltipData | null>(null);

  /**
   * Shows active tooltip at specified bar coordinates.
   *
   * @param {{ seasonName: string; badge: string; formattedValue: string; x: number; y: number; width: number }} bar - The target bar datum.
   */
  showTooltip(bar: {
    seasonName: string;
    badge: string;
    formattedValue: string;
    x: number;
    y: number;
    width: number;
  }): void {
    this.activeTooltip.set({
      seasonName: bar.seasonName,
      badge: bar.badge,
      formattedValue: bar.formattedValue,
      x: bar.x + bar.width / 2,
      y: Math.max(10, bar.y - 12),
    });
  }

  /**
   * Hides the active tooltip.
   */
  hideTooltip(): void {
    this.activeTooltip.set(null);
  }

  /**
   * Comparison seasons list from server.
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
   * SVG Chart geometry configuration.
   */
  readonly chartWidth = 600;
  readonly chartHeight = 240;
  readonly padding = { top: 20, right: 30, bottom: 40, left: 60 };

  /**
   * Computed maximum yield across all compared seasons to establish Y-scale.
   */
  readonly maxYield = computed<number>(() => {
    const list = this.seasons();
    if (!list.length) {
      return 100;
    }
    const max = Math.max(...list.map((s) => s.yieldMetrics.totalActualYieldKg || 0));
    return max > 0 ? Math.ceil(max * 1.15) : 100;
  });

  /**
   * Formatted bars for the SVG chart with dynamic bar sizing up to 20 seasons.
   */
  readonly bars = computed<
    readonly (SvgBarDatum & {
      x: number;
      y: number;
      width: number;
      height: number;
      isProvisional: boolean;
      axisLabel: string;
    })[]
  >(() => {
    const list = this.seasons();
    if (!list.length) {
      return [];
    }

    const plotWidth = this.chartWidth - this.padding.left - this.padding.right;
    const plotHeight = this.chartHeight - this.padding.top - this.padding.bottom;
    const max = this.maxYield();

    const step = plotWidth / list.length;
    const gap = list.length > 10 ? 2 : list.length > 5 ? 4 : 8;
    const barWidth = Math.max(6, Math.min(50, Math.floor(step - gap)));
    const manySeries = list.length > 6;
    const registry = this.effectiveBadgeRegistry();

    return list.map((season, idx) => {
      const val = season.yieldMetrics.totalActualYieldKg || 0;
      const height = max > 0 ? Math.round((val / max) * plotHeight) : 0;
      const x = this.padding.left + idx * step + (step - barWidth) / 2;
      const y = this.chartHeight - this.padding.bottom - height;
      const badge = getSeasonBadge(season.cropSeasonId, registry);
      const axisLabel = manySeries ? badge : season.seasonName;

      return {
        seasonId: season.cropSeasonId,
        seasonName: season.seasonName,
        value: val,
        formattedValue: this.formatKg(val),
        color: getSeasonColor(season.cropSeasonId, this.themeService.isDark()),
        badge,
        axisLabel,
        isProvisional: season.status === 'Active',
        x,
        y,
        width: barWidth,
        height,
      };
    });
  });

  /**
   * Generates 4 horizontal gridline thresholds for the Y-axis.
   */
  readonly yGridlines = computed<readonly { y: number; label: string }[]>(() => {
    const max = this.maxYield();
    const plotHeight = this.chartHeight - this.padding.top - this.padding.bottom;
    const ticks = [0, 0.25, 0.5, 0.75, 1];

    return ticks.map((t) => {
      const val = Math.round(max * t);
      const y = this.chartHeight - this.padding.bottom - Math.round(t * plotHeight);
      return {
        y,
        label: this.formatKg(val),
      };
    });
  });

  /**
   * Formats a kilogram quantity according to active locale.
   *
   * @param {number} kg - Value in kilograms.
   * @returns {string} Formatted string with 'kg'.
   */
  formatKg(kg: number): string {
    return formatMonitoringKg(kg, this.languageService.currentLang());
  }
}
