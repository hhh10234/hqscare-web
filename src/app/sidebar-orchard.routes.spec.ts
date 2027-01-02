import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  GuardsCheckStart,
  NavigationEnd,
  NavigationSkipped,
  provideRouter,
  RedirectCommand,
  Router,
  Route,
  Routes,
  withRouterConfig,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { ProfileService } from '@core/profile/profile.service';
import { authGuard } from '@core/routing/auth.guard';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { LEGACY_SIDEBAR_ROUTES } from '@core/routing/legacy-sidebar.routes';
import { routePrefix } from '@core/routing/route-prefix';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { InventoryItemList } from '@features/supplies/inventory-items/inventory-item-list';
import { LaborCostList } from '@features/cost-management/labor-costs/labor-cost-list';
import { OperationalExpenseList } from '@features/cost-management/operational-expenses/operational-expense-list';
import { CostSummary } from '@features/cost-management/cost-summary/cost-summary';
import { MaterialConsumption } from '@features/supplies/material-consumption/material-consumption';
import { HarvestRecordList } from '@features/harvest-supply/harvests/harvest-record-list';
import { SeasonResults } from '@features/monitoring/season-results/season-results';
import { VarietyLifecycleList } from '@features/catalogs/variety-lifecycles/variety-lifecycle-list';
import { VarietyLifecycleDetail } from '@features/catalogs/variety-lifecycles/detail/variety-lifecycle-detail';
import { CropSeasonList } from '@features/crop-seasons/crop-season-list';
import { CropSeasonDetail } from '@features/crop-seasons/detail/crop-season-detail';
import { CareTaskList } from '@features/care-tasks/care-task-list';
import { CareTaskDetail } from '@features/care-tasks/detail/care-task-detail';
import { PlantDetail } from '@features/orchard-management/plants/detail/plant-detail';
import { PlantWorkspace } from '@features/orchard-management/plants/plant-workspace';
import { InspectionList } from '@features/orchard-management/inspections/inspection-list';
import { InspectionDetail } from '@features/orchard-management/inspections/detail/inspection-detail';
import { FindingList } from '@features/orchard-management/findings/finding-list';
import { FindingDetail } from '@features/orchard-management/findings/detail/finding-detail';
import { ORCHARD_ROUTES, ORCHARD_VIETGAP_ROUTES } from './app-sidebar.routes';
import { ORCHARD_CATALOG_ROUTES } from '@features/catalogs/variety-lifecycles/variety-lifecycles.routes';
import { ORCHARD_HARVEST_ROUTES } from '@features/harvest-supply/harvest-supply.routes';
import { ORCHARD_MONITORING_ROUTES } from '@features/monitoring/season-results/season-results.routes';
import {
  plantPositionRedirectGuard,
  plantRegisterRedirectGuard,
} from '@features/orchard-management/plants/plants.routes';
import { ORCHARD_SUPPLIES_ROUTES } from '@features/supplies/supplies.routes';

import { OrchardMapDeepLinkService } from '@features/orchard-management/orchard-map/services/orchard-map-deep-link.service';
import { InventoryItemService } from '@features/supplies/inventory-items/services/inventory-item.service';
import { LaborCostService } from '@features/cost-management/labor-costs/services/labor-cost.service';
import { OperationalExpenseService } from '@features/cost-management/operational-expenses/services/operational-expense.service';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { CropSeasonService } from '@features/crop-seasons/services/crop-season.service';
import { CareTaskService } from '@features/care-tasks/services/care-task.service';
import { PlantService } from '@features/orchard-management/plants/services/plant.service';
import { InspectionService } from '@features/orchard-management/inspections/services/inspection.service';
import { FindingService } from '@features/orchard-management/findings/services/finding.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import {
  OrchardContextData,
  OrchardContextState,
} from '@core/orchard-context/services/orchard-context.service';
import { OrchardMapWorkspaceComponent } from '@features/orchard-management/orchard-map/orchard-map-workspace';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from '@features/orchard-management/orchard-map/workspace-transition.gate';

const orchardRoutes: Routes = [
  ...ORCHARD_ROUTES,
  routePrefix(ROUTES_REGISTRY.catalogs, ORCHARD_CATALOG_ROUTES),
  routePrefix(ROUTES_REGISTRY.harvestSupply, ORCHARD_HARVEST_ROUTES),
  routePrefix(ROUTES_REGISTRY.monitoring, ORCHARD_MONITORING_ROUTES),
  routePrefix(ROUTES_REGISTRY.supplies, ORCHARD_SUPPLIES_ROUTES),
  routePrefix(ROUTES_REGISTRY.vietgapGovernance, ORCHARD_VIETGAP_ROUTES),
  ...LEGACY_SIDEBAR_ROUTES,
];

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class InventoryForbiddenStub {}

/**
 * Opens the actual list modal, enters a draft, and declines router deactivation.
 * @param harness - Router harness currently rendering the list host.
 * @param createLabel - Accessible text of the list create action.
 * @param fieldSelector - Text field to edit inside the mounted create form.
 * @returns {Promise<void>} Resolves after navigation was cancelled and the draft remained visible.
 */
async function expectListModalDraftToRemain(
  harness: RouterTestingHarness,
  createLabel: string,
  fieldSelector: string,
): Promise<void> {
  const router = TestBed.inject(Router);
  const initialUrl = router.url;
  const createButton = Array.from(
    harness.routeNativeElement?.querySelectorAll('button') ?? [],
  ).find((button) => button.textContent?.trim() === createLabel);
  if (!createButton) throw new Error(createLabel + ' button is missing');
  createButton.click();
  await harness.fixture.whenStable();
  const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(fieldSelector);
  if (!field) throw new Error(fieldSelector + ' is missing from the create modal');
  field.value = 'Draft from the list modal';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await harness.fixture.whenStable();

  const navigation = router.navigateByUrl('/403');
  await vi.waitFor(() => {
    const stayButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Stay on page',
    );
    if (!stayButton) throw new Error('Discard confirmation is missing');
    stayButton.click();
  });
  await expect(navigation).resolves.toBe(false);
  expect(router.url).toBe(initialUrl);
  expect(document.querySelector(fieldSelector)).toBe(field);
  expect(field.value).toBe('Draft from the list modal');
}

/**
 * Looks up a route by its configured path, retaining componentless branches.
 * @param routes - Routes to traverse.
 * @param path - Route pattern without the leading slash.
 * @returns {Route | undefined} Matched route or undefined.
 */
function findRouteNode(routes: Routes, path: string): Route | undefined {
  const [segment, ...remaining] = path.split('/');
  const node = routes.find((route) => route.path === path || route.path === segment);
  if (!node || node.path === path) return node;
  return findRouteNode(node.children ?? [], remaining.join('/'));
}

/**
 * Finds the configured page or compatibility redirect at a path.
 * @param path - Absolute route pattern or its segment path.
 * @returns {Route | undefined} The route itself or its mounted index page.
 */
