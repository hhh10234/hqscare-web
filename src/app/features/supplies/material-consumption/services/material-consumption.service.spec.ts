import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { MaterialConsumptionReportResponse as MaterialConsumptionReportDto } from '@api/models/material-consumption-report-response';
import { MaterialConsumptionRowResponse as MaterialConsumptionRowDto } from '@api/models/material-consumption-row-response';
import { PaginatedListOfCropSeasonSummaryResponse as PaginatedListOfCropSeasonSummaryDto } from '@api/models/paginated-list-of-crop-season-summary-response';
import { PaginatedListOfInventoryItemResponse as PaginatedListOfInventoryItemDto } from '@api/models/paginated-list-of-inventory-item-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { AuthService } from '@core/auth/auth.service';
import { MATERIAL_CONSUMPTION_DEFAULT_FILTER } from '../constants/material-consumption.constants';
import { MaterialConsumptionService } from './material-consumption.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const reportUrl = '/api/orchards/orchard-1/material-consumption';
const itemsUrl = '/api/orchards/orchard-1/inventory-items';
const seasonsUrl = '/api/crop-seasons';

/**
 * Builds pagination metadata for a single page.
 * @param count - Items on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginationMetadata} Metadata fixture.
 */
function meta(count: number, totalCount = count): PaginationMetadata {
  return {
    pageNumber: 1,
    pageSize: 12,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / 12)),
    hasPreviousPage: false,
    hasNextPage: totalCount > count,
  };
}

/**
 * Builds a report row fixture.
 * @param overrides - Optional property overrides.
 * @returns {MaterialConsumptionRowDto} Row fixture.
 */
function makeRow(overrides: Partial<MaterialConsumptionRowDto> = {}): MaterialConsumptionRowDto {
  return {
    estimatedCost: 1000,
    hasUnknownCostBasis: false,
    inputProductId: null,
    inventoryItemId: 'item-1',
    itemName: 'NPK',
    itemStatus: 'Active',
    quantityUsed: 2.5,
    stockUnitCode: 'KG',
    stockUnitId: 'unit-1',
    stockUnitName: 'Kilogram',
    taskCount: 1,
    unknownCostQuantity: 0,
    ...overrides,
  };
}

/**
 * Builds a report fixture.
 * @param rows - Rows on the current page.
 * @param totalCount - Total number of rows.
 * @returns {MaterialConsumptionReportDto} Report fixture.
 */
function makeReport(
  rows: MaterialConsumptionRowDto[] = [makeRow()],
  totalCount = rows.length,
): MaterialConsumptionReportDto {
  return {
    cropSeasonId: null,
    fromDate: null,
    hasConsumption: rows.length > 0,
    hasUnknownCostBasis: false,
    inventoryItemId: null,
    itemCount: rows.length,
    rows: { items: rows, metadata: meta(rows.length, totalCount) },
    taskCount: rows.length,
    toDate: null,
    totalEstimatedCost: 1000,
    zoneId: null,
  };
}

/**
 * Builds an inventory item fixture.
 * @param overrides - Optional property overrides.
 * @returns {InventoryItemDto} Inventory item fixture.
 */
function makeItem(overrides: Partial<InventoryItemDto> = {}): InventoryItemDto {
  return {
    availableQuantity: 10,
    conversionFactor: 1,
    damagedQuantity: 0,
    id: 'item-1',
    inputProductId: null,
    inputProductName: null,
    itemName: 'NPK',
    itemType: 'ConsumableMaterial',
    lostQuantity: 0,
    onHandQuantity: 10,
    orchardId: 'orchard-1',
    purchasePackage: null,
    purchasePackageUnitId: null,
    purchasePackageUnitName: null,
    conversionFactorLocked: false,
    reservedQuantity: 0,
    retiredQuantity: 0,
    rowVersion: 'AAAAAAAAB9E=',
    status: 'Active',
    stockUnitId: 'unit-1',
    stockUnitName: 'Kilogram',
    weightedAverageCost: 1000,
    ...overrides,
  };
}

/**
 * Builds an inventory item page fixture.
 * @param items - Items on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginatedListOfInventoryItemDto} Page fixture.
 */
function itemsPage(
  items: InventoryItemDto[] = [makeItem()],
  totalCount = items.length,
): PaginatedListOfInventoryItemDto {
  return { items, metadata: meta(items.length, totalCount) };
}

/**
 * Builds a crop season page fixture.
 * @param items - Seasons on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginatedListOfCropSeasonSummaryDto} Page fixture.
 */
function seasonsPage(
  items: CropSeasonSummaryDto[] = [{ id: 'season-1', seasonName: 'Mango 2026', zoneName: 'A1' }],
  totalCount = items.length,
): PaginatedListOfCropSeasonSummaryDto {
  return { items, metadata: meta(items.length, totalCount) };
}

