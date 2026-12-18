import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import {
  UnitResponse as UnitDto,
  PaginatedListOfUnitResponse as PaginatedListOfUnitDto,
} from '@api/models';
import { CatalogsService } from '../services/catalogs.service';
import { Units } from './units';

class UnitsHarness extends Units {
  readonly testing = {
    rows: this.rows,
    metadata: this.metadata,
    form: this.form,
    status: this.status,
    captureFilterDraft: this.captureFilterDraft.bind(this),
    clearFilterStatus: this.clearFilterStatus.bind(this),
    resetFilters: this.resetFilters.bind(this),
    latest: this.latest,
    selected: this.selected,
    error: this.error,
    notice: this.notice,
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

const row = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'KG',
  name: 'Kilogram',
  description: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies UnitDto;
const page = {
  items: [row],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 1,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
} satisfies PaginatedListOfUnitDto;

describe('Units page behavior', () => {
  const role = signal<string | null>('CooperativeRepresentative');
  const service = {
    unitsGetPaged: vi.fn(),
    unitsGetById: vi.fn(),
    unitsCreate: vi.fn(),
    unitsCreateByName: vi.fn(),
    unitsUpdate: vi.fn(),
    unitsUpdateStatus: vi.fn(),
  };
  beforeEach(() => {
    role.set('CooperativeRepresentative');
    vi.resetAllMocks();
    service.unitsGetPaged.mockResolvedValue(page);
    service.unitsGetById.mockResolvedValue(row);
    service.unitsCreate.mockResolvedValue({ id: row.id });
    service.unitsCreateByName.mockResolvedValue({ id: row.id });
    service.unitsUpdate.mockResolvedValue(undefined);
    service.unitsUpdateStatus.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogsService, useValue: service },
        { provide: AuthService, useValue: { role, sessionState: signal('authenticated') } },
      ],
    });
  });
  it('loads current detail and sends only name, description and the opaque version when editing', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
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
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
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
    await unit.statusDialog(row);
    expect(service.unitsCreateByName).not.toHaveBeenCalled();
    expect(service.unitsCreate).not.toHaveBeenCalled();
    expect(service.unitsUpdate).not.toHaveBeenCalled();
    expect(service.unitsGetById).not.toHaveBeenCalled();
  });
  it('ignores old list responses, resets filtering to page one and maps paginator indices', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    await unit.load();
    unit.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
    unit.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({ PageNumber: 3, PageSize: 50 });
    const old = deferred<PaginatedListOfUnitDto>();
    const recent = deferred<PaginatedListOfUnitDto>();
    service.unitsGetPaged.mockReturnValueOnce(old.promise).mockReturnValueOnce(recent.promise);
    unit.filter({ values: { searchTerm: 'old' }, sort: null });
    unit.filter({ values: { searchTerm: 'new' }, sort: null });
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'new',
    });
    recent.resolve({ ...page, items: [{ ...row, name: 'New result' }] });
    await recent.promise;
    old.resolve({ ...page, items: [{ ...row, name: 'Old result' }] });
    await old.promise;
    expect(unit.rows()[0]?.name).toBe('New result');
  });
  it('applies a catalog status on search, clears it explicitly and resets the default page', () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    unit.paginate({ pageIndex: 0, pageSize: 50, first: 0 });
    const calls = service.unitsGetPaged.mock.calls.length;
    unit.status.setValue('Active');
    const values = { searchTerm: ' kg ' };
    unit.captureFilterDraft({ values, valid: true, dirty: true, sort: null });
    expect(service.unitsGetPaged).toHaveBeenCalledTimes(calls);
    unit.filter({ values, sort: null });
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'kg',
      Status: 'Active',
    });
    unit.clearFilterStatus();
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'kg',
    });
    unit.resetFilters();
    expect(service.unitsGetPaged).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25 });
  });
  it('accepts empty PUT responses and distinguishes saved data from a failed follow-up read', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    await unit.open(row.id, true);
    service.unitsGetById.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    await unit.save();
    expect(unit.notice()).toBe('Changes saved.');
    expect(unit.versionReady()).toBe(false);
    expect(unit.error()?.key).toBe('Requested resource not found.');
    service.unitsGetById.mockResolvedValue(row);
    await unit.retryDetail();
    expect(unit.versionReady()).toBe(true);
    expect(service.unitsUpdate).toHaveBeenCalledTimes(1);
    expect(service.unitsUpdate).toHaveBeenCalledTimes(1);
  });
  it('creates by name without a code field, avoids duplicate pending submits, and maps Unit.NameAlreadyExists inline', async () => {
    const unit = TestBed.runInInjectionContext(() => new UnitsHarness()).testing;
    unit.create();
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
      body: { name: 'Kilogram', description: null },
    });
    expect(service.unitsCreate).not.toHaveBeenCalled();
    expect(service.unitsGetById).toHaveBeenCalledWith({ id: row.id });

    unit.create();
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
    await unit.statusDialog(row);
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
