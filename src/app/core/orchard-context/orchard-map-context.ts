import { inject, InjectionToken } from '@angular/core';
import { OrchardContextService } from './services/orchard-context.service';
import { SelectedOrchardContextService } from './services/selected-orchard-context.service';
import { SELECTABLE_ORCHARD_MAP } from './orchard-map-mode';

/** Allows the map bridge to use selection while legacy hosts retain their existing context provider. */
export const ORCHARD_MAP_CONTEXT = new InjectionToken<OrchardContextService>(
  'Orchard map context',
  {
    providedIn: 'root',
    factory: () =>
      inject(SELECTABLE_ORCHARD_MAP)
        ? inject(SelectedOrchardContextService)
        : inject(OrchardContextService),
  },
);

/** Captures the originating workspace independently from the map's selected workspace. */
export const ORCHARD_MAP_SOURCE_CONTEXT = new InjectionToken<OrchardContextService>(
  'Orchard map source context',
  {
    providedIn: 'root',
    factory: () =>
      inject(SELECTABLE_ORCHARD_MAP) ? inject(OrchardContextService) : inject(ORCHARD_MAP_CONTEXT),
  },
);
