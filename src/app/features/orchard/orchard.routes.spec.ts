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
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { InventoryItemList } from './inventory-list/inventory-item-list';
import { LaborCostList } from './labor-cost-list/labor-cost-list';
import { OperationalExpenseList } from './operational-expense-list/operational-expense-list';
import { CostSummary } from './cost-summary/cost-summary';
import { MaterialConsumption } from './material-consumption/material-consumption';
import { HarvestGradeList } from './harvest-grade-list/harvest-grade-list';
import { HarvestRecordList } from './harvest-record-list/harvest-record-list';
import { SeasonResults } from './season-results/season-results';
import { VarietyLifecycleList } from './variety-lifecycle-list/variety-lifecycle-list';
import { VarietyLifecycleCreate } from './variety-lifecycle-create/variety-lifecycle-create';
import { VarietyLifecycleDetail } from './variety-lifecycle-detail/variety-lifecycle-detail';
import { CropSeasonList } from './crop-season-list/crop-season-list';
import { CropSeasonCreate } from './crop-season-create/crop-season-create';
import { CropSeasonDetail } from './crop-season-detail/crop-season-detail';
import { CareTaskList } from './care-task-list/care-task-list';
import { CareTaskCreate } from './care-task-create/care-task-create';
import { CareTaskDetail } from './care-task-detail/care-task-detail';
import { PlantDetail } from './plant-detail/plant-detail';
import { PlantWorkspace } from './plant-workspace/plant-workspace';
import { InspectionList } from './inspection-list/inspection-list';
import { InspectionCreate } from './inspection-create/inspection-create';
import { InspectionDetail } from './inspection-detail/inspection-detail';
import { FindingList } from './finding-list/finding-list';
import { FindingCreate } from './finding-create/finding-create';
import { FindingDetail } from './finding-detail/finding-detail';
import {
  ORCHARD_ROUTES,
  plantPositionRedirectGuard,
  plantRegisterRedirectGuard,
} from './orchard.routes';
import { OrchardMapDeepLinkService } from './services/orchard-map-deep-link.service';
import { InventoryItemService } from './services/inventory-item.service';
import { LaborCostService } from './services/labor-cost.service';
import { OperationalExpenseService } from './services/operational-expense.service';
import { VarietyLifecycleService } from './services/variety-lifecycle.service';
import { CropSeasonService } from './services/crop-season.service';
import { CareTaskService } from './services/care-task.service';
import { PlantService } from './services/plant.service';
import { InspectionService } from './services/inspection.service';
import { FindingService } from './services/finding.service';
import {
  OrchardContextData,
  OrchardContextService,
  OrchardContextState,
} from './services/orchard-context.service';
import { OrchardMapWorkspaceComponent } from './workspace/orchard-map-workspace';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace/workspace-transition.gate';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class InventoryForbiddenStub {}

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
    expect(ORCHARD_ROUTES).toHaveLength(35);
  });

  it('uses the registry and auth guard for evidence links from both authorized roles', () => {
    const item = ROUTES_REGISTRY.cropSeasonPhiEvidence;
    const route = ORCHARD_ROUTES.find((candidate) => candidate.path === item.path);
    expect(route?.data?.['routeItem']).toBe(item);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(route?.canActivate).toEqual([authGuard]);
  });

  it('configures the protected inventory leaf from the registry without canDeactivate', () => {
    const route = ORCHARD_ROUTES.find((item) => item.path === 'orchard/inventory-items');
    expect(route).toBeDefined();
    expect(ROUTES_REGISTRY.orchardInventoryItems.path).toBe('orchard/inventory-items');
    expect(ROUTES_REGISTRY.orchardInventoryItems.router).toBe('/orchard/inventory-items');
    expect(ROUTES_REGISTRY.orchardInventoryItems.protected).toBe(true);
    expect(ROUTES_REGISTRY.orchardInventoryItems.displayInNav).toBe(false);
    expect(route?.title).toBe('Orchard Inventory');
    expect(route?.data?.['routeItem']).toBe(ROUTES_REGISTRY.orchardInventoryItems);
    expect(route?.data?.['roles']).toBe(ROUTES_REGISTRY.orchardInventoryItems.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads InventoryItemList', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/inventory-items',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Inventory route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(InventoryItemList);
  });

  it('configures the protected labor costs leaf from the registry without canDeactivate', () => {
    const route = ORCHARD_ROUTES.find((item) => item.path === 'orchard/labor-costs');
    expect(route).toBeDefined();
    expect(ROUTES_REGISTRY.orchardLaborCosts.path).toBe('orchard/labor-costs');
    expect(ROUTES_REGISTRY.orchardLaborCosts.router).toBe('/orchard/labor-costs');
    expect(ROUTES_REGISTRY.orchardLaborCosts.protected).toBe(true);
    expect(ROUTES_REGISTRY.orchardLaborCosts.displayInNav).toBe(false);
    expect(route?.title).toBe('Labor Costs');
    expect(route?.data?.['routeItem']).toBe(ROUTES_REGISTRY.orchardLaborCosts);
    expect(route?.data?.['roles']).toBe(ROUTES_REGISTRY.orchardLaborCosts.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads LaborCostList', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/labor-costs',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Labor costs route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(LaborCostList);
  });

  it('configures the protected operational expenses leaf from the registry without canDeactivate', () => {
    const route = ORCHARD_ROUTES.find((item) => item.path === 'orchard/operational-expenses');
    expect(route).toBeDefined();
    expect(ROUTES_REGISTRY.orchardOperationalExpenses.path).toBe('orchard/operational-expenses');
    expect(ROUTES_REGISTRY.orchardOperationalExpenses.router).toBe('/orchard/operational-expenses');
    expect(ROUTES_REGISTRY.orchardOperationalExpenses.protected).toBe(true);
    expect(ROUTES_REGISTRY.orchardOperationalExpenses.displayInNav).toBe(false);
    expect(route?.title).toBe('Operational Expenses');
    expect(route?.data?.['routeItem']).toBe(ROUTES_REGISTRY.orchardOperationalExpenses);
    expect(route?.data?.['roles']).toBe(ROUTES_REGISTRY.orchardOperationalExpenses.role);
    expect(route?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toBeUndefined();
  });

  it('lazy loads OperationalExpenseList', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/operational-expenses',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Operational expenses route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(OperationalExpenseList);
  });

  it.each([
    [
      'orchardCostSummary',
      'orchard/cost-summary',
      '/orchard/cost-summary',
      'Operational Cost Summary',
    ],
    [
      'orchardMaterialConsumption',
      'orchard/material-consumption',
      '/orchard/material-consumption',
      'Material Consumption',
    ],
    ['orchardHarvestGrades', 'orchard/harvest-grades', '/orchard/harvest-grades', 'Harvest Grades'],
    ['orchardHarvests', 'orchard/harvests', '/orchard/harvests', 'Harvests'],
    ['orchardSeasonResults', 'orchard/season-results', '/orchard/season-results', 'Season Results'],
  ] as const)(
    'configures the protected %s leaf from the registry for OrchardOwner only',
    (key, routePath, router, title) => {
      const item = ROUTES_REGISTRY[key];
      const route = ORCHARD_ROUTES.find((r) => r.path === routePath);
      expect(route).toBeDefined();
      expect(item.path).toBe(routePath);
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
      const loader = ORCHARD_ROUTES.find((r) => r.path === routePath)?.loadComponent;
      if (typeof loader !== 'function') {
        throw new Error(`${routePath} must define a lazy component loader.`);
      }
      return loader();
    };
    expect(await load('orchard/cost-summary')).toBe(CostSummary);
    expect(await load('orchard/material-consumption')).toBe(MaterialConsumption);
  });

  it('lazy loads HarvestGradeList', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/harvest-grades',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Harvest grades route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(HarvestGradeList);
  });

  it('lazy loads HarvestRecordList', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/harvests',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Harvests route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(HarvestRecordList);
  });

  it('lazy loads SeasonResults', async () => {
    const loadComponent = ORCHARD_ROUTES.find(
      (route) => route.path === 'orchard/season-results',
    )?.loadComponent;
    expect(loadComponent).toBeTypeOf('function');
    if (typeof loadComponent !== 'function') {
      throw new Error('Season results route must define a lazy component loader.');
    }
    expect(await loadComponent()).toBe(SeasonResults);
  });

  describe('variety lifecycles routes (UC-045 & UC-046)', () => {
    const lifecycleDetailId = '66666666-6666-4666-8666-666666666666';

    it('orders static create route strictly before dynamic :id route and wires guards from registry', () => {
      const listIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardVarietyLifecycles.path,
      );
      const createIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardVarietyLifecycleCreate.path,
      );
      const detailIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardVarietyLifecycleDetail.path,
      );

      expect(listIndex).toBeGreaterThan(-1);
      expect(createIndex).toBeGreaterThan(-1);
      expect(detailIndex).toBeGreaterThan(createIndex);

      const listRoute = ORCHARD_ROUTES[listIndex];
      const createRoute = ORCHARD_ROUTES[createIndex];
      const detailRoute = ORCHARD_ROUTES[detailIndex];

      expect(listRoute?.canActivate).toEqual([authGuard]);
      expect(listRoute?.canDeactivate).toBeUndefined();
      expect(listRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(createRoute?.canActivate).toEqual([authGuard]);
      expect(createRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(createRoute?.data?.['roles']).toEqual(['CooperativeRepresentative']);

      expect(detailRoute?.canActivate).toEqual([authGuard]);
      expect(detailRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(detailRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    });

    it('lazy loads VarietyLifecycleList, VarietyLifecycleCreate, and VarietyLifecycleDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching orchard route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const loader = ORCHARD_ROUTES.find((r) => r.path === routePath)?.loadComponent;
        if (typeof loader !== 'function') {
          throw new Error(`${routePath} must define a lazy component loader.`);
        }
        return loader();
      };

      expect(await load('orchard/variety-lifecycles')).toBe(VarietyLifecycleList);
      expect(await load('variety-lifecycles/create')).toBe(VarietyLifecycleCreate);
      expect(await load('orchard/variety-lifecycles/:id')).toBe(VarietyLifecycleDetail);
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
              ...ORCHARD_ROUTES,
              { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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

      it('activates VarietyLifecycleCreate for /variety-lifecycles/create and VarietyLifecycleDetail for /:id', async () => {
        currentRole.set('CooperativeRepresentative');
        const harness = await RouterTestingHarness.create();

        const createComp = await harness.navigateByUrl(
          '/variety-lifecycles/create',
          VarietyLifecycleCreate,
        );
        expect(createComp).toBeInstanceOf(VarietyLifecycleCreate);
        expect(TestBed.inject(Router).url).toBe('/variety-lifecycles/create');

        const detailComp = await harness.navigateByUrl(
          `/variety-lifecycles/${lifecycleDetailId}`,
          VarietyLifecycleDetail,
        );
        expect(detailComp).toBeInstanceOf(VarietyLifecycleDetail);
        expect(TestBed.inject(Router).url).toBe(`/variety-lifecycles/${lifecycleDetailId}`);
      });

      it('denies orchard owners access to cooperative protocol writes and exceptions', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/variety-lifecycles/create', InventoryForbiddenStub);
        expect(TestBed.inject(Router).url).toBe('/403');
        await harness.navigateByUrl('/variety-lifecycles/exceptions', InventoryForbiddenStub);
        expect(TestBed.inject(Router).url).toBe('/403');
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s to /403 before initializing variety lifecycle service',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl(
            '/orchard/variety-lifecycles',
            InventoryForbiddenStub,
          );

          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(VarietyLifecycleService).init).not.toHaveBeenCalled();
        },
      );

      it('blocks deactivation via dirtyNavigationGuard when create form has unsaved edits and permits navigation after cancel confirmation', async () => {
        currentRole.set('CooperativeRepresentative');
        const harness = await RouterTestingHarness.create();
        const createComp = await harness.navigateByUrl(
          '/variety-lifecycles/create',
          VarietyLifecycleCreate,
        );
        await harness.fixture.whenStable();

        createComp['form'].markAsDirty();
        expect(createComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/variety-lifecycles');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe('/variety-lifecycles/create');
      });
    });
  });

  describe('crop seasons routes (UC-047, UC-048, UC-087)', () => {
    const cropSeasonDetailId = '88888888-8888-4888-8888-888888888888';

    it('orders static create route strictly before dynamic :id route and wires guards from registry', () => {
      const listIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCropSeasons.path,
      );
      const createIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCropSeasonCreate.path,
      );
      const detailIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCropSeasonDetail.path,
      );

      expect(listIndex).toBeGreaterThan(-1);
      expect(createIndex).toBeGreaterThan(-1);
      expect(detailIndex).toBeGreaterThan(createIndex);

      const listRoute = ORCHARD_ROUTES[listIndex];
      const createRoute = ORCHARD_ROUTES[createIndex];
      const detailRoute = ORCHARD_ROUTES[detailIndex];

      expect(listRoute?.canActivate).toEqual([authGuard]);
      expect(listRoute?.canDeactivate).toBeUndefined();
      expect(listRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(createRoute?.canActivate).toEqual([authGuard]);
      expect(createRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(createRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(detailRoute?.canActivate).toEqual([authGuard]);
      expect(detailRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(detailRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    });

    it('lazy loads CropSeasonList, CropSeasonCreate, and CropSeasonDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching crop season route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const loader = ORCHARD_ROUTES.find((r) => r.path === routePath)?.loadComponent;
        if (typeof loader !== 'function') {
          throw new Error(`${routePath} must define a lazy component loader.`);
        }
        return loader();
      };

      expect(await load('orchard/crop-seasons')).toBe(CropSeasonList);
      expect(await load('orchard/crop-seasons/create')).toBe(CropSeasonCreate);
      expect(await load('orchard/crop-seasons/:id')).toBe(CropSeasonDetail);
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
              ...ORCHARD_ROUTES,
              { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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

      it('activates CropSeasonCreate for /orchard/crop-seasons/create and CropSeasonDetail for /:id', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();

        const createComp = await harness.navigateByUrl(
          '/orchard/crop-seasons/create',
          CropSeasonCreate,
        );
        expect(createComp).toBeInstanceOf(CropSeasonCreate);
        expect(TestBed.inject(Router).url).toBe('/orchard/crop-seasons/create');

        const detailComp = await harness.navigateByUrl(
          `/orchard/crop-seasons/${cropSeasonDetailId}`,
          CropSeasonDetail,
        );
        expect(detailComp).toBeInstanceOf(CropSeasonDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard/crop-seasons/${cropSeasonDetailId}`);
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s to /403 before initializing crop season service',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl('/orchard/crop-seasons', InventoryForbiddenStub);

          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(CropSeasonService).init).not.toHaveBeenCalled();
        },
      );

      it('blocks deactivation via dirtyNavigationGuard when create form has unsaved edits', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const createComp = await harness.navigateByUrl(
          '/orchard/crop-seasons/create',
          CropSeasonCreate,
        );
        await harness.fixture.whenStable();

        createComp['form'].markAsDirty();
        expect(createComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard/crop-seasons');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe('/orchard/crop-seasons/create');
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
          `/orchard/crop-seasons/${cropSeasonDetailId}`,
          CropSeasonDetail,
        );
        await harness.fixture.whenStable();

        detailComp['carePlanForm'].markAsDirty();
        expect(detailComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard/crop-seasons');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard/crop-seasons/${cropSeasonDetailId}`);
      });
    });
  });

  describe('care tasks routes (UC-051..UC-055)', () => {
    const careTaskDetailId = '77777777-7777-4777-8777-777777777777';

    it('orders static create route strictly before dynamic :id route and wires guards from registry', () => {
      const listIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCareTasks.path,
      );
      const createIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCareTaskCreate.path,
      );
      const detailIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardCareTaskDetail.path,
      );

      expect(listIndex).toBeGreaterThan(-1);
      expect(createIndex).toBeGreaterThan(-1);
      expect(detailIndex).toBeGreaterThan(createIndex);

      const listRoute = ORCHARD_ROUTES[listIndex];
      const createRoute = ORCHARD_ROUTES[createIndex];
      const detailRoute = ORCHARD_ROUTES[detailIndex];

      expect(listRoute?.canActivate).toEqual([authGuard]);
      expect(listRoute?.canDeactivate).toBeUndefined();
      expect(listRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(createRoute?.canActivate).toEqual([authGuard]);
      expect(createRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(createRoute?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(detailRoute?.canActivate).toEqual([authGuard]);
      expect(detailRoute?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(detailRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    });

    it('lazy loads CareTaskList, CareTaskCreate, and CareTaskDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching care task route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const route = ORCHARD_ROUTES.find((r) => r.path === routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('orchard/care-tasks')).toBe(CareTaskList);
      expect(await load('orchard/care-tasks/create')).toBe(CareTaskCreate);
      expect(await load('orchard/care-tasks/:id')).toBe(CareTaskDetail);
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
              ...ORCHARD_ROUTES,
              { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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

      it('navigates /orchard/care-tasks/create directly to CareTaskCreate rather than :id', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const cmp = await harness.navigateByUrl('/orchard/care-tasks/create', CareTaskCreate);
        expect(cmp).toBeInstanceOf(CareTaskCreate);
        expect(TestBed.inject(Router).url).toBe('/orchard/care-tasks/create');
      });

      it.each(['Admin', 'Customer', 'CooperativeRepresentative', null] as const)(
        'redirects role %s away from /orchard/care-tasks without loading service data',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const comp = await harness.navigateByUrl('/orchard/care-tasks');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(CareTaskService).init).not.toHaveBeenCalled();
        },
      );

      it('blocks deactivation via dirtyNavigationGuard when CareTaskCreate has unsaved edits', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const createComp = await harness.navigateByUrl(
          '/orchard/care-tasks/create',
          CareTaskCreate,
        );
        await harness.fixture.whenStable();

        createComp.onFieldEdited('notes');
        expect(createComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard/care-tasks');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe('/orchard/care-tasks/create');
      });

      it('blocks deactivation via dirtyNavigationGuard when CareTaskDetail inline notes form is dirty', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const detailComp = await harness.navigateByUrl(
          `/orchard/care-tasks/${careTaskDetailId}`,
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

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard/care-tasks');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard/care-tasks/${careTaskDetailId}`);
      });
    });
  });

  describe('plants routes (UC-037..UC-043)', () => {
    const plantDetailId = '77777777-7777-4777-8777-777777777777';
    const positionHistoryId = '88888888-8888-4888-8888-888888888888';

    it('orders register and positions/:positionId strictly before dynamic :id route and wires guards from registry', () => {
      const workspaceIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardPlants.path,
      );
      const registerIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardPlantRegister.path,
      );
      const positionIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardPlantPositionHistory.path,
      );
      const detailIndex = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardPlantDetail.path,
      );

      expect(workspaceIndex).toBeGreaterThan(-1);
      expect(registerIndex).toBeGreaterThan(-1);
      expect(positionIndex).toBeGreaterThan(-1);
      expect(detailIndex).toBeGreaterThan(registerIndex);
      expect(detailIndex).toBeGreaterThan(positionIndex);

      const workspaceRoute = ORCHARD_ROUTES[workspaceIndex];
      const registerRoute = ORCHARD_ROUTES[registerIndex];
      const positionRoute = ORCHARD_ROUTES[positionIndex];
      const detailRoute = ORCHARD_ROUTES[detailIndex];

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
        const route = ORCHARD_ROUTES.find((r) => r.path === routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('orchard/plants')).toBe(PlantWorkspace);
      expect(await load('orchard/plants/register')).toBe(OrchardMapWorkspaceComponent);
      expect(await load('orchard/plants/positions/:positionId')).toBe(OrchardMapWorkspaceComponent);
      expect(await load('orchard/plants/:id')).toBe(PlantDetail);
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
              ...ORCHARD_ROUTES,
              { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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

      it('activates PlantWorkspace, redirects legacy register & position history to /orchard/map?mode=positions, and loads PlantDetail without route shadowing', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();
        const deepLink = TestBed.inject(OrchardMapDeepLinkService);

        const wsComp = await harness.navigateByUrl('/orchard/plants', PlantWorkspace);
        expect(wsComp).toBeInstanceOf(PlantWorkspace);
        expect(TestBed.inject(Router).url).toBe('/orchard/plants');

        const detailComp = await harness.navigateByUrl(
          `/orchard/plants/${plantDetailId}`,
          PlantDetail,
        );
        expect(detailComp).toBeInstanceOf(PlantDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard/plants/${plantDetailId}`);

        const regComp = await harness.navigateByUrl(
          `/orchard/plants/register?zoneId=${plantDetailId}&rowId=${positionHistoryId}`,
          OrchardMapWorkspaceComponent,
        );
        expect(regComp).toBeInstanceOf(OrchardMapWorkspaceComponent);
        expect(TestBed.inject(Router).url).toBe('/orchard/map?mode=positions');
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'register',
          zoneId: plantDetailId,
          rowId: positionHistoryId,
        });

        const posComp = await harness.navigateByUrl(
          `/orchard/plants/positions/${positionHistoryId}`,
          OrchardMapWorkspaceComponent,
        );
        expect(posComp).toBeInstanceOf(OrchardMapWorkspaceComponent);
        expect(TestBed.inject(Router).url).toBe('/orchard/map?mode=positions');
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
        registerRouterState.url = '/orchard/plants/register';

        const regResult = await TestBed.runInInjectionContext(() =>
          plantRegisterRedirectGuard(registerRouteSnapshot, registerRouterState),
        );
        expect(regResult).toBeInstanceOf(RedirectCommand);
        if (regResult instanceof RedirectCommand) {
          expect(router.serializeUrl(regResult.redirectTo)).toBe('/orchard/map?mode=positions');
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
        positionRouterState.url = `/orchard/plants/positions/${positionHistoryId}`;

        const posResult = await TestBed.runInInjectionContext(() =>
          plantPositionRedirectGuard(positionRouteSnapshot, positionRouterState),
        );
        expect(posResult).toBeInstanceOf(RedirectCommand);
        if (posResult instanceof RedirectCommand) {
          expect(router.serializeUrl(posResult.redirectTo)).toBe('/orchard/map?mode=positions');
        }
        expect(deepLink.consumeIntent()).toMatchObject({
          subView: 'history',
          positionId: positionHistoryId,
        });
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s away from /orchard/plants and legacy plant routes to /403 without staging deep-link intent',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const deepLink = TestBed.inject(OrchardMapDeepLinkService);

          const comp = await harness.navigateByUrl('/orchard/plants', InventoryForbiddenStub);
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(comp).toBeInstanceOf(InventoryForbiddenStub);
          expect(TestBed.inject(PlantService).init).not.toHaveBeenCalled();

          const regForbidden = await harness.navigateByUrl(
            '/orchard/plants/register',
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
          `/orchard/plants/${plantDetailId}`,
          PlantDetail,
        );
        await harness.fixture.whenStable();

        detailComp.openEditPanel();
        detailComp.editForm.controls.notes.setValue('Unsaved draft');
        detailComp.editForm.markAsDirty();
        expect(detailComp.hasUnsavedChanges()).toBe(true);

        const navPromise = TestBed.inject(Router).navigateByUrl('/orchard/plants');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();

        const stayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(stayBtn).toBeTruthy();
        stayBtn?.click();

        await expect(navPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard/plants/${plantDetailId}`);
      });
    });
  });

  describe('inspections and findings routes (FE04-6 / UC-063..UC-066)', () => {
    const inspectionDetailId = '99999999-9999-4999-8999-999999999991';
    const findingDetailId = '99999999-9999-4999-8999-999999999992';

    it('orders create strictly before dynamic :id for both inspections and findings and wires guards from registry', () => {
      const inspListIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardInspections.path,
      );
      const inspCreateIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardInspectionCreate.path,
      );
      const inspDetailIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardInspectionDetail.path,
      );
      const findListIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardFindings.path,
      );
      const findCreateIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardFindingCreate.path,
      );
      const findDetailIdx = ORCHARD_ROUTES.findIndex(
        (r) => r.path === ROUTES_REGISTRY.orchardFindingDetail.path,
      );

      expect(inspListIdx).toBeGreaterThan(-1);
      expect(inspCreateIdx).toBeGreaterThan(-1);
      expect(inspDetailIdx).toBeGreaterThan(inspCreateIdx);
      expect(findListIdx).toBeGreaterThan(-1);
      expect(findCreateIdx).toBeGreaterThan(-1);
      expect(findDetailIdx).toBeGreaterThan(findCreateIdx);

      expect(ORCHARD_ROUTES[inspListIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[inspListIdx]?.canDeactivate).toBeUndefined();
      expect(ORCHARD_ROUTES[inspListIdx]?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(ORCHARD_ROUTES[inspCreateIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[inspCreateIdx]?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(ORCHARD_ROUTES[inspCreateIdx]?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(ORCHARD_ROUTES[inspDetailIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[inspDetailIdx]?.canDeactivate).toBeUndefined();
      expect(ORCHARD_ROUTES[inspDetailIdx]?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(ORCHARD_ROUTES[findListIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[findListIdx]?.canDeactivate).toBeUndefined();
      expect(ORCHARD_ROUTES[findListIdx]?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(ORCHARD_ROUTES[findCreateIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[findCreateIdx]?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(ORCHARD_ROUTES[findCreateIdx]?.data?.['roles']).toEqual(['OrchardOwner']);

      expect(ORCHARD_ROUTES[findDetailIdx]?.canActivate).toEqual([authGuard]);
      expect(ORCHARD_ROUTES[findDetailIdx]?.canDeactivate).toEqual([dirtyNavigationGuard]);
      expect(ORCHARD_ROUTES[findDetailIdx]?.data?.['roles']).toEqual(['OrchardOwner']);
    });

    it('lazy loads InspectionList, InspectionCreate, InspectionDetail, FindingList, FindingCreate, and FindingDetail', async () => {
      /**
       * Resolves the lazy-loaded component for a matching FE04-6 route path.
       *
       * @param routePath - Target route path in ORCHARD_ROUTES.
       * @returns {Promise<unknown>} Resolved standalone component class.
       */
      const load = async (routePath: string): Promise<unknown> => {
        const route = ORCHARD_ROUTES.find((r) => r.path === routePath);
        return route?.loadComponent ? await route.loadComponent() : undefined;
      };

      expect(await load('orchard/inspections')).toBe(InspectionList);
      expect(await load('orchard/inspections/create')).toBe(InspectionCreate);
      expect(await load('orchard/inspections/:id')).toBe(InspectionDetail);
      expect(await load('orchard/findings')).toBe(FindingList);
      expect(await load('orchard/findings/create')).toBe(FindingCreate);
      expect(await load('orchard/findings/:id')).toBe(FindingDetail);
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
              ...ORCHARD_ROUTES,
              { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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

      it('activates all 6 inspection and finding routes for OrchardOwner without route shadowing', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();

        expect(await harness.navigateByUrl('/orchard/inspections', InspectionList)).toBeInstanceOf(
          InspectionList,
        );
        expect(TestBed.inject(Router).url).toBe('/orchard/inspections');

        expect(
          await harness.navigateByUrl('/orchard/inspections/create', InspectionCreate),
        ).toBeInstanceOf(InspectionCreate);
        expect(TestBed.inject(Router).url).toBe('/orchard/inspections/create');

        expect(
          await harness.navigateByUrl(
            `/orchard/inspections/${inspectionDetailId}`,
            InspectionDetail,
          ),
        ).toBeInstanceOf(InspectionDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard/inspections/${inspectionDetailId}`);

        expect(await harness.navigateByUrl('/orchard/findings', FindingList)).toBeInstanceOf(
          FindingList,
        );
        expect(TestBed.inject(Router).url).toBe('/orchard/findings');

        expect(
          await harness.navigateByUrl('/orchard/findings/create', FindingCreate),
        ).toBeInstanceOf(FindingCreate);
        expect(TestBed.inject(Router).url).toBe('/orchard/findings/create');

        expect(
          await harness.navigateByUrl(`/orchard/findings/${findingDetailId}`, FindingDetail),
        ).toBeInstanceOf(FindingDetail);
        expect(TestBed.inject(Router).url).toBe(`/orchard/findings/${findingDetailId}`);
      });

      it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
        'redirects authenticated %s from /orchard/inspections and /orchard/findings to /403',
        async (role) => {
          currentRole.set(role);
          const harness = await RouterTestingHarness.create();
          const inspComp = await harness.navigateByUrl(
            '/orchard/inspections',
            InventoryForbiddenStub,
          );
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(inspComp).toBeInstanceOf(InventoryForbiddenStub);

          const findComp = await harness.navigateByUrl('/orchard/findings', InventoryForbiddenStub);
          expect(TestBed.inject(Router).url).toBe('/403');
          expect(findComp).toBeInstanceOf(InventoryForbiddenStub);
        },
      );

      it('blocks deactivation via dirtyNavigationGuard on InspectionCreate, FindingCreate, and FindingDetail when dirty', async () => {
        currentRole.set('OrchardOwner');
        const harness = await RouterTestingHarness.create();

        const inspCreate = await harness.navigateByUrl(
          '/orchard/inspections/create',
          InspectionCreate,
        );
        await harness.fixture.whenStable();
        inspCreate.dirty.set(true);
        expect(inspCreate.hasUnsavedChanges()).toBe(true);
        const inspNavPromise = TestBed.inject(Router).navigateByUrl('/orchard/inspections');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();
        const inspStayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(inspStayBtn).toBeTruthy();
        inspStayBtn?.click();
        await expect(inspNavPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe('/orchard/inspections/create');

        inspCreate.dirty.set(false);
        const findCreate = await harness.navigateByUrl('/orchard/findings/create', FindingCreate);
        await harness.fixture.whenStable();
        findCreate.dirty.set(true);
        expect(findCreate.hasUnsavedChanges()).toBe(true);
        const findCreateNavPromise = TestBed.inject(Router).navigateByUrl('/orchard/findings');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();
        const findCreateStayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(findCreateStayBtn).toBeTruthy();
        findCreateStayBtn?.click();
        await expect(findCreateNavPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe('/orchard/findings/create');

        findCreate.dirty.set(false);
        const findDetail = await harness.navigateByUrl(
          `/orchard/findings/${findingDetailId}`,
          FindingDetail,
        );
        for (let i = 0; i < 6; i++) {
          await Promise.resolve();
        }
        await harness.fixture.whenStable();
        findDetail.observationForm.markAsDirty();
        expect(findDetail.hasUnsavedChanges()).toBe(true);
        const findDetailNavPromise = TestBed.inject(Router).navigateByUrl('/orchard/findings');
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness.detectChanges();
        const findDetailStayBtn = Array.from<HTMLButtonElement>(
          harness.fixture.nativeElement.querySelectorAll('button'),
        ).find((b) => b.textContent?.includes('Stay on page'));
        expect(findDetailStayBtn).toBeTruthy();
        findDetailStayBtn?.click();
        await expect(findDetailNavPromise).resolves.toBe(false);
        expect(TestBed.inject(Router).url).toBe(`/orchard/findings/${findingDetailId}`);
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
            ...ORCHARD_ROUTES,
            { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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
      const component = await harness.navigateByUrl('/orchard/inventory-items', InventoryItemList);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(InventoryItemList);
      expect(TestBed.inject(Router).url).toBe('/orchard/inventory-items');
      expect(TestBed.inject(InventoryItemService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing inventory',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/orchard/inventory-items',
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
            ...ORCHARD_ROUTES,
            { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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
      const component = await harness.navigateByUrl('/orchard/labor-costs', LaborCostList);
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(LaborCostList);
      expect(TestBed.inject(Router).url).toBe('/orchard/labor-costs');
      expect(TestBed.inject(LaborCostService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing labor costs',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/orchard/labor-costs',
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
            ...ORCHARD_ROUTES,
            { path: ROUTES_REGISTRY.forbidden.path, component: InventoryForbiddenStub },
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
        '/orchard/operational-expenses',
        OperationalExpenseList,
      );
      await harness.fixture.whenStable();

      expect(component).toBeInstanceOf(OperationalExpenseList);
      expect(TestBed.inject(Router).url).toBe('/orchard/operational-expenses');
      expect(TestBed.inject(OperationalExpenseService).init).toHaveBeenCalledTimes(1);
    });

    it.each(['CooperativeRepresentative', 'Worker', 'Admin', 'UnknownRole'])(
      'redirects authenticated %s to forbidden before initializing operational expenses',
      async (role) => {
        currentRole.set(role);
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl(
          '/orchard/operational-expenses',
          InventoryForbiddenStub,
        );

        expect(TestBed.inject(Router).url).toBe('/403');
        expect(component).toBeInstanceOf(InventoryForbiddenStub);
        expect(TestBed.inject(OperationalExpenseService).init).not.toHaveBeenCalled();
      },
    );
  });

  it('should configure canonical orchard/map workspace route with authGuard, workspaceQueryTransitionGuard, workspaceCanDeactivateGuard, WorkspaceTransitionGate provider, and OrchardOwner role', async () => {
    const mapRoute = ORCHARD_ROUTES.find((r) => r.path === 'orchard/map');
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

  it('should configure full-path compatibility redirect from orchard/boundary to orchard/map?mode=boundary', () => {
    const redirect = ORCHARD_ROUTES.find((r) => r.path === 'orchard/boundary');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBe(`${ROUTES_REGISTRY.orchardMap.router}?mode=boundary`);
    expect(redirect?.pathMatch).toBe('full');
  });

  it('should configure full-path compatibility redirect from orchard/zones to orchard/map?mode=zones', () => {
    const redirect = ORCHARD_ROUTES.find((r) => r.path === 'orchard/zones');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBe(`${ROUTES_REGISTRY.orchardMap.router}?mode=zones`);
    expect(redirect?.pathMatch).toBe('full');
  });

  it('should configure full-path compatibility redirect from orchard/rows to orchard/map?mode=rows', () => {
    const redirect = ORCHARD_ROUTES.find((r) => r.path === 'orchard/rows');
    expect(redirect).toBeTruthy();
    expect(redirect?.redirectTo).toBe(`${ROUTES_REGISTRY.orchardMap.router}?mode=rows`);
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
            [...ORCHARD_ROUTES, { path: '403', component: class Dummy403Component {} }],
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
      httpTesting.verify();
      document
        .querySelectorAll('.p-dialog, .p-confirmdialog, .p-overlay')
        .forEach((el) => el.remove());
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('should navigate via real Router from legacy /orchard/boundary and redirect to /orchard/map?mode=boundary (Mutant 3 behavioral protection)', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/boundary', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should navigate via real Router from legacy /orchard/zones and redirect to /orchard/map?mode=zones', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/zones', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
    });

    it('should navigate via real Router from legacy /orchard/rows and redirect to /orchard/map?mode=rows', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/rows', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
    });

    it('should normalize /orchard/map without mode to canonical /orchard/map?mode=boundary via RedirectCommand', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/orchard/map', OrchardMapWorkspaceComponent);
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should normalize non-canonical URL with extra query keys and hash on mounted dirty component without discarding drafts or changing mode', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=rows',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');

      // Create dirty draft in row coordinator on mounted component
      const contextPromise = comp.rowCoordinator.setContext(orchardA, `zone-1-${orchardA}`);
      await flushHarness(harness);
      expect(await contextPromise).toBe(true);
      expect(comp.rowCoordinator.startCreate()).toBe(true);
      comp.rowCoordinator.setFormRowName('Unsubmitted row name');
      expect(comp.hasUnsavedChanges()).toBe(true);

      // Trigger same-mode navigation with extra query keys, duplicate mode, and hash
      await router.navigateByUrl('/orchard/map?mode=rows&zoneId=123&mode=rows#rowDraft=1');
      await flushHarness(harness);

      // URL normalized to canonical /orchard/map?mode=rows, draft preserved without opening discard dialog
      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
      expect(comp.isDiscardDialogOpen()).toBe(false);
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.rowCoordinator.formRowName()).toBe('Unsubmitted row name');
    });

    it('should navigate between tabs on reused route, update activeTab on NavigationEnd, and reset local map modes', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');

      // Set a local map mode on boundary
      comp.localBoundaryMapMode.set('draw-exterior');
      expect(comp.localBoundaryMapMode()).toBe('draw-exterior');

      // Navigate to zones mode
      const navSuccess = await router.navigate(['/orchard/map'], {
        queryParams: { mode: 'zones' },
      });
      await flushHarness(harness);

      expect(navSuccess).toBe(true);
      expect(router.url).toBe('/orchard/map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.localBoundaryMapMode()).toBeNull();
      expect(comp.localZoneMapMode()).toBeNull();
      expect(comp.localRowMapMode()).toBeNull();
    });

    it('should automatically handle context change A -> B -> A on mounted workspace component via reactive signals', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness, orchardA);

      expect(router.url).toBe('/orchard/map?mode=boundary');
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
        '/orchard/map?mode=boundary',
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

      const navPromise = router.navigate(['/orchard/map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      comp.onCancelDiscard();
      const navSuccess = await navPromise;
      harness.detectChanges();

      expect(navSuccess).toBe(false);
      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
      expect(comp.hasUnsavedChanges()).toBe(true);
      expect(comp.isDiscardDialogOpen()).toBe(false);
    });

    it('should intercept intra-workspace navigation with unsaved changes, open discard dialog, and proceed when confirmed', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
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

      const navPromise = router.navigate(['/orchard/map'], {
        queryParams: { mode: 'zones' },
      });
      await new Promise((r) => setTimeout(r, 10));
      harness.detectChanges();

      expect(comp.isDiscardDialogOpen()).toBe(true);

      await comp.onConfirmDiscard();
      const navSuccess = await navPromise;
      await flushHarness(harness);

      expect(navSuccess).toBe(true);
      expect(router.url).toBe('/orchard/map?mode=zones');
      expect(comp.activeTab()).toBe('zones');
      expect(comp.hasUnsavedChanges()).toBe(false);
      expect(comp.isDiscardDialogOpen()).toBe(false);
    });

    it('should handle Location back/forward navigation under canceledNavigationResolution computed', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      await router.navigate(['/orchard/map'], { queryParams: { mode: 'zones' } });
      await flushHarness(harness);

      await router.navigate(['/orchard/map'], { queryParams: { mode: 'rows' } });
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=rows');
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

      expect(location.path()).toBe('/orchard/map?mode=rows');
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

      expect(router.url).toBe('/orchard/map?mode=zones');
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

      expect(location.path()).toBe('/orchard/map?mode=zones');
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

      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
      expect(comp.hasUnsavedChanges()).toBe(false);

      // 6. Traverse history back from C -> B -> A preserving history entries
      const navEnd5 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      location.back();
      await navEnd5;
      await flushHarness(harness);
      expect(router.url).toBe('/orchard/map?mode=zones');
      expect(comp.activeTab()).toBe('zones');

      const navEnd6 = firstValueFrom(router.events.pipe(filter((e) => e instanceof NavigationEnd)));
      location.back();
      await navEnd6;
      await flushHarness(harness);
      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should reject navigation when OrchardOwner role is revoked', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      mockCurrentRole.set('Worker');

      const navSuccess = await router.navigate(['/orchard/map'], {
        queryParams: { mode: 'zones' },
      });
      harness.detectChanges();

      expect(navSuccess).toBe(false);
      expect(router.url).toBe('/orchard/map?mode=boundary');
      expect(comp.activeTab()).toBe('boundary');
    });

    it('should normalize hash-only navigation and preserve canonical mode', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=rows',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');

      await router.navigateByUrl('/orchard/map?mode=rows#rowId=private-fixture');
      await flushHarness(harness);

      expect(router.url).toBe('/orchard/map?mode=rows');
      expect(comp.activeTab()).toBe('rows');
    });

    it('should isolate pending PUT mutations for A when context changes A -> B -> A so late completion does not corrupt B', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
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
        '/orchard/map?mode=boundary',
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
      const navPromise = router.navigate(['/orchard/map'], {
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
      expect(router.url).toBe('/orchard/map?mode=boundary');
    });

    it('NavigationCancel from a rejected router navigation must not clear local async transition token', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/orchard/map?mode=boundary',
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
      const navPromise = router.navigate(['/orchard/map'], {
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
        '/orchard/map?mode=boundary',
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

      // 2. Attach a deferred later guard on the existing /orchard/map route
      const mapRoute = router.config.find((r) => r.path === 'orchard/map');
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
        const navPromise = router.navigate(['/orchard/map'], {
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
        expect(router.url).toBe('/orchard/map?mode=boundary');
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
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);
      expect(comp.hasUnsavedChanges()).toBe(false);

      // 1. Attach a deferred later guard on the existing /orchard/map route
      const mapRoute = router.config.find((r) => r.path === 'orchard/map');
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
        const navPromise = router.navigate(['/orchard/map'], {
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
        expect(router.url).toBe('/orchard/map?mode=boundary');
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
        '/orchard/map?mode=boundary',
        OrchardMapWorkspaceComponent,
      );
      await flushHarness(harness);

      // Attach deferred guard
      const mapRoute = router.config.find((r) => r.path === 'orchard/map');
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
        const navPromise = router.navigate(['/orchard/map'], {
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
        expect(router.url).toBe('/orchard/map?mode=boundary');

        // Verify that subsequent successor navigation works cleanly
        const successorNav = await router.navigate(['/orchard/map'], {
          queryParams: { mode: 'zones' },
        });
        await drainMicrotasks();
        harness.detectChanges();

        expect(successorNav).toBe(true);
        expect(comp.activeTab()).toBe('zones');
        expect(router.url).toBe('/orchard/map?mode=zones');
      } finally {
        mapRoute.canActivate = originalCanActivate;
      }
    });
  });
});
