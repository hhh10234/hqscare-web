import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { SeasonalCarePlanDetailResponse as SeasonalCarePlanDetailDto } from '@api/models/seasonal-care-plan-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { provideTranslateService } from '@ngx-translate/core';
import { LanguageService } from '@core/i18n/language.service';
import { of } from 'rxjs';
import { MessageService } from 'primeng/api';
import { CropSeasonOrchardState } from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonService } from '../services/crop-season.service';
import { parseCropSeasonError } from '../utils/crop-season-error.util';
import { CropSeasonCarePlan } from './crop-season-care-plan';

const SEASON_ID = '11111111-1111-4111-8111-111111111111';
const STAGE_ID = '22222222-2222-4222-8222-222222222222';
const RECURRING_ACTION_ID = '33333333-3333-4333-8333-333333333333';
const ONE_TIME_ACTION_ID = '44444444-4444-4444-8444-444444444444';
const PENDING_TASK_ID = '77777777-7777-4777-8777-777777777777';

/**
 * Builds a test fixture for `CropSeasonDetailDto`.
 *
 * @param overrides - Partial property overrides for specialized test scenarios.
 * @returns {CropSeasonDetailDto} Crop season detail DTO fixture.
 */
function buildSeasonFixture(overrides: Partial<CropSeasonDetailDto> = {}): CropSeasonDetailDto {
  return {
    id: SEASON_ID,
    memberOrchardId: 'orch-1',
    zoneId: 'zone-1',
    zoneName: 'Zone Alpha',
    varietyId: 'var-1',
    varietyName: 'Ri6 Durian',
    baselineLifecycleId: '55555555-5555-4555-8555-555555555555',
    baselineLifecycleVersion: 2,
    currentLifecycleStageId: '66666666-6666-4666-8666-666666666666',
    currentLifecycleStageName: 'Fruiting',
    initialSeasonalStageId: STAGE_ID,
    seasonName: 'Winter-Spring 2026',
    startDate: '2026-11-01',
    endDate: '2027-02-28',
    status: 'Active',
    hasCarePlan: true,
    rowVersion: 'rv-season-1',
    stages: [
      {
        stageId: STAGE_ID,
        stageOrder: 1,
        stageName: 'Fruit Set',
        status: 'Active',
        startDate: '2026-11-01',
        expectedReviewDate: '2026-12-01',
        expectedCares: [],
      },
    ],
    ...overrides,
  };
}

/**
 * Builds a test fixture for `SeasonalCarePlanDetailDto` (`UC-049`).
 *
 * @param overrides - Partial overrides for test scenarios.
 * @returns {SeasonalCarePlanDetailDto} Seasonal care plan overview DTO.
 */
function buildCarePlanFixture(
  overrides: Partial<SeasonalCarePlanDetailDto> = {},
): SeasonalCarePlanDetailDto {
  return {
    cropSeasonId: SEASON_ID,
    seasonName: 'Winter-Spring 2026',
    seasonStatus: 'Active',
    appliedLifecycleVersion: 2,
    createdDate: '2026-11-02',
    rowVersion: 'rv-plan-1',
    activeStage: {
      stageId: STAGE_ID,
      stageName: 'Fruit Set',
      startDate: '2026-11-01',
      expectedReviewDate: '2026-12-01',
    },
    expectedCares: [
      {
        expectedCareId: 'ec-1',
        careActionId: RECURRING_ACTION_ID,
        actionName: 'Drip Irrigation',
        actionType: 'Recurring',
        cycleIntervalDays: 5,
        expectedDate: '2026-11-20',
        isOverdue: true,
      },
      {
        expectedCareId: 'ec-2',
        careActionId: ONE_TIME_ACTION_ID,
        actionName: 'Basal Fertilizer',
        actionType: 'OneTime',
        cycleIntervalDays: null,
        expectedDate: '2026-11-28',
        isOverdue: false,
      },
    ],
    ...overrides,
  };
}

@Component({
  imports: [CropSeasonCarePlan],
  template: `
    <app-crop-season-care-plan
      [season]="season()"
      [refreshTrigger]="refreshTrigger()"
      (carePlanUpdated)="onUpdated()"
    />
  `,
})
class TestHostComponent {
  readonly carePlanChild = viewChild.required(CropSeasonCarePlan);
  readonly season = signal<CropSeasonDetailDto>(buildSeasonFixture());
  readonly refreshTrigger = signal(0);
  updatedCount = 0;

