import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationExtras,
  Router,
  provideRouter,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { BehaviorSubject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { PaginatedListOfMemberOrchardDetailDto } from '@api/models';
import { MemberOrchardsGetPaged$Params } from '@api/fn/member-orchards/member-orchards-get-paged';
import { MemberOrchardsService } from '../services/member-orchards.service';
import { OrchardEntry } from './orchard-entry';

class EntryHarness extends OrchardEntry {
  readonly testing = {
    id: this.id,
    invalid: this.invalidId,
    open: this.open.bind(this),
    rows: this.rows,
    metadata: this.metadata,
    loading: this.loading,
    failed: this.loadFailed,
    error: this.error,
    search: this.search,
    status: this.status,
    filter: this.filter.bind(this),
    reset: this.reset.bind(this),
    paginate: this.paginate.bind(this),
    load: this.load.bind(this),
  };
}

/**
 * Creates a controlled backend response to test stale request ordering.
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
  orchardName: 'Orchard',
  address: 'Address',
  approximateArea: null,
  contactInformation: null,
  status: 'Active',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies PaginatedListOfMemberOrchardDetailDto['items'][number];
const page = {
  items: [row],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 76,
    totalPages: 4,
    hasNextPage: true,
    hasPreviousPage: false,
  },
} satisfies PaginatedListOfMemberOrchardDetailDto;

describe('Member orchard paginated list', () => {
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const service = {
    list: vi.fn<
      (params: MemberOrchardsGetPaged$Params) => Promise<PaginatedListOfMemberOrchardDetailDto>
    >(),
  };
  const router = {
    navigate: vi.fn<(commands: unknown[], extras?: NavigationExtras) => Promise<boolean>>(),
  };
  beforeEach(() => {
    query = new BehaviorSubject(convertToParamMap({}));
    vi.resetAllMocks();
    service.list.mockResolvedValue(page);
    router.navigate.mockImplementation(async (commands, extras) => {
      if (commands.length === 0) query.next(convertToParamMap(extras?.queryParams ?? {}));
      return true;
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: MemberOrchardsService, useValue: service },
      ],
    });
  });
  it('loads a page on entry and uses backend metadata rather than counting visible rows', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await service.list.mock.results[0]?.value;
    expect(service.list).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 25 });
    expect(entry.rows()).toEqual([row]);
    expect(entry.metadata()?.totalCount).toBe(76);
    expect(entry.metadata()?.totalPages).toBe(4);
    expect(entry.loading()).toBe(false);
  });
  it('restores URL filters, resets page on search/status changes and omits empty criteria', async () => {
    query.next(
      convertToParamMap({
        PageNumber: '3',
        PageSize: '50',
        SearchTerm: 'ORCH',
        Status: 'Inactive',
      }),
    );
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 3,
      PageSize: 50,
      SearchTerm: 'ORCH',
      Status: 'Inactive',
    });
    entry.search.setValue(' New ');
    entry.status.setValue('Active');
    await entry.filter();
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'New',
      Status: 'Active',
    });
    entry.search.setValue(' ');
    entry.status.setValue('');
    await entry.filter();
    expect(service.list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
  });
  it('maps zero-based pages, resets on page-size change and blocks offset overflow', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await entry.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(service.list).toHaveBeenLastCalledWith({ PageNumber: 3, PageSize: 25 });
    await entry.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 50 });
    const count = service.list.mock.calls.length;
    await entry.paginate({ pageIndex: 2147483647, pageSize: 50, first: 0 });
    await entry.paginate({ pageIndex: -1, pageSize: 25, first: 0 });
    expect(service.list).toHaveBeenCalledTimes(count);
  });
  it('keeps the latest search results when responses arrive out of order', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await entry.load();
    const old = deferred<PaginatedListOfMemberOrchardDetailDto>();
    const recent = deferred<PaginatedListOfMemberOrchardDetailDto>();
    service.list.mockReturnValueOnce(old.promise).mockReturnValueOnce(recent.promise);
    entry.search.setValue('old');
    await entry.filter();
    entry.search.setValue('recent');
    await entry.filter();
    recent.resolve({ ...page, items: [{ ...row, orchardName: 'Latest' }] });
    await recent.promise;
    old.resolve({ ...page, items: [{ ...row, orchardName: 'Stale' }] });
    await old.promise;
    expect(entry.rows()[0]?.orchardName).toBe('Latest');
    expect(entry.loading()).toBe(false);
  });
  it('distinguishes failed reads from empty success and allows a retry', async () => {
    service.list.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { errorCode: 'Common.PageNumber.OutOfRange', traceId: 'trace' },
      }),
    );
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await entry.load();
    expect(entry.error()?.traceId).toBe('trace');
    expect(entry.loading()).toBe(false);
    service.list.mockResolvedValue({
      ...page,
      items: [],
      metadata: { ...page.metadata, pageNumber: 7 },
    });
    await entry.load();
    expect(entry.error()).toBeNull();
    expect(entry.rows()).toEqual([]);
    expect(entry.metadata()?.pageNumber).toBe(7);
  });
  it('rejects invalid URL queries without calling the API and recovers by resetting', async () => {
    query.next(convertToParamMap({ PageNumber: '2147483647', PageSize: '50' }));
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    expect(service.list).not.toHaveBeenCalled();
    expect(entry.error()?.key).toBe('Invalid list filters. Reset the filters and try again.');
    await entry.reset();
    expect(service.list).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 25 });
    entry.search.setValue('x'.repeat(101));
    const count = service.list.mock.calls.length;
    await entry.filter();
    expect(service.list).toHaveBeenCalledTimes(count);
  });
  it('retains an explicit failed state when a global toast already owns the error', async () => {
    service.list.mockRejectedValue(new HandledHttpError({ status: 500 }));
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await entry.load();
    expect(entry.failed()).toBe(true);
    expect(entry.error()).toBeNull();
    service.list.mockResolvedValue({ ...page, items: [] });
    await entry.load();
    expect(entry.failed()).toBe(false);
    expect(entry.rows()).toEqual([]);
  });
  it('validates manual IDs and preserves query context when opening details', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    entry.id.setValue('../auth/login');
    await entry.open();
    expect(entry.invalid()).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
    entry.id.setValue(row.id);
    await entry.open();
    expect(router.navigate).toHaveBeenCalledWith(['/member-orchards/' + row.id], {
      queryParamsHandling: 'preserve',
    });
  });
});

describe('Orchard list rendered navigation', () => {
  it('renders backend rows and preserves current filters in registration and detail links', async () => {
    registerLocaleData(localeVi, 'vi');
    const list = vi
      .fn<
        (params: MemberOrchardsGetPaged$Params) => Promise<PaginatedListOfMemberOrchardDetailDto>
      >()
      .mockResolvedValue({
        ...page,
        metadata: { ...page.metadata, pageNumber: 2, hasPreviousPage: true },
      });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'member-orchards', component: OrchardEntry }]),
        provideTranslateService({ lang: 'en' }),
        { provide: MemberOrchardsService, useValue: { list } },
      ],
    });
    const harness = await RouterTestingHarness.create(
      '/member-orchards?PageNumber=2&PageSize=25&SearchTerm=ORCH&Status=Active',
    );
    await list.mock.results[0]?.value;
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing routed list');
    const bodyText = root.querySelector('tbody')?.textContent ?? '';
    expect(bodyText).toContain(row.orchardName);
    expect(root.textContent).not.toContain('ORCH-1');
    expect(root.textContent).not.toContain('Waiting for the orchard list API.');
    const detail = root.querySelector('a[href*="/member-orchards/' + row.id + '"]');
    const registration = root.querySelector('a[href*="/member-orchards/register"]');
    for (const anchor of [detail, registration]) {
      expect(anchor).not.toBeNull();
      const href = anchor?.getAttribute('href');
      if (!href) throw new Error('Missing orchard link');
      const url = new URL(href, 'http://localhost');
      expect(url.searchParams.get('PageNumber')).toBe('2');
      expect(url.searchParams.get('SearchTerm')).toBe('ORCH');
      expect(url.searchParams.get('Status')).toBe('Active');
      expect(anchor?.getAttribute('tabindex')).not.toBe('-1');
    }
  });
});
