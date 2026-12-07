import { RouterChildModel } from './models/router-item.model';
import { ROUTES_REGISTRY } from './constants/routes.constants';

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
 * @param allowProtected - Whether the fixture includes authenticated feature routes.
 * @returns {void} Completes when structural checks pass.
 */
export function validateRegistryStructure(
  registry: RouterChildModel,
  ancestorPaths: string[] = [],
  allowProtected = false,
): void {
  const siblingPaths = new Set<string>();

  for (const [key, item] of Object.entries(registry)) {
    if (item.path === undefined) {
      throw new Error(`Route "${key}" is missing path.`);
    }

    if (siblingPaths.has(item.path)) {
      throw new Error(`Duplicate sibling path "${item.path}" at route "${key}".`);
    }
    siblingPaths.add(item.path);

    if (typeof item.protected !== 'boolean') {
      throw new Error(`Route "${key}" must explicitly have protected as boolean.`);
    }

    if (item.protected === false && item.role !== undefined) {
      throw new Error(`Route "${key}" must not specify role.`);
    }

    if (!item.title || typeof item.title !== 'string' || item.title.trim().length === 0) {
      throw new Error(`Route "${key}" title must be a non-empty string.`);
    }

    const child = item.child;
    const hasChild = child !== undefined && Object.keys(child).length > 0;
    const hasRouter = item.router !== undefined;

    if (hasChild && !hasRouter) {
      if (child) {
        validateRegistryStructure(child, [...ancestorPaths, item.path], allowProtected);
      }
    } else if (!hasChild && hasRouter) {
      const expectedRouter = '/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/');
      if (item.router !== expectedRouter) {
        throw new Error(
          `Route "${key}" router mismatch. Expected "${expectedRouter}", got "${item.router}".`,
        );
      }
    } else if (hasChild && hasRouter) {
      const expectedRouter = '/' + [...ancestorPaths, item.path].filter((p) => p !== '').join('/');
      if (item.router !== expectedRouter) {
        throw new Error(
          `Route "${key}" router mismatch. Expected "${expectedRouter}", got "${item.router}".`,
        );
      }
      if (child) {
        validateRegistryStructure(child, [...ancestorPaths, item.path], allowProtected);
      }
    } else {
      throw new Error(
        `Route "${key}" is invalid: must be either a link with router or group with child.`,
      );
    }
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
    expect(() => validateRegistryStructure(ROUTES_REGISTRY, [], true)).not.toThrow();
  });

  it('should pass recursive structural validation on valid nested fixture', () => {
    const validNestedFixture: RouterChildModel = {
      admin: {
        path: 'admin',
        title: 'nav.admin',
        protected: false,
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
        title: 'nav.admin',
        protected: false,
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
    expect(ROUTES_REGISTRY.forgotPassword).toEqual({
      path: 'auth/forgot-password',
      router: '/auth/forgot-password',
      title: 'Forgot Password',
      displayInNav: false,
      icon: 'pi pi-key',
      protected: false,
      guestOnly: true,
    });

    expect(ROUTES_REGISTRY.resetPassword).toEqual({
      path: 'auth/reset-password',
      router: '/auth/reset-password',
      title: 'Reset Password',
      displayInNav: false,
      icon: 'pi pi-refresh',
      protected: false,
      guestOnly: true,
    });
  });

  it('should register notifications route as protected in nav for OrchardOwner and CooperativeRepresentative', () => {
    expect(ROUTES_REGISTRY.notifications).toEqual({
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
    expect(ROUTES_REGISTRY.monitoringOwner).toEqual({
      path: 'monitoring/owner',
      router: '/monitoring/owner',
      title: 'Owner Operational Monitoring',
      displayInNav: false,
      icon: 'pi pi-chart-line',
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTES_REGISTRY.monitoringCooperative).toEqual({
      path: 'monitoring/cooperative',
      router: '/monitoring/cooperative',
      title: 'Cooperative Coordination Monitoring',
      displayInNav: true,
      icon: 'pi pi-chart-bar',
      protected: true,
      role: ['CooperativeRepresentative'],
    });

    expect(ROUTES_REGISTRY.monitoringCompare).toEqual({
      path: 'monitoring/compare',
      router: '/monitoring/compare',
      title: 'Season Compare',
      displayInNav: false,
      icon: 'pi pi-sliders-h',
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTES_REGISTRY.monitoringProductionSummary).toEqual({
      path: 'monitoring/production-summary',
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
      ROUTES_REGISTRY.orchardOwners,
      ROUTES_REGISTRY.orchards,
      ROUTES_REGISTRY.orchardRegister,
      ROUTES_REGISTRY.orchardDetail,
    ]) {
      expect(item.protected).toBe(true);
      expect(item.role).toEqual(['CooperativeRepresentative']);
    }
    for (const item of [
      ROUTES_REGISTRY.fruitTypes,
      ROUTES_REGISTRY.varieties,
      ROUTES_REGISTRY.units,
    ]) {
      expect(item.protected).toBe(true);
      expect(item.role).toEqual(['CooperativeRepresentative', 'OrchardOwner']);
    }
  });
});

describe('FE-01 product registry', () => {
  it('protects the input catalog with exactly the two business roles', () => {
    expect(ROUTES_REGISTRY.inputProducts).toEqual({
      path: 'input-products',
      router: '/input-products',
      title: 'Input Product Catalog',
      displayInNav: true,
      icon: 'pi pi-box',
      protected: true,
      role: ['CooperativeRepresentative', 'OrchardOwner'],
    });
  });
});

describe('FE-01 cooperative purchase and allocation registry', () => {
  it.each([
    [
      ROUTES_REGISTRY.inputCampaignCoordination,
      '/input-campaigns/:id/coordination',
      'Cooperative coordination',
    ],
    [ROUTES_REGISTRY.inputCampaignPurchase, '/input-campaigns/:id/purchase', 'Confirm purchase'],
    [
      ROUTES_REGISTRY.inputCampaignAllocations,
      '/input-campaigns/:id/allocations',
      'Manage allocations',
    ],
  ])('restricts the hidden page $1 to representatives', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.title).toBe(title);
    expect(item.role).toEqual(['CooperativeRepresentative']);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
  });
});

describe('FE04-1 orchard variety lifecycles registry', () => {
  it.each([
    [ROUTES_REGISTRY.orchardVarietyLifecycles, '/orchard/variety-lifecycles', 'Variety Lifecycles'],
    [
      ROUTES_REGISTRY.orchardVarietyLifecycleDetail,
      '/orchard/variety-lifecycles/:id',
      'Variety Lifecycle Details',
    ],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
  it.each([
    [ROUTES_REGISTRY.orchardVarietyLifecycleCreate, '/variety-lifecycles/create', false],
    [ROUTES_REGISTRY.cooperativeVarietyLifecycles, '/variety-lifecycles', true],
    [ROUTES_REGISTRY.cooperativeVarietyLifecycleDetail, '/variety-lifecycles/:id', false],
    [ROUTES_REGISTRY.cooperativeProtocolExceptions, '/variety-lifecycles/exceptions', true],
    [ROUTES_REGISTRY.cooperativeProtocolCompliance, '/reports/protocol-compliance', true],
    [
      ROUTES_REGISTRY.orchardProtocolCompliance,
      '/reports/protocol-compliance/orchards/:orchardId',
      false,
    ],
  ])('restricts %s to cooperative representatives', (item, url, inNavigation) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(inNavigation);
    expect(item.role).toEqual(['CooperativeRepresentative']);
  });
});

describe('FE04-2 orchard crop seasons registry', () => {
  it('restricts the evidence deep link to the owner and cooperative representative', () => {
    const item = ROUTES_REGISTRY.cropSeasonPhiEvidence;
    expect(item.router).toBe('/orchard/crop-seasons/:id/phi-evidence');
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
  });

  it.each([
    [ROUTES_REGISTRY.orchardCropSeasons, '/orchard/crop-seasons', 'Crop Seasons'],
    [ROUTES_REGISTRY.orchardCropSeasonCreate, '/orchard/crop-seasons/create', 'Create Crop Season'],
    [ROUTES_REGISTRY.orchardCropSeasonDetail, '/orchard/crop-seasons/:id', 'Crop Season Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});

describe('FE04-3 orchard care tasks registry', () => {
  it.each([
    [ROUTES_REGISTRY.orchardCareTasks, '/orchard/care-tasks', 'Care Tasks'],
    [ROUTES_REGISTRY.orchardCareTaskCreate, '/orchard/care-tasks/create', 'Create Care Task'],
    [ROUTES_REGISTRY.orchardCareTaskDetail, '/orchard/care-tasks/:id', 'Care Task Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});

describe('UC-037–043 plant registry entries', () => {
  it('registers workspace, register, position history, and detail routes exclusively for OrchardOwner', () => {
    expect(ROUTES_REGISTRY.orchardPlants).toEqual({
      path: 'orchard/plants',
      router: '/orchard/plants',
      title: 'Orchard Plants',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTES_REGISTRY.orchardPlantRegister).toEqual({
      path: 'orchard/plants/register',
      router: '/orchard/plants/register',
      title: 'Register Plants',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTES_REGISTRY.orchardPlantPositionHistory).toEqual({
      path: 'orchard/plants/positions/:positionId',
      router: '/orchard/plants/positions/:positionId',
      title: 'Plant Position History',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });

    expect(ROUTES_REGISTRY.orchardPlantDetail).toEqual({
      path: 'orchard/plants/:id',
      router: '/orchard/plants/:id',
      title: 'Plant Details',
      displayInNav: false,
      protected: true,
      role: ['OrchardOwner'],
    });
  });
});

describe('FE04-6 inspections and findings registry entries (UC-063..066)', () => {
  it.each([
    [ROUTES_REGISTRY.orchardInspections, '/orchard/inspections', 'Field Inspections'],
    [ROUTES_REGISTRY.orchardInspectionCreate, '/orchard/inspections/create', 'Record Inspection'],
    [ROUTES_REGISTRY.orchardInspectionDetail, '/orchard/inspections/:id', 'Inspection Details'],
    [ROUTES_REGISTRY.orchardFindings, '/orchard/findings', 'Abnormal Findings'],
    [ROUTES_REGISTRY.orchardFindingCreate, '/orchard/findings/create', 'Report Finding'],
    [ROUTES_REGISTRY.orchardFindingDetail, '/orchard/findings/:id', 'Finding Details'],
  ])('restricts %s to OrchardOwner under /orchard', (item, url, title) => {
    expect(item.router).toBe(url);
    expect(item.path).toBe(url.slice(1));
    expect(item.title).toBe(title);
    expect(item.protected).toBe(true);
    expect(item.displayInNav).toBe(false);
    expect(item.role).toEqual(['OrchardOwner']);
  });
});
