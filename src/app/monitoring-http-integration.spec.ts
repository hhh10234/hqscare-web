import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CropSeasonComparisonResponse as CropSeasonComparisonDto } from '@api/models/crop-season-comparison-response';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { PaginatedListOfCropSeasonSummaryResponse as PaginatedListOfCropSeasonSummaryDto } from '@api/models/paginated-list-of-crop-season-summary-response';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProductionSummaryService } from '@features/monitoring/production-summary/services/production-summary.service';
import { SeasonCompareService } from '@features/monitoring/compare/services/season-compare.service';

describe('Monitoring HTTP Integration (Real Generated API & HttpClientTesting)', () => {
  let httpTesting: HttpTestingController;
  let productionService: ProductionSummaryService;
  let compareService: SeasonCompareService;

  const sessionStateSignal = signal<SessionState>('authenticated');
  const roleSignal = signal<string | null>(SYSTEM_ROLES[1]); // OrchardOwner
  const sessionEpochSignal = signal<number>(1);

  const mockAuthService = {
    sessionState: sessionStateSignal,
    role: roleSignal,
    sessionEpoch: sessionEpochSignal,
  };

  const mockTranslateService = {
    instant: (key: string, params?: Record<string, unknown>) => {
      if (params && params['traceId']) {
        return ` (Trace ID: ${params['traceId']})`;
      }
      return key;
    },
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStateSignal.set('authenticated');
    roleSignal.set(SYSTEM_ROLES[1]);
    sessionEpochSignal.set(1);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        ApiConfiguration,
        ProductionSummaryService,
        SeasonCompareService,
        { provide: AuthService, useValue: mockAuthService },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: () => 'orchard-1',
            selectionRevision: () => 0,
            data: () => ({ orchardId: 'orchard-1' }),
          },
        },
        { provide: TranslateService, useValue: mockTranslateService },
      ],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    productionService = TestBed.inject(ProductionSummaryService);
    compareService = TestBed.inject(SeasonCompareService);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  describe('ProductionSummaryService HTTP Integration', () => {
    const mockPreview: SeasonProductionSummaryPreviewDto = {
      cropSeasonId: 'season-http-1',
      seasonName: 'Spring 2026',
      orchardId: 'orchard-1',
      orchardName: 'Grand Orchard',
      zoneId: 'z-1',
      zoneName: 'Zone Alpha',
      totalYield: 32000,
      harvestRecordsCount: 15,
    };

    const mockPublished: SeasonProductionSummaryDto = {
      id: 'pub-sum-10',
      cropSeasonId: 'season-http-1',
      isPublished: true,
      publishedByUserId: 'user-owner-1',
      seasonName: 'Spring 2026',
      orchardId: 'orchard-1',
      orchardName: 'Grand Orchard',
      zoneId: 'z-1',
      zoneName: 'Zone Alpha',
      totalYield: 32000,
      publicationDate: '2026-11-25',
      publishedAt: '2026-11-25T10:00:00Z',
    };

    it('loads summary preview successfully via GET /api/crop-seasons/{id}/production-summary/preview', async () => {
      const loadPromise = productionService.loadSummary('season-http-1');

      const req = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/preview',
      );
      expect(req.request.method).toBe('GET');
      req.flush(mockPreview);

      await loadPromise;

      expect(productionService.summary()).toBeTruthy();
      expect(productionService.summary()?.cropSeasonId).toBe('season-http-1');
      expect(productionService.summary()?.isPublished).toBe(false);
      expect(productionService.mode()).toBe('preview');
      expect(productionService.canPublish()).toBe(true);
    });

    it('loads the published summary when preview returns 409 AlreadyPublished', async () => {
      const loadPromise = productionService.loadSummary('season-http-1');

      const previewReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/preview',
      );
      expect(previewReq.request.method).toBe('GET');
      previewReq.flush(
        {
          title: 'Conflict',
          status: 409,
          errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished,
        },
        { status: 409, statusText: 'Conflict' },
      );

      // Allow microtask to process catch branch
      await Promise.resolve();
      await Promise.resolve();

      expect(productionService.error()).toBeNull();
      const publishedReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary',
      );
      expect(publishedReq.request.method).toBe('GET');
      publishedReq.flush(mockPublished);

      await loadPromise;

      expect(productionService.summary()?.isPublished).toBe(true);
      expect(productionService.mode()).toBe('published');
      expect(productionService.canPublish()).toBe(false);
    });

    it('preserves a preview 404 without requesting the published summary', async () => {
      const loadPromise = productionService.loadSummary('season-http-1');
      const previewReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/preview',
      );
      expect(previewReq.request.method).toBe('GET');
      previewReq.flush(
        {
          title: 'Not Found',
          status: 404,
          errorCode: API_ERROR_CODES.CropSeason_NotFound,
          traceId: 'missing-preview-season',
        },
        { status: 404, statusText: 'Not Found' },
      );

      await loadPromise;

      httpTesting.expectNone('/api/crop-seasons/season-http-1/production-summary');
      expect(productionService.summary()).toBeNull();
      expect(productionService.error()?.status).toBe(404);
      expect(productionService.error()?.errorCode).toBe(API_ERROR_CODES.CropSeason_NotFound);
      expect(productionService.error()?.message).not.toContain('missing-preview-season');
      expect(productionService.error()?.message).toBe(
        'The selected crop season no longer exists. Select another one.',
      );
      expect(productionService.loading()).toBe(false);
      expect(productionService.canPublish()).toBe(false);
    });

    it('CooperativeRepresentative only queries published endpoint directly', async () => {
      roleSignal.set(SYSTEM_ROLES[0]); // CooperativeRepresentative

      const loadPromise = productionService.loadSummary('season-http-1');

      httpTesting.expectNone('/api/crop-seasons/season-http-1/production-summary/preview');
      const req = httpTesting.expectOne('/api/crop-seasons/season-http-1/production-summary');
      expect(req.request.method).toBe('GET');
      req.flush(mockPublished);

      await loadPromise;

      expect(productionService.summary()?.isPublished).toBe(true);
      expect(productionService.canPublish()).toBe(false);
    });

    it('publishes summary via POST and updates state to published on success (R3)', async () => {
      // First populate preview state
      const loadPromise = productionService.loadSummary('season-http-1');
      const loadReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/preview',
      );
      loadReq.flush(mockPreview);
      await loadPromise;

      expect(productionService.canPublish()).toBe(true);

      const publishPromise = productionService.publishSummary('season-http-1');
      const postReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/publish',
      );
      expect(postReq.request.method).toBe('POST');
      postReq.flush(mockPublished);

      const result = await publishPromise;
      expect(result).toBe(true);
      expect(productionService.publishSuccess()).toBe(true);
      expect(productionService.summary()?.isPublished).toBe(true);
      expect(productionService.canPublish()).toBe(false);
    });

    it('reconciles 409 conflict via GET published summary without replaying POST (R3)', async () => {
      const loadPromise = productionService.loadSummary('season-http-1');
      httpTesting
        .expectOne('/api/crop-seasons/season-http-1/production-summary/preview')
        .flush(mockPreview);
      await loadPromise;

      const publishPromise = productionService.publishSummary('season-http-1');
      const postReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/publish',
      );
      expect(postReq.request.method).toBe('POST');
      postReq.flush(
        { title: 'Conflict', status: 409, detail: 'Season summary already published' },
        { status: 409, statusText: 'Conflict' },
      );

      // Microtask tick for error reconciliation
      await Promise.resolve();
      await Promise.resolve();

      const reconReq = httpTesting.expectOne('/api/crop-seasons/season-http-1/production-summary');
      expect(reconReq.request.method).toBe('GET');
      reconReq.flush(mockPublished);

      const result = await publishPromise;
      expect(result).toBe(true);
      expect(productionService.summary()?.isPublished).toBe(true);
      expect(productionService.publishSuccess()).toBe(true);
    });

    it('reconciles status 0 network error via GET without replaying POST (R3)', async () => {
      const loadPromise = productionService.loadSummary('season-http-1');
      httpTesting
        .expectOne('/api/crop-seasons/season-http-1/production-summary/preview')
        .flush(mockPreview);
      await loadPromise;

      const publishPromise = productionService.publishSummary('season-http-1');
      const postReq = httpTesting.expectOne(
        '/api/crop-seasons/season-http-1/production-summary/publish',
      );
      expect(postReq.request.method).toBe('POST');
      postReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      // Microtask tick for error reconciliation
      await Promise.resolve();
      await Promise.resolve();

      const reconReq = httpTesting.expectOne('/api/crop-seasons/season-http-1/production-summary');
      expect(reconReq.request.method).toBe('GET');
      reconReq.flush(mockPublished);

      const result = await publishPromise;
      expect(result).toBe(true);
      expect(productionService.summary()?.isPublished).toBe(true);
    });

    it('does not request seasons when the dashboard belongs to another orchard', async () => {
      const pending = productionService.loadAvailableSeasons();
      const request = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      expect(request.request.params.get('orchardId')).toBe('orchard-1');
      request.flush({ orchardId: 'other-orchard' });
      await pending;
      httpTesting.expectNone((r) => r.url === '/api/crop-seasons');
      expect(productionService.seasonsError()).not.toBeNull();
    });

    it('discovers available seasons passing memberOrchardId from operational dashboard across all pages (§7.12)', async () => {
      const loadPromise = productionService.loadAvailableSeasons();

      const dashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      expect(dashReq.request.method).toBe('GET');
      dashReq.flush({
        orchardId: 'orchard-1',
        orchardName: 'Grand Orchard',
      });

      await Promise.resolve();
      await Promise.resolve();

      const seasonsReq = httpTesting.expectOne((r) => r.url === '/api/crop-seasons');
      expect(seasonsReq.request.method).toBe('GET');
      expect(seasonsReq.request.params.get('memberOrchardId')).toBe('orchard-1');
      expect(seasonsReq.request.params.get('pageNumber')).toBe('1');
      expect(seasonsReq.request.params.get('pageSize')).toBe('50');

      seasonsReq.flush({
        items: [{ id: 'season-1', seasonName: 'Season 1', varietyName: 'Ri6' }],
        metadata: {
          pageNumber: 1,
          pageSize: 50,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await loadPromise;

      expect(productionService.availableSeasons().length).toBe(1);
      expect(productionService.availableSeasons()[0].id).toBe('season-1');
      expect(productionService.seasonsLoading()).toBe(false);
    });

    it('fails closed and suppresses cropSeasonsGetPaged when dashboard has no orchard context (§7.12)', async () => {
      const loadPromise = productionService.loadAvailableSeasons();

      const dashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      expect(dashReq.request.method).toBe('GET');
      dashReq.flush({
        orchardId: null,
      });

      await loadPromise;

      httpTesting.expectNone('/api/crop-seasons');
      expect(productionService.availableSeasons()).toEqual([]);
      expect(productionService.seasonsLoading()).toBe(false);
      expect(productionService.seasonsError()).toBeNull();
    });

    it('CooperativeRepresentative does not query dashboard or crop seasons for discovery (§7.12)', async () => {
      roleSignal.set(SYSTEM_ROLES[0]); // CooperativeRepresentative

      const loadPromise = productionService.loadAvailableSeasons();
      await loadPromise;

      httpTesting.expectNone((r) => r.url.includes('/api/dashboards/orchard-operational'));
      httpTesting.expectNone('/api/crop-seasons');
      expect(productionService.availableSeasons()).toEqual([]);
      expect(productionService.seasonsLoading()).toBe(false);
    });
  });

  describe('SeasonCompareService HTTP Integration', () => {
    const mockDashboard: OrchardOperationalDashboardDto = {
      orchardId: 'orchard-1',
      orchardName: 'Southern Orchards',
      asOfDate: '2026-11-25',
      activeStages: [],
      currentSeasons: { totalCount: 0, items: [] },
      dueCare: { totalCount: 0, items: [] },
      overdueCare: { totalCount: 0, items: [] },
      todayWork: { totalCount: 0, items: [] },
      overdueWork: { totalCount: 0, items: [] },
      upcomingWork: { totalCount: 0, items: [] },
      pendingVerification: { totalCount: 0, items: [] },
      unresolvedFindings: { totalCount: 0, items: [] },
      inventoryShortages: { totalCount: 0, items: [] },
      financialKpis: {
        totalRecordedRevenue: 0,
        totalRecordedLaborCost: 0,
        totalVerifiedConsumableCost: 0,
        totalDirectExpenses: 0,
        estimatedOperationalCost: 0,
        estimatedMargin: 0,
        hasUnknownCost: false,
        hasUnrecordedLaborCost: false,
        unrecordedLaborTasksCount: 0,
        orchardToolPurchaseSpending: null,
        costAttributionStatus: 'Consistent',
      },
    };

    const mockZonesPaged: PaginatedListOfZoneDto = {
      items: [
        { id: 'zone-east', zoneName: 'East Field', orchardId: 'orchard-1' },
        { id: 'zone-west', zoneName: 'West Field', orchardId: 'orchard-1' },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };

    const mockSeasonsPaged: PaginatedListOfCropSeasonSummaryDto = {
      items: [
        {
          id: 's-1',
          seasonName: 'Season 2025',
          varietyName: 'Ri6',
          status: 'Completed',
          startDate: '2025-01-01',
          endDate: '2025-06-01',
          zoneId: 'zone-east',
          zoneName: 'East Field',
        },
        {
          id: 's-2',
          seasonName: 'Season 2026',
          varietyName: 'Ri6',
          status: 'Active',
          startDate: '2026-01-01',
          endDate: null,
          zoneId: 'zone-east',
          zoneName: 'East Field',
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 50,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };

    const mockComparison: CropSeasonComparisonDto = {
      orchardId: 'orchard-1',
      orchardName: 'Southern Orchards',
      zoneId: 'zone-east',
      zoneName: 'East Field',
      seasons: [
        {
          cropSeasonId: 's-1',
          seasonName: 'Season 2025',
          variety: 'Ri6',
          startDate: '2025-01-01',
          endDate: '2025-06-01',
          status: 'Completed',
          yieldMetrics: {
            totalActualYieldKg: 18000,
          },
          financialMetrics: {
            totalRecordedLaborCost: 10000000,
            totalVerifiedConsumableCost: 8000000,
            totalDirectExpenses: 4000000,
            totalRecordedRevenue: 50000000,
            estimatedOperationalCost: 22000000,
            estimatedMargin: 28000000,
            hasUnknownCost: false,
            hasUnrecordedLaborCost: false,
            unrecordedLaborTasksCount: 0,
          },
        },
        {
          cropSeasonId: 's-2',
          seasonName: 'Season 2026',
          variety: 'Ri6',
          startDate: '2026-01-01',
          endDate: null,
          status: 'Active',
          yieldMetrics: {
            totalActualYieldKg: 22000,
          },
          financialMetrics: {
            totalRecordedLaborCost: 12000000,
            totalVerifiedConsumableCost: 10000000,
            totalDirectExpenses: 5000000,
            totalRecordedRevenue: 65000000,
            estimatedOperationalCost: 27000000,
            estimatedMargin: 38000000,
            hasUnknownCost: false,
            hasUnrecordedLaborCost: false,
            unrecordedLaborTasksCount: 0,
          },
        },
      ],
    };

    it('does not request zones when the dashboard belongs to another orchard', async () => {
      const pending = compareService.loadZones();
      const request = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      expect(request.request.params.get('orchardId')).toBe('orchard-1');
      request.flush({ ...mockDashboard, orchardId: 'other-orchard' });
      await pending;
      httpTesting.expectNone((r) => r.url.includes('/api/orchards/'));
      expect(compareService.error()).not.toBeNull();
    });

    it('loads operational dashboard and queries authoritative zones via GET /api/orchards/{id}/zones (R2)', async () => {
      const loadPromise = compareService.loadZones();

      const dashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      expect(dashReq.request.method).toBe('GET');
      dashReq.flush(mockDashboard);

      await Promise.resolve();
      await Promise.resolve();

      const zonesReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/orchards/orchard-1/zones'),
      );
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush(mockZonesPaged);

      await Promise.resolve();
      await Promise.resolve();

      // Auto selects first zone 'zone-east'
      const seasonsReq = httpTesting.expectOne(
        (r) => r.url.includes('/api/crop-seasons') && r.params.get('zoneId') === 'zone-east',
      );
      expect(seasonsReq.request.method).toBe('GET');
      expect(seasonsReq.request.params.get('memberOrchardId')).toBe('orchard-1');
      expect(seasonsReq.request.params.get('zoneId')).toBe('zone-east');
      expect(seasonsReq.request.params.get('pageNumber')).toBe('1');
      expect(seasonsReq.request.params.get('pageSize')).toBe('50');
      seasonsReq.flush(mockSeasonsPaged);

      await Promise.resolve();
      await Promise.resolve();

      // Auto triggers compare for initial 2 selections
      const compareReq = httpTesting.expectOne((r) => r.url.includes('/crop-seasons/compare'));
      expect(compareReq.request.method).toBe('GET');
      compareReq.flush(mockComparison);

      await loadPromise;
      await Promise.resolve();
      await Promise.resolve();

      expect(compareService.zones().length).toBe(2);
      expect(compareService.zones()[0].id).toBe('zone-east');
      expect(compareService.zones()[1].id).toBe('zone-west');
      expect(compareService.comparison()).toBeTruthy();
    });

    it('invalidates comparison when zone changes per FE07-040 and passes memberOrchardId (§7.12)', async () => {
      // Prime orchard context via loadZones
      const loadPromise = compareService.loadZones();
      const dashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      dashReq.flush(mockDashboard);
      await Promise.resolve();
      await Promise.resolve();

      const zonesReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/orchards/orchard-1/zones'),
      );
      zonesReq.flush(mockZonesPaged);
      await Promise.resolve();
      await Promise.resolve();

      // Drain initial auto-select
      const initialSeasonsReq = httpTesting.expectOne(
        (r) => r.url.includes('/api/crop-seasons') && r.params.get('zoneId') === 'zone-east',
      );
      initialSeasonsReq.flush(mockSeasonsPaged);
      await Promise.resolve();
      await Promise.resolve();

      const initialCompareReq = httpTesting.expectOne((r) =>
        r.url.includes('/crop-seasons/compare'),
      );
      initialCompareReq.flush(mockComparison);
      await loadPromise;
      await Promise.resolve();
      await Promise.resolve();

      // Now switch zone to zone-west
      const selectPromise = compareService.selectZone('zone-west');

      const seasonsReq = httpTesting.expectOne(
        (r) => r.url.includes('/api/crop-seasons') && r.params.get('zoneId') === 'zone-west',
      );
      expect(seasonsReq.request.method).toBe('GET');
      expect(seasonsReq.request.params.get('memberOrchardId')).toBe('orchard-1');
      expect(seasonsReq.request.params.get('zoneId')).toBe('zone-west');
      expect(seasonsReq.request.params.get('pageSize')).toBe('50');
      seasonsReq.flush(mockSeasonsPaged);

      await Promise.resolve();
      await Promise.resolve();

      const compareReq = httpTesting.expectOne((r) => r.url.includes('/crop-seasons/compare'));
      compareReq.flush(mockComparison);

      await selectPromise;
      await Promise.resolve();
      await Promise.resolve();

      expect(compareService.selectedZoneId()).toBe('zone-west');
      expect(compareService.comparison()).toBeTruthy();

      // Invalidate on toggle
      compareService.toggleSeason('s-1');
      expect(compareService.comparison()).toBeNull();
    });

    it('fails closed and suppresses cropSeasonsGetPaged when orchardId is missing or auth epoch changes (§7.12)', async () => {
      // 1. Without loading zones (orchardId is null), selectZone does not call API
      const unprimedPromise = compareService.selectZone('zone-east');
      await unprimedPromise;
      httpTesting.expectNone((r) => r.url.includes('/api/crop-seasons'));

      // 2. Load zones with null orchardId -> does not call zones or crop-seasons
      const loadPromise = compareService.loadZones();
      const dashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      dashReq.flush({ ...mockDashboard, orchardId: null });
      await loadPromise;

      httpTesting.expectNone((r) => r.url.includes('/api/orchards/'));
      httpTesting.expectNone((r) => r.url.includes('/api/crop-seasons'));
      expect(compareService.zones()).toEqual([]);

      // 3. Auth epoch change clears context and suppresses selectZone
      const primePromise = compareService.loadZones();
      const primeDashReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/dashboards/orchard-operational'),
      );
      primeDashReq.flush(mockDashboard);
      await Promise.resolve();
      await Promise.resolve();

      const primeZonesReq = httpTesting.expectOne((r) =>
        r.url.includes('/api/orchards/orchard-1/zones'),
      );
      primeZonesReq.flush({
        items: [],
        metadata: {
          hasNextPage: false,
          pageNumber: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
        },
      });
      await primePromise;

      // Invalidate via epoch
      sessionEpochSignal.set(2);
      TestBed.flushEffects();

      const epochPromise = compareService.selectZone('zone-east');
      await epochPromise;
      httpTesting.expectNone((r) => r.url.includes('/api/crop-seasons'));
    });
  });
});
