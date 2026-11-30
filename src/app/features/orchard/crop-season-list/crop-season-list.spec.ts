import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { CropSeasonSummaryDto } from '@api/models/crop-season-summary-dto';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import {
  CropSeasonFailure,
  CropSeasonOrchardState,
  ZoneLookupOption,
} from '../models/crop-season.model';
import { LookupCollectionState, VarietyLookupOption } from '../models/variety-lifecycle.model';
import { CropSeasonService } from '../services/crop-season.service';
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
      options: [{ id: ZONE_ID, code: 'Z01', name: 'Zone Alpha', label: 'Z01 · Zone Alpha' }],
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
          code: 'DR6',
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
            currentRole: signal('OrchardOwner'),
          },
        },
        {
          provide: CropSeasonService,
          useValue: {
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

    const detailLink: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href="/orchard/crop-seasons/${SEASON_ID}"]`,
    );
    expect(detailLink).toBeTruthy();
    expect(detailLink?.tabIndex).toBe(0);

    const createLink: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      'a[href="/orchard/crop-seasons/create"]',
    );
    expect(createLink).toBeTruthy();
  });

  it('renders context states (noOrchard, orchardNotFound, orchardError, listError, empty, emptyFiltered)', async () => {
    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No orchard assigned yet');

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
    expect(fixture.nativeElement.textContent).toContain('trace-cs-list-1');

    loadError.set(null);
    items.set([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('This orchard has no crop seasons yet');

    zoneFilter.set(ZONE_ID);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      'No crop seasons match the current filters',
    );
  });

  it('applies zone, variety, and status filters and resets back to null', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['filterForm'].setValue({
      zoneId: ZONE_ID,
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
