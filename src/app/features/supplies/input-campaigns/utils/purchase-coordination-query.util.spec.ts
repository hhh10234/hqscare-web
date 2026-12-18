import { convertToParamMap } from '@angular/router';
import {
  coordinationUrlQuery,
  defaultCoordinationQuery,
  readCoordinationQuery,
} from './purchase-coordination-query.util';
const id = '11111111-1111-4111-8111-111111111111';
describe('independent cooperative query state', () => {
  it('isolates defaults, supports all page sizes and preserves filters by namespace', () => {
    expect(readCoordinationQuery(convertToParamMap({ PageNumber: '99' }), 'Summary')).toEqual(
      defaultCoordinationQuery(),
    );
    for (const size of [12, 25, 50]) {
      const value = readCoordinationQuery(
        convertToParamMap({
          DemandPageNumber: '2',
          DemandPageSize: String(size),
          DemandCampaignItemId: id,
          DemandTargetOrchardId: id,
        }),
        'Demand',
      );
      expect(value).toEqual({
        pageNumber: 2,
        pageSize: size,
        campaignItemId: id,
        targetOrchardId: id,
      });
      if (!value) throw new Error('Missing query');
      expect(
        readCoordinationQuery(convertToParamMap(coordinationUrlQuery(value, 'Demand')), 'Demand'),
      ).toEqual(value);
    }
    expect(coordinationUrlQuery(defaultCoordinationQuery(), 'Allocation')).toEqual({
      AllocationPageNumber: '1',
      AllocationPageSize: '25',
      AllocationCampaignItemId: null,
      AllocationTargetOrchardId: null,
    });
  });
  it.each([
    { DemandPageNumber: '0' },
    { DemandPageNumber: '1.1' },
    { DemandPageNumber: '999999999999999999999' },
    { DemandPageNumber: '2147483647' },
    { DemandPageSize: '20' },
    { DemandCampaignItemId: 'bad' },
    { DemandTargetOrchardId: 'bad' },
    { DemandPageNumber: ['1', '2'] },
    { DemandPageSize: ['25', '50'] },
    { DemandCampaignItemId: [id, id] },
    { DemandTargetOrchardId: [id, id] },
  ])('rejects malformed query %j', (params) =>
    expect(readCoordinationQuery(convertToParamMap(params), 'Demand')).toBeNull(),
  );
  it('rejects unsupported orchard filtering on the summary projection', () =>
    expect(
      readCoordinationQuery(convertToParamMap({ SummaryTargetOrchardId: id }), 'Summary'),
    ).toBeNull());
});
