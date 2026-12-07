import { LOCALE_ID, Provider } from '@angular/core';
import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

/**
 * FE-02 screens format numbers the Vietnamese way ("5.000", "1,5") whatever the base app locale is.
 */
const VIETNAMESE_NUMBERS: Provider = { provide: LOCALE_ID, useValue: 'vi' };

export const OUTPUT_CONTRACTS_ROUTES: Routes = [
  {
    ...routeFor(ROUTES_REGISTRY.outputContracts, {
      loadComponent: () => import('./contract-list/contract-list').then((m) => m.ContractList),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTES_REGISTRY.outputContractCreate, {
      loadComponent: () =>
        import('./contract-create/contract-create').then((m) => m.ContractCreate),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
  {
    ...routeFor(ROUTES_REGISTRY.outputContractDetail, {
      loadComponent: () =>
        import('./contract-detail/contract-detail').then((m) => m.ContractDetail),
    }),
    providers: [VIETNAMESE_NUMBERS],
  },
];
