import { describe, expect, it } from 'vitest';
import type { SafeInputCampaignDetailResponse as SafeInputCampaignDetailDto } from '@api/models';
import { createDetailEnvelope } from '../testing/notification-safe-envelope.test-support';
import {
  createCampaignItem,
  createInputCampaignBranch,
} from '../testing/notification-input-campaign.test-support';
import { resolveInputCampaignBranch } from './input-campaign-branch.resolver';

describe('input-campaign-branch.resolver', () => {
  it.each(['OrchardOwner', 'CooperativeRepresentative'])(
    'resolves valid InputCampaign branch for %s with exact payload and identity',
    (role) => {
      const branch = createInputCampaignBranch('campaign-100');
      const detail = createDetailEnvelope(
        'InputCampaign',
        'campaign-100',
        'Active',
        'Campaign Title',
        {
          inputCampaign: branch,
        },
      );
      const result = resolveInputCampaignBranch(
        'Available',
        detail,
        role,
        'InputCampaign',
        'campaign-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InputCampaign') {
        expect(result.recordType).toBe('InputCampaign');
        expect(result.recordId).toBe('campaign-100');
        expect(result.status).toBe('Active');
        expect(result.title).toBe('Campaign Title');
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    },
  );

  it('denies valid InputCampaign branch for unauthorized role (fail closed)', () => {
    const branch = createInputCampaignBranch('campaign-100');
    const detail = createDetailEnvelope(
      'InputCampaign',
      'campaign-100',
      'Active',
      'Campaign Title',
      {
        inputCampaign: branch,
      },
    );
    expect(
      resolveInputCampaignBranch(
        'Available',
        detail,
        'SystemAdmin',
        'InputCampaign',
        'campaign-100',
      ),
    ).toBeNull();
  });

  it('returns null when inputCampaign branch is absent from detail envelope', () => {
    const detail = createDetailEnvelope(
      'InputCampaign',
      'campaign-100',
      'Active',
      'Campaign Title',
      {
        inputCampaign: undefined,
      },
    );
    expect(
      resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      ),
    ).toBeNull();
  });

  it('returns null when inputCampaign branch is explicitly null on detail envelope', () => {
    const detail = createDetailEnvelope(
      'InputCampaign',
      'campaign-100',
      'Active',
      'Campaign Title',
      {
        inputCampaign: null,
      },
    );
    expect(
      resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      ),
    ).toBeNull();
  });

  it('returns null when inputCampaign inner ID mismatches expectedReferenceId', () => {
    const branch = createInputCampaignBranch('campaign-different');
    const detail = createDetailEnvelope(
      'InputCampaign',
      'campaign-100',
      'Active',
      'Campaign Title',
      {
        inputCampaign: branch,
      },
    );
    expect(
      resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      ),
    ).toBeNull();
  });

  it('returns null when inputCampaign outer recordId mismatches expectedReferenceId', () => {
    const branch = createInputCampaignBranch('campaign-100');
    const detail = createDetailEnvelope(
      'InputCampaign',
      'campaign-other',
      'Active',
      'Campaign Title',
      {
        inputCampaign: branch,
      },
    );
    expect(
      resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      ),
    ).toBeNull();
  });

  describe('items state distinctions and zero/null field preservation on InputCampaign DTO', () => {
    it('preserves actual property absence of items and server-authoritative itemsCount', () => {
      const branch: SafeInputCampaignDetailDto = {
        campaignName: 'Spring Campaign Without Items Key',
        endDate: '2026-03-31T23:59:59Z',
        id: 'campaign-100',
        itemsCount: 5,
        startDate: '2026-01-01T00:00:00Z',
        status: 'Active',
      };
      expect('items' in branch).toBe(false);

      const detail = createDetailEnvelope('InputCampaign', 'campaign-100', 'Active', 'Title', {
        inputCampaign: branch,
      });
      const result = resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InputCampaign') {
        expect('items' in result.payload).toBe(false);
        expect(result.payload.itemsCount).toBe(5);
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });

    it('preserves explicit null items and server-authoritative itemsCount', () => {
      const branch = createInputCampaignBranch('campaign-100', {
        items: null,
        itemsCount: 3,
      });
      const detail = createDetailEnvelope('InputCampaign', 'campaign-100', 'Active', 'Title', {
        inputCampaign: branch,
      });
      const result = resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InputCampaign') {
        expect(result.payload.items).toBeNull();
        expect(result.payload.itemsCount).toBe(3);
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });

    it('preserves empty array items and server-authoritative itemsCount independent of array length', () => {
      const branch = createInputCampaignBranch('campaign-100', {
        items: [],
        itemsCount: 7,
      });
      const detail = createDetailEnvelope('InputCampaign', 'campaign-100', 'Active', 'Title', {
        inputCampaign: branch,
      });
      const result = resolveInputCampaignBranch(
        'Available',
        detail,
        'OrchardOwner',
        'InputCampaign',
        'campaign-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InputCampaign') {
        expect(result.payload.items).toEqual([]);
        expect(result.payload.itemsCount).toBe(7);
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });

    it('preserves all six quantity zeros on nested item and null dates with deep equality', () => {
      const zeroItem = createCampaignItem('item-zero', {
        allocatedQuantity: 0,
        confirmedReceivedQuantity: 0,
        handedOverQuantity: 0,
        purchasedQuantity: 0,
        requestedQuantity: 0,
        supplierReceivedQuantity: 0,
      });
      const branch = createInputCampaignBranch('campaign-100', {
        endDate: null,
        items: [zeroItem],
        itemsCount: 0,
        startDate: null,
      });
      const detail = createDetailEnvelope('InputCampaign', 'campaign-100', 'Active', 'Title', {
        inputCampaign: branch,
      });
      const result = resolveInputCampaignBranch(
        'Available',
        detail,
        'CooperativeRepresentative',
        'InputCampaign',
        'campaign-100',
      );

      expect(result).not.toBeNull();
      if (result?.recordType === 'InputCampaign') {
        expect(result.payload.startDate).toBeNull();
        expect(result.payload.endDate).toBeNull();
        expect(result.payload.itemsCount).toBe(0);
        const item = result.payload.items?.[0];
        expect(item?.allocatedQuantity).toBe(0);
        expect(item?.confirmedReceivedQuantity).toBe(0);
        expect(item?.handedOverQuantity).toBe(0);
        expect(item?.purchasedQuantity).toBe(0);
        expect(item?.requestedQuantity).toBe(0);
        expect(item?.supplierReceivedQuantity).toBe(0);
        expect(result.payload).toEqual(branch);
      } else {
        throw new Error('Unexpected branch variant in test assertion');
      }
    });
  });
});
