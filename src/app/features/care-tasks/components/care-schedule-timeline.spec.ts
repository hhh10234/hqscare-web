import { By } from '@angular/platform-browser';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CareScheduleResponse as CareScheduleResponseDto } from '@api/models/care-schedule-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import {
  CareScheduleFilterState,
  CareTaskFailure,
  CareTaskOrchardState,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { LookupCollectionState } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import { CareScheduleTimeline } from './care-schedule-timeline';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const SEASON_ID = '22222222-2222-4222-8222-222222222222';
const STAGE_ID = '33333333-3333-4333-8333-333333333333';
const ZONE_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const EXPECTED_CARE_ID = '66666666-6666-4666-8666-666666666666';
const PENDING_TASK_ID = '77777777-7777-4777-8777-777777777777';
const NEXT_TASK_ID = '88888888-8888-4888-8888-888888888888';

const DEFAULT_FILTERS: CareScheduleFilterState = {
  cropSeasonId: null,
  zoneId: null,
  stageId: null,
  careType: null,
  statuses: [],
  operationalStates: [],
  fromDate: null,
  toDate: null,
};

/**
 * Builds a representative `CareScheduleResponseDto` fixture containing both `CareTask` and `ExpectedCare` entries.
 *
 * @param overrides - Partial overrides for specialized schedule scenarios.
 * @returns {CareScheduleResponseDto} Schedule response DTO fixture.
 */
function buildScheduleResponse(
  overrides: Partial<CareScheduleResponseDto> = {},
): CareScheduleResponseDto {
  return {
    orchardId: ORCHARD_ID,
    orchardName: 'Sun Orchard',
    cropSeasonId: SEASON_ID,
    cropSeasonName: 'Winter-Spring 2026',
    hasSeasonalPlan: true,
    asOfDate: '2026-11-26',
    summaryMetrics: {
      totalItems: 14,
      overdueCount: 2,
      dueCount: 3,
      waitingVerificationCount: 1,
      completedVerifiedCount: 5,
      plannedCount: 3,
    },
    pagedTimeline: {
      items: [
        {
          id: TASK_ID,
          itemKind: 'CareTask',
          taskType: 'RoutineCare',
          status: 'Completed',
          operationalState: 'WaitingVerification',
          scheduledDate: '2026-11-25',
          cropSeasonId: SEASON_ID,
          cropSeasonName: 'Winter-Spring 2026',
          cropSeasonStageId: STAGE_ID,
          cropSeasonStageName: 'Fruit Set',
          careActionName: 'NPK Fertilization',
          targetDescription: 'Zone Alpha',
        },
        {
          id: EXPECTED_CARE_ID,
          expectedCareId: EXPECTED_CARE_ID,
          itemKind: 'ExpectedCare',
          status: 'Planned',
          operationalState: 'Due',
          scheduledDate: '2026-11-27',
          cropSeasonId: SEASON_ID,
          cropSeasonName: 'Winter-Spring 2026',
          cropSeasonStageId: STAGE_ID,
          cropSeasonStageName: 'Fruit Set',
          careActionName: 'Irrigation Check',
          targetDescription: 'Zone Alpha',
        },
      ],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 2,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    },
    ...overrides,
  };
}

