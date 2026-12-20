import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import {
  ZONE_MAP_SNAPSHOT_LOADER,
  ZoneMapPolygonGeometry,
  ZoneMapSnapshot,
} from './models/zone-map-picker.model';
import {
  buildZoneMapPickerItems,
  computeCombinedWebMercatorExtent,
  toWebMercatorPolygonRings,
} from './utils/zone-map-picker.util';
import { ZoneMapPicker } from './zone-map-picker';

const ZONE_1_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_2_ID = '22222222-2222-4222-8222-222222222222';

const BOUNDARY_POLYGON: ZoneMapPolygonGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.6, 10.6],
      [106.61, 10.6],
      [106.61, 10.61],
      [106.6, 10.61],
      [106.6, 10.6],
    ],
  ],
};

const ZONE_1_POLYGON: ZoneMapPolygonGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.601, 10.601],
      [106.604, 10.601],
      [106.604, 10.604],
      [106.601, 10.604],
      [106.601, 10.601],
    ],
  ],
};

function buildSnapshot(): ZoneMapSnapshot {
  return {
    orchardName: 'Huy Hoang Orchard',
    boundary: BOUNDARY_POLYGON,
    zones: [
      {
        id: ZONE_1_ID,
        zoneName: 'Zone Alpha',
        polygon: ZONE_1_POLYGON,
        careAttentionCount: 1,
        unresolvedFindingCount: 0,
      },
    ],
  };
}

describe('zone-map-picker.util', () => {
  it('projects WGS84 polygons into closed EPSG:3857 rings and rejects invalid geometry', () => {
    const projected = toWebMercatorPolygonRings(ZONE_1_POLYGON);
    expect(projected).not.toBeNull();
    expect(projected?.[0].length).toBe(5);
    expect(projected?.[0][0]).toEqual(projected?.[0][4]);

    expect(
      toWebMercatorPolygonRings({
        type: 'Polygon',
        coordinates: [
          [
            [106.6, 10.6],
            [106.61, 10.6],
          ],
        ],
      }),
    ).toBeNull();
    expect(toWebMercatorPolygonRings(null)).toBeNull();
  });

  it('merges options with ZoneMapSnapshot zones and computes combined extent', () => {
    const items = buildZoneMapPickerItems(
      [
        { id: ZONE_1_ID, name: 'Zone Alpha', label: 'Zone Alpha' },
        { id: ZONE_2_ID, name: 'Zone Beta (No Poly)' },
      ],
      buildSnapshot().zones,
    );

    expect(items).toHaveLength(2);
    expect(items[0].hasValidPolygon).toBe(true);
    expect(items[0].careAttentionCount).toBe(1);
    expect(items[1].label).toBe('Zone Beta (No Poly)');
    expect(items[1].hasValidPolygon).toBe(false);

    const boundaryRings = toWebMercatorPolygonRings(BOUNDARY_POLYGON);
    const extent = computeCombinedWebMercatorExtent(boundaryRings, items);
    expect(extent).not.toBeNull();
    if (extent) {
      expect(extent[2]).toBeGreaterThan(extent[0]);
      expect(extent[3]).toBeGreaterThan(extent[1]);
    }
  });
});

