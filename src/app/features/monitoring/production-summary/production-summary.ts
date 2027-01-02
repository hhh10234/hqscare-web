import { isRecordId } from '@core/routing/utils/route-url.util';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Message } from 'primeng/message';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { isRecord } from '@shared/utils/type-guards.util';
import { DevSampleBanner } from '@app/composition/monitoring/dev-sample-banner/dev-sample-banner';
import { ProductionSummaryDetails } from './components/production-summary-details/production-summary-details';
import {
  SYNTHETIC_PRODUCTION_SUMMARY_DRAFT,
  SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED,
  SYNTHETIC_SUMMARY_AVAILABLE_SEASONS,
} from '@core/monitoring/fixtures/monitoring-synthetic-data';
import { NormalizedProductionSummary } from '@core/monitoring/models/production-summary.model';
import { MonitoringDevSampleService } from '@core/monitoring/services/monitoring-dev-sample.service';
import { ProductionSummaryService, SeasonOptionItem } from './services/production-summary.service';

/**
 * Smart container page coordinating the UC-087 Production Summary feature.
 * Accessible to OrchardOwner (preview, publish) and CooperativeRepresentative (read-only for published summaries).
 * Provides authoritative season selection dropdown, deep-link synchronization without duplicate GET requests (R1),
 * comprehensive DEV-ONLY sample mode transitions (R4), and safe typed error presentations (R5).
 */
