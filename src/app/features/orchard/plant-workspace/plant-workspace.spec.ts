import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PlantingRowLookupOption } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { PlantOrchardState } from '../models/plant.model';
import { LookupCollectionState } from '../models/variety-lifecycle.model';
import { PlantService } from '../services/plant.service';
import { PlantWorkspace } from './plant-workspace';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const PLANT_ID = '44444444-4444-4444-8444-444444444444';
const POS_OCCUPIED_ID = '55555555-5555-4555-8555-555555555551';
const POS_EMPTY_ID = '55555555-5555-4555-8555-555555555552';

describe('PlantWorkspace', () => {
  let fixture: ComponentFixture<PlantWorkspace>;
  let component: PlantWorkspace;
  let orchardState: ReturnType<typeof signal<PlantOrchardState>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let searchPlantsSpy: ReturnType<typeof vi.fn>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn>;
  let loadRowPositionsSpy: ReturnType<typeof vi.fn>;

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

    const zonesState = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, code: 'ZA', name: 'Zone A', label: 'ZA · Zone A' }],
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
        {
          provide: PlantService,
          useValue: {
            orchardState,
            orchardId,
            orchardName: signal('Orchard Alpha'),
            zones: zonesState,
            rows: signal<LookupCollectionState<PlantingRowLookupOption>>({
              options: rows,
              loading: false,
              failed: false,
              truncated: false,
              loaded: true,
            }),
            init: vi.fn().mockResolvedValue(ORCHARD_ID),
            retryContext: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureZones: vi.fn().mockResolvedValue(undefined),
            reloadZones: vi.fn().mockResolvedValue(undefined),
            searchPlants: searchPlantsSpy,
            loadPlantingRows: loadPlantingRowsSpy,
            loadRowPositions: loadRowPositionsSpy,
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

  it('loads plant search results, renders truncatedTypes warning, and links to detail and position history', async () => {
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

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(`/orchard/plants/${PLANT_ID}`);
    expect(hrefs).toContain(`/orchard/plants/positions/${POS_OCCUPIED_ID}`);
  });

  it('inspects physical row positions with links to history and registration, and renders map CTA when empty', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    await component.onInspectorZoneChange(ZONE_ID);
    component.inspectorForm.controls.zoneId.setValue(ZONE_ID);
    component.inspectorForm.controls.rowId.setValue(ROW_ID);
    await component.onInspectorRowChange(ROW_ID);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('#1');
    expect(text).toContain('#2');

    const root: unknown = fixture.nativeElement;
    const hrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(hrefs).toContain(
      `/orchard/plants/register?zoneId=${ZONE_ID}&rowId=${ROW_ID}&positionId=${POS_EMPTY_ID}`,
    );
    expect(hrefs).toContain(`/orchard/plants/positions/${POS_EMPTY_ID}`);

    loadRowPositionsSpy.mockResolvedValueOnce({
      ok: true,
      value: { rowCount: 0, options: [] },
    });
    await component.onInspectorRowChange(ROW_ID);
    fixture.detectChanges();
    await fixture.whenStable();

    const emptyText = fixture.nativeElement.textContent ?? '';
    expect(emptyText).toContain('No physical planting positions configured for this row yet');
    const emptyHrefs =
      root instanceof HTMLElement
        ? Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'))
        : [];
    expect(emptyHrefs).toContain('/orchard/map?mode=rows');
  });
});
