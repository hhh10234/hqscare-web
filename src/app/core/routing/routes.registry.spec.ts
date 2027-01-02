import { RouterChildModel } from './models/router-item.model';
import { ROUTE_LINKS, ROUTES_REGISTRY } from './constants/routes.constants';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(content: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(content);
  if (isRecord(parsed)) {
    return parsed;
  }
  return {};
}

function getFlatKeySet(obj: Record<string, unknown>, prefix = ''): Set<string> {
  const result = new Set<string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (isRecord(value)) {
      const nested = getFlatKeySet(value, fullKey);
      for (const k of nested) {
        result.add(k);
      }
    } else {
      result.add(fullKey);
    }
  }
  return result;
}

/**
 * Validates registry URLs and the selected public or authenticated scope recursively.
 * @param registry - Registry tree under test.
 * @param ancestorPaths - Parent route segments.
 * @returns {void} Completes when structural checks pass.
 */
export function validateRegistryStructure(
  registry: RouterChildModel,
  ancestorPaths: string[] = [],
): void {
  const siblingPaths = new Set<string>();

  for (const [key, item] of Object.entries(registry)) {
    if (item.path === undefined) {
      throw new Error(`Route "${key}" is missing path.`);
    }

    if (item.path.includes('/')) {
      throw new Error('Route ' + key + ' path must be a single segment.');
    }

    if (siblingPaths.has(item.path)) {
      throw new Error('Duplicate sibling path at route ' + key + '.');
    }
    siblingPaths.add(item.path);

    const segments = item.path ? [...ancestorPaths, item.path] : ancestorPaths;
    const expectedRouter = '/' + segments.join('/');
    if (item.router !== expectedRouter) {
      throw new Error('Route ' + key + ' router mismatch. Expected ' + expectedRouter);
    }
    if (item.title !== undefined) {
      if (typeof item.protected !== 'boolean') {
        throw new Error('Route ' + key + ' must explicitly have protected as boolean.');
      }
      if (item.protected === false && item.role !== undefined) {
        throw new Error('Route ' + key + ' must not specify role.');
      }
      if (!item.title?.trim()) {
        throw new Error('Route ' + key + ' title must be a non-empty string.');
      }
    } else if (
      !item.child ||
      Object.keys(item.child).length === 0 ||
      item.protected !== undefined ||
      item.role !== undefined ||
      item.displayInNav !== undefined
    ) {
      throw new Error('Route ' + key + ' must be a page or a prefix with children only.');
    }

    if (item.child) validateRegistryStructure(item.child, segments);
  }
}

export function validateRegistryI18nKeys(registry: RouterChildModel, viKeys: Set<string>): void {
  for (const [key, item] of Object.entries(registry)) {
    if (item.title) {
      if (!viKeys.has(item.title)) {
        throw new Error(`Title key "${item.title}" for route "${key}" is missing in vi.json.`);
      }
    }
    if (item.child) {
      validateRegistryI18nKeys(item.child, viKeys);
    }
  }
}

