import { describe, expect, it } from 'vitest';
import {
  editProductUnits,
  parseUnitFactor,
  ProductUnitDraft,
  validProductUnits,
} from './input-product-unit.util';

const kg: ProductUnitDraft = {
  unit: { id: 'kg', name: 'kg', status: 'Active' },
  role: 'stock',
  factorText: '1',
  defaultPurchase: false,
};
const bag: ProductUnitDraft = {
  unit: { id: '25', name: 'Bag 25', status: 'Active' },
  role: 'purchase',
  factorText: '25',
  defaultPurchase: true,
};
const large: ProductUnitDraft = {
  ...bag,
  unit: { ...bag.unit, id: '50', name: 'Bag 50' },
  factorText: '50',
  defaultPurchase: false,
};

describe('product unit drafts', () => {
  it('allows pending links without inventing ratios and deduplicates by unit ID', () => {
    expect(validProductUnits([])).toBe(true);
    const pending = editProductUnits([], { kind: 'add', unit: bag.unit });
    expect(pending).toEqual([
      { unit: bag.unit, role: 'pending', factorText: '', defaultPurchase: false },
    ]);
    expect(validProductUnits(pending)).toBe(true);
    expect(editProductUnits(pending, { kind: 'add', unit: { ...bag.unit, name: 'Other' } })).toBe(
      pending,
    );
    const sameName = { ...bag.unit, id: 'new' };
    expect(editProductUnits(pending, { kind: 'add', unit: sameName })).toEqual([
      ...pending,
      { unit: sameName, role: 'pending', factorText: '', defaultPurchase: false },
    ]);
    expect(
      editProductUnits([], { kind: 'add', unit: { ...bag.unit, status: 'Inactive' } }),
    ).toEqual([]);
    expect(validProductUnits([kg, bag, large])).toBe(true);
    expect(validProductUnits([kg, bag, bag])).toBe(false);
    expect(validProductUnits([bag])).toBe(false);
    expect(validProductUnits([{ ...kg, factorText: '2' }])).toBe(false);
    expect(validProductUnits([kg, { ...bag, role: 'both', factorText: '1' }])).toBe(false);
  });
  it('resets every dependent ratio on base replacement and removal', () => {
    const rows = [kg, bag, large];
    const changed = editProductUnits(rows, { kind: 'role', id: '25', role: 'both' });
    expect(changed.map((row) => [row.role, row.factorText, row.defaultPurchase])).toEqual([
      ['pending', '', false],
      ['both', '1', true],
      ['purchase', '', false],
    ]);
    expect(validProductUnits(changed)).toBe(false);
    const fixed = editProductUnits(changed, { kind: 'factor', id: '50', text: '2' });
    expect(validProductUnits(fixed)).toBe(true);
    expect(
      editProductUnits(fixed, { kind: 'remove', id: '25' }).map((row) => row.factorText),
    ).toEqual(['', '']);
    expect(editProductUnits(fixed, { kind: 'role', id: 'kg', role: 'stock' })[1]).toMatchObject({
      role: 'purchase',
      factorText: '',
    });
    expect(bag.factorText).toBe('25');
  });
  it('preserves ratios on the same base and restricts the single default to purchases', () => {
    const rows = [kg, bag];
    expect(editProductUnits(rows, { kind: 'default', id: 'kg' })).toBe(rows);
    const both = editProductUnits(rows, { kind: 'role', id: 'kg', role: 'both' });
    expect(both[1].factorText).toBe('25');
    const changed = editProductUnits(both, { kind: 'default', id: 'kg' });
    expect(changed.map((row) => row.defaultPurchase)).toEqual([true, false]);
    expect(
      editProductUnits(changed, { kind: 'role', id: 'kg', role: 'stock' })[0].defaultPurchase,
    ).toBe(false);
    expect(validProductUnits([kg, bag, { ...large, defaultPurchase: true }])).toBe(false);
    expect(validProductUnits([{ ...kg, defaultPurchase: true }])).toBe(false);
  });
  it('preserves four decimals and rejects missing, nonpositive or excessive precision', () => {
    expect(parseUnitFactor('0,0001')).toBe(0.0001);
    expect(parseUnitFactor('25.1234')).toBe(25.1234);
    for (const factorText of ['', '0', '-1', '1e3', '2.12345', '1,00000', 'Infinity', '1.']) {
      expect(validProductUnits([kg, { ...bag, factorText }])).toBe(false);
    }
  });
});
