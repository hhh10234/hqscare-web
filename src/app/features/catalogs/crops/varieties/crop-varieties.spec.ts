import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  CropCatalogVarietyPageResponse,
  CropCatalogVarietyResponse,
  FruitTypeResponse,
} from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { Select } from 'primeng/select';
import { filter, firstValueFrom } from 'rxjs';
import { VarietyDialog } from './components/variety-dialog/variety-dialog';
import { CatalogsService } from '@app/features/catalogs/services/catalogs.service';
import { CropVarieties } from './crop-varieties';

const MANGO = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Mango',
  status: 'Active',
  description: null,
  rowVersion: 'mango-version',
} satisfies FruitTypeResponse;
const GUAVA = {
  ...MANGO,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Guava',
  rowVersion: 'guava-version',
} satisfies FruitTypeResponse;
const SWEET = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Sweet mango',
  fruitTypeId: MANGO.id,
  status: 'Active',
} satisfies CropCatalogVarietyResponse;
const RIPE = {
  ...SWEET,
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Ripe mango',
  status: 'Inactive',
} satisfies CropCatalogVarietyResponse;
const CURSOR = 'opaque+/=';
const EMPTY_FILTERS = { SearchTerm: undefined, Status: undefined, FilterScope: undefined };

/**
 * Builds the transport response with the supplied opaque continuation.
 * @param items - Varieties returned by the server.
 * @param nextCursor - Opaque token, or null for the final batch.
 * @returns {CropCatalogVarietyPageResponse} One catalog batch.
 */
function batch(
  items: CropCatalogVarietyResponse[],
  nextCursor: string | null = null,
): CropCatalogVarietyPageResponse {
  return { items, metadata: { pageSize: 20, hasNextPage: nextCursor !== null, nextCursor } };
}

/**
 * Creates a delayed response whose request has already started.
 * @returns {{ promise: Promise<T>; resolve: (result: T) => void }} Handle for the pending server result.
 */
