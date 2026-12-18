import { convertToParamMap } from '@angular/router';
import {
  campaignRequest,
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
  validCampaignQuery,
} from './campaign-query.util';
describe('campaign query URL restoration', () => {
  it('restores defaults and omits empty filters', () => {
    expect(readCampaignQuery(convertToParamMap({}))).toEqual(defaultCampaignQuery());
    expect(campaignRequest(defaultCampaignQuery())).toEqual({ pageNumber: 1, pageSize: 25 });
  });
  it.each(['12', '25', '50'])('round trips valid filters at page size %s', (size) => {
    const result = readCampaignQuery(
      convertToParamMap({
        PageNumber: '3',
        PageSize: size,
        SearchTerm: ' NPK ',
        Status: 'Open',
        Mode: 'QuantityLimitedOffer',
      }),
    );
    expect(result?.searchTerm).toBe('NPK');
    if (!result) throw new Error('Expected valid query');
    expect(campaignRequest(result)).toEqual({
      pageNumber: 3,
      pageSize: Number(size),
      searchTerm: 'NPK',
      status: 'Open',
      mode: 'QuantityLimitedOffer',
    });
    expect(readCampaignQuery(convertToParamMap(campaignUrlQuery(result)))).toEqual(result);
  });
  it.each([
    { PageNumber: '0' },
    { PageNumber: '01' },
    { PageNumber: '1.5' },
    { PageNumber: '999999999999' },
    { PageSize: '20' },
    { Status: 'Unknown' },
    { Mode: 'Other' },
    { SearchTerm: 'x'.repeat(101) },
    { PageNumber: ['1', '2'] },
  ])('rejects invalid query %j', (params) => {
    expect(readCampaignQuery(convertToParamMap(params))).toBeNull();
  });
  it('rejects overflowing offsets without clamping', () => {
    expect(validCampaignQuery({ ...defaultCampaignQuery(), pageNumber: 85899348 })).toBe(false);
    expect(validCampaignQuery({ ...defaultCampaignQuery(), pageNumber: 85899346 })).toBe(true);
  });
});
