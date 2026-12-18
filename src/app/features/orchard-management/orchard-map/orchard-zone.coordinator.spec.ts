import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { vi } from 'vitest';
import { Api } from '@api/api';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ZoneMapListResponse as ZoneMapListDto } from '@api/models/zone-map-list-response';
import { AuthService } from '@core/auth/auth.service';
import { TRACE_ID_SUFFIX_TEMPLATE } from '@core/http/constants/http-error.constants';
import { GeometryValidationResult, PolygonCoordinates } from './models/orchard-geo.model';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardZoneService } from './services/orchard-zone.service';
import { areCoordinatesEqual } from './utils/orchard-geo.util';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';

describe('OrchardZoneCoordinator', () => {
  let coordinator: OrchardZoneCoordinator;
  let zoneService: OrchardZoneService;
  let httpTesting: HttpTestingController;
  let messageService: MessageService;

  const flushMicrotasks = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  };

  const validOrchardId = '11111111-1111-1111-1111-111111111111';
  const alternateOrchardId = '22222222-2222-2222-2222-222222222222';
  const zoneIdA = 'aaaa1111-aaaa-1111-aaaa-111111111111';
  const zoneIdB = 'bbbb2222-bbbb-2222-bbbb-222222222222';

  const mockAuth = {
    sessionState: signal<'authenticated' | 'unauthenticated' | 'expired'>('authenticated'),
    sessionEpoch: signal<number>(1),
    currentRole: signal<string | null>('OrchardOwner'),
  };

  const mockContext = {
    orchardId: signal<string | null>(validOrchardId),
  };

  const canonicalHoleCoords: PolygonCoordinates = [
    [
      [106.681, 10.771],
      [106.691, 10.771],
      [106.691, 10.781],
      [106.681, 10.781],
      [106.681, 10.771],
    ],
    [
      [106.683, 10.773],
      [106.687, 10.773],
      [106.687, 10.777],
      [106.683, 10.777],
      [106.683, 10.773],
    ],
  ];

  const modifiedCoords: PolygonCoordinates = [
    [
      [106.681, 10.771],
      [106.695, 10.771],
      [106.695, 10.785],
      [106.681, 10.785],
      [106.681, 10.771],
    ],
  ];

  const mockZoneA: ZoneDto = {
    id: zoneIdA,
    orchardId: validOrchardId,
    zoneName: 'Khu A',
    zonePolygon: {
      type: 'Polygon',
      coordinates: canonicalHoleCoords,
    },
    rowVersion: 'TOKEN_ZONE_A=',
  };

  const mockZoneB: ZoneDto = {
    id: zoneIdB,
    orchardId: validOrchardId,
    zoneName: 'Khu B',
    zonePolygon: {
      type: 'Polygon',
      coordinates: modifiedCoords,
    },
    rowVersion: 'TOKEN_ZONE_B=',
  };

  const mockAllZonesPayload: ZoneMapListDto = {
    items: [mockZoneA, mockZoneB],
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
        MessageService,
        Api,
        OrchardZoneService,
        OrchardZoneCoordinator,
        { provide: AuthService, useValue: mockAuth },
        { provide: OrchardContextService, useValue: mockContext },
      ],
    });

    coordinator = TestBed.inject(OrchardZoneCoordinator);
    zoneService = TestBed.inject(OrchardZoneService);
    httpTesting = TestBed.inject(HttpTestingController);
    messageService = TestBed.inject(MessageService);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { [TRACE_ID_SUFFIX_TEMPLATE]: TRACE_ID_SUFFIX_TEMPLATE }, true);
    translate.use('en');
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  describe('Bootstrap & Context Entry (setContext)', () => {
    it('should initialize in unauthenticated pristine state before setContext', () => {
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
    });

    it('should load all zones authoritatively and establish complete view mode on setContext', async () => {
      const setContextPromise = coordinator.setContext(validOrchardId);

      expect(coordinator.isLoadingAllZones()).toBe(true);
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      expect(req.request.method).toBe('GET');
      req.flush(mockAllZonesPayload);

      await setContextPromise;

      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(2);
      expect(coordinator.allZones()[0].id).toBe(zoneIdA);
      expect(coordinator.allZones()[1].id).toBe(zoneIdB);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
    });

    it('should treat empty zone items array as authoritative complete success', async () => {
      const setContextPromise = coordinator.setContext(validOrchardId);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req.flush({ items: [] });

      await setContextPromise;

      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.allZonesError()).toBeNull();
    });

    it('should mark collection incomplete and record error on server 500 failure', async () => {
      const setContextPromise = coordinator.setContext(validOrchardId);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req.flush(
        { errorCode: 'Server.Error', detail: 'Database error' },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await setContextPromise;

      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.allZonesError()).toBeTruthy();
    });

    it('should reset context immediately when empty orchardId is passed', () => {
      coordinator.resetContext();
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
    });

    it('should not re-request all zones on duplicate setContext with same ID if clean', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p1;

      expect(coordinator.isAllZonesComplete()).toBe(true);

      const p2 = coordinator.setContext(validOrchardId);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
      await p2;
    });

    it('should retry collection loading on setContext(sameId) if previous attempt was incomplete or failed', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      const req1 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req1.flush(
        { errorCode: 'InternalError', detail: 'Server error' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await p1;

      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZonesError()).toBeTruthy();

      const p2 = coordinator.setContext(validOrchardId);
      const req2 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req2.flush(mockAllZonesPayload);
      await p2;

      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZonesError()).toBeNull();
      expect(coordinator.allZones()).toHaveLength(2);
    });

    it('should not cancel inflight detail loading on same-owner setContext(sameId)', async () => {
      const pInit = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await pInit;

      const pSelect = coordinator.selectZone(zoneIdA);
      expect(coordinator.detailLoading()).toBe(true);

      const pReentry = coordinator.setContext(validOrchardId);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
      await pReentry;

      expect(coordinator.detailLoading()).toBe(true);
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      reqDetail.flush(mockZoneA);
      await pSelect;

      expect(coordinator.detailLoading()).toBe(false);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdA);
    });

    it('should completely clear state and not revive stale data on A -> B -> A transitions', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p1;

      mockContext.orchardId.set(alternateOrchardId);
      TestBed.flushEffects();

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(0);

      mockContext.orchardId.set(validOrchardId);
      TestBed.flushEffects();

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(0);
    });
  });

  describe('Collection Refresh (reloadAllZones)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('should refresh all zones and update collection', async () => {
      const reloadPromise = coordinator.reloadAllZones();
      expect(coordinator.isLoadingAllZones()).toBe(true);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      const updatedPayload: ZoneMapListDto = {
        items: [mockZoneA],
      };
      req.flush(updatedPayload);

      await reloadPromise;

      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(1);
    });

    it('should preserve last known snapshot but mark incomplete on refresh error', async () => {
      expect(coordinator.allZones()).toHaveLength(2);

      const reloadPromise = coordinator.reloadAllZones();
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req.flush({ errorCode: 'Server.Error' }, { status: 503, statusText: 'Service Unavailable' });

      await reloadPromise;

      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(2); // Retains last snapshot
      expect(coordinator.allZonesError()).toBeTruthy();
    });

    it('should ignore reloadAllZones when draft is dirty', () => {
      coordinator.startCreate();
      coordinator.updateZoneName('New Zone');
      expect(coordinator.isDirty()).toBe(true);

      coordinator.reloadAllZones();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
    });

    it('should ignore reloadAllZones when save is locked', () => {
      zoneService.setSaveState('SAVING_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);

      coordinator.reloadAllZones();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
    });
  });

  describe('Selection & Detail Loading (selectZone)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('should clear selection when null is passed', () => {
      coordinator.selectZone(null);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.mode()).toBe('VIEW');
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
    });

    it('should ignore selectZone if zone ID does not exist in complete collection', () => {
      coordinator.selectZone('non-existent-zone-id');
      expect(coordinator.selectedZoneId()).toBeNull();
      httpTesting.expectNone((r) => r.url.includes('/zones/non-existent-zone-id'));
    });

    it('should fetch authoritative detail, preserve holes bit-exact, and establish read-only view', async () => {
      const selectPromise = coordinator.selectZone(zoneIdA);

      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.selectedZone()).toBeNull(); // detail pending
      expect(coordinator.detailLoading()).toBe(true);
      expect(coordinator.rowVersion()).toBeUndefined();

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      expect(req.request.method).toBe('GET');
      req.flush(mockZoneA);

      await selectPromise;

      expect(coordinator.detailLoading()).toBe(false);
      expect(coordinator.selectedZone()).toEqual(mockZoneA);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A=');
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), canonicalHoleCoords)).toBe(
        true,
      );
    });

    it('should not allow edit mode and should record error when detail fetch fails', async () => {
      const selectPromise = coordinator.selectZone(zoneIdA);

      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      req.flush(
        { errorCode: 'Zone.NotFound', detail: 'Zone not found' },
        { status: 404, statusText: 'Not Found' },
      );

      await selectPromise;

      expect(coordinator.detailLoading()).toBe(false);
      expect(coordinator.detailError()).toBeTruthy();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();

      // startEditing MUST fail because detail failed to load
      const started = coordinator.startEditing();
      expect(started).toBe(false);
      expect(coordinator.isEditing()).toBe(false);
    });

    it('should discard out-of-order detail response from zone A if zone B was selected next', async () => {
      const p1 = coordinator.selectZone(zoneIdA);
      const reqA = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);

      const p2 = coordinator.selectZone(zoneIdB);
      const reqB = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdB}`);

      // Zone B completes first
      reqB.flush(mockZoneB);
      await p2;

      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdB);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_B=');

      // Delayed Zone A completes later
      reqA.flush(mockZoneA);
      await p1;

      // Must remain Zone B!
      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdB);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_B=');
    });

    it('should block selectZone when current draft is dirty', () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Dirty Create');
      expect(coordinator.isDirty()).toBe(true);

      coordinator.selectZone(zoneIdA);
      expect(coordinator.mode()).toBe('CREATE');
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
    });

    it('should not re-request detail when selectZone is called with already loaded zoneId', async () => {
      const p1 = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await p1;

      expect(coordinator.selectedZone()?.id).toBe(zoneIdA);
      expect(coordinator.detailLoading()).toBe(false);

      coordinator.selectZone(zoneIdA);
      httpTesting.expectNone((r) => r.url.includes(`/zones/${zoneIdA}`));
    });

    it('should clear selection and drafts when selected zone is removed in collection reload', async () => {
      const p1 = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await p1;

      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.selectedZone()).not.toBeNull();
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A=');

      const reloadP = coordinator.reloadAllZones();
      const reqReload = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReload.flush({
        items: [mockZoneB],
      });
      await reloadP;

      expect(coordinator.allZones()).toHaveLength(1);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.draftZoneName()).toBe('');
    });

    it('should discard delayed detail response for a zone removed during reloadAllZones', async () => {
      const p1 = coordinator.selectZone(zoneIdA);
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);

      const reloadP = coordinator.reloadAllZones();
      const reqReload = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReload.flush({
        items: [mockZoneB],
      });
      await reloadP;

      expect(coordinator.selectedZoneId()).toBeNull();

      reqDetail.flush(mockZoneA);
      await p1;

      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
    });
  });

  describe('Explicit Local Draft Lifecycle (Create, Edit, Cancel, Revert)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('should enter CREATE mode with empty draft and allow name and coordinates editing', () => {
      const started = coordinator.startCreate();
      expect(started).toBe(true);
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.isDirty()).toBe(false);

      coordinator.updateZoneName('   Vùng Mới   ');
      coordinator.updateCoordinates(modifiedCoords);

      expect(coordinator.draftZoneName()).toBe('   Vùng Mới   ');
      expect(coordinator.isNameValid()).toBe(true);
      expect(coordinator.isGeometryValid()).toBe(true);
      expect(coordinator.isValid()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
    });

    it('should validate zone name length between 1 and 100 characters', () => {
      coordinator.startCreate();

      coordinator.updateZoneName('   ');
      expect(coordinator.isNameValid()).toBe(false);

      coordinator.updateZoneName('A');
      expect(coordinator.isNameValid()).toBe(true);

      coordinator.updateZoneName('A'.repeat(100));
      expect(coordinator.isNameValid()).toBe(true);

      coordinator.updateZoneName('A'.repeat(101));
      expect(coordinator.isNameValid()).toBe(false);
    });

    it('should cancel create draft and revert cleanly to pristine VIEW mode', () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Draft to cancel');
      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.isDirty()).toBe(true);

      coordinator.cancelEditing();

      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.draftZoneName()).toBe('');
      expect(coordinator.draftCoordinates()).toHaveLength(0);
    });

    it('should revert draft in create mode to empty', () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Draft to revert');
      expect(coordinator.isDirty()).toBe(true);

      coordinator.revertDraft();

      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.draftZoneName()).toBe('');
    });

    it('should enter EDIT mode after authoritative detail and allow draft editing', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const started = coordinator.startEditing();
      expect(started).toBe(true);
      expect(coordinator.mode()).toBe('EDIT');
      expect(coordinator.isEditing()).toBe(true);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A=');

      // Modifying name makes it dirty
      coordinator.updateZoneName('Khu A Đổi Tên');
      expect(coordinator.isDirty()).toBe(true);

      // Revert restores canonical name
      coordinator.revertDraft();
      expect(coordinator.draftZoneName()).toBe('Khu A');
      expect(coordinator.isDirty()).toBe(false);

      // Modifying coordinates makes it dirty
      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.isDirty()).toBe(true);

      // Cancel exits edit mode and restores canonical coordinates
      coordinator.cancelEditing();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(areCoordinatesEqual(coordinator.canonicalCoordinates(), canonicalHoleCoords)).toBe(
        true,
      );
    });

    it('should be idempotent on repeated startEditing or startCreate calls', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Modified Once');

      // Calling startEditing again does not wipe out dirty changes
      const secondStart = coordinator.startEditing();
      expect(secondStart).toBe(true);
      expect(coordinator.draftZoneName()).toBe('Modified Once');
    });

    it('should accept geometry validation results via updateValidation', () => {
      coordinator.startCreate();
      const validationResult: GeometryValidationResult = {
        isValid: true,
        errors: [],
        warnings: [],
      };

      coordinator.updateValidation(validationResult);
      expect(coordinator.isGeometryValid()).toBe(true);
    });

    it.each(['SAVING_LOCKED', 'UNKNOWN_OUTCOME_LOCKED'] as const)(
      'should preserve active dirty EDIT draft and block all transitions and modifications when save state is %s',
      async (lockedState) => {
        const selectP = coordinator.selectZone(zoneIdA);
        httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
        await selectP;

        coordinator.startEditing();
        coordinator.updateZoneName('Tên Đang Sửa Dở');
        coordinator.updateCoordinates(modifiedCoords);
        expect(coordinator.mode()).toBe('EDIT');
        expect(coordinator.isDirty()).toBe(true);

        zoneService.setSaveState(lockedState);
        expect(coordinator.isSaveLocked()).toBe(true);
        expect(coordinator.saveState()).toBe(lockedState);

        // Attempt transitions & actions while locked
        expect(coordinator.startCreate()).toBe(false);
        expect(coordinator.startEditing()).toBe(false);

        coordinator.selectZone(zoneIdB);
        coordinator.setContext(validOrchardId);
        coordinator.reloadAllZones();
        coordinator.cancelEditing();
        coordinator.revertDraft();
        coordinator.updateZoneName('Tên Bị Chặn');
        coordinator.updateCoordinates(canonicalHoleCoords);

        // Assert state is completely preserved
        expect(coordinator.mode()).toBe('EDIT');
        expect(coordinator.selectedZoneId()).toBe(zoneIdA);
        expect(coordinator.draftZoneName()).toBe('Tên Đang Sửa Dở');
        expect(coordinator.draftCoordinates()).toEqual(modifiedCoords);
        expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A=');
        expect(coordinator.isDirty()).toBe(true);
        expect(coordinator.isSaveLocked()).toBe(true);

        // No HTTP requests issued
        httpTesting.expectNone((r) => r.url.includes('/zones'));
      },
    );

    it('should block startCreate when in dirty EDIT mode and preserve existing edit draft', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Editing Name Dirty');
      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.mode()).toBe('EDIT');

      const createAttempt = coordinator.startCreate();
      expect(createAttempt).toBe(false);

      expect(coordinator.mode()).toBe('EDIT');
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.draftZoneName()).toBe('Editing Name Dirty');
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A=');
      expect(coordinator.isDirty()).toBe(true);
      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('should preserve active CREATE draft when startCreate is called repeatedly', () => {
      coordinator.startCreate();
      coordinator.updateZoneName('New Zone Draft');
      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.isDirty()).toBe(true);

      const repeatedCreate = coordinator.startCreate();
      expect(repeatedCreate).toBe(true);
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.draftZoneName()).toBe('New Zone Draft');
      expect(coordinator.isDirty()).toBe(true);
    });

    it('should block startEditing if all-zones collection reload failed and marked incomplete', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      expect(coordinator.selectedZone()).not.toBeNull();
      expect(coordinator.isAllZonesComplete()).toBe(true);

      const reloadP = coordinator.reloadAllZones();
      const reqReload = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReload.flush(
        { errorCode: 'InternalError', detail: 'Reload failed' },
        { status: 500, statusText: 'Server Error' },
      );
      await reloadP;

      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZonesError()).toBeTruthy();

      const editAttempt = coordinator.startEditing();
      expect(editAttempt).toBe(false);
      expect(coordinator.isEditing()).toBe(false);

      // Re-query collection successfully restores ability to edit
      const retryReloadP = coordinator.reloadAllZones();
      const reqRetry = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqRetry.flush(mockAllZonesPayload);
      await retryReloadP;

      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZonesError()).toBeNull();

      const retryEdit = coordinator.startEditing();
      expect(retryEdit).toBe(true);
      expect(coordinator.isEditing()).toBe(true);
    });
  });

  describe('Session Ownership & Cross-Session Invalidation on Same Orchard Context', () => {
    it('should discard old dirty edits and reload authoritative all-zones when epoch changes before effect tick on setContext(sameId)', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p1;

      coordinator.startCreate();
      coordinator.updateZoneName('Khu Tạo Dở');
      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.isEditing()).toBe(true);

      mockAuth.sessionEpoch.set(2);

      // Explicitly prime cached false/null before setContext
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.allZones()).toHaveLength(0);

      const p2 = coordinator.setContext(validOrchardId);

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(true);
      expect(coordinator.isEditing()).toBe(false);
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.draftZoneName()).toBe('');
      expect(coordinator.draftCoordinates()).toHaveLength(0);

      const req2 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req2.flush(mockAllZonesPayload);
      await p2;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.isAllZonesComplete()).toBe(true);

      TestBed.flushEffects();
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
    });

    it('should discard UNKNOWN_OUTCOME_LOCKED state and reload fresh GET when epoch changes before effect tick on setContext(sameId)', async () => {
      const p1 = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p1;

      zoneService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.isSaveLocked()).toBe(true);
      expect(coordinator.needsReconcileConfirm()).toBe(true);

      mockAuth.sessionEpoch.set(2);

      // Explicitly prime cached false/null before setContext
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();

      const p2 = coordinator.setContext(validOrchardId);

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(true);

      const req2 = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      req2.flush(mockAllZonesPayload);
      await p2;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.saveState()).toBe('IDLE_PRISTINE');
      expect(coordinator.isSaveLocked()).toBe(false);
      expect(coordinator.needsReconcileConfirm()).toBe(false);

      TestBed.flushEffects();
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.currentOrchardId()).toBe(validOrchardId);
    });

    it('should synchronously mask all public signals when role changes from OrchardOwner', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(2);

      mockAuth.currentRole.set('Worker');

      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.currentOrchardId()).toBeNull();
      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isEditing()).toBe(false);
    });
  });

  describe('Stale Response & Lifecycle Invalidation', () => {
    it('should discard stale loadAllZones response arriving after session epoch changed', async () => {
      const setContextPromise = coordinator.setContext(validOrchardId);
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);

      mockAuth.sessionEpoch.set(2);

      req.flush(mockAllZonesPayload);
      await setContextPromise;

      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.isAllZonesComplete()).toBe(false);
    });

    it('should discard stale loadZoneDetail response arriving after coordinator is destroyed', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;

      const selectPromise = coordinator.selectZone(zoneIdA);
      const req = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);

      coordinator.ngOnDestroy();

      req.flush(mockZoneA);
      await selectPromise;

      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
    });

    it('should not issue network requests from any method after coordinator is destroyed', () => {
      coordinator.ngOnDestroy();

      coordinator.setContext(validOrchardId);
      coordinator.reloadAllZones();
      coordinator.selectZone(zoneIdA);

      httpTesting.expectNone((r) => r.url.includes('/zones'));
    });

    it('should discard delayed collection response and error arriving after fresh reentry on new epoch', async () => {
      let rejectOldCollection!: (reason: unknown) => void;
      const delayedOldPromise = new Promise<ZoneMapListDto>((_, reject) => {
        rejectOldCollection = reject;
      });

      const spyLoadAll = vi.spyOn(zoneService, 'loadAllZones');
      spyLoadAll.mockReturnValueOnce(delayedOldPromise);

      const p1 = coordinator.setContext(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(true);

      // Session epoch advances to 2
      mockAuth.sessionEpoch.set(2);
      spyLoadAll.mockRestore();

      // Fresh reentry in new session on same orchard
      const p2 = coordinator.setContext(validOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(true);
      const reqFresh = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqFresh.flush(mockAllZonesPayload);
      await p2;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(2);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.allZonesError()).toBeNull();

      // Settle old delayed collection with an error
      rejectOldCollection(new Error('Stale collection network failure'));
      await p1;

      // Current fresh context must be completely preserved and NOT corrupted by stale error
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(2);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.allZonesError()).toBeNull();
    });

    it('should discard delayed detail response and error arriving after fresh reentry on new epoch', async () => {
      const pInit = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await pInit;

      let rejectOldDetail!: (reason: unknown) => void;
      const delayedDetailPromise = new Promise<ZoneDto>((_, reject) => {
        rejectOldDetail = reject;
      });

      const spyDetail = vi.spyOn(zoneService, 'loadZoneDetail');
      spyDetail.mockReturnValueOnce(delayedDetailPromise);

      // Start selecting zone A in epoch 1
      const selectOldP = coordinator.selectZone(zoneIdA);
      expect(coordinator.detailLoading()).toBe(true);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);

      // Session epoch advances to 2
      mockAuth.sessionEpoch.set(2);
      spyDetail.mockRestore();

      // Fresh reentry on new epoch
      const pReentry = coordinator.setContext(validOrchardId);
      const reqReentry = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReentry.flush(mockAllZonesPayload);
      await pReentry;

      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.detailLoading()).toBe(false);

      // Select zone B in fresh epoch 2
      const selectNewP = coordinator.selectZone(zoneIdB);
      expect(coordinator.detailLoading()).toBe(true);
      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      const reqDetailB = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdB}`);
      reqDetailB.flush(mockZoneB);
      await selectNewP;

      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdB);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_B=');
      expect(coordinator.detailLoading()).toBe(false);
      expect(coordinator.detailError()).toBeNull();

      // Settle old delayed detail (reject with error)
      rejectOldDetail(new Error('Stale detail error'));
      await selectOldP;

      // Current selection and tokens must remain intact and not corrupted
      expect(coordinator.isContextValid()).toBe(true);
      expect(coordinator.selectedZoneId()).toBe(zoneIdB);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdB);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_B=');
      expect(coordinator.detailLoading()).toBe(false);
      expect(coordinator.detailError()).toBeNull();
    });

    it('should discard delayed detail response when coordinator is destroyed before response arrives', async () => {
      const pInit = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await pInit;

      let resolveDetail!: (value: ZoneDto) => void;
      const delayedDetailPromise = new Promise<ZoneDto>((resolve) => {
        resolveDetail = resolve;
      });
      vi.spyOn(zoneService, 'loadZoneDetail').mockReturnValue(delayedDetailPromise);

      const selectP = coordinator.selectZone(zoneIdA);
      expect(coordinator.detailLoading()).toBe(true);

      coordinator.ngOnDestroy();
      expect(coordinator.isContextValid()).toBe(false);

      resolveDetail(mockZoneA);
      await selectP;

      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.detailLoading()).toBe(false);
    });

    it('should safely ignore resetContext after coordinator is destroyed without invoking service', () => {
      const resetSpy = vi.spyOn(zoneService, 'resetState');
      coordinator.ngOnDestroy();

      coordinator.resetContext();
      expect(resetSpy).not.toHaveBeenCalled();
    });

    it('should handle initial empty items array gracefully as complete', async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush({
        items: [],
      });
      await p;

      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.isLoadingAllZones()).toBe(false);
      expect(coordinator.allZonesError()).toBeNull();
    });
  });

  describe('Slice 3B2 Mutations (save & deleteCurrentZone)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('should successfully save in CREATE mode with code omission and background refresh', async () => {
      expect(coordinator.startCreate()).toBe(true);
      coordinator.updateZoneName('Khu C Mới');
      coordinator.updateCoordinates(canonicalHoleCoords);

      expect(coordinator.isValid()).toBe(true);
      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.canSave()).toBe(true);

      const savePromise = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.activeOperationKind()).toBe('MUTATION_CREATE');

      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      expect(reqPost.request.method).toBe('POST');
      expect(reqPost.request.body).toEqual({
        zoneName: 'Khu C Mới',
        zonePolygon: {
          type: 'Polygon',
          coordinates: canonicalHoleCoords,
        },
      });
      expect('zoneCode' in reqPost.request.body).toBe(false);

      const createdZoneC: ZoneDto = {
        id: 'zoneIdC',
        orchardId: validOrchardId,
        zoneName: 'Khu C Mới',
        zonePolygon: {
          type: 'Polygon',
          coordinates: canonicalHoleCoords,
        },
        rowVersion: 'TOKEN_ZONE_C=',
      };
      reqPost.flush(createdZoneC);
      await flushMicrotasks();

      // Background complete collection refresh (refreshPolicy: none -> single GET all, no paged GET)
      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      expect(reqAll.request.method).toBe('GET');
      reqAll.flush({ items: [mockZoneA, mockZoneB, createdZoneC] });

      const res = await savePromise;
      expect(res).toBe(true);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.activeOperationKind()).toBeNull();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe('zoneIdC');
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_C=');
      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZones()).toHaveLength(3);
      httpTesting.expectNone((r) => r.url.includes('/zones') && !r.url.includes('/all'));
    });

    it('should commit mutation success when CREATE succeeds but background collection refresh fails', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu C Retry');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      const createdZoneC: ZoneDto = {
        id: 'zoneIdC',
        orchardId: validOrchardId,
        zoneName: 'Khu C Retry',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'TOKEN_ZONE_C=',
      };
      reqPost.flush(createdZoneC);
      await flushMicrotasks();

      // Background refresh fails with 500
      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ title: 'Server Error' }, { status: 500, statusText: 'Internal Server Error' });

      const res = await savePromise;
      expect(res).toBe(true);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe('zoneIdC');
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZonesError()).toBe('Failed to load zones');

      // GET-only recovery via reloadAllZones without replaying POST
      const reloadP = coordinator.reloadAllZones();
      const reqReload = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReload.flush({ items: [mockZoneA, mockZoneB, createdZoneC] });
      await reloadP;

      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZonesError()).toBeNull();
      expect(coordinator.allZones()).toHaveLength(3);
      httpTesting.expectNone({ method: 'POST' });
    });

    it('should successfully save in EDIT mode with rowVersion and background refresh', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      expect(coordinator.startEditing()).toBe(true);
      coordinator.updateZoneName('Khu A Tên Mới');

      expect(coordinator.isDirty()).toBe(true);
      expect(coordinator.canSave()).toBe(true);

      const savePromise = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.activeOperationKind()).toBe('MUTATION_EDIT');

      const reqPut = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      expect(reqPut.request.method).toBe('PUT');
      expect(reqPut.request.body).toEqual({
        zoneName: 'Khu A Tên Mới',
        zonePolygon: {
          type: 'Polygon',
          coordinates: canonicalHoleCoords,
        },
        rowVersion: 'TOKEN_ZONE_A=',
      });
      expect('zoneCode' in reqPut.request.body).toBe(false);

      const updatedZoneA: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu A Tên Mới',
        rowVersion: 'TOKEN_ZONE_A_V2=',
      };
      reqPut.flush(updatedZoneA);
      await flushMicrotasks();

      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ items: [updatedZoneA, mockZoneB] });

      const res = await savePromise;
      expect(res).toBe(true);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A_V2=');
      expect(coordinator.isAllZonesComplete()).toBe(true);
    });

    it('should commit mutation success when EDIT succeeds but background collection refresh fails', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      expect(coordinator.startEditing()).toBe(true);
      coordinator.updateZoneName('Khu A Edit Refresh Fail');

      const savePromise = coordinator.save();
      const reqPut = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      const updatedZoneA: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu A Edit Refresh Fail',
        rowVersion: 'TOKEN_ZONE_A_V3=',
      };
      reqPut.flush(updatedZoneA);
      await flushMicrotasks();

      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ title: 'Server Error' }, { status: 500, statusText: 'Internal Server Error' });

      const res = await savePromise;
      expect(res).toBe(true);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.rowVersion()).toBe('TOKEN_ZONE_A_V3=');
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZonesError()).toBe('Failed to load zones');

      // GET-only recovery via reloadAllZones without replaying PUT
      const reloadP = coordinator.reloadAllZones();
      const reqReload = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqReload.flush({ items: [updatedZoneA, mockZoneB] });
      await reloadP;

      expect(coordinator.isAllZonesComplete()).toBe(true);
      expect(coordinator.allZonesError()).toBeNull();
      httpTesting.expectNone({ method: 'PUT' });
    });

    it('should atomically clear selection and revert to VIEW when background refresh collection omits selected zone', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      expect(coordinator.startEditing()).toBe(true);
      coordinator.updateZoneName('Khu A Concurrent Delete');

      const savePromise = coordinator.save();
      const reqPut = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      const updatedZoneA: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu A Concurrent Delete',
        rowVersion: 'TOKEN_ZONE_A_CONCURRENT=',
      };
      reqPut.flush(updatedZoneA);
      await flushMicrotasks();

      // Refreshed collection completely omits zoneIdA (concurrent deletion on server)
      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ items: [mockZoneB] });

      const res = await savePromise;
      expect(res).toBe(true);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.draftCoordinates()).toEqual([]);
      expect(coordinator.isGeometryValid()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(1);
    });

    it('should handle 400 validation error during save and dispatch single error toast with field errors preserved', async () => {
      const toastSpy = vi.spyOn(messageService, 'add');
      coordinator.startCreate();
      coordinator.updateZoneName('Valid Draft Name');
      coordinator.updateCoordinates(canonicalHoleCoords);
      expect(coordinator.canSave()).toBe(true);

      const savePromise = coordinator.save();
      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      reqPost.flush(
        {
          title: 'Validation failed',
          status: 400,
          errorCode: 'Zone.ZoneName.Required',
          traceId: 'trace-val-400',
          validationErrors: [
            {
              field: 'zoneName',
              code: 'Zone.ZoneName.Required',
              message: 'Zone name is required.',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      const res = await savePromise;
      expect(res).toBe(false);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.saveState()).toBe('EDITING_DIRTY');
      expect(zoneService.traceId()).toBe('trace-val-400');
      expect(coordinator.draftZoneName()).toBe('Valid Draft Name');
      expect(zoneService.fieldErrors()).toEqual({ zoneName: ['Zone name is required.'] });
      expect(coordinator.fieldErrors()).toEqual({ zoneName: ['Zone name is required.'] });
      expect(toastSpy).toHaveBeenCalledTimes(1);
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          summary: expect.any(String),
          detail: expect.stringContaining('trace-val-400'),
        }),
      );
    });

    it('should handle 409 concurrency conflict during EDIT and set CONFLICT_409', async () => {
      const toastSpy = vi.spyOn(messageService, 'add');
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Conflict Test Name');

      const savePromise = coordinator.save();
      const reqPut = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      reqPut.flush(
        {
          title: 'Conflict',
          status: 409,
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'trace-conflict-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      const res = await savePromise;
      expect(res).toBe(false);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.saveState()).toBe('CONFLICT_409');
      expect(zoneService.traceId()).toBe('trace-conflict-409');
      expect(toastSpy).toHaveBeenCalledTimes(1);
    });

    it('should block startEditing and save/delete operations when authoritative detail lacks rowVersion', async () => {
      const zoneWithoutToken: ZoneDto = {
        ...mockZoneA,
        rowVersion: undefined,
      };
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush(zoneWithoutToken);
      await selectP;

      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdA);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.mode()).toBe('VIEW');

      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.isDirty()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      const saveSuccess = await coordinator.save();
      expect(saveSuccess).toBe(false);
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'POST' });

      const delSuccess = await coordinator.deleteCurrentZone();
      expect(delSuccess).toBe(false);
      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('should successfully delete selected zone and clear selection upon completion', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.activeOperationKind()).toBe('MUTATION_DELETE');

      const reqDel = httpTesting.expectOne(
        (r) =>
          r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}` &&
          r.params.get('rowVersion') === 'TOKEN_ZONE_A=',
      );
      expect(reqDel.request.method).toBe('DELETE');
      reqDel.flush(null);
      await flushMicrotasks();

      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ items: [mockZoneB] });

      const res = await delPromise;
      expect(res).toBe(true);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.allZones()).toHaveLength(1);
    });

    it('should commit DELETE success when DELETE succeeds but background refresh fails', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      const reqDel = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}`,
      );
      reqDel.flush(null);
      await flushMicrotasks();

      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ title: 'Server Error' }, { status: 500, statusText: 'Internal Server Error' });

      const res = await delPromise;
      expect(res).toBe(true);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.isAllZonesComplete()).toBe(false);
      expect(coordinator.allZonesError()).toBe('Failed to load zones');
    });

    it('should reject DELETE when 409 conflict occurs and preserve selection and draft', async () => {
      const toastSpy = vi.spyOn(messageService, 'add');
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      const reqDel = httpTesting.expectOne(
        (r) => r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}`,
      );
      reqDel.flush(
        {
          errorCode: 'Zone.CannotDeleteWithHistory',
          title: 'Has history',
          traceId: 'trace-del-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      const res = await delPromise;
      expect(res).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.selectedZone()?.id).toBe(zoneIdA);
      expect(coordinator.saveState()).toBe('BUSINESS_ERROR_409');
      expect(toastSpy).toHaveBeenCalledTimes(1);
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.stringContaining('trace-del-409'),
        }),
      );
    });
  });

  describe('Slice 3B2 Reconciliation (reconcile)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('lists multiple observed zones without adopting one', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Ambiguous');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      reqPost.error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.needsReconcileConfirm()).toBe(true);

      const recPromise = coordinator.reconcile();
      const reqRec = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      const candidate1: ZoneDto = {
        id: 'c1',
        orchardId: validOrchardId,
        zoneName: 'Khu Ambiguous',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V1=',
      };
      const candidate2: ZoneDto = {
        id: 'c2',
        orchardId: validOrchardId,
        zoneName: 'Khu Ambiguous',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V2=',
      };
      reqRec.flush({ items: [mockZoneA, mockZoneB, candidate1, candidate2] });

      await recPromise;
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.createObservation()?.candidates.map(({ id }) => id)).toEqual([
        zoneIdA,
        zoneIdB,
        'c1',
        'c2',
      ]);
      expect(coordinator.createObservation()?.detail).toBeNull();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/c1`);
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/c2`);
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.draftZoneName()).toBe('Khu Ambiguous');

      expect(await coordinator.save()).toBe(false);
      httpTesting.expectNone({ method: 'POST' });
    });

    it('treats an empty collection as an observation, not as proof of absence', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Absent');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush({ items: [] });
      await recPromise;

      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.createObservation()).toEqual({ candidates: [], detail: null });
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(await coordinator.save()).toBe(false);
      httpTesting.expectNone({ method: 'POST' });
      expect(coordinator.draftZoneName()).toBe('Khu Absent');
      expect(coordinator.selectedZoneId()).toBeNull();
    });

    it('reads a matching singleton only after selection and keeps the CREATE draft locked', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Single Match');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      const create = httpTesting.expectOne({
        url: `/api/orchards/${validOrchardId}/zones`,
        method: 'POST',
      });
      expect(create.request.body).toEqual({
        zoneName: 'Khu Single Match',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
      });
      create.error(new ProgressEvent('error'));
      await savePromise;

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        id: 'zone-cand-1',
        orchardId: validOrchardId,
        zoneName: 'Khu Single Match',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V_CAND=',
      };
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush({ items: [cand] });
      await flushMicrotasks();

      const detailUrl = `/api/orchards/${validOrchardId}/zones/zone-cand-1`;
      httpTesting.expectNone(detailUrl);
      await recPromise;
      expect(coordinator.createObservation()?.candidates).toEqual([
        { id: 'zone-cand-1', name: 'Khu Single Match' },
      ]);
      expect(coordinator.createObservation()?.detail).toBeNull();

      const detailPromise = coordinator.observeCreateCandidate('zone-cand-1');
      httpTesting.expectOne({ url: detailUrl, method: 'GET' }).flush(cand);
      expect(await detailPromise).toBe(true);
      expect(coordinator.createObservation()?.detail).toEqual(cand);
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.draftZoneName()).toBe('Khu Single Match');
      expect(coordinator.draftCoordinates()).toEqual(canonicalHoleCoords);
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(await coordinator.save()).toBe(false);
      httpTesting.expectNone({ method: 'POST' });
    });

    it('keeps a renamed observed detail separate from the CREATE draft', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Single Match');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        id: 'zone-cand-1',
        orchardId: validOrchardId,
        zoneName: 'Khu Single Match',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V_CAND=',
      };
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB, cand] });
      await flushMicrotasks();

      await recPromise;
      const detailPromise = coordinator.observeCreateCandidate('zone-cand-1');
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/zone-cand-1`);
      reqDetail.flush({ ...cand, zoneName: 'Khu Server Altered' });
      expect(await detailPromise).toBe(true);
      expect(coordinator.createObservation()?.detail?.zoneName).toBe('Khu Server Altered');
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.draftZoneName()).toBe('Khu Single Match');
    });

    it('should handle UPDATE UNKNOWN with absent target zone by clearing selection and draft', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Khu A Editing');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneB] }); // zoneIdA is absent
      await flushMicrotasks();
      httpTesting
        .expectOne({ url: `/api/orchards/${validOrchardId}/zones/${zoneIdA}`, method: 'GET' })
        .flush(
          { status: 404, errorCode: 'Zone.NotFound' },
          { status: 404, statusText: 'Not Found' },
        );
      await recPromise;

      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
      expect(coordinator.draftZoneName()).toBe('');
    });

    it('should handle UPDATE UNKNOWN with found target and differing detail by recomputing isDirty in EDIT mode', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Tên Bản Nháp Người Dùng');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB] });
      await flushMicrotasks();

      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      const serverUpdatedZoneA: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Tên Server Mới Đổi',
        rowVersion: 'TOKEN_SERVER_NEW=',
      };
      reqDetail.flush(serverUpdatedZoneA);
      await recPromise;

      expect(coordinator.mode()).toBe('EDIT');
      expect(coordinator.draftZoneName()).toBe('Tên Bản Nháp Người Dùng');
      expect(coordinator.selectedZone()?.zoneName).toBe('Tên Server Mới Đổi');
      expect(coordinator.rowVersion()).toBe('TOKEN_SERVER_NEW=');
      expect(coordinator.isDirty()).toBe(true);
    });

    it('should handle DELETE UNKNOWN with absent target zone by clearing selection', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await delPromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneB] });
      await flushMicrotasks();
      httpTesting
        .expectOne({ url: `/api/orchards/${validOrchardId}/zones/${zoneIdA}`, method: 'GET' })
        .flush(
          { status: 404, errorCode: 'Zone.NotFound' },
          { status: 404, statusText: 'Not Found' },
        );
      await recPromise;

      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.selectedZone()).toBeNull();
    });

    it('should handle DELETE UNKNOWN with present target by refreshing authoritative detail, name, and rowVersion', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await delPromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB] });
      await flushMicrotasks();

      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      reqDetail.flush({
        ...mockZoneA,
        zoneName: 'Khu A Server Renamed',
        rowVersion: 'TOKEN_REFRESHED=',
      });
      await recPromise;

      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.draftZoneName()).toBe('Khu A Server Renamed');
      expect(coordinator.selectedZone()?.zoneName).toBe('Khu A Server Renamed');
      expect(coordinator.rowVersion()).toBe('TOKEN_REFRESHED=');
    });

    it('should keep UNKNOWN_OUTCOME_LOCKED when reconcile collection GET fails', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Error Rec');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ title: 'Server Error' }, { status: 500, statusText: 'Internal Server Error' });
      await recPromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(coordinator.createObservation()?.error).toBe('Failed to load zones');
    });
  });

  describe('Slice 3B2 Detail Recovery (retryReconcileDetail)', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('retries an observed CREATE detail by ID without a list refresh or mutation', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Candidate Rec');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        id: 'zone-cand-rec',
        orchardId: validOrchardId,
        zoneName: 'Khu Candidate Rec',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V_REC=',
      };
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB, cand] });
      await flushMicrotasks();

      await recPromise;
      const detailUrl = `/api/orchards/${validOrchardId}/zones/zone-cand-rec`;
      httpTesting.expectNone(detailUrl);
      const firstRead = coordinator.observeCreateCandidate('zone-cand-rec');
      httpTesting
        .expectOne({ url: detailUrl, method: 'GET' })
        .flush(
          { status: 404, errorCode: 'Zone.NotFound', traceId: 'trace-observed-zone' },
          { status: 404, statusText: 'Not Found' },
        );
      expect(await firstRead).toBe(false);
      expect(coordinator.createObservation()).toMatchObject({
        detail: null,
        error: 'Failed to load zone detail',
        traceId: 'trace-observed-zone',
      });
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);

      const retry = coordinator.observeCreateCandidate('zone-cand-rec');
      httpTesting.expectOne({ url: detailUrl, method: 'GET' }).flush(cand);
      expect(await retry).toBe(true);
      expect(coordinator.createObservation()?.detail).toEqual(cand);
      expect(coordinator.mode()).toBe('CREATE');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.draftZoneName()).toBe('Khu Candidate Rec');
      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

      // Assert 0 GET all and 0 mutations were dispatched
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('should recover UPDATE detail failure via retryReconcileDetail with authoritative refresh and dirty recalculation', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      coordinator.startEditing();
      coordinator.updateZoneName('Edited Draft Name');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB] });
      await flushMicrotasks();

      // First detail GET fails during reconcile
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush({ title: 'Detail error' }, { status: 500, statusText: 'Server Error' });
      await recPromise;

      expect(coordinator.hasPendingRecovery()).toBe(true);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);

      // A successful HTTP status with the wrong parent cannot resolve the pending update.
      const retryFailP = coordinator.retryReconcileDetail();
      httpTesting
        .expectOne({ method: 'GET', url: `/api/orchards/${validOrchardId}/zones/${zoneIdA}` })
        .flush({
          ...mockZoneA,
          orchardId: alternateOrchardId,
          rowVersion: 'WRONG_PARENT_VERSION=',
        });
      const failRes = await retryFailP;

      expect(failRes).toBe(false);
      expect(zoneService.selectedZone()).toEqual(mockZoneA);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.selectedZone()).toEqual(mockZoneA);
      expect(coordinator.detailError()).toBe('Failed to load zone detail');
      expect(coordinator.hasPendingRecovery()).toBe(true);
      expect(coordinator.draftZoneName()).toBe('Edited Draft Name');
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);

      const delBlocked = await coordinator.deleteCurrentZone();
      expect(delBlocked).toBe(false);

      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);

      // Retry detail recovery success
      const retryP = coordinator.retryReconcileDetail();
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      const serverUpdatedZoneA: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Server Updated Name After Failure',
        rowVersion: 'TOKEN_SERVER_NEW_REC=',
      };
      reqDetail.flush(serverUpdatedZoneA);

      const res = await retryP;
      expect(res).toBe(true);
      expect(coordinator.hasPendingRecovery()).toBe(false);
      expect(coordinator.mode()).toBe('EDIT');
      expect(coordinator.draftZoneName()).toBe('Edited Draft Name');
      expect(coordinator.selectedZone()?.zoneName).toBe('Server Updated Name After Failure');
      expect(coordinator.rowVersion()).toBe('TOKEN_SERVER_NEW_REC=');
      expect(coordinator.isDirty()).toBe(true);

      // Assert 0 GET all and 0 mutations were dispatched
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('should recover DELETE detail failure via retryReconcileDetail and update canonical display name and token', async () => {
      const selectP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selectP;

      const delPromise = coordinator.deleteCurrentZone();
      httpTesting
        .expectOne((r) => r.url === `/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await delPromise;

      const recPromise = coordinator.reconcile();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB] });
      await flushMicrotasks();

      // Detail GET fails during reconcile
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush({ title: 'Detail error' }, { status: 500, statusText: 'Server Error' });
      await recPromise;

      expect(coordinator.hasPendingRecovery()).toBe(true);
      expect(coordinator.canSave()).toBe(false);

      // Explicit retry detail failure
      const retryFailP = coordinator.retryReconcileDetail();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush({ title: 'Retry Detail error' }, { status: 500, statusText: 'Server Error' });
      const failRes = await retryFailP;

      expect(failRes).toBe(false);
      expect(coordinator.hasPendingRecovery()).toBe(true);
      expect(coordinator.rowVersion()).toBeUndefined();
      expect(coordinator.canSave()).toBe(false);

      const delBlocked = await coordinator.deleteCurrentZone();
      expect(delBlocked).toBe(false);

      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);

      // Retry detail recovery success
      const retryP = coordinator.retryReconcileDetail();
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      reqDetail.flush({
        ...mockZoneA,
        zoneName: 'Server Renamed Zone After Delete Failure',
        rowVersion: 'TOKEN_SERVER_DEL_REC=',
      });

      const res = await retryP;
      expect(res).toBe(true);
      expect(coordinator.hasPendingRecovery()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.draftZoneName()).toBe('Server Renamed Zone After Delete Failure');
      expect(coordinator.selectedZone()?.zoneName).toBe('Server Renamed Zone After Delete Failure');
      expect(coordinator.rowVersion()).toBe('TOKEN_SERVER_DEL_REC=');

      // Assert 0 GET all and 0 mutations were dispatched
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);
      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('should cleanly permit startEditing after detail failure discarded and new create committed', async () => {
      const selP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selP;

      coordinator.startEditing();
      coordinator.updateZoneName('Khu Temporary');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu Temporary',
        rowVersion: 'V_TEMP=',
      };
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [cand, mockZoneB] });
      await flushMicrotasks();

      // Detail fails
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush({ title: 'Detail error' }, { status: 500, statusText: 'Server Error' });
      await recPromise;

      expect(coordinator.hasPendingRecovery()).toBe(true);

      // Discard recovery via cancelEditing
      coordinator.cancelEditing();
      expect(coordinator.hasPendingRecovery()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');

      // Now create a fresh zone and save
      expect(coordinator.startCreate()).toBe(true);
      coordinator.updateZoneName('Khu Fresh Created');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const saveFreshP = coordinator.save();
      const freshZone: ZoneDto = {
        id: 'zone-fresh',
        orchardId: validOrchardId,
        zoneName: 'Khu Fresh Created',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'V_FRESH=',
      };
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`).flush(freshZone);
      await flushMicrotasks();

      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB, freshZone] });

      const saveRes = await saveFreshP;
      expect(saveRes).toBe(true);
      expect(coordinator.selectedZoneId()).toBe('zone-fresh');
      expect(coordinator.mode()).toBe('VIEW');

      // Regression check: detail error from discarded recovery must NOT block startEditing!
      expect(coordinator.startEditing()).toBe(true);
      expect(coordinator.mode()).toBe('EDIT');
    });

    it('should permit atomic discard of pending recovery via cancelEditing', async () => {
      const selP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selP;

      coordinator.startEditing();
      coordinator.updateZoneName('Khu Candidate Rec');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu Candidate Rec',
        rowVersion: 'V_REC=',
      };
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [cand, mockZoneB] });
      await flushMicrotasks();

      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .flush({ title: 'Detail error' }, { status: 500, statusText: 'Server Error' });
      await recPromise;

      expect(coordinator.hasPendingRecovery()).toBe(true);

      coordinator.cancelEditing();
      expect(coordinator.hasPendingRecovery()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.draftZoneName()).toBe('');
    });
  });

  describe('Slice 3B2 Pending Guards & Stale Settlements', () => {
    beforeEach(async () => {
      const p = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await p;
    });

    it('should block public operations while save mutation is pending', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Pending Guard');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const saveP = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);

      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      // Attempt mutating drafts during pending
      coordinator.updateZoneName('Hacked Name');
      expect(coordinator.draftZoneName()).toBe('Khu Pending Guard');

      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.draftCoordinates()).toEqual(canonicalHoleCoords);

      // Attempt cancel/revert during pending
      coordinator.cancelEditing();
      expect(coordinator.mode()).toBe('CREATE');

      coordinator.revertDraft();
      expect(coordinator.draftZoneName()).toBe('Khu Pending Guard');

      // Attempt reload during pending
      coordinator.reloadAllZones();
      httpTesting.expectNone(`/api/orchards/${validOrchardId}/zones/all`);

      // Complete save
      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      const newZone: ZoneDto = {
        id: 'new-id',
        orchardId: validOrchardId,
        zoneName: 'Khu Pending Guard',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'VER=',
      };
      reqPost.flush(newZone);
      await flushMicrotasks();

      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB, newZone] });
      await saveP;

      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe('new-id');
    });

    it('should guard operations while background refresh is pending after mutation success', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Pending Matrix Refresh');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const saveP = coordinator.save();
      const reqPost = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      const newZone: ZoneDto = {
        id: 'matrix-refresh-id',
        orchardId: validOrchardId,
        zoneName: 'Khu Pending Matrix Refresh',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'VER_MAT=',
      };
      reqPost.flush(newZone);
      await flushMicrotasks();

      // Mutation has achieved SAVE_SUCCESS; background refresh GET /all is now pending
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.activeOperationKind()).toBe('MUTATION_CREATE');
      expect(coordinator.mode()).toBe('VIEW');
      expect(coordinator.saveState()).toBe('SAVE_SUCCESS');
      expect(coordinator.selectedZoneId()).toBe('matrix-refresh-id');
      expect(coordinator.selectedZone()?.id).toBe('matrix-refresh-id');
      expect(coordinator.draftZoneName()).toBe('Khu Pending Matrix Refresh');
      expect(coordinator.draftCoordinates()).toEqual(canonicalHoleCoords);
      expect(coordinator.rowVersion()).toBe('VER_MAT=');
      expect(coordinator.isDirty()).toBe(false);

      // Assert pending matrix during refresh
      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      coordinator.updateZoneName('Hacked Refresh Name');
      expect(coordinator.draftZoneName()).toBe('Khu Pending Matrix Refresh');

      coordinator.updateCoordinates(modifiedCoords);
      expect(coordinator.draftCoordinates()).toEqual(canonicalHoleCoords);

      coordinator.cancelEditing();
      expect(coordinator.mode()).toBe('VIEW');

      coordinator.revertDraft();
      expect(coordinator.draftZoneName()).toBe('Khu Pending Matrix Refresh');

      const saveBlocked = await coordinator.save();
      expect(saveBlocked).toBe(false);

      const delBlocked = await coordinator.deleteCurrentZone();
      expect(delBlocked).toBe(false);

      await coordinator.selectZone(zoneIdA);
      expect(coordinator.selectedZoneId()).toBe('matrix-refresh-id');

      await coordinator.reloadAllZones();

      await coordinator.setContext(validOrchardId);
      expect(coordinator.selectedZoneId()).toBe('matrix-refresh-id');

      await coordinator.reconcile();

      httpTesting.expectNone({ method: 'POST' });
      httpTesting.expectNone({ method: 'PUT' });
      httpTesting.expectNone({ method: 'DELETE' });

      // Settle background refresh
      const reqAll = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`);
      reqAll.flush({ items: [mockZoneA, mockZoneB, newZone] });

      const res = await saveP;
      expect(res).toBe(true);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe('matrix-refresh-id');
      expect(coordinator.mode()).toBe('VIEW');
    });

    it('should guard operations while reconcile authoritative detail fetch is pending', async () => {
      const selP = coordinator.selectZone(zoneIdA);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`).flush(mockZoneA);
      await selP;

      coordinator.startEditing();
      coordinator.updateZoneName('Khu Pending Matrix Detail');

      const savePromise = coordinator.save();
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Network Error' });
      await savePromise;

      expect(coordinator.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

      const recPromise = coordinator.reconcile();
      const cand: ZoneDto = {
        ...mockZoneA,
        zoneName: 'Khu Pending Matrix Detail',
        rowVersion: 'V_MAT_DET=',
      };
      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [cand, mockZoneB] });
      await flushMicrotasks();

      // Detail fetch is now pending
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.activeOperationKind()).toBe('RECONCILE');

      // Assert pending matrix during detail fetch
      expect(coordinator.startCreate()).toBe(false);
      expect(coordinator.startEditing()).toBe(false);
      expect(coordinator.canSave()).toBe(false);

      coordinator.updateZoneName('Hacked Detail Name');
      expect(coordinator.draftZoneName()).toBe('Khu Pending Matrix Detail');

      coordinator.cancelEditing();
      expect(coordinator.mode()).toBe('EDIT');

      const delBlocked = await coordinator.deleteCurrentZone();
      expect(delBlocked).toBe(false);

      // Settle detail fetch
      const reqDetail = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/${zoneIdA}`);
      reqDetail.flush(cand);

      await recPromise;
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe(zoneIdA);
      expect(coordinator.mode()).toBe('VIEW');
    });

    it('should invalidate pending operation on true owner change before pending guard', async () => {
      coordinator.startCreate();
      coordinator.updateZoneName('Khu Old Owner');
      coordinator.updateCoordinates(canonicalHoleCoords);

      const saveP = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);
      const reqPostOld = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);

      // Switch to alternate orchard
      mockContext.orchardId.set(alternateOrchardId);
      const setContextNewP = coordinator.setContext(alternateOrchardId);
      expect(coordinator.isLoadingAllZones()).toBe(true);

      const reqAllNew = httpTesting.expectOne(`/api/orchards/${alternateOrchardId}/zones/all`);
      reqAllNew.flush({ items: [] });
      await setContextNewP;

      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
      expect(coordinator.isOperationPending()).toBe(false);

      // Late POST response arrives from old owner
      reqPostOld.flush({
        id: 'late-id',
        orchardId: validOrchardId,
        zoneName: 'Khu Old Owner',
        rowVersion: 'VER_OLD=',
      });
      const res = await saveP;

      // Assert old operation was dropped and did not corrupt new owner
      expect(res).toBe(false);
      expect(coordinator.currentOrchardId()).toBe(alternateOrchardId);
      expect(coordinator.selectedZoneId()).toBeNull();
      expect(coordinator.mode()).toBe('VIEW');
      httpTesting.expectNone(`/api/orchards/${alternateOrchardId}/zones`);
    });

    it('should discard old delayed error settling after fresh reentry with another pending operation', async () => {
      let rejectOldPost!: (reason: unknown) => void;
      const delayedOldPromise = new Promise<ZoneDto>((_, reject) => {
        rejectOldPost = reject;
      });

      const spyCreate = vi.spyOn(zoneService, 'createZone');
      spyCreate.mockReturnValueOnce(delayedOldPromise);

      coordinator.startCreate();
      coordinator.updateZoneName('Old Op');
      coordinator.updateCoordinates(canonicalHoleCoords);
      const saveOldP = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);

      // Advance epoch and re-enter same orchard
      mockAuth.sessionEpoch.set(2);
      spyCreate.mockRestore();

      const pReentry = coordinator.setContext(validOrchardId);
      httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones/all`).flush(mockAllZonesPayload);
      await pReentry;

      expect(coordinator.isOperationPending()).toBe(false);

      // Start fresh create in epoch 2
      coordinator.startCreate();
      coordinator.updateZoneName('Fresh Op');
      coordinator.updateCoordinates(canonicalHoleCoords);
      const saveFreshP = coordinator.save();
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.draftZoneName()).toBe('Fresh Op');

      // Settle old delayed operation with an error
      rejectOldPost(new Error('Network drop in epoch 1'));
      const oldRes = await saveOldP;
      expect(oldRes).toBe(false);

      // Fresh operation must remain active and intact
      expect(coordinator.isOperationPending()).toBe(true);
      expect(coordinator.draftZoneName()).toBe('Fresh Op');

      // Settle fresh operation
      const reqPostFresh = httpTesting.expectOne(`/api/orchards/${validOrchardId}/zones`);
      const freshZone: ZoneDto = {
        id: 'fresh-id',
        orchardId: validOrchardId,
        zoneName: 'Fresh Op',
        zonePolygon: { type: 'Polygon', coordinates: canonicalHoleCoords },
        rowVersion: 'VER_FRESH=',
      };
      reqPostFresh.flush(freshZone);
      await flushMicrotasks();

      httpTesting
        .expectOne(`/api/orchards/${validOrchardId}/zones/all`)
        .flush({ items: [mockZoneA, mockZoneB, freshZone] });

      const freshRes = await saveFreshP;
      expect(freshRes).toBe(true);
      expect(coordinator.isOperationPending()).toBe(false);
      expect(coordinator.selectedZoneId()).toBe('fresh-id');
    });

    it('should synchronously mask facts when role changes to Worker', () => {
      mockAuth.currentRole.set('Worker');
      expect(coordinator.isContextValid()).toBe(false);
      expect(coordinator.allZones()).toHaveLength(0);
      expect(coordinator.canSave()).toBe(false);
      expect(coordinator.mode()).toBe('VIEW');
    });
  });
});
