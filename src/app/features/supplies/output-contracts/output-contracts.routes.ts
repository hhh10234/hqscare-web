import { Routes } from '@angular/router';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';

export const OUTPUT_CONTRACTS_ROUTES: Routes = [
  {
    path: ROUTE_LINKS.outputContracts.path,
    children: [
      routeFor(ROUTE_LINKS.outputContracts, {
        index: true,
        loadComponent: () => import('./contract-list').then((m) => m.ContractList),
        canDeactivate: [dirtyNavigationGuard],
      }),
      {
        ...routeFor(ROUTE_LINKS.outputContractDetail, {
          loadComponent: () => import('./detail/contract-detail').then((m) => m.ContractDetail),
        }),
        canMatch: [excludeRetiredFormId('create')],
      },
    ],
  },
];
