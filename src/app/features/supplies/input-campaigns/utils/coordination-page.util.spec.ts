import { validCoordinationPage, sameCoordinationSnapshot } from './coordination-page.util';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
const id = '11111111-1111-4111-8111-111111111111';
const page = {
  items: [{ id }],
  metadata: {
    pageNumber: 1,
    pageSize: 25,
    totalCount: 1,
    totalPages: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};
const campaign: CampaignDetailDto = {
  id,
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  version: 'v',
  mode: 'DemandCollection',
  registrationDeadline: '2026-11-10',
  serverBusinessDate: '2026-11-12',
  effectiveStatus: 'RegistrationClosed',
  storedStatus: 'Open',
  supplierArrangement: 'S',
  notes: null,
  deliveryWindowNote: null,
};
describe('complete coordination pages and authority envelopes', () => {
  it('accepts complete and empty pages without using items.length as total', () => {
    expect(validCoordinationPage(page, 1, 25)).toBe(true);
    expect(
      validCoordinationPage(
        { items: [], metadata: { ...page.metadata, totalCount: 0, totalPages: 0 } },
        1,
        25,
      ),
    ).toBe(true);
    const first = {
      items: Array.from({ length: 25 }, (_, index) => ({
        id: `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`,
      })),
      metadata: { ...page.metadata, totalCount: 26, totalPages: 2, hasNextPage: true },
    };
    expect(validCoordinationPage(first, 1, 25)).toBe(true);
    expect(
      validCoordinationPage(
        {
          ...page,
          metadata: {
            ...page.metadata,
            pageNumber: 2,
            totalCount: 26,
            totalPages: 2,
            hasPreviousPage: true,
          },
        },
        2,
        25,
        new Set(),
        26,
      ),
    ).toBe(true);
  });
  it.each([
    { totalCount: -1 },
    { totalCount: 1.5 },
    { pageNumber: 2 },
    { pageSize: 50 },
    { totalPages: 2 },
    { hasPreviousPage: true },
    { hasNextPage: true },
    { totalCount: 2 },
  ])('rejects incoherent metadata %j', (changes) => {
    expect(
      validCoordinationPage({ ...page, metadata: { ...page.metadata, ...changes } }, 1, 25),
    ).toBe(false);
  });
  it('rejects duplicates, missing rows, invalid IDs and totals changed between pages', () => {
    expect(validCoordinationPage(page, 1, 25, new Set([id]))).toBe(false);
    expect(validCoordinationPage(page, 1, 25, new Set(), 2)).toBe(false);
    expect(validCoordinationPage({ ...page, items: [] }, 1, 25)).toBe(false);
    expect(validCoordinationPage({ ...page, items: [{ id: 'bad' }] }, 1, 25)).toBe(false);
    expect(
      validCoordinationPage(
        { ...page, items: [{ id }, { id }], metadata: { ...page.metadata, totalCount: 2 } },
        1,
        25,
      ),
    ).toBe(false);
  });
  it('compares every authority field while ignoring presentation-only changes', () => {
    expect(sameCoordinationSnapshot(campaign, { ...campaign, campaignName: 'New name' })).toBe(
      true,
    );
    for (const changed of [
      { id: 'other' },
      { version: 'new' },
      { storedStatus: 'Purchased' },
      { effectiveStatus: 'Purchased' },
      { registrationDeadline: '2026-11-11' },
      { registrationStartDate: '2026-11-01' },
      { serverBusinessDate: '2026-11-13' },
    ] satisfies Partial<CampaignDetailDto>[])
      expect(sameCoordinationSnapshot(campaign, { ...campaign, ...changed })).toBe(false);
  });
});
