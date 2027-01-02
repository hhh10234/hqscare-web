import { LanguageService } from '@core/i18n/language.service';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardContextService as LegacyOrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardPositionService } from './services/orchard-position.service';
import { PlantService } from '../plants/services/plant.service';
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
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        OrchardPositionService,
        PlantService,
        OrchardPositionCoordinator,
        { provide: LegacyOrchardContextService, useExisting: OrchardContextService },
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
            selectionRevision: signal(0),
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
        zoneName: 'Zone Five',
        rowId: 'row-8',
        rowName: 'Row Eight',
        positionId: 'pos-9',
        positionCode: 9,
      },
      plants: [
        {
          plantId: 'plant-old',
          varietyId: 'var-1',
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
          zoneName: 'Zone Five',
          rowId: 'row-8',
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

  it('emits error toasts for 400 validation failures while suppressing modal confirmation 409 conflicts', async () => {
    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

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

    // 1. saveCoordinates 400 validation error emits error toast
    expect(coordinator.openCorrectCoordinates('pos-1')).toBe(true);
    coordinator.setDraftCoordinates(106.2, 10.2);
    const saveCoordPromise = coordinator.saveCoordinates();
    httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1').flush(
      {
        status: 400,
        errorCode: 'PlantPosition.CoordinatesOutOfRange',
        detail: 'Coordinates out of bounds.',
        traceId: 'trace-coord-400',
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await saveCoordPromise;
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );

    // 2. submitRegister 409 occupiedConfirmationRequired opens dialog without error toast
    toastSpy.mockClear();
    coordinator.openRegister();
    httpMock
      .expectOne((req) => req.url.includes('/api/varieties'))
      .flush({
        items: [{ id: 'var-1', varietyName: 'Xoài Cát', status: 'Active' }],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 1, totalPages: 1 },
      });
    coordinator.toggleRegisterPositionFromMap('pos-1');
    coordinator.registerForm.controls.varietyId.setValue('var-1');

    const occupiedPromise = coordinator.submitRegister();
    httpMock.expectOne('/api/orchards/orchard-1/plants/registrations').flush(
      {
        status: 409,
        errorCode: 'Plant.OccupiedPositionsConfirmationRequired',
        traceId: 'trace-occ-no-toast',
        occupiedPositionIds: ['pos-2'],
        occupiedCount: 1,
        remainingEmptyCount: 1,
        confirmationSnapshotToken: 'tok-occ',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await occupiedPromise;
    expect(coordinator.occupiedDialogVisible()).toBe(true);
    expect(toastSpy).not.toHaveBeenCalled();

    // 3. submitRegister 400 validation error emits error toast
    const register400Promise = coordinator.submitRegister();
    httpMock.expectOne('/api/orchards/orchard-1/plants/registrations').flush(
      {
        status: 400,
        errorCode: 'Plant.InvalidPlantingDate',
        detail: 'Planting date cannot be in the future.',
        traceId: 'trace-reg-400',
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await register400Promise;
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
      }),
    );
  });

  it('supports hybrid position deletion, bulk row clearing, and blocks replace on deleted position history', async () => {
    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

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

    // 1. Guard prevents opening delete dialog for active planted position
    coordinator.requestDeletePosition('pos-2');
    expect(coordinator.deletePositionDialogVisible()).toBe(false);

    // 2. Delete empty position from detail/history subView -> returns cleanly to list + SoftDeleted toast
    coordinator.selectPosition('pos-1');
    coordinator.subView.set('history');
    coordinator.requestDeletePosition('pos-1');
    expect(coordinator.deletePositionDialogVisible()).toBe(true);
    expect(coordinator.pendingDeletePosition()?.id).toBe('pos-1');

    const delPromise = coordinator.confirmDeletePosition();
    httpMock
      .expectOne(
        (r) =>
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions/pos-1' &&
          r.params.get('rowVersion') === 'rv-1',
      )
      .flush({
        positionId: 'pos-1',
        deletionMode: 'SoftDeleted',
        remainingPositionCount: 1,
      });

    await vi.waitFor(() => {
      httpMock.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions').flush({
        rowId: 'row-1',
        rowCount: 1,
        positions: [
          {
            id: 'pos-2',
            positionCode: 2,
            coordinates: { longitude: 106.2, latitude: 10.2 },
            hasPlant: false,
            rowVersion: 'rv-2',
          },
        ],
      });
    });

    const delResult = await delPromise;
    expect(delResult?.deletionMode).toBe('SoftDeleted');
    expect(coordinator.deletePositionDialogVisible()).toBe(false);
    expect(coordinator.selectedPositionId()).toBeNull();
    expect(coordinator.subView()).toBe('list');
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: 'Plant position removed from map; historical plant records are preserved.',
      }),
    );

    // 3. Clear all remaining positions in row once no active plant remains
    coordinator.requestClearRowPositions();
    expect(coordinator.clearRowDialogVisible()).toBe(true);

    const clearPromise = coordinator.confirmClearRowPositions('row-rv-1');
    httpMock
      .expectOne(
        (r) =>
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions' &&
          r.params.get('rowVersion') === 'row-rv-1',
      )
      .flush({
        rowId: 'row-1',
        deletedCount: 1,
        rowVersion: 'row-rv-2',
      });

    const clearResult = await clearPromise;
    expect(clearResult?.deletedCount).toBe(1);
    expect(coordinator.positions()).toEqual([]);
    expect(coordinator.clearRowDialogVisible()).toBe(false);

    // 4. History with isPositionDeleted=true blocks opening replace form
    const histPromise = coordinator.openHistory('pos-deleted-1');
    httpMock
      .expectOne((r) => r.url === '/api/varieties')
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 0, totalPages: 0 },
      });
    httpMock.expectOne('/api/plants/positions/pos-deleted-1/history').flush({
      isPositionDeleted: true,
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-deleted-1',
        rowId: 'row-1',
        rowName: 'Row One',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-old-1',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Removed',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Removed',
          replacesPlantId: null,
        },
      ],
    });
    await histPromise;

    expect(coordinator.isHistoryPositionDeleted()).toBe(true);
    coordinator.openReplaceForm();
    expect(coordinator.replaceExpanded()).toBe(false);
  });

  it('clears dependent feedback when registration status or selection mode changes without weakening submit validators', async () => {
    const loaded = coordinator.setContext('orchard-1', 'zone-1', 'row-1');
    httpMock
      .expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions')
      .flush({ rowId: 'row-1', rowCount: 1, positions: [] });
    await loaded;
    coordinator.openRegister();
    httpMock
      .expectOne((req) => req.url.includes('/api/varieties'))
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 0, totalPages: 0 },
      });
    coordinator.onRegisterInitialStatusChange('Dead');
    const reason = coordinator.registerForm.controls.statusReason;
    expect(coordinator.getRegisterFieldErrorKey('statusReason')).toBeNull();
    reason.markAsDirty();
    expect(coordinator.getRegisterFieldErrorKey('statusReason')).toBe('Status reason is required.');
    coordinator.registerFieldErrors.set({ statusReason: 'Stale status error' });
    coordinator.onRegisterInitialStatusChange('Removed');
    expect(reason.untouched).toBe(true);
    expect(reason.pristine).toBe(true);
    expect(coordinator.getRegisterFieldErrorKey('statusReason')).toBeNull();
    expect(reason.invalid).toBe(true);
    await coordinator.submitRegister();
    httpMock.expectNone((req) => req.method === 'POST');
    expect(coordinator.getRegisterFieldErrorKey('statusReason')).toBe('Status reason is required.');
    coordinator.onRegisterInitialStatusChange('Active');
    expect(reason.value).toBe('');
    expect(reason.valid).toBe(true);
    expect(coordinator.registerForm.controls.statusEffectiveDate.value).toBeNull();
    expect(coordinator.getRegisterFieldErrorKey('statusReason')).toBeNull();
    coordinator.onRegisterModeChange('SelectedPositions');
    expect(coordinator.getRegisterFieldErrorKey('positionIds')).toBeNull();
    await coordinator.submitRegister();
    expect(coordinator.getRegisterFieldErrorKey('positionIds')).toBe(
      'Select at least one plant position.',
    );
    coordinator.onRegisterModeChange('AllEmptyInRow');
    expect(coordinator.getRegisterFieldErrorKey('positionIds')).toBeNull();
    expect(coordinator.registerForm.controls.positionIds.valid).toBe(true);
  });
});
