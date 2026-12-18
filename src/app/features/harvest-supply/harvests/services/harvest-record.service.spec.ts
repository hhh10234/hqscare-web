import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { AuthService } from '@core/auth/auth.service';
import {
  HarvestGradeLine,
  HarvestRecordFormValue,
} from '@core/harvests/models/harvest-record.model';
import { HarvestRecordService } from './harvest-record.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const seasonsUrl = '/api/crop-seasons';
const seasonDetailUrl = '/api/crop-seasons/s1';
const unitsUrl = '/api/units';
const recordsUrl = '/api/crop-seasons/s1/harvests';
const gradesUrl = '/api/orchards/orchard-1/varieties/v1/harvest-grades';

/**
 * Builds a crop season summary DTO fixture for tests.
 * @param overrides - Optional property overrides.
 * @returns {CropSeasonSummaryDto} Populated summary DTO.
 */
function makeSeasonSummary(overrides: Partial<CropSeasonSummaryDto> = {}): CropSeasonSummaryDto {
  return {
    id: 's1',
    seasonName: 'Mùa Xoài 2026',
    zoneName: 'Khu A',
    varietyName: 'Xoài Cát Chu',
    startDate: '2026-03-01',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Builds a crop season detail DTO fixture for tests.
 * @param overrides - Optional property overrides.
 * @returns {CropSeasonDetailDto} Populated detail DTO.
 */
function makeSeasonDetail(overrides: Partial<CropSeasonDetailDto> = {}): CropSeasonDetailDto {
  return {
    id: 's1',
    varietyId: 'v1',
    startDate: '2026-03-01',
    status: 'Active',
    seasonName: 'Mùa Xoài 2026',
    zoneName: 'Khu A',
    varietyName: 'Xoài Cát Chu',
    memberOrchardId: 'orchard-1',
    ...overrides,
  };
}

/**
 * Builds a harvest record DTO fixture with all 15 fields populated.
 * @param overrides - Optional property overrides.
 * @returns {HarvestRecordDto} Populated record DTO.
 */
function makeRecord(overrides: Partial<HarvestRecordDto> = {}): HarvestRecordDto {
  return {
    id: 'r1',
    cropSeasonId: 's1',
    zoneId: 'z1',
    harvestDate: '2026-06-12',
    measurementUnitId: 'u-kg',
    measurementUnitCode: 'KG',
    measurementUnitName: 'Kilogram',
    enteredQuantity: 980,
    totalHarvestedQuantityKg: 980,
    estimatedDiscardedQuantityKg: null,
    gradedQuantityKg: 820,
    correctionReason: null,
    isCorrected: false,
    rowVersion: 'AAAAAAAAB9E=',
    gradeQuantities: [
      {
        harvestGradeId: 'g1',
        gradeName: 'Loại 1',
        gradeOrder: 1,
        gradeStatus: 'Active',
        quantityKg: 520,
      },
    ],
    ...overrides,
  };
}

/**
 * Builds a unit DTO fixture with all 6 fields populated.
 * @param overrides - Optional property overrides.
 * @returns {UnitDto} Populated unit DTO.
 */
function makeUnit(overrides: Partial<UnitDto> = {}): UnitDto {
  return {
    id: 'u-kg',
    code: 'KG',
    name: 'Kilogram',
    description: null,
    rowVersion: 'AAAAAAAAB9G=',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Builds a harvest grade DTO fixture.
 * @param overrides - Optional property overrides.
 * @returns {HarvestGradeDto} Populated grade DTO.
 */
function makeGrade(overrides: Partial<HarvestGradeDto> = {}): HarvestGradeDto {
  return {
    id: 'g1',
    varietyId: 'v1',
    gradeName: 'Loại 1',
    gradeOrder: 1,
    description: null,
    isUsed: false,
    rowVersion: 'AAAAAAAAB9H=',
    status: 'Active',
    ...overrides,
  };
}

/**
 * Builds a paginated response wrapper with full metadata.
 * @param items - Item list on the page.
 * @param overrides - Optional metadata overrides.
 * @returns Paginated response object.
 */
function page<T>(
  items: T[],
  overrides: Partial<{
    pageNumber: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  }> = {},
) {
  const pageNumber = overrides.pageNumber ?? 1;
  const pageSize = overrides.pageSize ?? 12;
  const totalCount = overrides.totalCount ?? items.length;
  const hasNextPage = overrides.hasNextPage ?? false;
  return {
    items,
    metadata: {
      pageNumber,
      pageSize,
      totalCount,
      totalPages: overrides.totalPages ?? (hasNextPage ? pageNumber + 1 : pageNumber),
      hasPreviousPage: overrides.hasPreviousPage ?? pageNumber > 1,
      hasNextPage,
    },
  };
}

describe('HarvestRecordService', () => {
  let service: HarvestRecordService;
  let http: HttpTestingController;

  const auth = {
    sessionEpoch: signal(1),
  };
  const context = {
    data: signal<OrchardContextData | null>(orchard),
    orchardId: signal<string | null>('orchard-1'),
    isNoOrchard: signal(false),
    state: signal('READY'),
    ensureInitialized: vi.fn<() => Promise<OrchardContextData | null>>(),
    retry: vi.fn<() => Promise<OrchardContextData | null>>(),
  };

  /**
   * Initializes the service context and satisfies initial seasons and units queries.
   * @returns {Promise<void>} Resolves when ready.
   */
  async function ready(): Promise<void> {
    const pending = service.init();
    const reqSeasons = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reqSeasons.flush(page([makeSeasonSummary({ id: 's1' })]));

    const reqUnits = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    reqUnits.flush(page([makeUnit({ id: 'u-kg', code: 'KG' })]));

    await pending;
  }

  /**
   * Selects a season and flushes detail, records and grades responses.
   * @param seasonId - Crop season identifier.
   * @param detailOverrides - Optional overrides for season detail.
   * @param recordItems - Initial records to return.
   * @param gradeItems - Initial grades to return.
   * @returns {Promise<void>} Resolves when selectSeason settles.
   */
  async function selectSeasonReady(
    seasonId = 's1',
    detailOverrides: Partial<CropSeasonDetailDto> = {},
    recordItems: HarvestRecordDto[] = [makeRecord()],
    gradeItems: HarvestGradeDto[] = [makeGrade()],
  ): Promise<void> {
    const selectPending = service.selectSeason(seasonId);
    const reqDetail = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `/api/crop-seasons/${seasonId}` && r.method === 'GET'),
    );
    reqDetail.flush(makeSeasonDetail({ id: seasonId, ...detailOverrides }));

    const reqRecords = await vi.waitFor(() =>
      http.expectOne(
        (r) => r.url === `/api/crop-seasons/${seasonId}/harvests` && r.method === 'GET',
      ),
    );
    reqRecords.flush(page(recordItems));

    const varietyId = detailOverrides.varietyId ?? 'v1';
    const reqGrades = await vi.waitFor(() =>
      http.expectOne(
        (r) =>
          r.url === `/api/orchards/orchard-1/varieties/${varietyId}/harvest-grades` &&
          r.method === 'GET',
      ),
    );
    reqGrades.flush(gradeItems);

    await selectPending;
  }

  beforeEach(() => {
    auth.sessionEpoch.set(1);
    context.data.set(orchard);
    context.orchardId.set('orchard-1');
    context.isNoOrchard.set(false);
    context.ensureInitialized.mockReset().mockResolvedValue(orchard);
    context.retry.mockReset().mockResolvedValue(orchard);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        { provide: OrchardContextService, useValue: context },
        HarvestRecordService,
      ],
    });

    service = TestBed.inject(HarvestRecordService);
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

  it('init loads the orchard context, all crop seasons without a status filter and active units', async () => {
    const initPending = service.init();
    expect(service.orchardState()).toBe('loading');

    const reqSeasons1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    expect(reqSeasons1.request.params.get('memberOrchardId')).toBe('orchard-1');
    expect(reqSeasons1.request.params.get('pageSize')).toBe('100');
    expect(reqSeasons1.request.params.has('status')).toBe(false);

    const reqUnits = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    expect(reqUnits.request.params.get('PageSize')).toBe('100');
    expect(reqUnits.request.params.get('Status')).toBe('Active');

    reqSeasons1.flush(
      page(
        [
          makeSeasonSummary({ id: 's1', seasonName: 'S1' }),
          makeSeasonSummary({ id: 's2', seasonName: 'S2' }),
        ],
        { hasNextPage: true, pageNumber: 1 },
      ),
    );

    reqUnits.flush(
      page([
        makeUnit({ id: 'u1', code: 'KG', name: 'Kilogram' }),
        makeUnit({ id: 'u2', code: 'TA', name: 'Tạ' }),
        makeUnit({ id: 'u3', code: 'TAN', name: 'Tấn' }),
      ]),
    );

    const reqSeasons2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '2'),
    );
    reqSeasons2.flush(
      page([makeSeasonSummary({ id: 's3', seasonName: 'S3' })], {
        hasNextPage: false,
        pageNumber: 2,
      }),
    );

    await initPending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.seasons().map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(service.seasonsTruncated()).toBe(false);
    expect(service.seasonsLoaded()).toBe(true);
    expect(service.units().map((u) => u.code)).toEqual(['KG', 'TA', 'TAN']);
    expect(service.unitsLoaded()).toBe(true);
  });

  it('loadSeasons pages until hasNextPage is false and stops at 10 pages as truncated', async () => {
    const loadPending = service.loadSeasons();
    expect(service.seasonsLoading()).toBe(true);

    for (let p = 1; p <= 10; p++) {
      const req = await vi.waitFor(() =>
        http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === String(p)),
      );
      req.flush(page([makeSeasonSummary({ id: `s${p}` })], { hasNextPage: true, pageNumber: p }));
    }

    await loadPending;
    expect(service.seasonsLoading()).toBe(false);
    expect(service.seasonsTruncated()).toBe(true);
    expect(service.seasons().length).toBe(10);
    http.expectNone((r) => r.url === seasonsUrl);
  });

  it('selectSeason loads the season detail and the first harvest page, then active grades of the season variety', async () => {
    await ready();

    const selectPending = service.selectSeason('s1');
    expect(service.seasonDetailLoading()).toBe(true);
    expect(service.recordsLoading()).toBe(true);

    const reqDetail = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqRecords = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    expect(reqRecords.request.params.get('pageNumber')).toBe('1');
    expect(reqRecords.request.params.get('pageSize')).toBe('12');

    reqDetail.flush(makeSeasonDetail({ id: 's1', varietyId: 'v1' }));
    reqRecords.flush(page([makeRecord({ id: 'r1' })]));

    const reqGrades = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    expect(reqGrades.request.params.get('status')).toBe('Active');
    reqGrades.flush([makeGrade({ id: 'g1' })]);

    await selectPending;
    expect(service.seasonDetailLoading()).toBe(false);
    expect(service.recordsLoading()).toBe(false);
    expect(service.gradesLoading()).toBe(false);
    expect(service.seasonDetail()?.id).toBe('s1');
    expect(service.records().map((r) => r.id)).toEqual(['r1']);
    expect(service.grades().map((g) => g.id)).toEqual(['g1']);
  });

  it('selecting another season discards stale detail, record and grade responses', async () => {
    await ready();

    void service.selectSeason('s1');
    const reqDetail1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqRecords1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    const select2Pending = service.selectSeason('s2');
    const reqDetail2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === '/api/crop-seasons/s2' && r.method === 'GET'),
    );
    const reqRecords2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === '/api/crop-seasons/s2/harvests' && r.method === 'GET'),
    );

    reqDetail1.flush(makeSeasonDetail({ id: 's1', varietyId: 'v1' }));
    reqRecords1.flush(page([makeRecord({ id: 'r1' })]));

    reqDetail2.flush(makeSeasonDetail({ id: 's2', varietyId: 'v2' }));
    reqRecords2.flush(page([makeRecord({ id: 'r2' })]));

    const reqGrades2 = await vi.waitFor(() =>
      http.expectOne(
        (r) =>
          r.url === '/api/orchards/orchard-1/varieties/v2/harvest-grades' && r.method === 'GET',
      ),
    );
    reqGrades2.flush([makeGrade({ id: 'g2', varietyId: 'v2' })]);

    await select2Pending;
    expect(service.selectedSeasonId()).toBe('s2');
    expect(service.seasonDetail()?.id).toBe('s2');
    expect(service.records().map((r) => r.id)).toEqual(['r2']);
    expect(service.grades().map((g) => g.id)).toEqual(['g2']);
  });

  it('a session change resets state and discards in-flight responses', async () => {
    await ready();

    const selectPending = service.selectSeason('s1');
    const reqDetail = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqRecords = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    auth.sessionEpoch.set(2);
    TestBed.tick();

    expect(service.selectedSeasonId()).toBeNull();
    expect(service.seasons()).toEqual([]);
    expect(service.records()).toEqual([]);
    expect(service.grades()).toEqual([]);

    reqDetail.flush(makeSeasonDetail({ id: 's1' }));
    reqRecords.flush(page([makeRecord()]));

    await selectPending;
    expect(service.selectedSeasonId()).toBeNull();
    expect(service.records()).toEqual([]);
  });

  it('recordBlockReason and canRecord follow season, units and saving state', async () => {
    expect(service.recordBlockReason()).toBe('noSeason');
    expect(service.canRecord()).toBe(false);

    const pending = service.init();
    expect(service.recordBlockReason()).toBe('noSeason');

    const reqSeasons = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reqSeasons.flush(
      page([
        makeSeasonSummary({ id: 's1', status: 'Active' }),
        makeSeasonSummary({ id: 's2', status: 'Closed' }),
      ]),
    );

    const reqUnits = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    reqUnits.flush(page([makeUnit({ id: 'u-kg', code: 'KG' })]));
    await pending;

    const selectPending = service.selectSeason('s1');
    expect(service.recordBlockReason()).toBe('seasonLoading');
    expect(service.canRecord()).toBe(false);

    const reqDetail = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqRecords = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    reqDetail.flush(makeSeasonDetail({ id: 's1', status: 'Active' }));
    reqRecords.flush(page([]));

    const reqGrades = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reqGrades.flush([makeGrade()]);
    await selectPending;

    expect(service.recordBlockReason()).toBeNull();
    expect(service.canRecord()).toBe(true);

    const selectClosedPending = service.selectSeason('s2');
    const reqDetailClosed = await vi.waitFor(() =>
      http.expectOne((r) => r.url === '/api/crop-seasons/s2' && r.method === 'GET'),
    );
    const reqRecordsClosed = await vi.waitFor(() =>
      http.expectOne((r) => r.url === '/api/crop-seasons/s2/harvests' && r.method === 'GET'),
    );

    reqDetailClosed.flush(makeSeasonDetail({ id: 's2', status: 'Closed' }));
    reqRecordsClosed.flush(page([]));

    const reqGradesClosed = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reqGradesClosed.flush([makeGrade()]);
    await selectClosedPending;

    expect(service.isSeasonClosed()).toBe(true);
    expect(service.recordBlockReason()).toBe('seasonClosed');
    expect(service.canRecord()).toBe(false);

    const selectS1Again = service.selectSeason('s1');
    const reqD1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqR1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    reqD1.flush(makeSeasonDetail({ id: 's1', status: 'Active' }));
    reqR1.flush(page([]));
    const reqG1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reqG1.flush([]);
    await selectS1Again;

    const reloadUnitsPending = service.loadUnits();
    expect(service.recordBlockReason()).toBe('unitsLoading');
    const reqUnitsReload = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    reqUnitsReload.flush(
      { errorCode: 'Common.UnexpectedError' },
      { status: 500, statusText: 'Server Error' },
    );
    await reloadUnitsPending;
    expect(service.recordBlockReason()).toBe('unitsError');

    const loadBoxUnits = service.loadUnits();
    const reqBoxUnits = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    reqBoxUnits.flush(
      page([
        makeUnit({
          id: 'u-box',
          code: 'BOX',
          name: 'Thùng',
        }),
      ]),
    );
    await loadBoxUnits;
    expect(service.units().length).toBe(0);
    expect(service.recordBlockReason()).toBe('noUnits');
  });

  it('setPage requests the page and keeps the size for unsupported values', async () => {
    await ready();
    await selectSeasonReady();

    const pagePending = service.setPage({
      pageIndex: 2,
      pageSize: 99,
      first: 24,
    });

    const req = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    expect(req.request.params.get('pageNumber')).toBe('3');
    expect(req.request.params.get('pageSize')).toBe('12');
    req.flush(page([], { pageNumber: 3, pageSize: 12, totalCount: 40 }));

    await pagePending;
    expect(service.pageIndex()).toBe(2);
    expect(service.pageSize()).toBe(12);
  });

  it('loadRecords moves back to the last page when the current page is empty', async () => {
    await ready();
    await selectSeasonReady();

    const pagePending = service.setPage({
      pageIndex: 3,
      pageSize: 12,
      first: 36,
    });
    const req1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.params.get('pageNumber') === '4'),
    );
    req1.flush(page([], { pageNumber: 4, pageSize: 12, totalCount: 20 }));

    const req2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.params.get('pageNumber') === '2'),
    );
    req2.flush(
      page([makeRecord({ id: 'r-last' })], { pageNumber: 2, pageSize: 12, totalCount: 20 }),
    );

    await pagePending;
    expect(service.pageIndex()).toBe(1);
    expect(service.records().map((r) => r.id)).toEqual(['r-last']);
  });

  it('CropSeason.NotFound clears the selection, reloads seasons and shows a notice', async () => {
    await ready();

    const selectPending = service.selectSeason('s1');
    const reqDetail = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reqRecords = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    reqDetail.flush(
      { errorCode: 'CropSeason.NotFound', traceId: 'trace-snf' },
      { status: 404, statusText: 'Not Found' },
    );
    reqRecords.flush(page([]));

    const reqReloadSeasons = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonsUrl && r.params.get('pageNumber') === '1'),
    );
    reqReloadSeasons.flush(page([makeSeasonSummary({ id: 's2' })]));

    await selectPending;
    expect(service.notice()).toMatchObject({ kind: 'seasonNotFound' });
    expect(service.selectedSeasonId()).toBeNull();
    expect(service.records()).toEqual([]);
    expect(service.seasons().map((s) => s.id)).toEqual(['s2']);
  });

  it('page validation errors return to the first page with an error', async () => {
    await ready();
    await selectSeasonReady();

    const pagePending = service.setPage({
      pageIndex: 5,
      pageSize: 50,
      first: 250,
    });
    const req = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.params.get('pageNumber') === '6'),
    );
    req.flush(
      { errorCode: 'Common.PageNumber.OutOfRange' },
      { status: 400, statusText: 'Bad Request' },
    );

    await pagePending;
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(12);
    expect(service.recordsError()?.errorCode).toBe('Common.PageNumber.OutOfRange');
  });

  it('create sends the request built from the form and lines and reloads the first page', async () => {
    await ready();
    await selectSeasonReady();

    const toSecondPage = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    const secondPageReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.params.get('pageNumber') === '2'),
    );
    secondPageReq.flush(
      page([makeRecord({ id: 'r-page2' })], { pageNumber: 2, pageSize: 12, totalCount: 13 }),
    );
    await toSecondPage;
    expect(service.pageIndex()).toBe(1);

    const formValue: HarvestRecordFormValue = {
      harvestDate: '2026-06-12',
      measurementUnitId: 'u-kg',
      enteredQuantity: 500,
      estimatedDiscardedQuantityKg: 20,
      gradeQuantities: { g1: 480, g2: null },
      correctionReason: '',
    };
    const lines: HarvestGradeLine[] = [
      {
        harvestGradeId: 'g1',
        gradeName: 'Loại 1',
        gradeOrder: 1,
        isRetired: false,
      },
      {
        harvestGradeId: 'g2',
        gradeName: 'Loại 2',
        gradeOrder: 2,
        isRetired: false,
      },
    ];

    const createPending = service.create(formValue, lines);
    expect(service.saving()).toBe(true);

    const createReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'POST'),
    );
    expect(Object.keys(createReq.request.body).sort()).toEqual([
      'enteredQuantity',
      'estimatedDiscardedQuantityKg',
      'gradeQuantities',
      'harvestDate',
      'measurementUnitId',
    ]);
    expect(createReq.request.body).toEqual({
      enteredQuantity: 500,
      estimatedDiscardedQuantityKg: 20,
      gradeQuantities: [{ harvestGradeId: 'g1', quantityKg: 480 }],
      harvestDate: '2026-06-12',
      measurementUnitId: 'u-kg',
    });
    createReq.flush(
      { id: 'r-new', hasPhiWarning: true, phiWarningDetails: null },
      { status: 201, statusText: 'Created' },
    );

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    expect(reloadReq.request.params.get('pageNumber')).toBe('1');
    reloadReq.flush(page([makeRecord({ id: 'r-new' })]));

    const result = await createPending;
    expect(result).toEqual({
      ok: true,
      value: { id: 'r-new', hasPhiWarning: true, phiWarningDetails: null },
    });
    expect(service.saving()).toBe(false);
    expect(service.records().map((r) => r.id)).toEqual(['r-new']);
  });

  it('correct sends the record row version and trimmed reason and reloads the current page', async () => {
    await ready();
    await selectSeasonReady();

    const pagePending = service.setPage({
      pageIndex: 1,
      pageSize: 12,
      first: 12,
    });
    const pageReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.params.get('pageNumber') === '2'),
    );
    pageReq.flush(page([makeRecord({ id: 'r1', rowVersion: 'RV-OLD' })]));
    await pagePending;

    const formValue: HarvestRecordFormValue = {
      harvestDate: '2026-06-12',
      measurementUnitId: 'u-kg',
      enteredQuantity: 600,
      estimatedDiscardedQuantityKg: 10,
      gradeQuantities: { g1: 590 },
      correctionReason: '  Nhập thiếu 100kg  ',
    };
    const lines: HarvestGradeLine[] = [
      {
        harvestGradeId: 'g1',
        gradeName: 'Loại 1',
        gradeOrder: 1,
        isRetired: false,
      },
    ];

    const correctPending = service.correct(
      makeRecord({ id: 'r1', rowVersion: 'RV-OLD' }),
      formValue,
      lines,
    );
    const correctReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'PUT'),
    );
    expect(correctReq.request.body).toEqual({
      correctionReason: 'Nhập thiếu 100kg',
      enteredQuantity: 600,
      estimatedDiscardedQuantityKg: 10,
      gradeQuantities: [{ harvestGradeId: 'g1', quantityKg: 590 }],
      measurementUnitId: 'u-kg',
      rowVersion: 'RV-OLD',
    });
    correctReq.flush(null, { status: 200, statusText: 'OK' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    expect(reloadReq.request.params.get('pageNumber')).toBe('2');
    reloadReq.flush(page([makeRecord({ id: 'r1', enteredQuantity: 600 })]));

    const detailReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'GET'),
    );
    detailReq.flush(makeRecord({ id: 'r1', enteredQuantity: 600 }));
    const result = await correctPending;
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('create with SeasonClosed shows a notice and reloads the season detail and records', async () => {
    await ready();
    await selectSeasonReady();

    const createPending = service.create(
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: {},
        correctionReason: '',
      },
      [],
    );

    const createReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'POST'),
    );
    createReq.flush(
      { errorCode: 'HarvestRecord.SeasonClosed' },
      { status: 409, statusText: 'Conflict' },
    );

    const reloadDetailReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === seasonDetailUrl && r.method === 'GET'),
    );
    const reloadRecordsReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );

    reloadDetailReq.flush(makeSeasonDetail({ id: 's1', status: 'Closed' }));
    reloadRecordsReq.flush(page([]));

    const reloadGradesReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reloadGradesReq.flush([]);

    const result = await createPending;
    expect(result.ok).toBe(false);
    expect(service.notice()?.kind).toBe('seasonClosed');
    expect(service.isSeasonClosed()).toBe(true);
  });

  it('correct with ConcurrencyConflict reloads records without a notice', async () => {
    await ready();
    await selectSeasonReady();

    const correctPending = service.correct(
      makeRecord({ id: 'r1' }),
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: {},
        correctionReason: 'Lý do',
      },
      [],
    );

    const correctReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'PUT'),
    );
    correctReq.flush(
      { errorCode: 'Common.ConcurrencyConflict' },
      { status: 409, statusText: 'Conflict' },
    );

    const reloadRecordsReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    reloadRecordsReq.flush(page([makeRecord({ enteredQuantity: 200 })]));

    const result = await correctPending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('concurrency');
    }
    expect(service.notice()).toBeNull();
  });

  it('correct maps MSG-64 for closed seasons and grade line errors by sent index', async () => {
    await ready();
    await selectSeasonReady('s1', { status: 'Closed' });

    const lines: HarvestGradeLine[] = [
      {
        harvestGradeId: 'g1',
        gradeName: 'Loại 1',
        gradeOrder: 1,
        isRetired: false,
      },
    ];

    const correctPending = service.correct(
      makeRecord({ id: 'r1' }),
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: { g1: 50 },
        correctionReason: '',
      },
      lines,
    );

    const correctReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'PUT'),
    );
    correctReq.flush(
      {
        errorCode: 'Common.ValidationFailed',
        validationErrors: [
          {
            field: 'correctionReason',
            code: 'HarvestRecord.CorrectionReason.Required',
          },
          {
            field: 'gradeQuantities[0].quantityKg',
            code: 'HarvestRecord.GradeQuantitiesQuantityKg.Required',
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    const result = await correctPending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('validation');
      expect(result.error.fieldErrors.correctionReason).toEqual([
        'A reason is required when correcting data of a closed crop season.',
      ]);
      expect(result.error.gradeLineErrors['g1']).toEqual([
        'Quantity must be greater than 0; leave it blank if none.',
      ]);
    }
  });

  it('correct with HarvestRecord.NotFound shows a notice and reloads records', async () => {
    await ready();
    await selectSeasonReady();

    const correctPending = service.correct(
      makeRecord({ id: 'r1' }),
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: {},
        correctionReason: 'Sửa',
      },
      [],
    );

    const correctReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'PUT'),
    );
    correctReq.flush(
      { errorCode: 'HarvestRecord.NotFound' },
      { status: 404, statusText: 'Not Found' },
    );

    const reloadRecordsReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    reloadRecordsReq.flush(page([]));

    const result = await correctPending;
    expect(result.ok).toBe(false);
    expect(service.notice()?.kind).toBe('recordNotFound');
  });

  it('unit errors reload units and grade errors reload grades', async () => {
    await ready();
    await selectSeasonReady();

    const createUnitErrPending = service.create(
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-kg',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: {},
        correctionReason: '',
      },
      [],
    );
    const req1 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'POST'),
    );
    req1.flush(
      { errorCode: 'HarvestRecord.MeasurementUnitInactive' },
      { status: 409, statusText: 'Conflict' },
    );

    const reloadUnitsReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === unitsUrl && r.params.get('PageNumber') === '1'),
    );
    reloadUnitsReq.flush(page([makeUnit({ id: 'u-new' })]));
    await createUnitErrPending;
    expect(service.unitDtos().map((u) => u.id)).toEqual(['u-new']);

    const createGradeErrPending = service.create(
      {
        harvestDate: '2026-06-12',
        measurementUnitId: 'u-new',
        enteredQuantity: 100,
        estimatedDiscardedQuantityKg: null,
        gradeQuantities: {},
        correctionReason: '',
      },
      [],
    );
    const req2 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'POST'),
    );
    req2.flush(
      { errorCode: 'HarvestRecord.GradeVarietyMismatch' },
      { status: 400, statusText: 'Bad Request' },
    );

    const reloadGradesReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === gradesUrl && r.method === 'GET'),
    );
    reloadGradesReq.flush([makeGrade({ id: 'g-new' })]);
    await createGradeErrPending;
    expect(service.grades().map((g) => g.id)).toEqual(['g-new']);
  });

  it('refreshRecord returns the latest record and reloads the list when it no longer exists', async () => {
    await ready();
    await selectSeasonReady();

    const refreshPending = service.refreshRecord('r1');
    const reqRefresh = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r1` && r.method === 'GET'),
    );
    reqRefresh.flush(makeRecord({ id: 'r1', enteredQuantity: 1500 }));

    const resSuccess = await refreshPending;
    expect(resSuccess).toEqual({
      ok: true,
      value: makeRecord({ id: 'r1', enteredQuantity: 1500 }),
    });

    const refresh404Pending = service.refreshRecord('r2');
    const req404 = await vi.waitFor(() =>
      http.expectOne((r) => r.url === `${recordsUrl}/r2` && r.method === 'GET'),
    );
    req404.flush({ errorCode: 'HarvestRecord.NotFound' }, { status: 404, statusText: 'Not Found' });

    const reloadReq = await vi.waitFor(() =>
      http.expectOne((r) => r.url === recordsUrl && r.method === 'GET'),
    );
    reloadReq.flush(page([]));

    const res404 = await refresh404Pending;
    expect(res404.ok).toBe(false);
    expect(service.notice()?.kind).toBe('recordNotFound');
  });

  it('init reports noOrchard and error states from the orchard context', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    context.isNoOrchard.set(true);
    context.ensureInitialized.mockResolvedValue(null);

    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    http.expectNone(() => true);

    context.isNoOrchard.set(false);
    context.retry.mockResolvedValue(null);

    await service.retryContext();
    expect(service.orchardState()).toBe('error');
    http.expectNone(() => true);
  });
});
