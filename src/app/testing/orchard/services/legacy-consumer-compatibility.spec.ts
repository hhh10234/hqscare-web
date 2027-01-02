import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { RegisterPlantsRequest } from '@api/models/register-plants-request';
import { RegisterPlantsResponse } from '@api/models/register-plants-response';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { CareTaskService } from '@features/care-tasks/services/care-task.service';
import { OperationalExpenseService } from '@features/cost-management/operational-expenses/services/operational-expense.service';
import { CropSeasonService } from '@features/crop-seasons/services/crop-season.service';
import { PlantService } from '@features/orchard-management/plants/services/plant.service';
import { InventoryItemService } from '@features/supplies/inventory-items/services/inventory-item.service';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const registration: RegisterPlantsRequest = {
  mode: 'SelectedPositions',
  varietyId: '44444444-4444-4444-4444-444444444444',
  positionIds: ['55555555-5555-5555-5555-555555555555'],
};
const expense = {
  expenseDate: '2026-12-30',
  amount: 1000,
  category: 'Transport' as const,
  note: '',
  linkType: 'None' as const,
  targetId: null,
};
const inventoryItem = {
  itemType: 'ReusableTool' as const,
  itemName: 'Compatibility fixture tool',
  stockUnitId: '66666666-6666-6666-6666-666666666666',
  inputProductId: null,
  purchasePackageUnitId: null,
  conversionFactor: null,
};
const emptyPage = {
  items: [],
  metadata: {
    pageNumber: 1,
    pageSize: 12,
    totalCount: 0,
    totalPages: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};

describe('Legacy consumer HTTP compatibility with an independently selected map', () => {
  let http: HttpTestingController;
  let api: Api;
  let legacy: OrchardContextService;
  let selected: SelectedOrchardContextService;
  const sessionEpoch = signal(1);
  const sessionState = signal('authenticated');
  const role = signal('OrchardOwner');

  beforeEach(() => {
    sessionEpoch.set(1);
    sessionState.set('authenticated');
    role.set('OrchardOwner');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { sessionEpoch, sessionState, currentRole: role, role } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(Api);
    legacy = TestBed.inject(OrchardContextService);
    selected = TestBed.inject(SelectedOrchardContextService);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Resolves the implicit legacy workspace without supplying a selected orchard.
   * @returns {Promise<void>} Completes once the real legacy context has loaded A.
   */
  async function initializeLegacy(): Promise<void> {
    const pending = legacy.ensureInitialized();
    const request = http.expectOne((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(request.request.params.has('OrchardId')).toBe(false);
    request.flush({ orchardId: A, orchardName: 'First boundary', hasBoundary: true });
    expect((await pending)?.orchardId).toBe(A);
    TestBed.tick();
  }

  /**
   * Switches only the selectable context through its real HTTP bootstrap.
   * @param orchardId - Explicit map/reporting target.
   * @returns {Promise<void>} Completes after the selected context accepts the target.
   */
  async function selectMap(orchardId: string): Promise<void> {
    const pending = selected.selectOrchard(orchardId);
    const request = http.expectOne(
      (r) => r.url === api.rootUrl + '/api/orchardmap' && r.params.get('OrchardId') === orchardId,
    );
    request.flush({ orchardId, orchardName: 'Selected workspace', hasBoundary: true });
    expect(await pending).toBe(true);
    TestBed.tick();
  }

  it('initializes five real legacy consumers at A even when the map was first opened at B', async () => {
    await selectMap(B);
    const plants = TestBed.inject(PlantService);
    const seasons = TestBed.inject(CropSeasonService);
    const care = TestBed.inject(CareTaskService);
    const expenses = TestBed.inject(OperationalExpenseService);
    const inventory = TestBed.inject(InventoryItemService);
    const pending = [plants.init(), seasons.ensureOrchardReady(), care.ensureOrchardReady()];
    const expenseInit = expenses.init();
    const inventoryInit = inventory.init();
    const implicit = http.expectOne((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(implicit.request.params.has('OrchardId')).toBe(false);
    implicit.flush({ orchardId: A, orchardName: 'First boundary', hasBoundary: true });
    expect(await Promise.all(pending)).toEqual([A, A, A]);
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/operational-expenses`)
      .flush(emptyPage);
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/inventory-items`)
      .flush(emptyPage);
    await Promise.all([expenseInit, inventoryInit]);
    expect(expenses.orchardName()).toBe('First boundary');
    expect(inventory.orchardName()).toBe('First boundary');
    expect(expenses.orchardState()).toBe('ready');
    expect(inventory.orchardState()).toBe('ready');
    expect(selected.orchardId()).toBe(B);
  });

  it.each([B, C])('keeps five consumer reads at A while the map selects %s', async (target) => {
    await initializeLegacy();
    await selectMap(B);
    const plants = TestBed.inject(PlantService);
    const seasons = TestBed.inject(CropSeasonService);
    const care = TestBed.inject(CareTaskService);
    const expenses = TestBed.inject(OperationalExpenseService);
    const inventory = TestBed.inject(InventoryItemService);
    TestBed.tick();
    if (target === C) await selectMap(C);
    const pending = [
      plants.reloadZones(),
      seasons.load(),
      care.load(),
      expenses.load(),
      inventory.load(),
    ];
    http.expectOne(api.rootUrl + `/api/orchards/${A}/zones/all`).flush({ items: [] });
    for (const path of ['/api/crop-seasons', '/api/care-tasks']) {
      const request = http.expectOne((r) => r.url === api.rootUrl + path);
      expect(request.request.params.get('memberOrchardId')).toBe(A);
      request.flush(emptyPage);
    }
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/operational-expenses`)
      .flush(emptyPage);
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/inventory-items`)
      .flush(emptyPage);
    await Promise.all(pending);
    expect(plants.zones().loaded).toBe(true);
    expect(seasons.loadError()).toBeNull();
    expect(care.loadError()).toBeNull();
    expect(expenses.loadError()).toBeNull();
    expect(inventory.loadError()).toBeNull();
    expect(legacy.orchardId()).toBe(A);
    expect(selected.orchardId()).toBe(target);
  });

  it('keeps plant, expense and inventory writes plus refreshes at A after switching B to C', async () => {
    await initializeLegacy();
    await selectMap(B);
    const plants = TestBed.inject(PlantService);
    const expenses = TestBed.inject(OperationalExpenseService);
    const inventory = TestBed.inject(InventoryItemService);
    TestBed.tick();
    await selectMap(C);
    const plantWrite = plants.registerPlants(registration);
    const expenseWrite = expenses.create(expense);
    const inventoryWrite = inventory.create(inventoryItem);
    const plantRequest = http.expectOne(api.rootUrl + `/api/orchards/${A}/plants/registrations`);
    expect(plantRequest.request.method).toBe('POST');
    expect(plantRequest.request.body).toEqual(registration);
    plantRequest.flush({
      registeredCount: 0,
      registeredPlantIds: [],
      registeredPositionIds: [],
      skippedOccupiedCount: 0,
      skippedOccupiedPositionIds: [],
    } satisfies RegisterPlantsResponse);
    const expenseRequest = http.expectOne(
      (r) => r.url === api.rootUrl + `/api/orchards/${A}/operational-expenses`,
    );
    expect(expenseRequest.request.method).toBe('POST');
    expect(expenseRequest.request.body.amount).toBe(1000);
    expenseRequest.flush({ id: 'expense-created' });
    const inventoryRequest = http.expectOne(
      (r) => r.url === api.rootUrl + `/api/orchards/${A}/inventory-items`,
    );
    expect(inventoryRequest.request.method).toBe('POST');
    expect(inventoryRequest.request.body.itemName).toBe(inventoryItem.itemName);
    inventoryRequest.flush({ id: 'inventory-created' });
    await plantWrite;
    // Each mutation awaits the generated-client response before dispatching its list refresh.
    await Promise.resolve();
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/operational-expenses`)
      .flush(emptyPage);
    http
      .expectOne((r) => r.url === api.rootUrl + `/api/orchards/${A}/inventory-items`)
      .flush(emptyPage);
    expect(await plantWrite).toMatchObject({ ok: true });
    expect(await expenseWrite).toEqual({ ok: true, value: 'expense-created' });
    expect(await inventoryWrite).toEqual({ ok: true, value: 'inventory-created' });
    expect(selected.orchardId()).toBe(C);
    expect(legacy.orchardId()).toBe(A);
  });

  it('discards an A mutation response after logout and dispatches no refresh or subsequent write', async () => {
    await initializeLegacy();
    await selectMap(B);
    const expenses = TestBed.inject(OperationalExpenseService);
    const inventory = TestBed.inject(InventoryItemService);
    const plants = TestBed.inject(PlantService);
    const pending = expenses.create(expense);
    const request = http.expectOne(
      (r) => r.url === api.rootUrl + `/api/orchards/${A}/operational-expenses`,
    );
    sessionState.set('anonymous');
    sessionEpoch.set(2);
    TestBed.tick();
    request.flush({ id: 'late-expense' });
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'discarded' } });
    expect(await plants.registerPlants(registration)).toMatchObject({ ok: false });
    expect(await inventory.create(inventoryItem)).toMatchObject({ ok: false });
    expect(await expenses.create(expense)).toMatchObject({ ok: false });
    expect(legacy.orchardId()).toBeNull();
    expect(selected.orchardId()).toBeNull();
    http.expectNone(() => true);
  });

  it('does not use selected B when the implicit first-boundary history is ambiguous', async () => {
    await selectMap(B);
    const plants = TestBed.inject(PlantService);
    const expenses = TestBed.inject(OperationalExpenseService);
    const inventory = TestBed.inject(InventoryItemService);
    const pending = plants.init();
    const request = http.expectOne((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(request.request.params.has('OrchardId')).toBe(false);
    request.flush(
      { status: 400, errorCode: 'MemberOrchard.SelectionRequired' },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(await pending).toBeNull();
    expect(legacy.state()).toBe('ERROR');
    expect(legacy.errorCode()).toBe('MemberOrchard.SelectionRequired');
    expect(await plants.registerPlants(registration)).toMatchObject({ ok: false });
    expect(await expenses.create(expense)).toMatchObject({ ok: false });
    expect(await inventory.create(inventoryItem)).toMatchObject({ ok: false });
    expect(selected.orchardId()).toBe(B);
    http.expectNone(() => true);
  });
});
