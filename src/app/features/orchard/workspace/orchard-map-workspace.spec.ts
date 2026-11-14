import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { signal } from '@angular/core';
import { ActivatedRoute, provideRouter, Router, withRouterConfig } from '@angular/router';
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
import { WorkspaceTransitionGate } from './workspace-transition.gate';
import { PlantingRowDto } from '@api/models/planting-row-dto';
import { BoundaryDto } from '@api/models/boundary-dto';
import { PolygonCoordinates } from '../models/orchard-geo.model';

describe('OrchardMapWorkspaceComponent', () => {
  let fixture: ComponentFixture<OrchardMapWorkspaceComponent>;
  let component: OrchardMapWorkspaceComponent;
  let httpTesting: HttpTestingController;
  let parentGate: WorkspaceTransitionGate;
  let router: Router;
  let translateService: TranslateService;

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

  const mockActivatedRoute = {
    snapshot: {
      queryParamMap: {
        get: vi.fn().mockReturnValue(null),
      },
    },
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

  async function flushBootstrapSequence(orchardId = 'orchard-1'): Promise<void> {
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

    const rowsReq = httpTesting.expectOne((r) =>
      r.url.includes(`/api/orchards/${orchardId}/zones/zone-1/rows`),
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
  }

  beforeEach(async () => {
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
        provideRouter([], withRouterConfig({ canceledNavigationResolution: 'computed' })),
        WorkspaceTransitionGate,
        { provide: OrchardContextService, useValue: mockContextService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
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
    translateService.setTranslation('en', {});
    translateService.use('vi');

    fixture = TestBed.createComponent(OrchardMapWorkspaceComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('should create the workspace component shell', async () => {
    fixture.detectChanges();
    await flushBootstrapSequence();
    expect(component).toBeTruthy();
  });

  describe('Parent Gate Integration', () => {
    it('should register transition callbacks on the parent gate and delegate transitions', async () => {
      fixture.detectChanges();
      await flushBootstrapSequence();

      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);

      expect(parentGate.hasUnsavedChanges()).toBe(false);
      const canProceed = await parentGate.canTransition();
      expect(canProceed).toBe(true);
    });

    it('should unregister callbacks on destroy without leaving stale callbacks', async () => {
      fixture.detectChanges();
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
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
      await flushBootstrapSequence();
    });

    it('should initialize layer preferences to true and allow toggling when not editing', () => {
      expect(component.userShowBoundary()).toBe(true);
      expect(component.userShowZones()).toBe(true);
      expect(component.userShowRows()).toBe(true);
      expect(component.effectiveShowBoundary()).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);
      expect(component.effectiveShowRows()).toBe(true);
      expect(component.isBoundaryToggleDisabled()).toBe(false);
      expect(component.isZoneToggleDisabled()).toBe(false);
      expect(component.isRowToggleDisabled()).toBe(false);

      // Toggle boundary
      component.onBoundaryToggle();
      expect(component.userShowBoundary()).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);

      // Toggle zones
      component.onZonesToggle();
      expect(component.userShowZones()).toBe(false);
      expect(component.effectiveShowZones()).toBe(false);

      // Toggle rows
      component.onRowsToggle();
      expect(component.userShowRows()).toBe(false);
      expect(component.effectiveShowRows()).toBe(false);

      // Toggle back
      component.onBoundaryToggle();
      component.onZonesToggle();
      component.onRowsToggle();
      expect(component.userShowBoundary()).toBe(true);
      expect(component.userShowZones()).toBe(true);
      expect(component.userShowRows()).toBe(true);
    });

    it('should enforce active edit invariant: hidden-before-edit -> start edit forces effective visibility and locks toggle -> cancel restores preference', () => {
      // 1. User hides boundary layer prior to editing
      component.userShowBoundary.set(false);
      expect(component.userShowBoundary()).toBe(false);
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
      expect(component.userShowBoundary()).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(true);

      // 5. Cancel editing restores user preference
      component.onCancelBoundary();
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.isBoundaryToggleDisabled()).toBe(false);
      expect(component.effectiveShowBoundary()).toBe(false);
      expect(component.userShowBoundary()).toBe(false);
    });

    it('should lock zone toggle when zone coordinator is editing or dirty', () => {
      component.userShowZones.set(false);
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
      expect(component.userShowZones()).toBe(false);

      // Cancel zone edit
      component.onCancelZone();
      expect(component.zoneCoordinator.isEditing()).toBe(false);
      expect(component.isZoneToggleDisabled()).toBe(false);
      expect(component.effectiveShowZones()).toBe(false);
    });

    it('should lock row toggle when row coordinator is editing or dirty', () => {
      component.userShowRows.set(false);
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
      expect(component.userShowRows()).toBe(false);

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
      expect(component.userShowBoundary()).toBe(false);
      expect(component.userShowZones()).toBe(false);
      expect(component.userShowRows()).toBe(false);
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

    it('should disable layer toggle buttons in rendered DOM during active edit and ignore clicks', () => {
      component.activeTab.set('zones');
      component.onStartCreateZone();
      fixture.detectChanges();

      expect(component.isZoneToggleDisabled()).toBe(true);

      const zoneToggleBtn = fixture.nativeElement.querySelector(
        'button[aria-label*="zones layer" i]',
      );
      expect(zoneToggleBtn).toBeTruthy();
      expect(zoneToggleBtn.disabled).toBe(true);

      // Clicking disabled button in DOM must not toggle preference
      zoneToggleBtn.click();
      fixture.detectChanges();

      expect(component.userShowZones()).toBe(true);
      expect(component.effectiveShowZones()).toBe(true);

      component.onCancelZone();
      fixture.detectChanges();
      expect(component.isZoneToggleDisabled()).toBe(false);
      expect(zoneToggleBtn.disabled).toBe(false);
    });

    it('should retain effective layer visibility during active edit 400 error and restore hidden preference on cancel', async () => {
      // 1. Hide boundary layer initially
      component.userShowBoundary.set(false);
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
      expect(component.userShowBoundary()).toBe(false);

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
      expect(component.userShowBoundary()).toBe(false);

      httpTesting.expectNone(() => true);
    });

    it('should lock boundary mutation on 500 UNKNOWN error, keep cancel locked, and restore hidden preference only after reconcile without replay mutation', async () => {
      // 1. Hide boundary layer initially
      component.userShowBoundary.set(false);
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
      expect(component.userShowBoundary()).toBe(false);

      // Verify no blind replay mutation request was made
      httpTesting.expectNone(() => true);
    });

    it('should restore hidden layer preference after successful boundary save safeend without extra HTTP calls', async () => {
      // 1. Hide boundary layer initially
      component.userShowBoundary.set(false);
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
      expect(component.userShowBoundary()).toBe(false);

      // No unexpected HTTP calls occurred
      httpTesting.expectNone(() => true);
    });
  });

  describe('Mode Dock Template and Viewport Sizing Chain', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushBootstrapSequence();
    });

    it('should render mode dock items using item template with translations in Vietnamese and English', async () => {
      translateService.use('vi');
      fixture.detectChanges();

      const boundaryTab = fixture.nativeElement.querySelector(
        '[data-testid="workspace-tab-boundary"]',
      );
      const zonesTab = fixture.nativeElement.querySelector('[data-testid="workspace-tab-zones"]');
      const rowsTab = fixture.nativeElement.querySelector('[data-testid="workspace-tab-rows"]');

      expect(boundaryTab).toBeTruthy();
      expect(zonesTab).toBeTruthy();
      expect(rowsTab).toBeTruthy();

      expect(boundaryTab.textContent.trim()).toBe('Ranh giới');
      expect(zonesTab.textContent.trim()).toBe('Phân vùng');
      expect(rowsTab.textContent.trim()).toBe('Luống cây');

      // Switch language to English reactively
      translateService.use('en');
      fixture.detectChanges();

      expect(boundaryTab.textContent.trim()).toBe('Boundary');
      expect(zonesTab.textContent.trim()).toBe('Zones');
      expect(rowsTab.textContent.trim()).toBe('Planting Rows');
    });

    it('should disable mode dock selector when zone coordinator is not complete (bootstrap incomplete)', () => {
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(false);
      fixture.detectChanges();

      const modeDock = fixture.debugElement.query(By.css('[data-testid="workspace-mode-dock"]'));
      expect(modeDock).toBeTruthy();
      expect(modeDock.componentInstance.disabled()).toBe(true);
    });

    it('should reactively transition mode dock PassThrough and disabled state through locked -> ready -> locked lifecycle', async () => {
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

      // Verify DOM: SelectButton disabled and child toggle buttons have aria-disabled="true" and tabindex="-1"
      const modeDockDebug = fixture.debugElement.query(
        By.css('[data-testid="workspace-mode-dock"]'),
      );
      expect(modeDockDebug).toBeTruthy();
      expect(modeDockDebug.componentInstance.disabled()).toBe(true);

      const toggleBtns = fixture.nativeElement.querySelectorAll(
        '[data-testid="workspace-mode-dock"] .p-togglebutton',
      );
      expect(toggleBtns.length).toBeGreaterThan(0);
      toggleBtns.forEach((btn: Element) => {
        expect(btn.getAttribute('aria-disabled')).toBe('true');
        expect(btn.getAttribute('tabindex')).toBe('-1');
        expect(btn.classList.contains('min-h-[49px]')).toBe(true);
        expect(btn.classList.contains('min-w-[49px]')).toBe(true);
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        if (btn instanceof HTMLElement) {
          btn.click();
        }
      });
      fixture.detectChanges();
      expect(component.activeTab()).toBe('boundary');
      httpTesting.expectNone((r) => r.url.includes('/api/orchards/orchard-1/zones/all'));

      // Verify Click interaction when locked does not change mode
      const zonesTabSpan = fixture.nativeElement.querySelector(
        '[data-testid="workspace-tab-zones"]',
      );
      expect(zonesTabSpan).toBeTruthy();
      zonesTabSpan.click();
      fixture.detectChanges();
      expect(component.activeTab()).toBe('boundary');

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
      expect(component.modeDockPt()).toEqual({
        pcToggleButton: {
          root: {
            'aria-disabled': 'false',
            tabindex: 0,
            class: 'min-h-[49px] min-w-[49px] flex items-center justify-center px-4',
          },
        },
      });

      // Verify DOM in ready state
      expect(modeDockDebug.componentInstance.disabled()).toBe(false);
      const toggleBtnsReady = fixture.nativeElement.querySelectorAll(
        '[data-testid="workspace-mode-dock"] .p-togglebutton',
      );
      expect(toggleBtnsReady.length).toBeGreaterThan(0);
      toggleBtnsReady.forEach((btn: Element) => {
        expect(btn.getAttribute('aria-disabled')).toBe('false');
        expect(btn.getAttribute('tabindex')).toBe('0');
        expect(btn.classList.contains('min-h-[49px]')).toBe(true);
        expect(btn.classList.contains('min-w-[49px]')).toBe(true);
      });

      // 3. Transition Back to Locked: Reset coordinator context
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

      expect(modeDockDebug.componentInstance.disabled()).toBe(true);
      const toggleBtnsLocked = fixture.nativeElement.querySelectorAll(
        '[data-testid="workspace-mode-dock"] .p-togglebutton',
      );
      expect(toggleBtnsLocked.length).toBeGreaterThan(0);
      toggleBtnsLocked.forEach((btn: Element) => {
        expect(btn.getAttribute('aria-disabled')).toBe('true');
        expect(btn.getAttribute('tabindex')).toBe('-1');
        expect(btn.classList.contains('min-h-[49px]')).toBe(true);
        expect(btn.classList.contains('min-w-[49px]')).toBe(true);
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        if (btn instanceof HTMLElement) {
          btn.click();
        }
      });
      fixture.detectChanges();
      expect(component.activeTab()).toBe('boundary');
      httpTesting.expectNone((r) => r.url.includes('/api/orchards/orchard-1/zones/all'));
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

      const accepted = await component.rowCoordinator.setContext('orchard-1', 'zone-1');
      expect(accepted).toBe(true);
      expect(component.rowCoordinator.currentOrchardId()).toBe('orchard-1');
      expect(component.rowCoordinator.selectedZoneId()).toBe('zone-1');
      expect(component.rowCoordinator.rows().length).toBeGreaterThan(0);
      httpTesting.expectNone((r) => r.url.includes('/api/orchards/orchard-1/zones/zone-1/rows'));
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
      await flushBootstrapSequence();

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

    it('R21 UI cleanup regression: should not render Orchard ID in header and should never display duplicate incomplete zones banner across ready, error, and pending states', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const headerEl = fixture.nativeElement.querySelector('.workspace-header');
      expect(headerEl).toBeTruthy();
      expect(headerEl.textContent).not.toContain('Orchard ID');
      expect(headerEl.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      fixture.detectChanges();

      // Pending zones state:
      expect(headerEl.textContent).not.toContain('Orchard ID');
      expect(headerEl.textContent).not.toContain('orchard-1');
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-retry-zones-btn"]'),
      ).toBeNull();

      // Error state: zones return 404
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(headerEl.textContent).not.toContain('Orchard ID');
      expect(headerEl.textContent).not.toContain('orchard-1');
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

      expect(headerEl.textContent).not.toContain('Orchard ID');
      expect(headerEl.textContent).not.toContain('orchard-1');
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

      expect(headerEl.textContent).not.toContain('Orchard ID');
      expect(headerEl.textContent).not.toContain('orchard-1');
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

      const toggleBtnsLockedAtInit = fixture.nativeElement.querySelectorAll(
        '[data-testid="workspace-mode-dock"] .p-togglebutton',
      );
      expect(toggleBtnsLockedAtInit.length).toBeGreaterThan(0);
      toggleBtnsLockedAtInit.forEach((btn: Element) => {
        expect(btn.classList.contains('min-h-[49px]')).toBe(true);
        expect(btn.classList.contains('min-w-[49px]')).toBe(true);
        expect(btn.getAttribute('aria-disabled')).toBe('true');
        expect(btn.getAttribute('tabindex')).toBe('-1');
      });

      // Complete bootstrap sequence
      await flushBootstrapSequence();
      fixture.detectChanges();

      // Unlocked State after bootstrap: mode dock is unlocked
      const ptUnlocked = component.modeDockPt();
      expect(ptUnlocked.pcToggleButton.root.class).toContain('min-h-[49px]');
      expect(ptUnlocked.pcToggleButton.root.class).toContain('min-w-[49px]');
      expect(ptUnlocked.pcToggleButton.root['aria-disabled']).toBe('false');
      expect(ptUnlocked.pcToggleButton.root.tabindex).toBe(0);

      const toggleBtnsUnlockedAtBootstrap = fixture.nativeElement.querySelectorAll(
        '[data-testid="workspace-mode-dock"] .p-togglebutton',
      );
      expect(toggleBtnsUnlockedAtBootstrap.length).toBeGreaterThan(0);
      toggleBtnsUnlockedAtBootstrap.forEach((btn: Element) => {
        expect(btn.classList.contains('min-h-[49px]')).toBe(true);
        expect(btn.classList.contains('min-w-[49px]')).toBe(true);
        expect(btn.getAttribute('aria-disabled')).toBe('false');
        expect(btn.getAttribute('tabindex')).toBe('0');
      });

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
  });
});
