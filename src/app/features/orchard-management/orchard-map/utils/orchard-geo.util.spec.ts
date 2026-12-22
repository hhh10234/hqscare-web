import {
  LinearRing,
  LineStringCoordinates,
  PolygonCoordinates,
  Position2D,
} from '../models/orchard-geo.model';
import { ORCHARD_VALIDATION_ERROR_MESSAGES } from '@core/orchard-context/utils/orchard-error.util';
import {
  areCoordinatesEqual,
  areLineStringsEqual,
  calculateLineStringExtent,
  calculatePolygonExtent,
  calculateRingCentroid,
  deepCloneCoordinates,
  deepCloneLineString,
  hasExtremeWebMercatorCoordinates,
  hasLinearRingSelfIntersection,
  hasLineStringSelfIntersection,
  isStructurallyValidLineString,
  mergePreservedCoordinates,
  mergePreservedRing,
  PeerPlantingRowLine,
  untangleLinearRing,
  untangleLinearRingOrder,
  validateLinearRing,
  validateLineStringCoordinates,
  validatePlantingRowGeometry,
  validatePolygonCoordinates,
} from './orchard-geo.util';

describe('OrchardGeoUtil', () => {
  const validSquare: LinearRing = [
    [106.681234567, 10.771234567],
    [106.691234567, 10.771234567],
    [106.691234567, 10.781234567],
    [106.681234567, 10.781234567],
    [106.681234567, 10.771234567],
  ];

  const validHole: LinearRing = [
    [106.682999999, 10.772999999],
    [106.688999999, 10.772999999],
    [106.688999999, 10.778999999],
    [106.682999999, 10.778999999],
    [106.682999999, 10.772999999],
  ];

  describe('validateLinearRing', () => {
    it('should pass on valid closed linear ring with >= 3 distinct vertices', () => {
      const res = validateLinearRing(validSquare, false);
      expect(res.isValid).toBe(true);
      expect(res.errors).toHaveLength(0);
      expect(res.warnings).toHaveLength(0);
    });

    it('should reject 3D coordinates (must be strictly 2D pair)', () => {
      const ring3D: unknown[] = [
        [106.68, 10.77, 15],
        [106.69, 10.77, 15],
        [106.69, 10.78, 15],
        [106.68, 10.78, 15],
        [106.68, 10.77, 15],
      ];
      const res = validateLinearRing(ring3D, false);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.includes('must be a 2D coordinate pair [lng, lat]'))).toBe(
        true,
      );
    });

    it('should reject non-finite numerical coordinates (NaN and Infinity)', () => {
      const ringNaN: unknown[] = [
        [NaN, 10.77],
        [106.69, Infinity],
        [106.69, 10.78],
        [106.68, 10.78],
        [NaN, 10.77],
      ];
      const res = validateLinearRing(ringNaN, false);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.includes('non-finite numerical coordinates'))).toBe(true);
    });

    it('should reject string coordinates without coercion', () => {
      const ringStrings: unknown[] = [
        ['106.68', '10.77'],
        ['106.69', '10.77'],
        ['106.69', '10.78'],
        ['106.68', '10.78'],
        ['106.68', '10.77'],
      ];
      const res = validateLinearRing(ringStrings, false);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.includes('non-finite numerical coordinates'))).toBe(true);
    });

    it('should reject empty or null ring', () => {
      const emptyRing: LinearRing = [];
      const res = validateLinearRing(emptyRing, false);
      expect(res.isValid).toBe(false);
      expect(res.errors[0]).toContain('Exterior ring must not be empty');
    });

    it('should reject ring with fewer than 4 positions', () => {
      const shortRing: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.68, 10.77],
      ];
      const res = validateLinearRing(shortRing, false);
      expect(res.isValid).toBe(false);
      expect(res.errors).toContain(
        'Exterior ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).',
      );
    });

    it('should reject ring that is not strictly closed (first != last)', () => {
      const openRing: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.79], // doesn't match first
      ];
      const res = validateLinearRing(openRing, false);
      expect(res.isValid).toBe(false);
      expect(res.errors).toContain(
        'Exterior ring must be closed: the first and last positions must be identical.',
      );
    });

    it('should reject ring with fewer than 3 distinct vertices without lossy quantization', () => {
      // 2 distinct vertices bouncing back and forth
      const lineRing: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.78],
        [106.68, 10.77],
        [106.68, 10.77],
      ];
      const res = validateLinearRing(lineRing, false);
      expect(res.isValid).toBe(false);
      expect(res.errors).toContain(
        'Exterior ring must contain at least 3 distinct vertices before closing.',
      );
    });

    it('should reject coordinates outside WGS84 range', () => {
      const outOfBoundsRing: LinearRing = [
        [190.0, 10.77], // invalid lng
        [106.69, -95.0], // invalid lat
        [106.69, 10.78],
        [190.0, 10.77],
      ];
      const res = validateLinearRing(outOfBoundsRing, false);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.includes('outside valid WGS84 range [-180, 180]'))).toBe(
        true,
      );
      expect(res.errors.some((e) => e.includes('outside valid WGS84 range [-90, 90]'))).toBe(true);
    });

    it('should issue warnings for proximity to antimeridian and high polar regions', () => {
      const extremeRing: LinearRing = [
        [179.95, 86.0],
        [179.98, 86.0],
        [179.98, 86.5],
        [179.95, 86.0],
      ];
      const res = validateLinearRing(extremeRing, false);
      expect(res.warnings.some((w) => w.includes('180° antimeridian'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('high polar latitude'))).toBe(true);
    });
  });

  describe('validatePolygonCoordinates', () => {
    it('should validate polygon with exterior ring and valid hole', () => {
      const polygonWithHole: PolygonCoordinates = [validSquare, validHole];
      const res = validatePolygonCoordinates(polygonWithHole);
      expect(res.isValid).toBe(true);
      expect(res.errors).toHaveLength(0);
    });

    it('should reject polygon with invalid hole ring and report hole index', () => {
      const invalidHole: LinearRing = [
        [106.682, 10.772],
        [106.688, 10.772],
        [106.682, 10.772], // only 2 distinct vertices
      ];
      const res = validatePolygonCoordinates([validSquare, invalidHole]);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.startsWith('Hole #1:'))).toBe(true);
    });

    it('should reject empty polygon coordinates', () => {
      const res = validatePolygonCoordinates([]);
      expect(res.isValid).toBe(false);
      expect(res.errors[0]).toContain('contain at least one exterior linear ring');
    });
  });

  describe('deepCloneCoordinates & areCoordinatesEqual', () => {
    it('should create an exact deep copy and preserve float values bit-exact without coercion', () => {
      const original: PolygonCoordinates = [validSquare, validHole];
      const cloned = deepCloneCoordinates(original);

      expect(cloned).not.toBe(original);
      expect(cloned[0]).not.toBe(original[0]);
      expect(cloned[0][0]).not.toBe(original[0][0]);
      expect(areCoordinatesEqual(original, cloned)).toBe(true);

      // Mutate clone and assert original is untouched
      cloned[0][0][0] = 999.999;
      expect(original[0][0][0]).toBe(106.681234567);
      expect(areCoordinatesEqual(original, cloned)).toBe(false);
    });

    it('should preserve all data verbatim without silent filtering in deepCloneCoordinates and let validator reject it', () => {
      const invalidSource = [
        [
          ['106.68', '10.77'],
          [NaN, 10.77],
          [106.69, Infinity],
          [106.68, 10.77],
        ],
      ];
      // Clones verbatim without silent repair
      const cloned = deepCloneCoordinates(invalidSource);
      expect(cloned[0]).toHaveLength(4);
      // Validator rejects non-numeric/non-finite entries
      const validation = validatePolygonCoordinates(cloned);
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
    });

    it('should handle null/undefined correctly in areCoordinatesEqual', () => {
      expect(areCoordinatesEqual(null, null)).toBe(true);
      expect(areCoordinatesEqual(undefined, undefined)).toBe(true);
      expect(areCoordinatesEqual(validSquare ? [validSquare] : [], null)).toBe(false);
      expect(areCoordinatesEqual(null, validSquare ? [validSquare] : [])).toBe(false);
    });
  });

  describe('mergePreservedRing & mergePreservedCoordinates', () => {
    it('should preserve untouched vertices bit-exact when only one vertex moves', () => {
      const candidate: LinearRing = [
        [validSquare[0][0], validSquare[0][1]],
        [106.695, 10.775], // Moved second vertex
        [validSquare[2][0], validSquare[2][1]],
        [validSquare[3][0], validSquare[3][1]],
        [validSquare[4][0], validSquare[4][1]],
      ];

      const merged = mergePreservedRing(validSquare, candidate);

      // The moved vertex is updated
      expect(merged[1]).toEqual([106.695, 10.775]);

      // Untouched vertices remain bit-exact to canonical source
      expect(merged[0][0]).toBe(validSquare[0][0]);
      expect(merged[0][1]).toBe(validSquare[0][1]);
      expect(merged[2][0]).toBe(validSquare[2][0]);
      expect(merged[2][1]).toBe(validSquare[2][1]);
      expect(merged[3][0]).toBe(validSquare[3][0]);
      expect(merged[3][1]).toBe(validSquare[3][1]);
      expect(merged[4][0]).toBe(validSquare[4][0]);
      expect(merged[4][1]).toBe(validSquare[4][1]);
    });

    it('should preserve untouched hole rings bit-exact when exterior ring is modified', () => {
      const canonical: PolygonCoordinates = [validSquare, validHole];
      const updatedExterior: LinearRing = [
        [validSquare[0][0], validSquare[0][1]],
        [106.695, 10.775], // Moved
        [validSquare[2][0], validSquare[2][1]],
        [validSquare[3][0], validSquare[3][1]],
        [validSquare[4][0], validSquare[4][1]],
      ];
      const candidate: PolygonCoordinates = [updatedExterior, validHole];

      const merged = mergePreservedCoordinates(canonical, candidate);

      // Hole ring vertices remain bit-exact
      expect(merged[1][0][0]).toBe(validHole[0][0]);
      expect(merged[1][1][0]).toBe(validHole[1][0]);
      expect(merged[1][2][0]).toBe(validHole[2][0]);
      expect(merged[1][3][0]).toBe(validHole[3][0]);
      expect(merged[1][4][0]).toBe(validHole[4][0]);
    });
  });

  describe('calculatePolygonExtent & calculateRingCentroid', () => {
    it('should calculate correct bounding box extent for polygon', () => {
      const extent = calculatePolygonExtent([validSquare]);
      expect(extent).toEqual([106.681234567, 10.771234567, 106.691234567, 10.781234567]);
    });

    it('should return null extent for empty polygon', () => {
      expect(calculatePolygonExtent([])).toBeNull();
    });

    it('should compute approximate centroid for ring', () => {
      const centroid = calculateRingCentroid(validSquare);
      expect(centroid[0]).toBeCloseTo(106.686234, 4);
      expect(centroid[1]).toBeCloseTo(10.776234, 4);
    });

    it('should preserve tiny intentional user edits without epsilon snapping', () => {
      const origLng = validSquare[1][0];
      const origLat = validSquare[1][1];
      const tinyEditLng = origLng + 0.00000005; // 5e-8 edit
      const candidate: LinearRing = [
        [validSquare[0][0], validSquare[0][1]],
        [tinyEditLng, origLat],
        [validSquare[2][0], validSquare[2][1]],
        [validSquare[3][0], validSquare[3][1]],
        [validSquare[4][0], validSquare[4][1]],
      ];

      const merged = mergePreservedRing(validSquare, candidate);
      expect(merged[1][0]).toBe(tinyEditLng);
      expect(areCoordinatesEqual([validSquare], [merged])).toBe(false);
    });

    it('should identify extreme Web Mercator coordinates exceeding projection bounds', () => {
      expect(hasExtremeWebMercatorCoordinates([validSquare])).toBe(false);
      const extremeRing: LinearRing = [
        [106.68, 86.0],
        [106.69, 86.0],
        [106.69, 86.1],
        [106.68, 86.0],
      ];
      expect(hasExtremeWebMercatorCoordinates([extremeRing])).toBe(true);
    });
  });

  describe('LineString utilities', () => {
    const validLine: LineStringCoordinates = [
      [106.681234567, 10.771234567],
      [106.685, 10.775],
      [106.691234567, 10.781234567],
    ];

    describe('validateLineStringCoordinates', () => {
      it('should validate valid open line string with >= 2 points', () => {
        const res = validateLineStringCoordinates(validLine);
        expect(res.isValid).toBe(true);
        expect(res.errors).toHaveLength(0);
        expect(res.warnings).toHaveLength(0);
      });

      it('should reject empty or null line string', () => {
        expect(validateLineStringCoordinates([]).isValid).toBe(false);
        expect(validateLineStringCoordinates([]).errors).toContain(
          'LineString must contain at least 2 positions.',
        );
        expect(validateLineStringCoordinates(null).isValid).toBe(false);
      });

      it('should reject line string with only 1 point', () => {
        const singlePoint: unknown[] = [[106.68, 10.77]];
        const res = validateLineStringCoordinates(singlePoint);
        expect(res.isValid).toBe(false);
        expect(res.errors).toContain('LineString must contain at least 2 positions.');
      });

      it('should reject coordinates outside WGS84 range', () => {
        const invalidRange: unknown[] = [
          [181.0, 10.77],
          [106.68, -95.0],
        ];
        const res = validateLineStringCoordinates(invalidRange);
        expect(res.isValid).toBe(false);
        expect(
          res.errors.some((e) => e.includes('longitude 181 is outside valid WGS84 range')),
        ).toBe(true);
        expect(
          res.errors.some((e) => e.includes('latitude -95 is outside valid WGS84 range')),
        ).toBe(true);
      });

      it('should reject non-finite coordinates (NaN/Infinity)', () => {
        const nanLine: unknown[] = [
          [NaN, 10.77],
          [106.68, Infinity],
        ];
        const res = validateLineStringCoordinates(nanLine);
        expect(res.isValid).toBe(false);
        expect(res.errors.some((e) => e.includes('non-finite numerical coordinates'))).toBe(true);
      });

      it('should reject invalid 3D or malformed position structures', () => {
        const malformed: unknown[] = [[106.68, 10.77, 50], '106.68, 10.77'];
        const res = validateLineStringCoordinates(malformed);
        expect(res.isValid).toBe(false);
        expect(res.errors.some((e) => e.includes('must be a 2D coordinate pair'))).toBe(true);
      });

      it('should issue warnings for antimeridian or polar proximity', () => {
        const extremeLine: unknown[] = [
          [179.95, 10.77],
          [106.68, 86.0],
        ];
        const res = validateLineStringCoordinates(extremeLine);
        expect(res.isValid).toBe(true);
        expect(res.warnings.some((w) => w.includes('antimeridian'))).toBe(true);
        expect(res.warnings.some((w) => w.includes('polar latitude'))).toBe(true);
      });

      it('rejects self-intersecting and collinear fold-back planting row segments while tolerating adjacent duplicate vertices', () => {
        const bowtieLine: LineStringCoordinates = [
          [106.68, 10.77],
          [106.69, 10.78],
          [106.68, 10.78],
          [106.69, 10.77],
        ];
        expect(hasLineStringSelfIntersection(bowtieLine)).toBe(true);
        const bowtieRes = validateLineStringCoordinates(bowtieLine);
        expect(bowtieRes.isValid).toBe(false);
        expect(bowtieRes.errors).toContain(
          'Planting row line must not self-intersect or fold back on itself.',
        );

        const foldBackLine: LineStringCoordinates = [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.685, 10.77],
        ];
        expect(hasLineStringSelfIntersection(foldBackLine)).toBe(true);
        expect(validateLineStringCoordinates(foldBackLine).isValid).toBe(false);

        const adjacentDupLine: LineStringCoordinates = [
          [106.68, 10.77],
          [106.68, 10.77],
          [106.69, 10.77],
        ];
        expect(hasLineStringSelfIntersection(adjacentDupLine)).toBe(false);
        expect(validateLineStringCoordinates(adjacentDupLine).isValid).toBe(true);

        const foldBackWithDupLine: LineStringCoordinates = [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.77],
          [106.685, 10.77],
        ];
        expect(hasLineStringSelfIntersection(foldBackWithDupLine)).toBe(true);
        expect(validateLineStringCoordinates(foldBackWithDupLine).isValid).toBe(false);

        const cleanCollinearExtension: LineStringCoordinates = [
          [106.68, 10.77],
          [106.685, 10.77],
          [106.69, 10.77],
        ];
        expect(hasLineStringSelfIntersection(cleanCollinearExtension)).toBe(false);
        expect(validateLineStringCoordinates(cleanCollinearExtension).isValid).toBe(true);
      });
    });

    describe('validatePlantingRowGeometry', () => {
      const existingPeerRows: PeerPlantingRowLine[] = [
        {
          id: 'row-existing-1',
          rowName: 'Cam lóa 1',
          coordinates: [
            [106.68, 10.775],
            [106.69, 10.775],
          ],
        },
        {
          id: 'row-existing-unnamed',
          coordinates: [
            [106.68, 10.785],
            [106.69, 10.785],
          ],
        },
      ];

      it('rejects rows intersecting named and unnamed peer rows while excluding active edited row ID', () => {
        const crossingCandidate: LineStringCoordinates = [
          [106.685, 10.77],
          [106.685, 10.78],
        ];
        const res = validatePlantingRowGeometry(crossingCandidate, existingPeerRows);
        expect(res.isValid).toBe(false);
        expect(res.errors).toContain(
          'Planting row intersects or overlaps existing row "Cam lóa 1".',
        );

        const crossingUnnamed = validatePlantingRowGeometry(
          [
            [106.685, 10.78],
            [106.685, 10.79],
          ],
          existingPeerRows,
        );
        expect(crossingUnnamed.isValid).toBe(false);
        expect(crossingUnnamed.errors).toContain(
          'Planting row intersects or overlaps another row in this zone.',
        );

        // Editing row-existing-1 excludes row-existing-1 from peer comparison
        const editSelfRes = validatePlantingRowGeometry(
          existingPeerRows[0].coordinates,
          existingPeerRows,
          'row-existing-1',
        );
        expect(editSelfRes.isValid).toBe(true);

        // Disjoint parallel row passes cleanly
        const parallelRow: LineStringCoordinates = [
          [106.68, 10.772],
          [106.69, 10.772],
        ];
        expect(validatePlantingRowGeometry(parallelRow, existingPeerRows).isValid).toBe(true);
      });
    });

    describe('isStructurallyValidLineString', () => {
      it('should return true for valid 2D LineStringCoordinates', () => {
        expect(isStructurallyValidLineString(validLine)).toBe(true);
      });

      it('should return false for < 2 points, non-arrays, or invalid coordinate types', () => {
        expect(isStructurallyValidLineString(null)).toBe(false);
        expect(isStructurallyValidLineString([])).toBe(false);
        expect(isStructurallyValidLineString([[106.68, 10.77]])).toBe(false);
        expect(
          isStructurallyValidLineString([
            [106.68, 10.77, 10],
            [106.69, 10.78],
          ]),
        ).toBe(false);
        expect(
          isStructurallyValidLineString([
            [NaN, 10.77],
            [106.69, 10.78],
          ]),
        ).toBe(false);
      });
    });

    describe('calculateLineStringExtent', () => {
      it('should return correct extent [minLng, minLat, maxLng, maxLat]', () => {
        const extent = calculateLineStringExtent(validLine);
        expect(extent).toEqual([106.681234567, 10.771234567, 106.691234567, 10.781234567]);
      });

      it('should return null for invalid or empty line strings', () => {
        expect(calculateLineStringExtent([])).toBeNull();
        expect(calculateLineStringExtent(null)).toBeNull();
      });
    });

    describe('deepCloneLineString & areLineStringsEqual', () => {
      it('should clone line string bit-exact detached from source', () => {
        const cloned = deepCloneLineString(validLine);
        expect(cloned).toEqual(validLine);
        expect(cloned).not.toBe(validLine);
        expect(cloned[0]).not.toBe(validLine[0]);
        expect(areLineStringsEqual(cloned, validLine)).toBe(true);
      });

      it('should detect differences in areLineStringsEqual', () => {
        const modified: LineStringCoordinates = [
          [validLine[0][0], validLine[0][1]],
          [validLine[1][0] + 0.00000001, validLine[1][1]],
          [validLine[2][0], validLine[2][1]],
        ];
        expect(areLineStringsEqual(validLine, modified)).toBe(false);
        expect(areLineStringsEqual(validLine, validLine.slice(0, 2))).toBe(false);
        expect(areLineStringsEqual(null, null)).toBe(true);
        expect(areLineStringsEqual(validLine, null)).toBe(false);
      });
    });

    describe('ORCHARD_VALIDATION_ERROR_MESSAGES PlantingRow codes', () => {
      it('should map published PlantingRow.* wire error codes to English translation keys', () => {
        expect(ORCHARD_VALIDATION_ERROR_MESSAGES['PlantingRow.NameAlreadyExists']).toBe(
          'This name is already in use.',
        );
        expect(ORCHARD_VALIDATION_ERROR_MESSAGES['Zone.NameAlreadyExists']).toBe(
          'This name is already in use.',
        );
        expect(ORCHARD_VALIDATION_ERROR_MESSAGES['PlantingRow.InvalidGeometry']).toBe(
          'Planting row geometry is invalid or empty.',
        );
        expect(ORCHARD_VALIDATION_ERROR_MESSAGES['PlantingRow.NotWithinZonePolygon']).toBe(
          'Planting row line must be entirely within the zone polygon.',
        );
        expect(ORCHARD_VALIDATION_ERROR_MESSAGES['PlantingRow.DistanceCalculationFailed']).toBe(
          'Geodesic distance calculation failed on server.',
        );
      });
    });
  });

  describe('Self-intersection detection & 2-Opt ring untangling (Issue #64 r6)', () => {
    const starPentagramRing: LinearRing = [
      [106.6851234567, 10.7819876543], // Top tip (V0)
      [106.6889123456, 10.7712345678], // Bottom-right (V2)
      [106.6795432198, 10.7782345671], // Upper-left (V4)
      [106.6904567891, 10.7782345671], // Upper-right (V1)
      [106.6810876543, 10.7712345678], // Bottom-left (V3)
      [106.6851234567, 10.7819876543],
    ];

    const concaveLShape: LinearRing = [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.775],
      [106.684, 10.775],
      [106.684, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ];

    const concaveUShape: LinearRing = [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.78],
      [106.687, 10.78],
      [106.687, 10.774],
      [106.683, 10.774],
      [106.683, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ];

    const bowtieRing: LinearRing = [
      [106.68, 10.77],
      [106.69, 10.78],
      [106.69, 10.77],
      [106.68, 10.78],
      [106.68, 10.77],
    ];

    const figure8NonAdjacentRing: LinearRing = [
      [106.685, 10.775],
      [106.68, 10.78],
      [106.69, 10.78],
      [106.685, 10.775], // Non-adjacent repeat of vertex 0
      [106.69, 10.77],
      [106.68, 10.77],
      [106.685, 10.775],
    ];

    const asymmetricFigure8Ring: LinearRing = [
      [106.685, 10.775],
      [106.68, 10.78],
      [106.68, 10.77],
      [106.685, 10.775], // Pinched shared vertex
      [106.69, 10.78],
      [106.69, 10.77],
      [106.685, 10.775],
    ];

    const collinearSpikeRing: LinearRing = [
      [106.68, 10.77],
      [106.69, 10.78],
      [106.685, 10.775], // Midpoint folded back 180 deg on [p0, p1]
      [106.68, 10.77],
    ];

    const adjacentDuplicateRing: LinearRing = [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.77], // Pre-existing adjacent coincident pair
      [106.69, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ];

    it('detects self-intersections for 5-pointed star, bowtie, figure-8, edge touch, and collinear fold-backs', () => {
      expect(hasLinearRingSelfIntersection(validSquare)).toBe(false);
      expect(hasLinearRingSelfIntersection(concaveLShape)).toBe(false);
      expect(hasLinearRingSelfIntersection(concaveUShape)).toBe(false);
      expect(hasLinearRingSelfIntersection(adjacentDuplicateRing)).toBe(false);

      expect(hasLinearRingSelfIntersection(starPentagramRing)).toBe(true);
      expect(hasLinearRingSelfIntersection(bowtieRing)).toBe(true);
      expect(hasLinearRingSelfIntersection(figure8NonAdjacentRing)).toBe(true);
      expect(hasLinearRingSelfIntersection(asymmetricFigure8Ring)).toBe(true);
      expect(hasLinearRingSelfIntersection(collinearSpikeRing)).toBe(true);

      // Non-adjacent T-junction touch where vertex touches opposite segment interior
      const tJunctionRing: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.685, 10.775],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.685, 10.775], // touches vertex 2 non-adjacently
        [106.68, 10.77],
      ];
      expect(hasLinearRingSelfIntersection(tJunctionRing)).toBe(true);

      // Straight pass-through vertex along edge (dot < 0) remains valid
      const passThroughEdgeRing: LinearRing = [
        [106.68, 10.77],
        [106.685, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.68, 10.77],
      ];
      expect(hasLinearRingSelfIntersection(passThroughEdgeRing)).toBe(false);
    });

    it('rejects self-intersecting rings in validateLinearRing and validatePolygonCoordinates for both exterior and hole rings', () => {
      for (const badRing of [
        starPentagramRing,
        bowtieRing,
        figure8NonAdjacentRing,
        collinearSpikeRing,
      ]) {
        const extResult = validateLinearRing(badRing, false);
        expect(extResult.isValid).toBe(false);
        expect(extResult.errors).toContain('Exterior ring must not self-intersect.');

        const holeResult = validateLinearRing(badRing, true);
        expect(holeResult.isValid).toBe(false);
        expect(holeResult.errors).toContain('Hole ring must not self-intersect.');

        const polyWithBadHole = validatePolygonCoordinates([validSquare, badRing]);
        expect(polyWithBadHole.isValid).toBe(false);
        expect(polyWithBadHole.errors).toContain('Hole #1: Hole ring must not self-intersect.');
      }

      // Adjacent coincident pair and concave L/U shapes remain valid
      expect(validateLinearRing(adjacentDuplicateRing, false).isValid).toBe(true);
      expect(validateLinearRing(concaveLShape, false).isValid).toBe(true);
      expect(validateLinearRing(concaveUShape, false).isValid).toBe(true);
    });

    it('untangles 5-pointed star and bowtie into valid closed simple rings with bit-exact coordinates', () => {
      const starResult = untangleLinearRingOrder(starPentagramRing);
      expect(starResult.changed).toBe(true);
      expect(starResult.ring).toHaveLength(6);
      expect(starResult.ring[0]).toEqual(starResult.ring[5]);
      expect(hasLinearRingSelfIntersection(starResult.ring)).toBe(false);
      expect(validateLinearRing(starResult.ring, false).isValid).toBe(true);

      // Every vertex in the untangled pentagon must match an original star vertex bit-exact
      const originalOpen = starPentagramRing.slice(0, 5);
      expect(starResult.order).toHaveLength(5);
      expect(new Set(starResult.order).size).toBe(5);
      for (let i = 0; i < 5; i++) {
        const origIdx = starResult.order[i];
        const origPos: Position2D = originalOpen[origIdx];
        expect(starResult.ring[i][0]).toBe(origPos[0]);
        expect(starResult.ring[i][1]).toBe(origPos[1]);
      }

      const bowtieResult = untangleLinearRingOrder(bowtieRing);
      expect(bowtieResult.changed).toBe(true);
      expect(hasLinearRingSelfIntersection(bowtieResult.ring)).toBe(false);
      expect(validateLinearRing(bowtieResult.ring, true).isValid).toBe(true);
      expect(untangleLinearRing(bowtieRing)).toEqual(bowtieResult.ring);
    });

    it('preserves concave L/U shapes, adjacent duplicate pairs, figure-8, and short/unclosed rings unchanged', () => {
      const lRes = untangleLinearRingOrder(concaveLShape);
      expect(lRes.changed).toBe(false);
      expect(lRes.ring).toEqual(concaveLShape);

      const uRes = untangleLinearRingOrder(concaveUShape);
      expect(uRes.changed).toBe(false);
      expect(uRes.ring).toEqual(concaveUShape);

      const dupRes = untangleLinearRingOrder(adjacentDuplicateRing);
      expect(dupRes.changed).toBe(false);
      expect(dupRes.ring).toEqual(adjacentDuplicateRing);

      // Non-adjacent shared-vertex figure-8 stays unchanged so validator rejects it
      const fig8Res = untangleLinearRingOrder(figure8NonAdjacentRing);
      expect(fig8Res.changed).toBe(false);
      expect(validateLinearRing(fig8Res.ring, false).isValid).toBe(false);

      const asymFig8Res = untangleLinearRingOrder(asymmetricFigure8Ring);
      expect(asymFig8Res.changed).toBe(false);
      expect(validateLinearRing(asymFig8Res.ring, false).isValid).toBe(false);

      // Triangles (< 5 positions) and unclosed rings return changed: false safely
      const triangle: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.77],
      ];
      expect(untangleLinearRingOrder(triangle).changed).toBe(false);

      const unclosedFive: LinearRing = [
        [106.68, 10.77],
        [106.69, 10.78],
        [106.69, 10.77],
        [106.68, 10.78],
        [106.681, 10.771],
      ];
      expect(untangleLinearRingOrder(unclosedFive).changed).toBe(false);
    });

    it('untangles safely at high latitudes using clamped cos(meanLatRad) local metric', () => {
      const highLatBowtie: LinearRing = [
        [10.0, 60.0],
        [10.02, 60.01],
        [10.02, 60.0],
        [10.0, 60.01],
        [10.0, 60.0],
      ];
      const result = untangleLinearRingOrder(highLatBowtie);
      expect(result.changed).toBe(true);
      expect(hasLinearRingSelfIntersection(result.ring)).toBe(false);
    });

    it('preserves untouched canonical coordinates bit-exact in mergePreservedRing after 2-Opt vertex permutation', () => {
      const canonicalPentagon: LinearRing = [
        [106.6851234567, 10.7819876543],
        [106.6904567891, 10.7782345671],
        [106.6889123456, 10.7712345678],
        [106.6810876543, 10.7712345678],
        [106.6795432198, 10.7782345671],
        [106.6851234567, 10.7819876543],
      ];
      // Same length (6), vertices permuted in order with vertex at index 3 slightly moved
      const movedVertex: Position2D = [106.6811111111, 10.7711111111];
      const permutedCandidate: LinearRing = [
        [canonicalPentagon[0][0], canonicalPentagon[0][1]],
        [canonicalPentagon[4][0], canonicalPentagon[4][1]],
        [canonicalPentagon[3][0], canonicalPentagon[3][1]],
        [movedVertex[0], movedVertex[1]],
        [canonicalPentagon[1][0], canonicalPentagon[1][1]],
        [canonicalPentagon[0][0], canonicalPentagon[0][1]],
      ];

      const merged = mergePreservedRing(canonicalPentagon, permutedCandidate);
      expect(merged[0]).toEqual(canonicalPentagon[0]);
      expect(merged[1][0]).toBe(canonicalPentagon[4][0]);
      expect(merged[1][1]).toBe(canonicalPentagon[4][1]);
      expect(merged[2][0]).toBe(canonicalPentagon[3][0]);
      expect(merged[2][1]).toBe(canonicalPentagon[3][1]);
      expect(merged[3]).toEqual(movedVertex);
      expect(merged[4][0]).toBe(canonicalPentagon[1][0]);
      expect(merged[4][1]).toBe(canonicalPentagon[1][1]);
      expect(merged[5]).toEqual(merged[0]);
    });
  });
});