@Component({
  selector: 'app-production-summary',
  providers: [ProductionSummaryService],
  imports: [
    AppFilterComponent,
    ButtonDirective,
    FormsModule,
    InputText,
    Select,
    Skeleton,
    Message,
    TranslatePipe,
    DevSampleBanner,
    ProductionSummaryDetails,
  ],
  templateUrl: './production-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductionSummary implements OnInit {
  readonly service = inject(ProductionSummaryService);
  readonly devSampleService = inject(MonitoringDevSampleService);
  private readonly authService = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly languageService = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private previousSampleMode: boolean | null = null;
  private lastLoadedSeasonId: string | null = null;

  /**
   * Tracks simulated publish status in DEV-ONLY Sample Mode, bound to mode and session epoch.
   */
  readonly samplePublished = linkedSignal<readonly [boolean, number], boolean>({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: () => false,
  });

  /**
   * Currently selected season ID in DEV-ONLY sample mode.
   */
  readonly sampleSelectedSeasonId = linkedSignal<readonly [boolean, number], string>({
    source: () =>
      [this.devSampleService.isSampleModeActive(), this.authService.sessionEpoch()] as const,
    computation: ([isSample]) => (isSample ? SYNTHETIC_SUMMARY_AVAILABLE_SEASONS[0].id : ''),
  });

  /**
   * Active cropSeasonId bound to input form.
   */
  readonly inputSeasonId = signal<string>('');

  readonly isOwner = this.service.isOwner;
  readonly isCooperative = this.service.isCooperative;
  readonly isAuthorized = this.service.isAuthorized;
  readonly mode = this.service.mode;

  /**
   * Discovered crop seasons, fully decoupled in sample mode.
   */
  readonly availableSeasons = computed<readonly SeasonOptionItem[]>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return SYNTHETIC_SUMMARY_AVAILABLE_SEASONS;
    }
    return this.service.availableSeasons();
  });

  readonly seasonsLoading = computed<boolean>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return false;
    }
    return this.service.seasonsLoading();
  });

  readonly seasonsError = computed(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return null;
    }
    return this.service.seasonsError();
  });

  readonly summary = this.service.summary;

  readonly loading = computed<boolean>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return false;
    }
    return this.service.loading();
  });

  readonly publishing = computed<boolean>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return false;
    }
    return this.service.publishing();
  });

  readonly error = computed(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return null;
    }
    return this.service.error();
  });

  readonly publishSuccess = computed<boolean>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      return this.samplePublished();
    }
    return this.service.publishSuccess();
  });

  readonly canPublish = computed<boolean>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      const current = this.effectiveSummary();
      const count = current?.harvestRecordsCount;
      return (
        this.isOwner() &&
        current != null &&
        !current.isPublished &&
        count !== null &&
        count !== undefined &&
        count > 0
      );
    }
    return this.service.canPublish();
  });

  /**
   * Mutable options array for PrimeNG Select.
   */
  readonly selectOptions = computed<SeasonOptionItem[]>(() => [...this.availableSeasons()]);

  /**
   * Effective summary data, providing DEV-ONLY synthetic mock with local state transitions in sample mode.
   */
  readonly effectiveSummary = computed<NormalizedProductionSummary | null>(() => {
    if (this.devSampleService.isSampleModeActive()) {
      // Subscribe to reactive language signal so language toggles immediately update suffix (R4)
      this.languageService.currentLang();
      const selectedId = this.sampleSelectedSeasonId();
      if (selectedId === SYNTHETIC_SUMMARY_AVAILABLE_SEASONS[1]?.id) {
        return SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED;
      }
      if (this.samplePublished()) {
        const suffix = this.translate.instant(' (Sample Published - Local Preview Only)');
        return {
          ...SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED,
          seasonName: `${SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED.seasonName}${suffix}`,
          isPublished: true,
          publishedAt: '2026-11-25T08:00:00Z',
        };
      }
      return this.isOwner()
        ? SYNTHETIC_PRODUCTION_SUMMARY_DRAFT
        : SYNTHETIC_PRODUCTION_SUMMARY_PUBLISHED;
    }
    return this.summary();
  });

  readonly hasSummary = computed<boolean>(() => this.effectiveSummary() != null);

  /** Present only the documented no-harvest response as an informational state. */
  protected readonly hasNoHarvestData = computed(() => {
    const error = this.error();
    return (
      !this.hasSummary() &&
      error?.kind === 'http' &&
      error.status === 400 &&
      error.errorCode === API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords
    );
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
        // Entry into SAMPLE mode: clear live state and in-flight generations
        this.previousSampleMode = isSample;
        this.service.clear();
        this.samplePublished.set(false);
        this.sampleSelectedSeasonId.set(SYNTHETIC_SUMMARY_AVAILABLE_SEASONS[0].id);
        this.inputSeasonId.set('');
        this.lastLoadedSeasonId = null;
      } else if (this.previousSampleMode && !isSample) {
        // Exit from SAMPLE mode: clear sample state and restore authoritative live context
        this.previousSampleMode = isSample;
        this.samplePublished.set(false);
        this.inputSeasonId.set('');
        this.lastLoadedSeasonId = null;
        void this.service.loadAvailableSeasons();
        const queryId = this.route.snapshot?.queryParams?.['cropSeasonId'];
        this.restoreSeason(queryId);
      } else {
        this.previousSampleMode = isSample;
      }
    });
  }

  /**
   * Initializes component, loads authoritative seasons, and subscribes to query parameter changes.
   */
  ngOnInit(): void {
    if (!this.devSampleService.isSampleModeActive()) {
      void this.service.loadAvailableSeasons();
    }

    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (this.devSampleService.isSampleModeActive()) {
        return;
      }
      this.restoreSeason(params['cropSeasonId']);
    });
  }

  /**
   * Restores a valid season link or clears the selection when navigating back to the empty page.
   * @param raw - Current season query parameter.
   */
  private restoreSeason(raw: unknown): void {
    const seasonId = typeof raw === 'string' && isRecordId(raw) ? raw : null;
    if (seasonId === this.lastLoadedSeasonId) return;
    this.lastLoadedSeasonId = seasonId;
    this.inputSeasonId.set(seasonId ?? '');
    if (seasonId) void this.service.loadSummary(seasonId);
    else this.service.clearSelection();
  }

  /**
   * Handles season selection from the authoritative dropdown.
   *
   * @param {string | null} seasonId - Selected season identifier.
   */
  onSeasonSelect(seasonId: string | null): void {
    if (!seasonId) {
      return;
    }
    this.inputSeasonId.set(seasonId);
    if (this.devSampleService.isSampleModeActive()) {
      this.sampleSelectedSeasonId.set(seasonId);
      this.samplePublished.set(false);
      return;
    }
    this.navigateToSeason(seasonId);
  }

  /**
   * Triggers manual search or reloads for the specified season ID.
   */
  onSearch(): void {
    const seasonId = this.inputSeasonId().trim();
    if (seasonId) {
      if (this.devSampleService.isSampleModeActive()) {
        this.sampleSelectedSeasonId.set(seasonId);
        return;
      }
      this.navigateToSeason(seasonId);
    }
  }

  /**
   * Navigates to query param destination while strictly preventing duplicate GET requests (R1).
   *
   * @param {string} seasonId - Target season identifier.
   */
  private navigateToSeason(seasonId: string): void {
    if (!isRecordId(seasonId)) return;
    const currentParam = this.route.snapshot?.queryParams?.['cropSeasonId'];
    if (currentParam === seasonId) {
      if (this.lastLoadedSeasonId !== seasonId) {
        this.lastLoadedSeasonId = seasonId;
        void this.service.loadSummary(seasonId);
      }
    } else {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { cropSeasonId: seasonId },
        queryParamsHandling: 'merge',
        preserveFragment: true,
      });
    }
  }

  /**
   * Retries loading the available seasons discovery.
   */
  onRetrySeasons(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    void this.service.loadAvailableSeasons();
  }

  /**
   * Retries loading the current season summary.
   */
  onRetry(): void {
    if (this.devSampleService.isSampleModeActive()) {
      return;
    }
    const seasonId =
      this.lastLoadedSeasonId ?? (this.inputSeasonId().trim() || this.summary()?.cropSeasonId);
    if (seasonId && isRecordId(seasonId)) {
      this.lastLoadedSeasonId = seasonId;
      void this.service.loadSummary(seasonId);
    }
  }

  /**
   * Resolves displayable error message from seasons discovery error payload.
   *
   * @param {unknown} err - Error payload (string or object).
   * @returns {string} Error message string.
   */
  getSeasonsErrorMessage(err: unknown): string {
    if (typeof err === 'string') {
      return err;
    }
    if (isRecord(err)) {
      const msg = err['message'];
      if (typeof msg === 'string') {
        return msg;
      }
    }
    return '';
  }

  /**
   * Dispatches publication mutation for the current season summary.
   * In DEV-ONLY sample mode, executes local state transition with clear label (R4).
   *
   * @param {string} seasonId - Season identifier to publish.
   */
  onPublishTriggered(seasonId: string): void {
    if (this.devSampleService.isSampleModeActive()) {
      this.samplePublished.set(true);
      return;
    }
    void this.service.publishSummary(seasonId);
  }
}
