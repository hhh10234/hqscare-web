import { RouterChildModel } from '@core/routing/models/router-item.model';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';

import { analyzeActiveRoute, AppNavMenuItem, buildMenuItems } from './menu-builder';

describe('menu-builder', () => {
  const mockNavLabelsVi: Record<string, string> = {
    Overview: 'Tổng quan',
    Login: 'Đăng nhập',
    Logout: 'Đăng xuất',
    '404 - Not Found': 'Không tìm thấy trang',
  };

  const cooperativeDestinations = [
    ['overview', '/overview'],
    ['cooperativeVarietyLifecycles', '/vietgap-governance/variety-lifecycles'],
    ['orchardCropSeasons', '/crop-seasons'],
    ['cooperativeProtocolExceptions', '/vietgap-governance/exceptions'],
    ['cooperativeProtocolCompliance', '/vietgap-governance/protocol-compliance'],
    ['orchards', '/member-management/member-orchards'],
    ['orchardOwners', '/member-management/orchard-owners'],
    ['inputCampaigns', '/supplies/input-campaigns'],
    ['supplyCapacity', '/supplies/supply-capacity'],
    ['outputContracts', '/supplies/output-contracts'],
    ['crops', '/catalogs/crops'],
    ['units', '/catalogs/units'],
    ['inputProducts', '/catalogs/input-products'],
    ['profile', '/profile'],
    ['notifications', '/notifications'],
  ];

  it('should build menu items from ROUTES_REGISTRY when user is anonymous (not authenticated)', () => {
    const items = buildMenuItems(ROUTES_REGISTRY, mockNavLabelsVi, false);

    expect(items.map((item) => item.routerLink)).toEqual([]);
    expect(items.some((item) => item.id === 'overview')).toBe(false);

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
    const destinations = items
      .flatMap((item) => item.items ?? [item])
      .filter((item) => item.routerLink)
      .map(({ id, routerLink }) => [id, routerLink]);
    expect(items.map((item) => item.id)).toEqual([
      'overview',
      'vietgapGovernance',
      'memberManagement',
      'supplyAndOutput',
      'catalogManagement',
      'profile',
      'notifications',
      'logout',
    ]);
    expect(destinations).toEqual(cooperativeDestinations);
    expect(items.filter((item) => item.items).map((item) => item.items?.length)).toEqual([
      4, 2, 3, 3,
    ]);
    expect(items).toHaveLength(8);

    const homeItem = items.find((i) => i.routerLink === '/overview');
    expect(homeItem).toBeDefined();
    expect(homeItem?.label).toBe('Tổng quan');
    expect(homeItem?.icon).toBe('pi pi-chart-bar');
    expect(homeItem?.routerLinkActiveOptions).toBeUndefined();
    expect(homeItem?.items).toBeUndefined();

    const catalogGroup = items.find((i) => i.id === 'catalogManagement');
    expect(catalogGroup?.items?.find((item) => item.id === 'inputProducts')?.routerLink).toBe(
      '/catalogs/input-products',
    );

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
    const links = items.flatMap((item) => item.items ?? [item]).map((item) => item.routerLink);
    if (userRole === 'CooperativeRepresentative') {
      expect(links).toEqual(cooperativeDestinations.map(([, route]) => route));
    } else if (userRole === 'OrchardOwner') {
      expect(links).toHaveLength(28);
      expect(links).toContain('/notifications');
      expect(links).not.toContain('/member-management/member-orchards');
    } else {
      expect(links).toEqual(['/overview']);
    }
    expect(items.some((item) => item.id === 'orchardManagement')).toBe(ownerGroup);
    const analysis = analyzeActiveRoute(
      ROUTES_REGISTRY,
      true,
      (path) => path === '/member-management/member-orchards',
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
    expect(items.map((item) => item.id)).toEqual([]);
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
        overview: ROUTE_LINKS.overview,
        second: {
          title: 'Second public page',
          router: '/second',
          displayInNav: true,
          protected: false,
        },
      },
      mockNavLabelsVi,
      true,
      undefined,
      onItemSelectSpy,
    );

    const homeItem = items.find((i) => i.routerLink === '/overview');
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
    const items = buildMenuItems(ROUTES_REGISTRY, mockNavLabelsVi, true);
    const homeItem = items.find((i) => i.routerLink === '/overview');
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
        true,
        undefined,
        undefined,
        isRouteActive,
      );

      const loginItem = items.find((i) => i.routerLink === '/auth/login');
      expect(loginItem).toBeUndefined();
      expect(items.filter((item) => item.isCurrentRoute)).toHaveLength(0);

      const homeItem = items.find((i) => i.routerLink === '/overview');
      expect(homeItem?.isCurrentRoute).toBe(false);
      expect(homeItem?.styleClass).not.toContain('current-route');
    });

    it('should reject near-prefix paths like /overview-extra and select exactly 0 current items', () => {
      const isRouteActive = (path: string) => path === '/overview-extra';
      const items = buildMenuItems(
        ROUTES_REGISTRY,
        mockNavLabelsVi,
        true,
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

  describe('Orchard owner navigation', () => {
    const expected = [
      ['overview', '/overview'],
      ['orchardCareTasks', '/care-tasks'],
      ['orchardCropSeasons', '/crop-seasons'],
      ['orchardMap', '/orchard-management/orchard-map'],
      ['orchardPlants', '/orchard-management/plants'],
      ['orchardInspections', '/orchard-management/inspections'],
      ['orchardFindings', '/orchard-management/findings'],
      ['orchardInventoryItems', '/supplies/inventory-items'],
      ['inputCampaigns', '/supplies/input-campaigns'],
      ['orchardMaterialConsumption', '/supplies/material-consumption'],
      ['inputProducts', '/supplies/input-products'],
      ['orchardHarvests', '/harvest-supply/harvests'],
      ['orchardHarvestGrades', '/harvest-supply/harvest-grades'],
      ['supplyBoard', '/harvest-supply/supply-requests'],
      ['myDeliveryLots', '/harvest-supply/my-delivery-lots'],
      ['mySupplyContributions', '/harvest-supply/my-supply-contributions'],
      ['mySettlements', '/harvest-supply/my-settlements'],
      ['orchardLaborCosts', '/cost-management/labor-costs'],
      ['orchardOperationalExpenses', '/cost-management/operational-expenses'],
      ['orchardCostSummary', '/cost-management/cost-summary'],
      ['orchardSeasonResults', '/monitoring/season-results'],
      ['monitoringCompare', '/monitoring/compare'],
      ['monitoringProductionSummary', '/monitoring/production-summary'],
      ['orchardVarietyLifecycles', '/catalogs/variety-lifecycles'],
      ['crops', '/catalogs/crops'],
      ['units', '/catalogs/units'],
      ['notifications', '/notifications'],
      ['profile', '/profile'],
    ];

    it('uses the six groups and all 28 enabled destinations in order without orchard context', () => {
      const select = vi.fn();
      const toggle = vi.fn();
      const menu = buildMenuItems(
        ROUTES_REGISTRY,
        (key) => key,
        true,
        undefined,
        select,
        undefined,
        undefined,
        toggle,
        { userRole: 'OrchardOwner' },
      );
      expect(menu.map(({ id }) => id)).toEqual([
        'overview',
        'orchardCareTasks',
        'orchardCropSeasons',
        'orchardManagement',
        'ownerSupplies',
        'ownerHarvestSupply',
        'ownerCosts',
        'ownerMonitoring',
        'ownerCatalogs',
        'notifications',
        'profile',
      ]);
      const groups = menu.slice(3, 9);
      expect(groups.map(({ label }) => label)).toEqual([
        'Orchard Management',
        'Supplies & Group Purchasing',
        'Harvest & Supply',
        'Cost Management',
        'Monitoring & Reports',
        'Catalogs & Protocols',
      ]);
      expect(groups.map(({ items }) => items?.length)).toEqual([4, 4, 6, 3, 3, 3]);
      expect(groups.every(({ expanded, routerLink }) => !expanded && !routerLink)).toBe(true);
      const links = menu.flatMap((item) => item.items ?? [item]);
      expect(links.map(({ id, routerLink }) => [id, routerLink])).toEqual(expected);
      expect(links.every(({ icon, disabled }) => icon?.startsWith('pi pi-') && !disabled)).toBe(
        true,
      );
      for (const id of ['orchardMap', 'orchardCareTasks', 'overview']) {
        const link = links.find((item) => item.id === id);
        if (!link) throw new Error(`Missing destination: ${id}`);
        link.command?.({ item: link });
      }
      expect(select).toHaveBeenCalledTimes(3);
      const orchardGroup = groups[0];
      orchardGroup.command?.({ item: orchardGroup });
      expect(toggle).toHaveBeenCalledExactlyOnceWith('orchardManagement');
    });

    it('overrides four owner sidebar labels while preserving page titles and the cooperative catalog label', () => {
      const owner = buildMenuItems(
        ROUTES_REGISTRY,
        (key) => key,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const links = new Map(
        owner.flatMap((item) => item.items ?? [item]).map(({ id, label }) => [id, label]),
      );
      expect([
        links.get('orchardMap'),
        links.get('inputProducts'),
        links.get('myDeliveryLots'),
        links.get('monitoringProductionSummary'),
      ]).toEqual(['Orchard Map', 'Shared Inputs', 'Delivery Lots', 'Production Overview']);
      expect([
        ROUTE_LINKS.orchardMap.title,
        ROUTE_LINKS.ownerInputProducts.title,
        ROUTE_LINKS.myDeliveryLots.title,
        ROUTE_LINKS.monitoringProductionSummary.title,
      ]).toEqual([
        'Orchard Map Workspace',
        'Input Product Catalog',
        'My delivery lots',
        'Production Summary',
      ]);
      const representative = buildMenuItems(
        ROUTES_REGISTRY,
        (key) => key,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { userRole: 'CooperativeRepresentative' },
      );
      expect(
        representative
          .find(({ id }) => id === 'catalogManagement')
          ?.items?.find(({ id }) => id === 'inputProducts')?.label,
      ).toBe('Input Product Catalog');
    });

    it.each([
      ['orchardMap', 'orchardManagement', '/orchard-management/orchard-map'],
      ['orchardInventoryItems', 'ownerSupplies', '/supplies/inventory-items'],
      ['inputProducts', 'ownerSupplies', '/supplies/input-products'],
      ['orchardSeasonResults', 'ownerMonitoring', '/monitoring/season-results'],
      ['orchardVarietyLifecycles', 'ownerCatalogs', '/catalogs/variety-lifecycles'],
      ['overview', undefined, '/overview'],
      ['orchardInspections', 'orchardManagement', '/orchard-management/inspections'],
      ['orchardFindings', 'orchardManagement', '/orchard-management/findings'],
      ['orchardPlants', 'orchardManagement', '/orchard-management/plants'],
      ['orchardCareTasks', undefined, '/care-tasks'],
      ['orchardCropSeasons', undefined, '/crop-seasons'],
      ['notifications', undefined, '/notifications'],
      ['profile', undefined, '/profile'],
    ])('marks an exact match for %s and its own group', (active, group, url) => {
      const menu = buildMenuItems(
        ROUTES_REGISTRY,
        (key) => key,
        true,
        undefined,
        undefined,
        (path) => path === url,
        undefined,
        undefined,
        { userRole: 'OrchardOwner' },
      );
      const current = menu
        .flatMap((item) => item.items ?? [item])
        .filter((item) => item.isCurrentRoute);
      expect(current.map(({ id }) => id)).toEqual([active]);
      expect(menu.filter((item) => item.isAncestorActive).map(({ id }) => id)).toEqual(
        group ? [group] : [],
      );
      expect(menu.filter((item) => item.items && item.expanded).map(({ id }) => id)).toEqual(
        group ? [group] : [],
      );
    });

    it('preserves explicit collapse of the current group', () => {
      const menu = buildMenuItems(
        ROUTES_REGISTRY,
        (key) => key,
        true,
        undefined,
        undefined,
        (path) => path === '/supplies/inventory-items',
        new Set(),
        undefined,
        { userRole: 'OrchardOwner' },
      );
      expect(menu.find(({ id }) => id === 'ownerSupplies')).toMatchObject({
        isAncestorActive: true,
        expanded: false,
      });
    });
  });

  describe('notifications navigation visibility', () => {
    const navLabelsWithNotifications: Record<string, string> = {
      Overview: 'Tổng quan',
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
