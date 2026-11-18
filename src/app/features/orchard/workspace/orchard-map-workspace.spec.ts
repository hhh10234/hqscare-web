import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationStart,
  provideRouter,
  Router,
  withRouterConfig,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  OrchardMapWorkspaceComponent,
  mapPlantingRowDtoToRowItemModel,
} from './orchard-map-workspace';
import { MapEditorComponent } from '../map-editor/map-editor';
import { OrchardBoundaryCoordinator } from './orchard-boundary.coordinator';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';
import { OrchardRowCoordinator } from './orchard-row.coordinator';
import { OrchardContextService } from '../services/orchard-context.service';
import { AuthService } from '@core/auth/auth.service';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace-transition.gate';
import { PlantingRowDto } from '@api/models/planting-row-dto';
import { BoundaryDto } from '@api/models/boundary-dto';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import Polygon from 'ol/geom/Polygon';
import OlMap from 'ol/Map';
import MapBrowserEvent from 'ol/MapBrowserEvent';

describe('OrchardMapWorkspaceComponent', () => {
  let fixture: ComponentFixture<OrchardMapWorkspaceComponent>;
  let component: OrchardMapWorkspaceComponent;
  let httpTesting: HttpTestingController;
  let parentGate: WorkspaceTransitionGate;
  let router: Router;
  let translateService: TranslateService;
  let expectExactNavigation: <T extends NavigationEnd | NavigationCancel>(
    eventType: (new (...args: never[]) => T) | (abstract new (...args: never[]) => T),
    expectedUrl: string,
  ) => Promise<T>;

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
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
  });

  // Mock Context & Auth signals
  const mockOrchardId = signal<string | null>('orchard-1');
  const mockIsLoading = signal<boolean>(false);
  const mockIsError = signal<boolean>(false);
  const mockIsReady = signal<boolean>(true);

  const mockSessionState = signal<'authenticated' | 'unauthenticated'>('authenticated');
  const mockCurrentRole = signal<string>('OrchardOwner');
  const mockSessionEpoch = signal<number>(1);

  const mockContextService = {
    orchardId: mockOrchardId,
    isLoading: mockIsLoading,
    isError: mockIsError,
    isReady: mockIsReady,
    ensureInitialized: vi.fn().mockImplementation(async () => {
      if (mockIsError()) {
        return null;
      }
      return { orchardId: mockOrchardId() };
    }),
    reset: vi.fn().mockImplementation(() => {
      mockIsError.set(false);
      mockIsLoading.set(false);
    }),
    setOrchardId: vi.fn((id: string | null) => mockOrchardId.set(id)),
  };

  const mockAuthService = {
    sessionState: mockSessionState,
    currentRole: mockCurrentRole,
    sessionEpoch: mockSessionEpoch,
    isOwner: vi.fn(() => true),
  };

  const mockRow1: PlantingRowDto = {
    id: 'row-1',
    zoneId: 'zone-1',
    rowCode: 'ROW-01',
    rowName: 'Row Alpha',
    rowVersion: 'AAAAAAAACCC=',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: [
        [106.0, 10.0],
        [106.1, 10.1],
      ],
    },
  };

  const mockBoundary1: BoundaryDto = {
    orchardId: 'orchard-1',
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
    rowVersion: 'AAAAAAAABBB=',
  };

  async function drainMicrotasks(count = 5): Promise<void> {
    for (let i = 0; i < count; i++) {
      await Promise.resolve();
    }
  }

  async function flushColdBootstrapSequence(orchardId = 'orchard-1'): Promise<void> {
    await drainMicrotasks();
    const boundaryReq = httpTesting.expectOne(`/api/orchards/${orchardId}/boundary`);
    expect(boundaryReq.request.method).toBe('GET');
    boundaryReq.flush(mockBoundary1);

    await drainMicrotasks();

    const zonesReq = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
    expect(zonesReq.request.method).toBe('GET');
    zonesReq.flush({
      items: [
        {
          id: 'zone-1',
          orchardId,
          zoneCode: 'Z-01',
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
          rowVersion: 'AAAAAAAACCC=',
        },
      ],
    });

    await drainMicrotasks();

    // In cold bootstrap (no explicit parent selected): strictly assert no child row requests
    httpTesting.expectNone((r) => r.url.includes('/rows'));
    await drainMicrotasks();
  }

  async function selectParentZoneAndEstablishRows(
    orchardId = 'orchard-1',
    zoneId = 'zone-1',
  ): Promise<void> {
    const selectPromise = component.zoneCoordinator.selectZone(zoneId);
    await drainMicrotasks();

    const zoneReq = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/${zoneId}`);
    expect(zoneReq.request.method).toBe('GET');
    zoneReq.flush({
      id: zoneId,
      orchardId,
      zoneCode: 'Z-01',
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
      rowVersion: 'AAAAAAAACCC=',
    });
    await selectPromise;
    await drainMicrotasks();

    expect(component.zoneCoordinator.selectedZoneId()).toBe(zoneId);
    expect(component.zoneCoordinator.allZones().some((z) => z.id === zoneId)).toBe(true);

    const contextPromise = component.rowCoordinator.setContext(orchardId, zoneId);
    await drainMicrotasks();

    const rowsReq = httpTesting.expectOne(
      `/api/orchards/${orchardId}/zones/${zoneId}/rows?pageNumber=1&pageSize=20`,
    );
    expect(rowsReq.request.method).toBe('GET');
    rowsReq.flush({
      items: [mockRow1],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await contextPromise;
    await drainMicrotasks();

    expect(component.rowCoordinator.selectedZoneId()).toBe(zoneId);
    expect(component.rowCoordinator.isContextValid()).toBe(true);
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();

    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn().mockReturnValue(true),
      })),
    );

    mockOrchardId.set('orchard-1');
    mockIsLoading.set(false);
    mockIsError.set(false);
    mockIsReady.set(true);
    mockSessionState.set('authenticated');
    mockCurrentRole.set('OrchardOwner');
    mockSessionEpoch.set(1);

    await TestBed.configureTestingModule({
      imports: [OrchardMapWorkspaceComponent],
      providers: [
        provideTranslateService(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            {
              path: 'orchard/map',
              component: OrchardMapWorkspaceComponent,
            },
          ],
          withRouterConfig({ canceledNavigationResolution: 'computed' }),
        ),
        WorkspaceTransitionGate,
        { provide: OrchardContextService, useValue: mockContextService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    parentGate = TestBed.inject(WorkspaceTransitionGate);
    router = TestBed.inject(Router);
    expectExactNavigation = <T extends NavigationEnd | NavigationCancel>(
      eventType: (new (...args: never[]) => T) | (abstract new (...args: never[]) => T),
      expectedUrl: string,
    ): Promise<T> => {
      return new Promise<T>((resolve, reject) => {
        let activeNavId: number | null = null;
        const sub = router.events.subscribe({
          next: (event) => {
            if (event instanceof NavigationStart) {
              const canonical = router.serializeUrl(router.parseUrl(event.url));
              if (canonical === expectedUrl || event.url === expectedUrl) {
                activeNavId = event.id;
              }
            } else if (event instanceof eventType) {
              const canonical = router.serializeUrl(router.parseUrl(event.url));
              if (
                activeNavId !== null &&
                event.id === activeNavId &&
                (canonical === expectedUrl || event.url === expectedUrl)
              ) {
                sub.unsubscribe();
                resolve(event);
              }
            } else if (
              activeNavId !== null &&
              (event instanceof NavigationEnd || event instanceof NavigationCancel) &&
              event.id === activeNavId
            ) {
              sub.unsubscribe();
              reject(
                new Error(
                  `Expected navigation ${expectedUrl} to terminate with ${eventType.name}, but received ${event.constructor.name}`,
                ),
              );
            }
          },
          error: (err: unknown) => {
            sub.unsubscribe();
            reject(err);
          },
        });
      });
    };
    translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('vi', {
      Boundary: 'Ranh giới',
      'Garden Boundary': 'Ranh giới vườn',
      Zones: 'Phân vùng',
      'Planting Rows': 'Luống cây',
      'Failed to load zones': 'Tải dữ liệu phân vùng thất bại',
      'Retry Loading Zones': 'Thử lại tải phân vùng',
      'Loading...': 'Đang xử lý...',
    });
    translateService.setTranslation('en', {
      'Garden Boundary': 'Garden Boundary',
    });
    translateService.use('vi');

    fixture = TestBed.createComponent(OrchardMapWorkspaceComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.unstubAllGlobals();
    }
  });

  it('should create the workspace component shell', async () => {
    fixture.detectChanges();
    await flushColdBootstrapSequence();
    expect(component).toBeTruthy();
  });

  describe('Parent Gate Integration', () => {
    it('should register transition callbacks on the parent gate and delegate transitions', async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();

      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);

      expect(parentGate.hasUnsavedChanges()).toBe(false);
      const canProceed = await parentGate.canTransition();
      expect(canProceed).toBe(true);
    });

    it('should unregister callbacks on destroy without leaving stale callbacks', async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      expect(parentGate.hasUnsavedChanges()).toBe(false);

      fixture.destroy();
      expect(parentGate.hasUnsavedChanges()).toBe(false);
    });
  });

  describe('Cold Bootstrap & Context States', () => {
    it('should call ensureInitialized during ngOnInit', async () => {
      mockContextService.ensureInitialized.mockClear();
      const bootstrapSpy = vi.spyOn(component, 'bootstrapOrchard').mockResolvedValue();

      await component.ngOnInit();

      expect(mockContextService.ensureInitialized).toHaveBeenCalled();
      expect(bootstrapSpy).toHaveBeenCalledWith('orchard-1', 2, 1, 'OrchardOwner');
    });

    it('should retry bootstrap when onRetryContext is invoked', async () => {
      mockContextService.reset.mockClear();
      mockContextService.ensureInitialized.mockClear();
      const bootstrapSpy = vi.spyOn(component, 'bootstrapOrchard').mockResolvedValue();

      await component.onRetryContext();

      expect(mockContextService.reset).toHaveBeenCalled();
      expect(mockContextService.ensureInitialized).toHaveBeenCalled();
      expect(bootstrapSpy).toHaveBeenCalledWith('orchard-1', 2, 1, 'OrchardOwner');
    });
  });

  describe('Pure DTO Mapping: mapPlantingRowDtoToRowItemModel', () => {
    it('should map a valid PlantingRowDto to a RowItemModel', () => {
      const model = mapPlantingRowDtoToRowItemModel(mockRow1);
      expect(model).toEqual({
        id: 'row-1',
        zoneId: 'zone-1',
        rowCode: 'ROW-01',
        rowName: 'Row Alpha',
        coordinates: [
          [106.0, 10.0],
          [106.1, 10.1],
        ],
        rowVersion: 'AAAAAAAACCC=',
      });
    });

    it('should return null if required fields are missing or geometry is invalid', () => {
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, id: '' })).toBeNull();
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, rowCode: undefined })).toBeNull();
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, rowVersion: '' })).toBeNull();
      expect(
        mapPlantingRowDtoToRowItemModel({ ...mockRow1, rowLineGeometry: undefined }),
      ).toBeNull();
      expect(
        mapPlantingRowDtoToRowItemModel({
          ...mockRow1,
          rowLineGeometry: { type: 'LineString', coordinates: [[106.0, 10.0]] },
        }),
      ).toBeNull();
    });

    it('maps line coordinates as an independent geometry snapshot', () => {
      const model = mapPlantingRowDtoToRowItemModel(mockRow1);
      expect(model).not.toBeNull();
      expect(model?.coordinates).not.toBe(mockRow1.rowLineGeometry?.coordinates);
      expect(model?.coordinates[0]).not.toBe(mockRow1.rowLineGeometry?.coordinates[0]);
    });

    it('requires a LineString geometry discriminator', () => {
      const invalidPolygonDto: PlantingRowDto = Object.assign({}, mockRow1, {
        rowLineGeometry: {
          type: 'Polygon',
          coordinates: [
            [106.0, 10.0],
            [106.1, 10.1],
          ],
        },
      });
      expect(mapPlantingRowDtoToRowItemModel(invalidPolygonDto)).toBeNull();
    });
  });

  describe('Hierarchical Scoped Providers & Isolation', () => {
    it('should inject scoped coordinators from component element injector', () => {
      const boundaryCoord = fixture.debugElement.injector.get(OrchardBoundaryCoordinator);
      const zoneCoord = fixture.debugElement.injector.get(OrchardZoneCoordinator);
      const rowCoord = fixture.debugElement.injector.get(OrchardRowCoordinator);

      expect(component.boundaryCoordinator).toBe(boundaryCoord);
      expect(component.zoneCoordinator).toBe(zoneCoord);
      expect(component.rowCoordinator).toBe(rowCoord);
    });

    it('should isolate coordinators between sibling component fixtures', () => {
      const fixture2 = TestBed.createComponent(OrchardMapWorkspaceComponent);
      const component2 = fixture2.componentInstance;

      expect(component.boundaryCoordinator).not.toBe(component2.boundaryCoordinator);
      expect(component.zoneCoordinator).not.toBe(component2.zoneCoordinator);
      expect(component.rowCoordinator).not.toBe(component2.rowCoordinator);
    });
  });

  describe('Transition Intent & Resolver Exclusivity', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
    });

    it('rejects clean navigation while zones are incomplete', async () => {
      component.zoneCoordinator.resetContext();

      const canNavigate = await component.canTransition();
      expect(canNavigate).toBe(false);
    });

    it('settles cancelled navigation as false without leaving a pending promise', async () => {
      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(component.hasUnsavedChanges()).toBe(true);

      let settledResult: boolean | 'pending' = 'pending';
      const transitionPromise = component.canTransition().then((res) => {
        settledResult = res;
        return res;
      });

      expect(component.isDiscardDialogOpen()).toBe(true);
      expect(settledResult).toBe('pending');

      component.onCancelDiscard();
      await transitionPromise;

      expect(settledResult).toBe(false);
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('successfully confirms discard and executes pending action when context matches', async () => {
      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(component.hasUnsavedChanges()).toBe(true);

      const action = vi.fn();
      component.requestTransitionWithSafety(action);
      expect(component.isDiscardDialogOpen()).toBe(true);

      await component.onConfirmDiscard();

      expect(action).toHaveBeenCalled();
      expect(component.isDiscardDialogOpen()).toBe(false);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('does not clear unrelated active transition token when stale onCancelDiscard is called', async () => {
      expect(component.hasUnsavedChanges()).toBe(false);

      let resolveCleanAction!: () => void;
      const cleanPromise = new Promise<void>((resolve) => {
        resolveCleanAction = resolve;
      });

      // Start clean async transition holding a CleanTransitionToken
      const started = component.requestTransitionWithSafety(() => cleanPromise);
      expect(started).toBe(true);

      // Call stale onCancelDiscard while dialog is NOT open
      component.onCancelDiscard();

      // Because onCancelDiscard did NOT clear the clean token, a concurrent transition is STILL rejected
      const concurrentAction = vi.fn();
      const concurrentStarted = component.requestTransitionWithSafety(concurrentAction);
      expect(concurrentStarted).toBe(false);
      expect(concurrentAction).not.toHaveBeenCalled();

      resolveCleanAction();
      await cleanPromise;
    });

    it('rejects concurrent canTransition call without overwriting original resolver', async () => {
      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);

      let settledA: boolean | 'pending' = 'pending';
      const promiseA = component.canTransition().then((res) => {
        settledA = res;
        return res;
      });

      expect(component.isDiscardDialogOpen()).toBe(true);
      expect(settledA).toBe('pending');

      // Concurrent second transition call B while dialog A is open
      const resultB = await component.canTransition();
      expect(resultB).toBe(false);
      expect(settledA).toBe('pending');

      // Cancelling settles original promise A as false
      component.onCancelDiscard();
      await promiseA;

      expect(settledA).toBe(false);
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('does not execute a transition after cancel was refused', async () => {
      // Cancel refused: coordinator remains in editing state
      vi.spyOn(component.boundaryCoordinator, 'cancelEditing').mockImplementation(() => {
        // Does not clear isEditing
      });

      component.boundaryCoordinator.startEditing();
      const action = vi.fn();
      const executed = component.requestTransitionWithSafety(action);

      expect(executed).toBe(false);
      expect(action).not.toHaveBeenCalled();
    });

    it('aborts confirm if zones become incomplete while dialog was open', async () => {
      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);

      const action = vi.fn();
      component.requestTransitionWithSafety(action);
      expect(component.isDiscardDialogOpen()).toBe(true);

      // Zones become incomplete while dialog is open
      component.zoneCoordinator.resetContext();

      await component.onConfirmDiscard();

      expect(action).not.toHaveBeenCalled();
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('rejects a stale confirmation after session epoch changes', async () => {
      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);

      const action = vi.fn();
      component.requestTransitionWithSafety(action);
      expect(component.isDiscardDialogOpen()).toBe(true);

      // Drift session epoch while dialog is open
      mockSessionEpoch.set(2);

      await component.onConfirmDiscard();

      expect(action).not.toHaveBeenCalled();
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('keeps serialization while a clean async target is pending', async () => {
      expect(component.hasUnsavedChanges()).toBe(false);

      let resolveTarget!: () => void;
      const targetPending = new Promise<void>((resolve) => {
        resolveTarget = resolve;
      });

      const firstAction = vi.fn().mockImplementation(() => targetPending);
      const firstResult = component.requestTransitionWithSafety(firstAction);
      expect(firstResult).toBe(true);

      const secondAction = vi.fn();
      const secondResult = component.requestTransitionWithSafety(secondAction);

      expect(secondResult).toBe(false);
      expect(secondAction).not.toHaveBeenCalled();

      resolveTarget();
      await targetPending;
    });

    it('blocks onStartEditBoundary if workspace is not safe', () => {
      component.zoneCoordinator.resetContext();

      component.onStartEditBoundary();

      expect(component.boundaryCoordinator.isEditing()).toBe(false);
    });

    it('settles transition promise as false when onConfirmDiscard encounters post-cancel unsafe', async () => {
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
      vi.spyOn(component.boundaryCoordinator, 'isDirty').mockReturnValue(true);
      vi.spyOn(component.boundaryCoordinator, 'isEditing').mockReturnValue(true);

      const transitionPromise = component.canTransition();
      expect(component.isDiscardDialogOpen()).toBe(true);

      // Simulate boundary cancel completing, but context error toggles to true before continuation
      vi.spyOn(component.boundaryCoordinator, 'cancelEditing').mockImplementation(() => {
        vi.spyOn(component.boundaryCoordinator, 'isDirty').mockReturnValue(false);
        vi.spyOn(component.boundaryCoordinator, 'isEditing').mockReturnValue(false);
        vi.spyOn(component.contextService, 'isError').mockReturnValue(true);
      });

      await component.onConfirmDiscard();
      const transitionResolved = await transitionPromise;

      expect(transitionResolved).toBe(false);
      expect(component.isDiscardDialogOpen()).toBe(false);

      // Verify token is released by demonstrating a successor transition can be admitted when readiness is restored
      vi.spyOn(component.contextService, 'isError').mockReturnValue(false);
      const successorAction = vi.fn();
      const successorStarted = component.requestTransitionWithSafety(successorAction);
      expect(successorStarted).toBe(true);
      expect(successorAction).toHaveBeenCalled();
    });

    it('ignores second onConfirmDiscard while an async target action is in flight', async () => {
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
      vi.spyOn(component.boundaryCoordinator, 'isDirty').mockReturnValue(true);
      vi.spyOn(component.boundaryCoordinator, 'isEditing').mockReturnValue(true);

      let resolveAction!: () => void;
      const actionPending = new Promise<void>((resolve) => {
        resolveAction = resolve;
      });
      const targetAction = vi.fn().mockImplementation(() => actionPending);

      component.requestTransitionWithSafety(targetAction);
      expect(component.isDiscardDialogOpen()).toBe(true);

      vi.spyOn(component.boundaryCoordinator, 'cancelEditing').mockImplementation(() => {
        vi.spyOn(component.boundaryCoordinator, 'isDirty').mockReturnValue(false);
        vi.spyOn(component.boundaryCoordinator, 'isEditing').mockReturnValue(false);
      });

      // First confirm: starts targetAction and closes dialog
      const firstConfirmPromise = component.onConfirmDiscard();
      expect(component.isDiscardDialogOpen()).toBe(false);
      expect(targetAction).toHaveBeenCalledTimes(1);

      // Second confirm while targetAction is still in flight: must be a no-op!
      await component.onConfirmDiscard();
      expect(targetAction).toHaveBeenCalledTimes(1);

      // Successor transition must NOT be admitted yet while targetAction is in flight
      const successorAction = vi.fn();
      const successorAdmitted = component.requestTransitionWithSafety(successorAction);
      expect(successorAdmitted).toBe(false);
      expect(successorAction).not.toHaveBeenCalled();

      // Resolve in-flight action
      resolveAction();
      await firstConfirmPromise;

      // Now successor transition can be admitted
      const finalAdmitted = component.requestTransitionWithSafety(successorAction);
      expect(finalAdmitted).toBe(true);
      expect(successorAction).toHaveBeenCalledTimes(1);
    });

    it('ignores onCancelDiscard when discard dialog is not active or token mismatched', () => {
      expect(component.isDiscardDialogOpen()).toBe(false);

      // Calling onCancelDiscard with no active discard dialog must not throw or alter state
      expect(() => component.onCancelDiscard()).not.toThrow();

      // Verify workspace is still ready for new transitions
      const action = vi.fn();
      const admitted = component.requestTransitionWithSafety(action);
      expect(admitted).toBe(true);
      expect(action).toHaveBeenCalled();
    });
  });

  describe('Row Deletion Confirmation Dialog with Stamped Context', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      await selectParentZoneAndEstablishRows();
    });

    it('should open delete confirmation dialog on onDeleteRow capturing owner stamp', () => {
      vi.spyOn(component.rowCoordinator, 'selectedRowDetail').mockReturnValue(mockRow1);

      component.onDeleteRow();

      expect(component.isDeleteRowDialogOpen()).toBe(true);
      expect(component.pendingDeleteRow()?.id).toBe(mockRow1.id);
    });

    it('should cancel delete and close dialog on onCancelDeleteRow', () => {
      vi.spyOn(component.rowCoordinator, 'selectedRowDetail').mockReturnValue(mockRow1);

      component.onDeleteRow();
      expect(component.isDeleteRowDialogOpen()).toBe(true);

      component.onCancelDeleteRow();
      expect(component.isDeleteRowDialogOpen()).toBe(false);
      expect(component.pendingDeleteRow()).toBeNull();
    });

    it('should abort delete mutation if rowVersion drifts before confirmation', async () => {
      vi.spyOn(component.rowCoordinator, 'selectedRowDetail').mockReturnValue(mockRow1);
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue('row-1');
      const deleteSpy = vi.spyOn(component.rowCoordinator, 'deleteCurrentRow');

      component.onDeleteRow();
      expect(component.isDeleteRowDialogOpen()).toBe(true);

      // Mutate rowVersion on the selected detail
      vi.spyOn(component.rowCoordinator, 'selectedRowDetail').mockReturnValue({
        ...mockRow1,
        rowVersion: 'MUTATED_VERSION=',
      });

      await component.onConfirmDeleteRow();

      expect(deleteSpy).not.toHaveBeenCalled();
      expect(component.isDeleteRowDialogOpen()).toBe(false);
    });

    it('should execute deleteCurrentRow on onConfirmDeleteRow when stamped identity matches', async () => {
      vi.spyOn(component.rowCoordinator, 'selectedRowDetail').mockReturnValue(mockRow1);
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue('row-1');
      const deleteSpy = vi
        .spyOn(component.rowCoordinator, 'deleteCurrentRow')
        .mockResolvedValue(true);
      const toastSpy = vi.spyOn(component.messageService, 'add');

      component.onDeleteRow();
      await component.onConfirmDeleteRow();

      expect(deleteSpy).toHaveBeenCalled();
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'success',
          detail: 'Planting row deleted successfully.',
        }),
      );
    });
  });

  describe('Row Reconcile vs Conflict Reloading without Auto-Accept', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      await selectParentZoneAndEstablishRows();
    });

    it('should reconcile observation on UNKNOWN_OUTCOME_LOCKED reload without auto-accepting', async () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('UNKNOWN_OUTCOME_LOCKED');
      const reconcileSpy = vi
        .spyOn(component.rowCoordinator, 'reconcileUnknown')
        .mockResolvedValue(true);
      const acceptSpy = vi.spyOn(component.rowCoordinator, 'acceptObservedState');

      await component.onReloadRow();

      expect(reconcileSpy).toHaveBeenCalled();
      expect(acceptSpy).not.toHaveBeenCalled();
    });

    it('should call reloadLatestForConflict when state is CONFLICT_409', async () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('CONFLICT_409');
      const reloadConflictSpy = vi
        .spyOn(component.rowCoordinator, 'reloadLatestForConflict')
        .mockResolvedValue(true);

      await component.onReloadRow();

      expect(reloadConflictSpy).toHaveBeenCalled();
    });

    it('should call retryLoadRows when state is normal', async () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('IDLE_PRISTINE');
      const retryRowsSpy = vi
        .spyOn(component.rowCoordinator, 'retryLoadRows')
        .mockResolvedValue(true);

      await component.onReloadRow();

      expect(retryRowsSpy).toHaveBeenCalled();
    });

    it('should explicitly accept observed state on onAcceptObservedRowState', () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('UNKNOWN_OUTCOME_LOCKED');
      const acceptSpy = vi.spyOn(component.rowCoordinator, 'acceptObservedState');

      component.onAcceptObservedRowState();

      expect(acceptSpy).toHaveBeenCalled();
    });

    it('should explicitly discard observed state on onDiscardObservedRowState', () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('UNKNOWN_OUTCOME_LOCKED');
      const discardSpy = vi.spyOn(component.rowCoordinator, 'discardUnknown');

      component.onDiscardObservedRowState();

      expect(discardSpy).toHaveBeenCalled();
    });
  });

  describe('Synchronous Privacy-Safe Error Facade', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      await selectParentZoneAndEstablishRows();
    });

    it('masks row errors synchronously when session is unauthenticated', () => {
      vi.spyOn(component.rowService, 'fieldErrors').mockReturnValue({
        rowCode: ['Required'],
      });
      vi.spyOn(component.rowService, 'saveError').mockReturnValue('Failed to save row');

      expect(component.rowFieldErrors()).toEqual({ rowCode: ['Required'] });
      expect(component.rowSaveError()).toBe('Failed to save row');

      mockSessionState.set('unauthenticated');

      expect(component.rowFieldErrors()).toEqual({});
      expect(component.rowSaveError()).toBeNull();
    });

    it('rowTraceId returns traceId only when rowCoordinator.isContextValid is true', () => {
      vi.spyOn(component.rowService, 'traceId').mockReturnValue(
        '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      );

      expect(component.rowTraceId()).toBe(
        '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      );

      mockSessionState.set('unauthenticated');
      expect(component.rowTraceId()).toBeNull();

      mockSessionState.set('authenticated');
      expect(component.rowTraceId()).toBe(
        '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      );
    });
  });

  describe('Table Selection Verification', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      await selectParentZoneAndEstablishRows();
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
    });

    it('should not start editing if row selection was refused', async () => {
      vi.spyOn(component.rowCoordinator, 'selectRow').mockResolvedValue(false);
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue(null);
      const startEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');

      component.onStartEditRowFromTable(mockRow1);

      await Promise.resolve();

      expect(startEditSpy).not.toHaveBeenCalled();
    });

    it('should start editing when row selection is accepted and matches selected row', async () => {
      vi.spyOn(component.rowCoordinator, 'selectRow').mockResolvedValue(true);
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue('row-1');
      const startEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');

      component.onStartEditRowFromTable(mockRow1);

      await Promise.resolve();

      expect(startEditSpy).toHaveBeenCalled();
    });
  });

  describe('Post-Await Owner Invariance Across Async Transitions', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
    });

    it('aborts onStartEditRowFromTable if session epoch drifts during selectRow', async () => {
      const startEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');
      vi.spyOn(component.rowCoordinator, 'selectRow').mockImplementation(async () => {
        mockSessionEpoch.set(2);
        return true;
      });

      component.onStartEditRowFromTable(mockRow1);
      await Promise.resolve();
      await Promise.resolve();

      expect(startEditSpy).not.toHaveBeenCalled();
    });

    it('aborts onDeleteRowFromTable if orchardId drifts during selectRow', async () => {
      vi.spyOn(component.rowCoordinator, 'selectRow').mockImplementation(async () => {
        mockOrchardId.set('orchard-drifted');
        return true;
      });

      component.onDeleteRowFromTable(mockRow1);
      await Promise.resolve();
      await Promise.resolve();

      expect(component.isDeleteRowDialogOpen()).toBe(false);
    });

    it('aborts onSelectRowZone if session epoch drifts during selectZone', async () => {
      const setContextSpy = vi.spyOn(component.rowCoordinator, 'setContext');
      vi.spyOn(component.zoneCoordinator, 'selectZone').mockImplementation(async () => {
        mockSessionEpoch.set(2);
      });

      component.onSelectRowZone('zone-2');
      await Promise.resolve();
      await Promise.resolve();

      expect(setContextSpy).not.toHaveBeenCalled();
    });

    it('aborts onSelectRowZone and does not set row context if zone selection leaves detailError or null detail', async () => {
      const setContextSpy = vi.spyOn(component.rowCoordinator, 'setContext');
      vi.spyOn(component.zoneCoordinator, 'selectZone').mockResolvedValue(undefined);
      vi.spyOn(component.zoneCoordinator, 'selectedZoneId').mockReturnValue('zone-2');
      vi.spyOn(component.zoneCoordinator, 'selectedZone').mockReturnValue(null);
      vi.spyOn(component.zoneCoordinator, 'detailError').mockReturnValue('Failed to load detail');

      component.onSelectRowZone('zone-2');
      await Promise.resolve();
      await Promise.resolve();

      expect(setContextSpy).not.toHaveBeenCalled();
    });

    it('advances activeContextEpoch synchronously on orchard identity and role transitions', () => {
      const initialEpoch = component.activeContextEpoch();

      // Synchronous invalidation on orchard ID change without needing fixture.detectChanges()
      mockOrchardId.set('orchard-uuid-next');
      const epochAfterOrchardChange = component.activeContextEpoch();
      expect(epochAfterOrchardChange).toBeGreaterThan(initialEpoch);

      // Role change advances epoch as well
      mockCurrentRole.set('Worker');
      const epochAfterRoleChange = component.activeContextEpoch();
      expect(epochAfterRoleChange).toBeGreaterThan(epochAfterOrchardChange);

      mockCurrentRole.set('OrchardOwner');
      mockOrchardId.set('orchard-1');
    });
  });

  describe('Planting Row Recovery Controls and Seams', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
    });

    it('wires onConfirmConflictDraftRow and onAcceptConflictObservedStateRow with observationId', () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('CONFLICT_409');
      const confirmSpy = vi.spyOn(component.rowCoordinator, 'confirmConflictDraft');
      const acceptSpy = vi.spyOn(component.rowCoordinator, 'acceptConflictObservedState');

      component.onConfirmConflictDraftRow('obs-conflict-1');
      expect(confirmSpy).toHaveBeenCalledWith('obs-conflict-1');

      component.onAcceptConflictObservedStateRow('obs-conflict-1');
      expect(acceptSpy).toHaveBeenCalledWith('obs-conflict-1');
    });

    it('wires onAcceptObservedRowState with observationId', () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('UNKNOWN_OUTCOME_LOCKED');
      const acceptSpy = vi.spyOn(component.rowCoordinator, 'acceptObservedState');

      component.onAcceptObservedRowState('obs-unknown-1');
      expect(acceptSpy).toHaveBeenCalledWith('obs-unknown-1');
    });

    it('wires onFinishRowDraw to switch localRowMapMode to modify only when vertices >= 2', () => {
      component.localRowMapMode.set('draw-line');
      vi.spyOn(component.rowCoordinator, 'draftCanonical').mockReturnValue([
        { id: 'v1', lon: 106.0, lat: 10.0 },
      ]);
      component.onFinishRowDraw();
      expect(component.localRowMapMode()).toBe('draw-line');

      vi.spyOn(component.rowCoordinator, 'draftCanonical').mockReturnValue([
        { id: 'v1', lon: 106.0, lat: 10.0 },
        { id: 'v2', lon: 106.1, lat: 10.1 },
      ]);
      component.onFinishRowDraw();
      expect(component.localRowMapMode()).toBe('modify');
    });

    it('should call retryLoadDetail on onReloadRow when detailError is present on selected row', async () => {
      vi.spyOn(component.rowCoordinator, 'saveState').mockReturnValue('IDLE_PRISTINE');
      vi.spyOn(component.rowCoordinator, 'detailError').mockReturnValue('Error loading detail');
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue('row-1');
      const retryDetailSpy = vi
        .spyOn(component.rowCoordinator, 'retryLoadDetail')
        .mockResolvedValue(true);

      await component.onReloadRow();

      expect(retryDetailSpy).toHaveBeenCalled();
    });

    it('should forward onRetryLoadRows and onRetryLoadDetail to row coordinator', async () => {
      const retryRowsSpy = vi
        .spyOn(component.rowCoordinator, 'retryLoadRows')
        .mockResolvedValue(true);
      const retryDetailSpy = vi
        .spyOn(component.rowCoordinator, 'retryLoadDetail')
        .mockResolvedValue(true);

      await component.onRetryLoadRows();
      expect(retryRowsSpy).toHaveBeenCalled();

      await component.onRetryLoadDetail();
      expect(retryDetailSpy).toHaveBeenCalled();
    });

    it('wires onApplyManualRowCoordinate to edit or insert vertex', () => {
      vi.spyOn(component.rowCoordinator, 'draftCanonical').mockReturnValue([
        { id: 'v1', lon: 106.0, lat: 10.0 },
      ]);
      const editSpy = vi.spyOn(component.rowCoordinator, 'editVertex');
      const insertSpy = vi.spyOn(component.rowCoordinator, 'insertVertex');

      component.onApplyManualRowCoordinate({ index: 0, coordinate: [106.05, 10.05] });
      expect(editSpy).toHaveBeenCalledWith(0, [106.05, 10.05]);

      component.onApplyManualRowCoordinate({ index: 1, coordinate: [106.1, 10.1] });
      expect(insertSpy).toHaveBeenCalledWith(1, [106.1, 10.1]);
    });

    it('wires onDeleteManualRowVertex to delete vertex', () => {
      const deleteSpy = vi.spyOn(component.rowCoordinator, 'deleteVertex');
      component.onDeleteManualRowVertex(1);
      expect(deleteSpy).toHaveBeenCalledWith(1);
    });

    it('handles DELETE conflict when entity is absent on server: suppresses keep-draft, displays Accept Row Deletion, and settles safely without mutation replay', async () => {
      await selectParentZoneAndEstablishRows();
      component.activeTab.set('rows');
      fixture.detectChanges();

      const selectPromise = component.rowCoordinator.selectRow('row-1');
      await drainMicrotasks();
      const detailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1');
      detailReq.flush({
        ...mockRow1,
        rowVersion: 'VER-DEL-1',
      });
      await selectPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.selectedRowDetail()).toBeTruthy();
      expect(component.rowCoordinator.mode()).toBe('VIEW');

      const deletePromise = component.rowCoordinator.deleteCurrentRow();
      await drainMicrotasks();

      const deleteReq = httpTesting.expectOne(
        (r) =>
          r.method === 'DELETE' &&
          r.url.startsWith('/api/orchards/orchard-1/zones/zone-1/rows/row-1'),
      );
      deleteReq.flush(
        { errorCode: 'Common.ConcurrencyConflict', message: 'Row modified by another user' },
        { status: 409, statusText: 'Conflict' },
      );
      await deletePromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.saveState()).toBe('CONFLICT_409');

      const reloadPromise = component.onReloadRow();
      await drainMicrotasks();

      const checkReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1');
      expect(checkReq.request.method).toBe('GET');
      checkReq.flush(
        { errorCode: 'PlantingRow.NotFound', message: 'Planting row not found' },
        { status: 404, statusText: 'Not Found' },
      );
      await reloadPromise;
      await drainMicrotasks();
      fixture.detectChanges();
      const obs = component.rowCoordinator.conflictObservation();
      expect(obs).toBeTruthy();
      expect(obs?.isAbsent).toBe(true);

      const keepDraftBtn = fixture.nativeElement.querySelector(
        '[data-testid="row-confirm-conflict-draft-btn"]',
      );
      expect(keepDraftBtn).toBeNull();

      const acceptBtn = fixture.nativeElement.querySelector(
        '[data-testid="row-accept-conflict-btn"]',
      );
      expect(acceptBtn).toBeTruthy();
      expect(acceptBtn.textContent).toContain('Accept Row Deletion');

      acceptBtn.click();
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.selectedRowDetail()).toBeNull();
      expect(component.rowCoordinator.selectedRowId()).toBeNull();
      expect(component.rowCoordinator.mode()).toBe('VIEW');
      expect(component.rowCoordinator.saveState()).toBe('IDLE_PRISTINE');

      httpTesting.expectNone({ method: 'DELETE' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'POST' });
    });

    it('handles UPDATE conflict when entity is present on server: enables keep-draft and adopts server row version without mutation replay', async () => {
      await selectParentZoneAndEstablishRows();
      component.activeTab.set('rows');
      fixture.detectChanges();

      const selectPromise = component.rowCoordinator.selectRow('row-1');
      await drainMicrotasks();
      const detailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1');
      detailReq.flush({
        ...mockRow1,
        rowVersion: 'VER-OLD',
      });
      await selectPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      const editResult = component.rowCoordinator.startEditing();
      expect(editResult).toBe(true);
      expect(component.rowCoordinator.mode()).toBe('EDIT');
      component.rowCoordinator.setFormRowName('Row 1 Confl');
      fixture.detectChanges();

      const savePromise = component.rowCoordinator.save();
      await drainMicrotasks();

      const putReq = httpTesting.expectOne({
        method: 'PUT',
        url: '/api/orchards/orchard-1/zones/zone-1/rows/row-1',
      });
      putReq.flush(
        { errorCode: 'Common.ConcurrencyConflict', message: 'Row modified by another user' },
        { status: 409, statusText: 'Conflict' },
      );
      await savePromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.saveState()).toBe('CONFLICT_409');

      const reloadPromise = component.onReloadRow();
      await drainMicrotasks();

      const checkReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1/rows/row-1');
      expect(checkReq.request.method).toBe('GET');
      checkReq.flush({
        ...mockRow1,
        rowVersion: 'VER-NEW-SRV',
      });
      await reloadPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.saveState()).toBe('CONFLICT_409');
      const obs = component.rowCoordinator.conflictObservation();
      expect(obs).toBeTruthy();
      expect(obs?.isAbsent).toBe(false);
      expect(obs?.latestDetail).toBeTruthy();

      const keepDraftBtn = fixture.nativeElement.querySelector(
        '[data-testid="row-confirm-conflict-draft-btn"]',
      );
      expect(keepDraftBtn).toBeTruthy();
      expect(keepDraftBtn.disabled).toBe(false);
      expect(keepDraftBtn.textContent).toContain('Keep My Draft & Adopt Version');

      keepDraftBtn.click();
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.rowCoordinator.mode()).toBe('EDIT');
      expect(component.rowCoordinator.rowVersion()).toBe('VER-NEW-SRV');
      expect(component.rowCoordinator.saveState()).toBe('EDITING_DIRTY');

      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'POST' });
    });
  });

  describe('Checkpoint J1: Routing, Navigation Events, and History Preservation', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
    });

    it('onTabChangeRequest should only request Router navigation and not mutate activeTab synchronously', () => {
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      component.activeTab.set('boundary');
      component.onTabChangeRequest('zones');

      expect(navigateSpy).toHaveBeenCalledWith(['/orchard/map'], {
        queryParams: { mode: 'zones' },
      });
      // Mode is NOT applied synchronously before Router navigation completes
      expect(component.activeTab()).toBe('boundary');
    });

    it('onTabChangeRequest should ignore request when target tab is already active', () => {
      const navigateSpy = vi.spyOn(router, 'navigate');

      component.activeTab.set('boundary');
      component.onTabChangeRequest('boundary');

      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('applyCommittedMode should increment transition revision, clear map validation, reset all 3 local modes to null, and update activeTab without mutating activeContextEpoch', () => {
      component.activeTab.set('boundary');
      component.localBoundaryMapMode.set('draw-exterior');
      component.localZoneMapMode.set('draw-exterior');
      component.localRowMapMode.set('draw-line');
      component.latestMapValidation.set({ isValid: true, errors: [], warnings: [] });

      const initialEpoch = component.activeContextEpoch();

      component.applyCommittedMode('zones');

      expect(component.activeTab()).toBe('zones');
      expect(component.localBoundaryMapMode()).toBeNull();
      expect(component.localZoneMapMode()).toBeNull();
      expect(component.localRowMapMode()).toBeNull();
      expect(component.latestMapValidation()).toBeNull();
      // activeContextEpoch must NOT be mutated during tab switch
      expect(component.activeContextEpoch()).toBe(initialEpoch);
    });

    it('applyCommittedMode should be a no-op when applied mode is identical to activeTab', () => {
      component.activeTab.set('boundary');
      component.localBoundaryMapMode.set('draw-exterior');

      component.applyCommittedMode('boundary');

      expect(component.localBoundaryMapMode()).toBe('draw-exterior');
    });

    it('Mutant 4 behavioral protection: applyCommittedMode resets localRowMapMode to null without touching activeContextEpoch', () => {
      component.activeTab.set('rows');
      component.localRowMapMode.set('draw-line');
      const epochBefore = component.activeContextEpoch();

      component.applyCommittedMode('zones');

      expect(component.localRowMapMode()).toBeNull();
      expect(component.activeContextEpoch()).toBe(epochBefore);
    });

    it('canTransition with targetMode matching activeTab should perform non-destructive full safety check without opening discard dialog', async () => {
      component.activeTab.set('zones');

      const canProceed = await component.canTransition('zones');

      expect(canProceed).toBe(true);
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('canTransition with targetMode matching activeTab should return false when workspace is unsafe without opening dialog or discarding draft', async () => {
      component.activeTab.set('zones');
      mockIsReady.set(false);

      const canProceed = await component.canTransition('zones');

      expect(canProceed).toBe(false);
      expect(component.isDiscardDialogOpen()).toBe(false);
    });

    it('canTransition with different targetMode opens discard dialog when changes exist, and resolves to true after onConfirmDiscard', async () => {
      component.activeTab.set('boundary');

      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(component.hasUnsavedChanges()).toBe(true);

      const transitionPromise = component.canTransition('rows');
      expect(component.isDiscardDialogOpen()).toBe(true);

      await component.onConfirmDiscard();
      const result = await transitionPromise;

      expect(result).toBe(true);
      expect(component.isDiscardDialogOpen()).toBe(false);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('canTransition with different targetMode opens discard dialog and resolves to false after onCancelDiscard', async () => {
      component.activeTab.set('boundary');

      component.boundaryCoordinator.startEditing();
      component.onMapCoordinatesChange([
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ]);
      expect(component.hasUnsavedChanges()).toBe(true);

      const transitionPromise = component.canTransition('rows');
      expect(component.isDiscardDialogOpen()).toBe(true);

      component.onCancelDiscard();
      const result = await transitionPromise;

      expect(result).toBe(false);
      expect(component.isDiscardDialogOpen()).toBe(false);
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('NavigationCancel of a rejected router navigation must not settle an active local transition intent', async () => {
      component.activeTab.set('boundary');
      expect(component.hasUnsavedChanges()).toBe(false);

      let resolveDeferred!: () => void;
      const deferredPromise = new Promise<void>((resolve) => {
        resolveDeferred = resolve;
      });

      // 1. Clean async transition starts, holding local token with activeNavigationId = null
      const started = component.requestTransitionWithSafety(() => deferredPromise);
      expect(started).toBe(true);

      // 2. An external/router navigation is attempted while local intent is pending
      const canProceed = await component.canTransition({ targetMode: 'zones', navigationId: 101 });
      // Safety check correctly rejects the router navigation because local token is held
      expect(canProceed).toBe(false);

      // 3. Router attempts navigation which gets rejected by canActivate guard, emitting NavigationCancel
      router.resetConfig([
        {
          path: 'orchard/map',
          canActivate: [() => false],
          component: OrchardMapWorkspaceComponent,
        },
      ]);
      const navSuccess = await router.navigateByUrl('/orchard/map?mode=zones');
      expect(navSuccess).toBe(false);
      fixture.detectChanges();

      // 4. Verification: Local intent's reservation token must NOT have been released!
      // Attempting to start editing boundary must remain blocked (isEditing returns false)
      component.onStartEditBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.isCurrentModeEditing()).toBe(false);

      // 5. Clean up deferred promise
      resolveDeferred();
      await deferredPromise;
      await drainMicrotasks();

      // After promise resolution, editing can now be started
      component.onStartEditBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.isCurrentModeEditing()).toBe(true);
    });
  });

  describe('Step J2: Controlled Layer Visibility Pipeline, Active Edit Lock & Legend', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
    });

    it('should initialize layer preferences to true and allow toggling when not editing', () => {
      expect(component.selectedLayers()).toEqual(['boundary', 'zones', 'rows']);
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      expect(component.effectiveShowRows()).toBe(true);
      expect(component.isBoundaryToggleDisabled()).toBe(false);
      expect(component.isZoneToggleDisabled()).toBe(false);
      expect(component.isRowToggleDisabled()).toBe(false);

      // Toggle boundary
      component.onBoundaryToggle();
      expect(component.selectedLayers().includes('boundary')).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);

      // Toggle zones
      component.onZonesToggle();
      expect(component.selectedLayers().includes('zones')).toBe(false);
      expect(component.effectiveShowZones()).toBe(false);

      // Toggle rows
      component.onRowsToggle();
      expect(component.selectedLayers().includes('rows')).toBe(false);
      expect(component.effectiveShowRows()).toBe(false);

      // Toggle back
      component.onBoundaryToggle();
      component.onZonesToggle();
      component.onRowsToggle();
      expect(component.selectedLayers()).toEqual(['boundary', 'zones', 'rows']);
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      expect(component.effectiveShowRows()).toBe(true);
    });

    it('should enforce active edit invariant: hidden-before-edit -> start edit forces effective visibility and locks toggle -> cancel restores preference', () => {
      // 1. User hides boundary layer prior to editing
      component.onSelectedLayersChange(['zones', 'rows']);
      expect(component.selectedLayers().includes('boundary')).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.isBoundaryToggleDisabled()).toBe(false);

      // 2. Start boundary editing
      component.activeTab.set('boundary');
      component.onStartEditBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);

      // 3. Invariant: effective visibility forced to true and toggle is disabled
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.isBoundaryToggleDisabled()).toBe(true);

      // 4. Invoking toggle while disabled must NOT change user preference
      component.onBoundaryToggle();
      expect(component.selectedLayers().includes('boundary')).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(true);

      // 5. Cancel editing restores user preference
      component.onCancelBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.isBoundaryToggleDisabled()).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.selectedLayers().includes('boundary')).toBe(false);
    });

    it('should lock zone toggle when zone coordinator is editing or dirty', () => {
      component.onSelectedLayersChange(['boundary', 'rows']);
      expect(component.effectiveShowZones()).toBe(false);

      // Start create zone
      component.activeTab.set('zones');
      component.onStartCreateZone();
      expect(component.zoneCoordinator.isEditing()).toBe(true);
      expect(component.isZoneEditing()).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      expect(component.isZoneToggleDisabled()).toBe(true);

      // Toggle attempted while editing is ignored
      component.onZonesToggle();
      expect(component.selectedLayers().includes('zones')).toBe(false);

      // Cancel zone edit
      component.onCancelZone();
      expect(component.zoneCoordinator.isEditing()).toBe(false);
      expect(component.isZoneToggleDisabled()).toBe(false);
      expect(component.effectiveShowZones()).toBe(false);
    });

    it('should lock row toggle when row coordinator is editing or dirty', async () => {
      await selectParentZoneAndEstablishRows('orchard-1', 'zone-1');

      component.onSelectedLayersChange(['boundary', 'zones']);
      expect(component.effectiveShowRows()).toBe(false);

      // Start create row
      component.activeTab.set('rows');
      component.onStartCreateRow();
      expect(component.rowCoordinator.isEditing()).toBe(true);
      expect(component.isRowEditing()).toBe(true);
      expect(component.effectiveShowRows()).toBe(true);
      expect(component.isRowToggleDisabled()).toBe(true);

      // Toggle attempted while editing is ignored
      component.onRowsToggle();
      expect(component.selectedLayers().includes('rows')).toBe(false);

      // Cancel row edit
      component.onCancelRow();
      expect(component.rowCoordinator.isEditing()).toBe(false);
      expect(component.isRowToggleDisabled()).toBe(false);
      expect(component.effectiveShowRows()).toBe(false);
    });

    it('should not emit HTTP requests and should preserve selections on layer toggle', () => {
      const initialZoneId = component.zoneCoordinator.selectedZoneId();
      const initialRowId = component.rowCoordinator.selectedRowId();

      // Toggle layers multiple times
      component.onBoundaryToggle();
      component.onZonesToggle();
      component.onRowsToggle();
      component.onLegendToggle();
      fixture.detectChanges();

      // Zero HTTP requests emitted
      httpTesting.expectNone(() => true);

      // Selections preserved
      expect(component.zoneCoordinator.selectedZoneId()).toBe(initialZoneId);
      expect(component.rowCoordinator.selectedRowId()).toBe(initialRowId);
      expect(component.selectedLayers()).toEqual([]);
      expect(component.isLegendOpen()).toBe(true);
    });

    it('should open and close legend synchronously in rendered shell DOM with parent and child states aligned', () => {
      const legendBtn = fixture.nativeElement.querySelector('button[aria-label*="legend" i]');
      expect(legendBtn).toBeTruthy();

      // Initially closed
      expect(component.isLegendOpen()).toBe(false);
      expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeNull();

      // 1. Click legend button in DOM
      legendBtn.click();
      fixture.detectChanges();

      const mapEditor = fixture.debugElement.query(
        By.directive(MapEditorComponent),
      ).componentInstance;
      expect({
        parent: component.isLegendOpen(),
        child: mapEditor.isLegendOpen(),
        legend: Boolean(fixture.nativeElement.querySelector('.map-legend-panel')),
      }).toEqual({
        parent: true,
        child: true,
        legend: true,
      });

      // 2. Click legend button again in DOM
      legendBtn.click();
      fixture.detectChanges();

      expect({
        parent: component.isLegendOpen(),
        child: mapEditor.isLegendOpen(),
        legend: Boolean(fixture.nativeElement.querySelector('.map-legend-panel')),
      }).toEqual({
        parent: false,
        child: false,
        legend: false,
      });
    });

    it('should auto-collapse legend when opening contextual editor without closing or discarding editor', () => {
      const legendBtn = fixture.nativeElement.querySelector('button[aria-label*="legend" i]');
      expect(legendBtn).toBeTruthy();

      // Open legend via DOM click
      legendBtn.click();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(true);
      expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeTruthy();

      // Click actual rendered Expand panel button to open contextual editor side panel
      const expandPanelBtn = fixture.nativeElement.querySelector(
        'button[aria-label*="Expand panel" i]',
      );
      expect(expandPanelBtn).toBeTruthy();
      expandPanelBtn.click();
      fixture.detectChanges();

      // Map editor side panel is open, legend is auto-collapsed
      const mapEditor = fixture.debugElement.query(
        By.directive(MapEditorComponent),
      ).componentInstance;
      expect(mapEditor.isPanelOpen()).toBe(true);
      expect(component.isLegendOpen()).toBe(false);
      expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeNull();

      // Start boundary editing and make draft dirty
      component.activeTab.set('boundary');
      component.onStartEditBoundary();
      const dirtyCoords: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ];
      component.onMapCoordinatesChange(dirtyCoords);
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.canSave()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);

      // Re-opening legend while editor is dirty keeps draft, panel, and selections
      legendBtn.click();
      fixture.detectChanges();

      expect(component.isLegendOpen()).toBe(true);
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.canSave()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(mapEditor.isPanelOpen()).toBe(true);
      expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeTruthy();
      httpTesting.expectNone(() => true);
    });

    it('should toggle legend via button click and expose accessible aria-expanded and aria-label wiring', () => {
      const legendBtn = fixture.nativeElement.querySelector('button[aria-label*="legend" i]');
      expect(legendBtn).toBeTruthy();
      expect(legendBtn.getAttribute('aria-expanded')).toBe('false');

      // Click to open legend
      legendBtn.click();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(true);
      expect(legendBtn.getAttribute('aria-expanded')).toBe('true');

      // Click to close legend
      legendBtn.click();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(false);
      expect(legendBtn.getAttribute('aria-expanded')).toBe('false');
    });

    it('should disable zone layer option in rendered MultiSelect DOM during active edit and ignore clicks', async () => {
      component.activeTab.set('zones');
      component.onStartCreateZone();
      fixture.detectChanges();

      expect(component.isZoneToggleDisabled()).toBe(true);

      const multiSelectEl = fixture.nativeElement.querySelector(
        '[data-testid="map-layer-multiselect"]',
      );
      expect(multiSelectEl).toBeTruthy();
      if (!multiSelectEl) {
        throw new Error('Expected map-layer-multiselect element in DOM');
      }
      expect(multiSelectEl.classList.contains('min-h-[49px]')).toBe(true);
      expect(multiSelectEl.classList.contains('min-w-[49px]')).toBe(true);

      const mapEditorDebugEl = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugEl).toBeTruthy();
      if (
        !mapEditorDebugEl ||
        !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
      ) {
        throw new Error('Expected MapEditorComponent instance');
      }
      const mapEditor = mapEditorDebugEl.componentInstance;
      expect(mapEditor).toBeTruthy();
      const zoneOption = mapEditor.layerOptions().find((opt) => opt.value === 'zones');
      expect(zoneOption?.disabled).toBe(true);

      // Trigger click to open multiselect overlay panel
      const trigger =
        multiSelectEl.querySelector('.p-multiselect-label') ||
        multiSelectEl.querySelector('.p-multiselect') ||
        multiSelectEl;
      expect(trigger).toBeInstanceOf(HTMLElement);
      if (!(trigger instanceof HTMLElement)) {
        throw new Error('Expected HTMLElement trigger');
      }
      trigger.click();
      fixture.detectChanges();

      // Find overlay panel and option in DOM - non-null assertions required
      const overlay =
        document.querySelector('.p-multiselect-overlay') ||
        document.querySelector('.p-multiselect-panel') ||
        fixture.nativeElement.querySelector('.p-multiselect-overlay') ||
        fixture.nativeElement.querySelector('.p-multiselect-panel');
      expect(overlay).toBeTruthy();
      if (!overlay) {
        throw new Error('Expected MultiSelect overlay panel in DOM');
      }

      const zoneItem = overlay.querySelector(
        'li[aria-label="Phân vùng"], .p-multiselect-option[aria-label="Phân vùng"]',
      );
      expect(zoneItem).toBeTruthy();
      if (!zoneItem) {
        throw new Error('Expected Phân vùng option item in MultiSelect overlay');
      }

      // PrimeNG MultiSelect binds data-p-disabled on li and applies p-disabled class
      expect(zoneItem).toBeInstanceOf(HTMLElement);
      if (!(zoneItem instanceof HTMLElement)) {
        throw new Error('Expected HTMLElement zoneItem');
      }
      expect(zoneItem.getAttribute('data-p-disabled')).toBe('true');
      expect(zoneItem.classList.contains('p-disabled')).toBe(true);
      zoneItem.click();
      fixture.detectChanges();

      // Layer selection must remain unchanged and no HTTP requests fired
      expect(component.selectedLayers().includes('zones')).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      httpTesting.verify();

      // Cancel zone edit restores preference and unlocks option
      component.onCancelZone();
      fixture.detectChanges();
      expect(component.isZoneToggleDisabled()).toBe(false);
      const unlockedZoneOpt = mapEditor.layerOptions().find((opt) => opt.value === 'zones');
      expect(unlockedZoneOpt?.disabled).toBe(false);

      // Re-query live option from overlay (handle potential recreate or updated DOM)
      const currentOverlay =
        document.querySelector('.p-multiselect-overlay') ||
        document.querySelector('.p-multiselect-panel') ||
        fixture.nativeElement.querySelector('.p-multiselect-overlay') ||
        fixture.nativeElement.querySelector('.p-multiselect-panel');
      const liveZoneItem = currentOverlay?.querySelector(
        'li[aria-label="Phân vùng"], .p-multiselect-option[aria-label="Phân vùng"]',
      );
      expect(liveZoneItem).toBeTruthy();
      if (!liveZoneItem) {
        throw new Error('Expected Phân vùng option item in MultiSelect overlay after unlock');
      }

      expect(liveZoneItem.getAttribute('data-p-disabled')).toBe('false');
      expect(liveZoneItem.hasAttribute('data-p-disabled')).toBe(true);
      expect(liveZoneItem.classList.contains('p-disabled')).toBe(false);

      // Click live unlocked option toggles layer visibility without triggering draft or HTTP
      expect(liveZoneItem).toBeInstanceOf(HTMLElement);
      if (!(liveZoneItem instanceof HTMLElement)) {
        throw new Error('Expected HTMLElement liveZoneItem');
      }
      liveZoneItem.click();
      fixture.detectChanges();
      expect(component.selectedLayers().includes('zones')).toBe(false);
      expect(component.effectiveShowZones()).toBe(false);
      httpTesting.verify();

      // Re-query live option after toggle (element might be recreated by PrimeNG virtual list/template)
      const updatedOverlay =
        document.querySelector('.p-multiselect-overlay') ||
        document.querySelector('.p-multiselect-panel') ||
        fixture.nativeElement.querySelector('.p-multiselect-overlay') ||
        fixture.nativeElement.querySelector('.p-multiselect-panel');
      const toggleBackItem = updatedOverlay?.querySelector(
        'li[aria-label="Phân vùng"], .p-multiselect-option[aria-label="Phân vùng"]',
      );
      expect(toggleBackItem).toBeTruthy();
      if (!toggleBackItem) {
        throw new Error('Expected Phân vùng option item in MultiSelect overlay for toggle back');
      }
      expect(toggleBackItem.isConnected).toBe(true);

      // Toggle back on
      expect(toggleBackItem).toBeInstanceOf(HTMLElement);
      if (!(toggleBackItem instanceof HTMLElement)) {
        throw new Error('Expected HTMLElement toggleBackItem');
      }
      toggleBackItem.click();
      fixture.detectChanges();
      expect(component.selectedLayers().includes('zones')).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      httpTesting.verify();

      // Close overlay cleanly via real DOM event (Escape on active focus input per installed onKeyDown handler)
      const focusInput = multiSelectEl.querySelector('input[role="combobox"]');
      expect(focusInput).toBeTruthy();
      expect(focusInput).toBeInstanceOf(HTMLInputElement);
      if (!(focusInput instanceof HTMLInputElement)) {
        throw new Error('Expected focus input with role="combobox" in MultiSelect DOM');
      }
      expect(focusInput.getAttribute('aria-expanded')).toBe('true');
      const associatedListId = focusInput.getAttribute('aria-controls');
      expect(associatedListId).toBeTruthy();

      focusInput.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      // Assert public DOM contract: aria-expanded is false after close event
      expect(focusInput.getAttribute('aria-expanded')).toBe('false');

      // Re-query overlay associated with component / aria-controls
      const associatedListEl = associatedListId ? document.getElementById(associatedListId) : null;
      const associatedOverlayEl = associatedListEl
        ? associatedListEl.closest('.p-multiselect-overlay, .p-multiselect-panel')
        : null;

      if (associatedOverlayEl) {
        expect(
          !associatedOverlayEl.isConnected ||
            window.getComputedStyle(associatedOverlayEl).display === 'none',
        ).toBe(true);
      } else {
        expect(associatedListEl).toBeNull();
      }
    });

    it('should retain effective layer visibility during active edit 400 error and restore hidden preference on cancel', async () => {
      // 1. Hide boundary layer initially
      component.onSelectedLayersChange(['zones', 'rows']);
      expect(component.effectiveShowBoundary()).toBe(false);

      // 2. Start boundary editing -> active edit invariant forces effectiveShowBoundary to true
      component.onStartEditBoundary();
      const dirtyCoords: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ];
      component.onMapCoordinatesChange(dirtyCoords);
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.canSave()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.selectedLayers().includes('boundary')).toBe(false);

      // 3. Known validation error path (400 Bad Request): coordinator remains editing and unlocked
      const savePromise = component.onSaveBoundary();
      const saveReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(saveReq.request.method).toBe('POST');
      expect(saveReq.request.body).toEqual({
        boundary: {
          type: 'Polygon',
          coordinates: dirtyCoords,
        },
        rowVersion: 'AAAAAAAABBB=',
      });
      saveReq.flush(
        { status: 400, title: 'Bad Request', detail: 'Invalid polygon geometry' },
        { status: 400, statusText: 'Bad Request' },
      );
      await savePromise;
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isSaveLocked()).toBe(false);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.boundaryCoordinator.rowVersion()).toBe('AAAAAAAABBB=');
      expect(component.effectiveShowBoundary()).toBe(true);

      // 4. Cancel path safely restores hidden boundary preference
      component.onCancelBoundary();
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.selectedLayers().includes('boundary')).toBe(false);

      httpTesting.expectNone(() => true);
    });

    it('should lock boundary mutation on 500 UNKNOWN error, keep cancel locked, and restore hidden preference only after reconcile without replay mutation', async () => {
      // 1. Hide boundary layer initially
      component.onSelectedLayersChange(['zones', 'rows']);
      expect(component.effectiveShowBoundary()).toBe(false);

      // 2. Start boundary editing with dirty valid draft
      component.onStartEditBoundary();
      const dirtyCoords: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ];
      component.onMapCoordinatesChange(dirtyCoords);
      fixture.detectChanges();

      expect(component.boundaryCoordinator.canSave()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.effectiveShowBoundary()).toBe(true);

      // 3. Server crash / timeout (500) triggers UNKNOWN_OUTCOME_LOCKED
      const savePromise = component.onSaveBoundary();
      const saveReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(saveReq.request.method).toBe('POST');
      expect(saveReq.request.body).toEqual({
        boundary: {
          type: 'Polygon',
          coordinates: dirtyCoords,
        },
        rowVersion: 'AAAAAAAABBB=',
      });
      saveReq.flush(
        { message: 'Internal server error' },
        { status: 500, statusText: 'Server Error' },
      );
      await savePromise;
      fixture.detectChanges();

      expect(component.boundaryCoordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(component.boundaryCoordinator.isSaveLocked()).toBe(true);
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.boundaryCoordinator.rowVersion()).toBe('AAAAAAAABBB=');
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.isBoundaryToggleDisabled()).toBe(true);

      // 4. Cancel is locked (no-op) to preserve draft provenance and prevent data loss, does not emit mutation
      component.onCancelBoundary();
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isSaveLocked()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.effectiveShowBoundary()).toBe(true);
      httpTesting.expectNone(() => true);

      // 5. Reconcile via GET without replay mutation restores server state and hidden preference
      const reconcileCoords: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.1, 10.0],
          [106.1, 10.1],
          [106.0, 10.1],
          [106.0, 10.0],
        ],
      ];
      const reconcilePromise = component.boundaryCoordinator.reconcile();
      const getReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(getReq.request.method).toBe('GET');
      getReq.flush({
        orchardId: 'orchard-1',
        boundary: {
          type: 'Polygon',
          coordinates: reconcileCoords,
        },
        rowVersion: 'TOKEN_RECONCILED=',
      });
      const reconciled = await reconcilePromise;
      fixture.detectChanges();

      expect(reconciled).toBe(true);
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.boundaryCoordinator.isSaveLocked()).toBe(false);
      expect(component.boundaryCoordinator.canonicalCoordinates()).toEqual(reconcileCoords);
      expect(component.boundaryCoordinator.rowVersion()).toBe('TOKEN_RECONCILED=');
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.selectedLayers().includes('boundary')).toBe(false);

      // Verify no blind replay mutation request was made
      httpTesting.expectNone(() => true);
    });

    it('should restore hidden layer preference after successful boundary save safeend without extra HTTP calls', async () => {
      // 1. Hide boundary layer initially
      component.onSelectedLayersChange(['zones', 'rows']);
      expect(component.effectiveShowBoundary()).toBe(false);

      // 2. Start boundary editing with dirty valid draft
      component.onStartEditBoundary();
      const dirtyCoords: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ];
      component.onMapCoordinatesChange(dirtyCoords);
      fixture.detectChanges();

      expect(component.boundaryCoordinator.canSave()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(dirtyCoords);
      expect(component.effectiveShowBoundary()).toBe(true);

      // 3. Save successfully
      const savePromise = component.onSaveBoundary();
      const saveReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(saveReq.request.method).toBe('POST');
      expect(saveReq.request.body).toEqual({
        boundary: {
          type: 'Polygon',
          coordinates: dirtyCoords,
        },
        rowVersion: 'AAAAAAAABBB=',
      });
      saveReq.flush({
        orchardId: 'orchard-1',
        boundary: {
          type: 'Polygon',
          coordinates: dirtyCoords,
        },
        rowVersion: 'AAAAAAAADDD=',
      });
      await savePromise;
      fixture.detectChanges();

      // Safeend cleanly completes editing -> isEditing becomes false -> canonical updated -> effectiveShowBoundary restores to false
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.boundaryCoordinator.isSaveLocked()).toBe(false);
      expect(component.boundaryCoordinator.canonicalCoordinates()).toEqual(dirtyCoords);
      expect(component.boundaryCoordinator.rowVersion()).toBe('AAAAAAAADDD=');
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.selectedLayers().includes('boundary')).toBe(false);

      // No unexpected HTTP calls occurred
      httpTesting.expectNone(() => true);
    });
  });

  describe('Workspace Layout and Viewport Sizing Chain', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
    });

    it('should not render local workspace header row, avoiding duplicate topbar title', async () => {
      fixture.detectChanges();

      const navEl = fixture.nativeElement.querySelector('[data-testid="workspace-entity-nav"]');
      const boundaryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-boundary-btn"]',
      );
      const zoneSelector = fixture.nativeElement.querySelector(
        '[data-testid="workspace-zone-selector"]',
      );
      const headerEl = fixture.nativeElement.querySelector('.workspace-header');

      expect(navEl).toBeNull();
      expect(boundaryBtn).toBeNull();
      expect(zoneSelector).toBeNull();
      expect(headerEl).toBeNull();
    });

    it('should reactively lock admission when zone coordinator is not complete (bootstrap incomplete)', () => {
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(false);
      fixture.detectChanges();

      expect(component.isActionAdmissionLocked()).toBe(true);
    });

    it('should reactively transition PassThrough and admission lock through locked -> ready -> locked lifecycle', async () => {
      // 1. Initial State: Zones incomplete (locked) via public coordinator context reset
      component.zoneCoordinator.resetContext();
      fixture.detectChanges();

      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);
      expect(component.isActionAdmissionLocked()).toBe(true);
      expect(component.modeDockPt()).toEqual({
        pcToggleButton: {
          root: {
            'aria-disabled': 'true',
            tabindex: -1,
            class: 'min-h-[49px] min-w-[49px] flex items-center justify-center px-4',
          },
        },
      });

      // 2. Transition to Ready: Set context via public API and flush authoritative HTTP response
      const setContextPromise = component.zoneCoordinator.setContext('orchard-1');
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({
        items: [
          {
            id: 'zone-1',
            orchardId: 'orchard-1',
            zoneCode: 'Z-01',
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
            rowVersion: 'AAAAAAAACCC=',
          },
        ],
      });
      await setContextPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(true);
      expect(component.isActionAdmissionLocked()).toBe(false);

      // 3. Transition Back to Locked: Reset coordinator context
      component.zoneCoordinator.resetContext();
      fixture.detectChanges();

      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);
      expect(component.isActionAdmissionLocked()).toBe(true);
    });

    it('should wire isAdmissionLocked to boundary, zone, and row presenters through locked -> ready -> locked lifecycle', async () => {
      // 1. Boundary Tab - Locked initially
      component.activeTab.set('boundary');
      component.zoneCoordinator.resetContext();
      fixture.detectChanges();

      expect(component.isActionAdmissionLocked()).toBe(true);
      const boundaryEditBtn = fixture.nativeElement.querySelector(
        '[data-testid="boundary-start-edit-btn"]',
      );
      expect(boundaryEditBtn instanceof HTMLButtonElement).toBe(true);
      if (boundaryEditBtn instanceof HTMLButtonElement) {
        expect(boundaryEditBtn.disabled).toBe(true);
        boundaryEditBtn.click();
        fixture.detectChanges();
      }
      component.onStartEditBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(false);

      // Transition to Ready
      const setContextPromise = component.zoneCoordinator.setContext('orchard-1');
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({
        items: [
          {
            id: 'zone-1',
            orchardId: 'orchard-1',
            zoneCode: 'Z-01',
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
            rowVersion: 'AAAAAAAACCC=',
          },
        ],
      });
      await setContextPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.isActionAdmissionLocked()).toBe(false);
      const boundaryEditBtnReady = fixture.nativeElement.querySelector(
        '[data-testid="boundary-start-edit-btn"]',
      );
      expect(boundaryEditBtnReady instanceof HTMLButtonElement).toBe(true);
      if (boundaryEditBtnReady instanceof HTMLButtonElement) {
        expect(boundaryEditBtnReady.disabled).toBe(false);
        boundaryEditBtnReady.click();
        fixture.detectChanges();
      }
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      component.onCancelBoundary();
      fixture.detectChanges();

      // 2. Zone Tab - Ready then locked
      component.activeTab.set('zones');
      fixture.detectChanges();

      const zoneCreateBtn = fixture.nativeElement.querySelector(
        '[data-testid="zone-start-create-btn"]',
      );
      expect(zoneCreateBtn instanceof HTMLButtonElement).toBe(true);
      if (zoneCreateBtn instanceof HTMLButtonElement) {
        expect(zoneCreateBtn.disabled).toBe(false);
        zoneCreateBtn.click();
        fixture.detectChanges();
      }
      expect(component.zoneCoordinator.isEditing()).toBe(true);
      component.onCancelZone();
      fixture.detectChanges();

      // Transition Back to Locked
      component.zoneCoordinator.resetContext();
      fixture.detectChanges();

      expect(component.isActionAdmissionLocked()).toBe(true);
      const zoneCreateBtnLocked = fixture.nativeElement.querySelector(
        '[data-testid="zone-start-create-btn"]',
      );
      expect(zoneCreateBtnLocked instanceof HTMLButtonElement).toBe(true);
      if (zoneCreateBtnLocked instanceof HTMLButtonElement) {
        expect(zoneCreateBtnLocked.disabled).toBe(true);
        zoneCreateBtnLocked.click();
        fixture.detectChanges();
      }
      component.onStartCreateZone();
      expect(component.zoneCoordinator.isEditing()).toBe(false);

      // 3. Row Tab - Locked then ready
      component.activeTab.set('rows');
      fixture.detectChanges();

      const rowCreateBtn = fixture.nativeElement.querySelector(
        '[data-testid="row-start-create-btn"]',
      );
      expect(rowCreateBtn instanceof HTMLButtonElement).toBe(true);
      if (rowCreateBtn instanceof HTMLButtonElement) {
        expect(rowCreateBtn.disabled).toBe(true);
        rowCreateBtn.click();
        fixture.detectChanges();
      }
      component.onStartCreateRow();
      expect(component.rowCoordinator.isEditing()).toBe(false);

      // Transition Back to Ready: re-establish zone context and set row context
      const setZonesPromise = component.zoneCoordinator.setContext('orchard-1');
      await drainMicrotasks();
      const zonesReq2 = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq2.flush({
        items: [
          {
            id: 'zone-1',
            orchardId: 'orchard-1',
            zoneCode: 'Z-01',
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
            rowVersion: 'AAAAAAAACCC=',
          },
        ],
      });
      await setZonesPromise;
      await drainMicrotasks();

      const setRowContextPromise = component.rowCoordinator.setContext('orchard-1', 'zone-1');
      await drainMicrotasks();
      const rowsReq2 = httpTesting.expectOne((r) =>
        r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'),
      );
      expect(rowsReq2.request.method).toBe('GET');
      rowsReq2.flush({
        items: [mockRow1],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      const accepted = await setRowContextPromise;
      expect(accepted).toBe(true);
      expect(component.rowCoordinator.currentOrchardId()).toBe('orchard-1');
      expect(component.rowCoordinator.selectedZoneId()).toBe('zone-1');
      expect(component.rowCoordinator.rows().length).toBeGreaterThan(0);
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.isActionAdmissionLocked()).toBe(false);
      const rowCreateBtnReady = fixture.nativeElement.querySelector(
        '[data-testid="row-start-create-btn"]',
      );
      expect(rowCreateBtnReady instanceof HTMLButtonElement).toBe(true);
      if (rowCreateBtnReady instanceof HTMLButtonElement) {
        expect(rowCreateBtnReady.disabled).toBe(false);
        rowCreateBtnReady.click();
        fixture.detectChanges();
      }
      expect(component.rowCoordinator.isEditing()).toBe(true);
      component.onCancelRow();
      fixture.detectChanges();
      expect(component.rowCoordinator.isEditing()).toBe(false);

      // Transition Back to Locked: reset zone context and verify row actions locked
      component.zoneCoordinator.resetContext();
      fixture.detectChanges();
      expect(component.isActionAdmissionLocked()).toBe(true);
      const rowCreateBtnLockedAgain = fixture.nativeElement.querySelector(
        '[data-testid="row-start-create-btn"]',
      );
      expect(rowCreateBtnLockedAgain instanceof HTMLButtonElement).toBe(true);
      if (rowCreateBtnLockedAgain instanceof HTMLButtonElement) {
        expect(rowCreateBtnLockedAgain.disabled).toBe(true);
        rowCreateBtnLockedAgain.click();
        fixture.detectChanges();
      }
      component.onStartCreateRow();
      expect(component.rowCoordinator.isEditing()).toBe(false);
      httpTesting.expectNone((r) => r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'));
    });

    it('should render viewport sizing chain container hierarchy with responsive flex-fill carrier classes', () => {
      const container = fixture.nativeElement.querySelector('.workspace-container');
      const mapSection = fixture.nativeElement.querySelector('.workspace-map-section');
      const viewport = fixture.nativeElement.querySelector('.workspace-map-viewport');
      const mapEditor = fixture.nativeElement.querySelector('app-map-editor');

      expect(container).toBeTruthy();
      expect(mapSection).toBeTruthy();
      expect(viewport).toBeTruthy();
      expect(mapEditor).toBeTruthy();
      expect(viewport.contains(mapEditor)).toBe(true);
      expect(mapSection.contains(viewport)).toBe(true);
      expect(container.contains(mapSection)).toBe(true);

      // Viewport sizing chain carrier assertions
      expect(mapSection.classList.contains('flex-1')).toBe(true);
      expect(mapSection.classList.contains('min-h-0')).toBe(true);
      expect(viewport.classList.contains('flex-1')).toBe(true);
      expect(viewport.classList.contains('min-h-[400px]')).toBe(true);
      expect(viewport.classList.contains('md:min-h-[500px]')).toBe(true);
      expect(viewport.classList.contains('lg:min-h-[650px]')).toBe(true);
      expect(viewport.classList.contains('h-full')).toBe(true);

      expect(mapEditor.classList.contains('flex-1')).toBe(true);
      expect(mapEditor.classList.contains('w-full')).toBe(true);
      expect(mapEditor.classList.contains('h-full')).toBe(true);
      expect(mapEditor.classList.contains('min-h-0')).toBe(true);
    });
  });

  describe('R16/R17 Map Viewport Error Presentation State & Non-Destructive Retry', () => {
    it('should display error replacement overlay and mark map editor invisible and inert when zones/all returns HTTP 404', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.zoneCoordinator.allZonesError()).toBeTruthy();
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);
      expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeNull();

      const errorOverlay = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-state"]',
      );
      expect(errorOverlay).toBeTruthy();
      expect(errorOverlay.getAttribute('role')).toBe('alert');

      const errorTitle = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-title"]',
      );
      expect(errorTitle?.textContent?.trim()).toBe('Tải dữ liệu phân vùng thất bại');

      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(retryBtn instanceof HTMLButtonElement).toBe(true);
      if (retryBtn instanceof HTMLButtonElement) {
        expect(retryBtn.disabled).toBe(false);
        expect(retryBtn.textContent?.trim()).toContain('Thử lại tải phân vùng');
      }

      const viewport = fixture.nativeElement.querySelector('.workspace-map-viewport');
      const mapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(viewport.contains(mapEditor)).toBe(true);
      expect(viewport.contains(errorOverlay)).toBe(true);

      expect(mapEditor.classList.contains('invisible')).toBe(true);
      expect(mapEditor.getAttribute('inert')).not.toBeNull();
      expect(mapEditor.getAttribute('aria-hidden')).toBe('true');

      expect(component.isActionAdmissionLocked()).toBe(true);
      const startEditBtn = fixture.nativeElement.querySelector(
        '[data-testid="boundary-start-edit-btn"]',
      );
      expect(startEditBtn instanceof HTMLButtonElement).toBe(true);
      if (startEditBtn instanceof HTMLButtonElement) {
        expect(startEditBtn.disabled).toBe(true);
      }

      httpTesting.expectNone((r) => r.url.includes('/rows'));
    });

    it('should display pending loading overlay before initial zones response and maintain invisible/inert map', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      fixture.detectChanges();

      // While zones/all is in-flight on initial load
      expect(component.zoneCoordinator.isLoadingAllZones()).toBe(true);
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);
      expect(component.zoneCoordinator.allZonesError()).toBeNull();

      const loadingOverlay = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-loading-state"]',
      );
      expect(loadingOverlay).toBeTruthy();
      expect(loadingOverlay.getAttribute('role')).toBe('status');
      expect(loadingOverlay.getAttribute('aria-live')).toBe('polite');

      const loadingText = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-loading-text"]',
      );
      expect(loadingText?.textContent?.trim()).toBe('Đang xử lý...');

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();

      const mapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(mapEditor.classList.contains('invisible')).toBe(true);
      expect(mapEditor.getAttribute('inert')).not.toBeNull();
      expect(mapEditor.getAttribute('aria-hidden')).toBe('true');

      // Mode dock is disabled during pending initial collection
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);

      // When zones/all responds with 404, loading overlay transitions cleanly to error state
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeTruthy();
      expect(mapEditor.classList.contains('invisible')).toBe(true);
      expect(mapEditor.getAttribute('inert')).not.toBeNull();
      expect(mapEditor.getAttribute('aria-hidden')).toBe('true');
    });

    it('should restore map visibility and clear error state upon native retry button click with 200 items empty', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      const mapEditorDebugBefore = fixture.debugElement.query(By.directive(MapEditorComponent));
      const mapEditorBefore = mapEditorDebugBefore.nativeElement;
      const mapEditorComponentBefore = mapEditorDebugBefore.componentInstance;
      const mapViewportBefore = mapEditorBefore.querySelector('.map-viewport');
      const olViewportBefore = mapEditorBefore.querySelector('.ol-viewport');
      expect(mapEditorBefore).toBeTruthy();
      expect(olViewportBefore).toBeTruthy();

      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(retryBtn instanceof HTMLButtonElement).toBe(true);
      if (retryBtn instanceof HTMLButtonElement) {
        retryBtn.click();
      }
      await drainMicrotasks();

      // While retry request is in-flight: pending loading state is presented
      fixture.detectChanges();
      expect(component.zoneCoordinator.isLoadingAllZones()).toBe(true);
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);
      expect(component.zoneCoordinator.allZonesError()).toBeNull();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeTruthy();
      expect(
        fixture.nativeElement
          .querySelector('[data-testid="workspace-map-loading-text"]')
          ?.textContent?.trim(),
      ).toBe('Đang xử lý...');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();

      expect(mapEditorBefore.classList.contains('invisible')).toBe(true);
      expect(mapEditorBefore.getAttribute('inert')).not.toBeNull();
      expect(mapEditorBefore.getAttribute('aria-hidden')).toBe('true');

      const retryZonesBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-retry-zones-btn"]',
      );
      expect(retryZonesBtn).toBeNull();

      const retryReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(retryReq.request.method).toBe('GET');

      // Attempting another retry while pending does not issue another GET request
      await component.onRetryLoadZones();
      httpTesting.expectNone('/api/orchards/orchard-1/zones/all');

      retryReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.zoneCoordinator.allZonesError()).toBeNull();
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(true);
      expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);

      const errorOverlayAfter = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-state"]',
      );
      expect(errorOverlayAfter).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeNull();

      const mapEditorDebugAfter = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugAfter).toBeTruthy();
      expect(mapEditorDebugAfter.componentInstance).toBe(mapEditorComponentBefore);
      expect(mapEditorDebugAfter.nativeElement).toBe(mapEditorBefore);
      expect(mapEditorDebugAfter.nativeElement.querySelector('.map-viewport')).toBe(
        mapViewportBefore,
      );
      const olViewportAfter = mapEditorDebugAfter.nativeElement.querySelector('.ol-viewport');
      expect(olViewportAfter).toBeTruthy();
      expect(olViewportAfter).toBe(olViewportBefore);
      expect(mapEditorDebugAfter.nativeElement.classList.contains('invisible')).toBe(false);
      expect(mapEditorDebugAfter.nativeElement.getAttribute('inert')).toBeNull();
      expect(mapEditorDebugAfter.nativeElement.getAttribute('aria-hidden')).toBeNull();

      httpTesting.verify();
    });

    it('should restore map and populate zones upon retry with 200 containing zones fixture without recreating map instance', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      const mapEditorDebugBefore = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugBefore).toBeTruthy();
      const mapEditorBefore = mapEditorDebugBefore.nativeElement;
      const mapEditorComponentBefore = mapEditorDebugBefore.componentInstance;
      const mapViewportBefore = mapEditorBefore.querySelector('.map-viewport');
      const olViewportBefore = mapEditorBefore.querySelector('.ol-viewport');
      expect(olViewportBefore).toBeTruthy();

      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(retryBtn instanceof HTMLButtonElement).toBe(true);
      if (retryBtn instanceof HTMLButtonElement) {
        retryBtn.click();
      }
      await drainMicrotasks();

      const retryReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      retryReq.flush({
        items: [
          {
            id: 'zone-1',
            orchardId: 'orchard-1',
            zoneCode: 'Z-01',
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
            rowVersion: 'AAAAAAAACCC=',
          },
        ],
      });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.zoneCoordinator.allZonesError()).toBeNull();
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(true);
      expect(component.zoneCoordinator.allZones().length).toBe(1);

      const mapEditorDebugAfter = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugAfter).toBeTruthy();
      expect(mapEditorDebugAfter.componentInstance).toBe(mapEditorComponentBefore);
      expect(mapEditorDebugAfter.nativeElement).toBe(mapEditorBefore);
      expect(mapEditorDebugAfter.nativeElement.querySelector('.map-viewport')).toBe(
        mapViewportBefore,
      );
      const olViewportAfter = mapEditorDebugAfter.nativeElement.querySelector('.ol-viewport');
      expect(olViewportAfter).toBeTruthy();
      expect(olViewportAfter).toBe(olViewportBefore);
      expect(mapEditorDebugAfter.nativeElement.classList.contains('invisible')).toBe(false);
      expect(mapEditorDebugAfter.nativeElement.getAttribute('inert')).toBeNull();
      expect(mapEditorDebugAfter.nativeElement.getAttribute('aria-hidden')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();
    });

    it('should maintain error replacement overlay when retry request fails with HTTP 500 or 404', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      expect(zonesReq.request.method).toBe('GET');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeTruthy();

      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(retryBtn instanceof HTMLButtonElement).toBe(true);
      if (retryBtn instanceof HTMLButtonElement) {
        retryBtn.click();
      }
      await drainMicrotasks();

      const retryReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      retryReq.flush(
        { message: 'Server Error' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.zoneCoordinator.allZonesError()).toBeTruthy();
      expect(component.zoneCoordinator.isAllZonesComplete()).toBe(false);

      const errorOverlay = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-state"]',
      );
      expect(errorOverlay).toBeTruthy();

      const mapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(mapEditor.classList.contains('invisible')).toBe(true);
      expect(mapEditor.getAttribute('inert')).not.toBeNull();
      expect(mapEditor.getAttribute('aria-hidden')).toBe('true');
    });

    it('should preserve in-progress boundary editing draft and map component/DOM identity when zones error occurs and is retried', async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();

      expect(component.activeTab()).toBe('boundary');
      component.onStartEditBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);

      const draftCoords: PolygonCoordinates = [
        [
          [106.01, 10.01],
          [106.09, 10.01],
          [106.09, 10.09],
          [106.01, 10.09],
          [106.01, 10.01],
        ],
      ];
      component.boundaryCoordinator.updateCoordinates(draftCoords);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);

      const mapEditorDebugInitial = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugInitial).toBeTruthy();
      const initialMapEditorInstance = mapEditorDebugInitial.componentInstance;
      const initialMapEditorHost = mapEditorDebugInitial.nativeElement;
      const initialMapViewport = initialMapEditorHost.querySelector('.map-viewport');
      const initialOlViewport = initialMapEditorHost.querySelector('.ol-viewport');
      expect(initialOlViewport).toBeTruthy();

      const reloadPromise = component.onRetryLoadZones();
      await drainMicrotasks();
      const retryReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      retryReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await reloadPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeTruthy();

      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.displayCoordinates()).toEqual(draftCoords);

      const mapEditorDebugAtError = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugAtError).toBeTruthy();
      expect(mapEditorDebugAtError.componentInstance).toBe(initialMapEditorInstance);
      expect(mapEditorDebugAtError.nativeElement).toBe(initialMapEditorHost);
      expect(mapEditorDebugAtError.nativeElement.querySelector('.map-viewport')).toBe(
        initialMapViewport,
      );
      const olViewportAtError = mapEditorDebugAtError.nativeElement.querySelector('.ol-viewport');
      expect(olViewportAtError).toBeTruthy();
      expect(olViewportAtError).toBe(initialOlViewport);

      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(retryBtn instanceof HTMLButtonElement).toBe(true);
      if (retryBtn instanceof HTMLButtonElement) {
        retryBtn.click();
      }
      await drainMicrotasks();
      fixture.detectChanges();

      // During in-flight retry: pending loading overlay is visible, old error is hidden, draft & component identity preserved
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.displayCoordinates()).toEqual(draftCoords);

      const mapEditorDebugAtPending = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugAtPending).toBeTruthy();
      expect(mapEditorDebugAtPending.componentInstance).toBe(initialMapEditorInstance);
      expect(mapEditorDebugAtPending.nativeElement).toBe(initialMapEditorHost);
      expect(mapEditorDebugAtPending.nativeElement.querySelector('.map-viewport')).toBe(
        initialMapViewport,
      );
      const olViewportAtPending =
        mapEditorDebugAtPending.nativeElement.querySelector('.ol-viewport');
      expect(olViewportAtPending).toBeTruthy();
      expect(olViewportAtPending).toBe(initialOlViewport);

      const retryReq2 = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      retryReq2.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeNull();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.boundaryCoordinator.displayCoordinates()).toEqual(draftCoords);

      const mapEditorDebugAtSuccess = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDebugAtSuccess).toBeTruthy();
      expect(mapEditorDebugAtSuccess.componentInstance).toBe(initialMapEditorInstance);
      expect(mapEditorDebugAtSuccess.nativeElement).toBe(initialMapEditorHost);
      expect(mapEditorDebugAtSuccess.nativeElement.querySelector('.map-viewport')).toBe(
        initialMapViewport,
      );
      const olViewportAtSuccess =
        mapEditorDebugAtSuccess.nativeElement.querySelector('.ol-viewport');
      expect(olViewportAtSuccess).toBeTruthy();
      expect(olViewportAtSuccess).toBe(initialOlViewport);
      expect(mapEditorDebugAtSuccess.nativeElement.classList.contains('invisible')).toBe(false);
      expect(mapEditorDebugAtSuccess.nativeElement.getAttribute('inert')).toBeNull();
      expect(mapEditorDebugAtSuccess.nativeElement.getAttribute('aria-hidden')).toBeNull();
    });

    it('R21 UI cleanup regression: should not render local header or duplicate incomplete zones banner across ready, error, and pending states', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      expect(fixture.nativeElement.querySelector('.workspace-header')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Orchard ID');
      expect(fixture.nativeElement.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      fixture.detectChanges();

      // Pending zones state:
      expect(fixture.nativeElement.querySelector('.workspace-header')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Orchard ID');
      expect(fixture.nativeElement.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();

      // Error state: zones return 404
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.workspace-header')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Orchard ID');
      expect(fixture.nativeElement.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();

      // Central map error state is preserved with its retry button
      const mapErrorState = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-state"]',
      );
      expect(mapErrorState).toBeTruthy();
      const centralRetryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-map-error-retry-btn"]',
      );
      expect(centralRetryBtn instanceof HTMLButtonElement).toBe(true);

      // Trigger retry -> Pending state
      centralRetryBtn.click();
      await drainMicrotasks();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.workspace-header')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Orchard ID');
      expect(fixture.nativeElement.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeTruthy();

      // Ready state: flush 200 empty items
      const retryReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      retryReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.workspace-header')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Orchard ID');
      expect(fixture.nativeElement.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-error-state"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-map-loading-state"]'),
      ).toBeNull();
    });

    it('AC-W07 touch target regression: should configure modeDockPt with >=49px PassThrough across locked/unlocked states and apply min-h-[49px] min-w-[49px] to action buttons and dialogs', async () => {
      // 1. Initial State before bootstrap: mode dock is locked (zones incomplete)
      fixture.detectChanges();
      const ptLocked = component.modeDockPt();
      expect(ptLocked.pcToggleButton.root.class).toContain('min-h-[49px]');
      expect(ptLocked.pcToggleButton.root.class).toContain('min-w-[49px]');
      expect(ptLocked.pcToggleButton.root['aria-disabled']).toBe('true');
      expect(ptLocked.pcToggleButton.root.tabindex).toBe(-1);

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-boundary-btn"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-zone-selector"]'),
      ).toBeNull();

      // Complete bootstrap sequence
      await flushColdBootstrapSequence();
      fixture.detectChanges();

      // Unlocked State after bootstrap: mode dock is unlocked
      const ptUnlocked = component.modeDockPt();
      expect(ptUnlocked.pcToggleButton.root.class).toContain('min-h-[49px]');
      expect(ptUnlocked.pcToggleButton.root.class).toContain('min-w-[49px]');
      expect(ptUnlocked.pcToggleButton.root['aria-disabled']).toBe('false');
      expect(ptUnlocked.pcToggleButton.root.tabindex).toBe(0);

      // 2. Discard confirmation dialog touch target buttons
      component.isDiscardDialogOpen.set(true);
      fixture.detectChanges();
      const discardCancelBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-discard-cancel-btn"]',
      );
      const discardConfirmBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-discard-confirm-btn"]',
      );
      expect(discardCancelBtn).toBeTruthy();
      expect(discardCancelBtn.classList.contains('min-h-[49px]')).toBe(true);
      expect(discardCancelBtn.classList.contains('min-w-[49px]')).toBe(true);
      expect(discardConfirmBtn).toBeTruthy();
      expect(discardConfirmBtn.classList.contains('min-h-[49px]')).toBe(true);
      expect(discardConfirmBtn.classList.contains('min-w-[49px]')).toBe(true);

      // 3. Delete row confirmation dialog touch target buttons
      component.isDiscardDialogOpen.set(false);
      component.isDeleteRowDialogOpen.set(true);
      fixture.detectChanges();
      const deleteRowCancelBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-delete-row-cancel-btn"]',
      );
      const deleteRowConfirmBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-delete-row-confirm-btn"]',
      );
      expect(deleteRowCancelBtn).toBeTruthy();
      expect(deleteRowCancelBtn.classList.contains('min-h-[49px]')).toBe(true);
      expect(deleteRowCancelBtn.classList.contains('min-w-[49px]')).toBe(true);
      expect(deleteRowConfirmBtn).toBeTruthy();
      expect(deleteRowConfirmBtn.classList.contains('min-h-[49px]')).toBe(true);
      expect(deleteRowConfirmBtn.classList.contains('min-w-[49px]')).toBe(true);
    });

    describe('Delta UX: Route-Owned Intent, Guarded Router Harness & Authoritative Child Creation', () => {
      let harness: RouterTestingHarness;

      beforeEach(async () => {
        if (fixture) {
          fixture.destroy();
        }
        TestBed.resetTestingModule();

        mockOrchardId.set('orchard-1');
        mockIsLoading.set(false);
        mockIsError.set(false);
        mockIsReady.set(true);
        mockSessionState.set('authenticated');
        mockCurrentRole.set('OrchardOwner');
        mockSessionEpoch.set(1);

        await TestBed.configureTestingModule({
          imports: [OrchardMapWorkspaceComponent],
          providers: [
            provideTranslateService(),
            provideHttpClient(),
            provideHttpClientTesting(),
            provideRouter(
              [
                {
                  path: 'orchard/map',
                  component: OrchardMapWorkspaceComponent,
                  canActivate: [workspaceQueryTransitionGuard],
                  canDeactivate: [workspaceCanDeactivateGuard],
                  runGuardsAndResolvers: 'always',
                },
              ],
              withRouterConfig({ canceledNavigationResolution: 'computed' }),
            ),
            WorkspaceTransitionGate,
            { provide: OrchardContextService, useValue: mockContextService },
            { provide: AuthService, useValue: mockAuthService },
          ],
        }).compileComponents();

        httpTesting = TestBed.inject(HttpTestingController);
        parentGate = TestBed.inject(WorkspaceTransitionGate);
        router = TestBed.inject(Router);
        translateService = TestBed.inject(TranslateService);
        translateService.setTranslation('vi', {
          Boundary: 'Ranh giới',
          Zones: 'Phân vùng',
          'Planting Rows': 'Luống cây',
          'Failed to load zones': 'Tải dữ liệu phân vùng thất bại',
          'Retry Loading Zones': 'Thử lại tải phân vùng',
          'Loading...': 'Đang xử lý...',
        });
        translateService.use('vi');

        harness = await RouterTestingHarness.create();
        component = await harness.navigateByUrl(
          '/orchard/map?mode=boundary',
          OrchardMapWorkspaceComponent,
        );
        await flushColdBootstrapSequence();
      });

      it('should manage MultiSelect layer visibility and enforce invisible edit protection', () => {
        // Default state: boundary, zones, rows selected
        expect(component.selectedLayers()).toEqual(['boundary', 'zones', 'rows']);
        expect(component.effectiveShowBoundary()).toBe(true);
        expect(component.effectiveShowZones()).toBe(true);
        expect(component.effectiveShowRows()).toBe(true);

        // Deselect boundary
        component.onSelectedLayersChange(['zones', 'rows']);
        harness.detectChanges();
        expect(component.selectedLayers()).toEqual(['zones', 'rows']);
        expect(component.effectiveShowBoundary()).toBe(false);

        // Invisible edit protection: when editing boundary, effectiveShowBoundary is true even if deselected
        component.activeTab.set('boundary');
        component.onStartEditBoundary();
        harness.detectChanges();
        expect(component.boundaryCoordinator.isEditing()).toBe(true);
        expect(component.effectiveShowBoundary()).toBe(true);

        // Cancelling edit restores false
        component.onCancelBoundary();
        harness.detectChanges();
        expect(component.boundaryCoordinator.isEditing()).toBe(false);
        expect(component.effectiveShowBoundary()).toBe(false);
      });

      it('should handle map click selections strictly in read-only mode without triggering edit or mutation', async () => {
        const boundarySpy = vi.spyOn(component.boundaryCoordinator, 'startEditing');
        const zoneEditSpy = vi.spyOn(component.zoneCoordinator, 'startEditing');
        const zoneCreateSpy = vi.spyOn(component.zoneCoordinator, 'startCreate');
        const rowEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');

        // Click Boundary from canvas
        component.onMapBoundarySelect();
        await drainMicrotasks();
        harness.detectChanges();
        expect(boundarySpy).not.toHaveBeenCalled();

        // Click Zone from canvas
        const navEndZonePromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.onMapZoneSelect('zone-1');
        await navEndZonePromise;
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        const rowsReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows?pageNumber=1&pageSize=20',
        );
        expect(rowsReq.request.method).toBe('GET');
        rowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(zoneEditSpy).not.toHaveBeenCalled();
        expect(zoneCreateSpy).not.toHaveBeenCalled();

        // Click Row from canvas
        component.onMapRowSelect('row-1');
        await drainMicrotasks();
        harness.detectChanges();
        expect(rowEditSpy).not.toHaveBeenCalled();
      });

      it('R39: should open read-only contextual panel upon map-origin selection via rendered MapEditor output binding across Boundary, Zone, and Row modes, and re-open when clicking already selected entity with panel closed', async () => {
        // Start in boundary mode via router with side panel closed
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'boundary' } });
        await drainMicrotasks();
        component.isPanelOpen.set(false);
        harness.detectChanges();

        const workspaceDe = harness.fixture.debugElement.query(
          By.directive(OrchardMapWorkspaceComponent),
        );
        expect(workspaceDe).toBeTruthy();
        expect(workspaceDe.componentInstance).toBe(component);

        const mapEditorDebugEl = harness.fixture.debugElement.query(
          By.directive(MapEditorComponent),
        );
        expect(mapEditorDebugEl).toBeTruthy();
        if (
          !mapEditorDebugEl ||
          !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
        ) {
          throw new Error('Expected MapEditorComponent instance in routed tree');
        }
        const mapEditor = mapEditorDebugEl.componentInstance;
        expect(mapEditor.isPanelOpen()).toBe(false);
        expect(component.isPanelOpen()).toBe(false);

        const panelColumn = harness.fixture.nativeElement.querySelector('.panel-column');
        expect(panelColumn).toBeTruthy();
        expect(panelColumn?.classList.contains('panel-closed')).toBe(true);

        // 1. Cross-mode map selection: from boundary mode, click Zone on map via MapEditor output binding
        const navEndZonePromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        mapEditor.zoneSelect.emit('zone-1');
        await navEndZonePromise;
        await drainMicrotasks();

        // While zone detail is in-flight, panel must remain closed
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        const mockZone1Coordinates: PolygonCoordinates = [
          [
            [106.0, 10.0],
            [106.05, 10.0],
            [106.05, 10.05],
            [106.0, 10.05],
            [106.0, 10.0],
          ],
        ];

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: mockZone1Coordinates },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        // While rows metadata is in-flight, panel must still remain closed
        expect(component.isPanelOpen()).toBe(false);

        const mockRow1: PlantingRowDto = {
          id: 'row-1',
          zoneId: 'zone-1',
          rowCode: 'R-01',
          rowName: 'Row One',
          rowVersion: 'AAAA',
          rowLineGeometry: {
            type: 'LineString',
            coordinates: [
              [106.68, 10.77],
              [106.69, 10.78],
            ],
          },
        };

        const rowsReq = httpTesting.expectOne((r) =>
          r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'),
        );
        expect(rowsReq.request.method).toBe('GET');
        rowsReq.flush({
          items: [mockRow1],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();
        harness.detectChanges();

        // Assert: Mode is zones, zone-1 is selected, read-only view mode, panel is open, zone presenter rendered
        expect(component.activeTab()).toBe('zones');
        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(component.zoneCoordinator.isEditing()).toBe(false);
        expect(component.zoneCoordinator.mode()).toBe('VIEW');
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);
        expect(panelColumn?.classList.contains('panel-open')).toBe(true);
        expect(panelColumn?.getAttribute('inert')).toBeNull();
        expect(harness.fixture.nativeElement.querySelector('app-zone-panel')).not.toBeNull();

        // 2. Same-mode re-selection via actual OpenLayers singleclick event on the selected zone
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);
        expect(panelColumn?.classList.contains('panel-closed')).toBe(true);

        const map = Reflect.get(mapEditor, 'mapInstance');
        expect(map).toBeInstanceOf(OlMap);
        if (!(map instanceof OlMap)) {
          throw new Error('Expected OpenLayers Map instance');
        }
        map.setSize([800, 600]);

        // Prove production-created duplicate features exist with identical geometry and area before click
        const vectorSource = mapEditor.getVectorLayer()?.getSource();
        expect(vectorSource).toBeTruthy();
        const vectorFeatures = vectorSource?.getFeatures() ?? [];
        expect(vectorFeatures.length).toBeGreaterThan(0);
        const vectorGeom = vectorFeatures[0].getGeometry();
        expect(vectorGeom).toBeInstanceOf(Polygon);
        if (!(vectorGeom instanceof Polygon)) {
          throw new Error('Expected Polygon in vectorSource');
        }

        const completeSource = mapEditor.getCompleteZonesSource();
        expect(completeSource).toBeTruthy();
        const zoneFeature = completeSource?.getFeatureById('zone-1');
        expect(zoneFeature).toBeTruthy();
        const zoneGeom = zoneFeature?.getGeometry();
        expect(zoneGeom).toBeInstanceOf(Polygon);
        if (!(zoneGeom instanceof Polygon)) {
          throw new Error('Expected Polygon geometry for complete zone-1');
        }

        // Both features are present and share the exact same area
        expect(Math.abs(vectorGeom.getArea() - zoneGeom.getArea())).toBeLessThan(0.001);

        map.getView().fit(zoneGeom.getExtent(), { size: [800, 600] });
        map.renderSync();

        const interiorCoord = zoneGeom.getInteriorPoint().getCoordinates();
        const clickPixel = map.getPixelFromCoordinate(interiorCoord);
        expect(clickPixel).toBeTruthy();

        // Verify production hit-detection resolves expected non-empty ID 'zone-1' despite duplicate canonical coordinates in vectorSource
        const findHit = Reflect.get(mapEditor, 'findTopFeatureAtPixel');
        if (typeof findHit === 'function') {
          const hit = findHit.call(mapEditor, clickPixel);
          expect(hit).toBeTruthy();
          if (hit && typeof hit === 'object' && 'type' in hit && 'id' in hit) {
            expect(hit.type).toBe('zone');
            expect(hit.id).toBe('zone-1');
          }
        }

        // Dispatch actual singleclick event through OpenLayers map listener
        const singleClickEvent = new MapBrowserEvent(
          'singleclick',
          map,
          new PointerEvent('pointerdown'),
        );
        singleClickEvent.coordinate = interiorCoord;
        singleClickEvent.pixel = clickPixel;
        map.dispatchEvent(singleClickEvent);

        await drainMicrotasks();
        harness.detectChanges();

        // Panel must re-open in read-only mode for the already-selected entity via the real map click path
        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(component.zoneCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);
        expect(panelColumn?.classList.contains('panel-open')).toBe(true);
        expect(panelColumn?.getAttribute('inert')).toBeNull();

        // 3. Cross-mode map selection: from zones mode, click Row on map via MapEditor output binding
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);

        const navEndRowPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=rows');
        mapEditor.rowSelect.emit('row-1');
        await navEndRowPromise;
        await drainMicrotasks();

        // While row detail is in-flight, panel must remain closed
        expect(component.isPanelOpen()).toBe(false);

        const rowDetailReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows/row-1',
        );
        expect(rowDetailReq.request.method).toBe('GET');
        rowDetailReq.flush(mockRow1);
        await drainMicrotasks();
        harness.detectChanges();

        // Assert: Mode is rows, row-1 is selected, read-only, row presenter rendered in external workspace panel
        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.selectedRowId()).toBe('row-1');
        expect(component.rowCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);

        const rowPanelAside = harness.fixture.nativeElement.querySelector('.workspace-row-panel');
        expect(rowPanelAside).not.toBeNull();
        const rowPresenter = rowPanelAside?.querySelector('app-row-panel');
        expect(rowPresenter).not.toBeNull();
        expect(rowPresenter?.textContent).toContain('Row One');
        expect(rowPresenter?.textContent).not.toContain('R-01');

        // And verify no internal side panel is opened inside app-map-editor in row mode
        expect(
          harness.fixture.nativeElement.querySelector('app-map-editor .panel-column'),
        ).toBeNull();

        // 4. Same-mode re-selection: close panel while row-1 is selected in rows mode, then click row-1 again on map
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);

        mapEditor.rowSelect.emit('row-1');
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.selectedRowId()).toBe('row-1');
        expect(component.rowCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(rowPanelAside?.querySelector('app-row-panel')).not.toBeNull();
        expect(
          harness.fixture.nativeElement.querySelector('app-map-editor .panel-column'),
        ).toBeNull();

        // 5. Cross-mode map selection: from rows mode, click Boundary on map via MapEditor output binding
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);

        const navEndBoundaryPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard/map?mode=boundary',
        );
        mapEditor.boundarySelect.emit();
        await navEndBoundaryPromise;
        await drainMicrotasks();
        harness.detectChanges();

        // Assert: Mode is boundary, boundary presenter rendered, read-only, panel is open
        expect(component.activeTab()).toBe('boundary');
        expect(component.boundaryCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);
        const boundaryPanelColumn = harness.fixture.nativeElement.querySelector(
          'app-map-editor .panel-column',
        );
        expect(boundaryPanelColumn).not.toBeNull();
        expect(boundaryPanelColumn?.classList.contains('panel-open')).toBe(true);
        expect(harness.fixture.nativeElement.querySelector('app-boundary-panel')).not.toBeNull();
        expect(harness.fixture.nativeElement.querySelector('.workspace-row-panel')).toBeNull();

        // 6. Same-mode re-selection: close panel while in boundary mode, then click boundary again on map
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);

        mapEditor.boundarySelect.emit();
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('boundary');
        expect(component.boundaryCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);
        expect(boundaryPanelColumn?.classList.contains('panel-open')).toBe(true);
      });

      it('R39: should NOT open side panel on actual hover, layer visibility toggle, or header quick-selection', async () => {
        // Start in zones mode via router with panel closed
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'zones' } });
        await drainMicrotasks();
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.activeTab()).toBe('zones');
        expect(component.isPanelOpen()).toBe(false);

        const mapEditorDebugEl = harness.fixture.debugElement.query(
          By.directive(MapEditorComponent),
        );
        expect(mapEditorDebugEl).toBeTruthy();
        if (
          !mapEditorDebugEl ||
          !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
        ) {
          throw new Error('Expected MapEditorComponent instance in routed tree');
        }
        const mapEditor = mapEditorDebugEl.componentInstance;
        expect(mapEditor.isPanelOpen()).toBe(false);

        // 1. Actual hover path on rendered completeZones geometry: prove hit winner without opening panel or changing selection
        const initialSelectedZoneId = component.zoneCoordinator.selectedZoneId();
        const completeLayer = mapEditor.getCompleteZonesLayer();
        expect(completeLayer).toBeDefined();
        const completeFeature = mapEditor.getCompleteZonesSource()?.getFeatureById('zone-1');
        expect(completeFeature).toBeTruthy();
        const geom = completeFeature?.getGeometry();
        expect(geom).toBeInstanceOf(Polygon);
        if (!(geom instanceof Polygon)) {
          throw new Error('Expected Polygon geometry for complete zone-1');
        }

        const map = Reflect.get(mapEditor, 'mapInstance');
        expect(map).toBeInstanceOf(OlMap);
        if (!(map instanceof OlMap)) {
          throw new Error('Expected OpenLayers Map instance');
        }
        map.setSize([800, 600]);
        map.getView().fit(geom.getExtent(), { size: [800, 600] });
        map.renderSync();

        const interiorCoord = geom.getInteriorPoint().getCoordinates();
        const hoverPixel = map.getPixelFromCoordinate(interiorCoord);
        expect(hoverPixel).toBeTruthy();

        mapEditor.handleMapPointerMove({ pixel: hoverPixel });
        harness.detectChanges();

        const hoverWinner = Reflect.get(mapEditor, 'currentHoverWinner');
        expect(hoverWinner).toBeTruthy();
        if (
          hoverWinner &&
          typeof hoverWinner === 'object' &&
          'type' in hoverWinner &&
          'id' in hoverWinner
        ) {
          expect(hoverWinner.type).toBe('zone');
          expect(hoverWinner.id).toBe('zone-1');
        } else {
          throw new Error('Expected valid currentHoverWinner record');
        }

        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);
        expect(component.zoneCoordinator.selectedZoneId()).toBe(initialSelectedZoneId);

        // 2. Layer visibility toggle must NOT open panel
        component.onSelectedLayersChange(['boundary']);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        component.onSelectedLayersChange(['boundary', 'zones', 'rows']);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        // 3. Header quick-selection for boundary must NOT open panel
        const navEndHeaderBoundary = expectExactNavigation(
          NavigationEnd,
          '/orchard/map?mode=boundary',
        );
        component.onSelectBoundaryFromHeader();
        await navEndHeaderBoundary;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('boundary');
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        // 4. Header quick-selection for zone must NOT open panel
        const navEndHeaderZone = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.onSelectZoneFromHeader('zone-1');
        await navEndHeaderZone;
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        const rowsReq = httpTesting.expectOne((r) =>
          r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'),
        );
        expect(rowsReq.request.method).toBe('GET');
        rowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('zones');
        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);
      });

      it('R39: should NOT open side panel when map-origin zone selection encounters HTTP failure', async () => {
        // Start in boundary mode via router with side panel closed
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'boundary' } });
        await drainMicrotasks();
        component.isPanelOpen.set(false);
        harness.detectChanges();

        const mapEditorDebugEl = harness.fixture.debugElement.query(
          By.directive(MapEditorComponent),
        );
        if (
          !mapEditorDebugEl ||
          !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
        ) {
          throw new Error('Expected MapEditorComponent instance in routed tree');
        }
        const mapEditor = mapEditorDebugEl.componentInstance;
        expect(mapEditor.isPanelOpen()).toBe(false);

        const navEndFailPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        mapEditor.zoneSelect.emit('zone-1');
        await navEndFailPromise;
        await drainMicrotasks();

        // While pending before flush: panel must remain closed
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        const failReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(failReq.request.method).toBe('GET');
        failReq.flush(
          { title: 'Not Found', status: 404 },
          { status: 404, statusText: 'Not Found' },
        );
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.zoneCoordinator.detailError()).not.toBeNull();
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        // Teardown: reset zone coordinator error
        await component.zoneCoordinator.selectZone(null);
        await drainMicrotasks();
      });

      it('R37: should NOT open side panel when map-origin selection becomes stale due to session epoch drift', async () => {
        // Start in boundary mode via router with side panel closed
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'boundary' } });
        await drainMicrotasks();
        component.isPanelOpen.set(false);
        harness.detectChanges();

        const mapEditorDebugEl = harness.fixture.debugElement.query(
          By.directive(MapEditorComponent),
        );
        if (
          !mapEditorDebugEl ||
          !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
        ) {
          throw new Error('Expected MapEditorComponent instance in routed tree');
        }
        const mapEditor = mapEditorDebugEl.componentInstance;

        const navEndDriftPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        mapEditor.zoneSelect.emit('zone-1');
        await navEndDriftPromise;

        // Simulate session epoch drift while HTTP request is pending
        mockSessionEpoch.set(999);
        harness.detectChanges();

        // Epoch change triggers reactive bootstrap reload for epoch 999
        const driftBoundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        driftBoundaryReq.flush(mockBoundary1);
        await drainMicrotasks();

        const driftAllZonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        driftAllZonesReq.flush({ items: [] });
        await drainMicrotasks();
        harness.detectChanges();

        // While pending before flush: panel must remain closed
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        const driftZoneReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        driftZoneReq.flush({
          id: 'zone-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();
        harness.detectChanges();

        // Epoch drift invalidated intent ownership: panel must NOT open
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        // Teardown: clear selection without generating a new bootstrap reload sequence
        await component.zoneCoordinator.selectZone(null);
        await drainMicrotasks();
      });

      it('R37: should NOT open side panel when map-origin selection is blocked by active dirty draft', async () => {
        // Start in boundary mode via router
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'boundary' } });
        await drainMicrotasks();

        component.onStartEditBoundary();
        component.onMapCoordinatesChange([
          [
            [106.0, 10.0],
            [106.2, 10.0],
            [106.2, 10.2],
            [106.0, 10.2],
            [106.0, 10.0],
          ],
        ]);
        component.isPanelOpen.set(false);
        harness.detectChanges();

        expect(component.boundaryCoordinator.isEditing()).toBe(true);
        expect(component.boundaryCoordinator.isDirty()).toBe(true);

        const mapEditorDebugEl = harness.fixture.debugElement.query(
          By.directive(MapEditorComponent),
        );
        if (
          !mapEditorDebugEl ||
          !(mapEditorDebugEl.componentInstance instanceof MapEditorComponent)
        ) {
          throw new Error('Expected MapEditorComponent instance in routed tree');
        }
        const mapEditor = mapEditorDebugEl.componentInstance;

        let resolveDialogOpened: (() => void) | null = null;
        let rejectDialogOpened: ((err: Error) => void) | null = null;
        const originalCanTransition = component.canTransition.bind(component);
        const canTransitionSpy = vi
          .spyOn(component, 'canTransition')
          .mockImplementation((...args) => {
            const transitionPromise = originalCanTransition(...args);
            if (resolveDialogOpened) {
              resolveDialogOpened();
            }
            return transitionPromise;
          });

        const dialogOpenedPromise = new Promise<void>((resolve, reject) => {
          resolveDialogOpened = resolve;
          rejectDialogOpened = reject;
        });

        const timer = setTimeout(() => {
          rejectDialogOpened?.(new Error('Timed out waiting for discard dialog in 2000ms'));
        }, 2000);

        try {
          // Click zone on map while dirty: transition guard opens discard dialog
          const cancelPromise = expectExactNavigation(NavigationCancel, '/orchard/map?mode=zones');
          mapEditor.zoneSelect.emit('zone-1');
          await dialogOpenedPromise;
          clearTimeout(timer);
          harness.detectChanges();

          expect(component.isDiscardDialogOpen()).toBe(true);
          expect(component.isPanelOpen()).toBe(false);
          expect(mapEditor.isPanelOpen()).toBe(false);

          // Teardown: cancel discard dialog via public method and cancel boundary editing
          component.onCancelDiscard();
          await cancelPromise;
          await drainMicrotasks();
          harness.detectChanges();
        } finally {
          clearTimeout(timer);
          canTransitionSpy.mockRestore();
          component.onCancelBoundary();
          await drainMicrotasks();
          harness.detectChanges();
        }

        expect(component.boundaryCoordinator.isEditing()).toBe(false);
        expect(component.isDiscardDialogOpen()).toBe(false);
        expect(component.isPanelOpen()).toBe(false);
      });

      it('should bind route-owned intent with ephemeral marker identity (NavigationExtras.info)', async () => {
        const navigateSpy = vi.spyOn(router, 'navigate');

        // Request zone selection from boundary mode
        component.activeTab.set('boundary');
        component.onMapZoneSelect('zone-1');
        await drainMicrotasks();

        expect(navigateSpy).toHaveBeenCalledWith(['/orchard/map'], {
          queryParams: { mode: 'zones' },
          info: expect.objectContaining({
            targetMode: 'zones',
            targetIntentToken: expect.any(Symbol),
          }),
        });
      });

      it('should commit mode on history/deep-link navigation without pending target intent', async () => {
        // Simulate navigation into rows mode without marker (history back/forward)
        await router.navigate(['/orchard/map'], { queryParams: { mode: 'rows' } });
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('rows');
      });

      it('should clean up pending intent immediately when discard dialog is cancelled and permit next intent', async () => {
        // Create dirty state in boundary with geometry different from canonical
        component.activeTab.set('boundary');
        component.onStartEditBoundary();
        component.onMapCoordinatesChange([
          [
            [106.0, 10.0],
            [106.2, 10.0],
            [106.2, 10.2],
            [106.0, 10.2],
            [106.0, 10.0],
          ],
        ]);
        harness.detectChanges();
        expect(component.boundaryCoordinator.isEditing()).toBe(true);
        expect(component.boundaryCoordinator.isDirty()).toBe(true);

        // Attempt transition to zone: canTransition opens discard dialog
        let resolveDialogOpened: (() => void) | null = null;
        const originalCanTransition = component.canTransition.bind(component);
        vi.spyOn(component, 'canTransition').mockImplementation((...args) => {
          const transitionPromise = originalCanTransition(...args);
          // Notify dialog was synchronously opened while the transition promise remains pending
          if (resolveDialogOpened) {
            resolveDialogOpened();
          }
          return transitionPromise;
        });

        let dialogOpenedPromise = new Promise<void>((resolve) => {
          resolveDialogOpened = resolve;
        });

        const cancelPromise1 = expectExactNavigation(NavigationCancel, '/orchard/map?mode=zones');

        component.onMapZoneSelect('zone-1');
        await dialogOpenedPromise;
        harness.detectChanges();

        expect(component.isDiscardDialogOpen()).toBe(true);

        // Cancel discard: dialog closes, cancellation settles, admission lock released
        component.onCancelDiscard();
        await cancelPromise1;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.isDiscardDialogOpen()).toBe(false);
        expect(component.isActionAdmissionLocked()).toBe(false);
        expect(component.boundaryCoordinator.isEditing()).toBe(true);
        expect(component.boundaryCoordinator.isDirty()).toBe(true);

        // Subsequent transition to another zone can proceed cleanly and open dialog again
        dialogOpenedPromise = new Promise<void>((resolve) => {
          resolveDialogOpened = resolve;
        });

        const cancelPromise2 = expectExactNavigation(NavigationCancel, '/orchard/map?mode=zones');

        component.onMapZoneSelect('zone-1');
        await dialogOpenedPromise;
        harness.detectChanges();
        expect(component.isDiscardDialogOpen()).toBe(true);

        component.onCancelDiscard();
        await cancelPromise2;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.isDiscardDialogOpen()).toBe(false);
        expect(component.isActionAdmissionLocked()).toBe(false);
        expect(component.boundaryCoordinator.isEditing()).toBe(true);
      });

      it('should hold continuation reservation token across action awaits and reject concurrent transitions', async () => {
        // Computed ready before token held
        expect(component.isActionAdmissionLocked()).toBe(false);

        let resolveSelectZone: () => void = () => {
          /* noop placeholder */
        };
        let selectZoneCalled = false;
        vi.spyOn(component.zoneCoordinator, 'selectZone').mockImplementation(() => {
          selectZoneCalled = true;
          return new Promise<void>((resolve) => {
            resolveSelectZone = resolve;
          });
        });

        // Navigate to zone
        const navEndPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.activeTab.set('boundary');
        component.onMapZoneSelect('zone-1');
        await navEndPromise;
        await drainMicrotasks();

        expect(selectZoneCalled).toBe(true);

        // While continuation is suspended in flight without coordinator loading, admission is reactively locked
        expect(component.isActionAdmissionLocked()).toBe(true);

        // Direct predicate safety proof: direct canTransition invocation rejects when admission is locked
        const externalSameMode = await component.canTransition('zones');
        expect(externalSameMode).toBe(false);

        // (a) Observation of router canonicalization redirect:
        // Non-canonical query (external=true) causes workspaceQueryTransitionGuard to return RedirectCommand
        // before gate.canTransition is reached.
        const currentUrl = router.url;
        expect(currentUrl).toBe('/orchard/map?mode=zones');

        const exactRedirectUrl = '/orchard/map?mode=zones&external=true';
        let redirectNavId: number | null = null;
        const redirectStartPromise = firstValueFrom(
          router.events.pipe(
            filter(
              (event): event is NavigationStart =>
                event instanceof NavigationStart && event.url === exactRedirectUrl,
            ),
          ),
        ).then((startEvent) => {
          redirectNavId = startEvent.id;
          return startEvent;
        });

        const cancelPromise = firstValueFrom(
          router.events.pipe(
            filter(
              (event): event is NavigationCancel =>
                event instanceof NavigationCancel &&
                event.url === exactRedirectUrl &&
                (redirectNavId === null || event.id === redirectNavId),
            ),
          ),
        );

        const gateSpy = vi.spyOn(parentGate, 'canTransition');

        const nonCanonicalNav = await router.navigate(['/orchard/map'], {
          queryParams: { mode: 'zones', external: 'true' },
        });
        const observedStartEvent = await redirectStartPromise;
        const observedCancelEvent = await cancelPromise;

        expect(nonCanonicalNav).toBe(false);
        expect(router.url).toBe(currentUrl);
        expect(component.isActionAdmissionLocked()).toBe(true);
        // Gate was not reached because guard returned RedirectCommand before calling gate.canTransition
        expect(gateSpy).not.toHaveBeenCalled();
        expect(observedStartEvent.id).toBeDefined();
        expect(observedStartEvent.url).toBe(exactRedirectUrl);
        expect(observedCancelEvent.id).toBe(observedStartEvent.id);
        expect(observedCancelEvent.url).toBe(exactRedirectUrl);
        expect(observedCancelEvent.code).toBe(NavigationCancellationCode.Redirect);

        // (b) Routed reservation rejection proof:
        // Canonical router navigation to a different mode (?mode=rows) passes canonical check and genuinely invokes gate.canTransition.
        // Gate delegates to component.canTransition, which rejects because continuation reservation is active.
        const exactCanonicalUrl = '/orchard/map?mode=rows';
        let canonicalNavId: number | null = null;
        const canonicalStartPromise = firstValueFrom(
          router.events.pipe(
            filter(
              (event): event is NavigationStart =>
                event instanceof NavigationStart && event.url === exactCanonicalUrl,
            ),
          ),
        ).then((startEvent) => {
          canonicalNavId = startEvent.id;
          return startEvent;
        });

        const canonicalCancelPromise = firstValueFrom(
          router.events.pipe(
            filter(
              (event): event is NavigationCancel =>
                event instanceof NavigationCancel &&
                event.url === exactCanonicalUrl &&
                (canonicalNavId === null || event.id === canonicalNavId),
            ),
          ),
        );

        const canonicalNavToRows = await router.navigate(['/orchard/map'], {
          queryParams: { mode: 'rows' },
        });
        const observedCanonicalStart = await canonicalStartPromise;
        const observedCanonicalCancel = await canonicalCancelPromise;

        expect(canonicalNavToRows).toBe(false);
        expect(gateSpy).toHaveBeenCalledWith({
          targetMode: 'rows',
          navigationId: observedCanonicalStart.id,
          navigation: expect.objectContaining({ id: observedCanonicalStart.id }),
        });
        expect(observedCanonicalCancel.id).toBe(observedCanonicalStart.id);
        expect(observedCanonicalCancel.url).toBe(exactCanonicalUrl);
        expect(observedCanonicalCancel.code).toBe(NavigationCancellationCode.GuardRejected);
        expect(router.url).toBe(currentUrl);
        expect(component.isActionAdmissionLocked()).toBe(true);
        expect(component.rowCoordinator.isEditing()).toBe(false);
        gateSpy.mockRestore();

        // Concurrent business action target must be rejected
        let concurrentRan = false;
        const concurrentAccepted = component.requestTransitionWithSafety(() => {
          concurrentRan = true;
        });
        expect(concurrentAccepted).toBe(false);
        expect(concurrentRan).toBe(false);

        // Resolve selectZone
        resolveSelectZone();
        await drainMicrotasks();
        harness.detectChanges();

        // Lock released back to ready
        expect(component.isActionAdmissionLocked()).toBe(false);
      });

      it('should abort target business action if context drifts during async awaits', async () => {
        let resolveSelectZone!: () => void;
        let selectZoneCaptured = false;
        vi.spyOn(component.zoneCoordinator, 'selectZone').mockImplementation(
          () =>
            new Promise<void>((resolve) => {
              selectZoneCaptured = true;
              resolveSelectZone = resolve;
            }),
        );
        const rowContextSpy = vi.spyOn(component.rowCoordinator, 'setContext');

        const navEndPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.activeTab.set('boundary');
        component.onMapZoneSelect('zone-1');
        await navEndPromise;
        await drainMicrotasks();

        // Assert selectZone action entered and token held before drift
        expect(selectZoneCaptured).toBe(true);
        expect(component.isActionAdmissionLocked()).toBe(true);

        // Simulate context drift during flight (sessionEpoch changed via signal)
        mockSessionEpoch.set(999);
        harness.detectChanges();

        // Flush boundary and allZones bootstrap for new epoch 999
        const driftBoundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        expect(driftBoundaryReq.request.method).toBe('GET');
        driftBoundaryReq.flush(mockBoundary1);
        await drainMicrotasks();

        const driftAllZonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        expect(driftAllZonesReq.request.method).toBe('GET');
        driftAllZonesReq.flush({ items: [] });
        await drainMicrotasks();
        harness.detectChanges();

        // Release stale continuation and wait for settlement
        resolveSelectZone();
        await drainMicrotasks();

        // Assert downstream setContext was not called due to epoch drift abort
        expect(rowContextSpy).not.toHaveBeenCalled();
        httpTesting.verify();
      });

      it('should support authoritative parent loaded-empty child creation (Boundary -> Zone, Zone -> Row) via real HTTP', async () => {
        // 1. Boundary -> Zone creation
        component.activeTab.set('boundary');
        // Load empty zones via HTTP
        const reloadPromise = component.onRetryLoadZones();
        await drainMicrotasks();
        const emptyZonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        emptyZonesReq.flush({ items: [] });
        await reloadPromise;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.zoneCoordinator.allZones()).toEqual([]);
        expect(component.zoneCoordinator.isAllZonesComplete()).toBe(true);

        const navEndZonePromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.onCreateZoneFromBoundary();
        await navEndZonePromise;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('zones');
        expect(component.zoneCoordinator.isEditing()).toBe(true);

        // 2. Zone -> Row creation
        // Restore zone-1
        component.onCancelZone();
        harness.detectChanges();
        const reloadZonesPromise = component.onRetryLoadZones();
        await drainMicrotasks();
        const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        zonesReq.flush({
          items: [
            {
              id: 'zone-1',
              orchardId: 'orchard-1',
              zoneCode: 'Z-01',
              zoneName: 'Zone One',
              zonePolygon: { type: 'Polygon', coordinates: [] },
              rowVersion: 'AAAA',
            },
          ],
        });
        await reloadZonesPromise;
        await drainMicrotasks();

        // Track targetAction execution via call-through spy on public requestTransitionWithSafety
        let targetActionSettledPromise!: Promise<void>;
        const origRequestTransition = component.requestTransitionWithSafety.bind(component);
        const transitionSpy = vi
          .spyOn(component, 'requestTransitionWithSafety')
          .mockImplementation((targetAction, onReject, onOpenDialog, existingToken) => {
            let resolveAction!: () => void;
            targetActionSettledPromise = new Promise<void>((res) => {
              resolveAction = res;
            });
            const trackedAction = async () => {
              try {
                await targetAction();
              } finally {
                resolveAction();
              }
            };
            return origRequestTransition(trackedAction, onReject, onOpenDialog, existingToken);
          });

        // Select zone-1 and establish authoritative empty rows via HTTP (same-mode business action, no router navigation)
        component.onMapZoneSelect('zone-1');
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        const emptyRowsReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows?pageNumber=1&pageSize=20',
        );
        expect(emptyRowsReq.request.method).toBe('GET');
        emptyRowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();

        // Await targetAction completion and eventual public admission condition
        await targetActionSettledPromise;
        await vi.waitFor(() => {
          expect(component.isActionAdmissionLocked()).toBe(false);
          expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);
          expect(component.zoneCoordinator.detailLoading()).toBe(false);
          expect(component.rowCoordinator.isLoadingRows()).toBe(false);
          expect(component.rowCoordinator.isLoadingDetail()).toBe(false);
        });
        harness.detectChanges();
        transitionSpy.mockRestore();

        expect(component.isActionAdmissionLocked()).toBe(false);
        expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);
        expect(component.zoneCoordinator.detailLoading()).toBe(false);
        expect(component.rowCoordinator.isLoadingRows()).toBe(false);
        expect(component.rowCoordinator.isLoadingDetail()).toBe(false);
        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(component.rowCoordinator.isContextValid()).toBe(true);
        expect(component.rowCoordinator.isPageAuthoritative()).toBe(true);
        expect(component.rowCoordinator.totalCount()).toBe(0);
        expect(component.rowCoordinator.rows()).toEqual([]);

        // Create row from zone
        const navEndRowPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=rows');
        component.onCreateRowFromZone();
        await navEndRowPromise;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.isEditing()).toBe(true);
      });

      it('should unblock Zone selection when Row context is not yet valid and establish Row context for first child creation', async () => {
        // Initially after cold bootstrap, Row context is not valid
        expect(component.rowCoordinator.isContextValid()).toBe(false);

        // Select zone on map
        component.activeTab.set('zones');
        component.onMapZoneSelect('zone-1');
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        const rowsReq = httpTesting.expectOne((r) =>
          r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'),
        );
        expect(rowsReq.request.method).toBe('GET');
        rowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();
        harness.detectChanges();

        // Row context is established via real HTTP
        expect(component.rowCoordinator.isContextValid()).toBe(true);
        expect(component.rowCoordinator.isPageAuthoritative()).toBe(true);
        expect(component.rowCoordinator.selectedZoneId()).toBe('zone-1');
      });

      it('should abort postAction creation if owner or context drifts across setContext await', async () => {
        // 1. Establish zone selection in zoneCoordinator first
        const zoneSelectPromise = component.zoneCoordinator.selectZone('zone-1');
        await drainMicrotasks();
        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await zoneSelectPromise;
        await drainMicrotasks();

        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');
        expect(component.rowCoordinator.selectedZoneId()).toBeNull();

        // 2. Trigger onCreateRowFromZone with real postAction call-through and verified entry
        let resolveOldPostActionEntered!: () => void;
        const oldPostActionEnteredPromise = new Promise<void>((res) => {
          resolveOldPostActionEntered = res;
        });

        let resolveOldPostActionSettled!: () => void;
        const oldPostActionSettledPromise = new Promise<void>((res) => {
          resolveOldPostActionSettled = res;
        });

        const origRequestEntitySelection = component.requestEntitySelection.bind(component);
        const oldSelectionSpy = vi
          .spyOn(component, 'requestEntitySelection')
          .mockImplementation(async (request) => {
            const origPostAction = request.postAction;
            const trackedRequest = {
              ...request,
              postAction: origPostAction
                ? async (intent: Parameters<NonNullable<typeof origPostAction>>[0]) => {
                    resolveOldPostActionEntered();
                    try {
                      await origPostAction(intent);
                    } finally {
                      resolveOldPostActionSettled();
                    }
                  }
                : undefined,
            };
            return await origRequestEntitySelection(trackedRequest);
          });

        const navEndRowPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=rows');
        component.activeTab.set('zones');
        component.onCreateRowFromZone();
        await navEndRowPromise;

        // Await proven entry into postAction callback before inducing epoch drift
        await oldPostActionEnteredPromise;

        // Intercept real setContext HTTP request in flight while action admission is locked
        const pendingRowsReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows?pageNumber=1&pageSize=20',
        );
        expect(pendingRowsReq.request.method).toBe('GET');
        expect(component.isActionAdmissionLocked()).toBe(true);

        // Drift sessionEpoch via real signal while request is pending
        mockSessionEpoch.set(888);

        // Flush HTTP request: setContext completes, but postAction detects epoch drift across await and aborts draft creation
        pendingRowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        // Trigger change detection for Angular effects to tick and launch new bootstrap requests
        harness.detectChanges();

        // Flush boundary and allZones bootstrap for new epoch 888
        const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        expect(boundaryReq.request.method).toBe('GET');
        boundaryReq.flush(mockBoundary1);
        await drainMicrotasks();
        harness.detectChanges();

        const allZonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        expect(allZonesReq.request.method).toBe('GET');
        allZonesReq.flush({
          items: [
            {
              id: 'zone-1',
              orchardId: 'orchard-1',
              zoneCode: 'Z-01',
              zoneName: 'Zone One',
              zonePolygon: { type: 'Polygon', coordinates: [] },
              rowVersion: 'AAAA',
            },
          ],
        });
        await drainMicrotasks();
        harness.detectChanges();

        // Await actual postAction settlement before asserting no draft
        await oldPostActionSettledPromise;
        harness.detectChanges();
        oldSelectionSpy.mockRestore();

        // Creation was aborted due to epoch drift across await in postAction
        expect(component.rowCoordinator.isEditing()).toBe(false);

        // Await public admission and coordinator ready state BEFORE launching successor reselection
        await vi.waitFor(() => {
          expect(component.isActionAdmissionLocked()).toBe(false);
          expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);
          expect(component.zoneCoordinator.detailLoading()).toBe(false);
          expect(component.zoneCoordinator.isAllZonesComplete()).toBe(true);
          expect(component.rowCoordinator.isLoadingRows()).toBe(false);
          expect(component.rowCoordinator.isLoadingDetail()).toBe(false);
        });
        harness.detectChanges();

        // Successor: establish stable context epoch, complete bootstrap, reselect zone, then create row cleanly
        // Reselect zone-1 to establish authoritative parent context for successor (navigates from rows to zones)
        const navEndZonesPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=zones');
        component.onMapZoneSelect('zone-1');
        await navEndZonesPromise;
        await drainMicrotasks();

        const successorZoneDetailReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1',
        );
        expect(successorZoneDetailReq.request.method).toBe('GET');
        successorZoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await drainMicrotasks();

        const initialRowsReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows?pageNumber=1&pageSize=20',
        );
        expect(initialRowsReq.request.method).toBe('GET');
        initialRowsReq.flush({
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await drainMicrotasks();
        harness.detectChanges();

        // Await authoritative parent context ready state for successor row creation
        await vi.waitFor(() => {
          expect(component.isActionAdmissionLocked()).toBe(false);
          expect(component.zoneCoordinator.isLoadingAllZones()).toBe(false);
          expect(component.zoneCoordinator.detailLoading()).toBe(false);
          expect(component.rowCoordinator.isLoadingRows()).toBe(false);
          expect(component.rowCoordinator.isLoadingDetail()).toBe(false);
          expect(component.rowCoordinator.isContextValid()).toBe(true);
        });

        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');

        // Track successor postAction entry and completion call-through
        let resolveSuccessorEntered!: () => void;
        const successorEnteredPromise = new Promise<void>((res) => {
          resolveSuccessorEntered = res;
        });

        let resolveSuccessorSettled!: () => void;
        const successorSettledPromise = new Promise<void>((res) => {
          resolveSuccessorSettled = res;
        });

        const successorSelectionSpy = vi
          .spyOn(component, 'requestEntitySelection')
          .mockImplementation(async (request) => {
            const origPostAction = request.postAction;
            const trackedRequest = {
              ...request,
              postAction: origPostAction
                ? async (intent: Parameters<NonNullable<typeof origPostAction>>[0]) => {
                    resolveSuccessorEntered();
                    try {
                      await origPostAction(intent);
                    } finally {
                      resolveSuccessorSettled();
                    }
                  }
                : undefined,
            };
            return await origRequestEntitySelection(trackedRequest);
          });

        // Successor creates row from authoritative parent zone
        const navEndSuccessorPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard/map?mode=rows',
        );
        component.onCreateRowFromZone();
        await navEndSuccessorPromise;
        await successorEnteredPromise;
        await successorSettledPromise;
        await drainMicrotasks();
        harness.detectChanges();
        successorSelectionSpy.mockRestore();

        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.isEditing()).toBe(true);
      });

      it('should block concurrent entity selection intent while initial transition is in flight', async () => {
        let resolveFirstNav!: (val: boolean) => void;
        const firstNavPromise = new Promise<boolean>((resolve) => {
          resolveFirstNav = resolve;
        });

        const realNavigate = router.navigate.bind(router);
        let navigateCallCount = 0;
        vi.spyOn(router, 'navigate').mockImplementation(async (commands, extras) => {
          navigateCallCount++;
          if (navigateCallCount === 1) {
            return firstNavPromise;
          }
          return realNavigate(commands, extras);
        });

        // 1. Initiate first transition (boundary -> zones)
        component.activeTab.set('boundary');
        void component.onMapZoneSelect('zone-1');
        await drainMicrotasks();

        expect(component.isActionAdmissionLocked()).toBe(true);

        // 2. While transition 1 is suspended in flight, attempt concurrent selection
        void component.onMapZoneSelect('zone-2');
        await drainMicrotasks();

        // Concurrent selection must be rejected by admission check (navigate not called second time)
        expect(navigateCallCount).toBe(1);

        // Release first navigation
        resolveFirstNav(true);
        await drainMicrotasks();
      });

      it('should not clear successor intent if stale transition cancels or settles while successor is held', async () => {
        // 1. Initiate old owner with an async continuation held in flight
        let releaseOldContinuation!: () => void;
        const oldContinuationHeld = new Promise<void>((resolve) => {
          releaseOldContinuation = resolve;
        });
        let oldActionRan = false;
        component.requestTransitionWithSafety(async () => {
          oldActionRan = true;
          await oldContinuationHeld;
        });
        await drainMicrotasks();

        expect(oldActionRan).toBe(true);
        expect(component.isActionAdmissionLocked()).toBe(true);

        // 2. Invalidate old owner via real sessionEpoch drift
        mockSessionEpoch.set(2);
        await drainMicrotasks();
        harness.detectChanges();

        // 3. Bootstrap ready context with authoritative parent zone and rows established for the new epoch
        await flushColdBootstrapSequence('orchard-1');
        await selectParentZoneAndEstablishRows('orchard-1', 'zone-1');
        expect(component.isActionAdmissionLocked()).toBe(false);
        expect(component.rowCoordinator.isContextValid()).toBe(true);
        expect(component.rowCoordinator.selectedZoneId()).toBe('zone-1');

        // 4. Create real successor transition (boundary -> rows for row-1) with real routed guard
        const navEndSuccessorPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard/map?mode=rows',
        );
        component.activeTab.set('boundary');
        const successorPromise = component.requestEntitySelection({
          targetMode: 'rows',
          targetType: 'row',
          targetId: 'row-1',
          parentZoneId: 'zone-1',
        });
        await navEndSuccessorPromise;
        await drainMicrotasks();

        // Successor navigation proceeds through routed harness; while row detail HTTP is in flight, successor is held
        expect(component.isActionAdmissionLocked()).toBe(true);
        expect(router.url).toContain('mode=rows');

        const rowDetailReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows/row-1',
        );
        expect(rowDetailReq.request.method).toBe('GET');

        // 5. Release old stale continuation while successor is still held
        releaseOldContinuation();
        await drainMicrotasks();

        // Stale completion must not clear successor token / reservation
        expect(component.isActionAdmissionLocked()).toBe(true);
        expect(router.url).toContain('mode=rows');

        // 6. Successor HTTP resolves and successor completes cleanly with correct selection
        rowDetailReq.flush({
          ...mockRow1,
          rowVersion: 'VER-SUCCESSOR-1',
        });
        await successorPromise;
        await drainMicrotasks();
        harness.detectChanges();

        // Successor completed cleanly, reservation released, correct row selected
        expect(component.isActionAdmissionLocked()).toBe(false);
        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.selectedRowId()).toBe('row-1');
      });

      it('should support viewing rows and retrying rows from zone panel', async () => {
        // Establish zone selection and rows context via public coordinator APIs
        await selectParentZoneAndEstablishRows('orchard-1', 'zone-1');

        expect(component.zoneCoordinator.selectedZoneId()).toBe('zone-1');

        const navEndPromise = expectExactNavigation(NavigationEnd, '/orchard/map?mode=rows');
        component.activeTab.set('zones');
        component.onViewRowsFromZone('zone-1');
        await navEndPromise;
        await drainMicrotasks();
        harness.detectChanges();

        expect(router.url).toContain('mode=rows');
        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.rows().length).toBe(1);

        // Retry rows
        const retryPromise = component.onRetryRowsFromZone();
        await drainMicrotasks();
        const retryReq = httpTesting.expectOne(
          '/api/orchards/orchard-1/zones/zone-1/rows?pageNumber=1&pageSize=20',
        );
        expect(retryReq.request.method).toBe('GET');
        retryReq.flush({
          items: [mockRow1],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
        await retryPromise;
        await drainMicrotasks();
      });

      it('should handle boolean failure when rowCoordinator.setContext returns false', async () => {
        // Establish zone selection in zoneCoordinator first
        const selectZonePromise = component.zoneCoordinator.selectZone('zone-1');
        await drainMicrotasks();
        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
          zoneCode: 'Z-01',
          zoneName: 'Zone One',
          zonePolygon: { type: 'Polygon', coordinates: [] },
          rowVersion: 'AAAA',
        });
        await selectZonePromise;
        await drainMicrotasks();

        vi.spyOn(component.rowCoordinator, 'setContext').mockResolvedValue(false);
        component.activeTab.set('zones');

        component.onCreateRowFromZone();
        await drainMicrotasks();

        // startCreate should not be called if setContext returned false
        expect(component.rowCoordinator.isEditing()).toBe(false);
      });

      it('should keep isMapDataReady false on boundary tab while boundaryCoordinator context is invalid', async () => {
        component.activeTab.set('boundary');
        component.boundaryCoordinator.resetContext();
        harness.detectChanges();

        expect(component.boundaryCoordinator.isContextValid()).toBe(false);
        expect(component.boundaryCoordinator.isLoading()).toBe(false);
        expect(component.boundaryCoordinator.loadError()).toBe(false);
        expect(component.isMapDataReady()).toBe(false);

        const ctxPromise = component.boundaryCoordinator.setContext('orchard-1');
        await drainMicrotasks();
        const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        expect(boundaryReq.request.method).toBe('GET');
        boundaryReq.flush(mockBoundary1);
        await ctxPromise;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.boundaryCoordinator.isContextValid()).toBe(true);
        expect(component.isMapDataReady()).toBe(true);
      });
    });
  });
});
