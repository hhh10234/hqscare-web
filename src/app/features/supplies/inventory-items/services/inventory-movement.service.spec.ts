import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { InventoryMovementResponse as InventoryMovementDto } from '@api/models/inventory-movement-response';
import { PaginatedListOfInventoryMovementResponse as PaginatedListOfInventoryMovementDto } from '@api/models/paginated-list-of-inventory-movement-response';
import { AuthService } from '@core/auth/auth.service';
import { MOVEMENT_HISTORY_ERROR_MESSAGES } from '../utils/inventory-movement-error.util';
import { InventoryMovementService } from './inventory-movement.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};

const url = '/api/orchards/orchard-1/inventory-items/item-1/movements';

/**
 * Creates a valid InventoryMovementDto fixture with complete required fields.
 * @param overrides - Partial fields to override fixture defaults.
 * @returns {InventoryMovementDto} Movement DTO instance.
 */
function makeMovement(overrides: Partial<InventoryMovementDto> = {}): InventoryMovementDto {
  return {
    amount: null,
    fromToolStatus: null,
    id: 'mov-1',
    movementDate: '2026-05-01T08:00:00Z',
    movementType: 'Receipt',
    note: null,
    packageQuantity: null,
    packageUnitId: null,
    packageUnitName: null,
    quantityPerPackage: null,
    quantity: 10,
    reason: null,
    sourceReferenceId: null,
    sourceType: 'PrivatePurchase',
    toToolStatus: null,
    unitPrice: null,
    ...overrides,
  };
}

/**
 * Creates a paginated list wrapper for movement DTO fixtures.
 * @param items - List of inventory movements.
 * @param totalCount - Total count of movements across pages.
 * @returns {PaginatedListOfInventoryMovementDto} Paginated list instance.
 */
function page(
  items: InventoryMovementDto[] = [],
  totalCount = items.length,
): PaginatedListOfInventoryMovementDto {
  return {
    items,
    metadata: {
      hasNextPage: false,
      hasPreviousPage: false,
      pageNumber: 1,
      pageSize: 20,
      totalCount,
      totalPages: Math.ceil(totalCount / 20) || 1,
    },
  };
}

