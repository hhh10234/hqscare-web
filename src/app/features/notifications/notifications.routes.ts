import { Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';

export const NOTIFICATIONS_ROUTE: Route = routeFor(ROUTE_LINKS.notifications, {
  loadComponent: () => import('./notifications').then((m) => m.Notifications),
});
