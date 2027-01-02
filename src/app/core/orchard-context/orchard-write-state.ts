import { InjectionToken, signal } from '@angular/core';

/** Lightweight write holds shared without eagerly importing map/context dependencies. */
export const ORCHARD_WRITE_STATE = new InjectionToken('ORCHARD_WRITE_STATE', {
  providedIn: 'root',
  factory: () => ({
    pending: signal<ReadonlyMap<number, number>>(new Map()),
    switching: signal(false),
  }),
});
