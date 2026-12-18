import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { fruitTypesGetPaged } from '@api/fn/fruit-types/fruit-types-get-paged';
import { orchardMapSearch } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { plantPositionsGetPositions } from '@api/fn/plant-positions/plant-positions-get-positions';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { plantsChangeStatus } from '@api/fn/plants/plants-change-status';
import { plantsGetPositionHistory } from '@api/fn/plants/plants-get-position-history';
import { plantsRegisterPlants } from '@api/fn/plants/plants-register-plants';
import { plantsReplace } from '@api/fn/plants/plants-replace';
import { plantsUpdateInformation } from '@api/fn/plants/plants-update-information';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';
import { PlantService } from './plant.service';

const ORCHARD_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_B = '22222222-2222-4222-8222-222222222222';
const ZONE_ID = '33333333-3333-4333-8333-333333333333';
const ROW_ID = '44444444-4444-4444-8444-444444444444';
const POS_ID = '55555555-5555-4555-8555-555555555555';
const VARIETY_ID = '66666666-6666-4666-8666-666666666666';
const PLANT_ID = '77777777-7777-4777-8777-777777777777';

/**
 * Creates a controllable promise tuple for verifying async settlement ordering and race guards.
 *
 * @returns {{ promise: Promise<T>; resolve: (value: T) => void; reject: (err: unknown) => void }} Deferred handles.
 */
