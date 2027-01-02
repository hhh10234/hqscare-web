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

export interface FinancialMetricGroup {
  readonly label: string;
  readonly bars: readonly {
    readonly seasonId: string;
    readonly seasonName: string;
    readonly value: number | null;
    readonly formattedValue: string;
    readonly color: string;
    readonly height: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
  }[];
}

export interface ChartTooltipData {
  readonly seasonName: string;
  readonly metricLabel: string;
  readonly formattedValue: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Pure SVG data-driven comparative financial chart for UC-085 Season Compare.
 * Compares revenue, estimated operational cost, and margin across seasons.
 * Enforces signed zero baseline for negative margins and dynamic bar width to prevent 20-season overflow.
 * Enforces FE07-045 fail-closed handling for inconsistent cost attribution.
 */
@Component({
  selector: 'app-season-compare-financial-chart',
  imports: [TranslatePipe],
  templateUrl: './season-compare-financial-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonCompareFinancialChart {
  private readonly languageService = inject(LanguageService);
  private readonly themeService = inject(ThemeService);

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

  readonly chartWidth = 600;
  readonly chartHeight = 240;
  readonly padding = { top: 20, right: 30, bottom: 40, left: 75 };

  /**
   * Active tooltip for interactive inspection on hover and keyboard focus.
   */
  readonly activeTooltip = signal<ChartTooltipData | null>(null);

  /**
   * Shows active tooltip at specified coordinates.
   *
   * @param {{ seasonName: string; formattedValue: string; x: number; y: number; width: number }} bar - The target bar datum.
   * @param {string} metricLabel - Name of financial metric.
   */
  showTooltip(
    bar: { seasonName: string; formattedValue: string; x: number; y: number; width: number },
    metricLabel: string,
  ): void {
    this.activeTooltip.set({
      seasonName: bar.seasonName,
      metricLabel,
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
   * Retrieves stable color token for a season identifier or index.
   *
   * @param {number | string} indexOrId - Season index or ID.
   * @returns {string} Hex color token.
   */
  getSeasonColor(indexOrId: number | string): string {
    return getSeasonColor(indexOrId, this.themeService.isDark());
  }

  /**
   * Retrieves non-color secondary identifier badge for a season index or ID.
   *
   * @param {number | string} indexOrId - Season index or unique cropSeasonId.
   * @returns {string} Non-color identifier, e.g. 'S1', 'S2', ...
   */
  getSeasonBadge(indexOrId: number | string): string {
    return getSeasonBadge(indexOrId, this.effectiveBadgeRegistry());
  }

  /**
   * Checks if any compared season has inconsistent cost attribution.
   */
  readonly hasInconsistentAttribution = computed<boolean>(() => {
    return this.seasons().some((s) => {
      const f = s.financialMetrics;
      return (
        f.hasInconsistentAttribution === true ||
        f.costAttributionStatus === 'Inconsistent' ||
        f.costAttributionStatus === 'inconsistent'
      );
    });
  });

  /**
   * Minimum financial value for the Y-scale (supporting signed negative margins).
   */
  readonly minAmount = computed<number>(() => {
    const list = this.seasons();
    if (!list.length) {
      return 0;
    }
    let min = 0;
    for (const s of list) {
      const margin = s.financialMetrics.estimatedMargin || 0;
      if (margin < min) {
        min = margin;
      }
    }
    return min < 0 ? Math.floor(min * 1.15) : 0;
  });

  /**
   * Maximum financial value for the Y-scale.
   */
  readonly maxAmount = computed<number>(() => {
    const list = this.seasons();
    if (!list.length) {
      return 10000000;
    }

    let max = 0;
    for (const s of list) {
      const rev = s.financialMetrics.totalRecordedRevenue || 0;
      const cost = s.financialMetrics.estimatedOperationalCost || 0;
      const margin = s.financialMetrics.estimatedMargin || 0;
      max = Math.max(max, rev, cost, margin);
    }

    return max > 0 ? Math.ceil(max * 1.15) : 10000000;
  });

  /**
   * Zero baseline Y coordinate supporting signed scale.
   */
  readonly zeroBaselineY = computed<number>(() => {
    const min = this.minAmount();
    const max = this.maxAmount();
    const plotHeight = this.chartHeight - this.padding.top - this.padding.bottom;
    const totalRange = max - min;
    if (totalRange <= 0) {
      return this.chartHeight - this.padding.bottom;
    }
    return this.padding.top + Math.round((max / totalRange) * plotHeight);
  });

  /**
   * Formatted metric groups (Revenue, Operational Cost, Estimated Margin) with grouped SVG bars.
   */
  readonly metricGroups = computed<readonly FinancialMetricGroup[]>(() => {
    const list = this.seasons();
    if (!list.length) {
      return [];
    }

    const max = this.maxAmount();
    const min = this.minAmount();
    const totalRange = Math.max(1, max - min);
    const plotWidth = this.chartWidth - this.padding.left - this.padding.right;
    const plotHeight = this.chartHeight - this.padding.top - this.padding.bottom;
    const zeroY = this.zeroBaselineY();

    const groupDefs: { key: 'revenue' | 'cost' | 'margin'; label: string }[] = [
      { key: 'revenue', label: 'Comparison chart income' },
      { key: 'cost', label: 'Comparison chart estimated costs' },
      { key: 'margin', label: 'Comparison chart estimated income less costs' },
    ];

    const groupCount = groupDefs.length;
    const groupWidth = plotWidth / groupCount;

    // Responsive bar sizing ensuring 20 seasons do not overflow group bounds
    const availableWidth = groupWidth - 16;
    const barGap = list.length > 10 ? 1 : list.length > 5 ? 2 : 4;
    const barWidth = Math.max(
      4,
      Math.min(24, Math.floor((availableWidth - (list.length - 1) * barGap) / list.length)),
    );
    const groupActualWidth = list.length * barWidth + (list.length - 1) * barGap;

    return groupDefs.map((def, gIdx) => {
      const groupStartX =
        this.padding.left + gIdx * groupWidth + Math.max(4, (groupWidth - groupActualWidth) / 2);

      const bars = list.map((season, sIdx) => {
        let val: number | null;
        if (def.key === 'revenue') {
          val = season.financialMetrics.totalRecordedRevenue;
        } else if (def.key === 'cost') {
          val = season.financialMetrics.estimatedOperationalCost;
        } else {
          val = season.financialMetrics.estimatedMargin;
        }

        let height = 0;
        let y = zeroY;

        if (val != null && val > 0) {
          height = Math.max(2, Math.round((val / totalRange) * plotHeight));
          y = zeroY - height;
        } else if (val != null && val < 0) {
          height = Math.max(2, Math.round((Math.abs(val) / totalRange) * plotHeight));
          y = zeroY;
        }

        const x = groupStartX + sIdx * (barWidth + barGap);

        return {
          seasonId: season.cropSeasonId,
          seasonName: season.seasonName,
          value: val,
          formattedValue: val != null ? this.formatVnd(val) : '—',
          color: getSeasonColor(season.cropSeasonId, this.themeService.isDark()),
          height,
          x,
          y,
          width: barWidth,
        };
      });

      return {
        label: def.label,
        bars,
      };
    });
  });

  /**
   * Keep zero and suppress nearby tick labels without changing the signed data scale.
   */
  readonly yGridlines = computed<readonly { y: number; label: string; isZero: boolean }[]>(() => {
    const max = this.maxAmount();
    const min = this.minAmount();
    const totalRange = Math.max(1, max - min);
    const plotHeight = this.chartHeight - this.padding.top - this.padding.bottom;

    const values: number[] = [];
    if (min < 0) {
      values.push(min);
      values.push(Math.round(min / 2));
    }
    values.push(0);
    values.push(Math.round(max * 0.5));
    values.push(max);

    const candidates = [...new Set(values)].map((val) => {
      const y = this.padding.top + Math.round(((max - val) / totalRange) * plotHeight);
      return { y, label: this.formatCompactVnd(val), isZero: val === 0 };
    });
    const visible: { y: number; label: string; isZero: boolean }[] = [];
    for (const tick of candidates.sort((a, b) => Number(b.isZero) - Number(a.isZero))) {
      if (visible.every((shown) => Math.abs(shown.y - tick.y) >= 24)) {
        visible.push(tick);
      }
    }
    return visible.sort((a, b) => a.y - b.y);
  });

  /**
   * Formats a VND number in compact form (e.g. 50M, 1.2B).
   *
   * @param {number} val - Amount in VND.
   * @returns {string} Compact string.
   */
  formatCompactVnd(val: number): string {
    const isVi = this.languageService.currentLang() === 'vi';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';

    if (abs >= 1000000000) {
      return sign + (abs / 1000000000).toFixed(1) + (isVi ? ' tỷ' : 'B');
    }
    if (abs >= 1000000) {
      return sign + (abs / 1000000).toFixed(0) + (isVi ? ' tr' : 'M');
    }
    const locale = isVi ? 'vi-VN' : 'en-US';
    return new Intl.NumberFormat(locale).format(val) + ' đ';
  }

  /**
   * Formats a full VND number according to active locale.
   *
   * @param {number} val - Amount in VND.
   * @returns {string} Formatted string with 'đ'.
   */
  formatVnd(val: number): string {
    const locale = this.languageService.currentLang() === 'vi' ? 'vi-VN' : 'en-US';
    return new Intl.NumberFormat(locale).format(val) + ' đ';
  }
}
