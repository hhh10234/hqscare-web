import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { CareScheduleResponseDto } from '@api/models/care-schedule-response-dto';
import { CareTaskSummaryDto } from '@api/models/care-task-summary-dto';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  CareScheduleFilterState,
  CareTaskFailure,
  CareTaskFilterState,
  CareTaskOrchardState,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { LookupCollectionState } from '../models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskList } from './care-task-list';

const ZONE_ID = '11111111-1111-4111-8111-111111111111';
const SEASON_ID = '22222222-2222-4222-8222-222222222222';
const STAGE_ID = '44444444-4444-4444-8444-444444444444';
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
  let router: Router;
  let orchardState: ReturnType<typeof signal<CareTaskOrchardState>>;
  let orchardName: ReturnType<typeof signal<string>>;
  let items: ReturnType<typeof signal<CareTaskSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<PageSize>>;
  let filters: ReturnType<typeof signal<CareTaskFilterState>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<CareTaskFailure | null>>;
  let scheduleData: ReturnType<typeof signal<CareScheduleResponseDto | null>>;
  let schedulePageIndex: ReturnType<typeof signal<number>>;
  let schedulePageSize: ReturnType<typeof signal<PageSize>>;
  let scheduleFilters: ReturnType<typeof signal<CareScheduleFilterState>>;
  let scheduleLoading: ReturnType<typeof signal<boolean>>;
  let scheduleError: ReturnType<typeof signal<CareTaskFailure | null>>;
  let scheduleStages: ReturnType<typeof signal<readonly CropSeasonStageLookupOption[]>>;
  let scheduleStagesLoading: ReturnType<typeof signal<boolean>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let allCropSeasons: ReturnType<typeof signal<LookupCollectionState<CropSeasonLookupOption>>>;

  let getPendingTaskNamesSpy: ReturnType<typeof vi.fn>;
  let role: ReturnType<typeof signal<string>>;
  let initSpy: ReturnType<typeof vi.fn>;
  let setFiltersSpy: ReturnType<typeof vi.fn>;
  let setPageSpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;
  let ensureZonesSpy: ReturnType<typeof vi.fn>;
  let reloadZonesSpy: ReturnType<typeof vi.fn>;
  let ensureAllCropSeasonsSpy: ReturnType<typeof vi.fn>;
  let reloadAllCropSeasonsSpy: ReturnType<typeof vi.fn>;
  let initCareScheduleSpy: ReturnType<typeof vi.fn>;
  let loadCareScheduleSpy: ReturnType<typeof vi.fn>;
  let setScheduleFiltersSpy: ReturnType<typeof vi.fn>;
  let setSchedulePageSpy: ReturnType<typeof vi.fn>;
  let loadScheduleStagesSpy: ReturnType<typeof vi.fn>;
  let retryCareScheduleContextSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskList` with customizable query parameters.
   *
   * @param queryParams - Initial query parameter dictionary for `ActivatedRoute`.
   * @returns {Promise<void>} Resolves once initial component change detection settles.
   */
  async function mountWithQuery(queryParams: Record<string, string> = {}): Promise<void> {
    role = signal('OrchardOwner');
    getPendingTaskNamesSpy = vi.fn().mockResolvedValue(new Map());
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
    scheduleData = signal<CareScheduleResponseDto | null>({
      orchardId: 'orch-1',
      orchardName: 'Green Valley Orchard',
      asOfDate: '2026-11-26',
      hasSeasonalPlan: true,
      summaryMetrics: {
        totalItems: 0,
        overdueCount: 0,
        dueCount: 0,
        waitingVerificationCount: 0,
        completedVerifiedCount: 0,
        plannedCount: 0,
      },
      pagedTimeline: {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    });
    schedulePageIndex = signal(0);
    schedulePageSize = signal<PageSize>(12);
    scheduleFilters = signal<CareScheduleFilterState>({
      cropSeasonId: null,
      zoneId: null,
      stageId: null,
      careType: null,
      statuses: [],
      operationalStates: [],
      fromDate: null,
      toDate: null,
    });
    scheduleLoading = signal(false);
    scheduleError = signal<CareTaskFailure | null>(null);
    scheduleStages = signal<readonly CropSeasonStageLookupOption[]>([]);
    scheduleStagesLoading = signal(false);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone A', label: 'Zone A' }],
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
    initCareScheduleSpy = vi.fn().mockResolvedValue(undefined);
    loadCareScheduleSpy = vi.fn().mockResolvedValue(undefined);
    setScheduleFiltersSpy = vi.fn().mockResolvedValue(undefined);
    setSchedulePageSpy = vi.fn().mockResolvedValue(undefined);
    loadScheduleStagesSpy = vi.fn().mockResolvedValue(undefined);
    retryCareScheduleContextSpy = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [CareTaskList],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { sessionState: signal('authenticated'), currentRole: role },
        },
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
            orchardId: signal('orch-1'),
            getPendingTaskNames: getPendingTaskNamesSpy,
            items,
            totalCount,
            pageIndex,
            pageSize,
            filters,
            loading,
            loadError,
            scheduleData,
            schedulePageIndex,
            schedulePageSize,
            scheduleFilters,
            scheduleLoading,
            scheduleError,
            scheduleStages,
            scheduleStagesLoading,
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
            initCareSchedule: initCareScheduleSpy,
            loadCareSchedule: loadCareScheduleSpy,
            setScheduleFilters: setScheduleFiltersSpy,
            setSchedulePage: setSchedulePageSpy,
            loadScheduleStages: loadScheduleStagesSpy,
            retryCareScheduleContext: retryCareScheduleContextSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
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

  it('lists a pending task with its obligation dates and filters by PendingScheduling', async () => {
    await mountWithQuery();
    items.set([
      makeSummary({
        status: 'PendingScheduling',
        canSchedule: true,
        executionDate: null,
        executionMethod: null,
        targetScope: null,
        targetDescription: null,
        expectedDate: '2026-12-05',
        dueWindowStart: '2026-12-04',
        dueWindowEnd: '2026-12-06',
      }),
    ]);
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector(`a[href="/orchard/care-tasks/${TASK_ID}"]`)?.closest('tr');
    expect(row?.textContent).toContain('Awaiting scheduling');
    expect(row?.textContent).toContain('Expected date 05/12/2026');
    expect(row?.textContent?.replace(/\s+/g, ' ')).toContain('Due window 04/12/2026 – 06/12/2026');
    expect(row?.textContent).not.toContain('Hired workers');
    expect(row?.textContent).not.toContain('Overdue');

    const component = fixture.componentInstance;
    expect(component.statusOptions()).toContainEqual({
      value: 'PendingScheduling',
      label: 'Awaiting scheduling',
    });
    component.filterForm.controls.status.setValue('PendingScheduling');
    await component.applyFilters();
    expect(setFiltersSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PendingScheduling', fromDate: null, toDate: null }),
    );
  });

  it('shows the localized action name and links only eligible owner rows to arrangement', async () => {
    await mountWithQuery();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      Watering: 'Tưới nước',
      Arrange: 'Bố trí',
      'View details': 'Xem chi tiết',
      'Create Care Task': 'Tạo công việc chăm sóc',
      'Care task name unavailable': 'Chưa có tên công việc',
    });
    await firstValueFrom(translate.use('vi'));
    const lockedId = '66666666-6666-4666-8666-666666666666';
    const scheduledId = '77777777-7777-4777-8777-777777777777';
    const pending = makeSummary({ status: 'PendingScheduling', canSchedule: true });
    const locked = makeSummary({ id: lockedId, status: 'PendingScheduling', canSchedule: false });
    getPendingTaskNamesSpy.mockResolvedValue(new Map([[TASK_ID, 'Watering']]));
    items.set([pending, locked, makeSummary({ id: scheduledId, canSchedule: true })]);
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const href = '/orchard/care-tasks/' + TASK_ID;
    const arrangeLink = host.querySelector<HTMLAnchorElement>('a[href="' + href + '"]');
    expect(arrangeLink?.textContent.trim()).toBe('Bố trí');
    expect(arrangeLink?.tabIndex).toBe(0);
    expect(arrangeLink?.closest('tr')?.querySelectorAll('a')).toHaveLength(1);
    expect(arrangeLink?.closest('tr')?.textContent).toContain('Tưới nước');
    const lockedLink = host.querySelector('a[href="/orchard/care-tasks/' + lockedId + '"]');
    expect(lockedLink?.textContent.trim()).toBe('Xem chi tiết');
    expect(lockedLink?.closest('tr')?.textContent).toContain('Chưa có tên công việc');
    expect(
      host.querySelector('a[href="/orchard/care-tasks/' + scheduledId + '"]')?.textContent.trim(),
    ).toBe('Xem chi tiết');
    expect(host.querySelector('a[href="/orchard/care-tasks/create"]')?.textContent.trim()).toBe(
      'Tạo công việc chăm sóc',
    );
    expect(getPendingTaskNamesSpy).toHaveBeenCalledExactlyOnceWith(
      [pending, locked],
      expect.any(Function),
    );

    role.set('CooperativeRepresentative');
    await fixture.whenStable();
    expect(host.querySelector('a[href="' + href + '"]')?.textContent.trim()).toBe('Xem chi tiết');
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

  it('opens Schedule Timeline directly from ?view=timeline&cropSeasonId=&stageId= and syncs URL mode toggle', async () => {
    await mountWithQuery({
      view: 'timeline',
      cropSeasonId: SEASON_ID,
      stageId: STAGE_ID,
    });

    const comp = fixture.componentInstance;
    expect(comp.activeView()).toBe('timeline');
    expect(initCareScheduleSpy).toHaveBeenCalledWith({
      cropSeasonId: SEASON_ID,
      stageId: STAGE_ID,
    });
    expect(initSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('app-care-schedule-timeline')).not.toBeNull();

    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    comp.onViewModeChange('list');
    fixture.detectChanges();

    expect(comp.activeView()).toBe('list');
    expect(navSpy).toHaveBeenCalledWith(['/orchard/care-tasks'], {
      queryParams: { view: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(initSpy).toHaveBeenCalledWith({ cropSeasonId: SEASON_ID });

    comp.onViewModeChange('timeline');
    fixture.detectChanges();
    expect(navSpy).toHaveBeenLastCalledWith(['/orchard/care-tasks'], {
      queryParams: { view: 'timeline' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(initCareScheduleSpy).toHaveBeenCalledTimes(1);
  });

  it('updates filterForm zoneId when choosing or clearing a zone from the map picker trigger', async () => {
    await mountWithQuery();
    const comp = fixture.componentInstance;

    const mapBtn = fixture.nativeElement.querySelector(
      '[data-testid="care-task-filter-zone-map-btn"]',
    );
    expect(mapBtn).not.toBeNull();

    comp.onZonePickedFromMap(ZONE_ID);
    fixture.detectChanges();

    expect(comp.filterForm.controls.zoneId.value).toBe(ZONE_ID);
    expect(comp.selectedFilterZoneId()).toBe(ZONE_ID);

    comp.onZonePickedFromMap(null);
    fixture.detectChanges();

    expect(comp.filterForm.controls.zoneId.value).toBeNull();
    expect(comp.selectedFilterZoneId()).toBeNull();
  });
});
