import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { OperationalExpenseLookupService } from './operational-expense-lookup.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

/**
 * Builds a care task summary DTO fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {CareTaskSummaryDto} Populated DTO instance.
 */
function makeTask(overrides: Partial<CareTaskSummaryDto> = {}): CareTaskSummaryDto {
  return {
    cropSeasonName: null,
    cropSeasonStageName: null,
    executionDate: '2026-11-12',
    executionMethod: 'Personal',
    id: 'task-1',
    isOverdue: false,
    plannedResourceCount: 0,
    rowVersion: 'V1',
    status: 'Completed',
    targetDescription: 'Target desc',
    targetScope: 'Zone',
    taskType: 'RoutineCare',
    ...overrides,
  };
}

/**
 * Builds a zone DTO fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {ZoneDto} Populated DTO instance.
 */
function makeZone(overrides: Partial<ZoneDto> = {}): ZoneDto {
  return {
    id: 'zone-1',
    orchardId: 'orchard-1',
    rowVersion: 'V1',
    zoneName: 'Zone A',
    ...overrides,
  };
}

/**
 * Builds a crop season summary DTO fixture with default values.
 * @param overrides - Optional property overrides.
 * @returns {CropSeasonSummaryDto} Populated DTO instance.
 */
function makeSeason(overrides: Partial<CropSeasonSummaryDto> = {}): CropSeasonSummaryDto {
  return {
    id: 'season-1',
    seasonName: 'Season 2026',
    zoneName: 'Zone A',
    status: 'Active',
    startDate: '2026-01-01',
    hasCarePlan: true,
    rowVersion: 'V1',
    ...overrides,
  };
}

