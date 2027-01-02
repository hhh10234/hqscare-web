import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';
import { page } from 'vitest/browser';
import { Component, signal } from '@angular/core';

@Component({
  standalone: true,
  template: '<div data-testid="target-route-content">Target Destination Content</div>',
})
class DummyTargetComponent {}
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
  mapMapPositionDtoToPositionItem,
  mapMapRowDtoToRowItemModel,
  mapPlantingRowDtoToRowItemModel,
} from './orchard-map-workspace';
import { MapEditorComponent } from './components/map-editor';
import { OrchardBoundaryCoordinator } from './orchard-boundary.coordinator';
import { OrchardZoneCoordinator } from './orchard-zone.coordinator';
import { OrchardRowCoordinator } from './orchard-row.coordinator';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardContextService as LegacyOrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { ORCHARD_MAP_CONTEXT } from '@core/orchard-context/orchard-map-context';
import { OrchardMapDeepLinkService } from './services/orchard-map-deep-link.service';
import { MapConfigService } from '@core/config/map-config.service';
import { AuthService } from '@core/auth/auth.service';
import { guestGuard } from '@core/routing/guest.guard';
import { EXPLICIT_LOGOUT_NAVIGATION } from '@core/routing/utils/logout-navigation.util';
import {
  WorkspaceTransitionGate,
  workspaceCanDeactivateGuard,
  workspaceQueryTransitionGuard,
} from './workspace-transition.gate';
import { MapPositionResponse as MapPositionDto } from '@api/models/map-position-response';
import { MapRowResponse as MapRowDto } from '@api/models/map-row-response';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { BoundaryResponse as BoundaryDto } from '@api/models/boundary-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import {
  GeometryValidationResult,
  LinearRing,
  PolygonCoordinates,
} from './models/orchard-geo.model';
import { areCoordinatesEqual, hasLinearRingSelfIntersection } from './utils/orchard-geo.util';
import Feature from 'ol/Feature';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import OlMap from 'ol/Map';
import MapBrowserEvent from 'ol/MapBrowserEvent';
import { fromLonLat } from 'ol/proj';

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

  function isStringRecord(val: unknown): val is Record<string, string> {
    if (typeof val !== 'object' || val === null || Array.isArray(val)) {
      return false;
    }
    for (const [k, v] of Object.entries(val)) {
      if (typeof k !== 'string' || typeof v !== 'string') {
        return false;
      }
    }
    return true;
  }

  let viCatalog: Record<string, string> = {};

  beforeAll(async () => {
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/i18n/vi.json', { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed to load /i18n/vi.json: status ${res.status}`);
      }
      const data: unknown = await res.json();
      if (!isStringRecord(data)) {
        throw new Error('Parsed /i18n/vi.json is not a valid Record<string, string>');
      }
      viCatalog = data;
    } finally {
      clearTimeout(timer);
    }
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  // Mock Context & Auth signals
  const mockOrchardId = signal<string | null>('orchard-1');
  const mockIsLoading = signal<boolean>(false);
  const mockIsError = signal<boolean>(false);
  const mockIsReady = signal<boolean>(true);
  const mockIsNoOrchard = signal<boolean>(false);
  const mockHasBoundary = signal<boolean>(true);
  const mockState = signal<string>('READY');

  const mockSessionState = signal<'authenticated' | 'anonymous' | 'unauthenticated'>(
    'authenticated',
  );
  const mockCurrentRole = signal<string>('OrchardOwner');
  const mockSessionEpoch = signal<number>(1);

  const mockContextService = {
    orchardId: mockOrchardId,
    selectionRevision: signal(0),
    isLoading: mockIsLoading,
    isError: mockIsError,
    isReady: mockIsReady,
    isNoOrchard: mockIsNoOrchard,
    hasBoundary: mockHasBoundary,
    state: mockState,
    ensureInitialized: vi.fn().mockImplementation(async () => {
      if (mockIsError() || mockIsNoOrchard()) {
        return null;
      }
      return { orchardId: mockOrchardId() };
    }),
    reset: vi.fn().mockImplementation(() => {
      mockIsError.set(false);
      mockIsLoading.set(false);
      mockIsNoOrchard.set(false);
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

  const mockBoundaryUnconfigured: BoundaryDto = {
    orchardId: 'orchard-1',
    boundary: null,
    rowVersion: 'AAAAAAAABBB=',
  };

  async function drainMicrotasks(count = 5): Promise<void> {
    for (let i = 0; i < count; i++) {
      await Promise.resolve();
    }
  }

  async function flushColdBootstrapSequence(
    orchardId = 'orchard-1',
    boundaryDto: BoundaryDto = mockBoundary1,
  ): Promise<void> {
    await drainMicrotasks();
    const boundaryReq = httpTesting.expectOne(`/api/orchards/${orchardId}/boundary`);
    expect(boundaryReq.request.method).toBe('GET');
    boundaryReq.flush(boundaryDto);

    await drainMicrotasks();

    const zonesReq = httpTesting.expectOne(`/api/orchards/${orchardId}/zones/all`);
    expect(zonesReq.request.method).toBe('GET');
    zonesReq.flush({
      items: [
        {
          id: 'zone-1',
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
    mockIsNoOrchard.set(false);
    mockHasBoundary.set(true);
    mockState.set('READY');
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
              path: 'orchard-management/orchard-map',
              component: OrchardMapWorkspaceComponent,
            },
          ],
          withRouterConfig({ canceledNavigationResolution: 'computed' }),
        ),
        WorkspaceTransitionGate,
        { provide: OrchardContextService, useValue: mockContextService },
        { provide: LegacyOrchardContextService, useExisting: OrchardContextService },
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
      'Create Boundary': 'Tạo ranh giới',
      'Edit Boundary': 'Chỉnh sửa ranh giới',
      Zones: 'Phân vùng',
      'Planting Rows': 'Luống cây',
      'Failed to load zones': 'Tải dữ liệu phân vùng thất bại',
      'Retry Loading Zones': 'Thử lại tải phân vùng',
      'Loading...': 'Đang xử lý...',
      'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.':
        'Bạn chưa được gán vườn. Vui lòng liên hệ Hợp tác xã để đăng ký và gán vườn.',
      'Loading orchard map context...': 'Đang tải bối cảnh bản đồ vườn...',
      'Failed to load orchard map context.': 'Tải bối cảnh bản đồ vườn thất bại.',
      Retry: 'Thử lại',
      Agree: 'Đồng ý',
    });
    translateService.setTranslation('en', {
      'Garden Boundary': 'Garden Boundary',
      'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.':
        'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.',
      'Loading orchard map context...': 'Loading orchard map context...',
      'Failed to load orchard map context.': 'Failed to load orchard map context.',
      Retry: 'Retry',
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
      document.body
        .querySelectorAll(
          '.p-drawer-mask, .p-overlay-mask, [data-testid="spatial-explorer-drawer"]',
        )
        .forEach((el) => el.remove());
      document.body.classList.remove('p-overflow-hidden');
    }
  });

  it('should create the workspace component shell', async () => {
    fixture.detectChanges();
    await flushColdBootstrapSequence();
    expect(component).toBeTruthy();
  });

  describe('Planting row summary after saving a zone', () => {
    const zonesUrl = '/api/orchards/orchard-1/zones';
    const coordinates: PolygonCoordinates = [
      [
        [106.01, 10.01],
        [106.04, 10.01],
        [106.04, 10.04],
        [106.01, 10.04],
        [106.01, 10.01],
      ],
    ];
    const savedZone = {
      id: 'zone-new',
      orchardId: 'orchard-1',
      zoneName: 'New zone',
      zonePolygon: {
        type: 'Polygon',
        coordinates,
      },
      rowVersion: 'AAAAAAAACCC=',
    } satisfies ZoneDto;
    const rowsUrl = `${zonesUrl}/${savedZone.id}/rows?pageNumber=1&pageSize=20`;

    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      component.activeTab.set('zones');
      expect(component.zoneCoordinator.startCreate()).toBe(true);
      component.zoneCoordinator.updateZoneName(savedZone.zoneName);
      component.zoneCoordinator.updateCoordinates(coordinates);
      expect(component.zoneCoordinator.canSave()).toBe(true);
    });

    it('loads the new zone rows once, unlocks the empty action, and keeps the count on rename', async () => {
      const create = component.onSaveZone();
      httpTesting.expectOne({ url: zonesUrl, method: 'POST' }).flush(savedZone);
      await drainMicrotasks();
      httpTesting.expectOne(`${zonesUrl}/all`).flush({ items: [savedZone] });
      await drainMicrotasks();

      expect(component.hasNoRows()).toBe(false);
      const rows = httpTesting.expectOne({ url: rowsUrl, method: 'GET' });
      expect(component.isRowsLoadingForSelectedZone()).toBe(true);
      rows.flush({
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
      await create;
      expect(component.isRowsLoadingForSelectedZone()).toBe(false);
      expect(component.hasNoRows()).toBe(true);

      expect(component.zoneCoordinator.startEditing()).toBe(true);
      const renamed = { ...savedZone, zoneName: 'Renamed zone', rowVersion: 'AAAAAAAADDD=' };
      component.zoneCoordinator.updateZoneName(renamed.zoneName);
      const update = component.onSaveZone();
      httpTesting.expectOne({ url: `${zonesUrl}/${savedZone.id}`, method: 'PUT' }).flush(renamed);
      await drainMicrotasks();
      httpTesting.expectOne(`${zonesUrl}/all`).flush({ items: [renamed] });
      await update;

      expect(component.zoneCoordinator.selectedZone()?.zoneName).toBe(renamed.zoneName);
      expect(component.rowCoordinator.selectedZoneId()).toBe(savedZone.id);
      expect(component.isRowsLoadingForSelectedZone()).toBe(false);
      expect(component.hasNoRows()).toBe(true);
      httpTesting.expectNone((request) => request.url.endsWith('/rows'));
    });

    it('surfaces a rows failure and recovers the nonzero count for the same parent on retry', async () => {
      const save = component.onSaveZone();
      httpTesting.expectOne({ url: zonesUrl, method: 'POST' }).flush(savedZone);
      await drainMicrotasks();
      httpTesting.expectOne(`${zonesUrl}/all`).flush({ items: [savedZone] });
      await drainMicrotasks();
      httpTesting.expectOne(rowsUrl).flush(null, { status: 500, statusText: 'Server Error' });
      await save;

      expect(component.isRowsLoadingForSelectedZone()).toBe(false);
      expect(component.rowsErrorForSelectedZone()).toBeTruthy();
      expect(component.hasNoRows()).toBe(false);

      const retry = component.onRetryRowsFromZone();
      await drainMicrotasks();
      httpTesting.expectOne({ url: rowsUrl, method: 'GET' }).flush({
        items: [{ ...mockRow1, zoneId: savedZone.id }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      await retry;

      expect(component.rowsErrorForSelectedZone()).toBeNull();
      expect(component.totalRowsCountForSelectedZone()).toBe(1);
      expect(component.isRowsLoadingForSelectedZone()).toBe(false);
      expect(component.hasNoRows()).toBe(false);
      httpTesting.expectNone((request) => request.url.endsWith('/rows'));
    });

    it('does not publish old-zone rows after the session changes', async () => {
      const save = component.onSaveZone();
      httpTesting.expectOne({ url: zonesUrl, method: 'POST' }).flush(savedZone);
      await drainMicrotasks();
      httpTesting.expectOne(`${zonesUrl}/all`).flush({ items: [savedZone] });
      await drainMicrotasks();
      const rows = httpTesting.expectOne({ url: rowsUrl, method: 'GET' });

      mockSessionEpoch.set(2);
      rows.flush({
        items: [{ ...mockRow1, zoneId: savedZone.id }],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
      await save;

      expect(component.rowCoordinator.selectedZoneId()).toBeNull();
      expect(component.rowsErrorForSelectedZone()).toBeNull();
      expect(component.totalRowsCountForSelectedZone()).toBe(0);
      expect(component.hasNoRows()).toBe(false);
      httpTesting.expectNone((request) => request.url.endsWith('/rows'));
    });

    it('does not start a rows request when the orchard changes during zone refresh', async () => {
      const save = component.onSaveZone();
      httpTesting.expectOne({ url: zonesUrl, method: 'POST' }).flush(savedZone);
      await drainMicrotasks();
      const refresh = httpTesting.expectOne(`${zonesUrl}/all`);

      mockOrchardId.set('orchard-2');
      refresh.flush({ items: [savedZone] });
      await save;

      httpTesting.expectNone((request) => request.url.endsWith('/rows'));
      expect(component.hasNoRows()).toBe(false);
      expect(component.totalRowsCountForSelectedZone()).toBe(0);
    });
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

  describe('NO_ORCHARD State & Context Discrimination', () => {
    it('should unmount MapEditor, panels, and row table and display friendly Cooperative contact message in NO_ORCHARD state across boundary, zones, and rows modes', async () => {
      mockIsNoOrchard.set(true);
      mockIsReady.set(false);
      mockOrchardId.set(null);
      fixture.detectChanges();
      await drainMicrotasks();

      const modes: ('boundary' | 'zones' | 'rows')[] = ['boundary', 'zones', 'rows'];
      for (const mode of modes) {
        component.activeTab.set(mode);
        fixture.detectChanges();
        await drainMicrotasks();

        // 1. Assert friendly empty state container and translated message
        const noOrchardEl = fixture.nativeElement.querySelector(
          '[data-testid="workspace-no-orchard-state"]',
        );
        expect(noOrchardEl).toBeTruthy();
        expect(noOrchardEl?.textContent).toContain(
          'Bạn chưa được gán vườn. Vui lòng liên hệ Hợp tác xã để đăng ký và gán vườn.',
        );

        // 2. Assert complete structural DOM unmounting (not just invisible or hidden)
        expect(fixture.nativeElement.querySelector('app-map-editor')).toBeNull();
        expect(fixture.nativeElement.querySelector('.workspace-map-section')).toBeNull();
        expect(fixture.nativeElement.querySelector('.ol-viewport')).toBeNull();
        expect(fixture.nativeElement.querySelector('.workspace-map-viewport')).toBeNull();
        expect(fixture.nativeElement.querySelector('app-boundary-panel')).toBeNull();
        expect(fixture.nativeElement.querySelector('app-zone-panel')).toBeNull();
        expect(fixture.nativeElement.querySelector('app-row-panel')).toBeNull();
        expect(fixture.nativeElement.querySelector('.workspace-row-panel')).toBeNull();
        expect(fixture.nativeElement.querySelector('app-row-table')).toBeNull();
        expect(fixture.nativeElement.querySelector('.workspace-row-table')).toBeNull();
        expect(fixture.nativeElement.querySelector('.p-multiselect')).toBeNull();
      }

      // No map data HTTP requests should be fired when no orchard context exists
      httpTesting.expectNone((r) => r.url.includes('/api/orchards'));
    });

    it('should continue to render MapEditor and boundary configuration entry in READY state when hasBoundary is false', async () => {
      mockIsNoOrchard.set(false);
      mockIsReady.set(true);
      mockHasBoundary.set(false);
      mockOrchardId.set('orchard-1');

      fixture.detectChanges();
      await flushColdBootstrapSequence('orchard-1', mockBoundaryUnconfigured);

      component.activeTab.set('boundary');
      fixture.detectChanges();

      // Assert NO_ORCHARD state is NOT rendered
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeNull();

      // Assert MapEditor and boundary panel ARE mounted and rendered in DOM
      const mapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(mapEditor).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.workspace-map-section')).toBeTruthy();

      const boundaryPanel = fixture.nativeElement.querySelector('app-boundary-panel');
      expect(boundaryPanel).toBeTruthy();

      // Verify boundary coordinator reflects unconfigured status
      expect(component.boundaryCoordinator.isConfigured()).toBe(false);
      expect(component.boundaryCoordinator.canonicalCoordinates()).toEqual([]);

      // Verify boundary configuration entry button is present and enabled
      const startEditBtn = fixture.nativeElement.querySelector(
        '[data-testid="boundary-create-boundary-btn"]',
      );
      expect(startEditBtn).toBeTruthy();
      expect(startEditBtn instanceof HTMLButtonElement).toBe(true);
      if (startEditBtn instanceof HTMLButtonElement) {
        expect(startEditBtn.disabled).toBe(false);
        expect(startEditBtn.hasAttribute('disabled')).toBe(false);

        // Verify unconfigured pristine state does NOT display red validation error box or invalid geometry tag
        expect(
          fixture.nativeElement.querySelector('[data-testid="boundary-validation-error"]'),
        ).toBeNull();
        expect(
          fixture.nativeElement.querySelector('.map-title-bar p-tag[severity="danger"]'),
        ).toBeNull();

        // Verify clicking entry button activates boundary editing mode
        startEditBtn.click();
        fixture.detectChanges();
      }
      expect(component.boundaryCoordinator.isEditing()).toBe(true);

      // In active edit mode with empty coordinates, validation error box and invalid geometry tag are displayed
      expect(
        fixture.nativeElement.querySelector('[data-testid="boundary-validation-error"]'),
      ).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector('.map-title-bar p-tag[severity="danger"]'),
      ).toBeTruthy();

      // In active edit mode with invalid geometry, Save button is disabled
      const saveBtn = fixture.nativeElement.querySelector('[data-testid="boundary-save-btn"]');
      expect(saveBtn).toBeTruthy();
      if (saveBtn instanceof HTMLButtonElement) {
        expect(saveBtn.disabled).toBe(true);
      }

      // Cancel edit restores pristine state and suppresses error box and invalid tag
      const cancelBtn = fixture.nativeElement.querySelector('[data-testid="boundary-cancel-btn"]');
      expect(cancelBtn).toBeTruthy();
      if (cancelBtn instanceof HTMLButtonElement) {
        cancelBtn.click();
        fixture.detectChanges();
      }
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(
        fixture.nativeElement.querySelector('[data-testid="boundary-validation-error"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('.map-title-bar p-tag[severity="danger"]'),
      ).toBeNull();
    });

    it('should strictly discriminate LOADING and generic ERROR states without displaying NO_ORCHARD message', async () => {
      // 1. In-flight loading state
      mockIsLoading.set(true);
      mockIsReady.set(false);
      mockIsNoOrchard.set(false);
      mockIsError.set(false);
      mockOrchardId.set(null);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Đang tải bối cảnh bản đồ vườn...');

      // 2. Generic error state (e.g., 500, network error, non-owner 404)
      mockIsLoading.set(false);
      mockIsError.set(true);
      mockIsNoOrchard.set(false);
      mockOrchardId.set(null);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeNull();
      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="workspace-retry-context-btn"]',
      );
      expect(retryBtn).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain('Tải bối cảnh bản đồ vườn thất bại.');
    });

    it('should cleanly unmount map and panels on READY -> NO_ORCHARD transition, and remount freshly without stale geometries or drafts on NO_ORCHARD -> READY transition', async () => {
      // Step 1: Start in READY state with configured boundary and establish a dirty edit draft
      mockIsReady.set(true);
      mockIsNoOrchard.set(false);
      mockOrchardId.set('orchard-1');
      mockState.set('READY');

      fixture.detectChanges();
      await flushColdBootstrapSequence();

      component.activeTab.set('boundary');
      fixture.detectChanges();

      const oldMapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(oldMapEditor).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-boundary-panel')).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeNull();

      // User starts editing boundary and modifies coordinates (dirty draft)
      component.onStartEditBoundary();
      fixture.detectChanges();
      expect(component.boundaryCoordinator.isEditing()).toBe(true);

      const modifiedCoordinates: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
      ];
      component.onMapCoordinatesChange(modifiedCoordinates);
      fixture.detectChanges();
      expect(component.boundaryCoordinator.isDirty()).toBe(true);
      expect(component.isCurrentDraftActive()).toBe(true);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(modifiedCoordinates);

      // Step 2: Transition READY -> NO_ORCHARD (e.g. context switched or revoked)
      mockIsReady.set(false);
      mockIsNoOrchard.set(true);
      mockOrchardId.set(null);
      mockState.set('NO_ORCHARD');
      fixture.detectChanges();
      await drainMicrotasks();

      // Map editor, canvases, and panels must be completely destroyed from DOM
      expect(fixture.nativeElement.querySelector('app-map-editor')).toBeNull();
      expect(fixture.nativeElement.querySelector('.workspace-map-section')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-boundary-panel')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeTruthy();

      // Step 3: Transition NO_ORCHARD -> READY (orchard assigned to owner)
      mockIsNoOrchard.set(false);
      mockIsReady.set(true);
      mockOrchardId.set('orchard-1');
      mockState.set('READY');
      fixture.detectChanges();
      await flushColdBootstrapSequence();

      // Map editor and boundary panel must be remounted freshly
      expect(
        fixture.nativeElement.querySelector('[data-testid="workspace-no-orchard-state"]'),
      ).toBeNull();
      const remountedMapEditor = fixture.nativeElement.querySelector('app-map-editor');
      expect(remountedMapEditor).toBeTruthy();
      expect(remountedMapEditor).not.toBe(oldMapEditor);
      expect(fixture.nativeElement.querySelector('app-boundary-panel')).toBeTruthy();
      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.boundaryCoordinator.isDirty()).toBe(false);
      expect(component.isCurrentDraftActive()).toBe(false);
      expect(component.boundaryCoordinator.draftCoordinates()).toEqual(
        mockBoundary1.boundary ? mockBoundary1.boundary.coordinates : [],
      );
    });
  });

  describe('Pure DTO Mapping: mapPlantingRowDtoToRowItemModel', () => {
    it('should map a valid PlantingRowDto to a RowItemModel', () => {
      const model = mapPlantingRowDtoToRowItemModel(mockRow1);
      expect(model).toEqual({
        id: 'row-1',
        zoneId: 'zone-1',
        rowName: 'Row Alpha',
        coordinates: [
          [106.0, 10.0],
          [106.1, 10.1],
        ],
        rowVersion: 'AAAAAAAACCC=',
      });
    });

    it('should return null if id, rowName, rowVersion, or geometry are missing', () => {
      const validModel = mapPlantingRowDtoToRowItemModel({ ...mockRow1 });
      expect(validModel).toEqual({
        id: 'row-1',
        zoneId: 'zone-1',
        rowName: 'Row Alpha',
        coordinates: [
          [106.0, 10.0],
          [106.1, 10.1],
        ],
        rowVersion: 'AAAAAAAACCC=',
      });
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, id: '' })).toBeNull();
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, rowName: undefined })).toBeNull();
      expect(mapPlantingRowDtoToRowItemModel({ ...mockRow1, rowName: '' })).toBeNull();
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

    it('should map summary MapRowDto and reject missing rowName or short LineString', () => {
      const validSummaryRow: MapRowDto = {
        id: 'sum-row-1',
        zoneId: 'zone-1',
        rowName: 'Cam lọa 1',
        careAttentionCount: 0,
        unresolvedFindingCount: 0,
        line: {
          type: 'LineString',
          coordinates: [
            [106.01, 10.01],
            [106.02, 10.02],
          ],
        },
      };
      expect(mapMapRowDtoToRowItemModel(validSummaryRow)).toEqual({
        id: 'sum-row-1',
        zoneId: 'zone-1',
        rowName: 'Cam lọa 1',
        coordinates: [
          [106.01, 10.01],
          [106.02, 10.02],
        ],
      });
      expect(mapMapRowDtoToRowItemModel({ ...validSummaryRow, rowName: '   ' })).toBeNull();
      expect(
        mapMapRowDtoToRowItemModel({
          ...validSummaryRow,
          line: { type: 'LineString', coordinates: [[106.01, 10.01]] },
        }),
      ).toBeNull();
    });

    it('should map valid MapPositionDto and reject invalid Point payloads', () => {
      const validPosDto: MapPositionDto = {
        id: 'pos-10',
        rowId: 'row-1',
        positionCode: 3,
        careAttentionCount: 1,
        unresolvedFindingCount: 0,
        location: {
          type: 'Point',
          coordinates: [106.05, 10.05],
        },
        currentPlant: {
          id: 'plant-10',
          varietyId: 'var-10',
          varietyName: 'Cam Sành',
          plantingDate: '2026-01-15',
          lifecycleStatus: 'Active',
        },
      };
      expect(mapMapPositionDtoToPositionItem(validPosDto)).toEqual({
        id: 'pos-10',
        positionCode: 3,
        coordinates: { longitude: 106.05, latitude: 10.05 },
        hasPlant: true,
        rowVersion: '',
      });
      expect(mapMapPositionDtoToPositionItem({ ...validPosDto, currentPlant: null })).toMatchObject(
        { hasPlant: false },
      );
      expect(mapMapPositionDtoToPositionItem({ ...validPosDto, id: '' })).toBeNull();
      expect(
        mapMapPositionDtoToPositionItem({
          ...validPosDto,
          location: { type: 'Polygon', coordinates: [106.05, 10.05] },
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
        rowName: ['Required'],
      });
      vi.spyOn(component.rowService, 'saveError').mockReturnValue('Failed to save row');

      expect(component.rowFieldErrors()).toEqual({ rowName: ['Required'] });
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

  describe('Map Row Selection Verification', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      await selectParentZoneAndEstablishRows();
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
    });

    it('should not open side panel or start editing if row selection is refused', async () => {
      vi.spyOn(component.rowCoordinator, 'selectRow').mockResolvedValue(false);
      vi.spyOn(component.rowCoordinator, 'selectedRowId').mockReturnValue(null);
      const startEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');

      component.onMapRowSelect('row-1');
      await drainMicrotasks();

      expect(startEditSpy).not.toHaveBeenCalled();
      expect(component.isPanelOpen()).toBe(false);
    });

    it('aborts startEdit if session epoch drifts before row detail resolves', async () => {
      const startEditSpy = vi.spyOn(component.rowCoordinator, 'startEditing');
      vi.spyOn(component.rowCoordinator, 'selectRow').mockImplementation(async () => {
        mockSessionEpoch.set(2);
        return true;
      });

      component.onMapRowSelect('row-1');
      await drainMicrotasks();

      expect(startEditSpy).not.toHaveBeenCalled();
      expect(component.isPanelOpen()).toBe(false);
    });
  });

  describe('Post-Await Owner Invariance Across Async Transitions', () => {
    beforeEach(async () => {
      fixture.detectChanges();
      await flushColdBootstrapSequence();
      vi.spyOn(component.zoneCoordinator, 'isAllZonesComplete').mockReturnValue(true);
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

    it('wires onDeleteRowVertex to delete vertex', () => {
      const deleteSpy = vi.spyOn(component.rowCoordinator, 'deleteVertex');
      component.onDeleteRowVertex(1);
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

      expect(navigateSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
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
          path: 'orchard-management/orchard-map',
          canActivate: [() => false],
          component: OrchardMapWorkspaceComponent,
        },
      ]);
      const navSuccess = await router.navigateByUrl('/orchard-management/orchard-map?mode=zones');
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

    it('should open and close legend in rendered shell DOM with parent and child states aligned', async () => {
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

      // 2. Click legend button again in DOM -> enters .legend-closing[inert] then unmounts
      legendBtn.click();
      fixture.detectChanges();

      expect({
        parent: component.isLegendOpen(),
        child: mapEditor.isLegendOpen(),
      }).toEqual({
        parent: false,
        child: false,
      });
      const closingLegend = fixture.nativeElement.querySelector('.map-legend-panel');
      if (closingLegend) {
        expect(closingLegend.classList.contains('legend-closing')).toBe(true);
        expect(closingLegend.hasAttribute('inert')).toBe(true);
        expect(closingLegend.getAttribute('aria-hidden')).toBe('true');
      }
      await vi.waitFor(
        () => {
          fixture.detectChanges();
          expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeNull();
        },
        { timeout: 4000 },
      );
    });

    it('should auto-collapse legend when opening contextual editor without closing or discarding editor', async () => {
      const legendBtn = fixture.nativeElement.querySelector('button[aria-label*="legend" i]');
      expect(legendBtn).toBeTruthy();

      // Open legend via DOM click
      legendBtn.click();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(true);
      expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeTruthy();

      // Open contextual editor side panel to verify open legend auto-collapses
      const mapEditor = fixture.debugElement.query(
        By.directive(MapEditorComponent),
      ).componentInstance;
      mapEditor.openPanel();
      fixture.detectChanges();

      // Map editor side panel is open, legend is auto-collapsed (closing transition -> unmount)
      expect(mapEditor.isPanelOpen()).toBe(true);
      expect(component.isLegendOpen()).toBe(false);
      const autoCollapsedLegend = fixture.nativeElement.querySelector('.map-legend-panel');
      if (autoCollapsedLegend) {
        expect(autoCollapsedLegend.classList.contains('legend-closing')).toBe(true);
        expect(autoCollapsedLegend.hasAttribute('inert')).toBe(true);
      }
      await vi.waitFor(
        () => {
          fixture.detectChanges();
          expect(fixture.nativeElement.querySelector('.map-legend-panel')).toBeNull();
        },
        { timeout: 4000 },
      );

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

      // 4. Dirty Cancel prompts discard dialog, confirms discard, closes panel, and restores hidden preference (A2)
      component.onCancelBoundary();
      fixture.detectChanges();
      expect(component.isDiscardDialogOpen()).toBe(true);
      await component.onConfirmDiscard();
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isEditing()).toBe(false);
      expect(component.isPanelOpen()).toBe(false);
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

      // 2. Discard confirmation dialog touch target buttons (teleported to document.body via appendTo="body")
      component.isDiscardDialogOpen.set(true);
      fixture.detectChanges();
      const discardCancelBtn = document.querySelector(
        '[data-testid="workspace-discard-cancel-btn"]',
      );
      const discardConfirmBtn = document.querySelector(
        '[data-testid="workspace-discard-confirm-btn"]',
      );
      expect(discardCancelBtn).toBeTruthy();
      expect(discardCancelBtn?.classList.contains('min-h-[49px]')).toBe(true);
      expect(discardCancelBtn?.classList.contains('min-w-[49px]')).toBe(true);
      expect(discardConfirmBtn).toBeTruthy();
      expect(discardConfirmBtn?.classList.contains('min-h-[49px]')).toBe(true);
      expect(discardConfirmBtn?.classList.contains('min-w-[49px]')).toBe(true);
      expect(discardConfirmBtn?.textContent?.trim()).toBe('Đồng ý');

      // 3. Delete row confirmation dialog touch target buttons (teleported to document.body via appendTo="body")
      component.isDiscardDialogOpen.set(false);
      component.isDeleteRowDialogOpen.set(true);
      fixture.detectChanges();
      const deleteRowCancelBtn = document.querySelector(
        '[data-testid="workspace-delete-row-cancel-btn"]',
      );
      const deleteRowConfirmBtn = document.querySelector(
        '[data-testid="workspace-delete-row-confirm-btn"]',
      );
      expect(deleteRowCancelBtn).toBeTruthy();
      expect(deleteRowCancelBtn?.classList.contains('min-h-[49px]')).toBe(true);
      expect(deleteRowCancelBtn?.classList.contains('min-w-[49px]')).toBe(true);
      expect(deleteRowConfirmBtn).toBeTruthy();
      expect(deleteRowConfirmBtn?.classList.contains('min-h-[49px]')).toBe(true);
      expect(deleteRowConfirmBtn?.classList.contains('min-w-[49px]')).toBe(true);

      component.isDeleteRowDialogOpen.set(false);
      fixture.detectChanges();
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
        mockIsNoOrchard.set(false);
        mockHasBoundary.set(true);
        mockState.set('READY');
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
                  path: 'orchard-management/orchard-map',
                  component: OrchardMapWorkspaceComponent,
                  canActivate: [workspaceQueryTransitionGuard],
                  canDeactivate: [workspaceCanDeactivateGuard],
                  runGuardsAndResolvers: 'always',
                },
                {
                  path: 'auth/login',
                  component: DummyTargetComponent,
                  canActivate: [guestGuard],
                },
                {
                  path: 'demo',
                  component: DummyTargetComponent,
                },
              ],
              withRouterConfig({ canceledNavigationResolution: 'computed' }),
            ),
            WorkspaceTransitionGate,
            { provide: OrchardContextService, useValue: mockContextService },
            { provide: LegacyOrchardContextService, useExisting: OrchardContextService },
            { provide: AuthService, useValue: mockAuthService },
          ],
        }).compileComponents();

        httpTesting = TestBed.inject(HttpTestingController);
        parentGate = TestBed.inject(WorkspaceTransitionGate);
        router = TestBed.inject(Router);
        translateService = TestBed.inject(TranslateService);
        translateService.setTranslation('vi', {
          Boundary: 'Ranh giới',
          'Create Boundary': 'Tạo ranh giới',
          'Edit Boundary': 'Chỉnh sửa ranh giới',
          Zones: 'Phân vùng',
          'Planting Rows': 'Luống cây',
          'Failed to load zones': 'Tải dữ liệu phân vùng thất bại',
          'Retry Loading Zones': 'Thử lại tải phân vùng',
          'Loading...': 'Đang xử lý...',
          'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.':
            'Bạn chưa được gán vườn. Vui lòng liên hệ Hợp tác xã để đăng ký và gán vườn.',
          'Loading orchard map context...': 'Đang tải bối cảnh bản đồ vườn...',
          'Failed to load orchard map context.': 'Tải bối cảnh bản đồ vườn thất bại.',
          Retry: 'Thử lại',
        });
        translateService.setTranslation('en', {
          'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.':
            'You have not been assigned an orchard yet. Please contact your Cooperative to register and assign an orchard.',
          'Loading orchard map context...': 'Loading orchard map context...',
          'Failed to load orchard map context.': 'Failed to load orchard map context.',
          Retry: 'Retry',
        });
        translateService.use('vi');

        harness = await RouterTestingHarness.create();
        component = await harness.navigateByUrl(
          '/orchard-management/orchard-map?mode=boundary',
          OrchardMapWorkspaceComponent,
        );
        await flushColdBootstrapSequence();
      });

      it('finishes explicit logout at login after the orchard session becomes anonymous', async () => {
        /**
         * Routes through the same tagged navigation used by explicit logout.
         * @returns {Promise<boolean>} Whether the Router completed the navigation.
         */
        const navigateToLogin = (): Promise<boolean> =>
          router.navigateByUrl('/auth/login', { info: EXPLICIT_LOGOUT_NAVIGATION });

        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
        mockSessionState.set('anonymous');
        mockCurrentRole.set('');
        expect(await router.navigateByUrl('/auth/login')).toBe(false);
        expect(await router.navigateByUrl('/demo', { info: EXPLICIT_LOGOUT_NAVIGATION })).toBe(
          false,
        );
        expect(await navigateToLogin()).toBe(true);
        expect(router.url).toBe('/auth/login');
        harness.detectChanges();
        expect(
          harness.routeNativeElement?.querySelector('[data-testid="target-route-content"]'),
        ).not.toBeNull();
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
        const navEndZonePromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
        component.onMapZoneSelect('zone-1');
        await navEndZonePromise;
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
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
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'boundary' },
        });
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
        const navEndZonePromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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

        const navEndRowPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=rows',
        );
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

        // Assert: Mode is rows, row-1 is selected, read-only, row presenter rendered inside unified .panel-column
        expect(component.activeTab()).toBe('rows');
        expect(component.rowCoordinator.selectedRowId()).toBe('row-1');
        expect(component.rowCoordinator.isEditing()).toBe(false);
        expect(component.isPanelOpen()).toBe(true);
        expect(mapEditor.isPanelOpen()).toBe(true);

        expect(harness.fixture.nativeElement.querySelector('.workspace-row-panel')).toBeNull();
        const rowPanelColumn = harness.fixture.nativeElement.querySelector(
          'app-map-editor .panel-column',
        );
        expect(rowPanelColumn).not.toBeNull();
        expect(rowPanelColumn?.classList.contains('panel-open')).toBe(true);
        const rowPresenter = rowPanelColumn?.querySelector('app-row-panel');
        expect(rowPresenter).not.toBeNull();
        expect(rowPresenter?.textContent).toContain('Row One');
        expect(rowPresenter?.textContent).not.toContain('R-01');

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
        expect(mapEditor.isPanelOpen()).toBe(true);
        expect(harness.fixture.nativeElement.querySelector('.workspace-row-panel')).toBeNull();
        expect(rowPanelColumn?.classList.contains('panel-open')).toBe(true);
        expect(rowPanelColumn?.querySelector('app-row-panel')).not.toBeNull();

        // 5. Cross-mode map selection: from rows mode, click Boundary on map via MapEditor output binding
        component.isPanelOpen.set(false);
        harness.detectChanges();
        expect(component.isPanelOpen()).toBe(false);

        const navEndBoundaryPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=boundary',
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
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
        });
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
          '/orchard-management/orchard-map?mode=boundary',
        );
        component.onSelectBoundaryFromHeader();
        await navEndHeaderBoundary;
        await drainMicrotasks();
        harness.detectChanges();

        expect(component.activeTab()).toBe('boundary');
        expect(component.isPanelOpen()).toBe(false);
        expect(mapEditor.isPanelOpen()).toBe(false);

        // 4. Header quick-selection for zone must NOT open panel
        const navEndHeaderZone = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
        component.onSelectZoneFromHeader('zone-1');
        await navEndHeaderZone;
        await drainMicrotasks();

        const zoneDetailReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/zone-1');
        expect(zoneDetailReq.request.method).toBe('GET');
        zoneDetailReq.flush({
          id: 'zone-1',
          orchardId: 'orchard-1',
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
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'boundary' },
        });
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

        const navEndFailPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'boundary' },
        });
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

        const navEndDriftPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'boundary' },
        });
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
          const cancelPromise = expectExactNavigation(
            NavigationCancel,
            '/orchard-management/orchard-map?mode=zones',
          );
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
          await component.onConfirmDiscard();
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

        expect(navigateSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'zones' },
          info: expect.objectContaining({
            targetMode: 'zones',
            targetIntentToken: expect.any(Symbol),
          }),
        });
      });

      it('should commit mode on history/deep-link navigation without pending target intent', async () => {
        // Simulate navigation into rows mode without marker (history back/forward)
        await router.navigate(['/orchard-management/orchard-map'], {
          queryParams: { mode: 'rows' },
        });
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

        const cancelPromise1 = expectExactNavigation(
          NavigationCancel,
          '/orchard-management/orchard-map?mode=zones',
        );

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

        const cancelPromise2 = expectExactNavigation(
          NavigationCancel,
          '/orchard-management/orchard-map?mode=zones',
        );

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
        const navEndPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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
        expect(currentUrl).toBe('/orchard-management/orchard-map?mode=zones');

        const exactRedirectUrl = '/orchard-management/orchard-map?mode=zones&external=true';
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

        const nonCanonicalNav = await router.navigate(['/orchard-management/orchard-map'], {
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
        const exactCanonicalUrl = '/orchard-management/orchard-map?mode=rows';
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

        const canonicalNavToRows = await router.navigate(['/orchard-management/orchard-map'], {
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

        const navEndPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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

        const navEndZonePromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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
        const navEndRowPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=rows',
        );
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

        const navEndRowPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=rows',
        );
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
        const navEndZonesPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=zones',
        );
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
          '/orchard-management/orchard-map?mode=rows',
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
          '/orchard-management/orchard-map?mode=rows',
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

        const navEndPromise = expectExactNavigation(
          NavigationEnd,
          '/orchard-management/orchard-map?mode=rows',
        );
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

      it('should unmount map editor and display NO_ORCHARD state in routed harness when owner has no assigned orchard', async () => {
        mockIsNoOrchard.set(true);
        mockIsReady.set(false);
        mockOrchardId.set(null);
        harness.detectChanges();
        await drainMicrotasks();

        const noOrchardEl = harness.fixture.nativeElement.querySelector(
          '[data-testid="workspace-no-orchard-state"]',
        );
        expect(noOrchardEl).toBeTruthy();
        expect(noOrchardEl.textContent).toContain(
          'Bạn chưa được gán vườn. Vui lòng liên hệ Hợp tác xã để đăng ký và gán vườn.',
        );
        expect(harness.fixture.nativeElement.querySelector('app-map-editor')).toBeNull();
        expect(harness.fixture.nativeElement.querySelector('.workspace-map-section')).toBeNull();
        expect(harness.fixture.nativeElement.querySelector('.workspace-row-table')).toBeNull();
      });

      it('Issue #55 routing integration: should allow clean exit from NO_ORCHARD state to destination route across boundary, zones, and rows modes', async () => {
        mockIsNoOrchard.set(true);
        mockIsReady.set(false);
        mockOrchardId.set(null);
        harness.detectChanges();
        await drainMicrotasks();

        // 1. Clean exit from boundary mode
        component.activeTab.set('boundary');
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(component.isWorkspaceSafeForExit()).toBe(true);

        const navEndPromiseBoundary = expectExactNavigation(NavigationEnd, '/demo');
        const boundaryExitNav = await router.navigateByUrl('/demo');
        await navEndPromiseBoundary;
        await drainMicrotasks();
        harness.detectChanges();

        expect(boundaryExitNav).toBe(true);
        expect(router.url).toBe('/demo');
        expect(
          harness.fixture.nativeElement.querySelector('[data-testid="target-route-content"]'),
        ).toBeTruthy();

        // Reset back to workspace on zones mode in NO_ORCHARD state
        router.resetConfig([
          {
            path: 'orchard-management/orchard-map',
            component: OrchardMapWorkspaceComponent,
            canActivate: [workspaceQueryTransitionGuard],
            canDeactivate: [workspaceCanDeactivateGuard],
            runGuardsAndResolvers: 'always',
          },
          {
            path: 'demo',
            component: DummyTargetComponent,
          },
        ]);
        component = await harness.navigateByUrl(
          '/orchard-management/orchard-map?mode=boundary',
          OrchardMapWorkspaceComponent,
        );
        await drainMicrotasks();
        harness.detectChanges();

        // 2. Clean exit from zones mode
        component.applyCommittedMode('zones');
        expect(component.activeTab()).toBe('zones');
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(component.isWorkspaceSafeForExit()).toBe(true);

        const navEndPromiseZones = expectExactNavigation(NavigationEnd, '/demo');
        const zonesExitNav = await router.navigateByUrl('/demo');
        await navEndPromiseZones;
        await drainMicrotasks();
        harness.detectChanges();

        expect(zonesExitNav).toBe(true);
        expect(router.url).toBe('/demo');
        expect(
          harness.fixture.nativeElement.querySelector('[data-testid="target-route-content"]'),
        ).toBeTruthy();

        // 3. Clean exit from rows mode
        component = await harness.navigateByUrl(
          '/orchard-management/orchard-map?mode=boundary',
          OrchardMapWorkspaceComponent,
        );
        await drainMicrotasks();
        harness.detectChanges();

        component.applyCommittedMode('rows');
        expect(component.activeTab()).toBe('rows');
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(component.isWorkspaceSafeForExit()).toBe(true);

        const navEndPromiseRows = expectExactNavigation(NavigationEnd, '/demo');
        const rowsExitNav = await router.navigateByUrl('/demo');
        await navEndPromiseRows;
        await drainMicrotasks();
        harness.detectChanges();

        expect(rowsExitNav).toBe(true);
        expect(router.url).toBe('/demo');
        expect(
          harness.fixture.nativeElement.querySelector('[data-testid="target-route-content"]'),
        ).toBeTruthy();
      });

      it('Issue #55 safety: should reject intra-workspace mode transitions and action admission in NO_ORCHARD state', async () => {
        mockIsNoOrchard.set(true);
        mockIsReady.set(false);
        mockOrchardId.set(null);
        harness.detectChanges();
        await drainMicrotasks();

        // Workspace action admission is strictly blocked when NO_ORCHARD
        expect(component.isWorkspaceSafeForAdmission()).toBe(false);

        // Intra-workspace mode transitions must be rejected (only external exit is permitted)
        const canTransitionZones = await component.canTransition('zones');
        expect(canTransitionZones).toBe(false);

        const canTransitionRows = await component.canTransition('rows');
        expect(canTransitionRows).toBe(false);

        const canTransitionRequest = await component.canTransition({ targetMode: 'zones' });
        expect(canTransitionRequest).toBe(false);

        // Router navigation between modes inside the workspace is rejected by canActivate/admission guard
        const intraNavSuccess = await router.navigateByUrl(
          '/orchard-management/orchard-map?mode=zones',
        );
        expect(intraNavSuccess).toBe(false);
      });

      it('Issue #55 negative safety: should reject exit from NO_ORCHARD when coordinators have active save locks, pending operations, loading states, open dialogs, or held tokens', async () => {
        mockIsNoOrchard.set(true);
        mockIsReady.set(false);
        mockOrchardId.set(null);
        harness.detectChanges();
        await drainMicrotasks();

        // Baseline: clean NO_ORCHARD is safe for exit
        expect(component.isWorkspaceSafeForExit()).toBe(true);

        // Case A: Context is loading
        mockIsLoading.set(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        mockIsLoading.set(false);

        // Case B: Boundary coordinator is save locked
        const boundaryLockSpy = vi
          .spyOn(component.boundaryCoordinator, 'isSaveLocked')
          .mockReturnValue(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        boundaryLockSpy.mockRestore();

        // Case C: Zone coordinator has pending operation
        const zoneOpSpy = vi
          .spyOn(component.zoneCoordinator, 'isOperationPending')
          .mockReturnValue(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        zoneOpSpy.mockRestore();

        // Case D: Zone coordinator is loading all zones
        const zoneLoadSpy = vi
          .spyOn(component.zoneCoordinator, 'isLoadingAllZones')
          .mockReturnValue(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        zoneLoadSpy.mockRestore();

        // Case E: Row coordinator is save locked
        const rowLockSpy = vi.spyOn(component.rowCoordinator, 'isSaveLocked').mockReturnValue(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        rowLockSpy.mockRestore();

        // Case F: Row coordinator saveState is UNKNOWN_OUTCOME_LOCKED
        const rowStateSpy = vi
          .spyOn(component.rowCoordinator, 'saveState')
          .mockReturnValue('UNKNOWN_OUTCOME_LOCKED');
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        rowStateSpy.mockRestore();

        // Case G: Discard dialog is open
        component.isDiscardDialogOpen.set(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        component.isDiscardDialogOpen.set(false);

        // Case H: Delete row dialog is open
        component.isDeleteRowDialogOpen.set(true);
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        component.isDeleteRowDialogOpen.set(false);

        // Case I: Authentication / Role invalid
        mockSessionState.set('unauthenticated');
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        mockSessionState.set('authenticated');

        mockCurrentRole.set('Worker');
        expect(component.isWorkspaceSafeForExit()).toBe(false);
        expect(await component.canTransition()).toBe(false);
        mockCurrentRole.set('OrchardOwner');

        // Restored back to safe exit
        expect(component.isWorkspaceSafeForExit()).toBe(true);
      });

      it('Issue #55 dirty draft deactivation: should block exit to destination route when dirty, cancel keeps draft & URL, confirm navigates to destination', async () => {
        // In READY state with valid orchard from beforeEach
        expect(component.activeTab()).toBe('boundary');
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');

        // Create dirty draft in boundary coordinator
        component.boundaryCoordinator.startEditing();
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
        expect(component.hasUnsavedChanges()).toBe(true);
        expect(component.isWorkspaceSafeForExit(true)).toBe(true);

        // Spy on canTransition to catch when discard dialog is synchronously opened while transition promise is pending
        let resolveDialogOpened: (() => void) | null = null;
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

        let dialogOpenedPromise = new Promise<void>((resolve) => {
          resolveDialogOpened = resolve;
        });

        // 1. First exit attempt to /demo: deactivation is blocked and discard confirmation dialog is triggered
        const cancelPromise = expectExactNavigation(NavigationCancel, '/demo');
        const exitAttempt = router.navigateByUrl('/demo');
        await dialogOpenedPromise;
        harness.detectChanges();

        expect(component.isDiscardDialogOpen()).toBe(true);
        expect(component.hasUnsavedChanges()).toBe(true);

        // Cancel discard: settles guard as false, emits NavigationCancel, draft is kept, URL stays on workspace
        component.onCancelDiscard();
        await cancelPromise;
        const exitResult = await exitAttempt;
        await drainMicrotasks();
        harness.detectChanges();

        expect(exitResult).toBe(false);
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');
        expect(component.isDiscardDialogOpen()).toBe(false);
        expect(component.hasUnsavedChanges()).toBe(true);
        expect(component.boundaryCoordinator.isEditing()).toBe(true);
        expect(router.url).toBe('/orchard-management/orchard-map?mode=boundary');

        // 2. Second exit attempt: this time user confirms discard
        dialogOpenedPromise = new Promise<void>((resolve) => {
          resolveDialogOpened = resolve;
        });
        const navEndPromise = expectExactNavigation(NavigationEnd, '/demo');
        const exitAttempt2 = router.navigateByUrl('/demo');
        await dialogOpenedPromise;
        harness.detectChanges();

        expect(component.isDiscardDialogOpen()).toBe(true);

        // Confirm discard: draft is cleaned and navigation completes to /demo
        await component.onConfirmDiscard();
        await navEndPromise;
        const exitResult2 = await exitAttempt2;
        await drainMicrotasks();
        harness.detectChanges();

        expect(exitResult2).toBe(true);
        expect(router.url).toBe('/demo');
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(
          harness.fixture.nativeElement.querySelector('[data-testid="target-route-content"]'),
        ).toBeTruthy();
        canTransitionSpy.mockRestore();
        harness.detectChanges();

        expect(exitResult2).toBe(true);
        expect(router.url).toBe('/demo');
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(
          harness.fixture.nativeElement.querySelector('[data-testid="target-route-content"]'),
        ).toBeTruthy();
      });
    });
  });

  describe('Issue #59: Map Privacy Overlay, Panel Actions Area Projection & Boundary Setup Lifecycle', () => {
    it('should NOT auto-expand side panel while boundary loading is still deferred/in-flight', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      // Boundary HTTP request is pending
      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      expect(component.boundaryCoordinator.isLoading()).toBe(true);

      // Panel must remain closed while loading is deferred
      expect(component.isPanelOpen()).toBe(false);

      // Clean up in-flight requests
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
    });

    it('should NOT auto-expand side panel when boundary loading rejects with HTTP error', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(
        { title: 'Server Error', status: 500 },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isLoading()).toBe(false);
      expect(component.boundaryCoordinator.loadError()).toBe(true);
      expect(component.boundaryCoordinator.isConfigured()).toBe(false);

      // Panel must NOT auto-expand on load failure
      expect(component.isPanelOpen()).toBe(false);
    });

    it('should auto-expand side panel when orchard is READY and boundary load settled with empty/unconfigured boundary', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundaryUnconfigured);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.contextService.isReady()).toBe(true);
      expect(component.boundaryCoordinator.isLoading()).toBe(false);
      expect(component.boundaryCoordinator.loadError()).toBe(false);
      expect(component.boundaryCoordinator.isConfigured()).toBe(false);

      // Auto-expand panel on settled empty boundary
      expect(component.isPanelOpen()).toBe(true);
    });

    it('should NOT auto-expand side panel when boundary already exists and is configured', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();

      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.boundaryCoordinator.isConfigured()).toBe(true);
      expect(component.isPanelOpen()).toBe(false);
    });

    it('should NOT auto-expand side panel when bootstrap is invalidated by stale sessionEpoch drift', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      expect(boundaryReq.request.method).toBe('GET');

      // Induce epoch drift while boundary request is pending
      mockSessionEpoch.set(777);
      fixture.detectChanges();

      // Flush original request
      boundaryReq.flush(mockBoundaryUnconfigured);
      await drainMicrotasks();

      // Stale execution must return early and not open panel
      expect(component.isPanelOpen()).toBe(false);

      // Flush new bootstrap triggered by epoch 777
      const newBoundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      newBoundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const newZonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      newZonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();
    });

    it('should preserve manual collapse across subsequent same-context re-bootstrap cycles', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      // Cold bootstrap with unconfigured boundary triggers auto-expand
      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundaryUnconfigured);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);

      // User manually collapses the panel
      component.isPanelOpen.set(false);
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);

      // Trigger same-context re-bootstrap for orchard-1
      const bootstrapPromise = Reflect.get(component, 'bootstrapOrchard').call(
        component,
        'orchard-1',
        component['bootstrapRevision'](),
        mockSessionEpoch(),
        mockCurrentRole(),
      );
      await drainMicrotasks();

      const reBoundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      reBoundaryReq.flush(mockBoundaryUnconfigured);
      await bootstrapPromise;
      await drainMicrotasks();
      fixture.detectChanges();

      // Manual collapse MUST persist; lastAutoExpandedOrchardId guard prevents reopening
      expect(component.isPanelOpen()).toBe(false);
    });

    it('should project boundary actions into editor-footer in boundary tab and isolate zone actions', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundaryUnconfigured);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      component.activeTab.set('boundary');
      component.isPanelOpen.set(true);
      fixture.detectChanges();

      const editorFooter = fixture.nativeElement.querySelector('[editor-footer]');
      expect(editorFooter).toBeTruthy();

      // Boundary is unconfigured: editor-footer contains ONLY Create Boundary button
      const createBoundaryBtn = editorFooter.querySelector(
        '[data-testid="boundary-create-boundary-btn"]',
      );
      expect(createBoundaryBtn).toBeTruthy();
      expect(createBoundaryBtn.classList.contains('min-h-[49px]')).toBe(false);
      expect(createBoundaryBtn.classList.contains('min-w-[49px]')).toBe(false);

      // Zone actions are NOT in editor-footer
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-edit-btn"]')).toBeNull();

      // Body contains BoundaryPanelPresenter
      const editorBody = fixture.nativeElement.querySelector('[editor-body]');
      expect(editorBody.querySelector('app-boundary-panel')).toBeTruthy();
      expect(editorBody.querySelector('app-zone-panel')).toBeNull();
    });

    it('should dynamically switch projected actions in editor-footer when changing tabs between boundary, zones, and rows', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      component.isPanelOpen.set(true);

      // 1. Boundary tab: editor-footer has boundary actions (Edit Boundary)
      component.activeTab.set('boundary');
      fixture.detectChanges();

      const editorFooter = fixture.nativeElement.querySelector('[editor-footer]');
      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeTruthy();
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeNull();

      // 2. Switch to zones tab: editor-footer has zone actions (Create Zone)
      component.activeTab.set('zones');
      fixture.detectChanges();

      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeTruthy();

      // 3. Switch to rows tab: editor-footer projects row actions
      component.activeTab.set('rows');
      fixture.detectChanges();

      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="row-start-create-btn"]')).toBeTruthy();
    });

    it('should render long ring lists with independent scroll in .panel-body and keep editor-footer reachable and non-overflowing across desktop (1920x897) and mobile (390x844)', async () => {
      // 1. Build a boundary and a zone with multiple rings and coordinates to guarantee vertical overflow in .panel-body
      const exteriorRing: [number, number][] = Array.from({ length: 35 }, (_, i) => [
        i < 25 ? 200.0 + i : 106.0 + i * 0.001,
        10.0 + (i % 2 === 0 ? 0.001 : 0),
      ]);
      exteriorRing.push([exteriorRing[0][0], exteriorRing[0][1]]); // Close polygon

      const holes: [number, number][][] = Array.from({ length: 120 }, (_, hIdx) => {
        const offset = 0.002 * (hIdx + 1);
        return [
          [106.0 + offset, 10.0002],
          [106.0 + offset + 0.001, 10.0002],
          [106.0 + offset + 0.001, 10.0008],
          [106.0 + offset, 10.0008],
          [106.0 + offset, 10.0002],
        ];
      });

      const multiRingCoordinates = [exteriorRing, ...holes];

      const mockLongBoundary: BoundaryDto = {
        orchardId: 'orchard-1',
        boundary: {
          type: 'Polygon',
          coordinates: multiRingCoordinates,
        },
        rowVersion: 'AAAAAAAABBB=',
      };
      const mockLongZone: ZoneDto = {
        id: 'zone-long-1',
        orchardId: 'orchard-1',
        zoneName: 'Many Rings Zone',
        rowVersion: 'AAAAAAAABBB=',
        zonePolygon: {
          type: 'Polygon',
          coordinates: multiRingCoordinates,
        },
      };

      try {
        translateService.setTranslation('vi', viCatalog, true);
        translateService.use('vi');

        const hostEl: HTMLElement = fixture.nativeElement;
        hostEl.style.cssText =
          'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; display: flex; flex-direction: column; overflow: hidden;';

        // Initial setup at Desktop Viewport (1920x897)
        await page.viewport(1920, 897);

        fixture.detectChanges();
        await drainMicrotasks();

        const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        boundaryReq.flush(mockLongBoundary);
        await drainMicrotasks();
        const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        zonesReq.flush({ items: [mockLongZone] });
        await drainMicrotasks();
        fixture.detectChanges();

        component.isPanelOpen.set(true);
        const mockValidationErrors: GeometryValidationResult = {
          isValid: false,
          errors: [
            'POLYGON_SELF_INTERSECTION',
            'DUPLICATE_VERTICES',
            'RING_NOT_CLOSED',
            'EXTERIOR_RING_CLOCKWISE',
            'HOLE_OUTSIDE_EXTERIOR',
            'HOLE_INTERSECTS_HOLE',
            'INSUFFICIENT_VERTICES',
            'EXCESSIVE_VERTICES',
          ],
          warnings: ['VERTEX_TOO_CLOSE'],
        };
        component.latestMapValidation.set(mockValidationErrors);
        hostEl.style.cssText =
          'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; display: flex; flex-direction: column; overflow: hidden;';
        fixture.detectChanges();
        await vi.waitFor(
          () => {
            fixture.detectChanges();
            expect(window.innerWidth).toBe(1920);
            expect(window.innerHeight).toBe(897);
            const panel = hostEl.querySelector('.panel-column');
            expect(panel).not.toBeNull();
            if (!(panel instanceof HTMLElement)) {
              throw new Error('Missing .panel-column');
            }
            expect(panel.getBoundingClientRect().width).toBeGreaterThanOrEqual(418);
            expect(Number.parseFloat(getComputedStyle(panel).opacity)).toBeGreaterThanOrEqual(0.99);
          },
          { timeout: 4000 },
        );

        const assertFooterContainmentAndScroll = (
          viewportWidth: number,
          viewportHeight: number,
          label: string,
        ): void => {
          const panelColumn: HTMLElement | null = hostEl.querySelector('.panel-column');
          expect(panelColumn).toBeTruthy();
          const panelBody: HTMLElement | null = panelColumn?.querySelector('.panel-body') ?? null;
          expect(panelBody).toBeTruthy();
          if (!panelBody || !panelColumn) {
            throw new Error(`panel-body or panel-column not found for ${label}`);
          }
          const editorFooter: HTMLElement | null = hostEl.querySelector('[editor-footer]');
          expect(editorFooter).toBeTruthy();
          if (!editorFooter) {
            throw new Error(`editor-footer not found for ${label}`);
          }

          // Assert independent vertical scrolling in body
          expect(panelBody.scrollHeight).toBeGreaterThan(panelBody.clientHeight);

          // Before scroll: reset to top
          panelBody.scrollTop = 0;
          fixture.detectChanges();
          expect(panelBody.scrollTop).toBe(0);

          let footerRect = editorFooter.getBoundingClientRect();
          let panelRect = panelColumn.getBoundingClientRect();
          const buttons = Array.from(editorFooter.querySelectorAll<HTMLButtonElement>('button'));

          // Assert actual window dimensions match requested viewport
          expect(window.innerWidth, label + ': actual width').toBe(viewportWidth);
          expect(window.innerHeight, label + ': actual height').toBe(viewportHeight);

          // Panel is contained in viewport
          expect(panelRect.left).toBeGreaterThanOrEqual(-1);
          expect(panelRect.right).toBeLessThanOrEqual(viewportWidth + 1);

          // Footer is visible, positive dimensions, contained in panel and viewport, no horizontal overflow
          expect(footerRect.width).toBeGreaterThan(0);
          expect(footerRect.height).toBeGreaterThan(0);
          expect(footerRect.bottom).toBeLessThanOrEqual(panelRect.bottom + 1);
          expect(footerRect.top).toBeGreaterThanOrEqual(panelRect.top - 1);
          expect(footerRect.top).toBeGreaterThanOrEqual(-1);
          expect(footerRect.left).toBeGreaterThanOrEqual(panelRect.left - 1);
          expect(footerRect.left).toBeGreaterThanOrEqual(-1);
          expect(footerRect.right).toBeLessThanOrEqual(panelRect.right + 1);
          expect(footerRect.right).toBeLessThanOrEqual(viewportWidth + 1);
          expect(footerRect.bottom).toBeLessThanOrEqual(viewportHeight + 1);
          expect(editorFooter.scrollWidth).toBeLessThanOrEqual(editorFooter.clientWidth);

          // Assert every visible button is contained within footer, panel, and viewport across all 4 edges
          for (const btn of buttons) {
            const bRect = btn.getBoundingClientRect();
            if (bRect.width > 0 && bRect.height > 0) {
              expect(bRect.left).toBeGreaterThanOrEqual(
                Math.max(footerRect.left, panelRect.left, 0) - 1,
              );
              expect(bRect.right).toBeLessThanOrEqual(
                Math.min(footerRect.right, panelRect.right, viewportWidth) + 1,
              );
              expect(bRect.top).toBeGreaterThanOrEqual(
                Math.max(footerRect.top, panelRect.top, 0) - 1,
              );
              expect(bRect.bottom).toBeLessThanOrEqual(
                Math.min(footerRect.bottom, panelRect.bottom, viewportHeight) + 1,
              );
            }
          }

          // Perform scroll in panelBody from top to bottom
          panelBody.scrollTop = panelBody.scrollHeight - panelBody.clientHeight;
          fixture.detectChanges();
          expect(panelBody.scrollTop).toBeGreaterThan(0);

          // After scroll: footer remains fixed in place, contained in panel and viewport
          footerRect = editorFooter.getBoundingClientRect();
          panelRect = panelColumn.getBoundingClientRect();

          // Panel is contained in viewport
          expect(panelRect.left).toBeGreaterThanOrEqual(-1);
          expect(panelRect.right).toBeLessThanOrEqual(viewportWidth + 1);

          expect(footerRect.width).toBeGreaterThan(0);
          expect(footerRect.height).toBeGreaterThan(0);
          expect(footerRect.bottom).toBeLessThanOrEqual(panelRect.bottom + 1);
          expect(footerRect.top).toBeGreaterThanOrEqual(panelRect.top - 1);
          expect(footerRect.top).toBeGreaterThanOrEqual(-1);
          expect(footerRect.left).toBeGreaterThanOrEqual(panelRect.left - 1);
          expect(footerRect.left).toBeGreaterThanOrEqual(-1);
          expect(footerRect.right).toBeLessThanOrEqual(panelRect.right + 1);
          expect(footerRect.right).toBeLessThanOrEqual(viewportWidth + 1);
          expect(footerRect.bottom).toBeLessThanOrEqual(viewportHeight + 1);
          expect(editorFooter.scrollWidth).toBeLessThanOrEqual(editorFooter.clientWidth);

          for (const btn of buttons) {
            const bRect = btn.getBoundingClientRect();
            if (bRect.width > 0 && bRect.height > 0) {
              expect(bRect.left).toBeGreaterThanOrEqual(
                Math.max(footerRect.left, panelRect.left, 0) - 1,
              );
              expect(bRect.right).toBeLessThanOrEqual(
                Math.min(footerRect.right, panelRect.right, viewportWidth) + 1,
              );
              expect(bRect.top).toBeGreaterThanOrEqual(
                Math.max(footerRect.top, panelRect.top, 0) - 1,
              );
              expect(bRect.bottom).toBeLessThanOrEqual(
                Math.min(footerRect.bottom, panelRect.bottom, viewportHeight) + 1,
              );
            }
          }
        };

        // 2. Desktop Viewport (1920x897) - Boundary long-scroll & footer bounds
        component.activeTab.set('boundary');
        fixture.detectChanges();
        await vi.waitFor(() => {
          const panel = hostEl.querySelector('.panel-column');
          expect(panel?.getBoundingClientRect().width).toBeGreaterThanOrEqual(418);
        });
        assertFooterContainmentAndScroll(1920, 897, 'desktop-boundary');

        // 3. Desktop Viewport (1920x897) - Selected Zone long-scroll & footer bounds
        component.activeTab.set('zones');
        fixture.detectChanges();
        const pSelectZone = component.zoneCoordinator.selectZone(mockLongZone.id ?? null);
        const zoneDetailReq = httpTesting.expectOne(
          `/api/orchards/orchard-1/zones/${mockLongZone.id}`,
        );
        zoneDetailReq.flush(mockLongZone);
        await pSelectZone;
        await drainMicrotasks();
        fixture.detectChanges();
        assertFooterContainmentAndScroll(1920, 897, 'desktop-zone');

        // 4. Mobile Viewport (390x844) - Selected Zone long-scroll & footer bounds
        await page.viewport(390, 844);
        fixture.detectChanges();
        await drainMicrotasks();
        await vi.waitFor(
          () => {
            fixture.detectChanges();
            expect(window.innerWidth).toBe(390);
            expect(window.innerHeight).toBe(844);
            const panel = hostEl.querySelector('.panel-column');
            expect(panel).not.toBeNull();
            if (!(panel instanceof HTMLElement)) {
              throw new Error('Missing .panel-column');
            }
            const panelRect = panel.getBoundingClientRect();
            expect(panelRect.width).toBeGreaterThan(0);
            expect(panelRect.right).toBeLessThanOrEqual(391);
          },
          { timeout: 4000 },
        );
        assertFooterContainmentAndScroll(390, 844, 'mobile-zone');

        // 5. Mobile Viewport (390x844) - Boundary long-scroll & footer bounds
        component.activeTab.set('boundary');
        fixture.detectChanges();
        await drainMicrotasks();
        assertFooterContainmentAndScroll(390, 844, 'mobile-boundary');
      } finally {
        fixture.nativeElement.style.cssText = '';
        // Always restore default desktop viewport to prevent test pollution
        await page.viewport(1920, 897);
      }
    });

    it('should render body metrics in .panel-body without duplicate vertex counts, presenters, or actions', async () => {
      const mockZoneWithCoords: ZoneDto = {
        id: 'zone-1',
        orchardId: 'orchard-1',
        zoneName: 'Block North',
        rowVersion: 'AAAAAAAABBB=',
        zonePolygon: {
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
      };

      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [mockZoneWithCoords] });
      await drainMicrotasks();
      fixture.detectChanges();

      component.isPanelOpen.set(true);

      // 1. The boundary presenter supplies the only vertex count for the single ring.
      component.activeTab.set('boundary');
      fixture.detectChanges();

      const hostEl: HTMLElement = fixture.nativeElement;
      const editorBody: HTMLElement | null = hostEl.querySelector('[editor-body]');
      const editorFooter: HTMLElement | null = hostEl.querySelector('[editor-footer]');
      const panelBody: HTMLElement | null = hostEl.querySelector('.panel-body');
      expect(editorBody).toBeTruthy();
      expect(editorFooter).toBeTruthy();
      expect(panelBody).toBeTruthy();
      if (!editorBody || !editorFooter || !panelBody) {
        throw new Error('editorBody, editorFooter or panelBody not found');
      }

      const boundaryPresenters = editorBody.querySelectorAll('app-boundary-panel');
      expect(boundaryPresenters.length).toBe(1);
      expect(editorBody.querySelector('app-zone-panel')).toBeNull();

      expect(editorBody.querySelector('[data-testid="boundary-vertex-count"]')).toBeTruthy();
      expect(panelBody.querySelector('[data-testid="ring-vertex-count"]')).toBeNull();
      expect(panelBody.querySelector('input[type="number"], table')).toBeNull();

      // Footer has exactly one set of boundary actions
      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeTruthy();
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-create-row-btn"]')).toBeNull();

      // 2. Switch to Zones Tab and select zone: .panel-body renders selected zone metrics and ring vertex summary
      component.activeTab.set('zones');
      fixture.detectChanges();

      const pSelectZone = component.zoneCoordinator.selectZone(mockZoneWithCoords.id ?? null);
      const zoneDetailReq = httpTesting.expectOne(
        `/api/orchards/orchard-1/zones/${mockZoneWithCoords.id}`,
      );
      zoneDetailReq.flush(mockZoneWithCoords);
      await pSelectZone;
      await drainMicrotasks();
      fixture.detectChanges();

      const zonePresenters = editorBody.querySelectorAll('app-zone-panel');
      expect(zonePresenters.length).toBe(1);
      expect(editorBody.querySelector('app-boundary-panel')).toBeNull();

      // Selected zone metrics and ring vertex summary in .panel-body
      const zoneDetailName = editorBody.querySelector('[data-testid="zone-detail-name"]');
      expect(zoneDetailName).toBeTruthy();
      expect(zoneDetailName?.textContent?.trim()).toBe('Block North');
      expect(panelBody.querySelector('[data-testid="ring-vertex-count"]')).toBeTruthy();
      expect(panelBody.querySelector('input[type="number"], table')).toBeNull();

      // Footer has exactly one set of zone actions for selected zone, boundary actions are removed
      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="boundary-create-boundary-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-edit-btn"]')).toBeTruthy();

      expect(component.zoneCoordinator.startEditing()).toBe(true);
      fixture.detectChanges();
      expect(
        editorBody.querySelector('[data-testid="zone-vertex-count"]')?.textContent?.trim(),
      ).toBe('4');
      expect(panelBody.querySelector('[data-testid="ring-vertex-count"]')).toBeNull();
      expect(panelBody.querySelector('[data-testid="ring-vertex-list"]')).not.toBeNull();
      component.zoneCoordinator.cancelEditing();

      // 3. Switch back to Boundary Tab: no duplicate presenter or actions remain
      component.activeTab.set('boundary');
      fixture.detectChanges();

      expect(editorBody.querySelectorAll('app-boundary-panel').length).toBe(1);
      expect(editorBody.querySelector('app-zone-panel')).toBeNull();
      expect(editorBody.querySelector('[data-testid="boundary-vertex-count"]')).toBeTruthy();
      expect(panelBody.querySelector('[data-testid="ring-vertex-count"]')).toBeNull();
      expect(panelBody.querySelector('input[type="number"], table')).toBeNull();

      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeTruthy();
      expect(editorFooter.querySelector('[data-testid="zone-start-create-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="zone-edit-btn"]')).toBeNull();
    });

    it('should integrate full creation -> Cancel lifecycle flow: from unconfigured setup state through drawing mode to Cancel restoring neutral state', async () => {
      fixture.detectChanges();
      await drainMicrotasks();

      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundaryUnconfigured);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      component.activeTab.set('boundary');
      component.isPanelOpen.set(true);
      fixture.detectChanges();

      const editorFooter: HTMLElement = fixture.nativeElement.querySelector('[editor-footer]');
      expect(editorFooter).toBeTruthy();

      // 1. Neutral unconfigured setup state: ONLY Create Boundary button is present
      const createBtn: HTMLButtonElement | null = editorFooter.querySelector(
        '[data-testid="boundary-create-boundary-btn"]',
      );
      expect(createBtn).toBeTruthy();
      expect(editorFooter.querySelector('[data-testid="boundary-start-edit-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="boundary-create-zone-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="boundary-cancel-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="boundary-save-btn"]')).toBeNull();

      expect(component.activeMapMode()).toBe('view');
      expect(component['boundaryCoordinator'].isEditing()).toBe(false);

      // 2. Click Create Boundary -> enters drawing mode with Cancel & disabled Save actions
      createBtn?.click();
      fixture.detectChanges();

      expect(component.activeMapMode()).toBe('draw-exterior');
      expect(component['boundaryCoordinator'].isEditing()).toBe(true);

      const cancelBtn: HTMLButtonElement | null = editorFooter.querySelector(
        '[data-testid="boundary-cancel-btn"]',
      );
      const saveBtn: HTMLButtonElement | null = editorFooter.querySelector(
        '[data-testid="boundary-save-btn"]',
      );

      expect(cancelBtn).toBeTruthy();
      expect(saveBtn).toBeTruthy();
      expect(saveBtn?.disabled).toBe(true); // Save disabled because geometry is pristine empty
      expect(editorFooter.querySelector('[data-testid="boundary-create-boundary-btn"]')).toBeNull();

      // 3. Click Cancel -> cancels drawing and cleanly restores neutral unconfigured setup state
      cancelBtn?.click();
      fixture.detectChanges();

      expect(component.activeMapMode()).toBe('view');
      expect(component['boundaryCoordinator'].isEditing()).toBe(false);

      const restoredCreateBtn = editorFooter.querySelector(
        '[data-testid="boundary-create-boundary-btn"]',
      );
      expect(restoredCreateBtn).toBeTruthy();
      expect(editorFooter.querySelector('[data-testid="boundary-cancel-btn"]')).toBeNull();
      expect(editorFooter.querySelector('[data-testid="boundary-save-btn"]')).toBeNull();
    });

    it('should verify responsive matrix geometry across 5 viewports, boundary/zone/row panel and legend states without layout inflation', async () => {
      const exteriorRing: [number, number][] = [
        ...Array.from({ length: 10 }, (_, i): [number, number] => [106.6 + i * 0.015, 10.7]),
        ...Array.from({ length: 8 }, (_, i): [number, number] => [106.75, 10.7 + i * 0.0125]),
        ...Array.from({ length: 10 }, (_, i): [number, number] => [106.75 - i * 0.015, 10.8]),
        ...Array.from({ length: 7 }, (_, i): [number, number] => [106.6, 10.8 - i * 0.0125]),
      ];
      exteriorRing.push([exteriorRing[0][0], exteriorRing[0][1]]);

      const holes: [number, number][][] = Array.from({ length: 120 }, (_, hIdx) => {
        const col = hIdx % 10;
        const row = Math.floor(hIdx / 10);
        const baseLon = 106.61 + col * 0.012;
        const baseLat = 10.71 + row * 0.006;
        return [
          [baseLon, baseLat],
          [baseLon + 0.006, baseLat],
          [baseLon + 0.006, baseLat + 0.004],
          [baseLon, baseLat + 0.004],
          [baseLon, baseLat],
        ];
      });

      const multiRingCoordinates = [exteriorRing, ...holes];

      const mockMatrixBoundary: BoundaryDto = {
        orchardId: 'orchard-1',
        boundary: {
          type: 'Polygon',
          coordinates: multiRingCoordinates,
        },
        rowVersion: 'AAAAAAAABBB=',
      };
      const mockMatrixZone: ZoneDto = {
        id: 'zone-matrix-1',
        orchardId: 'orchard-1',
        zoneName: 'Matrix Zone 1',
        rowVersion: 'AAAAAAAABBB=',
        zonePolygon: {
          type: 'Polygon',
          coordinates: multiRingCoordinates,
        },
      };

      const hostEl: HTMLElement = fixture.nativeElement;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const layoutMain = document.createElement('div');
      layoutMain.className = 'layout-main';
      layoutMain.style.cssText =
        'position: fixed; inset: 0; width: 100vw; height: 100vh; display: flex; flex-direction: column; box-sizing: border-box;';

      const layoutContent = document.createElement('main');
      layoutContent.className = 'layout-content';
      layoutContent.style.cssText =
        'flex: 1 1 auto; min-height: 0; width: 100%; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; box-sizing: border-box;';

      layoutMain.appendChild(layoutContent);
      layoutContent.appendChild(hostEl);
      document.body.appendChild(layoutMain);

      try {
        translateService.setTranslation('vi', viCatalog, true);
        translateService.use('vi');

        await page.viewport(1920, 897);
        hostEl.style.cssText =
          'width: 100%; height: 100%; min-height: 0; display: flex; flex-direction: column;';
        fixture.detectChanges();
        await drainMicrotasks();

        const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
        boundaryReq.flush(mockMatrixBoundary);
        await drainMicrotasks();
        const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
        zonesReq.flush({ items: [mockMatrixZone] });
        await drainMicrotasks();
        fixture.detectChanges();

        // Pre-select zone so detail is cached for the matrix run
        const pSelectZone = component.zoneCoordinator.selectZone(mockMatrixZone.id ?? null);
        const zoneDetailReq = httpTesting.expectOne(
          `/api/orchards/orchard-1/zones/${mockMatrixZone.id}`,
        );
        zoneDetailReq.flush(mockMatrixZone);
        await pSelectZone;
        await drainMicrotasks();
        fixture.detectChanges();

        interface MatrixViewport {
          readonly w: number;
          readonly h: number;
        }

        const matrixViewports: readonly MatrixViewport[] = [
          { w: 1920, h: 897 },
          { w: 1280, h: 600 },
          { w: 390, h: 844 },
          { w: 390, h: 600 },
          { w: 320, h: 568 },
        ];

        /**
         * Waits for real CSS transitions and verifies the rendered panel endpoint.
         * @param el - Real panel element in the workspace fixture.
         * @param panel - Panel name for endpoint diagnostics.
         * @param shouldBeOpen - Expected visibility endpoint.
         * @param isDesktop - Whether width is animated at this breakpoint.
         * @returns A promise that resolves after the endpoint is rendered.
         */
        const waitForPanelState = async (
          el: Element,
          panel: string,
          shouldBeOpen: boolean,
          isDesktop: boolean,
        ): Promise<void> => {
          await fixture.whenStable();
          const transitions = el
            .getAnimations()
            .filter((animation) => animation instanceof CSSTransition);
          await Promise.all(
            transitions.map(async (transition) => {
              try {
                await transition.finished;
              } catch (error) {
                // The first transitionend may collapse the panel and cancel the remaining properties.
                if (!(error instanceof DOMException) || error.name !== 'AbortError') throw error;
              }
            }),
          );
          await fixture.whenStable();
          await expect
            .poll(
              () => {
                fixture.detectChanges();
                const { width, height } = el.getBoundingClientRect();
                const { opacity, display } = getComputedStyle(el);
                const inert = el.hasAttribute('inert');
                const matches = shouldBeOpen
                  ? Number(opacity) >= 0.99 && height > 0 && (!isDesktop || width >= 418)
                  : display === 'none' && inert;
                return matches ? 'settled' : { width, height, opacity, display, inert };
              },
              {
                timeout: 4000,
                message: `Panel endpoint: panel=${panel}, open=${shouldBeOpen}, viewport=${window.innerWidth}x${window.innerHeight}`,
              },
            )
            .toBe('settled');
        };

        /**
         * Require a real rendered node; missing geometry must never skip a matrix assertion.
         * @param selector - Selector scoped to the real workspace host.
         * @returns {HTMLElement} The matching element.
         */
        const requiredElement = (selector: string): HTMLElement => {
          const el = hostEl.querySelector(selector);
          if (!(el instanceof HTMLElement)) throw new Error(`Missing matrix element: ${selector}`);
          return el;
        };

        /**
         * Check all four edges and positive area in the relevant layout container.
         * @param inner - Rendered child rectangle.
         * @param outer - Relevant containing rectangle.
         * @param label - State and element description for failures.
         */
        const assertContained = (inner: DOMRect, outer: DOMRect, label: string): void => {
          expect(inner.width, `${label}: width`).toBeGreaterThan(0);
          expect(inner.height, `${label}: height`).toBeGreaterThan(0);
          expect(inner.left, `${label}: left`).toBeGreaterThanOrEqual(outer.left - 1);
          expect(inner.right, `${label}: right`).toBeLessThanOrEqual(outer.right + 1);
          expect(inner.top, `${label}: top`).toBeGreaterThanOrEqual(outer.top - 1);
          expect(inner.bottom, `${label}: bottom`).toBeLessThanOrEqual(outer.bottom + 1);
        };

        /**
         * Check that two bounding rectangles do not overlap along any axis.
         * @param a - First rectangle.
         * @param b - Second rectangle.
         * @returns {boolean} True when rectangles are 4-edge disjoint.
         */
        const isDisjoint = (a: DOMRect, b: DOMRect): boolean => {
          return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
        };

        /**
         * Scroll a control into view and assert its center point is hit-testable in the viewport.
         * @param el - Target interactive control element.
         * @param label - State and control description for failures.
         */
        const assertCenterHitTarget = (el: HTMLElement, label: string): void => {
          el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
          const rect = el.getBoundingClientRect();
          expect(rect.width, `${label}: width`).toBeGreaterThan(0);
          expect(rect.height, `${label}: height`).toBeGreaterThan(0);
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          expect(centerX, `${label}: viewport X`).toBeGreaterThanOrEqual(0);
          expect(centerX, `${label}: viewport max X`).toBeLessThan(window.innerWidth);
          expect(centerY, `${label}: viewport Y`).toBeGreaterThanOrEqual(0);
          expect(centerY, `${label}: viewport max Y`).toBeLessThan(window.innerHeight);
          const hit = document.elementFromPoint(centerX, centerY);
          expect(
            hit === el || (hit !== null && el.contains(hit)),
            `${label}: center hit target, hit=${hit?.tagName}.${hit?.className}`,
          ).toBe(true);
        };

        /**
         * Measure the controls, hit-tests, attribution non-intersection, and internal legend scroll in every matrix state.
         * @param legendOpen - Whether the legend should be rendered.
         * @param label - Viewport and entity state description.
         */
        const assertMapGeometry = async (legendOpen: boolean, label: string): Promise<void> => {
          const map = requiredElement('.map-column');
          map.scrollIntoView({ block: 'start', behavior: 'instant' });
          const canvas = requiredElement('.map-canvas-container');
          const rail = requiredElement('.map-right-controls-rail');
          const top = requiredElement('.map-viewport-controls');
          const toggle = requiredElement('[data-testid="map-legend-toggle-btn"]');
          expect(
            parseFloat(getComputedStyle(document.documentElement).fontSize),
            `${label}: root font size`,
          ).toBe(14);
          assertContained(
            canvas.getBoundingClientRect(),
            map.getBoundingClientRect(),
            `${label}: canvas`,
          );
          assertContained(
            rail.getBoundingClientRect(),
            canvas.getBoundingClientRect(),
            `${label}: rail`,
          );
          assertContained(
            top.getBoundingClientRect(),
            rail.getBoundingClientRect(),
            `${label}: top controls`,
          );
          assertContained(
            toggle.getBoundingClientRect(),
            rail.getBoundingClientRect(),
            `${label}: toggle`,
          );
          expect(getComputedStyle(requiredElement('.map-legend-dock')).pointerEvents).toBe('none');

          const attribution = hostEl.querySelector('.map-attribution');
          if (attribution instanceof HTMLElement) {
            const attrRect = attribution.getBoundingClientRect();
            const tilesDockRect = requiredElement('.map-tiles-dock').getBoundingClientRect();
            assertContained(attrRect, canvas.getBoundingClientRect(), `${label}: attribution`);
            expect(isDisjoint(attrRect, tilesDockRect), `${label}: attribution vs tiles dock`).toBe(
              true,
            );
            expect(
              isDisjoint(attrRect, toggle.getBoundingClientRect()),
              `${label}: attribution vs legend toggle`,
            ).toBe(true);
          }

          if (!legendOpen) {
            const closingLegend = hostEl.querySelector('.map-legend-panel');
            if (closingLegend) {
              expect(closingLegend.classList.contains('legend-closing'), label).toBe(true);
              expect(closingLegend.getAttribute('inert'), label).not.toBeNull();
              await vi.waitFor(
                () => {
                  fixture.detectChanges();
                  expect(hostEl.querySelector('.map-legend-panel'), label).toBeNull();
                },
                { timeout: 4000 },
              );
            } else {
              expect(closingLegend, label).toBeNull();
            }
            assertCenterHitTarget(toggle, `${label}: legend toggle`);
            return;
          }
          const legend = requiredElement('.map-legend-panel');
          const close = requiredElement('[data-testid="map-legend-close-btn"]');
          const header = close.parentElement;
          if (!header) throw new Error(`Missing legend header: ${label}`);
          const list = requiredElement('.map-legend-items-list');
          const legendRect = legend.getBoundingClientRect();
          assertContained(legendRect, rail.getBoundingClientRect(), `${label}: legend`);
          assertContained(header.getBoundingClientRect(), legendRect, `${label}: header`);
          assertContained(
            close.getBoundingClientRect(),
            header.getBoundingClientRect(),
            `${label}: close`,
          );
          assertContained(list.getBoundingClientRect(), legendRect, `${label}: list`);
          expect(
            legendRect.top - top.getBoundingClientRect().bottom,
            `${label}: separation`,
          ).toBeGreaterThanOrEqual(3.5);
          const gap = toggle.getBoundingClientRect().top - legendRect.bottom;
          expect(gap, `${label}: toggle gap minimum`).toBeGreaterThanOrEqual(0);
          expect(gap, `${label}: toggle gap maximum`).toBeLessThanOrEqual(12);
          if (attribution instanceof HTMLElement) {
            expect(
              isDisjoint(attribution.getBoundingClientRect(), legendRect),
              `${label}: attribution vs legend`,
            ).toBe(true);
          }
          if (window.innerWidth >= 1024) {
            expect(list.scrollHeight, `${label}: full legend fits on desktop`).toBeLessThanOrEqual(
              list.clientHeight + 1,
            );
          } else {
            expect(list.scrollHeight, `${label}: actual list overflow`).toBeGreaterThan(
              list.clientHeight,
            );
            list.scrollTop = list.scrollHeight;
            expect(list.scrollTop, `${label}: list scroll`).toBeGreaterThan(0);
            assertContained(
              header.getBoundingClientRect(),
              legendRect,
              `${label}: header after scroll`,
            );
            list.scrollTop = 0;
          }
          assertCenterHitTarget(close, `${label}: legend close`);
          assertCenterHitTarget(toggle, `${label}: legend toggle`);
        };

        /**
         * Scroll the long body and reveal every footer action through the real scroll ancestors.
         * @param label - Viewport and entity state description.
         */
        const assertFooterReachability = (label: string): void => {
          const body = requiredElement('.panel-body');
          const footer = requiredElement('[editor-footer]');
          const panel = requiredElement('.panel-column');
          expect(body.contains(footer), `${label}: footer outside scrolling body`).toBe(false);
          expect(body.scrollHeight, `${label}: body overflow`).toBeGreaterThan(body.clientHeight);
          body.scrollTop = 0;
          const footerTop = footer.getBoundingClientRect().top;
          body.scrollTop = body.scrollHeight;
          expect(body.scrollTop, `${label}: body scroll`).toBeGreaterThan(0);
          expect(
            Math.abs(footer.getBoundingClientRect().top - footerTop),
            `${label}: fixed footer`,
          ).toBeLessThanOrEqual(1);
          const buttons = Array.from(footer.querySelectorAll<HTMLButtonElement>('button'));
          expect(buttons.length, `${label}: footer actions`).toBeGreaterThan(0);
          for (const button of buttons) {
            button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
            const rect = button.getBoundingClientRect();
            assertContained(rect, footer.getBoundingClientRect(), `${label}: footer action`);
            assertContained(rect, panel.getBoundingClientRect(), `${label}: panel action`);
            expect(rect.left, `${label}: action viewport left`).toBeGreaterThanOrEqual(-1);
            expect(rect.right, `${label}: action viewport right`).toBeLessThanOrEqual(
              window.innerWidth + 1,
            );
            expect(rect.top, `${label}: action viewport top`).toBeGreaterThanOrEqual(-1);
            expect(rect.bottom, `${label}: action viewport bottom`).toBeLessThanOrEqual(
              window.innerHeight + 1,
            );
            if (button.disabled) {
              expect(
                button.matches(':disabled'),
                `${label}: disabled action remains disabled`,
              ).toBe(true);
              continue;
            }
            const hit = document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2,
            );
            expect(
              hit === button || (hit !== null && button.contains(hit)),
              `${label}: action hit target, text=${button.textContent}, disabled=${button.disabled}, hit=${hit?.tagName}.${hit?.className}`,
            ).toBe(true);
          }
          body.scrollTop = 0;
          requiredElement('.map-column').scrollIntoView({ block: 'start', behavior: 'instant' });
        };

        await document.fonts.ready;
        expect(viCatalog['Map Legend']).toBe('Chú giải bản đồ');
        expect(component.mapEditor()?.hasExtremeCoordinates()).toBe(false);
        await TestBed.inject(MapConfigService).ensureLoaded();
        await drainMicrotasks();
        fixture.detectChanges();
        if (component.mapEditor()?.isTilesEnabled()) {
          component.mapEditor()?.toggleTiles();
          fixture.detectChanges();
        }

        for (const vp of matrixViewports) {
          await page.viewport(vp.w, vp.h);
          hostEl.style.cssText =
            vp.w >= 1024
              ? 'width: 100%; height: 100%; min-height: 0; display: flex; flex-direction: column;'
              : 'width: 100%; height: auto; flex: 0 0 auto; display: flex; flex-direction: column;';
          expect(window.innerWidth).toBe(vp.w);
          expect(window.innerHeight).toBe(vp.h);
          fixture.detectChanges();
          await drainMicrotasks();
          if (component.mapEditor()?.isTilesEnabled()) {
            component.mapEditor()?.toggleTiles();
            fixture.detectChanges();
          }

          const mapCol: HTMLElement | null = hostEl.querySelector('.map-column');
          expect(mapCol, `map-column exists at ${vp.w}x${vp.h}`).toBeTruthy();
          if (!mapCol) throw new Error(`Missing map column at ${vp.w}x${vp.h}`);

          // 1. Boundary Mode (panel open/closed x legend open/closed)
          component.activeTab.set('boundary');
          fixture.detectChanges();

          // 1a. Panel Open x Legend Closed
          component.isPanelOpen.set(true);
          component.isLegendOpen.set(false);
          fixture.detectChanges();
          const panelColOpen = hostEl.querySelector('.panel-column');
          expect(panelColOpen, `boundary panel-column open at ${vp.w}x${vp.h}`).toBeTruthy();
          if (panelColOpen) {
            await waitForPanelState(panelColOpen, 'boundary', true, vp.w >= 1024);
          }
          fixture.detectChanges();

          await assertMapGeometry(false, `boundary open/closed ${vp.w}x${vp.h}`);
          assertFooterReachability(`boundary open/closed ${vp.w}x${vp.h}`);
          const baseMapH = mapCol.getBoundingClientRect().height;
          const baseContainerH =
            requiredElement('.map-editor-container').getBoundingClientRect().height;
          expect(baseMapH).toBeGreaterThan(0);
          if (vp.w < 1024) {
            expect(
              Math.abs(baseMapH - 350),
              `boundary mobile panel-open closed-legend baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 1b. Panel Open x Legend Open
          component.isLegendOpen.set(true);
          fixture.detectChanges();
          await fixture.whenStable();

          const mapHWithLegend = mapCol.getBoundingClientRect().height;
          expect(
            Math.abs(mapHWithLegend - baseMapH),
            `boundary legend open does not inflate map when panel open at ${vp.w}x${vp.h}`,
          ).toBeLessThanOrEqual(2);

          await assertMapGeometry(true, `boundary open/open ${vp.w}x${vp.h}`);
          assertFooterReachability(`boundary open/open ${vp.w}x${vp.h}`);
          expect(requiredElement('.map-legend-panel').textContent).toContain('Chú giải bản đồ');
          if (vp.w >= 1024) {
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  baseContainerH,
              ),
              `boundary legend open does not inflate desktop container at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 1c. Panel Closed x Legend Open
          component.isPanelOpen.set(false);
          fixture.detectChanges();
          const panelColClosed = hostEl.querySelector('.panel-column');
          if (panelColClosed) {
            await waitForPanelState(panelColClosed, 'boundary', false, vp.w >= 1024);
          }
          fixture.detectChanges();

          if (panelColClosed) {
            if (vp.w >= 1024) {
              const panelWidth = panelColClosed.getBoundingClientRect().width;
              expect(panelWidth).toBeLessThanOrEqual(2);
            } else {
              expect(panelColClosed.getAttribute('inert')).not.toBeNull();
              expect(panelColClosed.getAttribute('aria-hidden')).toBe('true');
            }
          }

          await assertMapGeometry(true, `boundary closed/open ${vp.w}x${vp.h}`);
          const closedBoundaryMapH = mapCol.getBoundingClientRect().height;
          const closedBoundaryContainerH =
            requiredElement('.map-editor-container').getBoundingClientRect().height;
          if (vp.w < 1024) {
            expect(
              Math.abs(closedBoundaryMapH - 520),
              `boundary mobile open legend 520px baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 1d. Panel Closed x Legend Closed
          component.isLegendOpen.set(false);
          fixture.detectChanges();
          await assertMapGeometry(false, `boundary closed/closed ${vp.w}x${vp.h}`);
          const closedLegendClosedPanelMapH = mapCol.getBoundingClientRect().height;
          if (vp.w >= 1024) {
            expect(
              Math.abs(closedLegendClosedPanelMapH - closedBoundaryMapH),
              `boundary desktop closed legend keeps map height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  closedBoundaryContainerH,
              ),
              `boundary desktop closed legend keeps container height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          } else {
            expect(
              Math.abs(closedLegendClosedPanelMapH - 400),
              `boundary mobile closed legend 400px baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 2. Zone Mode (panel open/closed x legend open/closed)
          component.activeTab.set('zones');
          fixture.detectChanges();
          const selectMatrixZone = component.zoneCoordinator.selectZone(mockMatrixZone.id ?? null);
          await drainMicrotasks();
          for (const request of httpTesting.match(
            `/api/orchards/orchard-1/zones/${mockMatrixZone.id}`,
          )) {
            request.flush(mockMatrixZone);
          }
          await selectMatrixZone;
          await drainMicrotasks();
          fixture.detectChanges();
          expect(component.zoneCoordinator.selectedZone()?.id).toBe(mockMatrixZone.id);
          const rowsContext = component.rowCoordinator.setContext(
            'orchard-1',
            mockMatrixZone.id ?? null,
          );
          await drainMicrotasks();
          for (const request of httpTesting.match((r) => r.url.endsWith('/rows'))) {
            request.flush({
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
          }
          await rowsContext;
          await drainMicrotasks();
          fixture.detectChanges();

          // 2a. Zone Panel Open x Legend Closed
          component.isPanelOpen.set(true);
          component.isLegendOpen.set(false);
          fixture.detectChanges();
          const zonePanelColOpen = hostEl.querySelector('.panel-column');
          if (zonePanelColOpen) {
            await waitForPanelState(zonePanelColOpen, 'zone', true, vp.w >= 1024);
          }
          fixture.detectChanges();

          await assertMapGeometry(false, `zone open/closed ${vp.w}x${vp.h}`);
          assertFooterReachability(`zone open/closed ${vp.w}x${vp.h}`);
          const baseZoneMapH = mapCol.getBoundingClientRect().height;
          const baseZoneContainerH =
            requiredElement('.map-editor-container').getBoundingClientRect().height;
          if (vp.w < 1024) {
            expect(
              Math.abs(baseZoneMapH - 350),
              `zone mobile panel-open closed-legend baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 2b. Zone Panel Open x Legend Open
          component.isLegendOpen.set(true);
          fixture.detectChanges();
          await fixture.whenStable();

          const zoneMapHWithLegend = mapCol.getBoundingClientRect().height;
          expect(
            Math.abs(zoneMapHWithLegend - baseZoneMapH),
            `zone legend open does not inflate map when panel open at ${vp.w}x${vp.h}`,
          ).toBeLessThanOrEqual(2);
          await assertMapGeometry(true, `zone open/open ${vp.w}x${vp.h}`);
          assertFooterReachability(`zone open/open ${vp.w}x${vp.h}`);
          if (vp.w >= 1024) {
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  baseZoneContainerH,
              ),
              `zone legend open does not inflate desktop container at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 2c. Zone Panel Closed x Legend Open
          component.isPanelOpen.set(false);
          fixture.detectChanges();
          const zonePanelColClosed = hostEl.querySelector('.panel-column');
          if (zonePanelColClosed) {
            await waitForPanelState(zonePanelColClosed, 'zone', false, vp.w >= 1024);
          }
          fixture.detectChanges();

          if (zonePanelColClosed) {
            if (vp.w >= 1024) {
              const panelWidth = zonePanelColClosed.getBoundingClientRect().width;
              expect(panelWidth).toBeLessThanOrEqual(2);
            } else {
              expect(zonePanelColClosed.getAttribute('inert')).not.toBeNull();
              expect(zonePanelColClosed.getAttribute('aria-hidden')).toBe('true');
            }
          }

          await assertMapGeometry(true, `zone closed/open ${vp.w}x${vp.h}`);
          const closedZoneMapH = mapCol.getBoundingClientRect().height;
          const closedZoneContainerH =
            requiredElement('.map-editor-container').getBoundingClientRect().height;
          if (vp.w < 1024) {
            expect(
              Math.abs(closedZoneMapH - 520),
              `zone mobile open legend 520px baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 2d. Zone Panel Closed x Legend Closed
          component.isLegendOpen.set(false);
          fixture.detectChanges();
          await assertMapGeometry(false, `zone closed/closed ${vp.w}x${vp.h}`);
          const closedZoneLegendClosedMapH = mapCol.getBoundingClientRect().height;
          if (vp.w >= 1024) {
            expect(
              Math.abs(closedZoneLegendClosedMapH - closedZoneMapH),
              `zone desktop closed legend keeps map height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  closedZoneContainerH,
              ),
              `zone desktop closed legend keeps container height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          } else {
            expect(
              Math.abs(closedZoneLegendClosedMapH - 400),
              `zone mobile closed legend 400px baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          // 3. Row Mode: unified collapsible side panel is rendered inside .panel-column (no external aside)
          component.activeTab.set('rows');
          component.isPanelOpen.set(false);
          fixture.detectChanges();

          expect(hostEl.querySelector('.workspace-row-panel')).toBeNull();
          expect(hostEl.querySelector('.panel-column')).toBeTruthy();
          expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
          expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
          expect(hostEl.querySelector('.panel-column app-row-panel')).toBeTruthy();

          // Legend toggle button is present and functional
          const legendToggle = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
          expect(legendToggle, `legend toggle in row mode at ${vp.w}x${vp.h}`).toBeTruthy();

          const rowMapH = mapCol.getBoundingClientRect().height;
          const rowContainerH =
            requiredElement('.map-editor-container').getBoundingClientRect().height;
          if (vp.w < 1024) {
            expect(
              Math.abs(rowMapH - 400),
              `row mobile closed legend baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }
          await assertMapGeometry(false, `row N/A/closed initial ${vp.w}x${vp.h}`);

          component.isLegendOpen.set(true);
          fixture.detectChanges();
          await assertMapGeometry(true, `row N/A/open ${vp.w}x${vp.h}`);
          const rowMapHWithLegend = mapCol.getBoundingClientRect().height;
          if (vp.w >= 1024) {
            expect(
              Math.abs(rowMapHWithLegend - rowMapH),
              `row desktop open legend keeps map height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  rowContainerH,
              ),
              `row desktop open legend keeps container height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          } else {
            expect(
              Math.abs(rowMapHWithLegend - 520),
              `row mobile open legend 520px baseline at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }

          component.isLegendOpen.set(false);
          fixture.detectChanges();
          await assertMapGeometry(false, `row N/A/closed ${vp.w}x${vp.h}`);
          const rowMapHAfterClose = mapCol.getBoundingClientRect().height;
          expect(
            Math.abs(rowMapHAfterClose - rowMapH),
            `row closed legend restores baseline map height at ${vp.w}x${vp.h}`,
          ).toBeLessThanOrEqual(2);
          if (vp.w >= 1024) {
            expect(
              Math.abs(
                requiredElement('.map-editor-container').getBoundingClientRect().height -
                  rowContainerH,
              ),
              `row desktop closed legend restores container height at ${vp.w}x${vp.h}`,
            ).toBeLessThanOrEqual(2);
          }
        }
      } finally {
        layoutMain.remove();
        if (originalParent) {
          if (originalNextSibling) {
            originalParent.insertBefore(hostEl, originalNextSibling);
          } else {
            originalParent.appendChild(hostEl);
          }
        }
        hostEl.style.cssText = '';
        await page.viewport(1920, 897);
        fixture.detectChanges();
      }
    }, 30000);

    it('Issue #64 r4: covers sticky layout-topbar z-20 with appendTo="body" dialog mask for discard and delete-row modals', async () => {
      await page.viewport(1280, 800);
      fixture.detectChanges();
      await drainMicrotasks();
      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      const hostEl: HTMLElement = fixture.nativeElement;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const header = document.createElement('header');
      header.className = 'layout-header layout-topbar sticky top-0 z-20';
      header.style.cssText =
        'position: fixed; top: 0; left: 0; width: 100vw; height: 80px; z-index: 20;';
      const headerBtn = document.createElement('button');
      headerBtn.type = 'button';
      headerBtn.textContent = 'Topbar Control';
      headerBtn.style.cssText =
        'position: absolute; top: 16px; left: 320px; width: 140px; height: 40px;';
      header.appendChild(headerBtn);
      document.body.appendChild(header);

      if (originalParent) {
        // Ensure fixture remains mounted in body layout
        document.body.appendChild(hostEl);
      }
      fixture.detectChanges();

      try {
        const headerRect = header.getBoundingClientRect();
        const probeX = Math.round(headerRect.left + headerRect.width / 2);
        const probeY = Math.round(headerRect.top + headerRect.height / 2);

        // 1. Discard dialog
        component.isDiscardDialogOpen.set(true);
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 150));
        fixture.detectChanges();

        const discardMask = document.querySelector<HTMLElement>('.p-dialog-mask');
        expect(discardMask).toBeTruthy();
        expect(discardMask?.parentElement).toBe(document.body);
        const hitDuringDiscard = document.elementFromPoint(probeX, probeY);
        expect(hitDuringDiscard).toBeTruthy();
        expect(discardMask?.contains(hitDuringDiscard)).toBe(true);
        expect(header.contains(hitDuringDiscard)).toBe(false);
        const confirmBtn = document.querySelector<HTMLButtonElement>(
          '[data-testid="workspace-discard-confirm-btn"]',
        );
        expect(confirmBtn?.textContent?.trim()).toBe('Đồng ý');

        component.isDiscardDialogOpen.set(false);
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 150));

        // 2. Delete row dialog
        component.isDeleteRowDialogOpen.set(true);
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 150));
        fixture.detectChanges();

        const deleteMask = document.querySelector<HTMLElement>('.p-dialog-mask');
        expect(deleteMask).toBeTruthy();
        expect(deleteMask?.parentElement).toBe(document.body);
        const hitDuringDelete = document.elementFromPoint(probeX, probeY);
        expect(hitDuringDelete).toBeTruthy();
        expect(deleteMask?.contains(hitDuringDelete)).toBe(true);
        expect(header.contains(hitDuringDelete)).toBe(false);
      } finally {
        component.isDiscardDialogOpen.set(false);
        component.isDeleteRowDialogOpen.set(false);
        fixture.detectChanges();
        header.remove();
        if (originalParent) {
          if (originalNextSibling) {
            originalParent.insertBefore(hostEl, originalNextSibling);
          } else {
            originalParent.appendChild(hostEl);
          }
        }
        await page.viewport(1920, 897);
        fixture.detectChanges();
      }
    });

    it('Issue #64 r7: renders p-toast outside .workspace-container.isolate and paints toast above sibling fixed header.layout-topbar z-20', async () => {
      await page.viewport(1280, 800);
      translateService.setTranslation('vi', viCatalog, true);
      translateService.use('vi');
      fixture.detectChanges();
      await drainMicrotasks();
      const boundaryReq = httpTesting.expectOne('/api/orchards/orchard-1/boundary');
      boundaryReq.flush(mockBoundary1);
      await drainMicrotasks();
      const zonesReq = httpTesting.expectOne('/api/orchards/orchard-1/zones/all');
      zonesReq.flush({ items: [] });
      await drainMicrotasks();
      fixture.detectChanges();

      const hostEl: HTMLElement = fixture.nativeElement;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const header = document.createElement('header');
      header.className = 'layout-topbar sticky top-0 z-20';
      header.style.cssText =
        'position: fixed; top: 0; left: 0; right: 0; height: 80px; z-index: 20; background: rgba(255, 255, 255, 0.9);';
      if (originalParent) {
        originalParent.insertBefore(header, hostEl);
      } else {
        document.body.appendChild(header);
        document.body.appendChild(hostEl);
      }
      fixture.detectChanges();

      try {
        const workspaceContainer = hostEl.querySelector('.workspace-container');
        const pToastEl = hostEl.querySelector('p-toast');
        expect(workspaceContainer).toBeTruthy();
        expect(pToastEl).toBeTruthy();
        expect(hostEl.firstElementChild).toBe(workspaceContainer);
        if (workspaceContainer && pToastEl) {
          expect(workspaceContainer.contains(pToastEl)).toBe(false);
        }

        component.messageService.add({
          severity: 'success',
          summary: 'Thành công',
          detail: 'Đã lưu ranh giới thành công.',
          life: 10000,
        });
        fixture.detectChanges();

        await vi.waitFor(() => {
          fixture.detectChanges();
          const msg = hostEl.querySelector('.p-toast-message');
          expect(msg).toBeTruthy();
          expect(msg?.getBoundingClientRect().height ?? 0).toBeGreaterThan(10);
        });

        const toastMsg = hostEl.querySelector('.p-toast-message');
        expect(toastMsg).toBeTruthy();
        if (!(toastMsg instanceof HTMLElement) || !(pToastEl instanceof HTMLElement)) {
          throw new Error('Expected p-toast and .p-toast-message');
        }

        const headerRect = header.getBoundingClientRect();
        const msgRect = toastMsg.getBoundingClientRect();
        const overlapLeft = Math.max(headerRect.left, msgRect.left);
        const overlapRight = Math.min(headerRect.right, msgRect.right);
        const overlapTop = Math.max(headerRect.top, msgRect.top);
        const overlapBottom = Math.min(headerRect.bottom, msgRect.bottom);

        expect(overlapRight - overlapLeft).toBeGreaterThan(10);
        expect(overlapBottom - overlapTop).toBeGreaterThan(10);

        const cx = Math.round((overlapLeft + overlapRight) / 2);
        const cy = Math.round((overlapTop + overlapBottom) / 2);
        const hit = document.elementFromPoint(cx, cy);
        expect(hit).toBeTruthy();
        expect(pToastEl.contains(hit)).toBe(true);
        expect(header.contains(hit)).toBe(false);
      } finally {
        component.messageService.clear();
        fixture.detectChanges();
        header.remove();
        if (originalParent && hostEl.parentElement !== originalParent) {
          if (originalNextSibling) {
            originalParent.insertBefore(hostEl, originalNextSibling);
          } else {
            originalParent.appendChild(hostEl);
          }
        }
        await page.viewport(1920, 897);
        fixture.detectChanges();
      }
    });
  });
});