describe('ZoneMapPicker component', () => {
  afterEach(() => {
    document.querySelectorAll('.p-tooltip, .p-dialog').forEach((el) => el.remove());
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('opens dialog, emits selected zone ID, emits null on clear, and supports retry & workspace link', async () => {
    const loadSnapshotSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, errorKey: 'Could not load orchard map zones.' })
      .mockResolvedValue({ ok: true, value: buildSnapshot() });

    await TestBed.configureTestingModule({
      imports: [ZoneMapPicker],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ZONE_MAP_SNAPSHOT_LOADER,
          useValue: {
            loadSnapshot: loadSnapshotSpy,
          },
        },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(ZoneMapPicker);
    fixture.componentRef.setInput('orchardMapRoute', '/orchard-management/orchard-map');
    fixture.componentRef.setInput('options', [
      { id: ZONE_1_ID, name: 'Zone Alpha', label: 'Zone Alpha' },
      { id: ZONE_2_ID, name: 'Zone Beta' },
    ]);
    fixture.componentRef.setInput('allowClear', true);
    fixture.componentRef.setInput('triggerTestId', 'shared-zone-map-trigger');

    const emitted: (string | null)[] = [];
    fixture.componentInstance.zoneSelected.subscribe((val) => emitted.push(val));

    fixture.detectChanges();
    const triggerBtn = fixture.nativeElement.querySelector(
      '[data-testid="shared-zone-map-trigger"]',
    );
    expect(triggerBtn instanceof HTMLButtonElement).toBe(true);
    if (triggerBtn instanceof HTMLButtonElement) {
      triggerBtn.click();
    }

    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.errorKey()).toBe('Could not load orchard map zones.');

    fixture.componentInstance.reloadMap();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(loadSnapshotSpy).toHaveBeenLastCalledWith(true);
    expect(fixture.componentInstance.errorKey()).toBeNull();

    expect(document.body.querySelectorAll('[data-testid^="zone-map-chip-"]').length).toBe(0);
    fixture.componentInstance.selectZone(ZONE_1_ID);
    fixture.detectChanges();

    expect(emitted).toEqual([ZONE_1_ID]);
    expect(fixture.componentInstance.dialogVisible()).toBe(false);

    if (triggerBtn instanceof HTMLButtonElement) {
      triggerBtn.click();
    }
    await fixture.whenStable();
    fixture.detectChanges();

    const clearBtn = document.body.querySelector('[data-testid="zone-map-clear-btn"]');
    expect(clearBtn instanceof HTMLButtonElement).toBe(true);
    if (clearBtn instanceof HTMLButtonElement) {
      clearBtn.click();
    }
    fixture.detectChanges();

    expect(emitted).toEqual([ZONE_1_ID, null]);
    fixture.componentInstance.openOrchardMapWorkspace();
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'zones' },
    });
    fixture.destroy();
  });

  it('omits permanent canvas text labels and shows/clears PrimeNG pTooltip when hovering zone polygons', async () => {
    await TestBed.configureTestingModule({
      imports: [ZoneMapPicker],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ZONE_MAP_SNAPSHOT_LOADER,
          useValue: {
            loadSnapshot: vi.fn().mockResolvedValue({ ok: true, value: buildSnapshot() }),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ZoneMapPicker);
    fixture.componentRef.setInput('orchardMapRoute', '/orchard-management/orchard-map');
    fixture.componentRef.setInput('options', [
      { id: ZONE_1_ID, name: 'Zone Alpha', label: 'Zone Alpha' },
    ]);
    fixture.componentRef.setInput('triggerTestId', 'hover-tooltip-trigger');
    fixture.detectChanges();

    const rings = toWebMercatorPolygonRings(ZONE_1_POLYGON);
    expect(rings).not.toBeNull();
    if (rings) {
      const feature = new Feature({
        geometry: new Polygon(rings),
        id: ZONE_1_ID,
        label: 'Zone Alpha',
      });
      feature.setId(ZONE_1_ID);
      const vectorStyle = fixture.componentInstance.createZoneFeatureStyle(feature);
      expect(Array.isArray(vectorStyle)).toBe(false);
      if (!Array.isArray(vectorStyle)) {
        expect(vectorStyle.getText()).toBeFalsy();
      }

      fixture.componentInstance.isSatelliteActive.set(true);
      const satStyles = fixture.componentInstance.createZoneFeatureStyle(feature);
      expect(Array.isArray(satStyles)).toBe(true);
      if (Array.isArray(satStyles)) {
        expect(satStyles).toHaveLength(2);
        for (const s of satStyles) {
          expect(s.getText()).toBeFalsy();
        }
      }
      fixture.componentInstance.isSatelliteActive.set(false);
    }

    fixture.componentInstance.openDialog();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.componentInstance.onDialogShown();
    fixture.detectChanges();

    fixture.componentInstance.applyCanvasZoneHover(ZONE_1_ID, [120, 140]);
    fixture.detectChanges();

    const anchorEl = document.body.querySelector('[data-testid="zone-map-hover-tooltip-anchor"]');
    expect(anchorEl instanceof HTMLElement).toBe(true);
    if (anchorEl instanceof HTMLElement) {
      expect(anchorEl.style.left).toBe('120px');
      expect(anchorEl.style.top).toBe('140px');
    }
    const tooltipText = document.body.querySelector('.p-tooltip .p-tooltip-text');
    expect(tooltipText?.textContent?.trim()).toBe('Zone Alpha');

    fixture.componentInstance.onMapPointerLeave();
    fixture.detectChanges();
    expect(fixture.componentInstance.hoveredZoneId()).toBeNull();
    expect(fixture.componentInstance.hoveredZoneTooltipText()).toBe('');
    expect(document.body.querySelector('.p-tooltip')).toBeNull();

    fixture.destroy();
  });
});
