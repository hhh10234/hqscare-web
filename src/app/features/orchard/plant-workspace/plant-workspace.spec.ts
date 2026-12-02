import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '@core/auth/auth.service';
import { PlantingRowLookupOption } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { PlantOrchardState } from '../models/plant.model';
import { LookupCollectionState } from '../models/variety-lifecycle.model';
import { OrchardContextService } from '../services/orchard-context.service';
import { OrchardMapDeepLinkService } from '../services/orchard-map-deep-link.service';
import { PlantService } from '../services/plant.service';
import { PlantWorkspace } from './plant-workspace';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const PLANT_ID = '44444444-4444-4444-8444-444444444444';
const POS_OCCUPIED_ID = '55555555-5555-4555-8555-555555555551';

describe('PlantWorkspace', () => {
  let fixture: ComponentFixture<PlantWorkspace>;
  let component: PlantWorkspace;
  let orchardState: ReturnType<typeof signal<PlantOrchardState>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let zonesState: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let rowsState: ReturnType<typeof signal<LookupCollectionState<PlantingRowLookupOption>>>;
  let searchPlantsSpy: ReturnType<typeof vi.fn>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    orchardState = signal<PlantOrchardState>('ready');
    orchardId = signal<string | null>(ORCHARD_ID);
    searchPlantsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        truncated: true,
        items: [
          {
            id: PLANT_ID,
            zoneId: ZONE_ID,
            rowId: ROW_ID,
            positionId: POS_OCCUPIED_ID,
            positionCode: 12,
            varietyId: '66666666-6666-4666-8666-666666666666',
            varietyCode: 'RI6',
            varietyName: 'Ri6 Durian',
            rowCode: 'R1',
            zoneCode: 'ZA',
            lifecycleStatus: 'Active',
            plantingDate: '2026-11-26',
            statusEffectiveDate: '2026-11-26',
            location: { type: 'Point', coordinates: [106, 10] },
          },
        ],
      },
    });
    const rows: PlantingRowLookupOption[] = [
      { id: ROW_ID, zoneId: ZONE_ID, code: 'R1', name: 'Row 1', label: 'R1 · Row 1' },
    ];
    loadPlantingRowsSpy = vi.fn().mockResolvedValue({ ok: true, value: rows });

    zonesState = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, code: 'ZA', name: 'Zone A', label: 'ZA · Zone A' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    rowsState = signal<LookupCollectionState<PlantingRowLookupOption>>({
      options: rows,
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    await TestBed.configureTestingModule({
      imports: [PlantWorkspace],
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
            orchardId: orchardId.asReadonly(),
          },
        },
        {
          provide: PlantService,
          useValue: {
            orchardState,
            orchardId,
            orchardName: signal('Orchard Alpha'),
            zones: zonesState,
            rows: rowsState,
            init: vi.fn().mockResolvedValue(ORCHARD_ID),
            retryContext: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            searchPlants: searchPlantsSpy,
            loadPlantingRows: loadPlantingRowsSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlantWorkspace);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('loads plant search results, omits Inspect row positions section, and stages deep-link navigation to /orchard/map?mode=positions', async () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const deepLink = TestBed.inject(OrchardMapDeepLinkService);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('#12');
    expect(text).toContain('ZA / R1');
    expect(text).toContain('Ri6 Durian');
    expect(text).toContain('26/11/2026');
    expect(text).toContain('Search results reached the maximum display limit');
    expect(text).not.toContain('Inspect row positions');

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(`/orchard/plants/${PLANT_ID}`);

    const registerBtn =
      root instanceof HTMLElement
        ? root.querySelector('[data-testid="plant-workspace-register-btn"]')
        : null;
    expect(registerBtn).toBeTruthy();
    await component.onOpenRegisterOnMap();
    expect(deepLink.consumeIntent()).toEqual({
      subView: 'register',
      zoneId: null,
      rowId: null,
      positionId: null,
      sessionEpoch: 1,
      orchardId: ORCHARD_ID,
    });
    expect(navSpy).toHaveBeenCalledWith(['/orchard/map'], {
      queryParams: { mode: 'positions' },
    });

    await component.onOpenPositionHistoryOnMap(POS_OCCUPIED_ID, ZONE_ID, ROW_ID);
    expect(deepLink.consumeIntent()).toEqual({
      subView: 'history',
      zoneId: ZONE_ID,
      rowId: ROW_ID,
      positionId: POS_OCCUPIED_ID,
      sessionEpoch: 1,
      orchardId: ORCHARD_ID,
    });
  });

  it('uses aria-labelledby spans for p-select filters and id/name attributes on p-multiselect without label[for] mismatches', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root: unknown = fixture.nativeElement;
    expect(root instanceof HTMLElement).toBe(true);
    if (!(root instanceof HTMLElement)) {
      return;
    }

    expect(root.querySelector('label[for="plant-search-zone"]')).toBeNull();
    expect(root.querySelector('label[for="plant-search-row"]')).toBeNull();
    expect(root.querySelector('#plant-search-zone-label')).toBeTruthy();
    expect(root.querySelector('#plant-search-row-label')).toBeTruthy();

    const zoneCombobox = root.querySelector('#plant-search-zone[role="combobox"]');
    const rowCombobox = root.querySelector('#plant-search-row[role="combobox"]');
    expect(zoneCombobox?.getAttribute('aria-labelledby')).toBe('plant-search-zone-label');
    expect(rowCombobox?.getAttribute('aria-labelledby')).toBe('plant-search-row-label');

    const statusInput = root.querySelector('input#plant-search-statuses');
    expect(statusInput).toBeTruthy();
    expect(statusInput?.getAttribute('name')).toBe('lifecycleStatuses');
    expect(statusInput?.getAttribute('aria-labelledby')).toBe('plant-search-statuses-label');
    expect(root.querySelector('#plant-search-statuses-label')).toBeTruthy();
  });

  it('falls back to loaded zone and row names in search table when zoneCode and rowCode are empty', async () => {
    const emptyCodeZoneId = '22222222-2222-4222-8222-222222222299';
    const emptyCodeRowId = '33333333-3333-4333-8333-333333333399';
    zonesState.update((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: emptyCodeZoneId,
          code: '',
          name: 'Trồng cam',
          label: 'Trồng cam',
        },
      ],
    }));
    rowsState.update((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: emptyCodeRowId,
          zoneId: emptyCodeZoneId,
          code: '',
          name: 'Cam lọa 1',
          label: 'Cam lọa 1',
        },
      ],
    }));
    searchPlantsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        truncated: false,
        items: [
          {
            id: PLANT_ID,
            zoneId: emptyCodeZoneId,
            rowId: emptyCodeRowId,
            positionId: POS_OCCUPIED_ID,
            positionCode: 4,
            varietyId: '66666666-6666-4666-8666-666666666666',
            varietyCode: 'CAM',
            varietyName: 'Cam Sành',
            rowCode: '',
            zoneCode: '',
            lifecycleStatus: 'Active',
            plantingDate: '2026-11-26',
            statusEffectiveDate: '2026-11-26',
            location: { type: 'Point', coordinates: [106, 10] },
          },
        ],
      },
    });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('#4');
    expect(text).toContain('Trồng cam / Cam lọa 1');
    expect(text).not.toContain(' / \n');
  });
});
