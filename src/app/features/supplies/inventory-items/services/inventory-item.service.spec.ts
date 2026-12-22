import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { ApiConfiguration } from '@api/api-configuration';
import { InventoryItemResponse as InventoryItemDto } from '@api/models/inventory-item-response';
import { PaginatedListOfInventoryItemResponse as PaginatedListOfInventoryItemDto } from '@api/models/paginated-list-of-inventory-item-response';
import { AuthService } from '@core/auth/auth.service';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';
import { INVENTORY_ITEM_DEFAULT_FILTER } from '../constants/inventory-item.constants';
import { InventoryItemFormValue } from '@core/inventory/models/inventory-item.model';
import {
  MaterialReceiptFormValue,
  StockAdjustmentFormValue,
  ToolPurchaseFormValue,
  ToolStatusChangeFormValue,
} from '@core/inventory/models/stock-movement.model';
import { STOCK_MOVEMENT_ERROR_MESSAGES } from '../utils/stock-movement-error.util';
import { InventoryItemService } from './inventory-item.service';

const orchard: OrchardContextData = {
  orchardId: 'orchard-1',
  orchardName: 'Test orchard',
  hasBoundary: true,
};
const draft: InventoryItemFormValue = {
  itemType: 'ConsumableMaterial',
  itemName: ' Fertilizer ',
  stockUnitId: 'unit-1',
  inputProductId: 'product-1',
  purchasePackageUnitId: 'unit-bag',
  conversionFactor: 25,
};
const receiptDraft: MaterialReceiptFormValue = {
  receivedAt: new Date(Date.UTC(2026, 10, 9, 14, 30)),
  packageQuantity: 4,
  packagePrice: 650000,
  note: '  bag  ',
};
const purchaseDraft: ToolPurchaseFormValue = {
  purchasedAt: new Date(Date.UTC(2026, 10, 9, 14, 30)),
  quantity: 2,
  amount: 0,
  note: '',
};
const adjustmentDraft: StockAdjustmentFormValue = {
  physicalQuantity: 0,
  reason: 'Other',
  note: '  wet bags  ',
};
const statusDraft: ToolStatusChangeFormValue = {
  fromStatus: 'Available',
  toStatus: 'Damaged',
  quantity: 2,
  note: '',
};
const item = {
  ...draft,
  itemName: 'Fertilizer',
  purchasePackage: null,
  purchasePackageUnitName: 'Bag',
  conversionFactorLocked: false,
  conversionFactor: 25,
  id: 'item-1',
  orchardId: 'orchard-1',
  inputProductName: 'Shared fertilizer',
  stockUnitName: 'kg',
  rowVersion: '+/AQ==',
  status: 'Active',
  onHandQuantity: 0,
  reservedQuantity: 0,
  availableQuantity: 0,
  damagedQuantity: 0,
  lostQuantity: 0,
  retiredQuantity: 0,
  weightedAverageCost: null,
} satisfies InventoryItemDto;
const listUrl = '/api/orchards/orchard-1/inventory-items';

/**
 * Builds a generated inventory page fixture.
 * @param items - Items on the page.
 * @param totalCount - Total matching records.
 * @returns {PaginatedListOfInventoryItemDto} Paginated response.
 */
function page(
  items: InventoryItemDto[] = [item],
  totalCount = items.length,
): PaginatedListOfInventoryItemDto {
  return {
    items,
    metadata: {
      pageNumber: 1,
      pageSize: 12,
      totalCount,
      totalPages: Math.ceil(totalCount / 12),
      hasPreviousPage: false,
      hasNextPage: totalCount > 12,
    },
  };
}