function findOrchardPage(path: string): Route | undefined {
  const node = findRouteNode(orchardRoutes, path.replace(/^\//, ''));
  return node?.children?.find((route) => route.path === '') ?? node;
}

describe('ORCHARD_ROUTES', () => {
  class MockResizeObserver {
    observe(): void {
      // Mock implementation
    }
    unobserve(): void {
      // Mock implementation
    }
    disconnect(): void {
      // Mock implementation
    }
  }

  beforeAll(() => {
    globalThis.ResizeObserver = MockResizeObserver;
  });

  it('includes the owner workflows and the cooperative protocol routes', () => {
    expect(ORCHARD_ROUTES.map((route) => route.path)).toEqual([
      'orchard-management',
      'cost-management',
      'crop-seasons',
      'care-tasks',
    ]);
  });

  it('uses the registry and auth guard for evidence links from both authorized roles', () => {
    const item = ROUTE_LINKS.cropSeasonPhiEvidence;
    const route = findOrchardPage(item.router);
    expect(route?.data?.['routeItem']).toBe(item);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(route?.canActivate).toEqual([authGuard]);
  });

  it('configures the protected inventory leaf from the registry without canDeactivate', () => {
    const route = findOrchardPage('supplies/inventory-items');
    expect(route).toBeDefined();
    expect(ROUTE_LINKS.orchardInventoryItems.path).toBe('inventory-items');
    expect(ROUTE_LINKS.orchardInventoryItems.router).toBe('/supplies/inventory-items');
    expect(ROUTE_LINKS.orchardInventoryItems.protected).toBe(true);
    expect(ROUTE_LINKS.orchardInventoryItems.displayInNav).toBe(false);
    expect(route?.title).toBe('Orchard Inventory');
    expect(route?.data?.['routeItem']).toBe(ROUTE_LINKS.orchardInventoryItems);
    expect(route?.data?.['roles']).toBe(ROUTE_LINKS.orchardInventoryItems.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads InventoryItemList', async () => {
    const loadComponent = findOrchardPage('supplies/inventory-items')?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Inventory route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(InventoryItemList);
  });

  it('configures the protected labor costs leaf from the registry without canDeactivate', () => {
    const route = findOrchardPage('cost-management/labor-costs');
    expect(route).toBeDefined();
    expect(ROUTE_LINKS.orchardLaborCosts.path).toBe('labor-costs');
    expect(ROUTE_LINKS.orchardLaborCosts.router).toBe('/cost-management/labor-costs');
    expect(ROUTE_LINKS.orchardLaborCosts.protected).toBe(true);
    expect(ROUTE_LINKS.orchardLaborCosts.displayInNav).toBe(false);
    expect(route?.title).toBe('Labor Costs');
    expect(route?.data?.['routeItem']).toBe(ROUTE_LINKS.orchardLaborCosts);
    expect(route?.data?.['roles']).toBe(ROUTE_LINKS.orchardLaborCosts.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads LaborCostList', async () => {
    const loadComponent = findOrchardPage('cost-management/labor-costs')?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Labor costs route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(LaborCostList);
  });

  it('configures the protected operational expenses leaf from the registry without canDeactivate', () => {
    const route = findOrchardPage('cost-management/operational-expenses');
    expect(route).toBeDefined();
    expect(ROUTE_LINKS.orchardOperationalExpenses.path).toBe('operational-expenses');
    expect(ROUTE_LINKS.orchardOperationalExpenses.router).toBe(
      '/cost-management/operational-expenses',
    );
    expect(ROUTE_LINKS.orchardOperationalExpenses.protected).toBe(true);
    expect(ROUTE_LINKS.orchardOperationalExpenses.displayInNav).toBe(false);
    expect(route?.title).toBe('Operational Expenses');
    expect(route?.data?.['routeItem']).toBe(ROUTE_LINKS.orchardOperationalExpenses);
    expect(route?.data?.['roles']).toBe(ROUTE_LINKS.orchardOperationalExpenses.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads OperationalExpenseList', async () => {
    const loadComponent = findOrchardPage('cost-management/operational-expenses')?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Operational expenses route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(OperationalExpenseList);
  });

  it.each([
    [
      'orchardCostSummary',
      'cost-management/cost-summary',
      '/cost-management/cost-summary',
      'Operational Cost Summary',
    ],
    [
      'orchardMaterialConsumption',
      'supplies/material-consumption',
      '/supplies/material-consumption',
      'Material Consumption',
    ],
    ['orchardHarvests', 'harvest-supply/harvests', '/harvest-supply/harvests', 'Harvests'],
    [
      'orchardSeasonResults',
      'monitoring/season-results',
      '/monitoring/season-results',
      'Season Results',
    ],
  ] as const)(
    'configures the protected %s leaf from the registry for OrchardOwner only',
    (key, routePath, router, title) => {
      const item = ROUTE_LINKS[key];
      const route = findOrchardPage(routePath);
      expect(route).toBeDefined();
      expect(item.path).toBe(routePath.split('/').at(-1));
      expect(item.router).toBe(router);
      expect(item.protected).toBe(true);
      expect(item.displayInNav).toBe(false);
      expect(route?.title).toBe(title);
      expect(route?.data?.['routeItem']).toBe(item);
      expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
      expect(route?.canActivate).toEqual([authGuard]);
      expect(route?.canDeactivate).toBeUndefined();
    },
  );

  it('lazy loads CostSummary and MaterialConsumption', async () => {
    const load = async (routePath: string): Promise<unknown> => {
      const loader = findOrchardPage(routePath)?.loadComponent;
      if (typeof loader !== 'function') {
        throw new Error(`${routePath} must define a lazy component loader.`);
      }
      return loader();
    };
    expect(await load('cost-management/cost-summary')).toBe(CostSummary);
    expect(await load('supplies/material-consumption')).toBe(MaterialConsumption);
  });

  it('lazy loads HarvestRecordList', async () => {
    const loadComponent = findOrchardPage('harvest-supply/harvests')?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Harvests route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(HarvestRecordList);
  });

  it('lazy loads SeasonResults', async () => {
    const loadComponent = findOrchardPage('monitoring/season-results')?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Season results route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(SeasonResults);
  });

  describe('variety lifecycles routes (UC-045 & UC-046)', () => {
    const lifecycleDetailId = '66666666-6666-4666-8666-666666666666';

    it('retains the legacy create redirect and protects the canonical list and detail', () => {
      const listRoute = findOrchardPage('/catalogs/variety-lifecycles');
      const createRoute = LEGACY_SIDEBAR_ROUTES.find(
        (route) => route.path === 'variety-lifecycles/create',
      );
      const detailRoute = findOrchardPage('/vietgap-governance/variety-lifecycles/:id');
      expect(listRoute).toBeDefined();
      expect(detailRoute?.canMatch).toHaveLength(1);
      expect(listRoute?.canActivate).toEqual([authGuard]);
      expect(listRoute?.canDeactivate).toBeUndefined();
      expect(listRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(createRoute?.redirectTo).toEqual(expect.any(Function));
      expect(createRoute?.pathMatch).toBe('full');
      expect(createRoute?.loadComponent).toBeUndefined();

      expect(detailRoute?.canActivate).toEqual([authGuard]);
      expect(detailRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(detailRoute?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    });

    it('lazy loads VarietyLifecycleList and VarietyLifecycleDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching orchard route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const loader = findOrchardPage(routePath)?.loadComponent;
        if (typeof loader !== 'function') {
          throw new Error(`${routePath} must define a lazy component loader.`);
        }
        return loader();
      };

      expect(await load('catalogs/variety-lifecycles')).toBe(VarietyLifecycleList);
      expect(await load('vietgap-governance/variety-lifecycles')).toBe(VarietyLifecycleList);
      expect(await load('catalogs/variety-lifecycles/:id')).toBe(VarietyLifecycleDetail);
      expect(await load('vietgap-governance/variety-lifecycles/:id')).toBe(VarietyLifecycleDetail);
    });

    describe('real Router role navigation and dirtyNavigationGuard', () => {
      const currentRole = signal<string | null>(null);

      beforeEach(() => {
        currentRole.set(null);
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTranslateService(),
            provideRouter([
              ...orchardRoutes,
              { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
            ]),
            Api,
            MessageService,
            {
              provide: AuthService,
              useValue: {
                sessionState: signal('authenticated'),
                sessionEpoch: signal(1),
                currentRole,
                role: currentRole,
                bootstrap: vi.fn().mockResolvedValue(undefined),
              },
            },
            {
              provide: ProfileService,
              useValue: {
                profile: signal(null),
              },
            },
          ],
        });
        const vlService = TestBed.inject(VarietyLifecycleService);
        vi.spyOn(vlService, 'init').mockResolvedValue(undefined);
        vi.spyOn(vlService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(vlService, 'ensureVarieties').mockResolvedValue(undefined);
        vi.spyOn(vlService, 'loadProtocolProducts').mockResolvedValue([]);
        vi.spyOn(vlService, 'loadProtocolOrchards').mockResolvedValue([]);
        vi.spyOn(vlService, 'getById').mockResolvedValue({
          ok: true,
          value: {
            id: lifecycleDetailId,
            varietyId: '22222222-2222-4222-8222-222222222222',
            varietyName: 'Test Variety',
            fruitTypeName: 'Durian',
            version: 1,
            isCurrent: true,
            effectiveDate: '2026-11-26',
            rowVersion: 'rv-1',
            stages: [],
          },
        });
        vi.spyOn(vlService, 'getVersions').mockResolvedValue({
          ok: true,
          value: [
            {
              id: lifecycleDetailId,
              version: 1,
              isCurrent: true,
              effectiveDate: '2026-11-26',
              createdAt: '2026-11-26T00:00:00Z',
            },
          ],
        });
      });

      afterEach(() => {
        try {
          TestBed.inject(HttpTestingController).verify();
        } finally {
          TestBed.resetTestingModule();
          vi.restoreAllMocks();
        }
      });

      it('redirects old create bookmarks to the cooperative list with compatible filters, then opens real IDs as details', async () => {
        currentRole.set('CooperativeRepresentative');
        const harness = await RouterTestingHarness.create();

        const varietyId = '22222222-2222-4222-8222-222222222222';
        await harness.navigateByUrl(
          `/variety-lifecycles/create?varietyId=${varietyId}&Status=Draft&PageNumber=2&PageSize=50&unrelated=true`,
          VarietyLifecycleList,
        );
        expect(TestBed.inject(Router).url).toBe(
          `/vietgap-governance/variety-lifecycles?Status=Draft&PageNumber=2&PageSize=50&unrelated=true&VarietyId=${varietyId}`,
        );
        const service = TestBed.inject(VarietyLifecycleService);
        expect(service.init).toHaveBeenCalledWith({
          varietyId,
          status: 'Draft',
          pageIndex: 1,
          pageSize: 50,
        });
        expect(service.getById).not.toHaveBeenCalled();
        expect(
          harness.routeNativeElement?.querySelector('app-variety-lifecycle-create'),
        ).toBeNull();

        const detailComp = await harness.navigateByUrl(
          `/variety-lifecycles/${lifecycleDetailId}`,
          VarietyLifecycleDetail,
        );
        expect(detailComp).toBeInstanceOf(VarietyLifecycleDetail);
        expect(TestBed.inject(Router).url).toBe(
          `/vietgap-governance/variety-lifecycles/${lifecycleDetailId}`,
        );
      });

      it('denies orchard owners access to cooperative protocol writes and exceptions', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/variety-lifecycles/create', InventoryForbiddenStub);
        expect(TestBed.inject(Router).url).toBe('/403');
        await harness.navigateByUrl('/vietgap-governance/exceptions', InventoryForbiddenStub);
        expect(TestBed.inject(Router).url).toBe('/403');
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s to /403 before initializing variety lifecycle service',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl(
            '/catalogs/variety-lifecycles',
            InventoryForbiddenStub,
          );

          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(VarietyLifecycleService).init).not.toHaveBeenCalled();
        },
      );
    });
  });

  describe('crop seasons routes (UC-047, UC-048, UC-087)', () => {
    const cropSeasonDetailId = '88888888-8888-4888-8888-888888888888';

    it('protects the list modal and detail route with their registry guards', () => {
      const listRoute = findOrchardPage(ROUTE_LINKS.orchardCropSeasons.router);
      const detailRoute = findOrchardPage(ROUTE_LINKS.orchardCropSeasonDetail.router);
      for (const route of [listRoute, detailRoute]) {
        expect(route?.canActivate).toEqual([authGuard]);
        expect(route?.canDeactivate).toEqual([dirtyNavigationGuard]);
        expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
      }
      expect(findRouteNode(orchardRoutes, 'crop-seasons/:id')?.canMatch).toHaveLength(1);
    });

    it('lazy loads CropSeasonList and CropSeasonDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching crop season route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const loader = findOrchardPage(routePath)?.loadComponent;
        if (typeof loader !== 'function') {
          throw new Error(`${routePath} must define a lazy component loader.`);
        }
        return loader();
      };

      expect(await load('crop-seasons')).toBe(CropSeasonList);
      expect(await load('crop-seasons/:id')).toBe(CropSeasonDetail);
    });

    describe('real Router role navigation and dirtyNavigationGuard', () => {
      const currentRole = signal<string | null>(null);

      beforeEach(() => {
        currentRole.set(null);
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTranslateService(),
            provideRouter([
              ...orchardRoutes,
              { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
            ]),
            Api,
            MessageService,
            {
              provide: AuthService,
              useValue: {
                sessionState: signal('authenticated'),
                sessionEpoch: signal(1),
                currentRole,
                role: currentRole,
                bootstrap: vi.fn().mockResolvedValue(undefined),
              },
            },
            {
              provide: ProfileService,
              useValue: {
                profile: signal(null),
              },
            },
          ],
        });
        const csService = TestBed.inject(CropSeasonService);
        vi.spyOn(csService, 'init').mockResolvedValue(undefined);
        vi.spyOn(csService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(csService, 'ensureZones').mockResolvedValue(undefined);
        vi.spyOn(csService, 'ensureVarieties').mockResolvedValue(undefined);
        vi.spyOn(csService, 'getById').mockResolvedValue({
          ok: true,
          value: {
            id: cropSeasonDetailId,
            memberOrchardId: '11111111-1111-4111-8111-111111111111',
            zoneId: '22222222-2222-4222-8222-222222222222',
            zoneName: 'Zone A',
            varietyId: '33333333-3333-4333-8333-333333333333',
            varietyName: 'Ri6 Durian',
            seasonName: '2026 Main Season',
            status: 'Active',
            hasCarePlan: true,
            baselineLifecycleId: '44444444-4444-4444-8444-444444444444',
            currentLifecycleStageId: '55555555-5555-4555-8555-555555555555',
            initialSeasonalStageId: '66666666-6666-4666-8666-666666666666',
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            rowVersion: 'rv-1',
            stages: [],
          },
        });
        vi.spyOn(csService, 'getPublishedProductionSummary').mockResolvedValue({
          ok: false,
          error: {
            kind: 'summaryNotFound',
            errorCode: 'SeasonProductionSummary.NotFound',
            messageKey: 'Production summary has not been published for this crop season yet.',
            fieldErrors: {},
            oneTimeDateErrors: {},
            expectedReviewDateErrors: {},
            unmappedErrors: [],
            uncertain: false,
          },
        });
        vi.spyOn(csService, 'getSeasonalCarePlan').mockResolvedValue({
          ok: true,
          value: {
            cropSeasonId: cropSeasonDetailId,
            appliedLifecycleVersion: 1,
            createdDate: '2026-01-01',
            rowVersion: 'rv-plan',
            activeStage: null,
            expectedCares: [],
          },
        });
        vi.spyOn(csService, 'getCarePlanAdjustments').mockResolvedValue({
          ok: true,
          value: { items: [], hasMore: false, nextCursor: null },
        });
      });

      afterEach(() => {
        try {
          TestBed.inject(HttpTestingController).verify();
        } finally {
          TestBed.resetTestingModule();
          vi.restoreAllMocks();
        }
      });

      it('activates CropSeasonList and CropSeasonDetail for their registered URLs', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();

        const list = await harness.navigateByUrl('/crop-seasons', CropSeasonList);
        expect(list).toBeInstanceOf(CropSeasonList);
        expect(TestBed.inject(Router).url).toBe('/crop-seasons');

        const detailComp = await harness.navigateByUrl(
          `/crop-seasons/${cropSeasonDetailId}`,
          CropSeasonDetail,
        );
        expect(detailComp).toBeInstanceOf(CropSeasonDetail);
        expect(TestBed.inject(Router).url).toBe(`/crop-seasons/${cropSeasonDetailId}`);
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s to /403 before initializing crop season service',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl('/crop-seasons', InventoryForbiddenStub);

          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(CropSeasonService).init).not.toHaveBeenCalled();
        },
      );

      it('blocks route deactivation when the CropSeasonList modal has an unsaved draft', async () => {
        currentRole.set('OrchardOwner');
        vi.spyOn(TestBed.inject(CropSeasonService), 'orchardState').mockReturnValue('ready');
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/crop-seasons', CropSeasonList);
        await expectListModalDraftToRemain(harness, 'Create crop season', '#create-seasonName');
      });

      it('blocks deactivation via dirtyNavigationGuard when detail care plan form has unsaved edits', async () => {
        currentRole.set('OrchardOwner');
        const csService = TestBed.inject(CropSeasonService);
        vi.spyOn(csService, 'getById').mockResolvedValueOnce({
          ok: true,
          value: {
            id: cropSeasonDetailId,
            memberOrchardId: '11111111-1111-4111-8111-111111111111',
            zoneId: '22222222-2222-4222-8222-222222222222',
            zoneName: 'Zone A',
            varietyId: '33333333-3333-4333-8333-333333333333',
            varietyName: 'Ri6 Durian',
            seasonName: '2026 Main Season',
            status: 'Active',
            hasCarePlan: false,
            baselineLifecycleId: '44444444-4444-4444-8444-444444444444',
            currentLifecycleStageId: '55555555-5555-4555-8555-555555555555',
            initialSeasonalStageId: '66666666-6666-4666-8666-666666666666',
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            rowVersion: 'rv-1',
            stages: [],
          },
        });
        vi.spyOn(csService, 'getLifecycleById').mockResolvedValueOnce({
          ok: true,
          value: {
            id: '44444444-4444-4444-8444-444444444444',
            varietyId: '33333333-3333-4333-8333-333333333333',
            version: 1,
            isCurrent: true,
            effectiveDate: '2026-01-01',
            rowVersion: 'rv-lc',
            stages: [
              {
                id: '55555555-5555-4555-8555-555555555555',
                stageName: 'Vegetative',
                stageOrder: 1,
                seasonalStages: [
                  {
                    id: '66666666-6666-4666-8666-666666666666',
                    stageOrder: 1,
                    stageName: 'Budding',
                    careActions: [],
                  },
                ],
              },
            ],
          },
        });

        const harness = await RouterTestingHarness.create();
        const detailComp = await harness.navigateByUrl(
          `/crop-seasons/${cropSeasonDetailId}`,
          CropSeasonDetail,
        );
        await harness.fixture.whenStable();

        detailComp['carePlanForm'].markAsDirty();
        expect(detailComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/crop-seasons');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/crop-seasons/${cropSeasonDetailId}`);
      });
    });
  });

  describe('care tasks routes (UC-051..UC-055)', () => {
    const careTaskDetailId = '77777777-7777-4777-8777-777777777777';

    it('protects the list modal and detail route with their registry guards', () => {
      const listRoute = findOrchardPage(ROUTE_LINKS.orchardCareTasks.router);
      const detailRoute = findOrchardPage(ROUTE_LINKS.orchardCareTaskDetail.router);
      for (const route of [listRoute, detailRoute]) {
        expect(route?.canActivate).toEqual([authGuard]);
        expect(route?.canDeactivate).toEqual([dirtyNavigationGuard]);
        expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
      }
      expect(detailRoute?.canMatch).toHaveLength(1);
    });

    it('lazy loads CareTaskList and CareTaskDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching care task route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const route = findOrchardPage(routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('care-tasks')).toBe(CareTaskList);
      expect(await load('care-tasks/:id')).toBe(CareTaskDetail);
    });

    describe('real Router role navigation and dirtyNavigationGuard', () => {
      const currentRole = signal<string | null>(null);

      beforeEach(() => {
        currentRole.set(null);
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTranslateService(),
            provideRouter(
              [
                ...orchardRoutes,
                { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
              ],
              withRouterConfig({ canceledNavigationResolution: 'computed' }),
            ),
            Api,
            MessageService,
            {
              provide: AuthService,
              useValue: {
                sessionState: signal('authenticated'),
                sessionEpoch: signal(1),
                currentRole,
                role: currentRole,
                bootstrap: vi.fn().mockResolvedValue(undefined),
              },
            },
            {
              provide: ProfileService,
              useValue: {
                profile: signal(null),
              },
            },
          ],
        });
        const ctService = TestBed.inject(CareTaskService);
        vi.spyOn(ctService, 'init').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'initCareSchedule').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(ctService, 'ensureZones').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'ensureAllCropSeasons').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'ensureActiveCropSeasons').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'ensureInventoryItems').mockResolvedValue(undefined);
        vi.spyOn(ctService, 'getWorkerInvitation').mockResolvedValue({
          ok: false,
          error: {
            kind: 'invitationNotFound',
            messageKey: 'No active worker invitation exists for this care task.',
            errorCode: 'WorkerPortal.InvitationNotFound',
            fieldErrors: {},
            resourceErrors: {},
            unmappedErrors: [],
            uncertain: false,
          },
        });
        vi.spyOn(ctService, 'getWorkerRejoinRequests').mockResolvedValue({
          ok: true,
          value: {
            page: {
              items: [],
              metadata: {
                pageNumber: 1,
                pageSize: 10,
                totalCount: 0,
                totalPages: 0,
                hasPreviousPage: false,
                hasNextPage: false,
              },
            },
            taskRowVersion: 'rv-1',
          },
        });
        vi.spyOn(ctService, 'getLaborCost').mockResolvedValue({
          ok: true,
          value: {
            taskId: careTaskDetailId,
            taskType: 'RoutineCare',
            status: 'Scheduled',
            executionMethod: 'Worker',
            executionDate: '2026-12-10',
            startedAt: null,
            completedAt: null,
            verifiedAt: null,
            totalLaborCost: null,
            laborCostNote: null,
            rowVersion: 'rv-1',
            workers: [],
          },
        });
        vi.spyOn(ctService, 'getPhotoBlob').mockResolvedValue({
          ok: true,
          value: new Blob([], { type: 'image/jpeg' }),
        });
        vi.spyOn(ctService, 'getById').mockResolvedValue({
          ok: true,
          value: {
            id: careTaskDetailId,
            memberOrchardId: '11111111-1111-4111-8111-111111111111',
            taskType: 'RoutineCare',
            status: 'Scheduled',
            targetScope: 'Zone',
            targetZoneId: '22222222-2222-4222-8222-222222222222',
            targetRowId: null,
            targetPlantId: null,
            specificPlantIds: [],
            executionDate: '2026-12-10',
            executionMethod: 'Worker',
            workInstructions: 'Water trees',
            notes: null,
            cropSeasonId: null,
            cropSeasonStageId: null,
            expectedCareId: null,
            findingId: null,
            chosenTreatment: null,
            cycleIntervalDays: null,
            isOverdue: false,
            resources: [],
            rowVersion: 'rv-1',
          },
        });
      });

      it.each(['Admin', 'Customer', 'CooperativeRepresentative', null] as const)(
        'redirects role %s away from /care-tasks without loading service data',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl('/care-tasks');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(CareTaskService).init).not.toHaveBeenCalled();
        },
      );

      it('blocks route deactivation when the CareTaskList modal has an unsaved draft', async () => {
        currentRole.set('OrchardOwner');
        vi.spyOn(TestBed.inject(CareTaskService), 'orchardState').mockReturnValue('ready');
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/care-tasks', CareTaskList);
        await expectListModalDraftToRemain(harness, 'Create Care Task', '#care-task-create-notes');
      });

      it.each(['back', 'forward', 'view button'] as const)(
        'keeps a typed timeline Routine draft until discard is confirmed through %s',
        async (direction) => {
          currentRole.set('OrchardOwner');
          const service = TestBed.inject(CareTaskService);
          vi.spyOn(service, 'orchardState').mockReturnValue('ready');
          vi.spyOn(service, 'scheduleData').mockReturnValue({
            orchardId: '11111111-1111-4111-8111-111111111111',
            orchardName: 'Orchard A',
            asOfDate: '2026-12-13',
            hasSeasonalPlan: true,
            summaryMetrics: { totalItems: 1, plannedCount: 1 },
            pagedTimeline: {
              items: [
                {
                  itemKind: 'ExpectedCare',
                  expectedCareId: '22222222-2222-4222-8222-222222222222',
                  cropSeasonId: '33333333-3333-4333-8333-333333333333',
                  cropSeasonStageId: '44444444-4444-4444-8444-444444444444',
                  careActionName: 'Irrigation Check',
                  status: 'Planned',
                },
              ],
            },
          });
          const router = TestBed.inject(Router);
          const location = TestBed.inject(Location);
          router.setUpLocationChangeListener();
          const harness = await RouterTestingHarness.create();
          const timelineUrl = '/care-tasks?view=timeline&keep=one&keep=two#tasks';
          const listUrl = '/care-tasks?keep=one&keep=two#tasks';

          if (direction === 'forward') {
            await harness.navigateByUrl(timelineUrl, CareTaskList);
            await harness.navigateByUrl(listUrl, CareTaskList);
            const timelineReady = firstValueFrom(
              router.events.pipe(filter((event) => event instanceof NavigationEnd)),
            );
            location.back();
            await timelineReady;
          } else {
            await harness.navigateByUrl(listUrl, CareTaskList);
            await harness.navigateByUrl(timelineUrl, CareTaskList);
          }
          await harness.fixture.whenStable();
          const host = harness.routeNativeElement;
          const create = host?.querySelector<HTMLButtonElement>(
            'button[data-testid="timeline-schedule-task-btn"]',
          );
          if (!host || !create) throw new Error('The Routine scheduling action is missing');
          create.click();
          await harness.fixture.whenStable();

          const notes = host.querySelector<HTMLTextAreaElement>('#care-task-create-notes');
          if (!notes) throw new Error('The Routine notes field is missing');
          notes.value = 'Keep these irrigation notes';
          notes.dispatchEvent(new Event('input', { bubbles: true }));
          await harness.fixture.whenStable();

          if (direction === 'back') {
            const otherQueryUrl = timelineUrl.replace('#tasks', '&other=changed#tasks');
            await expect(router.navigateByUrl(otherQueryUrl, { replaceUrl: true })).resolves.toBe(
              true,
            );
            expect(host.querySelector('#care-task-create-notes')).toBe(notes);
            await expect(router.navigateByUrl(timelineUrl, { replaceUrl: true })).resolves.toBe(
              true,
            );
          }

          /** Triggers the selected navigation that changes only the view query. */
          const leaveTimeline = (): void => {
            if (direction === 'back') {
              location.back();
            } else if (direction === 'forward') {
              location.forward();
            } else {
              const listButton = [
                ...host.querySelectorAll<HTMLElement>('p-selectbutton [role="button"]'),
              ].find((button) => button.textContent?.trim() === 'Task list');
              if (!listButton) {
                throw new Error('The task list view button is missing');
              }
              listButton.click();
            }
          };

          /**
           * Clicks the requested action on the rendered discard confirmation.
           * @param label - The visible confirmation action text.
           * @returns {Promise<void>} Completes after clicking the rendered button.
           */
          const respondToDiscard = async (label: string): Promise<void> => {
            const button = await vi.waitFor(() => {
              const matches = [...host.querySelectorAll('button')].filter(
                (candidate) => candidate.textContent?.trim() === label,
              );
              expect(matches).toHaveLength(1);
              return matches[0];
            });
            button.click();
          };

          const restored =
            direction === 'view button'
              ? null
              : firstValueFrom(
                  router.events.pipe(filter((event) => event instanceof NavigationSkipped)),
                );
          leaveTimeline();
          await respondToDiscard('Stay on page');
          await restored;
          await harness.fixture.whenStable();

          expect(router.url).toBe(timelineUrl);
          expect(location.path(true)).toBe(timelineUrl);
          expect(host.querySelector('#care-task-create-notes')).toBe(notes);
          expect(notes.value).toBe('Keep these irrigation notes');

          const listReady = firstValueFrom(
            router.events.pipe(filter((event) => event instanceof NavigationEnd)),
          );
          leaveTimeline();
          await respondToDiscard('Discard and leave');
          await listReady;
          await harness.fixture.whenStable();

          expect(router.url).toBe(listUrl);
          expect(location.path(true)).toBe(listUrl);
          expect(host.querySelector('app-care-schedule-timeline')).toBeNull();
          expect(host.querySelector('#care-task-create-notes')).toBeNull();
        },
      );

      it('blocks deactivation via dirtyNavigationGuard when CareTaskDetail inline notes form is dirty', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const detailComp = await harness.navigateByUrl(
          `/care-tasks/${careTaskDetailId}`,
          CareTaskDetail,
        );
        await harness.fixture.whenStable();

        detailComp.detail.set({
          id: careTaskDetailId,
          memberOrchardId: '11111111-1111-4111-8111-111111111111',
          taskType: 'RoutineCare',
          status: 'Scheduled',
          targetScope: 'Zone',
          targetZoneId: '22222222-2222-4222-8222-222222222222',
          targetRowId: null,
          targetPlantId: null,
          specificPlantIds: [],
          executionDate: '2026-12-10',
          executionMethod: 'Worker',
          workInstructions: 'Water trees',
          notes: null,
          cropSeasonId: null,
          cropSeasonStageId: null,
          expectedCareId: null,
          findingId: null,
          chosenTreatment: null,
          cycleIntervalDays: null,
          isOverdue: false,
          resources: [],
          rowVersion: 'rv-1',
        });
        detailComp.openEditNotes();
        detailComp.notesForm.controls.notes.setValue('Unsaved draft note');
        detailComp.notesForm.controls.notes.markAsDirty();
        expect(detailComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/care-tasks');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/care-tasks/${careTaskDetailId}`);
      });
    });
  });

  describe('plants routes (UC-037..UC-043)', () => {
    const plantDetailId = '77777777-7777-4777-8777-777777777777';
    const positionHistoryId = '88888888-8888-4888-8888-888888888888';

    it('orders register and positions/:positionId strictly before dynamic :id route and wires guards from registry', () => {
      const children = findRouteNode(orchardRoutes, 'orchard-management/plants')?.children ?? [];
      const workspaceIndex = children.findIndex((route) => route.path === '');
      const registerIndex = children.findIndex((route) => route.path === 'register');
      const positionIndex = children.findIndex((route) => route.path === 'positions');
      const detailIndex = children.findIndex((route) => route.path === ':id');

      expect(workspaceIndex).toBeGreaterThan(-1);
      expect(registerIndex).toBeGreaterThan(-1);
      expect(positionIndex).toBeGreaterThan(-1);
      expect(detailIndex).toBeGreaterThan(registerIndex);
      expect(detailIndex).toBeGreaterThan(positionIndex);

      const workspaceRoute = children[workspaceIndex];
      const registerRoute = children[registerIndex];
      const positionRoute = children[positionIndex]?.children?.find(
        (route) => route.path === ':positionId',
      );
      const detailRoute = children[detailIndex];
      expect(workspaceRoute?.canActivate).toEqual([authGuard]);
      expect(workspaceRoute?.canDeactivate).toBeUndefined();
      expect(workspaceRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(registerRoute?.canActivate).toEqual([authGuard, plantRegisterRedirectGuard]);
      expect(registerRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(positionRoute?.canActivate).toEqual([authGuard, plantPositionRedirectGuard]);
      expect(positionRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(detailRoute?.canActivate).toEqual([authGuard]);
      expect(detailRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(detailRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    });

    it('lazy loads PlantWorkspace, legacy workspace targets, and PlantDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching plant route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const route = findOrchardPage(routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('orchard-management/plants')).toBe(PlantWorkspace);
      expect(await load('orchard-management/plants/register')).toBe(OrchardMapWorkspaceComponent);
      expect(await load('orchard-management/plants/positions/:positionId')).toBe(
        OrchardMapWorkspaceComponent,
      );
      expect(await load('orchard-management/plants/:id')).toBe(PlantDetail);
    });

    describe('real Router role navigation and dirtyNavigationGuard', () => {
      const currentRole = signal<string | null>(null);
      const sessionState = signal<'checking' | 'authenticated' | 'anonymous'>('authenticated');

      beforeEach(() => {
        currentRole.set(null);
        sessionState.set('authenticated');
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTranslateService(),
            provideRouter([
              ...orchardRoutes,
              { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
            ]),
            Api,
            MessageService,
            {
              provide: AuthService,
              useValue: {
                sessionState,
                sessionEpoch: signal(1),
                currentRole,
                role: currentRole,
                bootstrap: vi.fn().mockResolvedValue(undefined),
              },
            },
          ],
        });
        const contextService = TestBed.inject(OrchardContextService);
        vi.spyOn(contextService, 'ensureInitialized').mockResolvedValue(null);
        vi.spyOn(contextService, 'isNoOrchard').mockReturnValue(true);

        const plantService = TestBed.inject(PlantService);
        vi.spyOn(plantService, 'orchardState').mockReturnValue('ready');
        vi.spyOn(plantService, 'init').mockResolvedValue(null);
        vi.spyOn(plantService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(plantService, 'ensureZones').mockResolvedValue(undefined);
        vi.spyOn(plantService, 'ensureVarieties').mockResolvedValue(undefined);
        vi.spyOn(plantService, 'searchPlants').mockResolvedValue({
          ok: true,
          value: { items: [], truncated: false },
        });
        vi.spyOn(plantService, 'getById').mockResolvedValue({
          ok: false,
          error: {
            kind: 'notFound',
            messageKey: 'Plant record not found.',
            fieldErrors: {},
            unmappedErrors: [],
            uncertain: false,
          },
        });
        vi.spyOn(plantService, 'getPositionHistory').mockResolvedValue({
          ok: true,
          value: {
            location: {
              location: { type: 'Point', coordinates: [106, 10] },
              positionCode: 1,
              positionId: positionHistoryId,
              rowId: '22222222-2222-4222-8222-222222222222',
              rowName: 'Row 1',
              zoneId: '33333333-3333-4333-8333-333333333333',
              zoneName: 'Zone 1',
            },
            plantCount: 0,
            plants: [],
          },
        });
      });

      afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      });

      it('activates PlantWorkspace, redirects legacy register & position history to /orchard-management/orchard-map?mode=positions, and loads PlantDetail without route shadowing', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const deepLink = TestBed.inject(OrchardMapDeepLinkService);

        const wsComp = await harness.navigateByUrl('/orchard-management/plants', PlantWorkspace);
        expect(wsComp).toBeInstanceOf(PlantWorkspace);
        expect(TestBed.inject(Router).url).toBe('/orchard-management/plants');

        const detailComp = await harness.navigateByUrl(
          `/orchard-management/plants/${plantDetailId}`,
          PlantDetail,
        );
        expect(detailComp).toBeInstanceOf(PlantDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard-management/plants/${plantDetailId}`);

        const regComp = await harness.navigateByUrl(
          `/orchard-management/plants/register?zoneId=${plantDetailId}&rowId=${positionHistoryId}`,
          OrchardMapWorkspaceComponent,
        );
        expect(regComp).toBeInstanceOf(OrchardMapWorkspaceComponent);
        expect(TestBed.inject(Router).url).toBe('/orchard-management/orchard-map?mode=positions');
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'register',
          zoneId: plantDetailId,
          rowId: positionHistoryId,
        });

        const posComp = await harness.navigateByUrl(
          `/orchard-management/plants/positions/${positionHistoryId}`,
          OrchardMapWorkspaceComponent,
        );
        expect(posComp).toBeInstanceOf(OrchardMapWorkspaceComponent);
        expect(TestBed.inject(Router).url).toBe('/orchard-management/orchard-map?mode=positions');
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'history',
          positionId: positionHistoryId,
        });
      });

      it('resolves plantRegisterRedirectGuard and plantPositionRedirectGuard without NG0203 after async bootstrap from checking state', async () => {
        const authMock = TestBed.inject(AuthService);
        const deepLink = TestBed.inject(OrchardMapDeepLinkService);
        const router = TestBed.inject(Router);
        vi.spyOn(authMock, 'bootstrap').mockImplementation(async () => {
          await Promise.resolve();
          sessionState.set('authenticated');
          currentRole.set('OrchardOwner');
        });

        sessionState.set('checking');
        currentRole.set(null);
        const registerRouteSnapshot = new ActivatedRouteSnapshot();
        registerRouteSnapshot.data = { roles: ['OrchardOwner'] };
        registerRouteSnapshot.queryParams = { zoneId: plantDetailId, rowId: positionHistoryId };
        const registerRouterState = router.routerState.snapshot;
        registerRouterState.url = '/orchard-management/plants/register';

        const regResult = await TestBed.runInInjectionContext(() =>
          plantRegisterRedirectGuard(registerRouteSnapshot, registerRouterState),
        );
        expect(regResult).toBeInstanceOf(RedirectCommand);
        if (regResult instanceof RedirectCommand) {
          expect(router.serializeUrl(regResult.redirectTo)).toBe(
            '/orchard-management/orchard-map?mode=positions',
          );
        }
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'register',
          zoneId: plantDetailId,
          rowId: positionHistoryId,
        });

        sessionState.set('checking');
        currentRole.set(null);
        const positionRouteSnapshot = new ActivatedRouteSnapshot();
        positionRouteSnapshot.data = { roles: ['OrchardOwner'] };
        positionRouteSnapshot.params = { positionId: positionHistoryId };
        const positionRouterState = router.routerState.snapshot;
        positionRouterState.url = `/orchard-management/plants/positions/${positionHistoryId}`;

        const posResult = await TestBed.runInInjectionContext(() =>
          plantPositionRedirectGuard(positionRouteSnapshot, positionRouterState),
        );
        expect(posResult).toBeInstanceOf(RedirectCommand);
        if (posResult instanceof RedirectCommand) {
          expect(router.serializeUrl(posResult.redirectTo)).toBe(
            '/orchard-management/orchard-map?mode=positions',
          );
        }
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'history',
          positionId: positionHistoryId,
        });
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s away from /orchard-management/plants and legacy plant routes to /403 without staging deep-link intent',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const deepLink = TestBed.inject(OrchardMapDeepLinkService);

          const comp = await harness.navigateByUrl(
            '/orchard-management/plants',
            InventoryForbiddenStub,
          );
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(PlantService).init).not.toHaveBeenCalled();

          const regForbidden = await harness.navigateByUrl(
            '/orchard-management/plants/register',
            InventoryForbiddenStub,
          );
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(regForbidden).toBeInstanceOf(InventoryForbiddenStub);
          expect(deepLink.hasPendingIntent()).toBe(false);
        },
      );

      it('blocks deactivation via dirtyNavigationGuard when PlantDetail inline edit form has unsaved edits', async () => {
        currentRole.set('OrchardOwner');
        const plantService = TestBed.inject(PlantService);
        vi.spyOn(plantService, 'getById').mockResolvedValue({
          ok: true,
          value: {
            id: plantDetailId,
            varietyId: '11111111-1111-4111-8111-111111111111',
            varietyName: 'Durian',
            plantingDate: '2026-01-01',
            lifecycleStatus: 'Active',
            statusEffectiveDate: '2026-01-01',
            statusReason: null,
            notes: null,
            isEnded: false,
            replacesPlantId: null,
            rowVersion: 'rv-1',
            location: {
              location: { type: 'Point', coordinates: [106, 10] },
              positionCode: 1,
              positionId: positionHistoryId,
              rowId: '22222222-2222-4222-8222-222222222222',
              rowName: 'Row 1',
              zoneId: '33333333-3333-4333-8333-333333333333',
              zoneName: 'Zone 1',
            },
            linkedHistory: {
              careTaskCount: 0,
              careTasks: [],
              correctiveTaskCount: 0,
              correctiveTasks: [],
              findingCount: 0,
              findings: [],
              harvestHistoryAvailable: false,
              inspectionCount: 0,
              inspections: [],
            },
            positionHistoryCount: 0,
            positionHistory: [],
            statusHistory: [],
          },
        });

        const harness = await RouterTestingHarness.create();
        const detailComp = await harness.navigateByUrl(
          `/orchard-management/plants/${plantDetailId}`,
          PlantDetail,
        );
        await harness.fixture.whenStable();

        detailComp.openEditPanel();
        detailComp.editForm.controls.notes.setValue('Unsaved draft');
        detailComp.editForm.markAsDirty();
        expect(detailComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard-management/plants');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard-management/plants/${plantDetailId}`);
      });
    });
  });

  describe('inspections and findings routes (FE04-6 / UC-063..UC-066)', () => {
    const inspectionDetailId = '99999999-9999-4999-8999-999999999991';
    const findingDetailId = '99999999-9999-4999-8999-999999999992';

    it.each([
      [ROUTE_LINKS.orchardInspections, false],
      [ROUTE_LINKS.orchardInspectionDetail, true],
      [ROUTE_LINKS.orchardFindings, false],
      [ROUTE_LINKS.orchardFindingDetail, true],
    ] as const)('retains the role and draft guards for $0.path', (item, isDetail) => {
      const route = findOrchardPage(item.router);
      expect(route?.data?.['routeItem']).toBe(item);
      expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
      expect(route?.canActivate).toEqual([authGuard]);
      expect(route?.canDeactivate).toEqual([dirtyNavigationGuard]);
      if (isDetail) {
        expect(route?.canMatch).toHaveLength(1);
      }
    });

    it('lazy loads the inspection and finding lists and details', async () => {
      /**
       * Resolves the lazy-loaded component for a matching FE04-6 route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const route = findOrchardPage(routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('orchard-management/inspections')).toBe(InspectionList);
      expect(await load('orchard-management/inspections/:id')).toBe(InspectionDetail);
      expect(await load('orchard-management/findings')).toBe(FindingList);
      expect(await load('orchard-management/findings/:id')).toBe(FindingDetail);
    });

    describe('real Router role navigation and dirtyNavigationGuard', () => {
      const currentRole = signal<string | null>(null);

      beforeEach(() => {
        currentRole.set(null);
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideTranslateService(),
            provideRouter([
              ...orchardRoutes,
              { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
            ]),
            Api,
            MessageService,
            {
              provide: AuthService,
              useValue: {
                sessionState: signal('authenticated'),
                sessionEpoch: signal(1),
                currentRole,
                role: currentRole,
                bootstrap: vi.fn().mockResolvedValue(undefined),
              },
            },
            {
              provide: ProfileService,
              useValue: {
                profile: signal(null),
              },
            },
          ],
        });

        const inspectionService = TestBed.inject(InspectionService);
        vi.spyOn(inspectionService, 'init').mockResolvedValue(undefined);
        vi.spyOn(inspectionService, 'load').mockResolvedValue(undefined);
        vi.spyOn(inspectionService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(inspectionService, 'ensureZones').mockResolvedValue(undefined);
        vi.spyOn(inspectionService, 'ensureCareActions').mockResolvedValue(undefined);
        vi.spyOn(inspectionService, 'getById').mockResolvedValue({
          ok: false,
          error: {
            kind: 'notFound',
            messageKey: 'Inspection was not found.',
            fieldErrors: {},
            resourceErrors: {},
            unmappedErrors: [],
            uncertain: false,
          },
        });

        const findingService = TestBed.inject(FindingService);
        vi.spyOn(findingService, 'init').mockResolvedValue(undefined);
        vi.spyOn(findingService, 'load').mockResolvedValue(undefined);
        vi.spyOn(findingService, 'ensureOrchardReady').mockResolvedValue(
          '11111111-1111-4111-8111-111111111111',
        );
        vi.spyOn(findingService, 'ensureZones').mockResolvedValue(undefined);
        vi.spyOn(findingService, 'ensureAbnormalInspections').mockResolvedValue(undefined);
        vi.spyOn(findingService, 'ensureInventoryItems').mockResolvedValue(undefined);
        vi.spyOn(findingService, 'getById').mockResolvedValue({
          ok: true,
          value: {
            id: findingDetailId,
            recordedDate: '2026-11-26',
            resolvedDate: null,
            affectedScope: 'Zone',
            ancestorZoneName: 'Zone A',
            description: 'Leaf rust spots',
            notes: null,
            status: 'OpenMonitoring',
            rowVersion: 'rv-1',
            photos: [],
            observations: [],
            isObservationListTruncated: false,
            totalObservationCount: 0,
            linkedCorrectiveTasks: [],
            isCorrectiveTaskListTruncated: false,
            totalCorrectiveTaskCount: 0,
          },
        });
      });

      afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      });

      it('activates the inspection and finding lists and details for OrchardOwner', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();

        expect(
          await harness.navigateByUrl('/orchard-management/inspections', InspectionList),
        ).toBeInstanceOf(InspectionList);
        expect(TestBed.inject(Router).url).toBe('/orchard-management/inspections');

        expect(
          await harness.navigateByUrl(
            `/orchard-management/inspections/${inspectionDetailId}`,
            InspectionDetail,
          ),
        ).toBeInstanceOf(InspectionDetail);
        expect(TestBed.inject(Router).url).toBe(
          `/orchard-management/inspections/${inspectionDetailId}`,
        );

        expect(
          await harness.navigateByUrl('/orchard-management/findings', FindingList),
        ).toBeInstanceOf(FindingList);
        expect(TestBed.inject(Router).url).toBe('/orchard-management/findings');

        expect(
          await harness.navigateByUrl(
            `/orchard-management/findings/${findingDetailId}`,
            FindingDetail,
          ),
        ).toBeInstanceOf(FindingDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard-management/findings/${findingDetailId}`);
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s from /orchard-management/inspections and /orchard-management/findings to /403',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const inspComp = await harness.navigateByUrl(
            '/orchard-management/inspections',
            InventoryForbiddenStub,
          );
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(inspComp).toBeInstanceOf(InventoryForbiddenStub);

          const findComp = await harness.navigateByUrl(
            '/orchard-management/findings',
            InventoryForbiddenStub,
          );
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(findComp).toBeInstanceOf(InventoryForbiddenStub);
        },
      );

      it.each([
        [
          '/orchard-management/inspections',
          'Record Inspection',
          '#inspection-create-notes',
          InspectionService,
        ],
        [
          '/orchard-management/findings',
          'Report Finding',
          '#finding-create-description',
          FindingService,
        ],
      ] as const)(
        'blocks route deactivation when the %s modal has an unsaved draft',
        async (url, label, field, serviceType) => {
          currentRole.set('OrchardOwner');
          const service = TestBed.inject<InspectionService | FindingService>(serviceType);
          vi.spyOn(service, 'orchardState').mockReturnValue('ready');
          const harness = await RouterTestingHarness.create();
          await harness.navigateByUrl(url);
          await expectListModalDraftToRemain(harness, label, field);
        },
      );

      it('blocks deactivation via dirtyNavigationGuard on FindingDetail when dirty', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const findDetail = await harness.navigateByUrl(
          `/orchard-management/findings/${findingDetailId}`,
          FindingDetail,
        );
        for (let i = 0; i < 6; i++) {
          await Promise.resolve();
        }
        await harness.fixture.whenStable();
        findDetail.observationForm.markAsDirty();
        expect(findDetail.hasUnsavedChanges()).toBe(true);
        const findDetailNavPromise = TestBed.inject(Router).navigateByUrl(
          '/orchard-management/findings',
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();
        const findDetailStayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(findDetailStayBtn).toBeTruthy();
        findDetailStayBtn?.click();
        await expect(findDetailNavPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard-management/findings/${findingDetailId}`);
      });
    });
  });

  describe('inventory real Router role navigation', () => {
    const currentRole = signal<string | null>(null);

    beforeEach(() => {
      currentRole.set(null);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTranslateService(),
          provideRouter([
            ...orchardRoutes,
            { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
          ]),
          Api,
          MessageService,
          {
            provide: AuthService,
            useValue: {
              sessionState: signal('authenticated'),
              sessionEpoch: signal(1),
              currentRole,
              role: currentRole,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      vi.spyOn(TestBed.inject(InventoryItemService), 'init').mockResolvedValue(undefined);
    });

    afterEach(() => {
      TestBed.inject(HttpTestingController).verify();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('allows OrchardOwner into the inventory page', async () => {
      currentRole.set('OrchardOwner');
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl('/supplies/inventory-items', InventoryItemList);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(InventoryItemList);
      expect(TestBed.inject(Router).url).toBe('/supplies/inventory-items');
      expect(TestBed.inject(InventoryItemService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing inventory',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/supplies/inventory-items',
          InventoryForbiddenStub,
        );

        expect(TestBed.inject(Router).url).toBe('/403');
        expect(component).toBeInstanceOf(InventoryForbiddenStub);
        expect(TestBed.inject(InventoryItemService).init).not.toHaveBeenCalled();
      },
    );
  });

  describe('labor costs real Router role navigation', () => {
    const currentRole = signal<string | null>(null);

    beforeEach(() => {
      currentRole.set(null);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTranslateService(),
          provideRouter([
            ...orchardRoutes,
            { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
          ]),
          Api,
          MessageService,
          {
            provide: AuthService,
            useValue: {
              sessionState: signal('authenticated'),
              sessionEpoch: signal(1),
              currentRole,
              role: currentRole,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      vi.spyOn(TestBed.inject(LaborCostService), 'init').mockResolvedValue(undefined);
    });

    afterEach(() => {
      TestBed.inject(HttpTestingController).verify();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('allows OrchardOwner into the labor costs page', async () => {
      currentRole.set('OrchardOwner');
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl('/cost-management/labor-costs', LaborCostList);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(LaborCostList);
      expect(TestBed.inject(Router).url).toBe('/cost-management/labor-costs');
      expect(TestBed.inject(LaborCostService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing labor costs',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/cost-management/labor-costs',
          InventoryForbiddenStub,
        );

        expect(TestBed.inject(Router).url).toBe('/403');
        expect(component).toBeInstanceOf(InventoryForbiddenStub);
        expect(TestBed.inject(LaborCostService).init).not.toHaveBeenCalled();
      },
    );
  });

  describe('operational expenses real Router role navigation', () => {
    const currentRole = signal<string | null>(null);

    beforeEach(() => {
      currentRole.set(null);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideTranslateService(),
          provideRouter([
            ...orchardRoutes,
            { path: ROUTE_LINKS.forbidden.path, component: InventoryForbiddenStub },
          ]),
          Api,
          MessageService,
          {
            provide: AuthService,
            useValue: {
              sessionState: signal('authenticated'),
              sessionEpoch: signal(1),
              currentRole,
              role: currentRole,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });
      vi.spyOn(TestBed.inject(OperationalExpenseService), 'init').mockResolvedValue(undefined);
    });

    afterEach(() => {
      TestBed.inject(HttpTestingController).verify();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('allows OrchardOwner into the operational expenses page', async () => {
      currentRole.set('OrchardOwner');
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl(
        '/cost-management/operational-expenses',
        OperationalExpenseList,
      );
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(OperationalExpenseList);
      expect(TestBed.inject(Router).url).toBe('/cost-management/operational-expenses');
      expect(TestBed.inject(OperationalExpenseService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing operational expenses',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/cost-management/operational-expenses',
          InventoryForbiddenStub,
        );

        expect(TestBed.inject(Router).url).toBe('/403');
        expect(component).toBeInstanceOf(InventoryForbiddenStub);
        expect(TestBed.inject(OperationalExpenseService).init).not.toHaveBeenCalled();
      },
    );
  });

  it('should configure canonical orchard-management/orchard-map workspace route with authGuard, workspaceQueryTransitionGuard, workspaceCanDeactivateGuard, WorkspaceTransitionGate provider, and OrchardOwner role', async () => {
    const mapRoute = findOrchardPage('orchard-management/orchard-map');
    expect(mapRoute).toBeTruthy();
    expect(mapRoute?.canActivate).toContain(authGuard);
    expect(mapRoute?.canActivate).toContain(workspaceQueryTransitionGuard);
    expect(mapRoute?.canDeactivate).toContain(workspaceCanDeactivateGuard);
    expect(mapRoute?.providers).toContain(WorkspaceTransitionGate);
    expect(mapRoute?.runGuardsAndResolvers).toBe('always');
    expect(mapRoute?.data?.['roles']).toEqual(['OrchardOwner']);

    const loadMap = mapRoute?.loadComponent;
    if (typeof loadMap === 'function') {
      const comp = await loadMap();
      expect(comp).toBeTruthy();
    }
  }, 15000);

  it('should configure full-path compatibility redirect from orchard/boundary to orchard-management/orchard-map?mode=boundary', () => {
    const redirect = findOrchardPage('orchard/boundary');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBeTypeOf('function');
    expect(redirect?.pathMatch).toBe('full');
  });

  it('should configure full-path compatibility redirect from orchard/zones to orchard-management/orchard-map?mode=zones', () => {
    const redirect = findOrchardPage('orchard/zones');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBeTypeOf('function');
    expect(redirect?.pathMatch).toBe('full');
  });

  it('should configure full-path compatibility redirect from orchard/rows to orchard-management/orchard-map?mode=rows', () => {
    const redirect = findOrchardPage('orchard/rows');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBeTypeOf('function');
    expect(redirect?.pathMatch).toBe('full');
  });

  describe('Real Router Integration with Unified Orchard Map Workspace and Redirects', () => {
    const orchardA = '11111111-1111-1111-1111-111111111111';
    const orchardB = '22222222-2222-2222-2222-222222222222';

    let router: Router;
    let location: Location;
    let httpTesting: HttpTestingController;
    let mockSessionState: ReturnType<typeof signal<'authenticated' | 'checking' | 'anonymous'>>;
    let mockSessionEpoch: ReturnType<typeof signal<number>>;
    let mockCurrentRole: ReturnType<typeof signal<string | null>>;
    let mockContextService: {
      state: ReturnType<typeof signal<OrchardContextState>>;
      data: ReturnType<typeof signal<OrchardContextData | null>>;
      orchardId: ReturnType<typeof signal<string | null>>;
      selectionRevision: ReturnType<typeof signal<number>>;
      isLoading: ReturnType<typeof signal<boolean>>;
      isReady: ReturnType<typeof signal<boolean>>;
      isNoOrchard: ReturnType<typeof signal<boolean>>;
      isError: ReturnType<typeof signal<boolean>>;
      errorMessage: ReturnType<typeof signal<string | null>>;
      errorCode: ReturnType<typeof signal<string | null>>;
      loadOrchardContext: ReturnType<typeof vi.fn>;
      ensureInitialized: ReturnType<typeof vi.fn>;
      retry: ReturnType<typeof vi.fn>;
      refreshBoundaryStatus: ReturnType<typeof vi.fn>;
      reset: ReturnType<typeof vi.fn>;
    };

    const drainMicrotasks = async (count = 5): Promise<void> => {
      for (let i = 0; i < count; i++) {
        await Promise.resolve();
      }
    };

    const flushBootstrapHttp = async (orchardId: string): Promise<void> => {
      await drainMicrotasks(3);

      const referenceLists = httpTesting.match(
        (request) =>
          request.url.endsWith('/api/member-orchards/mine') &&
          request.params.get('PageSize') === '100',
      );
      for (const request of referenceLists) {
        expect(request.request.params.get('PageNumber')).toBe('1');
        request.flush({
          items: [{ id: orchardId, hasBoundary: true }],
          metadata: { pageNumber: 1, hasNextPage: false },
        });
      }
      await drainMicrotasks(3);

      const boundaryReq = httpTesting.match(`/api/orchards/${orchardId}/boundary`);
      for (const req of boundaryReq) {
        req.flush({
          orchardId,
          boundary: {
            type: 'Polygon',
            coordinates: [
              [
                [106.0, 10.0],
                [106.1, 10.0],
                [106.1, 10.1],
                [106.0, 10.1],
                [106.0, 10.0],
              ],
            ],
          },
          rowVersion: `VER_BND_${orchardId}`,
        });
      }

      await drainMicrotasks(3);

      const zonesReq = httpTesting.match(`/api/orchards/${orchardId}/zones/all`);
      for (const req of zonesReq) {
        req.flush({
          items: [
            {
              id: `zone-1-${orchardId}`,
              orchardId,
              zoneName: 'Zone One',
              zonePolygon: {
                type: 'Polygon',
                coordinates: [
                  [
                    [106.0, 10.0],
                    [106.05, 10.0],
                    [106.05, 10.05],
                    [106.0, 10.05],
                    [106.0, 10.0],
                  ],
                ],
              },
              rowVersion: `VER_ZONE_${orchardId}`,
            },
          ],
        });
      }

      await drainMicrotasks(3);

      const rowsReq = httpTesting.match((r) =>
        r.url.includes(`/api/orchards/${orchardId}/zones/zone-1-${orchardId}/rows`),
      );
      for (const req of rowsReq) {
        req.flush({
          items: [
            {
              id: `row-1-${orchardId}`,
              zoneId: `zone-1-${orchardId}`,
              rowName: 'Row Alpha',
              rowVersion: `VER_ROW_${orchardId}`,
              rowLineGeometry: {
                type: 'LineString',
                coordinates: [
                  [106.0, 10.0],
                  [106.1, 10.1],
                ],
              },
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      }

      await drainMicrotasks(3);
    };

    const flushHarness = async (
      harness: RouterTestingHarness,
      orchardId = orchardA,
    ): Promise<void> => {
      harness.detectChanges();
      await flushBootstrapHttp(orchardId);
      harness.detectChanges();
      await harness.fixture.whenStable();
    };

    beforeEach(() => {
      mockSessionState = signal<'authenticated' | 'checking' | 'anonymous'>('authenticated');
      mockSessionEpoch = signal<number>(1);
      mockCurrentRole = signal<string | null>('OrchardOwner');

      mockContextService = {
        state: signal<OrchardContextState>('READY'),
        data: signal<OrchardContextData | null>({
          orchardId: orchardA,
          orchardName: 'Orchard A',
          hasBoundary: true,
        }),
        orchardId: signal<string | null>(orchardA),
        selectionRevision: signal(0),
        isLoading: signal<boolean>(false),
        isReady: signal<boolean>(true),
        isNoOrchard: signal<boolean>(false),
        isError: signal<boolean>(false),
        errorMessage: signal<string | null>(null),
        errorCode: signal<string | null>(null),
        loadOrchardContext: vi.fn().mockImplementation(async () => mockContextService.data()),
        ensureInitialized: vi.fn().mockImplementation(async () => mockContextService.data()),
        retry: vi.fn().mockImplementation(async () => mockContextService.data()),
        refreshBoundaryStatus: vi.fn().mockResolvedValue(undefined),
        reset: vi.fn(),
      };

      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter(
            [...orchardRoutes, { path: '403', component: class Dummy403Component {} }],
            withRouterConfig({ canceledNavigationResolution: 'computed' }),
          ),
          provideTranslateService(),
          Api,
          MessageService,
          {
            provide: OrchardContextService,
            useValue: mockContextService,
          },
          {
            provide: AuthService,
            useValue: {
              sessionState: mockSessionState,
              sessionEpoch: mockSessionEpoch,
              currentRole: mockCurrentRole,
              role: mockCurrentRole,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
        ],
      });

      router = TestBed.inject(Router);
      router.setUpLocationChangeListener();
      location = TestBed.inject(Location);
      httpTesting = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
      try {
        httpTesting.verify();
      } finally {
        document
          .querySelectorAll('.p-dialog, .p-confirmdialog, .p-overlay')
          .forEach((el) => el.remove());
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      }
    });

    it('should navigate via real Router from legacy /orchard/boundary and redirect to /orchard-management/orchard-map?mode=boundary (Mutant 3 behavioral protection)', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/boundary', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should navigate via real Router from legacy /orchard/zones and redirect to /orchard-management/orchard-map?mode=zones', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/zones', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
    });

    it('should navigate via real Router from legacy /orchard/rows and redirect to /orchard-management/orchard-map?mode=rows', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/rows', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
    });

    it('should normalize /orchard-management/orchard-map without mode to canonical /orchard-management/orchard-map?mode=boundary via RedirectCommand', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should normalize non-canonical URL with extra query keys and hash on mounted dirty component without discarding drafts or changing mode', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=rows',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');

      // Create dirty draft in row coordinator on mounted component
      const contextPromise = comp.rowCoordinator.setContext(orchardA, `zone-1-${orchardA}`);
      await flushHarness(harness);
      expect(await contextPromise).toBe(true);
      expect(comp.rowCoordinator.startCreate()).toBe(true);
      comp.rowCoordinator.setFormRowName('Unsubmitted row name');
      expect(comp.hasUnsavedChanges()).toBe(true);

      // Trigger same-mode navigation with extra query keys, duplicate mode, and hash
      await router.navigateByUrl(
        '/orchard-management/orchard-map?mode=rows&zoneId=123&mode=rows#rowDraft=1',
      );
      await flushHarness(harness);

      // URL normalized to canonical /orchard-management/orchard-map?mode=rows, draft preserved without opening discard dialog
      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
      expect(comp.isDiscardDialogOpen()).toBe(false);
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.rowCoordinator.formRowName()).toBe('Unsubmitted row name');
    });

    it('should navigate between tabs on reused route, update activeTab on NavigationEnd, and reset local map modes', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');

      // Set a local map mode on boundary
      comp.localBoundaryMapMode.set('draw-exterior');
      expect(comp.localBoundaryMapMode()).toBe('draw-exterior');

      // Navigate to zones mode
      const navSuccess = await router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await flushHarness(harness);

      expect(navSuccess).toBe(true);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.localBoundaryMapMode()).toBeNull();
      expect(comp.localZoneMapMode()).toBeNull();
      expect(comp.localRowMapMode()).toBeNull();
    });

    it('should automatically handle context change A -> B -> A on mounted workspace component via reactive signals', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness, orchardA);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.contextService.orchardId()).toBe(orchardA);

      // Context changes to Orchard B
      mockContextService.data.set({
        orchardId: orchardB,
        orchardName: 'Orchard B',
        hasBoundary: false,
      });
      mockContextService.orchardId.set(orchardB);
      await flushHarness(harness, orchardB);

      expect(comp.contextService.orchardId()).toBe(orchardB);

      // Context changes back to Orchard A
      mockContextService.data.set({
        orchardId: orchardA,
        orchardName: 'Orchard A',
        hasBoundary: true,
      });
      mockContextService.orchardId.set(orchardA);
      await flushHarness(harness, orchardA);

      expect(comp.contextService.orchardId()).toBe(orchardA);
    });

    it('should intercept intra-workspace navigation with unsaved changes, open discard dialog, and abort navigation when cancelled', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      comp.boundaryCoordinator.startEditing();
      comp.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(comp.hasUnsavedChanges()).toBe(true);

      const navPromise = router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      comp.onCancelDiscard();
      const navSuccess = await navPromise;
      harness.detectChanges();

      expect(navSuccess).toBe(false);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.isDiscardDialogOpen()).toBe(false);
    });

    it('should intercept intra-workspace navigation with unsaved changes, open discard dialog, and proceed when confirmed', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      comp.boundaryCoordinator.startEditing();
      comp.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(comp.hasUnsavedChanges()).toBe(true);

      const navPromise = router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      await comp.onConfirmDiscard();
      const navSuccess = await navPromise;
      await flushHarness(harness);

      expect(navSuccess).toBe(true);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.hasUnsavedChanges()).toBe(false);
      expect(comp.isDiscardDialogOpen()).toBe(false);
    });

    it('should handle Location back/forward navigation under canceledNavigationResolution computed', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      await router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await flushHarness(harness);

      await router.navigate(['/orchard-management/orchard-map'], { queryParams: { mode: 'rows' } });
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');

      // Create draft in row coordinator on C (rows)
      const contextPromise = comp.rowCoordinator.setContext(orchardA, `zone-1-${orchardA}`);
      await flushHarness(harness);
      expect(await contextPromise).toBe(true);
      expect(comp.rowCoordinator.startCreate()).toBe(true);
      comp.rowCoordinator.setFormRowName('Unsubmitted history row');
      expect(comp.hasUnsavedChanges()).toBe(true);

      // Trigger history Back towards B (zones)
      const guardCheck1 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof GuardsCheckStart)),
      );
      location.back();
      await guardCheck1;
      await drainMicrotasks(10);
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      // 1. Cancel discard on Back: computed resolution maintains current C state and draft
      const navSkipped1 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof NavigationSkipped)),
      );
      comp.onCancelDiscard();
      await navSkipped1;
      harness.detectChanges();

      expect(location.path()).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.rowCoordinator.formRowName()).toBe('Unsubmitted history row');

      // 2. Trigger history Back again and confirm discard -> advances to B (zones)
      const guardCheck2 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof GuardsCheckStart)),
      );
      location.back();
      await guardCheck2;
      await drainMicrotasks(10);
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      const navEnd2 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      await comp.onConfirmDiscard();
      await navEnd2;
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.hasUnsavedChanges()).toBe(false);

      // 3. On B (zones), create draft in zone coordinator
      comp.zoneCoordinator.startCreate();
      comp.zoneCoordinator.updateZoneName('Dirty Zone');
      expect(comp.hasUnsavedChanges()).toBe(true);

      // 4. Trigger history Forward towards C (rows)
      const guardCheck3 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof GuardsCheckStart)),
      );
      location.forward();
      await guardCheck3;
      await drainMicrotasks(10);
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      // Cancel forward: computed resolution maintains current B state and draft
      const navSkipped4 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof NavigationSkipped)),
      );
      comp.onCancelDiscard();
      await navSkipped4;
      harness.detectChanges();

      expect(location.path()).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.hasUnsavedChanges()).toBe(true);

      // 5. Trigger Forward again and confirm discard -> advances to C (rows)
      const guardCheck4 = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof GuardsCheckStart)),
      );
      location.forward();
      await guardCheck4;
      await drainMicrotasks(10);
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      const navEnd4 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      await comp.onConfirmDiscard();
      await navEnd4;
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
      expect(comp.hasUnsavedChanges()).toBe(false);

      // 6. Traverse history back from C -> B -> A preserving history entries
      const navEnd5 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      location.back();
      await navEnd5;
      await flushHarness(harness);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      expect(comp.activeTab()).toBe('zones');

      const navEnd6 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      location.back();
      await navEnd6;
      await flushHarness(harness);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should reject navigation when OrchardOwner role is revoked', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      mockCurrentRole.set('Worker');

      const navSuccess = await router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      harness.detectChanges();

      expect(navSuccess).toBe(false);
      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should normalize hash-only navigation and preserve canonical mode', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=rows',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');

      await router.navigateByUrl('/orchard-management/orchard-map?mode=rows#rowId=private-fixture');
      await flushHarness(harness);

      expect(router.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
    });

    it('should isolate pending PUT mutations for A when context changes A -> B -> A so late completion does not corrupt B', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness, orchardA);

      comp.boundaryCoordinator.startEditing();
      comp.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ]);
      expect(comp.hasUnsavedChanges()).toBe(true);

      // Trigger boundary save on Orchard A -> issues HTTP PUT request
      void comp.onSaveBoundary();
      await drainMicrotasks();

      const putReqA = httpTesting.expectOne({
        method: 'POST',
        url: `/api/orchards/${orchardA}/boundary`,
      });
      // Do NOT flush putReqA yet! Keep it pending during context switch.

      // Context switches to Orchard B
      mockContextService.data.set({
        orchardId: orchardB,
        orchardName: 'Orchard B',
        hasBoundary: false,
      });
      mockContextService.orchardId.set(orchardB);
      await flushHarness(harness, orchardB);

      expect(comp.contextService.orchardId()).toBe(orchardB);
      expect(comp.hasUnsavedChanges()).toBe(false);
      expect(comp.boundaryCoordinator.isEditing()).toBe(false);

      // Late completion: pending PUT for Orchard A now resolves while on Orchard B
      putReqA.flush({
        orchardId: orchardA,
        boundary: {
          type: 'Polygon',
          coordinates: [
            [
              [106.0, 10.0],
              [106.1, 10.0],
              [106.1, 10.1],
              [106.0, 10.1],
              [106.0, 10.0],
            ],
          ],
        },
        rowVersion: 'AAAAAAAANEW=',
      });
      await drainMicrotasks();

      // Verify that late completion for Orchard A did NOT corrupt Orchard B
      expect(comp.contextService.orchardId()).toBe(orchardB);
      expect(comp.boundaryCoordinator.isEditing()).toBe(false);
      expect(comp.hasUnsavedChanges()).toBe(false);

      // Context switches back to Orchard A
      mockContextService.data.set({
        orchardId: orchardA,
        orchardName: 'Orchard A',
        hasBoundary: true,
      });
      mockContextService.orchardId.set(orchardA);
      await flushHarness(harness, orchardA);

      expect(comp.contextService.orchardId()).toBe(orchardA);
      expect(comp.hasUnsavedChanges()).toBe(false);
    });

    it('should reject pending transition when auth session epoch or role changes while discard dialog is open', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      comp.boundaryCoordinator.startEditing();
      comp.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(comp.hasUnsavedChanges()).toBe(true);

      // Initiate navigation to zones -> opens discard dialog
      const navPromise = router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      // Session epoch drifts while user is viewing the discard dialog
      mockSessionEpoch.update((e) => e + 1);

      // User attempts to confirm discard
      await comp.onConfirmDiscard();
      await flushHarness(harness);

      const navResult = await navPromise;
      // Stale confirmation rejected because capturedContext epoch no longer matches current epoch
      expect(navResult).toBe(false);
      expect(comp.activeTab()).toBe('boundary');
      expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });

    it('NavigationCancel from a rejected router navigation must not clear local async transition token', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(comp.activeTab()).toBe('boundary');
      expect(comp.hasUnsavedChanges()).toBe(false);

      let resolveCleanAction!: () => void;
      const cleanPromise = new Promise<void>((resolve) => {
        resolveCleanAction = resolve;
      });

      // 1. requestTransitionWithSafety clean async intent starts, holding local token with activeNavigationId = null
      const started = comp.requestTransitionWithSafety(() => cleanPromise);
      expect(started).toBe(true);

      // 2. An external router navigation to zones is attempted while local intent is pending
      const navPromise = router.navigate(['/orchard-management/orchard-map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      const navResult = await navPromise;
      // Navigation is rejected by safety check because local token is held
      expect(navResult).toBe(false);

      // 3. Router emitted NavigationCancel for the rejected navigation
      // Verification: Local intent's reservation token must NOT have been released!
      comp.onStartEditBoundary();
      expect(comp.boundaryCoordinator.isEditing()).toBe(false);
      expect(comp.isCurrentModeEditing()).toBe(false);

      // 4. Resolve clean promise
      resolveCleanAction();
      await cleanPromise;
      await drainMicrotasks();

      // After promise resolution, editing is now admitted
      comp.onStartEditBoundary();
      expect(comp.boundaryCoordinator.isEditing()).toBe(true);
      expect(comp.isCurrentModeEditing()).toBe(true);
    });

    it('should abort in-flight navigation when context changes after dirty-confirm admission while a later guard is pending', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      // 1. Create dirty Boundary draft in Orchard A
      comp.boundaryCoordinator.startEditing();
      comp.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(comp.hasUnsavedChanges()).toBe(true);

      // 2. Attach a deferred later guard on the existing /orchard-management/orchard-map route
      const mapRoute = findRouteNode(router.config, 'orchard-management/orchard-map');
      expect(mapRoute).toBeTruthy();
      if (!mapRoute) {
        return;
      }
      let resolveLaterGuard!: (val: boolean) => void;
      const laterGuardPromise = new Promise<boolean>((resolve) => {
        resolveLaterGuard = resolve;
      });
      const originalCanActivate = [...(mapRoute.canActivate ?? [])];
      mapRoute.canActivate = [...originalCanActivate, () => laterGuardPromise];

      try {
        // 3. Initiate navigation to zones -> opens discard dialog
        const navPromise = router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
        });
        await new Promise((r) => setTimeout(r, 10));
        harness.detectChanges();
        expect(comp.isDiscardDialogOpen()).toBe(true);

        // 4. Confirm discard: workspace admission succeeds, router waiting on laterGuardPromise
        await comp.onConfirmDiscard();
        await drainMicrotasks();

        // 5. Context changes from Orchard A to Orchard B before later guard settles
        mockContextService.data.set({
          orchardId: orchardB,
          orchardName: 'Orchard B',
          hasBoundary: true,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await flushBootstrapHttp(orchardB);
        harness.detectChanges();

        // 6. Start editing Boundary on Orchard B and create a dirty draft
        comp.onStartEditBoundary();
        comp.onMapCoordinatesChange([
          [
            [106.0, 10.0],
            [106.1, 10.0],
            [106.1, 10.1],
            [106.0, 10.1],
            [106.0, 10.0],
          ],
        ]);
        expect(comp.boundaryCoordinator.isEditing()).toBe(true);
        expect(comp.hasUnsavedChanges()).toBe(true);

        // 7. Release deferred later guard with true
        resolveLaterGuard(true);
        const navResult = await navPromise;
        await drainMicrotasks();
        harness.detectChanges();

        // 8. Verify: Old navigation was aborted, did NOT commit to zones, and did NOT overwrite Orchard B's draft
        expect(navResult).toBe(false);
        expect(comp.activeTab()).toBe('boundary');
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
        expect(comp.boundaryCoordinator.isEditing()).toBe(true);
        expect(comp.hasUnsavedChanges()).toBe(true);
        expect(comp.contextService.orchardId()).toBe(orchardB);
      } finally {
        mapRoute.canActivate = originalCanActivate;
      }
    });

    it('should abort in-flight navigation when context changes after clean fast-path admission while a later guard is pending', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);
      expect(comp.hasUnsavedChanges()).toBe(false);

      // 1. Attach a deferred later guard on the existing /orchard-management/orchard-map route
      const mapRoute = findRouteNode(router.config, 'orchard-management/orchard-map');
      expect(mapRoute).toBeTruthy();
      if (!mapRoute) {
        return;
      }
      let resolveLaterGuard!: (val: boolean) => void;
      const laterGuardPromise = new Promise<boolean>((resolve) => {
        resolveLaterGuard = resolve;
      });
      const originalCanActivate = [...(mapRoute.canActivate ?? [])];
      mapRoute.canActivate = [...originalCanActivate, () => laterGuardPromise];

      try {
        // 2. Initiate clean navigation to zones -> admitted immediately without dialog
        const navPromise = router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
        });
        await new Promise((r) => setTimeout(r, 10));
        harness.detectChanges();
        expect(comp.isDiscardDialogOpen()).toBe(false);

        // 3. Context switches to Orchard B while later guard is pending
        mockContextService.data.set({
          orchardId: orchardB,
          orchardName: 'Orchard B',
          hasBoundary: true,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await flushBootstrapHttp(orchardB);
        harness.detectChanges();

        // 4. Start editing Boundary on Orchard B
        comp.onStartEditBoundary();
        comp.onMapCoordinatesChange([
          [
            [106.0, 10.0],
            [106.1, 10.0],
            [106.1, 10.1],
            [106.0, 10.1],
            [106.0, 10.0],
          ],
        ]);
        expect(comp.boundaryCoordinator.isEditing()).toBe(true);
        expect(comp.hasUnsavedChanges()).toBe(true);

        // 5. Release deferred later guard with true
        resolveLaterGuard(true);
        const navResult = await navPromise;
        await drainMicrotasks();
        harness.detectChanges();

        // 6. Verify: Clean navigation from Orchard A was aborted, did NOT commit to zones on Orchard B
        expect(navResult).toBe(false);
        expect(comp.activeTab()).toBe('boundary');
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
        expect(comp.boundaryCoordinator.isEditing()).toBe(true);
        expect(comp.hasUnsavedChanges()).toBe(true);
        expect(comp.contextService.orchardId()).toBe(orchardB);
      } finally {
        mapRoute.canActivate = originalCanActivate;
      }
    });

    it('should abort in-flight navigation when session epoch invalidates after admission while a later guard is pending', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard-management/orchard-map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      // Attach deferred guard
      const mapRoute = findRouteNode(router.config, 'orchard-management/orchard-map');
      expect(mapRoute).toBeTruthy();
      if (!mapRoute) {
        return;
      }
      let resolveLaterGuard!: (val: boolean) => void;
      const laterGuardPromise = new Promise<boolean>((resolve) => {
        resolveLaterGuard = resolve;
      });
      const originalCanActivate = [...(mapRoute.canActivate ?? [])];
      mapRoute.canActivate = [...originalCanActivate, () => laterGuardPromise];

      try {
        const navPromise = router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
        });
        await new Promise((r) => setTimeout(r, 10));
        harness.detectChanges();

        // Auth epoch invalidation occurs while later guard is pending
        mockSessionEpoch.update((e) => e + 1);
        harness.detectChanges();
        await flushBootstrapHttp(orchardA);
        harness.detectChanges();

        resolveLaterGuard(true);
        const navResult = await navPromise;
        await drainMicrotasks();

        expect(navResult).toBe(false);
        expect(comp.activeTab()).toBe('boundary');
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');

        // Verify that subsequent successor navigation works cleanly
        const successorNav = await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
        });
        await drainMicrotasks();
        harness.detectChanges();

        expect(successorNav).toBe(true);
        expect(comp.activeTab()).toBe('zones');
        expect(router.url).toBe('/orchard-management/orchard-map?mode=zones');
      } finally {
        mapRoute.canActivate = originalCanActivate;
      }
    });
  });
});
