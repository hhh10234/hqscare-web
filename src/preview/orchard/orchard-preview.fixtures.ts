import { signal } from '@angular/core';
import { BoundaryDto } from '@api/models/boundary-dto';
import { ConfigureBoundaryRequest } from '@api/models/configure-boundary-request';
import { CreateZoneRequest } from '@api/models/create-zone-request';
import { PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-dto';
import { UpdateZoneRequest } from '@api/models/update-zone-request';
import { ZoneDto } from '@api/models/zone-dto';
import { PolygonCoordinates } from '@features/orchard/models/orchard-geo.model';

export const SYNTHETIC_ORCHARD_A = '11111111-1111-1111-1111-111111111111';
export const SYNTHETIC_ORCHARD_B = '22222222-2222-2222-2222-222222222222';

export type PreviewScenario =
  'NORMAL' | 'PENDING_SAVE' | 'ERROR_400' | 'ERROR_409' | 'ERROR_500_UNKNOWN';

export const INITIAL_BOUNDARY_COORDS_A: PolygonCoordinates = [
  // Outer ring (Counter-clockwise: [Lon, Lat])
  [
    [106.68, 10.77],
    [106.7, 10.77],
    [106.7, 10.79],
    [106.68, 10.79],
    [106.68, 10.77],
  ],
  // Exclusion hole (Clockwise: [Lon, Lat])
  [
    [106.685, 10.775],
    [106.685, 10.785],
    [106.695, 10.785],
    [106.695, 10.775],
    [106.685, 10.775],
  ],
];

const INITIAL_ZONE_1_COORDS: PolygonCoordinates = [
  [
    [106.681, 10.771],
    [106.684, 10.771],
    [106.684, 10.774],
    [106.681, 10.774],
    [106.681, 10.771],
  ],
];

const INITIAL_ZONE_2_COORDS: PolygonCoordinates = [
  [
    [106.696, 10.786],
    [106.699, 10.786],
    [106.699, 10.789],
    [106.696, 10.789],
    [106.696, 10.786],
  ],
];

// In-memory store
let boundaryA: BoundaryDto = {
  orchardId: SYNTHETIC_ORCHARD_A,
  rowVersion: 'VER_PREVIEW_BOUNDARY_A_1',
  boundary: {
    type: 'Polygon',
    coordinates: INITIAL_BOUNDARY_COORDS_A,
  },
};

let boundaryB: BoundaryDto = {
  orchardId: SYNTHETIC_ORCHARD_B,
  rowVersion: 'VER_PREVIEW_BOUNDARY_B_1',
  boundary: null,
};

let zonesA: ZoneDto[] = [
  {
    id: 'zone-preview-a1',
    orchardId: SYNTHETIC_ORCHARD_A,
    zoneCode: 'ZONE-A1',
    zoneName: 'Zone A1 - Fruit Trees',
    rowVersion: 'VER_ZA1_1',
    zonePolygon: {
      type: 'Polygon',
      coordinates: INITIAL_ZONE_1_COORDS,
    },
  },
  {
    id: 'zone-preview-a2',
    orchardId: SYNTHETIC_ORCHARD_A,
    zoneCode: 'ZONE-A2',
    zoneName: 'Zone A2 - Nursery',
    rowVersion: 'VER_ZA2_1',
    zonePolygon: {
      type: 'Polygon',
      coordinates: INITIAL_ZONE_2_COORDS,
    },
  },
];

let zonesB: ZoneDto[] = [];

let boundaryVersionCounter = 2;
let zoneVersionCounter = 2;
let zoneIdCounter = 3;

export const previewScenarioSignal = signal<PreviewScenario>('NORMAL');

/**
 * Retrieves the currently active preview scenario.
 *
 * @returns {PreviewScenario} Active scenario mode.
 */
export function getActiveScenario(): PreviewScenario {
  return previewScenarioSignal();
}

/**
 * Sets the active preview scenario mode.
 *
 * @param {PreviewScenario} scenario - Target scenario mode.
 */
export function setActiveScenario(scenario: PreviewScenario): void {
  previewScenarioSignal.set(scenario);
}

/**
 * Resets all in-memory fixtures to pristine synthetic values.
 */
export function resetFixtures(): void {
  boundaryA = {
    orchardId: SYNTHETIC_ORCHARD_A,
    rowVersion: 'VER_PREVIEW_BOUNDARY_A_1',
    boundary: {
      type: 'Polygon',
      coordinates: INITIAL_BOUNDARY_COORDS_A,
    },
  };

  boundaryB = {
    orchardId: SYNTHETIC_ORCHARD_B,
    rowVersion: 'VER_PREVIEW_BOUNDARY_B_1',
    boundary: null,
  };

  zonesA = [
    {
      id: 'zone-preview-a1',
      orchardId: SYNTHETIC_ORCHARD_A,
      zoneCode: 'ZONE-A1',
      zoneName: 'Zone A1 - Fruit Trees',
      rowVersion: 'VER_ZA1_1',
      zonePolygon: {
        type: 'Polygon',
        coordinates: INITIAL_ZONE_1_COORDS,
      },
    },
    {
      id: 'zone-preview-a2',
      orchardId: SYNTHETIC_ORCHARD_A,
      zoneCode: 'ZONE-A2',
      zoneName: 'Zone A2 - Nursery',
      rowVersion: 'VER_ZA2_1',
      zonePolygon: {
        type: 'Polygon',
        coordinates: INITIAL_ZONE_2_COORDS,
      },
    },
  ];

  zonesB = [];
  boundaryVersionCounter = 2;
  zoneVersionCounter = 2;
  zoneIdCounter = 3;
  previewScenarioSignal.set('NORMAL');
}

/**
 * Retrieves the boundary DTO for the requested orchard.
 *
 * @param {string} orchardId - Orchard UUID.
 * @returns {BoundaryDto} Corresponding synthetic boundary DTO.
 */
export function getBoundaryFixture(orchardId: string): BoundaryDto {
  if (orchardId === SYNTHETIC_ORCHARD_A) {
    return { ...boundaryA };
  }
  if (orchardId === SYNTHETIC_ORCHARD_B) {
    return { ...boundaryB };
  }
  return {
    orchardId,
    rowVersion: 'VER_UNCONFIGURED',
    boundary: null,
  };
}

/**
 * Updates in-memory boundary for the specified orchard.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {ConfigureBoundaryRequest} body - New boundary data.
 * @returns {BoundaryDto} Updated boundary DTO.
 */
export function updateBoundaryFixture(
  orchardId: string,
  body: ConfigureBoundaryRequest,
): BoundaryDto {
  const newVer = `VER_BOUNDARY_${boundaryVersionCounter++}`;
  const updated: BoundaryDto = {
    orchardId,
    rowVersion: newVer,
    boundary: body.boundary,
  };
  if (orchardId === SYNTHETIC_ORCHARD_A) {
    boundaryA = updated;
  } else if (orchardId === SYNTHETIC_ORCHARD_B) {
    boundaryB = updated;
  }
  return { ...updated };
}

/**
 * Retrieves paginated list of zones for the specified orchard.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {number} pageNumber - 1-based page index.
 * @param {number} pageSize - Page size.
 * @returns {PaginatedListOfZoneDto} Paginated zone list DTO.
 */
export function getZonesFixture(
  orchardId: string,
  pageNumber = 1,
  pageSize = 12,
): PaginatedListOfZoneDto {
  const list = orchardId === SYNTHETIC_ORCHARD_A ? zonesA : zonesB;
  const startIndex = (pageNumber - 1) * pageSize;
  const items = list.slice(startIndex, startIndex + pageSize);
  const totalCount = list.length;
  const totalPages = Math.ceil(totalCount / pageSize) || (totalCount === 0 ? 0 : 1);

  return {
    items: items.map((z) => ({ ...z })),
    metadata: {
      pageNumber,
      pageSize,
      totalCount,
      totalPages,
      hasPreviousPage: pageNumber > 1,
      hasNextPage: pageNumber < totalPages,
    },
  };
}

/**
 * Retrieves a single zone detail by ID.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {string} zoneId - Target zone UUID.
 * @returns {ZoneDto | null} Zone DTO or null if not found.
 */
export function getZoneDetailFixture(orchardId: string, zoneId: string): ZoneDto | null {
  const list = orchardId === SYNTHETIC_ORCHARD_A ? zonesA : zonesB;
  const found = list.find((z) => z.id === zoneId);
  return found ? { ...found } : null;
}

/**
 * Creates a new zone in-memory.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {CreateZoneRequest} body - Zone creation request payload.
 * @returns {ZoneDto} Newly created Zone DTO.
 */
export function createZoneFixture(orchardId: string, body: CreateZoneRequest): ZoneDto {
  const newId = `zone-preview-${zoneIdCounter++}`;
  const newVer = `VER_ZONE_${zoneVersionCounter++}`;
  const created: ZoneDto = {
    id: newId,
    orchardId,
    zoneCode: body.zoneCode,
    zoneName: body.zoneName,
    rowVersion: newVer,
    zonePolygon: body.zonePolygon,
  };
  if (orchardId === SYNTHETIC_ORCHARD_A) {
    zonesA.unshift(created);
  } else {
    zonesB.unshift(created);
  }
  return { ...created };
}

/**
 * Updates an existing zone in-memory.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {string} zoneId - Target zone UUID.
 * @param {UpdateZoneRequest} body - Zone update request payload.
 * @returns {ZoneDto} Updated Zone DTO.
 */
export function updateZoneFixture(
  orchardId: string,
  zoneId: string,
  body: UpdateZoneRequest,
): ZoneDto {
  const newVer = `VER_ZONE_${zoneVersionCounter++}`;
  const list = orchardId === SYNTHETIC_ORCHARD_A ? zonesA : zonesB;
  const index = list.findIndex((z) => z.id === zoneId);
  if (index === -1) {
    throw new Error(`Zone ${zoneId} not found`);
  }
  const existing = list[index];
  const updated: ZoneDto = {
    ...existing,
    zoneName: body.zoneName,
    zonePolygon: body.zonePolygon ?? existing.zonePolygon,
    rowVersion: newVer,
  };
  list[index] = updated;
  return { ...updated };
}

/**
 * Deletes a zone from in-memory fixture list.
 *
 * @param {string} orchardId - Target orchard UUID.
 * @param {string} zoneId - Target zone UUID.
 */
export function deleteZoneFixture(orchardId: string, zoneId: string): void {
  if (orchardId === SYNTHETIC_ORCHARD_A) {
    zonesA = zonesA.filter((z) => z.id !== zoneId);
  } else {
    zonesB = zonesB.filter((z) => z.id !== zoneId);
  }
}
