import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { OrchardBulkCleanupService } from './orchard-bulk-cleanup.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

describe('OrchardBulkCleanupService', () => {
  let service: OrchardBulkCleanupService;
  let httpMock: HttpTestingController;
  const orchardIdSignal = signal<string | null>('orchard-1');
  const sessionEpochSignal = signal<number>(1);

  beforeEach(() => {
    orchardIdSignal.set('orchard-1');
    sessionEpochSignal.set(1);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        OrchardBulkCleanupService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: sessionEpochSignal.asReadonly(),
            sessionState: () => 'authenticated',
            currentRole: () => 'OrchardOwner',
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: orchardIdSignal.asReadonly(),
          },
        },
      ],
    });

    service = TestBed.inject(OrchardBulkCleanupService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it.each(['orchard', 'session', 'caller'])(
    'does not start deleting rows after losing %s ownership during discovery',
    async (scope) => {
      let owns = true;
      const pending = service.deleteAllRowsInZone('orchard-1', 'zone-1', () => owns);
      const request = httpMock.expectOne(
        (r) => r.url === '/api/orchards/orchard-1/zones/zone-1/rows',
      );
      if (scope === 'orchard') orchardIdSignal.set('orchard-2');
      else if (scope === 'session') sessionEpochSignal.set(2);
      else owns = false;
      request.flush({ items: [{ id: 'row-1', rowVersion: 'rv-1' }], metadata: { totalPages: 1 } });

      expect(await pending).toMatchObject({ ok: false, discarded: true, partialDeleted: false });
      httpMock.expectNone((r) => r.method === 'DELETE');
    },
  );

  it('keeps the original clear target and discards its result when its caller is destroyed', async () => {
    let owns = true;
    const pending = service.clearAllPositionsInRow(
      'orchard-1',
      'zone-1',
      'row-1',
      'rv-1',
      () => owns,
    );
    const clear = httpMock.expectOne(
      (r) =>
        r.method === 'DELETE' &&
        r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions',
    );
    owns = false;
    orchardIdSignal.set('orchard-2');
    clear.flush({ deletedCount: 2, rowVersion: 'rv-2' });

    expect(await pending).toMatchObject({ ok: false, discarded: true, partialDeleted: true });
    httpMock.expectNone((r) => r.method === 'DELETE');
    httpMock.expectNone((r) => r.url.includes('/orchard-2/'));
  });

  it('clears all positions in a row using known rowVersion without extra fetch', async () => {
    const promise = service.clearAllPositionsInRow('orchard-1', 'zone-1', 'row-1', 'rv-row-1');

    const clearReq = httpMock.expectOne(
      (r) =>
        r.method === 'DELETE' &&
        r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions' &&
        r.params.get('rowVersion') === 'rv-row-1',
    );
    clearReq.flush({
      deletedCount: 4,
      rowId: 'row-1',
      rowVersion: 'rv-row-2',
    });

    expect(await promise).toEqual({ ok: true, deletedCount: 4 });
  });

  it('cascade-deletes all rows in a zone by clearing positions first and passing refreshed rowVersion', async () => {
    const promise = service.deleteAllRowsInZone('orchard-1', 'zone-1');

    const rowsReq = httpMock.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url === '/api/orchards/orchard-1/zones/zone-1/rows' &&
        r.params.get('pageNumber') === '1' &&
        r.params.get('pageSize') === '100',
    );
    rowsReq.flush({
      items: [
        { id: 'row-1', zoneId: 'zone-1', rowName: 'Luống 1', rowVersion: 'rv-r1' },
        { id: 'row-2', zoneId: 'zone-1', rowName: 'Luống 2', rowVersion: 'rv-r2' },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    await vi.waitFor(() => {
      const clearReq1 = httpMock.expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1/positions' &&
          r.params.get('rowVersion') === 'rv-r1',
      );
      clearReq1.flush({ deletedCount: 2, rowId: 'row-1', rowVersion: 'rv-r1-cleared' });
    });

    await vi.waitFor(() => {
      const delRowReq1 = httpMock.expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-1' &&
          r.params.get('rowVersion') === 'rv-r1-cleared',
      );
      delRowReq1.flush(null);
    });

    await vi.waitFor(() => {
      const clearReq2 = httpMock.expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-2/positions' &&
          r.params.get('rowVersion') === 'rv-r2',
      );
      clearReq2.flush({ deletedCount: 0, rowId: 'row-2', rowVersion: 'rv-r2' });
    });

    await vi.waitFor(() => {
      const delRowReq2 = httpMock.expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url === '/api/orchards/orchard-1/zones/zone-1/rows/row-2' &&
          r.params.get('rowVersion') === 'rv-r2',
      );
      delRowReq2.flush(null);
    });

    expect(await promise).toEqual({ ok: true, deletedCount: 2 });
  });

  it('cascade-deletes all zones in orchard and reports partialDeleted when a zone fails after earlier deletes', async () => {
    const promise = service.deleteAllZonesInOrchard('orchard-1');

    const zonesReq = httpMock.expectOne('/api/orchards/orchard-1/zones/all');
    zonesReq.flush({
      items: [
        { id: 'zone-1', orchardId: 'orchard-1', zoneName: 'Cam', rowVersion: 'rv-z1' },
        { id: 'zone-2', orchardId: 'orchard-1', zoneName: 'Bưởi', rowVersion: 'rv-z2' },
      ],
    });

    // Zone 1: rows -> empty -> fetch fresh zone -> delete zone
    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (r) => r.method === 'GET' && r.url === '/api/orchards/orchard-1/zones/zone-1/rows',
        )
        .flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 100,
            totalCount: 0,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        });
    });

    await vi.waitFor(() => {
      httpMock
        .expectOne((r) => r.method === 'GET' && r.url === '/api/orchards/orchard-1/zones/zone-1')
        .flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneName: 'Cam',
          rowVersion: 'rv-z1-fresh',
        });
    });

    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (r) =>
            r.method === 'DELETE' &&
            r.url === '/api/orchards/orchard-1/zones/zone-1' &&
            r.params.get('rowVersion') === 'rv-z1-fresh',
        )
        .flush(null);
    });

    // Zone 2: fail with PlantPosition.CannotClearRowWithActivePlants during clear
    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (r) => r.method === 'GET' && r.url === '/api/orchards/orchard-1/zones/zone-2/rows',
        )
        .flush({
          items: [{ id: 'row-2a', zoneId: 'zone-2', rowName: 'Hàng 1', rowVersion: 'rv-2a' }],
          metadata: {
            pageNumber: 1,
            pageSize: 100,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        });
    });

    await vi.waitFor(() => {
      httpMock
        .expectOne(
          (r) =>
            r.method === 'DELETE' &&
            r.url === '/api/orchards/orchard-1/zones/zone-2/rows/row-2a/positions',
        )
        .flush(
          {
            errorCode: 'PlantPosition.CannotClearRowWithActivePlants',
            title: 'Active plants present',
            status: 409,
          },
          { status: 409, statusText: 'Conflict' },
        );
    });

    const result = await promise;
    expect(result).toEqual({
      ok: false,
      discarded: false,
      messageKey: 'Cannot clear positions from a planting row that still has active plants.',
      partialDeleted: true,
    });
  });
});
