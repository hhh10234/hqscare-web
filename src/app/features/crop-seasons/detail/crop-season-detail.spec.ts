import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import localeVi from '@angular/common/locales/vi';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { CropSeasonOrchardState } from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import { parseCropSeasonError } from '../utils/crop-season-error.util';
import { CropSeasonDetail } from './crop-season-detail';

registerLocaleData(localeVi, 'vi');

const SEASON_ID = '11111111-1111-4111-8111-111111111111';
const BASELINE_ID = '22222222-2222-4222-8222-222222222222';
const GS_ID = '33333333-3333-4333-8333-333333333333';
const SS_INIT_ID = '44444444-4444-4444-8444-444444444444';
const SS_SECOND_ID = '55555555-5555-4555-8555-555555555555';
const ONE_TIME_ACTION_ID = '66666666-6666-4666-8666-666666666666';
const RECURRING_ACTION_ID = '77777777-7777-4777-8777-777777777777';
const PENDING_TASK_ID = '88888888-8888-4888-8888-888888888888';
const NEXT_PENDING_TASK_ID = '99999999-9999-4999-8999-999999999999';

/**
 * Builds a complete CropSeasonDetailDto fixture for pending/applied/closed tests.
 *
 * @param overrides - Partial fields overriding defaults.
 * @returns {CropSeasonDetailDto} Crop season detail DTO.
 */
function buildSeasonFixture(overrides?: Partial<CropSeasonDetailDto>): CropSeasonDetailDto {
  return {
    id: SEASON_ID,
    memberOrchardId: 'orch-1',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    varietyId: 'var-1',
    varietyName: 'Ri6 Durian',
    baselineLifecycleId: BASELINE_ID,
    baselineLifecycleVersion: 2,
    currentLifecycleStageId: GS_ID,
    currentLifecycleStageName: 'Fruiting',
    initialSeasonalStageId: SS_INIT_ID,
    seasonName: 'Winter-Spring 2026',
    startDate: '2026-11-01',
    endDate: '2027-02-28',
    status: 'Active',
    hasCarePlan: false,
    rowVersion: 'rv-initial',
    stages: [],
    ...overrides,
  };
}

const BASELINE_TEMPLATE: VarietyLifecycleDetailDto = {
  id: BASELINE_ID,
  version: 2,
  stages: [
    {
      id: GS_ID,
      stageOrder: 1,
      stageName: 'Fruiting',
      seasonalStages: [
        {
          id: SS_INIT_ID,
          stageOrder: 1,
          stageName: 'Fruit Set',
          careActions: [
            {
              id: RECURRING_ACTION_ID,
              careType: 'Irrigation',
              recurrence: 'Recurring',
              cycleIntervalDays: 5,
            },
            {
              id: ONE_TIME_ACTION_ID,
              careType: 'Basal Fertilizer',
              recurrence: 'OneTime',
              milestone: 'Day 7',
              instructions: 'Apply around trunk',
            },
          ],
        },
        {
          id: SS_SECOND_ID,
          stageOrder: 2,
          stageName: 'Maturation',
          careActions: [
            {
              id: '88888888-8888-4888-8888-888888888888',
              careType: 'Should NOT appear in oneTimeDates',
              recurrence: 'OneTime',
              milestone: 'Later stage',
            },
          ],
        },
      ],
    },
  ],
};

const PUBLISHED_SUMMARY: SeasonProductionSummaryDto = {
  id: 'sum-1',
  cropSeasonId: SEASON_ID,
  isPublished: true,
  orchardId: 'orch-1',
  orchardName: 'Sun Orchard',
  publicationDate: '2026-11-26',
  publishedAt: '2026-11-26T05:00:00Z',
  publishedByUserId: 'u-1',
  seasonName: 'Winter-Spring 2026',
  totalYield: 1850,
  zoneId: 'zone-1',
  zoneName: 'Zone Alpha',
  summaryGrades: [
    { id: 'sg-1', harvestGradeId: 'g-1', gradeName: 'Grade A', quantity: 1480, percentage: 80 },
  ],
};

