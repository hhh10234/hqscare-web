import { describe, expect, it } from 'vitest';
import {
  collectPages,
  isOnOrBefore,
  lotStatusLabel,
  lotStatusSeverity,
  productLabel,
  shorten,
  supplyItemOptions,
} from './supply-format.util';

describe('supply-format.util', () => {
  it('rejects incomplete owner lists at the configured page limit', async () => {
    await expect(
      collectPages(
        async (pageNumber) => ({
          items: [pageNumber],
          metadata: {
            pageNumber,
            pageSize: 1,
            totalCount: 3,
            totalPages: 3,
            hasPreviousPage: pageNumber > 1,
            hasNextPage: true,
          },
        }),
        2,
      ),
    ).rejects.toThrow('The list exceeds the supported page limit.');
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
          },
        ],
      },
    ]);
    expect(options).toHaveLength(1);
    expect(options[0]?.label).toBe('SR-01 · Mango · kg · Grade A mango · 2026-12-10 · i');
    expect(options[0]?.product).toBe('Mango · kg');
    expect(options[0]?.contractItemId).toBe('ci');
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

  it('maps lot statuses', () => {
    expect(lotStatusLabel('Inspected')).toBe('Inspected');
    expect(lotStatusSeverity('Delivered')).toBe('warn');
    expect(lotStatusLabel('x')).toBe('Unknown status');
  });
});
