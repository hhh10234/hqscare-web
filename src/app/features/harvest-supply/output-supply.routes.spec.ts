import { LOCALE_ID } from '@angular/core';
import { formatNumber, registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { describe, expect, it } from 'vitest';
import { OUTPUT_SUPPLY_ROUTES } from './harvest-supply.routes';

registerLocaleData(localeVi, 'vi');

describe('OUTPUT_SUPPLY_ROUTES', () => {
  it('formats numbers the Vietnamese way on every FE-02 screen', () => {
    expect(OUTPUT_SUPPLY_ROUTES.length).toBeGreaterThan(0);
    for (const route of OUTPUT_SUPPLY_ROUTES) {
      expect(route.providers).toContainEqual({ provide: LOCALE_ID, useValue: 'vi' });
    }
    expect(formatNumber(5000.5, 'vi', '1.0-4')).toBe('5.000,5');
  });
});
