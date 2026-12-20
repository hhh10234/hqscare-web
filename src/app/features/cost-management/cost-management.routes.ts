import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { routeFor } from '@core/routing/route-for';
import { routePrefix } from '@core/routing/route-prefix';
import { Route } from '@angular/router';

export const COST_MANAGEMENT_ROUTE: Route = routePrefix(ROUTES_REGISTRY.costManagement, [
  routeFor(ROUTE_LINKS.orchardLaborCosts, {
    loadComponent: () => import('./labor-costs/labor-cost-list').then((m) => m.LaborCostList),
  }),
  routeFor(ROUTE_LINKS.orchardOperationalExpenses, {
    loadComponent: () =>
      import('./operational-expenses/operational-expense-list').then(
        (m) => m.OperationalExpenseList,
      ),
  }),
  routeFor(ROUTE_LINKS.orchardCostSummary, {
    loadComponent: () => import('./cost-summary/cost-summary').then((m) => m.CostSummary),
  }),
]);
