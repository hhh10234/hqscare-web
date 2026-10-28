import { Route } from '@angular/router';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { RouteForOptions } from './models/route-for.model';
import { RouterItemModel } from './models/router-item.model';

/**
 * Factory function converting a declarative RouterItemModel registry item into an Angular Route configuration.
 * Validates route integrity constraints and automatically attaches appropriate route guards (authGuard, guestGuard).
 *
 * @param item - The route definition model containing path, title, security, and role specifications.
 * @param options - Route configuration options including the lazy-load component factory.
 * @returns {Route} The configured Angular Route object ready for the routing table.
 */
export function routeFor(item: RouterItemModel, options: RouteForOptions): Route {
  if (typeof item.protected !== 'boolean') {
    throw new Error('Route must explicitly have protected as boolean.');
  }

  if (item.path === undefined) {
    throw new Error('Route is missing path.');
  }

  if (!item.title) {
    throw new Error('Route is missing title.');
  }

  if (item.guestOnly === true && item.protected === true) {
    throw new Error('Route cannot be both protected and guestOnly.');
  }

  if (item.guestOnly === true && item.role !== undefined) {
    throw new Error('Guest-only route must not specify role.');
  }

  if (item.protected === false && !item.guestOnly && item.role !== undefined) {
    throw new Error('Public route must not have role specified.');
  }

  if (item.child !== undefined && Object.keys(item.child).length > 0) {
    throw new Error('Nested child routes are not supported by routeFor in this phase.');
  }

  const route: Route = {
    path: item.path,
    title: item.title,
    loadComponent: options.loadComponent,
    data: {
      routeItem: item,
    },
  };

  if (item.protected) {
    route.canActivate = [authGuard];
    if (item.role !== undefined) {
      route.data = {
        routeItem: item,
        roles: item.role,
      };
    }
  } else if (item.guestOnly) {
    route.canActivate = [guestGuard];
  }

  return route;
}
