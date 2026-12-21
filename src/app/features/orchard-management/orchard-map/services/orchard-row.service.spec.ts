import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { PaginatedListOfPlantingRowResponse as PaginatedListOfPlantingRowDto } from '@api/models/paginated-list-of-planting-row-response';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { UpdatePlantingRowResponse as UpdatePlantingRowResponseDto } from '@api/models/update-planting-row-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { LineStringCoordinates } from '../models/orchard-geo.model';
import { OrchardRowService } from './orchard-row.service';

describe('OrchardRowService', () => {
  let service: OrchardRowService;
  let httpTesting: HttpTestingController;

  const mockOrchardId = '11111111-1111-1111-1111-111111111111';
  const mockZoneId = '22222222-2222-2222-2222-222222222222';
  const mockRowId = '33333333-3333-3333-3333-333333333333';

  const mockLineCoords: LineStringCoordinates = [
    [106.68, 10.77],
    [106.69, 10.78],
  ];

  const mockRow: PlantingRowDto = {
    id: mockRowId,
    zoneId: mockZoneId,
    rowName: 'Hàng 01',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: mockLineCoords,
    },
    rowVersion: 'ROW_VER_1=',
  };

  const mockPaginatedRows: PaginatedListOfPlantingRowDto = {
    items: [mockRow],
    metadata: {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };

  const mockZone1: ZoneDto = {
    id: mockZoneId,
    orchardId: mockOrchardId,
    zoneName: 'Khu A',
  };

  const mockZone2: ZoneDto = {
    id: 'zone-9999-9999',
    orchardId: mockOrchardId,
    zoneName: 'Khu B',
  };

  const mockPaginatedZonesPage1: PaginatedListOfZoneDto = {
    items: [mockZone1],
    metadata: {
      pageNumber: 1,
      pageSize: 50,
      totalCount: 2,
      totalPages: 2,
      hasPreviousPage: false,
      hasNextPage: true,
    },
  };

  const mockPaginatedZonesPage2: PaginatedListOfZoneDto = {
    items: [mockZone2],
    metadata: {
      pageNumber: 2,
      pageSize: 50,
      totalCount: 2,
      totalPages: 2,
      hasPreviousPage: true,
      hasNextPage: false,
    },
  };

  let sessionStateSig = signal('authenticated');
  let sessionEpochSig = signal(1);
  let currentRoleSig = signal('OrchardOwner');

  beforeEach(() => {
    sessionStateSig = signal('authenticated');
    sessionEpochSig = signal(1);
    currentRoleSig = signal('OrchardOwner');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardRowService,
        {
          provide: AuthService,
          useValue: {
            sessionState: sessionStateSig,
            sessionEpoch: sessionEpochSig,
            currentRole: currentRoleSig,
          },
        },
      ],
    });

    service = TestBed.inject(OrchardRowService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  describe('ZoneOptionLoader (Independent Paging)', () => {
    it('should load initial zone options with pageSize 50 and update state signals', async () => {
      const loadPromise = service.loadInitialZoneOptions(mockOrchardId);

      expect(service.zoneOptionsLoading()).toBe(true);
      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones` &&
          r.params.get('pageNumber') === '1' &&
          r.params.get('pageSize') === '50',
      );
      expect(req.request.method).toBe('GET');
      req.flush(mockPaginatedZonesPage1);

      await loadPromise;
      expect(service.zoneOptionsLoading()).toBe(false);
      expect(service.zoneOptions()).toHaveLength(1);
      expect(service.zoneOptions()[0].id).toBe(mockZoneId);
      expect(service.zoneOptionsPage()).toBe(1);
      expect(service.zoneOptionsTotalPages()).toBe(2);
    });

    it('should load more zone options and preserve selected zone selection across pages', async () => {
      // 1. Initial load
      const p1 = service.loadInitialZoneOptions(mockOrchardId);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${mockOrchardId}/zones`)
        .flush(mockPaginatedZonesPage1);
      await p1;

      // Select zone from page 1 (pure state update; OrchardRowsComponent is the single owner for loadRows)
      service.setSelectedZoneId(mockZoneId);
      httpTesting.expectNone(
        (r) => r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows`,
      );
      expect(service.selectedZoneId()).toBe(mockZoneId);

      // 2. Load next page
      const p2 = service.loadMoreZoneOptions(mockOrchardId);
      expect(service.zoneOptionsLoading()).toBe(true);
      const req2 = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones` &&
          r.params.get('pageNumber') === '2' &&
          r.params.get('pageSize') === '50',
      );
      req2.flush(mockPaginatedZonesPage2);
      await p2;

      expect(service.zoneOptions()).toHaveLength(2);
      expect(service.zoneOptionsPage()).toBe(2);
      // Preserved selection
      expect(service.selectedZoneId()).toBe(mockZoneId);
    });
  });

  describe('loadRows', () => {
    it('should convert 0-based pageIndex to 1-based pageNumber and update signals', async () => {
      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);

      expect(service.isLoading()).toBe(true);
      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows` &&
          r.params.get('pageNumber') === '1' &&
          r.params.get('pageSize') === '20',
      );
      expect(req.request.method).toBe('GET');
      req.flush(mockPaginatedRows);

      const result = await loadPromise;
      expect(service.isLoading()).toBe(false);
      expect(service.rows()).toHaveLength(1);
      expect(service.rows()[0].rowName).toBe(mockRow.rowName);
      expect(service.totalCount()).toBe(1);
      expect(service.pageIndex()).toBe(0);
      expect(result.items).toHaveLength(1);
    });

    it('should discard stale responses if zoneId or session changes while in flight', async () => {
      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      const req = httpTesting.expectOne((r) => r.url.includes('/rows'));

      // Change session before response flushes: active subscription is cancelled immediately
      sessionEpochSig.set(2);
      TestBed.flushEffects();

      expect(req.cancelled).toBe(true);
      await expect(loadPromise).rejects.toThrow('STALE_REQUEST');
      expect(service.rows()).toHaveLength(0);
    });

    it('should abort in-flight loadRows HTTP subscription when switching or clearing zone', async () => {
      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      const req = httpTesting.expectOne((r) => r.url.includes(`/zones/${mockZoneId}/rows`));
      expect(req.cancelled).toBe(false);

      service.setSelectedZoneId(null);
      expect(req.cancelled).toBe(true);
      await expect(loadPromise).rejects.toThrow('STALE_REQUEST');
      expect(service.isLoading()).toBe(false);
    });

    it('should reset stale epoch data before executing a new method call even before effects flush', async () => {
      const p1 = service.loadInitialZoneOptions(mockOrchardId);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${mockOrchardId}/zones`)
        .flush(mockPaginatedZonesPage1);
      await p1;
      expect(service.zoneOptions()).toHaveLength(1);

      // Advance sessionEpoch without flushing Angular effects
      sessionEpochSig.set(2);
      expect(service.zoneOptions()).toHaveLength(0);

      // Calling loadRows in epoch 2 resets stale underlying signals from epoch 1
      const p2 = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      httpTesting.expectOne((r) => r.url.includes('/rows')).flush(mockPaginatedRows);
      await p2;

      expect(service.zoneOptions()).toHaveLength(0);
      expect(service.rows()).toHaveLength(1);
    });

    it('should reject loadRows when an item in the list has malformed geometry or duplicate vertices', async () => {
      const badList = {
        ...mockPaginatedRows,
        items: [
          {
            ...mockRow,
            rowLineGeometry: {
              type: 'LineString',
              coordinates: [
                [106.68, 10.77],
                [106.68, 10.77],
              ],
            },
          },
        ],
      };

      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      httpTesting.expectOne((r) => r.url.includes('/rows')).flush(badList);

      await expect(loadPromise).rejects.toThrow('MALFORMED_ROW_LIST_RESPONSE');
      expect(service.loadError()).toContain('Contract violation');
    });

    it('should reject loadRows when pagination metadata is incomplete or invalid', async () => {
      const badMetadataList = {
        items: [mockRow],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          // Missing hasPreviousPage / hasNextPage booleans
        },
      };

      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      httpTesting.expectOne((r) => r.url.includes('/rows')).flush(badMetadataList);

      await expect(loadPromise).rejects.toThrow('MALFORMED_ROW_LIST_RESPONSE');
      expect(service.loadError()).toContain('Contract violation');
    });

    it('should expose a safe translation key and retain the trace ID when loadRows rejects', async () => {
      const loadPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      httpTesting
        .expectOne((r) => r.url.includes('/rows'))
        .flush(
          {
            errorCode: 'PlantingRow.NotFound',
            detail: 'Failed to load rows.',
            traceId: 'trace-load-rows-500',
          },
          { status: 500, statusText: 'Internal Server Error' },
        );

      await expect(loadPromise).rejects.toThrow();
      expect(service.loadError()).toBe('Planting row was not found.');
      expect(service.loadError()).not.toMatch(/PlantingRow\.NotFound|trace-load-rows-500/);
      expect(service.loadError()).not.toContain('Failed to load rows.');
      expect(service.loadErrorTraceId()).toBe('trace-load-rows-500');
    });
  });

  describe('loadRowDetail', () => {
    it('should load and validate row detail DTO', async () => {
      const detailPromise = service.loadRowDetail(mockOrchardId, mockZoneId, mockRowId);

      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      expect(req.request.method).toBe('GET');
      req.flush(mockRow);

      const result = await detailPromise;
      expect(result.id).toBe(mockRowId);
      expect(service.selectedRow()).toEqual(mockRow);
      expect(service.selectedRowId()).toBe(mockRowId);
    });

    it('should not mutate selectedRow when applySelection is false', async () => {
      service.setSelectedRow(null);
      const detailPromise = service.loadRowDetail(mockOrchardId, mockZoneId, mockRowId, {
        applySelection: false,
      });

      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      req.flush(mockRow);

      const result = await detailPromise;
      expect(result.id).toBe(mockRowId);
      expect(service.selectedRow()).toBeNull();
      expect(service.selectedRowId()).toBeNull();
    });

    it('should cancel in-flight loadRowDetail and not overwrite selection when setSelectedRow(null) is called', async () => {
      const detailPromise = service.loadRowDetail(mockOrchardId, mockZoneId, mockRowId);
      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );

      // User switches to Create mode (clears selectedRow) before GET resolves
      service.setSelectedRow(null);
      req.flush(mockRow);

      await expect(detailPromise).rejects.toThrow('STALE_REQUEST');
      expect(service.selectedRow()).toBeNull();
      expect(service.selectedRowId()).toBeNull();
    });

    it('should reject malformed detail response when geometry is missing or has < 2 points', async () => {
      const malformedRow: PlantingRowDto = {
        ...mockRow,
        rowLineGeometry: {
          type: 'LineString',
          coordinates: [[106.68, 10.77]], // Only 1 point
        },
      };

      const detailPromise = service.loadRowDetail(mockOrchardId, mockZoneId, mockRowId);
      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      req.flush(malformedRow);

      await expect(detailPromise).rejects.toThrow('MALFORMED_ROW_DETAIL_RESPONSE');
      expect(service.loadError()).toContain('Contract violation');
    });

    it('should accept loadRows and loadRowDetail under B6 name-only contract without rowCode', async () => {
      const rowWithoutCode: PlantingRowDto = {
        id: mockRowId,
        zoneId: mockZoneId,
        rowName: 'Hàng cam 01',
        rowLineGeometry: {
          type: 'LineString',
          coordinates: mockLineCoords,
        },
        rowVersion: 'ROW_VER_NO_CODE=',
      };

      const rowsPromise = service.loadRows(mockOrchardId, mockZoneId, 0, 20);
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows`)
        .flush({
          items: [rowWithoutCode],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

      const listResult = await rowsPromise;
      expect(listResult.items).toHaveLength(1);
      expect(service.rows()).toHaveLength(1);
      expect(service.rows()[0].rowName).toBe('Hàng cam 01');
      expect('rowCode' in service.rows()[0]).toBe(false);

      const detailPromise = service.loadRowDetail(mockOrchardId, mockZoneId, mockRowId);
      httpTesting
        .expectOne(`/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`)
        .flush(rowWithoutCode);

      const detailResult = await detailPromise;
      expect(detailResult.id).toBe(mockRowId);
      const selected = service.selectedRow();
      expect(selected?.rowName).toBe('Hàng cam 01');
      expect(selected ? 'rowCode' in selected : true).toBe(false);
    });
  });

  describe('createRow', () => {
    it('should create planting row, update state to SAVE_SUCCESS, and reload list', async () => {
      const draft = {
        rowName: 'Hàng 02',
        coordinates: mockLineCoords,
      };

      const createdDto: PlantingRowDto = {
        id: 'new-row-id',
        zoneId: mockZoneId,
        rowName: 'Hàng 02',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'NEW_VER=',
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft);
      expect(service.saveState()).toBe('SAVING_LOCKED');

      const req = httpTesting.expectOne(`/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        rowName: 'Hàng 02',
        rowLineGeometry: {
          type: 'LineString',
          coordinates: mockLineCoords,
        },
      });
      req.flush(createdDto);
      await Promise.resolve();

      // Auto-reload list on page 0
      const reloadReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows` &&
          r.params.get('pageNumber') === '1',
      );
      reloadReq.flush({
        items: [createdDto],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      const res = await createPromise;
      expect(res.id).toBe('new-row-id');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      expect(service.rows()).toHaveLength(1);
    });

    it('should bypass list reload when refreshPolicy is none', async () => {
      const draft = {
        rowName: 'Hàng 02',
        coordinates: mockLineCoords,
      };

      const createdDto: PlantingRowDto = {
        id: 'new-row-id',
        zoneId: mockZoneId,
        rowName: 'Hàng 02',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'NEW_VER=',
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft, undefined, {
        refreshPolicy: 'none',
      });
      expect(service.saveState()).toBe('SAVING_LOCKED');

      const req = httpTesting.expectOne(`/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows`);
      expect(req.request.method).toBe('POST');
      req.flush(createdDto);

      // Verify no subsequent GET is triggered
      httpTesting.expectNone(`/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows`);

      const res = await createPromise;
      expect(res.id).toBe('new-row-id');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });
  });

  describe('updateRow and FarPositions Runtime Guards', () => {
    it('should successfully update row with FarPositions and format warning state', async () => {
      const updateDraft = {
        rowName: 'Hàng 01 Sửa',
        coordinates: mockLineCoords,
        rowVersion: 'ROW_VER_1=',
      };

      const responseDto: UpdatePlantingRowResponseDto = {
        id: mockRowId,
        zoneId: mockZoneId,
        rowName: 'Hàng 01 Sửa',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'ROW_VER_2=',
        hasFarPositions: true,
        farPositions: [
          {
            positionId: 'pos-1',
            positionCode: 10,
            distanceMeters: 2.0, // Retains 2.0000 m without client discard
            coordinates: { type: 'Point', coordinates: [106.685, 10.775] },
          },
        ],
      };

      const updatePromise = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      expect(req.request.method).toBe('PUT');
      req.flush(responseDto);
      await Promise.resolve();

      // Auto-reload list
      const reloadReq = httpTesting.expectOne((r) => r.url.includes('/rows'));
      reloadReq.flush(mockPaginatedRows);

      const res = await updatePromise;
      expect(res.hasFarPositions).toBe(true);
      expect(service.hasFarPositions()).toBe(true);
      expect(service.farPositions()).toHaveLength(1);
      expect(service.farPositions()[0].distanceMeters).toBe(2.0);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should bypass list reload when refreshPolicy is none on updateRow', async () => {
      const updateDraft = {
        rowName: 'Hàng 01 Sửa',
        coordinates: mockLineCoords,
        rowVersion: 'ROW_VER_1=',
      };

      const responseDto: UpdatePlantingRowResponseDto = {
        id: mockRowId,
        zoneId: mockZoneId,
        rowName: 'Hàng 01 Sửa',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'ROW_VER_2=',
        hasFarPositions: false,
      };

      const updatePromise = service.updateRow(
        mockOrchardId,
        mockZoneId,
        mockRowId,
        updateDraft,
        undefined,
        { refreshPolicy: 'none' },
      );
      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      expect(req.request.method).toBe('PUT');
      req.flush(responseDto);

      // Verify no reload request
      httpTesting.expectNone((r) => r.url.includes('/rows') && r.method === 'GET');

      const res = await updatePromise;
      expect(res.rowVersion).toBe('ROW_VER_2=');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should trigger contract error when hasFarPositions is true but farPositions array is empty', async () => {
      const updateDraft = {
        rowName: 'Hàng 01',
        coordinates: mockLineCoords,
        rowVersion: 'ROW_VER_1=',
      };

      const malformedDto: UpdatePlantingRowResponseDto = {
        id: mockRowId,
        zoneId: mockZoneId,
        rowName: 'Hàng 01',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'ROW_VER_2=',
        hasFarPositions: true,
        farPositions: [], // Malformed: flag true but array empty!
      };

      const updatePromise = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      const req = httpTesting.expectOne(
        `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}`,
      );
      req.flush(malformedDto);

      await expect(updatePromise).rejects.toThrow();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(service.saveError()).toContain('Contract violation');
      expect(service.hasFarPositions()).toBe(false);
      expect(service.farPositions()).toHaveLength(0);
    });

    it('should clear FarPositions on dismiss, page change, or zone change', async () => {
      const updateDraft = {
        rowName: 'Hàng 01',
        coordinates: mockLineCoords,
        rowVersion: 'ROW_VER_1=',
      };

      const responseDto: UpdatePlantingRowResponseDto = {
        id: mockRowId,
        zoneId: mockZoneId,
        rowName: 'Hàng 01',
        rowLineGeometry: { type: 'LineString', coordinates: mockLineCoords },
        rowVersion: 'ROW_VER_2=',
        hasFarPositions: true,
        farPositions: [
          {
            positionId: 'pos-1',
            positionCode: 1,
            distanceMeters: 2.5,
            coordinates: { type: 'Point', coordinates: [106.685, 10.775] },
          },
        ],
      };

      const updatePromise = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      httpTesting.expectOne((r) => r.method === 'PUT').flush(responseDto);
      await Promise.resolve();
      httpTesting.expectOne((r) => r.method === 'GET').flush(mockPaginatedRows);
      await updatePromise;

      expect(service.hasFarPositions()).toBe(true);

      // 1. Dismiss explicitly
      service.dismissFarPositions();
      expect(service.hasFarPositions()).toBe(false);
      expect(service.farPositions()).toHaveLength(0);

      // Re-populate FarPositions
      const updatePromise2 = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      httpTesting.expectOne((r) => r.method === 'PUT').flush(responseDto);
      await Promise.resolve();
      httpTesting.expectOne((r) => r.method === 'GET').flush(mockPaginatedRows);
      await updatePromise2;
      expect(service.hasFarPositions()).toBe(true);

      // 2. Clear on page change
      const pagePromise = service.loadRows(mockOrchardId, mockZoneId, 1, 20);
      expect(service.hasFarPositions()).toBe(false);
      expect(service.farPositions()).toHaveLength(0);
      httpTesting.expectOne((r) => r.method === 'GET').flush(mockPaginatedRows);
      await pagePromise;
    });
  });

  describe('deleteRow and Pagination Reconciliation', () => {
    it('should delete row and decrement pageIndex when deleting the only row on last page', async () => {
      // Simulate state on page 1 (0-based) where only 1 item exists
      const p1 = service.loadRows(mockOrchardId, mockZoneId, 1, 20);
      httpTesting.expectOne((r) => r.params.get('pageNumber') === '2').flush(mockPaginatedRows);
      await p1;

      expect(service.pageIndex()).toBe(1);
      expect(service.rows()).toHaveLength(1);

      const deletePromise = service.deleteRow(mockOrchardId, mockZoneId, mockRowId, 'ROW_VER_1=');
      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}` &&
          r.params.get('rowVersion') === 'ROW_VER_1=',
      );
      expect(req.request.method).toBe('DELETE');
      req.flush(null);
      await Promise.resolve();

      // Reconciled page reload: should decrement targetPageIndex from 1 to 0 (pageNumber 1)
      const reloadReq = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows` &&
          r.params.get('pageNumber') === '1',
      );
      reloadReq.flush({
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await deletePromise;
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      expect(service.pageIndex()).toBe(0);
    });

    it('should bypass list reload when refreshPolicy is none on deleteRow', async () => {
      const deletePromise = service.deleteRow(
        mockOrchardId,
        mockZoneId,
        mockRowId,
        'ROW_VER_1=',
        undefined,
        { refreshPolicy: 'none' },
      );
      const req = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/${mockRowId}` &&
          r.params.get('rowVersion') === 'ROW_VER_1=',
      );
      expect(req.request.method).toBe('DELETE');
      req.flush(null);

      // Verify no reload request
      httpTesting.expectNone((r) => r.url.includes('/rows') && r.method === 'GET');

      await deletePromise;
      expect(service.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should reject deleteRow without firing HTTP DELETE when sessionEpoch has advanced', async () => {
      const capturedEpoch = sessionEpochSig();
      sessionEpochSig.set(2);

      await expect(
        service.deleteRow(mockOrchardId, mockZoneId, mockRowId, 'ROW_VER_1=', capturedEpoch),
      ).rejects.toThrow('STALE_REQUEST');
      httpTesting.expectNone((r) => r.method === 'DELETE');
    });
  });

  describe('Error Mapping & Concurrency Handling', () => {
    it('should map 409 Common.ConcurrencyConflict to CONFLICT_409 and block resubmitting stale rowVersion until reconcileUnknown runs', async () => {
      const updateDraft = {
        rowName: 'Hàng 01',
        coordinates: mockLineCoords,
        rowVersion: 'OLD_VER=',
      };

      const updatePromise = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      const req = httpTesting.expectOne((r) => r.method === 'PUT');
      req.flush(
        {
          errorCode: 'Common.ConcurrencyConflict',
          detail: 'Row has been modified by another session.',
          traceId: 'trace-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(updatePromise).rejects.toThrow();
      expect(service.saveState()).toBe('CONFLICT_409');
      expect(service.traceId()).toBe('trace-409');

      // Resubmitting while in CONFLICT_409 must be blocked without issuing another PUT
      await expect(
        service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft),
      ).rejects.toThrow('Planting row mutation operation is currently locked.');
      httpTesting.expectNone((r) => r.method === 'PUT');

      // Reconcile resets CONFLICT_409 state
      const recPromise = service.reconcileUnknown(mockOrchardId, mockZoneId);
      httpTesting.expectOne((r) => r.method === 'GET').flush(mockPaginatedRows);
      await recPromise;
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should map 409 business error codes (e.g. PlantingRow.NameAlreadyExists) to BUSINESS_ERROR_409', async () => {
      const draft = {
        rowName: 'Tên',
        coordinates: mockLineCoords,
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft);
      const req = httpTesting.expectOne((r) => r.method === 'POST');
      req.flush(
        {
          errorCode: 'PlantingRow.NameAlreadyExists',
          detail: 'Row name already exists in this zone.',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toThrow();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe('This name is already in use.');
      expect(service.fieldErrors()).toEqual({ rowName: ['This name is already in use.'] });
    });

    it('should map 400 validation errors to EDITING_DIRTY with fieldErrors', async () => {
      const draft = {
        rowName: 'Tên',
        coordinates: mockLineCoords,
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft);
      const req = httpTesting.expectOne((r) => r.method === 'POST');
      req.flush(
        {
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            {
              field: 'rowName',
              code: 'PlantingRow.RowName.Required',
              message: 'Row name is required.',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(createPromise).rejects.toThrow();
      expect(service.saveState()).toBe('EDITING_DIRTY');
      expect(service.fieldErrors()['rowName']).toContain('Row name is required.');
    });

    it('should map status 0 or 500 to UNKNOWN_OUTCOME_LOCKED', async () => {
      const draft = {
        rowName: 'Tên',
        coordinates: mockLineCoords,
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft);
      const req = httpTesting.expectOne((r) => r.method === 'POST');
      req.flush(
        { detail: 'Internal server error', traceId: 'trace-500' },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await expect(createPromise).rejects.toThrow();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(service.traceId()).toBe('trace-500');
    });

    it('should map 500 PlantingRow.DistanceCalculationFailed to EDITING_DIRTY while other 500 errorCodes enter UNKNOWN_OUTCOME_LOCKED', async () => {
      const updateDraft = {
        rowName: 'Hàng 01',
        coordinates: mockLineCoords,
        rowVersion: 'VER_1=',
      };

      const updatePromise = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      const req = httpTesting.expectOne((r) => r.method === 'PUT');
      req.flush(
        {
          errorCode: 'PlantingRow.DistanceCalculationFailed',
          detail: 'Distance calculation failed due to rollback.',
          traceId: 'trace-dist-500',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await expect(updatePromise).rejects.toThrow();
      expect(service.saveState()).toBe('EDITING_DIRTY');
      expect(service.saveError()).toBe('PlantingRow.DistanceCalculationFailed');
      expect(service.traceId()).toBe('trace-dist-500');

      const updatePromise2 = service.updateRow(mockOrchardId, mockZoneId, mockRowId, updateDraft);
      const req2 = httpTesting.expectOne((r) => r.method === 'PUT');
      req2.flush(
        {
          errorCode: 'Common.UnexpectedError',
          detail: 'Unhandled failure',
          traceId: 'trace-unhandled-500',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await expect(updatePromise2).rejects.toThrow();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(service.traceId()).toBe('trace-unhandled-500');
    });

    it('should reject createRow when response payload is null or malformed', async () => {
      const draft = {
        rowName: 'Hàng 02',
        coordinates: mockLineCoords,
      };

      const createPromise = service.createRow(mockOrchardId, mockZoneId, draft);
      const req = httpTesting.expectOne((r) => r.method === 'POST');
      req.flush(null);

      await expect(createPromise).rejects.toThrow('MALFORMED_ROW_CREATE_RESPONSE');
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('supports previewAutoGenerateLayout, autoGenerateLayout, and copyLayoutFromVersion', async () => {
      const loadPromise = service.loadRows(mockOrchardId, mockZoneId);
      const listReq = httpTesting.expectOne((r) => r.method === 'GET' && r.url.includes('/rows'));
      listReq.flush(mockPaginatedRows);
      await loadPromise;

      const autoReqBody = {
        directionMode: 'LongestZoneEdge',
        referenceEdgeIndex: null,
        bearingDegrees: null,
        rowSizingMode: 'BySpacing',
        rowCount: null,
        rowSpacingMeters: 6,
        positionSizingMode: 'BySpacing',
        positionsPerRow: null,
        plantSpacingMeters: 5,
        boundaryMarginMeters: 1.5,
        rowNamePrefix: 'Hàng',
        zoneRowVersion: 'ZV1',
      };

      const previewPromise = service.previewAutoGenerateLayout(
        mockOrchardId,
        mockZoneId,
        autoReqBody,
      );
      const previewReq = httpTesting.expectOne(
        (r) =>
          r.method === 'POST' &&
          r.url.endsWith(
            `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/auto-generate/preview`,
          ),
      );
      previewReq.flush({
        effectiveBearingDegrees: 90,
        rows: [],
        totalPositionCount: 12,
        totalRowCount: 3,
        zoneRowVersion: 'ZV2',
      });
      const preview = await previewPromise;
      expect(preview.totalRowCount).toBe(3);
      expect(preview.zoneRowVersion).toBe('ZV2');

      const applyPromise = service.autoGenerateLayout(mockOrchardId, mockZoneId, {
        ...autoReqBody,
        zoneRowVersion: 'ZV2',
      });
      const applyReq = httpTesting.expectOne(
        (r) =>
          r.method === 'POST' &&
          r.url.endsWith(`/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/auto-generate`),
      );
      applyReq.flush({
        rows: [],
        totalPositionCount: 12,
        totalRowCount: 3,
        zoneId: mockZoneId,
        zoneRowVersion: 'ZV3',
      });
      expect((await applyPromise).totalPositionCount).toBe(12);

      const copyPromise = service.copyLayoutFromVersion(mockOrchardId, mockZoneId, {
        versionId: '44444444-4444-4444-4444-444444444444',
        sourceZoneId: '55555555-5555-5555-5555-555555555555',
        includePositions: true,
        zoneRowVersion: 'ZV3',
      });
      const copyReq = httpTesting.expectOne(
        (r) =>
          r.method === 'POST' &&
          r.url.endsWith(
            `/api/orchards/${mockOrchardId}/zones/${mockZoneId}/rows/copy-from-version`,
          ),
      );
      copyReq.flush({
        rows: [],
        totalPositionCount: 10,
        totalRowCount: 2,
        zoneId: mockZoneId,
        zoneRowVersion: 'ZV4',
      });
      expect((await copyPromise).totalRowCount).toBe(2);
    });
  });
});
