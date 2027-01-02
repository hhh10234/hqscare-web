import { describe, expect, it } from 'vitest';
import { cooperativeStatusKey, hasCooperativeNameSubtitle } from './cooperative-presentation.util';

describe('cooperative contextual presentation', () => {
  it.each([
    ['InputCampaign', 'Draft', 'Draft'],
    ['InputCampaign', 'Open', 'Campaign accepting registrations'],
    ['InputCampaign', 'RegistrationClosed', 'Registration closed'],
    ['InputCampaign', 'Purchased', 'Purchased'],
    ['ActiveCampaigns', 'Purchased', 'Purchased'],
    ['OutputContract', 'Open', 'Contract open for deliveries'],
    ['OutputContracts', 'Open', 'Contract open for deliveries'],
    ['OutputContract', 'Completed', 'Completed'],
    ['OutputContract', 'ClosedShort', 'Contract closed with a shortfall'],
    ['OutputContract', 'Cancelled', 'Cancelled'],
    ['SupplementaryRequest', 'Open', 'Supplementary request open'],
    ['OpenSupplementaryRequests', 'Closed', 'Closed'],
    ['SeasonProductionSummary', 'Published', 'Already published'],
    ['PublishedSummaries', 'Published', 'Already published'],
    ['ItemDemands', 'Active', 'Demand being tracked'],
    ['UnpublishedOrchards', 'Unshared', 'No published summaries'],
  ])('maps %s / %s without generic status collisions', (context, status, expected) => {
    expect(cooperativeStatusKey(status, context)).toBe(expected);
  });

  it.each([
    ['SupplementaryRequest', 'Pending'],
    ['OutputContract', 'Rejected'],
    ['InputCampaign', 'Active'],
    ['InputCampaign', 'Registration closed'],
    ['OutputContract', 'open'],
    ['SeasonProductionSummary', 'Completed'],
    ['ItemDemands', 'Purchased'],
    ['UnpublishedOrchards', 'Open'],
    ['CareTask', 'Completed'],
    [null, 'Open'],
    ['OutputContract', null],
    ['OutputContract', undefined],
  ])('keeps unsupported %s / %s neutral', (context, status) => {
    expect(cooperativeStatusKey(status, context)).toBe('Technical status unavailable');
  });

  it('only permits subtitles known to contain names rather than generated English metadata', () => {
    expect(hasCooperativeNameSubtitle('OutputContracts')).toBe(true);
    expect(hasCooperativeNameSubtitle('PublishedSummaries')).toBe(true);
    expect(hasCooperativeNameSubtitle('ItemDemands')).toBe(true);
    expect(hasCooperativeNameSubtitle('ActiveCampaigns')).toBe(false);
    expect(hasCooperativeNameSubtitle('OpenSupplementaryRequests')).toBe(false);
    expect(hasCooperativeNameSubtitle('UnpublishedOrchards')).toBe(false);
  });
});
