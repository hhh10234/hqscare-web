import { provideHttpClient } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Api } from '@api/api';
import { BoundaryResponse as BoundaryDto } from '@api/models/boundary-response';
import { AuthService } from '@core/auth/auth.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { GeometryValidationResult, PolygonCoordinates } from './models/orchard-geo.model';
import { OrchardBoundaryService } from './services/orchard-boundary.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { areCoordinatesEqual } from './utils/orchard-geo.util';
import { OrchardBoundaryCoordinator } from './orchard-boundary.coordinator';

describe('OrchardBoundaryCoordinator', () => {
  let coordinator: OrchardBoundaryCoordinator;
  let boundaryService: OrchardBoundaryService;
  let httpTesting: HttpTestingController;
  let messageService: MessageService;

  const validOrchardId = '11111111-1111-1111-1111-111111111111';
  const alternateOrchardId = '22222222-2222-2222-2222-222222222222';

  const mockAuth = {
    sessionState: signal<'authenticated' | 'unauthenticated' | 'expired'>('authenticated'),
    sessionEpoch: signal<number>(1),
    currentRole: signal<string | null>('OrchardOwner'),
  };

  const mockContext = {
    orchardId: signal<string | null>(validOrchardId),
  };

  // Complex polygon with exterior boundary and one interior exclusion hole
  const canonicalHoleCoords: PolygonCoordinates = [
    [
      [106.6812345678, 10.7712345678],
      [106.6912345678, 10.7712345678],
      [106.6912345678, 10.7812345678],
      [106.6812345678, 10.7812345678],
      [106.6812345678, 10.7712345678],
    ],
    [
      [106.683, 10.773],
      [106.687, 10.773],
      [106.687, 10.777],
      [106.683, 10.777],
      [106.683, 10.773],
    ],
  ];

  const modifiedDraftCoords: PolygonCoordinates = [
    [
      [106.6812345678, 10.7712345678],
      [106.695, 10.7712345678], // Modified exterior vertex
      [106.695, 10.785], // Modified exterior vertex
      [106.6812345678, 10.785], // Modified exterior vertex
      [106.6812345678, 10.7712345678],
    ],
    [
      [106.683, 10.773],
      [106.687, 10.773],
      [106.687, 10.777],
      [106.683, 10.777],
      [106.683, 10.773],
    ],
  ];

  const mockServerBoundaryDto: BoundaryDto = {
    orchardId: validOrchardId,
    boundary: {
      type: 'Polygon',
      coordinates: canonicalHoleCoords,
    },
    rowVersion: 'AAAAAAAABBB=',
  };

  beforeEach(() => {
    mockAuth.sessionState.set('authenticated');
    mockAuth.sessionEpoch.set(1);
    mockAuth.currentRole.set('OrchardOwner');
    mockContext.orchardId.set(validOrchardId);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        Api,
        MessageService,
        OrchardBoundaryService,
        OrchardBoundaryCoordinator,
        { provide: AuthService, useValue: mockAuth },
        { provide: OrchardContextService, useValue: mockContext },
      ],
    });

    coordinator = TestBed.inject(OrchardBoundaryCoordinator);
    boundaryService = TestBed.inject(OrchardBoundaryService);
    httpTesting = TestBed.inject(HttpTestingController);
    messageService = TestBed.inject(MessageService);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  describe('Context Initialization and Read-only Bootstrap', () => {
    it('should load boundary from server and initialize in read-only mode when setContext is called', async () => {
      const setContextPromise = coordinator.setContext(validOrchardId);

      expect(coordinator.isLoading()).toBe(true);
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      expect(req.request.method).toBe('GET');
      req.flush(mockServerBoundaryDto);

      await setContextPromise;

      expect(coordinator.isLoading()).toBe(false);
      expect(coordinator.loadError()).toBe(false);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isConfigured()).toBe(true);
      expect(coordinator.rowVersion()).toBe('AAAAAAAABBB=');
      expect(coordinator.isEditing()).toBe(false); // Strictly read-only on initial load
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), canonicalHoleCoords)).toBe(
        true,
      );
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);
      expect(areCoordinatesEqual(coordinator.displayCoordinates(), canonicalHoleCoords)).toBe(true);
    });

    it('should reject setContext and reset state if caller is not authenticated or not OrchardOwner', async () => {
      mockAuth.currentRole.set('Worker');

      await coordinator.setContext(validOrchardId);

      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.isContextValid()).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should reject setContext if requested orchardId does not match contextService.orchardId', async () => {
      mockContext.orchardId.set(alternateOrchardId);

      await coordinator.setContext(validOrchardId);

      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.isContextValid()).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should reset all state and cancel pending work when resetContext is called', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);

      coordinator.resetContext();

      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.displayCoordinates()).toHaveLength(0);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.isConfigured()).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });
  });

  describe('Synchronous Masking Before Effects Flush & Reactive Destroy', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.canSave()).toBe(true);
    });

    it('should synchronously mask all public signals immediately upon destroy without waiting for unrelated writes', () => {
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.canonicalCoordinates()).toHaveLength(2);
      expect(coordinator.draftCoordinates()).toHaveLength(2);
      expect(coordinator.displayCoordinates()).toHaveLength(2);
      expect(coordinator.rowVersion()).toBe('AAAAAAAABBB=');
      expect(coordinator.isConfigured()).toBe(true);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.canSave()).toBe(true);

      coordinator.ngOnDestroy();

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.displayCoordinates()).toHaveLength(0);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.isConfigured()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
    });

    it('should no-op and make no service/network requests if methods are called after destroy', async () => {
      coordinator.ngOnDestroy();

      await coordinator.setContext(validOrchardId);
      const editResult = coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      coordinator.cancelEditing();
      coordinator.revertDraft();
      const saveResult = await coordinator.save();
      const reconcileResult = await coordinator.reconcile();

      expect(editResult).toBe(false);
      expect(saveResult).toBe(false);
      expect(reconcileResult).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should synchronously mask all public signals when sessionState transitions away from authenticated', () => {
      mockAuth.sessionState.set('unauthenticated');

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.displayCoordinates()).toHaveLength(0);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isConfigured()).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });

    it('should synchronously mask all public signals when currentRole transitions away from OrchardOwner', () => {
      mockAuth.currentRole.set('Worker');

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
    });

    it('should synchronously mask all public signals when sessionEpoch increments', () => {
      mockAuth.sessionEpoch.set(2);

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
    });

    it('should synchronously mask all public signals when contextService.orchardId mismatches active orchard', () => {
      mockContext.orchardId.set(alternateOrchardId);

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
    });

    it('should completely invalidate and not revive un-reloaded data on A -> B -> A context transitions', () => {
      mockContext.orchardId.set(alternateOrchardId);
      TestBed.flushEffects();

      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);

      mockContext.orchardId.set(validOrchardId);
      TestBed.flushEffects();

      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });
  });

  describe('Session Ownership & Cross-Session Invalidation on Same Orchard Context', () => {
    it('should discard old dirty edits and reload authoritative GET when epoch changes before effect tick on setContext(sameId)', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p1;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.isEditing()).toBe(true);

      mockAuth.sessionEpoch.set(2);

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();

      const p2 = coordinator.setContext(validOrchardId);

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoading()).toBe(true);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.draftCoordinates()).toHaveLength(0);

      const req2 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      expect(req2.request.method).toBe('GET');

      const freshDto: BoundaryDto = {
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'TOKEN_NEW_SESSION=',
      };
      req2.flush(freshDto);
      await p2;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoading()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBe('TOKEN_NEW_SESSION=');
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);

      TestBed.flushEffects();
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.rowVersion()).toBe('TOKEN_NEW_SESSION=');
    });

    it('should discard UNKNOWN_OUTCOME_LOCKED state and reload fresh GET when epoch changes before effect tick on setContext(sameId)', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p1;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      const savePromise = coordinator.save();
      const saveReq = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      saveReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Interrupted' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.needsReconcileConfirm()).toBe(true);

      mockAuth.sessionEpoch.set(2);

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();

      const p2 = coordinator.setContext(validOrchardId);

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoading()).toBe(true);
      const req2 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req2.flush(mockServerBoundaryDto);
      await p2;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoading()).toBe(false);
      expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.needsReconcileConfirm()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);

      TestBed.flushEffects();
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
    });
  });

  describe('Read-Only vs. Explicit Editing & Draft Lifecycle', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;
    });

    it('should ignore coordinate updates when coordinator is in read-only mode', () => {
      expect(coordinator.isEditing()).toBe(false);

      coordinator.updateCoordinates(modifiedDraftCoords);

      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);
    });

    it('should clone canonical coordinates and enter edit mode upon startEditing', () => {
      const activated = coordinator.startEditing();

      expect(activated).toBe(true);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(false);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);
      expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should be idempotent and not overwrite dirty draft if startEditing is called again', () => {
      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      expect(coordinator.isDirty()).toBe(true);

      const secondStart = coordinator.startEditing();

      expect(secondStart).toBe(true);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
    });

    it('should update draft coordinates, flag isDirty, and set EDITING_DIRTY when in edit mode', () => {
      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.canSave()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
      expect(areCoordinatesEqual(coordinator.displayCoordinates(), modifiedDraftCoords)).toBe(true);
      expect(coordinator.saveState()).toBe('EDITING_DIRTY');
    });

    it('should revert draft coordinates and exit edit mode upon cancelEditing', () => {
      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      expect(coordinator.isDirty()).toBe(true);

      coordinator.cancelEditing();

      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);
      expect(areCoordinatesEqual(coordinator.displayCoordinates(), canonicalHoleCoords)).toBe(true);
      expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should revert draft coordinates while remaining in edit mode upon revertDraft', () => {
      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
      expect(coordinator.isDirty()).toBe(true);

      coordinator.revertDraft();

      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), canonicalHoleCoords)).toBe(true);
      expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
    });
  });

  describe('Atomic Owner Clearing & Multiple Orchard Transitions', () => {
    it('should atomically clear old owner coordinates, token, and configured state before GET completes', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p1;

      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.rowVersion()).toBe('AAAAAAAABBB=');
      expect(coordinator.isConfigured()).toBe(true);

      mockContext.orchardId.set(alternateOrchardId);
      const p2 = coordinator.setContext(alternateOrchardId);

      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
      expect(coordinator.isLoading()).toBe(true);
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.draftCoordinates()).toHaveLength(0);
      expect(coordinator.displayCoordinates()).toHaveLength(0);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.isConfigured()).toBe(false);

      const reqB = httpTesting.expectOne(`/api/orchards/${alternateOrchardId}/boundary`);
      reqB.flush({ errorCode: 'Orchard.NotFound' }, { status: 404, statusText: 'Not Found' });
      await p2;

      expect(coordinator.isLoading()).toBe(false);
      expect(coordinator.loadError()).toBe(true);
      expect(coordinator.canonicalCoordinates()).toHaveLength(0);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.isConfigured()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);
    });

    it('should load Orchard B with bit-exact hole coordinates and token upon success', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p1;

      mockContext.orchardId.set(alternateOrchardId);
      const p2 = coordinator.setContext(alternateOrchardId);

      const reqB = httpTesting.expectOne(`/api/orchards/${alternateOrchardId}/boundary`);
      reqB.flush({
        orchardId: alternateOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'TOKEN_ORCHARD_B=',
      });
      await p2;

      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
      expect(coordinator.rowVersion()).toBe('TOKEN_ORCHARD_B=');
      expect(coordinator.isConfigured()).toBe(true);
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), modifiedDraftCoords)).toBe(
        true,
      );
    });
  });

  describe('Authoritative Geometry Preservation & Optimistic Concurrency Save', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
    });

    it('keeps the editable draft and canonical boundary after an overlap rejection without retrying', async () => {
      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(
          { status: 409, errorCode: 'MemberOrchard.BoundaryOverlapsAnotherOrchard' },
          { status: 409, statusText: 'Conflict' },
        );

      expect(await savePromise).toBe(false);
      expect(coordinator.saveState()).toBe('BUSINESS_ERROR_409');
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.draftCoordinates()).toEqual(modifiedDraftCoords);
      expect(coordinator.canonicalCoordinates()).toEqual(canonicalHoleCoords);
      expect(coordinator.rowVersion()).toBe('AAAAAAAABBB=');
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should save modified draft, update canonical coordinates with server response, and exit edit mode upon success', async () => {
      const serverUpdatedCoords: PolygonCoordinates = [
        [
          [106.6812345678, 10.7712345678],
          [106.695, 10.7712345678],
          [106.695, 10.785],
          [106.6812345678, 10.785],
          [106.6812345678, 10.7712345678],
        ],
        [
          [106.683, 10.773],
          [106.687, 10.773],
          [106.687, 10.777],
          [106.683, 10.777],
          [106.683, 10.773],
        ],
      ];

      const updatedDto: BoundaryDto = {
        orchardId: validOrchardId,
        boundary: {
          type: 'Polygon',
          coordinates: serverUpdatedCoords,
        },
        rowVersion: 'TOKEN_2=',
      };

      const savePromise = coordinator.save();

      expect(coordinator.isSaveLocked()).toBe(true);
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        boundary: {
          type: 'Polygon',
          coordinates: modifiedDraftCoords,
        },
        rowVersion: 'AAAAAAAABBB=',
      });
      req.flush(updatedDto);

      const success = await savePromise;

      expect(success).toBe(true);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBe('TOKEN_2=');
      expect(coordinator.isConfigured()).toBe(true);
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), serverUpdatedCoords)).toBe(
        true,
      );
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), serverUpdatedCoords)).toBe(true);
      expect(coordinator.saveState()).toBe('SAVE_SUCCESS');
    });

    it('should preserve untouched floating-point precision and interior exclusion hole rings bit-exact', async () => {
      const serverDto: BoundaryDto = {
        orchardId: validOrchardId,
        boundary: {
          type: 'Polygon',
          coordinates: modifiedDraftCoords,
        },
        rowVersion: 'TOKEN_PRECISION=',
      };

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush(serverDto);

      await savePromise;

      const canonical = coordinator.canonicalCoordinates();
      expect(canonical).toHaveLength(2);
      expect(canonical[0][0][0]).toBe(106.6812345678);
      expect(canonical[0][0][1]).toBe(10.7712345678);
      expect(canonical[1]).toHaveLength(5);
      expect(canonical[1][0][0]).toBe(106.683);
    });

    it('should preserve dirty draft and block cancel/start/setContext while save is pending', async () => {
      const savePromise = coordinator.save();
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);

      coordinator.cancelEditing();
      coordinator.revertDraft();
      coordinator.updateCoordinates(canonicalHoleCoords);
      await coordinator.setContext(validOrchardId);

      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
      expect(coordinator.isEditing()).toBe(true);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'TOKEN_SAVED=',
      });
      await savePromise;

      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
    });

    it('should block save when canSave is false (e.g. not dirty or invalid)', async () => {
      coordinator.revertDraft();
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      const success = await coordinator.save();

      expect(success).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should block duplicate save requests when already SAVING_LOCKED', async () => {
      const savePromise1 = coordinator.save();
      expect(coordinator.isSaveLocked()).toBe(true);

      const savePromise2 = coordinator.save();
      expect(await savePromise2).toBe(false);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'TOKEN_NEXT=',
      });

      expect(await savePromise1).toBe(true);
    });
  });

  describe('Pending Save & UNKNOWN Lock Method Invocation Matrix (Same Session)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
    });

    it('should reject start, cancel, revert, update, setContext, and duplicate save during pending save', async () => {
      const savePromise = coordinator.save();
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.saveState()).toBe('SAVING_LOCKED');

      const startResult = coordinator.startEditing();
      expect(startResult).toBe(false);

      coordinator.cancelEditing();
      expect(coordinator.isEditing()).toBe(true);

      coordinator.revertDraft();
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);

      coordinator.updateCoordinates(canonicalHoleCoords);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);

      await coordinator.setContext(validOrchardId);

      const dupSave = await coordinator.save();
      expect(dupSave).toBe(false);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'TOKEN_SAVED_MATRIX=',
      });
      await savePromise;

      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.rowVersion()).toBe('TOKEN_SAVED_MATRIX=');
    });

    it('should reject start, cancel, revert, update, setContext, and save during UNKNOWN_OUTCOME_LOCKED', async () => {
      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Interrupted' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.needsReconcileConfirm()).toBe(true);

      const startResult = coordinator.startEditing();
      expect(startResult).toBe(false);

      coordinator.cancelEditing();
      expect(coordinator.isEditing()).toBe(true);

      coordinator.revertDraft();
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);

      coordinator.updateCoordinates(canonicalHoleCoords);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);

      await coordinator.setContext(validOrchardId);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);

      const dupSave = await coordinator.save();
      expect(dupSave).toBe(false);

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
    });
  });

  describe('Error Handling, Draft Retention, and Toast Suppression', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
    });

    it('should retain draft coordinates and stay in edit mode on HTTP 400 validation error, dispatching toast', async () => {
      const addSpy = vi.spyOn(messageService, 'add');

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush(
        {
          errorCode: 'Common.ValidationFailed',
          validationErrors: [{ field: 'boundary.coordinates', code: 'Boundary.InvalidRing' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      const success = await savePromise;

      expect(success).toBe(false);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
      expect(addSpy).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
        }),
      );
    });

    it('should suppress error toast when error is an instance of HandledHttpError', async () => {
      const addSpy = vi.spyOn(messageService, 'add');
      const handledErr = new HandledHttpError(
        new HttpErrorResponse({ status: 409, statusText: 'Conflict' }),
      );
      vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValueOnce(handledErr);

      const success = await coordinator.save();

      expect(success).toBe(false);
      expect(addSpy).not.toHaveBeenCalled();
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
    });

    it('should retain draft coordinates on HTTP 409 concurrency conflict', async () => {
      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush(
        {
          errorCode: 'Common.ConcurrencyConflict',
          detail: 'Boundary updated by another session.',
        },
        { status: 409, statusText: 'Conflict' },
      );

      const success = await savePromise;

      expect(success).toBe(false);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.saveState()).toBe('CONFLICT_409');
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
    });

    it('should lock into UNKNOWN_OUTCOME_LOCKED on network drop (status 0), preserve draft, and signal needsReconcileConfirm', async () => {
      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      const success = await savePromise;

      expect(success).toBe(false);
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.needsReconcileConfirm()).toBe(true);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
    });
  });

  describe('Reconcile Lifecycle, Safety Locking, and Stale Transitions', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Interrupted' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.needsReconcileConfirm()).toBe(true);
    });

    it('should refuse reconcile if not in UNKNOWN_OUTCOME_LOCKED state', async () => {
      boundaryService.setSaveState('IDLE_PRISTINE');
      expect(coordinator.needsReconcileConfirm()).toBe(false);

      const success = await coordinator.reconcile();

      expect(success).toBe(false);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/boundary`);
    });

    it('should reconcile latest server state upon explicit confirmation, unlocking and exiting edit mode', async () => {
      const reconciledCoords: PolygonCoordinates = [
        [
          [106.682, 10.772],
          [106.692, 10.772],
          [106.692, 10.782],
          [106.682, 10.782],
          [106.682, 10.772],
        ],
      ];

      const reconcilePromise = coordinator.reconcile();

      expect(coordinator.isReconciling()).toBe(true);
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      expect(req.request.method).toBe('GET');
      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: reconciledCoords },
        rowVersion: 'TOKEN_RECONCILED=',
      });

      const success = await reconcilePromise;

      expect(success).toBe(true);
      expect(coordinator.isReconciling()).toBe(false);
      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.needsReconcileConfirm()).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBe('TOKEN_RECONCILED=');
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), reconciledCoords)).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), reconciledCoords)).toBe(true);
    });

    it('should keep UNKNOWN_OUTCOME_LOCKED and preserve draft if reconcile server request fails', async () => {
      const addSpy = vi.spyOn(messageService, 'add');

      const reconcilePromise = coordinator.reconcile();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);
      req.flush(
        { errorCode: 'Server.Unavailable', detail: 'Database unreachable.' },
        { status: 503, statusText: 'Service Unavailable' },
      );

      const success = await reconcilePromise;

      expect(success).toBe(false);
      expect(coordinator.isReconciling()).toBe(false);
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.needsReconcileConfirm()).toBe(true);
      expect(areCoordinatesEqual(coordinator.draftCoordinates(), modifiedDraftCoords)).toBe(true);
      expect(addSpy).toHaveBeenCalledTimes(1);
    });

    it('should discard reconcile result and not mutate state if epoch changes while reconcile is pending', async () => {
      const reconcilePromise = coordinator.reconcile();
      expect(coordinator.isReconciling()).toBe(true);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      mockAuth.sessionEpoch.set(2);

      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'STALE_RECONCILE_TOKEN=',
      });

      const success = await reconcilePromise;
      expect(success).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });

    it('should not dispatch reconcile error toast if session epoch changed while reconcile was pending', async () => {
      const addSpy = vi.spyOn(messageService, 'add');
      const reconcilePromise = coordinator.reconcile();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      mockAuth.sessionEpoch.set(2);

      req.flush(
        { errorCode: 'Server.Unavailable', detail: 'Database unreachable.' },
        { status: 503, statusText: 'Service Unavailable' },
      );

      const success = await reconcilePromise;
      expect(success).toBe(false);
      expect(addSpy).not.toHaveBeenCalled();
    });
  });

  describe('Stale Response and Lifecycle Invalidation', () => {
    it('should discard stale load response if context orchard changed before response arrived', async () => {
      const loadPromise = coordinator.setContext(validOrchardId);

      const req1 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      mockContext.orchardId.set(alternateOrchardId);
      const loadPromise2 = coordinator.setContext(alternateOrchardId);
      const req2 = httpTesting.expectOne(`/api/orchards/${alternateOrchardId}/boundary`);

      req1.flush(mockServerBoundaryDto);
      await loadPromise;

      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);

      req2.flush({
        orchardId: alternateOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'ALT_TOKEN=',
      });
      await loadPromise2;

      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
      expect(coordinator.rowVersion()).toBe('ALT_TOKEN=');
    });

    it('should discard stale load error and not mark loadError if context changed before error response arrived', async () => {
      const loadPromise1 = coordinator.setContext(validOrchardId);
      const req1 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      mockContext.orchardId.set(alternateOrchardId);
      const loadPromise2 = coordinator.setContext(alternateOrchardId);
      const req2 = httpTesting.expectOne(`/api/orchards/${alternateOrchardId}/boundary`);

      req1.flush({ errorCode: 'Server.Error' }, { status: 500, statusText: 'Internal Error' });
      await loadPromise1;

      expect(coordinator.loadError()).toBe(false);

      req2.flush({
        orchardId: alternateOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'ALT_TOKEN_2=',
      });
      await loadPromise2;

      expect(coordinator.loadError()).toBe(false);
      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
    });

    it('should discard stale save response if coordinator was destroyed before response arrived', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      coordinator.ngOnDestroy();

      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'STALE_SAVE_TOKEN=',
      });

      const success = await savePromise;

      expect(success).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });

    it('should discard stale save response if session epoch changed before response arrived', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      mockAuth.sessionEpoch.set(2);

      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        rowVersion: 'STALE_EPOCH_SAVE_TOKEN=',
      });

      const success = await savePromise;

      expect(success).toBe(false);
      expect(coordinator.rowVersion()).toBeUndefined();
    });

    it('should not dispatch error toast if save error arrives after coordinator is destroyed', async () => {
      const addSpy = vi.spyOn(messageService, 'add');

      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);

      const savePromise = coordinator.save();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/boundary`);

      coordinator.ngOnDestroy();

      req.flush(
        { errorCode: 'Common.ValidationFailed' },
        { status: 400, statusText: 'Bad Request' },
      );

      const success = await savePromise;

      expect(success).toBe(false);
      expect(addSpy).not.toHaveBeenCalled();
    });
  });

  describe('Structural Geometry Validation', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      coordinator.startEditing();
      coordinator.updateCoordinates(modifiedDraftCoords);
    });

    it('should update validity signal and block canSave when geometry validator reports invalid', () => {
      expect(coordinator.isValid()).toBe(true);
      expect(coordinator.canSave()).toBe(true);

      const invalidReport: GeometryValidationResult = {
        isValid: false,
        errors: ['Self-intersection detected at vertex 2.'],
        warnings: [],
      };
      coordinator.updateValidation(invalidReport);

      expect(coordinator.isValid()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      const validReport: GeometryValidationResult = {
        isValid: true,
        errors: [],
        warnings: [],
      };
      coordinator.updateValidation(validReport);

      expect(coordinator.isValid()).toBe(true);
      expect(coordinator.canSave()).toBe(true);
    });
  });

  describe('Orchard Relocation', () => {
    it('relocates configured boundary and updates canonical coordinates and rowVersion', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/boundary`)
        .flush(mockServerBoundaryDto);
      await p;

      const relocPromise = coordinator.relocate({ longitude: 106.9, latitude: 10.9 });
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/relocate`);
      expect(req.request.method).toBe('POST');
      req.flush({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: modifiedDraftCoords },
        boundaryRowVersion: 'RELOC_TOKEN=',
        relocatedZoneCount: 1,
        relocatedRowCount: 2,
        relocatedPositionCount: 10,
        capturedPreRelocateVersionId: 'pre-reloc-1',
      });

      const outcome = await relocPromise;
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.response.capturedPreRelocateVersionId).toBe('pre-reloc-1');
      }
      expect(coordinator.rowVersion()).toBe('RELOC_TOKEN=');
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), modifiedDraftCoords)).toBe(
        true,
      );
      expect(coordinator.isEditing()).toBe(false);
    });
  });
});
