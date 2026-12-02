import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from '../services/orchard-context.service';
import { OrchardPositionService } from '../services/orchard-position.service';
import { PlantService } from '../services/plant.service';
import { OrchardPositionCoordinator } from './orchard-position.coordinator';

describe('OrchardPositionCoordinator', () => {
  let coordinator: OrchardPositionCoordinator;
  let httpMock: HttpTestingController;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let orchardId: ReturnType<typeof signal<string | null>>;

  beforeEach(() => {
    sessionEpoch = signal(1);
    orchardId = signal<string | null>('orchard-1');

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        MessageService,
        OrchardPositionService,
        PlantService,
        OrchardPositionCoordinator,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: sessionEpoch.asReadonly(),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: orchardId.asReadonly(),
            data: () => ({ orchardId: 'orchard-1', orchardName: 'Main Orchard' }),
          },
        },
      ],
    });

    coordinator = TestBed.inject(OrchardPositionCoordinator);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('loads positions sorted by positionCode and handles UC-036 configure + stale preview invalidation', async () => {
    const loadPromise = coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    const getReq = httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions');
    getReq.flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-2',
          positionCode: 2,
          coordinates: { longitude: 106.2, latitude: 10.2 },
          hasPlant: false,
          rowVersion: 'rv-2',
        },
        {
          id: 'pos-1',
          positionCode: 1,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          hasPlant: false,
          rowVersion: 'rv-1',
        },
      ],
    });

    expect(await loadPromise).toBe(true);
    expect(coordinator.positions().map((p) => p.positionCode)).toEqual([1, 2]);

    coordinator.openConfigure();
    expect(coordinator.subView()).toBe('configure');
    expect(coordinator.isDirty()).toBe(false);

    coordinator.setConfigureCount(5);
    expect(coordinator.isDirty()).toBe(true);

    const previewPromise = coordinator.runPreview();
    const previewReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/preview',
    );
    previewReq.flush({
      mode: 'Generate',
      count: 5,
      layoutSnapshotToken: 'snap-1',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotReduceDueToHistory: false,
      cannotRegenerateDueToPlants: false,
      boundingBox: null,
      positions: [],
    });
    await previewPromise;
    expect(coordinator.previewResponse()?.layoutSnapshotToken).toBe('snap-1');

    // Editing count invalidates previewResponse immediately so stale token cannot submit
    coordinator.setConfigureCount(6);
    expect(coordinator.previewResponse()).toBeNull();
    expect(coordinator.canConfirmConfigure()).toBe(false);

    // Re-preview and handle 409 LayoutStale on confirm
    const previewPromise2 = coordinator.runPreview();
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/preview').flush({
      mode: 'Generate',
      count: 6,
      layoutSnapshotToken: 'snap-2',
      surplusCount: 0,
      surplusPositionIds: [],
      cannotReduceDueToHistory: false,
      cannotRegenerateDueToPlants: false,
      boundingBox: null,
      positions: [],
    });
    await previewPromise2;

    const confirmPromise = coordinator.confirmConfigure();
    const confirmReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions',
    );
    expect(confirmReq.request.method).toBe('POST');
    expect(confirmReq.request.body).toEqual({
      mode: 'Generate',
      count: 6,
      layoutSnapshotToken: 'snap-2',
    });
    confirmReq.flush(
      { status: 409, errorCode: 'PlantPosition.LayoutStale', traceId: 'trace-stale' },
      { status: 409, statusText: 'Conflict' },
    );

    await vi.waitFor(() => {
      const reloadReq = httpMock.expectOne(
        '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions',
      );
      reloadReq.flush({ rowId: 'row-1', rowCount: 2, positions: [] });
    });
    await confirmPromise;

    expect(coordinator.previewResponse()).toBeNull();
    expect(coordinator.configureTraceId()).toBe('trace-stale');
    expect(coordinator.cancelActiveWorkflow()).toBe(true);
    expect(coordinator.subView()).toBe('list');
  });

  it('tracks dirty state cleanly and handles coordinate correction + conflict reload', async () => {
    const loadPromise = coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 1,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          hasPlant: false,
          rowVersion: 'rv-1',
        },
      ],
    });
    await loadPromise;

    expect(coordinator.openCorrectCoordinates('pos-1')).toBe(true);
    expect(coordinator.subView()).toBe('correctCoordinates');
    expect(coordinator.isDirty()).toBe(false);

    coordinator.setDraftCoordinates(106.2, 10.2);
    expect(coordinator.isDirty()).toBe(true);

    const savePromise = coordinator.saveCoordinates();
    const saveReq = httpMock.expectOne(
      '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1',
    );
    expect(saveReq.request.method).toBe('PATCH');
    expect(saveReq.request.body).toEqual({
      coordinates: { longitude: 106.2, latitude: 10.2 },
      rowVersion: 'rv-1',
    });
    saveReq.flush(
      { status: 409, errorCode: 'Common.ConcurrencyConflict', traceId: 'trace-coord-conflict' },
      { status: 409, statusText: 'Conflict' },
    );

    await vi.waitFor(() => {
      httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
        rowId: 'row-1',
        rowCount: 1,
        positions: [
          {
            id: 'pos-1',
            positionCode: 1,
            coordinates: { longitude: 106.15, latitude: 10.15 },
            hasPlant: false,
            rowVersion: 'rv-2',
          },
        ],
      });
    });
    await savePromise;

    expect(coordinator.coordTraceId()).toBe('trace-coord-conflict');
    expect(coordinator.draftLongitude()).toBe(106.15);
    expect(coordinator.isDirty()).toBe(false);
  });

  it('handles UC-037 map selection toggle, 409 occupied confirmation, and 201 position reload', async () => {
    const loadPromise = coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
      rowId: 'row-1',
      rowCount: 2,
      positions: [
        {
          id: 'pos-1',
          positionCode: 1,
          coordinates: { longitude: 106.1, latitude: 10.1 },
          hasPlant: false,
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          coordinates: { longitude: 106.2, latitude: 10.2 },
          hasPlant: true,
          rowVersion: 'rv-2',
        },
      ],
    });
    await loadPromise;

    coordinator.openRegister();
    httpMock
      .expectOne((req) => req.url.includes('/api/varieties'))
      .flush({
        items: [{ id: 'var-1', varietyName: 'Xoài Cát', status: 'Active' }],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 1, totalPages: 1 },
      });
    expect(coordinator.subView()).toBe('register');
    expect(coordinator.isDirty()).toBe(false);

    coordinator.toggleRegisterPositionFromMap('pos-1');
    expect(coordinator.registerModeSignal()).toBe('SelectedPositions');
    expect(coordinator.mapMultiSelectedPositionIds()).toEqual(['pos-1']);
    expect(coordinator.isDirty()).toBe(true);

    coordinator.registerForm.controls.varietyId.setValue('var-1');
    const submitPromise = coordinator.submitRegister();
    httpMock.expectOne('/api/orchards/orchard-1/plants/registrations').flush(
      {
        status: 409,
        errorCode: 'Plant.OccupiedPositionsConfirmationRequired',
        traceId: 'trace-occ',
        occupiedPositionIds: ['pos-2'],
        occupiedCount: 1,
        remainingEmptyCount: 1,
        confirmationSnapshotToken: 'tok-occ',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await submitPromise;
    expect(coordinator.occupiedDialogVisible()).toBe(true);

    const confirmPromise = coordinator.confirmSkipOccupied();
    httpMock.expectOne('/api/orchards/orchard-1/plants/registrations').flush({
      registeredCount: 1,
      registeredPlantIds: ['plant-new-1'],
      registeredPositionIds: ['pos-1'],
      skippedOccupiedCount: 1,
      skippedOccupiedPositionIds: ['pos-2'],
    });
    await vi.waitFor(() => {
      httpMock
        .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
        .flush({ rowId: 'row-1', rowCount: 2, positions: [] });
    });
    await confirmPromise;

    expect(coordinator.registrationResult()?.registeredCount).toBe(1);
    expect(coordinator.isDirty()).toBe(false);
  });

  it('syncs location from loaded PlantPositionHistoryDto and supports Branch A replace + open tasks modal', async () => {
    const locationCalls: [string, string][] = [];
    const historyPromise = coordinator.openHistory('pos-9', {
      onLocationResolved: async (z, r) => {
        locationCalls.push([z, r]);
      },
    });

    httpMock
      .expectOne((req) => req.url.includes('/api/varieties'))
      .flush({
        items: [{ id: 'var-2', varietyName: 'Sầu Riêng', status: 'Active' }],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 1, totalPages: 1 },
      });
    httpMock.expectOne('/api/plants/positions/pos-9/history').flush({
      plantCount: 1,
      location: {
        orchardId: 'orchard-1',
        orchardName: 'Main',
        zoneId: 'zone-5',
        zoneCode: 'Z5',
        zoneName: 'Zone Five',
        rowId: 'row-8',
        rowCode: 'R8',
        rowName: 'Row Eight',
        positionId: 'pos-9',
        positionCode: 9,
      },
      plants: [
        {
          plantId: 'plant-old',
          varietyId: 'var-1',
          varietyCode: 'V-1',
          varietyName: 'Old',
          plantingDate: '2024-01-01',
          lifecycleStatus: 'Active',
          statusEffectiveDate: '2024-01-01',
          statusReason: null,
          replacesPlantId: null,
        },
      ],
    });
    await vi.waitFor(() => {
      httpMock.expectOne('/api/plants/plant-old').flush({
        id: 'plant-old',
        plantCode: 'PL-9',
        varietyId: 'var-1',
        varietyName: 'Old',
        plantingDate: '2024-01-01',
        lifecycleStatus: 'Active',
        statusEffectiveDate: '2024-01-01',
        statusReason: null,
        notes: null,
        rowVersion: 'plant-rv-1',
        location: {
          orchardId: 'orchard-1',
          orchardName: 'Main',
          zoneId: 'zone-5',
          zoneCode: 'Z5',
          zoneName: 'Zone Five',
          rowId: 'row-8',
          rowCode: 'R8',
          rowName: 'Row Eight',
          positionId: 'pos-9',
          positionCode: 9,
        },
      });
    });
    await historyPromise;

    expect(locationCalls).toEqual([['zone-5', 'row-8']]);
    expect(coordinator.replaceBranch().kind).toBe('activePlant');

    coordinator.openReplaceForm();
    expect(coordinator.replaceExpanded()).toBe(true);
    expect(coordinator.isDirty()).toBe(false);

    coordinator.replaceForm.patchValue({
      varietyId: 'var-2',
      reason: 'Diseased tree',
    });
    expect(coordinator.isDirty()).toBe(true);

    const replacePromise = coordinator.submitReplace();
    httpMock.expectOne('/api/plants/positions/pos-9/replacements').flush(
      {
        status: 409,
        errorCode: 'Plant.OpenTasksNotConfirmed',
        openTasksVersion: 'tasks-ver-1',
        openTaskCount: 1,
        openTasks: [
          {
            id: 'task-1',
            taskType: 'RoutineCare',
            targetScope: 'Plant',
            status: 'Scheduled',
            executionDate: '2026-12-01',
          },
        ],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await replacePromise;
    expect(coordinator.openTasksDialogVisible()).toBe(true);
    expect(coordinator.openTasksConfirmation()?.openTasksVersion).toBe('tasks-ver-1');
  });
});
