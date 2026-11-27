import { describe, expect, it, vi } from 'vitest';
import {
  allocationWarningLabel,
  collectPages,
  contractItemLabel,
  contractStatusLabel,
  contractStatusSeverity,
  labelOf,
  lotStatusLabel,
  lotStatusSeverity,
  progressPercent,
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

  it('rejects an incomplete list instead of silently returning the page bound', async () => {
    const fetch = vi.fn((page: number) =>
      Promise.resolve({ items: [page], metadata: meta(page, true) }),
    );
    await expect(collectPages(fetch, 3)).rejects.toThrow(
      'The list exceeds the supported page limit.',
    );
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('labels lookup records and falls back to a dash', () => {
    const options = [{ id: 'a', label: 'Kg', active: true }];
    expect(labelOf(options, 'a')).toBe('Kg');
    expect(labelOf(options, 'b')).toBe('—');
    expect(labelOf(options, null)).toBe('—');
  });

  it('labels contract items from catalogs and grade', () => {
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
      grade: 'A',
      requiredQuantity: 1,
      agreedUnitPrice: 1,
      deliveryDeadline: '2026-12-01',
      quantityDeliveredToBuyer: 0,
    };
    expect(contractItemLabel(item, lookups)).toBe('Mango · Cat Chu · A · Q · 2026-12-01 · i');
    expect(contractItemLabel({ ...item, varietyId: null, grade: null }, lookups)).toBe(
      'Mango · Q · 2026-12-01 · i',
    );
    expect(contractItemLabel(undefined, lookups)).toBe('—');
  });

  it('maps statuses to labels and severities', () => {
    expect(contractStatusLabel('Open')).toBe('Contract open');
    expect(contractStatusSeverity('Completed')).toBe('success');
    expect(contractStatusLabel('Other')).toBe('Unknown status');
    expect(supplyStatusLabel('Published')).toBe('Published');
    expect(supplyStatusSeverity('Draft')).toBe('secondary');
    expect(lotStatusLabel('Delivered')).toBe('Awaiting inspection');
    expect(lotStatusSeverity('Delivered')).toBe('warn');
    expect(lotStatusSeverity(undefined)).toBe('secondary');
  });

  it('bounds progress percentages', () => {
    expect(progressPercent(50, 200)).toBe(25);
    expect(progressPercent(300, 200)).toBe(100);
    expect(progressPercent(5, 0)).toBe(0);
  });

  it('maps allocation warnings', () => {
    expect(allocationWarningLabel('ContractAllocation.BelowTarget')).toContain('below');
    expect(allocationWarningLabel('ContractAllocation.AboveCommitment')).toContain('more');
    expect(allocationWarningLabel('X')).toBe('The allocation plan has a warning.');
  });
});
