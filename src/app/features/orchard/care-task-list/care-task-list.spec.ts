import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { CareTaskSummaryDto } from '@api/models/care-task-summary-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  CareTaskFailure,
  CareTaskFilterState,
  CareTaskOrchardState,
  CropSeasonLookupOption,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { LookupCollectionState } from '../models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskList } from './care-task-list';

const ZONE_ID = '11111111-1111-4111-8111-111111111111';
const SEASON_ID = '22222222-2222-4222-8222-222222222222';
const TASK_ID = '33333333-3333-4333-8333-333333333333';

/**
 * Creates a sample `CareTaskSummaryDto` row for CareTaskList unit tests.
 *
 * @param overrides - Optional DTO overrides.
 * @returns {CareTaskSummaryDto} Populated care task summary record.
 */
function makeSummary(overrides: Partial<CareTaskSummaryDto> = {}): CareTaskSummaryDto {
  return {
    id: TASK_ID,
    taskType: 'RoutineCare',
    status: 'Scheduled',
    targetScope: 'Zone',
    targetDescription: 'Zone A',
    executionDate: '2026-12-05',
    executionMethod: 'Worker',
    isOverdue: false,
    plannedResourceCount: 2,
    cropSeasonName: 'Winter-Spring 2026',
    cropSeasonStageName: 'Flowering',
    rowVersion: 'v1',
    ...overrides,
  };
}

