import { describe, expect, it } from 'vitest';
import {
  collectPages,
  isOnOrBefore,
  lotStatusLabel,
  supplementaryStatusLabel,
  supplementaryStatusSeverity,
  lotStatusSeverity,
  productLabel,
  shorten,
  supplyItemOptions,
} from './supply-format.util';

describe('supply-format.util', () => {
  it('reports an incomplete list instead of returning only its first pages', async () => {
    const fetch = (pageNumber: number) =>
      Promise.resolve({
        items: [pageNumber],
        metadata: {
          pageNumber,
          pageSize: 1,
          totalCount: 3,
          totalPages: 3,
          hasPreviousPage: pageNumber > 1,
          hasNextPage: true,
        },
      });
    await expect(collectPages(fetch, 2)).rejects.toThrow(
      'The list is too long to load completely. Contact the system administrator.',
    );
  });

  it('flattens published requests into labelled item options', () => {
    const options = supplyItemOptions([
      {
        id: 'r',
        outputContractId: 'c',
        requestCode: 'SR-01',
        status: 'Published',
        publishedDate: '2026-11-20',
        notes: null,
        rowVersion: 'AAAAAAAAAAE=',
        items: [
          {
            id: 'i',
            contractItemId: 'ci',
            quantityNeeded: 5,
            qualityCriteria: 'Grade A mango',
            termsVersion: 1,
            responseDeadline: '2026-11-30',
            deliveryDeadline: '2026-12-10',
            fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
            fruitTypeName: 'Mango',
            varietyId: null,
            varietyName: null,
            unitId: 'u0000000-0000-4000-8000-00000000000a',
            unitName: 'kg',
            unitCode: 'KG',
            grade: null,
            memberPurchasePrice: null,
          },
        ],
      },
    ]);
    expect(options).toHaveLength(1);
    expect(options[0]?.label).toBe('SR-01 · Mango · kg');
    expect(options[0]?.product).toBe('Mango · kg');
    expect(options[0]?.contractItemId).toBe('ci');
  });

  it('puts the grade in the option label so items of one fruit stay apart', () => {
    const base = {
      contractItemId: 'ci',
      quantityNeeded: 5,
      qualityCriteria: 'Đạt chuẩn',
      responseDeadline: '2026-11-30',
      deliveryDeadline: '2026-12-10',
      fruitTypeId: 'f0000000-0000-4000-8000-00000000000f',
      fruitTypeName: 'Bưởi',
      varietyId: 'v0000000-0000-4000-8000-00000000000b',
      varietyName: 'Da xanh',
      unitId: 'u0000000-0000-4000-8000-00000000000a',
      unitName: 'Kilôgam',
      unitCode: 'KG',
      memberPurchasePrice: null,
      termsVersion: 1,
    };
    const options = supplyItemOptions([
      {
        id: 'r',
        outputContractId: 'c',
        requestCode: 'TB-01',
        status: 'Published',
        publishedDate: '2026-11-20',
        notes: null,
        rowVersion: 'AAAAAAAAAAE=',
        items: [
          { ...base, id: 'i1', grade: 'Loại 1' },
          { ...base, id: 'i2', grade: 'Loại 2' },
          { ...base, id: 'i3', grade: '  ' },
        ],
      },
    ]);
    expect(options.map((o) => o.label)).toEqual([
      'TB-01 · Bưởi · Da xanh · Loại 1 · Kilôgam',
      'TB-01 · Bưởi · Da xanh · Loại 2 · Kilôgam',
      'TB-01 · Bưởi · Da xanh · Kilôgam',
    ]);
    expect(options[0]?.product).toBe('Bưởi · Da xanh · Kilôgam');
  });

  it('names the product from fruit type, optional variety and unit', () => {
    expect(
      productLabel({ fruitTypeName: 'Mango', varietyName: 'Cat Hoa Loc', unitName: 'kg' }),
    ).toBe('Mango · Cat Hoa Loc · kg');
    expect(productLabel({ fruitTypeName: 'Pomelo', varietyName: null, unitName: 'kg' })).toBe(
      'Pomelo · kg',
    );
    expect(productLabel({ fruitTypeName: 'Pomelo', varietyName: '  ', unitName: 'kg' })).toBe(
      'Pomelo · kg',
    );
  });

  it('shortens long text with an ellipsis', () => {
    expect(shorten('abcdef', 4)).toBe('abc…');
    expect(shorten(' ab ', 4)).toBe('ab');
  });

  it('compares the local date with a deadline', () => {
    const today = new Date(2026, 10, 25);
    expect(isOnOrBefore('2026-11-25', today)).toBe(true);
    expect(isOnOrBefore('2026-11-24', today)).toBe(false);
  });

  it('maps supplementary request statuses', () => {
    expect(supplementaryStatusLabel('Open')).toBe('Open request');
    expect(supplementaryStatusSeverity('Open')).toBe('info');
    expect(supplementaryStatusLabel('Closed')).toBe('Closed');
    expect(supplementaryStatusSeverity('Closed')).toBe('secondary');
    expect(supplementaryStatusLabel(null)).toBe('Unknown status');
  });

  it('maps lot statuses', () => {
    expect(lotStatusLabel('Inspected')).toBe('Inspected');
    expect(lotStatusSeverity('Delivered')).toBe('warn');
    expect(lotStatusLabel('x')).toBe('Unknown status');
  });
});
