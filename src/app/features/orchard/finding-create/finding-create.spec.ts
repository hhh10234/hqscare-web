import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { InspectionDetailDto } from '@api/models/inspection-detail-dto';
import { PlantDetailDto } from '@api/models/plant-detail-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PlantingRowLookupOption, PlantSearchLookupResult } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import {
  AbnormalInspectionOption,
  InspectionFindingOrchardState,
  InspectionFindingResult,
} from '../models/inspection-finding.model';
import { LookupCollectionState } from '../models/variety-lifecycle.model';
import { FindingService } from '../services/finding.service';
import { FindingCreate } from './finding-create';

describe('FindingCreate', () => {
  const orchardIdVal = '00000000-0000-4000-8000-000000000001';
  const inspectionId = '11111111-1111-4111-8111-111111111111';
  const zoneId = '22222222-2222-4222-8222-222222222222';
  const rowId = '33333333-3333-4333-8333-333333333333';
  const plantId = '44444444-4444-4444-8444-444444444444';
  const createdFindingId = '55555555-5555-4555-8555-555555555555';

  let fixture: ComponentFixture<FindingCreate>;
  let createSpy: ReturnType<typeof vi.fn>;
  let getInspectionByIdSpy: ReturnType<typeof vi.fn>;
  let getPlantByIdSpy: ReturnType<typeof vi.fn>;
  let findRowZoneIdSpy: ReturnType<typeof vi.fn>;
  let navigateSpy: ReturnType<typeof vi.spyOn>;

  async function mountCreate(queryParams: Record<string, string> = {}): Promise<void> {
    const orchardState = signal<InspectionFindingOrchardState>('ready');
    const orchardId = signal<string | null>(orchardIdVal);
    const saving = signal(false);
    const zones = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: zoneId, name: 'Zone Alpha', label: 'Zone Alpha' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    const abnormalInspections = signal<LookupCollectionState<AbnormalInspectionOption>>({
      options: [
        {
          id: inspectionId,
          inspectionDate: '2026-11-26',
          scope: 'Zone',
          targetZoneId: zoneId,
          targetRowId: null,
          targetPlantId: null,
          targetDisplayName: 'Zone Alpha',
          label: '26/11/2026 · Zone Alpha',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    createSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: createdFindingId },
    } satisfies InspectionFindingResult<{ id: string }>);

    getInspectionByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: inspectionId,
        inspectionDate: '2026-11-26',
        scope: 'Plant',
        targetPlantId: plantId,
        ancestorZoneName: 'Zone Alpha',
        ancestorRowName: 'Row 1',
        targetPlantCode: '#12',
        result: 'AbnormalityFound',
      },
    } satisfies InspectionFindingResult<InspectionDetailDto>);

    getPlantByIdSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: plantId,
        isEnded: false,
        lifecycleStatus: 'Active',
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
        location: {
          location: { type: 'Point', coordinates: [106, 10] },
          positionCode: 12,
          positionId: 'pos-1',
          rowId,
          rowName: 'Row 1',
          zoneId,
          zoneName: 'Zone Alpha',
        },
        notes: null,
        plantingDate: '2025-01-01',
        positionHistory: [],
        positionHistoryCount: 0,
        replacesPlantId: null,
        rowVersion: 'rv-p',
        statusEffectiveDate: '2025-01-01',
        statusHistory: [],
        statusReason: null,
        varietyId: 'v-1',
        varietyName: 'Cat Chu',
      } satisfies PlantDetailDto,
    });

    findRowZoneIdSpy = vi.fn().mockResolvedValue(zoneId);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FindingCreate],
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
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(queryParams),
            },
          },
        },
        {
          provide: FindingService,
          useValue: {
            orchardState,
            orchardId,
            saving,
            zones,
            abnormalInspections,
            ensureOrchardReady: vi.fn().mockResolvedValue(orchardIdVal),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            ensureAbnormalInspections: vi.fn().mockResolvedValue(undefined),
            loadPlantingRows: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                options: [{ id: rowId, zoneId, name: 'Row 1', label: 'Row 1' }],
                truncated: false,
              },
            } satisfies InspectionFindingResult<{
              readonly options: readonly PlantingRowLookupOption[];
              readonly truncated: boolean;
            }>),
            searchActivePlants: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                options: [
                  {
                    id: plantId,
                    zoneId,
                    rowId,
                    positionCode: 12,
                    varietyName: 'Cat Chu',
                    rowName: 'Row 1',
                    zoneName: 'Zone Alpha',
                    label: '#12 · Cat Chu (Row 1 / Zone Alpha)',
                  },
                ],
                truncated: false,
              },
            } satisfies InspectionFindingResult<PlantSearchLookupResult>),
            getInspectionById: getInspectionByIdSpy,
            getPlantById: getPlantByIdSpy,
            findRowZoneId: findRowZoneIdSpy,
            create: createSpy,
          },
        },
      ],
    });

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(FindingCreate);
    fixture.detectChanges();
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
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

  it('prefills linked inspection and infers parent Zone/Row for Plant query prefill without dirtying form', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T01:00:00.000Z'));

    await mountCreate({
      inspectionResultId: inspectionId,
      scope: 'Plant',
      plantId,
    });

    const comp = fixture.componentInstance;
    expect(getInspectionByIdSpy).toHaveBeenCalledWith(inspectionId, expect.any(Function));
    expect(getPlantByIdSpy).toHaveBeenCalledWith(plantId, expect.any(Function));
    expect(comp.form.controls.affectedScope.value).toBe('Plant');
    expect(comp.form.controls.affectedZoneId.value).toBe(zoneId);
    expect(comp.form.controls.affectedRowId.value).toBe(rowId);
    expect(comp.form.controls.affectedPlantId.value).toBe(plantId);
    expect(comp.hasUnsavedChanges()).toBe(false);

    comp.form.controls.description.setValue('  Blight lesions on leaves  ');
    comp.onFieldEdited('description');
    expect(comp.hasUnsavedChanges()).toBe(true);

    await comp.onSubmit();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]).toEqual({
      recordedDate: '2026-11-27',
      affectedScope: 'Plant',
      affectedZoneId: null,
      affectedRowId: null,
      affectedPlantId: plantId,
      inspectionResultId: inspectionId,
      description: 'Blight lesions on leaves',
      notes: null,
    });
    expect(navigateSpy).toHaveBeenCalledWith(['/orchard/findings', createdFindingId]);
  });

  it('supports optional AbnormalityFound dropdown selection on direct entry and rejects future Vietnam dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T17:30:00.000Z')); // 2026-11-27 VN

    await mountCreate();
    const comp = fixture.componentInstance;

    comp.form.controls.inspectionResultId.setValue(inspectionId);
    comp.onLinkedInspectionChange(inspectionId);
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }
    expect(comp.form.controls.affectedZoneId.value).toBe(zoneId);

    comp.form.patchValue({
      recordedDate: new Date(2026, 10, 28), // Tomorrow in VN
      description: 'Leaf rust',
    });
    await comp.onSubmit();
    expect(createSpy).not.toHaveBeenCalled();
    expect(comp.getFieldErrorKey('recordedDate')).toBe('Recorded date cannot be in the future.');
  });

  it('updates affectedZoneId and loads rows when picking a zone from map in Row scope', async () => {
    await mountCreate();
    const comp = fixture.componentInstance;
    const service = TestBed.inject(FindingService);

    expect(
      fixture.nativeElement.querySelector('[data-testid="finding-create-zone-map-btn"]'),
    ).not.toBeNull();

    comp.onScopeChange('Row');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="finding-create-row-zone-map-btn"]'),
    ).not.toBeNull();

    comp.onZonePickedFromMap(zoneId);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.form.controls.affectedZoneId.value).toBe(zoneId);
    expect(comp.selectedZoneId()).toBe(zoneId);
    expect(service.loadPlantingRows).toHaveBeenCalledWith(zoneId, expect.any(Function));
    expect(comp.rowOptions()).toHaveLength(1);
  });
});
