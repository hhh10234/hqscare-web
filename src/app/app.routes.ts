import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { redirectToOverview } from '@core/routing/overview-redirect';

export const routes: Routes = [
  // Redirect the root and the retired landing URL to the authenticated entry point.
  {
    path: '',
    pathMatch: 'full',
    redirectTo: redirectToOverview,
  },
  {
    path: 'home',
    pathMatch: 'full',
    redirectTo: redirectToOverview,
  },

  // 1. Nhánh Shell Layout (chứa các trang có AppLayout, không ngụ ý yêu cầu auth)
  {
    path: '',
    loadComponent: () => import('./layout/app-layout').then((m) => m.AppLayout),
    children: [
      {
        path: '',
        loadChildren: () => import('./app-sidebar.routes').then((m) => m.APP_SIDEBAR_ROUTES),
      },
      {
        path: '',
        loadChildren: () =>
          import('./member-orchards.composition').then((m) => m.MEMBER_ORCHARDS_APP_ROUTES),
      },
    ],
  },

  // 2. Nhánh Auth & Worker Portal (độc lập, không có AppLayout, nạp lazy qua loadChildren)
  {
    path: '',
    loadChildren: () => import('@features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: '',
    loadChildren: () =>
      import('@features/worker-portal/worker-portal.routes').then((m) => m.WORKER_PORTAL_ROUTES),
  },

  // 3. Nhánh Standalone Pages (không có AppLayout, nạp lazy qua loadComponent)
  routeFor(ROUTE_LINKS.forbidden, {
    loadComponent: () => import('@features/forbidden/forbidden').then((m) => m.Forbidden),
  }),
  routeFor(ROUTE_LINKS.notFound, {
    loadComponent: () => import('@features/not-found/not-found').then((m) => m.NotFound),
  }),

  {
    path: '',
    loadChildren: () =>
      import('./core/routing/legacy-sidebar.routes').then((m) => m.LEGACY_SIDEBAR_ROUTES),
  },

  // 4. Wildcard redirection
  {
    path: '**',
    redirectTo: ROUTE_LINKS.notFound.router,
  },
];
