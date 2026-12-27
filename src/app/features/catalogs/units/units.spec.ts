import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';
import { SettlementState } from '@core/i18n/models/language.model';
import {
  UnitResponse as UnitDto,
  UnitNameOptionResponse,
  PaginatedListOfInputProductResponse,
  PaginatedListOfUnitNameOptionResponse,
} from '@api/models';
import { CatalogsService } from '../services/catalogs.service';
import { UnitProductLookupService } from './components/unit-product-lookup.service';
import { Units } from './units';

class UnitsHarness extends Units {
  constructor() {
    super();
    Object.defineProperty(this, 'editor', { value: () => ({ valid: () => true }) });
  }

  readonly testing = {
    rows: this.rows,
    loading: this.loading,
    filterFields: this.filterFields,
    metadata: this.metadata,
    form: this.form,
    filterProduct: this.filterProduct,
    resetFilters: this.resetFilters.bind(this),
    latest: this.latest,
    selected: this.selected,
    error: this.error,
    versionReady: this.versionReady,
    saving: this.saving,
    visible: this.visible,
    canWrite: this.canWrite,
    load: this.load.bind(this),
    filter: this.filter.bind(this),
    create: this.create.bind(this),
    open: this.open.bind(this),
    save: this.save.bind(this),
    compare: this.compare.bind(this),
    accept: this.acceptLatest.bind(this),
    paginate: this.paginate.bind(this),
    close: this.close.bind(this),
    retryDetail: this.retryDetail.bind(this),
    statusDialog: this.statusDialog.bind(this),
    changeStatus: this.changeStatus.bind(this),
  };
}

/**
 * Creates a controlled pending backend response for asynchronous ordering tests.
 * @returns {{promise: Promise<T>, resolve: (value: T) => void}} Deferred response controls.
 */
function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Uninitialized deferred');
  };
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

const option = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Kilogram',
  description: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies UnitNameOptionResponse;
const row = { ...option, code: 'KG' } satisfies UnitDto;
const page = {
  items: [option],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 1,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
} satisfies PaginatedListOfUnitNameOptionResponse;

const products = {
  items: [],
  metadata: { ...page.metadata, totalCount: 0, totalPages: 0 },
} satisfies PaginatedListOfInputProductResponse;

/**
 * Renders the page, because saving also validates the product links editor inside the dialog.
 * @returns Page members used by the write tests, settled after every dialog change.
 */
async function render() {
  const fixture = TestBed.createComponent(Units);
  const unit = fixture.componentInstance;
  await fixture.whenStable();
  return {
    form: unit['form'],
    error: unit['error'],
    latest: unit['latest'],
    selected: unit['selected'],
    saving: unit['saving'],
    versionReady: unit['versionReady'],
    create: async (): Promise<void> => {
      unit['create']();
      await fixture.whenStable();
    },
    open: async (id: string, edit: boolean): Promise<void> => {
      await unit['open'](id, edit);
      await fixture.whenStable();
    },
    save: unit['save'].bind(unit),
    compare: unit['compare'].bind(unit),
    accept: unit['acceptLatest'].bind(unit),
    retryDetail: unit['retryDetail'].bind(unit),
  };
}

