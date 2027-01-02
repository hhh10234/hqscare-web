import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { BoundaryResponse as BoundaryDto } from '@api/models/boundary-response';
import { AuthService } from '@core/auth/auth.service';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardBoundaryService } from './orchard-boundary.service';

describe('OrchardBoundaryService', () => {
  let service: OrchardBoundaryService;
  let httpTesting: HttpTestingController;

  const orchardIdA = '11111111-1111-1111-1111-111111111111';
  const orchardIdB = '22222222-2222-2222-2222-222222222222';

  const mockCoords: PolygonCoordinates = [
    [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ],
  ];

  const mockConfiguredBoundary: BoundaryDto = {
    orchardId: orchardIdA,
    boundary: {
      type: 'Polygon',
      coordinates: mockCoords,
    },
    rowVersion: 'AAAAAAAABBB=',
  };

  const mockUnconfiguredBoundary: BoundaryDto = {
    orchardId: orchardIdA,
    boundary: null,
    rowVersion: 'AAAAAAAACCC=',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardBoundaryService,
        {
          provide: AuthService,
          useValue: {
            sessionState: signal('authenticated'),
            sessionEpoch: signal(1),
            currentRole: signal('OrchardOwner'),
          },
        },
      ],
    });

    service = TestBed.inject(OrchardBoundaryService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  describe('loadBoundary', () => {
    it('should load configured boundary and populate state signals', async () => {
      const loadPromise = service.loadBoundary(orchardIdA);

      expect(service.isLoading()).toBe(true);
      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      expect(req.request.method).toBe('GET');
      req.flush(mockConfiguredBoundary);

      const draft = await loadPromise;
      expect(service.isLoading()).toBe(false);
      expect(service.isConfigured()).toBe(true);
      expect(draft.isConfigured).toBe(true);
      expect(draft.coordinates).toEqual(mockCoords);
      expect(draft.rowVersion).toBe('AAAAAAAABBB=');
    });

    it('should load unconfigured boundary (boundary === null) gracefully with rowVersion preserved', async () => {
      const loadPromise = service.loadBoundary(orchardIdA);

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush(mockUnconfiguredBoundary);

      const draft = await loadPromise;
      expect(service.isLoading()).toBe(false);
      expect(service.isConfigured()).toBe(false);
      expect(draft.isConfigured).toBe(false);
      expect(draft.coordinates).toEqual([]);
      expect(draft.rowVersion).toBe('AAAAAAAACCC=');
    });

    it('should discard stale response when switching orchards before earlier response completes', async () => {
      const loadAPromise = service.loadBoundary(orchardIdA);
      const loadBPromise = service.loadBoundary(orchardIdB);

      // Fulfill B first, then A
      const reqB = httpTesting.expectOne(`/api/orchards/${orchardIdB}/boundary`);
      reqB.flush({
        orchardId: orchardIdB,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER_B',
      });

      const reqA = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      reqA.flush({
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER_A',
      });

      await expect(loadAPromise).rejects.toThrow('STALE_REQUEST');
      await loadBPromise;

      expect(service.currentOrchardId()).toBe(orchardIdB);
      expect(service.boundary()?.orchardId).toBe(orchardIdB);
      expect(service.boundary()?.rowVersion).toBe('VER_B');
    });
  });

  describe('saveBoundary & safe-save state machine', () => {
    it('should transition to SAVING_LOCKED then SAVE_SUCCESS on HTTP 200', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'AAAAAAAABBB=');

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        boundary: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
        rowVersion: 'AAAAAAAABBB=',
      });

      const updatedDto: BoundaryDto = {
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'UPDATED_VER=',
      };
      req.flush(updatedDto);

      const result = await savePromise;
      expect(result).toEqual(updatedDto);
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      expect(service.boundary()?.rowVersion).toBe('UPDATED_VER=');
    });

    it('should transition to CONFLICT_409 on status 409 Common.ConcurrencyConflict', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'AAAAAAAABBB=');

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush(
        { errorCode: 'Common.ConcurrencyConflict', title: 'Conflict' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(savePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('CONFLICT_409');
      expect(service.saveError()).toContain('updated by another session');
    });

    it('should transition to BUSINESS_ERROR_409 on domain validation error', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'AAAAAAAABBB=');

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush(
        { errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary', title: 'Business Error' },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(savePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe(
        'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
      );
    });

    it('should map overlapping boundary errors and allow editing without clearing the saved boundary', async () => {
      const load = service.loadBoundary(orchardIdA);
      httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`).flush(mockConfiguredBoundary);
      await load;
      const draft = structuredClone(mockCoords);
      const save = service.saveBoundary(orchardIdA, draft, 'AAAAAAAABBB=');
      const rejected = expect(save).rejects.toBeTruthy();
      httpTesting
        .expectOne(`/api/orchards/${orchardIdA}/boundary`)
        .flush(
          { errorCode: 'MemberOrchard.BoundaryOverlapsAnotherOrchard' },
          { status: 409, statusText: 'Conflict' },
        );
      await rejected;

      expect(service.saveState()).toBe('BUSINESS_ERROR_409');
      expect(service.saveError()).toBe(
        'The orchard boundary overlaps another orchard. Adjust the boundary and save again.',
      );
      expect(service.boundary()).toEqual(mockConfiguredBoundary);
      expect(draft).toEqual(mockCoords);
      httpTesting.expectNone(`/api/orchards/${orchardIdA}/boundary`);
    });

    it('should transition to UNKNOWN_OUTCOME_LOCKED on status 0 (network drop) and preserve draft lock', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'AAAAAAAABBB=');

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      await expect(savePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(service.saveError()).toContain('saving is locked to prevent duplicate changes');
    });

    it('should transition to UNKNOWN_OUTCOME_LOCKED on status 500 server error', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'AAAAAAAABBB=');

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush({ title: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });

      await expect(savePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    });

    it('should reject saveBoundary while locked in UNKNOWN_OUTCOME_LOCKED state without making network requests', async () => {
      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      await expect(service.saveBoundary(orchardIdA, mockCoords, 'VER=')).rejects.toThrow(
        'Save operation is currently locked.',
      );
      httpTesting.expectNone(`/api/orchards/${orchardIdA}/boundary`);
    });

    it('should reconcile boundary from server, unlocking to IDLE_PRISTINE on success', async () => {
      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const recPromise = service.reconcileBoundary(orchardIdA);
      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush({
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'REC_VER=',
      });

      const res = await recPromise;
      expect(res.rowVersion).toBe('REC_VER=');
      expect(service.saveState()).toBe('IDLE_PRISTINE');
      expect(service.saveError()).toBeNull();
    });

    it('should reset state cleanly when SessionDiscardedError occurs without locking to UNKNOWN_OUTCOME_LOCKED', async () => {
      const errorEvent = new ProgressEvent('error');
      Object.defineProperty(errorEvent, 'name', { value: 'SessionDiscardedError' });
      Object.defineProperty(errorEvent, 'message', { value: 'Session discarded' });

      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'VER=');
      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.error(errorEvent);

      await expect(savePromise).rejects.toBeTruthy();
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should ignore deferred reconcileBoundary response when resetState switched to another orchard', async () => {
      service.setSaveState('UNKNOWN_OUTCOME_LOCKED');

      const recPromise = service.reconcileBoundary(orchardIdA);
      service.resetState(orchardIdB);

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush({
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'REC_VER=',
      });

      await expect(recPromise).rejects.toThrow('STALE_REQUEST');
      expect(service.boundary()).toBeNull();
      expect(service.currentOrchardId()).toBe(orchardIdB);
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should ignore deferred saveBoundary response when resetState switched to another orchard', async () => {
      const savePromise = service.saveBoundary(orchardIdA, mockCoords, 'VER=');
      service.resetState(orchardIdB);

      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/boundary`);
      req.flush({
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'SAVED_VER=',
      });

      const res = await savePromise;
      expect(res.rowVersion).toBe('SAVED_VER=');
      expect(service.boundary()).toBeNull();
      expect(service.currentOrchardId()).toBe(orchardIdB);
      expect(service.saveState()).toBe('IDLE_PRISTINE');
    });

    it('should relocate orchard boundary cleanly and update boundary signal + rowVersion', async () => {
      const relocatedPromise = service.relocateOrchard(
        orchardIdA,
        { longitude: 106.8, latitude: 10.9 },
        'AAAAAAAABBB=',
      );

      expect(service.saveState()).toBe('SAVING_LOCKED');
      const req = httpTesting.expectOne(`/api/orchards/${orchardIdA}/relocate`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        targetCenter: { longitude: 106.8, latitude: 10.9 },
        boundaryRowVersion: 'AAAAAAAABBB=',
      });

      req.flush({
        orchardId: orchardIdA,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        boundaryRowVersion: 'RELOCATED_VER=',
        relocatedZoneCount: 3,
        relocatedRowCount: 9,
        relocatedPositionCount: 45,
        capturedPreRelocateVersionId: 'ver-pre-1',
      });

      const res = await relocatedPromise;
      expect(res.boundaryRowVersion).toBe('RELOCATED_VER=');
      expect(res.capturedPreRelocateVersionId).toBe('ver-pre-1');
      expect(service.saveState()).toBe('SAVE_SUCCESS');
      expect(service.boundary()?.rowVersion).toBe('RELOCATED_VER=');
    });
  });
});
