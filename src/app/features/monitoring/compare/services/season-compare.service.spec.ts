import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Api } from '@api/api';
import { cropSeasonsCompareCropSeasons } from '@api/fn/crop-seasons/crop-seasons-compare-crop-seasons';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { dashboardsGetOrchardOperationalDashboard } from '@api/fn/dashboards/dashboards-get-orchard-operational-dashboard';
import { orchardsGetZones } from '@api/fn/orchards/orchards-get-zones';
import { CropSeasonComparisonResponse as CropSeasonComparisonDto } from '@api/models/crop-season-comparison-response';
import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';
import { PaginatedListOfCropSeasonSummaryResponse as PaginatedListOfCropSeasonSummaryDto } from '@api/models/paginated-list-of-crop-season-summary-response';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { isRecord } from '@shared/utils/type-guards.util';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeasonCompareService } from './season-compare.service';

function makeMockOperationalDashboard(): OrchardOperationalDashboardDto {
  return {
    orchardId: 'orchard-1',
    orchardName: 'Grand Orchard',
    asOfDate: '2026-11-20',
    activeStages: [],
    currentSeasons: {
      totalCount: 2,
      items: [
        {
          zoneId: 'z-1',
          zoneName: 'Zone Alpha',
          cropSeasonId: 's-1',
          seasonName: 'Spring 2026',
          status: 'Active',
          currentStageName: 'Harvest',
          startDate: '2026-01-01',
          endDate: null,
          totalActualYieldKg: 20000,
          totalRecordedRevenue: 60000000,
          totalRecordedLaborCost: 15000000,
          totalVerifiedConsumableCost: 10000000,
          totalDirectExpenses: 5000000,
          estimatedOperationalCost: 30000000,
          estimatedMargin: 30000000,
          costAttributionStatus: 'Consistent',
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
        {
          zoneId: 'z-2',
          zoneName: 'Zone Beta',
          cropSeasonId: 's-2',
          seasonName: 'Winter 2025',
          status: 'Active',
          currentStageName: 'Fruiting',
          startDate: '2025-10-01',
          endDate: null,
          totalActualYieldKg: 15000,
          totalRecordedRevenue: 45000000,
          totalRecordedLaborCost: 12000000,
          totalVerifiedConsumableCost: 8000000,
          totalDirectExpenses: 4000000,
          estimatedOperationalCost: 24000000,
          estimatedMargin: 21000000,
          costAttributionStatus: 'Consistent',
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
      ],
    },
    dueCare: { totalCount: 0, items: [] },
    overdueCare: { totalCount: 0, items: [] },
    todayWork: { totalCount: 0, items: [] },
    overdueWork: { totalCount: 0, items: [] },
    upcomingWork: { totalCount: 0, items: [] },
    pendingVerification: { totalCount: 0, items: [] },
    unresolvedFindings: { totalCount: 0, items: [] },
    inventoryShortages: { totalCount: 0, items: [] },
    financialKpis: {
      totalRecordedRevenue: 105000000,
      totalRecordedLaborCost: 27000000,
      totalVerifiedConsumableCost: 18000000,
      totalDirectExpenses: 9000000,
      estimatedOperationalCost: 54000000,
      estimatedMargin: 51000000,
      hasUnknownCost: false,
      hasUnrecordedLaborCost: false,
      unrecordedLaborTasksCount: 0,
      orchardToolPurchaseSpending: null,
      costAttributionStatus: 'Consistent',
    },
  };
}

function makeMockPagedSeasons(count = 2): PaginatedListOfCropSeasonSummaryDto {
  const items = [
    {
      id: 's-1',
      seasonName: 'Spring 2025',
      varietyName: 'Ri6',
      status: 'Completed',
      startDate: '2025-01-01',
      endDate: '2025-06-30',
      zoneId: 'z-1',
      zoneName: 'Zone Alpha',
    },
    {
      id: 's-2',
      seasonName: 'Spring 2026',
      varietyName: 'Ri6',
      status: 'Active',
      startDate: '2026-01-01',
      endDate: null,
      zoneId: 'z-1',
      zoneName: 'Zone Alpha',
    },
  ];

  return {
    items: items.slice(0, count),
    metadata: {
      pageNumber: 1,
      pageSize: 50,
      totalCount: count,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };
}

function makeMockComparisonDto(): CropSeasonComparisonDto {
  return {
    orchardId: 'orchard-1',
    orchardName: 'Grand Orchard',
    zoneId: 'z-1',
    zoneName: 'Zone Alpha',
    seasons: [
      {
        cropSeasonId: 's-1',
        seasonName: 'Spring 2025',
        variety: 'Ri6',
        startDate: '2025-01-01',
        endDate: '2025-06-30',
        status: 'Completed',
        yieldMetrics: {
          totalActualYieldKg: 20000,
        },
        financialMetrics: {
          totalRecordedLaborCost: 15000000,
          totalVerifiedConsumableCost: 10000000,
          totalDirectExpenses: 5000000,
          totalRecordedRevenue: 60000000,
          estimatedOperationalCost: 30000000,
          estimatedMargin: 30000000,
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
      },
      {
        cropSeasonId: 's-2',
        seasonName: 'Spring 2026',
        variety: 'Ri6',
        startDate: '2026-01-01',
        endDate: null,
        status: 'Active',
        yieldMetrics: {
          totalActualYieldKg: 24000,
        },
        financialMetrics: {
          totalRecordedLaborCost: 18000000,
          totalVerifiedConsumableCost: 12000000,
          totalDirectExpenses: 6000000,
          totalRecordedRevenue: 75000000,
          estimatedOperationalCost: 36000000,
          estimatedMargin: 39000000,
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
          unrecordedLaborTasksCount: 0,
        },
      },
    ],
  };
}

class MockAuthService {
  readonly sessionState = signal<SessionState>('authenticated');
  readonly role = signal<string | null>(SYSTEM_ROLES[1]); // OrchardOwner
  readonly sessionEpoch = signal<number>(1);
}

class MockApi {
  invoke = vi.fn();
}

describe('SeasonCompareService', () => {
  let service: SeasonCompareService;
  let mockAuth: MockAuthService;
  let mockApi: MockApi;

  const selectedId = signal('orchard-1');
  const revision = signal(0);
  beforeEach(() => {
    selectedId.set('orchard-1');
    revision.set(0);
    mockAuth = new MockAuthService();
    mockApi = new MockApi();

    const mockTranslateService = {
      instant: (key: string, params?: Record<string, unknown>) => {
        if (params && params['traceId']) {
          return ` (Trace ID: ${params['traceId']})`;
        }
        return key;
      },
    };

    TestBed.configureTestingModule({
      providers: [
        SeasonCompareService,
        { provide: AuthService, useValue: mockAuth },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: selectedId,
            selectionRevision: revision,
            data: () => ({ orchardId: selectedId() }),
          },
        },
        { provide: Api, useValue: mockApi },
        { provide: TranslateService, useValue: mockTranslateService },
      ],
    });

    service = TestBed.inject(SeasonCompareService);
  });

  /**
   * Helper to prime authoritative orchard context on the service via loadZones.
   *
   * @param {string} [orchardId='orchard-1'] - Orchard ID to seed into dashboard mock.
   * @returns {Promise<void>} Resolves when zones have loaded.
   */
  async function primeOrchardContext(orchardId = 'orchard-1'): Promise<void> {
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({
          ...makeMockOperationalDashboard(),
          orchardId,
        });
      }
      if (fn === orchardsGetZones) {
        return Promise.resolve({
          items: [{ id: 'z-1', zoneName: 'Zone Alpha' }],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      }
      return Promise.reject(new Error('Unknown fn'));
    });
    await service.loadZones();
  }

  it('rejects a dashboard for another orchard before discovering its zones', async () => {
    mockApi.invoke.mockResolvedValueOnce({ ...makeMockOperationalDashboard(), orchardId: 'other' });
    mockApi.invoke.mockResolvedValue({ items: [], metadata: { hasNextPage: false } });
    await service.loadZones();
    expect(mockApi.invoke).toHaveBeenCalledTimes(1);
    expect(service.zones()).toEqual([]);
    expect(service.loading()).toBe(false);
    expect(service.error()).not.toBeNull();
  });

  it('scopes discovery to the selected orchard and discards old orchard failures', async () => {
    let rejectOld: (reason: Error) => void = () => undefined;
    mockApi.invoke.mockReturnValueOnce(
      new Promise<never>((_resolve, reject) => {
        rejectOld = reject;
      }),
    );
    const previous = service.loadZones();
    expect(mockApi.invoke).toHaveBeenLastCalledWith(dashboardsGetOrchardOperationalDashboard, {
      boundedLimit: 5,
      orchardId: 'orchard-1',
    });
    selectedId.set('orchard-2');
    revision.update((value) => value + 1);
    expect(service.zones()).toEqual([]);
    expect(service.error()).toBeNull();
    mockApi.invoke.mockResolvedValueOnce({
      ...makeMockOperationalDashboard(),
      orchardId: 'orchard-2',
    });
    mockApi.invoke.mockResolvedValueOnce({ items: [{ id: 'zone-b', zoneName: 'Zone B' }] });
    mockApi.invoke.mockResolvedValueOnce({ items: [], metadata: { hasNextPage: false } });
    await service.loadZones();
    expect(mockApi.invoke).toHaveBeenCalledWith(dashboardsGetOrchardOperationalDashboard, {
      boundedLimit: 5,
      orchardId: 'orchard-2',
    });
    rejectOld(new Error('Old orchard failed.'));
    await previous;
    expect(service.error()).toBeNull();
    expect(service.zones()).toEqual([expect.objectContaining({ id: 'zone-b' })]);
  });

  it('checks OrchardOwner authorization and authorizes valid user', () => {
    expect(service.isAuthorized()).toBe(true);

    mockAuth.role.set(SYSTEM_ROLES[0]); // CooperativeRepresentative
    expect(service.isAuthorized()).toBe(false);
  });

  it('loads zones and populates available zones authoritatively', async () => {
    const mockZones: PaginatedListOfZoneDto = {
      items: [
        { id: 'z-1', zoneName: 'Zone Alpha' },
        { id: 'z-2', zoneName: 'Zone Beta' },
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

    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve(makeMockOperationalDashboard());
      }
      if (fn === orchardsGetZones) {
        return Promise.resolve(mockZones);
      }
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadZones();

    expect(service.zones().length).toBe(2);
    expect(service.zones()[0].name).toBe('Zone Alpha');
    expect(service.zones()[1].name).toBe('Zone Beta');
  });

  it('fails cleanly without bounded fallback when authoritative zone discovery fails', async () => {
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve(makeMockOperationalDashboard());
      }
      if (fn === orchardsGetZones) {
        return Promise.reject(new HandledHttpError({ status: 500, message: 'Server error' }));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadZones();

    expect(service.zones().length).toBe(0);
    expect(service.status()).toBe('error');
    expect(service.error()?.status).toBe(500);
    expect(service.failedRead()).toBe('zones');
  });

  it('retries discovery under the same orchard and zone and clears the failed stage on success', async () => {
    await primeOrchardContext('orchard-1');
    mockApi.invoke.mockRejectedValueOnce(new HandledHttpError({ status: 500, message: 'Offline' }));
    await service.selectZone('z-1');
    expect(service.failedRead()).toBe('seasons');
    expect(service.selectedZoneId()).toBe('z-1');
    mockApi.invoke
      .mockResolvedValueOnce(makeMockPagedSeasons(2))
      .mockResolvedValueOnce(makeMockComparisonDto());
    await service.selectZone('z-1');
    expect(service.failedRead()).toBeUndefined();
    expect(service.seasons()).toHaveLength(2);
  });

  it('selects zone and resets season selections per FE07-040, passing memberOrchardId to cropSeasonsGetPaged (§7.12)', async () => {
    await primeOrchardContext('orchard-1');

    let passedParams: Record<string, unknown> | null = null;
    mockApi.invoke.mockImplementation((fn: unknown, params: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        if (isRecord(params)) {
          passedParams = params;
        }
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      if (fn === cropSeasonsCompareCropSeasons) {
        return Promise.resolve(makeMockComparisonDto());
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');

    expect(passedParams).toEqual({
      memberOrchardId: 'orchard-1',
      zoneId: 'z-1',
      pageNumber: 1,
      pageSize: 50,
    });
    expect(service.selectedZoneId()).toBe('z-1');
    expect(service.seasons().length).toBe(2);
    expect(service.hasB1Warning()).toBe(false);
  });

  it('flags Dependency B1 warning banner when fewer than 2 seasons are discovered', async () => {
    await primeOrchardContext('orchard-1');

    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(1));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');

    expect(service.seasons().length).toBe(1);
    expect(service.hasB1Warning()).toBe(true);
  });

  it('fails closed and suppresses cropSeasonsGetPaged when orchard context is missing (§7.12)', async () => {
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({
          ...makeMockOperationalDashboard(),
          orchardId: null,
        });
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadZones();
    expect(service.zones().length).toBe(0);

    const getPagedSpy = vi.fn();
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        getPagedSpy();
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');
    expect(getPagedSpy).not.toHaveBeenCalled();
    expect(service.seasons().length).toBe(0);
  });

  it('fails closed and resets orchardId when auth epoch changes or user is not authorized (§7.12)', async () => {
    await primeOrchardContext('orchard-1');

    const getPagedSpy = vi.fn();
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        getPagedSpy();
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    // Invalidate auth via epoch change
    mockAuth.sessionEpoch.set(2);
    TestBed.flushEffects();

    await service.selectZone('z-1');
    expect(getPagedSpy).not.toHaveBeenCalled();
    expect(service.seasons().length).toBe(0);
  });

  it('fails closed when toggling or setting seasons with empty discovery or undiscovered IDs', async () => {
    // Empty discovery: toggleSeason does nothing
    service.toggleSeason('s-1');
    expect(service.selectedSeasonIds()).toEqual([]);

    // Empty discovery: setSelectedSeasons resets to []
    service.setSelectedSeasons(['s-1', 's-2']);
    expect(service.selectedSeasonIds()).toEqual([]);

    await primeOrchardContext('orchard-1');

    // Populate seasons via selectZone
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(2)); // provides s-1, s-2
      }
      return Promise.reject(new Error('Unknown fn'));
    });
    await service.selectZone('z-1');

    // Reset selection to []
    service.setSelectedSeasons([]);
    expect(service.selectedSeasonIds()).toEqual([]);

    // Toggle valid discovered season
    service.toggleSeason('s-1');
    expect(service.selectedSeasonIds()).toEqual(['s-1']);

    // Toggle undiscovered season: ignored
    service.toggleSeason('s-999');
    expect(service.selectedSeasonIds()).toEqual(['s-1']);

    // Toggle another valid season
    service.toggleSeason('s-2');
    expect(service.selectedSeasonIds()).toEqual(['s-1', 's-2']);

    // Toggle off s-1
    service.toggleSeason('s-1');
    expect(service.selectedSeasonIds()).toEqual(['s-2']);

    // Set selection filtering out undiscovered
    service.setSelectedSeasons(['s-1', 's-999']);
    expect(service.selectedSeasonIds()).toEqual(['s-1']);
  });

  it('executes comparison and populates result DTO', async () => {
    await primeOrchardContext('orchard-1');

    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      if (fn === cropSeasonsCompareCropSeasons) {
        return Promise.resolve(makeMockComparisonDto());
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');
    service.setSelectedSeasons(['s-1', 's-2']);
    await service.compareSeasons();

    expect(service.comparison()).toBeTruthy();
    expect(service.comparison()?.seasons.length).toBe(2);
    expect(service.error()).toBeNull();
  });

  it('fails closed and zeroes comparison on comparison error per FE07-042', async () => {
    await primeOrchardContext('orchard-1');

    const httpErr = new HandledHttpError({
      status: 404,
      message: 'Crop seasons not found for zone.',
    });

    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      if (fn === cropSeasonsCompareCropSeasons) {
        return Promise.reject(httpErr);
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');
    service.setSelectedSeasons(['s-1', 's-2']);
    await service.compareSeasons();

    expect(service.comparison()).toBeNull();
    expect(service.error()?.status).toBe(404);
    expect(service.failedRead()).toBeUndefined();
  });

  it('maps only indexed required-season validation from the real interceptor error shape and clears it on selection changes', async () => {
    await primeOrchardContext();
    mockApi.invoke.mockImplementation((fn: unknown) =>
      fn === cropSeasonsGetPaged
        ? Promise.resolve(makeMockPagedSeasons(2))
        : Promise.reject(
            new ValidationErrors([
              { field: 'seasonIds[1]', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[1]', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[2]', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[-1]', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[01]', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[0].id', code: 'CropSeason.SeasonId.Required' },
              { field: 'seasonIds[0]', code: 'Future.Error' },
            ]),
          ),
    );
    await service.selectZone('z-1');
    await service.compareSeasons();
    expect(service.error()?.kind).toBe('validation');
    expect(service.error()?.status).toBe(400);
    expect(service.error()?.invalidSeasonIndexes).toEqual([1]);
    expect(service.error()?.message).toBe('Reselect the indicated seasons and compare again.');
    expect(service.comparison()).toBeNull();
    service.toggleSeason('s-1');
    expect(service.error()).toBeNull();
  });

  it('does not turn a nonempty unavailable season 404 into an indexed required-field error', async () => {
    await primeOrchardContext();
    mockApi.invoke.mockImplementation((fn: unknown) =>
      fn === cropSeasonsGetPaged
        ? Promise.resolve(makeMockPagedSeasons(2))
        : Promise.reject(
            new HandledHttpError({
              status: 404,
              problem: {
                status: 404,
                errorCode: 'CropSeason.NotFound',
                validationErrors: [{ field: 'seasonIds[0]', code: 'CropSeason.SeasonId.Required' }],
              },
            }),
          ),
    );
    await service.selectZone('z-1');
    await service.compareSeasons();
    expect(service.error()?.kind).toBe('http');
    expect(service.error()?.status).toBe(404);
    expect(service.error()?.invalidSeasonIndexes).toEqual([]);
    expect(service.comparison()).toBeNull();
  });

  it('manages non-recycling badge registry seeded from discovered seasons and reset on zone change', async () => {
    await primeOrchardContext('orchard-1');

    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve(makeMockPagedSeasons(2));
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-1');

    const registry = service.badgeRegistry();
    expect(registry.get('s-1')).toBe('S1');
    expect(registry.get('s-2')).toBe('S2');

    // Switch zone resets badgeRegistry
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve({
          items: [{ id: 's-99', seasonName: 'Zone 2 Season' }],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.selectZone('z-2');
    const newRegistry = service.badgeRegistry();
    expect(newRegistry.has('s-1')).toBe(false);
    expect(newRegistry.get('s-99')).toBe('S1');
  });
});
