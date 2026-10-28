import { Type } from '@angular/core';

/**
 * Options accepted by routeFor to configure lazy-loaded components.
 */
export interface RouteForOptions {
  loadComponent: () => Promise<Type<unknown>>;
}
