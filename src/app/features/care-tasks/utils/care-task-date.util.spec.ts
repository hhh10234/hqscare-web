import { describe, expect, it } from 'vitest';
import { careDateErrors, careDateWindow } from './care-task-date.util';

describe('Care task occurrence dates', () => {
  const today = new Date(2026, 11, 21);

  it('distinguishes a missing selected occurrence from an unlinked task', () => {
    expect(careDateWindow(undefined, today).blocked).toContain('Reload');
    expect(careDateWindow(null, today).blocked).toBeNull();
  });

  it('clips both ends and compares the last day by calendar date', () => {
    const window = careDateWindow(
      { dueWindowStart: '2025-12-20', dueWindowEnd: '2101-01-02' },
      today,
    );
    expect(window.min).toEqual(today);
    expect(window.max).toEqual(new Date(2100, 11, 31));
    expect(careDateErrors(new Date(2100, 11, 31, 19), window)).toBeNull();
    expect(careDateErrors(new Date(2026, 11, 20), window)).toEqual({ pastDate: true });
    expect(careDateErrors(new Date(Number.NaN), window)).toHaveProperty('careDate');
  });

  it('allows exactly one leap day and rejects both adjacent dates', () => {
    const window = careDateWindow(
      { dueWindowStart: '2028-02-29', dueWindowEnd: '2028-02-29' },
      today,
    );
    expect(careDateErrors(new Date(2028, 1, 28), window)).toHaveProperty('careDate');
    expect(careDateErrors(new Date(2028, 1, 29), window)).toBeNull();
    expect(careDateErrors(new Date(2028, 2, 1), window)).toHaveProperty('careDate');
  });
});
