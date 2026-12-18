import { describe, expect, it } from 'vitest';
import { ZoneAutoLayoutFormDraft } from '../models/zone-auto-layout.model';
import {
  extractZoneExteriorEdges,
  toAutoGenerateZoneLayoutRequest,
  validateZoneAutoLayoutDraft,
} from './zone-auto-layout.util';

const baseDraft: ZoneAutoLayoutFormDraft = {
  directionMode: 'LongestZoneEdge',
  referenceEdgeIndex: 0,
  bearingDegrees: null,
  rowSizingMode: 'BySpacing',
  rowCount: 5,
  rowSpacingMeters: 6,
  positionSizingMode: 'BySpacing',
  positionsPerRow: 10,
  plantSpacingMeters: 5,
  boundaryMarginMeters: 1.5,
  rowNamePrefix: 'Hàng ',
};

describe('zone-auto-layout.util', () => {
  it('extracts exterior edge options with length and compass bearing', () => {
    const edges = extractZoneExteriorEdges([
      [
        [106.68, 10.77],
        [106.681, 10.77],
        [106.681, 10.771],
        [106.68, 10.771],
        [106.68, 10.77],
      ],
    ]);

    expect(edges).toHaveLength(4);
    expect(edges[0]?.index).toBe(0);
    expect(edges[0]?.labelNumber).toBe(1);
    expect(edges[0]?.lengthMeters).toBeGreaterThan(50);
    expect(edges[0]?.bearingDegrees).toBeCloseTo(90, 0);
  });

  it('validates conditional direction, row sizing, position sizing, margin, and prefix bounds', () => {
    expect(validateZoneAutoLayoutDraft(baseDraft, 4)).toEqual([]);

    expect(
      validateZoneAutoLayoutDraft(
        {
          ...baseDraft,
          directionMode: 'ZoneEdgeIndex',
          referenceEdgeIndex: 4,
          rowSizingMode: 'ByCount',
          rowCount: 0,
          positionSizingMode: 'ByCountPerRow',
          positionsPerRow: 501,
          boundaryMarginMeters: 101,
          rowNamePrefix: 'P'.repeat(51),
        },
        4,
      ),
    ).toEqual([
      'Select a valid reference zone edge.',
      'Enter a whole number of rows between 1 and 500.',
      'Enter whole positions per row between 1 and 500.',
      'Enter boundary margin between 0 and 100 meters.',
      'Row name prefix must not exceed 50 characters.',
    ]);

    expect(
      validateZoneAutoLayoutDraft(
        {
          ...baseDraft,
          directionMode: 'CustomBearing',
          bearingDegrees: 360,
        },
        4,
      ),
    ).toContain('Enter a bearing angle from 0 to under 360 degrees.');
  });

  it('normalizes conditional fields cleanly in AutoGenerateZoneLayoutRequest', () => {
    const req = toAutoGenerateZoneLayoutRequest(baseDraft, 'ZONE_RV_1');
    expect(req).toEqual({
      directionMode: 'LongestZoneEdge',
      referenceEdgeIndex: null,
      bearingDegrees: null,
      rowSizingMode: 'BySpacing',
      rowCount: null,
      rowSpacingMeters: 6,
      positionSizingMode: 'BySpacing',
      positionsPerRow: null,
      plantSpacingMeters: 5,
      boundaryMarginMeters: 1.5,
      rowNamePrefix: 'Hàng',
      zoneRowVersion: 'ZONE_RV_1',
    });

    const reqFallbackPrefix = toAutoGenerateZoneLayoutRequest(
      { ...baseDraft, rowNamePrefix: '   ', directionMode: 'CustomBearing', bearingDegrees: 45 },
      null,
    );
    expect(reqFallbackPrefix.rowNamePrefix).toBe('Hàng ');
    expect(reqFallbackPrefix.bearingDegrees).toBe(45);
  });
});
