import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { PlantDetailDto } from '@api/models/plant-detail-dto';
import { PlantPositionHistoryDto } from '@api/models/plant-position-history-dto';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { PlantOrchardState } from '../models/plant.model';
import { LookupCollectionState, VarietyLookupOption } from '../models/variety-lifecycle.model';
import { PlantService } from '../services/plant.service';
import { PlantPositionHistory } from './plant-position-history';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const POS_ID = '44444444-4444-4444-8444-444444444444';
const PLANT_ACTIVE_ID = '55555555-5555-4555-8555-555555555551';
const PLANT_ENDED_ID = '55555555-5555-4555-8555-555555555552';
const PLANT_NEW_ID = '55555555-5555-4555-8555-555555555553';
const VARIETY_ID = '66666666-6666-4666-8666-666666666666';
const TASK_ID = '77777777-7777-4777-8777-777777777777';

describe('PlantPositionHistory', () => {
  let fixture: ComponentFixture<PlantPositionHistory>;
  let component: PlantPositionHistory;
  let paramMap$: BehaviorSubject<ParamMap>;
  let getPositionHistorySpy: ReturnType<typeof vi.fn>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let replacePlantSpy: ReturnType<typeof vi.fn>;
  let router: Router;

  const baseLocation = {
    location: { type: 'Point', coordinates: [106, 10] },
    positionCode: 4,
    positionId: POS_ID,
    rowCode: 'R1',
    rowId: ROW_ID,
    rowName: 'Row 1',
    zoneCode: 'ZA',
    zoneId: ZONE_ID,
    zoneName: 'Zone A',
  };

  const emptyHistory: PlantPositionHistoryDto = {
    location: baseLocation,
    plantCount: 0,
    plants: [],
  };

  const activeHistory: PlantPositionHistoryDto = {
    location: baseLocation,
    plantCount: 1,
    plants: [
      {
        plantId: PLANT_ACTIVE_ID,
        varietyId: VARIETY_ID,
        varietyCode: 'RI6',
        varietyName: 'Ri6 Durian',
        lifecycleStatus: 'Active',
        plantingDate: '2026-11-01',
        statusEffectiveDate: '2026-11-01',
        statusReason: null,
        replacesPlantId: null,
      },
    ],
  };

  const endedHistory: PlantPositionHistoryDto = {
    location: baseLocation,
    plantCount: 1,
    plants: [
      {
        plantId: PLANT_ENDED_ID,
        varietyId: VARIETY_ID,
        varietyCode: 'RI6',
        varietyName: 'Ri6 Durian',
        lifecycleStatus: 'Removed',
        plantingDate: '2026-10-01',
        statusEffectiveDate: '2026-11-12',
        statusReason: 'Removed earlier',
        replacesPlantId: null,
      },
    ],
  };

  const activePlantDetail: PlantDetailDto = {
    id: PLANT_ACTIVE_ID,
    isEnded: false,
    lifecycleStatus: 'Active',
    plantingDate: '2026-11-01',
    statusEffectiveDate: '2026-11-01',
    statusReason: null,
    notes: null,
    replacesPlantId: null,
    rowVersion: 'rv-active-9',
    varietyId: VARIETY_ID,
    varietyCode: 'RI6',
    varietyName: 'Ri6 Durian',
    location: baseLocation,
    positionHistory: [],
    positionHistoryCount: 0,
    statusHistory: [],
    linkedHistory: {
      careTaskCount: 0,
      careTasks: [],
      correctiveTaskCount: 0,
      correctiveTasks: [],
      findingCount: 0,
      findings: [],
      harvestHistoryAvailable: false,
      inspectionCount: 0,
      inspections: [],
    },
  };

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ positionId: POS_ID }));
    getPositionHistorySpy = vi.fn().mockResolvedValue({ ok: true, value: emptyHistory });
    getByIdSpy = vi.fn().mockResolvedValue({ ok: true, value: activePlantDetail });
    replacePlantSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [PlantPositionHistory],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        {
          provide: PlantService,
          useValue: {
            orchardState: signal<PlantOrchardState>('ready'),
            saving: signal(false),
            varieties: signal<LookupCollectionState<VarietyLookupOption>>({
              options: [
                {
                  id: VARIETY_ID,
                  name: 'Ri6 Durian',
                  code: 'RI6',
                  fruitTypeName: 'Durian',
                  label: 'Ri6 Durian (Durian)',
                },
              ],
              loading: false,
              failed: false,
              truncated: false,
              loaded: true,
            }),
            ensureOrchardReady: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            getPositionHistory: getPositionHistorySpy,
            getById: getByIdSpy,
            replacePlant: replacePlantSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(PlantPositionHistory);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('disables Replace and displays Register CTA when plantCount === 0, validating invalid UUID routes', async () => {
    paramMap$.next(convertToParamMap({ positionId: 'not-a-uuid' }));
    fixture.detectChanges();
    expect(component.viewState()).toBe('invalidId');

    paramMap$.next(convertToParamMap({ positionId: POS_ID }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.replaceBranch().kind).toBe('emptyPosition');
    component.openReplaceForm();
    expect(component.replaceExpanded()).toBe(false);

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(
      `/orchard/plants/register?zoneId=${ZONE_ID}&rowId=${ROW_ID}&positionId=${POS_ID}`,
    );
  });

  it('executes Branch A active plant replacement with rowVersion, required reason, and 409 open tasks dialog', async () => {
    getPositionHistorySpy.mockResolvedValueOnce({ ok: true, value: activeHistory });
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(getByIdSpy).toHaveBeenCalledWith(PLANT_ACTIVE_ID, expect.any(Function));
    expect(component.replaceBranch()).toEqual({
      kind: 'activePlant',
      activePlantId: PLANT_ACTIVE_ID,
      rowVersion: 'rv-active-9',
      minPlantingDate: '2026-11-01',
    });

    component.openReplaceForm();
    component.replaceForm.controls.varietyId.setValue(VARIETY_ID);
    component.replaceForm.controls.plantingDate.setValue(new Date(2026, 10, 20));
    await component.submitReplace();
    expect(component.getFieldError('reason')).toBe('Please enter a replacement reason.');
    expect(replacePlantSpy).not.toHaveBeenCalled();

    component.replaceForm.controls.reason.setValue('Weak growth');
    replacePlantSpy
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'openTasksNotConfirmed',
          messageKey: 'This plant has open care tasks requiring confirmation before replacing.',
          errorCode: API_ERROR_CODES.Plant_OpenTasksNotConfirmed,
          fieldErrors: {},
          unmappedErrors: [],
          uncertain: false,
          openTasksConfirmation: {
            openTaskCount: 1,
            openTasksVersion: 'ot-replace-1',
            openTasks: [
              {
                id: TASK_ID,
                taskType: 'RoutineCare',
                targetScope: 'Plant',
                status: 'Scheduled',
                executionDate: '2026-12-01',
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({ ok: true, value: { id: PLANT_NEW_ID } });

    await component.submitReplace();
    expect(component.openTasksDialogVisible()).toBe(true);

    await component.onOpenTasksConfirmed('ot-replace-1');
    expect(replacePlantSpy).toHaveBeenNthCalledWith(
      2,
      POS_ID,
      {
        currentPlantId: PLANT_ACTIVE_ID,
        rowVersion: 'rv-active-9',
        varietyId: VARIETY_ID,
        plantingDate: '2026-11-20',
        reason: 'Weak growth',
        confirmedOpenTasksVersion: 'ot-replace-1',
      },
      expect.any(Function),
    );
    expect(router.navigate).toHaveBeenCalledWith(['/orchard/plants', PLANT_NEW_ID]);
  });

  it('executes Branch B ended-only replacement enforcing currentPlantId=null, rowVersion=null, and auto-reloads on CurrentPlantChanged', async () => {
    getPositionHistorySpy.mockResolvedValueOnce({ ok: true, value: endedHistory });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(component.replaceBranch()).toEqual({
      kind: 'endedPosition',
      latestEndedEffectiveDate: '2026-11-12',
    });

    component.openReplaceForm();
    component.replaceForm.controls.varietyId.setValue(VARIETY_ID);
    component.replaceForm.controls.plantingDate.setValue(new Date(2026, 10, 10));
    component.replaceForm.controls.plantingDate.markAsTouched();
    expect(component.getFieldError('plantingDate')).toBe(
      'Replacement planting date cannot be earlier than the previous plant status effective date.',
    );

    component.replaceForm.controls.plantingDate.setValue(new Date(2026, 10, 18));
    replacePlantSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'currentPlantChanged',
        messageKey:
          'The active plant at this position changed. Position history has been refreshed.',
        errorCode: API_ERROR_CODES.Plant_CurrentPlantChanged,
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getPositionHistorySpy.mockResolvedValueOnce({ ok: true, value: activeHistory });

    await component.submitReplace();
    expect(replacePlantSpy).toHaveBeenCalledWith(
      POS_ID,
      {
        currentPlantId: null,
        rowVersion: null,
        varietyId: VARIETY_ID,
        plantingDate: '2026-11-18',
        reason: null,
        confirmedOpenTasksVersion: null,
      },
      expect.any(Function),
    );
    expect(getPositionHistorySpy).toHaveBeenCalledTimes(2);
  });
});
