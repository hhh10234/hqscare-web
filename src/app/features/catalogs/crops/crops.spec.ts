import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PendingTasks, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import {
  CropCatalogFruitTypeResponse,
  PaginatedListOfCropCatalogFruitTypeResponse,
} from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { filter, firstValueFrom } from 'rxjs';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { FruitTypeDialog } from './components/fruit-type-dialog/fruit-type-dialog';
import { VarietyDialog } from './varieties/components/variety-dialog/variety-dialog';
import { CatalogsService } from '../services/catalogs.service';
import { CropVarieties } from './varieties/crop-varieties';
import { Crops } from './crops';

const A = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Mango',
  status: 'Active',
  varietyCount: 8,
  hasMatchingVarieties: false,
} satisfies CropCatalogFruitTypeResponse;
const B = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Guava',
  status: 'Inactive',
  varietyCount: 0,
  hasMatchingVarieties: false,
} satisfies CropCatalogFruitTypeResponse;
const filters = { SearchTerm: undefined, Status: undefined, FilterScope: undefined };

/**
 * Creates a generated parent response for the catalog fixture.
 * @param items - Fruit types returned on the requested page.
 * @param totalCount - Full count reported by the server.
 * @returns {PaginatedListOfCropCatalogFruitTypeResponse} Parent page for the service stub.
 */
