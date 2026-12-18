import { LOCALE_ID } from '@angular/core';
import { formatNumber, registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { describe, expect, it } from 'vitest';
import { OUTPUT_CONTRACTS_ROUTES } from './output-contracts.routes';

registerLocaleData(localeVi, 'vi');

describe('OUTPUT_CONTRACTS_ROUTES', () => {
  it('formats numbers the Vietnamese way on every FE-02 screen', () => {
    const leafRoutes = OUTPUT_CONTRACTS_ROUTES.flatMap((route) =>
      route.children ? route.children : [route],
    );
    expect(leafRoutes.length).toBeGreaterThan(0);
    for (const route of leafRoutes) {
      expect(route.providers).toContainEqual({ provide: LOCALE_ID, useValue: 'vi' });
    }
    expect(formatNumber(5000.5, 'vi', '1.0-4')).toBe('5.000,5');
  });
});
