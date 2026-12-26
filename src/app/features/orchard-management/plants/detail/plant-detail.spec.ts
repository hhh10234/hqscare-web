import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { AuthService } from '@core/auth/auth.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { PlantOrchardState } from '../models/plant.model';
import {
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardMapDeepLinkService } from '@app/features/orchard-management/orchard-map/services/orchard-map-deep-link.service';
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
    varietyName: 'Old Mango',
    location: {
      location: { type: 'Point', coordinates: [106, 10] },
      positionCode: 3,
      positionId: POS_ID,
      rowId: ROW_ID,
      rowName: 'Row 1',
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
    const orchardId = signal<string | null>(ORCHARD_ID).asReadonly();
    saving = signal(false);
    getByIdSpy = vi.fn().mockResolvedValue({ ok: true, value: activeDetail });
    updateInfoSpy = vi.fn();
    changeStatusSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [PlantDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        OrchardMapDeepLinkService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1).asReadonly(),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId,
          },
        },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        {
          provide: PlantService,
          useValue: {
            orchardId,
            orchardState: signal<PlantOrchardState>('ready'),
            saving,
            varieties: signal<LookupCollectionState<VarietyLookupOption>>({
              options: [
                {
                  id: VARIETY_ID,
                  name: 'Ri6 Durian',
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
    const replaceBtn =
      root instanceof HTMLElement
        ? root.querySelector('[data-testid="plant-replace-on-map-btn"]')
        : null;
    expect(replaceBtn).toBeTruthy();

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const deepLink = TestBed.inject(OrchardMapDeepLinkService);
    await component.openPositionOnMap(POS_ID, ZONE_ID, ROW_ID);
    expect(deepLink.consumeIntent()).toEqual({
      subView: 'history',
      zoneId: ZONE_ID,
      rowId: ROW_ID,
      positionId: POS_ID,
      sessionEpoch: 1,
      orchardId: ORCHARD_ID,
    });
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'positions' },
    });

    component.onTabChange('linkedHistory');
    fixture.detectChanges();
    const linkedTask =
      root instanceof HTMLElement
        ? root.querySelector<HTMLAnchorElement>('tbody a[href][aria-label="View details"]')
        : null;
    expect(linkedTask?.getAttribute('href')).toBe(`/care-tasks/${TASK_ID}`);
    expect(linkedTask?.tabIndex).toBe(0);
    expect(linkedTask?.querySelector('[tabindex], button, a')).toBeNull();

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

  it('renders one tabbable plant detail link for a different plant in position history', async () => {
    const otherPlantId = '99999999-9999-4999-8999-999999999999';
    const detail = {
      ...activeDetail,
      positionHistoryCount: 1,
      positionHistory: [
        {
          plantId: otherPlantId,
          varietyId: VARIETY_ID,
          varietyName: 'Ri6 Durian',
          lifecycleStatus: 'Removed',
          plantingDate: '2026-01-01',
          statusEffectiveDate: '2026-10-31',
          statusReason: null,
          replacesPlantId: null,
        },
      ],
    } satisfies PlantDetailDto;
    getByIdSpy.mockResolvedValueOnce({ ok: true, value: detail });
    fixture.detectChanges();
    await fixture.whenStable();

    component.onTabChange('positionHistory');
    await fixture.whenStable();

    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Missing plant detail');
    const row = root.querySelector<HTMLTableRowElement>('app-table tbody tr');
    const link = row?.querySelector('a');
    if (!row || !link) throw new Error('Missing position history row link');

    expect(link.getAttribute('href')).toBe(
      ROUTE_LINKS.orchardPlantDetail.router.replace(':id', otherPlantId),
    );
    expect(link.tabIndex).toBe(0);
    expect(
      [row, ...row.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
        (control) => control.tabIndex >= 0,
      ),
    ).toEqual([link]);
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

  it('formats location summary with zoneName/rowName and avoids label[for] on p-select', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const locBtn = fixture.nativeElement.querySelector(
      '[data-testid="plant-location-history-btn"]',
    );
    expect(locBtn?.textContent?.trim()).toBe('Zone A / Row 1 · #3');

    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        ...activeDetail,
        location: {
          ...activeDetail.location,
          zoneName: 'Trồng cam',
          rowName: 'Cam lọa 1',
        },
      },
    });
    await component.onRetryLoad();
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="plant-location-history-btn"]')
        ?.textContent?.trim(),
    ).toBe('Trồng cam / Cam lọa 1 · #3');

    component.openEditPanel();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('label[for="plant-edit-variety"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('#plant-edit-variety-label')?.textContent).toContain(
      '*',
    );
    component.cancelEdit();
    component.openStatusDialog();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('label[for="plant-status-new"]')).toBeNull();
    expect(document.querySelector('#plant-status-new-label')?.textContent).toContain('*');
  });
});
