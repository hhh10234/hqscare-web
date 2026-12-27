import { By } from '@angular/platform-browser';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CareScheduleResponse as CareScheduleResponseDto } from '@api/models/care-schedule-response';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { Tooltip } from 'primeng/tooltip';
import { firstValueFrom } from 'rxjs';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  CareScheduleFilterState,
  CareTaskFailure,
  CareTaskFilterState,
  CareTaskOrchardState,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { LookupCollectionState } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CareTaskService } from './services/care-task.service';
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
  let fixture: Pick<
    ComponentFixture<CareTaskList>,
    'componentInstance' | 'debugElement' | 'detectChanges' | 'nativeElement' | 'whenStable'
  >;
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
        provideRouter([{ path: 'care-tasks', component: CareTaskList }]),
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
            activeCropSeasons: allCropSeasons,
            inventoryItems: signal({
              options: [],
              loading: false,
              failed: false,
              truncated: false,
            }),
            saving: signal(false),
            init: initSpy,
            setFilters: setFiltersSpy,
            setPage: setPageSpy,
            retryContext: retryContextSpy,
            load: loadSpy,
            ensureZones: ensureZonesSpy,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureActiveCropSeasons: vi.fn().mockResolvedValue(undefined),
            getCropSeasonById: vi
              .fn()
              .mockResolvedValue({ ok: false, error: { kind: 'discarded' } }),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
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
    const harness = await RouterTestingHarness.create();
    const url = router.serializeUrl(router.createUrlTree(['/care-tasks'], { queryParams }));
    const componentInstance = await harness.navigateByUrl(url, CareTaskList);
    fixture = {
      componentInstance,
      debugElement: harness.fixture.debugElement,
      nativeElement: harness.routeNativeElement,
      detectChanges: () => harness.detectChanges(),
      whenStable: () => harness.fixture.whenStable(),
    };
  }

  /**
   * Clicks the shared filter's reset action.
   */
  function resetTaskFilter(): void {
    const host: HTMLElement = fixture.nativeElement;
    const reset = Array.from(host.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent?.trim() === 'Reset',
    );
    expect(reset).toBeDefined();
    reset?.click();
  }

  it('renders schedule data with overdue tag, create link, and native detail links', async () => {
    await mountWithQuery();
    items.set([makeSummary({ isOverdue: true, plannedResourceCount: 3 })]);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.viewState()).toBe('data');
    expect(initSpy).toHaveBeenCalledWith(expect.objectContaining({ cropSeasonId: null }), {
      pageIndex: 0,
      pageSize: 12,
      first: 0,
    });

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('05/12/2026');
    expect(text).toContain('Overdue');
    expect(text).toContain('Zone A');
    expect(text).toContain('Winter-Spring 2026');

    const createBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      b instanceof HTMLElement ? b.textContent?.includes('Create Care Task') : false,
    );
    expect(createBtn).toBeTruthy();

    const detailLink = fixture.nativeElement.querySelector(`a[href="/care-tasks/${TASK_ID}"]`);
    expect(detailLink).not.toBeNull();
  });

  it('removes only the create dialog header bottom padding from the task list entry', async () => {
    await mountWithQuery();
    const host: HTMLElement = fixture.nativeElement;
    const create = Array.from(host.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent.includes('Create Care Task'),
    );
    expect(create).toBeDefined();
    create?.click();
    await fixture.whenStable();

    const dialog = host.querySelector('[role="dialog"]');
    const header = dialog?.querySelector('.p-dialog-header');
    expect(dialog?.querySelector('app-care-task-create form')).not.toBeNull();
    expect(header?.textContent).toContain('Create Care Task');
    expect(header?.classList.contains('pb-0')).toBe(true);
    expect(dialog?.querySelector('.p-dialog-content')?.classList.contains('pb-0')).toBe(false);
  });

  it('prefills valid cropSeasonId query parameter and ignores malformed query params', async () => {
    await mountWithQuery({ cropSeasonId: SEASON_ID });
    expect(initSpy).toHaveBeenCalledWith(expect.objectContaining({ cropSeasonId: SEASON_ID }), {
      pageIndex: 0,
      pageSize: 12,
      first: 0,
    });
    expect(
      fixture.debugElement.query(By.directive(AppFilterComponent)).injector.get(AppFilterComponent)
        .form.controls['cropSeasonId']?.value,
    ).toBe(SEASON_ID);

    TestBed.resetTestingModule();
    await mountWithQuery({ cropSeasonId: 'not-a-uuid' });
    expect(initSpy).toHaveBeenCalledWith(expect.objectContaining({ cropSeasonId: null }), {
      pageIndex: 0,
      pageSize: 12,
      first: 0,
    });
    expect(
      fixture.debugElement.query(By.directive(AppFilterComponent)).injector.get(AppFilterComponent)
        .form.controls['cropSeasonId']?.value,
    ).toBeNull();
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
    const row = host.querySelector(`a[href="/care-tasks/${TASK_ID}"]`)?.closest('tr');
    expect(row?.textContent).toContain('Awaiting scheduling');
    expect(row?.textContent).toContain('Expected date 05/12/2026');
    expect(row?.textContent?.replace(/\s+/g, ' ')).toContain('Due window 04/12/2026 – 06/12/2026');
    expect(row?.textContent).not.toContain('Hired workers');
    expect(row?.textContent).not.toContain('Overdue');

    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    const status = filter.fields().find((field) => field.key === 'status');
    expect(status?.type === 'select' && status.options).toContainEqual({
      value: 'PendingScheduling',
      labelKey: 'Awaiting scheduling',
    });
    filter.form.controls['status']?.setValue('PendingScheduling');
    host.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PendingScheduling', fromDate: null, toDate: null }),
      { pageIndex: 0, pageSize: 12, first: 0 },
    );
  });

  it('renders only the available due dates in the task row', async () => {
    await mountWithQuery();
    const host: HTMLElement = fixture.nativeElement;
    const start = '2026-12-21';
    const end = '2026-12-23';
    for (const { dueWindowStart, dueWindowEnd, expected } of [
      {
        dueWindowStart: start,
        dueWindowEnd: end,
        expected: ['Due window 21/12/2026 – 23/12/2026'],
      },
      { dueWindowStart: start, dueWindowEnd: null, expected: ['From date 21/12/2026'] },
      { dueWindowStart: null, dueWindowEnd: end, expected: ['Due date 23/12/2026'] },
      { dueWindowStart: null, dueWindowEnd: null, expected: [] },
    ]) {
      items.set([makeSummary({ dueWindowStart, dueWindowEnd })]);
      await fixture.whenStable();
      const row = host.querySelector(`a[href="/care-tasks/${TASK_ID}"]`)?.closest('tr');
      expect(row).toBeTruthy();
      const dates = Array.from(row?.querySelectorAll('small') ?? [], (element) =>
        element.textContent.trim().replace(/\s+/g, ' '),
      );
      expect(dates).toEqual(expected);
    }
  });

  it('keeps linked names literal across scheduling and looks up only missing names', async () => {
    await mountWithQuery();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', { Watering: 'Tưới nước' });
    await firstValueFrom(translate.use('vi'));
    const task = makeSummary({
      status: 'PendingScheduling',
      expectedCareId: STAGE_ID,
      careActionName: 'Watering',
    });
    const host: HTMLElement = fixture.nativeElement;
    items.set([task]);
    await fixture.whenStable();
    expect(host.querySelector('tbody')?.textContent).toContain('Watering');
    expect(getPendingTaskNamesSpy).not.toHaveBeenCalled();

    items.set([makeSummary({ expectedCareId: STAGE_ID, careActionName: 'Watering' })]);
    await fixture.whenStable();
    expect(host.querySelector('tbody')?.textContent).toContain('Watering');

    const blank = makeSummary({ ...task, id: STAGE_ID, careActionName: '  ' });
    getPendingTaskNamesSpy.mockResolvedValue(new Map([[blank.id, 'Watering']]));
    items.set([task, blank]);
    await fixture.whenStable();
    expect(getPendingTaskNamesSpy).toHaveBeenCalledExactlyOnceWith([blank], expect.any(Function));
    expect(host.querySelector('tbody')?.textContent).toContain('Tưới nước');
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
    const href = '/care-tasks/' + TASK_ID;
    const arrangeLink = host.querySelector<HTMLAnchorElement>('tbody a[href][aria-label="Bố trí"]');
    expect(arrangeLink?.getAttribute('href')).toBe(href);
    expect(arrangeLink?.textContent.trim()).toBe('');
    expect(arrangeLink?.querySelector('.pi-calendar-plus')).not.toBeNull();
    expect(arrangeLink?.tabIndex).toBe(0);
    const rowActions = arrangeLink
      ?.closest('tr')
      ?.querySelectorAll<HTMLElement>('a, button, [tabindex]');
    expect(Array.from(rowActions ?? []).filter((control) => control.tabIndex >= 0)).toEqual([
      arrangeLink,
    ]);
    expect(arrangeLink?.closest('tr')?.textContent).toContain('Tưới nước');
    const detailLinks = Array.from(
      host.querySelectorAll<HTMLAnchorElement>('tbody a[href][aria-label="Xem chi tiết"]'),
    );
    expect(detailLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/care-tasks/' + lockedId,
      '/care-tasks/' + scheduledId,
    ]);
    for (const link of detailLinks) {
      expect(link.querySelector('.pi-eye')).not.toBeNull();
      expect(link.tabIndex).toBe(0);
    }
    const lockedLink = detailLinks[0];
    const tooltip = fixture.debugElement
      .query((element) => element.nativeElement === lockedLink)
      .injector.get(Tooltip);
    expect(tooltip.tooltipPosition).toBe('left');
    expect(tooltip.tooltipEvent).toBe('both');
    expect(lockedLink?.closest('tr')?.textContent).toContain('Chưa có tên công việc');
    const createBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Tạo công việc chăm sóc'),
    );
    expect(createBtn?.textContent.trim()).toBe('Tạo công việc chăm sóc');
    expect(getPendingTaskNamesSpy).toHaveBeenCalledExactlyOnceWith(
      [pending, locked],
      expect.any(Function),
    );

    role.set('CooperativeRepresentative');
    await fixture.whenStable();
    expect(host.querySelector('a[href="' + href + '"][aria-label="Xem chi tiết"]')).not.toBeNull();
    expect(
      Array.from(host.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === 'Tạo công việc chăm sóc',
      ),
    ).toHaveLength(0);
  });

  it('keeps one owner create action and the same table across data, loading, and an empty list', async () => {
    await mountWithQuery();
    items.set([makeSummary()]);
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const table = host.querySelector('app-table table');
    /**
     * Finds all creation buttons, including any duplicate outside the filter.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === 'Create Care Task',
      );
    expect(table).not.toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(createButtons()[0]?.type).toBe('button');

    loading.set(true);
    await fixture.whenStable();
    expect(host.querySelector('app-table')?.getAttribute('data-loading-mode')).toBe('overlay');
    expect(table?.textContent).toContain('Zone A');

    items.set([]);
    totalCount.set(0);
    loading.set(true);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain('No care tasks scheduled yet');

    loading.set(false);
    await fixture.whenStable();
    expect(host.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No care tasks scheduled yet',
    );
    expect(host.querySelector('app-pagination')).toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();

    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(host.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);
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
    expect(fixture.nativeElement.textContent).not.toContain('trace-list-1');
    expect(fixture.nativeElement.querySelector('app-table')).toBeNull();
    await comp.onRetryList();
    expect(loadSpy).toHaveBeenCalledTimes(1);

    loadError.set(null);
    items.set([]);
    fixture.detectChanges();
    expect(comp.viewState()).toBe('empty');

    comp['overdueFilterControl'].setValue(true);
    fixture.nativeElement.querySelector('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(comp.viewState()).toBe('emptyFiltered');
    resetTaskFilter();
    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOverdueOnly: false }),
      { pageIndex: 0, pageSize: 12, first: 0 },
    );
  });

  it('rejects inverted date range and forwards valid date bounds + isOverdueOnly filter', async () => {
    await mountWithQuery();
    const comp = fixture.componentInstance;

    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    filter.form.controls['fromDate']?.setValue(new Date(2026, 11, 20));
    filter.form.controls['toDate']?.setValue(new Date(2026, 11, 10));
    fixture.nativeElement.querySelector('app-filter button[type="submit"]')?.click();
    fixture.detectChanges();

    expect(setFiltersSpy).not.toHaveBeenCalled();
    expect(comp.dateRangeErrorKey()).toBe('Start date must be on or before end date.');
    expect(fixture.nativeElement.textContent).toContain(
      'Start date must be on or before end date.',
    );

    filter.form.controls['toDate']?.setValue(new Date(2026, 11, 25));
    expect(comp.dateRangeErrorKey()).toBeNull();

    filter.form.controls['status']?.setValue('Scheduled');
    filter.form.controls['taskType']?.setValue('Corrective');
    comp.onZonePickedFromMap(ZONE_ID);
    comp['overdueFilterControl'].setValue(true);
    fixture.nativeElement.querySelector('app-filter button[type="submit"]')?.click();

    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenCalledWith(
      {
        status: 'Scheduled',
        taskType: 'Corrective',
        zoneId: ZONE_ID,
        cropSeasonId: null,
        fromDate: '2026-12-20',
        toDate: '2026-12-25',
        isOverdueOnly: true,
      },
      { pageIndex: 0, pageSize: 12, first: 0 },
    );

    await comp.onPageChange({ pageIndex: 1, pageSize: 25, first: 25 });
    await fixture.whenStable();
    expect(setPageSpy).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 25, first: 0 });
  });

  it('opens Schedule Timeline directly from ?view=timeline&cropSeasonId=&stageId= and syncs URL mode toggle', async () => {
    await mountWithQuery({
      view: 'timeline',
      cropSeasonId: SEASON_ID,
      stageId: STAGE_ID,
      TimelinePageNumber: '3',
      PageNumber: '2',
      viewKeep: 'keep',
    });

    const comp = fixture.componentInstance;
    expect(comp.activeView()).toBe('timeline');
    expect(initCareScheduleSpy).toHaveBeenCalledWith(
      expect.objectContaining({ cropSeasonId: SEASON_ID, stageId: STAGE_ID }),
      { pageIndex: 2, pageSize: 12, first: 24 },
    );
    expect(initSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('app-care-schedule-timeline')).not.toBeNull();

    comp.onViewModeChange('list');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.activeView()).toBe('list');
    expect(router.parseUrl(router.url).queryParamMap.get('view')).toBeNull();
    expect(initSpy).toHaveBeenCalledWith(expect.objectContaining({ cropSeasonId: SEASON_ID }), {
      pageIndex: 1,
      pageSize: 12,
      first: 12,
    });
    resetTaskFilter();
    await fixture.whenStable();

    comp.onViewModeChange('timeline');
    await fixture.whenStable();
    fixture.detectChanges();
    const query = router.parseUrl(router.url).queryParamMap;
    expect(query.get('view')).toBe('timeline');
    expect(query.get('viewKeep')).toBe('keep');
    expect(query.get('PageNumber')).toBeNull();
    expect(query.get('TimelinePageNumber')).toBe('3');
    expect(initCareScheduleSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ cropSeasonId: SEASON_ID, stageId: STAGE_ID }),
      { pageIndex: 2, pageSize: 12, first: 24 },
    );

    const separateSeason = router.createUrlTree([], {
      queryParams: { TimelineCropSeasonId: ZONE_ID, TimelineStageId: '' },
      queryParamsHandling: 'merge',
    });
    await router.navigateByUrl(separateSeason);
    expect(setScheduleFiltersSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ cropSeasonId: ZONE_ID, stageId: null }),
      { pageIndex: 2, pageSize: 12, first: 24 },
    );
    expect(router.parseUrl(router.url).queryParamMap.get('cropSeasonId')).toBe(SEASON_ID);
    comp.onViewModeChange('list');
    await fixture.whenStable();
    expect(
      fixture.debugElement.query(By.directive(AppFilterComponent)).injector.get(AppFilterComponent)
        .form.controls['cropSeasonId']?.value,
    ).toBeNull();
  });

  it('keeps typed Routine notes and the timeline query until the user discards the draft', async () => {
    await mountWithQuery({ view: 'timeline', viewKeep: 'keep' });
    const schedule = scheduleData();
    if (!schedule?.pagedTimeline) throw new Error('Expected schedule fixture');
    scheduleData.set({
      ...schedule,
      pagedTimeline: {
        ...schedule.pagedTimeline,
        items: [
          {
            id: STAGE_ID,
            itemKind: 'ExpectedCare',
            expectedCareId: STAGE_ID,
            cropSeasonId: SEASON_ID,
            cropSeasonStageId: STAGE_ID,
            careActionName: 'Irrigation Check',
            status: 'Planned',
          },
        ],
      },
    });
    await fixture.whenStable();
    const host: unknown = fixture.nativeElement;
    if (!(host instanceof HTMLElement)) throw new Error('Expected care task list host');
    const create = host.querySelector<HTMLButtonElement>(
      'button[data-testid="timeline-schedule-task-btn"]',
    );
    expect(create).not.toBeNull();
    create?.click();
    await fixture.whenStable();

    const notes = host.querySelector<HTMLTextAreaElement>('#care-task-create-notes');
    if (!notes) throw new Error('Expected the real care task form');
    notes.value = 'Keep these irrigation notes';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);

    const view = [...host.querySelectorAll<HTMLElement>('p-selectbutton [role="button"]')].find(
      (button) => button.textContent?.trim() === 'Task list',
    );
    if (!view) throw new Error('The task list view button is missing');
    view.click();
    await fixture.whenStable();
    const keep = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Stay on page',
    );
    expect(keep).toBeDefined();
    keep?.click();
    await fixture.whenStable();
    expect(router.parseUrl(router.url).queryParamMap.get('view')).toBe('timeline');
    expect(fixture.componentInstance.viewModeControl.value).toBe('timeline');
    expect(view.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector('#care-task-create-notes')).toBe(notes);
    expect(notes.value).toBe('Keep these irrigation notes');

    view.click();
    await fixture.whenStable();
    const discard = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Discard and leave',
    );
    expect(discard).toBeDefined();
    discard?.click();
    await fixture.whenStable();
    expect(host.querySelector('app-care-schedule-timeline')).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(view.getAttribute('aria-pressed')).toBe('true');
    const query = router.parseUrl(router.url).queryParamMap;
    expect(query.get('view')).toBeNull();
    expect(query.get('viewKeep')).toBe('keep');
  });

  it('updates the zone selector when choosing or clearing a zone from the map picker trigger', async () => {
    await mountWithQuery();
    const comp = fixture.componentInstance;

    const mapBtn = fixture.nativeElement.querySelector(
      '[data-testid="care-task-filter-zone-map-btn"]',
    );
    expect(mapBtn).not.toBeNull();

    comp.onZonePickedFromMap(ZONE_ID);
    fixture.detectChanges();

    expect(comp['zoneFilterControl'].value).toBe(ZONE_ID);
    expect(comp['selectedFilterZoneId']()).toBe(ZONE_ID);

    comp.onZonePickedFromMap(null);
    fixture.detectChanges();

    expect(comp['zoneFilterControl'].value).toBeNull();
    expect(comp['selectedFilterZoneId']()).toBeNull();
  });
});
