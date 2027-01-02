import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { InputCampaignBranchView } from './notification-input-campaign-view';
import {
  getFieldRowValue,
  getItemCardQuantityValue,
  querySectionHeading,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type InputCampaignBranch = Extract<ResolvedSafeBranch, { recordType: 'InputCampaign' }>;

describe('InputCampaignBranchView', () => {
  let fixture: ComponentFixture<InputCampaignBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(InputCampaignBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed InputCampaign resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: InputCampaignBranch): HTMLElement {
    fixture = TestBed.createComponent(InputCampaignBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders exact item details and row count when items array is populated', () => {
    const branch: InputCampaignBranch = {
      recordType: 'InputCampaign',
      recordId: 'camp-501',
      status: 'Active',
      title: 'Spring 2026 Fertilizer Campaign',
      payload: {
        id: 'camp-501',
        campaignName: 'Spring 2026 Fertilizer Campaign',
        itemsCount: 2,
        startDate: '2026-02-01',
        endDate: '2026-04-30',
        status: 'Active',
        items: [
          {
            campaignItemId: 'item-1',
            productName: 'Organic NPK 16-16-8',
            unitName: 'Bags',
            requestedQuantity: 101,
            allocatedQuantity: 92,
            purchasedQuantity: 83,
            supplierReceivedQuantity: 74,
            handedOverQuantity: 65,
            confirmedReceivedQuantity: 56,
          },
          {
            campaignItemId: 'item-2',
            productName: 'Bio-Fungicide Solution',
            unitName: 'Liters',
            requestedQuantity: 51,
            allocatedQuantity: 42,
            purchasedQuantity: 33,
            supplierReceivedQuantity: 24,
            handedOverQuantity: 15,
            confirmedReceivedQuantity: 6,
          },
        ],
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Campaign Name')).toBe('Spring 2026 Fertilizer Campaign');
    expect(getFieldRowValue(root, 'Items Count')).toBe('2');
    expect(getFieldRowValue(root, 'Registration start date')).toBe('01/02/2026');
    expect(getFieldRowValue(root, 'End Date')).toBe('30/04/2026');

    const breakdownHeading = querySectionHeading(root, 'Items Breakdown');
    expect(breakdownHeading).not.toBeNull();

    const itemCards = root.querySelectorAll('div.border-t div.p-3');
    expect(itemCards.length).toBe(2);

    const firstCard = itemCards[0];
    expect(firstCard?.textContent).toContain('Organic NPK 16-16-8 (Bags)');
    expect(getItemCardQuantityValue(firstCard, 'Requested')).toBe('101');
    expect(getItemCardQuantityValue(firstCard, 'Allocated')).toBe('92');
    expect(getItemCardQuantityValue(firstCard, 'Purchased')).toBe('83');
    expect(getItemCardQuantityValue(firstCard, 'Supplier Received')).toBe('74');
    expect(getItemCardQuantityValue(firstCard, 'Handed Over')).toBe('65');
    expect(getItemCardQuantityValue(firstCard, 'Confirmed Received')).toBe('56');

    const secondCard = itemCards[1];
    expect(secondCard?.textContent).toContain('Bio-Fungicide Solution (Liters)');
    expect(getItemCardQuantityValue(secondCard, 'Requested')).toBe('51');
    expect(getItemCardQuantityValue(secondCard, 'Allocated')).toBe('42');
    expect(getItemCardQuantityValue(secondCard, 'Purchased')).toBe('33');
    expect(getItemCardQuantityValue(secondCard, 'Supplier Received')).toBe('24');
    expect(getItemCardQuantityValue(secondCard, 'Handed Over')).toBe('15');
    expect(getItemCardQuantityValue(secondCard, 'Confirmed Received')).toBe('6');
  });

  it('shows missing registration information instead of inventing an opening date', () => {
    const root = createView({
      recordType: 'InputCampaign',
      recordId: 'camp-null',
      status: 'Draft',
      title: 'Campaign without dates',
      payload: {
        id: 'camp-null',
        campaignName: 'Campaign without dates',
        itemsCount: 0,
        startDate: null,
        endDate: null,
        status: 'Draft',
        items: [],
      },
    });
    expect(getFieldRowValue(root, 'Registration start date')).toBe('Registration date unavailable');
    expect(root.textContent).not.toContain('Created');
  });

  it('hides items breakdown section when items array is empty but retains summary rows', () => {
    const branch: InputCampaignBranch = {
      recordType: 'InputCampaign',
      recordId: 'camp-502',
      status: 'Draft',
      title: 'Summer Campaign',
      payload: {
        id: 'camp-502',
        campaignName: 'Summer Campaign',
        itemsCount: 0,
        startDate: '2026-06-01',
        endDate: '2026-08-31',
        status: 'Draft',
        items: [],
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Campaign Name')).toBe('Summer Campaign');
    expect(getFieldRowValue(root, 'Items Count')).toBe('0');
    expect(querySectionHeading(root, 'Items Breakdown')).toBeNull();
  });

  it('hides items breakdown section when items is null but retains summary rows', () => {
    const branch: InputCampaignBranch = {
      recordType: 'InputCampaign',
      recordId: 'camp-503',
      status: 'Planned',
      title: 'Autumn Campaign',
      payload: {
        id: 'camp-503',
        campaignName: 'Autumn Campaign',
        itemsCount: 0,
        startDate: '2026-09-01',
        endDate: '2026-11-30',
        status: 'Planned',
        items: null,
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Campaign Name')).toBe('Autumn Campaign');
    expect(querySectionHeading(root, 'Items Breakdown')).toBeNull();
  });

  it('hides items breakdown section when items is omitted but retains summary rows', () => {
    const branch: InputCampaignBranch = {
      recordType: 'InputCampaign',
      recordId: 'camp-504',
      status: 'Planned',
      title: 'Winter Campaign',
      payload: {
        id: 'camp-504',
        campaignName: 'Winter Campaign',
        itemsCount: 0,
        startDate: '2026-12-01',
        endDate: '2027-02-28',
        status: 'Planned',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Campaign Name')).toBe('Winter Campaign');
    expect(querySectionHeading(root, 'Items Breakdown')).toBeNull();
  });
});