describe('CareTaskList', () => {
  let fixture: ComponentFixture<CareTaskList>;
  let orchardState: ReturnType<typeof signal<CareTaskOrchardState>>;
  let orchardName: ReturnType<typeof signal<string>>;
  let items: ReturnType<typeof signal<CareTaskSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<PageSize>>;
  let filters: ReturnType<typeof signal<CareTaskFilterState>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<CareTaskFailure | null>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let allCropSeasons: ReturnType<typeof signal<LookupCollectionState<CropSeasonLookupOption>>>;

  let initSpy: ReturnType<typeof vi.fn>;
  let setFiltersSpy: ReturnType<typeof vi.fn>;
  let setPageSpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;
  let ensureZonesSpy: ReturnType<typeof vi.fn>;
  let reloadZonesSpy: ReturnType<typeof vi.fn>;
  let ensureAllCropSeasonsSpy: ReturnType<typeof vi.fn>;
  let reloadAllCropSeasonsSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskList` with customizable query parameters.
   *
   * @param queryParams - Initial query parameter dictionary for `ActivatedRoute`.
   * @returns {Promise<void>} Resolves once initial component change detection settles.
   */
  async function mountWithQuery(queryParams: Record<string, string> = {}): Promise<void> {
    orchardState = signal<CareTaskOrchardState>('ready');
    orchardName = signal('Green Valley Orchard');
    items = signal<CareTaskSummaryDto[]>([makeSummary()]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<PageSize>(12);
    filters = signal<CareTaskFilterState>({
      status: null,
      taskType: null,
      zoneId: null,
      cropSeasonId: null,
      fromDate: null,
      toDate: null,
      isOverdueOnly: false,
    });
    loading = signal(false);
    loadError = signal<CareTaskFailure | null>(null);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, code: 'Z1', name: 'Zone A', label: 'Z1 · Zone A' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    allCropSeasons = signal<LookupCollectionState<CropSeasonLookupOption>>({
      options: [
        {
          id: SEASON_ID,
          name: 'Winter-Spring 2026',
          zoneName: 'Zone A',
          status: 'Active',
          label: 'Winter-Spring 2026 · Zone A',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    initSpy = vi.fn().mockImplementation(async (initialFilters?: Partial<CareTaskFilterState>) => {
      if (initialFilters) {
        filters.update((cur) => ({ ...cur, ...initialFilters }));
      }
    });
    setFiltersSpy = vi.fn().mockImplementation(async (next: CareTaskFilterState) => {
      filters.set(next);
    });
    setPageSpy = vi.fn().mockResolvedValue(undefined);
    retryContextSpy = vi.fn().mockResolvedValue(undefined);
    loadSpy = vi.fn().mockResolvedValue(undefined);
    ensureZonesSpy = vi.fn().mockResolvedValue(undefined);
    reloadZonesSpy = vi.fn().mockResolvedValue(undefined);
    ensureAllCropSeasonsSpy = vi.fn().mockResolvedValue(undefined);
    reloadAllCropSeasonsSpy = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [CareTaskList],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(queryParams),
            },
          },
        },
        {
          provide: CareTaskService,
          useValue: {
            orchardState,
            orchardName,
            items,
            totalCount,
            pageIndex,
            pageSize,
            filters,
            loading,
            loadError,
            zones,
            allCropSeasons,
            init: initSpy,
            setFilters: setFiltersSpy,
            setPage: setPageSpy,
            retryContext: retryContextSpy,
            load: loadSpy,
            ensureZones: ensureZonesSpy,
            reloadZones: reloadZonesSpy,
            ensureAllCropSeasons: ensureAllCropSeasonsSpy,
            reloadAllCropSeasons: reloadAllCropSeasonsSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareTaskList);
    fixture.detectChanges();
  }

  it('renders schedule data with overdue tag, create link, and native detail links', async () => {
    await mountWithQuery();
    items.set([makeSummary({ isOverdue: true, plannedResourceCount: 3 })]);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.viewState()).toBe('data');
    expect(initSpy).toHaveBeenCalledWith();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('05/12/2026');
    expect(text).toContain('Overdue');
    expect(text).toContain('Zone A');
    expect(text).toContain('Winter-Spring 2026');

    const createLink = fixture.nativeElement.querySelector('a[href="/orchard/care-tasks/create"]');
    expect(createLink).not.toBeNull();

    const detailLink = fixture.nativeElement.querySelector(
      `a[href="/orchard/care-tasks/${TASK_ID}"]`,
    );
    expect(detailLink).not.toBeNull();
  });

  it('prefills valid cropSeasonId query parameter and ignores malformed query params', async () => {
    await mountWithQuery({ cropSeasonId: SEASON_ID });
    expect(initSpy).toHaveBeenCalledWith({ cropSeasonId: SEASON_ID });
    expect(fixture.componentInstance.filterForm.controls.cropSeasonId.value).toBe(SEASON_ID);

    TestBed.resetTestingModule();
    await mountWithQuery({ cropSeasonId: 'not-a-uuid' });
    expect(initSpy).toHaveBeenCalledWith();
    expect(fixture.componentInstance.filterForm.controls.cropSeasonId.value).toBeNull();
  });

  it('validates all 8 composite view states and retries error states', async () => {
    await mountWithQuery();
    const comp = fixture.componentInstance;

    orchardState.set('loading');
    expect(comp.viewState()).toBe('loading');

    orchardState.set('noOrchard');
    fixture.detectChanges();
    expect(comp.viewState()).toBe('noOrchard');
    expect(fixture.nativeElement.textContent).toContain('No orchard assigned yet');

    orchardState.set('orchardNotFound');
    fixture.detectChanges();
    expect(comp.viewState()).toBe('orchardNotFound');
    expect(fixture.nativeElement.textContent).toContain('Orchard not found');

    orchardState.set('error');
    fixture.detectChanges();
    expect(comp.viewState()).toBe('orchardError');
    await comp.onRetryContext();
    expect(retryContextSpy).toHaveBeenCalledTimes(1);

    orchardState.set('ready');
    loadError.set({
      kind: 'error',
      messageKey: 'A server error occurred. Please try again later.',
      traceId: 'trace-list-1',
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    fixture.detectChanges();
    expect(comp.viewState()).toBe('listError');
    expect(fixture.nativeElement.textContent).toContain('trace-list-1');
    await comp.onRetryList();
    expect(loadSpy).toHaveBeenCalledTimes(1);

    loadError.set(null);
    items.set([]);
    fixture.detectChanges();
    expect(comp.viewState()).toBe('empty');

    filters.set({ ...filters(), isOverdueOnly: true });
    fixture.detectChanges();
    expect(comp.viewState()).toBe('emptyFiltered');
    await comp.resetFilters();
    expect(setFiltersSpy).toHaveBeenCalled();
  });

  it('rejects inverted date range and forwards valid date bounds + isOverdueOnly filter', async () => {
    await mountWithQuery();
    const comp = fixture.componentInstance;

    comp.filterForm.controls.fromDate.setValue(new Date(2026, 11, 20));
    comp.filterForm.controls.toDate.setValue(new Date(2026, 11, 10));
    await comp.applyFilters();
    fixture.detectChanges();

    expect(setFiltersSpy).not.toHaveBeenCalled();
    expect(comp.dateRangeErrorKey()).toBe('Start date must be on or before end date.');
    expect(fixture.nativeElement.textContent).toContain(
      'Start date must be on or before end date.',
    );

    comp.filterForm.controls.toDate.setValue(new Date(2026, 11, 25));
    comp.onDateFilterChange();
    expect(comp.dateRangeErrorKey()).toBeNull();

    comp.filterForm.controls.status.setValue('Scheduled');
    comp.filterForm.controls.taskType.setValue('Corrective');
    comp.filterForm.controls.zoneId.setValue(ZONE_ID);
    comp.filterForm.controls.isOverdueOnly.setValue(true);
    await comp.applyFilters();

    expect(setFiltersSpy).toHaveBeenCalledWith({
      status: 'Scheduled',
      taskType: 'Corrective',
      zoneId: ZONE_ID,
      cropSeasonId: null,
      fromDate: '2026-12-20',
      toDate: '2026-12-25',
      isOverdueOnly: true,
    });

    await comp.onPageChange({ pageIndex: 1, pageSize: 25, first: 25 });
    expect(setPageSpy).toHaveBeenCalledWith({ pageIndex: 1, pageSize: 25, first: 25 });
  });
});
