import { describe, expect, it } from 'vitest';
import {
  extractGeoJsonLineCoordinates,
  extractGeoJsonPointCoordinate,
  extractGeoJsonPolygonRings,
  isSystemLayoutVersion,
  resolveLayoutVersionSourceLabelKey,
  resolveVersionedPositionMarkerTheme,
  validateLayoutVersionForm,
} from './orchard-layout-version.util';

describe('orchard-layout-version.util', () => {
  it('validates layout version form fields with length bounds', () => {
    expect(validateLayoutVersionForm('   ', '')).toEqual({
      isValid: false,
      versionNameError: 'Version name is required.',
      notesError: null,
    });

    expect(validateLayoutVersionForm('A'.repeat(151), 'ok')).toEqual({
      isValid: false,
      versionNameError: 'Version name must not exceed 150 characters.',
      notesError: null,
    });

    expect(validateLayoutVersionForm('Mùa mưa 2026', 'N'.repeat(1001))).toEqual({
      isValid: false,
      versionNameError: null,
      notesError: 'Notes must not exceed 1,000 characters.',
    });

    expect(validateLayoutVersionForm('  Trước mùa 2026  ', '  Ghi chú  ')).toEqual({
      isValid: true,
      versionNameError: null,
      notesError: null,
    });
  });

  it('extracts valid GeoJSON polygons, lines, and points safely', () => {
    expect(extractGeoJsonPolygonRings(null)).toEqual([]);
    expect(
      extractGeoJsonPolygonRings({
        type: 'Polygon',
        coordinates: [
          [
            [106.68, 10.77],
            [106.69, 10.77],
            [106.69, 10.78],
            [106.68, 10.77],
          ],
        ],
      }),
    ).toEqual([
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.77],
      ],
    ]);

    expect(
      extractGeoJsonLineCoordinates({
        type: 'LineString',
        coordinates: [
          [106.68, 10.77],
          [106.69, 10.78],
        ],
      }),
    ).toEqual([
      [106.68, 10.77],
      [106.69, 10.78],
    ]);

    expect(extractGeoJsonPointCoordinate({ longitude: 106.681, latitude: 10.771 })).toEqual([
      106.681, 10.771,
    ]);
    expect(
      extractGeoJsonPointCoordinate({ type: 'Point', coordinates: [106.682, 10.772] }),
    ).toEqual([106.682, 10.772]);
    expect(extractGeoJsonPointCoordinate({ longitude: 200, latitude: 10.77 })).toBeNull();
  });

  it('resolves position marker theme for empty and captured plant lifecycle statuses', () => {
    expect(resolveVersionedPositionMarkerTheme(null).statusLabelKey).toBe('Empty position');
    expect(resolveVersionedPositionMarkerTheme(null, 2).statusLabelKey).toBe('Empty (has history)');
    expect(isSystemLayoutVersion('Manual')).toBe(false);
    expect(isSystemLayoutVersion('AutoBeforeRelocate')).toBe(true);
    expect(resolveLayoutVersionSourceLabelKey('CropSeasonClosed')).toBe('Crop season closed');
    expect(
      resolveVersionedPositionMarkerTheme({
        plantId: 'p1',
        varietyId: 'v1',
        varietyName: 'Ri6',
        lifecycleStatus: 'Active',
        plantingDate: '2024-01-01',
        statusEffectiveDate: '2024-01-01',
        statusReason: null,
        notes: null,
      }).tagSeverity,
    ).toBe('success');
    expect(
      resolveVersionedPositionMarkerTheme({
        plantId: 'p2',
        varietyId: 'v1',
        varietyName: 'Ri6',
        lifecycleStatus: 'Removed',
        plantingDate: '2024-01-01',
        statusEffectiveDate: '2025-05-01',
        statusReason: 'Disease',
        notes: null,
      }).tagSeverity,
    ).toBe('warn');
    expect(
      resolveVersionedPositionMarkerTheme({
        plantId: 'p3',
        varietyId: 'v1',
        varietyName: 'Ri6',
        lifecycleStatus: 'Dead',
        plantingDate: '2024-01-01',
        statusEffectiveDate: '2025-06-01',
        statusReason: null,
        notes: null,
      }).tagSeverity,
    ).toBe('danger');
  });
});
