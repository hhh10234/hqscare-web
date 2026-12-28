import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NonNullableFormBuilder } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { of, firstValueFrom, Subject } from 'rxjs';
import {
  CareTaskOrchardState,
  CareTaskResult,
  CropSeasonLookupOption,
  PlantingRowLookupOption,
  PlantLookupOption,
  PlantSearchLookupResult,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { CareTaskService } from '../services/care-task.service';
import { CareTaskCreate } from './care-task-create';

const ZONE_ID = '11111111-1111-4111-8111-111111111111';
const ROW_ID = '22222222-2222-4222-8222-222222222222';
const PLANT_1_ID = '33333333-3333-4333-8333-333333333333';
const PLANT_2_ID = '44444444-4444-4444-8444-444444444444';
const SEASON_ID = '55555555-5555-4555-8555-555555555555';
const OTHER_SEASON_ID = '55555555-5555-4555-8555-555555555556';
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
          dueWindowStart: '2000-01-01',
          dueWindowEnd: '2100-12-31',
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

/**
 * Builds a normalized failure for a mocked lookup.
 * @param messageKey - Text identifying the failing request.
 * @returns {CareTaskResult<never>} Lookup failure result.
 */
function failedLookup(messageKey: string): CareTaskResult<never> {
  return {
    ok: false,
    error: {
      kind: 'error',
      messageKey,
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: false,
    },
  };
}

describe('CareTaskCreate', () => {
  let fixture: ComponentFixture<CareTaskCreate>;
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
   * Configures TestBed and mounts `CareTaskCreate` with optional form prefill.
   *
   * @param prefill - Identifiers passed by the host.
   * @returns {Promise<void>} Resolves once initial component checks finish.
   */
  async function mountCreate(prefill: Record<string, string> = {}): Promise<void> {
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
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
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

    fixture = TestBed.createComponent(CareTaskCreate);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('prefillParams', prefill);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /**
   * Verifies the visible invalid style and error link on the interactive control.
   * @param selector - Selector for the interactive element, including a PrimeNG inner input.
   * @param message - Expected error text, or null when no error should be shown.
   */
  function expectFieldError(selector: string, message: string | null): void {
    const host: HTMLElement = fixture.nativeElement;
    const control = host.querySelector<HTMLElement>(selector);
    expect(control, selector).not.toBeNull();
    const component = control?.closest('[formcontrolname]');
    const invalid =
      component?.classList.contains('p-invalid') || control?.classList.contains('p-invalid');
    expect(invalid, selector).toBe(message !== null);
    expect(control?.getAttribute('aria-invalid'), selector).toBe(String(message !== null));

    const descriptionId = control?.getAttribute('aria-describedby');
    if (message === null) {
      expect(descriptionId, selector).toBeNull();
      return;
    }

    expect(descriptionId, selector).toBeTruthy();
    const feedback = host.querySelector(`p-message[id="${descriptionId}"]`);
    expect(feedback?.textContent, selector).toContain(message);
    expect(host.querySelectorAll(`[id="${descriptionId}"]`), selector).toHaveLength(1);
  }

  /**
   * Verifies that the entire group is removed from keyboard and accessibility interaction when closed.
   * @param selector - A control rendered inside the group.
   * @param closed - Whether the group should be inert.
   */
  function expectDependentGroup(selector: string, closed: boolean): void {
    const host: HTMLElement = fixture.nativeElement;
    const control = host.querySelector(selector);
    const group = control?.closest('[id$="-fields"]');
    expect(group, selector).toBeTruthy();
    expect(group?.hasAttribute('inert'), selector).toBe(closed);
  }

  it('keeps pristine fields clean, then links touched and dirty errors before submit', async () => {
    await mountCreate();
    const host: HTMLElement = fixture.nativeElement;
    const { controls } = fixture.componentInstance.form;

    expectFieldError('#care-task-create-season', null);
    expectFieldError('#care-task-create-date', null);
    expect(host.querySelector('p-message[severity="error"]')).toBeNull();

    host.querySelector('#care-task-create-season')?.dispatchEvent(new FocusEvent('blur'));
    controls.executionDate.markAsDirty();
    await fixture.whenStable();

    expect(controls.cropSeasonId.touched).toBe(true);
    expect(controls.executionDate.touched).toBe(false);
    expectFieldError('#care-task-create-season', 'Please select an active crop season.');
    expectFieldError('#care-task-create-date', 'Please select an execution date.');

    controls.executionDate.setValue(futureExecutionDate());
    await fixture.whenStable();
    expectFieldError('#care-task-create-date', null);
    expect(host.querySelector('#care-task-create-date-error')).toBeNull();
    expect(createRoutineSpy).not.toHaveBeenCalled();
  });

  it('shows required target errors only in the active context and keeps optional filters clean', async () => {
    await mountCreate();
    const host: HTMLElement = fixture.nativeElement;
    const comp = fixture.componentInstance;
    comp.onTargetScopeChange('Plant');
    await fixture.whenStable();

    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
    expectDependentGroup('#care-task-create-stage', true);
    expectFieldError('#care-task-create-stage', null);
    expectFieldError('#care-task-create-plant', 'Please select a plant.');
    expectDependentGroup('#care-task-create-plant-row', true);
    expect(searchActivePlantsSpy).toHaveBeenCalledWith(
      { zoneId: null, rowId: null, searchTerm: null },
      expect.any(Function),
    );
    for (const selector of ['#care-task-create-plant-zone', '#care-task-create-plant-row']) {
      const filter = host.querySelector(selector);
      expect(filter?.closest('p-select')?.classList.contains('p-invalid')).toBe(false);
      expect(filter?.getAttribute('aria-invalid')).toBeNull();
      expect(filter?.getAttribute('aria-describedby')).toBeNull();
    }

    comp.form.controls.targetPlantId.setValue(PLANT_1_ID);
    await fixture.whenStable();
    expectFieldError('#care-task-create-plant', null);
    expect(host.querySelector('#care-task-create-plant-error')).toBeNull();

    comp.onTargetScopeChange('Row');
    await fixture.whenStable();
    expect(host.querySelector('#care-task-create-plant')).toBeNull();
    expectFieldError('#care-task-create-row-zone', 'Please select a zone.');
    expectDependentGroup('#care-task-create-row', true);
    expectFieldError('#care-task-create-row', null);

    comp.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    expectDependentGroup('#care-task-create-row', false);
    expectFieldError('#care-task-create-row', null);
    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
    expectFieldError('#care-task-create-row', 'Please select a planting row.');
    comp.form.controls.targetRowId.setValue(ROW_ID);
    comp.onZonePickedFromMap(null);
    await fixture.whenStable();
    expect(comp.form.controls.targetRowId.value).toBeNull();
    expectDependentGroup('#care-task-create-row', true);

    comp.onTargetScopeChange('SpecificPlants');
    await fixture.whenStable();
    expectFieldError('#care-task-create-sp-zone', 'Please select a zone.');
    expectDependentGroup('#care-task-create-sp-row', true);
    expectDependentGroup('#care-task-create-sp-search', true);
    expectDependentGroup('#care-task-create-specific-plants', true);
    expectFieldError('#care-task-create-specific-plants', null);

    comp.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    expectDependentGroup('#care-task-create-sp-row', false);
    expectDependentGroup('#care-task-create-sp-search', false);
    expectDependentGroup('#care-task-create-specific-plants', false);
    expectFieldError('#care-task-create-specific-plants', null);
    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
    expectFieldError('#care-task-create-specific-plants', 'Please select at least one plant.');
    const rowFilter = host.querySelector('#care-task-create-sp-row');
    expect(rowFilter?.closest('p-select')?.classList.contains('p-invalid')).toBe(false);
    expect(rowFilter?.getAttribute('aria-describedby')).toBeNull();
    expect(createRoutineSpy).not.toHaveBeenCalled();
  });

  it('reveals a fresh stage after a failed submit and clears expected care when its stage changes', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const { controls } = comp.form;
    const stage = '#care-task-create-stage';
    const expectedCare = '#care-task-create-expected-care';

    await comp.onSubmit();
    await fixture.whenStable();
    expectDependentGroup(stage, true);
    expectDependentGroup(expectedCare, true);
    expectFieldError(stage, null);
    expectFieldError('#care-task-create-date', 'Please select an execution date.');

    controls.cropSeasonId.setValue(SEASON_ID);
    await comp.onCropSeasonChange(SEASON_ID);
    await fixture.whenStable();
    expectDependentGroup(stage, false);
    expectDependentGroup(expectedCare, true);
    expectFieldError(stage, null);

    controls.targetZoneId.setValue(ZONE_ID);
    controls.executionDate.setValue(futureExecutionDate());
    await comp.onSubmit();
    await fixture.whenStable();
    expectFieldError(stage, 'Please select a crop season stage.');
    expect(createRoutineSpy).not.toHaveBeenCalled();

    controls.cropSeasonStageId.setValue(STAGE_1_ID);
    comp.onStageChange(STAGE_1_ID);
    controls.expectedCareId.setValue(EXP_1_ID);
    await fixture.whenStable();
    expectDependentGroup(expectedCare, false);
    expectFieldError(stage, null);

    comp.serverFieldErrors.set({ expectedCareId: 'Unknown care template.' });
    controls.cropSeasonStageId.setValue(null);
    comp.onStageChange(null);
    await fixture.whenStable();
    expectDependentGroup(expectedCare, true);
    expect(controls.expectedCareId.value).toBeNull();
    expect(comp.serverFieldErrors()['expectedCareId']).toBeUndefined();

    controls.cropSeasonId.setValue(null);
    await comp.onCropSeasonChange(null);
    await fixture.whenStable();
    expectDependentGroup(stage, true);
    expectFieldError(stage, null);
    expectFieldError(expectedCare, null);
  });

  it('ignores an older season response and leaves the retry accessible for the active season', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const first = new Subject<CareTaskResult<CropSeasonDetailDto>>();
    const checks: (() => boolean)[] = [];
    getCropSeasonByIdSpy
      .mockImplementationOnce((_seasonId: string, owns: () => boolean) => {
        checks.push(owns);
        return firstValueFrom(first);
      })
      .mockResolvedValueOnce(failedLookup('Unable to load selected season.'));

    await comp.onSubmit();
    comp.form.controls.cropSeasonId.setValue(SEASON_ID);
    const previousRequest = comp.onCropSeasonChange(SEASON_ID);
    comp.form.controls.cropSeasonId.setValue(OTHER_SEASON_ID);
    await comp.onCropSeasonChange(OTHER_SEASON_ID);
    expect(checks.map((owns) => owns())).toEqual([false]);
    first.next({ ok: true, value: SAMPLE_SEASON_DETAIL });
    await previousRequest;
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement;
    const retry = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent.trim() === 'Retry',
    );
    expect(retry?.closest('[inert]')).toBeNull();
    expect(host.textContent).toContain('Unable to load selected season.');
    expect(comp.stageOptions()).toEqual([]);

    getCropSeasonByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...SAMPLE_SEASON_DETAIL, id: OTHER_SEASON_ID },
    });
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(getCropSeasonByIdSpy).toHaveBeenLastCalledWith(OTHER_SEASON_ID, expect.any(Function));
    expectDependentGroup('#care-task-create-stage', false);
    expectFieldError('#care-task-create-stage', null);
    expect(host.textContent).not.toContain('Unable to load selected season.');
  });

  it('ignores pending row and plant failures after a zone clears and reopens', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const previousRows = new Subject<Awaited<ReturnType<CareTaskService['loadPlantingRows']>>>();
    const previousPlants = new Subject<CareTaskResult<PlantSearchLookupResult>>();
    const checks: (() => boolean)[] = [];
    loadPlantingRowsSpy.mockImplementationOnce((_zoneId: string, owns: () => boolean) => {
      checks.push(owns);
      return firstValueFrom(previousRows);
    });
    searchActivePlantsSpy.mockImplementationOnce((_query: unknown, owns: () => boolean) => {
      checks.push(owns);
      return firstValueFrom(previousPlants);
    });

    comp.onTargetScopeChange('SpecificPlants');
    comp.form.controls.targetZoneId.setValue(ZONE_ID);
    const previousRequest = comp.onTargetZoneChange(ZONE_ID);
    expect(comp.rowsLoading()).toBe(true);
    expect(comp.plantsLoading()).toBe(true);

    comp.form.controls.specificPlantIds.setValue([PLANT_2_ID]);
    comp.onPlantSearchInput('Old filter');
    comp.form.controls.targetZoneId.setValue(null);
    await comp.onTargetZoneChange(null);
    await fixture.whenStable();
    expectDependentGroup('#care-task-create-specific-plants', true);
    expect(comp.form.controls.specificPlantIds.value).toEqual([]);
    expect(comp.rowsLoading()).toBe(false);
    expect(comp.plantsLoading()).toBe(false);
    expect(checks.map((owns) => owns())).toEqual([false, false]);

    previousRows.next(failedLookup('Old row error'));
    previousPlants.next(failedLookup('Old plant error'));
    await previousRequest;
    expect(comp.rowsErrorKey()).toBeNull();
    expect(comp.plantsErrorKey()).toBeNull();

    comp.form.controls.targetZoneId.setValue(ZONE_ID);
    await comp.onTargetZoneChange(ZONE_ID);
    await fixture.whenStable();
    expectDependentGroup('#care-task-create-specific-plants', false);
    expect(comp.plantSearchTerm()).toBe('');
    expect(comp.mutablePlantOptions()).toEqual([PLANT_OPTION_1]);
    expect(comp.mutableRowOptions().map((row) => row.id)).toEqual([ROW_ID]);
  });

  it('clears late MultiSelect touches while its zone is empty and validates again when reopened', async () => {
    await mountCreate({ cropSeasonId: SEASON_ID, cropSeasonStageId: STAGE_1_ID });
    const comp = fixture.componentInstance;
    const { specificPlantIds, targetZoneId, executionDate } = comp.form.controls;
    const selector = '#care-task-create-specific-plants';
    const host: HTMLElement = fixture.nativeElement;

    comp.onTargetScopeChange('SpecificPlants');
    targetZoneId.setValue(ZONE_ID);
    await comp.onTargetZoneChange(ZONE_ID);
    executionDate.setValue(futureExecutionDate());
    specificPlantIds.setValue([PLANT_1_ID]);
    specificPlantIds.markAsDirty();
    await fixture.whenStable();
    const input = host.querySelector<HTMLInputElement>(selector);
    expect(input).not.toBeNull();
    input?.dispatchEvent(new FocusEvent('blur'));
    expect(specificPlantIds.touched).toBe(true);

    targetZoneId.setValue(null);
    await comp.onTargetZoneChange(null);
    await fixture.whenStable();
    expectDependentGroup(selector, true);
    expect(specificPlantIds.untouched).toBe(true);

    input?.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(specificPlantIds.untouched).toBe(true);
    // Overlay completion can report another touch after the blur callback.
    specificPlantIds.markAsTouched();
    await fixture.whenStable();
    expect(specificPlantIds.untouched).toBe(true);
    expect(specificPlantIds.pristine).toBe(true);
    expect(specificPlantIds.value).toEqual([]);
    expect(input?.closest('p-multiselect')?.classList.contains('ng-untouched')).toBe(true);
    expectFieldError(selector, null);

    targetZoneId.setValue(ZONE_ID);
    await comp.onTargetZoneChange(ZONE_ID);
    await fixture.whenStable();
    expectDependentGroup(selector, false);
    expect(specificPlantIds.untouched).toBe(true);
    expect(specificPlantIds.pristine).toBe(true);
    expect(specificPlantIds.value).toEqual([]);
    expectFieldError(selector, null);

    expect(specificPlantIds.invalid).toBe(true);
    await comp.onSubmit();
    await fixture.whenStable();
    expect(specificPlantIds.touched).toBe(true);
    expectFieldError(selector, 'Please select at least one plant.');
    expect(createRoutineSpy).not.toHaveBeenCalled();
  });

  it('keeps late errors off dependent fields after their context changes and preserves unrelated feedback', async () => {
    await mountCreate({
      cropSeasonId: SEASON_ID,
      cropSeasonStageId: STAGE_1_ID,
      expectedCareId: EXP_1_ID,
    });
    const comp = fixture.componentInstance;
    const { controls } = comp.form;
    const response = new Subject<Awaited<ReturnType<CareTaskService['createRoutine']>>>();
    createRoutineSpy.mockImplementationOnce(() => firstValueFrom(response));

    controls.targetZoneId.setValue(ZONE_ID);
    controls.executionDate.setValue(futureExecutionDate());
    const submission = comp.onSubmit();

    controls.cropSeasonStageId.setValue(STAGE_2_ID);
    comp.onStageChange(STAGE_2_ID);
    controls.cropSeasonStageId.setValue(STAGE_1_ID);
    comp.onStageChange(STAGE_1_ID);
    controls.expectedCareId.setValue(EXP_1_ID);

    response.next({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Please check the highlighted fields.',
        fieldErrors: { expectedCareId: 'Old care selection.', executionDate: 'Invalid date.' },
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await submission;
    await fixture.whenStable();
    expect(createRoutineSpy).toHaveBeenCalledTimes(1);
    expectDependentGroup('#care-task-create-expected-care', false);
    expectFieldError('#care-task-create-expected-care', null);
    expectFieldError('#care-task-create-date', 'Invalid date.');
  });

  it('gives planned resource rows distinct error links and clears them when the values are valid', async () => {
    await mountCreate();
    const host: HTMLElement = fixture.nativeElement;
    const editor = host.querySelector('app-care-task-planned-resources-editor');
    const add = Array.from(editor?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent.includes('Add resource'),
    );
    add?.click();
    await fixture.whenStable();

    const resources = fixture.componentInstance.plannedResourcesArray;
    const { inventoryItemId, plannedQuantity, uid } = resources.at(0).controls;
    const itemSelector = `#planned-resource-item-${uid.value}`;
    const quantitySelector = `#planned-resource-qty-${uid.value}`;
    expectFieldError(itemSelector, null);
    expectFieldError(quantitySelector, null);

    host.querySelector(itemSelector)?.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expectFieldError(itemSelector, 'Please select an inventory item.');
    expectFieldError(quantitySelector, null);

    add?.click();
    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
    expectFieldError(quantitySelector, 'Please enter a planned quantity.');
    const nextUid = resources.at(1).controls.uid.value;
    expectFieldError(`#planned-resource-item-${nextUid}`, 'Please select an inventory item.');
    expectFieldError(`#planned-resource-qty-${nextUid}`, 'Please enter a planned quantity.');

    inventoryItemId.setValue(ITEM_ID);
    plannedQuantity.setValue(2);
    await fixture.whenStable();
    expectFieldError(itemSelector, null);
    expectFieldError(quantitySelector, null);
    expectFieldError(`#planned-resource-qty-${nextUid}`, 'Please enter a planned quantity.');
    expect(createRoutineSpy).not.toHaveBeenCalled();
  });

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
    await comp.onTargetRowChange();

    const completed = vi.fn();
    comp.completed.subscribe(completed);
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
    expect(completed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: CREATED_TASK_ID,
        shortageWarnings: [{ inventoryItemId: ITEM_ID, shortageQuantity: 5 }],
      }),
    );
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

  it.each([
    { embedded: true, globallyHandled: false },
    { embedded: false, globallyHandled: false },
    { embedded: true, globallyHandled: true },
  ])(
    'keeps the draft and gives the failure one presentation owner (%o)',
    async ({ embedded, globallyHandled }) => {
      await mountCreate();
      fixture.componentRef.setInput('embeddedModal', embedded);
      const comp = fixture.componentInstance;
      const add = vi.spyOn(TestBed.inject(MessageService), 'add');
      comp.form.controls.cropSeasonId.setValue(SEASON_ID);
      await comp.onCropSeasonChange(SEASON_ID);
      comp.form.controls.cropSeasonStageId.setValue(STAGE_1_ID);
      comp.onStageChange(STAGE_1_ID);
      comp.form.controls.targetZoneId.setValue(ZONE_ID);
      const date = futureExecutionDate();
      comp.form.controls.executionDate.setValue(date);
      createRoutineSpy.mockResolvedValueOnce({
        ok: false,
        ...(globallyHandled ? { globallyHandled: true } : {}),
        error: {
          kind: 'error',
          messageKey: 'This action could not be completed.',
          traceId: 'fixture-create-trace',
          fieldErrors: {},
          resourceErrors: {},
          unmappedErrors: [],
          uncertain: false,
        },
      });

      await comp.onSubmit();
      fixture.detectChanges();

      expect(comp.form.controls.executionDate.value).toEqual(date);
      expect(fixture.nativeElement.outerHTML).not.toContain('fixture-create-trace');
      if (embedded && !globallyHandled) {
        expect(add).toHaveBeenCalledExactlyOnceWith({
          severity: 'error',
          summary: 'This action could not be completed.',
        });
      } else {
        expect(add).not.toHaveBeenCalled();
      }
    },
  );

  it('rejects past executionDate on client and maps backend field & plannedResources row errors on 400', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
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
        fieldErrors: {
          cropSeasonId: 'Crop season is invalid.',
          executionDate: 'Execution date is invalid.',
          executionMethod: 'Execution method is invalid.',
          workInstructions: 'Work instructions are invalid.',
        },
        resourceErrors: {
          'row-uid-1': { plannedQuantity: 'Planned quantity must be greater than 0.' },
        },
        unmappedErrors: ['General validation detail.'],
        uncertain: false,
      },
    });

    await comp.onSubmit();
    fixture.detectChanges();

    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity: 'error',
      summary: 'General validation detail.',
    });
    expect(fixture.nativeElement.outerHTML).not.toContain('General validation detail.');
    expect(comp.submitErrorKey()).toBe('Please check the highlighted fields.');
    expect(comp.getFieldErrorKey('workInstructions')).toBe('Work instructions are invalid.');
    expect(comp.serverResourceErrors()['row-uid-1']?.['plannedQuantity']).toBe(
      'Planned quantity must be greater than 0.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('trace-create-400');
    expect(comp.hasUnsavedChanges()).toBe(true);

    expectFieldError('#care-task-create-season', 'Crop season is invalid.');
    expectFieldError('#care-task-create-date', 'Execution date is invalid.');
    expectFieldError(
      'p-selectbutton[formcontrolname="executionMethod"]',
      'Execution method is invalid.',
    );
    expectFieldError('#care-task-create-instructions', 'Work instructions are invalid.');
    expectFieldError('#planned-resource-qty-row-uid-1', 'Planned quantity must be greater than 0.');

    const host: HTMLElement = fixture.nativeElement;
    host.querySelector('#planned-resource-qty-row-uid-1')?.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expectFieldError('#planned-resource-qty-row-uid-1', 'Planned quantity must be greater than 0.');
    const instructions = host.querySelector<HTMLTextAreaElement>('#care-task-create-instructions');
    if (instructions) {
      instructions.value = 'Water trees in the marked zone.';
      instructions.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await fixture.whenStable();
    expectFieldError('#care-task-create-instructions', null);
    expectFieldError('#care-task-create-season', 'Crop season is invalid.');
  });

  it('uses the selected occurrence and revalidates the same date after a season refresh', async () => {
    await mountCreate({ cropSeasonId: SEASON_ID, cropSeasonStageId: STAGE_1_ID });
    const comp = fixture.componentInstance;
    const { executionDate, expectedCareId, targetZoneId } = comp.form.controls;
    targetZoneId.setValue(ZONE_ID);
    const date = new Date(2099, 3, 17);
    executionDate.setValue(date);
    executionDate.markAsDirty();
    comp.selectedSeasonDetail.set({
      ...SAMPLE_SEASON_DETAIL,
      stages: [
        {
          stageId: STAGE_1_ID,
          expectedCares: [
            { expectedCareId: EXP_2_ID, dueWindowStart: '2099-04-17', dueWindowEnd: '2099-04-17' },
            { expectedCareId: EXP_1_ID, dueWindowStart: '2099-04-14', dueWindowEnd: '2099-04-16' },
          ],
        },
      ],
    });
    expectedCareId.setValue(EXP_1_ID);
    await fixture.whenStable();
    expect(comp.getFieldErrorKey('executionDate')).toContain('window');
    await comp.onSubmit();
    expect(createRoutineSpy).not.toHaveBeenCalled();
    expectedCareId.setValue(EXP_2_ID);
    await fixture.whenStable();
    expect(executionDate.valid).toBe(true);
    comp.selectedSeasonDetail.set(SAMPLE_SEASON_DETAIL);
    await fixture.whenStable();
    expect(executionDate.disabled).toBe(true);
    expect(executionDate.value).toBe(date);
    expectedCareId.reset();
    await fixture.whenStable();
    expect(executionDate.valid).toBe(true);
  });

  it('revalidates the typed day when selecting and clearing an occurrence', async () => {
    await mountCreate({ cropSeasonId: SEASON_ID, cropSeasonStageId: STAGE_2_ID });
    const comp = fixture.componentInstance;
    const { executionDate, expectedCareId, targetZoneId } = comp.form.controls;
    targetZoneId.setValue(ZONE_ID);
    executionDate.setValue(futureExecutionDate());
    expectedCareId.setValue(EXP_2_ID);
    await fixture.whenStable();
    expect(executionDate.disabled).toBe(true);
    expect(comp.getFieldErrorKey('executionDate')).toContain('Reload');
    await comp.onSubmit();
    expect(createRoutineSpy).not.toHaveBeenCalled();
    expectedCareId.reset();
    await fixture.whenStable();
    expect(executionDate.valid).toBe(true);
    expect(comp.getFieldErrorKey('executionDate')).toBeNull();
  });

  it.each([
    { linked: true, inputType: 'insertFromPaste' },
    { linked: true, inputType: 'insertText' },
    { linked: false, inputType: 'insertFromPaste' },
    { linked: false, inputType: 'insertText' },
  ])(
    'blocks invalid input ($inputType, linked=$linked) until the date is corrected',
    async ({ linked, inputType }) => {
      await mountCreate({
        cropSeasonId: SEASON_ID,
        cropSeasonStageId: STAGE_1_ID,
        ...(linked ? { expectedCareId: EXP_1_ID } : {}),
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Enter a valid date in dd/mm/yyyy format.': 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.',
      });
      await firstValueFrom(translate.use('vi'));
      const comp = fixture.componentInstance;
      comp.form.controls.targetZoneId.setValue(ZONE_ID);
      comp.form.controls.workInstructions.setValue('Water the marked trees.');
      comp.form.controls.executionDate.setValue(futureExecutionDate());
      comp.serverFieldErrors.set({ executionDate: 'Old error' });
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const input = host.querySelector<HTMLInputElement>('#care-task-create-date');
      if (!input) throw new Error('Missing creation date');
      input.focus();
      input.value = '31/02/2099';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(input.value).toBe('31/02/2099');
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.serverFieldErrors()['executionDate']).toBeUndefined();
      expect(comp.form.controls.executionDate.value).toBe('31/02/2099');
      expect(host.textContent).toContain('Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.');
      await comp.onSubmit();
      expect(createRoutineSpy).not.toHaveBeenCalled();
      input.value = '01/03/2099';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
      await fixture.whenStable();
      expect(comp.form.controls.executionDate.value).toEqual(new Date(2099, 2, 1));
      expect(host.textContent).not.toContain('Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.');
      await comp.onSubmit();
      expect(createRoutineSpy).toHaveBeenCalledTimes(1);
      expect(createRoutineSpy).toHaveBeenCalledWith(
        expect.objectContaining({ executionDate: '2099-03-01' }),
        [],
        expect.any(Function),
      );
    },
  );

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
    expectDependentGroup('#care-task-create-stage', false);
    expectDependentGroup('#care-task-create-expected-care', false);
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
    expect(host.querySelector(`a[href="/care-tasks/${CREATED_TASK_ID}"]`)).not.toBeNull();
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
    expect(host.querySelector(`a[href="/care-tasks/${CREATED_TASK_ID}"]`)).not.toBeNull();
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
