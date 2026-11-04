import { RouterChildModel } from '../models/router-item.model';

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
    icon: 'pi pi-lock',
    protected: false,
  },
  notFound: {
    path: '404',
    router: '/404',
    title: '404 - Not Found',
    displayInNav: false,
    icon: 'pi pi-exclamation-triangle',
    protected: false,
  },
} satisfies RouterChildModel;
