import { Component } from '@angular/core';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { routeFor } from './route-for';
import { RouteForOptions } from './models/route-for.model';
import { RouterItemModel } from './models/router-item.model';

@Component({
  template: '',
})
class DummyComponent {}

interface ForbiddenOptions extends RouteForOptions {
  redirectTo?: string;
  path?: string;
  title?: string;
  data?: Record<string, unknown>;
  canActivate?: unknown[];
  canMatch?: unknown[];
  hack?: boolean;
}

describe('routeFor', () => {
  const dummyLoader = async () => DummyComponent;

  it('should generate Route matching public registry metadata without canActivate', () => {
    const validItem: RouterItemModel = {
      path: 'demo',
      router: '/demo',
      title: 'nav.demo',
      protected: false,
    };

    const route = routeFor(validItem, { loadComponent: dummyLoader });

    expect(route.path).toBe('demo');
    expect(route.title).toBe('nav.demo');
    expect(route.loadComponent).toBe(dummyLoader);
    expect(route.data?.['routeItem']).toBe(validItem);
    expect(route.canActivate).toBeUndefined();
  });

  it('should automatically attach authGuard for protected: true routes', () => {
    const protectedItem: RouterItemModel = {
      path: 'account',
      title: 'nav.account',
      protected: true,
    };

    const route = routeFor(protectedItem, { loadComponent: dummyLoader });

    expect(route.path).toBe('account');
    expect(route.canActivate).toEqual([authGuard]);
    expect(route.data?.['routeItem']).toBe(protectedItem);
  });

  it('should attach authGuard and roles data for protected route with roles', () => {
    const adminItem: RouterItemModel = {
      path: 'admin',
      title: 'nav.admin',
      protected: true,
      role: ['CooperativeRepresentative'],
    };

    const route = routeFor(adminItem, { loadComponent: dummyLoader });

    expect(route.canActivate).toEqual([authGuard]);
    expect(route.data?.['roles']).toEqual(['CooperativeRepresentative']);
  });

  it('should automatically attach guestGuard for guestOnly: true routes', () => {
    const loginItem: RouterItemModel = {
      path: 'login',
      title: 'nav.login',
      protected: false,
      guestOnly: true,
    };

    const route = routeFor(loginItem, { loadComponent: dummyLoader });

    expect(route.canActivate).toEqual([guestGuard]);
  });

  it('should reject route when guestOnly is true and role is specified', () => {
    const invalidGuestItem: RouterItemModel = {
      path: 'login',
      title: 'nav.login',
      protected: false,
      guestOnly: true,
      role: ['OrchardOwner'],
    };

    expect(() => routeFor(invalidGuestItem, { loadComponent: dummyLoader })).toThrowError(
      /Guest-only route must not specify role/,
    );
  });

  it('should reject route when guestOnly is true and protected is true', () => {
    const conflictItem: RouterItemModel = {
      path: 'login',
      title: 'nav.login',
      protected: true,
      guestOnly: true,
    };

    expect(() => routeFor(conflictItem, { loadComponent: dummyLoader })).toThrowError(
      /Route cannot be both protected and guestOnly/,
    );
  });

  it('should reject route when protected is not explicitly a boolean', () => {
    const missingProtected: RouterItemModel = {
      path: 'demo',
      title: 'nav.demo',
    };

    expect(() => routeFor(missingProtected, { loadComponent: dummyLoader })).toThrowError(
      /Route must explicitly have protected as boolean/,
    );
  });

  it('should reject public route (protected: false) when role is specified', () => {
    const publicWithRole: RouterItemModel = {
      path: 'demo',
      title: 'nav.demo',
      protected: false,
      role: ['CooperativeRepresentative'],
    };

    expect(() => routeFor(publicWithRole, { loadComponent: dummyLoader })).toThrowError(
      /Public route must not have role specified/,
    );
  });

  it('should reject route when path or title is missing', () => {
    const itemMissingPath: RouterItemModel = {
      title: 'nav.demo',
      protected: false,
    };
    const itemMissingTitle: RouterItemModel = {
      path: 'demo',
      protected: false,
    };
    const itemEmptyTitle: RouterItemModel = {
      path: 'demo',
      title: '',
      protected: false,
    };

    expect(() => routeFor(itemMissingPath, { loadComponent: dummyLoader })).toThrowError(
      /missing path/,
    );
    expect(() => routeFor(itemMissingTitle, { loadComponent: dummyLoader })).toThrowError(
      /missing title/,
    );
    expect(() => routeFor(itemEmptyTitle, { loadComponent: dummyLoader })).toThrowError(
      /missing title/,
    );
  });

  it('should reject route when child is present and non-empty', () => {
    const itemWithChild: RouterItemModel = {
      path: 'admin',
      title: 'nav.admin',
      protected: true,
      child: {
        users: {
          path: 'users',
          title: 'nav.adminUsers',
          protected: true,
        },
      },
    };

    expect(() => routeFor(itemWithChild, { loadComponent: dummyLoader })).toThrowError(
      /Nested child routes are not supported/,
    );
  });

  it('should use an exact empty route when mounting a registry page as a branch index', () => {
    const item = {
      path: 'catalogs',
      title: 'Catalogs',
      protected: true,
      child: { list: { path: 'list' } },
    };
    const index = routeFor(item, { index: true, loadComponent: dummyLoader });
    expect(index.path).toBe('');
    expect(index.pathMatch).toBe('full');
    expect(index.data?.['routeItem']).toBe(item);
    expect(index.canActivate).toEqual([authGuard]);
  });

  it('should reject a prejoined route path', () => {
    expect(() =>
      routeFor(
        { path: 'one/two', title: 'Two', protected: false },
        {
          loadComponent: dummyLoader,
        },
      ),
    ).toThrowError(/single segment/);
  });

  it('should not leak forbidden options via spread or override', () => {
    const validItem: RouterItemModel = {
      path: 'demo',
      title: 'nav.demo',
      protected: false,
    };

    const forbiddenOptions: ForbiddenOptions = {
      loadComponent: dummyLoader,
      redirectTo: '/unwanted',
      path: 'override-path',
      title: 'override-title',
      canActivate: ['fakeGuard'],
      canMatch: ['fakeMatch'],
      hack: true,
      data: { evil: true },
    };

    const route = routeFor(validItem, forbiddenOptions);

    expect(route.path).toBe(validItem.path);
    expect(route.title).toBe(validItem.title);
    expect(route.data?.['routeItem']).toBe(validItem);
    expect('redirectTo' in route).toBe(false);
    expect('canMatch' in route).toBe(false);
    expect('hack' in (route.data ?? {})).toBe(false);
    expect('evil' in (route.data ?? {})).toBe(false);
  });

  it('should attach canDeactivate guard when provided in options', () => {
    const validItem: RouterItemModel = {
      path: 'demo',
      title: 'nav.demo',
      protected: false,
    };
    const dummyDeactivate = () => true;

    const route = routeFor(validItem, {
      loadComponent: dummyLoader,
      canDeactivate: [dummyDeactivate],
    });

    expect(route.canDeactivate).toEqual([dummyDeactivate]);
  });
});