describe('InventoryMovementService', () => {
  let service: InventoryMovementService;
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
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        { provide: OrchardContextService, useValue: context },
        InventoryMovementService,
      ],
    });
    service = TestBed.inject(InventoryMovementService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('load calls inventoryItemsGetMovements with orchardId, itemId, dates and page', async () => {
    const pending = service.load(
      'item-1',
      { fromDate: new Date(2026, 0, 5), toDate: new Date(2026, 0, 10) },
      1,
    );
    const req = http.expectOne((r) => r.url === url);
    expect(req.request.params.get('fromDate')).toBe('2026-01-05');
    expect(req.request.params.get('toDate')).toBe('2026-01-10');
    expect(req.request.params.get('pageNumber')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush(
      page(
        [
          makeMovement({
            movementType: 'Adjustment',
            quantity: -3,
          }),
        ],
        21,
      ),
    );
    await pending;

    expect(service.rows()[0].quantity).toBe(3);
    expect(service.rows()[0].direction).toBe('out');
    expect(service.totalCount()).toBe(21);
    expect(service.pageIndex()).toBe(1);
    expect(service.filtered()).toBe(true);
    expect(service.loaded()).toBe(true);
    expect(service.loading()).toBe(false);
  });

  it('omits empty dates from the request', async () => {
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    const req = http.expectOne((r) => r.url === url);
    expect(req.request.params.has('fromDate')).toBe(false);
    expect(req.request.params.has('toDate')).toBe(false);
    req.flush(page());
    await pending;
    expect(service.filtered()).toBe(false);
  });

  it('blocks request when toDate is before fromDate', async () => {
    const first = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http.expectOne((r) => r.url === url).flush(page([makeMovement()]));
    await first;
    expect(service.rows().length).toBe(1);
    const initialRange = service.appliedRange();

    const invalid = service.load(
      'item-1',
      { fromDate: new Date(2026, 0, 10), toDate: new Date(2026, 0, 5) },
      0,
    );
    http.expectNone((r) => r.url === url);
    await invalid;

    expect(service.fieldErrors().toDate).toBe(
      MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.ToDate.BeforeFromDate'],
    );
    expect(service.rows().length).toBe(1);
    expect(service.appliedRange()).toEqual(initialRange);
  });

  it('drops stale response when a newer load started', async () => {
    const first = service.load('item-1', { fromDate: null, toDate: null }, 0);
    const second = service.load('item-1', { fromDate: null, toDate: null }, 1);
    const matches = http.match((r) => r.url === url);
    expect(matches.length).toBe(2);

    matches[1].flush(page([makeMovement({ id: 'mov-page-1' })], 2));
    await second;

    matches[0].flush(page([makeMovement({ id: 'mov-page-0' })], 2));
    await first;

    expect(service.pageIndex()).toBe(1);
    expect(service.rows()[0].id).toBe('mov-page-1');
  });

  it('ignores responses after the session epoch changes', async () => {
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    const req = http.expectOne((r) => r.url === url);
    auth.sessionEpoch.set(2);
    req.flush(page([makeMovement()]));
    await pending;

    expect(service.rows()).toEqual([]);
    expect(service.loaded()).toBe(false);
  });

  it('sets gone on InventoryItem.NotFound and MemberOrchard.NotFound', async () => {
    const first = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http
      .expectOne((r) => r.url === url)
      .flush({ errorCode: 'InventoryItem.NotFound' }, { status: 404, statusText: 'Not Found' });
    await first;
    expect(service.gone()).toBe('item');

    service.reset();

    const second = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http
      .expectOne((r) => r.url === url)
      .flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await second;
    expect(service.gone()).toBe('orchard');
  });

  it('maps backend date validation errors to fieldErrors', async () => {
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http
      .expectOne((r) => r.url === url)
      .flush(
        {
          errorCode: 'Common.ValidationFailed',
          validationErrors: [{ field: 'fromDate', code: 'InventoryItem.FromDate.OutOfRange' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;

    expect(service.fieldErrors().fromDate).toBe(
      MOVEMENT_HISTORY_ERROR_MESSAGES['InventoryItem.FromDate.OutOfRange'],
    );
    expect(service.error()).toBeNull();
  });

  it('sets error with traceId on 500 and keeps the last rows and range', async () => {
    const initialRange = { fromDate: new Date(2026, 0, 1), toDate: new Date(2026, 0, 15) };
    const success = service.load('item-1', initialRange, 0);
    http.expectOne((r) => r.url === url).flush(page([makeMovement()]));
    await success;
    expect(service.rows().length).toBe(1);
    expect(service.appliedRange()).toEqual(initialRange);

    const nextRange = { fromDate: new Date(2026, 1, 1), toDate: new Date(2026, 1, 15) };
    const failed = service.load('item-1', nextRange, 1);
    http
      .expectOne((r) => r.url === url)
      .flush({ traceId: 'trace-1' }, { status: 500, statusText: 'Internal Server Error' });
    await failed;

    expect(service.error()?.kind).toBe('network');
    expect(service.error()?.traceId).toBe('trace-1');
    expect(service.rows().length).toBe(1);
    expect(service.appliedRange()).toEqual(initialRange);
    expect(service.loading()).toBe(false);
  });

  it('maps an empty page to no rows and totalCount 0', async () => {
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http.expectOne((r) => r.url === url).flush(page([], 0));
    await pending;

    expect(service.rows()).toEqual([]);
    expect(service.totalCount()).toBe(0);
    expect(service.loaded()).toBe(true);
  });

  it('reset clears state and discards an in-flight response', async () => {
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    const req = http.expectOne((r) => r.url === url);
    service.reset();
    req.flush(page([makeMovement()], 1));
    await pending;

    expect(service.rows()).toEqual([]);
    expect(service.totalCount()).toBe(0);
    expect(service.pageIndex()).toBe(0);
    expect(service.appliedRange()).toEqual({ fromDate: null, toDate: null });
    expect(service.loading()).toBe(false);
    expect(service.loaded()).toBe(false);
    expect(service.fieldErrors()).toEqual({});
    expect(service.error()).toBeNull();
    expect(service.gone()).toBeNull();
    expect(service.filtered()).toBe(false);
  });

  it('does not request without an orchard', async () => {
    context.orchardId.set(null);
    const pending = service.load('item-1', { fromDate: null, toDate: null }, 0);
    http.expectNone((r) => r.url === url);
    await pending;

    expect(service.error()?.kind).toBe('unknown');
  });
});