describe('RoutesRegistry', () => {
  it('should validate structure invariants of ROUTES_REGISTRY', () => {
    expect(() => validateRegistryStructure(ROUTES_REGISTRY)).not.toThrow();
  });

  it('indexes every navigable registry node by reference exactly once', () => {
    /** Collects the navigable nodes in a registry branch. @param registry - Registry branch. @returns Page references. */
    function pages(registry: RouterChildModel): object[] {
      return Object.values(registry).flatMap((node) => [
        ...(node.title ? [node] : []),
        ...(node.child ? pages(node.child) : []),
      ]);
    }
    const treePages = pages(ROUTES_REGISTRY);
    const indexedPages = Object.values(ROUTE_LINKS);
    expect(indexedPages).toHaveLength(treePages.length);
    expect(new Set(indexedPages).size).toBe(treePages.length);
    for (const node of indexedPages) expect(treePages.includes(node)).toBe(true);
    const varieties = ROUTES_REGISTRY.catalogs.child.crops.child.fruitType.child.varieties;
    expect(ROUTE_LINKS.cropVarieties).toBe(varieties);
    expect(varieties).toMatchObject({
      path: 'varieties',
      router: '/catalogs/crops/:fruitTypeId/varieties',
      title: 'Varieties',
      protected: true,
      displayInNav: false,
    });
  });

  it('rejects prejoined paths even when their URLs match', () => {
    expect(() =>
      validateRegistryStructure({
        invalid: { path: 'one/two', router: '/one/two', protected: false, title: 'Two' },
      }),
    ).toThrowError(/single segment/);
  });

  it('should pass recursive structural validation on valid nested fixture', () => {
    const validNestedFixture: RouterChildModel = {
      admin: {
        path: 'admin',
        router: '/admin',
        child: {
          users: {
            path: 'users',
            title: 'nav.adminUsers',
            protected: false,
            router: '/admin/users',
          },
        },
      },
    };

    expect(() => validateRegistryStructure(validNestedFixture)).not.toThrow();
  });

  it('should fail structural validation on nested fixture with invalid router path', () => {
    const invalidNestedFixture: RouterChildModel = {
      admin: {
        path: 'admin',
        router: '/admin',
        child: {
          users: {
            path: 'users',
            title: 'nav.adminUsers',
            protected: false,
            router: '/users', // Invalid: should be '/admin/users'
          },
        },
      },
    };

    expect(() => validateRegistryStructure(invalidNestedFixture)).toThrowError(/router mismatch/);
  });

  it('should reject route with missing path or duplicate sibling paths', () => {
    const duplicatePathFixture: RouterChildModel = {
      p1: {
        path: 'dup',
        router: '/dup',
        title: 'nav.p1',
        protected: false,
      },
      p2: {
        path: 'dup',
        router: '/dup',
        title: 'nav.p2',
        protected: false,
      },
    };

    expect(() => validateRegistryStructure(duplicatePathFixture)).toThrowError(
      /Duplicate sibling path/,
    );
  });

  it('should reject route when protected is not boolean', () => {
    const invalidProtectedFixture: RouterChildModel = {
      p1: {
        path: 'p1',
        router: '/p1',
        title: 'nav.p1',
      },
    };

    expect(() => validateRegistryStructure(invalidProtectedFixture)).toThrowError(
      /must explicitly have protected as boolean/,
    );
  });

  it('should reject public route with role specified', () => {
    const roleFixture: RouterChildModel = {
      p1: {
        path: 'p1',
        router: '/p1',
        title: 'nav.p1',
        protected: false,
        role: ['CooperativeRepresentative'],
      },
    };

    expect(() => validateRegistryStructure(roleFixture)).toThrowError(/must not specify role/);
  });

  it('should reject route with empty title', () => {
    const invalidTitleFixture: RouterChildModel = {
      p1: {
        path: 'p1',
        router: '/p1',
        title: '',
        protected: false,
      },
    };

    expect(() => validateRegistryStructure(invalidTitleFixture)).toThrowError(
      /must be a non-empty string/,
    );
  });

  it('should validate all ROUTES_REGISTRY title keys exist in real vi.json', () => {
    const viPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
    const viContent = fs.readFileSync(viPath, 'utf-8');
    const viKeys = getFlatKeySet(parseJson(viContent));

    expect(() => validateRegistryI18nKeys(ROUTES_REGISTRY, viKeys)).not.toThrow();
  });

  it('should register forgotPassword and resetPassword routes as guestOnly, unprotected, and not in nav', () => {
    expect(ROUTE_LINKS.forgotPassword).toEqual({
      path: 'forgot-password',
      router: '/auth/forgot-password',
      title: 'Forgot Password',
      displayInNav: false,
      icon: 'pi pi-key',
      protected: false,
      guestOnly: true,
    });

    expect(ROUTE_LINKS.resetPassword).toEqual({
      path: 'reset-password',
      router: '/auth/reset-password',
      title: 'Reset Password',
      displayInNav: false,
      icon: 'pi pi-refresh',
      protected: false,
      guestOnly: true,
    });
  });

  it('should register notifications route as protected in nav for OrchardOwner and CooperativeRepresentative', () => {
    expect(ROUTE_LINKS.notifications).toEqual({
      path: 'notifications',
      router: '/notifications',
      title: 'Notifications',
      displayInNav: true,
      icon: 'pi pi-bell',
      protected: true,
      role: ['OrchardOwner', 'CooperativeRepresentative'],
    });
  });

  it('should register monitoring routes for owner, cooperative, compare, and production summary', () => {
    expect(ROUTE_LINKS.overview).toEqual({
      path: 'overview',
      router: '/overview',
      title: 'Overview',
      displayInNav: true,
      icon: 'pi pi-chart-bar',
      protected: true,
    });
    expect(ROUTE_LINKS.monitoringOwner).toEqual({
      path: 'owner',
      router: '/monitoring/owner',
      title: 'Owner Operational Monitoring',
      displayInNav: false,
      icon: 'pi pi-chart-line',
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTE_LINKS.monitoringCooperative).toEqual({
      path: 'cooperative',
      router: '/monitoring/cooperative',
      title: 'Cooperative Coordination Monitoring',
      displayInNav: false,
      icon: 'pi pi-chart-bar',
      protected: true,
      role: ['CooperativeRepresentative'],
    });

    expect(ROUTE_LINKS.monitoringCompare).toEqual({
      path: 'compare',
      router: '/monitoring/compare',
      title: 'Season Compare',
      displayInNav: false,
      icon: 'pi pi-sliders-h',
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTE_LINKS.monitoringProductionSummary).toEqual({
      path: 'production-summary',
      router: '/monitoring/production-summary',
      title: 'Production Summary',
      displayInNav: false,
      icon: 'pi pi-file',
      protected: true,
      role: ['OrchardOwner', 'CooperativeRepresentative'],
    });
  });

  it('should fail validateRegistryI18nKeys when a title key is missing in vi.json', () => {
    const allKeys = [
      'Home',
      'Demo',
      'Login',
      'Forgot Password',
      'Reset Password',
      '403 - Forbidden',
      '404 - Not Found',
    ];
    const incompleteViKeys = new Set(allKeys.filter((k) => k !== 'Login'));
    expect(() => validateRegistryI18nKeys(ROUTES_REGISTRY, incompleteViKeys)).toThrowError(
      /missing in vi\.json/,
    );
  });
});

describe('UC-010–013 registry permissions', () => {
  it('restricts orchard pages to representatives and exposes catalog reads to both business roles', () => {
    for (const item of [
      ROUTE_LINKS.orchardOwners,
      ROUTE_LINKS.orchards,
      ROUTE_LINKS.orchardDetail,
    ]) {
      expect(item.protected).toBe(true);
      expect(item.role).toEqual(['CooperativeRepresentative']);
    }
    for (const item of [ROUTE_LINKS.crops, ROUTE_LINKS.units]) {
      expect(item.protected).toBe(true);
      expect(item.role).toEqual(['CooperativeRepresentative', 'OrchardOwner']);
    }
  });
});

describe('FE-01 product registry', () => {
  it.each([
    [ROUTE_LINKS.inputProducts, '/catalogs/input-products'],
    [ROUTE_LINKS.ownerInputProducts, '/supplies/input-products'],
  ] as const)(
    'protects both input catalog pages with exactly the business roles',
    (item, router) => {
      expect(item).toEqual({
        path: 'input-products',
        router,
        title: 'Input Product Catalog',
        displayInNav: true,
        icon: 'pi pi-box',
        protected: true,
        role: ['CooperativeRepresentative', 'OrchardOwner'],
      });
    },
  );
});

describe('FE-01 cooperative purchase and allocation registry', () => {
  it.each([
    [
      ROUTE_LINKS.inputCampaignCoordination,
      '/supplies/input-campaigns/:id/coordination',
      'Cooperative coordination',
    ],
    [
      ROUTE_LINKS.inputCampaignPurchase,
      '/supplies/input-campaigns/:id/purchase',
      'Confirm purchase',
    ],
    [
      ROUTE_LINKS.inputCampaignAllocations,
      '/supplies/input-campaigns/:id/allocations',
      'Manage allocations',
    ],
  ])('restricts the hidden page $1 to representatives', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.title).toBe(title);
    expect(item.role).toEqual(['CooperativeRepresentative']);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
  });
});

