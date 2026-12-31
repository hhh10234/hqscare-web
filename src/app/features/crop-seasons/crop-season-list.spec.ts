import { By } from '@angular/platform-browser';
import { Api } from '@api/api';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import {
  CropSeasonFailure,
  CropSeasonOrchardState,
  ZoneLookupOption,
} from '@core/crop-seasons/models/crop-season.model';
import {
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CropSeasonService } from './services/crop-season.service';
import { CropSeasonList } from './crop-season-list';

const ZONE_ID = '11111111-1111-4111-8111-111111111111';
const VARIETY_ID = '22222222-2222-4222-8222-222222222222';
const SEASON_ID = '33333333-3333-4333-8333-333333333333';

describe('CropSeasonList', () => {
  let fixture: ComponentFixture<CropSeasonList>;
  let orchardState: ReturnType<typeof signal<CropSeasonOrchardState>>;
  let orchardName: ReturnType<typeof signal<string>>;
  let items: ReturnType<typeof signal<CropSeasonSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<12 | 25 | 50>>;
  let zoneFilter: ReturnType<typeof signal<string | null>>;
  let varietyFilter: ReturnType<typeof signal<string | null>>;
  let statusFilter: ReturnType<typeof signal<CropSeasonStatus | null>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<CropSeasonFailure | null>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let initSpy: ReturnType<typeof vi.fn>;
  let setFiltersSpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    orchardState = signal<CropSeasonOrchardState>('ready');
    orchardName = signal('Sun Orchard');
    items = signal<CropSeasonSummaryDto[]>([
      {
        id: SEASON_ID,
        seasonName: 'Winter-Spring 2026',
        zoneId: ZONE_ID,
        zoneName: 'Zone Alpha',
        varietyName: 'Ri6 Durian',
        status: 'Active',
        startDate: '2026-11-01',
        endDate: '2027-03-31',
        hasCarePlan: true,
        activeStageName: 'Fruit Set',
      },
    ]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<12 | 25 | 50>(12);
    zoneFilter = signal<string | null>(null);
    varietyFilter = signal<string | null>(null);
    statusFilter = signal<CropSeasonStatus | null>(null);
    loading = signal(false);
    loadError = signal<CropSeasonFailure | null>(null);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    varieties = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VARIETY_ID,
          name: 'Ri6 Durian',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian (Durian)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    initSpy = vi.fn().mockResolvedValue(undefined);
    setFiltersSpy = vi.fn().mockImplementation(async (filters) => {
      zoneFilter.set(filters.zoneId);
      varietyFilter.set(filters.varietyId);
      statusFilter.set(filters.status);
    });
    retryContextSpy = vi.fn().mockResolvedValue(undefined);
    loadSpy = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [CropSeasonList],
      providers: [
        {
          provide: Api,
          useValue: {
            invoke: vi.fn().mockResolvedValue({
              today: '2026-12-31',
              orchards: [
                { id: ZONE_ID, name: 'Empty orchard', ownerId: VARIETY_ID, active: true },
                { id: SEASON_ID, name: 'Sun Orchard', ownerId: VARIETY_ID, active: true },
              ],
              plants: [],
              pending: [],
            }),
          },
        },
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('CooperativeRepresentative'),
          },
        },
        {
          provide: CropSeasonService,
          useValue: {
            technical: signal(true),
            orchardId: signal<string | null>(null),
            choices: signal(null),
            recipient: signal(null),
            orchardState,
            orchardName,
            items,
            totalCount,
            pageIndex,
            pageSize,
            zoneFilter,
            varietyFilter,
            statusFilter,
            loading,
            loadError,
            zones,
            varieties,
            init: initSpy,
            ensureOrchardReady: vi.fn().mockResolvedValue(null),
            setFilters: setFiltersSpy,
            setPage: vi.fn().mockResolvedValue(undefined),
            retryContext: retryContextSpy,
            load: loadSpy,
            reloadZones: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CropSeasonList);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('calls service.init(), displays CalendarDate rows, care plan badge, and detail/create links', async () => {
    await fixture.whenStable();

    expect(initSpy).toHaveBeenCalledTimes(1);
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Crop seasons — Sun Orchard');
    expect(text).toContain('Winter-Spring 2026');
    expect(text).toContain('Zone Alpha');
    expect(text).toContain('Ri6 Durian');
    expect(text).toContain('01/11/2026');
    expect(text).toContain('31/03/2027');
    expect(text).toContain('Fruit Set');

    const detailHref = ROUTE_LINKS.orchardCropSeasonDetail.router.replace(':id', SEASON_ID);
    const table: HTMLElement = fixture.nativeElement.querySelector('app-table');
    const detailLink = table.querySelector<HTMLAnchorElement>(
      'tbody td a[href][aria-label="View details"]',
    );
    expect(detailLink?.getAttribute('href')).toBe(detailHref);
    expect(detailLink?.classList.contains('p-button-outlined')).toBe(true);
    expect(detailLink?.querySelector('.p-button-icon.pi-eye')).not.toBeNull();
    expect(detailLink?.textContent?.trim()).toBe('');
    expect(detailLink?.tabIndex).toBe(0);
    expect(
      Array.from(table.querySelectorAll<HTMLElement>('tbody td a, tbody td button')).filter(
        (action) => action.tabIndex >= 0,
      ),
    ).toEqual([detailLink]);

    const createBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      b instanceof HTMLElement ? b.textContent?.includes('Create crop season') : false,
    );
    expect(createBtn).toBeTruthy();
  });

  it('keeps the overview visible after changing the draft orchard and discarding from the header', async () => {
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const create = Array.from(host.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent.includes('Create crop season'),
    );
    expect(create).toBeDefined();
    create?.click();
    await fixture.whenStable();

    const dialog = host.querySelector('[role="dialog"]');
    const header = dialog?.querySelector('.p-dialog-header');
    expect(header?.textContent).toContain('Create crop season');
    expect(header?.classList.contains('pt-2')).toBe(true);
    expect(header?.classList.contains('pb-0')).toBe(true);
    expect(dialog?.querySelector('app-crop-season-create form')).toBeTruthy();
    const draft = fixture.debugElement
      .query(By.css('app-crop-season-create'))
      .injector.get(CropSeasonService);
    expect(draft).not.toBe(TestBed.inject(CropSeasonService));
    expect(draft.orchardId()).toBe(ZONE_ID);
    const picker = dialog?.querySelector<HTMLSelectElement>('select.season-control');
    if (!picker) throw new Error('Missing draft orchard selector');
    picker.value = SEASON_ID;
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(draft.orchardId()).toBe(SEASON_ID);
    const name = dialog?.querySelector<HTMLInputElement>('#create-seasonName');
    if (!name) throw new Error('Missing draft name');
    name.value = 'Unsaved season';
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    const close = header?.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).toBeTruthy();
    close?.click();
    await fixture.whenStable();
    const discard = Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent.includes('Discard and leave'),
    );
    expect(discard).toBeDefined();
    discard?.click();
    await fixture.whenStable();
    expect(host.querySelector('app-crop-season-create')).toBeNull();
    expect(TestBed.inject(CropSeasonService).orchardId()).toBeNull();
    expect(host.textContent).toContain('Winter-Spring 2026');
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('keeps the active status on one line with date and action cells in the scrollable table', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { 'Season in progress': 'Đang diễn ra' });
    translate.use('vi').subscribe();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const viewport = host.querySelector('.app-table-viewport');
    const row = viewport?.querySelector('tbody tr');
    const status = row?.querySelector('p-tag.whitespace-nowrap [data-app-table-text]');
    expect(status?.textContent?.trim()).toBe('Đang diễn ra');
    expect(status?.classList.contains('truncate')).toBe(true);
    expect(row?.querySelector('td:nth-child(6)')?.classList.contains('whitespace-nowrap')).toBe(
      true,
    );
    expect(row?.querySelector('td:first-child')?.textContent?.trim()).toBe('1');
    expect(row?.querySelector('a[aria-label="View details"]')?.getAttribute('href')).toBeTruthy();
    expect(viewport?.classList.contains('overflow-auto')).toBe(true);
  });

  it('renders orchard context, list loading, errors and both empty states', async () => {
    const host: HTMLElement = fixture.nativeElement;
    /**
     * Finds all creation buttons, including any duplicate outside the filter.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === 'Create crop season',
      );

    orchardState.set('loading');
    await fixture.whenStable();
    expect(host.querySelectorAll('p-skeleton')).toHaveLength(5);
    expect(host.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);

    orchardState.set('ready');
    await fixture.whenStable();
    const table = host.querySelector('app-table table');
    expect(table).not.toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(createButtons()[0]?.type).toBe('button');
    const rows = items();
    items.set([]);
    totalCount.set(0);
    loading.set(true);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain('This orchard has no crop seasons yet');
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();

    loading.set(false);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No crop seasons found.',
    );
    expect(host.querySelector('app-pagination')).toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    items.set(rows);
    totalCount.set(rows.length);

    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No orchard assigned yet');
    expect(host.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);

    orchardState.set('orchardNotFound');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Orchard not found');

    orchardState.set('error');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load your orchard");

    orchardState.set('ready');
    loadError.set({
      kind: 'error',
      messageKey: 'Could not connect to server. Please check your network connection.',
      traceId: 'trace-cs-list-1',
      fieldErrors: {},
      oneTimeDateErrors: {},
      expectedReviewDateErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('trace-cs-list-1');
    expect(host.querySelector('app-table')).toBeNull();

    loadError.set(null);
    items.set([]);
    totalCount.set(0);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No crop seasons found.');
    const recoveredTable = host.querySelector('app-table table');
    expect(recoveredTable).not.toBeNull();

    zoneFilter.set(ZONE_ID);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(recoveredTable);
    expect(recoveredTable?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No crop seasons match the current filters',
    );
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
  });

  it('applies zone, variety, and status filters and resets back to null', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['onZonePickedFromMap'](ZONE_ID);
    fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent)
      .form.patchValue({
        varietyId: VARIETY_ID,
        status: 'Closed',
      });

    const applyBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Apply filter'));
    applyBtn?.click();
    await fixture.whenStable();

    expect(setFiltersSpy).toHaveBeenCalledWith({
      zoneId: ZONE_ID,
      varietyId: VARIETY_ID,
      status: 'Closed',
    });

    const resetBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Reset'));
    resetBtn?.click();
    await fixture.whenStable();

    expect(setFiltersSpy).toHaveBeenLastCalledWith({
      zoneId: null,
      varietyId: null,
      status: null,
    });
  });
});