describe('MaterialConsumptionService', () => {
  let service: MaterialConsumptionService;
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
        MaterialConsumptionService,
      ],
    });
    service = TestBed.inject(MaterialConsumptionService);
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

  it('init loads the report without filters, consumable items and all crop seasons', async () => {
    const pending = service.init();
    const report = await vi.waitFor(() => http.expectOne((r) => r.url === reportUrl));
    const items = http.expectOne((r) => r.url === itemsUrl);
    const seasons = http.expectOne((r) => r.url === seasonsUrl);
    for (const key of ['zoneId', 'cropSeasonId', 'inventoryItemId', 'fromDate', 'toDate']) {
      expect(report.request.params.has(key)).toBe(false);
    }
    expect(report.request.params.get('pageNumber')).toBe('1');
    expect(report.request.params.get('pageSize')).toBe('12');
    expect(items.request.params.get('itemType')).toBe('ConsumableMaterial');
    expect(items.request.params.has('status')).toBe(false);
    expect(seasons.request.params.get('memberOrchardId')).toBe('orchard-1');
    expect(seasons.request.params.has('zoneId')).toBe(false);
    report.flush(makeReport());
    items.flush(itemsPage([makeItem(), makeItem({ id: 'tool-1', itemType: 'ReusableTool' })]));
    seasons.flush(seasonsPage());
    await pending;
    expect(service.orchardState()).toBe('ready');
    expect(service.report()).toEqual(makeReport());
    expect(service.itemOptions().options).toEqual([{ id: 'item-1', name: 'NPK', retired: false }]);
    expect(service.seasonOptions().options).toEqual([{ id: 'season-1', text: 'Mango 2026 · A1' }]);
  });

  it('setFilter sends every filter and blocks an end date before the start', async () => {
    const pending = service.setFilter({
      zoneId: 'zone-1',
      cropSeasonId: 'season-1',
      inventoryItemId: 'item-1',
      fromDate: '2026-01-01',
      toDate: '2026-06-30',
    });
    const req = http.expectOne((r) => r.url === reportUrl);
    expect(req.request.params.get('zoneId')).toBe('zone-1');
    expect(req.request.params.get('cropSeasonId')).toBe('season-1');
    expect(req.request.params.get('inventoryItemId')).toBe('item-1');
    expect(req.request.params.get('fromDate')).toBe('2026-01-01');
    expect(req.request.params.get('toDate')).toBe('2026-06-30');
    req.flush(makeReport([]));
    await pending;

    await service.setFilter({
      ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
      fromDate: '2026-11-10',
      toDate: '2026-11-05',
    });
    expect(service.filterError()).toBe('The end date must be on or after the start date.');
    http.expectNone(() => true);
  });

  it('drops a stale report response when a newer load started', async () => {
    const first = service.load();
    const firstReq = http.expectOne((r) => r.url === reportUrl);
    const second = service.load();
    const secondReq = http.expectOne((r) => r.url === reportUrl);
    firstReq.flush(makeReport([makeRow({ inventoryItemId: 'stale' })]));
    await first;
    expect(service.report()).toBeNull();
    secondReq.flush(makeReport([makeRow({ inventoryItemId: 'fresh' })]));
    await second;
    expect(service.report()?.rows.items[0]?.inventoryItemId).toBe('fresh');
  });

  it('clears the material filter and reloads items on InventoryItem.InvalidItemType', async () => {
    const pending = service.setFilter({
      ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
      inventoryItemId: 'tool-1',
    });
    http
      .expectOne((r) => r.url === reportUrl)
      .flush(
        { errorCode: 'InventoryItem.InvalidItemType' },
        { status: 400, statusText: 'Bad Request' },
      );
    const items = await vi.waitFor(() => http.expectOne((r) => r.url === itemsUrl));
    items.flush(itemsPage());
    await pending;
    expect(service.filter().inventoryItemId).toBeNull();
    expect(service.filterTargetError()).toEqual({
      target: 'inventoryItemId',
      message: 'The selected item is a tool and has no consumption. Select a consumable material.',
    });
    expect(service.report()).toBeNull();
    expect(service.itemOptions().loaded).toBe(true);
  });

  it('clears the crop season filter and reloads seasons for the current zone on CropSeason.NotFound', async () => {
    const pending = service.setFilter({
      ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
      zoneId: 'zone-1',
      cropSeasonId: 'season-gone',
    });
    http
      .expectOne((r) => r.url === reportUrl)
      .flush({ errorCode: 'CropSeason.NotFound' }, { status: 404, statusText: 'Not Found' });
    const seasons = await vi.waitFor(() => http.expectOne((r) => r.url === seasonsUrl));
    expect(seasons.request.params.get('zoneId')).toBe('zone-1');
    seasons.flush(seasonsPage());
    await pending;
    expect(service.filter().cropSeasonId).toBeNull();
    expect(service.filter().zoneId).toBe('zone-1');
    expect(service.filterTargetError()?.target).toBe('cropSeasonId');
  });

  it('clears the zone filter and reloads all seasons on Zone.NotFound', async () => {
    const pending = service.setFilter({
      ...MATERIAL_CONSUMPTION_DEFAULT_FILTER,
      zoneId: 'zone-gone',
    });
    http
      .expectOne((r) => r.url === reportUrl)
      .flush({ errorCode: 'Zone.NotFound' }, { status: 404, statusText: 'Not Found' });
    const seasons = await vi.waitFor(() => http.expectOne((r) => r.url === seasonsUrl));
    expect(seasons.request.params.has('zoneId')).toBe(false);
    seasons.flush(seasonsPage());
    await pending;
    expect(service.filter().zoneId).toBeNull();
    expect(service.filterTargetError()).toEqual({
      target: 'zoneId',
      message: 'The selected zone no longer exists. Select another one.',
    });
  });

  it('sets orchardNotFound on MemberOrchard.NotFound and loadError on 500 with traceId', async () => {
    const notFound = service.load();
    http
      .expectOne((r) => r.url === reportUrl)
      .flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await notFound;
    expect(service.orchardState()).toBe('orchardNotFound');

    const failed = service.load();
    http
      .expectOne((r) => r.url === reportUrl)
      .flush(
        { errorCode: 'Common.UnexpectedError', traceId: 'trace-500' },
        { status: 500, statusText: 'Internal Server Error' },
      );
    await failed;
    expect(service.loadError()).toMatchObject({ kind: 'network', traceId: 'trace-500' });
  });

  it('loadSeasonOptions sends the zone, marks truncated lists and drops an older zone response', async () => {
    const older = service.loadSeasonOptions('zone-1');
    const olderReq = http.expectOne((r) => r.url === seasonsUrl);
    const newer = service.loadSeasonOptions('zone-2');
    const newerReq = http.expectOne((r) => r.url === seasonsUrl);
    expect(olderReq.request.params.get('zoneId')).toBe('zone-1');
    expect(newerReq.request.params.get('zoneId')).toBe('zone-2');
    olderReq.flush(seasonsPage([{ id: 'old', seasonName: 'Old' }]));
    await older;
    expect(service.seasonOptions().loading).toBe(true);
    newerReq.flush(seasonsPage([{ id: 'new', seasonName: 'New' }], 150));
    await newer;
    expect(service.seasonOptions().options).toEqual([{ id: 'new', text: 'New' }]);
    expect(service.seasonOptions().truncated).toBe(true);
  });

  it('loadSeasonOptions and reloadItemOptions mark the source failed on error', async () => {
    const seasons = service.loadSeasonOptions(null);
    http
      .expectOne((r) => r.url === seasonsUrl)
      .flush({}, { status: 500, statusText: 'Internal Server Error' });
    await seasons;
    expect(service.seasonOptions().failed).toBe(true);

    const items = service.reloadItemOptions();
    http
      .expectOne((r) => r.url === itemsUrl)
      .flush({}, { status: 500, statusText: 'Internal Server Error' });
    await items;
    expect(service.itemOptions().failed).toBe(true);
    expect(service.itemOptions().loaded).toBe(false);
  });

  it('ensureItemOptions loads items only once', async () => {
    const first = service.ensureItemOptions();
    const again = service.ensureItemOptions();
    http.expectOne((r) => r.url === itemsUrl).flush(itemsPage());
    await Promise.all([first, again]);
    await service.ensureItemOptions();
    http.expectNone((r) => r.url === itemsUrl);
    expect(service.itemOptions().loaded).toBe(true);
  });

  it('resets state and lookups when the session epoch changes', async () => {
    const loaded = service.setFilter({ ...MATERIAL_CONSUMPTION_DEFAULT_FILTER, zoneId: 'zone-1' });
    http.expectOne((r) => r.url === reportUrl).flush(makeReport());
    await loaded;
    const items = service.reloadItemOptions();
    http.expectOne((r) => r.url === itemsUrl).flush(itemsPage());
    await items;

    auth.sessionEpoch.set(2);
    TestBed.tick();

    expect(service.report()).toBeNull();
    expect(service.filter()).toEqual(MATERIAL_CONSUMPTION_DEFAULT_FILTER);
    expect(service.pageIndex()).toBe(0);
    expect(service.itemOptions().loaded).toBe(false);
    expect(service.seasonOptions().options).toEqual([]);
    expect(service.filterTargetError()).toBeNull();
    expect(service.orchardState()).toBe('idle');
  });
});
