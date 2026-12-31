import { By } from '@angular/platform-browser';
import { Dialog } from 'primeng/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { CropSeasonStageResponse as CropSeasonStageDto } from '@api/models/crop-season-stage-response';
import { VarietyLifecycleDetailResponse as VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import { of } from 'rxjs';
import { MessageService } from 'primeng/api';
import { CropSeasonOrchardState } from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import { parseCropSeasonError } from '../utils/crop-season-error.util';
import { CropSeasonStageReviewDialog } from './crop-season-stage-review-dialog';

const SEASON_ID = '11111111-1111-4111-8111-111111111111';
const BASELINE_ID = '22222222-2222-4222-8222-222222222222';
const GS_ID = '33333333-3333-4333-8333-333333333333';
const STAGE_1_ID = '44444444-4444-4444-8444-444444444444';
const STAGE_2_ID = '55555555-5555-4555-8555-555555555555';
const NEXT_ONETIME_ID = '66666666-6666-4666-8666-666666666666';
const NEXT_RECURRING_ID = '77777777-7777-4777-8777-777777777777';

const ACTIVE_STAGE: CropSeasonStageDto = {
  stageId: STAGE_1_ID,
  stageOrder: 1,
  stageName: 'Fruit Set',
  status: 'Active',
  startDate: '2026-11-01',
  expectedReviewDate: '2026-11-26',
  expectedCares: [],
};

/**
 * Creates a fixture for `CropSeasonDetailDto` with two sequential stages (`Active` and `NotStarted`).
 *
 * @returns {CropSeasonDetailDto} Crop season fixture for stage review testing.
 */
function buildSeasonFixture(): CropSeasonDetailDto {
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
    initialSeasonalStageId: STAGE_1_ID,
    seasonName: 'Winter-Spring 2026',
    startDate: '2026-11-01',
    endDate: '2027-02-28',
    status: 'Active',
    hasCarePlan: true,
    rowVersion: 'rv-stage-1',
    stages: [
      ACTIVE_STAGE,
      {
        stageId: STAGE_2_ID,
        stageOrder: 2,
        stageName: 'Maturation',
        status: 'NotStarted',
        expectedCares: [],
      },
    ],
  };
}

const BASELINE_LIFECYCLE: VarietyLifecycleDetailDto = {
  id: BASELINE_ID,
  version: 2,
  stages: [
    {
      id: GS_ID,
      stageOrder: 1,
      stageName: 'Fruiting',
      seasonalStages: [
        {
          id: STAGE_1_ID,
          stageOrder: 1,
          stageName: 'Fruit Set',
          careActions: [],
        },
        {
          id: STAGE_2_ID,
          stageOrder: 2,
          stageName: 'Maturation',
          careActions: [
            {
              id: NEXT_ONETIME_ID,
              careType: 'Potassium Boost',
              recurrence: 'OneTime',
              milestone: 'Early maturation',
            },
            {
              id: NEXT_RECURRING_ID,
              careType: 'Leaf Wash',
              recurrence: 'Recurring',
              cycleIntervalDays: 14,
            },
          ],
        },
      ],
    },
  ],
};

@Component({
  imports: [CropSeasonStageReviewDialog],
  template: `
    <app-crop-season-stage-review-dialog
      [visible]="visible()"
      [season]="season()"
      [activeStage]="activeStage()"
      [carePlanRowVersion]="carePlanRowVersion()"
      (closed)="closedCount = closedCount + 1"
      (reviewCompleted)="completedCount = completedCount + 1"
      (reloadRequested)="reloadCount = reloadCount + 1"
    />
  `,
})
class TestHostComponent {
  readonly dialogChild = viewChild.required(CropSeasonStageReviewDialog);
  readonly visible = signal(true);
  readonly season = signal<CropSeasonDetailDto>(buildSeasonFixture());
  readonly activeStage = signal<CropSeasonStageDto>(ACTIVE_STAGE);
  readonly carePlanRowVersion = signal<string | null>('rv-plan-latest');
  closedCount = 0;
  completedCount = 0;
  reloadCount = 0;
}

