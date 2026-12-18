import { ComponentFixture, TestBed } from '@angular/core/testing';
import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, NavigationExtras, Router } from '@angular/router';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { PaginatedListOfInputProductResponse as PaginatedListOfInputProductDto } from '@api/models/paginated-list-of-input-product-response';
import { InputProductsGetPaged$Params } from '@api/fn/input-products/input-products-get-paged';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { LanguageService } from '@core/i18n/language.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { providePrimeNG } from 'primeng/config';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import { InputProductsService } from '@app/features/supplies/input-campaigns/services/input-products.service';
import { InputProducts } from './input-products';

registerLocaleData(localeVi);

declare const require: (id: 'fs') => { readFileSync: (file: string, encoding: string) => string };

/**
 * Loads the actual flat Vietnamese catalog without weakening the runtime type boundary.
 * @returns {Record<string, string>} Validated text translations.
 */
function translations(): Record<string, string> {
  const raw: unknown = JSON.parse(require('fs').readFileSync('public/i18n/vi.json', 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid catalog');
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

class ProductHarness extends InputProducts {
  readonly testing = {
    form: this.form,
    query: this.query,
    invalid: this.invalidQuery,
    rows: this.rows,
    metadata: this.metadata,
    loading: this.loading,
    failed: this.loadFailed,
    failure: this.failure,
    load: this.load.bind(this),
    filter: this.filter.bind(this),
    reset: this.reset.bind(this),
    paginate: this.paginate.bind(this),
    open: this.openDetail.bind(this),
    close: this.closeDetail.bind(this),
    retry: this.retryDetail.bind(this),
    detail: this.detail,
    detailFailure: this.detailFailure,
    detailLoading: this.detailLoading,
    visible: this.dialogVisible,
    fieldError: this.fieldError.bind(this),
    valid: this.sessionValid,
  };
}

/**
 * Creates a controllable response for request ordering tests.
 * @returns {{promise: Promise<T>, resolve: (value: T) => void, reject: (reason: unknown) => void}} Deferred controls.
 */
function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Uninitialized deferred');
  };
  let reject: (reason: unknown) => void = () => {
    throw new Error('Uninitialized deferred');
  };
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const row: InputProductDto = {
  id: '11111111-1111-4111-8111-111111111111',
  productName: 'NPK 16-16-8',
  category: 'Fertilizer',
  purchasePackage: '25 kg bag',
  rowVersion: '+/8AAQIDBAU=',
  brand: null,
  manufacturer: null,
  activeIngredient: null,
  status: 'Active',
};
const second: InputProductDto = {
  ...row,
  id: '22222222-2222-4222-8222-222222222222',
  productName: 'Second product',
  status: 'Inactive',
};
const page: PaginatedListOfInputProductDto = {
  items: [row],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 76,
    totalPages: 4,
    hasPreviousPage: false,
    hasNextPage: true,
  },
};

describe('Input product catalog page', () => {
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let auth: {
    sessionState: ReturnType<typeof signal<SessionState>>;
    sessionEpoch: ReturnType<typeof signal<number>>;
    role: ReturnType<typeof signal<string | null>>;
  };
  const service = {
    list: vi.fn<
      (params: InputProductsGetPaged$Params) => Promise<PaginatedListOfInputProductDto>
    >(),
    detail: vi.fn<(id: string) => Promise<InputProductDto>>(),
  };
  const router = {
    navigate: vi.fn<(commands: unknown[], extras?: NavigationExtras) => Promise<boolean>>(),
  };
  beforeEach(() => {
    query = new BehaviorSubject(convertToParamMap({}));
    auth = {
      sessionState: signal<SessionState>('authenticated'),
      sessionEpoch: signal(1),
      role: signal<string | null>('OrchardOwner'),
    };
    vi.resetAllMocks();
    vi.stubGlobal('matchMedia', (media: string): MediaQueryList => ({
      media,
      matches: false,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    service.list.mockResolvedValue(page);
    service.detail.mockResolvedValue(row);
    router.navigate.mockImplementation(async (_commands, extras) => {
      query.next(convertToParamMap(extras?.queryParams ?? {}));
      return true;
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        providePrimeNG({ theme: { preset: AppPreset } }),
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
        { provide: AuthService, useValue: auth },
        { provide: LanguageService, useValue: { currentLang: signal('vi') } },
        { provide: InputProductsService, useValue: service },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  /**
   * Instantiates state logic in the real Angular injection context.
   * @returns {ProductHarness['testing']} State and handlers exposed only by the test subclass.
   */
  function view() {
    return TestBed.runInInjectionContext(() => new ProductHarness()).testing;
  }

  it('loads server metadata and restores filters from the URL', async () => {
    query.next(
      convertToParamMap({
        PageNumber: '3',
        PageSize: '50',
        SearchTerm: ' NPK ',
        Category: ' Fertilizer ',
        Status: 'Inactive',
      }),
    );
    const v = view();
    await service.list.mock.results[0]?.value;
    expect(service.list).toHaveBeenCalledWith({
      PageNumber: 3,
      PageSize: 50,
      SearchTerm: 'NPK',
      Category: 'Fertilizer',
      Status: 'Inactive',
    });
    expect(v.rows()).toEqual([row]);
    expect(v.metadata()?.totalCount).toBe(76);
    expect(v.loading()).toBe(false);
  });
  it('resets page on filter and size changes and validates typed filters', async () => {
    query.next(convertToParamMap({ PageNumber: '3', PageSize: '25' }));
    const v = view();
    v.form.patchValue({ searchTerm: ' NPK ', category: ' Fertilizer ', status: 'Active' });
    await v.filter();
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'NPK',
      Category: 'Fertilizer',
      Status: 'Active',
    });
    await v.paginate({ pageIndex: 2, pageSize: 25, first: 50 });
    expect(service.list.mock.lastCall?.[0].PageNumber).toBe(3);
    await v.paginate({ pageIndex: 2, pageSize: 50, first: 100 });
    expect(service.list.mock.lastCall?.[0]).toMatchObject({ PageNumber: 1, PageSize: 50 });
    const calls = service.list.mock.calls.length;
    await v.paginate({ pageIndex: 2147483647, pageSize: 50, first: 0 });
    await v.paginate({ pageIndex: -1, pageSize: 25, first: 0 });
    await v.paginate({ pageIndex: 0, pageSize: 20, first: 0 });
    v.form.controls.searchTerm.setValue('x'.repeat(101));
    await v.filter();
    expect(v.fieldError('searchTerm')).toBe('This value is too long.');
    expect(service.list).toHaveBeenCalledTimes(calls);
    await v.reset();
    expect(service.list).toHaveBeenLastCalledWith({ PageNumber: 1, PageSize: 25 });
  });
  it('blocks invalid URLs, supports recovery, and restores Back/Forward query changes', async () => {
    query.next(convertToParamMap({ PageNumber: '0' }));
    const v = view();
    expect(service.list).not.toHaveBeenCalled();
    expect(v.invalid()).toBe(true);
    await v.load();
    expect(service.list).not.toHaveBeenCalled();
    await v.reset();
    expect(v.invalid()).toBe(false);
    query.next(convertToParamMap({ PageNumber: '4', Category: 'Seeds' }));
    expect(service.list).toHaveBeenLastCalledWith({
      PageNumber: 4,
      PageSize: 25,
      Category: 'Seeds',
    });
    query.next(convertToParamMap({ PageNumber: '2' }));
    expect(v.form.controls.category.value).toBe('');
    expect(service.list.mock.lastCall?.[0].PageNumber).toBe(2);
  });
  it('explicitly reloads unchanged filters without depending on a router emission', async () => {
    const v = view();
    await service.list.mock.results[0]?.value;
    await v.filter();
    expect(service.list).toHaveBeenCalledTimes(2);
  });
  it('ignores older list success, failure and finally while the latest query is pending', async () => {
    const first = deferred<PaginatedListOfInputProductDto>();
    const latest = deferred<PaginatedListOfInputProductDto>();
    service.list.mockReturnValueOnce(first.promise).mockReturnValueOnce(latest.promise);
    const v = view();
    v.form.controls.searchTerm.setValue('New');
    await v.filter();
    first.reject(new HttpErrorResponse({ status: 500 }));
    await first.promise.catch(() => undefined);
    expect(v.loading()).toBe(true);
    expect(v.failed()).toBe(false);
    latest.resolve({ ...page, items: [second] });
    await latest.promise;
    expect(v.rows()).toEqual([second]);
    expect(v.loading()).toBe(false);
    const old = deferred<PaginatedListOfInputProductDto>();
    service.list.mockReturnValueOnce(old.promise);
    const pending = v.load();
    await v.filter();
    old.resolve(page);
    await pending;
    expect(v.rows()).toEqual([row]);
  });
  it('does not replace the latest list with a slow successful response', async () => {
    const old = deferred<PaginatedListOfInputProductDto>();
    service.list.mockReturnValueOnce(old.promise);
    const v = view();
    service.list.mockResolvedValue({ ...page, items: [second] });
    v.form.controls.searchTerm.setValue('Second');
    await v.filter();
    await service.list.mock.results[1]?.value;
    old.resolve(page);
    await old.promise;
    expect(v.rows()).toEqual([second]);
  });
  it('retains failed state and field errors after a globally handled 400, then retries', async () => {
    service.list.mockRejectedValueOnce(
      new HandledHttpError({
        status: 400,
        problem: {
          traceId: 't',
          validationErrors: [{ field: 'category', code: 'InputProduct.Category.TooLong' }],
        },
      }),
    );
    const v = view();
    await service.list.mock.results[0]?.value.catch(() => undefined);
    expect(v.failed()).toBe(true);
    expect(v.metadata()).toBeNull();
    expect(v.fieldError('category')).toBe('This value is too long.');
    expect(v.failure()?.traceId).toBe('t');
    v.form.controls.category.setValue('New');
    expect(v.fieldError('category')).toBeNull();
    await v.load();
    expect(v.failed()).toBe(false);
    expect(v.rows()).toEqual([row]);
  });
  it('keeps a successful empty result distinct from an error', async () => {
    service.list.mockResolvedValueOnce({
      ...page,
      items: [],
      metadata: { ...page.metadata, totalCount: 0, totalPages: 0 },
    });
    const v = view();
    await service.list.mock.results[0]?.value;
    expect(v.failed()).toBe(false);
    expect(v.metadata()?.totalCount).toBe(0);
  });
  it('loads fresh detail and discards responses for a different or closed dialog', async () => {
    const v = view();
    const old = deferred<InputProductDto>();
    const latest = deferred<InputProductDto>();
    service.detail.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise);
    const a = v.open(row.id);
    const b = v.open(second.id);
    old.resolve(row);
    await a;
    expect(v.detail()).toBeNull();
    expect(v.detailLoading()).toBe(true);
    latest.resolve(second);
    await b;
    expect(v.detail()).toEqual(second);
    const close = deferred<InputProductDto>();
    service.detail.mockReturnValueOnce(close.promise);
    const c = v.open(row.id);
    v.close();
    close.resolve(row);
    await c;
    expect(v.detail()).toBeNull();
    expect(v.visible()).toBe(false);
  });
  it('shows detail not-found with retry and validates IDs before HTTP', async () => {
    const v = view();
    await v.open('../invalid');
    expect(service.detail).not.toHaveBeenCalled();
    expect(v.detailFailure()?.key).toBe('Enter a valid record ID.');
    service.detail.mockRejectedValueOnce(
      new HandledHttpError({ status: 404, problem: { traceId: 'not-found' } }),
    );
    await v.open(row.id);
    expect(v.detailFailure()?.notFound).toBe(true);
    expect(v.detailLoading()).toBe(false);
    await v.retry();
    expect(v.detail()).toEqual(row);
    v.close();
    const calls = service.detail.mock.calls.length;
    await v.retry();
    expect(service.detail).toHaveBeenCalledTimes(calls);
  });
  it.each(['epoch', 'role', 'state', 'destroy'])(
    'discards list and detail results after %s invalidation',
    async (kind) => {
      const list = deferred<PaginatedListOfInputProductDto>();
      const detail = deferred<InputProductDto>();
      service.list.mockReturnValueOnce(list.promise);
      service.detail.mockReturnValueOnce(detail.promise);
      const v = view();
      const pending = v.open(row.id);
      if (kind === 'epoch') auth.sessionEpoch.set(2);
      if (kind === 'role') auth.role.set('CooperativeRepresentative');
      if (kind === 'state') auth.sessionState.set('anonymous');
      if (kind === 'destroy') TestBed.resetTestingModule();
      list.resolve(page);
      detail.resolve(row);
      await list.promise;
      await pending;
      expect(v.rows()).toEqual([]);
      expect(v.detail()).toBeNull();
      if (kind !== 'destroy') expect(v.valid()).toBe(false);
    },
  );

  /**
   * Renders the actual page template using the production component definition.
   * @returns {Promise<ComponentFixture<InputProducts>>} Settled component fixture.
   */
  async function render(): Promise<ComponentFixture<InputProducts>> {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', translations());
    await firstValueFrom(translate.use('vi'));
    const fixture = TestBed.createComponent(InputProducts);
    await fixture.whenStable();
    return fixture;
  }
  it('renders the table with server count, associated filter labels and an accessible detail action', async () => {
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Danh mục vật tư');
    expect(root.textContent).toContain('76 vật tư');
    expect(root.textContent).toContain(row.productName);
    const filter = root.querySelector('app-filter');
    expect(filter?.querySelector('label[for="input-product-search"]')).not.toBeNull();
    expect(filter?.querySelector<HTMLInputElement>('#input-product-search')?.maxLength).toBe(100);
    expect(filter?.querySelector<HTMLInputElement>('#input-product-category')?.maxLength).toBe(50);
    expect(root.querySelector('input#input-product-search')?.getAttribute('aria-invalid')).toBe(
      'false',
    );
    const button = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Xem chi tiết NPK 16-16-8"]',
    );
    expect(button).not.toBeNull();
    expect(button?.tabIndex).toBe(0);
    button?.click();
    await fixture.whenStable();
    expect(service.detail).toHaveBeenCalledWith(row.id);
    expect(root.textContent).toContain('Chưa cung cấp');
    const close = root.querySelector<HTMLButtonElement>('button[aria-label="Đóng"]');
    close?.click();
    await fixture.whenStable();
    fixture.destroy();
  });
  it('renders invalid URL and server failures without a success-empty message', async () => {
    query.next(convertToParamMap({ PageNumber: '0' }));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Bộ lọc không hợp lệ. Vui lòng đặt lại bộ lọc và thử lại.');
    expect(root.querySelector('app-table')).toBeNull();
    service.list.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    query.next(convertToParamMap({}));
    await fixture.whenStable();
    expect(root.querySelector('p-message')).not.toBeNull();
    expect(root.textContent).not.toContain('Chưa có vật tư');
  });
  it('keeps its table through first load, filtered empty and reset using the applied URL', async () => {
    const pending = deferred<PaginatedListOfInputProductDto>();
    query.next(convertToParamMap({ SearchTerm: 'missing' }));
    service.list.mockReturnValueOnce(pending.promise);
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table');
    expect(table?.getAttribute('data-loading-mode')).toBe('skeleton');
    expect(table?.querySelector('thead')).not.toBeNull();
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain('Không tìm thấy vật tư phù hợp');
    expect(service.list).toHaveBeenCalledExactlyOnceWith({
      PageNumber: 1,
      PageSize: 25,
      SearchTerm: 'missing',
    });
    pending.resolve({
      ...page,
      items: [],
      metadata: {
        ...page.metadata,
        pageNumber: 1,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await vi.waitFor(() =>
      expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
        'Không tìm thấy vật tư phù hợp',
      ),
    );
    expect(root.querySelector('app-table')).toBe(table);
    expect(root.querySelector('app-pagination button')).toBeNull();
    const reset = Array.from(root.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent?.trim() === 'Đặt lại',
    );
    expect(reset).toBeDefined();
    reset?.click();
    await vi.waitFor(() => expect(table?.textContent).toContain(row.productName));
    expect(root.querySelector('app-table')).toBe(table);
    expect(service.list).toHaveBeenNthCalledWith(2, { PageNumber: 1, PageSize: 25 });
    expect(root.querySelector('app-filter [appFilterActions]')).toBeNull();
  });

  it('renders an empty catalog without invented inventory or management actions', async () => {
    service.list.mockResolvedValueOnce({
      ...page,
      items: [],
      metadata: { ...page.metadata, totalCount: 0, totalPages: 0 },
    });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Chưa có vật tư');
    expect(root.textContent).not.toContain('Create product');
  });
});
