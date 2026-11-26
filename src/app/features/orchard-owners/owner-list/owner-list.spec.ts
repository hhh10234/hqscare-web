import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerList } from './owner-list';

class ListHarness extends OwnerList {
  readonly testing = {
    rows: this.rows,
    error: this.error,
    loadFailed: this.loadFailed,
    pageSize: this.pageSize,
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
});
