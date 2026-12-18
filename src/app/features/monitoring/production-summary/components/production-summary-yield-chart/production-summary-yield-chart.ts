import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import {
  NormalizedProductionSummary,
  ProductionSummaryGradeItem,
} from '@core/monitoring/models/production-summary.model';
import { getProductionGradeColor } from '@app/features/monitoring/production-summary/utils/production-grade-palette.util';
import {
  formatMonitoringKg,
  formatMonitoringPercentage,
} from '@core/monitoring/utils/monitoring-locale.util';

export interface SvgDonutSlice {
  readonly gradeId: string;
  readonly gradeName: string;
  readonly quantity: number;
  readonly percentage: number;
  readonly formattedPercentage: string;
  readonly color: string;
  readonly strokeDasharray: string;
  readonly strokeDashoffset: number;
}

export interface DonutChartTooltipData {
  readonly gradeName: string;
  readonly quantityText: string;
  readonly formattedPercentage: string;
}

/**
 * Pure SVG data-driven harvest grade distribution visualization for UC-087 Production Summary.
 * Renders an accessible SVG donut chart with slice calculations, center total yield, and legend.
 * Preserves server-provided percentages (even when 0) per FE07-041/R6 and formats reactively.
 * Injects ThemeService for theme-aware grade palette rendering and provides hover/keyboard focus tooltips (R4).
 */
@Component({
  selector: 'app-production-summary-yield-chart',
  imports: [TranslatePipe],
  templateUrl: './production-summary-yield-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductionSummaryYieldChart {
  private readonly languageService = inject(LanguageService);
  private readonly themeService = inject(ThemeService);

  /**
   * Active tooltip for interactive inspection on hover and keyboard focus.
   */
  readonly activeTooltip = signal<DonutChartTooltipData | null>(null);

  /**
   * Shows active tooltip for the targeted donut slice.
   *
   * @param {SvgDonutSlice} slice - Target slice datum.
   */
  showTooltip(slice: SvgDonutSlice): void {
    this.activeTooltip.set({
      gradeName: slice.gradeName,
      quantityText: this.formatKg(slice.quantity),
      formattedPercentage: slice.formattedPercentage,
    });
  }

  /**
   * Hides the active tooltip.
   */
  hideTooltip(): void {
    this.activeTooltip.set(null);
  }

  /**
   * Summary data containing yield and grade distribution.
   */
  readonly summary = input<NormalizedProductionSummary | null>(null);

  readonly radius = 70;
  readonly circumference = 2 * Math.PI * this.radius;

  /**
   * Total yield quantity in kg.
   */
  readonly totalYield = computed<number>(() => this.summary()?.totalYield || 0);

  /**
   * Grade distribution items from summary.
   */
  readonly grades = computed<readonly ProductionSummaryGradeItem[]>(
    () => this.summary()?.grades || [],
  );

  /**
   * Computes SVG stroke dasharray, dashoffset, and theme-aware color for each donut slice.
   * Strictly preserves exact server percentage (even when 0) without overriding.
   */
  readonly slices = computed<readonly SvgDonutSlice[]>(() => {
    const list = this.grades();
    const total = this.totalYield();
    if (!list.length) {
      return [];
    }

    const currentLang = this.languageService.currentLang();
    const isDark = this.themeService.isDark();
    let accumulatedPct = 0;

    return list.map((g, idx) => {
      // Strictly preserve server-provided percentage if present (even if 0), only fallback if undefined/null
      const pct =
        g.percentage !== null && g.percentage !== undefined && typeof g.percentage === 'number'
          ? g.percentage
          : total > 0
            ? (g.quantity / total) * 100
            : 0;

      const strokeLength = (pct / 100) * this.circumference;
      const strokeDasharray = `${strokeLength} ${this.circumference - strokeLength}`;
      const strokeDashoffset = -((accumulatedPct / 100) * this.circumference);

      accumulatedPct += pct;

      // Color follows entity identity (harvestGradeId) and theme
      const color = getProductionGradeColor(g.harvestGradeId || idx, isDark);

      return {
        gradeId: g.harvestGradeId,
        gradeName: g.gradeName,
        quantity: g.quantity,
        percentage: pct,
        formattedPercentage: formatMonitoringPercentage(pct, currentLang),
        color,
        strokeDasharray,
        strokeDashoffset,
      };
    });
  });

  /**
   * Formats a kilogram quantity according to active locale.
   *
   * @param {number | null | undefined} kg - Weight in kg.
   * @returns {string} Formatted text or dash.
   */
  formatKg(kg: number | null | undefined): string {
    return formatMonitoringKg(kg, this.languageService.currentLang());
  }
}
