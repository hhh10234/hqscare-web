import { RouterChildModel, RouterItemModel } from '../models/router-item.model';

/**
 * Defines a cooperative-only protocol page.
 * @param path - Absolute route segments without the leading slash.
 * @param title - English translation key for the page title.
 * @param displayInNav - Whether to expose the page in navigation.
 * @returns {Required<Pick<RouterItemModel, "path" | "router" | "title" | "displayInNav" | "icon" | "protected" | "role">>} Registry entry with cooperative role enforcement.
 */
function cooperativeProtocolRoute(
  path: string,
  title: string,
  displayInNav = false,
): Required<
  Pick<
    RouterItemModel,
    'path' | 'router' | 'title' | 'displayInNav' | 'icon' | 'protected' | 'role'
  >
> {
  return {
    path,
    router: '/' + path,
    title,
    displayInNav,
    icon: 'pi pi-sitemap',
    protected: true,
    role: ['CooperativeRepresentative'],
  };
}

const INPUT_PRODUCT_CATALOG_ROLES = ['CooperativeRepresentative', 'OrchardOwner'];

/**
 * Creates an OrchardOwner-protected route registry item under `/orchard/<subPath>`.
 *
 * @param {string} subPath - Sub-route path segment under `orchard/`.
 * @param {string} title - English i18n title key.
 * @returns {{ path: string; router: string; title: string; displayInNav: boolean; protected: boolean; role: string[] }} Declarative route item model.
 */
function orchardRoute(
  subPath: string,
  title: string,
): {
  path: string;
  router: string;
  title: string;
  displayInNav: boolean;
  protected: boolean;
  role: string[];
} {
  return {
    path: `orchard/${subPath}`,
    router: `/orchard/${subPath}`,
    title,
    displayInNav: false,
    protected: true,
    role: ['OrchardOwner'],
  };
}

/**
 * Single declarative registry source of truth for application routes, navigation items, and titles.
 */
