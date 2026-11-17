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
  orchardBoundary: orchardRoute('boundary', 'Orchard Boundary'),
  orchardZones: orchardRoute('zones', 'Zone Management'),
  orchardRows: orchardRoute('rows', 'Planting Rows'),
  orchardInventoryItems: orchardRoute('inventory-items', 'Orchard Inventory'),
  orchardLaborCosts: orchardRoute('labor-costs', 'Labor Costs'),
  orchardOperationalExpenses: orchardRoute('operational-expenses', 'Operational Expenses'),
  orchardCostSummary: orchardRoute('cost-summary', 'Operational Cost Summary'),
  orchardMaterialConsumption: orchardRoute('material-consumption', 'Material Consumption'),
  inputProducts: {
    path: 'input-products',
    router: '/input-products',
    title: 'Input Product Catalog',
    displayInNav: true,
    icon: 'pi pi-box',
    protected: true,
    role: INPUT_PRODUCT_CATALOG_ROLES,
  },
} satisfies RouterChildModel;