describe('CropSeasonStageReviewDialog', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let getLifecycleByIdSpy: ReturnType<typeof vi.fn>;
  let reviewStageSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T10:00:00+07:00'));

    getLifecycleByIdSpy = vi.fn().mockResolvedValue({ ok: true, value: BASELINE_LIFECYCLE });
    reviewStageSpy = vi.fn();
    messageAddSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('CooperativeRepresentative'),
          },
        },
        { provide: MessageService, useValue: { add: messageAddSpy } },
        {
          provide: CropSeasonService,
          useValue: {
            technical: signal(true),
            choices: signal(null),
            recipient: signal(null),
            orchardState: signal<CropSeasonOrchardState>('ready'),
            getLifecycleById: getLifecycleByIdSpy,
            reviewStage: reviewStageSpy,
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  /**
   * Returns the mounted `CropSeasonStageReviewDialog` child component instance.
   *
   * @returns {CropSeasonStageReviewDialog} Mounted dialog component.
   */
  function getDialogComponent(): CropSeasonStageReviewDialog {
    return fixture.componentInstance.dialogChild();
  }

  it('rejects future reviewDate (VN UTC+7), enforces Keep reason & nextReviewDate > reviewDate, and submits Keep payload', async () => {
    reviewStageSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        stageReviewId: 'rev-1',
        cropSeasonId: SEASON_ID,
        cropSeasonStageId: STAGE_1_ID,
        decision: 'Keep',
        rowVersion: 'rv-plan-2',
      },
    });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const comp = getDialogComponent();
    // Future date (2026-11-27 when VN time is 2026-11-26) rejected
    comp['reviewForm'].controls.reviewDate.setValue(new Date(2026, 10, 27));
    comp['reviewForm'].controls.fieldObservations.setValue('Fruit size uniform');
    comp['reviewForm'].controls.nextReviewDate.setValue(new Date(2026, 10, 27));
    comp['reviewForm'].controls.reason.setValue('   '); // blank Keep reason rejected
    await comp['submitReview']();
    expect(reviewStageSpy).not.toHaveBeenCalled();

    // Valid today date, nextReviewDate <= reviewDate still rejected
    comp['reviewForm'].controls.reviewDate.setValue(new Date(2026, 10, 26));
    comp['reviewForm'].controls.nextReviewDate.setValue(new Date(2026, 10, 26));
    comp['reviewForm'].controls.reason.setValue('Monitor brix level one more week');
    await comp['submitReview']();
    expect(comp['getFieldError']('nextReviewDate')).toContain('after the review date');
    expect(reviewStageSpy).not.toHaveBeenCalled();

    // Fix nextReviewDate -> submits Keep cleanly
    comp['reviewForm'].controls.nextReviewDate.setValue(new Date(2026, 11, 3));
    await comp['submitReview']();
    expect(reviewStageSpy).toHaveBeenCalledWith(
      SEASON_ID,
      STAGE_1_ID,
      expect.objectContaining({
        decision: 'Keep',
        reviewDate: '2026-11-26',
        nextReviewDate: '2026-12-03',
        reason: 'Monitor brix level one more week',
        nextStageOneTimeDates: {},
        rowVersion: 'rv-plan-latest',
      }),
      [],
      expect.any(Function),
    );
    expect(fixture.componentInstance.completedCount).toBe(1);
  });

  it('keeps the active stage and review inputs when a proposed review date is out of range', async () => {
    const errorCode = 'CropSeason.CarePlanDateOutOfRange';
    reviewStageSpy.mockResolvedValueOnce({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({ status: 400, error: { status: 400, errorCode } }),
      ),
    });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    const comp = getDialogComponent();
    const nextDate = new Date(2026, 11, 3);
    comp['reviewForm'].patchValue({
      decision: 'Keep',
      reviewDate: new Date(2026, 10, 26),
      fieldObservations: 'Fruit size uniform',
      reason: 'Monitor brix level one more week',
      nextReviewDate: nextDate,
    });

    await comp['submitReview']();
    await fixture.whenStable();

    expect(reviewStageSpy).toHaveBeenCalledWith(
      SEASON_ID,
      STAGE_1_ID,
      expect.objectContaining({ nextReviewDate: '2026-12-03', rowVersion: 'rv-plan-latest' }),
      [],
      expect.any(Function),
    );
    const summary =
      'The proposed care plan or review would produce a date outside the supported calendar.';
    expect(fixture.nativeElement.textContent).not.toContain(summary);
    expect(messageAddSpy).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary,
    });
    expect(comp['failure']()?.fieldErrors).toEqual({});
    expect(comp['reviewForm'].controls.nextReviewDate.value).toEqual(nextDate);
    expect(fixture.componentInstance.activeStage().status).toBe('Active');
    expect(fixture.componentInstance.completedCount).toBe(0);
    expect(fixture.componentInstance.closedCount).toBe(0);
    expect(messageAddSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success' }),
    );
  });

  it('loads next-stage OneTime actions on Transition, forces nextReviewDate null, allows optional reason, and handles 400 UnfinishedTasksRemain & 409 conflict', async () => {
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const comp = getDialogComponent();
    comp['reviewForm'].controls.decision.setValue('Transition');
    await fixture.whenStable();

    expect(comp['reviewForm'].controls.nextReviewDate.value).toBeNull();
    expect(Object.keys(comp['nextStageOneTimeDatesGroup'].controls)).toEqual([NEXT_ONETIME_ID]);

    comp['reviewForm'].controls.reviewDate.setValue(new Date(2026, 10, 26));
    comp['reviewForm'].controls.fieldObservations.setValue('Ready for maturation');
    comp['nextStageOneTimeDatesGroup'].controls[NEXT_ONETIME_ID].setValue(new Date(2026, 11, 10));

    // Unfinished tasks error renders deep link to care schedule timeline
    reviewStageSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'unfinishedTasksRemain',
        messageKey: 'Cannot transition stage while unfinished care tasks remain.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        nextStageOneTimeDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await comp['submitReview']();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('View unfinished care tasks');

    // ConcurrencyConflict requests reload without wiping draft
    reviewStageSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This crop season was updated by another session. Reload the latest data before saving.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        nextStageOneTimeDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await comp['submitReview']();
    comp['onReloadAfterConflict']();
    expect(fixture.componentInstance.reloadCount).toBe(1);

    // Valid Transition submits with null nextReviewDate, null reason when omitted, and nextStageOneTimeDates
    reviewStageSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        stageReviewId: 'rev-2',
        cropSeasonId: SEASON_ID,
        cropSeasonStageId: STAGE_1_ID,
        decision: 'Transition',
        rowVersion: 'rv-plan-3',
      },
    });
    await comp['submitReview']();
    expect(reviewStageSpy).toHaveBeenLastCalledWith(
      SEASON_ID,
      STAGE_1_ID,
      expect.objectContaining({
        decision: 'Transition',
        reviewDate: '2026-11-26',
        nextReviewDate: null,
        reason: null,
        nextStageOneTimeDates: { [NEXT_ONETIME_ID]: '2026-12-10' },
      }),
      [NEXT_ONETIME_ID],
      expect.any(Function),
    );
  }, 15_000);

  it('keeps the review and recovery through pending Escape, then closes when idle', async () => {
    type ReviewResult = Awaited<ReturnType<CropSeasonService['reviewStage']>>;
    let settle: (result: ReviewResult) => void = () => undefined;
    reviewStageSpy.mockReturnValueOnce(
      new Promise<ReviewResult>((resolve) => {
        settle = resolve;
      }),
    );
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const comp = getDialogComponent();
    const draft = 'Keep these field observations';
    const controls = comp['reviewForm'].controls;
    controls.reviewDate.setValue(new Date(2026, 10, 26));
    controls.nextReviewDate.setValue(new Date(2026, 10, 27));
    controls.reason.setValue('Review the next day');
    controls.fieldObservations.setValue(draft);
    const submission = comp['submitReview']();
    await fixture.whenStable();
    expect(reviewStageSpy).toHaveBeenCalledOnce();

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.debugElement.query(By.directive(Dialog)).injector.get(Dialog).visible).toBe(
      true,
    );
    expect(fixture.componentInstance.closedCount).toBe(0);
    expect(controls.fieldObservations.value).toBe(draft);

    settle({
      ok: false,
      error: parseCropSeasonError(
        new HttpErrorResponse({
          status: 409,
          error: {
            errorCode: 'Common.ConcurrencyConflict',
            detail: 'raw detail',
            traceId: 'raw trace',
          },
        }),
      ),
    });
    await submission;
    await fixture.whenStable();
    expect(messageAddSpy.mock.calls).toEqual([[{ severity: 'error', summary: 'Data conflict.' }]]);
    expect(host.textContent).toContain('Reload latest crop season');
    expect(host.textContent).not.toContain('raw trace');
    expect(controls.fieldObservations.value).toBe(draft);

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(fixture.componentInstance.closedCount).toBe(1);
  });

  it('reveals only the chosen decision dates and clears old feedback without losing optional reasons', async () => {
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    const comp = fixture.componentInstance.dialogChild();
    const host: HTMLElement = fixture.nativeElement;
    const keep = host.querySelector('#stage-review-keep-fields');
    const transition = host.querySelector('#stage-review-transition-fields');
    expect(keep).not.toBeNull();
    expect(transition).not.toBeNull();
    expect(keep?.hasAttribute('inert')).toBe(false);
    expect(transition?.hasAttribute('inert')).toBe(true);
    await comp['submitReview']();
    await fixture.whenStable();
    expect(reviewStageSpy).not.toHaveBeenCalled();
    expect(host.querySelector('#stage-review-next-date-error')).not.toBeNull();
    comp['reviewForm'].controls.reason.setValue('Keep these observations');
    comp['reviewForm'].controls.decision.setValue('Transition');
    await fixture.whenStable();
    expect(keep?.hasAttribute('inert')).toBe(true);
    expect(transition?.hasAttribute('inert')).toBe(false);
    expect(comp['getFieldError']('nextReviewDate')).toBeNull();
    expect(comp['reviewForm'].controls.nextReviewDate.value).toBeNull();
    expect(comp['reviewForm'].controls.reason.value).toBe('Keep these observations');
    expect(comp['getNextOneTimeError'](NEXT_ONETIME_ID)).toBeNull();
    expect(host.querySelector('#next-stage-onetime-' + NEXT_ONETIME_ID + '-error')).toBeNull();
    await comp['submitReview']();
    await fixture.whenStable();
    expect(reviewStageSpy).not.toHaveBeenCalled();
    expect(
      host
        .querySelector('#next-stage-onetime-' + NEXT_ONETIME_ID)
        ?.getAttribute('aria-describedby'),
    ).toBe('next-stage-onetime-' + NEXT_ONETIME_ID + '-error');
    expect(host.querySelector('#next-stage-onetime-' + NEXT_ONETIME_ID + '-error')).not.toBeNull();
    comp['nextStageOneTimeDatesGroup'].controls[NEXT_ONETIME_ID]?.setValue(new Date(2026, 11, 10));
    comp['reviewForm'].controls.decision.setValue('Keep');
    await fixture.whenStable();
    expect(keep?.hasAttribute('inert')).toBe(false);
    expect(transition?.hasAttribute('inert')).toBe(true);
    expect(comp['getNextOneTimeError'](NEXT_ONETIME_ID)).toBeNull();
    expect(comp['nextStageOneTimeDatesGroup'].controls[NEXT_ONETIME_ID]?.value).toBeNull();
    expect(comp['getFieldError']('nextReviewDate')).toBeNull();
    expect(host.querySelector('#stage-review-next-date-error')).toBeNull();
    expect(comp['reviewForm'].controls.reason.value).toBe('Keep these observations');
  });
});
