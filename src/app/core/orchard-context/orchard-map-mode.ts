import { InjectionToken } from '@angular/core';

/** Enables the application map's selected context without loading its service in the initial shell. */
export const SELECTABLE_ORCHARD_MAP = new InjectionToken<boolean>('Selectable orchard map', {
  providedIn: 'root',
  factory: () => false,
});
