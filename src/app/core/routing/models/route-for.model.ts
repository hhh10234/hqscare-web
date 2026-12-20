import { Type } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

/**
 * Options accepted by routeFor to configure lazy-loaded components and guards.
 */
export interface RouteForOptions {
  loadComponent: () => Promise<Type<unknown>>;
  index?: true;
  canDeactivate?: CanDeactivateFn<unknown>[];
}
