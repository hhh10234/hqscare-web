import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { ZoneDto } from '@api/models/zone-dto';
import { AuthService } from '@core/auth/auth.service';
import { authGuard } from '@core/routing/auth.guard';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { OrchardBoundaryComponent } from './boundary/orchard-boundary';
import { InventoryItemList } from './inventory-list/inventory-item-list';
import { LaborCostList } from './labor-cost-list/labor-cost-list';
import { OperationalExpenseList } from './operational-expense-list/operational-expense-list';
import { CostSummary } from './cost-summary/cost-summary';
import { MaterialConsumption } from './material-consumption/material-consumption';
import { HarvestGradeList } from './harvest-grade-list/harvest-grade-list';
import { PolygonCoordinates } from './models/orchard-geo.model';
import { ORCHARD_ROUTES } from './orchard.routes';
import { InventoryItemService } from './services/inventory-item.service';
import { LaborCostService } from './services/labor-cost.service';
import { OperationalExpenseService } from './services/operational-expense.service';
import { OrchardRowsComponent } from './rows/orchard-rows';
import { OrchardBoundaryService } from './services/orchard-boundary.service';
import {
  OrchardContextData,
  OrchardContextService,
  OrchardContextState,
} from './services/orchard-context.service';
import { OrchardRowService } from './services/orchard-row.service';
import { OrchardZoneService } from './services/orchard-zone.service';
import { OrchardZonesComponent } from './zones/orchard-zones';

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

  it('should define exactly 9 routes for boundary, zones, rows, inventory, labor costs, operational expenses, cost summary, material consumption and harvest grades', () => {
    expect(ORCHARD_ROUTES).toHaveLength(9);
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

  it('should configure orchard/boundary with authGuard, dirtyNavigationGuard and OrchardOwner role', async () => {
    const boundaryRoute = ORCHARD_ROUTES.find((r) => r.path === 'orchard/boundary');
    expect(boundaryRoute).toBeTruthy();
    expect(boundaryRoute?.canActivate).toContain(authGuard);
    expect(boundaryRoute?.canDeactivate).toContain(dirtyNavigationGuard);
    expect(boundaryRoute?.data?.['roles']).toEqual(['OrchardOwner']);

    const loadBoundary = boundaryRoute?.loadComponent;
    if (typeof loadBoundary === 'function') {
      const comp = await loadBoundary();
      expect(comp).toBeTruthy();
    }
  }, 15000);

  it('should configure orchard/zones with authGuard, dirtyNavigationGuard and OrchardOwner role', async () => {
    const zonesRoute = ORCHARD_ROUTES.find((r) => r.path === 'orchard/zones');
    expect(zonesRoute).toBeTruthy();
    expect(zonesRoute?.canActivate).toContain(authGuard);
    expect(zonesRoute?.canDeactivate).toContain(dirtyNavigationGuard);
    expect(zonesRoute?.data?.['roles']).toEqual(['OrchardOwner']);

    const loadZones = zonesRoute?.loadComponent;
    if (typeof loadZones === 'function') {
      const comp = await loadZones();
      expect(comp).toBeTruthy();
    }
  }, 15000);

  it('should configure orchard/rows with authGuard, dirtyNavigationGuard and OrchardOwner role', async () => {
    const rowsRoute = ORCHARD_ROUTES.find((r) => r.path === 'orchard/rows');
    expect(rowsRoute).toBeTruthy();
    expect(rowsRoute?.canActivate).toContain(authGuard);
    expect(rowsRoute?.canDeactivate).toContain(dirtyNavigationGuard);
    expect(rowsRoute?.data?.['roles']).toEqual(['OrchardOwner']);

    const loadRows = rowsRoute?.loadComponent;
    if (typeof loadRows === 'function') {
      const comp = await loadRows();
      expect(comp).toBeTruthy();
    }
  }, 15000);

  describe('Real Router Integration with context change and dirtyNavigationGuard', () => {
    const orchardA = '11111111-1111-1111-1111-111111111111';
    const orchardB = '22222222-2222-2222-2222-222222222222';
    const urlBoundary = '/orchard/boundary';
    const urlZones = '/orchard/zones';

    const mockCoords: PolygonCoordinates = [
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.68, 10.77],
      ],
    ];

    let boundaryService: OrchardBoundaryService;
    let router: Router;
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

    const flushHarness = async (harness: RouterTestingHarness): Promise<void> => {
      harness.detectChanges();
      await harness.fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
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
          orchardCode: 'ORCH-A',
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
          provideRouter(ORCHARD_ROUTES),
          provideTranslateService(),
          Api,
          OrchardBoundaryService,
          OrchardZoneService,
          OrchardRowService,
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

      boundaryService = TestBed.inject(OrchardBoundaryService);
      router = TestBed.inject(Router);

      vi.spyOn(boundaryService, 'loadBoundary').mockImplementation(async (id: string) => {
        return {
          coordinates: [],
          isConfigured: false,
          rowVersion: `VER_${id}`,
        };
      });
    });

    afterEach(() => {
      document
        .querySelectorAll('.p-dialog, .p-confirmdialog, .p-overlay')
        .forEach((el) => el.remove());
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('should navigate through real Router from boundary to zones and automatically update component on context change A -> B -> A via reactive signals', async () => {
      const harness = await RouterTestingHarness.create();

      // Navigate to Orchard Boundary
      const compA = await harness.navigateByUrl(urlBoundary, OrchardBoundaryComponent);
      await flushHarness(harness);

      expect(router.url).toBe(urlBoundary);
      expect(compA.orchardId()).toBe(orchardA);
      expect(compA.rowVersion()).toBe(`VER_${orchardA}`);

      // Context change to Orchard B (A -> B context change) - NO manual initializeContextAndBoundary() call!
      mockContextService.data.set({
        orchardId: orchardB,
        orchardCode: 'ORCH-B',
        orchardName: 'Orchard B',
        hasBoundary: false,
      });
      mockContextService.orchardId.set(orchardB);
      await flushHarness(harness);

      expect(compA.orchardId()).toBe(orchardB);
      expect(compA.rowVersion()).toBe(`VER_${orchardB}`);

      // Context change back to Orchard A (B -> A context change) - NO manual initializeContextAndBoundary() call!
      mockContextService.data.set({
        orchardId: orchardA,
        orchardCode: 'ORCH-A',
        orchardName: 'Orchard A',
        hasBoundary: true,
      });
      mockContextService.orchardId.set(orchardA);
      await flushHarness(harness);

      expect(compA.orchardId()).toBe(orchardA);
      expect(compA.rowVersion()).toBe(`VER_${orchardA}`);

      // Navigate to Zones
      await harness.navigateByUrl(urlZones);
      expect(router.url).toBe(urlZones);
    });

    it('should automatically trigger reactive bootstrap on mounted component across auth settlement, role leaving/returning, and session epoch transition', async () => {
      // 1. Initial navigation when authenticated OrchardOwner (Epoch 1)
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(urlBoundary, OrchardBoundaryComponent);
      await flushHarness(harness);

      expect(comp.orchardId()).toBe(orchardA);
      const initialEnsureCalls = mockContextService.ensureInitialized.mock.calls.length;
      expect(initialEnsureCalls).toBeGreaterThanOrEqual(1);

      // 2. Session epoch transition from 1 to 2 -> mounted component automatically re-bootstraps
      mockSessionEpoch.set(2);
      await flushHarness(harness);

      expect(mockContextService.ensureInitialized.mock.calls.length).toBeGreaterThan(
        initialEnsureCalls,
      );

      // 3. User role leaves OrchardOwner to Worker -> mounted component immediately invalidates
      mockCurrentRole.set('Worker');
      await flushHarness(harness);

      expect(comp.orchardId()).toBe('');
      expect(comp.isConfigured()).toBe(false);

      // 4. User role returns to OrchardOwner -> mounted component automatically re-bootstraps
      const callsBeforeRoleReturn = mockContextService.ensureInitialized.mock.calls.length;
      mockCurrentRole.set('OrchardOwner');
      await flushHarness(harness);

      expect(mockContextService.ensureInitialized.mock.calls.length).toBeGreaterThan(
        callsBeforeRoleReturn,
      );
      expect(comp.orchardId()).toBe(orchardA);
    });

    it('should block navigation via dirtyNavigationGuard when user cancels discard confirmation', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(urlBoundary, OrchardBoundaryComponent);
      await flushHarness(harness);
      expect(router.url).toBe(urlBoundary);

      // Make component dirty
      comp.onCoordinatesChange(mockCoords);
      expect(comp.isDirty()).toBe(true);

      // User rejects discarding changes
      const confirmSpy = vi.spyOn(comp, 'confirmDiscardChanges').mockResolvedValue(false);

      // Attempt navigation to Zones
      const navSuccess = await router.navigateByUrl(urlZones);

      expect(navSuccess).toBe(false);
      expect(confirmSpy).toHaveBeenCalled();
      expect(router.url).toBe(urlBoundary);
      expect(comp.orchardId()).toBe(orchardA);
    });

    it('should allow navigation via dirtyNavigationGuard when user confirms discard', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(urlBoundary, OrchardBoundaryComponent);
      await flushHarness(harness);
      expect(router.url).toBe(urlBoundary);

      // Make component dirty
      comp.onCoordinatesChange(mockCoords);
      expect(comp.isDirty()).toBe(true);

      // User confirms discarding changes
      const confirmSpy = vi.spyOn(comp, 'confirmDiscardChanges').mockResolvedValue(true);

      // Attempt navigation to Zones
      const navSuccess = await router.navigateByUrl(urlZones);

      expect(navSuccess).toBe(true);
      expect(confirmSpy).toHaveBeenCalled();
      expect(router.url).toBe(urlZones);
    });

    describe('Zone Component Real Router Integration with context change and pending mutation A -> B -> A', () => {
      const mockZoneA: ZoneDto = {
        id: 'zone-a-1',
        orchardId: orchardA,
        zoneCode: 'ZONE-A1',
        zoneName: 'Zone A 1',
        rowVersion: 'VER_A1',
        zonePolygon: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
      };

      const mockPaginatedZonesA = {
        items: [mockZoneA],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      const mockZoneB: ZoneDto = {
        id: 'zone-b-1',
        orchardId: orchardB,
        zoneCode: 'ZONE-B1',
        zoneName: 'Zone B 1',
        rowVersion: 'VER_B1',
        zonePolygon: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
      };

      const mockPaginatedZonesB = {
        items: [mockZoneB],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      };

      let zoneService: OrchardZoneService;
      let httpMock: HttpTestingController;

      beforeEach(() => {
        zoneService = TestBed.inject(OrchardZoneService);
        httpMock = TestBed.inject(HttpTestingController);
      });

      afterEach(() => {
        try {
          httpMock.verify();
        } finally {
          TestBed.resetTestingModule();
        }
      });

      it('should unblock and force-close dialog on context change even while save is locked, wipe rows/metadata before GET B, and handle GET B 404 without row leakage', async () => {
        const harness = await RouterTestingHarness.create();

        // 1. Navigate to Zones in Orchard A
        const compA = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        expect(router.url).toBe(urlZones);
        expect(compA.orchardId()).toBe(orchardA);
        expect(compA.zones()).toHaveLength(1);
        expect(compA.zones()[0].zoneCode).toBe('ZONE-A1');
        expect(compA.totalCount()).toBe(1);

        // 2. Open create dialog and trigger in-flight save mutation
        compA.openCreateDialog();
        compA.dialogZoneCode.set('ZONE-A-NEW');
        compA.dialogZoneName.set('Zone A New');
        compA.dialogCoordinates.set(mockCoords);
        compA.dialogIsGeometryValid.set(true);

        expect(compA.isDialogOpen()).toBe(true);
        expect(compA.isDialogFormValid()).toBe(true);

        const savePromise = compA.saveZoneFromDialog();

        // Save is now in-flight: SAVING_LOCKED
        expect(zoneService.saveState()).toBe('SAVING_LOCKED');
        expect(compA.isSaveLocked()).toBe(true);
        expect(compA.isDialogOpen()).toBe(true);

        const postReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'POST',
        );

        // 3. User attempts to close dialog via user action (closeDialog) -> MUST be blocked by save-lock
        compA.closeDialog();
        expect(compA.isDialogOpen()).toBe(true);

        // 4. Owner context updates to Orchard B
        mockContextService.data.set({
          orchardId: orchardB,
          orchardCode: 'ORCH-B',
          orchardName: 'Orchard B',
          hasBoundary: false,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await Promise.resolve();

        // Immediately upon context change:
        // - Dialog must be masked and closed unconditionally (bypassing save-lock)
        // - Draft signals must be reset
        // - Orchard A rows and totalCount must be cleared before GET B completes
        expect(compA.isDialogOpen()).toBe(false);
        expect(compA.dialogZoneCode()).toBe('');
        expect(compA.zones()).toEqual([]);
        expect(compA.totalCount()).toBe(0);

        // 5. GET B request is emitted
        const getReqB = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardB}/zones`) && r.method === 'GET',
        );

        // 6. GET B fails (404 Not Found)
        getReqB.flush({ message: 'Orchard B not found' }, { status: 404, statusText: 'Not Found' });
        await flushHarness(harness);

        expect(compA.orchardId()).toBe(orchardB);
        expect(compA.isDialogOpen()).toBe(false);
        expect(compA.zones()).toEqual([]);
        expect(compA.totalCount()).toBe(0);

        // 7. Late mutation response from Orchard A arrives (flushed with 200)
        postReqA.flush({
          id: 'created-zone-id',
          orchardId: orchardA,
          zoneCode: 'ZONE-A-NEW',
          zoneName: 'Zone A New',
          rowVersion: 'VER_NEW',
        });
        await savePromise;
        await flushHarness(harness);

        // Assert: late mutation from A does NOT reopen dialog, does NOT set selectedZone, does NOT repopulate B
        expect(compA.isDialogOpen()).toBe(false);
        expect(zoneService.selectedZone()).toBeNull();
        expect(compA.zones()).toEqual([]);
        expect(compA.totalCount()).toBe(0);
      });

      it('should not close or corrupt a newly opened dialog in Orchard B when a late mutation from Orchard A arrives', async () => {
        const harness = await RouterTestingHarness.create();

        // 1. Navigate to Zones in Orchard A
        const compA = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        // 2. Open create dialog and start save
        compA.openCreateDialog();
        compA.dialogZoneCode.set('ZONE-A-MUTATING');
        compA.dialogZoneName.set('Zone A Mutating');
        compA.dialogCoordinates.set(mockCoords);
        compA.dialogIsGeometryValid.set(true);

        const savePromise = compA.saveZoneFromDialog();
        const postReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'POST',
        );

        // 3. Owner context changes to Orchard B
        mockContextService.data.set({
          orchardId: orchardB,
          orchardCode: 'ORCH-B',
          orchardName: 'Orchard B',
          hasBoundary: false,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await Promise.resolve();

        // Confirm dialog is closed and rows cleared before GET B
        expect(compA.isDialogOpen()).toBe(false);
        expect(compA.zones()).toEqual([]);

        const getReqB = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardB}/zones`) && r.method === 'GET',
        );
        getReqB.flush(mockPaginatedZonesB);
        await flushHarness(harness);

        expect(compA.zones()).toHaveLength(1);
        expect(compA.zones()[0].zoneCode).toBe('ZONE-B1');

        // 4. In Orchard B, user opens a NEW create dialog
        compA.openCreateDialog();
        compA.dialogZoneCode.set('ZONE-B-DRAFT');
        compA.dialogZoneName.set('Zone B Draft');
        expect(compA.isDialogOpen()).toBe(true);

        // 5. Late POST response for Orchard A fails with 400 Bad Request
        postReqA.flush(
          { title: 'Validation Error', errorCode: 'MemberOrchard.ZoneOutsideBoundary' },
          { status: 400, statusText: 'Bad Request' },
        );
        await savePromise;
        await flushHarness(harness);

        // Assert: Orchard B dialog must still be open, with its draft intact!
        expect(compA.isDialogOpen()).toBe(true);
        expect(compA.dialogZoneCode()).toBe('ZONE-B-DRAFT');
        expect(compA.dialogZoneName()).toBe('Zone B Draft');
        expect(compA.zones()).toHaveLength(1);
        expect(compA.zones()[0].zoneCode).toBe('ZONE-B1');
      });

      it('should handle pending PUT edit-lock across A -> B -> A cycle without stale refresh or reopen', async () => {
        const harness = await RouterTestingHarness.create();

        // 1. Navigate to Zones in Orchard A
        const compA = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        // 2. Open edit dialog for mockZoneA and trigger save
        const editPromise = compA.openEditDialog(mockZoneA);
        await flushHarness(harness);

        const detailReqA = httpMock.expectOne(
          (r) =>
            r.url.endsWith(`/api/orchards/${orchardA}/zones/${mockZoneA.id}`) && r.method === 'GET',
        );
        detailReqA.flush(mockZoneA);
        await editPromise;
        await flushHarness(harness);

        compA.dialogZoneName.set('Updated Name A');
        compA.dialogCoordinates.set(mockCoords);
        compA.dialogIsGeometryValid.set(true);

        expect(compA.isDialogOpen()).toBe(true);
        expect(compA.dialogMode()).toBe('edit');

        const updatePromise = compA.saveZoneFromDialog();

        expect(compA.isSaveLocked()).toBe(true);
        const putReqA = httpMock.expectOne(
          (r) =>
            r.url.endsWith(`/api/orchards/${orchardA}/zones/${mockZoneA.id}`) && r.method === 'PUT',
        );

        // 3. Context changes to Orchard B
        mockContextService.data.set({
          orchardId: orchardB,
          orchardCode: 'ORCH-B',
          orchardName: 'Orchard B',
          hasBoundary: false,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await Promise.resolve();

        expect(compA.isDialogOpen()).toBe(false);
        expect(compA.zones()).toEqual([]);
        expect(compA.totalCount()).toBe(0);

        const getReqB = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardB}/zones`) && r.method === 'GET',
        );
        getReqB.flush(mockPaginatedZonesB);
        await flushHarness(harness);

        expect(compA.zones()).toHaveLength(1);
        expect(compA.zones()[0].zoneCode).toBe('ZONE-B1');

        // 4. Navigate back to A (A -> B -> A context cycle)
        mockContextService.data.set({
          orchardId: orchardA,
          orchardCode: 'ORCH-A',
          orchardName: 'Orchard A',
          hasBoundary: true,
        });
        mockContextService.orchardId.set(orchardA);
        harness.detectChanges();
        await Promise.resolve();

        expect(compA.zones()).toEqual([]);
        expect(compA.totalCount()).toBe(0);

        const getReqA2 = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA2.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        expect(compA.orchardId()).toBe(orchardA);
        expect(compA.zones()).toHaveLength(1);
        expect(compA.zones()[0].zoneCode).toBe('ZONE-A1');

        // 5. Late PUT response arrives
        putReqA.flush({
          id: mockZoneA.id,
          orchardId: orchardA,
          zoneCode: mockZoneA.zoneCode,
          zoneName: 'Updated Name A',
          rowVersion: 'VER_A2',
        });
        await updatePromise;
        await flushHarness(harness);

        expect(compA.isDialogOpen()).toBe(false);
      });

      it('should block navigation from Zone to Boundary when dialog is open and user cancels discard', async () => {
        const harness = await RouterTestingHarness.create();
        const comp = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        comp.openCreateDialog();
        expect(comp.hasUnsavedChanges()).toBe(true);

        const confirmSpy = vi.spyOn(comp, 'confirmDiscardChanges').mockResolvedValue(false);
        const navSuccess = await router.navigateByUrl(urlBoundary);

        expect(navSuccess).toBe(false);
        expect(confirmSpy).toHaveBeenCalled();
        expect(router.url).toBe(urlZones);
        expect(comp.orchardId()).toBe(orchardA);
        expect(comp.isDialogOpen()).toBe(true);
      });

      it('should allow navigation from Zone to Boundary when dialog is open and user confirms discard', async () => {
        const harness = await RouterTestingHarness.create();
        const comp = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        comp.openCreateDialog();
        expect(comp.hasUnsavedChanges()).toBe(true);

        const confirmSpy = vi.spyOn(comp, 'confirmDiscardChanges').mockResolvedValue(true);
        const navSuccess = await router.navigateByUrl(urlBoundary);

        expect(confirmSpy).toHaveBeenCalled();
        expect(navSuccess).toBe(true);
        expect(router.url).toBe(urlBoundary);
        expect(comp.isDialogOpen()).toBe(false);
      });

      it('R2-A: should prevent late loadZones resolve or reject from orchard A from wiping orchard B boundary coordinates during context change', async () => {
        const harness = await RouterTestingHarness.create();

        // 1. Navigate to Zones in Orchard A
        const comp = await harness.navigateByUrl(urlZones, OrchardZonesComponent);
        await flushHarness(harness);

        const getReqA = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardA}/zones`) && r.method === 'GET',
        );

        // 2. Context changes to Orchard B before A finishes
        mockContextService.data.set({
          orchardId: orchardB,
          orchardCode: 'ORCH-B',
          orchardName: 'Orchard B',
          hasBoundary: false,
        });
        mockContextService.orchardId.set(orchardB);
        harness.detectChanges();
        await Promise.resolve();

        // 3. Orchard B list request arrives and resolves
        const getReqB = httpMock.expectOne(
          (r) => r.url.endsWith(`/api/orchards/${orchardB}/zones`) && r.method === 'GET',
        );
        getReqB.flush(mockPaginatedZonesB);
        await flushHarness(harness);

        // 4. Orchard B boundary coordinates are populated
        comp.boundaryCoordinates.set(mockCoords);
        expect(comp.boundaryCoordinates()).toEqual(mockCoords);

        // 5. Late getReqA from Orchard A arrives and resolves
        getReqA.flush(mockPaginatedZonesA);
        await flushHarness(harness);

        // 6. Assert: Orchard B's boundaryCoordinates MUST NOT be wiped to []!
        expect(comp.boundaryCoordinates()).toEqual(mockCoords);
      });
    });

    describe('Rows Component Real Router Integration with dirtyNavigationGuard and ConfirmDialog', () => {
      const urlRows = '/orchard/rows';

      const flushPendingDialog = async (harness: RouterTestingHarness): Promise<void> => {
        harness.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
        harness.detectChanges();
      };

      it('R21-A: should block navigation, keep dirty draft and URL, and NOT call native confirm when dirty route navigation is rejected via visible Reject button', async () => {
        const windowConfirmSpy = vi.spyOn(window, 'confirm');
        const harness = await RouterTestingHarness.create();
        const rowService = TestBed.inject(OrchardRowService);
        vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);

        const comp = await harness.navigateByUrl(urlRows, OrchardRowsComponent);
        await flushHarness(harness);
        expect(router.url).toBe(urlRows);

        // Make component dirty
        comp.openCreatePanel();
        comp.formRowName.set('Dirty Row Draft');
        expect(comp.hasUnsavedChanges()).toBe(true);

        // Attempt navigation to Zones
        const navPromise = router.navigateByUrl(urlZones);
        await flushPendingDialog(harness);

        expect(comp.isConfirmDialogOpen()).toBe(true);
        const visibleDialog = document.querySelector<HTMLElement>(
          '.p-dialog[role="alertdialog"], .p-confirmdialog',
        );
        expect(visibleDialog).not.toBeNull();

        // Click visible Reject button
        const rejectButton = visibleDialog?.querySelector<HTMLElement>(
          '.p-confirmdialog-reject-button, [data-pc-section="rejectbutton"]',
        );
        expect(rejectButton).not.toBeNull();
        const rejectNative =
          rejectButton?.tagName === 'BUTTON'
            ? rejectButton
            : (rejectButton?.querySelector('button') ?? rejectButton);
        rejectNative?.click();

        const navSuccess = await navPromise;
        await flushHarness(harness);

        expect(navSuccess).toBe(false);
        expect(router.url).toBe(urlRows);
        expect(comp.formRowName()).toBe('Dirty Row Draft');
        expect(comp.isConfirmDialogOpen()).toBe(false);
        expect(windowConfirmSpy).not.toHaveBeenCalled();
      });

      it('R21-A: should block navigation, keep dirty draft and URL when dirty route navigation is dismissed via visible Close X button', async () => {
        const windowConfirmSpy = vi.spyOn(window, 'confirm');
        const harness = await RouterTestingHarness.create();
        const rowService = TestBed.inject(OrchardRowService);
        vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);

        const comp = await harness.navigateByUrl(urlRows, OrchardRowsComponent);
        await flushHarness(harness);

        comp.openCreatePanel();
        comp.formRowName.set('Dirty Row Draft X');
        expect(comp.hasUnsavedChanges()).toBe(true);

        const navPromise = router.navigateByUrl(urlZones);
        await flushPendingDialog(harness);

        expect(comp.isConfirmDialogOpen()).toBe(true);
        const visibleDialog = document.querySelector<HTMLElement>(
          '.p-dialog[role="alertdialog"], .p-confirmdialog',
        );
        expect(visibleDialog).not.toBeNull();

        // Click visible Close X button
        const closeButton = visibleDialog?.querySelector<HTMLElement>(
          '.p-dialog-close-button, [data-pc-section="closebutton"]',
        );
        expect(closeButton).not.toBeNull();
        const closeNative =
          closeButton?.tagName === 'BUTTON'
            ? closeButton
            : (closeButton?.querySelector('button') ?? closeButton);
        closeNative?.click();

        const navSuccess = await navPromise;
        await flushHarness(harness);

        expect(navSuccess).toBe(false);
        expect(router.url).toBe(urlRows);
        expect(comp.formRowName()).toBe('Dirty Row Draft X');
        expect(comp.isConfirmDialogOpen()).toBe(false);
        expect(windowConfirmSpy).not.toHaveBeenCalled();
      });

      it('R21-A: should allow navigation and transition to target URL when dirty route navigation is confirmed via visible Accept button', async () => {
        const windowConfirmSpy = vi.spyOn(window, 'confirm');
        const harness = await RouterTestingHarness.create();
        const rowService = TestBed.inject(OrchardRowService);
        vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);

        const comp = await harness.navigateByUrl(urlRows, OrchardRowsComponent);
        await flushHarness(harness);

        comp.openCreatePanel();
        comp.formRowName.set('Dirty Row Draft Accept');
        expect(comp.hasUnsavedChanges()).toBe(true);

        const navPromise = router.navigateByUrl(urlZones);
        await flushPendingDialog(harness);

        expect(comp.isConfirmDialogOpen()).toBe(true);
        const visibleDialog = document.querySelector<HTMLElement>(
          '.p-dialog[role="alertdialog"], .p-confirmdialog',
        );
        expect(visibleDialog).not.toBeNull();

        // Click visible Accept button
        const acceptButton = visibleDialog?.querySelector<HTMLElement>(
          '.p-confirmdialog-accept-button, [data-pc-section="acceptbutton"]',
        );
        expect(acceptButton).not.toBeNull();
        const acceptNative =
          acceptButton?.tagName === 'BUTTON'
            ? acceptButton
            : (acceptButton?.querySelector('button') ?? acceptButton);
        acceptNative?.click();

        const navSuccess = await navPromise;
        await flushHarness(harness);

        expect(navSuccess).toBe(true);
        expect(router.url).toBe(urlZones);
        expect(windowConfirmSpy).not.toHaveBeenCalled();
      });

      it('R21-A: should block navigation without opening ConfirmDialog when saveState is SAVING_LOCKED (pending write lock)', async () => {
        const harness = await RouterTestingHarness.create();
        const rowService = TestBed.inject(OrchardRowService);
        vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);

        const comp = await harness.navigateByUrl(urlRows, OrchardRowsComponent);
        await flushHarness(harness);

        comp.openCreatePanel();
        comp.formRowName.set('Draft Under Save Lock');
        rowService.setSaveState('SAVING_LOCKED');
        expect(comp.isSaveLocked()).toBe(true);

        const navSuccess = await router.navigateByUrl(urlZones);

        expect(navSuccess).toBe(false);
        expect(router.url).toBe(urlRows);
        expect(comp.isConfirmDialogOpen()).toBe(false);
      });

      it('R21-A: should abort stale navigation if session changes while ConfirmDialog is open', async () => {
        const harness = await RouterTestingHarness.create();
        const rowService = TestBed.inject(OrchardRowService);
        vi.spyOn(rowService, 'loadInitialZoneOptions').mockResolvedValue(undefined);

        const comp = await harness.navigateByUrl(urlRows, OrchardRowsComponent);
        await flushHarness(harness);

        comp.openCreatePanel();
        comp.formRowName.set('Draft Interrupted By Session');

        const navPromise = router.navigateByUrl(urlZones);
        await flushPendingDialog(harness);

        expect(comp.isConfirmDialogOpen()).toBe(true);

        // Session invalidates while user is deciding
        mockSessionEpoch.set(2);
        await flushPendingDialog(harness);

        // Click visible Accept button after invalidation
        const visibleDialog = document.querySelector<HTMLElement>(
          '.p-dialog[role="alertdialog"], .p-confirmdialog',
        );
        const acceptButton = visibleDialog?.querySelector<HTMLElement>(
          '.p-confirmdialog-accept-button, [data-pc-section="acceptbutton"]',
        );
        const acceptNative =
          acceptButton?.tagName === 'BUTTON'
            ? acceptButton
            : (acceptButton?.querySelector('button') ?? acceptButton);
        acceptNative?.click();

        const navSuccess = await navPromise;
        await flushHarness(harness);

        expect(navSuccess).toBe(false);
        expect(router.url).toBe(urlRows);
      });
    });
  });
});
