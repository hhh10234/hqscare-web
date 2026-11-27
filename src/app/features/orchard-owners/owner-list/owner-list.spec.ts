import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { OrchardOwnerDto } from '@api/models';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerList } from './owner-list';

class ListHarness extends OwnerList {
  readonly testing = {
    rows: this.rows,
    error: this.error,
    loadFailed: this.loadFailed,
    pageSize: this.pageSize,
    metadata: this.metadata,
    load: this.load.bind(this),
    paginate: this.paginate.bind(this),
    retry: this.retry.bind(this),
  };
}

const metadata = {
  pageNumber: 1,
  pageSize: 25,
  totalCount: 0,
  totalPages: 0,
  hasPreviousPage: false,
  hasNextPage: false,
};

describe('OwnerList', () => {
  const service = { list: vi.fn() };
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: Router;

  beforeEach(() => {
    vi.resetAllMocks();
    service.list.mockResolvedValue({ items: [], metadata });
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrchardOwnersService, useValue: service },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  it('loads page one with the default size', async () => {
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    await view.load();
    expect(service.list).toHaveBeenCalledWith({ PageNumber: 1, PageSize: 25 });
  });

  it('clears stale pagination metadata when the next request fails', async () => {
    service.list.mockResolvedValue({ items: [], metadata: { ...metadata, totalCount: 50 } });
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    await view.load();
    expect(view.metadata()?.totalCount).toBe(50);
    service.list.mockRejectedValue(new Error('Network unavailable'));
    await view.load();
    expect(view.rows()).toEqual([]);
    expect(view.metadata()).toBeNull();
    expect(view.loadFailed()).toBe(true);
  });

  it('rejects an invalid page query without calling the API, and retry resets it', async () => {
    query.next(convertToParamMap({ PageNumber: '0', PageSize: '7' }));
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    expect(service.list).not.toHaveBeenCalled();
    expect(view.loadFailed()).toBe(true);
    await view.retry();
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: {} }));
  });

  it('keeps the page index when only paging and restarts at page one when the size changes', async () => {
    const view = TestBed.runInInjectionContext(() => new ListHarness()).testing;
    await view.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { PageNumber: 3, PageSize: 25 } }),
    );
    await view.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { PageNumber: 1, PageSize: 50 } }),
    );
  });

  it('lists owners without an orchard and links only linked orchards to their detail page', async () => {
    const orchardId = '22222222-2222-4222-8222-222222222222';
    const owner: OrchardOwnerDto = {
      id: '11111111-1111-4111-8111-111111111111',
      username: 'owner01',
      fullName: 'Nguyen Van A',
      email: 'a@example.com',
      emailVerified: false,
      phoneNumber: '0912345678',
      role: 'OrchardOwner',
      isActive: true,
      effectiveStatus: 'Active',
      orchardId: null,
      orchardName: null,
      orchardAddress: null,
      createdAt: '2026-11-26T00:00:00Z',
      rowVersion: 'AAAAAAAAB9E=',
    };
    service.list.mockResolvedValue({
      items: [
        owner,
        { ...owner, id: '33333333-3333-4333-8333-333333333333', orchardId, orchardName: 'Vuon A' },
      ],
      metadata: { ...metadata, totalCount: 2, totalPages: 1 },
    });
    const fixture = TestBed.createComponent(OwnerList);
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing owner list');
    await vi.waitFor(() => expect(root.querySelectorAll('tbody tr')).toHaveLength(2));
    const links = Array.from(root.querySelectorAll('a')).filter((a) =>
      a.getAttribute('href')?.startsWith('/member-orchards/'),
    );
    expect(links.map((a) => a.getAttribute('href'))).toEqual([`/member-orchards/${orchardId}`]);
    expect(links[0]?.textContent).toContain('Vuon A');
    expect(root.textContent).toContain('No linked orchard');
  });
});