function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolveFn: (value: T) => void = () => undefined;
  let rejectFn: (err: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

describe('PlantService', () => {
  let service: PlantService;
  let invokeSpy: ReturnType<typeof vi.fn>;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let contextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let isNoOrchard: ReturnType<typeof signal<boolean>>;
  let ensureInitializedSpy: ReturnType<typeof vi.fn>;
  let retrySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    invokeSpy = vi.fn();
    sessionEpoch = signal(1);
    contextData = signal<OrchardContextData | null>({
      orchardId: ORCHARD_A,
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    orchardId = signal<string | null>(ORCHARD_A);
    isNoOrchard = signal(false);
    ensureInitializedSpy = vi.fn().mockImplementation(async () => contextData());
    retrySpy = vi.fn().mockImplementation(async () => contextData());

    TestBed.configureTestingModule({
      providers: [
        PlantService,
        { provide: Api, useValue: { invoke: invokeSpy } },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch,
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            data: contextData,
            orchardId,
            isNoOrchard,
            ensureInitialized: ensureInitializedSpy,
            retry: retrySpy,
          },
        },
      ],
    });

    service = TestBed.inject(PlantService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('resolves orchard context states ready, noOrchard, and error across init and retryContext', async () => {
    expect(await service.init()).toBe(ORCHARD_A);
    expect(service.orchardState()).toBe('ready');

    ensureInitializedSpy.mockResolvedValueOnce(null);
    isNoOrchard.set(true);
    expect(await service.init()).toBeNull();
    expect(service.orchardState()).toBe('noOrchard');

    retrySpy.mockResolvedValueOnce(null);
    isNoOrchard.set(false);
    expect(await service.retryContext()).toBeNull();
    expect(service.orchardState()).toBe('error');
  });

  it('loads zones, active varieties, planting rows, and sorted row positions', async () => {
    invokeSpy.mockImplementation((fnDef: unknown) => {
      if (fnDef === fruitTypesGetPaged) {
        return Promise.resolve({
          items: [
            {
              id: 'ft-1',
              name: 'Durian',
              description: null,
              rowVersion: 'rv-ft',
              status: 'Active',
            },
          ],
          metadata: {
            currentPage: 1,
            pageSize: 100,
            totalCount: 1,
            totalPages: 1,
            hasPrevious: false,
            hasNext: false,
          },
        });
      }
      if (fnDef === orchardsGetAllZones) {
        return Promise.resolve({
          items: [
            {
              id: ZONE_ID,
              zoneName: 'Zone Alpha',
              centroid: { latitude: 10, longitude: 106 },
              boundaryPolygon: [],
              plantingRowCount: 2,
              plantCount: 10,
            },
          ],
        });
      }
      if (fnDef === varietiesGetPaged) {
        return Promise.resolve({
          items: [
            {
              id: VARIETY_ID,
              varietyName: 'Ri6 Durian',
              fruitTypeId: 'ft-1',
              fruitTypeName: 'Durian',
              status: 'Active',
            },
          ],
          metadata: {
            currentPage: 1,
            pageSize: 100,
            totalCount: 150,
            totalPages: 2,
            hasPrevious: false,
            hasNext: true,
          },
        });
      }
      if (fnDef === plantingRowsGetRows) {
        return Promise.resolve({
          items: [
            {
              id: ROW_ID,
              zoneId: ZONE_ID,
              rowName: 'Row One',
              positionCount: 10,
              isConfigured: true,
              rowVersion: 'rv-row',
            },
          ],
          metadata: {
            currentPage: 1,
            pageSize: 100,
            totalCount: 1,
            totalPages: 1,
            hasPrevious: false,
            hasNext: false,
          },
        });
      }
      if (fnDef === plantPositionsGetPositions) {
        return Promise.resolve({
          orchardId: ORCHARD_A,
          zoneId: ZONE_ID,
          rowId: ROW_ID,
          rowCount: 2,
          positions: [
            {
              id: POS_ID,
              positionCode: 2,
              hasPlant: true,
              rowVersion: 'rv-p2',
              coordinates: { latitude: 10, longitude: 106 },
            },
            {
              id: '55555555-5555-4555-8555-555555555551',
              positionCode: 1,
              hasPlant: false,
              rowVersion: 'rv-p1',
              coordinates: { latitude: 10, longitude: 106 },
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    await service.ensureZones();
    await service.ensureFruitTypes();
    await service.ensureVarieties();
    const rowsRes = await service.loadPlantingRows(ZONE_ID);
    const posRes = await service.loadRowPositions(ZONE_ID, ROW_ID);

    expect(service.zones().loaded).toBe(true);
    expect(service.zones().options.map((z) => z.id)).toEqual([ZONE_ID]);
    expect(service.fruitTypes().loaded).toBe(true);
    expect(service.fruitTypes().options).toEqual([{ id: 'ft-1', name: 'Durian', label: 'Durian' }]);
    expect(service.varieties().truncated).toBe(true);
    expect(rowsRes.ok).toBe(true);
    expect(service.rows().options.map((r) => r.id)).toEqual([ROW_ID]);
    expect(posRes.ok).toBe(true);
    if (posRes.ok) {
      expect(posRes.value.rowCount).toBe(2);
      expect(posRes.value.options.map((p) => p.positionCode)).toEqual([1, 2]);
    }

    service.clearRows();
    expect(service.rows().options).toEqual([]);
    expect(service.rows().loaded).toBe(false);
  });

  it('scopes orchardMapSearch to Plant objects and preserves truncatedTypes warning flag', async () => {
    invokeSpy.mockResolvedValueOnce({
      zones: [],
      rows: [],
      plants: [
        {
          id: PLANT_ID,
          zoneId: ZONE_ID,
          rowId: ROW_ID,
          positionId: POS_ID,
          positionCode: 1,
          varietyId: VARIETY_ID,
          varietyName: 'Ri6 Durian',
          rowName: 'Row 1',
          zoneName: 'Zone A',
          lifecycleStatus: 'Active',
          plantingDate: '2026-11-26',
          statusEffectiveDate: '2026-11-26',
          location: { type: 'Point', coordinates: [106, 10] },
        },
      ],
      truncatedTypes: ['Plant'],
    });

    const result = await service.searchPlants({
      zoneId: ZONE_ID,
      rowId: null,
      fruitTypeId: 'ft-1',
      varietyId: VARIETY_ID,
      lifecycleStatuses: ['Active'],
      searchTerm: 'PLT',
    });

    expect(invokeSpy).toHaveBeenCalledWith(
      orchardMapSearch,
      {
        ObjectTypes: ['Plant'],
        ZoneId: ZONE_ID,
        FruitTypeId: 'ft-1',
        VarietyId: VARIETY_ID,
        LifecycleStatuses: ['Active'],
        SearchTerm: 'PLT',
      },
      expect.any(HttpContext),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.truncated).toBe(true);
      expect(result.value.items).toHaveLength(1);
    }
  });

  it('attaches FEATURE_FORM_ERRORS & FEATURE_REQUEST_OWNERSHIP and parses 409 extension confirmations cleanly', async () => {
    const owns = () => true;
    invokeSpy.mockImplementation((fnDef: unknown, _params: unknown, ctx?: HttpContext) => {
      expect(ctx?.get(FEATURE_FORM_ERRORS)).toBe(true);
      expect(ctx?.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
      if (fnDef === plantsRegisterPlants) {
        return Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: {
              errorCode: API_ERROR_CODES.Plant_OccupiedPositionsConfirmationRequired,
              occupiedPositionIds: [POS_ID],
              occupiedCount: 1,
              remainingEmptyCount: 2,
              confirmationSnapshotToken: 'snap-123',
            },
          }),
        );
      }
      if (fnDef === plantsChangeStatus) {
        return Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: {
              errorCode: API_ERROR_CODES.Plant_OpenTasksNotConfirmed,
              openTasks: [
                {
                  id: '99999999-9999-4999-8999-999999999999',
                  taskType: 'RoutineCare',
                  targetScope: 'Plant',
                  status: 'Scheduled',
                  executionDate: '2026-12-01',
                },
              ],
              openTaskCount: 1,
              openTasksVersion: 'v1',
            },
          }),
        );
      }
      if (fnDef === plantsUpdateInformation) {
        return Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: {
              errorCode: API_ERROR_CODES.Common_ConcurrencyConflict,
            },
          }),
        );
      }
      if (fnDef === plantsReplace) {
        return Promise.resolve({
          id: PLANT_ID,
          plantCode: 'PLT-002',
          plantingDate: '2026-11-26',
          lifecycleStatus: 'Active',
        });
      }
      return Promise.resolve({});
    });

    const regResult = await service.registerPlants(
      {
        mode: 'SelectedPositions',
        zoneId: null,
        rowId: null,
        positionIds: [POS_ID],
        confirmRemaining: false,
        confirmationSnapshotToken: null,
        varietyId: VARIETY_ID,
        plantingDate: '2026-11-26',
        initialStatus: 'Active',
        statusEffectiveDate: null,
        statusReason: null,
        notes: null,
      },
      owns,
    );
    expect(regResult.ok).toBe(false);
    if (!regResult.ok) {
      expect(regResult.error.kind).toBe('occupiedConfirmationRequired');
      expect(regResult.error.occupiedConfirmation?.confirmationSnapshotToken).toBe('snap-123');
    }

    const statusResult = await service.changeStatus(
      PLANT_ID,
      {
        newStatus: 'Dead',
        effectiveDate: '2026-11-26',
        reason: 'Root rot',
        rowVersion: 'rv-1',
        confirmedOpenTasksVersion: null,
      },
      owns,
    );
    expect(statusResult.ok).toBe(false);
    if (!statusResult.ok) {
      expect(statusResult.error.kind).toBe('openTasksNotConfirmed');
      expect(statusResult.error.openTasksConfirmation?.openTasksVersion).toBe('v1');
    }

    const updateResult = await service.updateInformation(
      PLANT_ID,
      {
        varietyId: VARIETY_ID,
        plantingDate: '2026-11-25',
        notes: 'Updated',
        rowVersion: 'rv-stale',
      },
      owns,
    );
    expect(updateResult.ok).toBe(false);
    if (!updateResult.ok) {
      expect(updateResult.error.kind).toBe('conflict');
    }

    const replaceResult = await service.replacePlant(
      POS_ID,
      {
        currentPlantId: null,
        rowVersion: null,
        varietyId: VARIETY_ID,
        plantingDate: '2026-11-26',
        reason: null,
        confirmedOpenTasksVersion: null,
      },
      owns,
    );
    expect(replaceResult.ok).toBe(true);
    expect(service.saving()).toBe(false);
  });

  it('discards mutations synchronously when orchard context is missing or component ownership is false', async () => {
    const resUnowned = await service.getById(PLANT_ID, () => false);
    expect(resUnowned.ok).toBe(false);
    if (!resUnowned.ok) {
      expect(resUnowned.error.kind).toBe('discarded');
    }
    expect(invokeSpy).not.toHaveBeenCalled();

    orchardId.set(null);
    TestBed.flushEffects();
    const resNoOrchard = await service.changeStatus(PLANT_ID, {
      newStatus: 'Removed',
      effectiveDate: '2026-11-26',
      reason: 'Pruned out',
      rowVersion: 'rv-1',
      confirmedOpenTasksVersion: null,
    });
    expect(resNoOrchard.ok).toBe(false);
    if (!resNoOrchard.ok) {
      expect(resNoOrchard.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it('discards in-flight responses and clears orchard-scoped lookups when sessionEpoch or orchardId changes', async () => {
    invokeSpy.mockResolvedValueOnce({
      items: [
        {
          id: ZONE_ID,
          zoneName: 'Zone Alpha',
          centroid: { latitude: 10, longitude: 106 },
          boundaryPolygon: [],
          plantingRowCount: 1,
          plantCount: 1,
        },
      ],
    });
    await service.reloadZones();
    expect(service.zones().loaded).toBe(true);

    const deferredHistory = createDeferred<unknown>();
    invokeSpy.mockImplementation((fnDef: unknown) => {
      if (fnDef === plantsGetPositionHistory) {
        return deferredHistory.promise;
      }
      return Promise.resolve({});
    });

    const historyPromise = service.getPositionHistory(POS_ID);

    // Switching orchard clears orchard-scoped lookups immediately and discards pending calls.
    orchardId.set(ORCHARD_B);
    TestBed.flushEffects();
    expect(service.zones().options).toEqual([]);
    expect(service.zones().loaded).toBe(false);

    deferredHistory.resolve({ plantPositionId: POS_ID, plantCount: 0, plants: [] });
    const historyResult = await historyPromise;
    expect(historyResult.ok).toBe(false);
    if (!historyResult.ok) {
      expect(historyResult.error.kind).toBe('discarded');
    }

    // Incrementing sessionEpoch while a mutation is in flight discards it and clears saving.
    const deferredMut = createDeferred<unknown>();
    invokeSpy.mockImplementationOnce(() => deferredMut.promise);
    const mutPromise = service.updateInformation(PLANT_ID, {
      varietyId: VARIETY_ID,
      plantingDate: '2026-11-20',
      notes: null,
      rowVersion: 'rv-1',
    });
    expect(service.saving()).toBe(true);

    sessionEpoch.set(2);
    TestBed.flushEffects();
    expect(service.saving()).toBe(false);

    deferredMut.reject(new Error('late network error'));
    const mutResult = await mutPromise;
    expect(mutResult.ok).toBe(false);
    if (!mutResult.ok) {
      expect(mutResult.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
  });

  it('discards in-flight query synchronously when orchardId changes before flushEffects runs', async () => {
    const deferredHistory = createDeferred<unknown>();
    invokeSpy.mockImplementationOnce((fnDef: unknown) => {
      if (fnDef === plantsGetPositionHistory) {
        return deferredHistory.promise;
      }
      return Promise.resolve({});
    });

    const historyPromise = service.getPositionHistory(POS_ID);

    // Mutate orchardId without flushing effects so historyToken stays unchanged and isOperationCurrent must catch it.
    orchardId.set(ORCHARD_B);
    deferredHistory.resolve({ plantPositionId: POS_ID, plantCount: 0, plants: [] });

    const historyResult = await historyPromise;
    expect(historyResult.ok).toBe(false);
    if (!historyResult.ok) {
      expect(historyResult.error.kind).toBe('discarded');
    }
  });

  it('discards in-flight mutation resolve and reject branches when orchardId changes during pending request', async () => {
    const deferredResolveMut = createDeferred<unknown>();
    invokeSpy.mockImplementationOnce(() => deferredResolveMut.promise);

    const resolvePromise = service.updateInformation(PLANT_ID, {
      varietyId: VARIETY_ID,
      plantingDate: '2026-11-20',
      notes: 'Draft',
      rowVersion: 'rv-1',
    });
    expect(service.saving()).toBe(true);

    orchardId.set(ORCHARD_B);
    deferredResolveMut.resolve({ id: PLANT_ID, rowVersion: 'rv-2' });

    const resolveResult = await resolvePromise;
    expect(resolveResult.ok).toBe(false);
    if (!resolveResult.ok) {
      expect(resolveResult.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);

    TestBed.flushEffects();
    const deferredRejectMut = createDeferred<unknown>();
    invokeSpy.mockImplementationOnce(() => deferredRejectMut.promise);

    const rejectPromise = service.replacePlant(POS_ID, {
      currentPlantId: null,
      rowVersion: null,
      varietyId: VARIETY_ID,
      plantingDate: '2026-11-26',
      reason: null,
      confirmedOpenTasksVersion: null,
    });
    expect(service.saving()).toBe(true);

    orchardId.set(ORCHARD_A);
    deferredRejectMut.reject(new Error('late conflict error'));

    const rejectResult = await rejectPromise;
    expect(rejectResult.ok).toBe(false);
    if (!rejectResult.ok) {
      expect(rejectResult.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
  });
});