function deferred<T>(): { promise: Promise<T>; resolve: (result: T) => void } {
  let resolve: (result: T) => void = () => undefined;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

/**
 * Looks up a required element in the active route.
 * @param harness - Router fixture holding the current page.
 * @param selector - Selector of the element under test.
 * @returns {HTMLElement} Matching element in the route.
 */
function element(harness: RouterTestingHarness, selector: string): HTMLElement {
  const node = harness.routeNativeElement?.querySelector(selector);
  if (!(node instanceof HTMLElement)) throw new Error('Missing element: ' + selector);
  return node;
}

/**
 * Builds the deep link for the selected fruit type.
 * @param id - Fruit type route parameter.
 * @returns {string} Route used by the fixture.
 */
function path(id: string): string {
  return '/catalogs/crops/' + id + '/varieties';
}

describe('CropVarieties', () => {
  const role = signal('CooperativeRepresentative');
  const list = vi.fn<CatalogsService['cropCatalogGetVarieties']>();
  const typeDetail = vi.fn<CatalogsService['fruitTypesGetById']>();
  const varietyDetail = vi.fn<CatalogsService['varietiesGetById']>();
  const updateStatus = vi.fn<CatalogsService['varietiesUpdateStatus']>();
  const listTypes = vi.fn<CatalogsService['cropCatalogGetFruitTypes']>();

  beforeEach(() => {
    role.set('CooperativeRepresentative');
    vi.resetAllMocks();
    typeDetail.mockImplementation(async ({ id }) => (id === MANGO.id ? MANGO : GUAVA));
    list.mockResolvedValue(batch([]));
    varietyDetail.mockResolvedValue({
      ...SWEET,
      fruitTypeName: MANGO.name,
      description: null,
      rowVersion: 'version',
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'catalogs/crops/:fruitTypeId/varieties', component: CropVarieties },
        ]),
        provideTranslateService({
          lang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: AuthService,
          useValue: { role, sessionState: signal('authenticated'), sessionEpoch: signal(1) },
        },
        {
          provide: CatalogsService,
          useValue: {
            cropCatalogGetVarieties: list,
            cropCatalogGetFruitTypes: listTypes,
            fruitTypesGetById: typeDetail,
            varietiesGetById: varietyDetail,
            varietiesUpdateStatus: updateStatus,
          },
        },
      ],
    });
  });

  /**
   * Opens the dedicated page directly, including when the parent was never visited.
   * @param url - Internal child URL to load, including optional query parameters.
   * @returns {Promise<RouterTestingHarness>} Stable route fixture.
   */
  async function render(url = path(MANGO.id)): Promise<RouterTestingHarness> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, CropVarieties);
    await harness.fixture.whenStable();
    return harness;
  }

  it('loads only the route ID and exposes an empty group with a bound create dialog', async () => {
    const harness = await render(path(GUAVA.id));
    expect(typeDetail).toHaveBeenCalledExactlyOnceWith({ id: GUAVA.id });
    expect(list).toHaveBeenCalledExactlyOnceWith({
      ...EMPTY_FILTERS,
      FruitTypeId: GUAVA.id,
      PageSize: 20,
      Cursor: undefined,
    });
    expect(listTypes).not.toHaveBeenCalled();
    expect(element(harness, 'h1').textContent).toContain('Varieties for Guava');
    expect(element(harness, '[data-crop-varieties]').textContent).toContain('No varieties found.');
    element(harness, '[data-crop-create-variety="' + GUAVA.id + '"] button').click();
    await harness.fixture.whenStable();
    expect(
      harness.routeNativeElement?.querySelector<HTMLInputElement>('#variety-dialog-parent')?.value,
    ).toBe(GUAVA.name);
    expect(
      harness.routeNativeElement?.querySelector<HTMLInputElement>('#variety-dialog-parent')
        ?.readOnly,
    ).toBe(true);
  });

  it('rejects a malformed deep link without issuing catalog requests', async () => {
    const harness = await render(path('not-a-record-id'));
    expect(harness.routeNativeElement?.textContent).toContain('Requested resource not found.');
    expect(element(harness, '[data-crop-back]').getAttribute('href')).toBe('/catalogs/crops');
    expect(typeDetail).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(listTypes).not.toHaveBeenCalled();
  });

  it('shows a pending first batch without flashing the empty state', async () => {
    const first = deferred<CropCatalogVarietyPageResponse>();
    list.mockReturnValueOnce(first.promise);
    const harness = await render();
    const loadingRegion = element(harness, '[data-crop-variety-results]');
    expect(loadingRegion.getAttribute('aria-busy')).toBe('true');
    expect(loadingRegion.querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(loadingRegion.textContent).not.toContain('No varieties found.');

    first.resolve(batch([SWEET]));
    // The cursor state consumes the service response before Angular renders the settled result.
    await expect
      .poll(() => element(harness, '[data-crop-variety-results]').textContent)
      .toContain(SWEET.name);
    const settledRegion = element(harness, '[data-crop-variety-results]');
    expect(settledRegion.querySelector('[role="status"]')).toBeNull();
    expect(settledRegion.getAttribute('aria-busy')).toBe('false');
  });

  it('uses an opaque cursor on scrolling, suppresses overlap, and retries the failed append', async () => {
    const pending = deferred<CropCatalogVarietyPageResponse>();
    const failure = new HttpErrorResponse({ status: 500, error: { traceId: 'append-trace' } });
    list
      .mockResolvedValueOnce(batch([SWEET], CURSOR))
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(batch([SWEET, RIPE], 'final-cursor'))
      .mockResolvedValueOnce(batch([RIPE], 'final-cursor'));
    const harness = await render();
    const viewport = element(harness, '[data-crop-varieties] .app-table-viewport');
    Object.defineProperties(viewport, {
      scrollHeight: { configurable: true, value: 400 },
      clientHeight: { configurable: true, value: 200 },
      scrollTop: { configurable: true, writable: true, value: 100 },
    });

    viewport.dispatchEvent(new Event('scroll'));
    expect(list).toHaveBeenCalledTimes(1);
    viewport.scrollTop = 160;
    viewport.dispatchEvent(new Event('scroll'));
    viewport.dispatchEvent(new Event('scroll'));
    element(harness, '[data-crop-more]').click();
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenNthCalledWith(2, {
      ...EMPTY_FILTERS,
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: CURSOR,
    });

    pending.resolve(batch([], 'failed-cursor'));
    await pending.promise;
    await harness.fixture.whenStable();
    viewport.dispatchEvent(new Event('scroll'));
    await harness.fixture.whenStable();
    expect(element(harness, '[data-crop-variety-error]').textContent).not.toContain('append-trace');
    expect(element(harness, '[data-crop-varieties]').textContent).toContain(SWEET.name);
    viewport.dispatchEvent(new Event('scroll'));
    expect(list).toHaveBeenCalledTimes(3);

    const more = element(harness, '[data-crop-more]');
    expect(more.textContent?.trim()).toBe('Retry');
    more.click();
    await harness.fixture.whenStable();
    expect(list).toHaveBeenNthCalledWith(4, {
      ...EMPTY_FILTERS,
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: 'failed-cursor',
    });
    expect(element(harness, '[data-crop-varieties]').querySelectorAll('tbody tr')).toHaveLength(2);
    const lastButton = element(harness, '[data-crop-more]');
    lastButton.focus();
    lastButton.click();
    await harness.fixture.whenStable();
    expect(list).toHaveBeenLastCalledWith({
      ...EMPTY_FILTERS,
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: 'final-cursor',
    });
    expect(harness.routeNativeElement?.querySelector('[data-crop-more]')).toBeNull();
    expect(lastButton.ownerDocument.activeElement).toBe(
      element(harness, '[data-crop-variety-results]'),
    );
    viewport.dispatchEvent(new Event('scroll'));
    expect(list).toHaveBeenCalledTimes(5);
  });

  it('discards old responses when one navigation changes both parent and filters', async () => {
    const oldType = deferred<FruitTypeResponse>();
    const oldRows = deferred<CropCatalogVarietyPageResponse>();
    typeDetail.mockReturnValueOnce(oldType.promise);
    list
      .mockReturnValueOnce(oldRows.promise)
      .mockResolvedValueOnce(batch([{ ...RIPE, fruitTypeId: GUAVA.id, name: 'Guava variety' }]));
    const harness = await render(path(MANGO.id) + '?SearchTerm=Sweet');
    await harness.navigateByUrl(
      path(GUAVA.id) + '?VarietySearchTerm=Guava&VarietyStatus=Inactive',
      CropVarieties,
    );
    await harness.fixture.whenStable();
    expect(list.mock.calls).toEqual([
      [
        {
          FruitTypeId: MANGO.id,
          PageSize: 20,
          Cursor: undefined,
          SearchTerm: 'Sweet',
          Status: undefined,
          FilterScope: undefined,
        },
      ],
      [
        {
          FruitTypeId: GUAVA.id,
          PageSize: 20,
          Cursor: undefined,
          SearchTerm: 'Guava',
          Status: 'Inactive',
          FilterScope: 'Variety',
        },
      ],
    ]);

    oldType.resolve(MANGO);
    oldRows.resolve(batch([SWEET], CURSOR));
    await Promise.all([oldType.promise, oldRows.promise]);
    await harness.fixture.whenStable();
    expect(element(harness, 'h1').textContent).toContain('Varieties for Guava');
    expect(element(harness, '[data-crop-varieties]').textContent).toContain('Guava variety');
    expect(harness.routeNativeElement?.textContent).not.toContain(SWEET.name);
    expect(harness.routeNativeElement?.querySelector('[data-crop-more]')).toBeNull();
  });

  it('applies and resets child filters without changing the original parent return link', async () => {
    const parentQuery = 'SearchTerm=Sweet&Status=Active&FilterScope=Variety&PageNumber=2';
    const harness = await render(path(MANGO.id) + '?' + parentQuery + '#results');
    const router = TestBed.inject(Router);
    const appFilter: AppFilterComponent = harness.routeDebugElement?.query(
      By.directive(AppFilterComponent),
    ).componentInstance;
    expect(element(harness, '#crop-varieties-search').getAttribute('type')).toBe('text');

    let navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    appFilter.filterApply.emit({
      values: { searchTerm: ' Ripe ', status: 'Inactive' },
      sort: null,
    });
    await navigation;
    await harness.fixture.whenStable();
    expect(list).toHaveBeenLastCalledWith({
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: undefined,
      SearchTerm: 'Ripe',
      Status: 'Inactive',
      FilterScope: 'Variety',
    });
    expect(router.url).toContain('VarietySearchTerm=Ripe&VarietyStatus=Inactive');
    expect(element(harness, '[data-crop-back]').getAttribute('href')).toBe(
      '/catalogs/crops?' + parentQuery + '#results',
    );

    navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    appFilter.filterReset.emit({ values: {}, sort: null });
    await navigation;
    await harness.fixture.whenStable();
    expect(list).toHaveBeenLastCalledWith({
      ...EMPTY_FILTERS,
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: undefined,
    });
    expect(element(harness, '[data-crop-back]').getAttribute('href')).toBe(
      '/catalogs/crops?' + parentQuery + '#results',
    );
    expect(typeDetail).toHaveBeenCalledOnce();
  });

  it('omits the variety status column and keeps the other actions', async () => {
    list.mockResolvedValueOnce(batch([SWEET, RIPE]));
    const harness = await render();
    const table = element(harness, '[data-crop-varieties]');
    expect(table.querySelectorAll('thead th')).toHaveLength(3);
    expect(table.querySelector('thead')?.textContent).not.toContain('Status');
    expect(table.querySelector('tbody tr')?.children).toHaveLength(3);
    expect(table.querySelector('[role="switch"], .pi-sync')).toBeNull();
    expect(table.querySelectorAll('[data-crop-edit-variety]')).toHaveLength(2);
  });

  it('resumes a variety only after confirmation and reloads its own group', async () => {
    list
      .mockResolvedValueOnce(batch([RIPE]))
      .mockResolvedValueOnce(batch([{ ...RIPE, status: 'Active' }]));
    varietyDetail.mockResolvedValueOnce({
      ...RIPE,
      fruitTypeName: MANGO.name,
      description: null,
      rowVersion: 'v2',
    });
    const harness = await render();
    const dialog: VarietyDialog = harness.routeDebugElement?.query(
      By.directive(VarietyDialog),
    ).componentInstance;
    await dialog.statusDialog(RIPE.id, true);
    await harness.fixture.whenStable();
    expect(varietyDetail).toHaveBeenCalledExactlyOnceWith({ id: RIPE.id });
    expect(updateStatus).not.toHaveBeenCalled();
    const confirm = element(harness, '.app-dialog-footer p-button:last-child button');
    expect(confirm.textContent).toContain('Resume use');
    confirm.click();
    await harness.fixture.whenStable();
    expect(updateStatus).toHaveBeenCalledExactlyOnceWith({
      id: RIPE.id,
      body: { isActive: true, rowVersion: 'v2' },
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ FruitTypeId: MANGO.id }));
    expect(element(harness, '[data-crop-varieties] tbody').textContent).toContain(RIPE.name);
  });

  it('keeps the status filter, tooltips and read-only details for the owner', async () => {
    role.set('OrchardOwner');
    list.mockResolvedValueOnce(batch([SWEET, RIPE]));
    const harness = await render();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'Currently in use': 'Đang sử dụng',
      'No longer in use': 'Ngừng sử dụng',
      'View details': 'Xem chi tiết',
      'View details for {{name}}': 'Xem chi tiết {{name}}',
      'Back to crop catalog': 'Trở về Danh mục cây trồng',
    });
    translate.use('vi');
    await harness.fixture.whenStable();
    const view = element(harness, '[data-crop-view-variety="' + SWEET.id + '"] button');
    expect(view.getAttribute('aria-label')).toBe('Xem chi tiết ' + SWEET.name);
    view.dispatchEvent(new FocusEvent('focus'));
    expect(view.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe('Xem chi tiết');
    view.dispatchEvent(new FocusEvent('blur'));
    expect(view.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();

    const control = harness.routeDebugElement?.query(By.directive(Select)).injector.get(Select);
    expect(control?.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Đang sử dụng', value: 'Active' }),
        expect.objectContaining({ label: 'Ngừng sử dụng', value: 'Inactive' }),
      ]),
    );
    expect(element(harness, '[data-crop-varieties]').textContent).not.toContain('Ngừng sử dụng');
    const back = element(harness, '[data-crop-back]');
    expect(back.getAttribute('aria-label')).toBe('Trở về Danh mục cây trồng');
    if (!(back instanceof HTMLAnchorElement)) throw new Error('Missing native back link');
    expect(back.getAttribute('href')).toBe(ROUTE_LINKS.crops.router);
    expect(back.tabIndex).toBe(0);
    expect(
      [back, ...back.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
        (control) => control.tabIndex >= 0,
      ),
    ).toEqual([back]);
    back.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(back.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe(
      'Trở về Danh mục cây trồng',
    );
    back.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect(back.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();
    back.dispatchEvent(new FocusEvent('focus'));
    expect(back.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe(
      'Trở về Danh mục cây trồng',
    );
    back.dispatchEvent(new FocusEvent('blur'));
    expect(back.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();

    back.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    back.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    expect(back.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }))).toBe(
      true,
    );
    expect(back.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();
    back.dispatchEvent(new MouseEvent('mouseenter'));
    back.dispatchEvent(new FocusEvent('focus'));
    expect(back.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();
    expect(
      harness.routeNativeElement?.querySelector(
        '[data-crop-create-variety], [data-crop-edit-variety], [data-crop-varieties] [role="switch"]',
      ),
    ).toBeNull();
    view.click();
    await harness.fixture.whenStable();
    expect(varietyDetail).toHaveBeenCalledExactlyOnceWith({ id: SWEET.id });
    expect(
      harness.routeNativeElement?.querySelector<HTMLInputElement>('#variety-dialog-edit-name')
        ?.readOnly,
    ).toBe(true);
    translate.setTranslation('en', {});
    translate.use('en');
    await harness.fixture.whenStable();
    expect(element(harness, '[data-crop-varieties]').textContent).not.toContain('No longer in use');
  });

  it('refreshes only the variety list after a write and hides stale detail fields on a later failure', async () => {
    list.mockResolvedValueOnce(batch([SWEET], CURSOR)).mockResolvedValueOnce(batch([RIPE]));
    const harness = await render();
    const dialog: VarietyDialog = harness.routeDebugElement?.query(
      By.directive(VarietyDialog),
    ).componentInstance;
    const field = '#variety-dialog-edit-name';
    expect(harness.routeNativeElement?.querySelector('[data-crop-edit-variety]')).not.toBeNull();
    await dialog.open(SWEET.id, true);
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector<HTMLInputElement>(field)?.value).toBe(
      SWEET.name,
    );

    let fail: (reason: unknown) => void = () => undefined;
    varietyDetail.mockReturnValueOnce(
      new Promise<never>((_resolve, reject) => {
        fail = reject;
      }),
    );
    const pending = dialog.open(RIPE.id, true);
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector(field)).toBeNull();
    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent).toContain(
      'Loading',
    );
    fail(new HttpErrorResponse({ status: 404, error: { traceId: 'detail-trace' } }));
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector(field)).toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain('Reload record');
    expect(harness.routeNativeElement?.textContent).not.toContain('detail-trace');

    dialog.changed.emit(GUAVA.id);
    expect(list).toHaveBeenCalledOnce();
    dialog.changed.emit(MANGO.id);
    await harness.fixture.whenStable();
    expect(typeDetail).toHaveBeenCalledOnce();
    expect(listTypes).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({
      ...EMPTY_FILTERS,
      FruitTypeId: MANGO.id,
      PageSize: 20,
      Cursor: undefined,
    });
    expect(element(harness, '[data-crop-varieties]').textContent).toContain(RIPE.name);
    expect(element(harness, '[data-crop-varieties]').textContent).not.toContain(SWEET.name);
  });
});
