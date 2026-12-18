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
import { Location, registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { BehaviorSubject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { PaginatedListOfMemberOrchardDetailResponse as PaginatedListOfMemberOrchardDetailDto } from '@api/models';
import { MemberOrchardsGetPaged$Params } from '@api/fn/member-orchards/member-orchards-get-paged';
import { MemberOrchardsService } from './services/member-orchards.service';
import { OrchardEntry } from './orchard-entry';

class EntryHarness extends OrchardEntry {
  readonly testing = {
    id: this.id,
    invalid: this.invalidId,
    detailOrchardId: this.detailOrchardId,
    open: this.open.bind(this),
    rows: this.rows,
    metadata: this.metadata,
    loading: this.loading,
    failed: this.loadFailed,
    error: this.error,
    filterInitialValues: this.filterInitialValues,
    changeFilterStatus: this.changeFilterStatus.bind(this),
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
  it('applies the trimmed draft on status selection and clear with one request per change', async () => {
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
    const draft = { searchTerm: ' New ', status: 'Inactive' };
    const calls = service.list.mock.calls.length;
    await entry.changeFilterStatus({ values: draft, valid: true, dirty: true, sort: null });
    expect(service.list).toHaveBeenCalledTimes(calls);
    await entry.changeFilterStatus({
      values: { ...draft, status: 'Active' },
      valid: true,
      dirty: true,
      sort: null,
    });
    expect(service.list).toHaveBeenCalledTimes(calls + 1);
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'New',
      Status: 'Active',
    });
    expect(entry.filterInitialValues()['searchTerm']).toBe('New');
    await entry.changeFilterStatus({
      values: { searchTerm: ' Cleared ', status: null },
      valid: true,
      dirty: true,
      sort: null,
    });
    expect(service.list).toHaveBeenCalledTimes(calls + 2);
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 50,
      SearchTerm: 'Cleared',
    });
  });
  it('blocks status submission for an invalid name and keeps further typing as a draft', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    await entry.changeFilterStatus({
      values: { searchTerm: 'x'.repeat(101), status: 'Active' },
      valid: false,
      dirty: true,
      sort: null,
    });
    const corrected = { searchTerm: ' Corrected ', status: 'Active' };
    await entry.changeFilterStatus({ values: corrected, valid: true, dirty: true, sort: null });
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
    await entry.filter({ values: corrected, sort: null });
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'Corrected',
      Status: 'Active',
    });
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
    await entry.filter({ values: { searchTerm: 'old' }, sort: null });
    await entry.filter({ values: { searchTerm: 'recent' }, sort: null });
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
    query.next(convertToParamMap({ SearchTerm: ['one', 'two'], Status: 'invalid' }));
    expect(service.list).not.toHaveBeenCalled();
    expect(entry.error()?.key).toBe('Invalid list filters. Reset the filters and try again.');
    await entry.reset();
    expect(service.list).toHaveBeenCalledExactlyOnceWith({ PageNumber: 1, PageSize: 25 });
    expect(entry.error()).toBeNull();
    const count = service.list.mock.calls.length;
    await entry.filter({ values: { searchTerm: 'x'.repeat(101) }, sort: null });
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
  it('validates manual IDs and opens detail modal on submit', async () => {
    const entry = TestBed.runInInjectionContext(() => new EntryHarness()).testing;
    entry.id.setValue('../auth/login');
    await entry.open();
    expect(entry.invalid()).toBe(true);
    expect(entry.detailOrchardId()).toBeNull();
    entry.id.setValue(row.id);
    await entry.open();
    expect(entry.invalid()).toBe(false);
    expect(entry.detailOrchardId()).toBe(row.id);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

describe('Orchard list rendered navigation', () => {
  it('renders orchard actions and applies filters through the controls and browser history', async ({
    onTestFinished,
  }) => {
    if (!HTMLElement.prototype.scrollIntoView) {
      const prototype = HTMLElement.prototype;
      const originalDescriptor = Object.getOwnPropertyDescriptor(prototype, 'scrollIntoView');
      Object.defineProperty(prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
      onTestFinished(() => {
        if (originalDescriptor) {
          Object.defineProperty(prototype, 'scrollIntoView', originalDescriptor);
        } else {
          Reflect.deleteProperty(prototype, 'scrollIntoView');
        }
      });
    }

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
        provideRouter([{ path: 'member-management/member-orchards', component: OrchardEntry }]),
        provideTranslateService({ lang: 'en' }),
        { provide: MemberOrchardsService, useValue: { list } },
      ],
    });
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const harness = await RouterTestingHarness.create(
      '/member-management/member-orchards?PageNumber=2&PageSize=25&SearchTerm=ORCH&Status=Active&view=keep#results',
    );
    await list.mock.results[0]?.value;
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing routed list');
    const bodyText = root.querySelector('tbody')?.textContent ?? '';
    expect(bodyText).toContain(row.orchardName);
    expect(root.textContent).not.toContain('ORCH-1');
    expect(root.textContent).not.toContain('Waiting for the orchard list API.');

    const viewBtn = Array.from(root.querySelectorAll('tbody button')).find((b) =>
      b.textContent?.includes('View'),
    );
    expect(viewBtn).toBeDefined();
    expect(viewBtn?.getAttribute('tabindex')).not.toBe('-1');

    const registerBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Register orchard'),
    );
    expect(registerBtn).toBeDefined();
    expect(registerBtn?.getAttribute('tabindex')).not.toBe('-1');
    expect(registerBtn?.type).toBe('button');
    expect(registerBtn?.closest('app-filter form')).not.toBeNull();

    const search = root.querySelector<HTMLInputElement>('app-filter #orchard-search');
    const apply = root.querySelector<HTMLButtonElement>('app-filter button[type="submit"]');
    if (!search || !apply) throw new Error('Missing shared orchard filters');
    expect(search.value).toBe('ORCH');
    expect(search.maxLength).toBe(100);
    const calls = list.mock.calls.length;
    search.value = ' New ';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await harness.fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(calls);

    const status = root.querySelector<HTMLElement>('#orchard-status');
    if (!status) throw new Error('Missing orchard status control');
    status.click();
    await harness.fixture.whenStable();
    const inactive = Array.from(document.querySelectorAll<HTMLElement>('li[role="option"]')).find(
      (option) => option.textContent?.trim() === 'Inactive',
    );
    if (!inactive) throw new Error('Missing Inactive status option');
    inactive.click();
    await harness.fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(calls + 1);
    expect(list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'New',
      Status: 'Inactive',
    });
    expect(search.value).toBe('New');

    search.value = ' Next ';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(list).toHaveBeenCalledTimes(calls + 1);
    const clear = root.querySelector('p-select [data-pc-section="clearicon"]');
    if (!clear) throw new Error('Missing orchard status clear control');
    clear.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await harness.fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(calls + 2);
    expect(list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25, SearchTerm: 'Next' });
    const url = router.parseUrl(router.url);
    expect(url.queryParamMap.get('Status')).toBeNull();
    expect(url.queryParamMap.get('view')).toBe('keep');
    expect(url.fragment).toBe('results');

    location.back();
    await vi.waitFor(() => expect(search.value).toBe('New'));
    expect(list).toHaveBeenCalledTimes(calls + 3);
    expect(list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'New',
      Status: 'Inactive',
    });
    location.forward();
    await vi.waitFor(() => expect(search.value).toBe('Next'));
    expect(list).toHaveBeenCalledTimes(calls + 4);
    expect(list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25, SearchTerm: 'Next' });

    search.value = ' Enter ';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    expect(search.dispatchEvent(enter)).toBe(true);
    // A synthetic Enter does not perform the browser's default implicit form submission.
    const form = search.form;
    if (!form) throw new Error('Missing orchard filter form');
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(calls + 5);
    expect(list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25, SearchTerm: 'Enter' });

    search.value = ' Button ';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    apply.click();
    await harness.fixture.whenStable();
    expect(list).toHaveBeenCalledTimes(calls + 6);
    expect(list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25, SearchTerm: 'Button' });

    const reset = Array.from(root.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent?.trim() === 'Reset',
    );
    if (!reset) throw new Error('Missing orchard filter reset');
    reset.click();
    await harness.fixture.whenStable();
    expect(search.value).toBe('');
    expect(list).toHaveBeenCalledTimes(calls + 7);
    expect(list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25 });
  });
});
