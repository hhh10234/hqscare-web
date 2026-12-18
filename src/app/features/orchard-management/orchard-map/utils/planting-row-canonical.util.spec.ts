import { CanonicalVertex, LineStringCoordinates, Position2D } from '../models/orchard-geo.model';
import { PlantingRowCanonicalUtil, ProjectedVertex } from './planting-row-canonical.util';

describe('PlantingRowCanonicalUtil', () => {
  const originalWgs84: LineStringCoordinates = [
    [106.68123456789, 10.77123456789],
    [106.68555555555, 10.77555555555],
    [106.69123456789, 10.78123456789],
  ];

  // Mock projection: Mercator-like scalar multiplication
  const mockProject = ([lon, lat]: Position2D): Position2D => [lon * 111319.49, lat * 110574.61];
  const mockUnproject = ([x, y]: Position2D): Position2D => [x / 111319.49, y / 110574.61];

  describe('createCanonicalVertices & toLineStringCoordinates', () => {
    it('should create canonical vertices with stable token IDs', () => {
      const vertices = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      expect(vertices).toHaveLength(3);
      expect(vertices[0]).toEqual({
        id: 'v-0',
        lon: 106.68123456789,
        lat: 10.77123456789,
      });
      expect(vertices[1].id).toBe('v-1');
      expect(vertices[2].id).toBe('v-2');
    });

    it('should convert canonical vertices back to LineStringCoordinates bit-exact', () => {
      const vertices = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const coords = PlantingRowCanonicalUtil.toLineStringCoordinates(vertices);
      expect(coords).toEqual(originalWgs84);
      expect(coords[0][0]).toBe(originalWgs84[0][0]);
      expect(coords[0][1]).toBe(originalWgs84[0][1]);
    });

    it('should return empty array for non-array inputs', () => {
      expect(PlantingRowCanonicalUtil.createCanonicalVertices(null)).toEqual([]);
    });
  });

  describe('projectVertices', () => {
    it('should project vertices using the provided project callback', () => {
      const vertices = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const projected = PlantingRowCanonicalUtil.projectVertices(vertices, mockProject);
      expect(projected).toHaveLength(3);
      expect(projected[0].id).toBe('v-0');
      expect(projected[0].x).toBeCloseTo(106.68123456789 * 111319.49);
    });
  });

  describe('updateMovedVertices', () => {
    let canonical: CanonicalVertex[];
    let projectedBaseline: ProjectedVertex[];

    beforeEach(() => {
      canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      projectedBaseline = PlantingRowCanonicalUtil.projectVertices(canonical, mockProject);
    });

    it('should detect single moved vertex and preserve untouched vertices bit-exact', () => {
      // Move only vertex index 1 by 10 meters in projected space
      const newProjected: Position2D[] = [
        [projectedBaseline[0].x, projectedBaseline[0].y],
        [projectedBaseline[1].x + 10, projectedBaseline[1].y + 10],
        [projectedBaseline[2].x, projectedBaseline[2].y],
      ];

      const res = PlantingRowCanonicalUtil.updateMovedVertices(
        canonical,
        projectedBaseline,
        newProjected,
        mockUnproject,
      );

      expect(res).not.toBeNull();
      if (!res) return;

      expect(res.touchedIds).toEqual(['v-1']);
      expect(res.updatedCanonical).toHaveLength(3);

      // Untouched vertices index 0 and 2 MUST maintain bit-exact equality
      expect(res.updatedCanonical[0].lon).toBe(originalWgs84[0][0]);
      expect(res.updatedCanonical[0].lat).toBe(originalWgs84[0][1]);
      expect(res.updatedCanonical[2].lon).toBe(originalWgs84[2][0]);
      expect(res.updatedCanonical[2].lat).toBe(originalWgs84[2][1]);

      // Moved vertex index 1 has new values
      expect(res.updatedCanonical[1].id).toBe('v-1');
      expect(res.updatedCanonical[1].lon).not.toBe(originalWgs84[1][0]);
    });

    it('should detect multiple moved vertices simultaneously and preserve untouched vertices bit-exact', () => {
      // Move vertex index 0 and index 2, leave index 1 untouched
      const newProjected: Position2D[] = [
        [projectedBaseline[0].x + 5, projectedBaseline[0].y],
        [projectedBaseline[1].x, projectedBaseline[1].y],
        [projectedBaseline[2].x, projectedBaseline[2].y - 8],
      ];

      const res = PlantingRowCanonicalUtil.updateMovedVertices(
        canonical,
        projectedBaseline,
        newProjected,
        mockUnproject,
      );

      expect(res).not.toBeNull();
      if (!res) return;

      expect(res.touchedIds).toEqual(['v-0', 'v-2']);
      // Vertex index 1 untouched bit-exact
      expect(res.updatedCanonical[1].lon).toBe(originalWgs84[1][0]);
      expect(res.updatedCanonical[1].lat).toBe(originalWgs84[1][1]);
    });

    it('should resolve coincident / repeated coordinates strictly by sequence order', () => {
      // Line with 2 coincident points at index 0 and index 1
      const coincidentWgs84: LineStringCoordinates = [
        [106.68, 10.77],
        [106.68, 10.77], // Coincident coordinate
        [106.69, 10.78],
      ];
      const coinCanonical = PlantingRowCanonicalUtil.createCanonicalVertices(coincidentWgs84);
      const coinProjected = PlantingRowCanonicalUtil.projectVertices(coinCanonical, mockProject);

      // Move only index 0, index 1 stays at original coincident position
      const newProjected: Position2D[] = [
        [coinProjected[0].x + 10, coinProjected[0].y],
        [coinProjected[1].x, coinProjected[1].y],
        [coinProjected[2].x, coinProjected[2].y],
      ];

      const res = PlantingRowCanonicalUtil.updateMovedVertices(
        coinCanonical,
        coinProjected,
        newProjected,
        mockUnproject,
      );

      expect(res).not.toBeNull();
      if (!res) return;

      expect(res.touchedIds).toEqual(['v-0']);
      // v-1 was untouched despite having identical coordinates to v-0's start position
      expect(res.updatedCanonical[1].lon).toBe(106.68);
      expect(res.updatedCanonical[1].lat).toBe(10.77);
      expect(res.updatedCanonical[1].id).toBe('v-1');
    });

    it('should reject count mismatch without fallback re-projection (ambiguity rule)', () => {
      const mismatchedPositions: Position2D[] = [
        [projectedBaseline[0].x, projectedBaseline[0].y],
        [projectedBaseline[1].x, projectedBaseline[1].y],
      ]; // Only 2 points instead of 3

      const res = PlantingRowCanonicalUtil.updateMovedVertices(
        canonical,
        projectedBaseline,
        mismatchedPositions,
        mockUnproject,
      );

      expect(res).toBeNull();
    });
  });

  describe('insertVertex', () => {
    it('should insert new vertex with unique ID and preserve surviving vertices bit-exact', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const newPoint: Position2D = [106.688, 10.778];
      const inserted = PlantingRowCanonicalUtil.insertVertex(canonical, 2, newPoint, 'v-new-1');

      expect(inserted).toHaveLength(4);
      expect(inserted[2]).toEqual({
        id: 'v-new-1',
        lon: 106.688,
        lat: 10.778,
      });

      // Surviving vertices at index 0, 1, 3 retain exact values
      expect(inserted[0].id).toBe('v-0');
      expect(inserted[0].lon).toBe(originalWgs84[0][0]);
      expect(inserted[1].id).toBe('v-1');
      expect(inserted[1].lon).toBe(originalWgs84[1][0]);
      expect(inserted[3].id).toBe('v-2');
      expect(inserted[3].lon).toBe(originalWgs84[2][0]);
    });
  });

  describe('deleteVertex', () => {
    it('should delete vertex at index and preserve surviving vertices bit-exact', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const deleted = PlantingRowCanonicalUtil.deleteVertex(canonical, 1);

      expect(deleted).not.toBeNull();
      if (!deleted) return;

      expect(deleted).toHaveLength(2);
      expect(deleted[0].id).toBe('v-0');
      expect(deleted[0].lon).toBe(originalWgs84[0][0]);
      expect(deleted[1].id).toBe('v-2');
      expect(deleted[1].lon).toBe(originalWgs84[2][0]);
    });

    it('should refuse deletion when vertex count is <= 2 (LineString minimum constraint)', () => {
      const twoPoints: LineStringCoordinates = [
        [106.68, 10.77],
        [106.69, 10.78],
      ];
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(twoPoints);
      const res = PlantingRowCanonicalUtil.deleteVertex(canonical, 0);
      expect(res).toBeNull();
    });

    it('should return null for out of bounds index', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      expect(PlantingRowCanonicalUtil.deleteVertex(canonical, 99)).toBeNull();
      expect(PlantingRowCanonicalUtil.deleteVertex(canonical, -1)).toBeNull();
    });
  });

  describe('editVertex', () => {
    it('should update coordinate of existing vertex while keeping its ID and leaving others untouched', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const updated = PlantingRowCanonicalUtil.editVertex(canonical, 1, [106.689, 10.779]);

      expect(updated).not.toBeNull();
      if (!updated) return;

      expect(updated[1].id).toBe('v-1');
      expect(updated[1].lon).toBe(106.689);
      expect(updated[1].lat).toBe(10.779);

      // Others bit-exact
      expect(updated[0].lon).toBe(originalWgs84[0][0]);
      expect(updated[2].lon).toBe(originalWgs84[2][0]);
    });

    it('should return null for out of bounds edit', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      expect(PlantingRowCanonicalUtil.editVertex(canonical, 10, [106, 10])).toBeNull();
    });
  });

  describe('resolveSubmissionCoordinates (No-op & Name-only preservation)', () => {
    it('should return pristine originalSavedBaseline verbatim when no geometry edits occurred', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const resolved = PlantingRowCanonicalUtil.resolveSubmissionCoordinates(
        canonical,
        originalWgs84,
      );

      // Verifies exact reference identity - not even a cloned copy!
      expect(resolved).toBe(originalWgs84);
      expect(resolved[0][0]).toBe(originalWgs84[0][0]);
    });

    it('should return updated coordinates when geometry has been modified', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      // Modify index 1
      canonical[1] = { id: 'v-1', lon: 106.689, lat: 10.779 };

      const resolved = PlantingRowCanonicalUtil.resolveSubmissionCoordinates(
        canonical,
        originalWgs84,
      );
      expect(resolved).not.toBe(originalWgs84);
      expect(resolved[1][0]).toBe(106.689);
    });

    it('should work normally when originalSavedBaseline is not provided', () => {
      const canonical = PlantingRowCanonicalUtil.createCanonicalVertices(originalWgs84);
      const resolved = PlantingRowCanonicalUtil.resolveSubmissionCoordinates(canonical);
      expect(resolved).toEqual(originalWgs84);
    });
  });
});
