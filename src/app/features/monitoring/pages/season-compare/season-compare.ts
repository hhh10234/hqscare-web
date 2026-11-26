import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  OnInit,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { AuthService } from '@core/auth/auth.service';
import { DevSampleBanner } from '@app/features/monitoring/components/dev-sample-banner/dev-sample-banner';
import { SeasonCompareFinancialChart } from '@app/features/monitoring/components/season-compare-financial-chart/season-compare-financial-chart';
import { SeasonCompareSelector } from '@app/features/monitoring/components/season-compare-selector/season-compare-selector';
import { SeasonCompareTable } from '@app/features/monitoring/components/season-compare-table/season-compare-table';
import { SeasonCompareYieldChart } from '@app/features/monitoring/components/season-compare-yield-chart/season-compare-yield-chart';
import { SeasonBadgeRegistry } from '@app/features/monitoring/models/season-compare.model';
import { createSeasonBadgeRegistry } from '@app/features/monitoring/utils/season-badge.util';
import {
  SYNTHETIC_COMPARE_SEASONS,
  SYNTHETIC_COMPARE_ZONES,
  SYNTHETIC_SEASON_COMPARE_ITEMS,
} from '@app/features/monitoring/fixtures/monitoring-synthetic-data';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import { SeasonCompareService } from '@app/features/monitoring/services/season-compare.service';

/**
 * Smart container page coordinating the UC-085 Season Compare feature.
 * Strictly restricted to OrchardOwner. Compares 2-20 seasons in the same zone.
 * Adheres to zoneless, OnPush change detection, fail-closed financial/yield handling,
 * pure SVG data visualization, and seamless DEV-ONLY sample mode isolation.
 */
