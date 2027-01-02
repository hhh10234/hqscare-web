import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';
import { Api } from '@api/api';
import { FarPlantPositionResponse as FarPlantPositionDto } from '@api/models/far-plant-position-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { UpdatePlantingRowResponse as UpdatePlantingRowResponseDto } from '@api/models/update-planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ZoneMapListResponse as ZoneMapListDto } from '@api/models/zone-map-list-response';
import { AuthService } from '@core/auth/auth.service';
import {
  CanonicalVertex,
  LineStringCoordinates,
  PolygonCoordinates,
} from './models/orchard-geo.model';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardRowService } from './services/orchard-row.service';
import { OrchardZoneService } from './services/orchard-zone.service';
import { calculateLineStringLengthMeters } from './utils/orchard-geo.util';
import { OrchardRowCoordinator } from './orchard-row.coordinator';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';

describe('OrchardRowCoordinator', () => {
  let coordinator: OrchardRowCoordinator;
  let zoneCoordinator: OrchardZoneCoordinator;
  let rowService: OrchardRowService;
  let httpTesting: HttpTestingController;

  const flushMicrotasks = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  };

  const validOrchardId = '11111111-1111-1111-1111-111111111111';
  const alternateOrchardId = '22222222-2222-2222-2222-222222222222';
  const zoneIdA = 'aaaa1111-aaaa-1111-aaaa-111111111111';
  const zoneIdB = 'bbbb2222-bbbb-2222-bbbb-222222222222';
  const absentZoneId = 'cccc3333-cccc-3333-cccc-333333333333';
  const rowId1 = 'r1111111-1111-1111-1111-111111111111';
  const rowId2 = 'r2222222-2222-2222-2222-222222222222';

  const mockAuth = {
    sessionState: signal<'authenticated' | 'unauthenticated' | 'expired'>('authenticated'),
    sessionEpoch: signal<number>(1),
    currentRole: signal<string | null>('OrchardOwner'),
  };

  const mockContext = {
    orchardId: signal<string | null>(validOrchardId),
  };

  const canonicalHoleCoords: PolygonCoordinates = [
    [
      [106.681, 10.771],
      [106.691, 10.771],
      [106.691, 10.781],
      [106.681, 10.781],
      [106.681, 10.771],
    ],
  ];

  const mockZoneA: ZoneDto = {
    id: zoneIdA,
    orchardId: validOrchardId,
    zoneName: 'Khu A',
    zonePolygon: {
      type: 'Polygon',
      coordinates: canonicalHoleCoords,
    },
    rowVersion: 'TOKEN_ZONE_A=',
  };

  const mockZoneB: ZoneDto = {
    id: zoneIdB,
    orchardId: validOrchardId,
    zoneName: 'Khu B',
    zonePolygon: {
      type: 'Polygon',
      coordinates: canonicalHoleCoords,
    },
    rowVersion: 'TOKEN_ZONE_B=',
  };

  const mockAllZonesPayload: ZoneMapListDto = {
    items: [mockZoneA, mockZoneB],
  };

  const validLineCoords1: LineStringCoordinates = [
    [106.682, 10.774],
    [106.687, 10.779],
  ];

  const validLineCoords2: LineStringCoordinates = [
    [106.682, 10.776],
    [106.686, 10.78],
  ];

  const mockRow1: PlantingRowDto = {
    id: rowId1,
    zoneId: zoneIdA,
    rowName: 'Hàng Cây 1',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: validLineCoords1,
    },
    rowVersion: 'TOKEN_ROW_1=',
  };

  const mockRow2: PlantingRowDto = {
    id: rowId2,
    zoneId: zoneIdA,
    rowName: 'Hàng Cây 2',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: validLineCoords2,
    },
    rowVersion: 'TOKEN_ROW_2=',
  };

  const mockRowZoneB: PlantingRowDto = {
    ...mockRow2,
    id: rowId2,
    zoneId: zoneIdB,
  };

  const mockFarPosition1: FarPlantPositionDto = {
    positionId: 'POS-1',
    positionCode: 1,
    distanceMeters: 5.2,
    coordinates: {
      type: 'Point',
      coordinates: [106.6851, 10.7751],
    },
  };

  const mockFarPosition2: FarPlantPositionDto = {
    positionId: 'POS-2',
    positionCode: 2,
    distanceMeters: 6.4,
    coordinates: {
      type: 'Point',
      coordinates: [106.6852, 10.7752],
    },
  };

  const mockRowListPayload = {
    items: [mockRow1, mockRow2],
    metadata: {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 2,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };

  beforeEach(() => {
    mockAuth.sessionState.set('authenticated');
    mockAuth.sessionEpoch.set(1);
    mockAuth.currentRole.set('OrchardOwner');
    mockContext.orchardId.set(validOrchardId);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        MessageService,
        Api,
        OrchardZoneService,
        OrchardZoneCoordinator,
        OrchardRowService,
        OrchardRowCoordinator,
        { provide: AuthService, useValue: mockAuth },
        { provide: OrchardContextService, useValue: mockContext },
      ],
    });

    coordinator = TestBed.inject(OrchardRowCoordinator);
    zoneCoordinator = TestBed.inject(OrchardZoneCoordinator);
    rowService = TestBed.inject(OrchardRowService);
    httpTesting = TestBed.inject(HttpTestingController);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      {
        'Failed to load planting rows.': 'Failed to load planting rows.',
        'Failed to load planting row detail.': 'Failed to load planting row detail.',
      },
      true,
    );
    translate.use('en');
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  /**
   * Helper establishing a complete zone collection in OrchardZoneCoordinator.
   */
  const establishCompleteZones = async (orchardId = validOrchardId): Promise<void> => {
    const promise = zoneCoordinator.setContext(orchardId);
    await flushMicrotasks();
    const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
    req.flush(mockAllZonesPayload);
    await promise;
    await flushMicrotasks();
    expect(zoneCoordinator.isAllZonesComplete()).toBe(true);
  };

  describe('1. Bootstrap, Complete-Zone Membership & Synchronous Masking', () => {
    it('should initialize with invalid context and blank/null masked getters', () => {
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.rows()).toEqual([]);
      expect(coordinator.totalCount()).toBe(0);
      expect(coordinator.pageIndex()).toBe(0);
      expect(coordinator.pageSize()).toBe(20);
      expect(coordinator.isLoadingRows()).toBe(false);
      expect(coordinator.rowsError()).toBeNull();
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRow()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.draftCoords()).toEqual([]);
      expect(coordinator.draftCanonical()).toEqual([]);
      expect(coordinator.undoStack()).toEqual([]);
      expect(coordinator.canUndo()).toBe(false);
      expect(coordinator.lengthMeters()).toBe(0);
      expect(coordinator.farPositions()).toEqual([]);
      expect(coordinator.hasFarPositions()).toBe(false);
    });

    it('should mask public data and defer GET if Zone collection is incomplete, then load rows on complete', async () => {
      // Incomplete Zone collection
      expect(zoneCoordinator.isAllZonesComplete()).toBe(false);

      const setContextPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const accepted = await setContextPromise;

      expect(accepted).toBe(true);
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );

      // Now complete the Zone collection
      const zonePromise = zoneCoordinator.setContext(validOrchardId);
      await flushMicrotasks();
      const zoneReq = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      zoneReq.flush(mockAllZonesPayload);
      await zonePromise;
      await flushMicrotasks();
      TestBed.flushEffects();

      // Row coordinator reactive effect picks up completed collection and issues loadRows
      const rowReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      rowReq.flush(mockRowListPayload);
      await flushMicrotasks();

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.rows()).toHaveLength(2);
      expect(coordinator.totalCount()).toBe(2);
    });

    it('should reject setContext if zone does not exist in complete collection', async () => {
      await establishCompleteZones();

      const accepted = await coordinator.setContext(validOrchardId, absentZoneId);
      expect(accepted).toBe(false);
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.selectedZoneId()).toBeNull();
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${absentZoneId}/rows?pageNumber=1&pageSize=20`,
      );
    });

    it('should synchronously mask public data when auth/role/epoch/orchard changes before effects run', async () => {
      await establishCompleteZones();

      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      req.flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.rows()).toHaveLength(2);

      // Invalidate auth role synchronously
      mockAuth.currentRole.set('Customer');
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.selectedZoneId()).toBeNull();

      // Restore role
      mockAuth.currentRole.set('OrchardOwner');
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.rows()).toHaveLength(2);

      // Invalidate session state
      mockAuth.sessionState.set('unauthenticated');
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);
    });

    it('should perform idempotent no-op on same-context call even if dirty', async () => {
      await establishCompleteZones();

      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      coordinator.startCreate();
      coordinator.setFormRowName('NEW-ROW');
      expect(coordinator.isDirty()).toBe(true);

      const noopPromise = coordinator.setContext(validOrchardId, zoneIdA);
      const accepted = await noopPromise;
      expect(accepted).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.mode()).toBe('CREATE');
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
    });

    it('should recover requested page when zone collection returns to complete after temporary incomplete', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      // Navigate to page 1 (2nd page)
      const page1Promise = coordinator.changePage(1);
      await flushMicrotasks();
      const page1Req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      expect(coordinator.isLoadingRows()).toBe(true);

      // Now zone collection becomes temporarily incomplete while page 1 GET is pending
      zoneCoordinator.resetContext();
      await flushMicrotasks();
      TestBed.flushEffects();

      // Prerequisite is lost: coordinator masks context and cancels in-flight read generation
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.isLoadingRows()).toBe(false);

      // Settle the old pending page 1 request (callback finds token stale / incomplete)
      page1Req.flush(mockRowListPayload);
      const page1Res = await page1Promise;
      expect(page1Res).toBe(false);

      // Now complete the Zone collection again
      const zoneEstablishPromise = zoneCoordinator.setContext(validOrchardId);
      await flushMicrotasks();
      const zoneReq = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      zoneReq.flush(mockAllZonesPayload);
      await zoneEstablishPromise;
      await flushMicrotasks();
      TestBed.flushEffects();

      // Row coordinator reactive effect triggers re-loading for requested page 1
      const reloadReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      reloadReq.flush({
        items: [mockRow2],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 3,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      });
      await flushMicrotasks();

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.pageIndex()).toBe(1);
      expect(coordinator.rows()).toHaveLength(1);
      expect(coordinator.rows()[0].id).toBe(rowId2);
    });

    it('should preserve dirty draft during temporary zone incomplete and not clobber with auto-GET', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      // Start create and make draft dirty
      coordinator.startCreate();
      coordinator.setFormRowName('DIRTY-ROW');
      expect(coordinator.isDirty()).toBe(true);

      // Temporary incomplete via resetContext
      zoneCoordinator.resetContext();
      await flushMicrotasks();
      TestBed.flushEffects();

      // Context is masked, and public isDirty is masked to false
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.formRowName()).toBe('');

      // Attempted context switch during incomplete is rejected to protect dirty content
      const switchAttempt = await coordinator.setContext(validOrchardId, zoneIdB);
      expect(switchAttempt).toBe(false);

      // Complete zone collection returns
      const zoneEstablishPromise = zoneCoordinator.setContext(validOrchardId);
      await flushMicrotasks();
      const zoneReq = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      zoneReq.flush(mockAllZonesPayload);
      await zoneEstablishPromise;
      await flushMicrotasks();
      TestBed.flushEffects();

      // Auto-GET is NOT triggered because draft is dirty; draft remains safe
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.formRowName()).toBe('DIRTY-ROW');
    });

    it('should invalidate context and not resurrect if zone is removed from complete collection', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      expect(coordinator.isContextValid()).toBe(true);

      // Complete collection updates via reloadAllZones, but zoneIdA is removed (complete-absent)
      const reloadPromise = zoneCoordinator.reloadAllZones();
      await flushMicrotasks();
      const zoneReq = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      zoneReq.flush([
        {
          id: zoneIdB,
          orchardId: validOrchardId,
          zoneName: 'Zone B',
          polygonGeometry: {
            type: 'Polygon',
            coordinates: [
              [
                [106.685, 10.775],
                [106.69, 10.775],
                [106.69, 10.78],
                [106.685, 10.78],
                [106.685, 10.775],
              ],
            ],
          },
        },
      ]);
      await reloadPromise;
      await flushMicrotasks();
      TestBed.flushEffects();

      // Zone A was removed: context is permanently invalidated, no resurrection
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.rows()).toEqual([]);
    });

    it('should synchronize owner epoch when changed before effects run and recover on setContext', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      // External epoch bump before effects run
      mockAuth.sessionEpoch.set(2);

      // Calling setContext recovers epoch and defers request until Zone complete for epoch 2
      const recoverPromise = coordinator.setContext(validOrchardId, zoneIdA);
      const ok = await recoverPromise;
      expect(ok).toBe(true);

      // Zone coordinator is invalidated under epoch 2, so Row GET is deferred
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );

      // Re-establish Zone complete under epoch 2
      const zoneEpochP = zoneCoordinator.setContext(validOrchardId);
      await flushMicrotasks();
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await zoneEpochP;
      await flushMicrotasks();
      TestBed.flushEffects();

      // Deferred Row GET fires now that prerequisite is met under epoch 2
      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      req.flush(mockRowListPayload);
      await flushMicrotasks();

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.rows()).toHaveLength(2);
    });
  });

  describe('2. Pagination & Atomic Page Clearing', () => {
    beforeEach(async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();
    });

    it('should atomically clear selection, detail, token, and drafts BEFORE issuing GET on changePage', async () => {
      // Select row 1 first
      const selectPromise = coordinator.selectRow(rowId1);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`)
        .flush(mockRow1);
      await selectPromise;
      await flushMicrotasks();

      expect(coordinator.selectedRowId()).toBe(rowId1);
      expect(coordinator.rowVersion()).toBe('TOKEN_ROW_1=');

      // Change page to page index 1 (pageNumber 2)
      const pagePromise = coordinator.changePage(1);

      // Verify ATOMIC CLEARING before GET response arrives
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.rows()).toEqual([]);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isLoadingRows()).toBe(true);

      const page2Payload = {
        items: [
          {
            ...mockRow2,
            id: 'r3333333-3333-3333-3333-333333333333',
            rowName: 'Hàng Cây 3',
          },
        ],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 3,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      };

      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      req.flush(page2Payload);
      const success = await pagePromise;

      expect(success).toBe(true);
      expect(coordinator.pageIndex()).toBe(1);
      expect(coordinator.rows()).toHaveLength(1);
      expect(coordinator.rows()[0].rowName).toBe('Hàng Cây 3');
    });

    it('should clear rows and set rowsError on changePage failure and allow retry', async () => {
      const pagePromise = coordinator.changePage(1);
      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      req.flush({ message: 'Server down' }, { status: 500, statusText: 'Internal Server Error' });
      const success = await pagePromise;

      expect(success).toBe(false);
      expect(coordinator.rows()).toEqual([]);
      expect(coordinator.rowsError()).toBeTruthy();

      // Retry
      const retryPromise = coordinator.retryLoadRows();
      const retryReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      retryReq.flush({
        items: [mockRow1],
        metadata: {
          pageNumber: 2,
          pageSize: 20,
          totalCount: 1,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      });
      const retrySuccess = await retryPromise;

      expect(retrySuccess).toBe(true);
      expect(coordinator.rows()).toHaveLength(1);
      expect(coordinator.rowsError()).toBeNull();
    });

    it('should reject changePage when dirty or index is negative', async () => {
      coordinator.startCreate();
      coordinator.setFormRowName('DIRTY-ROW');
      expect(coordinator.isDirty()).toBe(true);

      const rejected = await coordinator.changePage(1);
      expect(rejected).toBe(false);
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );

      coordinator.cancelEditing();
      expect(coordinator.isDirty()).toBe(false);

      const negativeRejected = await coordinator.changePage(-1);
      expect(negativeRejected).toBe(false);
    });

    it('should reject retryLoadRows and retryLoadDetail when dirty or in invalid mode', async () => {
      coordinator.startCreate();
      coordinator.setFormRowName('DIRTY-ROW');
      expect(coordinator.isDirty()).toBe(true);

      expect(await coordinator.retryLoadRows()).toBe(false);
      expect(await coordinator.retryLoadDetail()).toBe(false);
      httpTesting.expectNone(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );

      coordinator.cancelEditing();
      expect(coordinator.isDirty()).toBe(false);
    });

    it('should allow cross-kind retry without stuck loading flags and atomically clear detail state', async () => {
      // Start in-flight detail load
      void coordinator.selectRow(rowId1);
      expect(coordinator.isLoadingDetail()).toBe(true);
      const detailReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
      );

      // Retry rows while detail is loading: detail is cancelled and atomically cleared immediately
      const retryPromise = coordinator.retryLoadRows();
      expect(coordinator.isLoadingDetail()).toBe(false);
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.detailError()).toBeNull();
      expect(coordinator.isLoadingRows()).toBe(true);

      const rowsReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      expect(detailReq.cancelled).toBe(true);

      rowsReq.flush(mockRowListPayload);
      const rowsSuccess = await retryPromise;
      expect(rowsSuccess).toBe(true);
      expect(coordinator.isLoadingRows()).toBe(false);
      expect(coordinator.isLoadingDetail()).toBe(false);
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.detailError()).toBeNull();
    });

    it('should reject retryLoadDetail while rows are loading or rowId not on authoritative page', async () => {
      // Trigger rows load
      const loadPromise = coordinator.changePage(1);
      expect(coordinator.isLoadingRows()).toBe(true);

      // retryLoadDetail must be rejected while list is loading
      const rejectedWhileLoading = await coordinator.retryLoadDetail();
      expect(rejectedWhileLoading).toBe(false);

      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
      );
      req.flush(mockRowListPayload);
      await loadPromise;
      expect(coordinator.isLoadingRows()).toBe(false);

      // Even after load, if no row is selected, retryLoadDetail returns false
      expect(await coordinator.retryLoadDetail()).toBe(false);
    });
  });

  describe('3. Selection & Authoritative Detail via { applySelection: false }', () => {
    beforeEach(async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();
    });

    it('should load authoritative detail with applySelection: false and commit rowVersion from detail', async () => {
      const selectPromise = coordinator.selectRow(rowId1);
      expect(coordinator.selectedRowId()).toBe(rowId1);
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.isLoadingDetail()).toBe(true);

      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
      );
      req.flush(mockRow1);
      const success = await selectPromise;

      expect(success).toBe(true);
      expect(coordinator.selectedRowDetail()?.id).toBe(rowId1);
      expect(coordinator.rowVersion()).toBe('TOKEN_ROW_1=');
      expect(coordinator.selectedRow()?.rowName).toBe('Hàng Cây 1');
      expect(coordinator.isLoadingDetail()).toBe(false);

      // RowService summary state was NOT modified due to applySelection: false
      expect(rowService.selectedRowId()).toBeNull();
    });

    it('should reject selecting a row ID that does not belong to current authoritative page', async () => {
      const foreignId = 'ffff9999-ffff-9999-ffff-999999999999';
      const success = await coordinator.selectRow(foreignId);
      expect(success).toBe(false);
      expect(coordinator.selectedRowId()).toBeNull();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${foreignId}`);
    });

    it('should handle detail failure by retaining VIEW mode and setting detailError', async () => {
      const selectPromise = coordinator.selectRow(rowId1);
      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
      );
      req.flush({ message: 'Row not found' }, { status: 404, statusText: 'Not Found' });
      const success = await selectPromise;

      expect(success).toBe(false);
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.detailError()).toBeTruthy();

      // startEditing should be rejected because detail is null and token is missing
      expect(coordinator.startEditing()).toBe(false);
    });

    it('should reject authoritative detail response with missing or null rowVersion token', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Failed to load planting row detail.': 'Không thể tải chi tiết luống cây.',
      });
      await firstValueFrom(translate.use('vi'));

      const selectPromise = coordinator.selectRow(rowId1);
      const req = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
      );
      // Detail response with null rowVersion (missing token)
      req.flush({
        ...mockRow1,
        rowVersion: null,
      });
      const success = await selectPromise;

      expect(success).toBe(false);
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.detailError()).toBe('Không thể tải chi tiết luống cây.');
      expect(coordinator.detailError()).not.toContain('MALFORMED_ROW_DETAIL_RESPONSE');
      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
    });

    it('should clear selection and detail when selectRow(null) is called', async () => {
      const selectPromise = coordinator.selectRow(rowId1);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`)
        .flush(mockRow1);
      await selectPromise;

      expect(coordinator.selectedRowId()).toBe(rowId1);
      const unselectSuccess = await coordinator.selectRow(null);
      expect(unselectSuccess).toBe(true);
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
    });
  });

  describe('4. Mode Transitions, Dirty Draft Protection & True Invalidation', () => {
    beforeEach(async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      const selectPromise = coordinator.selectRow(rowId1);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`)
        .flush(mockRow1);
      await selectPromise;
    });

    it('should start editing with immutable row code and clone baseline coordinates', () => {
      const started = coordinator.startEditing();
      expect(started).toBe(true);
      expect(coordinator.mode()).toBe('EDIT');
      expect(coordinator.formRowName()).toBe('Hàng Cây 1');
      expect(coordinator.draftCoords()).toEqual(validLineCoords1);
      expect(coordinator.draftCanonical()).toHaveLength(2);
      expect(coordinator.isDirty()).toBe(false);

      // Modifying row name triggers isDirty
      coordinator.setFormRowName('Hàng Cây Sửa');
      expect(coordinator.isDirty()).toBe(true);

      // Reverting name back clears isDirty
      coordinator.setFormRowName('Hàng Cây 1');
      expect(coordinator.isDirty()).toBe(false);
    });

    it('should reject startEditing when detail is missing or token is missing', () => {
      coordinator.selectRow(null);
      expect(coordinator.selectedRowDetail()).toBeNull();
      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
    });

    it('should reject user transitions (startCreate, selectRow, changePage, setContext) when dirty', async () => {
      coordinator.startEditing();
      coordinator.setFormRowName('Hàng Cây Đang Sửa');
      expect(coordinator.isDirty()).toBe(true);

      // 1. startCreate rejected
      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.mode()).toBe('EDIT');

      // 2. selectRow rejected
      expect(await coordinator.selectRow(rowId2)).toBe(false);
      expect(coordinator.selectedRowId()).toBe(rowId1);

      // 3. changePage rejected
      expect(await coordinator.changePage(1)).toBe(false);

      // 4. setContext to another zone rejected
      expect(await coordinator.setContext(validOrchardId, zoneIdB)).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);

      // 5. setContext(null, null) rejected when dirty
      expect(await coordinator.setContext(null, null)).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);

      // Draft is safely preserved
      expect(coordinator.formRowName()).toBe('Hàng Cây Đang Sửa');
    });

    it('should reject transitions when save state is locked (SAVING_LOCKED or UNKNOWN_OUTCOME_LOCKED)', async () => {
      coordinator.startEditing();
      rowService.setSaveState('SAVING_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);

      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.cancelEditing()).toBe(false);
      expect(await coordinator.changePage(1)).toBe(false);
      expect(await coordinator.selectRow(rowId2)).toBe(false);

      rowService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.cancelEditing()).toBe(false);
    });

    it('should clear state immediately on true invalidation (orchard switch, logout, role change) before dirty guards', () => {
      coordinator.startEditing();
      coordinator.setFormRowName('Dữ liệu nhạy cảm');
      expect(coordinator.isDirty()).toBe(true);

      // Orchard switch at context service level
      mockContext.orchardId.set(alternateOrchardId);
      TestBed.flushEffects();

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);
      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.draftCoords()).toEqual([]);
      expect(coordinator.formRowName()).toBe('');
      expect(coordinator.isDirty()).toBe(false);
    });
  });

  describe('5. Canonical Vertex Operations, Undo & Bit-Exact Precision', () => {
    beforeEach(async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      coordinator.startCreate();
      coordinator.setFormRowName('Hàng Mới');
      coordinator.setDraftCoords([
        [106.681, 10.771],
        [106.685, 10.775],
      ]);
    });

    it('should generate canonical vertices with stable tokens v-0, v-1', () => {
      const canonical = coordinator.draftCanonical();
      expect(canonical).toHaveLength(2);
      expect(canonical[0].id).toBe('v-0');
      expect(canonical[1].id).toBe('v-1');
      expect(canonical[0].lon).toBe(106.681);
      expect(canonical[0].lat).toBe(10.771);
    });

    it('should accept valid setCanonical from map modify interaction preserving untouched float precision', () => {
      const modified: CanonicalVertex[] = [
        { id: 'v-0', lon: 106.681, lat: 10.771 }, // untouched
        { id: 'v-1', lon: 106.689, lat: 10.779 }, // moved
      ];

      coordinator.setCanonical(modified);
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);
      expect(coordinator.draftCanonical()[1].lon).toBe(106.689);
      expect(coordinator.draftCoords()).toEqual([
        [106.681, 10.771],
        [106.689, 10.779],
      ]);
    });

    it('should reject invalid setCanonical (empty array, invalid numbers or IDs)', () => {
      const invalid: readonly CanonicalVertex[] = [
        { id: '', lon: 106.681, lat: 10.771 },
        { id: 'v-1', lon: Number.NaN, lat: 10.779 },
      ];

      const before = coordinator.draftCanonical();
      coordinator.setCanonical(invalid);
      expect(coordinator.draftCanonical()).toEqual(before);
    });

    it('should reject setCanonical with duplicate vertex IDs', () => {
      const duplicateIds: readonly CanonicalVertex[] = [
        { id: 'v-0', lon: 106.681, lat: 10.771 },
        { id: 'v-0', lon: 106.685, lat: 10.775 },
      ];
      const before = coordinator.draftCanonical();
      coordinator.setCanonical(duplicateIds);
      expect(coordinator.draftCanonical()).toEqual(before);
    });

    it('should edit, insert, delete vertices and perform undo preserving stable IDs', () => {
      // 1. Edit vertex 0
      coordinator.editVertex(0, [106.682, 10.772]);
      expect(coordinator.draftCanonical()[0].id).toBe('v-0');
      expect(coordinator.draftCanonical()[0].lon).toBe(106.682);
      expect(coordinator.canUndo()).toBe(true);

      // 2. Insert vertex with monotonic token
      coordinator.insertVertex(1, [106.683, 10.773]);
      expect(coordinator.draftCanonical()).toHaveLength(3);
      const insertedId = coordinator.draftCanonical()[1].id;
      expect(insertedId).toContain('v-custom-');
      expect(coordinator.draftCanonical()[2].id).toBe('v-1');

      // Select inserted vertex
      coordinator.selectVertex(1);
      expect(coordinator.selectedVertexIndex()).toBe(1);

      // 3. Delete vertex 1 (the selected inserted vertex)
      coordinator.deleteVertex(1);
      expect(coordinator.draftCanonical()).toHaveLength(2);
      expect(coordinator.selectedVertexIndex()).toBeNull();

      // 4. Undo deletion restores vertex with exact stable ID and restored selected index
      coordinator.undo();
      expect(coordinator.draftCanonical()).toHaveLength(3);
      expect(coordinator.draftCanonical()[1].id).toBe(insertedId);
      expect(coordinator.selectedVertexIndex()).toBe(1);

      // 5. Delete vertex 0
      coordinator.deleteVertex(0);
      expect(coordinator.draftCanonical()).toHaveLength(2);

      // 6. Delete cannot reduce vertex count below 2
      coordinator.deleteVertex(0);
      expect(coordinator.draftCanonical()).toHaveLength(2);

      // 7. Full undo sequence
      coordinator.undo(); // undo deletion
      expect(coordinator.draftCanonical()).toHaveLength(3);

      coordinator.undo(); // undo insertion
      expect(coordinator.draftCanonical()).toHaveLength(2);

      coordinator.undo(); // undo edit
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);
    });

    it('should return detached deep clones from public getters to prevent external state mutation', () => {
      // 1. Coordinates mutation isolation
      const coords = coordinator.draftCoords();
      coords[0][0] = 999.999;
      expect(coordinator.draftCoords()[0][0]).toBe(106.681);
      expect(coordinator.lengthMeters()).toBeGreaterThan(0);

      // 2. Canonical vertices mutation isolation
      const canon = coordinator.draftCanonical();
      canon[0].lon = 888.888;
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);

      // 3. Undo stack mutation isolation
      coordinator.editVertex(0, [106.682, 10.772]);
      const stack = coordinator.undoStack();
      expect(stack.length).toBeGreaterThan(0);
      stack[0][0][0] = 777.777;
      expect(coordinator.undoStack()[0][0][0]).toBe(106.681);

      // 4. Input mutation after setDraftCoords
      const inputCoords: LineStringCoordinates = [
        [106.681, 10.771],
        [106.685, 10.775],
      ];
      coordinator.setDraftCoords(inputCoords);
      inputCoords[0][0] = 666.666;
      expect(coordinator.draftCoords()[0][0]).toBe(106.681);

      // 5. Rows list mutation isolation
      const rowsSnapshot = coordinator.rows();
      expect(rowsSnapshot.length).toBe(2);
      if (rowsSnapshot[0].rowLineGeometry?.coordinates) {
        rowsSnapshot[0].rowLineGeometry.coordinates[0][0] = 555.555;
      }
      expect(coordinator.rows()[0].rowLineGeometry?.coordinates?.[0]?.[0]).toBe(106.682);

      // 6. Input array mutation after setCanonical
      const inputCanon: CanonicalVertex[] = [
        { id: 'v-0', lon: 106.681, lat: 10.771 },
        { id: 'v-1', lon: 106.685, lat: 10.775 },
      ];
      coordinator.setCanonical(inputCanon);
      inputCanon[0].lon = 222.222;
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);
    });

    it('should return detached deep clones for selected row and authoritative detail in VIEW mode', async () => {
      // Cancel create mode to return to VIEW
      coordinator.cancelEditing();
      expect(coordinator.mode()).toBe('VIEW');

      // Select row and flush authoritative detail
      const selectPromise = coordinator.selectRow(rowId1);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`)
        .flush(mockRow1);
      await selectPromise;
      await flushMicrotasks();

      const detailSnapshot = coordinator.selectedRowDetail();
      expect(detailSnapshot).not.toBeNull();
      const selectedSnapshot = coordinator.selectedRow();
      expect(selectedSnapshot).not.toBeNull();

      if (detailSnapshot?.rowLineGeometry?.coordinates) {
        detailSnapshot.rowLineGeometry.coordinates[0][0] = 444.444;
      }
      expect(coordinator.selectedRowDetail()?.rowLineGeometry?.coordinates?.[0]?.[0]).toBe(106.682);

      if (selectedSnapshot?.rowLineGeometry?.coordinates) {
        selectedSnapshot.rowLineGeometry.coordinates[0][0] = 333.333;
      }
      expect(coordinator.selectedRow()?.rowLineGeometry?.coordinates?.[0]?.[0]).toBe(106.682);
    });

    it('should prevent ID collision when setCanonical injects custom IDs before insert and undo', () => {
      // 1. External map replacement injects vertices with 'v-custom-1'
      const injected: CanonicalVertex[] = [
        { id: 'v-custom-1', lon: 106.681, lat: 10.771 },
        { id: 'v-1', lon: 106.685, lat: 10.775 },
      ];
      coordinator.setCanonical(injected);
      expect(coordinator.draftCanonical()[0].id).toBe('v-custom-1');
      expect(coordinator.selectedVertexIndex()).toBeNull();

      // 2. Insert vertex at index 1
      coordinator.insertVertex(1, [106.683, 10.773]);
      expect(coordinator.draftCanonical()).toHaveLength(3);
      const insertedId1 = coordinator.draftCanonical()[1].id;
      // Must NOT collide with v-custom-1
      expect(insertedId1).not.toBe('v-custom-1');
      expect(insertedId1).toBe('v-custom-2');
      // Untouched float precision
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);
      expect(coordinator.draftCanonical()[2].lon).toBe(106.685);

      // Select inserted vertex
      coordinator.selectVertex(1);
      expect(coordinator.selectedVertexIndex()).toBe(1);

      // 3. Undo insertion
      coordinator.undo();
      expect(coordinator.draftCanonical()).toHaveLength(2);
      expect(coordinator.draftCanonical()[0].id).toBe('v-custom-1');
      expect(coordinator.draftCanonical()[1].id).toBe('v-1');
      expect(coordinator.selectedVertexIndex()).toBeNull();

      // 4. Insert again: new ID must not collide with v-custom-1, insertedId1, or existing vertices
      coordinator.insertVertex(1, [106.684, 10.774]);
      expect(coordinator.draftCanonical()).toHaveLength(3);
      const insertedId2 = coordinator.draftCanonical()[1].id;
      expect(insertedId2).not.toBe('v-custom-1');
      expect(insertedId2).not.toBe(insertedId1);
      expect(coordinator.draftCanonical()[0].id).toBe('v-custom-1');
      expect(coordinator.draftCanonical()[2].id).toBe('v-1');
      expect(coordinator.draftCanonical()[0].lon).toBe(106.681);
    });
  });

  describe('6. Dual-Layer Geometry Validation & Calculations', () => {
    beforeEach(async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      coordinator.startCreate();
      coordinator.setFormRowName('Validation Row');
    });

    it('should validate valid coordinates and calculate Haversine length in meters', () => {
      coordinator.setDraftCoords([
        [106.681, 10.771],
        [106.685, 10.775],
      ]);

      expect(coordinator.isGeometryValid()).toBe(true);
      expect(coordinator.lengthMeters()).toBeGreaterThan(500);
      expect(coordinator.canSave()).toBe(true);
    });

    it('should treat [A, A, B] as valid and [A, A] as invalid per actual helper rules', () => {
      // [A, A, B] has at least 2 distinct points
      coordinator.setDraftCoords([
        [106.681, 10.771],
        [106.681, 10.771],
        [106.685, 10.775],
      ]);
      expect(coordinator.isGeometryValid()).toBe(true);

      // [A, A] has no distinct points -> invalid
      coordinator.setDraftCoords([
        [106.681, 10.771],
        [106.681, 10.771],
      ]);
      expect(coordinator.isGeometryValid()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
    });

    it('should reject coordinates outside WGS84 range', () => {
      coordinator.setDraftCoords([
        [185.0, 10.771], // out of range lon
        [106.685, 10.775],
      ]);
      expect(coordinator.isGeometryValid()).toBe(false);
    });

    it('should reject self-intersecting or fold-back planting row coordinates and block save', () => {
      coordinator.setDraftCoords([
        [106.682, 10.771],
        [106.685, 10.773],
        [106.682, 10.773],
        [106.685, 10.771],
      ]);
      expect(coordinator.isGeometryValid()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.draftValidation()?.errors).toContain(
        'Planting row line must not self-intersect or fold back on itself.',
      );
    });

    it('should reject a draft row crossing an existing peer row in the same zone and block HTTP save', async () => {
      coordinator.setDraftCoords([
        [106.684, 10.772],
        [106.684, 10.778],
      ]);
      expect(coordinator.isGeometryValid()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.draftValidation()?.errors).toContain(
        'Planting row intersects or overlaps existing row "Hàng Cây 1".',
      );
      expect(await coordinator.save()).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);
    });
  });

  describe('7. Stale Async Token Guarding, Service Reset & Destroy', () => {
    it('should discard stale HTTP response arriving after context switch', async () => {
      await establishCompleteZones();

      // Initiate load for Zone A
      const loadAPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const reqA = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );

      // Switch context to Zone B before A responds
      const loadBPromise = coordinator.setContext(validOrchardId, zoneIdB);
      await flushMicrotasks();
      const reqB = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows?pageNumber=1&pageSize=20`,
      );

      // Verify A was cancelled by service supersession and its promise resolves to false
      expect(reqA.cancelled).toBe(true);
      const resA = await loadAPromise;
      expect(resA).toBe(false);

      // Respond to B
      reqB.flush({
        items: [mockRowZoneB],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      const resB = await loadBPromise;
      expect(resB).toBe(true);

      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      expect(coordinator.rows()).toHaveLength(1);
      expect(coordinator.rows()[0].id).toBe(rowId2);
      expect(coordinator.isLoadingRows()).toBe(false);
    });

    it('should reset owned service state and abort detail transport on ngOnDestroy', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();

      // Start loading detail
      void coordinator.selectRow(rowId1);
      await flushMicrotasks();

      const cancelSpy = vi.spyOn(rowService, 'cancelPendingDetailLoad');
      coordinator.ngOnDestroy();

      expect(cancelSpy).toHaveBeenCalledWith(true);
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);

      // In-flight detail request arriving after destroy should have its transport cancelled
      const detailReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
      );
      expect(detailReq.cancelled).toBe(true);

      expect(coordinator.selectedRowId()).toBeNull();
      expect(coordinator.selectedRowDetail()).toBeNull();
    });

    it('should cancel in-flight initial list request and settle cleanly on ngOnDestroy', async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const listReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      expect(coordinator.isLoadingRows()).toBe(true);

      coordinator.ngOnDestroy();
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.rows()).toEqual([]);

      // The service cancels in-flight transport
      expect(listReq.cancelled).toBe(true);
      const res = await loadPromise;
      expect(res).toBe(false);
      expect(coordinator.isLoadingRows()).toBe(false);
    });

    it('should not reset or cancel service state if taken over by another context before destroy', async () => {
      await establishCompleteZones();
      const loadPromise1 = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const req1 = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );

      // Another coordinator or external caller takes over rowService with zoneIdB
      const takeoverPromise = rowService.loadRows(validOrchardId, zoneIdB, 0, 20);
      const req2 = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows?pageNumber=1&pageSize=20`,
      );
      expect(req1.cancelled).toBe(true);
      const res1 = await loadPromise1;
      expect(res1).toBe(false);

      const resetSpy = vi.spyOn(rowService, 'resetState');
      // Coordinator 1 destroyed after takeover
      coordinator.ngOnDestroy();
      // Should not reset service because service is now owned by zoneIdB
      expect(resetSpy).not.toHaveBeenCalled();

      req2.flush({
        items: [mockRowZoneB],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      const takeoverRes = await takeoverPromise;
      expect(takeoverRes.items).toHaveLength(1);
    });
  });

  describe('Slice 3B3b: Row Mutations, FarPositions, Reconcile & Conflict Recovery', () => {
    const mockCreatedRow: PlantingRowDto = {
      id: 'row-new-01',
      zoneId: zoneIdA,
      rowName: 'Hàng Cây Mới',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.685, 10.775],
          [106.686, 10.776],
        ],
      },
      rowVersion: 'TOKEN_ROW_NEW_1=',
    };

    const setupLoadedContext = async () => {
      await establishCompleteZones();
      const loadPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      const listReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
      );
      listReq.flush(mockRowListPayload);
      await loadPromise;
      await flushMicrotasks();
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.isPageAuthoritative()).toBe(true);
    };

    describe('CREATE Mutation and Refresh Policy', () => {
      it('should execute CREATE with refreshPolicy none and commit VIEW and detail on success', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        expect(coordinator.canSave()).toBe(true);
        const draftLength = calculateLineStringLengthMeters(coordinator.draftCoords());
        expect(draftLength).toBeGreaterThan(0);
        expect(coordinator.lengthMeters()).toBe(draftLength);

        const savePromise = coordinator.save();
        expect(coordinator.isOperationPending()).toBe(true);
        expect(coordinator.activeOperationKind()).toBe('MUTATION_CREATE');

        // Verify guard blocks public actions while pending
        await expect(coordinator.setContext(validOrchardId, zoneIdB)).resolves.toBe(false);
        await expect(coordinator.changePage(1)).resolves.toBe(false);
        await expect(coordinator.selectRow('row-1')).resolves.toBe(false);
        expect(coordinator.startCreate()).toBe(false);
        expect(coordinator.startEditing()).toBe(false);
        expect(coordinator.cancelEditing()).toBe(false);

        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        expect(createReq.request.method).toBe('POST');
        expect(createReq.request.body).toEqual({
          rowName: 'Hàng Cây Mới',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.685, 10.775],
              [106.686, 10.776],
            ],
          },
        });
        createReq.flush(mockCreatedRow);
        await flushMicrotasks();

        // Coordinator issues its own loadRows for requested page
        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush({
          items: [mockRow1, mockRow2, mockCreatedRow],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 3,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        const res = await savePromise;
        expect(res).toBe(true);
        expect(coordinator.isOperationPending()).toBe(false);
        expect(coordinator.mode()).toBe('VIEW');
        expect(coordinator.selectedRowId()).toBe('row-new-01');
        expect(coordinator.selectedRowDetail()?.id).toBe('row-new-01');
        expect(coordinator.rowVersion()).toBe('TOKEN_ROW_NEW_1=');
        expect(coordinator.isDirty()).toBe(false);
        expect(coordinator.draftCoords()).toEqual([]);
        expect(coordinator.lengthMeters()).toBe(draftLength);
      });

      it('should retain saved detail in VIEW when background list refresh fails', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush(mockCreatedRow);
        await flushMicrotasks();

        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush('Server Error', { status: 500, statusText: 'Server Error' });

        const res = await savePromise;
        expect(res).toBe(true);
        // Non-fatal to mutation: remains in VIEW, detail preserved, page non-authoritative
        expect(coordinator.mode()).toBe('VIEW');
        expect(coordinator.selectedRowId()).toBe('row-new-01');
        expect(coordinator.selectedRowDetail()?.id).toBe('row-new-01');
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).toBeTruthy();

        // startEditing blocked while not authoritative
        expect(coordinator.startEditing()).toBe(false);

        // retryLoadRows preserves selected detail via recovery branch
        const retryPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const retryReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        retryReq.flush({
          items: [mockRow1, mockRow2, mockCreatedRow],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 3,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        const retryRes = await retryPromise;
        expect(retryRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(true);
        expect(coordinator.selectedRowId()).toBe('row-new-01');
        expect(coordinator.selectedRowDetail()?.id).toBe('row-new-01');
      });

      it('should transition to UNKNOWN_OUTCOME_LOCKED on malformed 2xx response', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush({ id: undefined, rowName: 'Hàng Cây Mới' });

        const res = await savePromise;
        expect(res).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.isSaveLocked()).toBe(true);
      });

      it('should transition to UNKNOWN_OUTCOME_LOCKED on generic 500 error', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush('Gateway timeout', { status: 504, statusText: 'Gateway Timeout' });

        const res = await savePromise;
        expect(res).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.isSaveLocked()).toBe(true);
      });

      it('should retain EDITING_DIRTY on controlled 500 DistanceCalculationFailed', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 500,
            errorCode: 'PlantingRow.DistanceCalculationFailed',
            detail: 'Distance calculation failed',
          },
          { status: 500, statusText: 'Internal Server Error' },
        );

        const res = await savePromise;
        expect(res).toBe(false);
        expect(coordinator.saveState()).toBe('EDITING_DIRTY');
        expect(coordinator.isSaveLocked()).toBe(false);
        expect(coordinator.hasUnknownOutcome()).toBe(false);
      });
    });

    describe('EDIT Mutation, FarPositions Warning & Conflict 409', () => {
      it('should execute EDIT, map FarPositions warning, and clear on dismissFarPositions', async () => {
        await setupLoadedContext();

        // Select row 1
        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Hàng 1 Đổi Tên');

        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        expect(updateReq.request.method).toBe('PUT');
        expect(updateReq.request.body).toEqual({
          rowName: 'Hàng 1 Đổi Tên',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: validLineCoords1,
          },
          rowVersion: 'TOKEN_ROW_1=',
        });

        updateReq.flush({
          id: rowId1,
          zoneId: zoneIdA,
          rowName: 'Hàng 1 Đổi Tên',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: validLineCoords1,
          },
          rowVersion: 'TOKEN_ROW_1_V2=',
          hasFarPositions: true,
          farPositions: [
            {
              positionId: 'pos-1',
              positionCode: 1,
              distanceMeters: 2.0,
              coordinates: {
                type: 'Point',
                coordinates: [106.682, 10.772],
              },
            },
          ],
        });
        await flushMicrotasks();

        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush(mockRowListPayload);

        const res = await savePromise;
        expect(res).toBe(true);
        expect(coordinator.mode()).toBe('VIEW');
        expect(coordinator.lengthMeters()).toBe(calculateLineStringLengthMeters(validLineCoords1));
        expect(coordinator.hasFarPositions()).toBe(true);
        const far = coordinator.farPositions();
        expect(far).toHaveLength(1);
        expect(far[0].distanceMeters).toBe(2.0);
        expect(far[0].coordinates).toEqual([106.682, 10.772]);

        // Deep clone isolation check
        far[0].distanceMeters = 999;
        expect(coordinator.farPositions()[0].distanceMeters).toBe(2.0);

        // Explicit dismiss
        coordinator.dismissFarPositions();
        expect(coordinator.hasFarPositions()).toBe(false);
        expect(coordinator.farPositions()).toEqual([]);
      });

      it('should transition to CONFLICT_409 and lock on Common.ConcurrencyConflict', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Hàng 1 Đổi Tên');

        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        updateReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Conflict',
          },
          { status: 409, statusText: 'Conflict' },
        );

        const res = await savePromise;
        expect(res).toBe(false);
        expect(coordinator.saveState()).toBe('CONFLICT_409');
        expect(coordinator.hasConflict()).toBe(true);
        expect(coordinator.isSaveLocked()).toBe(true);
      });
    });

    describe('DELETE Mutation', () => {
      it('should execute DELETE with refreshPolicy none and adjust pagination', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_1='
          );
        });
        expect(delReq.request.method).toBe('DELETE');
        delReq.flush(null);
        await flushMicrotasks();

        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush({
          items: [mockRow2],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        const res = await delPromise;
        expect(res).toBe(true);
        expect(coordinator.selectedRowId()).toBeNull();
        expect(coordinator.selectedRowDetail()).toBeNull();
        expect(coordinator.rowVersion()).toBeUndefined();
      });
    });

    describe('UNKNOWN Outcome Reconcile & Owner Decision APIs', () => {
      it('observes a matching CREATE record only after explicit selection and keeps the draft locked', async () => {
        await setupLoadedContext();
        const rowsUrl = `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`;
        const candidateId = mockCreatedRow.id ?? '';
        const draftName = 'Hàng Cây Mới';
        const initialRows = coordinator.rows();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName(draftName);
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);
        const draft = coordinator.draftCoords();
        const matchingRow: PlantingRowDto = {
          ...mockCreatedRow,
          rowName: draftName,
          rowLineGeometry: { type: 'LineString', coordinates: draft },
        };

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne({ url: rowsUrl, method: 'POST' });
        expect(createReq.request.body).toEqual({
          rowName: draftName,
          rowLineGeometry: matchingRow.rowLineGeometry,
        });
        createReq.error(new ProgressEvent('error'));
        expect(await savePromise).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.reviewDraft()).toBe(true);

        const recPromise = coordinator.reconcileUnknown();
        httpTesting.expectOne({ url: `${rowsUrl}?pageNumber=1&pageSize=50`, method: 'GET' }).flush({
          items: [matchingRow],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();
        httpTesting.expectNone(`${rowsUrl}/${candidateId}`);
        expect(await recPromise).toBe(true);
        expect(coordinator.unknownObservation()?.candidates).toEqual([
          { id: candidateId, name: draftName },
        ]);
        expect(coordinator.unknownObservation()?.candidateRow).toBeNull();
        expect(await coordinator.observeCreateCandidate(rowId1)).toBe(false);
        httpTesting.expectNone(`${rowsUrl}/${rowId1}`);

        const detailPromise = coordinator.observeCreateCandidate(candidateId);
        httpTesting
          .expectOne({ url: `${rowsUrl}/${candidateId}`, method: 'GET' })
          .flush(matchingRow);
        expect(await detailPromise).toBe(true);
        const observation = coordinator.unknownObservation();
        expect(observation?.candidateRow?.id).toBe(candidateId);
        expect(observation?.isAbsent).toBe(false);
        expect(coordinator.acceptObservedState(observation?.observationId)).toBe(false);
        expect(coordinator.rows()).toEqual(initialRows);
        expect(coordinator.selectedRowId()).toBeNull();
        expect(coordinator.selectedRowDetail()).toBeNull();
        expect(coordinator.rowVersion()).toBeUndefined();
        expect(coordinator.formRowName()).toBe(draftName);
        expect(coordinator.draftCoords()).toEqual(draft);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(await coordinator.save()).toBe(false);
        httpTesting.expectNone({ url: rowsUrl, method: 'POST' });
      });

      it('should handle DELETE unknown outcome with 404 observed absence', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_1='
          );
        });
        delReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await delPromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

        const recPromise = coordinator.reconcileUnknown();
        const checkReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        checkReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 404,
            errorCode: 'PlantingRow.NotFound',
            detail: 'Planting row not found',
          },
          { status: 404, statusText: 'Not Found' },
        );

        const recRes = await recPromise;
        expect(recRes).toBe(true);

        const obs = coordinator.unknownObservation();
        expect(obs?.isAbsent).toBe(true);
        expect(obs?.candidateRow).toBeNull();

        expect(coordinator.acceptObservedState()).toBe(true);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
        expect(coordinator.selectedRowId()).toBeNull();
        expect(coordinator.selectedRowDetail()).toBeNull();
      });
    });

    describe('409 Concurrency Conflict Recovery Workflow', () => {
      it('should reload latest on conflict and confirm draft for subsequent save', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Hàng 1 Mới');

        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        updateReq.flush(
          {
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Conflict',
          },
          { status: 409, statusText: 'Conflict' },
        );
        await savePromise;

        expect(coordinator.saveState()).toBe('CONFLICT_409');

        const reloadPromise = coordinator.reloadLatestForConflict();
        const latestReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        const updatedServerRow: PlantingRowDto = {
          ...mockRow1,
          rowVersion: 'TOKEN_ROW_1_CONCURRENT=',
          rowName: 'Hàng 1 Bởi Người Khác',
        };
        latestReq.flush(updatedServerRow);
        const reloadRes = await reloadPromise;
        expect(reloadRes).toBe(true);

        expect(coordinator.saveState()).toBe('CONFLICT_409');
        const conflictObs = coordinator.conflictObservation();
        expect(conflictObs?.latestDetail?.rowVersion).toBe('TOKEN_ROW_1_CONCURRENT=');

        // Confirm draft adopts latest token and transitions to EDITING_DIRTY
        expect(coordinator.confirmConflictDraft(conflictObs?.observationId)).toBe(true);
        expect(coordinator.saveState()).toBe('EDITING_DIRTY');
        expect(coordinator.rowVersion()).toBe('TOKEN_ROW_1_CONCURRENT=');
        expect(coordinator.formRowName()).toBe('Hàng 1 Mới');
      });
    });

    describe('Slice 3B3b Comprehensive Regression & Edge Case Matrix', () => {
      it('should synchronously mask unknownObservation, conflictObservation, and isPageAuthoritative when auth state or zone invalidates', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Test Mask');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);

        const mockMaskCandidateRow: PlantingRowDto = {
          id: 'ROW-99',
          zoneId: zoneIdA,
          rowName: 'Hàng Test Mask',
          rowVersion: 'TOKEN_ROW_99=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.685, 10.775],
              [106.686, 10.776],
            ],
          },
        };

        const recPromise = coordinator.reconcileUnknown();
        const checkReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=50`,
        );
        checkReq.flush({
          items: [mockMaskCandidateRow],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();
        httpTesting.expectNone(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${mockMaskCandidateRow.id}`,
        );
        expect(await recPromise).toBe(true);

        // Observation exists and is visible when authenticated and zone complete
        expect(coordinator.unknownObservation()).not.toBeNull();

        // 1. Unauthenticated masks observation and facts synchronously
        mockAuth.sessionState.set('unauthenticated');
        expect(coordinator.unknownObservation()).toBeNull();
        expect(coordinator.hasUnknownOutcome()).toBe(false);
        expect(coordinator.isPageAuthoritative()).toBe(false);

        // Restore auth
        mockAuth.sessionState.set('authenticated');
        expect(coordinator.unknownObservation()).not.toBeNull();
        expect(coordinator.hasUnknownOutcome()).toBe(true);

        // 2. Real reactive zone reset masks observation and saveState to IDLE_PRISTINE, but hasLockedIntent blocks user transitions
        zoneCoordinator.resetContext();
        expect(coordinator.unknownObservation()).toBeNull();
        expect(coordinator.hasUnknownOutcome()).toBe(false);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');

        // Private lock guard blocks user transitions
        expect(await coordinator.setContext(null, null)).toBe(false);
        expect(coordinator.startCreate()).toBe(false);
        expect(coordinator.startEditing()).toBe(false);
        expect(coordinator.cancelEditing()).toBe(false);

        // Restore zone completeness
        await establishCompleteZones();
        expect(coordinator.unknownObservation()).not.toBeNull();
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      });

      it('should synchronously mask conflictObservation when auth state or zone invalidates', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Conflict Row Name');
        const updatePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        updateReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Version conflict',
          },
          { status: 409, statusText: 'Conflict' },
        );
        await updatePromise;
        expect(coordinator.saveState()).toBe('CONFLICT_409');

        const conflictReloadPromise = coordinator.reloadLatestForConflict();
        const conflictDetailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        const latestServerRow: PlantingRowDto = {
          ...mockRow1,
          rowName: 'Latest Server Name',
          rowVersion: 'TOKEN_SERVER_CONFLICT=',
        };
        conflictDetailReq.flush(latestServerRow);
        await conflictReloadPromise;

        expect(coordinator.conflictObservation()).not.toBeNull();

        // 1. Unauthenticated masks conflictObservation synchronously
        mockAuth.sessionState.set('unauthenticated');
        expect(coordinator.conflictObservation()).toBeNull();

        // Restore auth restores observation
        mockAuth.sessionState.set('authenticated');
        expect(coordinator.conflictObservation()).not.toBeNull();

        // 2. Zone reset masks conflictObservation synchronously
        zoneCoordinator.resetContext();
        expect(coordinator.conflictObservation()).toBeNull();
      });

      it('should transition to UNKNOWN_OUTCOME_LOCKED if zone becomes incomplete before mutation response arrives', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Cây Mới');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );

        // Zone becomes temporarily incomplete while request is in flight
        zoneCoordinator.resetContext();

        // Server responds successfully
        createReq.flush(mockCreatedRow);
        const res = await savePromise;

        // Transitions to UNKNOWN instead of dropping or fake success
        expect(res).toBe(false);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
        expect(coordinator.isOperationPending()).toBe(false);

        // Restore zone
        await establishCompleteZones();
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      });

      it('should retain UNKNOWN intent if mutation rejects while zone is incomplete and keep lock on discard', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Row Error 500');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const save500Promise = coordinator.save();
        const req500 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        zoneCoordinator.resetContext();
        req500.flush('Internal Server Error', { status: 500, statusText: 'Server Error' });
        const res500 = await save500Promise;
        expect(res500).toBe(false);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');

        await establishCompleteZones();
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);

        // Discard local draft: should NOT unlock safe-save state or clear intent
        expect(coordinator.discardUnknown()).toBe(true);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.mode()).toBe('VIEW');
        expect(coordinator.draftCoords()).toEqual([]);

        // User transitions remain blocked by safe-save lock
        expect(coordinator.startCreate()).toBe(false);
        expect(await coordinator.deleteCurrentRow()).toBe(false);
        expect(await coordinator.save()).toBe(false);

        // Same-context is an active no-op that returns true without unlocking or issuing HTTP
        expect(await coordinator.setContext(validOrchardId, zoneIdA)).toBe(true);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);

        // True context switch is blocked by safe-save lock
        expect(await coordinator.setContext(validOrchardId, zoneIdB)).toBe(false);
        expect(await coordinator.setContext(null, null)).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows`);
      });

      it('should retain CONFLICT_409 intent if mutation rejects with 409 while zone is incomplete', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Row 1 Changed Conflict');
        const updatePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        zoneCoordinator.resetContext();
        updateReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Version conflict',
          },
          { status: 409, statusText: 'Conflict' },
        );
        const res409 = await updatePromise;
        expect(res409).toBe(false);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');

        await establishCompleteZones();
        expect(coordinator.saveState()).toBe('CONFLICT_409');
      });

      it('publishes multiple observed rows within the five-page budget without changing the lock', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Không Thấy');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

        const recPromise = coordinator.reconcileUnknown();
        // 5 pages of budget (pages 0..4) with 50 items each, totalPages = 10, totalCount = 500
        for (let p = 0; p < 5; p++) {
          const pageReq = httpTesting.expectOne(
            `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=${p + 1}&pageSize=50`,
          );
          pageReq.flush({
            items: [mockRow1, mockRow2],
            metadata: {
              pageNumber: p + 1,
              pageSize: 50,
              totalCount: 500,
              totalPages: 10,
              hasPreviousPage: p > 0,
              hasNextPage: true,
            },
          });
          await flushMicrotasks();
        }

        const recRes = await recPromise;
        expect(recRes).toBe(true);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.unknownObservation()?.isTruncated).toBe(true);
        expect(coordinator.unknownObservation()?.candidates?.map(({ id }) => id)).toEqual([
          rowId1,
          rowId2,
        ]);
        expect(coordinator.unknownObservation()?.candidateRow).toBeNull();
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('keeps the first observed record in a truncated survey without reading detail automatically', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Hàng Truncated');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

        const candidateTruncRow: PlantingRowDto = {
          id: 'ROW-TRUNC',
          zoneId: zoneIdA,
          rowName: 'Hàng Truncated',
          rowVersion: 'TOKEN_TRUNC_1=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.685, 10.775],
              [106.686, 10.776],
            ],
          },
        };

        const recPromise = coordinator.reconcileUnknown();
        // Page 1 contains candidate, but totalPages = 10 (budget 5 cannot prove uniqueness across 10 pages)
        for (let p = 0; p < 5; p++) {
          const pageReq = httpTesting.expectOne(
            `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=${p + 1}&pageSize=50`,
          );
          pageReq.flush({
            items: p === 0 ? [candidateTruncRow] : [mockRow1],
            metadata: {
              pageNumber: p + 1,
              pageSize: 50,
              totalCount: 500,
              totalPages: 10,
              hasPreviousPage: p > 0,
              hasNextPage: true,
            },
          });
          await flushMicrotasks();
        }

        httpTesting.expectNone(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${candidateTruncRow.id}`,
        );

        const recRes = await recPromise;
        expect(recRes).toBe(true);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.unknownObservation()?.isTruncated).toBe(true);
        expect(coordinator.unknownObservation()?.candidates?.map(({ id }) => id)).toEqual([
          candidateTruncRow.id,
          rowId1,
        ]);
        expect(coordinator.unknownObservation()?.candidateRow).toBeNull();
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should reject generic 404 or parent 404 and retain UNKNOWN outcome on DELETE', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_1='
          );
        });
        delReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await delPromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

        const recPromise = coordinator.reconcileUnknown();
        const checkReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        // Generic 404 / Parent Resource Not Found does NOT prove row absence
        checkReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 404,
            errorCode: 'Zone.NotFound',
            detail: 'Parent zone not found',
          },
          { status: 404, statusText: 'Not Found' },
        );

        const recRes = await recPromise;
        expect(recRes).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.unknownObservation()).toBeNull();
      });

      it('should reject confirmConflictDraft for DELETE conflict and only allow acceptConflictObservedState', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_1='
          );
        });
        delReq.flush(
          {
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'Row already modified or deleted',
          },
          { status: 409, statusText: 'Conflict' },
        );
        await delPromise;

        expect(coordinator.saveState()).toBe('CONFLICT_409');

        const reloadPromise = coordinator.reloadLatestForConflict();
        const checkReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        checkReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9457',
            status: 404,
            errorCode: 'PlantingRow.NotFound',
            detail: 'Row deleted concurrently',
          },
          { status: 404, statusText: 'Not Found' },
        );
        const reloadRes = await reloadPromise;
        expect(reloadRes).toBe(true);

        const conflictObs = coordinator.conflictObservation();
        expect(conflictObs?.isAbsent).toBe(true);

        // confirmConflictDraft is invalid for DELETE
        expect(coordinator.confirmConflictDraft(conflictObs?.observationId)).toBe(false);

        // acceptConflictObservedState accepts absence and returns to VIEW / IDLE_PRISTINE
        expect(coordinator.acceptConflictObservedState(conflictObs?.observationId)).toBe(true);
        expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
        expect(coordinator.mode()).toBe('VIEW');
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should persist FarPositions across list refresh and clear on user navigation', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Hàng 1 Test Far');

        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        updateReq.flush({
          id: rowId1,
          zoneId: zoneIdA,
          rowName: 'Hàng 1 Test Far',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: validLineCoords1,
          },
          rowVersion: 'TOKEN_ROW_1_V3=',
          hasFarPositions: true,
          farPositions: [
            {
              positionId: 'pos-1',
              positionCode: 1,
              distanceMeters: 2.0,
              coordinates: {
                type: 'Point',
                coordinates: [106.682, 10.772],
              },
            },
          ],
        });
        await flushMicrotasks();

        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise;

        // PUT succeeded and FarPositions are active, but page is not authoritative
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(false);

        // Internal post-save recovery reload maintains FarPositions and detail
        const reloadPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const retryReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        retryReq.flush(mockRowListPayload);
        await reloadPromise;

        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(true);

        // Subsequent ordinary reload clears FarPositions and selection
        const ordinaryReloadPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const ordReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        ordReq.flush(mockRowListPayload);
        await ordinaryReloadPromise;

        expect(coordinator.hasFarPositions()).toBe(false);
        expect(coordinator.farPositions()).toEqual([]);
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should issue at most 1 corrective GET on DELETE if current page becomes out of bounds', async () => {
        await setupLoadedContext();

        // Simulate being on page 2 (index 1)
        const page2Promise = coordinator.changePage(1);
        await flushMicrotasks();
        const page2Req = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
        );
        page2Req.flush({
          items: [mockRow2, mockRow1],
          metadata: {
            pageNumber: 2,
            pageSize: 20,
            totalCount: 22,
            totalPages: 2,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await page2Promise;

        expect(coordinator.pageIndex()).toBe(1);

        // Select and delete mockRow2 on page 2
        const selectPromise = coordinator.selectRow(rowId2);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        detailReq.flush(mockRow2);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_2='
          );
        });
        delReq.flush(null);
        await flushMicrotasks();

        // First list reload for page 2 returns totalPages = 1 (page 2 now empty)
        const firstRefreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
        );
        firstRefreshReq.flush({
          items: [],
          metadata: {
            pageNumber: 2,
            pageSize: 20,
            totalCount: 20,
            totalPages: 1,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();

        // Coordinator issues corrective GET for page 1 (pageNumber=1)
        const correctiveReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        correctiveReq.flush({
          items: [mockRow1],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 20,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        const delRes = await delPromise;
        expect(delRes).toBe(true);
        expect(coordinator.pageIndex()).toBe(0);
        expect(coordinator.isPageAuthoritative()).toBe(true);
        expect(coordinator.rows()).toHaveLength(1);
      });

      it('should issue at most 1 corrective GET and mark non-authoritative when corrective GET fails', async () => {
        await setupLoadedContext();

        // Page 2 has 2 items
        const page2Promise = coordinator.changePage(1);
        await flushMicrotasks();
        const page2Req = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
        );
        page2Req.flush({
          items: [mockRow2, mockRow1],
          metadata: {
            pageNumber: 2,
            pageSize: 20,
            totalCount: 22,
            totalPages: 2,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await page2Promise;

        // Select and delete mockRow2
        const selectPromise = coordinator.selectRow(rowId2);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        detailReq.flush(mockRow2);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_2='
          );
        });
        delReq.flush(null);
        await flushMicrotasks();

        // First list reload for page 2 returns totalPages = 1
        const firstRefreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=2&pageSize=20`,
        );
        firstRefreshReq.flush({
          items: [],
          metadata: {
            pageNumber: 2,
            pageSize: 20,
            totalCount: 20,
            totalPages: 1,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();

        // Corrective GET for page 1 fails with 500 error
        const correctiveReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        correctiveReq.flush('Server Error', { status: 500, statusText: 'Server Error' });

        const delRes = await delPromise;
        expect(delRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).not.toBeNull();
        expect(coordinator.selectedRowDetail()).toBeNull();
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should reject an observed CREATE selection when another read switches the service zone', async () => {
        await setupLoadedContext();

        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Row Takeover Test');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const createReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        createReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise;

        const candidateRow: PlantingRowDto = {
          id: 'ROW-TAKEOVER-1',
          zoneId: zoneIdA,
          rowName: 'Row Takeover Test',
          rowVersion: 'TOKEN_1=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.685, 10.775],
              [106.686, 10.776],
            ],
          },
        };

        const recPromise = coordinator.reconcileUnknown();
        const pageReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=50`,
        );
        pageReq.flush({
          items: [candidateRow],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();
        httpTesting.expectNone(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${candidateRow.id}`,
        );
        expect(await recPromise).toBe(true);

        expect(coordinator.unknownObservation()).not.toBeNull();

        // External loadRowDetail switches service zone to zone B without bumping contextGeneration
        const rowService = TestBed.inject(OrchardRowService);
        const externalDetailPromise = rowService.loadRowDetail(
          validOrchardId,
          zoneIdB,
          'ROW-EXT-B',
          { applySelection: false },
        );
        const extReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows/ROW-EXT-B`,
        );
        extReq.flush({
          id: 'ROW-EXT-B',
          zoneId: zoneIdB,
          rowName: 'Row External B',
          rowVersion: 'TOKEN_B=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.681, 10.771],
              [106.682, 10.772],
            ],
          },
        });
        await externalDetailPromise;

        expect(rowService.selectedZoneId()).toBe(zoneIdB);
        expect(coordinator.selectedZoneId()).toBe(zoneIdA);

        expect(await coordinator.observeCreateCandidate(candidateRow.id ?? '')).toBe(false);
        httpTesting.expectNone(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${candidateRow.id}`,
        );
        expect(coordinator.acceptObservedState()).toBe(false);
        expect(coordinator.confirmConflictDraft()).toBe(false);
        expect(coordinator.acceptConflictObservedState()).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(rowService.selectedZoneId()).toBe(zoneIdB);
      });

      it('should reject confirmConflictDraft and acceptConflictObservedState on UPDATE conflict when external loadRowDetail switches service zone', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Row 1 Confl');
        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        updateReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9110#section-15.5.10',
            title: 'Conflict',
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'The resource has been modified by another process.',
          },
          { status: 409, statusText: 'Conflict' },
        );
        await savePromise;

        expect(coordinator.saveState()).toBe('CONFLICT_409');

        const conflictPromise = coordinator.reloadLatestForConflict();
        await flushMicrotasks();
        const conflictDetailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        conflictDetailReq.flush({
          ...mockRow1,
          rowName: 'Row 1 Server Updated',
          rowVersion: 'TOKEN_CONFL_SERVER=',
        });
        await conflictPromise;

        expect(coordinator.conflictObservation()).not.toBeNull();

        // External loadRowDetail switches service zone to zone B
        const rowService = TestBed.inject(OrchardRowService);
        const externalDetailPromise = rowService.loadRowDetail(
          validOrchardId,
          zoneIdB,
          'ROW-EXT-B',
          { applySelection: false },
        );
        const extReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows/ROW-EXT-B`,
        );
        extReq.flush({
          id: 'ROW-EXT-B',
          zoneId: zoneIdB,
          rowName: 'Row External B',
          rowVersion: 'TOKEN_B=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.681, 10.771],
              [106.682, 10.772],
            ],
          },
        });
        await externalDetailPromise;

        expect(rowService.selectedZoneId()).toBe(zoneIdB);
        expect(coordinator.selectedZoneId()).toBe(zoneIdA);

        expect(coordinator.confirmConflictDraft()).toBe(false);
        expect(coordinator.acceptConflictObservedState()).toBe(false);
        expect(coordinator.acceptObservedState()).toBe(false);
        expect(coordinator.saveState()).toBe('CONFLICT_409');
        expect(rowService.selectedZoneId()).toBe(zoneIdB);
      });

      it('should reject acceptConflictObservedState on DELETE conflict when external loadRowDetail switches service zone', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_1='
          );
        });
        delReq.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9110#section-15.5.10',
            title: 'Conflict',
            status: 409,
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'The resource has been modified by another process.',
          },
          { status: 409, statusText: 'Conflict' },
        );
        await flushMicrotasks();
        const delResult = await delPromise;
        expect(delResult).toBe(false);
        expect(coordinator.saveState()).toBe('CONFLICT_409');

        const conflictPromise = coordinator.reloadLatestForConflict();
        await flushMicrotasks();
        const conflictDetailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        conflictDetailReq.flush({
          ...mockRow1,
          rowName: 'Row 1 Server Updated After Del Confl',
          rowVersion: 'TOKEN_CONFL_DEL_SERVER=',
        });
        await conflictPromise;

        expect(coordinator.conflictObservation()).not.toBeNull();

        // External loadRowDetail switches service zone to zone B
        const rowService = TestBed.inject(OrchardRowService);
        const externalDetailPromise = rowService.loadRowDetail(
          validOrchardId,
          zoneIdB,
          'ROW-EXT-B',
          { applySelection: false },
        );
        const extReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdB}/rows/ROW-EXT-B`,
        );
        extReq.flush({
          id: 'ROW-EXT-B',
          zoneId: zoneIdB,
          rowName: 'Row External B',
          rowVersion: 'TOKEN_B=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.681, 10.771],
              [106.682, 10.772],
            ],
          },
        });
        await externalDetailPromise;

        expect(rowService.selectedZoneId()).toBe(zoneIdB);
        expect(coordinator.selectedZoneId()).toBe(zoneIdA);

        expect(coordinator.confirmConflictDraft()).toBe(false);
        expect(coordinator.acceptConflictObservedState()).toBe(false);
        expect(coordinator.acceptObservedState()).toBe(false);
        expect(coordinator.saveState()).toBe('CONFLICT_409');
        expect(rowService.selectedZoneId()).toBe(zoneIdB);
      });

      it('should mark non-authoritative with rowsError when corrective GET returns totalPages=0 at pageIndex>0', async () => {
        await setupLoadedContext();

        // Load page index 3 (pageNumber 4)
        const page4Promise = coordinator.changePage(3);
        await flushMicrotasks();
        const page4Req = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=4&pageSize=20`,
        );
        page4Req.flush({
          items: [mockRow1, mockRow2],
          metadata: {
            pageNumber: 4,
            pageSize: 20,
            totalCount: 62,
            totalPages: 4,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await page4Promise;

        const selectPromise = coordinator.selectRow(rowId2);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        detailReq.flush(mockRow2);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_2='
          );
        });
        delReq.flush(null);
        await flushMicrotasks();

        // First list reload for page 4 returns totalPages = 3 (page 4 out-of-range)
        const firstRefreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=4&pageSize=20`,
        );
        firstRefreshReq.flush({
          items: [],
          metadata: {
            pageNumber: 4,
            pageSize: 20,
            totalCount: 60,
            totalPages: 3,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();

        // Corrective GET for page index 2 (pageNumber 3) returns totalPages = 0 (out-of-range for pageIndex > 0)
        const correctiveReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=3&pageSize=20`,
        );
        correctiveReq.flush({
          items: [],
          metadata: {
            pageNumber: 3,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        // Exactly at most 1 corrective GET; no third GET issued before or after settle
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);

        const delRes = await delPromise;
        expect(delRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).not.toBeNull();
        await flushMicrotasks();
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);
      });

      it('should mark non-authoritative with rowsError when corrective GET returns shrink out-of-range', async () => {
        await setupLoadedContext();

        // Load page index 3 (pageNumber 4)
        const page4Promise = coordinator.changePage(3);
        await flushMicrotasks();
        const page4Req = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=4&pageSize=20`,
        );
        page4Req.flush({
          items: [mockRow1, mockRow2],
          metadata: {
            pageNumber: 4,
            pageSize: 20,
            totalCount: 62,
            totalPages: 4,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await page4Promise;

        const selectPromise = coordinator.selectRow(rowId2);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        detailReq.flush(mockRow2);
        await selectPromise;

        const delPromise = coordinator.deleteCurrentRow();
        const delReq = httpTesting.expectOne((req) => {
          return (
            req.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}` &&
            req.params.get('rowVersion') === 'TOKEN_ROW_2='
          );
        });
        delReq.flush(null);
        await flushMicrotasks();

        // First list reload for page 4 returns totalPages = 3
        const firstRefreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=4&pageSize=20`,
        );
        firstRefreshReq.flush({
          items: [],
          metadata: {
            pageNumber: 4,
            pageSize: 20,
            totalCount: 60,
            totalPages: 3,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();

        // Corrective GET for page index 2 returns totalPages = 1 (shrunk list, index 2 >= 1 is out-of-range)
        const correctiveReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=3&pageSize=20`,
        );
        correctiveReq.flush({
          items: [],
          metadata: {
            pageNumber: 3,
            pageSize: 20,
            totalCount: 10,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        // Exactly at most 1 corrective GET; no third GET issued before or after settle
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);

        const delRes = await delPromise;
        expect(delRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).not.toBeNull();
        await flushMicrotasks();
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);
      });

      it('should not clear successor recovery record if retryLoadRows completes after a new recovery is set', async () => {
        await setupLoadedContext();

        const selectPromise1 = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq1 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq1.flush(mockRow1);
        await selectPromise1;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Row 1 Edit');
        const savePromise1 = coordinator.save();
        const updateReq1 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        const updatePayload1: UpdatePlantingRowResponseDto = {
          id: rowId1,
          zoneId: zoneIdA,
          rowName: 'Row 1 Edit',
          rowLineGeometry: mockRow1.rowLineGeometry,
          rowVersion: 'TOKEN_REC_1=',
          hasFarPositions: true,
          farPositions: [mockFarPosition1],
        };
        updateReq1.flush(updatePayload1);
        await flushMicrotasks();
        const refreshReq1 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq1.flush('Server Error', { status: 500, statusText: 'Server Error' });
        await savePromise1;

        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).not.toBeNull();
        expect(coordinator.selectedRowId()).toBe(rowId1);
        expect(coordinator.rowVersion()).toBe('TOKEN_REC_1=');
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.farPositions()[0].positionId).toBe('POS-1');

        // Stale retry initiated for row 1 recovery with controllable spy
        let resolveOldRetry!: (val: typeof mockRowListPayload) => void;
        let loadRowsCallCount = 0;
        const realLoadRows = rowService.loadRows.bind(rowService);
        vi.spyOn(rowService, 'loadRows').mockImplementation((...args) => {
          loadRowsCallCount++;
          if (loadRowsCallCount === 1) {
            return new Promise((resolve) => {
              resolveOldRetry = resolve;
            });
          }
          return realLoadRows(...args);
        });

        const retryPromise1 = coordinator.retryLoadRows();

        // Perform true public context reset and restore so page becomes authoritative without touching private state
        const clearRes = await coordinator.setContext(null, null);
        expect(clearRes).toBe(true);

        const setContextPromise = coordinator.setContext(validOrchardId, zoneIdA);
        await flushMicrotasks();
        const setContextHttp = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        setContextHttp.flush(mockRowListPayload);
        const setContextRes = await setContextPromise;
        expect(setContextRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(true);
        expect(coordinator.selectedRowId()).toBeNull();

        // User public transition: select row 2 and save changes to create successor recovery record
        const selectPromise2 = coordinator.selectRow(rowId2);
        await flushMicrotasks();
        const detailReq2 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        detailReq2.flush(mockRow2);
        const selectRes2 = await selectPromise2;
        expect(selectRes2).toBe(true);

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Row 2 Edit');
        const savePromise2 = coordinator.save();
        const updateReq2 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId2}`,
        );
        const updatePayload2: UpdatePlantingRowResponseDto = {
          id: rowId2,
          zoneId: zoneIdA,
          rowName: 'Row 2 Edit',
          rowLineGeometry: mockRow2.rowLineGeometry,
          rowVersion: 'TOKEN_REC_2=',
          hasFarPositions: true,
          farPositions: [mockFarPosition2],
        };
        updateReq2.flush(updatePayload2);
        await flushMicrotasks();
        const refreshReq2 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq2.flush('Server Error', { status: 500, statusText: 'Server Error' });
        const saveRes2 = await savePromise2;
        expect(saveRes2).toBe(true);

        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.selectedRowId()).toBe(rowId2);
        expect(coordinator.rowVersion()).toBe('TOKEN_REC_2=');
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.farPositions()[0].positionId).toBe('POS-2');

        // Old retry from prior recovery now flushes
        resolveOldRetry(mockRowListPayload);
        const retryRes1 = await retryPromise1;

        // Old retry does NOT clear successor recovery record, detail, or Far warning
        expect(retryRes1).toBe(false);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.selectedRowId()).toBe(rowId2);
        expect(coordinator.rowVersion()).toBe('TOKEN_REC_2=');
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.farPositions()[0].positionId).toBe('POS-2');

        // Successor retry can proceed and clear recovery when authoritative
        const retryPromise2 = coordinator.retryLoadRows();
        await flushMicrotasks();
        const retryHttp2 = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        retryHttp2.flush(mockRowListPayload);
        const retryRes2 = await retryPromise2;

        expect(retryRes2).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(true);
        expect(coordinator.rowsError()).toBeNull();
        expect(coordinator.selectedRowId()).toBe(rowId2);
        expect(coordinator.hasFarPositions()).toBe(true);

        // Subsequent ordinary reload clears Far warning and selection
        const ordinaryPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const ordReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        ordReq.flush(mockRowListPayload);
        await ordinaryPromise;

        expect(coordinator.hasFarPositions()).toBe(false);
        expect(coordinator.farPositions()).toEqual([]);
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should enter post-save recovery when refresh returns 200 with mismatched page metadata and preserve through non-authoritative retries', async () => {
        await setupLoadedContext();

        const selectPromise = coordinator.selectRow(rowId1);
        await flushMicrotasks();
        const detailReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        detailReq.flush(mockRow1);
        await selectPromise;

        expect(coordinator.startEditing()).toBe(true);
        coordinator.setFormRowName('Row 1 Meta Mismatch');
        const savePromise = coordinator.save();
        const updateReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${rowId1}`,
        );
        const updatePayloadMeta: UpdatePlantingRowResponseDto = {
          id: rowId1,
          zoneId: zoneIdA,
          rowName: 'Row 1 Meta Mismatch',
          rowLineGeometry: mockRow1.rowLineGeometry,
          rowVersion: 'TOKEN_REC_META_1=',
          hasFarPositions: true,
          farPositions: [mockFarPosition1],
        };
        updateReq.flush(updatePayloadMeta);
        await flushMicrotasks();

        // Refresh returns HTTP 200 but mismatched pageNumber (e.g. pageNumber 2 instead of 1)
        const refreshReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        refreshReq.flush({
          items: [mockRow1],
          metadata: {
            pageNumber: 2,
            pageSize: 20,
            totalCount: 21,
            totalPages: 2,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        });
        const saveRes = await savePromise;

        expect(saveRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).toBe('Page metadata does not match requested target.');
        expect(coordinator.selectedRowId()).toBe(rowId1);
        expect(coordinator.rowVersion()).toBe('TOKEN_REC_META_1=');
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.farPositions()[0].positionId).toBe('POS-1');

        // Retry returns HTTP 200 but mismatched pageSize (e.g. pageSize 50 instead of 20)
        const retryPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const retryReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        retryReq.flush({
          items: [mockRow1],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        const retryRes = await retryPromise;

        expect(retryRes).toBe(false);
        expect(coordinator.isPageAuthoritative()).toBe(false);
        expect(coordinator.rowsError()).toBe('Page metadata does not match requested target.');
        expect(coordinator.selectedRowId()).toBe(rowId1);
        expect(coordinator.rowVersion()).toBe('TOKEN_REC_META_1=');
        expect(coordinator.hasFarPositions()).toBe(true);
        expect(coordinator.farPositions()[0].positionId).toBe('POS-1');

        // Authoritative reload succeeds and clears recovery
        const validReloadPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const validReloadReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        validReloadReq.flush(mockRowListPayload);
        const validReloadRes = await validReloadPromise;

        expect(validReloadRes).toBe(true);
        expect(coordinator.isPageAuthoritative()).toBe(true);
        expect(coordinator.rowsError()).toBeNull();
        expect(coordinator.hasFarPositions()).toBe(true);

        // Subsequent ordinary reload clears Far warning and selection
        const ordinaryPromise = coordinator.retryLoadRows();
        await flushMicrotasks();
        const ordReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`,
        );
        ordReq.flush(mockRowListPayload);
        await ordinaryPromise;

        expect(coordinator.hasFarPositions()).toBe(false);
        expect(coordinator.farPositions()).toEqual([]);
        expect(coordinator.selectedRowId()).toBeNull();
      });

      it('should block concurrent reconcile while survey is pending, preserve UNKNOWN on survey failure, and establish observation on retry', async () => {
        await setupLoadedContext();

        // Simulate CREATE mutation timing out into UNKNOWN state
        expect(coordinator.startCreate()).toBe(true);
        coordinator.setFormRowName('Row Nine');
        coordinator.insertVertex(0, [106.685, 10.775]);
        coordinator.insertVertex(1, [106.686, 10.776]);

        const savePromise = coordinator.save();
        const postReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
        );
        postReq.error(new ProgressEvent('error'));
        await savePromise;

        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

        const candidateRow: PlantingRowDto = {
          id: 'ROW-CANDIDATE-09',
          zoneId: zoneIdA,
          rowName: 'Row Nine',
          rowVersion: 'TOKEN_REC_09=',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.685, 10.775],
              [106.686, 10.776],
            ],
          },
        };

        // Start reconcile survey 1 with controllable spy
        let rejectSurvey1!: (err: unknown) => void;
        let surveyCallCount = 0;
        const realLoadRows = rowService.loadRows.bind(rowService);
        vi.spyOn(rowService, 'loadRows').mockImplementation((...args) => {
          surveyCallCount++;
          if (surveyCallCount === 1) {
            return new Promise((_, reject) => {
              rejectSurvey1 = reject;
            });
          }
          return realLoadRows(...args);
        });

        const recPromise1 = coordinator.reconcileUnknown();
        expect(coordinator.isOperationPending()).toBe(true);

        // While survey 1 is in-flight, concurrent reconcileUnknown is blocked by pending guard
        const recPromise2 = coordinator.reconcileUnknown();
        const recRes2 = await recPromise2;
        expect(recRes2).toBe(false);
        httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.unknownObservation()).toBeNull();

        // Survey 1 rejects with an error
        rejectSurvey1(new Error('Network error on survey 1'));
        const recRes1 = await recPromise1;
        expect(recRes1).toBe(false);

        // Pending operation settles, UNKNOWN lock and intent remain intact
        expect(coordinator.isOperationPending()).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.unknownObservation()?.error).toBe('Failed to load rows');
        expect(coordinator.unknownObservation()?.isAbsent).toBe(false);

        // Retry reconcile after settlement using real service HTTP
        const recPromise3 = coordinator.reconcileUnknown();
        await flushMicrotasks();
        const survey3PageReq = httpTesting.expectOne(
          `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=50`,
        );
        survey3PageReq.flush({
          items: [candidateRow],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await flushMicrotasks();
        const detailUrl = `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows/${candidateRow.id}`;
        httpTesting.expectNone(detailUrl);
        expect(await recPromise3).toBe(true);
        expect(coordinator.unknownObservation()?.candidateRow).toBeNull();

        const detailPromise = coordinator.observeCreateCandidate(candidateRow.id ?? '');
        httpTesting
          .expectOne({ url: detailUrl, method: 'GET' })
          .flush(
            { status: 404, errorCode: 'PlantingRow.NotFound', traceId: 'trace-observed-row' },
            { status: 404, statusText: 'Not Found' },
          );
        expect(await detailPromise).toBe(false);
        expect(coordinator.unknownObservation()).toMatchObject({
          candidateRow: null,
          isAbsent: false,
          traceId: 'trace-observed-row',
        });
        expect(coordinator.acceptObservedState()).toBe(false);
        expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(coordinator.hasUnknownOutcome()).toBe(true);
        expect(coordinator.selectedRowId()).toBeNull();
        expect(coordinator.formRowName()).toBe('Row Nine');
      });
    });
  });

  describe('Mutation Error Toast Dispatch', () => {
    it('emits localized error toast on non-HandledHttpError 400 validation error during save()', async () => {
      const messageService = TestBed.inject(MessageService);
      const toastSpy = vi.spyOn(messageService, 'add');

      await establishCompleteZones();
      const loadRowsPromise = coordinator.setContext(validOrchardId, zoneIdA);
      await flushMicrotasks();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows?pageNumber=1&pageSize=20`)
        .flush(mockRowListPayload);
      await loadRowsPromise;
      await flushMicrotasks();

      expect(coordinator.startCreate()).toBe(true);
      coordinator.setFormRowName('New Row');
      coordinator.insertVertex(0, [106.685, 10.775]);
      coordinator.insertVertex(1, [106.686, 10.776]);

      const savePromise = coordinator.save();
      const createReq = httpTesting.expectOne(
        `/api/orchards/${validOrchardId}/zones/${zoneIdA}/rows`,
      );
      createReq.flush(
        {
          status: 400,
          errorCode: 'PlantingRow.OutsideZone',
          detail: 'Row lies outside zone.',
          traceId: 'trace-row-400',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(await savePromise).toBe(false);
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.not.stringContaining('trace-row-400'),
        }),
      );
    });
  });
});
