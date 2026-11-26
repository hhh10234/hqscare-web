import { Routes } from '@angular/router';
import { routeFor } from '@core/routing/route-for';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

export const OUTPUT_CONTRACTS_ROUTES: Routes = [
  routeFor(ROUTES_REGISTRY.outputContracts, {
    loadComponent: () => import('./contract-list/contract-list').then((m) => m.ContractList),
  }),
  routeFor(ROUTES_REGISTRY.outputContractCreate, {
    loadComponent: () => import('./contract-create/contract-create').then((m) => m.ContractCreate),
  }),
  routeFor(ROUTES_REGISTRY.outputContractDetail, {
    loadComponent: () => import('./contract-detail/contract-detail').then((m) => m.ContractDetail),
  }),
];
