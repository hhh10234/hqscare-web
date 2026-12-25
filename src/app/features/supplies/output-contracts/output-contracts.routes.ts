import { LOCALE_ID, Provider } from '@angular/core';
import { Routes } from '@angular/router';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';

/**
 * FE-02 screens format numbers the Vietnamese way ("5.000", "1,5") whatever the base app locale is.
 */
const VIETNAMESE_NUMBERS: Provider = { provide: LOCALE_ID, useValue: 'vi' };

export const OUTPUT_CONTRACTS_ROUTES: Routes = [
  {
    ...routeFor(ROUTE_LINKS.supplyCapacity, {
      loadComponent: () =>
        import('../supply-capacity/supply-capacity').then((m) => m.SupplyCapacity),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    path: ROUTE_LINKS.outputContracts.path,
    children: [
      {
        ...routeFor(ROUTE_LINKS.outputContracts, {
          index: true,
          loadComponent: () => import('./contract-list').then((m) => m.ContractList),
          canDeactivate: [dirtyNavigationGuard],
        }),
        providers: [VIETNAMESE_NUMBERS],
      },
      {
        ...routeFor(ROUTE_LINKS.outputContractDetail, {
          loadComponent: () => import('./detail/contract-detail').then((m) => m.ContractDetail),
        }),
        providers: [VIETNAMESE_NUMBERS],
        canMatch: [excludeRetiredFormId('create')],
      },
    ],
  },
];