describe('OrchardMapWorkspaceComponent — Issue #64: Empty Mode Redirects, Summary Integration, Cross-Zone Rows & Layer Locks', () => {
  let realRouter: Router;
  let realHttpTesting: HttpTestingController;
  let realHarness: RouterTestingHarness;
  let realComponent: OrchardMapWorkspaceComponent;
  const summaryEpochSignal = signal(1);
  const summaryRoleSignal = signal<string | null>('OrchardOwner');
  const summaryStateSignal = signal('authenticated');
  const summaryAuthMock = {
    sessionEpoch: summaryEpochSignal.asReadonly(),
    currentRole: summaryRoleSignal.asReadonly(),
    sessionState: summaryStateSignal.asReadonly(),
    currentUser: signal({ id: 'owner-1', role: 'OrchardOwner' }).asReadonly(),
    isOwner: vi.fn(() => true),
  };

  class SummaryMockResizeObserver {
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

  async function drainMicrotasks(count = 5): Promise<void> {
    for (let i = 0; i < count; i++) {
      await Promise.resolve();
    }
  }

  const summaryOrchardId = '11111111-1111-1111-1111-111111111111';
  const summaryBoundaryDto: BoundaryDto = {
    orchardId: summaryOrchardId,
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
    rowVersion: 'VER-B1=',
  };

  const summaryZone1: ZoneDto = {
    id: 'zone-1',
    orchardId: summaryOrchardId,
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
    rowVersion: 'VER-Z1=',
  };

  const summaryZone2: ZoneDto = {
    id: 'zone-2',
    orchardId: summaryOrchardId,
    zoneName: 'Zone Two',
    zonePolygon: {
      type: 'Polygon',
      coordinates: [
        [
          [106.05, 10.0],
          [106.09, 10.0],
          [106.09, 10.05],
          [106.05, 10.05],
          [106.05, 10.0],
        ],
      ],
    },
    rowVersion: 'VER-Z2=',
  };

  const summaryRowZ2Detail: PlantingRowDto = {
    id: 'row-z2',
    zoneId: 'zone-2',
    rowName: 'Zone Two Row 1',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: [
        [106.06, 10.01],
        [106.08, 10.03],
      ],
    },
    rowVersion: 'VER-ROW-Z2=',
  };

  async function flushInitialSummaryAndBootstrap(options: {
    url: string;
    boundary: BoundaryDto;
    zones: ZoneDto[];
    summaryRows: {
      id: string;
      zoneId: string;
      rowName: string;
      coordinates: [number, number][];
    }[];
    summaryPositions?: MapPositionDto[];
    selectedZoneRows?: PlantingRowDto[];
    deferPositions?: boolean;
    referenceOrchardId?: string;
  }): Promise<void> {
    realComponent = await realHarness.navigateByUrl(options.url, OrchardMapWorkspaceComponent);
    await drainMicrotasks(6);

    // Resolve the server-paged orchard selection before the boundary bootstrap.
    const ownedList = realHttpTesting.expectOne((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    );
    expect(ownedList.request.params.get('PageNumber')).toBe('1');
    expect(ownedList.request.params.get('PageSize')).toBe('20');
    ownedList.flush({ items: [{ id: summaryOrchardId }], metadata: { totalCount: 1 } });
    await drainMicrotasks(6);

    // Context ensureInitialized requests the selected orchard boundary.
    const ctxReq = realHttpTesting.match(
      (r) =>
        r.url.includes('/api/orchardmap') &&
        r.params.getAll('Layers')?.length === 1 &&
        r.params.getAll('Layers')?.[0] === 'Boundary',
    );
    expect(ctxReq).toHaveLength(1);
    if (ctxReq.length > 0) {
      expect(ctxReq[0].request.params.get('OrchardId')).toBe(summaryOrchardId);
      ctxReq[0].flush({
        orchardId: summaryOrchardId,
        hasBoundary: Boolean(options.boundary.boundary),
        boundary: options.boundary.boundary,
        zones: [],
        rows: [],
      });
    }
    await drainMicrotasks(6);
    realHarness.detectChanges();
    await drainMicrotasks(6);

    const referenceList = realHttpTesting.expectOne((request) =>
      request.url.endsWith('/api/member-orchards/mine'),
    );
    expect(referenceList.request.params.get('PageSize')).toBe('100');
    referenceList.flush({
      items: [
        { id: summaryOrchardId, hasBoundary: true },
        ...(options.referenceOrchardId
          ? [{ id: options.referenceOrchardId, hasBoundary: true }]
          : []),
      ],
      metadata: { pageNumber: 1, hasNextPage: false },
    });
    await drainMicrotasks(6);
    if (options.referenceOrchardId) {
      const outline = realHttpTesting.expectOne(
        (request) => request.params.get('OrchardId') === options.referenceOrchardId,
      );
      expect(outline.request.params.getAll('Layers')).toEqual(['Boundary']);
      outline.flush({
        orchardId: options.referenceOrchardId,
        orchardName: 'Reference orchard',
        hasBoundary: true,
        boundary: summaryBoundaryDto.boundary,
      });
      await drainMicrotasks(6);
    }
    realHarness.detectChanges();

    // Phase 1 Summary request in bootstrap asks for Boundary, Zones, Rows
    const summaryReqs = realHttpTesting.match(
      (r) => r.url.includes('/api/orchardmap') && (r.params.getAll('Layers')?.length ?? 0) > 1,
    );
    for (const sReq of summaryReqs) {
      const layers = sReq.request.params.getAll('Layers') ?? [];
      expect(layers).toEqual(['Boundary', 'Zones', 'Rows']);
      expect(sReq.request.params.get('OrchardId')).toBe(summaryOrchardId);
      sReq.flush({
        orchardId: summaryOrchardId,
        orchardName: 'Summary Orchard',
        status: 'Active',
        hasBoundary: Boolean(options.boundary.boundary),
        boundary: options.boundary.boundary,
        zones: options.zones.map((z) => ({
          id: z.id ?? '',
          zoneName: z.zoneName ?? '',
          polygon: z.zonePolygon,
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
        })),
        rows: options.summaryRows.map((row) => ({
          id: row.id,
          zoneId: row.zoneId,
          rowName: row.rowName,
          line: { type: 'LineString', coordinates: row.coordinates },
          careAttentionCount: 0,
          unresolvedFindingCount: 0,
        })),
        positions: [],
        truncatedLayers: [],
      });
    }

    const bReq = realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/boundary`);
    bReq.flush(options.boundary);
    await drainMicrotasks(6);

    const zReq = realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/all`);
    zReq.flush({ items: options.zones });
    await drainMicrotasks(6);

    if (options.zones.length > 0 && realComponent.zoneCoordinator.selectedZoneId()) {
      const activeZId = realComponent.zoneCoordinator.selectedZoneId();
      const rMatches = realHttpTesting.match(
        `/api/orchards/${summaryOrchardId}/zones/${activeZId}/rows?pageNumber=1&pageSize=20`,
      );
      for (const rReq of rMatches) {
        rReq.flush({
          items: options.selectedZoneRows ?? [],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: (options.selectedZoneRows ?? []).length,
            totalPages: (options.selectedZoneRows ?? []).length > 0 ? 1 : 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
      }
    }
    await drainMicrotasks(6);
    realHarness.detectChanges();

    if (
      !options.deferPositions &&
      Boolean(options.boundary.boundary) &&
      options.summaryRows.length > 0
    ) {
      await flushPendingPositionsSummary(options.summaryPositions ?? []);
    }
  }

  /**
   * Flushes any in-flight Phase 2 `GET /api/orchardmap?Layers=Positions` summary request.
   *
   * @param {MapPositionDto[]} [positions=[]] - Summary position snapshots to return.
   * @returns {Promise<void>} Resolves after microtasks and change detection settle.
   */
  async function flushPendingPositionsSummary(positions: MapPositionDto[] = []): Promise<void> {
    const posReqs = realHttpTesting.match(
      (r) =>
        r.url.includes('/api/orchardmap') &&
        r.params.getAll('Layers')?.length === 1 &&
        r.params.getAll('Layers')?.[0] === 'Positions',
    );
    for (const pReq of posReqs) {
      expect(pReq.request.params.get('OrchardId')).toBe(summaryOrchardId);
      pReq.flush({
        orchardId: summaryOrchardId,
        orchardName: 'Summary Orchard',
        status: 'Active',
        hasBoundary: true,
        boundary: summaryBoundaryDto.boundary,
        zones: [],
        rows: [],
        positions,
        truncatedLayers: [],
      });
    }
    await drainMicrotasks(6);
    realHarness.detectChanges();
  }

  beforeEach(async () => {
    summaryEpochSignal.set(1);
    summaryRoleSignal.set('OrchardOwner');
    summaryStateSignal.set('authenticated');

    TestBed.resetTestingModule();
    vi.stubGlobal('ResizeObserver', SummaryMockResizeObserver);
    await TestBed.configureTestingModule({
      imports: [OrchardMapWorkspaceComponent],
      providers: [
        provideTranslateService(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            {
              path: 'orchard-management/orchard-map',
              component: OrchardMapWorkspaceComponent,
              canActivate: [workspaceQueryTransitionGuard],
              canDeactivate: [workspaceCanDeactivateGuard],
              runGuardsAndResolvers: 'always',
            },
          ],
          withRouterConfig({ canceledNavigationResolution: 'computed' }),
        ),
        WorkspaceTransitionGate,
        OrchardContextService,
        { provide: ORCHARD_MAP_CONTEXT, useExisting: OrchardContextService },
        { provide: AuthService, useValue: summaryAuthMock },
      ],
    }).compileComponents();

    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation(
      'vi',
      {
        Boundary: 'Ranh giới',
        Zones: 'Phân vùng',
        'Planting Rows': 'Luống cây',
        'Orchard has no boundary yet, please create a boundary first':
          'Vườn chưa có ranh giới, hãy tạo ranh giới trước',
        'Orchard has no zones yet, please create a zone first':
          'Vườn chưa có phân vùng, hãy tạo phân vùng trước',
        'Orchard has no planting rows yet, please create a planting row first':
          'Vườn chưa có luống cây, hãy tạo luống cây trước',
        'Orchard has no plant positions yet, please configure plant positions first':
          'Vườn chưa có vị trí cây, hãy cấu hình vị trí cây trước',
        'Planting Row Details': 'Chi tiết luống cây',
      },
      true,
    );
    i18n.use('vi');

    realHttpTesting = TestBed.inject(HttpTestingController);
    realRouter = TestBed.inject(Router);
    realHarness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    try {
      realHttpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.unstubAllGlobals();
      document.body
        .querySelectorAll(
          '.p-drawer-mask, .p-overlay-mask, [data-testid="spatial-explorer-drawer"]',
        )
        .forEach((el) => el.remove());
      document.body.classList.remove('p-overflow-hidden');
    }
  });

  it('wires boundary-only reference B through the real workspace without loading its hierarchy', async () => {
    const referenceId = '22222222-2222-2222-2222-222222222222';
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [],
      summaryRows: [],
      referenceOrchardId: referenceId,
    });
    const editor = realHarness.routeDebugElement?.query(
      By.directive(MapEditorComponent),
    ).componentInstance;
    expect(editor).toBeInstanceOf(MapEditorComponent);
    if (!(editor instanceof MapEditorComponent)) throw new Error('Missing map editor.');
    expect(editor.referenceBoundaries().map((outline) => outline.orchardId)).toEqual([referenceId]);
    expect(editor.referenceBoundariesLoading()).toBe(false);
    expect(editor.referenceBoundariesFailed()).toBe(false);
    realHttpTesting.expectNone(
      (request) =>
        request.url.includes(`/api/orchards/${referenceId}/`) ||
        (request.params.get('OrchardId') === referenceId &&
          request.params.getAll('Layers')?.includes('Zones') === true),
    );
  });

  it('keeps the real boundary draft on rejected selection and loads B only after discard acceptance', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [],
      summaryRows: [],
    });
    const context = TestBed.inject(OrchardContextService);
    const nextId = '22222222-2222-2222-2222-222222222222';
    const gate = vi.fn(() => realComponent.canTransition());
    const unregister = context.registerSwitchGuard(gate);
    try {
      const release = context.beginWrite();
      expect(await context.selectOrchard(nextId)).toBe(false);
      expect(gate).not.toHaveBeenCalled();
      release();
      realComponent.boundaryCoordinator.startEditing();
      const draft: PolygonCoordinates = [
        [
          [106.0, 10.0],
          [106.08, 10.0],
          [106.08, 10.08],
          [106.0, 10.08],
          [106.0, 10.0],
        ],
      ];
      realComponent.onMapCoordinatesChange(draft);
      expect(realComponent.hasUnsavedChanges()).toBe(true);
      const rejected = context.selectOrchard(nextId);
      expect(realComponent.isDiscardDialogOpen()).toBe(true);
      expect(context.orchardId()).toBe(summaryOrchardId);
      realHttpTesting.expectNone((request) => request.params.get('OrchardId') === nextId);
      realComponent.onCancelDiscard();
      expect(await rejected).toBe(false);
      expect(realComponent.hasUnsavedChanges()).toBe(true);
      expect(context.orchardId()).toBe(summaryOrchardId);

      const accepted = context.selectOrchard(nextId);
      expect(realComponent.isDiscardDialogOpen()).toBe(true);
      await realComponent.onConfirmDiscard();
      await drainMicrotasks(6);
      const mapB = realHttpTesting.expectOne(
        (request) =>
          request.url.endsWith('/api/orchardmap') && request.params.get('OrchardId') === nextId,
      );
      expect(mapB.request.params.getAll('Layers')).toEqual(['Boundary']);
      mapB.flush({
        orchardId: nextId,
        orchardName: 'Bac Ninh',
        status: 'Active',
        hasBoundary: false,
        boundary: null,
        zones: [],
        rows: [],
        positions: [],
        truncatedLayers: [],
      });
      expect(await accepted).toBe(true);
      expect(context.orchardId()).toBe(nextId);
      expect(realComponent.hasUnsavedChanges()).toBe(false);
    } finally {
      unregister();
    }
  });

  it('redirects direct ?mode=zones with 0 zones to /orchard-management/orchard-map?mode=boundary using replaceUrl: true', async () => {
    const navSpy = vi.spyOn(realRouter, 'navigate');
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=zones',
      boundary: summaryBoundaryDto,
      zones: [],
      summaryRows: [],
    });

    await vi.waitFor(() => {
      expect(realComponent.activeTab()).toBe('boundary');
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'boundary' },
      replaceUrl: true,
    });
  });

  it('redirects direct ?mode=rows with 0 orchard rows to /orchard-management/orchard-map?mode=boundary using replaceUrl: true', async () => {
    const navSpy = vi.spyOn(realRouter, 'navigate');
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=rows',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [],
      selectedZoneRows: [],
    });

    await vi.waitFor(() => {
      expect(realComponent.activeTab()).toBe('boundary');
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'boundary' },
      replaceUrl: true,
    });
  });

  it('preserves intentional CREATE transitions (onCreateZoneFromBoundary & onCreateRowFromZone) when zones/rows are empty', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [],
      summaryRows: [],
    });

    realComponent.onCreateZoneFromBoundary();
    await vi.waitFor(() => {
      realHarness.detectChanges();
      expect(realComponent.activeTab()).toBe('zones');
      expect(realComponent.zoneCoordinator.mode()).toBe('CREATE');
    });
    expect(realComponent.zoneCoordinator.isEditing()).toBe(true);
    expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=zones');

    // Cancel back, seed one zone with 0 rows, and test onCreateRowFromZone intentional CREATE + view-rows disable
    realComponent.onCancelZone();
    const reloadZ = realComponent.zoneCoordinator.reloadAllZones();
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/all`)
      .flush({ items: [summaryZone1] });
    await reloadZ;
    await drainMicrotasks(4);

    const selZone = realComponent.zoneCoordinator.selectZone('zone-1');
    await drainMicrotasks(4);
    realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`).flush(summaryZone1);
    await selZone;
    await drainMicrotasks(4);

    realComponent.applyCommittedMode('zones');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'zones' },
    });
    await drainMicrotasks(4);
    realHarness.detectChanges();

    const ctxOk = realComponent.rowCoordinator.setContext(summaryOrchardId, 'zone-1');
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`)
      .flush({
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
    await ctxOk;
    realHarness.detectChanges();

    expect(realComponent.hasNoRows()).toBe(true);
    const viewRowsBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="zone-view-rows-btn"]',
    );
    expect(viewRowsBtn).toBeNull();

    realComponent.onCreateRowFromZone();
    await vi.waitFor(() => {
      realHarness.detectChanges();
      expect(realComponent.activeTab()).toBe('rows');
      expect(realComponent.rowCoordinator.mode()).toBe('CREATE');
    });
    expect(realComponent.rowCoordinator.isEditing()).toBe(true);
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=rows');
  });

  it('renders orchard-wide MapRowDto rows across zones, resolves cross-zone selection via GET detail, and opens unified .panel-column', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=rows',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1, summaryZone2],
      summaryRows: [
        {
          id: 'row-z2',
          zoneId: 'zone-2',
          rowName: 'Zone Two Row 1',
          coordinates: [
            [106.06, 10.01],
            [106.08, 10.03],
          ],
        },
      ],
      selectedZoneRows: [],
    });

    // Even though zone-1 has 0 rows, orchard has row-z2 -> stays in rows mode cleanly
    expect(realComponent.activeTab()).toBe('rows');
    expect(realComponent.totalOrchardRowsCount()).toBe(1);
    expect(realComponent.rowItemModels().map((r) => r.id)).toEqual(['row-z2']);

    // In empty row selection state inside unified .panel-column, Zone <p-select> is rendered
    realComponent.isPanelOpen.set(true);
    realHarness.detectChanges();
    expect(
      realHarness.fixture.nativeElement.querySelector('app-map-editor .panel-column app-row-panel'),
    ).toBeTruthy();
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="row-panel-zone-select"]'),
    ).toBeTruthy();

    // Click Zone-2 row on the map -> resolves zone-2 and loads authoritative row detail
    realComponent.isPanelOpen.set(false);
    realHarness.detectChanges();
    realComponent.onMapRowSelect('row-z2');
    await drainMicrotasks(6);

    realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-2`).flush(summaryZone2);
    await drainMicrotasks(6);

    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-2/rows?pageNumber=1&pageSize=20`)
      .flush({
        items: [summaryRowZ2Detail],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await drainMicrotasks(6);

    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-2/rows/row-z2`)
      .flush(summaryRowZ2Detail);
    await drainMicrotasks(6);
    realHarness.detectChanges();

    expect(realComponent.rowCoordinator.selectedZoneId()).toBe('zone-2');
    expect(realComponent.rowCoordinator.selectedRowId()).toBe('row-z2');
    expect(realComponent.rowCoordinator.rowVersion()).toBe('VER-ROW-Z2=');
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(
      realHarness.fixture.nativeElement.querySelector('app-map-editor .panel-column app-row-panel'),
    ).toBeTruthy();
  });

  it('separates empty-layer disable (OFF + VI tooltips) from active edit-lock (ON) across Toggle All', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [],
      summaryRows: [],
    });

    expect(realComponent.isBoundaryToggleDisabled()).toBe(false);
    expect(realComponent.isZoneToggleDisabled()).toBe(true);
    expect(realComponent.isRowToggleDisabled()).toBe(true);
    expect(realComponent.isPositionToggleDisabled()).toBe(true);
    expect(realComponent.selectedLayers()).toEqual(['boundary']);
    expect(realComponent.effectiveShowZones()).toBe(false);
    expect(realComponent.effectiveShowRows()).toBe(false);
    expect(realComponent.effectiveShowPositions()).toBe(false);
    expect(realComponent.zoneDisabledTooltip()).toBe(
      'Vườn chưa có phân vùng, hãy tạo phân vùng trước',
    );
    expect(realComponent.rowDisabledTooltip()).toBe(
      'Vườn chưa có luống cây, hãy tạo luống cây trước',
    );
    expect(realComponent.positionDisabledTooltip()).toBe(
      'Vườn chưa có vị trí cây, hãy cấu hình vị trí cây trước',
    );

    // Hide boundary then enter edit-lock; Toggle All must NOT enable empty zones/rows or uncheck edit-locked boundary
    realComponent.onSelectedLayersChange([]);
    realComponent.onStartEditBoundary();
    realHarness.detectChanges();
    expect(realComponent.isBoundaryToggleDisabled()).toBe(true);
    expect(realComponent.effectiveShowBoundary()).toBe(true);
    expect(realComponent.boundaryDisabledTooltip()).toBe('');

    realComponent.onSelectedLayersChange(['boundary', 'zones', 'rows']);
    realHarness.detectChanges();
    expect(realComponent.effectiveShowBoundary()).toBe(true);
    expect(realComponent.effectiveShowZones()).toBe(false);
    expect(realComponent.effectiveShowRows()).toBe(false);
    expect(realComponent.selectedLayers()).toEqual([]);
  });

  it('redirects direct ?mode=zones with no boundary and opens side panel while allowing manual close', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=zones',
      boundary: { orchardId: summaryOrchardId, boundary: null, rowVersion: 'VER-B0=' },
      zones: [],
      summaryRows: [],
    });

    await vi.waitFor(() => {
      expect(realComponent.activeTab()).toBe('boundary');
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });
    expect(realComponent.isPanelOpen()).toBe(true);

    // User can still manually collapse the side panel afterward without an effect forcing it open
    realComponent.mapEditor()?.closePanel();
    realHarness.detectChanges();
    await drainMicrotasks(4);
    expect(realComponent.isPanelOpen()).toBe(false);
  });

  it('redirects direct ?mode=rows with no boundary to /orchard-management/orchard-map?mode=boundary and opens side panel while allowing manual close', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=rows',
      boundary: { orchardId: summaryOrchardId, boundary: null, rowVersion: 'VER-B0=' },
      zones: [],
      summaryRows: [],
    });

    await vi.waitFor(() => {
      expect(realComponent.activeTab()).toBe('boundary');
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realHarness.fixture.nativeElement.querySelector('.p-toast-message')).toBeNull();

    realComponent.mapEditor()?.closePanel();
    realHarness.detectChanges();
    await drainMicrotasks(4);
    expect(realComponent.isPanelOpen()).toBe(false);
  });

  it('redirects direct ?mode=positions with no boundary or zones to /orchard-management/orchard-map?mode=boundary and shows an informative info toast', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=positions',
      boundary: { orchardId: summaryOrchardId, boundary: null, rowVersion: 'VER-B0=' },
      zones: [],
      summaryRows: [],
    });

    await vi.waitFor(() => {
      expect(realComponent.activeTab()).toBe('boundary');
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=boundary');
    });
    expect(realComponent.isPanelOpen()).toBe(true);

    realHarness.detectChanges();
    const toastMsg = realHarness.fixture.nativeElement.querySelector('.p-toast-message');
    expect(toastMsg).toBeTruthy();
    expect(toastMsg?.textContent).toContain('Boundary required');
    expect(toastMsg?.textContent).toContain(
      'Configure the orchard boundary and zones first before managing plant positions.',
    );
    realComponent.messageService.clear();
  });

  it('resolves all three disabled layer tooltips in Vietnamese from real public/i18n/vi.json catalog', async () => {
    const res = await fetch('/i18n/vi.json');
    expect(res.ok).toBe(true);
    const catalogData: unknown = await res.json();
    if (typeof catalogData !== 'object' || catalogData === null || Array.isArray(catalogData)) {
      throw new Error('Expected /i18n/vi.json object catalog');
    }
    const typedCatalog: Record<string, string> = {};
    for (const [k, v] of Object.entries(catalogData)) {
      if (typeof v === 'string') {
        typedCatalog[k] = v;
      }
    }
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('vi', typedCatalog, false);
    i18n.use('vi');

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: { orchardId: summaryOrchardId, boundary: null, rowVersion: 'VER-B0=' },
      zones: [],
      summaryRows: [],
    });

    expect(realComponent.isBoundaryToggleDisabled()).toBe(true);
    expect(realComponent.isZoneToggleDisabled()).toBe(true);
    expect(realComponent.isRowToggleDisabled()).toBe(true);
    expect(realComponent.boundaryDisabledTooltip()).toBe(
      'Vườn chưa có ranh giới, hãy tạo ranh giới trước',
    );
    expect(realComponent.zoneDisabledTooltip()).toBe(
      'Vườn chưa có phân vùng, hãy tạo phân vùng trước',
    );
    expect(realComponent.rowDisabledTooltip()).toBe(
      'Vườn chưa có luống cây, hãy tạo luống cây trước',
    );
  });

  it('Issue #64 r6: preserves server self-intersecting boundary on GET (FE-SP-006), auto-untangles draw-exterior star & draw-hole bowtie, and locks boundaryCoordinator.canSave on self-intersecting vertex edit', async () => {
    const res = await fetch('/i18n/vi.json');
    expect(res.ok).toBe(true);
    const catalogData: unknown = await res.json();
    if (typeof catalogData !== 'object' || catalogData === null || Array.isArray(catalogData)) {
      throw new Error('Expected /i18n/vi.json object catalog');
    }
    const typedCatalog: Record<string, string> = {};
    for (const [k, v] of Object.entries(catalogData)) {
      if (typeof v === 'string') {
        typedCatalog[k] = v;
      }
    }
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('vi', typedCatalog, false);
    i18n.use('vi');

    const starServerRing: LinearRing = [
      [106.05, 10.09],
      [106.08, 10.01],
      [106.01, 10.06],
      [106.09, 10.06],
      [106.02, 10.01],
      [106.05, 10.09],
    ];
    const serverStarBoundary: BoundaryDto = {
      orchardId: summaryOrchardId,
      boundary: {
        type: 'Polygon',
        coordinates: [starServerRing],
      },
      rowVersion: 'VER-STAR-B=',
    };

    // 1. Server GET fixture with self-intersecting ring MUST NOT be silently mutated (FE-SP-006)
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: serverStarBoundary,
      zones: [],
      summaryRows: [],
    });

    expect(
      areCoordinatesEqual(realComponent.boundaryCoordinator.canonicalCoordinates(), [
        starServerRing,
      ]),
    ).toBe(true);
    expect(
      areCoordinatesEqual(realComponent.boundaryCoordinator.displayCoordinates(), [starServerRing]),
    ).toBe(true);
    expect(realComponent.boundaryCoordinator.isValid()).toBe(false);
    expect(realComponent.boundaryCoordinator.canSave()).toBe(false);
    expect(realComponent.boundaryValidation().errors).toContain(
      'Exterior ring must not self-intersect.',
    );

    // 2. Interactive draw-exterior 5-pointed star & draw-hole bowtie untangle to saveable boundary
    realComponent.onStartEditBoundary();
    realHarness.detectChanges();
    const mapEditor = realComponent.mapEditor();
    expect(mapEditor).toBeTruthy();
    if (!mapEditor) {
      throw new Error('Expected MapEditorComponent');
    }

    mapEditor.setMode('draw-exterior');
    realHarness.detectChanges();
    const olMap = Reflect.get(mapEditor, 'mapInstance');
    if (!(olMap instanceof OlMap)) {
      throw new Error('Expected OpenLayers Map instance');
    }
    const drawExterior = olMap
      .getInteractions()
      .getArray()
      .find((item): item is Draw => item instanceof Draw);
    if (!drawExterior) {
      throw new Error('Expected draw-exterior Draw interaction');
    }
    drawExterior.dispatchEvent(
      new DrawEvent(
        'drawend',
        new Feature({ geometry: new Polygon([starServerRing.map((p) => fromLonLat(p))]) }),
      ),
    );
    realHarness.detectChanges();

    expect(
      hasLinearRingSelfIntersection(realComponent.boundaryCoordinator.draftCoordinates()[0]),
    ).toBe(false);
    expect(realComponent.boundaryCoordinator.isValid()).toBe(true);
    expect(realComponent.boundaryCoordinator.canSave()).toBe(true);

    // Draw bowtie hole inside the untangled exterior
    const bowtieHole: LinearRing = [
      [106.04, 10.04],
      [106.06, 10.06],
      [106.06, 10.04],
      [106.04, 10.06],
      [106.04, 10.04],
    ];
    mapEditor.setMode('draw-hole');
    realHarness.detectChanges();
    const drawHole = olMap
      .getInteractions()
      .getArray()
      .find((item): item is Draw => item instanceof Draw);
    if (!drawHole) {
      throw new Error('Expected draw-hole Draw interaction');
    }
    drawHole.dispatchEvent(
      new DrawEvent(
        'drawend',
        new Feature({ geometry: new Polygon([bowtieHole.map((p) => fromLonLat(p))]) }),
      ),
    );
    realHarness.detectChanges();

    expect(realComponent.boundaryCoordinator.draftCoordinates()).toHaveLength(2);
    expect(
      hasLinearRingSelfIntersection(realComponent.boundaryCoordinator.draftCoordinates()[1]),
    ).toBe(false);
    expect(realComponent.boundaryCoordinator.canSave()).toBe(true);

    // 3. Polygon coordinate update creating a self-intersection locks boundaryCoordinator.canSave() === false & displays VI message
    realComponent.onMapCoordinatesChange([
      [
        [106.0, 10.0],
        [106.1, 10.0],
        [106.1, 10.1],
        [106.0, 10.1],
        [106.0, 10.0],
      ],
    ]);
    realHarness.detectChanges();
    expect(realComponent.boundaryCoordinator.canSave()).toBe(true);

    realComponent.onMapCoordinatesChange([
      [
        [106.05, 10.15],
        [106.1, 10.0],
        [106.1, 10.1],
        [106.0, 10.1],
        [106.05, 10.15],
      ],
    ]);
    realHarness.detectChanges();

    expect(realComponent.boundaryCoordinator.isValid()).toBe(false);
    expect(realComponent.boundaryCoordinator.canSave()).toBe(false);
    expect(realComponent.boundaryValidation().errors).toContain(
      'Exterior ring must not self-intersect.',
    );
    const panelEl: HTMLElement = realHarness.fixture.nativeElement;
    expect(panelEl.textContent).toContain(
      'Đường biên ranh giới không được có các cạnh tự cắt nhau.',
    );
  });

  it('Issue #64 r6: preserves server self-intersecting zone on GET (FE-SP-006), untangles draw-exterior star on Zone, and locks zoneCoordinator.canSave on self-intersecting hole edit', async () => {
    const res = await fetch('/i18n/vi.json');
    expect(res.ok).toBe(true);
    const catalogData: unknown = await res.json();
    if (typeof catalogData !== 'object' || catalogData === null || Array.isArray(catalogData)) {
      throw new Error('Expected /i18n/vi.json object catalog');
    }
    const typedCatalog: Record<string, string> = {};
    for (const [k, v] of Object.entries(catalogData)) {
      if (typeof v === 'string') {
        typedCatalog[k] = v;
      }
    }
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('vi', typedCatalog, false);
    i18n.use('vi');

    const bowtieZoneRing: LinearRing = [
      [106.01, 10.01],
      [106.04, 10.04],
      [106.04, 10.01],
      [106.01, 10.04],
      [106.01, 10.01],
    ];
    const badServerZone: ZoneDto = {
      id: 'zone-bad',
      orchardId: summaryOrchardId,
      zoneName: 'Zone Bowtie',
      zonePolygon: {
        type: 'Polygon',
        coordinates: [bowtieZoneRing],
      },
      rowVersion: 'VER-ZBAD=',
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=zones',
      boundary: summaryBoundaryDto,
      zones: [badServerZone],
      summaryRows: [],
    });

    const selectBadZone = realComponent.zoneCoordinator.selectZone('zone-bad');
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-bad`)
      .flush(badServerZone);
    await selectBadZone;
    await drainMicrotasks(4);
    realHarness.detectChanges();

    // Server fixture loaded via GET is preserved bit-exact without silent untangling (FE-SP-006)
    expect(
      areCoordinatesEqual(realComponent.zoneCoordinator.canonicalCoordinates(), [bowtieZoneRing]),
    ).toBe(true);
    expect(realComponent.zoneCoordinator.isGeometryValid()).toBe(false);
    expect(realComponent.zoneCoordinator.isValid()).toBe(false);
    expect(realComponent.zoneCoordinator.canSave()).toBe(false);

    // Start creating a new zone, enter name, draw 5-pointed star -> untangles cleanly & canSave === true
    realComponent.onStartCreateZone();
    realComponent.onZoneNameChange('Phân vùng sao');
    realHarness.detectChanges();

    const mapEditor = realComponent.mapEditor();
    if (!mapEditor) {
      throw new Error('Expected MapEditorComponent');
    }
    mapEditor.setMode('draw-exterior');
    realHarness.detectChanges();

    const olMap = Reflect.get(mapEditor, 'mapInstance');
    if (!(olMap instanceof OlMap)) {
      throw new Error('Expected OpenLayers Map instance');
    }
    const drawZone = olMap
      .getInteractions()
      .getArray()
      .find((item): item is Draw => item instanceof Draw);
    if (!drawZone) {
      throw new Error('Expected draw-exterior Draw interaction for zone');
    }

    const zoneStarRing: LinearRing = [
      [106.05, 10.08],
      [106.075, 10.02],
      [106.02, 10.055],
      [106.08, 10.055],
      [106.025, 10.02],
      [106.05, 10.08],
    ];
    drawZone.dispatchEvent(
      new DrawEvent(
        'drawend',
        new Feature({ geometry: new Polygon([zoneStarRing.map((p) => fromLonLat(p))]) }),
      ),
    );
    realHarness.detectChanges();

    expect(hasLinearRingSelfIntersection(realComponent.zoneCoordinator.draftCoordinates()[0])).toBe(
      false,
    );
    expect(realComponent.zoneCoordinator.isGeometryValid()).toBe(true);
    expect(realComponent.zoneCoordinator.canSave()).toBe(true);

    // Introducing a self-intersecting Hole #1 locks zoneCoordinator.canSave() === false with Vietnamese error
    const validExterior = realComponent.zoneCoordinator.draftCoordinates()[0];
    realComponent.onMapCoordinatesChange([
      validExterior,
      [
        [106.04, 10.04],
        [106.055, 10.055],
        [106.055, 10.04],
        [106.04, 10.055],
        [106.04, 10.04],
      ],
    ]);
    realHarness.detectChanges();

    expect(realComponent.zoneCoordinator.isGeometryValid()).toBe(false);
    expect(realComponent.zoneCoordinator.isValid()).toBe(false);
    expect(realComponent.zoneCoordinator.canSave()).toBe(false);
    expect(realComponent.zoneValidation().errors).toContain(
      'Hole #1: Hole ring must not self-intersect.',
    );
    const panelEl: HTMLElement = realHarness.fixture.nativeElement;
    expect(panelEl.textContent).toContain('Vùng loại trừ #1 không được có các cạnh tự cắt nhau.');
  });

  it('Issue #64 r7: renders single plus icon without duplicate "+" text on boundary-add-zone-btn and zone-add-row-btn using real public/i18n/vi.json', async () => {
    const res = await fetch('/i18n/vi.json');
    expect(res.ok).toBe(true);
    const catalogData: unknown = await res.json();
    if (typeof catalogData !== 'object' || catalogData === null || Array.isArray(catalogData)) {
      throw new Error('Expected /i18n/vi.json object catalog');
    }
    const typedCatalog: Record<string, string> = {};
    for (const [k, v] of Object.entries(catalogData)) {
      if (typeof v === 'string') {
        typedCatalog[k] = v;
      }
    }
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('vi', typedCatalog, false);
    i18n.use('vi');

    const zone1Row: PlantingRowDto = {
      id: 'row-z1-1',
      zoneId: 'zone-1',
      rowName: 'Zone One Row 1',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.01, 10.01],
          [106.02, 10.02],
        ],
      },
      rowVersion: 'VER-ROW-Z1=',
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: 'row-z1-1',
          zoneId: 'zone-1',
          rowName: 'Zone One Row 1',
          coordinates: [
            [106.01, 10.01],
            [106.02, 10.02],
          ],
        },
      ],
      selectedZoneRows: [zone1Row],
    });

    realComponent.isPanelOpen.set(true);
    realHarness.detectChanges();

    const addZoneBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="boundary-add-zone-btn"]',
    );
    expect(addZoneBtn).toBeTruthy();
    expect(addZoneBtn?.querySelector('.pi-plus')).toBeTruthy();
    expect(addZoneBtn?.textContent?.trim()).toBe('Thêm phân vùng');
    expect(addZoneBtn?.textContent).not.toContain('+');

    // Switch to zones tab and select zone-1 with 1 row
    const selectZ1 = realComponent.zoneCoordinator.selectZone('zone-1');
    await drainMicrotasks(4);
    realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`).flush(summaryZone1);
    await selectZ1;
    await drainMicrotasks(4);

    const setRowCtx = realComponent.rowCoordinator.setContext(summaryOrchardId, 'zone-1');
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`)
      .flush({
        items: [zone1Row],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await setRowCtx;

    realComponent.applyCommittedMode('zones');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'zones' },
    });
    await drainMicrotasks(4);
    realHarness.detectChanges();

    const addRowBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="zone-add-row-btn"]',
    );
    expect(addRowBtn).toBeTruthy();
    expect(addRowBtn?.querySelector('.pi-plus')).toBeTruthy();
    expect(addRowBtn?.textContent?.trim()).toBe('Thêm luống cây');
    expect(addRowBtn?.textContent).not.toContain('+');
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="zone-view-rows-btn"]'),
    ).toBeNull();
  });

  const a12Zone1Row: PlantingRowDto = {
    id: 'row-z1-1',
    zoneId: 'zone-1',
    rowName: 'Zone One Row 1',
    rowLineGeometry: {
      type: 'LineString',
      coordinates: [
        [106.01, 10.01],
        [106.02, 10.02],
      ],
    },
    rowVersion: 'VER-ROW-Z1=',
  };

  it('A2: closes panel immediately on clean Cancel and prompts discard dialog on dirty Cancel across all modes', async () => {
    const zone1Row = a12Zone1Row;
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: zone1Row.id ?? 'row-1',
          zoneId: 'zone-1',
          rowName: zone1Row.rowName ?? 'Zone One Row 1',
          coordinates: [
            [106.01, 10.01],
            [106.02, 10.02],
          ],
        },
      ],
      selectedZoneRows: [zone1Row],
    });

    // 1. Boundary: clean cancel closes panel immediately without discard dialog
    realComponent.isPanelOpen.set(true);
    realComponent.onStartEditBoundary();
    realHarness.detectChanges();
    expect(realComponent.boundaryCoordinator.isDirty()).toBe(false);
    realComponent.onCancelBoundary();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.boundaryCoordinator.isEditing()).toBe(false);

    // 1b. Boundary: dirty cancel opens dialog, Cancel keeps draft & panel open, Agree closes panel
    realComponent.isPanelOpen.set(true);
    realComponent.onStartEditBoundary();
    realComponent.onMapCoordinatesChange([
      [
        [106.0, 10.0],
        [106.08, 10.0],
        [106.08, 10.08],
        [106.0, 10.08],
        [106.0, 10.0],
      ],
    ]);
    realHarness.detectChanges();
    expect(realComponent.boundaryCoordinator.isDirty()).toBe(true);
    realComponent.onCancelBoundary();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    expect(realComponent.isPanelOpen()).toBe(true);

    realComponent.onCancelDiscard();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realComponent.boundaryCoordinator.isDirty()).toBe(true);

    realComponent.onCancelBoundary();
    realHarness.detectChanges();
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.boundaryCoordinator.isEditing()).toBe(false);

    // 2. Zones: clean cancel closes panel immediately; dirty cancel prompts dialog & closes on Agree
    realComponent.applyCommittedMode('zones');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'zones' },
    });
    await drainMicrotasks(4);
    realComponent.isPanelOpen.set(true);
    realComponent.onStartCreateZone();
    realHarness.detectChanges();
    expect(realComponent.zoneCoordinator.isDirty()).toBe(false);
    realComponent.onCancelZone();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(false);

    realComponent.isPanelOpen.set(true);
    realComponent.onStartCreateZone();
    realComponent.onZoneNameChange('Dirty Zone');
    realHarness.detectChanges();
    realComponent.onCancelZone();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.zoneCoordinator.isEditing()).toBe(false);

    // 3. Rows: clean cancel closes panel immediately; dirty cancel prompts dialog & closes on Agree
    const selectZ1 = realComponent.zoneCoordinator.selectZone('zone-1');
    await drainMicrotasks(4);
    realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`).flush(summaryZone1);
    await selectZ1;

    const setRowCtx = realComponent.rowCoordinator.setContext(summaryOrchardId, 'zone-1');
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`)
      .flush({
        items: [zone1Row],
        metadata: {
          pageNumber: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });
    await setRowCtx;

    realComponent.applyCommittedMode('rows');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'rows' },
    });
    await drainMicrotasks(4);
    realComponent.isPanelOpen.set(true);
    realComponent.onStartCreateRow();
    realHarness.detectChanges();
    expect(realComponent.rowCoordinator.isDirty()).toBe(false);
    realComponent.onCancelRow();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(false);

    realComponent.isPanelOpen.set(true);
    realComponent.onStartCreateRow();
    realComponent.onRowNameChange('Dirty Row');
    realHarness.detectChanges();
    realComponent.onCancelRow();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.rowCoordinator.isEditing()).toBe(false);

    // 4. Positions: clean cancel closes panel immediately; dirty cancel prompts dialog & closes on Agree
    const setPosCtx = realComponent.positionCoordinator.setContext(
      summaryOrchardId,
      'zone-1',
      zone1Row.id ?? 'row-1',
    );
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${zone1Row.id ?? 'row-1'}/positions`,
      )
      .flush({ rowId: zone1Row.id ?? 'row-1', rowCount: 0, positions: [] });
    await setPosCtx;

    realComponent.applyCommittedMode('positions');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'positions' },
    });
    await drainMicrotasks(4);
    realComponent.isPanelOpen.set(true);
    realComponent.positionCoordinator.openConfigure();
    realHarness.detectChanges();
    expect(realComponent.positionCoordinator.isDirty()).toBe(false);
    realComponent.onCancelPositions();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.positionCoordinator.subView()).toBe('list');

    realComponent.isPanelOpen.set(true);
    realComponent.positionCoordinator.openConfigure();
    realComponent.positionCoordinator.setConfigureCount(12);
    realHarness.detectChanges();
    expect(realComponent.positionCoordinator.isDirty()).toBe(true);
    realComponent.onCancelPositions();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isPanelOpen()).toBe(false);
    expect(realComponent.positionCoordinator.subView()).toBe('list');
  });

  it('A1: consumes deep-link history intent into positions mode and opens positions from Row Manage CTA', async () => {
    const zone1Row = a12Zone1Row;
    const deepLink = TestBed.inject(OrchardMapDeepLinkService);
    deepLink.setIntent({
      subView: 'history',
      positionId: 'pos-deep-1',
      orchardId: summaryOrchardId,
    });

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=positions',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: zone1Row.id ?? 'row-1',
          zoneId: 'zone-1',
          rowName: zone1Row.rowName ?? 'Zone One Row 1',
          coordinates: [
            [106.01, 10.01],
            [106.02, 10.02],
          ],
        },
      ],
      selectedZoneRows: [zone1Row],
    });

    await vi.waitFor(() => {
      const varReq = realHttpTesting.match((r) => r.url.includes('/api/varieties'));
      for (const vr of varReq) {
        vr.flush({
          items: [],
          metadata: { pageNumber: 1, pageSize: 200, totalCount: 0, totalPages: 1 },
        });
      }

      const histReq = realHttpTesting.expectOne('/api/plants/positions/pos-deep-1/history');
      histReq.flush({
        plantCount: 0,
        location: {
          orchardId: summaryOrchardId,
          orchardName: 'Summary Orchard',
          zoneId: 'zone-1',
          zoneName: 'Zone One',
          rowId: zone1Row.id ?? 'row-1',
          rowName: zone1Row.rowName ?? 'Zone One Row 1',
          positionId: 'pos-deep-1',
          positionCode: 1,
        },
        plants: [],
      });
    });

    await vi.waitFor(() => {
      realHttpTesting
        .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`)
        .flush(summaryZone1);
    });
    await vi.waitFor(() => {
      realHttpTesting
        .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`)
        .flush({
          items: [zone1Row],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });
    });
    await vi.waitFor(() => {
      realHttpTesting
        .expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${zone1Row.id ?? 'row-1'}`)
        .flush(zone1Row);
    });
    await vi.waitFor(() => {
      realHttpTesting
        .expectOne(
          `/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${zone1Row.id ?? 'row-1'}/positions`,
        )
        .flush({
          rowId: zone1Row.id ?? 'row-1',
          rowCount: 1,
          positions: [
            {
              id: 'pos-deep-1',
              positionCode: 1,
              hasPlant: false,
              coordinates: { longitude: 106.01, latitude: 10.01 },
              rowVersion: 'rv-1',
            },
          ],
        });
    });
    await drainMicrotasks(6);
    await vi.waitFor(() => {
      const posReqs = realHttpTesting.match(
        (r) =>
          r.url.includes('/api/orchardmap') &&
          r.params.getAll('Layers')?.length === 1 &&
          r.params.getAll('Layers')?.[0] === 'Positions',
      );
      expect(posReqs.length).toBeGreaterThanOrEqual(1);
      for (const pReq of posReqs) {
        pReq.flush({
          orchardId: summaryOrchardId,
          orchardName: 'Summary Orchard',
          status: 'Active',
          hasBoundary: true,
          boundary: summaryBoundaryDto.boundary,
          zones: [],
          rows: [],
          positions: [],
          truncatedLayers: [],
        });
      }
    });
    await drainMicrotasks(6);
    realHarness.detectChanges();

    expect(realComponent.activeTab()).toBe('positions');
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realComponent.positionCoordinator.subView()).toBe('history');
    expect(realComponent.positionCoordinator.selectedRowId()).toBe(zone1Row.id ?? 'row-1');
    expect(deepLink.hasPendingIntent()).toBe(false);
  });

  it('closes inline Replace plant form locally without closing panel/history and hides empty Zone coordinates', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=zones',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [],
    });

    realComponent.zoneCoordinator.selectZone(null);
    realHarness.detectChanges();
    expect(realComponent.activeTab()).toBe('zones');
    expect(realComponent.zoneCoordinator.selectedZone()).toBeNull();
    expect(realComponent.zoneCoordinator.isEditing()).toBe(false);
    expect(realComponent.mapEditor()?.ringCount()).toBe(0);
    expect(realComponent.mapEditor()?.showsTotalVertexCount()).toBe(false);
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="ring-vertex-count"]'),
    ).toBeNull();
    expect(realHarness.fixture.nativeElement.querySelector('.panel-body table')).toBeNull();
    expect(realHarness.fixture.nativeElement.textContent?.includes('No coordinates defined')).toBe(
      false,
    );

    const selZone = realComponent.zoneCoordinator.selectZone('zone-1');
    await drainMicrotasks(4);
    realHttpTesting.expectOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`).flush(summaryZone1);
    await selZone;
    realHarness.detectChanges();
    expect(realComponent.mapEditor()?.ringCount()).toBe(1);
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="ring-vertex-count"]'),
    ).not.toBeNull();
    expect(realHarness.fixture.nativeElement.querySelector('.panel-body table')).toBeNull();

    const setPosCtx = realComponent.positionCoordinator.setContext(
      summaryOrchardId,
      'zone-1',
      a12Zone1Row.id ?? 'row-1',
    );
    await drainMicrotasks(4);
    realHttpTesting
      .expectOne(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${a12Zone1Row.id ?? 'row-1'}/positions`,
      )
      .flush({ rowId: a12Zone1Row.id ?? 'row-1', rowCount: 0, positions: [] });
    await setPosCtx;

    realComponent.applyCommittedMode('positions');
    await realRouter.navigate(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'positions' },
    });
    await drainMicrotasks(4);
    realComponent.isPanelOpen.set(true);
    realComponent.positionCoordinator.selectedPositionId.set('pos-1');
    realComponent.positionCoordinator.history.set({
      plantCount: 1,
      location: {
        location: { type: 'Point', coordinates: [106.1, 10.1] },
        positionCode: 1,
        positionId: 'pos-1',
        rowId: a12Zone1Row.id ?? 'row-1',
        rowName: 'Row 1',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [
        {
          plantId: 'plant-dead-1',
          varietyId: 'var-1',
          varietyName: 'Variety One',
          lifecycleStatus: 'Dead',
          plantingDate: '2025-01-01',
          statusEffectiveDate: '2025-06-01',
          statusReason: 'Drought',
          replacesPlantId: null,
        },
      ],
    });
    realComponent.positionCoordinator.subView.set('history');
    realComponent.positionCoordinator.openReplaceForm();
    for (const vr of realHttpTesting.match((r) => r.url.includes('/api/varieties'))) {
      vr.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 200, totalCount: 0, totalPages: 1 },
      });
    }
    realHarness.detectChanges();
    expect(realComponent.positionCoordinator.replaceExpanded()).toBe(true);

    // Clean close keeps history sub-view & panel open without discard modal
    realComponent.onClosePositionReplaceForm();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realComponent.positionCoordinator.subView()).toBe('history');
    expect(realComponent.positionCoordinator.replaceExpanded()).toBe(false);

    // Dirty close prompts discard dialog and on confirm collapses replace form while preserving history & panel
    realComponent.positionCoordinator.openReplaceForm();
    realComponent.positionCoordinator.replaceForm.controls.reason.setValue('Manual change');
    realHarness.detectChanges();
    expect(realComponent.positionCoordinator.isDirty()).toBe(true);

    realComponent.onClosePositionReplaceForm();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realComponent.positionCoordinator.subView()).toBe('history');
    expect(realComponent.positionCoordinator.replaceExpanded()).toBe(false);
  });

  it('renders rows with rowName and summaryPositions in boundary mode and navigates on position click', async () => {
    const camRowId = 'row-cam-1';
    const camPosId = 'pos-cam-1';
    const camRowDetail: PlantingRowDto = {
      id: camRowId,
      zoneId: 'zone-1',
      rowName: 'Cam lọa 1',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.01, 10.01],
          [106.03, 10.03],
        ],
      },
      rowVersion: 'VER-CAM-ROW=',
    };
    const camSummaryPosition: MapPositionDto = {
      id: camPosId,
      rowId: camRowId,
      positionCode: 1,
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
      location: {
        type: 'Point',
        coordinates: [106.02, 10.02],
      },
      currentPlant: null,
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: camRowId,
          zoneId: 'zone-1',
          rowName: 'Cam lọa 1',
          coordinates: [
            [106.01, 10.01],
            [106.03, 10.03],
          ],
        },
      ],
      summaryPositions: [camSummaryPosition],
    });

    expect(realComponent.selectedLayers()).toEqual(['boundary', 'zones', 'rows', 'positions']);
    expect(realComponent.effectiveShowBoundary()).toBe(true);
    expect(realComponent.effectiveShowZones()).toBe(true);
    expect(realComponent.effectiveShowRows()).toBe(true);
    expect(realComponent.effectiveShowPositions()).toBe(true);
    expect(realComponent.isPositionToggleDisabled()).toBe(false);
    expect(realComponent.rowItemModels()).toEqual([
      {
        id: camRowId,
        zoneId: 'zone-1',
        rowName: 'Cam lọa 1',
        coordinates: [
          [106.01, 10.01],
          [106.03, 10.03],
        ],
      },
    ]);
    expect(realComponent.mapPositionItems().map((p) => p.id)).toEqual([camPosId]);

    /**
     * Waits for an expected HTTP request URL to fire and flushes the response body.
     *
     * @param {string} url - Exact request URL to match and flush.
     * @param {object} body - Mock JSON payload to flush.
     * @returns {Promise<void>} Resolves once the request has been matched and flushed.
     */
    const flushOne = async (url: string, body: object): Promise<void> => {
      await vi.waitFor(() => {
        const matches = realHttpTesting.match(url);
        expect(matches.length).toBe(1);
        matches[0].flush(body);
      });
    };

    realComponent.onMapPositionSelect(camPosId);

    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`, summaryZone1);
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`, {
      items: [camRowDetail],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}`, camRowDetail);
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}/positions`, {
      rowId: camRowId,
      rowCount: 1,
      positions: [
        {
          id: camPosId,
          positionCode: 1,
          coordinates: { longitude: 106.02, latitude: 10.02 },
          hasPlant: false,
          rowVersion: 'VER-CAM-POS=',
        },
      ],
    });
    await flushOne(`/api/plants/positions/${camPosId}/history`, {
      plantCount: 0,
      location: {
        location: { type: 'Point', coordinates: [106.02, 10.02] },
        positionCode: 1,
        positionId: camPosId,
        rowId: camRowId,
        rowName: 'Cam lọa 1',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [],
    });

    await vi.waitFor(() => {
      realHarness.detectChanges();
      for (const vr of realHttpTesting.match((r) => r.url.includes('/api/varieties'))) {
        vr.flush({
          items: [],
          metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 1 },
        });
      }
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=positions');
      expect(realComponent.activeTab()).toBe('positions');
      expect(realComponent.positionCoordinator.subView()).toBe('history');
      expect(realComponent.positionCoordinator.selectedZoneId()).toBe('zone-1');
      expect(realComponent.positionCoordinator.selectedRowId()).toBe(camRowId);
      expect(realComponent.positionCoordinator.selectedPositionId()).toBe(camPosId);
      expect(realComponent.rowCoordinator.selectedRowId()).toBe(camRowId);
      expect(realComponent.isPanelOpen()).toBe(true);
    });
    await drainMicrotasks(4);
    for (const vr of realHttpTesting.match((r) => r.url.includes('/api/varieties'))) {
      vr.flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 1 },
      });
    }
  });

  it('r11: handles row click transition to rows mode, coordinate snap-to-row relocation, and dirty switch confirmation', async () => {
    const camRowId = 'row-cam-r11';
    const pos1Id = 'pos-r11-1';
    const pos2Id = 'pos-r11-2';
    const camRowDetail: PlantingRowDto = {
      id: camRowId,
      zoneId: 'zone-1',
      rowName: 'Cam r11',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.01, 10.01],
          [106.03, 10.01],
        ],
      },
      rowVersion: 'VER-ROW-R11=',
    };
    const pos1Summary: MapPositionDto = {
      id: pos1Id,
      rowId: camRowId,
      positionCode: 1,
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
      location: { type: 'Point', coordinates: [106.015, 10.01] },
      currentPlant: null,
    };
    const pos2Summary: MapPositionDto = {
      id: pos2Id,
      rowId: camRowId,
      positionCode: 2,
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
      location: { type: 'Point', coordinates: [106.025, 10.01] },
      currentPlant: null,
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: camRowId,
          zoneId: 'zone-1',
          rowName: 'Cam r11',
          coordinates: [
            [106.01, 10.01],
            [106.03, 10.01],
          ],
        },
      ],
      summaryPositions: [pos1Summary, pos2Summary],
    });

    /**
     * Waits for a pending HTTP request at the given URL and flushes its payload.
     *
     * @param {string} url - Request URL to match.
     * @param {object} body - Mock JSON payload to flush.
     * @returns {Promise<void>} Resolves once the request has been flushed.
     */
    const flushOne = async (url: string, body: object): Promise<void> => {
      await vi.waitFor(() => {
        const matches = realHttpTesting.match(url);
        expect(matches.length).toBe(1);
        matches[0].flush(body);
      });
    };

    // 1. Click pos-1 -> opens history in ?mode=positions (read-only state hides Cancel, offers Relocate CTA)
    realComponent.onMapPositionSelect(pos1Id);
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1`, summaryZone1);
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`, {
      items: [camRowDetail],
      metadata: {
        pageNumber: 1,
        pageSize: 20,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}`, camRowDetail);
    await flushOne(`/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}/positions`, {
      rowId: camRowId,
      rowCount: 2,
      positions: [
        {
          id: pos1Id,
          positionCode: 1,
          coordinates: { longitude: 106.015, latitude: 10.01 },
          hasPlant: false,
          rowVersion: 'VER-P1=',
        },
        {
          id: pos2Id,
          positionCode: 2,
          coordinates: { longitude: 106.025, latitude: 10.01 },
          hasPlant: false,
          rowVersion: 'VER-P2=',
        },
      ],
    });
    await flushOne(`/api/plants/positions/${pos1Id}/history`, {
      plantCount: 0,
      location: {
        location: { type: 'Point', coordinates: [106.015, 10.01] },
        positionCode: 1,
        positionId: pos1Id,
        rowId: camRowId,
        rowName: 'Cam r11',
        zoneId: 'zone-1',
        zoneName: 'Zone One',
      },
      plants: [],
    });

    await vi.waitFor(() => {
      realHarness.detectChanges();
      for (const vr of realHttpTesting.match((r) => r.url.includes('/api/varieties'))) {
        vr.flush({
          items: [],
          metadata: { pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 1 },
        });
      }
      expect(realComponent.positionCoordinator.subView()).toBe('history');
      expect(
        realHarness.fixture.nativeElement.querySelector(
          '[data-testid="positions-history-move-btn"]',
        ),
      ).toBeTruthy();
      expect(
        realHarness.fixture.nativeElement.querySelector('[data-testid="positions-cancel-btn"]'),
      ).toBeNull();
    });

    // 2. Start relocation from history CTA -> activePositionRowGeometry feeds MapEditor and snaps off-row click
    realComponent.onStartCorrectCoordinates(pos1Id);
    realHarness.detectChanges();
    expect(realComponent.isPositionEditing()).toBe(true);
    expect(realComponent.activePositionRowGeometry()).toEqual([
      [106.01, 10.01],
      [106.03, 10.01],
    ]);

    const mapEditorDe = realHarness.fixture.debugElement.query(By.directive(MapEditorComponent));
    expect(mapEditorDe).toBeTruthy();
    const mapEditor = mapEditorDe.componentInstance;
    expect(mapEditor instanceof MapEditorComponent).toBe(true);
    if (mapEditor instanceof MapEditorComponent) {
      const clickProj = fromLonLat([106.02, 10.015]);
      expect(mapEditor.positionController.handleMapClickMoveDraft(clickProj)).toBe(true);
    }
    realHarness.detectChanges();
    expect(realComponent.activeTab()).toBe('positions');
    expect(realComponent.positionCoordinator.subView()).toBe('correctCoordinates');
    expect(realComponent.positionCoordinator.draftLongitude()).toBeCloseTo(106.02, 5);
    expect(realComponent.positionCoordinator.draftLatitude()).toBeCloseTo(10.01, 5);
    expect(realComponent.positionCoordinator.isDirty()).toBe(true);

    // 3. Switching target while dirty prompts discard dialog; confirm moves to pos-2 cleanly
    realComponent.onStartCorrectCoordinates(pos2Id);
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(true);
    await realComponent.onConfirmDiscard();
    realHarness.detectChanges();
    expect(realComponent.isDiscardDialogOpen()).toBe(false);
    expect(realComponent.positionCoordinator.selectedPositionId()).toBe(pos2Id);
    expect(realComponent.positionCoordinator.subView()).toBe('correctCoordinates');

    // 4. Exit coordinate editing back to list, then clicking row on map navigates to Planting Row Details
    realComponent.onBackToPositionsList();
    realHarness.detectChanges();
    expect(realComponent.positionCoordinator.subView()).toBe('list');

    realComponent.onMapRowSelect(camRowId);
    await vi.waitFor(() => {
      for (const req of realHttpTesting.match(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}`,
      )) {
        req.flush(camRowDetail);
      }
      realHarness.detectChanges();
      expect(realRouter.url).toBe('/orchard-management/orchard-map?mode=rows');
      expect(realComponent.activeTab()).toBe('rows');
      expect(realComponent.rowCoordinator.selectedRowId()).toBe(camRowId);
      expect(realComponent.isPanelOpen()).toBe(true);
      const topBarText =
        realHarness.fixture.nativeElement.querySelector('app-map-editor .panel-top-bar')
          ?.textContent ?? '';
      expect(topBarText).toContain('Chi tiết luống cây');
    });
  });

  it('r12: renders cross-zone rows immediately in boundary mode while Layers=Positions is still in flight, then renders positions on Phase 2 settle', async () => {
    const pos1: MapPositionDto = {
      id: 'pos-prog-1',
      rowId: 'row-z1',
      positionCode: 1,
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
      location: { type: 'Point', coordinates: [106.015, 10.02] },
      currentPlant: null,
    };
    const pos2: MapPositionDto = {
      id: 'pos-prog-2',
      rowId: 'row-z2',
      positionCode: 1,
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
      location: { type: 'Point', coordinates: [106.07, 10.02] },
      currentPlant: null,
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1, summaryZone2],
      summaryRows: [
        {
          id: 'row-z1',
          zoneId: 'zone-1',
          rowName: 'Zone One Row 1',
          coordinates: [
            [106.01, 10.02],
            [106.03, 10.02],
          ],
        },
        {
          id: 'row-z2',
          zoneId: 'zone-2',
          rowName: 'Zone Two Row 1',
          coordinates: [
            [106.06, 10.01],
            [106.08, 10.03],
          ],
        },
      ],
      deferPositions: true,
    });

    // While Phase 2 GET /api/orchardmap?Layers=Positions is still un-flushed in flight:
    expect(realComponent.isMapDataReady()).toBe(true);
    expect(realComponent.rowItemModels().map((r) => r.id)).toEqual(['row-z1', 'row-z2']);
    expect(realComponent.isPositionToggleDisabled()).toBe(false);

    const mapEditorDe = realHarness.fixture.debugElement.query(By.directive(MapEditorComponent));
    expect(mapEditorDe).toBeTruthy();
    const mapEditor = mapEditorDe.componentInstance;
    expect(mapEditor instanceof MapEditorComponent).toBe(true);
    if (mapEditor instanceof MapEditorComponent) {
      expect(mapEditor.rowLineController.getPageRowsLayer().getSource()?.getFeatures().length).toBe(
        2,
      );
      expect(
        mapEditor.positionController.getSavedPositionsLayer().getSource()?.getFeatures().length,
      ).toBe(0);
    }

    // Flush background Phase 2 Positions response
    const pendingPosReqs = realHttpTesting.match(
      (r) =>
        r.url.includes('/api/orchardmap') &&
        r.params.getAll('Layers')?.length === 1 &&
        r.params.getAll('Layers')?.[0] === 'Positions',
    );
    expect(pendingPosReqs.length).toBe(1);
    pendingPosReqs[0].flush({
      orchardId: summaryOrchardId,
      orchardName: 'Summary Orchard',
      status: 'Active',
      hasBoundary: true,
      boundary: summaryBoundaryDto.boundary,
      zones: [],
      rows: [],
      positions: [pos1, pos2],
      truncatedLayers: [],
    });

    await drainMicrotasks(6);
    realHarness.detectChanges();

    expect(realComponent.mapPositionItems().map((p) => p.id)).toEqual(['pos-prog-1', 'pos-prog-2']);
    if (mapEditor instanceof MapEditorComponent) {
      expect(
        mapEditor.positionController.getSavedPositionsLayer().getSource()?.getFeatures().length,
      ).toBe(2);
    }
  });

  it('r14: displays real row length in VIEW mode, removes old toggles, and updates row-status-tag in real time when editing row name', async () => {
    const res = await fetch('/i18n/vi.json');
    expect(res.ok).toBe(true);
    const catalogData: unknown = await res.json();
    if (typeof catalogData !== 'object' || catalogData === null || Array.isArray(catalogData)) {
      throw new Error('Expected /i18n/vi.json object catalog');
    }
    const typedCatalog: Record<string, string> = {};
    for (const [k, v] of Object.entries(catalogData)) {
      if (typeof v === 'string') {
        typedCatalog[k] = v;
      }
    }
    const i18n = TestBed.inject(TranslateService);
    i18n.setTranslation('vi', typedCatalog, false);
    i18n.use('vi');

    const camRowId = 'row-cam-r14';
    const camRowDetail: PlantingRowDto = {
      id: camRowId,
      zoneId: 'zone-1',
      rowName: 'Cam r14',
      rowLineGeometry: {
        type: 'LineString',
        coordinates: [
          [106.01, 10.01],
          [106.03, 10.01],
        ],
      },
      rowVersion: 'VER-ROW-R14=',
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [
        {
          id: camRowId,
          zoneId: 'zone-1',
          rowName: 'Cam r14',
          coordinates: [
            [106.01, 10.01],
            [106.03, 10.01],
          ],
        },
      ],
      summaryPositions: [],
    });

    realComponent.onMapRowSelect(camRowId);
    await vi.waitFor(() => {
      for (const req of realHttpTesting.match(`/api/orchards/${summaryOrchardId}/zones/zone-1`)) {
        req.flush(summaryZone1);
      }
      for (const req of realHttpTesting.match(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`,
      )) {
        req.flush({
          items: [camRowDetail],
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
      for (const req of realHttpTesting.match(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows/${camRowId}`,
      )) {
        req.flush(camRowDetail);
      }
      realHarness.detectChanges();
      expect(realComponent.activeTab()).toBe('rows');
      expect(realComponent.rowCoordinator.selectedRowId()).toBe(camRowId);
      expect(realComponent.isPanelOpen()).toBe(true);
    });

    const hostEl: HTMLElement = realHarness.fixture.nativeElement;
    expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
    expect(hostEl.querySelector('.panel-top-bar button')).toBeNull();
    expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeTruthy();

    expect(realComponent.activeRowLineCoordinates()).toBeNull();
    expect(realComponent.activeRowLengthMeters()).toBeGreaterThan(2000);
    const lengthEl = hostEl.querySelector('[data-testid="row-detail-length"]');
    expect(lengthEl?.textContent?.trim()).not.toBe('0.0 m');

    const rowTag = () =>
      hostEl.querySelector('[data-testid="row-status-tag"]')?.textContent?.trim();
    expect(rowTag()).toBe('Đã cấu hình');

    realComponent.onStartEditRow();
    realHarness.detectChanges();
    expect(rowTag()).toBe('Đang chỉnh sửa');

    realComponent.onRowNameChange('Cam r14 edited');
    realHarness.detectChanges();
    expect(rowTag()).toBe('Có thay đổi chưa lưu');

    realComponent.onRowNameChange('Cam r14');
    realHarness.detectChanges();
    expect(rowTag()).toBe('Đang chỉnh sửa');

    realComponent.onCancelRow();
    realComponent.onStartCreateRow();
    realHarness.detectChanges();
    expect(realComponent.activePanelTitleKey()).toBe('Create Row');
    expect(hostEl.querySelector('.panel-top-bar span')?.textContent?.trim()).toBe('Tạo luống');

    realComponent.onCancelRow();
    realComponent.activeTab.set('zones');
    realComponent.onStartCreateZone();
    realHarness.detectChanges();
    expect(realComponent.activePanelTitleKey()).toBe('Create Zone');
    expect(hostEl.querySelector('.panel-top-bar span')?.textContent?.trim()).toBe('Tạo phân vùng');
  });

  it('transitions Zone CREATE drawend straight to modify with Redraw Zone and wires full Row map toolbar actions', async () => {
    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1],
      summaryRows: [],
      summaryPositions: [],
    });

    const hostEl: HTMLElement = realHarness.fixture.nativeElement;
    const mapEditor = realComponent.mapEditor();
    expect(mapEditor).toBeTruthy();
    if (!mapEditor) {
      throw new Error('Expected MapEditorComponent in workspace');
    }
    const olMap = Reflect.get(mapEditor, 'mapInstance');
    expect(olMap instanceof OlMap).toBe(true);
    if (!(olMap instanceof OlMap)) {
      throw new Error('Expected OpenLayers Map instance');
    }

    // 1. Zone CREATE -> drawend goes straight to 'modify' with Redraw Zone & no 'view' option
    realComponent.activeTab.set('zones');
    realComponent.onStartCreateZone();
    realHarness.detectChanges();
    expect(realComponent.isActiveEntityConfigured()).toBe(false);
    expect(realComponent.activeMapMode()).toBe('draw-exterior');

    const drawZone = olMap
      .getInteractions()
      .getArray()
      .find((item): item is Draw => item instanceof Draw);
    expect(drawZone).toBeTruthy();
    const drawnZoneCoords: LinearRing = [
      [106.01, 10.01],
      [106.02, 10.01],
      [106.02, 10.02],
      [106.01, 10.02],
      [106.01, 10.01],
    ];
    drawZone?.dispatchEvent(
      new DrawEvent(
        'drawend',
        new Feature({ geometry: new Polygon([drawnZoneCoords.map((p) => fromLonLat(p))]) }),
      ),
    );
    realHarness.detectChanges();

    expect(realComponent.activeMapMode()).toBe('modify');
    expect(mapEditor.toolbarModeOptions().some((opt) => opt.value === 'view')).toBe(false);
    expect(mapEditor.toolbarModeOptions()[0]?.value).toBe('draw-exterior');
    expect(mapEditor.toolbarModeOptions()[0]?.labelKey).toBe('Redraw Zone');

    // Discard dirty zone draft cleanly
    realComponent.onCancelZone();
    realHarness.detectChanges();
    if (realComponent.isDiscardDialogOpen()) {
      await realComponent.onConfirmDiscard();
      realHarness.detectChanges();
    }

    // 2. Switch to rows context & CREATE mode -> test Finish / Delete Vertex / Undo / Redraw toolbar buttons
    const rowsContextPromise = realComponent.rowCoordinator.setContext(summaryOrchardId, 'zone-1');
    await vi.waitFor(() => {
      for (const req of realHttpTesting.match(
        `/api/orchards/${summaryOrchardId}/zones/zone-1/rows?pageNumber=1&pageSize=20`,
      )) {
        req.flush({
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
      }
    });
    await rowsContextPromise;
    realComponent.activeTab.set('rows');
    realComponent.onStartCreateRow();
    realHarness.detectChanges();

    expect(realComponent.isActiveEntityConfigured()).toBe(false);
    expect(realComponent.activeRowMapMode()).toBe('draw-line');
    expect(hostEl.querySelector('[data-testid="map-row-finish-draw-btn"]')).toBeTruthy();

    const drawRow = olMap
      .getInteractions()
      .getArray()
      .find((item): item is Draw => item instanceof Draw);
    expect(drawRow).toBeTruthy();
    drawRow?.dispatchEvent(
      new DrawEvent(
        'drawend',
        new Feature({
          geometry: new LineString([
            fromLonLat([106.01, 10.01]),
            fromLonLat([106.02, 10.01]),
            fromLonLat([106.03, 10.01]),
          ]),
        }),
      ),
    );
    realHarness.detectChanges();

    expect(realComponent.activeRowMapMode()).toBe('modify');
    expect(realComponent.rowCoordinator.draftCanonical()).toHaveLength(3);
    const redrawBtn = hostEl.querySelector('[data-testid="map-row-redraw-btn"]');
    const undoBtn = hostEl.querySelector('[data-testid="map-row-undo-btn"]');
    const deleteBtn = hostEl.querySelector('[data-testid="map-row-delete-vertex-btn"]');
    expect(redrawBtn instanceof HTMLButtonElement).toBe(true);
    expect(undoBtn instanceof HTMLButtonElement).toBe(true);
    expect(deleteBtn instanceof HTMLButtonElement).toBe(true);

    realComponent.onSelectRowVertex(1);
    realHarness.detectChanges();
    if (deleteBtn instanceof HTMLButtonElement) {
      deleteBtn.click();
      realHarness.detectChanges();
    }
    expect(realComponent.rowCoordinator.draftCanonical()).toHaveLength(2);

    if (undoBtn instanceof HTMLButtonElement) {
      undoBtn.click();
      realHarness.detectChanges();
    }
    expect(realComponent.rowCoordinator.draftCanonical()).toHaveLength(3);

    if (redrawBtn instanceof HTMLButtonElement) {
      redrawBtn.click();
      realHarness.detectChanges();
    }
    expect(realComponent.activeRowMapMode()).toBe('draw-line');
    expect(realComponent.rowCoordinator.draftCanonical()).toHaveLength(0);

    if (undoBtn instanceof HTMLButtonElement) {
      undoBtn.click();
      realHarness.detectChanges();
    }
    expect(realComponent.activeRowMapMode()).toBe('modify');
    expect(realComponent.rowCoordinator.draftCanonical()).toHaveLength(3);
  });

  it('omits floating edit buttons in view mode, resets local mode on start-edit, and emits localized toasts on boundary and zone saves/deletes', async () => {
    const flushOpenGetRequests = (zones: ZoneDto[]): boolean => {
      let matchedAny = false;

      for (const req of realHttpTesting.match(`/api/orchards/${summaryOrchardId}/zones/all`)) {
        matchedAny = true;
        req.flush({ items: zones });
      }

      for (const zone of zones) {
        if (zone.id) {
          for (const req of realHttpTesting.match(
            `/api/orchards/${summaryOrchardId}/zones/${zone.id}`,
          )) {
            if (req.request.method === 'GET') {
              matchedAny = true;
              req.flush(zone);
            }
          }
        }
      }

      for (const req of realHttpTesting.match((r) => r.url.endsWith('/rows'))) {
        matchedAny = true;
        req.flush({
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
      }

      for (const req of realHttpTesting.match((r) => r.url.includes('/api/orchardmap'))) {
        matchedAny = true;
        const layers = req.request.params.getAll('Layers') ?? [];
        if (layers.length === 1 && layers[0] === 'Positions') {
          req.flush({
            orchardId: summaryOrchardId,
            orchardName: 'Summary Orchard',
            status: 'Active',
            hasBoundary: true,
            boundary: summaryBoundaryDto.boundary,
            zones: [],
            rows: [],
            positions: [],
            truncatedLayers: [],
          });
        } else {
          req.flush({
            orchardId: summaryOrchardId,
            orchardName: 'Summary Orchard',
            status: 'Active',
            hasBoundary: true,
            boundary: summaryBoundaryDto.boundary,
            zones: zones.map((z) => ({
              id: z.id ?? '',
              zoneName: z.zoneName ?? '',
              polygon: z.zonePolygon,
              careAttentionCount: 0,
              unresolvedFindingCount: 0,
            })),
            rows: [],
            positions: [],
            truncatedLayers: [],
          });
        }
      }

      return matchedAny;
    };

    const settleAsyncWithFlush = async <T>(promise: Promise<T>, zones: ZoneDto[]): Promise<T> => {
      let settled = false;
      void promise.finally(() => {
        settled = true;
      });
      const startedAt = Date.now();
      while (!settled) {
        if (Date.now() - startedAt > 8000) {
          throw new Error('Timed out waiting for async workspace operation to settle');
        }
        await drainMicrotasks(4);
        realHarness.detectChanges();
        const flushed = flushOpenGetRequests(zones);
        if (!settled && !flushed) {
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      }
      await drainMicrotasks(6);
      realHarness.detectChanges();
      await drainMicrotasks(6);
      flushOpenGetRequests(zones);
      realHarness.detectChanges();
      return await promise;
    };

    const awaitAndFlushMutation = async (
      method: 'POST' | 'PUT' | 'DELETE',
      url: string,
      responseBody: BoundaryDto | ZoneDto | null,
    ): Promise<void> => {
      await vi.waitFor(() => {
        const matches = realHttpTesting.match((r) => r.method === method && r.url === url);
        expect(matches.length).toBe(1);
        matches[0].flush(responseBody);
      });
    };

    await flushInitialSummaryAndBootstrap({
      url: '/orchard-management/orchard-map?mode=boundary',
      boundary: summaryBoundaryDto,
      zones: [summaryZone1, summaryZone2],
      summaryRows: [],
    });

    const toastSpy = vi.spyOn(realComponent.messageService, 'add');

    // 0. Viewport Spatial Explorer triggers are visible without cold-bootstrap summary/catalog requests
    const openSummaryBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="workspace-open-summary-btn"]',
    );
    const openSearchBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="workspace-open-search-btn"]',
    );
    const openVersionsBtn = realHarness.fixture.nativeElement.querySelector(
      '[data-testid="workspace-open-versions-btn"]',
    );
    expect(openSummaryBtn).toBeTruthy();
    expect(openSearchBtn).toBeTruthy();
    expect(openVersionsBtn).toBeTruthy();
    realHttpTesting.expectNone((r) => r.url.includes('/versions'));
    realHttpTesting.expectNone((r) => r.url.includes('spatial-summary'));
    realHttpTesting.expectNone((r) => r.url.includes('/api/fruit-types'));
    realHttpTesting.expectNone((r) => r.url.includes('/api/varieties'));

    if (openSummaryBtn instanceof HTMLButtonElement) {
      openSummaryBtn.click();
      realHarness.detectChanges();
    }
    await drainMicrotasks(4);
    realHarness.detectChanges();

    for (const req of realHttpTesting.match((r) => r.url.includes('/api/fruit-types'))) {
      req.flush({
        items: [],
        metadata: { currentPage: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    for (const req of realHttpTesting.match((r) => r.url.includes('/api/varieties'))) {
      req.flush({
        items: [],
        metadata: { currentPage: 1, pageSize: 100, totalCount: 0, totalPages: 0 },
      });
    }
    for (const req of realHttpTesting.match(
      (r) => r.url === `/api/orchards/${summaryOrchardId}/spatial-summary`,
    )) {
      req.flush({
        orchardId: summaryOrchardId,
        orchardName: 'Summary Orchard',
        hasBoundary: true,
        hasSpatialData: true,
        filterApplied: { zoneId: null, fruitTypeId: null, varietyId: null },
        physicalMetrics: {
          totalZones: 2,
          totalPlantingRows: 0,
          totalTreePositions: 0,
          physicalOccupiedPositions: 0,
          physicalEmptyPositions: 0,
          physicalOccupancyRatePercentage: 0,
          emptyPositionsLocateCriteria: {
            zoneId: null,
            rowId: null,
            fruitTypeId: null,
            varietyId: null,
            isEmptyPosition: true,
            lifecycleStatuses: [],
            objectTypes: ['Position'],
          },
        },
        filteredPlantMetrics: {
          matchingActivePlantsCount: 0,
          matchingPlantsLifecycleBreakdown: {
            activeCount: 0,
            deadCount: 0,
            removedCount: 0,
            endedCount: 0,
            totalHistoricalPlantsCount: 0,
            deadPlantsLocateCriteria: {
              zoneId: null,
              rowId: null,
              fruitTypeId: null,
              varietyId: null,
              isEmptyPosition: false,
              lifecycleStatuses: ['Dead'],
              objectTypes: ['Plant'],
            },
            removedPlantsLocateCriteria: {
              zoneId: null,
              rowId: null,
              fruitTypeId: null,
              varietyId: null,
              isEmptyPosition: false,
              lifecycleStatuses: ['Removed'],
              objectTypes: ['Plant'],
            },
            endedPlantsLocateCriteria: {
              zoneId: null,
              rowId: null,
              fruitTypeId: null,
              varietyId: null,
              isEmptyPosition: false,
              lifecycleStatuses: ['Ended'],
              objectTypes: ['Plant'],
            },
          },
        },
        fruitTypeBreakdown: [],
        varietyBreakdown: [],
        zoneBreakdown: [],
        rowBreakdown: [],
        totalFruitTypesInScope: 0,
        totalVarietiesInScope: 0,
        totalZonesInScope: 2,
        totalRowsInScope: 0,
        isFruitTypeBreakdownTruncated: false,
        isVarietyBreakdownTruncated: false,
        isZoneBreakdownTruncated: false,
        isRowBreakdownTruncated: false,
      });
    }
    await drainMicrotasks(4);
    realHarness.detectChanges();
    expect(document.body.querySelector('[data-testid="spatial-explorer-drawer"]')).toBeTruthy();
    realComponent.isSpatialExplorerOpen.set(false);
    realHarness.detectChanges();
    expect(realComponent.isSpatialExplorerOpen()).toBe(false);

    // 1. Clean read-only map surface + start edit & save on Boundary tab
    expect(realHarness.fixture.nativeElement.querySelector('.map-action-toolbar')).toBeNull();
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="map-toolbar-quick-edit-btn"]'),
    ).toBeNull();
    realComponent.onStartEditBoundary();
    realHarness.detectChanges();
    expect(realComponent.boundaryCoordinator.isEditing()).toBe(true);
    expect(realComponent.isPanelOpen()).toBe(true);
    expect(realComponent.activeMapMode()).toBe('modify');

    realComponent.onMapCoordinatesChange([
      [
        [106.0, 10.0],
        [106.12, 10.0],
        [106.12, 10.12],
        [106.0, 10.12],
        [106.0, 10.0],
      ],
    ]);
    const saveBoundaryPromise = realComponent.onSaveBoundary();
    await awaitAndFlushMutation('POST', `/api/orchards/${summaryOrchardId}/boundary`, {
      orchardId: summaryOrchardId,
      boundary: summaryBoundaryDto.boundary,
      rowVersion: 'VER-B2=',
    });
    await settleAsyncWithFlush(saveBoundaryPromise, [summaryZone1, summaryZone2]);
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: 'Orchard boundary updated successfully.',
      }),
    );

    // 2. Select zone-1 and switch to Zones tab
    toastSpy.mockClear();
    await settleAsyncWithFlush(realComponent.zoneCoordinator.selectZone('zone-1'), [
      summaryZone1,
      summaryZone2,
    ]);
    realComponent.applyCommittedMode('zones');
    await settleAsyncWithFlush(
      realRouter.navigate(['/orchard-management/orchard-map'], { queryParams: { mode: 'zones' } }),
      [summaryZone1, summaryZone2],
    );

    expect(realHarness.fixture.nativeElement.querySelector('.map-action-toolbar')).toBeNull();
    expect(
      realHarness.fixture.nativeElement.querySelector('[data-testid="map-toolbar-quick-edit-btn"]'),
    ).toBeNull();
    realComponent.onStartEditZone();
    realHarness.detectChanges();
    expect(realComponent.zoneCoordinator.mode()).toBe('EDIT');
    expect(realComponent.activeMapMode()).toBe('modify');
    expect(realComponent.isPanelOpen()).toBe(true);

    // Verify stale localZoneMapMode resets on re-entering edit
    realComponent.onMapModeChange('draw-hole');
    expect(realComponent.activeMapMode()).toBe('draw-hole');
    realComponent.onCancelZone();
    realComponent.onStartEditZone();
    realHarness.detectChanges();
    expect(realComponent.zoneCoordinator.mode()).toBe('EDIT');
    expect(realComponent.activeMapMode()).toBe('modify');
    expect(realComponent.isPanelOpen()).toBe(true);

    // 3. Save edited zone and assert toast
    realComponent.onZoneNameChange('Zone One Edited');
    const editedZone1: ZoneDto = {
      ...summaryZone1,
      zoneName: 'Zone One Edited',
      rowVersion: 'VER-Z1-2=',
    };
    const saveZonePromise = realComponent.onSaveZone();
    await awaitAndFlushMutation(
      'PUT',
      `/api/orchards/${summaryOrchardId}/zones/zone-1`,
      editedZone1,
    );
    await settleAsyncWithFlush(saveZonePromise, [editedZone1, summaryZone2]);
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: 'Zone updated successfully.',
      }),
    );

    // 4. Delete zone and assert toast
    toastSpy.mockClear();
    const deleteZonePromise = realComponent.onDeleteZone();
    await awaitAndFlushMutation('DELETE', `/api/orchards/${summaryOrchardId}/zones/zone-1`, null);
    await settleAsyncWithFlush(deleteZonePromise, [summaryZone2]);
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: 'Zone deleted successfully.',
      }),
    );
  });
});