  /**
   * Counts `carePlanUpdated` emissions from `CropSeasonCarePlan`.
   *
   * @returns {void}
   */
  onUpdated(): void {
    this.updatedCount++;
  }
}

describe('CropSeasonCarePlan', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let getSeasonalCarePlanSpy: ReturnType<typeof vi.fn>;
  let getCarePlanAdjustmentsSpy: ReturnType<typeof vi.fn>;
  let adjustCarePlanSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getSeasonalCarePlanSpy = vi.fn();
    getCarePlanAdjustmentsSpy = vi.fn();
    adjustCarePlanSpy = vi.fn();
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
          provide: DATE_PIPE_DEFAULT_OPTIONS,
          useValue: { timezone: '+0700', dateFormat: 'dd/MM/yyyy HH:mm' },
        },
        {
          provide: ProfileService,
          useValue: { profile: signal({ id: 'owner-fixture', fullName: 'Vườn An' }) },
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
            getSeasonalCarePlan: getSeasonalCarePlanSpy,
            getCarePlanAdjustments: getCarePlanAdjustmentsSpy,
            adjustCarePlan: adjustCarePlanSpy,
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  /**
   * Queries the mounted `CropSeasonCarePlan` child instance for state verification.
   *
   * @returns {CropSeasonCarePlan} Mounted care plan component instance.
   */
  function getCarePlanComponent(): CropSeasonCarePlan {
    return fixture.componentInstance.carePlanChild();
  }

  it('links the owner directly to the pending task returned for the milestone', async () => {
    vi.spyOn(TestBed.inject(CropSeasonService), 'technical').mockReturnValue(false);
    vi.spyOn(TestBed.inject(AuthService), 'currentRole').mockReturnValue('OrchardOwner');
    getSeasonalCarePlanSpy.mockResolvedValueOnce({
      ok: true,
      value: buildCarePlanFixture({
        expectedCares: [
          {
            actionName: 'Drip Irrigation',
            assignedOwnerUserId: 'owner-fixture',
            expectedDate: '2026-12-08',
            pendingCareTaskId: PENDING_TASK_ID,
          },
          { actionName: 'Manual inspection', expectedDate: '2026-12-09' },
        ],
      }),
    });
    getCarePlanAdjustmentsSpy.mockResolvedValueOnce({ ok: true, value: { items: [] } });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const pendingLinks = host.querySelectorAll(`a[href^="/care-tasks/"]`);
    expect(pendingLinks).toHaveLength(1);
    expect(pendingLinks[0]?.getAttribute('href')).toBe(`/care-tasks/${PENDING_TASK_ID}`);
    expect(pendingLinks[0]?.closest('li')?.textContent).toContain('Awaiting scheduling');
    expect(pendingLinks[0]?.closest('li')?.textContent).toContain('Vườn An');
    expect(pendingLinks[0]?.closest('li')?.textContent).not.toContain('owner-fixture');
  });

  it('renders care plan overview, overdue badge, and preserves earlier adjustments when loading next cursor page', async () => {
    getSeasonalCarePlanSpy.mockResolvedValueOnce({ ok: true, value: buildCarePlanFixture() });
    getCarePlanAdjustmentsSpy
      .mockResolvedValueOnce({
        ok: true,
        value: {
          items: [
            {
              adjustmentId: 'adj-1',
              careActionId: RECURRING_ACTION_ID,
              originalRule: 'Every 5 days',
              adjustedRule: 'Every 7 days',
              effectiveDate: '2026-11-15',
              newCycleIntervalDays: 7,
              reason: 'Rainy weather',
              status: 'Applied',
              appliedAt: '2026-11-15T03:00:00Z',
              appliedExpectedDate: '2026-11-22',
            },
          ],
          hasMore: true,
          nextCursor: 'cursor-2',
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          items: [
            {
              adjustmentId: 'adj-2',
              careActionId: ONE_TIME_ACTION_ID,
              originalRule: '2026-11-28',
              adjustedRule: '2026-11-30',
              effectiveDate: '2026-11-18',
              newOneTimeDate: '2026-11-30',
              reason: 'Soil prep delay',
              status: 'Pending',
            },
          ],
          hasMore: false,
          nextCursor: null,
        },
      });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const text = String(fixture.nativeElement.textContent ?? '');
    expect(text).toContain('Drip Irrigation');
    expect(text).toContain('Overdue');
    expect(text).toContain('Every 7 days');
    expect(text).toContain('Load more adjustments');

    const comp = getCarePlanComponent();
    await comp['onLoadMoreAdjustments']();
    await fixture.whenStable();

    expect(getCarePlanAdjustmentsSpy).toHaveBeenLastCalledWith(
      SEASON_ID,
      { limit: 10, cursor: 'cursor-2' },
      expect.any(Function),
    );
    expect(comp['adjustments']()).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('Every 7 days');
    expect(fixture.nativeElement.textContent).toContain('Soil prep delay');
    expect(fixture.nativeElement.textContent).toContain('Pending application');
  });

  it('handles 409 CarePlanReadLimitExceeded and 404 NoCarePlan overview states', async () => {
    getSeasonalCarePlanSpy
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'readLimitExceeded',
          messageKey:
            'Seasonal care plan read limit reached. Please wait a moment before refreshing.',
          fieldErrors: {},
          oneTimeDateErrors: {},
          expectedReviewDateErrors: {},
          unmappedErrors: [],
          uncertain: false,
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'noCarePlan',
          messageKey: 'No seasonal care plan has been applied to this crop season yet.',
          fieldErrors: {},
          oneTimeDateErrors: {},
          expectedReviewDateErrors: {},
          unmappedErrors: [],
          uncertain: false,
        },
      });
    getCarePlanAdjustmentsSpy.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('read limit reached');

    const comp = getCarePlanComponent();
    comp['onRetryCarePlan']();
    await fixture.whenStable();
    expect(comp['carePlanState']()).toBe('noCarePlan');
    expect(fixture.nativeElement.textContent).toContain('No seasonal care plan has been applied');
  });

  it('refreshes review history while keeping the original care plan when HTX approval is pending', async () => {
    const plan = buildCarePlanFixture();
    const expectedCare = (plan.expectedCares ?? []).find(
      (item) => item.careActionId === RECURRING_ACTION_ID,
    );
    if (!expectedCare) throw new Error('Recurring care fixture is missing');
    getSeasonalCarePlanSpy.mockResolvedValue({ ok: true, value: plan });
    getCarePlanAdjustmentsSpy.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });
    adjustCarePlanSpy.mockResolvedValue({
      ok: true,
      value: {
        adjustmentId: 'adj-new',
        approvalStatus: 'PendingExceptionReview',
        deviationClassification: 'MajorExceptionRequired',
      },
    });
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const component = getCarePlanComponent();
    component['openAdjustDialog'](expectedCare);
    component['adjustForm'].controls.newCycleIntervalDays.setValue(8);
    component['adjustForm'].controls.adjustedRule.setValue('Irrigate every 8 days');
    component['adjustForm'].controls.reason.setValue('Cooler weather');
    await component['submitAdjustment']();
    await fixture.whenStable();

    expect(fixture.componentInstance.updatedCount).toBe(0);
    expect(getSeasonalCarePlanSpy).toHaveBeenCalledTimes(2);
    component['openAdjustDialog']({ ...expectedCare, complianceStatus: 'ExceptionPending' });
    expect(component['adjustDialogVisible']()).toBe(false);
    expect(getCarePlanAdjustmentsSpy).toHaveBeenCalledTimes(2);
    expect(messageAddSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'info' }));
  });

  it('sends the selected business day separately from the schedule and clears it on reopen', async () => {
    const plan = buildCarePlanFixture();
    getSeasonalCarePlanSpy.mockResolvedValue({ ok: true, value: plan });
    getCarePlanAdjustmentsSpy.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });
    adjustCarePlanSpy.mockResolvedValue({
      ok: true,
      value: { adjustmentId: 'adj-new', newRowVersion: 'rv-plan-2', status: 'Pending' },
    });
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    const comp = getCarePlanComponent();
    const item = plan.expectedCares?.[0];
    if (!item) throw new Error('Missing recurring care');
    comp['openAdjustDialog'](item);
    comp['adjustForm'].patchValue({
      effectiveDate: new Date(2026, 11, 9),
      newCycleIntervalDays: 8,
      adjustedRule: 'Water every eight days',
      reason: 'Weather',
    });
    await comp['submitAdjustment']();
    expect(adjustCarePlanSpy.mock.calls[0]?.[1]).toMatchObject({
      effectiveDate: '2026-12-09',
      newCycleIntervalDays: 8,
      newOneTimeDate: null,
    });
    comp['openAdjustDialog'](item);
    expect(comp['adjustForm'].controls.effectiveDate.value).toBeNull();
  });

  it('sends mutually exclusive fields for all three modes without a client effective date', async () => {
    const plan = buildCarePlanFixture();
    getSeasonalCarePlanSpy.mockResolvedValue({ ok: true, value: plan });
    getCarePlanAdjustmentsSpy.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });
    adjustCarePlanSpy.mockResolvedValue({
      ok: true,
      value: { adjustmentId: 'adj-new', newRowVersion: 'rv-plan-2', status: 'Pending' },
    });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const comp = getCarePlanComponent();
    const [recurringItem, oneTimeItem] = plan.expectedCares ?? [];
    expect(recurringItem).toBeDefined();
    expect(oneTimeItem).toBeDefined();
    if (!recurringItem || !oneTimeItem) {
      return;
    }
    comp['openAdjustDialog'](recurringItem);
    await fixture.whenStable();

    expect(comp['adjustForm'].controls.effectiveDate.value).toBeNull();
    comp['adjustForm'].controls.newCycleIntervalDays.setValue(8);
    comp['adjustForm'].controls.adjustedRule.setValue('Irrigate every 8 days');
    comp['adjustForm'].controls.reason.setValue('Cooler weather');
    await comp['submitAdjustment']();
    expect(adjustCarePlanSpy).toHaveBeenCalledWith(
      SEASON_ID,
      expect.objectContaining({
        careActionId: RECURRING_ACTION_ID,
        newCycleIntervalDays: 8,
        newOneTimeDate: null,
        adjustedRule: 'Irrigate every 8 days',
        reason: 'Cooler weather',
        rowVersion: 'rv-plan-1',
      }),
      expect.any(Function),
    );
    expect(fixture.componentInstance.updatedCount).toBe(1);

    // Switch to Instructions-only -> sends both newCycleIntervalDays: null & newOneTimeDate: null
    comp['openAdjustDialog'](recurringItem);
    comp['adjustForm'].controls.mode.setValue('instructionsOnly');
    comp['adjustForm'].controls.adjustedRule.setValue('Reduce nozzle pressure');
    comp['adjustForm'].controls.reason.setValue('Prevent root erosion');
    await comp['submitAdjustment']();
    expect(adjustCarePlanSpy).toHaveBeenLastCalledWith(
      SEASON_ID,
      expect.objectContaining({
        newCycleIntervalDays: null,
        newOneTimeDate: null,
      }),
      expect.any(Function),
    );

    // OneTime mode -> sends newOneTimeDate + newCycleIntervalDays: null
    comp['openAdjustDialog'](oneTimeItem);
    comp['adjustForm'].controls.newOneTimeDate.setValue(new Date(2026, 9, 15));
    comp['adjustForm'].controls.adjustedRule.setValue('Postpone');
    comp['adjustForm'].controls.reason.setValue('Rain');
    await comp['submitAdjustment']();
    expect(adjustCarePlanSpy).toHaveBeenCalledTimes(2);
    comp['adjustForm'].controls.newOneTimeDate.setValue(new Date(2026, 11, 5));
    comp['adjustForm'].controls.adjustedRule.setValue('Move fertilization to Dec 5');
    comp['adjustForm'].controls.reason.setValue('Await soil moisture check');
    await comp['submitAdjustment']();
    expect(adjustCarePlanSpy).toHaveBeenLastCalledWith(
      SEASON_ID,
      expect.objectContaining({
        careActionId: ONE_TIME_ACTION_ID,
        newCycleIntervalDays: null,
        newOneTimeDate: '2026-12-05',
      }),
      expect.any(Function),
    );
    expect(adjustCarePlanSpy).toHaveBeenCalledTimes(3);
    for (const call of adjustCarePlanSpy.mock.calls) {
      expect(call[1]).not.toHaveProperty('effectiveDate');
    }
  });

  it('surfaces 400 AdjustmentAlreadyExistsForDate and 409 conflict/backdated/chain/backlog errors cleanly', async () => {
    const plan = buildCarePlanFixture();
    getSeasonalCarePlanSpy.mockResolvedValue({ ok: true, value: plan });
    getCarePlanAdjustmentsSpy.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false, nextCursor: null },
    });

    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();

    const comp = getCarePlanComponent();
    const firstExpected = plan.expectedCares?.[0];
    if (!firstExpected) {
      return;
    }
    comp['openAdjustDialog'](firstExpected);
    comp['adjustForm'].controls.newCycleIntervalDays.setValue(6);
    comp['adjustForm'].controls.adjustedRule.setValue('Every 6 days');
    comp['adjustForm'].controls.reason.setValue('Adjust schedule');

    adjustCarePlanSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey:
          'A care plan adjustment already exists for this care action and effective date.',
        fieldErrors: {},
        oneTimeDateErrors: {},
        expectedReviewDateErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await comp['submitAdjustment']();
    expect(comp['adjustFailure']()?.messageKey).toContain('already exists');

    adjustCarePlanSpy.mockResolvedValueOnce({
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
    await comp['submitAdjustment']();
    expect(comp['adjustFailure']()?.kind).toBe('conflict');

    await comp['reloadAfterConflict']();
    expect(fixture.componentInstance.updatedCount).toBe(1);
    expect(comp['adjustFailure']()).toBeNull();
  });

  it.each(['Mandatory', 'Recommended', 'Advisory'] as const)(
    'keeps the %s occurrence and the draft on date and PHI rejections',
    async (enforcementLevel) => {
      const expected = {
        expectedCareId: 'ec-1',
        careActionId: RECURRING_ACTION_ID,
        actionName: 'Drip Irrigation',
        actionType: 'Recurring',
        cycleIntervalDays: 5,
        expectedDate: '2026-11-20',
        enforcementLevel,
      };
      getSeasonalCarePlanSpy.mockResolvedValue({
        ok: true,
        value: buildCarePlanFixture({ expectedCares: [expected] }),
      });
      getCarePlanAdjustmentsSpy.mockResolvedValue({
        ok: true,
        value: { items: [], hasMore: false, nextCursor: null },
      });

      fixture = TestBed.createComponent(TestHostComponent);
      await fixture.whenStable();
      const comp = getCarePlanComponent();
      comp['openAdjustDialog'](expected);
      comp['adjustForm'].patchValue({
        newCycleIntervalDays: 6,
        adjustedRule: 'Every 6 days',
        reason: 'Adjust schedule',
      });

      const rejections = [
        {
          status: 400,
          errorCode: 'CropSeason.CarePlanDateOutOfRange',
          message:
            'The proposed care plan or review would produce a date outside the supported calendar.',
        },
        {
          status: 409,
          errorCode: 'CropSeason.CarePlanOccurrenceDateOutOfRange',
          message:
            'The saved care plan occurrence prevents this adjustment because the resulting date is outside the supported calendar.',
        },
        {
          status: 409,
          errorCode: 'CarePlanAdjustment.PhiEvidenceInsufficient',
          message: 'PHI evidence is insufficient for this care plan adjustment.',
        },
        {
          status: 409,
          errorCode: 'CarePlanAdjustment.PhiShorteningForbidden',
          message: 'PHI cannot be shortened by a care plan adjustment.',
        },
      ];
      for (const { status, errorCode, message } of rejections) {
        adjustCarePlanSpy.mockResolvedValueOnce({
          ok: false,
          error: parseCropSeasonError(
            new HttpErrorResponse({ status, error: { status, errorCode } }),
          ),
        });
        await comp['submitAdjustment']();
        await fixture.whenStable();

        expect(adjustCarePlanSpy).toHaveBeenLastCalledWith(
          SEASON_ID,
          expect.objectContaining({
            careActionId: RECURRING_ACTION_ID,
            rowVersion: 'rv-plan-1',
          }),
          expect.any(Function),
        );
        if (errorCode.startsWith('CarePlanAdjustment.')) {
          expect(fixture.nativeElement.textContent).toContain(message);
          expect(messageAddSpy).not.toHaveBeenCalledWith(
            expect.objectContaining({ summary: message }),
          );
        } else {
          expect(fixture.nativeElement.textContent).not.toContain(message);
          expect(messageAddSpy).toHaveBeenCalledWith({
            severity: 'error',
            summary: message,
          });
        }
        expect(comp['adjustFailure']()?.kind).toBe(status === 400 ? 'validation' : 'error');
        expect(comp['adjustFailure']()?.fieldErrors).toEqual({});
        expect(comp['adjustDialogVisible']()).toBe(true);
        expect(comp['carePlan']()?.expectedCares).toEqual([expected]);
      }
      expect(adjustCarePlanSpy).toHaveBeenCalledTimes(rejections.length);
      expect(fixture.componentInstance.updatedCount).toBe(0);
      expect(messageAddSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success' }),
      );
    },
  );

  it('collapses inactive adjustment parameters and starts each new mode with fresh feedback', async () => {
    const plan = buildCarePlanFixture();
    getSeasonalCarePlanSpy.mockResolvedValue({ ok: true, value: plan });
    getCarePlanAdjustmentsSpy.mockResolvedValue({ ok: true, value: { items: [] } });
    fixture = TestBed.createComponent(TestHostComponent);
    await fixture.whenStable();
    const comp = getCarePlanComponent();
    const recurring = plan.expectedCares?.[0];
    if (!recurring) throw new Error('Recurring action fixture is missing');
    comp['openAdjustDialog'](recurring);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const cycle = host.querySelector('#adjust-cycle-fields');
    const once = host.querySelector('#adjust-onetime-fields');
    expect(cycle).not.toBeNull();
    expect(once).not.toBeNull();
    expect(cycle?.hasAttribute('inert')).toBe(false);
    expect(once?.hasAttribute('inert')).toBe(true);
    comp['adjustForm'].controls.newCycleIntervalDays.setValue(null);
    await comp['submitAdjustment']();
    await fixture.whenStable();
    expect(adjustCarePlanSpy).not.toHaveBeenCalled();
    expect(host.querySelector('#adjust-cycle-interval-error')).not.toBeNull();
    expect(host.querySelector('#adjust-cycle-interval')?.getAttribute('aria-describedby')).toBe(
      'adjust-cycle-interval-error',
    );
    comp['adjustForm'].controls.mode.setValue('instructionsOnly');
    await fixture.whenStable();
    expect(cycle?.hasAttribute('inert')).toBe(true);
    expect(once?.hasAttribute('inert')).toBe(true);
    expect(comp['getAdjustFieldError']('newCycleIntervalDays')).toBeNull();
    expect(comp['adjustForm'].controls.newCycleIntervalDays.value).toBeNull();
    comp['adjustForm'].controls.mode.setValue('recurringInterval');
    await fixture.whenStable();
    expect(cycle?.hasAttribute('inert')).toBe(false);
    expect(comp['adjustForm'].controls.newCycleIntervalDays.value).toBe(5);
    expect(comp['adjustForm'].controls.newCycleIntervalDays.touched).toBe(false);
    expect(comp['getAdjustFieldError']('newCycleIntervalDays')).toBeNull();
    const oneTime = plan.expectedCares?.[1];
    if (!oneTime) throw new Error('One-time action fixture is missing');
    comp['openAdjustDialog'](oneTime);
    await fixture.whenStable();
    expect(cycle?.hasAttribute('inert')).toBe(true);
    expect(once?.hasAttribute('inert')).toBe(false);
    expect(host.querySelector('#adjust-effective-date')).not.toBeNull();
    comp['adjustForm'].controls.newOneTimeDate.setValue(null);
    await comp['submitAdjustment']();
    await fixture.whenStable();
    expect(adjustCarePlanSpy).not.toHaveBeenCalled();
    expect(host.querySelector('#adjust-onetime-date')?.getAttribute('aria-describedby')).toBe(
      'adjust-onetime-date-error',
    );
    expect(host.querySelector('#adjust-onetime-date-error')).not.toBeNull();
  });
});
