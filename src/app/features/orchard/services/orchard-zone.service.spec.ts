import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-dto';
import { ZoneDto } from '@api/models/zone-dto';
import { AuthService } from '@core/auth/auth.service';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardZoneService } from './orchard-zone.service';

describe('OrchardZoneService', () => {
  let service: OrchardZoneService;
  let httpTesting: HttpTestingController;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const zoneId = '22222222-2222-2222-2222-222222222222';

  const mockCoords: PolygonCoordinates = [
    [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ],
  ];

  const mockZone: ZoneDto = {
    id: zoneId,
    orchardId,
    zoneCode: 'ZONE-A1',
    zoneName: 'Khu A1',
    zonePolygon: {
      type: 'Polygon',
      coordinates: mockCoords,
    },
    rowVersion: 'ZONE_VER_1=',
  };

  const mockPaginatedZones: PaginatedListOfZoneDto = {
    items: [mockZone],
    metadata: {
      pageNumber: 1,
      pageSize: 12,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardZoneService,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            currentRole: signal('OrchardOwner'),
          },
        },
      ],
    });

    service = TestBed.inject(OrchardZoneService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  describe('loadZones', () => {
    it('should convert 0-based pageIndex to 1-based pageNumber and update signals', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);

      expect(service.isLoading()).toBe(true);
      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones` &&
          r.params.get('pageNumber') === '1' &&
          r.params.get('pageSize') === '12',
      );
      expect(req.request.method).toBe('GET');
      req.flush(mockPaginatedZones);

      const result = await loadPromise;
      expect(service.isLoading()).toBe(false);
      expect(service.zones()).toHaveLength(1);
      expect(service.zones()[0].zoneCode).toBe('ZONE-A1');
      expect(service.totalCount()).toBe(1);
      expect(service.pageIndex()).toBe(0);
      expect(result.items).toHaveLength(1);
    });

    it('should map higher page index accurately (e.g. pageIndex 2 -> pageNumber 3)', async () => {
      const loadPromise = service.loadZones(orchardId, 2, 25);

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones` &&
          r.params.get('pageNumber') === '3' &&
          r.params.get('pageSize') === '25',
      );
      req.flush({
        items: [],
        metadata: {
          pageNumber: 3,
          pageSize: 25,
          totalCount: 50,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      });

      await loadPromise;
      expect(service.pageIndex()).toBe(2);
      expect(service.pageSize()).toBe(25);
    });
  });

  describe('loadZoneDetail', () => {
    it('should fetch single zone detail and update selectedZone signal', async () => {
      const detailPromise = service.loadZoneDetail(orchardId, zoneId);

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      expect(req.request.method).toBe('GET');
      req.flush(mockZone);

      const result = await detailPromise;
      expect(result.id).toBe(zoneId);
      expect(service.selectedZone()).toEqual(mockZone);
    });
  });

  describe('createZone', () => {
    it('should POST CreateZoneRequest and reload list on page 0', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneCode: 'ZONE-B2',
        zoneName: 'Khu B2',
        coordinates: mockCoords,
      });

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        zoneCode: 'ZONE-B2',
        zoneName: 'Khu B2',
        zonePolygon: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
      });

      const createdZone: ZoneDto = {
        id: 'new-zone-id',
        orchardId,
        zoneCode: 'ZONE-B2',
        zoneName: 'Khu B2',
        zonePolygon: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'NEW_VER=',
      };
      req.flush(createdZone);
      await Promise.resolve();

      // Verify list reload on page 0
      const listReq = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardId}/zones` && r.params.get('pageNumber') === '1',
      );
      listReq.flush({
        items: [createdZone],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      const result = await createPromise;
      expect(result).toEqual(createdZone);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should transition to BUSINESS_ERROR_409 on duplicate zone code error', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneCode: 'ZONE-EXISTING',
        zoneName: 'Duplicate',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      req.flush(
        { errorCode: 'Zone.ZoneCodeAlreadyExists', title: 'Duplicate Code' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe('Zone.ZoneCodeAlreadyExists');
    });
  });

  describe('updateZone', () => {
    it('should PUT UpdateZoneRequest with immutable zoneCode omitted', async () => {
      const updatePromise = service.updateZone(orchardId, zoneId, {
        zoneName: 'Khu A1 Đã Đổi Tên',
        coordinates: mockCoords,
        rowVersion: 'ZONE_VER_1=',
      });

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({
        zoneName: 'Khu A1 Đã Đổi Tên',
        zonePolygon: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
        rowVersion: 'ZONE_VER_1=',
      });

      const updatedZone: ZoneDto = {
        ...mockZone,
        zoneName: 'Khu A1 Đã Đổi Tên',
        rowVersion: 'ZONE_VER_2=',
      };
      req.flush(updatedZone);
      await Promise.resolve();

      // List reload request
      const listReq = httpTesting.expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`);
      listReq.flush({
        items: [updatedZone],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      const result = await updatePromise;
      expect(result.zoneName).toBe('Khu A1 Đã Đổi Tên');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      expect(service.selectedZone()?.rowVersion).toBe('ZONE_VER_2=');
    });

    it('should transition to CONFLICT_409 when zone was updated concurrently', async () => {
      const updatePromise = service.updateZone(orchardId, zoneId, {
        zoneName: 'Update Name',
        coordinates: mockCoords,
        rowVersion: 'STALE_VER=',
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', title: 'Stale' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(updatePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('CONFLICT_409');
      expect(service.saveError()).toContain('updated by another session');
    });
  });

  describe('deleteZone & pagination reconciliation', () => {
    it('should issue DELETE request with raw rowVersion and reconcile page index when last item deleted', async () => {
      // Setup initial state on pageIndex 1 with 1 item
      const initialLoad = service.loadZones(orchardId, 1, 12);
      const reqInit = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardId}/zones` && r.params.get('pageNumber') === '2',
      );
      reqInit.flush({
        items: [mockZone], // only 1 item on pageIndex 1
        metadata: {
          pageNumber: 2,
          pageSize: 12,
          totalCount: 13,
          totalPages: 2,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      });
      await initialLoad;
      expect(service.pageIndex()).toBe(1);

      // Now delete the only zone on this page
      const deletePromise = service.deleteZone(orchardId, zoneId, 'ROW_VER_DEL=');

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.params.get('rowVersion') === 'ROW_VER_DEL=',
      );
      expect(delReq.request.method).toBe('DELETE');
      delReq.flush(null);
      await Promise.resolve();

      // Because only 1 item was on pageIndex 1, service reconciles to pageIndex 0 (pageNumber 1)
      const reloadReq = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardId}/zones` && r.params.get('pageNumber') === '1',
      );
      reloadReq.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 12,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await deletePromise;
      expect(service.pageIndex()).toBe(0);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should transition to UNKNOWN_OUTCOME_LOCKED on network drop during delete', async () => {
      const deletePromise = service.deleteZone(orchardId, zoneId, 'ROW_VER=');

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.params.get('rowVersion') === 'ROW_VER=',
      );
      delReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });

      await expect(deletePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('should transition to BUSINESS_ERROR_409 and preserve traceId on 409 conflict with Zone.CannotDeleteWithHistory', async () => {
      const deletePromise = service.deleteZone(orchardId, zoneId, 'ROW_VER=');

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.params.get('rowVersion') === 'ROW_VER=',
      );
      delReq.flush(
        {
          errorCode: 'Zone.CannotDeleteWithHistory',
          title: 'Cannot delete zone with historical data.',
          traceId: '00-trace-del-history-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(deletePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe('Zone.CannotDeleteWithHistory');
      expect(service.traceId()).toBe('00-trace-del-history-409');

      // Verify subsequent state transition clears traceId without leakage
      service.setSaveState('IDLE_PRISTINE');
      expect(service.traceId()).toBeNull();
    });

    it('should reject mutations when locked in UNKNOWN_OUTCOME_LOCKED or SAVING_LOCKED', async () => {
      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      await expect(
        service.createZone(orchardId, {
          zoneCode: 'Z1',
          zoneName: 'Z1',
          coordinates: mockCoords,
        }),
      ).rejects.toThrow('Zone mutation operation is currently locked.');

      await expect(
        service.updateZone(orchardId, zoneId, {
          zoneName: 'Z1',
          coordinates: mockCoords,
          rowVersion: 'VER=',
        }),
      ).rejects.toThrow('Zone mutation operation is currently locked.');

      await expect(service.deleteZone(orchardId, zoneId, 'VER=')).rejects.toThrow(
        'Zone mutation operation is currently locked.',
      );

      httpTesting.expectNone(`/api/orchards/${orchardId}/zones`);
    });

    it('should reconcile unknown outcome and unlock to IDLE_PRISTINE upon load success', async () => {
      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const recPromise = service.reconcileUnknown(orchardId);
      const req = httpTesting.expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`);
      req.flush({
        items: [mockZone],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await recPromise;
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.saveError()).toBeNull();
    });

    it('should cleanly reset state when SessionDiscardedError occurs during mutation', async () => {
      const errorEvent = new ProgressEvent('error');
      Object.defineProperty(errorEvent, 'name', { value: 'SessionDiscardedError' });
      Object.defineProperty(errorEvent, 'message', { value: 'Session discarded' });

      const createPromise = service.createZone(orchardId, {
        zoneCode: 'ZONE-X',
        zoneName: 'Khu X',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      req.error(errorEvent);

      await expect(createPromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should ignore deferred updateZone response when resetState switched to another orchard', async () => {
      const updatePromise = service.updateZone(orchardId, zoneId, {
        zoneName: 'Khu A1 Đã Đổi Tên',
        coordinates: mockCoords,
        rowVersion: 'ZONE_VER_1=',
      });

      const nextOrchardId = '33333333-3333-3333-3333-333333333333';
      service.resetState(nextOrchardId);

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      req.flush({
        ...mockZone,
        zoneName: 'Khu A1 Đã Đổi Tên',
        rowVersion: 'ZONE_VER_2=',
      });

      const res = await updatePromise;
      expect(res.zoneName).toBe('Khu A1 Đã Đổi Tên');
      expect(service.currentOrchardId()).toBe(nextOrchardId);
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.selectedZone()).toBeNull();
    });

    it('should ignore deferred updateZone error when resetState switched to another orchard', async () => {
      const updatePromise = service.updateZone(orchardId, zoneId, {
        zoneName: 'Invalid Name',
        coordinates: mockCoords,
        rowVersion: 'ZONE_VER_1=',
      });

      const nextOrchardId = '33333333-3333-3333-3333-333333333333';
      service.resetState(nextOrchardId);

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      req.flush(
        { title: 'Validation failed', status: 400 },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(updatePromise).rejects.toBeTruthy();
      expect(service.currentOrchardId()).toBe(nextOrchardId);
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.saveError()).toBeNull();
    });

    it('R6-A: should invalidate pending mutation across A -> B -> A context transitions and ignore late success and reload', async () => {
      const orchardA = orchardId;
      const orchardB = '33333333-3333-3333-3333-333333333333';

      // 1. Initial load for orchard A
      const loadAPromise1 = service.loadZones(orchardA, 0, 12);
      const reqLoadA1 = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardA}/zones` && r.params.get('pageNumber') === '1',
      );
      reqLoadA1.flush({
        items: [mockZone],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      await loadAPromise1;
      expect(service.currentOrchardId()).toBe(orchardA);
      expect(service.zones()).toHaveLength(1);

      // 2. Start updateZone for zone A in orchard A (pending)
      const updatePromise = service.updateZone(orchardA, zoneId, {
        zoneName: 'Khu A1 Tên Cũ Đang Lưu',
        coordinates: mockCoords,
        rowVersion: 'ZONE_VER_1=',
      });
      expect(service.saveState()).toBe('SAVING_LOCKED');
      const reqPutA = httpTesting.expectOne(`/api/orchards/${orchardA}/zones/${zoneId}`);
      expect(reqPutA.request.method).toBe('PUT');

      // 3. User navigates to orchard B (loadZones orchard B completes)
      const loadBPromise = service.loadZones(orchardB, 0, 12);
      const reqLoadB = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardB}/zones` && r.params.get('pageNumber') === '1',
      );
      reqLoadB.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      await loadBPromise;
      expect(service.currentOrchardId()).toBe(orchardB);
      expect(service.saveState()).toBe('IDLE_PRISTINE');

      // 4. User navigates back to orchard A (loadZones orchard A completes)
      const loadAPromise2 = service.loadZones(orchardA, 0, 12);
      const reqLoadA2 = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardA}/zones` && r.params.get('pageNumber') === '1',
      );
      reqLoadA2.flush({
        items: [mockZone],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      await loadAPromise2;
      expect(service.currentOrchardId()).toBe(orchardA);
      expect(service.saveState()).toBe('IDLE_PRISTINE');

      // 5. Late PUT response arrives for the old request from step 2
      const updatedZoneDto: ZoneDto = {
        ...mockZone,
        zoneName: 'Khu A1 Tên Cũ Đang Lưu',
        rowVersion: 'ZONE_VER_STALE=',
      };
      reqPutA.flush(updatedZoneDto);
      const res = await updatePromise;

      // 6. Assert:
      // Response DTO is returned to caller, but:
      // saveState MUST remain IDLE_PRISTINE (not SAVE_SUCCESS)
      // selectedZone MUST NOT be set to the stale zone
      // No reload request is issued!
      expect(res.zoneName).toBe('Khu A1 Tên Cũ Đang Lưu');
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.selectedZone()).toBeNull();
      httpTesting.expectNone(`/api/orchards/${orchardA}/zones`);
    });

    it('R6-A: should invalidate pending mutation error across A -> B -> A context transitions', async () => {
      const orchardA = orchardId;
      const orchardB = '33333333-3333-3333-3333-333333333333';

      // Load A
      const loadAPromise1 = service.loadZones(orchardA, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardA}/zones`)
        .flush({
          items: [mockZone],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadAPromise1;

      // Start updateZone
      const updatePromise = service.updateZone(orchardA, zoneId, {
        zoneName: 'Invalid',
        coordinates: mockCoords,
        rowVersion: 'VER=',
      });
      const reqPutA = httpTesting.expectOne(`/api/orchards/${orchardA}/zones/${zoneId}`);

      // Navigate A -> B
      const loadBPromise = service.loadZones(orchardB, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardB}/zones`)
        .flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadBPromise;

      // Navigate B -> A
      const loadAPromise2 = service.loadZones(orchardA, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardA}/zones`)
        .flush({
          items: [mockZone],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadAPromise2;

      // Late error response
      reqPutA.flush(
        { title: 'Conflict', status: 409, errorCode: 'Common.ConcurrencyConflict' },
        { status: 409, statusText: 'Conflict' },
      );
      await expect(updatePromise).rejects.toBeTruthy();

      // State and saveError must remain clean
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.saveError()).toBeNull();
    });

    it('R6-A: should invalidate pending deleteZone across A -> B -> A context transitions and not issue stale reload', async () => {
      const orchardA = orchardId;
      const orchardB = '33333333-3333-3333-3333-333333333333';

      // Load A
      const loadA1 = service.loadZones(orchardA, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardA}/zones`)
        .flush({
          items: [mockZone],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadA1;

      // Start deleteZone
      const deletePromise = service.deleteZone(orchardA, zoneId, 'ROW_VER=');
      const reqDelA = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardA}/zones/${zoneId}`,
      );

      // Navigate A -> B
      const loadB = service.loadZones(orchardB, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardB}/zones`)
        .flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadB;

      // Navigate B -> A
      const loadA2 = service.loadZones(orchardA, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardA}/zones`)
        .flush({
          items: [mockZone],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      await loadA2;

      // Late delete response
      reqDelA.flush(null);
      await deletePromise;

      // Must not change state to SAVE_SUCCESS or trigger reload
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      httpTesting.expectNone(`/api/orchards/${orchardA}/zones`);
    });
  });
});