describe('OperationalExpenseLookupService', () => {
  let service: OperationalExpenseLookupService;
  let http: HttpTestingController;
  const auth = { sessionEpoch: signal(1) };
  const context = {
    data: signal<OrchardContextData | null>(orchard),
    orchardId: signal<string | null>('orchard-1'),
    isNoOrchard: signal(false),
    state: signal('READY'),
    ensureInitialized: vi.fn<() => Promise<OrchardContextData | null>>(),
    retry: vi.fn<() => Promise<OrchardContextData | null>>(),
  };

  beforeEach(() => {
    auth.sessionEpoch.set(1);
    context.data.set(orchard);
    context.orchardId.set('orchard-1');
    context.isNoOrchard.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        { provide: OrchardContextService, useValue: context },
        OperationalExpenseLookupService,
      ],
    });
    service = TestBed.inject(OperationalExpenseLookupService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('ensureZones loads zones once and maps options', async () => {
    const pending = service.ensureZones();
    expect(service.zones().loading).toBe(true);
    const req = http.expectOne('/api/orchards/orchard-1/zones/all');
    expect(req.request.method).toBe('GET');
    req.flush({ items: [makeZone()] });
    await pending;
    expect(service.zones().loaded).toBe(true);
    expect(service.zones().loading).toBe(false);
    expect(service.zones().options).toEqual([
      {
        id: 'zone-1',
        typeKey: null,
        text: 'Zone A',
        subtitle: null,
        statusKey: null,
        statusSeverity: null,
        searchText: 'Zone A',
      },
    ]);

    const second = service.ensureZones();
    http.expectNone('/api/orchards/orchard-1/zones/all');
    await second;
  });

  it('reloadZones sets failed on error and can retry', async () => {
    const first = service.reloadZones();
    expect(service.zones().loading).toBe(true);
    const req1 = http.expectOne('/api/orchards/orchard-1/zones/all');
    req1.flush(
      { errorCode: 'Common.UnexpectedError' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    await first;
    expect(service.zones().failed).toBe(true);
    expect(service.zones().loaded).toBe(false);
    expect(service.zones().loading).toBe(false);
    expect(service.zones().options).toEqual([]);

    const retry = service.reloadZones();
    expect(service.zones().loading).toBe(true);
    const req2 = http.expectOne('/api/orchards/orchard-1/zones/all');
    req2.flush({ items: [makeZone()] });
    await retry;
    expect(service.zones().failed).toBe(false);
    expect(service.zones().loaded).toBe(true);
    expect(service.zones().options.length).toBe(1);
  });

  it('ensureCropSeasons requests both statuses with memberOrchardId and page size 100', async () => {
    const pending = service.ensureCropSeasons();
    expect(service.cropSeasons().loading).toBe(true);
    const req = http.expectOne((r) => r.url === '/api/crop-seasons');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('memberOrchardId')).toBe('orchard-1');
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('100');
    expect(req.request.params.has('status')).toBe(false);

    req.flush({
      items: [makeSeason({ id: 'season-1', status: 'Active' })],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 150,
        totalPages: 2,
        hasPreviousPage: false,
        hasNextPage: true,
      },
    });
    await pending;
    expect(service.cropSeasons().loaded).toBe(true);
    expect(service.cropSeasons().truncated).toBe(true);
    expect(service.cropSeasons().options.length).toBe(1);
    expect(service.cropSeasons().options[0].id).toBe('season-1');
  });

  it('loadCareTasks requests a 30-day window around the expense date and excludes cancelled tasks', async () => {
    const pending = service.loadCareTasks('2026-11-12');
    expect(service.careTasks().loading).toBe(true);
    const req = http.expectOne((r) => r.url === '/api/care-tasks');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('memberOrchardId')).toBe('orchard-1');
    expect(req.request.params.get('fromDate')).toBe('2026-10-13');
    expect(req.request.params.get('toDate')).toBe('2026-12-12');
    expect(req.request.params.get('pageNumber')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('100');

    req.flush({
      items: [
        makeTask({ id: 'task-1', status: 'Completed', taskType: 'RoutineCare' }),
        makeTask({ id: 'task-2', status: 'Cancelled', taskType: 'Corrective' }),
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await pending;
    expect(service.careTasks().loaded).toBe(true);
    expect(service.careTasks().truncated).toBe(false);
    expect(service.careTasks().options.length).toBe(1);
    expect(service.careTasks().options[0].id).toBe('task-1');
  });

  it('loadCareTasks drops the response for a previous expense date', async () => {
    const first = service.loadCareTasks('2026-11-12');
    const firstReq = http.expectOne(
      (r) => r.url === '/api/care-tasks' && r.params.get('fromDate') === '2026-10-13',
    );
    const second = service.loadCareTasks('2026-11-20');
    const secondReq = http.expectOne(
      (r) => r.url === '/api/care-tasks' && r.params.get('fromDate') === '2026-10-21',
    );

    firstReq.flush({
      items: [makeTask({ id: 'task-stale' })],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await first;
    expect(service.careTasks().loading).toBe(true);
    expect(service.careTasks().options).toEqual([]);

    secondReq.flush({
      items: [makeTask({ id: 'task-fresh' })],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await second;
    expect(service.careTasks().loading).toBe(false);
    expect(service.careTasks().options.length).toBe(1);
    expect(service.careTasks().options[0].id).toBe('task-fresh');
  });

  it('loadCareTasks clears options without a request for a missing date', async () => {
    const first = service.loadCareTasks('2026-11-12');
    const req = http.expectOne((r) => r.url === '/api/care-tasks');
    req.flush({
      items: [makeTask({ id: 'task-1' })],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await first;
    expect(service.careTasks().options.length).toBe(1);

    await service.loadCareTasks(null);
    http.expectNone((r) => r.url === '/api/care-tasks');
    expect(service.careTasks().options).toEqual([]);
    expect(service.careTasks().loaded).toBe(false);
    expect(service.careTasks().loading).toBe(false);
  });

  it('does nothing without an orchard id', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    await service.ensureZones();
    await service.ensureCropSeasons();
    await service.loadCareTasks('2026-11-12');
    http.expectNone(() => true);
    expect(service.zones().options).toEqual([]);
    expect(service.cropSeasons().options).toEqual([]);
    expect(service.careTasks().options).toEqual([]);
  });

  it('resets all sources when the session epoch changes', async () => {
    const pZone = service.reloadZones();
    http.expectOne('/api/orchards/orchard-1/zones/all').flush({ items: [makeZone()] });
    await pZone;
    expect(service.zones().options.length).toBe(1);

    const pSeason = service.reloadCropSeasons();
    http
      .expectOne((r) => r.url === '/api/crop-seasons')
      .flush({
        items: [makeSeason()],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await pSeason;
    expect(service.cropSeasons().options.length).toBe(1);

    const pTask = service.loadCareTasks('2026-11-12');
    http
      .expectOne((r) => r.url === '/api/care-tasks')
      .flush({
        items: [makeTask()],
        metadata: {
          pageNumber: 1,
          pageSize: 100,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await pTask;
    expect(service.careTasks().options.length).toBe(1);

    auth.sessionEpoch.set(2);
    TestBed.tick();

    expect(service.zones()).toEqual({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });
    expect(service.cropSeasons()).toEqual({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });
    expect(service.careTasks()).toEqual({
      options: [],
      loading: false,
      failed: false,
      truncated: false,
      loaded: false,
    });
  });
});
