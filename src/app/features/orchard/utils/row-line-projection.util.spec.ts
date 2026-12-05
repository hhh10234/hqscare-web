import { describe, expect, it } from 'vitest';
import { LineStringCoordinates } from '../models/orchard-geo.model';
import {
  interpolateLonLatAlongRowLine,
  projectLonLatOntoRowLine,
} from './row-line-projection.util';

describe('row-line-projection.util', () => {
  const sampleRow: LineStringCoordinates = [
    [106.0, 10.0],
    [106.0002, 10.0],
    [106.0002, 10.0002],
  ];

  it('projects points onto multi-segment row polylines with accurate distance and offset', () => {
    const midFirst = projectLonLatOntoRowLine(sampleRow, [106.0001, 10.00002]);
    expect(midFirst).not.toBeNull();
    if (!midFirst) {
      return;
    }
    expect(midFirst.snappedLonLat[0]).toBeCloseTo(106.0001, 6);
    expect(midFirst.snappedLonLat[1]).toBeCloseTo(10.0, 6);
    expect(midFirst.distanceAlongMeters).toBeGreaterThan(10);
    expect(midFirst.distanceAlongMeters).toBeLessThan(midFirst.totalLengthMeters / 2 + 1);
    expect(midFirst.offsetMeters).toBeGreaterThan(2.0);
    expect(midFirst.offsetMeters).toBeLessThan(2.5);

    const midSecond = projectLonLatOntoRowLine(sampleRow, [106.0002, 10.0001]);
    expect(midSecond).not.toBeNull();
    if (!midSecond) {
      return;
    }
    expect(midSecond.snappedLonLat).toEqual([106.0002, 10.0001]);
    expect(midSecond.offsetMeters).toBeLessThan(0.01);
    expect(midSecond.distanceAlongMeters).toBeGreaterThan(midSecond.totalLengthMeters * 0.7);
  });

  it('clamps out-of-range projections cleanly to start and end vertices', () => {
    const beforeStart = projectLonLatOntoRowLine(sampleRow, [105.9999, 10.0]);
    expect(beforeStart?.snappedLonLat).toEqual([106.0, 10.0]);
    expect(beforeStart?.distanceAlongMeters).toBe(0);

    const beyondEnd = projectLonLatOntoRowLine(sampleRow, [106.0002, 10.0005]);
    expect(beyondEnd?.snappedLonLat).toEqual([106.0002, 10.0002]);
    expect(beyondEnd?.distanceAlongMeters).toBeCloseTo(beyondEnd?.totalLengthMeters ?? 0, 6);
  });

  it('interpolates round-trip positions smoothly across segments and clamps bounds', () => {
    const full = projectLonLatOntoRowLine(sampleRow, [106.0002, 10.0002]);
    expect(full).not.toBeNull();
    if (!full) {
      return;
    }

    const startPt = interpolateLonLatAlongRowLine(sampleRow, -10);
    expect(startPt).toEqual([106.0, 10.0]);

    const endPt = interpolateLonLatAlongRowLine(sampleRow, full.totalLengthMeters + 50);
    expect(endPt).toEqual([106.0002, 10.0002]);

    const targetDist = full.totalLengthMeters * 0.75;
    const interpolated = interpolateLonLatAlongRowLine(sampleRow, targetDist);
    expect(interpolated).not.toBeNull();
    if (!interpolated) {
      return;
    }
    const roundTrip = projectLonLatOntoRowLine(sampleRow, interpolated);
    expect(roundTrip?.offsetMeters ?? 999).toBeLessThan(0.02);
    expect(roundTrip?.distanceAlongMeters ?? 0).toBeCloseTo(targetDist, 1);
  });

  it('returns null on invalid polylines or non-finite inputs', () => {
    expect(projectLonLatOntoRowLine([[106.0, 10.0]], [106.0, 10.0])).toBeNull();
    expect(projectLonLatOntoRowLine(sampleRow, [Number.NaN, 10.0])).toBeNull();
    expect(projectLonLatOntoRowLine(sampleRow, [200, 10.0])).toBeNull();
    expect(interpolateLonLatAlongRowLine([[106.0, 10.0]], 5)).toBeNull();
    expect(interpolateLonLatAlongRowLine(sampleRow, Number.NaN)).toBeNull();
  });
});