describe('CropSeasonDetail', () => {
  let fixture: ComponentFixture<CropSeasonDetail>;
  let paramMap$: BehaviorSubject<ParamMap>;
  let orchardState: ReturnType<typeof signal<CropSeasonOrchardState>>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let getLifecycleByIdSpy: ReturnType<typeof vi.fn>;
  let applyCarePlanSpy: ReturnType<typeof vi.fn>;
  let getPublishedSummarySpy: ReturnType<typeof vi.fn>;
  let getPreviewSpy: ReturnType<typeof vi.fn>;
  let publishSummarySpy: ReturnType<typeof vi.fn>;
  let getSeasonalCarePlanSpy: ReturnType<typeof vi.fn>;
  let getCarePlanAdjustmentsSpy: ReturnType<typeof vi.fn>;
  let adjustCarePlanSpy: ReturnType<typeof vi.fn>;
  let reviewStageSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ id: SEASON_ID }));
    orchardState = signal<CropSeasonOrchardState>('ready');
    getByIdSpy = vi.fn();
    getLifecycleByIdSpy = vi.fn();
    applyCarePlanSpy = vi.fn();
    getPublishedSummarySpy = vi.fn();
    getPreviewSpy = vi.fn();
    publishSummarySpy = vi.fn();
    getSeasonalCarePlanSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        cropSeasonId: SEASON_ID,
        appliedLifecycleVersion: 2,
        createdDate: '2026-11-02',
        rowVersion: 'rv-plan-default',
        activeStage: null,
        expectedCares: [],
      },
    });
    getCarePlanAdjustmentsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });
    adjustCarePlanSpy = vi.fn();
    reviewStageSpy = vi.fn();
    messageAddSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [CropSeasonDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        {
          provide: ProfileService,
          useValue: { profile: signal({ id: 'owner-fixture', fullName: 'Vườn An' }) },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        { provide: MessageService, useValue: { add: messageAddSpy } },
        {
          provide: CropSeasonService,
          useValue: {
            technical: signal(true),
            technicalSchedule: vi.fn().mockResolvedValue({
              cropSeasonId: SEASON_ID,
              pagedTimeline: {
                items: [{ careActionName: 'Scheduled inspection', scheduledDate: '2026-11-15' }],
              },
            }),
            recipient: signal({ ownerId: 'owner-fixture', ownerName: 'Vườn An' }),
            orchardState,
            orchardId: signal('orch-1'),
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            getById: getByIdSpy,
            getLifecycleById: getLifecycleByIdSpy,
            applyCarePlan: applyCarePlanSpy,
            getPublishedProductionSummary: getPublishedSummarySpy,
            getProductionSummaryPreview: getPreviewSpy,
            publishProductionSummary: publishSummarySpy,
            getSeasonalCarePlan: getSeasonalCarePlanSpy,
            getCarePlanAdjustments: getCarePlanAdjustmentsSpy,
            adjustCarePlan: adjustCarePlanSpy,
            reviewStage: reviewStageSpy,
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('rejects malformed :id without calling service APIs', async () => {
    paramMap$.next(convertToParamMap({ id: 'invalid-id' }));
    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Invalid crop season ID');
    expect(getByIdSpy).not.toHaveBeenCalled();
  });

  it('builds dynamic oneTimeDates (initialSeasonalStage OneTime only) and optional expectedReviewDates, enforces season bounds, displays warnings, and refreshes detail', async () => {
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: buildSeasonFixture() });
    getPublishedSummarySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'summaryNotFound',
        messageKey: 'Production summary has not been published for this crop season yet.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getLifecycleByIdSpy.mockResolvedValueOnce({ ok: true, value: BASELINE_TEMPLATE });

    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(Object.keys(comp['oneTimeDatesGroup'].controls)).toEqual([ONE_TIME_ACTION_ID]);
    expect(Object.keys(comp['expectedReviewDatesGroup'].controls)).toEqual([
      SS_INIT_ID,
      SS_SECOND_ID,
    ]);

    // Out-of-bounds date before season startDate is rejected client-side
    comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].setValue(new Date(2026, 9, 15));
    await comp['submitApplyCarePlan']();
    await fixture.whenStable();
    expect(applyCarePlanSpy).not.toHaveBeenCalled();

    // Valid date inside season range submits ApplySeasonalCarePlanRequestDto
    comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].setValue(new Date(2026, 10, 8));
    comp['expectedReviewDatesGroup'].controls[SS_INIT_ID].setValue(new Date(2026, 11, 20));
    comp['carePlanForm'].markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    applyCarePlanSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        cropSeasonId: SEASON_ID,
        rowVersion: 'rv-applied',
        activeStage: { expectedCares: [{ pendingCareTaskId: PENDING_TASK_ID }] },
        warnings: ['Adjusted initial scheduled date to match active stage window.'],
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildSeasonFixture({
        hasCarePlan: true,
        rowVersion: 'rv-applied',
        stages: [
          {
            stageId: SS_INIT_ID,
            stageOrder: 1,
            stageName: 'Fruit Set',
            status: 'Active',
            startDate: '2026-11-01',
            expectedReviewDate: '2026-12-20',
            expectedCares: [
              {
                expectedCareId: 'ec-1',
                careActionId: ONE_TIME_ACTION_ID,
                careType: 'Basal Fertilizer',
                recurrence: 'OneTime',
                expectedDate: '2026-11-08',
                pendingCareTaskId: PENDING_TASK_ID,
              },
            ],
          },
        ],
      }),
    });

    await comp['submitApplyCarePlan']();
    await fixture.whenStable();

    expect(applyCarePlanSpy).toHaveBeenCalledTimes(1);
    expect(applyCarePlanSpy.mock.calls[0]?.[1]).toEqual({
      rowVersion: 'rv-initial',
      oneTimeDates: { [ONE_TIME_ACTION_ID]: '2026-11-08' },
      expectedReviewDates: { [SS_INIT_ID]: '2026-12-20' },
    });
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Adjusted initial scheduled date to match active stage window.',
    );
    expect(fixture.nativeElement.textContent).toContain('Basal Fertilizer');
    expect(fixture.nativeElement.textContent).toContain('08/11/2026');
    expect(
      fixture.nativeElement.querySelector(`a[href="/care-tasks/${PENDING_TASK_ID}"]`),
    ).toBeNull();
  });

  it('keeps the initial dates and unapplied plan when a proposed plan date is out of range', async () => {
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: buildSeasonFixture() });
    getPublishedSummarySpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({
          status: 404,
          error: { status: 404, errorCode: 'SeasonProductionSummary.NotFound' },
        }),
      ),
    });
    getLifecycleByIdSpy.mockResolvedValueOnce({ ok: true, value: BASELINE_TEMPLATE });
    const errorCode = 'CropSeason.CarePlanDateOutOfRange';
    applyCarePlanSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({ status: 400, error: { status: 400, errorCode } }),
      ),
    });

    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const oneTimeDate = comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID];
    const date = new Date(2026, 10, 8);
    oneTimeDate.setValue(date);
    await comp['submitApplyCarePlan']();
    await fixture.whenStable();

    expect(applyCarePlanSpy).toHaveBeenCalledWith(
      SEASON_ID,
      expect.objectContaining({
        rowVersion: 'rv-initial',
        oneTimeDates: { [ONE_TIME_ACTION_ID]: '2026-11-08' },
      }),
      expect.any(Array),
      expect.any(Array),
      expect.any(Function),
    );
    expect(fixture.nativeElement.textContent).toContain(
      'The proposed care plan or review would produce a date outside the supported calendar.',
    );
    expect(comp['applyFailure']()?.fieldErrors).toEqual({});
    expect(comp['applyFailure']()?.oneTimeDateErrors).toEqual({});
    expect(oneTimeDate.value).toEqual(date);
    expect(comp['detail']()?.hasCarePlan).toBe(false);
    expect(getByIdSpy).toHaveBeenCalledTimes(1);
    expect(messageAddSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success' }),
    );
  });

  it('handles 409 Common.ConcurrencyConflict and 409 CropSeason.CarePlanAlreadyApplied cleanly', async () => {
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: buildSeasonFixture() });
    getPublishedSummarySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'summaryNotFound',
        messageKey: 'Production summary has not been published for this crop season yet.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getLifecycleByIdSpy.mockResolvedValueOnce({ ok: true, value: BASELINE_TEMPLATE });

    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].setValue(new Date(2026, 10, 8));

    applyCarePlanSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This crop season was updated by another session. Reload the latest data before saving.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    await comp['submitApplyCarePlan']();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Reload latest crop season');

    applyCarePlanSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'carePlanAlreadyApplied',
        messageKey: 'A seasonal care plan has already been applied to this crop season.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildSeasonFixture({ hasCarePlan: true, stages: [] }),
    });

    await comp['submitApplyCarePlan']();
    await fixture.whenStable();
    expect(comp['detail']()?.hasCarePlan).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Seasonal stages & expected care schedule');
  });

  it('transitions UC-087 from unpublished (404 summaryNotFound) through preview and handles 409 AlreadyPublished by reloading published summary', async () => {
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildSeasonFixture({ status: 'Closed', hasCarePlan: false }),
    });
    getPublishedSummarySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'summaryNotFound',
        messageKey: 'Production summary has not been published for this crop season yet.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    vi.spyOn(TestBed.inject(CropSeasonService), 'technical').mockReturnValue(false);
    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(comp['summaryState']()).toBe('unpublished');
    expect(fixture.nativeElement.textContent).toContain('Not published yet');
    expect(fixture.nativeElement.textContent).not.toContain('Apply seasonal care plan');

    publishSummarySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'alreadyPublished',
        messageKey: 'Production summary has already been published for this crop season.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getPublishedSummarySpy.mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });

    await comp['onConfirmPublish']();
    await fixture.whenStable();

    expect(getPublishedSummarySpy).toHaveBeenCalledTimes(2);
    expect(comp['summaryState']()).toBe('published');
    expect(fixture.nativeElement.textContent).toContain('26/11/2026');
    expect(fixture.nativeElement.textContent).toContain('Grade A');
  });

  it('shows a dash for missing expected care recurrence and translates known recurrence', async () => {
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildSeasonFixture({
        hasCarePlan: true,
        stages: [
          {
            stageId: SS_INIT_ID,
            status: 'Active',
            expectedCares: [
              {
                careActionId: RECURRING_ACTION_ID,
                careType: 'Irrigation',
                assignedOwnerUserId: 'owner-fixture',
              },
              {
                careActionId: ONE_TIME_ACTION_ID,
                careType: 'Fertilizing',
                recurrence: 'OneTime',
                assignedOwnerUserId: 'unresolved-owner-id',
              },
            ],
          },
        ],
      }),
    });
    getPublishedSummarySpy.mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', {
      'One-time': 'Một lần',
      Fertilization: 'Bón phân',
      Irrigation: 'Unwanted name translation',
      'Owner name unavailable': 'Chưa có tên người phụ trách',
    });
    await firstValueFrom(translate.use('vi'));
    const translateSpy = vi.spyOn(translate, 'translate');

    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const badges = [...root.querySelectorAll('article li p-tag')].map((tag) =>
      tag.textContent.trim(),
    );
    expect(badges).toEqual(['—', 'Một lần']);
    expect(root.textContent).toContain('Irrigation');
    expect(root.textContent).not.toContain('Unwanted name translation');
    expect(root.textContent).toContain('Bón phân');
    expect(root.textContent).toContain('Vườn An');
    expect(root.textContent).toContain('Chưa có tên người phụ trách');
    expect(root.textContent).not.toContain('unresolved-owner-id');
    expect(translateSpy.mock.calls.map(([key]) => key)).not.toContain('—');
  });

  it('embeds UC-049 care plan overview, enables UC-050 stage review dialog on Active stage, hides owner timeline deep link, and refreshes after stage review', async () => {
    getByIdSpy
      .mockResolvedValueOnce({
        ok: true,
        value: buildSeasonFixture({
          hasCarePlan: true,
          stages: [
            {
              stageId: SS_INIT_ID,
              stageOrder: 1,
              stageName: 'Fruit Set',
              status: 'Active',
              startDate: '2026-11-01',
              expectedReviewDate: '2026-11-26',
              expectedCares: [],
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        value: buildSeasonFixture({
          hasCarePlan: true,
          rowVersion: 'rv-after-review',
          stages: [
            {
              stageId: SS_INIT_ID,
              stageOrder: 1,
              stageName: 'Fruit Set',
              status: 'Active',
              startDate: '2026-11-01',
              expectedReviewDate: '2026-12-10',
              expectedCares: [],
            },
          ],
        }),
      });
    getPublishedSummarySpy.mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });

    fixture = TestBed.createComponent(CropSeasonDetail);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    const text = String(fixture.nativeElement.textContent ?? '');
    expect(text).toContain('Care schedule timeline');
    await comp['showSchedule']();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Scheduled inspection');
    expect(text).toContain('Seasonal care plan overview & adjustments');
    expect(text).toContain('Review active stage');
    expect(getSeasonalCarePlanSpy).toHaveBeenCalledTimes(1);
    expect(getCarePlanAdjustmentsSpy).toHaveBeenCalledTimes(1);

    const timelineLink = fixture.nativeElement.querySelector('a[href*="/care-tasks"]');
    expect(timelineLink).toBeNull();

    comp['openStageReviewDialog']();
    expect(comp['stageReviewDialogVisible']()).toBe(true);

    const completion = comp['onStageReviewCompleted']({
      cropSeasonId: SEASON_ID,
      nextActivatedStage: {
        stageId: SS_SECOND_ID,
        pendingCareTaskIds: [NEXT_PENDING_TASK_ID],
      },
    });
    expect(comp['pendingCareTaskIdsAfterWrite']()).toEqual([NEXT_PENDING_TASK_ID]);
    await completion;
    await fixture.whenStable();

    expect(comp['stageReviewDialogVisible']()).toBe(false);
    expect(comp['pendingCareTaskIdsAfterWrite']()).toEqual([]);
    expect(getByIdSpy).toHaveBeenCalledTimes(2);
    expect(getSeasonalCarePlanSpy).toHaveBeenCalledTimes(2);
    expect(getCarePlanAdjustmentsSpy).toHaveBeenCalledTimes(2);
  });

  describe('season updates, conflicts and session ownership', () => {
    function failure(kind: string, extra = {}) {
      return {
        ok: false,
        error: {
          kind,
          messageKey: kind,
          fieldErrors: {},
          oneTimeDateErrors: {},
          expectedReviewDateErrors: {},
          unmappedErrors: [],
          uncertain: false,
          ...extra,
        },
      };
    }

    async function mount(overrides: Partial<CropSeasonDetailDto> = {}) {
      getByIdSpy.mockResolvedValue({ ok: true, value: buildSeasonFixture(overrides) });
      getPublishedSummarySpy.mockResolvedValue(failure('summaryNotFound'));
      getLifecycleByIdSpy.mockResolvedValue({ ok: true, value: BASELINE_TEMPLATE });
      fixture = TestBed.createComponent(CropSeasonDetail);
      await fixture.whenStable();
      return fixture.componentInstance;
    }

    it.each(['notFound', 'orchardNotFound', 'error'])(
      'recovers from %s without showing a stale season',
      async (kind) => {
        getByIdSpy.mockResolvedValueOnce(failure(kind));
        const comp = await mount();
        expect(comp['viewState']()).toBe(kind);
        expect(comp['detail']()).toBeNull();
        comp['onRetryLoad']();
        await fixture.whenStable();
        expect(comp['detail']()?.id).toBe(SEASON_ID);
        expect(comp['loadFailure']()).toBeNull();
      },
    );

    it.each(['noOrchard', 'error'] as const)(
      'stops before reading season data when orchard lookup returns %s',
      async (state) => {
        orchardState.set(state);
        vi.mocked(TestBed.inject(CropSeasonService).ensureOrchardReady).mockResolvedValueOnce(null);
        const comp = await mount();
        expect(comp['viewState']()).toBe('error');
        expect(comp['loadFailure']()?.kind).toBe(
          state === 'noOrchard' ? 'orchardNotFound' : 'error',
        );
        expect(getByIdSpy).not.toHaveBeenCalled();
        expect(getPublishedSummarySpy).not.toHaveBeenCalled();
      },
    );

    it('retries the pinned baseline and keeps review-only edits after a conflict reload', async () => {
      getLifecycleByIdSpy.mockResolvedValueOnce(failure('error'));
      const comp = await mount();
      expect(comp['baselineLoadError']()?.kind).toBe('error');
      comp['onRetryBaselineLifecycle']();
      await fixture.whenStable();
      expect(comp['baselineLoadError']()).toBeNull();
      const date = new Date(2026, 11, 12);
      comp['expectedReviewDatesGroup'].controls[SS_INIT_ID].setValue(date);
      comp['keepDraftAfterConflict']();
      expect(comp['conflictDismissed']()).toBe(true);
      getByIdSpy.mockResolvedValueOnce({
        ok: true,
        value: buildSeasonFixture({ rowVersion: 'latest' }),
      });
      comp['reloadAfterConflict']();
      await fixture.whenStable();
      expect(comp['conflictDismissed']()).toBe(false);
      expect(comp['detail']()?.rowVersion).toBe('latest');
      expect(comp['expectedReviewDatesGroup'].controls[SS_INIT_ID].value).toEqual(date);
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(applyCarePlanSpy).not.toHaveBeenCalled();
    });

    it('retains action dates only for the same baseline and resolves the latest discard request', async () => {
      const comp = await mount();
      const date = new Date(2026, 11, 3);
      comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].setValue(date);
      comp['reloadAfterConflict']();
      await fixture.whenStable();
      expect(comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].value).toEqual(date);
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      const first = comp.confirmDiscardChanges();
      const latest = comp.confirmDiscardChanges();
      expect(await first).toBe(false);
      comp['resolveDiscard'](true);
      expect(await latest).toBe(true);
      expect(comp['discardVisible']()).toBe(false);
      getByIdSpy.mockResolvedValueOnce({
        ok: true,
        value: buildSeasonFixture({ baselineLifecycleId: GS_ID }),
      });
      comp['reloadAfterConflict']();
      await fixture.whenStable();
      expect(comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].value).toBeNull();
      expect(comp.hasUnsavedChanges()).toBe(false);
    });

    it('shows server date feedback once and clears only the edited field', async () => {
      const comp = await mount();
      comp['clearOneTimeError'](ONE_TIME_ACTION_ID);
      comp['clearExpectedReviewError'](SS_INIT_ID);
      comp['oneTimeDatesGroup'].controls[ONE_TIME_ACTION_ID].setValue(new Date(2026, 11, 1));
      applyCarePlanSpy.mockResolvedValueOnce(
        failure('validation', {
          oneTimeDateErrors: { [ONE_TIME_ACTION_ID]: 'action date' },
          expectedReviewDateErrors: { [SS_INIT_ID]: 'review date' },
          unmappedErrors: ['validation', 'other', 'other'],
        }),
      );
      await comp['submitApplyCarePlan']();
      expect(comp['applyBannerErrors']()).toEqual(['validation', 'other']);
      expect(comp['getOneTimeError'](ONE_TIME_ACTION_ID)).toBe('action date');
      expect(comp['getExpectedReviewError'](SS_INIT_ID)).toBe('review date');
      comp['clearOneTimeError'](RECURRING_ACTION_ID);
      comp['clearExpectedReviewError'](SS_SECOND_ID);
      expect(comp['hasOneTimeError'](ONE_TIME_ACTION_ID)).toBe(true);
      expect(comp['hasExpectedReviewError'](SS_INIT_ID)).toBe(true);
      comp['clearOneTimeError'](ONE_TIME_ACTION_ID);
      expect(comp['getOneTimeError'](ONE_TIME_ACTION_ID)).toBeNull();
      expect(comp['getExpectedReviewError'](SS_INIT_ID)).toBe('review date');
      comp['clearExpectedReviewError'](SS_INIT_ID);
      expect(comp['getExpectedReviewError'](SS_INIT_ID)).toBeNull();
      comp['expectedReviewDatesGroup'].controls[SS_INIT_ID].setValue(new Date(2027, 4, 1));
      expect(comp['getExpectedReviewError'](SS_INIT_ID)).toContain('within the crop season');
    });

    it('refreshes the token on mutation and stage reload, ignoring a review from another season', async () => {
      const comp = await mount({ hasCarePlan: true });
      comp['toggleStageExpanded'](SS_INIT_ID);
      expect(comp['isStageExpanded'](SS_INIT_ID)).toBe(true);
      comp['toggleStageExpanded'](SS_INIT_ID);
      expect(comp['isStageExpanded'](SS_INIT_ID)).toBe(false);
      comp['openStageReviewDialog']();
      expect(comp['stageReviewDialogVisible']()).toBe(false);
      comp['closeStageReviewDialog']();
      await comp['onStageReviewCompleted']({ cropSeasonId: BASELINE_ID });
      expect(getByIdSpy).toHaveBeenCalledTimes(1);
      getByIdSpy.mockResolvedValueOnce({
        ok: true,
        value: buildSeasonFixture({ hasCarePlan: true, rowVersion: 'adjusted' }),
      });
      await comp['onCarePlanMutated']();
      expect(comp['detail']()?.rowVersion).toBe('adjusted');
      const tick = comp['carePlanRefreshTick']();
      await comp['onStageReviewReloadRequested']();
      expect(comp['carePlanRefreshTick']()).toBe(tick + 1);
      expect(getByIdSpy).toHaveBeenCalledTimes(3);
    });

    it('recovers from a summary read failure and publishes only once after explicit confirmation', async () => {
      getPublishedSummarySpy.mockResolvedValueOnce(failure('error'));
      const comp = await mount({ status: 'Closed' });
      expect(comp['summaryState']()).toBe('error');
      comp['onOpenPublishConfirm']();
      expect(comp['publishConfirmVisible']()).toBe(false);
      await comp['onRetryProductionSummary']();
      expect(comp['summaryState']()).toBe('unpublished');
      getPreviewSpy
        .mockResolvedValueOnce(failure('noHarvestRecords'))
        .mockResolvedValueOnce({ ok: true, value: { ...PUBLISHED_SUMMARY, isPublished: false } });
      await comp['onPreviewProductionSummary']();
      expect(comp['summaryError']()?.kind).toBe('noHarvestRecords');
      const preview = comp['onPreviewProductionSummary']();
      await comp['onPreviewProductionSummary']();
      await preview;
      expect(comp['productionPreview']()?.totalYield).toBe(1850);
      expect(getPreviewSpy).toHaveBeenCalledTimes(2);
      comp['onOpenPublishConfirm']();
      comp['onCancelPublish']();
      expect(comp['publishConfirmVisible']()).toBe(false);
      expect(publishSummarySpy).not.toHaveBeenCalled();
      comp['onOpenPublishConfirm']();
      publishSummarySpy.mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });
      const publishing = comp['onConfirmPublish']();
      const cannotDiscard = comp.confirmDiscardChanges();
      comp['onCancelPublish']();
      expect(comp['publishConfirmVisible']()).toBe(true);
      await comp['onConfirmPublish']();
      expect(await cannotDiscard).toBe(false);
      await publishing;
      expect(comp['summaryState']()).toBe('published');
      expect(comp['productionPreview']()).toBeNull();
      expect(comp['productionSummary']()?.id).toBe('sum-1');
      expect(publishSummarySpy).toHaveBeenCalledTimes(1);
      await comp['onPreviewProductionSummary']();
      expect(getPreviewSpy).toHaveBeenCalledTimes(2);
    });

    it('does not publish a cancelled season or consume late responses on another route', async () => {
      const comp = await mount({ status: 'Cancelled' });
      await comp['onConfirmPublish']();
      expect(publishSummarySpy).not.toHaveBeenCalled();
      getPreviewSpy.mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });
      const preview = comp['onPreviewProductionSummary']();
      paramMap$.next(convertToParamMap({}));
      await preview;
      expect(comp['productionPreview']()).toBeNull();
      await comp['onCarePlanMutated']();
      await comp['onRetryProductionSummary']();
      await comp['onStageReviewReloadRequested']();
      expect(getByIdSpy).toHaveBeenCalledTimes(1);
      expect(getPublishedSummarySpy).toHaveBeenCalledTimes(1);
    });

    it('keeps uncertain publication errors visible and drops a late success after navigation', async () => {
      const comp = await mount({ status: 'Closed' });
      publishSummarySpy
        .mockResolvedValueOnce(failure('error', { uncertain: true }))
        .mockResolvedValueOnce({ ok: true, value: PUBLISHED_SUMMARY });
      await comp['onConfirmPublish']();
      expect(comp['summaryError']()?.uncertain).toBe(true);
      expect(comp['productionSummary']()).toBeNull();
      const late = comp['onConfirmPublish']();
      paramMap$.next(convertToParamMap({ id: 'invalid' }));
      await late;
      expect(comp['productionSummary']()).toBeNull();
      expect(messageAddSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success' }),
      );
    });
  });
});
