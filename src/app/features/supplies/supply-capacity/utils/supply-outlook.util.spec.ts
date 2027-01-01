import { adviseOrder, toTonnes } from './supply-outlook.util';

describe('adviseOrder', () => {
  const available = { availableLowKg: 3000, availableHighKg: 26000 };

  it.each([
    [3000, 'enough', 0],
    [10000, 'risky', 7000],
    [26000, 'risky', 23000],
    [30000, 'short', 4000],
  ] as const)('answers an order of %s kg with %s', (needed, answer, missingKg) => {
    expect(adviseOrder(needed, available)).toEqual({ answer, missingKg, overbooked: false });
  });

  it('counts what is already promised too much as missing', () => {
    const overbooked = { availableLowKg: -500, availableHighKg: -100 };
    expect(adviseOrder(1000, overbooked)).toEqual({
      answer: 'short',
      missingKg: 1100,
      overbooked: true,
    });
    expect(toTonnes(overbooked.availableHighKg)).toBe(0);
  });
});
