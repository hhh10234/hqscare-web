import { RouterChildModel } from '@core/routing/models/router-item.model';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

import {
  analyzeActiveRoute,
  AppNavMenuItem,
  buildContextualOrchardMenuItems,
  buildMenuItems,
} from './menu-builder';

describe('menu-builder', () => {
  const mockNavLabelsVi: Record<string, string> = {
    Home: 'Trang chủ',
    Login: 'Đăng nhập',
    Logout: 'Đăng xuất',
    '404 - Not Found': 'Không tìm thấy trang',
  };

  it('should build menu items from ROUTES_REGISTRY when user is anonymous (not authenticated)', () => {
    const items = buildMenuItems(ROUTES_REGISTRY, mockNavLabelsVi, false);

    expect(items.map((item) => item.routerLink)).toEqual(['/home']);

    const homeItem = items.find((i) => i.routerLink === '/home');
    expect(homeItem).toBeDefined();
    expect(homeItem?.label).toBe('Trang chủ');
    expect(homeItem?.icon).toBe('pi pi-home');
    expect(homeItem?.routerLinkActiveOptions).toBeUndefined();
    expect(homeItem?.items).toBeUndefined();

    const notFoundItem = items.find((i) => i.routerLink === '/404');
    expect(notFoundItem).toBeUndefined();

    const loginItem = items.find((i) => i.routerLink === '/auth/login');
    expect(loginItem).toBeUndefined();

    const registerItem = items.find((i) => i.routerLink === '/auth/register');
    expect(registerItem).toBeUndefined();

    const logoutItem = items.find((i) => i.label === 'Đăng xuất');
    expect(logoutItem).toBeUndefined();
  });

  it('should build menu items from ROUTES_REGISTRY when user is authenticated', () => {
    const onLogoutSpy = vi.fn();
    const items = buildMenuItems(
      ROUTES_REGISTRY,
      mockNavLabelsVi,
      true,
      onLogoutSpy,
      undefined,
      undefined,
      undefined,
      undefined,
      { userRole: 'CooperativeRepresentative' },
    );

    // Cooperative representatives see top-level primary items and domain groups cleanly ordered.
    const flatLinks = items
      .flatMap((item) => (item.items ? item.items : [item]))
      .map((item) => item.routerLink)
      .filter(Boolean);
    expect(items.map((item) => item.id)).toEqual([
      'home',
      'monitoringCooperative',
      'vietgapGovernance',
      'memberManagement',
      'supplyAndOutput',
      'catalogManagement',
      'profile',
      'notifications',
      'logout',
    ]);
    expect(flatLinks).toEqual([
      '/home',
      '/monitoring/cooperative',
      '/variety-lifecycles',
      '/variety-lifecycles/exceptions',
      '/reports/protocol-compliance',
      '/member-orchards',
      '/orchard-owners',
      '/input-campaigns',
      '/output-contracts',
      '/catalogs/fruit-types',
      '/catalogs/varieties',
      '/catalogs/units',
      '/input-products',
      '/profile',
      '/notifications',
    ]);
    expect(items).toHaveLength(9);

    const homeItem = items.find((i) => i.routerLink === '/home');
    expect(homeItem).toBeDefined();

    const catalogGroup = items.find((i) => i.id === 'catalogManagement');
    const inputProductsItem = catalogGroup?.items?.find((i) => i.routerLink === '/input-products');
    expect(inputProductsItem).toBeDefined();

    const loginItem = items.find((i) => i.routerLink === '/auth/login');
    expect(loginItem).toBeUndefined();

    const registerItem = items.find((i) => i.routerLink === '/auth/register');
    expect(registerItem).toBeUndefined();

    const logoutItem = items.find((i) => i.label === 'Đăng xuất');
    expect(logoutItem).toBeDefined();
    expect(logoutItem?.icon).toBe('pi pi-sign-out');

    logoutItem?.command?.({ item: logoutItem });
    expect(onLogoutSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['OrchardOwner', false, true],
    ['CooperativeRepresentative', true, false],
    ['Admin', false, false],
    ['UnknownRole', false, false],
    [null, false, false],
  ])('filters production navigation for role %s', (userRole, memberOrchards, ownerGroup) => {
    const items = buildMenuItems(
      ROUTES_REGISTRY,
      mockNavLabelsVi,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { userRole },
    );
    const links = items
      .flatMap((item) => (item.items && item.id !== 'orchardManagement' ? item.items : [item]))
      .map((item) => item.routerLink)
      .filter(Boolean);
    const shared = userRole === 'OrchardOwner' || userRole === 'CooperativeRepresentative';
    if (userRole === 'CooperativeRepresentative') {
      expect(links).toEqual([
        '/home',
        '/monitoring/cooperative',
        '/variety-lifecycles',
        '/variety-lifecycles/exceptions',
        '/reports/protocol-compliance',
        '/member-orchards',
        '/orchard-owners',
        '/input-campaigns',
        '/output-contracts',
        '/catalogs/fruit-types',
        '/catalogs/varieties',
        '/catalogs/units',
        '/input-products',
        '/profile',
        '/notifications',
      ]);
    } else {
      expect(links).toEqual([
        '/home',
        ...(shared
          ? [
              '/profile',
              '/catalogs/fruit-types',
              '/catalogs/varieties',
              '/catalogs/units',
              '/input-products',
              '/input-campaigns',
            ]
          : []),
        ...(userRole === 'OrchardOwner'
          ? ['/supply-requests', '/my-delivery-lots', '/my-supply-contributions']
          : []),
        ...(shared ? ['/notifications'] : []),
      ]);
    }
    expect(items.some((item) => item.id === 'orchardManagement')).toBe(ownerGroup);
    const analysis = analyzeActiveRoute(
      ROUTES_REGISTRY,
      true,
      (path) => path === '/member-orchards',
      userRole,
    );
    expect(analysis.activeId).toBe(memberOrchards ? 'orchards' : undefined);
  });

  it('hides protected links and contextual owner links while the session is not authenticated', () => {
    const items = buildMenuItems(
      ROUTES_REGISTRY,
      mockNavLabelsVi,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { userRole: 'OrchardOwner' },
    );
    expect(items.map((item) => item.id)).toEqual(['home']);
  });

  it('filters nested roles without opening a restricted parent or retaining empty groups', () => {
    const registry: RouterChildModel = {
      restrictedParent: {
        title: 'Cooperative',
        protected: true,
        role: ['CooperativeRepresentative'],
        child: { publicChild: { title: 'Public', protected: false, router: '/public' } },
      },
      group: {
        title: 'Group',
        protected: false,
        child: {
          cooperativeChild: {
            title: 'Cooperative',
            protected: true,
            role: ['CooperativeRepresentative'],
            router: '/coop',
          },
        },
      },
      shared: {
        title: 'Shared',
        protected: true,
        router: '/shared',
        child: {
          ownerChild: {
            title: 'Owner',
            protected: true,
            role: ['OrchardOwner'],
            router: '/shared/owner',
          },
        },
      },
    };
    const items = buildMenuItems(
      registry,
      {},
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { userRole: 'UnknownRole' },
    );
    expect(items.map((item) => item.routerLink)).toEqual(['/shared']);
    expect(items[0]?.items).toBeUndefined();
  });

  it('should exclude logout item when user is authenticated but onLogout is omitted', () => {
    const items = buildMenuItems(ROUTES_REGISTRY, mockNavLabelsVi, true);
    expect(items.find((i) => i.id === 'logout')).toBeUndefined();
    expect(items.find((i) => i.label === 'Đăng xuất')).toBeUndefined();
  });

  it('should handle nested groups and exclude empty groups', () => {
    const registryWithGroups: RouterChildModel = {
      services: {
        title: 'nav.services',
        icon: 'pi pi-cog',
        displayInNav: true,
        protected: false,
        child: {
          subA: {
            path: 'sub-a',
            router: '/services/sub-a',
            title: 'nav.subA',
            displayInNav: true,
            protected: false,
          },
          subB: {
            path: 'sub-b',
            router: '/services/sub-b',
            title: 'nav.subB',
            displayInNav: false,
            protected: false,
          },
        },
      },
      emptyGroup: {
        title: 'nav.emptyGroup',
        icon: 'pi pi-folder',
        displayInNav: true,
        protected: false,
        child: {
          hiddenChild: {
            path: 'hidden',
            router: '/hidden',
            title: 'nav.hidden',
            displayInNav: false,
            protected: false,
          },
        },
      },
    };

    const navLabels: Record<string, string> = {
      services: 'Dịch vụ',
      subA: 'Dịch vụ con A',
      subB: 'Dịch vụ con B',
      emptyGroup: 'Nhóm rỗng',
      hidden: 'Ẩn',
    };

    const items = buildMenuItems(registryWithGroups, navLabels);

    // services has 1 visible child, emptyGroup has 0 visible children
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('Dịch vụ');
    expect(items[0].routerLink).toBeUndefined();
    expect(items[0].items).toHaveLength(1);
    expect(items[0].items?.[0].label).toBe('Dịch vụ con A');
    expect(items[0].items?.[0].routerLink).toBe('/services/sub-a');
  });

  it('should render node with router and hidden children as a leaf link with items: undefined', () => {
    const registryWithRouterAndHiddenChildren: RouterChildModel = {
      dashboard: {
        path: 'dashboard',
        router: '/dashboard',
        title: 'nav.dashboard',
        icon: 'pi pi-chart-bar',
        displayInNav: true,
        protected: false,
        child: {
          secretWidget: {
            path: 'secret',
            router: '/dashboard/secret',
            title: 'nav.secret',
            displayInNav: false,
            protected: false,
          },
        },
      },
    };

    const navLabels: Record<string, string> = {
      dashboard: 'Bảng điều khiển',
      secret: 'Bí mật',
    };

    const items = buildMenuItems(registryWithRouterAndHiddenChildren, navLabels);

    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.label).toBe('Bảng điều khiển');
    expect(item.routerLink).toBe('/dashboard');
    expect(item.items).toBeUndefined();
  });

  it('should fallback to empty string label when navLabels missing key', () => {
    const singleItemRegistry: RouterChildModel = {
      demo: {
        path: 'demo',
        router: '/demo',
        title: 'nav.missingKey',
        displayInNav: true,
        protected: false,
      },
    };

    const items = buildMenuItems(singleItemRegistry, {});
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('');
  });

  it('should attach onItemSelect command to link items when callback is provided', () => {
    const onItemSelectSpy = vi.fn();
    const items = buildMenuItems(
      {
        home: ROUTES_REGISTRY.home,
        second: {
          title: 'Second public page',
          router: '/second',
          displayInNav: true,
          protected: false,
        },
      },
      mockNavLabelsVi,
      false,
      undefined,
      onItemSelectSpy,
    );

    const homeItem = items.find((i) => i.routerLink === '/home');
    expect(homeItem).toBeDefined();
    expect(homeItem?.command).toBeDefined();

    homeItem?.command?.({ item: homeItem });
    expect(onItemSelectSpy).toHaveBeenCalledTimes(1);

    const secondItem = items.find((i) => i.routerLink === '/second');
    expect(secondItem).toBeDefined();
    expect(secondItem?.command).toBeDefined();

    secondItem?.command?.({ item: secondItem });
    expect(onItemSelectSpy).toHaveBeenCalledTimes(2);
  });

  it('should invoke both onLogout and onItemSelect when authenticated logout item is clicked', () => {
    const onLogoutSpy = vi.fn();
    const onItemSelectSpy = vi.fn();
    const items = buildMenuItems(
      ROUTES_REGISTRY,
      mockNavLabelsVi,
      true,
      onLogoutSpy,
      onItemSelectSpy,
    );

    const logoutItem = items.find((i) => i.label === 'Đăng xuất');
    expect(logoutItem).toBeDefined();

    logoutItem?.command?.({ item: logoutItem });
    expect(onLogoutSpy).toHaveBeenCalledTimes(1);
    expect(onItemSelectSpy).toHaveBeenCalledTimes(1);
  });

  it('should propagate onItemSelect callback to nested child items', () => {
    const onItemSelectSpy = vi.fn();
    const registryWithNested: RouterChildModel = {
      group: {
        title: 'nav.services',
        icon: 'pi pi-folder',
        displayInNav: true,
        protected: false,
        child: {
          subItem: {
            path: 'sub-item',
            router: '/group/sub-item',
            title: 'nav.subItem',
            displayInNav: true,
            protected: false,
          },
        },
      },
    };

    const navLabels: Record<string, string> = {
      services: 'Dịch vụ',
      subItem: 'Dịch vụ con',
    };

    const items = buildMenuItems(registryWithNested, navLabels, false, undefined, onItemSelectSpy);

    expect(items).toHaveLength(1);
    const childItem = items[0].items?.[0];
    expect(childItem).toBeDefined();
    expect(childItem?.command).toBeDefined();

    childItem?.command?.({ item: childItem });
    expect(onItemSelectSpy).toHaveBeenCalledTimes(1);
  });

  it('should not define command on link items when onItemSelect is not provided', () => {
    const items = buildMenuItems(ROUTES_REGISTRY, mockNavLabelsVi, false);
    const homeItem = items.find((i) => i.routerLink === '/home');
    expect(homeItem).toBeDefined();
    expect(homeItem?.command).toBeUndefined();
  });

  describe('D1 — Active route matching and hierarchy', () => {
    const nestedRegistry: RouterChildModel = {
      home: {
        path: '',
        router: '/',
        title: 'nav.home',
        icon: 'pi pi-home',
        displayInNav: true,
        protected: false,
      },
      services: {
        path: 'services',
        router: '/services',
        title: 'nav.services',
        icon: 'pi pi-cog',
        displayInNav: true,
        protected: false,
        child: {
          subA: {
            path: 'sub-a',
            router: '/services/sub-a',
            title: 'nav.subA',
            icon: 'pi pi-file',
            displayInNav: true,
            protected: false,
          },
          subB: {
            path: 'sub-b',
            router: '/services/sub-b',
            title: 'nav.subB',
            icon: 'pi pi-folder',
            displayInNav: true,
            protected: false,
            child: {
              leaf1: {
                path: 'leaf-1',
                router: '/services/sub-b/leaf-1',
                title: 'nav.leaf1',
                displayInNav: true,
                protected: false,
              },
            },
          },
        },
      },
      groupOnly: {
        title: 'nav.groupOnly',
        icon: 'pi pi-list',
        displayInNav: true,
        protected: false,
        child: {
          groupChild: {
            path: 'child',
            router: '/group/child',
            title: 'nav.groupChild',
            displayInNav: true,
            protected: false,
          },
        },
      },
    };

    const nestedLabels: Record<string, string> = {
      home: 'Trang chủ',
      services: 'Dịch vụ',
      subA: 'Dịch vụ A',
      subB: 'Dịch vụ B',
      leaf1: 'Chi tiết 1',
      groupOnly: 'Nhóm thuần',
      groupChild: 'Mục nhóm',
    };

    it('should mark Home as current-route when active route is root path', () => {
      const isRouteActive = (path: string) => path === '/';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const homeItem = items.find((i) => i.id === 'home');
      expect(homeItem?.isCurrentRoute).toBe(true);
      expect(homeItem?.isAncestorActive).toBe(false);
      expect(homeItem?.styleClass).toContain('current-route');

      const servicesItem = items.find((i) => i.id === 'services');
      expect(servicesItem?.isCurrentRoute).toBe(false);
      expect(servicesItem?.isAncestorActive).toBe(false);
    });

    it('should not mark a hidden Login route as current', () => {
      // Simulating router.isActive('/auth/login', { paths: 'exact', queryParams: 'ignored', fragment: 'ignored' })
      const isRouteActive = (path: string) => path === '/auth/login';
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        mockNavLabelsVi,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const loginItem = items.find((i) => i.routerLink === '/auth/login');
      expect(loginItem).toBeUndefined();
      expect(items.filter((item) => item.isCurrentRoute)).toHaveLength(0);

      const homeItem = items.find((i) => i.routerLink === '/home');
      expect(homeItem?.isCurrentRoute).toBe(false);
      expect(homeItem?.styleClass).not.toContain('current-route');
    });

    it('should reject near-prefix paths like /home-extra and select exactly 0 current items', () => {
      const isRouteActive = (path: string) => path === '/home-extra';
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        mockNavLabelsVi,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const currentItems = items.filter((i) => i.isCurrentRoute);
      expect(currentItems).toHaveLength(0);
    });

    it('should mark child as current-route and parent as ancestor-active in nested hierarchy', () => {
      const isRouteActive = (path: string) => path === '/services/sub-a';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const servicesParent = items.find((i) => i.id === 'services');
      expect(servicesParent?.isCurrentRoute).toBe(false);
      expect(servicesParent?.isAncestorActive).toBe(true);
      expect(servicesParent?.styleClass).toContain('ancestor-active');

      const subAChild = servicesParent?.items?.find((i) => i.id === 'services.subA');
      expect(subAChild?.isCurrentRoute).toBe(true);
      expect(subAChild?.isAncestorActive).toBe(false);
      expect(subAChild?.styleClass).toContain('current-route');
    });

    it('should mark deep grandchild as current-route and all lineage nodes as ancestor-active', () => {
      const isRouteActive = (path: string) => path === '/services/sub-b/leaf-1';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const servicesRoot = items.find((i) => i.id === 'services');
      expect(servicesRoot?.isCurrentRoute).toBe(false);
      expect(servicesRoot?.isAncestorActive).toBe(true);

      const subBNode = servicesRoot?.items?.find((i) => i.id === 'services.subB');
      expect(subBNode?.isCurrentRoute).toBe(false);
      expect(subBNode?.isAncestorActive).toBe(true);

      const leafNode = subBNode?.items?.find((i) => i.id === 'services.subB.leaf1');
      expect(leafNode?.isCurrentRoute).toBe(true);
      expect(leafNode?.isAncestorActive).toBe(false);
    });

    it('should mark parent as current-route (not ancestor) when direct URL matches parent', () => {
      const isRouteActive = (path: string) => path === '/services';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const servicesParent = items.find((i) => i.id === 'services');
      expect(servicesParent?.isCurrentRoute).toBe(true);
      expect(servicesParent?.isAncestorActive).toBe(false);
      expect(servicesParent?.styleClass).toContain('current-route');

      const subAChild = servicesParent?.items?.find((i) => i.id === 'services.subA');
      expect(subAChild?.isCurrentRoute).toBe(false);
      expect(subAChild?.isAncestorActive).toBe(false);
    });

    it('should mark group without router as ancestor-active when its child is active', () => {
      const isRouteActive = (path: string) => path === '/group/child';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const groupNode = items.find((i) => i.id === 'groupOnly');
      expect(groupNode?.routerLink).toBeUndefined();
      expect(groupNode?.isAncestorActive).toBe(true);
      expect(groupNode?.isCurrentRoute).toBe(false);

      const childNode = groupNode?.items?.find((i) => i.id === 'groupOnly.groupChild');
      expect(childNode?.isCurrentRoute).toBe(true);
    });

    it('should not mark parent as ancestor when matching descendant is filtered out', () => {
      const registryWithHiddenDescendant: RouterChildModel = {
        adminGroup: {
          title: 'nav.admin',
          icon: 'pi pi-lock',
          displayInNav: true,
          protected: true, // Only for authenticated users
          child: {
            adminChild: {
              path: 'secret',
              router: '/admin/secret',
              title: 'nav.secret',
              displayInNav: true,
              protected: true,
            },
          },
        },
      };

      const isRouteActive = (path: string) => path === '/admin/secret';
      // User is anonymous (false), so adminGroup and adminChild are filtered out
      const items = buildMenuItems(
        registryWithHiddenDescendant,
        { admin: 'Quản trị', secret: 'Bí mật' },
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      expect(items).toHaveLength(0);
    });

    it('should select exactly 0 current items when URL matches no menu item', () => {
      const isRouteActive = (path: string) => path === '/unmatched-route';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const flatten = (list: AppNavMenuItem[]): AppNavMenuItem[] => {
        return list.flatMap((item) => [item, ...(item.items ? flatten(item.items) : [])]);
      };

      const allItems = flatten(items);
      const currentList = allItems.filter((i) => i.isCurrentRoute);
      const ancestorList = allItems.filter((i) => i.isAncestorActive);

      expect(currentList).toHaveLength(0);
      expect(ancestorList).toHaveLength(0);
    });

    it('should distinguish user-expanded items from ancestor-active items', () => {
      // Active route is Home
      const isRouteActive = (path: string) => path === '/';
      // User manually expanded services panel
      const expandedItemIds = new Set(['services']);

      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
        expandedItemIds,
      );

      const servicesItem = items.find((i) => i.id === 'services');
      expect(servicesItem?.expanded).toBe(true);
      expect(servicesItem?.isAncestorActive).toBe(false);
      expect(servicesItem?.isCurrentRoute).toBe(false);
      expect(servicesItem?.styleClass).toBe('app-nav-item');
    });

    it('should preserve user manual collapse even if item is an ancestor of active route', () => {
      const isRouteActive = (path: string) => path === '/services/sub-a';
      // User explicitly collapsed services panel (empty set)
      const expandedItemIds = new Set<string>();

      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
        expandedItemIds,
      );

      const servicesItem = items.find((i) => i.id === 'services');
      expect(servicesItem?.isAncestorActive).toBe(true);
      expect(servicesItem?.expanded).toBe(false);
    });

    it('should auto-expand ancestor items by default when expandedItemIds is not provided', () => {
      const isRouteActive = (path: string) => path === '/services/sub-a';
      const items = buildMenuItems(
        nestedRegistry,
        nestedLabels,
        false,
        undefined,
        undefined,
        isRouteActive,
      );

      const servicesParent = items.find((i) => i.id === 'services');
      expect(servicesParent?.isAncestorActive).toBe(true);
      expect(servicesParent?.expanded).toBe(true);
    });
  });

  describe('buildContextualOrchardMenuItems (UC-033/034/035/068/074/075/078/079/Issue15)', () => {
    const orchardLabels: Record<string, string> = {
      'Orchard Management': 'Quản lý vườn',
      'Owner Operational Monitoring': 'Giám sát vận hành chủ vườn',
      'Season Compare': 'So sánh mùa vụ',
      'Production Summary': 'Tổng kết sản xuất',
      'Orchard Map Workspace': 'Bản đồ vườn',
      'Orchard Inventory': 'Kho vật tư',
      'Labor Costs': 'Chi phí nhân công',
      'Operational Expenses': 'Chi phí vận hành',
      'Operational Cost Summary': 'Tổng hợp chi phí',
      'Material Consumption': 'Tiêu hao vật tư',
      'Harvest Grades': 'Hạng thu hoạch',
      Harvests: 'Thu hoạch',
      'Season Results': 'Kết quả mùa vụ',
      'Variety Lifecycles': 'Vòng đời cây trồng',
      'Crop Seasons': 'Mùa vụ',
      'Care Tasks': 'Công việc chăm sóc',
      'Orchard Plants': 'Cây trồng',
      'Field Inspections': 'Kiểm tra vườn',
      'Abnormal Findings': 'Bất thường vườn',
      'Please select an orchard before accessing this feature':
        'Cần chọn vườn trước khi truy cập tính năng này',
    };
    const validOrchardId = '11111111-1111-4111-8111-111111111111';

    it('should return undefined when userRole is not OrchardOwner', () => {
      const itemsAnonymous = buildContextualOrchardMenuItems({
        orchardId: validOrchardId,
        userRole: null,
        navLabels: orchardLabels,
      });
      expect(itemsAnonymous).toBeUndefined();

      const itemsAdmin = buildContextualOrchardMenuItems({
        orchardId: validOrchardId,
        userRole: 'Admin',
        navLabels: orchardLabels,
      });
      expect(itemsAdmin).toBeUndefined();
    });

    it.each(['CooperativeRepresentative', 'Worker', 'UnknownRole'])(
      'excludes the orchard group for %s in both contextual and full menus',
      (userRole) => {
        expect(
          buildContextualOrchardMenuItems({ userRole, navLabels: orchardLabels }),
        ).toBeUndefined();
        const items = buildMenuItems(
          ROUTES_REGISTRY,
          orchardLabels,
          true,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          { userRole },
        );
        expect(items.find((item) => item.id === 'orchardManagement')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardInventoryItems')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardLaborCosts')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardOperationalExpenses')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardCostSummary')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardMaterialConsumption')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardHarvestGrades')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardHarvests')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardSeasonResults')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardVarietyLifecycles')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardCropSeasons')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardCareTasks')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardPlants')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardInspections')).toBeUndefined();
        expect(items.find((item) => item.id === 'orchardFindings')).toBeUndefined();
      },
    );

    it('does not build the labor costs link for non-owner roles', () => {
      expect(
        buildContextualOrchardMenuItems({
          userRole: 'CooperativeRepresentative',
          navLabels: orchardLabels,
        }),
      ).toBeUndefined();
    });

    it('does not build the operational expenses link for non-owner roles', () => {
      expect(
        buildContextualOrchardMenuItems({
          userRole: 'CooperativeRepresentative',
          navLabels: orchardLabels,
        }),
      ).toBeUndefined();
    });

    it('should build active static contextual items from route registry when user is OrchardOwner', () => {
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: validOrchardId,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        idScope: 'desktop',
      });

      expect(groupItem).toBeDefined();
      expect(groupItem?.id).toBe('orchardManagement');
      expect(groupItem?.label).toBe('Quản lý vườn');
      expect(groupItem?.items).toHaveLength(18);
      expect(groupItem?.items?.map((i) => i.id)).toEqual([
        'monitoringOwner',
        'monitoringCompare',
        'monitoringProductionSummary',
        'orchardMap',
        'orchardInventoryItems',
        'orchardLaborCosts',
        'orchardOperationalExpenses',
        'orchardCostSummary',
        'orchardMaterialConsumption',
        'orchardHarvestGrades',
        'orchardHarvests',
        'orchardSeasonResults',
        'orchardVarietyLifecycles',
        'orchardCropSeasons',
        'orchardCareTasks',
        'orchardPlants',
        'orchardInspections',
        'orchardFindings',
      ]);

      const monitoringItem = groupItem?.items?.find((i) => i.id === 'monitoringOwner');
      expect(monitoringItem).toBeDefined();
      expect(monitoringItem?.label).toBe('Giám sát vận hành chủ vườn');
      expect(monitoringItem?.routerLink).toBe('/monitoring/owner');
      expect(monitoringItem?.icon).toBe('pi pi-chart-line');
      expect(monitoringItem?.isMissingContext).toBe(false);
      expect(monitoringItem?.descId).toBeUndefined();

      const mapItem = groupItem?.items?.find((i) => i.id === 'orchardMap');
      expect(mapItem).toBeDefined();
      expect(mapItem?.label).toBe('Bản đồ vườn');
      expect(mapItem?.routerLink).toBe('/orchard/map');
      expect(mapItem?.icon).toBe('pi pi-map');
      expect(mapItem?.isMissingContext).toBe(false);
      expect(mapItem?.descId).toBeUndefined();

      const inventoryItem = groupItem?.items?.find((i) => i.id === 'orchardInventoryItems');
      expect(inventoryItem?.id).toBe('orchardInventoryItems');
      expect(inventoryItem?.label).toBe('Kho vật tư');
      expect(inventoryItem?.icon).toBe('pi pi-warehouse');
      expect(inventoryItem?.routerLink).toBe(ROUTES_REGISTRY.orchardInventoryItems.router);
      expect(inventoryItem?.isMissingContext).toBe(false);
      expect(inventoryItem?.descId).toBeUndefined();

      const laborCostsItem = groupItem?.items?.find((i) => i.id === 'orchardLaborCosts');
      expect(laborCostsItem?.id).toBe('orchardLaborCosts');
      expect(laborCostsItem?.label).toBe('Chi phí nhân công');
      expect(laborCostsItem?.icon).toBe('pi pi-wallet');
      expect(laborCostsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardLaborCosts.router);
      expect(laborCostsItem?.isMissingContext).toBe(false);
      expect(laborCostsItem?.descId).toBeUndefined();
      expect(laborCostsItem?.isCurrentRoute).toBe(false);

      const operationalExpensesItem = groupItem?.items?.find(
        (i) => i.id === 'orchardOperationalExpenses',
      );
      expect(operationalExpensesItem?.id).toBe('orchardOperationalExpenses');
      expect(operationalExpensesItem?.label).toBe('Chi phí vận hành');
      expect(operationalExpensesItem?.icon).toBe('pi pi-receipt');
      expect(operationalExpensesItem?.routerLink).toBe(
        ROUTES_REGISTRY.orchardOperationalExpenses.router,
      );
      expect(operationalExpensesItem?.isMissingContext).toBe(false);
      expect(operationalExpensesItem?.descId).toBeUndefined();
      expect(operationalExpensesItem?.isCurrentRoute).toBe(false);

      const costSummaryItem = groupItem?.items?.find((i) => i.id === 'orchardCostSummary');
      expect(costSummaryItem?.label).toBe('Tổng hợp chi phí');
      expect(costSummaryItem?.icon).toBe('pi pi-chart-bar');
      expect(costSummaryItem?.routerLink).toBe(ROUTES_REGISTRY.orchardCostSummary.router);
      expect(costSummaryItem?.isMissingContext).toBe(false);

      const materialItem = groupItem?.items?.find((i) => i.id === 'orchardMaterialConsumption');
      expect(materialItem?.label).toBe('Tiêu hao vật tư');
      expect(materialItem?.icon).toBe('pi pi-chart-pie');
      expect(materialItem?.routerLink).toBe(ROUTES_REGISTRY.orchardMaterialConsumption.router);
      expect(materialItem?.isMissingContext).toBe(false);

      const harvestGradesItem = groupItem?.items?.find((i) => i.id === 'orchardHarvestGrades');
      expect(harvestGradesItem?.label).toBe('Hạng thu hoạch');
      expect(harvestGradesItem?.icon).toBe('pi pi-tags');
      expect(harvestGradesItem?.routerLink).toBe(ROUTES_REGISTRY.orchardHarvestGrades.router);
      expect(harvestGradesItem?.isMissingContext).toBe(false);

      const harvestsItem = groupItem?.items?.find((i) => i.id === 'orchardHarvests');
      expect(harvestsItem?.label).toBe('Thu hoạch');
      expect(harvestsItem?.icon).toBe('pi pi-box');
      expect(harvestsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardHarvests.router);
      expect(harvestsItem?.isMissingContext).toBe(false);

      const seasonResultsItem = groupItem?.items?.find((i) => i.id === 'orchardSeasonResults');
      expect(seasonResultsItem?.label).toBe('Kết quả mùa vụ');
      expect(seasonResultsItem?.icon).toBe('pi pi-chart-line');
      expect(seasonResultsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardSeasonResults.router);
      expect(seasonResultsItem?.isMissingContext).toBe(false);

      const varietyLifecycleItem = groupItem?.items?.find(
        (i) => i.id === 'orchardVarietyLifecycles',
      );
      expect(varietyLifecycleItem?.label).toBe('Vòng đời cây trồng');
      expect(varietyLifecycleItem?.icon).toBe('pi pi-sitemap');
      expect(varietyLifecycleItem?.routerLink).toBe(
        ROUTES_REGISTRY.orchardVarietyLifecycles.router,
      );
      expect(varietyLifecycleItem?.isMissingContext).toBe(false);

      const cropSeasonItem = groupItem?.items?.find((i) => i.id === 'orchardCropSeasons');
      expect(cropSeasonItem?.id).toBe('orchardCropSeasons');
      expect(cropSeasonItem?.label).toBe('Mùa vụ');
      expect(cropSeasonItem?.icon).toBe('pi pi-calendar');
      expect(cropSeasonItem?.routerLink).toBe(ROUTES_REGISTRY.orchardCropSeasons.router);
      expect(cropSeasonItem?.isMissingContext).toBe(false);

      const careTaskItem = groupItem?.items?.find((i) => i.id === 'orchardCareTasks');
      expect(careTaskItem?.id).toBe('orchardCareTasks');
      expect(careTaskItem?.label).toBe('Công việc chăm sóc');
      expect(careTaskItem?.icon).toBe('pi pi-check-square');
      expect(careTaskItem?.routerLink).toBe(ROUTES_REGISTRY.orchardCareTasks.router);
      expect(careTaskItem?.isMissingContext).toBe(false);

      const plantsItem = groupItem?.items?.find((i) => i.id === 'orchardPlants');
      expect(plantsItem?.id).toBe('orchardPlants');
      expect(plantsItem?.label).toBe('Cây trồng');
      expect(plantsItem?.icon).toBe('pi pi-sun');
      expect(plantsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardPlants.router);
      expect(plantsItem?.isMissingContext).toBe(false);

      const inspectionsItem = groupItem?.items?.find((i) => i.id === 'orchardInspections');
      expect(inspectionsItem?.id).toBe('orchardInspections');
      expect(inspectionsItem?.label).toBe('Kiểm tra vườn');
      expect(inspectionsItem?.icon).toBe('pi pi-search');
      expect(inspectionsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardInspections.router);
      expect(inspectionsItem?.isMissingContext).toBe(false);

      const findingsItem = groupItem?.items?.find((i) => i.id === 'orchardFindings');
      expect(findingsItem?.id).toBe('orchardFindings');
      expect(findingsItem?.label).toBe('Bất thường vườn');
      expect(findingsItem?.icon).toBe('pi pi-exclamation-triangle');
      expect(findingsItem?.routerLink).toBe(ROUTES_REGISTRY.orchardFindings.router);
      expect(findingsItem?.isMissingContext).toBe(false);
    });

    it('should build enabled static links for OrchardOwner even when orchardId is null', () => {
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: null,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        idScope: 'desktop',
      });

      expect(groupItem).toBeDefined();
      expect(groupItem?.items).toHaveLength(18);

      const monitoringItem = groupItem?.items?.find((i) => i.id === 'monitoringOwner');
      expect(monitoringItem).toBeDefined();
      expect(monitoringItem?.routerLink).toBe('/monitoring/owner');
      expect(monitoringItem?.isMissingContext).toBe(false);

      const mapItem = groupItem?.items?.find((i) => i.id === 'orchardMap');
      expect(mapItem).toBeDefined();
      expect(mapItem?.routerLink).toBe('/orchard/map');
      expect(mapItem?.isMissingContext).toBe(false);

      const inventoryItem = groupItem?.items?.find((item) => item.id === 'orchardInventoryItems');
      expect(inventoryItem).toBeDefined();
      expect(inventoryItem?.routerLink).toBe('/orchard/inventory-items');
      expect(inventoryItem?.isMissingContext).toBe(false);

      const laborCostsItem = groupItem?.items?.find((item) => item.id === 'orchardLaborCosts');
      expect(laborCostsItem).toBeDefined();
      expect(laborCostsItem?.routerLink).toBe('/orchard/labor-costs');
      expect(laborCostsItem?.isMissingContext).toBe(false);

      const operationalExpensesItem = groupItem?.items?.find(
        (item) => item.id === 'orchardOperationalExpenses',
      );
      expect(operationalExpensesItem).toBeDefined();
      expect(operationalExpensesItem?.routerLink).toBe('/orchard/operational-expenses');
      expect(operationalExpensesItem?.isMissingContext).toBe(false);

      const varietyLifecycleItem = groupItem?.items?.find(
        (item) => item.id === 'orchardVarietyLifecycles',
      );
      expect(varietyLifecycleItem).toBeDefined();
      expect(varietyLifecycleItem?.routerLink).toBe('/orchard/variety-lifecycles');
      expect(varietyLifecycleItem?.isMissingContext).toBe(false);

      const cropSeasonItem = groupItem?.items?.find((item) => item.id === 'orchardCropSeasons');
      expect(cropSeasonItem).toBeDefined();
      expect(cropSeasonItem?.routerLink).toBe('/orchard/crop-seasons');
      expect(cropSeasonItem?.isMissingContext).toBe(false);

      const careTaskItem = groupItem?.items?.find((item) => item.id === 'orchardCareTasks');
      expect(careTaskItem).toBeDefined();
      expect(careTaskItem?.routerLink).toBe('/orchard/care-tasks');
      expect(careTaskItem?.isMissingContext).toBe(false);

      const plantsItem = groupItem?.items?.find((item) => item.id === 'orchardPlants');
      expect(plantsItem).toBeDefined();
      expect(plantsItem?.routerLink).toBe('/orchard/plants');
      expect(plantsItem?.isMissingContext).toBe(false);

      const inspectionsItem = groupItem?.items?.find((item) => item.id === 'orchardInspections');
      expect(inspectionsItem).toBeDefined();
      expect(inspectionsItem?.routerLink).toBe('/orchard/inspections');
      expect(inspectionsItem?.isMissingContext).toBe(false);

      const findingsItem = groupItem?.items?.find((item) => item.id === 'orchardFindings');
      expect(findingsItem).toBeDefined();
      expect(findingsItem?.routerLink).toBe('/orchard/findings');
      expect(findingsItem?.isMissingContext).toBe(false);
    });

    it('marks inventory current and the orchard group active and expanded on the inventory URL', () => {
      const onItemSelect = vi.fn();
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        onItemSelect,
        (path) => path === '/orchard/inventory-items',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      expect(group?.isAncestorActive).toBe(true);
      expect(group?.styleClass).toContain('ancestor-active');
      expect(group?.expanded).toBe(true);
      expect(group?.items).toHaveLength(18);
      expect(group?.items?.filter((item) => item.isCurrentRoute)).toHaveLength(1);
      const inventoryItem = group?.items?.find((item) => item.id === 'orchardInventoryItems');
      expect(inventoryItem?.isCurrentRoute).toBe(true);
      expect(inventoryItem?.styleClass).toContain('current-route');
      inventoryItem?.command?.({ item: inventoryItem });
      expect(onItemSelect).toHaveBeenCalledTimes(1);
      expect(items.filter((item) => item.id === 'orchardInventoryItems')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardLaborCosts')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardOperationalExpenses')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardHarvestGrades')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardHarvests')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardSeasonResults')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardVarietyLifecycles')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardCropSeasons')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardCareTasks')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardPlants')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardInspections')).toHaveLength(0);
      expect(items.filter((item) => item.id === 'orchardFindings')).toHaveLength(0);
    });

    it('marks season results current on the season results URL', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        undefined,
        (path) => path === '/orchard/season-results',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      expect(group?.isAncestorActive).toBe(true);
      expect(group?.items?.filter((item) => item.isCurrentRoute)).toHaveLength(1);
      const seasonResultsItem = group?.items?.find((item) => item.id === 'orchardSeasonResults');
      expect(seasonResultsItem?.isCurrentRoute).toBe(true);
    });

    it('marks orchardVarietyLifecycles current when active route is /orchard/variety-lifecycles', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        undefined,
        (path) => path === '/orchard/variety-lifecycles',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      const lifecycleItem = group?.items?.find((item) => item.id === 'orchardVarietyLifecycles');
      expect(group?.isAncestorActive).toBe(true);
      expect(lifecycleItem?.isCurrentRoute).toBe(true);
      expect(lifecycleItem?.styleClass).toContain('current-route');
    });

    it('marks orchardCropSeasons current when active route is /orchard/crop-seasons', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        undefined,
        (path) => path === '/orchard/crop-seasons',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      const cropSeasonItem = group?.items?.find((item) => item.id === 'orchardCropSeasons');
      expect(group?.isAncestorActive).toBe(true);
      expect(cropSeasonItem?.isCurrentRoute).toBe(true);
      expect(cropSeasonItem?.styleClass).toContain('current-route');
    });

    it('marks orchardCareTasks current when active route is /orchard/care-tasks', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        undefined,
        (path) => path === '/orchard/care-tasks',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      const careTaskItem = group?.items?.find((item) => item.id === 'orchardCareTasks');
      expect(group?.isAncestorActive).toBe(true);
      expect(careTaskItem?.isCurrentRoute).toBe(true);
      expect(careTaskItem?.styleClass).toContain('current-route');
    });

    it('marks orchardPlants current when active route is /orchard/plants', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        orchardLabels,
        true,
        undefined,
        undefined,
        (path) => path === '/orchard/plants',
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const group = items.find((item) => item.id === 'orchardManagement');
      const plantsItem = group?.items?.find((item) => item.id === 'orchardPlants');
      expect(group?.isAncestorActive).toBe(true);
      expect(plantsItem?.isCurrentRoute).toBe(true);
      expect(plantsItem?.styleClass).toContain('current-route');
    });

    it('marks orchardInspections and orchardFindings current on their active routes', () => {
      for (const [id, route] of [
        ['orchardInspections', '/orchard/inspections'],
        ['orchardFindings', '/orchard/findings'],
      ] as const) {
        const items = buildMenuItems(
          ROUTES_REGISTRY,
          orchardLabels,
          true,
          undefined,
          undefined,
          (path) => path === route,
          undefined,
          undefined,
          { userRole: 'OrchardOwner' },
        );
        const group = items.find((item) => item.id === 'orchardManagement');
        const activeItem = group?.items?.find((item) => item.id === id);
        expect(group?.isAncestorActive).toBe(true);
        expect(activeItem?.isCurrentRoute).toBe(true);
        expect(activeItem?.styleClass).toContain('current-route');
      }
    });

    it('preserves manual collapse of the orchard ancestor on the inventory URL', () => {
      const group = buildContextualOrchardMenuItems({
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        isRouteActive: (path) => path === '/orchard/inventory-items',
        expandedItemIds: new Set<string>(),
      });
      expect(group?.isAncestorActive).toBe(true);
      expect(group?.expanded).toBe(false);
    });

    it('should mark active contextual child item when isRouteActive matches /orchard/map', () => {
      const isRouteActive = (path: string) => path === '/orchard/map';
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: null,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        idScope: 'desktop',
        isRouteActive,
      });

      expect(groupItem).toBeDefined();
      expect(groupItem?.isAncestorActive).toBe(true);

      const mapItem = groupItem?.items?.find((i) => i.id === 'orchardMap');
      expect(mapItem?.isCurrentRoute).toBe(true);
      expect(mapItem?.routerLink).toBe('/orchard/map');

      const inventoryItem = groupItem?.items?.find((item) => item.id === 'orchardInventoryItems');
      expect(inventoryItem?.isCurrentRoute).toBe(false);
      const laborCostsItem = groupItem?.items?.find((item) => item.id === 'orchardLaborCosts');
      expect(laborCostsItem?.isCurrentRoute).toBe(false);
      const operationalExpensesItem = groupItem?.items?.find(
        (item) => item.id === 'orchardOperationalExpenses',
      );
      expect(operationalExpensesItem?.isCurrentRoute).toBe(false);
    });

    it('should not mark child as active when route does not match', () => {
      const isRouteActive = (path: string) => path === '/home';
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: null,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        idScope: 'desktop',
        isRouteActive,
      });

      expect(groupItem).toBeDefined();
      expect(groupItem?.isAncestorActive).toBe(false);

      const mapItem = groupItem?.items?.find((i) => i.id === 'orchardMap');
      expect(mapItem?.isCurrentRoute).toBe(false);
      const inventoryItem = groupItem?.items?.find((item) => item.id === 'orchardInventoryItems');
      expect(inventoryItem?.isCurrentRoute).toBe(false);
      const laborCostsItem = groupItem?.items?.find((item) => item.id === 'orchardLaborCosts');
      expect(laborCostsItem?.isCurrentRoute).toBe(false);
      const operationalExpensesItem = groupItem?.items?.find(
        (item) => item.id === 'orchardOperationalExpenses',
      );
      expect(operationalExpensesItem?.isCurrentRoute).toBe(false);
    });

    it('should mark active contextual monitoring child item and ancestor when isRouteActive matches /monitoring/owner', () => {
      /**
       * Route matching predicate determining if a route destination matches the monitoring owner path.
       *
       * @param {string} path - Target route path to test for active match.
       * @returns {boolean} True if the path strictly equals '/monitoring/owner'.
       */
      const isRouteActive = (path: string): boolean => path === '/monitoring/owner';
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: null,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        idScope: 'desktop',
        isRouteActive,
      });

      expect(groupItem).toBeDefined();
      expect(groupItem?.isAncestorActive).toBe(true);

      const monitoringItem = groupItem?.items?.find((i) => i.id === 'monitoringOwner');
      expect(monitoringItem?.isCurrentRoute).toBe(true);
      expect(monitoringItem?.routerLink).toBe('/monitoring/owner');

      const mapItem = groupItem?.items?.find((i) => i.id === 'orchardMap');
      expect(mapItem?.isCurrentRoute).toBe(false);
    });

    it('should invoke onItemSelect when monitoring child command callback is triggered', () => {
      let itemSelected = false;
      const groupItem = buildContextualOrchardMenuItems({
        orchardId: null,
        userRole: 'OrchardOwner',
        navLabels: orchardLabels,
        onItemSelect: () => {
          itemSelected = true;
        },
      });

      const monitoringItem = groupItem?.items?.find((i) => i.id === 'monitoringOwner');
      expect(monitoringItem?.command).toBeDefined();
      monitoringItem?.command?.({ item: monitoringItem });
      expect(itemSelected).toBe(true);
    });
  });

  describe('notifications navigation visibility', () => {
    const navLabelsWithNotifications: Record<string, string> = {
      Home: 'Trang chủ',
      Demo: 'Trang mẫu',
      Login: 'Đăng nhập',
      Logout: 'Đăng xuất',
      Notifications: 'Thông báo',
    };

    it('should include notifications item for authenticated OrchardOwner', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        navLabelsWithNotifications,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeDefined();
      expect(notifItem?.label).toBe('Thông báo');
      expect(notifItem?.routerLink).toBe('/notifications');
      expect(notifItem?.icon).toBe('pi pi-bell');
    });

    it('should include notifications item for authenticated CooperativeRepresentative', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        navLabelsWithNotifications,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'CooperativeRepresentative' },
      );

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeDefined();
      expect(notifItem?.label).toBe('Thông báo');
      expect(notifItem?.routerLink).toBe('/notifications');
    });

    it('should exclude notifications item for authenticated users with other roles', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        navLabelsWithNotifications,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'FarmManager' },
      );

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeUndefined();
    });

    it('should exclude notifications item for anonymous users', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        navLabelsWithNotifications,
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeUndefined();
    });

    it('should exclude notifications item when userRole is null', () => {
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        navLabelsWithNotifications,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: null },
      );

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeUndefined();
    });

    it('should exclude notifications item when orchardOptions is undefined', () => {
      const items = buildMenuItems(ROUTES_REGISTRY, navLabelsWithNotifications, true);

      const notifItem = items.find((i) => i.id === 'notifications');
      expect(notifItem).toBeUndefined();
    });

    /**
     * Route matching predicate determining if a route destination matches the notifications endpoint.
     *
     * @param {string} path - Target route path to test for active match.
     * @returns {boolean} True if the path strictly equals '/notifications'.
     */
    const isNotificationsRouteActive = (path: string): boolean => path === '/notifications';

    it('should match notifications route with analyzeActiveRoute when authenticated with permitted role', () => {
      const analysis = analyzeActiveRoute(
        ROUTES_REGISTRY,
        true,
        isNotificationsRouteActive,
        'OrchardOwner',
      );
      expect(analysis.activeId).toBe('notifications');
    });

    it.each([
      {
        role: 'OrchardOwner',
        expectedActiveId: 'notifications',
        description: 'permitted OrchardOwner',
      },
      {
        role: 'CooperativeRepresentative',
        expectedActiveId: 'notifications',
        description: 'permitted CooperativeRepresentative',
      },
      { role: null, expectedActiveId: undefined, description: 'null role' },
      { role: undefined, expectedActiveId: undefined, description: 'undefined role' },
      { role: 'FarmManager', expectedActiveId: undefined, description: 'unauthorized role' },
    ])(
      'evaluates active route matching for notifications with $description',
      ({ role, expectedActiveId }) => {
        const analysis = analyzeActiveRoute(
          ROUTES_REGISTRY,
          true,
          isNotificationsRouteActive,
          role,
        );
        expect(analysis.activeId).toBe(expectedActiveId);
      },
    );

    it('should deny active route matching for notifications when role argument is omitted (fail-closed)', () => {
      const analysis = analyzeActiveRoute(ROUTES_REGISTRY, true, isNotificationsRouteActive);
      expect(analysis.activeId).toBeUndefined();
    });
  });
});
