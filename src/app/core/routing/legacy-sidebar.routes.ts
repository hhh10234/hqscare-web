import { inject } from '@angular/core';
import { Params, Route, Router, Routes } from '@angular/router';
import { ROUTE_LINKS } from './constants/routes.constants';

/**
 * Moves an old URL to a canonical page before the destination guard runs.
 * @param path - Exact legacy Angular path pattern.
 * @param target - Absolute URL pattern from the registry.
 * @param mapQuery - Optional transformation for historical query keys.
 * @returns {Route} Compatibility redirect retaining positional parameters, query and fragment.
 */
function legacyRoute(path: string, target: string, mapQuery?: (query: Params) => Params): Route {
  const sourceSegments = path.split('/');
  const targetSegments = target.slice(1).split('/');
  return {
    path,
    pathMatch: 'full',
    redirectTo: ({ url, queryParams, fragment }) => {
      const segments = targetSegments.map((segment) =>
        segment.startsWith(':') ? url[sourceSegments.indexOf(segment)].path : segment,
      );
      return inject(Router).createUrlTree(['/', ...segments], {
        queryParams: mapQuery ? mapQuery(queryParams) : queryParams,
        fragment: fragment ?? undefined,
      });
    },
  };
}

/** Exact former sidebar URLs, loaded only when the canonical shell fails to recognize a URL. */
export const LEGACY_SIDEBAR_ROUTES: Routes = [
  legacyRoute('orchard/boundary', ROUTE_LINKS.orchardMap.router, (query) => ({
    ...query,
    mode: 'boundary',
  })),
  legacyRoute('orchard/zones', ROUTE_LINKS.orchardMap.router, (query) => ({
    ...query,
    mode: 'zones',
  })),
  legacyRoute('orchard/rows', ROUTE_LINKS.orchardMap.router, (query) => ({
    ...query,
    mode: 'rows',
  })),
  legacyRoute('orchard/map', ROUTE_LINKS.orchardMap.router),
  legacyRoute('orchard/plants', ROUTE_LINKS.orchardPlants.router),
  legacyRoute('orchard/plants/register', ROUTE_LINKS.orchardPlantRegister.router),
  legacyRoute(
    'orchard/plants/positions/:positionId',
    ROUTE_LINKS.orchardPlantPositionHistory.router,
  ),
  legacyRoute('orchard/plants/:id', ROUTE_LINKS.orchardPlantDetail.router),
  legacyRoute('orchard/inspections', ROUTE_LINKS.orchardInspections.router),
  legacyRoute('orchard/inspections/:id', ROUTE_LINKS.orchardInspectionDetail.router),
  legacyRoute('orchard/findings', ROUTE_LINKS.orchardFindings.router),
  legacyRoute('orchard/findings/:id', ROUTE_LINKS.orchardFindingDetail.router),
  legacyRoute('orchard/inventory-items', ROUTE_LINKS.orchardInventoryItems.router),
  legacyRoute('orchard/labor-costs', ROUTE_LINKS.orchardLaborCosts.router),
  legacyRoute('orchard/operational-expenses', ROUTE_LINKS.orchardOperationalExpenses.router),
  legacyRoute('orchard/cost-summary', ROUTE_LINKS.orchardCostSummary.router),
  legacyRoute('orchard/material-consumption', ROUTE_LINKS.orchardMaterialConsumption.router),
  legacyRoute('orchard/harvest-grades', ROUTE_LINKS.orchardHarvestGrades.router),
  legacyRoute('orchard/harvests', ROUTE_LINKS.orchardHarvests.router),
  legacyRoute('orchard/season-results', ROUTE_LINKS.orchardSeasonResults.router),
  legacyRoute('orchard/variety-lifecycles', ROUTE_LINKS.orchardVarietyLifecycles.router),
  legacyRoute('orchard/variety-lifecycles/:id', ROUTE_LINKS.orchardVarietyLifecycleDetail.router),
  legacyRoute('orchard/crop-seasons', ROUTE_LINKS.orchardCropSeasons.router),
  legacyRoute('orchard/crop-seasons/:id', ROUTE_LINKS.orchardCropSeasonDetail.router),
  legacyRoute('orchard/crop-seasons/:id/phi-evidence', ROUTE_LINKS.cropSeasonPhiEvidence.router),
  legacyRoute('orchard/care-tasks', ROUTE_LINKS.orchardCareTasks.router),
  legacyRoute('orchard/care-tasks/:id', ROUTE_LINKS.orchardCareTaskDetail.router),
  legacyRoute('variety-lifecycles', ROUTE_LINKS.cooperativeVarietyLifecycles.router),
  legacyRoute(
    'variety-lifecycles/create',
    ROUTE_LINKS.cooperativeVarietyLifecycles.router,
    ({ varietyId, ...query }) => ({
      ...query,
      VarietyId: query['VarietyId'] ?? varietyId,
    }),
  ),
  legacyRoute('variety-lifecycles/exceptions', ROUTE_LINKS.cooperativeProtocolExceptions.router),
  legacyRoute('variety-lifecycles/:id', ROUTE_LINKS.cooperativeVarietyLifecycleDetail.router),
  legacyRoute('reports/protocol-compliance', ROUTE_LINKS.cooperativeProtocolCompliance.router),
  legacyRoute(
    'reports/protocol-compliance/orchards/:orchardId',
    ROUTE_LINKS.orchardProtocolCompliance.router,
  ),
  legacyRoute('member-orchards', ROUTE_LINKS.orchards.router),
  legacyRoute('member-orchards/:id', ROUTE_LINKS.orchardDetail.router),
  legacyRoute('orchard-owners', ROUTE_LINKS.orchardOwners.router),
  legacyRoute('orchard-owners/:id', ROUTE_LINKS.orchardOwnerDetail.router),
  legacyRoute('input-products', ROUTE_LINKS.inputProducts.router),
  legacyRoute('input-campaigns', ROUTE_LINKS.inputCampaigns.router),
  legacyRoute('input-campaigns/:id', ROUTE_LINKS.inputCampaignDetail.router),
  legacyRoute('input-campaigns/:id/coordination', ROUTE_LINKS.inputCampaignCoordination.router),
  legacyRoute('input-campaigns/:id/purchase', ROUTE_LINKS.inputCampaignPurchase.router),
  legacyRoute('input-campaigns/:id/allocations', ROUTE_LINKS.inputCampaignAllocations.router),
  legacyRoute('output-contracts', ROUTE_LINKS.outputContracts.router),
  legacyRoute('output-contracts/:id', ROUTE_LINKS.outputContractDetail.router),
  legacyRoute('supply-requests', ROUTE_LINKS.supplyBoard.router),
  legacyRoute('my-delivery-lots', ROUTE_LINKS.myDeliveryLots.router),
  legacyRoute('my-supply-contributions', ROUTE_LINKS.mySupplyContributions.router),
];