describe('FE04-1 orchard variety lifecycles registry', () => {
  it.each([
    [ROUTE_LINKS.orchardVarietyLifecycles, '/catalogs/variety-lifecycles', 'Variety Lifecycles'],
    [
      ROUTE_LINKS.orchardVarietyLifecycleDetail,
      '/catalogs/variety-lifecycles/:id',
      'Variety Lifecycle Details',
    ],
  ])('restricts %s to OrchardOwner under /catalogs', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
  it.each([
    [ROUTE_LINKS.cooperativeVarietyLifecycles, '/vietgap-governance/variety-lifecycles', true],
    [
      ROUTE_LINKS.cooperativeVarietyLifecycleDetail,
      '/vietgap-governance/variety-lifecycles/:id',
      false,
    ],
    [ROUTE_LINKS.cooperativeProtocolExceptions, '/vietgap-governance/exceptions', true],
    [
      ROUTE_LINKS.protocolDeviationDetail,
      '/vietgap-governance/protocol-compliance/deviations/:adjustmentId',
      false,
    ],
    [ROUTE_LINKS.cooperativeProtocolCompliance, '/vietgap-governance/protocol-compliance', true],
    [
      ROUTE_LINKS.orchardProtocolCompliance,
      '/vietgap-governance/protocol-compliance/orchards/:orchardId',
      false,
    ],
  ])('restricts %s to cooperative representatives', (item, url, inNavigation) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(inNavigation);
    expect(item.role).toEqual(['CooperativeRepresentative']);
  });
});

