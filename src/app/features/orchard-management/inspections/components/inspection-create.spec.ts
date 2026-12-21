import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import {
  PlantingRowLookupOption,
  PlantSearchLookupResult,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  CareActionLookupOption,
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '@app/features/orchard-management/models/inspection-finding.model';
import { LookupCollectionState } from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { InspectionService } from '../services/inspection.service';
import { InspectionCreate } from './inspection-create';

describe('InspectionCreate', () => {
  const zoneId = '11111111-1111-4111-8111-111111111111';
  const rowId = '22222222-2222-4222-8222-222222222222';
  const plantId = '33333333-3333-4333-8333-333333333333';
  const careActionId = '44444444-4444-4444-8444-444444444444';
  const createdInspectionId = '55555555-5555-4555-8555-555555555555';

  let fixture: ComponentFixture<InspectionCreate>;
  let orchardState: ReturnType<typeof signal<InspectionFindingOrchardState>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let saving: ReturnType<typeof signal<boolean>>;
  let zones: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let careActions: ReturnType<typeof signal<LookupCollectionState<CareActionLookupOption>>>;

  let createSpy: ReturnType<typeof vi.fn>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn>;
  let searchActivePlantsSpy: ReturnType<typeof vi.fn>;

  async function mountCreate(prefill: Record<string, string> = {}): Promise<void> {
    orchardState = signal<InspectionFindingOrchardState>('ready');
    orchardId = signal<string | null>('00000000-0000-4000-8000-000000000001');
    saving = signal(false);
    zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: zoneId, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    careActions = signal<LookupCollectionState<CareActionLookupOption>>({
      options: [{ id: careActionId, name: 'Foliar Spray', label: 'Foliar Spray' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    createSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: createdInspectionId },
    } satisfies InspectionFindingResult<{ id: string }>);
    loadPlantingRowsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        options: [{ id: rowId, zoneId, name: 'Row 1', label: 'Row 1' }],
        truncated: false,
      },
    } satisfies InspectionFindingResult<{
      readonly options: readonly PlantingRowLookupOption[];
      readonly truncated: boolean;
    }>);
    searchActivePlantsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        options: [
          {
            id: plantId,
            zoneId,
            rowId,
            positionCode: 8,
            varietyName: 'Cat Chu',
            rowName: 'Row 1',
            zoneName: 'Zone Alpha',
            label: '#8 · Cat Chu (Row 1 / Zone Alpha)',
          },
        ],
        truncated: false,
      },
    } satisfies InspectionFindingResult<PlantSearchLookupResult>);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InspectionCreate],
      providers: [
        provideRouter([]),
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: InspectionService,
          useValue: {
            orchardState,
            orchardId,
            saving,
            zones,
            careActions,
            ensureOrchardReady: vi.fn().mockResolvedValue(orchardId()),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            ensureCareActions: vi.fn().mockResolvedValue(undefined),
            reloadCareActions: vi.fn().mockResolvedValue(undefined),
            loadPlantingRows: loadPlantingRowsSpy,
            searchActivePlants: searchActivePlantsSpy,
            create: createSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(InspectionCreate);
    fixture.componentRef.setInput('embeddedModal', true);
    fixture.componentRef.setInput('prefillCareActionId', prefill['plannedCareActionId'] ?? null);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      vi.useRealTimers();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  describe('unavailable care schedule suggestions', () => {
    beforeEach(async () => {
      await mountCreate();
      careActions.set({
        options: [],
        loading: false,
        loaded: false,
        failed: true,
        truncated: false,
      });
      await fixture.whenStable();
    });

    it('shows one inline warning and restores the selection after Retry', async () => {
      const root: HTMLElement = fixture.nativeElement;
      const field = root.querySelector(
        'p-select[formControlName="plannedCareActionId"]',
      )?.parentElement;
      const warning = 'Care schedule suggestions are temporarily unavailable.';
      expect(root.textContent?.split(warning)).toHaveLength(2);
      const message = field?.querySelector('p-message');
      expect(message?.querySelector('div.flex > span')?.textContent?.trim()).toBe(
        'Care schedule suggestions are temporarily unavailable. You can still submit or enter a care action UUID manually.',
      );
      const retry = message?.querySelector('button');
      expect(retry?.textContent).toContain('Retry');
      retry?.click();
      await fixture.whenStable();
      expect(TestBed.inject(InspectionService).reloadCareActions).toHaveBeenCalledTimes(1);

      careActions.set({
        options: [{ id: careActionId, name: 'Foliar Spray', label: 'Foliar Spray' }],
        loading: false,
        loaded: true,
        failed: false,
        truncated: false,
      });
      fixture.componentInstance.form.controls.plannedCareActionId.setValue(careActionId);
      await fixture.whenStable();
      expect(root.textContent).not.toContain(warning);
      expect(field?.querySelector('p-select')?.textContent).toContain('Foliar Spray');
    });

    it.each([null, careActionId, 'invalid', '00000000-0000-0000-0000-000000000000'])(
      'validates the optional value %s before saving',
      async (value) => {
        const comp = fixture.componentInstance;
        comp.onZoneChange(zoneId);
        comp.form.controls.targetZoneId.setValue(zoneId);
        if (value !== null) {
          comp.toggleCareActionInputMode();
          await fixture.whenStable();
          comp.form.controls.plannedCareActionId.setValue(value);
        }
        await comp.onSubmit();
        if (value === null || value === careActionId) {
          expect(createSpy).toHaveBeenCalledTimes(1);
          expect(createSpy.mock.calls[0]?.[0]).toMatchObject({ plannedCareActionId: value });
        } else {
          expect(createSpy).not.toHaveBeenCalled();
          expect(comp.getFieldErrorKey('plannedCareActionId')).toBe(
            'Planned care action identifier must be a valid non-zero UUID.',
          );
        }
      },
    );
  });

  it('rejects future Vietnam UTC+7 inspection dates and prevents POST submission', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 2026-11-26 17:30Z = 2026-11-27 00:30+07:00
    vi.setSystemTime(new Date('2026-11-26T17:30:00.000Z'));

    await mountCreate();

    const comp = fixture.componentInstance;
    comp.onZoneChange(zoneId);
    comp.form.patchValue({
      targetZoneId: zoneId,
      inspectionDate: new Date(2026, 10, 28), // Tomorrow in VN UTC+7
    });
    comp.form.controls.inspectionDate.markAsTouched();
    fixture.detectChanges();

    await comp.onSubmit();
    expect(createSpy).not.toHaveBeenCalled();
    expect(comp.getFieldErrorKey('inspectionDate')).toBe(
      'Inspection date cannot be in the future.',
    );

    // Selecting VN today (2026-11-27) succeeds
    comp.form.patchValue({
      inspectionDate: new Date(2026, 10, 27),
      plannedCareActionId: careActionId,
      result: 'AbnormalityFound',
      notes: '  Observed pest cluster  ',
    });
    const completed = vi.fn();
    comp.completed.subscribe(completed);
    await comp.onSubmit();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]).toEqual({
      inspectionDate: '2026-11-27',
      scope: 'Zone',
      targetZoneId: zoneId,
      targetRowId: null,
      targetPlantId: null,
      plannedCareActionId: careActionId,
      result: 'AbnormalityFound',
      notes: 'Observed pest cluster',
    });
    expect(completed).toHaveBeenCalledExactlyOnceWith({ id: createdInspectionId });
  });

  it('clears child targets on cascading scope/zone switches and sends only one target ID', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    comp.onScopeChange('Row');
    comp.onZoneChange(zoneId);
    await fixture.whenStable();

    expect(loadPlantingRowsSpy).toHaveBeenCalledWith(zoneId, expect.any(Function));
    comp.form.patchValue({ targetZoneId: zoneId, targetRowId: rowId });
    comp.onRowChange(rowId);

    // Switching scope to Plant resets targetZoneId & targetRowId and loads active plants
    comp.onScopeChange('Plant');
    await fixture.whenStable();
    expect(comp.form.controls.targetZoneId.value).toBeNull();
    expect(comp.form.controls.targetRowId.value).toBeNull();
    expect(comp.form.controls.targetPlantId.value).toBeNull();
    expect(searchActivePlantsSpy).toHaveBeenCalled();

    comp.form.patchValue({
      targetZoneId: zoneId,
      targetRowId: rowId,
      targetPlantId: plantId,
      result: 'NoAbnormality',
    });
    await comp.onSubmit();

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]).toMatchObject({
      scope: 'Plant',
      targetZoneId: null,
      targetRowId: null,
      targetPlantId: plantId,
    });
  });

  it('rejects zero UUID on manual plannedCareActionId and maps CareAction.NotFound field error', async () => {
    const manualUnknownId = '77777777-7777-4777-8777-777777777777';
    await mountCreate({ plannedCareActionId: manualUnknownId });
    const comp = fixture.componentInstance;

    expect(comp.manualCareActionMode()).toBe(true);
    expect(comp.form.controls.plannedCareActionId.value).toBe(manualUnknownId);

    comp.onZoneChange(zoneId);
    comp.form.controls.targetZoneId.setValue(zoneId);
    comp.form.controls.plannedCareActionId.setValue('00000000-0000-0000-0000-000000000000');
    await comp.onSubmit();
    expect(createSpy).not.toHaveBeenCalled();
    expect(comp.getFieldErrorKey('plannedCareActionId')).toBe(
      'Planned care action identifier must be a valid non-zero UUID.',
    );

    createSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Selected planned care action was not found.',
        errorCode: API_ERROR_CODES.CareAction_NotFound,
        fieldErrors: {
          plannedCareActionId: 'Selected planned care action was not found.',
        },
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    comp.form.controls.plannedCareActionId.setValue(manualUnknownId);
    await comp.onSubmit();
    expect(comp.getFieldErrorKey('plannedCareActionId')).toBe(
      'Selected planned care action was not found.',
    );
    expect(comp.hasUnsavedChanges()).toBe(true);
  });

  it('updates targetZoneId and cascades loadPlantingRows when picking a zone from map in Row scope', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;

    expect(
      fixture.nativeElement.querySelector('[data-testid="inspection-create-zone-map-btn"]'),
    ).not.toBeNull();

    comp.onScopeChange('Row');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="inspection-create-row-zone-map-btn"]'),
    ).not.toBeNull();

    comp.onZonePickedFromMap(zoneId);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.form.controls.targetZoneId.value).toBe(zoneId);
    expect(comp.selectedZoneId()).toBe(zoneId);
    expect(loadPlantingRowsSpy).toHaveBeenCalledWith(zoneId, expect.any(Function));
  });

  it('opens dependent row controls only after the zone and links errors after submission', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    comp.onScopeChange('Row');
    await fixture.whenStable();
    const rowGroup = host.querySelector('#inspection-create-row-fields');
    expect(rowGroup).not.toBeNull();
    expect(rowGroup?.hasAttribute('inert')).toBe(true);
    expect(rowGroup?.classList.contains('duration-200')).toBe(true);
    expect(rowGroup?.classList.contains('motion-reduce:transition-none')).toBe(true);
    await comp.onSubmit();
    expect(createSpy).not.toHaveBeenCalled();
    expect(comp.getFieldErrorKey('targetZoneId')).not.toBeNull();
    expect(comp.getFieldErrorKey('targetRowId')).toBeNull();
    expect(host.querySelector('#inspection-create-row-error')).toBeNull();
    comp.onZonePickedFromMap(zoneId);
    await fixture.whenStable();
    expect(rowGroup?.hasAttribute('inert')).toBe(false);
    expect(comp.getFieldErrorKey('targetRowId')).toBeNull();
    await comp.onSubmit();
    await fixture.whenStable();
    expect(createSpy).not.toHaveBeenCalled();
    const input = host.querySelector('#inspection-create-row');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(input?.getAttribute('aria-describedby')).toBe('inspection-create-row-error');
    expect(host.querySelector('#inspection-create-row-error')).not.toBeNull();
    comp.form.controls.targetRowId.setValue(rowId);
    comp.onZoneChange(null);
    await fixture.whenStable();
    expect(rowGroup?.hasAttribute('inert')).toBe(true);
    expect(comp.form.controls.targetRowId.value).toBeNull();
    expect(comp.form.controls.targetRowId.touched).toBe(false);
    expect(comp.getFieldErrorKey('targetRowId')).toBeNull();
    comp.onZoneChange(zoneId);
    await fixture.whenStable();
    expect(comp.getFieldErrorKey('targetRowId')).toBeNull();
  });

  it('keeps global plant selection available while its optional row filter is collapsed', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const host: HTMLElement = fixture.nativeElement;
    comp.onScopeChange('Plant');
    await fixture.whenStable();
    const rowGroup = host.querySelector('#inspection-create-plant-row-fields');
    expect(rowGroup).not.toBeNull();
    expect(rowGroup?.hasAttribute('inert')).toBe(true);
    expect(host.querySelector('#inspection-create-plant')?.closest('[inert]')).toBeNull();
    expect(host.querySelector('#inspection-create-plant')).not.toBeNull();
    comp.form.controls.targetPlantId.setValue(plantId);
    expect(comp.form.controls.targetPlantId.valid).toBe(true);
    comp.onZonePickedFromMap(zoneId);
    await fixture.whenStable();
    expect(rowGroup?.hasAttribute('inert')).toBe(false);
    comp.onZoneChange(null);
    await fixture.whenStable();
    expect(rowGroup?.hasAttribute('inert')).toBe(true);
    expect(comp.getFieldErrorKey('targetZoneId')).toBeNull();
  });
});
