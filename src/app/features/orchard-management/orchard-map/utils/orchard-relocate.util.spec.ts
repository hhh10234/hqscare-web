import { PolygonCoordinates } from '../models/orchard-geo.model';
import {
  calculateApproximateShiftMeters,
  computePolygonCenterLonLat,
  isValidRelocateTargetCenter,
  translatePolygonToTargetCenter,
} from './orchard-relocate.util';

describe('orchard-relocate.util', () => {
  const samplePoly: PolygonCoordinates = [
    [
      [106.1, 10.1],
      [106.2, 10.1],
      [106.2, 10.2],
      [106.1, 10.2],
      [106.1, 10.1],
    ],
  ];

  it('computes envelope center of polygon exterior ring', () => {
    const center = computePolygonCenterLonLat(samplePoly);
    expect(center).not.toBeNull();
    expect(center?.[0]).toBeCloseTo(106.15, 6);
    expect(center?.[1]).toBeCloseTo(10.15, 6);
    expect(computePolygonCenterLonLat([])).toBeNull();
  });

  it('translates polygon rigidly toward target center and closes each ring bit-exactly', () => {
    const fromCenter = computePolygonCenterLonLat(samplePoly);
    expect(fromCenter).not.toBeNull();
    if (!fromCenter) return;
    const target: [number, number] = [106.5, 10.4];
    const shifted = translatePolygonToTargetCenter(samplePoly, fromCenter, target);
    expect(shifted).toHaveLength(1);
    const shiftedCenter = computePolygonCenterLonLat(shifted);
    expect(shiftedCenter?.[0]).toBeCloseTo(106.5, 6);
    expect(shiftedCenter?.[1]).toBeCloseTo(10.4, 6);
    const ring = shifted[0];
    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  it('validates target center coordinates and calculates Haversine distance', () => {
    expect(isValidRelocateTargetCenter(106.5, 10.4)).toBe(true);
    expect(isValidRelocateTargetCenter(181, 10.4)).toBe(false);
    expect(isValidRelocateTargetCenter(106.5, -91)).toBe(false);
    expect(isValidRelocateTargetCenter(null, 10.4)).toBe(false);

    const meters = calculateApproximateShiftMeters([106.15, 10.15], [106.15, 10.16]);
    expect(meters).toBeGreaterThan(1000);
    expect(meters).toBeLessThan(1200);
  });
});
