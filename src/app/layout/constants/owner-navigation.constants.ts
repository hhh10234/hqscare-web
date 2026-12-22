import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { RouterItemModel } from '@core/routing/models/router-item.model';

export type OwnerRouteId = keyof typeof ROUTE_LINKS;

interface OwnerNavLink {
  id: OwnerRouteId;
  routeId?: OwnerRouteId;
  icon?: string;
  titleKey?: string;
}

interface OwnerNavGroup {
  id: string;
  titleKey: string;
  icon: string;
  links: OwnerNavLink[];
}

export const OWNER_QUICK_LINKS: readonly OwnerNavLink[] = [
  { id: 'overview' },
  { id: 'orchardCareTasks', icon: 'pi pi-check-square' },
  { id: 'orchardCropSeasons', icon: 'pi pi-calendar' },
];

export const OWNER_NAV_GROUPS: readonly OwnerNavGroup[] = [
  {
    id: 'orchardManagement',
    titleKey: 'Orchard Management',
    icon: 'pi pi-map',
    links: [
      { id: 'orchardMap', icon: 'pi pi-map', titleKey: 'Orchard Map' },
      { id: 'orchardPlants', icon: 'pi pi-sun' },
      { id: 'orchardInspections', icon: 'pi pi-search' },
      { id: 'orchardFindings', icon: 'pi pi-exclamation-triangle' },
    ],
  },
  {
    id: 'ownerSupplies',
    titleKey: 'Supplies & Group Purchasing',
    icon: 'pi pi-shopping-bag',
    links: [
      { id: 'orchardInventoryItems', icon: 'pi pi-warehouse' },
      { id: 'inputCampaigns' },
      { id: 'orchardMaterialConsumption', icon: 'pi pi-chart-pie' },
      { id: 'inputProducts', routeId: 'ownerInputProducts', titleKey: 'Shared Inputs' },
    ],
  },
  {
    id: 'ownerHarvestSupply',
    titleKey: 'Harvest & Supply',
    icon: 'pi pi-truck',
    links: [
      { id: 'orchardHarvests', icon: 'pi pi-box' },
      { id: 'orchardHarvestGrades', icon: 'pi pi-tags' },
      { id: 'supplyBoard' },
      { id: 'myDeliveryLots', titleKey: 'Delivery Lots' },
      { id: 'mySupplyContributions' },
      { id: 'mySettlements' },
    ],
  },
  {
    id: 'ownerCosts',
    titleKey: 'Cost Management',
    icon: 'pi pi-wallet',
    links: [
      { id: 'orchardLaborCosts', icon: 'pi pi-wallet' },
      { id: 'orchardOperationalExpenses', icon: 'pi pi-receipt' },
      { id: 'orchardCostSummary', icon: 'pi pi-chart-bar' },
    ],
  },
  {
    id: 'ownerMonitoring',
    titleKey: 'Monitoring & Reports',
    icon: 'pi pi-chart-line',
    links: [
      { id: 'orchardSeasonResults', icon: 'pi pi-chart-line' },
      { id: 'monitoringCompare' },
      { id: 'monitoringProductionSummary', titleKey: 'Production Overview' },
    ],
  },
  {
    id: 'ownerCatalogs',
    titleKey: 'Catalogs & Protocols',
    icon: 'pi pi-list',
    links: [
      { id: 'orchardVarietyLifecycles', icon: 'pi pi-sitemap' },
      { id: 'crops' },
      { id: 'units' },
    ],
  },
];

export const OWNER_FOOTER_LINKS: readonly OwnerNavLink[] = [
  { id: 'notifications' },
  { id: 'profile' },
];

/** Map activated route metadata to the owner sidebar entry it belongs to. */
export const OWNER_DETAIL_PARENT = new Map<RouterItemModel, OwnerRouteId>([
  [ROUTE_LINKS.orchardCareTaskDetail, 'orchardCareTasks'],
  [ROUTE_LINKS.orchardCropSeasonDetail, 'orchardCropSeasons'],
  [ROUTE_LINKS.cropSeasonPhiEvidence, 'orchardCropSeasons'],
  [ROUTE_LINKS.orchardPlantDetail, 'orchardPlants'],
  [ROUTE_LINKS.orchardInspectionDetail, 'orchardInspections'],
  [ROUTE_LINKS.orchardFindingDetail, 'orchardFindings'],
  [ROUTE_LINKS.inputCampaignDetail, 'inputCampaigns'],
  [ROUTE_LINKS.orchardVarietyLifecycleDetail, 'orchardVarietyLifecycles'],
]);
