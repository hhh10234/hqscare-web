import { RouterChildModel } from '../models/router-item.model';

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
  demo: {
    path: 'demo',
    router: '/demo',
    title: 'Demo',
    displayInNav: true,
    icon: 'pi pi-box',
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
  ownerAccounts: {
    path: 'orchard-owners',
    router: '/orchard-owners',
    title: 'Orchard owner accounts',
    displayInNav: true,
    icon: 'pi pi-users',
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
  login: {
    path: 'auth/login',
    router: '/auth/login',
    title: 'Login',
    displayInNav: true,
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
} satisfies RouterChildModel;