describe('InventoryItemService', () => {
  let service: InventoryItemService;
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
    context.ensureInitialized.mockReset().mockResolvedValue(orchard);
    context.retry.mockReset().mockResolvedValue(orchard);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        { provide: ApiConfiguration, useValue: { rootUrl: '' } },
        { provide: AuthService, useValue: auth },
        { provide: OrchardContextService, useValue: context },
        InventoryItemService,
      ],
    });
    service = TestBed.inject(InventoryItemService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Waits for a generated Promise continuation and answers its list refresh.
   * @returns {Promise<void>} Completes once the refresh request has been answered.
   */
  async function flushReload(): Promise<void> {
    await vi.waitFor(() =>
      http.expectOne((r) => r.url === listUrl && r.method === 'GET').flush(page()),
    );
  }

  it('init loads the orchard context then the first page', async () => {
    const finish = vi.fn<(value: OrchardContextData) => void>();
    context.ensureInitialized.mockReturnValue(
      new Promise((resolve) => finish.mockImplementation(resolve)),
    );
    const pending = service.init();
    expect(service.orchardState()).toBe('loading');
    expect(context.ensureInitialized).toHaveBeenCalledOnce();
    http.expectNone((r) => r.url === listUrl);
    finish(orchard);
    await flushReload();
    await pending;
    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Test orchard');
    expect(service.items()).toEqual([item]);
    expect(service.filter()).toEqual(INVENTORY_ITEM_DEFAULT_FILTER);
  });

  it('sets noOrchard when the owner has no orchard', async () => {
    context.data.set(null);
    context.orchardId.set(null);
    context.isNoOrchard.set(true);
    context.ensureInitialized.mockResolvedValue(null);
    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    expect(service.orchardName()).toBe('');
    await service.load();
    expect(await service.create(draft)).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(await service.getById('item-1')).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    http.expectNone(() => true);
  });

  it('sets context error and retries context before loading', async () => {
    context.ensureInitialized.mockResolvedValue(null);
    await service.init();
    expect(service.orchardState()).toBe('error');
    const pending = service.retryContext();
    expect(context.retry).toHaveBeenCalledOnce();
    await flushReload();
    await pending;
    expect(service.orchardState()).toBe('ready');
  });

  it('sends orchardId in every request', async () => {
    const load = service.load();
    const list = http.expectOne((r) => r.url === listUrl);
    expect(list.request.params.get('pageNumber')).toBe('1');
    expect(list.request.params.get('pageSize')).toBe('12');
    list.flush(page());
    await load;
    const detail = service.getById('item-1');
    http.expectOne(listUrl + '/item-1').flush(item);
    expect(await detail).toEqual({ ok: true, value: item });
    expect(service.selected()).toEqual(item);
    const create = service.create(draft);
    const post = http.expectOne(listUrl);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      ...draft,
      itemName: 'Fertilizer',
      purchasePackageUnitId: 'unit-bag',
    });
    post.flush({ id: 'new-item' });
    await flushReload();
    expect(await create).toEqual({ ok: true, value: 'new-item' });
    const update = service.update('item-1', draft, 'ConsumableMaterial', '+/AQ==');
    http.expectOne(listUrl + '/item-1').flush(null);
    await flushReload();
    await update;
    for (const isActive of [false, true]) {
      const status = service.setStatus('item-1', isActive, '+/AQ==');
      const request = http.expectOne(listUrl + '/item-1/status');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ isActive, rowVersion: '+/AQ==' });
      request.flush(null);
      await flushReload();
      expect(await status).toEqual({ ok: true, value: undefined });
    }
  });

  it('moves back to the last page when the current page comes back empty', async () => {
    const paged = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http
      .expectOne((r) => r.url === listUrl && r.params.get('pageNumber') === '2')
      .flush(page([], 3));
    for (let i = 0; i < 6; i++) await Promise.resolve();
    http
      .expectOne((r) => r.url === listUrl && r.params.get('pageNumber') === '1')
      .flush(page([item], 3));
    await paged;
    expect(service.pageIndex()).toBe(0);
    expect(service.items()).toEqual([item]);
  });

  it('ignores a stale list response', async () => {
    const first = service.load();
    const old = http.expectOne((r) => r.url === listUrl);
    const second = service.setFilter({
      searchTerm: ' Latest ',
      itemType: 'ReusableTool',
      status: 'Retired',
      sort: null,
    });
    const latest = http.expectOne(
      (r) =>
        r.params.get('searchTerm') === 'Latest' &&
        r.params.get('itemType') === 'ReusableTool' &&
        r.params.get('status') === 'Retired',
    );
    latest.flush(page([{ ...item, itemName: 'Latest' }], 22));
    await second;
    old.flush(page());
    await first;
    expect(service.items()).toEqual([{ ...item, itemName: 'Latest' }]);
    expect(service.totalCount()).toBe(22);
    expect(service.loading()).toBe(false);
  });

  it('keeps loading and errors owned by the latest request', async () => {
    const first = service.load();
    const old = http.expectOne((r) => r.url === listUrl);
    const second = service.load();
    const latest = http.expectOne((r) => r.url === listUrl);
    old.flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    await first;
    expect(service.loading()).toBe(true);
    expect(service.loadError()).toBeNull();
    expect(service.orchardState()).not.toBe('orchardNotFound');
    latest.flush(page());
    await second;
  });

  it('resets the page for filters and retains valid page sizes', async () => {
    const paged = service.setPage({ pageIndex: 2, pageSize: 25, first: 50 });
    http
      .expectOne((r) => r.params.get('pageNumber') === '3' && r.params.get('pageSize') === '25')
      .flush(page());
    await paged;
    const filtered = service.setFilter(INVENTORY_ITEM_DEFAULT_FILTER);
    http.expectOne((r) => r.params.get('pageNumber') === '1').flush(page());
    await filtered;
    expect(service.pageIndex()).toBe(0);
    const invalid = service.setPage({ pageIndex: 0, pageSize: 100, first: 0 });
    http.expectOne((r) => r.params.get('pageSize') === '25').flush(page());
    await invalid;
  });

  it('sends the sort with the filter, returns to page 1 and keeps it when paging', async () => {
    const paged = service.setPage({ pageIndex: 2, pageSize: 12, first: 24 });
    http.expectOne((r) => r.url === listUrl && r.params.get('pageNumber') === '3').flush(page());
    await paged;

    const sorted = service.setFilter({
      ...INVENTORY_ITEM_DEFAULT_FILTER,
      sort: { sortBy: 'OnHandQuantity', sortDirection: 'Asc' },
    });
    http
      .expectOne(
        (r) =>
          r.url === listUrl &&
          r.params.get('pageNumber') === '1' &&
          r.params.get('sortBy') === 'OnHandQuantity' &&
          r.params.get('sortDirection') === 'Asc',
      )
      .flush(page([item], 30));
    await sorted;

    const next = service.setPage({ pageIndex: 1, pageSize: 12, first: 12 });
    http
      .expectOne(
        (r) =>
          r.url === listUrl &&
          r.params.get('pageNumber') === '2' &&
          r.params.get('sortBy') === 'OnHandQuantity' &&
          r.params.get('sortDirection') === 'Asc',
      )
      .flush(page([item], 30));
    await next;

    expect(service.filter().sort).toEqual({ sortBy: 'OnHandQuantity', sortDirection: 'Asc' });
  });

  it('sets orchardNotFound on MemberOrchard.NotFound', async () => {
    const pending = service.load();
    http
      .expectOne((r) => r.url === listUrl)
      .flush(
        { errorCode: 'MemberOrchard.NotFound', traceId: 'trace-load' },
        { status: 404, statusText: 'Not Found' },
      );
    await pending;
    expect(service.orchardState()).toBe('orchardNotFound');
    expect(service.loadError()).toMatchObject({ kind: 'orchardNotFound', traceId: 'trace-load' });
    const retry = service.load();
    expect(service.loadError()).toBeNull();
    http.expectOne((r) => r.url === listUrl).flush(page());
    await retry;
    expect(service.orchardState()).toBe('ready');
  });

  it('update sends the item type rules and rowVersion', async () => {
    for (const itemType of ['ReusableTool', 'ConsumableMaterial']) {
      if (itemType !== 'ReusableTool' && itemType !== 'ConsumableMaterial')
        throw new Error('Unexpected type');
      const pending = service.update(
        'item-1',
        { ...draft, itemType: 'ReusableTool' },
        itemType,
        '+/AQ==',
      );
      const request = http.expectOne(listUrl + '/item-1');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({
        itemName: 'Fertilizer',
        stockUnitId: 'unit-1',
        rowVersion: '+/AQ==',
        inputProductId: itemType === 'ReusableTool' ? null : 'product-1',
        purchasePackageUnitId: itemType === 'ReusableTool' ? null : 'unit-bag',
        conversionFactor: itemType === 'ReusableTool' ? null : 25,
      });
      request.flush(null);
      await flushReload();
      expect(await pending).toEqual({ ok: true, value: undefined });
      expect(service.saving()).toBe(false);
    }
  });

  it('returns contextual write and detail failures without throwing', async () => {
    const pending = service.create(draft);
    http
      .expectOne(listUrl)
      .flush(
        { errorCode: 'InventoryItem.ProductAlreadyMapped' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'mapping' } });
    expect(service.saving()).toBe(false);
    const detail = service.getById('missing');
    http
      .expectOne(listUrl + '/missing')
      .flush({ errorCode: 'MemberOrchard.NotFound' }, { status: 404, statusText: 'Not Found' });
    expect(await detail).toMatchObject({ ok: false, error: { kind: 'orchardNotFound' } });
    expect(service.orchardState()).toBe('orchardNotFound');
  });

  it.each(['POST', 'PUT'] as const)(
    'classifies Unit.NotFound using the normalized %s request body',
    async (method) => {
      for (const itemType of ['ConsumableMaterial', 'ReusableTool'] as const) {
        const pending =
          method === 'POST'
            ? service.create({ ...draft, itemType })
            : service.update('item-1', draft, itemType, item.rowVersion);
        const request = http.expectOne({
          method,
          url: method === 'POST' ? listUrl : `${listUrl}/item-1`,
        });
        const tool = itemType === 'ReusableTool';
        expect(request.request.body).toMatchObject({
          stockUnitId: draft.stockUnitId,
          purchasePackageUnitId: tool ? null : draft.purchasePackageUnitId,
        });
        request.flush(
          { errorCode: 'Unit.NotFound', traceId: 'trace-unit' },
          { status: 404, statusText: 'Not Found' },
        );

        const result = await pending;
        expect(result).toEqual({
          ok: false,
          ownsScope: expect.any(Function),
          error: {
            kind: 'unit',
            status: 404,
            errorCode: 'Unit.NotFound',
            traceId: 'trace-unit',
            fieldErrors: tool
              ? { stockUnitId: ['The stock unit no longer exists. Choose another unit.'] }
              : {},
            formErrors: tool
              ? []
              : ['A selected unit no longer exists. Check the stock and package units.'],
            reloadLookups: true,
          },
        });
        if (result.ok) throw new Error('Expected a Unit.NotFound mutation failure');
        expect(result.ownsScope?.()).toBe(true);
        context.orchardId.set('orchard-2');
        expect(result.ownsScope?.()).toBe(false);
        context.orchardId.set('orchard-1');
        auth.sessionEpoch.set(2);
        expect(result.ownsScope?.()).toBe(false);
        auth.sessionEpoch.set(1);
        expect(service.saving()).toBe(false);
      }
    },
  );

  it('resets state when the session epoch changes', async () => {
    const loaded = service.setPage({ pageIndex: 2, pageSize: 50, first: 100 });
    http.expectOne((r) => r.url === listUrl).flush(page());
    await loaded;
    const selected = service.getById('item-1');
    http.expectOne(listUrl + '/item-1').flush(item);
    await selected;
    const filtered = service.setFilter({ ...INVENTORY_ITEM_DEFAULT_FILTER, searchTerm: 'old' });
    const oldList = http.expectOne((r) => r.url === listUrl);
    const mutation = service.create(draft);
    const oldCreate = http.expectOne(listUrl);
    auth.sessionEpoch.set(2);
    TestBed.tick();
    expect(service.items()).toEqual([]);
    expect(service.totalCount()).toBe(0);
    expect(service.pageIndex()).toBe(0);
    expect(service.pageSize()).toBe(12);
    expect(service.filter()).toEqual(INVENTORY_ITEM_DEFAULT_FILTER);
    expect(service.selected()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.saving()).toBe(false);
    expect(service.loadError()).toBeNull();
    expect(service.orchardState()).toBe('idle');
    oldList.flush(page());
    oldCreate.flush({ id: 'old' });
    await filtered;
    expect(await mutation).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.items()).toEqual([]);
    http.expectNone(() => true);
  });

  it('discards old context and detail continuations after session changes', async () => {
    const finish = vi.fn<(value: OrchardContextData) => void>();
    context.ensureInitialized.mockReturnValue(
      new Promise((resolve) => finish.mockImplementation(resolve)),
    );
    const init = service.init();
    auth.sessionEpoch.set(2);
    TestBed.tick();
    finish(orchard);
    await init;
    expect(service.orchardState()).toBe('idle');
    http.expectNone(() => true);
    const pending = service.getById('item-1');
    const old = http.expectOne(listUrl + '/item-1');
    auth.sessionEpoch.set(3);
    TestBed.tick();
    old.flush(item);
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.selected()).toBeNull();
  });

  it('keeps saving owned by current-session overlapping mutations', async () => {
    const first = service.create(draft);
    const old = http.expectOne(listUrl);
    auth.sessionEpoch.set(2);
    const second = service.create(draft);
    const current = http.expectOne(listUrl);
    TestBed.tick();
    old.flush({}, { status: 409, statusText: 'Conflict' });
    expect(await first).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(service.saving()).toBe(true);
    current.flush({}, { status: 400, statusText: 'Bad Request' });
    await second;
    expect(service.saving()).toBe(false);
  });

  it('recordMaterialReceipt calls inventoryItemsRecordMaterialReceipt with orchardId, itemId and mapped body', async () => {
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/receipts');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      receivedAt: '2026-11-09T14:30:00.000Z',
      packageQuantity: 4,
      packagePrice: 650000,
      sourceType: 'PrivatePurchase',
      note: 'bag',
      rowVersion: '+/AQ==',
    });
    request.flush('');
    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('recordToolPurchase calls inventoryItemsRecordToolPurchase with orchardId, itemId and mapped body', async () => {
    const pending = service.recordToolPurchase('item-1', purchaseDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/tool-purchases');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      purchasedAt: '2026-11-09T14:30:00.000Z',
      quantity: 2,
      amount: 0,
      note: null,
      rowVersion: '+/AQ==',
    });
    request.flush('');
    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('reloads the list after a successful stock movement', async () => {
    let settled = false;
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==').then((res) => {
      settled = true;
      return res;
    });
    const post = http.expectOne(listUrl + '/item-1/receipts');
    post.flush('');
    await Promise.resolve();
    expect(settled).toBe(false);
    await flushReload();
    const result = await pending;
    expect(settled).toBe(true);
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('sets saving while recording and restores it in finally on failure', async () => {
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    expect(service.saving()).toBe(true);
    const request = http.expectOne(listUrl + '/item-1/receipts');
    request.flush(
      { errorCode: 'InventoryItem.ReceiptValueOutOfRange' },
      { status: 400, statusText: 'Bad Request' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      ownsScope: expect.any(Function),
      error: {
        kind: 'validation',
        status: 400,
        errorCode: 'InventoryItem.ReceiptValueOutOfRange',
        traceId: undefined,
        fieldErrors: {},
        formErrors: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.ReceiptValueOutOfRange']],
      },
    });
    expect(service.saving()).toBe(false);
    http.expectNone(listUrl);
  });

  it('discards a stock movement result after session epoch change', async () => {
    const pending = service.recordToolPurchase('item-1', purchaseDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/tool-purchases');
    auth.sessionEpoch.set(2);
    TestBed.tick();
    request.flush('');
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    http.expectNone(() => true);
  });

  it('returns parsed conflict without reloading', async () => {
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/receipts');
    request.flush(
      { errorCode: 'Common.ConcurrencyConflict' },
      { status: 409, statusText: 'Conflict' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'conflict' },
    });
    http.expectNone((r) => r.url === listUrl);
  });

  it('maps stock movement errors with the stock movement parser', async () => {
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/receipts');
    request.flush(
      {
        validationErrors: [
          { field: 'packagePrice', code: 'InventoryItem.PackagePrice.OutOfRange' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.fieldErrors.packagePrice).toEqual([
        STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.PackagePrice.OutOfRange'],
      ]);
    }
  });

  it('sets orchardNotFound when recording hits MemberOrchard.NotFound', async () => {
    const pending = service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/receipts');
    request.flush(
      { errorCode: 'MemberOrchard.NotFound' },
      { status: 404, statusText: 'Not Found' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'orchardNotFound' },
    });
    expect(service.orchardState()).toBe('orchardNotFound');
  });

  it('returns discarded without a request when no orchard is selected', async () => {
    context.orchardId.set(null);
    const result = await service.recordMaterialReceipt('item-1', receiptDraft, '+/AQ==');
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    http.expectNone(() => true);
  });

  it('recordStockAdjustment calls inventoryItemsRecordStockAdjustment with orchardId, itemId and mapped body', async () => {
    const pending = service.recordStockAdjustment('item-1', adjustmentDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/adjustments');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      physicalQuantity: 0,
      reason: 'Other',
      note: 'wet bags',
      rowVersion: '+/AQ==',
    });
    request.flush('');
    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('recordToolStatusChange calls inventoryItemsRecordToolStatusChange with orchardId, itemId and mapped body', async () => {
    const pending = service.recordToolStatusChange('item-1', statusDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/tool-status-changes');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      quantity: 2,
      fromStatus: 'Available',
      toStatus: 'Damaged',
      note: null,
      rowVersion: '+/AQ==',
    });
    request.flush('');
    await flushReload();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: undefined });
    expect(service.saving()).toBe(false);
  });

  it('reloads the list after a successful correction', async () => {
    let settled = false;
    const pending = service.recordToolStatusChange('item-1', statusDraft, '+/AQ==').then((res) => {
      settled = true;
      return res;
    });
    const post = http.expectOne(listUrl + '/item-1/tool-status-changes');
    post.flush('');
    await Promise.resolve();
    expect(settled).toBe(false);
    await flushReload();
    const result = await pending;
    expect(settled).toBe(true);
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('restores saving after a failed correction', async () => {
    const pending = service.recordStockAdjustment('item-1', adjustmentDraft, '+/AQ==');
    expect(service.saving()).toBe(true);
    const request = http.expectOne(listUrl + '/item-1/adjustments');
    request.flush(
      { errorCode: 'InventoryItem.AdjustmentNoChange' },
      { status: 400, statusText: 'Bad Request' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: 'validation',
        fieldErrors: {
          physicalQuantity: [STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.AdjustmentNoChange']],
        },
      },
    });
    expect(service.saving()).toBe(false);
    http.expectNone(listUrl);
  });

  it('maps InsufficientSourcePool from a tool status change to the quantity field', async () => {
    const pending = service.recordToolStatusChange('item-1', statusDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/tool-status-changes');
    request.flush(
      { errorCode: 'InventoryItem.InsufficientSourcePool' },
      { status: 400, statusText: 'Bad Request' },
    );
    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.fieldErrors.quantity).toEqual([
        STOCK_MOVEMENT_ERROR_MESSAGES['InventoryItem.InsufficientSourcePool'],
      ]);
    }
  });

  it('returns a parsed conflict for a correction without reloading', async () => {
    const pending = service.recordToolStatusChange('item-1', statusDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/tool-status-changes');
    request.flush(
      { errorCode: 'Common.ConcurrencyConflict' },
      { status: 409, statusText: 'Conflict' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'conflict' },
    });
    http.expectNone((r) => r.url === listUrl);
  });

  it('sets orchardNotFound when a correction hits MemberOrchard.NotFound', async () => {
    const pending = service.recordStockAdjustment('item-1', adjustmentDraft, '+/AQ==');
    const request = http.expectOne(listUrl + '/item-1/adjustments');
    request.flush(
      { errorCode: 'MemberOrchard.NotFound' },
      { status: 404, statusText: 'Not Found' },
    );
    const result = await pending;
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'orchardNotFound' },
    });
    expect(service.orchardState()).toBe('orchardNotFound');
  });
});
