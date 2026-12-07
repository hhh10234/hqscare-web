import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NonNullableFormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { CropSeasonDetailDto } from '@api/models/crop-season-detail-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import {
  CareTaskOrchardState,
  CareTaskResult,
  CropSeasonLookupOption,
  PlantingRowLookupOption,
  PlantLookupOption,
  PlantSearchLookupResult,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '../models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskCreate } from './care-task-create';

const ZONE_ID = '11111111-1111-4111-8111-111111111111';
const ROW_ID = '22222222-2222-4222-8222-222222222222';
const PLANT_1_ID = '33333333-3333-4333-8333-333333333333';
const PLANT_2_ID = '44444444-4444-4444-8444-444444444444';
const SEASON_ID = '55555555-5555-4555-8555-555555555555';
const STAGE_1_ID = '66666666-6666-4666-8666-666666666666';
const STAGE_2_ID = '77777777-7777-4777-8777-777777777777';
const EXP_1_ID = '88888888-8888-4888-8888-888888888888';
const EXP_2_ID = '99999999-9999-4999-8999-999999999999';
const ITEM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CREATED_TASK_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SAMPLE_SEASON_DETAIL: CropSeasonDetailDto = {
  id: SEASON_ID,
  memberOrchardId: '00000000-0000-4000-8000-000000000001',
  seasonName: 'Winter-Spring 2026',
  zoneId: ZONE_ID,
  zoneName: 'Zone Alpha',
  varietyId: '00000000-0000-4000-8000-000000000002',
  varietyName: 'Ri6 Durian',
  status: 'Active',
  startDate: '2026-10-01',
  endDate: '2027-03-31',
  hasCarePlan: true,
  stages: [
    {
      stageId: STAGE_1_ID,
      stageName: 'Flowering',
      stageOrder: 1,
      status: 'Active',
      startDate: '2026-11-01',
      expectedReviewDate: '2026-12-31',
      expectedCares: [
        {
          expectedCareId: EXP_1_ID,
          careType: 'Foliar spray',
          recurrence: 'OneTime',
          expectedDate: '2026-12-01',
        },
      ],
    },
    {
      stageId: STAGE_2_ID,
      stageName: 'Fruit Set',
      stageOrder: 2,
      status: 'NotStarted',
      startDate: '2027-01-01',
      expectedReviewDate: '2027-02-28',
      expectedCares: [
        {
          expectedCareId: EXP_2_ID,
          careType: 'Potassium feeding',
          recurrence: 'Recurring',
          expectedDate: '2027-01-10',
        },
      ],
    },
  ],
};

const PLANT_OPTION_1: PlantLookupOption = {
  id: PLANT_1_ID,
  zoneId: ZONE_ID,
  rowId: ROW_ID,
  positionCode: 1,
  varietyName: 'Ri6 Durian',
  rowName: 'Row 1',
  zoneName: 'Zone Alpha',
  label: '#1 · Ri6 Durian (Row 1 / Zone Alpha)',
};

const PLANT_OPTION_2: PlantLookupOption = {
  id: PLANT_2_ID,
  zoneId: ZONE_ID,
  rowId: ROW_ID,
  positionCode: 2,
  varietyName: 'Monthong',
  rowName: 'Row 2',
  zoneName: 'Zone Alpha',
  label: '#2 · Monthong (Row 2 / Zone Alpha)',
};

/**
 * Returns a local `Date` guaranteed to represent tomorrow in Vietnam timezone (`UTC+7`).
 *
 * @returns {Date} Tomorrow local calendar Date.
 */
function futureExecutionDate(): Date {
  const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  return new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
}

