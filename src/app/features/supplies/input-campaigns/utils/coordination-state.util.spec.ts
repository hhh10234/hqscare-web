import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import {
  canEditDemand,
  canPublishCampaign,
  canConfirmPurchase,
  canSetAllocations,
} from './coordination-state.util';
const campaign: CampaignDetailDto = {
  id: 'c',
  campaignName: 'Round',
  campaignCode: 'IC-' + 'A'.repeat(32),
  registrationStartDate: null,
  expectedDeliveryDate: null,
  mode: 'DemandCollection',
  storedStatus: 'Draft',
  effectiveStatus: 'Draft',
  registrationDeadline: '2026-11-13',
  serverBusinessDate: '2026-11-12',
  supplierArrangement: 'Supplier',
  notes: null,
  deliveryWindowNote: null,
  version: 'opaque',
};
const orchard: OrchardMapDto = {
  orchardId: 'o',
  orchardName: 'Orchard',
  status: 'Active',
  hasBoundary: false,
  boundary: null,
  positions: [],
  rows: [],
  zones: [],
  truncatedLayers: [],
};
describe('server-authoritative coordination eligibility', () => {
  it('opens demand only from the server start day, preserving legacy null and deadline closure', () => {
    const open = {
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'Open',
    } satisfies CampaignDetailDto;
    expect(canEditDemand({ ...open, registrationStartDate: '2026-11-13' }, orchard)).toBe(false);
    expect(canEditDemand({ ...open, registrationStartDate: '2026-11-12' }, orchard)).toBe(true);
    expect(canEditDemand({ ...open, registrationStartDate: '2026-11-11' }, orchard)).toBe(true);
    expect(canEditDemand({ ...open, registrationStartDate: null }, orchard)).toBe(true);
    expect(canEditDemand({ ...open, registrationStartDate: 'invalid' }, orchard)).toBe(false);
    expect(canEditDemand({ ...open, registrationStartDate: '2026-02-30' }, orchard)).toBe(false);
    expect(
      canEditDemand(
        { ...open, registrationStartDate: '2026-11-01', serverBusinessDate: '2026-11-14' },
        orchard,
      ),
    ).toBe(false);
    expect(
      canEditDemand(
        { ...open, registrationStartDate: '2026-11-01', effectiveStatus: 'RegistrationClosed' },
        orchard,
      ),
    ).toBe(false);
  });
  it('allows publication only after server day with at least one item', () => {
    expect(canPublishCampaign(campaign, 1)).toBe(true);
    expect(canPublishCampaign(campaign, 0)).toBe(false);
    expect(canPublishCampaign({ ...campaign, registrationDeadline: '2026-11-12' }, 1)).toBe(false);
    expect(canPublishCampaign({ ...campaign, storedStatus: 'Open' }, 1)).toBe(false);
    expect(canPublishCampaign({ ...campaign, effectiveStatus: 'Open' }, 1)).toBe(false);
    expect(canPublishCampaign({ ...campaign, serverBusinessDate: 'invalid' }, 1)).toBe(false);
    expect(canPublishCampaign({ ...campaign, registrationDeadline: '2026-02-30' }, 1)).toBe(false);
  });
  it('allows demand on the server deadline, including active orchards without boundary', () => {
    const open = {
      ...campaign,
      effectiveStatus: 'Open',
      storedStatus: 'Open',
      registrationDeadline: '2026-11-12',
    } satisfies CampaignDetailDto;
    expect(canEditDemand(open, orchard)).toBe(true);
    expect(canEditDemand({ ...open, registrationDeadline: '2026-11-11' }, orchard)).toBe(false);
    expect(canEditDemand({ ...open, effectiveStatus: 'RegistrationClosed' }, orchard)).toBe(false);
    expect(canEditDemand(open, { ...orchard, status: 'Inactive' })).toBe(false);
    expect(canEditDemand({ ...open, serverBusinessDate: 'bad' }, orchard)).toBe(false);
    expect(canEditDemand({ ...open, registrationDeadline: 'bad' }, orchard)).toBe(false);
  });
});

describe('purchase and allocation eligibility from server state', () => {
  it('permits only closed registration strictly after the deadline', () => {
    const closed = {
      ...campaign,
      storedStatus: 'Open',
      effectiveStatus: 'RegistrationClosed',
      registrationDeadline: '2026-11-11',
    } satisfies CampaignDetailDto;
    expect(canConfirmPurchase(closed)).toBe(true);
    expect(canConfirmPurchase({ ...closed, storedStatus: 'RegistrationClosed' })).toBe(true);
    for (const changes of [
      { registrationDeadline: '2026-11-12' },
      { registrationDeadline: '2026-11-13' },
      { registrationDeadline: 'invalid' },
      { serverBusinessDate: 'invalid' },
      { effectiveStatus: 'Open' },
      { storedStatus: 'Draft' },
      { storedStatus: 'Purchased' },
    ] satisfies Partial<CampaignDetailDto>[])
      expect(canConfirmPurchase({ ...closed, ...changes })).toBe(false);
    expect(
      canSetAllocations({ ...closed, storedStatus: 'Purchased', effectiveStatus: 'Purchased' }),
    ).toBe(true);
    expect(canSetAllocations(closed)).toBe(false);
    expect(canSetAllocations({ ...closed, storedStatus: 'Purchased' })).toBe(false);
    expect(canSetAllocations({ ...closed, effectiveStatus: 'Purchased' })).toBe(false);
  });
});
