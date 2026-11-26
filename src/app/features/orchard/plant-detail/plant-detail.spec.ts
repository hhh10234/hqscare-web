import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { PlantDetailDto } from '@api/models/plant-detail-dto';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { PlantOrchardState } from '../models/plant.model';
import { LookupCollectionState, VarietyLookupOption } from '../models/variety-lifecycle.model';
import { PlantService } from '../services/plant.service';
import { PlantDetail } from './plant-detail';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const PLANT_ID = '22222222-2222-4222-8222-222222222222';
const POS_ID = '33333333-3333-4333-8333-333333333333';
const ZONE_ID = '44444444-4444-4444-8444-444444444444';
const ROW_ID = '55555555-5555-4555-8555-555555555555';
const VARIETY_ID = '66666666-6666-4666-8666-666666666666';
const RETIRED_VARIETY_ID = '77777777-7777-4777-8777-777777777777';
const TASK_ID = '88888888-8888-4888-8888-888888888888';

describe('PlantDetail', () => {
  let fixture: ComponentFixture<PlantDetail>;
  let component: PlantDetail;
  let paramMap$: BehaviorSubject<ParamMap>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let updateInfoSpy: ReturnType<typeof vi.fn>;
  let changeStatusSpy: ReturnType<typeof vi.fn>;
  let saving: ReturnType<typeof signal<boolean>>;

  const activeDetail: PlantDetailDto = {
    id: PLANT_ID,
    isEnded: false,
    lifecycleStatus: 'Active',
    plantingDate: '2026-11-01',
    statusEffectiveDate: '2026-11-01',
    statusReason: null,
    notes: 'Healthy tree',
    replacesPlantId: null,
    rowVersion: 'rv-1',
    varietyId: RETIRED_VARIETY_ID,
    varietyCode: 'OLD-V',
    varietyName: 'Old Mango',
    location: {
      location: { type: 'Point', coordinates: [106, 10] },
      positionCode: 3,
      positionId: POS_ID,
      rowCode: 'R1',
      rowId: ROW_ID,
      rowName: 'Row 1',
      zoneCode: 'ZA',
      zoneId: ZONE_ID,
      zoneName: 'Zone A',
    },
    positionHistory: [],
    positionHistoryCount: 0,
    statusHistory: [{ status: 'Active', effectiveDate: '2026-11-01', reason: null }],
    linkedHistory: {
      careTaskCount: 1,
      careTasks: [
        {
          id: TASK_ID,
          taskType: 'RoutineCare',
          targetScope: 'Plant',
          executionDate: '2026-11-15',
          status: 'Scheduled',
          careType: 'Watering',
          findingId: null,
          completedAt: null,
          verifiedAt: null,
        },
      ],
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
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ id: PLANT_ID }));
    saving = signal(false);
    getByIdSpy = vi.fn().mockResolvedValue({ ok: true, value: activeDetail });
    updateInfoSpy = vi.fn();
    changeStatusSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [PlantDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        {
          provide: PlantService,
          useValue: {
            orchardState: signal<PlantOrchardState>('ready'),
            saving,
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
            getById: getByIdSpy,
            updateInformation: updateInfoSpy,
            changeStatus: changeStatusSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlantDetail);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('validates route UUID, links Replace plant & care tasks, and locks edit/status when plant is terminal', async () => {
    paramMap$.next(convertToParamMap({ id: 'invalid-uuid' }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.viewState()).toBe('invalidId');

    paramMap$.next(convertToParamMap({ id: PLANT_ID }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.viewState()).toBe('ready');
    expect(component.isTerminalLocked()).toBe(false);
    expect(component.changeStatusOptions().map((o) => o.value)).toEqual(['Dead', 'Removed']);

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(`/orchard/plants/positions/${POS_ID}`);

    component.onTabChange('linkedHistory');
    fixture.detectChanges();
    const linkedHrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(linkedHrefs).toContain(`/orchard/care-tasks/${TASK_ID}`);

    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...activeDetail, isEnded: true, lifecycleStatus: 'Dead' },
    });
    await component.onRetryLoad();
    fixture.detectChanges();

    expect(component.isTerminalLocked()).toBe(true);
    component.openEditPanel();
    component.openStatusDialog();
    expect(component.editMode()).toBe(false);
    expect(component.statusDialogVisible()).toBe(false);
  });

  it('preserves retired variety in Edit Information and surfaces Reload latest on 409 ConcurrencyConflict', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    component.openEditPanel();
    expect(component.editMode()).toBe(true);
    expect(component.editVarietyOptions().map((v) => v.id)).toContain(RETIRED_VARIETY_ID);
    expect(component.editForm.controls.varietyId.value).toBe(RETIRED_VARIETY_ID);

    component.editForm.controls.notes.setValue('Updated notes');
    component.editForm.controls.notes.markAsDirty();
    expect(component.hasUnsavedChanges()).toBe(true);

    updateInfoSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This plant record was updated by another session. Reload the latest data before saving.',
        errorCode: API_ERROR_CODES.Common_ConcurrencyConflict,
        traceId: 'tr-409',
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await component.submitEdit();
    fixture.detectChanges();

    expect(component.conflictSource()).toBe('edit');
    expect(fixture.nativeElement.textContent).toContain('Reload latest');

    await component.reloadLatestAfterConflict();
    expect(component.editMode()).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('handles 409 Plant.OpenTasksNotConfirmed in Change Status modal, preserves draft, resubmits with token, and reloads detail', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    component.openStatusDialog();
    component.statusForm.controls.newStatus.setValue('Removed');
    component.statusForm.controls.effectiveDate.setValue(new Date(2026, 10, 10));
    component.statusForm.controls.reason.setValue('Root disease');
    component.statusForm.controls.reason.markAsDirty();

    changeStatusSpy
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'openTasksNotConfirmed',
          messageKey:
            'This plant has open care tasks requiring confirmation before changing status.',
          errorCode: API_ERROR_CODES.Plant_OpenTasksNotConfirmed,
          fieldErrors: {},
          unmappedErrors: [],
          uncertain: false,
          openTasksConfirmation: {
            openTaskCount: 1,
            openTasksVersion: 'ot-v99',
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
      .mockResolvedValueOnce({ ok: true, value: undefined });

    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: { ...activeDetail, isEnded: true, lifecycleStatus: 'Removed' },
    });

    await component.submitStatusChange();
    expect(component.statusDialogVisible()).toBe(false);
    expect(component.openTasksDialogVisible()).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(true);

    await component.onOpenTasksConfirmed('ot-v99');
    expect(changeStatusSpy).toHaveBeenNthCalledWith(
      2,
      PLANT_ID,
      expect.objectContaining({
        newStatus: 'Removed',
        effectiveDate: '2026-11-10',
        reason: 'Root disease',
        rowVersion: 'rv-1',
        confirmedOpenTasksVersion: 'ot-v99',
      }),
      expect.any(Function),
    );
    expect(component.openTasksDialogVisible()).toBe(false);
    expect(component.detail()?.lifecycleStatus).toBe('Removed');
  });
});