function typePage(
  items: CropCatalogFruitTypeResponse[],
  totalCount = items.length,
): PaginatedListOfCropCatalogFruitTypeResponse {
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

/**
 * Keeps mocked reads visible to Angular stability, as the real HttpClient does.
 * @param read - Service response whose settlement must precede rendering assertions.
 * @returns {Promise<T>} The unchanged response or rejection after releasing the pending task.
 */
function trackRead<T>(read: Promise<T>): Promise<T> {
  const finish = TestBed.inject(PendingTasks).add();
  // Preserve the original promise so navigation cannot settle between a wrapper and its consumer.
  void read.then(finish, finish);
  return read;
}

describe('Crops', () => {
  const listTypes = vi.fn<CatalogsService['cropCatalogGetFruitTypes']>();
  const listVarieties = vi.fn<CatalogsService['cropCatalogGetVarieties']>();
  const role = signal('CooperativeRepresentative');
  const catalog = {
    /**
     * Registers a parent-page HTTP substitute with Angular stability.
     * @param params - Generated parent-page query.
     * @returns {Promise<PaginatedListOfCropCatalogFruitTypeResponse>} The mocked parent response.
     */
    cropCatalogGetFruitTypes: (
      params: Parameters<CatalogsService['cropCatalogGetFruitTypes']>[0],
    ) => trackRead(listTypes(params)),
    cropCatalogGetVarieties: listVarieties,
    fruitTypesGetById: vi.fn<CatalogsService['fruitTypesGetById']>(),
    fruitTypesUpdateStatus: vi.fn<CatalogsService['fruitTypesUpdateStatus']>(),
    fruitTypesGetPaged: vi.fn<CatalogsService['fruitTypesGetPaged']>(),
  };

  beforeEach(() => {
    role.set('CooperativeRepresentative');
    vi.resetAllMocks();
    listTypes.mockResolvedValue(typePage([A, B]));
    TestBed.configureTestingModule({
      imports: [Crops],
      providers: [
        provideRouter([
          { path: 'catalogs/crops', component: Crops },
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
        { provide: CatalogsService, useValue: catalog },
      ],
    });
  });

  /**
   * Creates the catalog with test-owned read functions and runs the first render.
   * @returns {Promise<ComponentFixture<Crops>>} Catalog fixture after initial settlement.
   */
  async function render(): Promise<ComponentFixture<Crops>> {
    const fixture = TestBed.createComponent(Crops);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  /**
   * Returns the button belonging to a test selector or fails at the missing control.
   * @param root - Catalog or group element.
   * @param selector - Selector of the expected native button.
   * @returns {HTMLButtonElement} Button to exercise.
   */
  function button(root: HTMLElement, selector: string): HTMLButtonElement {
    const control = root.querySelector(selector);
    if (!(control instanceof HTMLButtonElement)) throw new Error('Missing button: ' + selector);
    return control;
  }

  it('renders a pending parent read before displaying its settled data', async () => {
    let resolveTypes: (value: PaginatedListOfCropCatalogFruitTypeResponse) => void = () =>
      undefined;
    listTypes.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveTypes = resolve;
      }),
    );
    const fixture = TestBed.createComponent(Crops);
    const root: HTMLElement = fixture.nativeElement;
    TestBed.tick();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(root.querySelector('[data-crop-list-varieties]')).toBeNull();
    expect(listVarieties).not.toHaveBeenCalled();

    resolveTypes(typePage([A]));
    await fixture.whenStable();
    expect(root.querySelector('[role="status"]')).toBeNull();
    expect(root.querySelector('[data-crop-types]')?.textContent).toContain(A.name);
  });

  it('uses numbered pages of 12, renders server counts, and starts no child or picker reads', async () => {
    listTypes.mockResolvedValueOnce(typePage([A, B], 14));
    listTypes.mockResolvedValueOnce(typePage([{ ...B, name: 'Second page' }], 14));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(listTypes).toHaveBeenCalledExactlyOnceWith({
      ...filters,
      FruitTypeId: undefined,
      PageNumber: 1,
      PageSize: 12,
    });
    const guava = root.querySelector('[data-crop-list-varieties="' + B.id + '"]')?.closest('tr');
    expect(guava?.textContent).toMatch(/Guava\s*0/);
    expect(listVarieties).not.toHaveBeenCalled();
    expect(catalog.fruitTypesGetPaged).not.toHaveBeenCalled();

    const paginator: AppPaginationComponent = fixture.debugElement.query(
      By.directive(AppPaginationComponent),
    ).componentInstance;
    paginator.pageChange.emit({ pageIndex: 1, pageSize: 12, first: 12 });
    await fixture.whenStable();
    expect(listTypes).toHaveBeenLastCalledWith({
      ...filters,
      FruitTypeId: undefined,
      PageNumber: 2,
      PageSize: 12,
    });
    expect(root.textContent).toContain('Second page');
    expect(listVarieties).not.toHaveBeenCalled();
  });

  it('opens only the projected picker without applying filters and makes it inert on close', async () => {
    catalog.fruitTypesGetPaged.mockResolvedValue({ items: [], metadata: typePage([]).metadata });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const toggle = button(root, '[data-crop-filter-toggle]');
    const panel = root.querySelector('#crop-catalog-type-panel');
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(panel?.id);
    expect(panel?.querySelector('app-fruit-type-picker')).toBeNull();
    expect(catalog.fruitTypesGetPaged).not.toHaveBeenCalled();

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel?.hasAttribute('inert')).toBe(false);
    expect(panel?.querySelector('app-fruit-type-picker')).not.toBeNull();
    expect(catalog.fruitTypesGetPaged).toHaveBeenCalledExactlyOnceWith({
      PageNumber: 1,
      PageSize: 20,
    });
    expect(listTypes).toHaveBeenCalledTimes(1);
    expect(listVarieties).not.toHaveBeenCalled();

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel?.hasAttribute('inert')).toBe(true);
    expect(listTypes).toHaveBeenCalledTimes(1);
  });

  it('clears a legacy scope on apply and restores the parent filters through history without loading varieties', async () => {
    listTypes.mockResolvedValue(typePage([{ ...A, hasMatchingVarieties: true }], 14));
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const original =
      '/catalogs/crops?SearchTerm=Sweet&Status=Active&FilterScope=Variety&PageNumber=2#results';
    await harness.navigateByUrl(original, Crops);
    await harness.fixture.whenStable();
    const appFilter: AppFilterComponent = harness.routeDebugElement?.query(
      By.directive(AppFilterComponent),
    ).componentInstance;
    let navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    appFilter.filterApply.emit({
      values: { searchTerm: ' Mango ', status: 'Inactive' },
      sort: null,
    });
    await navigation;
    await harness.fixture.whenStable();
    const applied = '/catalogs/crops?SearchTerm=Mango&Status=Inactive#results';
    expect(router.url).toBe(applied);
    expect(listTypes).toHaveBeenLastCalledWith({
      PageNumber: 1,
      PageSize: 12,
      FruitTypeId: undefined,
      SearchTerm: 'Mango',
      Status: 'Inactive',
      FilterScope: undefined,
    });
    navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    location.back();
    await navigation;
    await harness.fixture.whenStable();
    expect(router.url).toBe(original);
    expect(listTypes).toHaveBeenLastCalledWith(
      expect.objectContaining({ PageNumber: 2, FilterScope: 'Variety' }),
    );

    navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    location.forward();
    await navigation;
    await harness.fixture.whenStable();
    expect(router.url).toBe(applied);
    expect(listTypes).toHaveBeenLastCalledWith(
      expect.objectContaining({ PageNumber: 1, FilterScope: undefined }),
    );
    expect(listVarieties).not.toHaveBeenCalled();
  });

  it('omits the fruit type status column and keeps the other actions', async () => {
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('[data-crop-types]');
    expect(table?.querySelectorAll('thead th')).toHaveLength(4);
    expect(table?.querySelector('thead')?.textContent).not.toContain('Status');
    expect(table?.querySelector('tbody tr')?.children).toHaveLength(4);
    expect(table?.querySelector('[role="switch"], .pi-sync')).toBeNull();
    expect(table?.querySelectorAll('[data-crop-edit-type]')).toHaveLength(2);
  });

  it('keeps the saved status when the confirmation dialog is cancelled', async () => {
    catalog.fruitTypesGetById.mockResolvedValue({ ...A, description: null, rowVersion: 'v1' });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const dialog: FruitTypeDialog = fixture.debugElement.query(
      By.directive(FruitTypeDialog),
    ).componentInstance;
    await dialog.statusDialog(A.id, false);
    await fixture.whenStable();
    expect(catalog.fruitTypesGetById).toHaveBeenCalledExactlyOnceWith({ id: A.id });
    expect(root.querySelector('.app-dialog-body')?.textContent).toContain('Stop using');
    button(root, '.app-dialog-footer p-button:first-child button').click();
    await fixture.whenStable();
    expect(catalog.fruitTypesUpdateStatus).not.toHaveBeenCalled();
  });

  it('refreshes a stale type without proposing or saving the opposite change', async () => {
    const inactive = { ...A, status: B.status };
    catalog.fruitTypesGetById.mockResolvedValue({
      ...inactive,
      description: null,
      rowVersion: 'v2',
    });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    listTypes.mockResolvedValueOnce(typePage([inactive]));
    const dialog: FruitTypeDialog = fixture.debugElement.query(
      By.directive(FruitTypeDialog),
    ).componentInstance;
    await dialog.statusDialog(A.id, false);
    await fixture.whenStable();
    expect(listTypes).toHaveBeenCalledTimes(2);
    expect(root.querySelector('.app-dialog-footer')).toBeNull();
    expect(root.querySelector('[data-crop-types] tbody')?.textContent).toContain(A.name);
    expect(catalog.fruitTypesUpdateStatus).not.toHaveBeenCalled();
  });

  it('translates the status filter without showing statuses in the fruit type table', async () => {
    role.set('OrchardOwner');
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'Currently in use': 'Đang sử dụng',
      'No longer in use': 'Ngừng sử dụng',
    });
    translate.use('vi');
    await fixture.whenStable();
    const statuses = fixture.debugElement.query(By.directive(Select)).injector.get(Select);
    expect(statuses.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Đang sử dụng', value: 'Active' }),
        expect.objectContaining({ label: 'Ngừng sử dụng', value: 'Inactive' }),
      ]),
    );
    const table = root.querySelector('[data-crop-types]');
    expect(table?.textContent).not.toContain('Đang sử dụng');
    expect(table?.textContent).not.toContain('Ngừng sử dụng');

    translate.setTranslation('en', {});
    translate.use('en');
    await fixture.whenStable();
    expect(statuses.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Currently in use', value: 'Active' }),
        expect.objectContaining({ label: 'No longer in use', value: 'Inactive' }),
      ]),
    );
    expect(table?.textContent).not.toContain('Currently in use');
    expect(table?.textContent).not.toContain('No longer in use');
  });

  it('refreshes the parent count after a variety write without making a child read', async () => {
    listTypes.mockResolvedValueOnce(typePage([A, B]));
    listTypes.mockResolvedValueOnce(typePage([A, { ...B, varietyCount: 1 }]));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    button(root, '[data-crop-create-variety="' + B.id + '"] button').click();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('#variety-dialog-parent')?.value).toBe(B.name);
    const modal: VarietyDialog = fixture.debugElement.query(
      By.directive(VarietyDialog),
    ).componentInstance;
    modal.changed.emit(B.id);
    await fixture.whenStable();
    expect(listTypes).toHaveBeenCalledTimes(2);
    expect(listVarieties).not.toHaveBeenCalled();
    const guava = root.querySelector('[data-crop-list-varieties="' + B.id + '"]')?.closest('tr');
    expect(guava?.textContent).toMatch(/Guava\s*1/);
  });

  it('lets an orchard owner open varieties and read type details without write controls', async () => {
    role.set('OrchardOwner');
    catalog.fruitTypesGetById.mockResolvedValue({
      id: A.id,
      name: A.name,
      status: A.status,
      description: null,
      rowVersion: 'version',
    });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    expect(
      root.querySelector(
        '[data-crop-create-type], [data-crop-create-variety], [data-crop-edit-type], [data-crop-types] [role="switch"], [data-crop-edit-variety]',
      ),
    ).toBeNull();
    button(root, '[data-crop-view-type="' + A.id + '"] button').click();
    await fixture.whenStable();
    expect(catalog.fruitTypesGetById).toHaveBeenCalledExactlyOnceWith({ id: A.id });
    expect(root.querySelector<HTMLInputElement>('#fruit-type-dialog-edit-name')?.readOnly).toBe(
      true,
    );
    expect(root.querySelector('[data-crop-list-varieties="' + A.id + '"]')).not.toBeNull();
  });

  it('opens Guava on touch without showing a tooltip or activating the Mango create control', async () => {
    listVarieties.mockResolvedValue({
      items: [],
      metadata: { pageSize: 20, hasNextPage: false, nextCursor: null },
    });
    catalog.fruitTypesGetById.mockResolvedValue({
      id: B.id,
      name: B.name,
      status: B.status,
      description: null,
      rowVersion: 'version',
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(ROUTE_LINKS.crops.router, Crops);
    await harness.fixture.whenStable();
    const link = harness.routeNativeElement?.querySelector(
      '[data-crop-list-varieties="' + B.id + '"]',
    );
    if (!(link instanceof HTMLAnchorElement)) throw new Error('Missing Guava varieties link');
    const guavaUrl = ROUTE_LINKS.cropVarieties.router.replace(':fruitTypeId', B.id);
    expect(link.getAttribute('href')).toBe(guavaUrl);
    expect(link.tabIndex).toBe(0);
    expect(
      [link, ...link.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
        (control) => control.tabIndex >= 0,
      ),
    ).toEqual([link]);
    link.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe(
      'View variety list',
    );
    link.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();

    const mangoCreate = harness.routeNativeElement?.querySelector(
      '[data-crop-create-variety="' + A.id + '"] button',
    );
    if (!(mangoCreate instanceof HTMLButtonElement)) throw new Error('Missing Mango create button');
    const create = vi.fn();
    mangoCreate.addEventListener('click', create);
    link.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    link.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    expect(link.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }))).toBe(
      true,
    );
    expect(link.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();
    link.dispatchEvent(new MouseEvent('mouseenter'));
    link.dispatchEvent(new FocusEvent('focus'));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();

    const router = TestBed.inject(Router);
    const navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    link.dispatchEvent(
      new PointerEvent('click', { pointerType: 'touch', bubbles: true, cancelable: true }),
    );
    await navigation;
    await harness.fixture.whenStable();
    expect(create).not.toHaveBeenCalled();
    expect(router.url).toBe(guavaUrl);
    expect(listVarieties).toHaveBeenCalledExactlyOnceWith({
      ...filters,
      FruitTypeId: B.id,
      PageSize: 20,
      Cursor: undefined,
    });
  });

  it('keeps deep variety matches on the parent page until the accessible list link is used', async () => {
    listTypes.mockResolvedValue(typePage([{ ...A, hasMatchingVarieties: true }], 25));
    listVarieties.mockResolvedValue({
      items: [],
      metadata: { pageSize: 20, hasNextPage: false, nextCursor: null },
    });
    catalog.fruitTypesGetById.mockResolvedValue({
      id: A.id,
      name: A.name,
      status: A.status,
      description: null,
      rowVersion: 'version',
    });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const original =
      '/catalogs/crops?SearchTerm=Sweet&Status=Active&FilterScope=Variety&PageNumber=2#results';
    await harness.navigateByUrl(original, Crops);
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    const link = root?.querySelector<HTMLAnchorElement>(
      '[data-crop-list-varieties="' + A.id + '"]',
    );
    if (!link) throw new Error('Missing varieties link');
    expect(root?.querySelectorAll('thead tr')).toHaveLength(1);
    expect(root?.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(root?.querySelector('[data-crop-varieties]')).toBeNull();
    expect(listTypes).toHaveBeenCalledExactlyOnceWith({
      PageNumber: 2,
      PageSize: 12,
      FruitTypeId: undefined,
      SearchTerm: 'Sweet',
      Status: 'Active',
      FilterScope: 'Variety',
    });
    expect(listVarieties).not.toHaveBeenCalled();
    expect(link.getAttribute('aria-label')).toBe('View variety list');
    const viewHost = root?.querySelector('[data-crop-view-type="' + A.id + '"]');
    expect(viewHost?.querySelector('button')?.getAttribute('aria-label')).toBe(
      'View details for ' + A.name,
    );
    viewHost?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe('View details');
    viewHost?.dispatchEvent(new MouseEvent('mouseleave'));
    link.dispatchEvent(new FocusEvent('focus'));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')?.textContent).toBe(
      'View variety list',
    );
    link.dispatchEvent(new FocusEvent('blur'));
    expect(link.ownerDocument.querySelector('[role="tooltip"]')).toBeNull();

    let navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    link.click();
    await navigation;
    await harness.fixture.whenStable();
    expect(router.url).toBe(original.replace('/crops?', '/crops/' + A.id + '/varieties?'));
    expect(listVarieties).toHaveBeenCalledExactlyOnceWith({
      FruitTypeId: A.id,
      PageSize: 20,
      Cursor: undefined,
      SearchTerm: 'Sweet',
      Status: 'Active',
      FilterScope: 'Variety',
    });

    const back = harness.routeNativeElement?.querySelector<HTMLAnchorElement>('[data-crop-back]');
    if (!back) throw new Error('Missing back link');
    navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    back.click();
    await navigation;
    await harness.fixture.whenStable();
    expect(router.url).toBe(original);
    expect(listTypes).toHaveBeenCalledTimes(2);
    expect(listVarieties).toHaveBeenCalledTimes(1);
    const appFilter: AppFilterComponent = harness.routeDebugElement?.query(
      By.directive(AppFilterComponent),
    ).componentInstance;
    appFilter.filterReset.emit({ values: {}, sort: null });
    await harness.fixture.whenStable();
    expect(router.url).toBe('/catalogs/crops#results');
    expect(listTypes).toHaveBeenLastCalledWith({
      ...filters,
      FruitTypeId: undefined,
      PageNumber: 1,
      PageSize: 12,
    });
  });

  it('hides previous type fields while a different detail loads and after it fails', async () => {
    let fail: (reason: unknown) => void = () => undefined;
    const read = new Promise<never>((_resolve, reject) => {
      fail = reject;
    });
    catalog.fruitTypesGetById
      .mockResolvedValueOnce({
        id: A.id,
        name: A.name,
        status: A.status,
        description: null,
        rowVersion: 'version',
      })
      .mockReturnValueOnce(read);
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const dialog: FruitTypeDialog = fixture.debugElement.query(
      By.directive(FruitTypeDialog),
    ).componentInstance;
    const field = '#fruit-type-dialog-edit-name';
    await dialog.open(A.id, true);
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>(field)?.value).toBe(A.name);
    const pending = dialog.open(B.id, true);
    fixture.detectChanges();
    expect(root.querySelector(field)).toBeNull();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Loading');
    fail(new HttpErrorResponse({ status: 404, error: { traceId: 'trace-crop-read' } }));
    await pending;
    fixture.detectChanges();
    expect(root.querySelector(field)).toBeNull();
    expect(root.textContent).toContain('Reload record');
    expect(root.textContent).not.toContain('trace-crop-read');
  });
});
