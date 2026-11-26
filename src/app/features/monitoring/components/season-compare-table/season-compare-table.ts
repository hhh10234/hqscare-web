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
} from '@app/features/monitoring/models/season-compare.model';
import {
  createSeasonBadgeRegistry,
  getSeasonBadge,
} from '@app/features/monitoring/utils/season-badge.util';
import { getSeasonColor } from '@app/features/monitoring/utils/season-palette.util';
import {
  formatMonitoringKg,
  formatMonitoringVnd,
} from '@app/features/monitoring/utils/monitoring-locale.util';

/**
 * Dynamic harvest grade row tracked uniquely by gradeId.
 */
export interface DynamicGradeRow {
  readonly gradeId: string;
  readonly gradeName: string;
}

/**
 * Detailed tabular comparison component for UC-085 Season Compare.
 * Provides accessible, side-by-side metric inspection across all compared seasons,
 * dynamic harvest grade distributions, and financial data-quality indicators.
 */
@Component({
  selector: 'app-season-compare-table',
  imports: [Tag, TranslatePipe],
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