describe('Units page behavior', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    unitsGetNameOptions: vi.fn(),
    unitsGetById: vi.fn(),
    unitsCreate: vi.fn(),
    unitsCreateByName: vi.fn(),
    unitsUpdate: vi.fn(),
    unitsUpdateStatus: vi.fn(),
  };
  beforeEach(() => {
    role.set('CooperativeRepresentative');
    vi.resetAllMocks();
    service.unitsGetNameOptions.mockResolvedValue(page);
    service.unitsGetById.mockResolvedValue(row);
    service.unitsCreate.mockResolvedValue({ id: row.id });
    service.unitsCreateByName.mockResolvedValue({ id: row.id });
    service.unitsUpdate.mockResolvedValue(undefined);
    service.unitsUpdateStatus.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogsService, useValue: service },
        { provide: UnitProductLookupService, useValue: { list: () => Promise.resolve(products) } },
        provideTranslateService({ lang: 'en' }),
        {
          provide: AuthService,
          useValue: { role, sessionState: signal('authenticated'), sessionEpoch: signal(1) },
        },
      ],
    });
  });
  it('loads current detail and sends only name, description and the opaque version when editing', async () => {
    const unit = await render();
    await unit.open(row.id, true);
    unit.form.controls.name.setValue(' New name ');
    await unit.save();
    expect(service.unitsUpdate).toHaveBeenCalledWith({
      id: row.id,
      body: { name: 'New name', description: null, rowVersion: row.rowVersion },
    });
    expect(service.unitsGetById).toHaveBeenCalledTimes(2);
    expect(unit.versionReady()).toBe(true);
    expect(unit.saving()).toBe(false);
  });
  it('keeps the draft on conflict and requires deliberate version acceptance before saving again', async () => {
    const unit = await render();
    await unit.open(row.id, true);
    unit.form.controls.name.setValue('My draft');
    service.unitsUpdate.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'Common.ConcurrencyConflict', traceId: 'trace' },
      }),
    );
    await unit.save();
    expect(unit.form.controls.name.value).toBe('My draft');
    expect(unit.error()?.conflict).toBe(true);
    expect(unit.versionReady()).toBe(false);
    await unit.save();
    expect(service.unitsUpdate).toHaveBeenCalledTimes(1);
    service.unitsGetById.mockResolvedValue({
      ...row,
      name: 'Other user',
      rowVersion: 'AAAAAAAAAAI=',
    });
    await unit.compare();
    expect(unit.form.controls.name.value).toBe('My draft');
    expect(unit.latest()?.name).toBe('Other user');
    unit.accept(true);
    expect(unit.selected()?.rowVersion).toBe('AAAAAAAAAAI=');
    expect(unit.form.controls.name.value).toBe('My draft');
    expect(unit.versionReady()).toBe(true);
  });
  it('blocks writes for owners even when handlers are invoked directly', async () => {
    role.set('OrchardOwner');
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    expect(unit.canWrite()).toBe(false);
    unit.create();
    expect(unit.visible()).toBe(false);
    await unit.open(row.id, true);
    await unit.save();
    await unit.statusDialog(option.id);
    expect(service.unitsCreateByName).not.toHaveBeenCalled();
    expect(service.unitsCreate).not.toHaveBeenCalled();
    expect(service.unitsUpdate).not.toHaveBeenCalled();
    expect(service.unitsGetById).not.toHaveBeenCalled();
  });
  it('ignores old list responses, resets filtering to page one and maps paginator indices', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    await unit.load();
    expect(unit.rows()).toEqual([option]);
    expect(unit.filterFields[0]).toMatchObject({
      labelKey: 'Search by name',
      placeholderKey: 'Search by name',
      maxLength: 100,
    });
    unit.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
    unit.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({ PageNumber: 3, PageSize: 50 });
    const old = deferred<PaginatedListOfUnitNameOptionResponse>();
    const recent = deferred<PaginatedListOfUnitNameOptionResponse>();
    service.unitsGetNameOptions
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(recent.promise);
    unit.filter({ values: { searchTerm: 'old' }, sort: null });
    unit.filter({ values: { searchTerm: 'new' }, sort: null });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'new',
    });
    recent.resolve({ ...page, items: [{ ...option, name: 'New result' }] });
    await recent.promise;
    old.resolve({ ...page, items: [{ ...option, name: 'Old result' }] });
    await old.promise;
    expect(unit.rows()[0]?.name).toBe('New result');
  });
  it('applies the selected product with the search, clears it and resets the default page', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    unit.paginate({ pageIndex: 0, pageSize: 50, first: 0 });
    const calls = service.unitsGetNameOptions.mock.calls.length;
    const product = { id: '22222222-2222-4222-8222-222222222222', name: 'NPK 16-16-8' };
    const values = { searchTerm: ' kg ' };
    unit.filterProduct.set(product);
    expect(service.unitsGetNameOptions).toHaveBeenCalledTimes(calls);
    unit.filter({ values, sort: null });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'kg',
      InputProductId: product.id,
    });
    await vi.waitFor(() => expect(unit.loading()).toBe(false));
    unit.filterProduct.set(null);
    unit.filter({ values, sort: null });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'kg',
    });
    unit.filter({ values: { searchTerm: ' ' }, sort: null });
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
    unit.resetFilters();
    expect(service.unitsGetNameOptions).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25 });
  });
  it('accepts empty PUT responses and distinguishes saved data from a failed follow-up read', async () => {
    const settlements = new Subject<SettlementState>();
    const toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MessageService, useValue: { add: toast } },
        { provide: LanguageService, useValue: { waitForSettlement: () => settlements } },
      ],
    });
    const unit = await render();
    await unit.open(row.id, true);
    service.unitsGetById.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    await unit.save();
    expect(toast).not.toHaveBeenCalled();
    settlements.next({ status: 'target-success', lang: 'en', requestId: 1 });
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      severity: 'success',
      summary: 'Changes saved.',
    });
    expect(unit.versionReady()).toBe(false);
    expect(unit.error()?.key).toBe('Requested resource not found.');
    service.unitsGetById.mockResolvedValue(row);
    await unit.retryDetail();
    expect(unit.versionReady()).toBe(true);
    expect(service.unitsUpdate).toHaveBeenCalledTimes(1);
  });
  it('creates by name without a code field, avoids duplicate pending submits, and maps Unit.NameAlreadyExists inline', async () => {
    const unit = await render();
    await unit.create();
    expect('code' in unit.form.controls).toBe(false);
    unit.form.patchValue({ name: ' Kilogram ', description: ' ' });
    const pending = deferred<{ id: string }>();
    service.unitsCreateByName.mockReturnValue(pending.promise);
    const saving = unit.save();
    const second = unit.save();
    expect(service.unitsCreateByName).toHaveBeenCalledTimes(1);
    pending.resolve({ id: row.id });
    await Promise.all([saving, second]);
    expect(service.unitsCreateByName).toHaveBeenCalledWith({
      body: { name: 'Kilogram', description: null, inputProductLinks: [] },
    });
    expect(service.unitsCreate).not.toHaveBeenCalled();
    expect(service.unitsGetById).toHaveBeenCalledWith({ id: row.id });

    await unit.create();
    unit.form.patchValue({ name: 'Kilogram', description: '' });
    service.unitsCreateByName.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'Unit.NameAlreadyExists' },
      }),
    );
    await unit.save();
    expect(unit.error()?.fields['name']).toBeTruthy();
  });
  it('uses false for deactivation and does not retry a stale status write', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    await unit.statusDialog(option.id);
    expect(service.unitsGetById).toHaveBeenCalledWith({ id: option.id });
    service.unitsUpdateStatus.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { errorCode: 'Common.ConcurrencyConflict' } }),
    );
    await unit.changeStatus();
    await unit.changeStatus();
    expect(service.unitsUpdateStatus).toHaveBeenCalledTimes(1);
    expect(service.unitsUpdateStatus).toHaveBeenCalledWith({
      id: row.id,
      body: { isActive: false, rowVersion: row.rowVersion },
    });
  });
});
