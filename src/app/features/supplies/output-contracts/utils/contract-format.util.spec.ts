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

  it('stops at the page bound even when more pages are reported', async () => {
    const fetch = vi.fn((page: number) =>
      Promise.resolve({ items: [page], metadata: meta(page, true) }),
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
    expect(contractItemLabel(item, lookups)).toBe('Mango · Cat Chu · A');
    expect(contractItemLabel({ ...item, varietyId: null, grade: null }, lookups)).toBe('Mango');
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
    expect(allocationWarningLabel('X')).toBe('The allocation plan has a warning.');
  });
});
