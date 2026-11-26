import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { provideTranslateService } from '@ngx-translate/core';
import { PlantingRowLookupOption } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { PlantOrchardState } from '../models/plant.model';
import { LookupCollectionState, VarietyLookupOption } from '../models/variety-lifecycle.model';
import { PlantService } from '../services/plant.service';
import { PlantRegister } from './plant-register';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const POS_EMPTY_ID = '44444444-4444-4444-8444-444444444441';
const POS_OCCUPIED_ID = '44444444-4444-4444-8444-444444444442';
const VARIETY_ID = '55555555-5555-4555-8555-555555555555';
const PLANT_ID = '66666666-6666-4666-8666-666666666666';

describe('PlantRegister', () => {
  let fixture: ComponentFixture<PlantRegister>;
  let component: PlantRegister;
  let registerPlantsSpy: ReturnType<typeof vi.fn>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn>;
  let loadRowPositionsSpy: ReturnType<typeof vi.fn>;
  let saving: ReturnType<typeof signal<boolean>>;

  /**
   * Configures TestBed and creates `PlantRegister` with optional URL query parameter prefill.
   *
   * @param queryParams - Optional `zoneId`, `rowId`, and `positionId` route parameters.
   * @returns {Promise<void>} Completes once initial change detection stabilizes.
   */
  async function setup(queryParams: Record<string, string> = {}): Promise<void> {
    saving = signal(false);
    const rows: PlantingRowLookupOption[] = [
      { id: ROW_ID, zoneId: ZONE_ID, code: 'R1', name: 'Row 1', label: 'R1 · Row 1' },
    ];
    loadPlantingRowsSpy = vi.fn().mockResolvedValue({ ok: true, value: rows });
    loadRowPositionsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        rowCount: 2,
        options: [
          {
            id: POS_EMPTY_ID,
            positionCode: 1,
            hasPlant: false,
            rowVersion: 'rv-1',
            label: '#1 · Empty',
          },
          {
            id: POS_OCCUPIED_ID,
            positionCode: 2,
            hasPlant: true,
            rowVersion: 'rv-2',
            label: '#2 · Occupied',
          },
        ],
      },
    });
    registerPlantsSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [PlantRegister],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(queryParams),
            },
          },
        },
        {
          provide: PlantService,
          useValue: {
            orchardState: signal<PlantOrchardState>('ready'),
            saving,
            zones: signal<LookupCollectionState<ZoneLookupOption>>({
              options: [{ id: ZONE_ID, code: 'ZA', name: 'Zone A', label: 'ZA · Zone A' }],
              loading: false,
              failed: false,
              truncated: false,
              loaded: true,
            }),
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
            ensureZones: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            loadPlantingRows: loadPlantingRowsSpy,
            loadRowPositions: loadRowPositionsSpy,
            registerPlants: registerPlantsSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlantRegister);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('prefills query params, enforces mutual exclusion, and keeps form clean on initial load', async () => {
    await setup({ zoneId: ZONE_ID, rowId: ROW_ID, positionId: POS_EMPTY_ID });

    expect(component.selectedMode()).toBe('SelectedPositions');
    expect(component.form.controls.zoneId.value).toBe(ZONE_ID);
    expect(component.form.controls.rowId.value).toBe(ROW_ID);
    expect(component.form.controls.positionIds.value).toEqual([POS_EMPTY_ID]);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('handles 409 OccupiedPositionsConfirmationRequired dialog, resubmits with token, and renders 201 summary', async () => {
    await setup({ zoneId: ZONE_ID, rowId: ROW_ID });
    component.onModeChange('SelectedPositions');
    component.form.controls.mode.setValue('SelectedPositions');
    component.setPositionSelected(POS_EMPTY_ID, true);
    component.setPositionSelected(POS_OCCUPIED_ID, true);
    component.form.controls.varietyId.setValue(VARIETY_ID);
    component.form.controls.plantingDate.setValue(new Date(2026, 10, 20));

    registerPlantsSpy
      .mockResolvedValueOnce({
        ok: false,
        error: {
          kind: 'occupiedConfirmationRequired',
          messageKey:
            'Some selected positions already have plants. Confirm to register only the remaining empty positions.',
          errorCode: API_ERROR_CODES.Plant_OccupiedPositionsConfirmationRequired,
          fieldErrors: {},
          unmappedErrors: [],
          uncertain: false,
          occupiedConfirmation: {
            occupiedPositionIds: [POS_OCCUPIED_ID],
            occupiedCount: 1,
            remainingEmptyCount: 1,
            confirmationSnapshotToken: 'snap-777',
          },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          registeredCount: 1,
          registeredPlantIds: [PLANT_ID],
          registeredPositionIds: [POS_EMPTY_ID],
          skippedOccupiedCount: 1,
          skippedOccupiedPositionIds: [POS_OCCUPIED_ID],
        },
      });

    await component.submitRegister();
    expect(component.occupiedDialogVisible()).toBe(true);
    expect(registerPlantsSpy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        mode: 'SelectedPositions',
        zoneId: null,
        rowId: null,
        positionIds: [POS_EMPTY_ID, POS_OCCUPIED_ID],
        confirmRemaining: false,
        confirmationSnapshotToken: null,
      }),
      expect.any(Function),
    );

    await component.confirmSkipOccupied();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(registerPlantsSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        confirmRemaining: true,
        confirmationSnapshotToken: 'snap-777',
      }),
      expect.any(Function),
    );
    expect(component.occupiedDialogVisible()).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Successfully registered');

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(`/orchard/plants/${PLANT_ID}`);
    expect(hrefs).toContain(`/orchard/plants/positions/${POS_EMPTY_ID}`);
  });

  it('displays replacement CTA links on 409 Plant.PositionRequiresReplacement and reloads positions on stale snapshot', async () => {
    await setup({ zoneId: ZONE_ID, rowId: ROW_ID, positionId: POS_EMPTY_ID });
    component.form.controls.varietyId.setValue(VARIETY_ID);
    component.form.controls.plantingDate.setValue(new Date(2026, 10, 20));

    registerPlantsSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'positionRequiresReplacement',
        messageKey:
          'Selected position had a previous plant and must go through replacement workflow.',
        errorCode: API_ERROR_CODES.Plant_PositionRequiresReplacement,
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
        requiresReplacementPositionIds: [POS_EMPTY_ID],
      },
    });

    await component.submitRegister();
    fixture.detectChanges();

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(`/orchard/plants/positions/${POS_EMPTY_ID}`);

    registerPlantsSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'staleConfirmationSnapshot',
        messageKey:
          'Position occupancy changed since confirmation. Reload positions and try again.',
        errorCode: API_ERROR_CODES.Plant_StaleConfirmationSnapshot,
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    const initialCalls = loadRowPositionsSpy.mock.calls.length;
    await component.submitRegister();
    expect(loadRowPositionsSpy.mock.calls.length).toBe(initialCalls + 1);
  });

  it('requires effective date and reason for Dead initialStatus and nulls them for Active status', async () => {
    await setup({ zoneId: ZONE_ID, rowId: ROW_ID });
    component.form.controls.varietyId.setValue(VARIETY_ID);
    component.form.controls.plantingDate.setValue(new Date(2026, 10, 10));

    component.onInitialStatusChange('Dead');
    component.form.controls.initialStatus.setValue('Dead');
    await component.submitRegister();
    expect(registerPlantsSpy).not.toHaveBeenCalled();
    expect(component.getFieldErrorKey('statusEffectiveDate')).toBe(
      'Please select a status effective date.',
    );
    expect(component.getFieldErrorKey('statusReason')).toBe('Please enter a status reason.');

    component.form.controls.statusEffectiveDate.setValue(new Date(2026, 10, 5));
    expect(component.getFieldErrorKey('statusEffectiveDate')).toBe(
      'Status effective date cannot be earlier than the planting date.',
    );

    component.onInitialStatusChange('Active');
    component.form.controls.initialStatus.setValue('Active');
    registerPlantsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        registeredCount: 1,
        registeredPlantIds: [PLANT_ID],
        registeredPositionIds: [POS_EMPTY_ID],
        skippedOccupiedCount: 0,
        skippedOccupiedPositionIds: [],
      },
    });
    await component.submitRegister();
    expect(registerPlantsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'AllEmptyInRow',
        zoneId: ZONE_ID,
        rowId: ROW_ID,
        positionIds: null,
        initialStatus: 'Active',
        statusEffectiveDate: null,
        statusReason: null,
      }),
      expect.any(Function),
    );
  });
});
