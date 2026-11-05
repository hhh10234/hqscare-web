import { RouterChildModel } from '../models/router-item.model';

const OWNER_ROLE = ['OrchardOwner'];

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
  orchardBoundary: {
    path: 'orchard/boundary',
    router: '/orchard/boundary',
    title: 'Orchard Boundary',
    displayInNav: false,
    protected: true,
    role: OWNER_ROLE,
  },
  orchardZones: {
    path: 'orchard/zones',
    router: '/orchard/zones',
    title: 'Zone Management',
    displayInNav: false,
    protected: true,
    role: OWNER_ROLE,
  },
} satisfies RouterChildModel;