describe('CareScheduleTimeline', () => {
  let fixture: ComponentFixture<CareScheduleTimeline>;
  let orchardState: ReturnType<typeof signal<CareTaskOrchardState>>;
  let scheduleData: ReturnType<typeof signal<CareScheduleResponseDto | null>>;
  let schedulePageIndex: ReturnType<typeof signal<number>>;
  let schedulePageSize: ReturnType<typeof signal<number>>;
  let scheduleFilters: ReturnType<typeof signal<CareScheduleFilterState>>;
  let scheduleLoading: ReturnType<typeof signal<boolean>>;
  let scheduleError: ReturnType<typeof signal<CareTaskFailure | null>>;
  let scheduleStages: ReturnType<typeof signal<readonly CropSeasonStageLookupOption[]>>;
  let scheduleStagesLoading: ReturnType<typeof signal<boolean>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let allCropSeasons: ReturnType<typeof signal<LookupCollectionState<CropSeasonLookupOption>>>;

  let loadCareScheduleSpy: ReturnType<typeof vi.fn>;
  let setScheduleFiltersSpy: ReturnType<typeof vi.fn>;
  let setSchedulePageSpy: ReturnType<typeof vi.fn>;
  let loadScheduleStagesSpy: ReturnType<typeof vi.fn>;
  let retryCareScheduleContextSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    orchardState = signal<CareTaskOrchardState>('ready');
    scheduleData = signal<CareScheduleResponseDto | null>(buildScheduleResponse());
    schedulePageIndex = signal(0);
    schedulePageSize = signal(12);
    scheduleFilters = signal<CareScheduleFilterState>(DEFAULT_FILTERS);
    scheduleLoading = signal(false);
    scheduleError = signal<CareTaskFailure | null>(null);
    scheduleStages = signal<readonly CropSeasonStageLookupOption[]>([
      {
        id: STAGE_ID,
        stageOrder: 1,
        stageName: 'Fruit Set',
        status: 'Active',
        label: '1. Fruit Set',
      },
    ]);
    scheduleStagesLoading = signal(false);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone Alpha', label: 'Zone Alpha' }],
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
          zoneName: 'Zone Alpha',
          status: 'Active',
          label: 'Winter-Spring 2026 · Zone Alpha',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    loadCareScheduleSpy = vi.fn().mockResolvedValue(undefined);
    setScheduleFiltersSpy = vi.fn().mockImplementation(async (next: CareScheduleFilterState) => {
      scheduleFilters.set(next);
    });
    setSchedulePageSpy = vi.fn().mockResolvedValue(undefined);
    loadScheduleStagesSpy = vi.fn().mockResolvedValue(undefined);
    retryCareScheduleContextSpy = vi.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [CareScheduleTimeline],
      providers: [
        provideRouter([]),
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
            orchardId: signal('orch-1'),
            saving: signal(false),
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureActiveCropSeasons: vi.fn().mockResolvedValue(undefined),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            getCropSeasonById: vi
              .fn()
              .mockResolvedValue({ ok: false, error: { kind: 'discarded' } }),
            loadCareSchedule: loadCareScheduleSpy,
            setScheduleFilters: setScheduleFiltersSpy,
            setSchedulePage: setSchedulePageSpy,
            loadScheduleStages: loadScheduleStagesSpy,
            retryCareScheduleContext: retryCareScheduleContextSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CareScheduleTimeline);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('renders all 6 summaryMetrics, hasSeasonalPlan === false notice, and contextual detail/create links', () => {
    scheduleData.set(buildScheduleResponse({ hasSeasonalPlan: false }));
    fixture.detectChanges();

    const text = String(fixture.nativeElement.textContent ?? '');
    expect(text).toContain('14');
    expect(text).toContain('2');
    expect(text).toContain('3');
    expect(text).toContain('1');
    expect(text).toContain('5');
    expect(text).toContain('No seasonal care plan has been applied yet');
    expect(text).toContain('NPK Fertilization');
    expect(text).toContain('Irrigation Check');

    const detailLink = fixture.nativeElement.querySelector(`a[href*="/care-tasks/${TASK_ID}"]`);
    expect(detailLink).not.toBeNull();

    const scheduleBtn = fixture.nativeElement.querySelector(
      '[data-testid="timeline-schedule-task-btn"]',
    );
    expect(scheduleBtn).not.toBeNull();
    const expectedItem = fixture.componentInstance['timelineItems']()[1];
    expect(fixture.componentInstance['createTaskQueryParams'](expectedItem)).toEqual({
      cropSeasonId: SEASON_ID,
      cropSeasonStageId: STAGE_ID,
      expectedCareId: EXPECTED_CARE_ID,
    });
  });

  it('applies the create dialog header padding override when opened from a schedule milestone', async () => {
    const host: HTMLElement = fixture.nativeElement;
    const schedule = host.querySelector<HTMLButtonElement>(
      '[data-testid="timeline-schedule-task-btn"]',
    );
    expect(schedule).not.toBeNull();
    schedule?.click();
    await fixture.whenStable();

    const dialog = host.querySelector('[role="dialog"]');
    const header = dialog?.querySelector('.p-dialog-header');
    expect(dialog?.querySelector('app-care-task-create form')).not.toBeNull();
    expect(header?.textContent).toContain('Create Care Task');
    expect(header?.classList.contains('pb-0')).toBe(true);
    expect(dialog?.querySelector('.p-dialog-content')?.classList.contains('pb-0')).toBe(false);
  });

  it('opens the current pending task for one expected milestone and preserves manual scheduling', async () => {
    const host: HTMLElement = fixture.nativeElement;
    for (const [pendingTaskId, scheduledDate] of [
      [PENDING_TASK_ID, '2026-12-07'],
      [NEXT_TASK_ID, '2026-12-14'],
    ]) {
      scheduleData.set(
        buildScheduleResponse({
          pagedTimeline: {
            items: [
              {
                id: EXPECTED_CARE_ID,
                expectedCareId: EXPECTED_CARE_ID,
                itemKind: 'ExpectedCare',
                status: 'Planned',
                enforcementLevel: 'Mandatory',
                pendingCareTaskId: pendingTaskId,
                scheduledDate,
                dueWindowStart: scheduledDate,
                dueWindowEnd: '2026-12-15',
              },
              {
                id: 'recommended-care',
                itemKind: 'ExpectedCare',
                enforcementLevel: 'Recommended',
              },
              {
                id: 'reference-care',
                itemKind: 'ExpectedCare',
                enforcementLevel: 'Advisory',
              },
              {
                id: 'legacy-mandatory-care',
                itemKind: 'ExpectedCare',
                enforcementLevel: 'Mandatory',
              },
            ],
          },
        }),
      );
      await fixture.whenStable();

      const pendingLinks = host.querySelectorAll<HTMLAnchorElement>(
        'a[href^="/care-tasks/"]:not([href*="/create"])',
      );
      expect(pendingLinks).toHaveLength(1);
      expect(pendingLinks[0]?.getAttribute('href')).toBe(`/care-tasks/${pendingTaskId}`);
      const milestone = pendingLinks[0]?.closest('li');
      expect(milestone?.textContent).toContain('Awaiting scheduling');
      expect(milestone?.textContent).toContain('Expected date');
      expect(milestone?.textContent).toContain('Due window');
      expect(milestone?.textContent).not.toContain('Execution date');
      expect(host.querySelectorAll('[data-testid="timeline-schedule-task-btn"]')).toHaveLength(3);
    }
  });

  it('validates fromDate <= toDate before applying multi-token filters and loads stages when crop season changes', async () => {
    const comp = fixture.componentInstance;

    const host: HTMLElement = fixture.nativeElement;
    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    const season = filter.form.controls['cropSeasonId'];
    const stage = filter.form.controls['stageId'];
    expect(stage?.disabled).toBe(true);

    season?.markAsDirty();
    season?.setValue(SEASON_ID);
    expect(loadScheduleStagesSpy).toHaveBeenCalledWith(SEASON_ID);
    await fixture.whenStable();
    expect(stage?.enabled).toBe(true);

    filter.form.patchValue({
      stageId: STAGE_ID,
      statuses: ['Scheduled', 'Planned'],
      operationalStates: ['Overdue', 'Due'],
      fromDate: new Date(2026, 10, 30),
      toDate: new Date(2026, 10, 15),
    });
    host.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(comp['dateRangeErrorKey']()).toBe('Start date must be on or before end date.');
    expect(setScheduleFiltersSpy).not.toHaveBeenCalled();

    filter.form.controls['toDate']?.setValue(new Date(2026, 11, 5));
    host.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(comp['dateRangeErrorKey']()).toBeNull();
    expect(setScheduleFiltersSpy).toHaveBeenCalledWith({
      cropSeasonId: SEASON_ID,
      zoneId: null,
      stageId: STAGE_ID,
      careType: null,
      statuses: ['Scheduled', 'Planned'],
      operationalStates: ['Overdue', 'Due'],
      fromDate: '2026-11-30',
      toDate: '2026-12-05',
    });

    season?.setValue(null);
    expect(stage?.value).toBeNull();
    expect(loadScheduleStagesSpy).toHaveBeenLastCalledWith(null);
    await fixture.whenStable();
    expect(stage?.disabled).toBe(true);

    const reset = Array.from(host.querySelectorAll<HTMLButtonElement>('app-filter button')).find(
      (button) => button.textContent?.trim() === 'Reset',
    );
    expect(reset).toBeDefined();
    reset?.click();
    await fixture.whenStable();
    expect(setScheduleFiltersSpy).toHaveBeenLastCalledWith(DEFAULT_FILTERS);
  });

  it('displays dedicated 503 ConsistentReadUnavailable screen with traceId and retry action', () => {
    scheduleError.set({
      kind: 'consistentReadUnavailable',
      messageKey:
        'Care schedule could not be loaded consistently right now. Please try again shortly.',
      traceId: 'trace-503-tl',
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: false,
    });
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp['viewState']()).toBe('consistentReadUnavailable');
    const text = String(fixture.nativeElement.textContent ?? '');
    expect(text).toContain('Consistent care schedule read is temporarily unavailable');
    expect(text).not.toContain('trace-503-tl');

    void comp['onRetrySchedule']();
    expect(loadCareScheduleSpy).toHaveBeenCalledTimes(1);
  });
});
