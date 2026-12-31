import { describe, expect, it, vi } from 'vitest';
import {
  OutputContractItemResponse as OutputContractItemDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import {
  needsSupplyRequestUpdate,
  termsChangedItemIds,
  allocationWarningLabel,
  collectPages,
  contractItemLabel,
  contractStatusLabel,
  contractStatusSeverity,
  isAfterExpiry,
  labelOf,
  lotStatusLabel,
  lotStatusSeverity,
  progressPercent,
  massUnits,
  shortLabelOf,
  supplementaryStatusLabel,
  supplementaryStatusSeverity,
  supplyStatusLabel,
  supplyStatusSeverity,
} from './contract-format.util';

const meta = (pageNumber: number, hasNextPage: boolean) => ({
  pageNumber,
  pageSize: 1,
  totalCount: 3,
  totalPages: 3,
  hasPreviousPage: pageNumber > 1,
  hasNextPage,
});

describe('contract-format.util', () => {
  it('collects pages until the backend reports no next page', async () => {
    const fetch = vi.fn((page: number) =>
      Promise.resolve({ items: [page], metadata: meta(page, page < 2) }),
    );
    await expect(collectPages(fetch)).resolves.toEqual([1, 2]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('reports an incomplete list instead of returning only its first pages', async () => {
    const fetch = vi.fn((page: number) =>
      Promise.resolve({ items: [page], metadata: meta(page, true) }),
    );
    await expect(collectPages(fetch, 3)).rejects.toThrow(
      'The list is too long to load completely. Contact the system administrator.',
    );
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('returns a list whose last page is exactly the page bound', async () => {
    const fetch = vi.fn((page: number) =>
      Promise.resolve({ items: [page], metadata: meta(page, page < 3) }),
    );
    await expect(collectPages(fetch, 3)).resolves.toEqual([1, 2, 3]);
  });

  it('labels lookup records and falls back to a dash', () => {
    const options = [{ id: 'a', label: 'Kg', active: true }];
    expect(labelOf(options, 'a')).toBe('Kg');
    expect(labelOf(options, 'b')).toBe('—');
    expect(labelOf(options, null)).toBe('—');
  });

  it('uses the compact unit label next to quantities and falls back to the full label', () => {
    const options = [
      { id: 'kg', label: 'Kilôgam (KG)', active: true, shortLabel: 'KG' },
      { id: 'box', label: 'Thùng', active: true },
    ];
    expect(shortLabelOf(options, 'kg')).toBe('KG');
    expect(shortLabelOf(options, 'box')).toBe('Thùng');
    expect(shortLabelOf(options, 'missing')).toBe('');
    expect(shortLabelOf(options, undefined)).toBe('');
  });

  it('offers only active units of mass, and keeps the unit an item already uses', () => {
    const units = [
      { id: 'kg', label: 'Kilogram', active: true, shortLabel: 'KG' },
      { id: 'ta', label: 'Quintal', active: false, shortLabel: 'TA' },
      { id: 'box', label: 'Box', active: true, shortLabel: 'THUNG' },
    ];
    expect(massUnits(units).map((u) => u.id)).toEqual(['kg']);
    expect(massUnits(units, 'box').map((u) => u.id)).toEqual(['kg', 'box']);
  });

  it('compares a deadline with the expiry date by calendar day', () => {
    const expiry = new Date(2026, 11, 31);
    expect(isAfterExpiry(new Date(2026, 11, 31, 23), expiry)).toBe(false);
    expect(isAfterExpiry(new Date(2027, 0, 1), expiry)).toBe(true);
    expect(isAfterExpiry(null, expiry)).toBe(false);
  });

  it('labels contract items from catalogs, and by criteria when two items share a variety', () => {
    const lookups = {
      units: [],
      fruitTypes: [{ id: 'f', label: 'Mango', active: true }],
      varieties: [{ id: 'v', label: 'Cat Chu', active: true, parentId: 'f' }],
      orchards: [],
    };
    const item = {
      id: 'i',
      fruitTypeId: 'f',
      varietyId: 'v',
      unitId: 'u',
      qualityCriteria: 'Q',
      requiredQuantity: 1,
      agreedUnitPrice: 1,
      deliveryDeadline: '2026-12-01',
      quantityDeliveredToBuyer: 0,
      tolerancePercent: 0,
      deliveryTranches: [],
    };
    expect(contractItemLabel(item, lookups)).toBe('Mango · Cat Chu');
    expect(contractItemLabel({ ...item, varietyId: null }, lookups)).toBe('Mango');
    const long = { ...item, id: 'i2', qualityCriteria: 'x'.repeat(41) };
    expect(contractItemLabel(item, lookups, [item, long])).toBe('Mango · Cat Chu · Q');
    expect(contractItemLabel(long, lookups, [item, long])).toBe(
      `Mango · Cat Chu · ${'x'.repeat(39)}…`,
    );
    expect(contractItemLabel(item, lookups, [item, { ...long, varietyId: null }])).toBe(
      'Mango · Cat Chu',
    );
    expect(contractItemLabel(undefined, lookups)).toBe('—');
  });

  it('maps statuses to labels and severities', () => {
    expect(contractStatusLabel('Open')).toBe('Contract open');
    expect(contractStatusSeverity('Completed')).toBe('success');
    expect(contractStatusLabel('Other')).toBe('Unknown status');
    expect(supplyStatusLabel('Published')).toBe('Published');
    expect(supplyStatusSeverity('Draft')).toBe('secondary');
    expect(lotStatusLabel('Delivered')).toBe('Awaiting receipt');
    expect(lotStatusLabel('Received')).toBe('Awaiting inspection');
    expect(lotStatusSeverity('Received')).toBe('info');
    expect(lotStatusSeverity('Delivered')).toBe('warn');
    expect(lotStatusSeverity(undefined)).toBe('secondary');
  });

  it('maps ended contract, closed request and supplementary statuses', () => {
    expect(contractStatusLabel('ClosedShort')).toBe('Contract closed short');
    expect(contractStatusSeverity('ClosedShort')).toBe('warn');
    expect(contractStatusLabel('Cancelled')).toBe('Contract cancelled');
    expect(contractStatusSeverity('Cancelled')).toBe('danger');
    expect(supplyStatusLabel('Closed')).toBe('Closed');
    expect(supplyStatusSeverity('Closed')).toBe('secondary');
    expect(supplementaryStatusLabel('Open')).toBe('Open request');
    expect(supplementaryStatusSeverity('Open')).toBe('info');
    expect(supplementaryStatusLabel('Closed')).toBe('Closed');
    expect(supplementaryStatusSeverity('Closed')).toBe('secondary');
    expect(supplementaryStatusLabel(undefined)).toBe('Unknown status');
  });

  it('bounds progress percentages', () => {
    expect(progressPercent(50, 200)).toBe(25);
    expect(progressPercent(300, 200)).toBe(100);
    expect(progressPercent(5, 0)).toBe(0);
  });

  it('maps allocation warnings', () => {
    expect(allocationWarningLabel('ContractAllocation.BelowTarget')).toContain('below');
    expect(allocationWarningLabel('ContractAllocation.AboveCommitment')).toContain('more');
    expect(allocationWarningLabel('ContractAllocation.AboveTarget')).toContain('tolerance');
    expect(allocationWarningLabel('X')).toBe('The allocation plan has a warning.');
  });
});

describe('supply request reminder after a contract amendment', () => {
  const item: OutputContractItemDto = {
    id: 'i1',
    fruitTypeId: 'f',
    varietyId: null,
    unitId: 'u',
    qualityCriteria: 'Grade A',
    requiredQuantity: 100,
    agreedUnitPrice: 50000,
    deliveryDeadline: '2099-12-31',
    quantityDeliveredToBuyer: 0,
    tolerancePercent: 0,
    deliveryTranches: [],
  };
  const other: OutputContractItemDto = { ...item, id: 'i2' };

  it('lists items whose criteria or required quantity changed', () => {
    const after = [
      { ...item, qualityCriteria: 'Grade A+' },
      { ...other, agreedUnitPrice: 1, deliveryDeadline: '2099-12-30' },
    ];
    expect([...termsChangedItemIds([item, other], after)]).toEqual(['i1']);
    expect([...termsChangedItemIds([item], [{ ...item, requiredQuantity: 90 }])]).toEqual(['i1']);
    expect(termsChangedItemIds([item], [{ ...item, qualityCriteria: ' Grade A ' }]).size).toBe(0);
  });

  it('reminds only when a published or closed request of this contract carries a changed item', () => {
    const request = (
      status: SupplyRequestDetailDto['status'],
      contractItemId: string,
      outputContractId = 'c',
    ): SupplyRequestDetailDto => ({
      id: 'r',
      outputContractId,
      requestCode: 'SR-01',
      status,
      publishedDate: null,
      notes: null,
      rowVersion: 'AAAAAAAAB9E=',
      items: [
        {
          id: 'sri',
          contractItemId,
          quantityNeeded: 1,
          qualityCriteria: 'Grade A',
          termsVersion: 1,
          responseDeadline: '2099-12-01',
          deliveryDeadline: '2099-12-31',
          fruitTypeId: 'f',
          fruitTypeName: 'Mango',
          varietyId: null,
          varietyName: null,
          unitId: 'u',
          unitName: 'kg',
          unitCode: 'KG',
          memberPurchasePrice: null,
        },
      ],
    });
    const changed = new Set(['i1']);
    expect(needsSupplyRequestUpdate(changed, 'c', [request('Published', 'i1')])).toBe(true);
    expect(needsSupplyRequestUpdate(changed, 'c', [request('Closed', 'i1')])).toBe(true);
    expect(needsSupplyRequestUpdate(changed, 'c', [request('Draft', 'i1')])).toBe(false);
    expect(needsSupplyRequestUpdate(changed, 'c', [request('Published', 'i2')])).toBe(false);
    expect(needsSupplyRequestUpdate(changed, 'c', [request('Published', 'i1', 'x')])).toBe(false);
    expect(needsSupplyRequestUpdate(new Set(), 'c', [request('Published', 'i1')])).toBe(false);
  });
});