describe('CareTaskCreate', () => {
  let fixture: ComponentFixture<CareTaskCreate>;
  let router: Router;
  let orchardState: ReturnType<typeof signal<CareTaskOrchardState>>;
  let saving: ReturnType<typeof signal<boolean>>;
  let activeCropSeasons: ReturnType<typeof signal<LookupCollectionState<CropSeasonLookupOption>>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let inventoryItems: ReturnType<typeof signal<LookupCollectionState<InventoryItemLookupOption>>>;

  let ensureOrchardReadySpy: ReturnType<typeof vi.fn>;
  let ensureActiveCropSeasonsSpy: ReturnType<typeof vi.fn>;
  let ensureZonesSpy: ReturnType<typeof vi.fn>;
  let ensureInventoryItemsSpy: ReturnType<typeof vi.fn>;
  let getCropSeasonByIdSpy: ReturnType<typeof vi.fn>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn>;
  let searchActivePlantsSpy: ReturnType<typeof vi.fn>;
  let createRoutineSpy: ReturnType<typeof vi.fn>;

  /**
   * Configures TestBed and mounts `CareTaskCreate` with optional route query parameters.
   *
   * @param queryParams - Query params exposed via `ActivatedRoute`.
   * @returns {Promise<void>} Resolves once initial component checks finish.
   */
  async function mountCreate(queryParams: Record<string, string> = {}): Promise<void> {
    orchardState = signal<CareTaskOrchardState>('ready');
    saving = signal(false);
    activeCropSeasons = signal<LookupCollectionState<CropSeasonLookupOption>>({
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
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [
        {
          id: ITEM_ID,
          name: 'NPK 16-16-8',
          stockUnitName: 'kg',
          label: 'NPK 16-16-8 (kg)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    ensureOrchardReadySpy = vi.fn().mockResolvedValue('orchard-1');
    ensureActiveCropSeasonsSpy = vi.fn().mockResolvedValue(undefined);
    ensureZonesSpy = vi.fn().mockResolvedValue(undefined);
    ensureInventoryItemsSpy = vi.fn().mockResolvedValue(undefined);
    getCropSeasonByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: SAMPLE_SEASON_DETAIL,
    } satisfies CareTaskResult<CropSeasonDetailDto>);
    loadPlantingRowsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        options: [
          {
            id: ROW_ID,
            zoneId: ZONE_ID,
            name: 'Row 1',
            label: 'Row 1',
          },
        ] satisfies PlantingRowLookupOption[],
        truncated: false,
      },
    });
    searchActivePlantsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        options: [PLANT_OPTION_1],
        truncated: false,
      } satisfies PlantSearchLookupResult,
    });
    createRoutineSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: CREATED_TASK_ID,
        status: 'Scheduled',
        rowVersion: 'v1',
        shortageWarnings: [{ inventoryItemId: ITEM_ID, shortageQuantity: 5 }],
      },
    });

    await TestBed.configureTestingModule({
      imports: [CareTaskCreate],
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
            orchardId: signal(SAMPLE_SEASON_DETAIL.memberOrchardId),
            saving,
            activeCropSeasons,
            zones,
            inventoryItems,
            ensureOrchardReady: ensureOrchardReadySpy,
            ensureActiveCropSeasons: ensureActiveCropSeasonsSpy,
            reloadActiveCropSeasons: vi.fn(),
            ensureZones: ensureZonesSpy,
            reloadZones: vi.fn(),
            ensureInventoryItems: ensureInventoryItemsSpy,
            reloadInventoryItems: vi.fn(),
            getCropSeasonById: getCropSeasonByIdSpy,
            loadPlantingRows: loadPlantingRowsSpy,
            searchActivePlants: searchActivePlantsSpy,
            createRoutine: createRoutineSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(CareTaskCreate);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('prefills cropSeasonId query parameter cleanly without marking form dirty and cascades stages', async () => {
    await mountCreate({ cropSeasonId: SEASON_ID });
    const comp = fixture.componentInstance;

    expect(getCropSeasonByIdSpy).toHaveBeenCalledWith(SEASON_ID, expect.any(Function));
    expect(comp.form.controls.cropSeasonId.value).toBe(SEASON_ID);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(comp.stageOptions()).toHaveLength(2);

    comp.form.controls.cropSeasonStageId.setValue(STAGE_1_ID);
    comp.onStageChange(STAGE_1_ID);
    expect(comp.expectedCareOptions().map((o) => o.id)).toEqual([EXP_1_ID]);

    comp.form.controls.expectedCareId.setValue(EXP_1_ID);
    comp.form.controls.cropSeasonStageId.setValue(STAGE_2_ID);
    comp.onStageChange(STAGE_2_ID);
    expect(comp.form.controls.expectedCareId.value).toBeNull();
    expect(comp.expectedCareOptions().map((o) => o.id)).toEqual([EXP_2_ID]);
  });

  it('switches targetScope across Zone/Row/Plant/SpecificPlants, preserves SpecificPlants cache, and clears stale scope fields on submit', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    comp.form.controls.cropSeasonId.setValue(SEASON_ID);
    await comp.onCropSeasonChange(SEASON_ID, true);
    comp.form.controls.cropSeasonStageId.setValue(STAGE_1_ID);
    comp.onStageChange(STAGE_1_ID);
    comp.form.controls.executionDate.setValue(futureExecutionDate());
    comp.form.controls.executionMethod.setValue('Worker');

    // Switch to Row mode -> selects Zone + Row -> verifies targetZoneId is null in API payload
    comp.onTargetScopeChange('Row');
    comp.form.controls.targetZoneId.setValue(ZONE_ID);
    await comp.onTargetZoneChange(ZONE_ID);
    expect(loadPlantingRowsSpy).toHaveBeenCalledWith(ZONE_ID, expect.any(Function));

    comp.form.controls.targetRowId.setValue(ROW_ID);
    await comp.onTargetRowChange(ROW_ID);

    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await comp.onSubmit();

    expect(createRoutineSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        targetScope: 'Row',
        targetZoneId: null,
        targetRowId: ROW_ID,
        targetPlantId: null,
        specificPlantIds: null,
      }),
      [],
      expect.any(Function),
    );
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(navigateSpy).toHaveBeenCalledWith(['/orchard/care-tasks', CREATED_TASK_ID], {
      state: { shortageWarnings: [{ inventoryItemId: ITEM_ID, shortageQuantity: 5 }] },
    });
  });

  it('displays truncation warning and merges previously selected plants across filtered searches in SpecificPlants', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    searchActivePlantsSpy
      .mockResolvedValueOnce({
        ok: true,
        value: { options: [PLANT_OPTION_1], truncated: true },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { options: [PLANT_OPTION_2], truncated: false },
      });

    comp.onTargetScopeChange('SpecificPlants');
    comp.form.controls.targetZoneId.setValue(ZONE_ID);
    await comp.onTargetZoneChange(ZONE_ID);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('truncated');
    comp.form.controls.specificPlantIds.setValue([PLANT_1_ID]);
    comp.onSpecificPlantsChange([PLANT_1_ID]);

    comp.onPlantSearchInput('Monthong');
    await comp.onSearchPlants();

    const mergedIds = comp.mutablePlantOptions().map((o) => o.id);
    expect(mergedIds).toContain(PLANT_1_ID);
    expect(mergedIds).toContain(PLANT_2_ID);
  });

  it('rejects past executionDate on client and maps backend field & plannedResources row errors on 400', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    const past = new Date(2020, 0, 1);
    comp.form.controls.executionDate.setValue(past);
    comp.form.controls.executionDate.markAsTouched();
    expect(comp.getFieldErrorKey('executionDate')).toBe('Execution date cannot be in the past.');

    comp.form.controls.cropSeasonId.setValue(SEASON_ID);
    await comp.onCropSeasonChange(SEASON_ID);
    comp.form.controls.cropSeasonStageId.setValue(STAGE_1_ID);
    comp.onStageChange(STAGE_1_ID);
    comp.form.controls.targetZoneId.setValue(ZONE_ID);
    comp.form.controls.executionDate.setValue(futureExecutionDate());
    const fb = TestBed.inject(NonNullableFormBuilder);
    comp.form.controls.plannedResources.push(
      fb.group({
        uid: fb.control('row-uid-1'),
        inventoryItemId: fb.control<string | null>(ITEM_ID),
        plannedQuantity: fb.control<number | null>(5),
      }),
    );

    createRoutineSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Please check the highlighted fields.',
        traceId: 'trace-create-400',
        fieldErrors: { workInstructions: 'Work instructions are invalid.' },
        resourceErrors: {
          'row-uid-1': { plannedQuantity: 'Planned quantity must be greater than 0.' },
        },
        unmappedErrors: ['General validation detail.'],
        uncertain: false,
      },
    });

    await comp.onSubmit();
    fixture.detectChanges();

    expect(comp.submitErrorKey()).toBe('Please check the highlighted fields.');
    expect(comp.getFieldErrorKey('workInstructions')).toBe('Work instructions are invalid.');
    expect(comp.serverResourceErrors()['row-uid-1']?.['plannedQuantity']).toBe(
      'Planned quantity must be greater than 0.',
    );
    expect(fixture.nativeElement.textContent).toContain('trace-create-400');
    expect(comp.hasUnsavedChanges()).toBe(true);
  });

  it('prefills optional ?cropSeasonStageId= and ?expectedCareId= from ExpectedCare schedule link cleanly (UC-051)', async () => {
    await mountCreate({
      cropSeasonId: SEASON_ID,
      cropSeasonStageId: STAGE_1_ID,
      expectedCareId: EXP_1_ID,
    });
    const comp = fixture.componentInstance;

    expect(comp.form.controls.cropSeasonId.value).toBe(SEASON_ID);
    expect(comp.form.controls.cropSeasonStageId.value).toBe(STAGE_1_ID);
    expect(comp.form.controls.expectedCareId.value).toBe(EXP_1_ID);
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('offers the existing task from an older direct create link and disables duplicate creation', async () => {
    await mountCreate({
      cropSeasonId: SEASON_ID,
      cropSeasonStageId: STAGE_1_ID,
      expectedCareId: EXP_1_ID,
    });
    const component = fixture.componentInstance;
    component.selectedSeasonDetail.set({
      ...SAMPLE_SEASON_DETAIL,
      stages: [
        {
          stageId: STAGE_1_ID,
          expectedCares: [{ expectedCareId: EXP_1_ID, pendingCareTaskId: CREATED_TASK_ID }],
        },
      ],
    });
    component.form.controls.targetZoneId.setValue(ZONE_ID);
    component.form.controls.executionDate.setValue(futureExecutionDate());
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector(`a[href="/orchard/care-tasks/${CREATED_TASK_ID}"]`)).not.toBeNull();
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    await component.onSubmit();
    expect(createRoutineSpy).not.toHaveBeenCalled();
  });

  it('refreshes the existing task after a stale create receives the duplicate conflict', async () => {
    await mountCreate({
      cropSeasonId: SEASON_ID,
      cropSeasonStageId: STAGE_1_ID,
      expectedCareId: EXP_1_ID,
    });
    const component = fixture.componentInstance;
    component.form.controls.targetZoneId.setValue(ZONE_ID);
    component.form.controls.executionDate.setValue(futureExecutionDate());
    createRoutineSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        errorCode: 'CareTask.ExpectedCareTaskAlreadyExists',
        messageKey: 'A care task already exists for this occurrence.',
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getCropSeasonByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        ...SAMPLE_SEASON_DETAIL,
        stages: [
          {
            stageId: STAGE_1_ID,
            expectedCares: [{ expectedCareId: EXP_1_ID, pendingCareTaskId: CREATED_TASK_ID }],
          },
        ],
      } satisfies CropSeasonDetailDto,
    });

    await component.onSubmit();
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    expect(createRoutineSpy).toHaveBeenCalledTimes(1);
    expect(getCropSeasonByIdSpy).toHaveBeenCalledTimes(2);
    expect(host.querySelector(`a[href="/orchard/care-tasks/${CREATED_TASK_ID}"]`)).not.toBeNull();
  });

  it('updates targetZoneId and cascades loadPlantingRows when selecting a zone via map picker', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    const zoneScopeMapBtn = fixture.nativeElement.querySelector(
      '[data-testid="care-task-create-zone-map-btn"]',
    );
    expect(zoneScopeMapBtn).not.toBeNull();

    comp.onTargetScopeChange('Row');
    fixture.detectChanges();

    const rowScopeMapBtn = fixture.nativeElement.querySelector(
      '[data-testid="care-task-create-row-zone-map-btn"]',
    );
    expect(rowScopeMapBtn).not.toBeNull();

    comp.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.form.controls.targetZoneId.value).toBe(ZONE_ID);
    expect(comp.selectedTargetZoneId()).toBe(ZONE_ID);
    expect(loadPlantingRowsSpy).toHaveBeenCalledWith(ZONE_ID, expect.any(Function));
  });
});
