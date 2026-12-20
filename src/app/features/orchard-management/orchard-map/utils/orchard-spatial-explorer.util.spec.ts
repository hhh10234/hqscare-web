import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  buildOrchardMapObjectSearchParams,
  buildSpatialSummaryParams,
  extractSearchResultPoints,
  hasAnyMapSearchCriterion,
  mapLocateCriteriaToSearchFilter,
  parseSpatialExplorerError,
  toZoneLookupOptionsFromZones,
} from './orchard-spatial-explorer.util';

describe('orchard-spatial-explorer.util', () => {
  const orchardId = '11111111-1111-4111-8111-111111111111';
  const zoneId = '22222222-2222-4222-8222-222222222222';
  const rowId = '33333333-3333-4333-8333-333333333333';
  const fruitTypeId = '44444444-4444-4444-8444-444444444444';
  const varietyId = '55555555-5555-4555-8555-555555555555';

  it('builds spatial-summary query params with includeRowBreakdown=true and never emits legacy fruitType key', () => {
    const params = buildSpatialSummaryParams(orchardId, {
      zoneId: `  ${zoneId}  `,
      fruitTypeId: ` ${fruitTypeId} `,
      varietyId: '   ',
    });

    expect(params).toEqual({
      orchardId,
      includeRowBreakdown: true,
      zoneId,
      fruitTypeId,
    });
    expect(Object.prototype.hasOwnProperty.call(params, 'fruitType')).toBe(false);
  });

  it('requires at least one search criterion beyond ObjectTypes (OrchardMap.SearchTerm.Required)', () => {
    expect(
      hasAnyMapSearchCriterion({
        searchTerm: '   ',
        zoneId: null,
        rowId: null,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Zone', 'Row'],
      }),
    ).toBe(false);

    expect(
      hasAnyMapSearchCriterion({
        searchTerm: '   ',
        zoneId: null,
        rowId: null,
        fruitTypeId,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Plant'],
      }),
    ).toBe(true);

    expect(
      hasAnyMapSearchCriterion({
        searchTerm: '',
        zoneId: null,
        rowId: null,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: true,
        lifecycleStatuses: [],
        objectTypes: ['Position'],
      }),
    ).toBe(true);
  });

  it('maps SpatialLocateCriteriaDto verbatim without leaking active summary fruitTypeId/varietyId onto physical locate items', () => {
    const physicalZoneCriteria = mapLocateCriteriaToSearchFilter({
      zoneId,
      rowId: null,
      fruitTypeId: null,
      varietyId: null,
      isEmptyPosition: null,
      lifecycleStatuses: [],
      objectTypes: ['Zone', 'Row', 'Position', 'Plant'],
    });
    expect(physicalZoneCriteria).toEqual({
      searchTerm: '',
      zoneId,
      rowId: null,
      fruitTypeId: null,
      varietyId: null,
      isEmptyPosition: null,
      lifecycleStatuses: [],
      objectTypes: ['Zone', 'Row', 'Position', 'Plant'],
    });

    const emptyPositionCriteria = mapLocateCriteriaToSearchFilter({
      zoneId,
      rowId: null,
      fruitTypeId: undefined,
      varietyId: null,
      isEmptyPosition: true,
      lifecycleStatuses: [],
      objectTypes: ['Position'],
    });
    expect(buildOrchardMapObjectSearchParams(emptyPositionCriteria)).toEqual({
      ZoneId: zoneId,
      IsEmptyPosition: true,
      ObjectTypes: ['Position'],
    });

    const deadPlantCriteria = mapLocateCriteriaToSearchFilter({
      zoneId,
      rowId: null,
      fruitTypeId,
      varietyId,
      isEmptyPosition: false,
      lifecycleStatuses: ['Dead'],
      objectTypes: ['Plant'],
    });
    expect(buildOrchardMapObjectSearchParams(deadPlantCriteria)).toEqual({
      ZoneId: zoneId,
      FruitTypeId: fruitTypeId,
      VarietyId: varietyId,
      IsEmptyPosition: false,
      LifecycleStatuses: ['Dead'],
      ObjectTypes: ['Plant'],
    });
  });

  it('maps ZoneDto names cleanly and extracts valid finite Lon/Lat coordinates from search results', () => {
    expect(
      toZoneLookupOptionsFromZones([
        { id: zoneId, zoneName: '  Zone Alpha  ' },
        { id: '', zoneName: 'Ignored' },
      ]),
    ).toEqual([{ id: zoneId, name: 'Zone Alpha', label: 'Zone Alpha' }]);

    const points = extractSearchResultPoints({
      hasBoundary: true,
      truncatedTypes: [],
      zones: [
        {
          id: zoneId,
          zoneName: 'Zone Alpha',
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [106.6, 10.7],
                [106.61, 10.71],
              ],
            ],
          },
        },
      ],
      rows: [
        {
          id: rowId,
          zoneId,
          zoneName: 'Zone Alpha',
          rowName: 'Row 1',
          line: {
            type: 'LineString',
            coordinates: [
              [106.602, 10.702],
              [999, 10.702],
            ],
          },
        },
      ],
      positions: [
        {
          id: 'p1',
          zoneId,
          zoneName: 'Zone Alpha',
          rowId,
          rowName: 'Row 1',
          positionCode: 1,
          currentPlant: null,
          location: { type: 'Point', coordinates: [106.605, 10.705] },
        },
      ],
      plants: [
        {
          id: 'pl1',
          zoneId,
          zoneName: 'Zone Alpha',
          rowId,
          rowName: 'Row 1',
          positionId: 'p2',
          positionCode: 2,
          varietyId,
          varietyName: 'Ri6',
          lifecycleStatus: 'Active',
          plantingDate: '2026-01-01',
          statusEffectiveDate: '2026-01-01',
          location: { type: 'Point', coordinates: [106.606, 10.706] },
        },
      ],
    });

    expect(points).toEqual([
      [106.6, 10.7],
      [106.61, 10.71],
      [106.602, 10.702],
      [106.605, 10.705],
      [106.606, 10.706],
    ]);
  });

  it('classifies session discard, orchard not found, forbidden, validation, and generic errors safely', () => {
    expect(parseSpatialExplorerError({ name: 'SessionDiscardedError' }).kind).toBe('discarded');
    expect(
      parseSpatialExplorerError(
        new HttpErrorResponse({
          status: 404,
          error: { errorCode: API_ERROR_CODES.MemberOrchard_NotFoundForOwner },
        }),
      ).kind,
    ).toBe('orchardNotFound');
    expect(parseSpatialExplorerError(new HttpErrorResponse({ status: 403, error: {} })).kind).toBe(
      'forbidden',
    );
    expect(parseSpatialExplorerError(new HttpErrorResponse({ status: 400, error: {} })).kind).toBe(
      'validation',
    );
    expect(parseSpatialExplorerError(new HttpErrorResponse({ status: 500, error: {} })).kind).toBe(
      'error',
    );
  });
});
