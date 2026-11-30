import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const routes: Routes = [
  // 0. Technical redirect root "/" -> /auth/login
  {
    path: '',
    pathMatch: 'full',
    redirectTo: ROUTES_REGISTRY.login.router,
  },

  // 1. Nhánh Shell Layout (chứa các trang có AppLayout, không ngụ ý yêu cầu auth)
  {
    path: '',
    loadComponent: () => import('./layout/app-layout').then((m) => m.AppLayout),
    children: [
      {
        path: '',
        loadChildren: () =>
          import('@features/input-coordination/input-coordination.routes').then(
            (m) => m.INPUT_COORDINATION_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/output-contracts/output-contracts.routes').then(
            (m) => m.OUTPUT_CONTRACTS_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/output-supply/output-supply.routes').then(
            (m) => m.OUTPUT_SUPPLY_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/member-orchards/member-orchards.routes').then(
            (m) => m.MEMBER_ORCHARDS_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/orchard-owners/orchard-owners.routes').then(
            (m) => m.ORCHARD_OWNERS_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/profile/profile.routes').then((m) => m.PROFILE_ROUTES),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/catalogs/catalogs.routes').then((m) => m.CATALOGS_ROUTES),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/landing/landing.routes').then((m) => m.LANDING_ROUTES),
      },
      {
        path: '',
        loadChildren: () => import('@features/demo/demo.routes').then((m) => m.DEMO_ROUTES),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/orchard/orchard.routes').then((m) => m.ORCHARD_ROUTES),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/input-products/input-products.routes').then(
            (m) => m.INPUT_PRODUCTS_ROUTES,
          ),
      },
      {
        path: '',
        loadChildren: () =>
          import('@features/monitoring/monitoring.routes').then((m) => m.MONITORING_ROUTES),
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
  routeFor(ROUTES_REGISTRY.forbidden, {
    loadComponent: () => import('@features/forbidden/forbidden').then((m) => m.Forbidden),
  }),
  routeFor(ROUTES_REGISTRY.notFound, {
    loadComponent: () => import('@features/not-found/not-found').then((m) => m.NotFound),
  }),

  // 4. Wildcard redirection
  {
    path: '**',
    redirectTo: ROUTES_REGISTRY.notFound.router,
  },
];
