import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { fruitTypesGetPaged } from '@api/fn/fruit-types/fruit-types-get-paged';
import { orchardMapSearch } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetSpatialSummary } from '@api/fn/orchards/orchards-get-spatial-summary';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardSpatialExplorerService } from './orchard-spatial-explorer.service';

const ORCHARD_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_B = '22222222-2222-4222-8222-222222222222';
const ZONE_ID = '33333333-3333-4333-8333-333333333333';
const ROW_ID = '44444444-4444-4444-8444-444444444444';

function createDeferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('OrchardSpatialExplorerService', () => {
  let service: OrchardSpatialExplorerService;
  let invokeSpy: ReturnType<typeof vi.fn>;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardId: ReturnType<typeof signal<string | null>>;

  beforeEach(() => {
    invokeSpy = vi.fn();
    sessionEpoch = signal(1);
    orchardId = signal<string | null>(ORCHARD_A);

    TestBed.configureTestingModule({
      providers: [
        OrchardSpatialExplorerService,
        { provide: Api, useValue: { invoke: invokeSpy } },
        { provide: AuthService, useValue: { sessionEpoch: sessionEpoch.asReadonly() } },
        { provide: OrchardContextService, useValue: { orchardId: orchardId.asReadonly() } },
      ],
    });
    service = TestBed.inject(OrchardSpatialExplorerService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('performs zero HTTP calls on instantiation and loads catalog lookups without Status=Active filter when requested', async () => {
    expect(invokeSpy).not.toHaveBeenCalled();

    invokeSpy.mockImplementation((fnDef: unknown) => {
      if (fnDef === fruitTypesGetPaged) {
        return Promise.resolve({
          items: [
            { id: 'ft-1', name: 'Durian', description: null, rowVersion: '1', status: 'Active' },
          ],
          metadata: { currentPage: 1, pageSize: 100, totalCount: 1, totalPages: 1 },
        });
      }
      if (fnDef === varietiesGetPaged) {
        return Promise.resolve({
          items: [
            {
              id: 'var-1',
              name: 'Ri6',
              description: null,
              fruitTypeId: 'ft-1',
              fruitTypeName: 'Durian',
              rowVersion: '1',
              status: 'Inactive',
            },
          ],
          metadata: { currentPage: 1, pageSize: 100, totalCount: 1, totalPages: 1 },
        });
      }
      return Promise.resolve({});
    });

    await service.ensureCatalogLookups();
    expect(invokeSpy).toHaveBeenCalledWith(
      fruitTypesGetPaged,
      { PageNumber: 1, PageSize: 100 },
      expect.any(HttpContext),
    );
    expect(invokeSpy).toHaveBeenCalledWith(
      varietiesGetPaged,
      { PageNumber: 1, PageSize: 100 },
      expect.any(HttpContext),
    );
    expect(service.fruitTypes().options).toEqual([{ id: 'ft-1', name: 'Durian', label: 'Durian' }]);
    expect(service.varieties().options[0]?.fruitTypeId).toBe('ft-1');
  });

  it('invokes orchardsGetSpatialSummary, orchardMapSearch, and plantingRowsGetRows with FEATURE_FORM_ERRORS', async () => {
    const owns = () => true;
    invokeSpy.mockImplementation((fnDef: unknown, _params: unknown, ctx?: HttpContext) => {
      expect(ctx?.get(FEATURE_FORM_ERRORS)).toBe(true);
      expect(ctx?.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
      if (fnDef === orchardsGetSpatialSummary) {
        return Promise.resolve({
          orchardId: ORCHARD_A,
          orchardName: 'A',
          hasBoundary: true,
          hasSpatialData: true,
        });
      }
      if (fnDef === orchardMapSearch) {
        return Promise.resolve({
          hasBoundary: true,
          zones: [],
          rows: [],
          positions: [],
          plants: [],
          truncatedTypes: [],
        });
      }
      if (fnDef === plantingRowsGetRows) {
        return Promise.resolve({
          items: [{ id: ROW_ID, zoneId: ZONE_ID, rowName: 'Row 1' }],
          metadata: { totalCount: 1 },
        });
      }
      return Promise.resolve({});
    });

    const sumRes = await service.loadSummary(
      ORCHARD_A,
      { zoneId: ZONE_ID, fruitTypeId: 'ft-1', varietyId: null },
      owns,
    );
    expect(sumRes.ok).toBe(true);
    expect(invokeSpy).toHaveBeenCalledWith(
      orchardsGetSpatialSummary,
      { orchardId: ORCHARD_A, includeRowBreakdown: true, zoneId: ZONE_ID, fruitTypeId: 'ft-1' },
      expect.any(HttpContext),
    );

    const searchRes = await service.searchObjects(
      ORCHARD_A,
      {
        searchTerm: 'Ri6',
        zoneId: null,
        rowId: null,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Plant'],
      },
      owns,
    );
    expect(searchRes.ok).toBe(true);
    expect(invokeSpy).toHaveBeenCalledWith(
      orchardMapSearch,
      { SearchTerm: 'Ri6', ObjectTypes: ['Plant'], OrchardId: ORCHARD_A },
      expect.any(HttpContext),
    );

    const rowsRes = await service.loadRowsForZone(ORCHARD_A, ZONE_ID, owns);
    expect(rowsRes.ok).toBe(true);
  });

  it('discards stale responses when orchardId or sessionEpoch changes in flight', async () => {
    const pending = createDeferred<unknown>();
    invokeSpy.mockReturnValueOnce(pending.promise);

    const summaryPromise = service.loadSummary(ORCHARD_A, {
      zoneId: null,
      fruitTypeId: null,
      varietyId: null,
    });

    orchardId.set(ORCHARD_B);
    TestBed.flushEffects();
    pending.resolve({ orchardId: ORCHARD_A });

    const result = await summaryPromise;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('discarded');
    }

    invokeSpy.mockRejectedValueOnce(new HttpErrorResponse({ status: 404, error: {} }));
    const errRes = await service.loadSummary(ORCHARD_B, {
      zoneId: null,
      fruitTypeId: null,
      varietyId: null,
    });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.kind).toBe('orchardNotFound');
    }
  });
});
