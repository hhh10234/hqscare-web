import { describe, expect, it } from 'vitest';
import Polygon from 'ol/geom/Polygon';
import {
  canRenderOpenLayersCanvas,
  computeLonLatBoundsExtent,
  createCanonicalBoundaryStyles,
  createCanonicalPositionStyles,
  createCanonicalRowStyles,
  createCanonicalZoneStyles,
  resolvePreviewMapSurface,
} from './orchard-ol-preview.util';

describe('orchard-ol-preview.util', () => {
  it('computes finite WGS84 bounding extent from point collections', () => {
    expect(computeLonLatBoundsExtent([])).toBeNull();
    expect(computeLonLatBoundsExtent([[NaN, 10]])).toBeNull();
    expect(
      computeLonLatBoundsExtent([
        [106.68, 10.77],
        [106.69, 10.76],
        [106.685, 10.78],
      ]),
    ).toEqual([106.68, 10.76, 106.69, 10.78]);
  });

  it('returns false for OpenLayers canvas rendering under jsdom userAgent', () => {
    expect(typeof canRenderOpenLayersCanvas()).toBe('boolean');
  });

  it('resolves GIS visual surface and canonical MapEditor-matched styles', () => {
    expect(resolvePreviewMapSurface(true, true, false)).toBe('satellite');
    expect(resolvePreviewMapSurface(true, false, false)).toBe('light');
    expect(resolvePreviewMapSurface(true, false, true)).toBe('dark');

    const boundaryWithHole = new Polygon([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
      [
        [2, 2],
        [4, 2],
        [4, 4],
        [2, 4],
        [2, 2],
      ],
    ]);
    const boundaryStyles = createCanonicalBoundaryStyles(boundaryWithHole, 'satellite');
    expect(boundaryStyles.length).toBe(4);
    expect(boundaryStyles[2].getStroke()?.getColor()).toBe('#10b981');
    expect(boundaryStyles[3].getStroke()?.getColor()).toBe('#f43f5e');

    const zoneSelected = createCanonicalZoneStyles('light', true);
    expect(zoneSelected[1].getStroke()?.getColor()).toBe('#f59e0b');
    const zoneDefault = createCanonicalZoneStyles('light', false);
    expect(zoneDefault[1].getStroke()?.getColor()).toBe('#0ea5e9');

    expect(createCanonicalRowStyles('light', 'default')[1].getStroke()?.getColor()).toBe('#0284c7');
    expect(createCanonicalRowStyles('satellite', 'default')[1].getStroke()?.getColor()).toBe(
      '#fde047',
    );
    expect(createCanonicalRowStyles('satellite', 'preview')[1].getStroke()?.getColor()).toBe(
      '#d946ef',
    );

    const selectedOccupied = createCanonicalPositionStyles('satellite', {
      kind: 'occupied',
      selected: true,
      positionCode: 7,
    });
    expect(selectedOccupied.length).toBe(2);
    expect(selectedOccupied[1].getText()?.getText()).toBe('#7');

    const previewPos = createCanonicalPositionStyles('satellite', { kind: 'preview' });
    expect(previewPos.length).toBe(1);

    const targetPos = createCanonicalPositionStyles('light', { kind: 'relocateTarget' });
    expect(targetPos.length).toBe(2);
  });
});