@Component({
  selector: 'app-season-compare',
  providers: [SeasonCompareService],
  imports: [
    ButtonDirective,
    TranslatePipe,
    DevSampleBanner,
    SeasonCompareSelector,
    SeasonCompareYieldChart,
    SeasonCompareFinancialChart,
    SeasonCompareTable,
  ],
  templateUrl: './season-compare.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonCompare implements OnInit {
  readonly service = inject(SeasonCompareService);
  readonly devSampleService = inject(MonitoringDevSampleService);
  private readonly authService = inject(AuthService);

  private previousSampleMode: boolean | null = null;

  readonly isAuthorized = this.service.isAuthorized;

  /**
   * Tracks simulated zone selection in DEV-ONLY Sample Mode, bound to session epoch.
   */
  readonly sampleSelectedZoneId = linkedSignal<number, string>({
    source: () => this.authService.sessionEpoch(),
    computation: () => SYNTHETIC_COMPARE_ZONES[0]?.id ?? 'dev-zone-01',
  });

  /**
   * Tracks simulated season selections in DEV-ONLY Sample Mode, bound to session epoch.
   */
  readonly sampleSelectedSeasonIds = linkedSignal<number, string[]>({
    source: () => this.authService.sessionEpoch(),
    computation: () => ['season-2024', 'season-2025', 'season-2026'],
  });

  /**
   * Available zones for current orchard, returning synthetic mock in sample mode.
   */
  readonly zones = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? SYNTHETIC_COMPARE_ZONES
      : this.service.zones();
  });

  /**
   * Selected zone ID from sample or service.
   */
  readonly selectedZoneId = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleSelectedZoneId()
      : this.service.selectedZoneId();
  });

  /**
   * Discovered seasons for selected zone, returning synthetic mock in sample mode.
   */
  readonly seasons = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? SYNTHETIC_COMPARE_SEASONS
      : this.service.seasons();
  });

  /**
   * Selected season IDs from sample or service.
   */
  readonly selectedSeasonIds = computed(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleSelectedSeasonIds()
      : this.service.selectedSeasonIds();
  });

  /**
   * Loading state for zone or season comparison.
   */
  readonly loading = computed(() => {
    return this.devSampleService.isSampleModeActive() ? false : this.service.loading();
  });

  /**
   * Error state for comparison operations.
   */
  readonly error = computed(() => {
    return this.devSampleService.isSampleModeActive() ? null : this.service.error();
  });

  /**
   * Compared season items matching active selection.
   */
  readonly comparedSeasons = computed(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const selected = this.sampleSelectedSeasonIds();
      return SYNTHETIC_SEASON_COMPARE_ITEMS.filter((s) => selected.includes(s.cropSeasonId));
    }
    return this.service.comparison()?.seasons || [];
  });

  /**
   * Effective compared seasons, providing DEV-ONLY synthetic mock data when sample mode is active.
   */
  readonly effectiveComparedSeasons = computed(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const compared = this.comparedSeasons();
      return compared.length >= 2 ? compared : SYNTHETIC_SEASON_COMPARE_ITEMS;
    }
    return this.comparedSeasons();
  });

  /**
   * Separate badge registry for DEV-ONLY Sample Mode, seeded from synthetic seasons catalog.
   */
  readonly sampleBadgeRegistry = computed<SeasonBadgeRegistry>(() => {
    return createSeasonBadgeRegistry([
      ...SYNTHETIC_COMPARE_SEASONS,
      ...SYNTHETIC_SEASON_COMPARE_ITEMS,
    ]);
  });

  /**
   * Active badge registry mapping full cropSeasonId to sequential badges (S1, S2, ...),
   * invariant under reordering and subsetting, separating sample and live contexts.
   */
  readonly badgeRegistry = computed<SeasonBadgeRegistry>(() => {
    return this.devSampleService.isSampleModeActive()
      ? this.sampleBadgeRegistry()
      : this.service.badgeRegistry();
  });

  constructor() {
    // Watch sample mode transitions to invalidate live requests upon entry and reload live context upon exit (R1)
    effect(() => {
      const isSample = this.devSampleService.isSampleModeActive();
      if (this.previousSampleMode === null) {
        this.previousSampleMode = isSample;
        return;
      }
      if (!this.previousSampleMode && isSample) {
        // Entry into SAMPLE mode: invalidate pending requests and reset local sample selections
        this.previousSampleMode = isSample;
        this.service.clear();
        this.sampleSelectedZoneId.set(SYNTHETIC_COMPARE_ZONES[0]?.id ?? 'dev-zone-01');
        this.sampleSelectedSeasonIds.set(['season-2024', 'season-2025', 'season-2026']);
      } else if (this.previousSampleMode && !isSample) {
        // Exit from SAMPLE mode: reset sample selections and reload authoritative zones
        this.previousSampleMode = isSample;
        this.sampleSelectedZoneId.set(SYNTHETIC_COMPARE_ZONES[0]?.id ?? 'dev-zone-01');
        this.sampleSelectedSeasonIds.set(['season-2024', 'season-2025', 'season-2026']);
        if (this.isAuthorized()) {
          void this.service.loadZones();
        }
      } else {
        this.previousSampleMode = isSample;
      }
    });
  }

  /**
   * Initializes component and triggers authoritative zone loading upon page entry when not in sample mode.
   */
  ngOnInit(): void {
    if (this.isAuthorized() && !this.devSampleService.isSampleModeActive()) {
      void this.service.loadZones();
    }
  }

  /**
   * Handles user zone selection.
   *
   * @param {string} zoneId - Selected zone identifier.
   */
  onZoneChange(zoneId: string): void {
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedZoneId.set(zoneId);
      this.sampleSelectedSeasonIds.set(['season-2024', 'season-2025']);
      return;
    }
    void this.service.selectZone(zoneId);
  }

  /**
   * Handles season checkbox toggling with local transitions in sample mode.
   *
   * @param {string} seasonId - Toggled season identifier.
   */
  onSeasonToggle(seasonId: string): void {
    if (this.devSampleService.isSampleModeActive()) {
      const current = this.sampleSelectedSeasonIds();
      if (current.includes(seasonId)) {
        if (current.length > 2) {
          this.sampleSelectedSeasonIds.set(current.filter((id) => id !== seasonId));
        }
      } else {
        if (current.length < 20) {
          this.sampleSelectedSeasonIds.set([...current, seasonId]);
        }
      }
      return;
    }
    this.service.toggleSeason(seasonId);
  }

  /**
   * Triggers the comparison calculation request.
   */
  onCompare(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    void this.service.compareSeasons();
  }

  /**
   * Reloads zones and clears comparison state.
   */
  onReload(): void {
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedZoneId.set(SYNTHETIC_COMPARE_ZONES[0]?.id ?? 'dev-zone-01');
      this.sampleSelectedSeasonIds.set(['season-2024', 'season-2025', 'season-2026']);
      return;
    }
    void this.service.loadZones();
  }
}