describe('FE04-2 orchard crop seasons registry', () => {
  it('restricts the evidence deep link to the owner and cooperative representative', () => {
    const item = ROUTE_LINKS.cropSeasonPhiEvidence;
    expect(item.router).toBe('/crop-seasons/:id/phi-evidence');
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
  });

  it.each([
    [ROUTE_LINKS.orchardCropSeasons, '/crop-seasons', 'Crop Seasons'],
    [ROUTE_LINKS.orchardCropSeasonDetail, '/crop-seasons/:id', 'Crop Season Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});

describe('FE04-3 orchard care tasks registry', () => {
  it.each([
    [ROUTE_LINKS.orchardCareTasks, '/care-tasks', 'Care Tasks'],
    [ROUTE_LINKS.orchardCareTaskDetail, '/care-tasks/:id', 'Care Task Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});

describe('UC-037–043 plant registry entries', () => {
  it('registers workspace, register, position history, and detail routes exclusively for OrchardOwner', () => {
    expect(ROUTE_LINKS.orchardPlants).toMatchObject({
      path: 'plants',
      router: '/orchard-management/plants',
      title: 'Orchard Plants',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTE_LINKS.orchardPlantRegister).toEqual({
      path: 'register',
      router: '/orchard-management/plants/register',
      title: 'Register Plants',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTE_LINKS.orchardPlantPositionHistory).toEqual({
      path: ':positionId',
      router: '/orchard-management/plants/positions/:positionId',
      title: 'Plant Position History',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTE_LINKS.orchardPlantDetail).toEqual({
      path: ':id',
      router: '/orchard-management/plants/:id',
      title: 'Plant Details',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });
  });
});

describe('FE04-6 inspections and findings registry entries (UC-063..066)', () => {
  it.each([
    [ROUTE_LINKS.orchardInspections, '/orchard-management/inspections', 'Field Inspections'],
    [
      ROUTE_LINKS.orchardInspectionDetail,
      '/orchard-management/inspections/:id',
      'Inspection Details',
    ],
    [ROUTE_LINKS.orchardFindings, '/orchard-management/findings', 'Abnormal Findings'],
    [ROUTE_LINKS.orchardFindingDetail, '/orchard-management/findings/:id', 'Finding Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.split('/').at(-1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});
