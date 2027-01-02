import { previewYieldRange } from './yield-range.util';

describe('previewYieldRange', () => {
  // The same figures as YieldEstimateTests on the server.
  it.each([
    [3200, 'Same', 2400, 4000],
    [3333.33, 'Same', 2500, 4200],
    [450, 'Same', 340, 560],
    [5, 'Same', 4, 6],
    [3200, 'Less', 1800, 3000],
    [3200, 'More', 3000, 5000],
  ] as const)('turns %s kg (%s) into %s to %s kg', (previous, outlook, lowKg, highKg) => {
    expect(previewYieldRange(previous, outlook, 25)).toEqual({ lowKg, highKg });
  });
});