export const ROUTES_REGISTRY = {
  home: {
    path: 'home',
    router: '/home',
    title: 'Home',
    displayInNav: true,
    icon: 'pi pi-home',
    protected: false,
  },
  orchards: {
    path: 'member-orchards',
    router: '/member-orchards',
    title: 'Member orchards',
    displayInNav: true,
    icon: 'pi pi-map',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  orchardRegister: {
    path: 'member-orchards/register',
    router: '/member-orchards/register',
    title: 'Register orchard',
    displayInNav: false,
    icon: 'pi pi-plus',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  orchardDetail: {
    path: 'member-orchards/:id',
    router: '/member-orchards/:id',
    title: 'Orchard details',
    displayInNav: false,
    icon: 'pi pi-map-marker',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  orchardOwners: {
    path: 'orchard-owners',
    router: '/orchard-owners',
    title: 'Orchard owner accounts',
    displayInNav: true,
    icon: 'pi pi-users',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  orchardOwnerCreate: {
    path: 'orchard-owners/create',
    router: '/orchard-owners/create',
    title: 'Create orchard owner account',
    displayInNav: false,
    icon: 'pi pi-user-plus',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  orchardOwnerDetail: {
    path: 'orchard-owners/:id',
    router: '/orchard-owners/:id',
    title: 'Orchard owner account',
    displayInNav: false,
    icon: 'pi pi-user',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  profile: {
    path: 'profile',
    router: '/profile',
    title: 'My profile',
    displayInNav: true,
    icon: 'pi pi-id-card',
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  fruitTypes: {
    path: 'catalogs/fruit-types',
    router: '/catalogs/fruit-types',
    title: 'Fruit types',
    displayInNav: true,
    icon: 'pi pi-apple',
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  varieties: {
    path: 'catalogs/varieties',
    router: '/catalogs/varieties',
    title: 'Varieties',
    displayInNav: true,
    icon: 'pi pi-sparkles',
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  units: {
    path: 'catalogs/units',
    router: '/catalogs/units',
    title: 'Units',
    displayInNav: true,
    icon: 'pi pi-calculator',
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  inputProducts: {
    path: 'input-products',
    router: '/input-products',
    title: 'Input Product Catalog',
    displayInNav: true,
    icon: 'pi pi-box',
    protected: true,
    role: INPUT_PRODUCT_CATALOG_ROLES,
  },
  inputCampaigns: {
    path: 'input-campaigns',
    router: '/input-campaigns',
    title: 'Input purchase rounds',
    displayInNav: true,
    icon: 'pi pi-shopping-bag',
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  inputCampaignCreate: {
    path: 'input-campaigns/create',
    router: '/input-campaigns/create',
    title: 'Create purchase round',
    displayInNav: false,
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  inputCampaignCoordination: {
    path: 'input-campaigns/:id/coordination',
    router: '/input-campaigns/:id/coordination',
    title: 'Cooperative coordination',
    protected: true,
    displayInNav: false,
    role: ['CooperativeRepresentative'],
  },
  inputCampaignPurchase: {
    path: 'input-campaigns/:id/purchase',
    router: '/input-campaigns/:id/purchase',
    title: 'Confirm purchase',
    protected: true,
    displayInNav: false,
    role: ['CooperativeRepresentative'],
  },
  inputCampaignAllocations: {
    path: 'input-campaigns/:id/allocations',
    router: '/input-campaigns/:id/allocations',
    title: 'Manage allocations',
    protected: true,
    displayInNav: false,
    role: ['CooperativeRepresentative'],
  },
  inputCampaignDetail: {
    path: 'input-campaigns/:id',
    router: '/input-campaigns/:id',
    title: 'Purchase round details',
    displayInNav: false,
    protected: true,
    role: ['CooperativeRepresentative', 'OrchardOwner'],
  },
  outputContracts: {
    path: 'output-contracts',
    router: '/output-contracts',
    title: 'Output contracts',
    displayInNav: true,
    icon: 'pi pi-file-edit',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  outputContractCreate: {
    path: 'output-contracts/create',
    router: '/output-contracts/create',
    title: 'Create output contract',
    displayInNav: false,
    icon: 'pi pi-plus',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  outputContractDetail: {
    path: 'output-contracts/:id',
    router: '/output-contracts/:id',
    title: 'Output contract details',
    displayInNav: false,
    icon: 'pi pi-file',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  supplyBoard: {
    path: 'supply-requests',
    router: '/supply-requests',
    title: 'Supply requests',
    displayInNav: true,
    icon: 'pi pi-megaphone',
    protected: true,
    role: ['OrchardOwner'],
  },
  myDeliveryLots: {
    path: 'my-delivery-lots',
    router: '/my-delivery-lots',
    title: 'My delivery lots',
    displayInNav: true,
    icon: 'pi pi-truck',
    protected: true,
    role: ['OrchardOwner'],
  },
  mySupplyContributions: {
    path: 'my-supply-contributions',
    router: '/my-supply-contributions',
    title: 'Supply progress',
    displayInNav: true,
    icon: 'pi pi-chart-bar',
    protected: true,
    role: ['OrchardOwner'],
  },
  login: {
    path: 'auth/login',
    router: '/auth/login',
    title: 'Login',
    displayInNav: false,
    icon: 'pi pi-sign-in',
    protected: false,
    guestOnly: true,
  },
  forgotPassword: {
    path: 'auth/forgot-password',
    router: '/auth/forgot-password',
    title: 'Forgot Password',
    displayInNav: false,
    icon: 'pi pi-key',
    protected: false,
    guestOnly: true,
  },
  resetPassword: {
    path: 'auth/reset-password',
    router: '/auth/reset-password',
    title: 'Reset Password',
    displayInNav: false,
    icon: 'pi pi-refresh',
    protected: false,
    guestOnly: true,
  },
  resetAccess: {
    path: 'auth/reset-access',
    router: '/auth/reset-access',
    title: 'Reset account access',
    displayInNav: false,
    protected: false,
    guestOnly: false,
  },
  forbidden: {
    path: '403',
    router: '/403',
    title: '403 - Forbidden',
    displayInNav: false,
    protected: false,
  },
  notFound: {
    path: '404',
    router: '/404',
    title: '404 - Not Found',
    displayInNav: false,
    protected: false,
  },
  orchardMap: orchardRoute('map', 'Orchard Map Workspace'),
  orchardInventoryItems: orchardRoute('inventory-items', 'Orchard Inventory'),
  orchardLaborCosts: orchardRoute('labor-costs', 'Labor Costs'),
  orchardOperationalExpenses: orchardRoute('operational-expenses', 'Operational Expenses'),
  orchardCostSummary: orchardRoute('cost-summary', 'Operational Cost Summary'),
  orchardMaterialConsumption: orchardRoute('material-consumption', 'Material Consumption'),
  orchardHarvestGrades: orchardRoute('harvest-grades', 'Harvest Grades'),
  orchardHarvests: orchardRoute('harvests', 'Harvests'),
  orchardSeasonResults: orchardRoute('season-results', 'Season Results'),
  orchardVarietyLifecycles: orchardRoute('variety-lifecycles', 'Variety Lifecycles'),
  cooperativeVarietyLifecycles: cooperativeProtocolRoute(
    'variety-lifecycles',
    'VietGAP protocols',
    true,
  ),
  cooperativeProtocolExceptions: {
    ...cooperativeProtocolRoute('variety-lifecycles/exceptions', 'Protocol exceptions', true),
    icon: 'pi pi-exclamation-circle',
  },
  cooperativeProtocolCompliance: {
    ...cooperativeProtocolRoute('reports/protocol-compliance', 'VietGAP compliance report', true),
    icon: 'pi pi-verified',
  },
  orchardProtocolCompliance: cooperativeProtocolRoute(
    'reports/protocol-compliance/orchards/:orchardId',
    'Orchard VietGAP report',
  ),
  cooperativeVarietyLifecycleDetail: cooperativeProtocolRoute(
    'variety-lifecycles/:id',
    'Variety Lifecycle Details',
  ),
  orchardVarietyLifecycleCreate: cooperativeProtocolRoute(
    'variety-lifecycles/create',
    'Create Variety Lifecycle',
  ),
  orchardVarietyLifecycleDetail: orchardRoute(
    'variety-lifecycles/:id',
    'Variety Lifecycle Details',
  ),
  orchardCropSeasons: orchardRoute('crop-seasons', 'Crop Seasons'),
  orchardCropSeasonCreate: orchardRoute('crop-seasons/create', 'Create Crop Season'),
  orchardCropSeasonDetail: orchardRoute('crop-seasons/:id', 'Crop Season Details'),
  cropSeasonPhiEvidence: {
    ...orchardRoute('crop-seasons/:id/phi-evidence', 'PHI evidence'),
    role: ['OrchardOwner', 'CooperativeRepresentative'],
  },
  orchardCareTasks: orchardRoute('care-tasks', 'Care Tasks'),
  orchardCareTaskCreate: orchardRoute('care-tasks/create', 'Create Care Task'),
  orchardCareTaskDetail: orchardRoute('care-tasks/:id', 'Care Task Details'),
  orchardPlants: orchardRoute('plants', 'Orchard Plants'),
  orchardPlantRegister: orchardRoute('plants/register', 'Register Plants'),
  orchardPlantPositionHistory: orchardRoute(
    'plants/positions/:positionId',
    'Plant Position History',
  ),
  orchardPlantDetail: orchardRoute('plants/:id', 'Plant Details'),
  orchardInspections: orchardRoute('inspections', 'Field Inspections'),
  orchardInspectionCreate: orchardRoute('inspections/create', 'Record Inspection'),
  orchardInspectionDetail: orchardRoute('inspections/:id', 'Inspection Details'),
  orchardFindings: orchardRoute('findings', 'Abnormal Findings'),
  orchardFindingCreate: orchardRoute('findings/create', 'Report Finding'),
  orchardFindingDetail: orchardRoute('findings/:id', 'Finding Details'),
  monitoringOwner: {
    path: 'monitoring/owner',
    router: '/monitoring/owner',
    title: 'Owner Operational Monitoring',
    displayInNav: false,
    icon: 'pi pi-chart-line',
    protected: true,
    role: ['OrchardOwner'],
  },
  monitoringCooperative: {
    path: 'monitoring/cooperative',
    router: '/monitoring/cooperative',
    title: 'Cooperative Coordination Monitoring',
    displayInNav: true,
    icon: 'pi pi-chart-bar',
    protected: true,
    role: ['CooperativeRepresentative'],
  },
  monitoringCompare: {
    path: 'monitoring/compare',
    router: '/monitoring/compare',
    title: 'Season Compare',
    displayInNav: false,
    icon: 'pi pi-sliders-h',
    protected: true,
    role: ['OrchardOwner'],
  },
  monitoringProductionSummary: {
    path: 'monitoring/production-summary',
    router: '/monitoring/production-summary',
    title: 'Production Summary',
    displayInNav: false,
    icon: 'pi pi-file',
    protected: true,
    role: ['OrchardOwner', 'CooperativeRepresentative'],
  },
  notifications: {
    path: 'notifications',
    router: '/notifications',
    title: 'Notifications',
    displayInNav: true,
    icon: 'pi pi-bell',
    protected: true,
    role: ['OrchardOwner', 'CooperativeRepresentative'],
  },
  workerPortal: {
    path: 'worker-portal',
    router: '/worker-portal',
    title: 'Worker Portal',
    displayInNav: false,
    protected: false,
  },
} satisfies RouterChildModel;
