import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardZoneService } from './orchard-zone.service';

describe('OrchardZoneService', () => {
  let service: OrchardZoneService;
  let httpTesting: HttpTestingController;
  let authSessionState: WritableSignal<'authenticated' | 'unauthenticated' | 'expired'>;
  let authSessionEpoch: WritableSignal<number>;
  let authCurrentRole: WritableSignal<'OrchardOwner' | 'Worker' | null>;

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
    authSessionState = signal<'authenticated' | 'unauthenticated' | 'expired'>('authenticated');
    authSessionEpoch = signal<number>(1);
    authCurrentRole = signal<'OrchardOwner' | 'Worker' | null>('OrchardOwner');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardZoneService,
        {
          provide: AuthService,
          useValue: {
            sessionState: authSessionState,
            sessionEpoch: authSessionEpoch,
            currentRole: authCurrentRole,
          },
        },
      ],
    });

    service = TestBed.inject(OrchardZoneService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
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
      expect(service.zones()[0].zoneName).toBe('Khu A1');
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

  describe('loadAllZones', () => {
    it('should issue exact GET request to /api/orchards/{orchardId}/zones/all with no query params', async () => {
      const promise = service.loadAllZones(orchardId);

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.keys()).toHaveLength(0);
      req.flush({ items: [mockZone] });

      const result = await promise;
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toEqual(mockZone);

      // Verify no side-effect mutations on paged list or selection signals
      expect(service.zones()).toHaveLength(0);
      expect(service.selectedZone()).toBeNull();
      expect(service.isLoading()).toBe(false);
      expect(service.loadError()).toBeNull();
    });

    it('should preserve full polygon geometry with holes, closure, coordinates precision, and rowVersion without mutation', async () => {
      const detailedCoords: PolygonCoordinates = [
        [
          [106.681234567, 10.771234567],
          [106.691234567, 10.771234567],
          [106.691234567, 10.781234567],
          [106.681234567, 10.781234567],
          [106.681234567, 10.771234567],
        ],
        [
          [106.683, 10.773],
          [106.687, 10.773],
          [106.687, 10.777],
          [106.683, 10.777],
          [106.683, 10.773],
        ],
      ];

      const detailedZone: ZoneDto = {
        id: 'zone-detailed-id',
        orchardId,
        zoneName: 'Detailed Zone with Hole',
        zonePolygon: {
          type: 'Polygon',
          coordinates: detailedCoords,
        },
        rowVersion: 'ROW_VER_HIGH_PRECISION==',
      };

      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush({ items: [detailedZone] });

      const result = await promise;
      expect(result.items).toHaveLength(1);
      expect(result.items[0].zonePolygon?.coordinates).toEqual(detailedCoords);
      expect(result.items[0].rowVersion).toBe('ROW_VER_HIGH_PRECISION==');
      expect(result.items[0].zonePolygon?.coordinates?.[0]?.[0]?.[0]).toBe(106.681234567);
    });

    it('should resolve with empty items array on 200 OK empty response', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush({ items: [] });

      const result = await promise;
      expect(result.items).toEqual([]);
    });

    it('should reject with 409 Zone.MapReadLimitExceeded without pagination fallback or retry', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush(
        { errorCode: 'Zone.MapReadLimitExceeded', title: 'Exceeded 250 zones limit' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(promise).rejects.toMatchObject({
        status: 409,
        error: { errorCode: 'Zone.MapReadLimitExceeded' },
      });

      // Assert no secondary/retry or paginated requests were made
      httpTesting.expectNone((r) => r.url.includes('/zones'));
      expect(service.zones()).toHaveLength(0);
    });

    it('should reject on generic server error without altering service internal signals', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush(
        { title: 'Internal Server Error' },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await expect(promise).rejects.toBeTruthy();
      expect(service.zones()).toHaveLength(0);
      expect(service.loadError()).toBeNull();
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should cancel in-flight request when superseded by another loadAllZones call and drain cancellation promise', async () => {
      const promise1 = service.loadAllZones(orchardId);
      const req1 = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      const nextOrchardId = '33333333-3333-3333-3333-333333333333';
      const promise2 = service.loadAllZones(nextOrchardId);
      const req2 = httpTesting.expectOne(`/api/orchards/${nextOrchardId}/zones/all`);

      // Request 1 was canceled by unsubscription
      expect(req1.cancelled).toBe(true);

      // Cancellation promise is drained
      await expect(promise1).rejects.toThrow('STALE_REQUEST');

      // Request 2 completes successfully
      req2.flush({ items: [mockZone] });
      const result2 = await promise2;
      expect(result2.items).toHaveLength(1);
    });

    it('should cancel in-flight loadAllZones when resetState is invoked and drain cancellation promise', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      service.resetState('another-orchard');
      expect(req.cancelled).toBe(true);

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.zones()).toHaveLength(0);
    });

    it('should reject immediately if auth state is unauthenticated or role is not OrchardOwner', async () => {
      authSessionState.set('unauthenticated');
      await expect(service.loadAllZones(orchardId)).rejects.toThrow('UNAUTHORIZED_ORCHARD_CONTEXT');

      authSessionState.set('authenticated');
      authCurrentRole.set('Worker');
      await expect(service.loadAllZones(orchardId)).rejects.toThrow('UNAUTHORIZED_ORCHARD_CONTEXT');

      httpTesting.expectNone(`/api/orchards/${orchardId}/zones/all`);
    });

    it('should cancel pending request when sessionEpoch changes and drain cancellation promise', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authSessionEpoch.set(2);
      TestBed.flushEffects();

      expect(req.cancelled).toBe(true);
      await expect(promise).rejects.toThrow('STALE_REQUEST');
    });

    it('should not cancel or interfere with concurrent loadZones or loadZoneDetail', async () => {
      const pPaged = service.loadZones(orchardId, 0, 12);
      const pAll = service.loadAllZones(orchardId);
      const pDetail = service.loadZoneDetail(orchardId, zoneId);

      const reqPaged = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardId}/zones` && r.params.get('pageNumber') === '1',
      );
      const reqAll = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      const reqDetail = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);

      expect(reqPaged.cancelled).toBe(false);
      expect(reqAll.cancelled).toBe(false);
      expect(reqDetail.cancelled).toBe(false);

      reqAll.flush({ items: [mockZone] });
      reqPaged.flush(mockPaginatedZones);
      reqDetail.flush(mockZone);

      const resAll = await pAll;
      const resPaged = await pPaged;
      const resDetail = await pDetail;

      expect(resAll.items).toHaveLength(1);
      expect(resPaged.items).toHaveLength(1);
      expect(resDetail.id).toBe(zoneId);
      expect(service.zones()).toHaveLength(1);
      expect(service.selectedZone()).toEqual(mockZone);
    });

    it('should cancel in-flight loadAllZones on ngOnDestroy', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      service.ngOnDestroy();
      expect(req.cancelled).toBe(true);
      await expect(promise).rejects.toThrow('STALE_REQUEST');
    });

    it('should reject immediately if active orchard context is non-null and differs from target orchard', async () => {
      service.resetState(orchardId);
      expect(service.currentOrchardId()).toBe(orchardId);

      const differentOrchardId = '99999999-9999-9999-9999-999999999999';
      await expect(service.loadAllZones(differentOrchardId)).rejects.toThrow(
        'ORCHARD_CONTEXT_MISMATCH',
      );

      httpTesting.expectNone(`/api/orchards/${differentOrchardId}/zones/all`);
    });

    it('should reject with STALE_REQUEST when active orchard changes via loadZoneDetail during pending load (null -> other)', async () => {
      expect(service.currentOrchardId()).toBeNull();

      const promise = service.loadAllZones(orchardId);
      const reqAll = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      const differentOrchardId = '99999999-9999-9999-9999-999999999999';
      const detailPromise = service.loadZoneDetail(differentOrchardId, 'zone-other');
      const reqDetail = httpTesting.expectOne(
        `/api/orchards/${differentOrchardId}/zones/zone-other`,
      );

      expect(service.currentOrchardId()).toBe(differentOrchardId);

      reqAll.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');

      reqDetail.flush({ ...mockZone, id: 'zone-other', orchardId: differentOrchardId });
      await detailPromise;
    });

    it('should reject with STALE_REQUEST when active orchard changes during pending load (A -> B)', async () => {
      service.resetState(orchardId);
      expect(service.currentOrchardId()).toBe(orchardId);

      const promise = service.loadAllZones(orchardId);
      const reqAll = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      const differentOrchardId = '99999999-9999-9999-9999-999999999999';
      const detailPromise = service.loadZoneDetail(differentOrchardId, 'zone-other');
      const reqDetail = httpTesting.expectOne(
        `/api/orchards/${differentOrchardId}/zones/zone-other`,
      );

      expect(service.currentOrchardId()).toBe(differentOrchardId);

      reqAll.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');

      reqDetail.flush({ ...mockZone, id: 'zone-other', orchardId: differentOrchardId });
      await detailPromise;
    });

    it('should reject with STALE_REQUEST when sessionEpoch changes before effects run (HTTP success)', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authSessionEpoch.set(99);

      req.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.zones()).toHaveLength(0);
    });

    it('should reject with STALE_REQUEST when sessionEpoch changes before effects run (HTTP 409 error)', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authSessionEpoch.set(99);

      req.flush(
        { errorCode: 'Zone.MapReadLimitExceeded', title: 'Limit exceeded' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(promise).rejects.toThrow('STALE_REQUEST');
    });

    it('should reject with STALE_REQUEST when session state logs out before effects run', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authSessionState.set('unauthenticated');

      req.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.zones()).toHaveLength(0);
    });

    it('should reject with STALE_REQUEST when user role changes before effects run', async () => {
      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authCurrentRole.set('Worker');

      req.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.zones()).toHaveLength(0);
    });

    it('should preserve original response order for multiple zones without client-side reordering', async () => {
      const zoneAlpha: ZoneDto = { ...mockZone, id: 'zone-alpha', zoneName: 'Zone Alpha' };
      const zoneBeta: ZoneDto = { ...mockZone, id: 'zone-beta', zoneName: 'Zone Beta' };
      const zoneGamma: ZoneDto = { ...mockZone, id: 'zone-gamma', zoneName: 'Zone Gamma' };

      const wireItems = [zoneBeta, zoneGamma, zoneAlpha];

      const promise = service.loadAllZones(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush({ items: wireItems });

      const result = await promise;
      expect(result.items).toHaveLength(3);
      expect(result.items[0].id).toBe('zone-beta');
      expect(result.items[1].id).toBe('zone-gamma');
      expect(result.items[2].id).toBe('zone-alpha');
    });
  });

  describe('loadZoneDetail', () => {
    it('should fetch single zone detail and update selectedZone signal', async () => {
      const detailPromise = service.loadZoneDetail(orchardId, zoneId);

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      expect(req.request.method).toBe('GET');
      req.flush(mockZone);

      const result = await detailPromise;
      expect(result).toEqual(mockZone);
      expect(service.selectedZone()).toEqual(mockZone);
    });

    describe.each([
      { mode: 'default selection', applySelection: undefined },
      { mode: 'observation only', applySelection: false },
    ])('$mode', ({ applySelection }) => {
      it.each([
        { mismatch: 'zone ID', response: { ...mockZone, id: 'other-zone' } },
        { mismatch: 'orchard ID', response: { ...mockZone, orchardId: 'other-orchard' } },
        { mismatch: 'empty body', response: null },
      ])(
        'rejects a detail response with $mismatch and keeps the selection',
        async ({ response }) => {
          const previous: ZoneDto = { ...mockZone, id: 'previous-zone' };
          const previousRead = service.loadZoneDetail(orchardId, 'previous-zone');
          httpTesting
            .expectOne({ method: 'GET', url: `/api/orchards/${orchardId}/zones/previous-zone` })
            .flush(previous);
          await previousRead;

          const detail = service.loadZoneDetail(orchardId, zoneId, applySelection);
          httpTesting
            .expectOne({ method: 'GET', url: `/api/orchards/${orchardId}/zones/${zoneId}` })
            .flush(response);

          await expect(detail).rejects.toThrow('MALFORMED_ZONE_DETAIL_RESPONSE');
          expect(service.selectedZone()).toEqual(previous);
          expect(service.loadError()).toBe('Failed to load zone detail');
          expect(service.loadError()).not.toContain('MALFORMED_ZONE_DETAIL_RESPONSE');
        },
      );
    });

    it('returns matching detail without changing selection in observation mode', async () => {
      const previous: ZoneDto = { ...mockZone, id: 'previous-zone' };
      const previousRead = service.loadZoneDetail(orchardId, 'previous-zone');
      httpTesting
        .expectOne({ method: 'GET', url: `/api/orchards/${orchardId}/zones/previous-zone` })
        .flush(previous);
      await previousRead;

      const observation = service.loadZoneDetail(orchardId, zoneId, false);
      httpTesting
        .expectOne({ method: 'GET', url: `/api/orchards/${orchardId}/zones/${zoneId}` })
        .flush(mockZone);

      await expect(observation).resolves.toEqual(mockZone);
      expect(service.selectedZone()).toEqual(previous);
    });
  });

  describe('createZone', () => {
    it('should POST CreateZoneRequest with zoneCode key completely omitted and reload list on page 0', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneName: 'Khu B2',
        coordinates: mockCoords,
      });

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        zoneName: 'Khu B2',
        zonePolygon: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
      });
      expect(Object.prototype.hasOwnProperty.call(req.request.body, 'zoneCode')).toBe(false);
      expect('zoneCode' in req.request.body).toBe(false);

      const createdZone: ZoneDto = {
        id: 'new-zone-id',
        orchardId,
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
      expect(result.id).toBe(createdZone.id);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should retain mutation success when background list reload fails after HTTP 201', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneName: 'Khu B3',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      const createdZone: ZoneDto = {
        id: 'zone-b3-id',
        orchardId,
        zoneName: 'Khu B3',
        zonePolygon: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER_B3=',
      };
      req.flush(createdZone);
      await Promise.resolve();

      // Background list reload fails with 500
      const listReq = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${orchardId}/zones` && r.params.get('pageNumber') === '1',
      );
      listReq.flush(
        { title: 'Server error' },
        { status: 500, statusText: 'Internal Server Error' },
      );

      const result = await createPromise;
      expect(result).toEqual(createdZone);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      // Verify no replay was dispatched
      httpTesting.expectNone(`/api/orchards/${orchardId}/zones`);
    });

    it('does not map a geometry conflict on CREATE to the name field or retry', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneName: 'Conflicting zone',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      req.flush(
        {
          errorCode: 'Zone.OverlapsWithExistingZone',
          title: 'Zone geometry overlaps with another zone',
          traceId: 'TRACE-GEOMETRY-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe('Zone.OverlapsWithExistingZone');
      expect(service.fieldErrors()).toEqual({});
      expect(service.traceId()).toBe('TRACE-GEOMETRY-409');
      // Assert no automatic retry is attempted
      httpTesting.expectNone(`/api/orchards/${orchardId}/zones`);
    });

    it('should transition to BUSINESS_ERROR_409 on duplicate zone name error', async () => {
      const createPromise = service.createZone(orchardId, {
        zoneName: 'Duplicate',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      req.flush(
        { errorCode: 'Zone.NameAlreadyExists', title: 'Duplicate Name' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe('This name is already in use.');
      expect(service.fieldErrors()).toEqual({ zoneName: ['This name is already in use.'] });
    });
  });

  describe('updateZone', () => {
    it('should PUT UpdateZoneRequest with name, geometry and the authoritative version', async () => {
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

  describe('ZoneMutationOptions & reconcileUnknownAll', () => {
    it('createZone should suppress paged list reload when refreshPolicy is none', async () => {
      const createPromise = service.createZone(
        orchardId,
        {
          zoneName: 'Khu Workspace',
          coordinates: mockCoords,
        },
        { refreshPolicy: 'none' },
      );

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones`);
      expect(req.request.method).toBe('POST');

      const createdZone: ZoneDto = {
        id: 'zone-ws-id',
        orchardId,
        zoneName: 'Khu Workspace',
        zonePolygon: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER_WS=',
      };
      req.flush(createdZone);

      const result = await createPromise;
      expect(result).toEqual(createdZone);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      // Assert no paged list reload request was issued
      httpTesting.expectNone((r) => r.url === `/api/orchards/${orchardId}/zones`);
    });

    it('updateZone should suppress paged list reload when refreshPolicy is none', async () => {
      const updatePromise = service.updateZone(
        orchardId,
        zoneId,
        {
          zoneName: 'Khu Updated Workspace',
          coordinates: mockCoords,
          rowVersion: 'ZONE_VER_1=',
        },
        { refreshPolicy: 'none' },
      );

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
      expect(req.request.method).toBe('PUT');

      const updatedZone: ZoneDto = {
        ...mockZone,
        zoneName: 'Khu Updated Workspace',
        rowVersion: 'ZONE_VER_2=',
      };
      req.flush(updatedZone);

      const result = await updatePromise;
      expect(result.zoneName).toBe('Khu Updated Workspace');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      // Assert no paged list reload request was issued
      httpTesting.expectNone((r) => r.url === `/api/orchards/${orchardId}/zones`);
    });

    it('deleteZone should suppress paged list reload when refreshPolicy is none', async () => {
      const deletePromise = service.deleteZone(orchardId, zoneId, 'ZONE_VER_1=', {
        refreshPolicy: 'none',
      });

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.params.get('rowVersion') === 'ZONE_VER_1=',
      );
      expect(delReq.request.method).toBe('DELETE');
      delReq.flush(null);

      await deletePromise;
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      // Assert no paged list reload request was issued
      httpTesting.expectNone((r) => r.url === `/api/orchards/${orchardId}/zones`);
    });

    it('reconcileUnknownAll should throw when not in UNKNOWN_OUTCOME_LOCKED state', async () => {
      service.setSaveState('IDLE_PRISTINE');
      await expect(service.reconcileUnknownAll(orchardId)).rejects.toThrow(
        'Zone mutation operation is not locked in unknown outcome.',
      );
      httpTesting.expectNone(`/api/orchards/${orchardId}/zones/all`);
    });

    it('reconcileUnknownAll should reject before HTTP and keep state locked when orchardId does not match current orchard', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const foreignOrchardId = '99999999-9999-9999-9999-999999999999';
      await expect(service.reconcileUnknownAll(foreignOrchardId)).rejects.toThrow(
        'Zone reconcile rejected: invalid owner or session context.',
      );
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(service.currentOrchardId()).toBe(orchardId);
      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('reconcileUnknownAll should reject before HTTP and keep state locked when activeEpoch does not match authSessionEpoch', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      authSessionEpoch.set(99);

      await expect(service.reconcileUnknownAll(orchardId)).rejects.toThrow(
        'Zone reconcile rejected: invalid owner or session context.',
      );
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('reconcileUnknownAll should reject before HTTP and keep state locked when sessionState is not authenticated', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      authSessionState.set('unauthenticated');

      await expect(service.reconcileUnknownAll(orchardId)).rejects.toThrow(
        'Zone reconcile rejected: invalid owner or session context.',
      );
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('reconcileUnknownAll should reject before HTTP and keep state locked when currentRole is not OrchardOwner', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      authCurrentRole.set('Worker');

      await expect(service.reconcileUnknownAll(orchardId)).rejects.toThrow(
        'Zone reconcile rejected: invalid owner or session context.',
      );
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('reconcileUnknownAll should fetch all zones (1 complete GET all, 0 paged) and unlock to IDLE_PRISTINE on success', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const promise = service.reconcileUnknownAll(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      expect(req.request.method).toBe('GET');

      req.flush({ items: [mockZone] });

      const res = await promise;
      expect(res.items).toHaveLength(1);
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.saveError()).toBeNull();
      expect(service.traceId()).toBeNull();
      httpTesting.expectNone((r) => r.url === `/api/orchards/${orchardId}/zones`);
    });

    it('reconcileUnknownAll should keep state locked and rethrow when GET all zones fails', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const promise = service.reconcileUnknownAll(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
      req.flush(
        { title: 'Server Error', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await expect(promise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('reconcileUnknownAll should reject with STALE_REQUEST if session epoch changes during request', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const promise = service.reconcileUnknownAll(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      authSessionEpoch.set(99);
      req.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('reconcileUnknownAll should reject with STALE_REQUEST and not unlock state if context changes during request', async () => {
      const loadPromise = service.loadZones(orchardId, 0, 12);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${orchardId}/zones`)
        .flush(mockPaginatedZones);
      await loadPromise;

      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const promise = service.reconcileUnknownAll(orchardId);
      const req = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);

      service.resetState('other-orchard-id');
      req.flush({ items: [mockZone] });

      await expect(promise).rejects.toThrow('STALE_REQUEST');
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.currentOrchardId()).toBe('other-orchard-id');
    });
  });
});
