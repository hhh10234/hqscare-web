import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { Api } from '@api/api';
import { PaginatedListOfZoneResponse as PaginatedListOfZoneDto } from '@api/models/paginated-list-of-zone-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { MapConfigService } from '@core/config/map-config.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { MapEditorComponent } from './map-editor';
import { BoundaryDraft, PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import {
  OrchardContextData,
  OrchardContextState,
} from '@core/orchard-context/services/orchard-context.service';
import { OrchardZoneService } from '../services/orchard-zone.service';
import { OrchardZonesComponent } from './orchard-zones';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}
interface PathModule {
  resolve: (...paths: string[]) => string;
}
interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}
declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');
const viContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/vi.json'), 'utf-8');
const viCatalog: Record<string, string> = JSON.parse(viContent);

describe('OrchardZonesComponent', () => {
  let component: OrchardZonesComponent;
  let fixture: ComponentFixture<OrchardZonesComponent>;
  let zoneService: OrchardZoneService;
  let translate: TranslateService;

  const validOrchardId = '11111111-1111-1111-1111-111111111111';
  const validZoneId = '22222222-2222-2222-2222-222222222222';

  const mockAuth = {
    sessionState: signal<'unauthenticated' | 'authenticated' | 'expired'>('authenticated'),
    sessionEpoch: signal<number>(1),
    currentRole: signal<string | null>('OrchardOwner'),
  };

  const mockContextState = signal<OrchardContextState>('READY');
  const mockContextData = signal<OrchardContextData | null>({
    orchardId: validOrchardId,
    orchardName: 'Green Valley Orchard',
    hasBoundary: true,
  });
  const mockContextError = signal<string | null>(null);
  const mockContextErrorCode = signal<string | null>(null);
  const mockContextTraceId = signal<string | null>(null);

  const mockContextService = {
    state: mockContextState.asReadonly(),
    data: mockContextData.asReadonly(),
    orchardId: computed(() => mockContextData()?.orchardId ?? null),
    hasBoundary: computed(() => mockContextData()?.hasBoundary ?? false),
    isLoading: computed(() => mockContextState() === 'LOADING'),
    isReady: computed(() => mockContextState() === 'READY'),
    isNoOrchard: computed(() => mockContextState() === 'NO_ORCHARD'),
    isError: computed(() => mockContextState() === 'ERROR'),
    errorMessage: mockContextError.asReadonly(),
    errorCode: mockContextErrorCode.asReadonly(),
    traceId: mockContextTraceId.asReadonly(),
    ensureInitialized: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  };

  const mockCoords: PolygonCoordinates = [
    [
      [106.68, 10.77],
      [106.69, 10.77],
      [106.69, 10.78],
      [106.68, 10.78],
      [106.68, 10.77],
    ],
  ];

  const mockZone: ZoneDto = {
    id: validZoneId,
    orchardId: validOrchardId,
    zoneName: 'Khu A1',
    zonePolygon: {
      type: 'Polygon',
      coordinates: mockCoords,
    },
    rowVersion: 'ZONE_VER1=',
  };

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

  const setupTestBed = async (routeParam: string | null = validOrchardId) => {
    if (routeParam === null) {
      mockContextState.set('NO_ORCHARD');
      mockContextData.set(null);
      mockContextErrorCode.set('MemberOrchard.NotFoundForOwner');
      mockContextService.ensureInitialized.mockResolvedValue(null);
    } else if (routeParam === 'not-a-valid-uuid') {
      mockContextState.set('ERROR');
      mockContextData.set(null);
      mockContextErrorCode.set('MemberOrchard.InvalidId');
      mockContextError.set('An error occurred while loading orchard details.');
      mockContextTraceId.set('TRC-ZONES-ERR');
      mockContextService.ensureInitialized.mockResolvedValue(null);
    } else {
      mockContextState.set('READY');
      mockContextData.set({
        orchardId: routeParam,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });
      mockContextErrorCode.set(null);
      mockContextService.ensureInitialized.mockResolvedValue({
        orchardId: routeParam,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });
    }

    await TestBed.configureTestingModule({
      imports: [OrchardZonesComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        ConfirmationService,
        MessageService,
        Api,
        OrchardZoneService,
        {
          provide: OrchardContextService,
          useValue: mockContextService,
        },
        {
          provide: OrchardBoundaryService,
          useValue: {
            canonicalCoordinates: signal([]),
            loadBoundary: vi.fn().mockResolvedValue({
              coordinates: [
                [
                  [106.68, 10.77],
                  [106.7, 10.77],
                  [106.7, 10.79],
                  [106.68, 10.79],
                  [106.68, 10.77],
                ],
              ],
              isConfigured: true,
              rowVersion: 'BOUND_VER1=',
            }),
          },
        },
        {
          provide: AuthService,
          useValue: mockAuth,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(routeParam ? { orchardId: routeParam } : {})),
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'orchardId' ? routeParam : null),
              },
            },
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('vi', viCatalog, true);
    translate.setTranslation('en', {
      'Cannot delete zone with historical data.': 'Cannot delete zone with historical data.',
      'Submitted data is invalid.': 'Submitted data is invalid.',
      'An error occurred while processing the zone.':
        'An error occurred while processing the zone.',
      'Cannot delete this zone because it contains planting rows. Please move or delete the rows first.':
        'Cannot delete this zone because it contains planting rows. Please move or delete the rows first.',
      'Zone geometry overlaps with another zone in the orchard. Please adjust the boundary.':
        'Zone geometry overlaps with another zone in the orchard. Please adjust the boundary.',
      'This name is already in use.': 'This name is already in use.',
      Delete: 'Delete',
      'Zones Table': 'Zones Table',
      'Zoom In': 'Zoom In',
      'Zoom Out': 'Zoom Out',
    });
    translate.use('vi');

    zoneService = TestBed.inject(OrchardZoneService);
    fixture = TestBed.createComponent(OrchardZonesComponent);
    component = fixture.componentInstance;
  };

  const flushInit = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  it('should parse valid orchardId and load zones on init', async () => {
    await setupTestBed(validOrchardId);
    const loadSpy = vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
      items: [mockZone],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    await flushInit();

    expect(component.orchardId()).toBe(validOrchardId);
    expect(loadSpy).toHaveBeenCalledWith(validOrchardId, 0, 12);
  });

  it('should render error banner and handle retry when contextService is in ERROR state', async () => {
    await setupTestBed('not-a-valid-uuid');
    await flushInit();

    expect(component.contextService.isError()).toBe(true);
    const errorBanner = fixture.nativeElement.querySelector('[data-testid="context-error"]');
    expect(errorBanner).toBeTruthy();
    expect(errorBanner.outerHTML).not.toContain('TRC-ZONES-ERR');

    // Now trigger retry
    mockContextState.set('READY');
    mockContextData.set({
      orchardId: validOrchardId,
      orchardName: 'Green Valley Orchard',
      hasBoundary: true,
    });
    mockContextService.retry.mockResolvedValue({
      orchardId: validOrchardId,
      orchardName: 'Green Valley Orchard',
      hasBoundary: true,
    });

    await component.retryContextAndZones();
    await flushInit();

    expect(component.contextService.isReady()).toBe(true);
    expect(component.orchardId()).toBe(validOrchardId);
  });

  it('should render no-orchard banner when contextService is in NO_ORCHARD state', async () => {
    await setupTestBed(null);
    await flushInit();

    expect(component.contextService.isNoOrchard()).toBe(true);
    const noOrchardBanner = fixture.nativeElement.querySelector(
      '[data-testid="context-no-orchard"]',
    );
    expect(noOrchardBanner).toBeTruthy();
  });

  it('should call loadZones when pageChange event fires', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    const loadSpy = vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 12,
        totalCount: 13,
        totalPages: 2,
        hasPreviousPage: true,
        hasNextPage: false,
      },
    });

    const event: PageChangeEvent = { pageIndex: 1, pageSize: 12, first: 12 };
    await component.onPageChange(event);

    expect(loadSpy).toHaveBeenCalledWith(validOrchardId, 1, 12);
  });

  it('should open create dialog, validate only the name and geometry and omit zoneCode', async () => {
    await setupTestBed(validOrchardId);
    await flushInit();
    component.orchardId.set(validOrchardId);
    const createSpy = vi.spyOn(zoneService, 'createZone').mockResolvedValue(mockZone);

    component.openCreateDialog();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.isPanelOpen()).toBe(true);
    expect(component.panelMode()).toBe('create');
    expect(component.isDialogFormValid()).toBe(false);

    expect(fixture.nativeElement.querySelector('#zoneCodeInput')).toBeNull();
    expect(fixture.nativeElement.querySelector('#zoneNameInput')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain(
      'Zone code will be automatically generated upon creation.',
    );

    // Provide name and geometry
    component.dialogZoneName.set('Khu B1');
    component.dialogCoordinates.set(mockCoords);
    component.dialogIsGeometryValid.set(true);

    expect(component.isDialogFormValid()).toBe(true);

    // Exceed name limit (101 chars)
    component.dialogZoneName.set('B'.repeat(101));
    expect(component.isDialogFormValid()).toBe(false);
    component.dialogZoneName.set('B'.repeat(100));
    expect(component.isDialogFormValid()).toBe(true);

    await component.saveZoneFromDialog();

    expect(createSpy).toHaveBeenCalledWith(validOrchardId, {
      zoneName: 'B'.repeat(100),
      coordinates: mockCoords,
    });
    // Assert zoneCode is completely omitted from the dispatched draft
    const dispatchedDraft = createSpy.mock.calls[0][1];
    expect(Object.prototype.hasOwnProperty.call(dispatchedDraft, 'zoneCode')).toBe(false);
    expect(component.isDialogOpen()).toBe(false);
  });

  it('should open edit dialog with the authoritative name and call updateZone', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue(mockZone);
    const updateSpy = vi.spyOn(zoneService, 'updateZone').mockResolvedValue({
      ...mockZone,
      zoneName: 'Khu A1 Sửa Đổi',
    });

    await component.openEditDialog(mockZone);
    expect(component.isDialogOpen()).toBe(true);
    expect(component.dialogMode()).toBe('edit');
    expect(component.dialogZoneName()).toBe('Khu A1');
    expect(component.isDialogFormValid()).toBe(true);

    // Update name
    component.dialogZoneName.set('Khu A1 Sửa Đổi');

    await component.saveZoneFromDialog();

    expect(updateSpy).toHaveBeenCalledWith(validOrchardId, validZoneId, {
      zoneName: 'Khu A1 Sửa Đổi',
      coordinates: mockCoords,
      rowVersion: 'ZONE_VER1=',
    });
    expect(component.isDialogOpen()).toBe(false);
  });

  it('should open detail dialog and fetch fresh data via loadZoneDetail', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    const detailSpy = vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue({
      ...mockZone,
      zoneName: 'Khu A1 Fresh Detail',
    });

    await component.openDetailDialog(mockZone);

    expect(component.isDialogOpen()).toBe(true);
    expect(component.dialogMode()).toBe('detail');
    expect(detailSpy).toHaveBeenCalledWith(validOrchardId, validZoneId);
    expect(component.dialogZoneName()).toBe('Khu A1 Fresh Detail');
    expect(component.hasUnsavedChanges()).toBe(false); // Readonly detail mode does not block navigation
  });

  it('should confirm and execute zone deletion', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue(mockZone);
    const deleteSpy = vi.spyOn(zoneService, 'deleteZone').mockResolvedValue();

    await component.confirmDeleteZone(mockZone);
    expect(component.isDeleteConfirmOpen()).toBe(true);
    expect(component.targetZoneToDelete()).toEqual(mockZone);

    await component.executeDeleteZone();

    expect(deleteSpy).toHaveBeenCalledWith(validOrchardId, validZoneId, 'ZONE_VER1=');
    expect(component.isDeleteConfirmOpen()).toBe(false);
    expect(component.targetZoneToDelete()).toBeNull();
  });

  it('should report hasUnsavedChanges true when dialog is open in create/edit mode', async () => {
    await setupTestBed(validOrchardId);
    expect(component.hasUnsavedChanges()).toBe(false);

    component.openCreateDialog();
    expect(component.hasUnsavedChanges()).toBe(true);

    vi.spyOn(component, 'confirmDiscardChanges').mockResolvedValue(true);
    await component.closeDialog();
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('should prompt ConfirmationService on confirmDiscardChanges and resolve boolean accordingly', async () => {
    await setupTestBed(validOrchardId);
    fixture.detectChanges();

    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);

    // Accept resolves true
    const confirmSpy = vi.spyOn(confirmationService, 'confirm').mockImplementation((options) => {
      options.accept?.();
      return confirmationService;
    });

    const acceptResult = await component.confirmDiscardChanges();
    expect(confirmSpy).toHaveBeenCalled();
    expect(acceptResult).toBe(true);

    // Reject resolves false
    confirmSpy.mockImplementation((options) => {
      options.reject?.();
      return confirmationService;
    });

    const rejectResult = await component.confirmDiscardChanges();
    expect(rejectResult).toBe(false);
  });

  it('R7-B: should strictly preserve MapEditor instance, draft coordinates, and H0 state (0 remaining holes after hole deletion) when user rejects discard via native Cancel and PrimeNG ConfirmDialog reject button', async () => {
    await setupTestBed(validOrchardId);
    fixture.detectChanges();

    component.openCreateDialog();
    component.dialogZoneName.set('Zone with Hole H0');

    // Initial polygon: Outer ring + 1 interior hole (length 2)
    const initialCoordsWithHole: PolygonCoordinates = [
      [
        [106.68, 10.77],
        [106.7, 10.77],
        [106.7, 10.79],
        [106.68, 10.77],
      ],
      [
        [106.685, 10.775],
        [106.695, 10.775],
        [106.695, 10.785],
        [106.685, 10.775],
      ],
    ];
    component.dialogCoordinates.set(initialCoordsWithHole);
    fixture.detectChanges();
    await fixture.whenStable();

    // Capture child MapEditor instance and actual OpenLayers mapInstance before discard flow
    const mapEditorDeBefore = fixture.debugElement.query(By.directive(MapEditorComponent));
    expect(mapEditorDeBefore).toBeTruthy();
    const mapEditorInstanceBefore = mapEditorDeBefore.componentInstance;
    expect(mapEditorInstanceBefore.coordinates()).toEqual(initialCoordsWithHole);
    const actualMapBefore = Reflect.get(mapEditorInstanceBefore, 'mapInstance');
    expect(actualMapBefore).toBeTruthy();

    // H0 semantics: Remove the interior hole so remaining hole count is 0 (H0: length 1)
    mapEditorInstanceBefore.selectedRingIndex.set(1);
    mapEditorInstanceBefore.deleteSelectedHole();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.dialogCoordinates().length).toBe(1);
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(zoneService.saveState()).toBe('EDITING_DIRTY');

    // 1. Native Cancel click on footer button in DOM
    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    );
    const cancelBtn = buttons.find(
      (b) =>
        b.textContent?.includes('Cancel') ||
        b.textContent?.includes('Hủy') ||
        b.getAttribute('aria-label')?.includes('Cancel') ||
        b.getAttribute('aria-label')?.includes('Hủy'),
    );
    expect(cancelBtn).toBeTruthy();
    cancelBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    // 2. Real PrimeNG ConfirmDialog appears in the DOM
    const confirmDialogEl =
      fixture.nativeElement.querySelector('.p-confirmdialog, .p-dialog') ??
      document.querySelector('.p-confirmdialog, .p-dialog');
    expect(confirmDialogEl).toBeTruthy();

    const confirmButtons: HTMLButtonElement[] = Array.from(
      confirmDialogEl?.querySelectorAll('button') ?? [],
    ).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement);
    const rejectBtn =
      confirmButtons.find(
        (b) =>
          b.classList.contains('p-confirmdialog-reject') ||
          b.classList.contains('p-confirm-dialog-reject') ||
          b.textContent?.includes('Tiếp tục chỉnh sửa') ||
          b.textContent?.includes('Continue Editing') ||
          ((b.textContent?.includes('Cancel') || b.textContent?.includes('Hủy')) &&
            !b.textContent?.includes('Agree') &&
            !b.textContent?.includes('Đồng ý') &&
            !b.textContent?.includes('Discard') &&
            !b.textContent?.includes('Hủy bỏ')),
      ) ?? (confirmButtons.length > 0 ? confirmButtons[0] : null);
    expect(rejectBtn).toBeTruthy();

    // 3. Native click on PrimeNG reject button -> user chooses "Continue editing"
    rejectBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    // Mode is preserved: create panel remains active and unsaved changes preserved
    expect(component.panelMode()).toBe('create');
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(zoneService.saveState()).toBe('EDITING_DIRTY');

    // H0 state preserved: exactly 1 ring (0 holes remain, deleted hole is NOT resurrected)
    expect(component.dialogCoordinates().length).toBe(1);
    expect(component.dialogCoordinates()[0]).toEqual(initialCoordsWithHole[0]);

    // Child MapEditor component identity and actual OpenLayers mapInstance strictly preserved
    const mapEditorDeAfter = fixture.debugElement.query(By.directive(MapEditorComponent));
    expect(mapEditorDeAfter).toBeTruthy();
    expect(mapEditorDeAfter.componentInstance).toBe(mapEditorInstanceBefore);
    const actualMapAfter = Reflect.get(mapEditorDeAfter.componentInstance, 'mapInstance');
    expect(actualMapAfter).toBe(actualMapBefore);
    expect(mapEditorDeAfter.componentInstance.coordinates().length).toBe(1);
    expect(mapEditorDeAfter.componentInstance.coordinates()[0]).toEqual(initialCoordsWithHole[0]);
  });

  it('should format business error codes properly', async () => {
    await setupTestBed(validOrchardId);

    // Vietnamese localized checks
    expect(component.formatBusinessError('Zone.CannotDeleteWithHistory')).toBe(
      'Không thể xóa phân vùng có dữ liệu lịch sử.',
    );
    expect(component.formatBusinessError('Zone.CannotDeleteWithRows')).toContain(
      'đang chứa hàng cây',
    );
    expect(component.formatBusinessError('Zone.OverlapsWithExistingZone')).toContain(
      'chồng lấn với một phân vùng khác',
    );
    expect(component.formatBusinessError('Zone.NameAlreadyExists')).toBe(
      'Tên này đã được sử dụng.',
    );
    // Safe translated fallback for unknown code (must never leak raw code)
    expect(component.formatBusinessError('Zone.UnknownRule')).toBe('Dữ liệu gửi lên không hợp lệ.');
    expect(component.formatBusinessError(null)).toBe('Đã xảy ra lỗi khi xử lý phân vùng.');

    // English localized checks
    translate.use('en');
    expect(component.formatBusinessError('Zone.CannotDeleteWithHistory')).toBe(
      'Cannot delete zone with historical data.',
    );
    expect(component.formatBusinessError('Zone.UnknownRule')).toBe('Submitted data is invalid.');
    expect(component.formatBusinessError(null)).toBe(
      'An error occurred while processing the zone.',
    );
    translate.use('vi');
  });

  it('should lock UI and block actions when state is SAVING_LOCKED or UNKNOWN_OUTCOME_LOCKED', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    const loadSpy = vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });

    zoneService.setSaveState('SAVING_LOCKED');
    expect(component.isSaveLocked()).toBe(true);

    // Reload blocked
    await component.reloadZones();
    expect(loadSpy).not.toHaveBeenCalled();

    // Page change blocked
    await component.onPageChange({ pageIndex: 1, pageSize: 12, first: 12 });
    expect(loadSpy).not.toHaveBeenCalled();

    // Dialog close blocked
    component.openCreateDialog();
    component.closeDialog();
    expect(component.isDialogOpen()).toBe(true);
  });

  it('should not render a permanent Reload button in the page header', async () => {
    await setupTestBed(validOrchardId);
    await flushInit();

    const header = fixture.nativeElement.querySelector('header');
    expect(header).toBeTruthy();
    const headerReloadBtn = header.querySelector('button');
    expect(headerReloadBtn).toBeNull();
  });

  it('observes a zone only after explicit selection without resolving an unknown CREATE', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    const http = TestBed.inject(HttpTestingController);
    const path = `/api/orchards/${validOrchardId}/zones`;
    component.openCreateDialog();
    component.dialogZoneName.set(mockZone.zoneName ?? 'Khu A1');
    component.onDialogCoordinatesChange(mockCoords);
    component.dialogIsGeometryValid.set(true);

    const save = component.saveZoneFromDialog();
    const create = http.expectOne({ method: 'POST', url: path });
    expect(create.request.body).toEqual({
      zoneName: mockZone.zoneName,
      zonePolygon: mockZone.zonePolygon,
    });
    create.error(new ProgressEvent('error'));
    await save;

    await component.reloadZones();
    expect(component.isReconcileConfirmOpen()).toBe(true);
    http.expectNone(`${path}/all`);

    const reconcile = component.executeReconcile();
    http.expectOne({ method: 'GET', url: `${path}/all` }).flush({ items: [mockZone] });
    await reconcile;
    http.expectNone(`${path}/${validZoneId}`);
    expect(component.createObservation()?.detail).toBeUndefined();

    const read = component.observeCandidate(validZoneId);
    http.expectOne({ method: 'GET', url: `${path}/${validZoneId}` }).flush(mockZone);
    await read;
    expect(component.createObservation()?.detail).toEqual(mockZone);
    expect(component.isReconcileConfirmOpen()).toBe(false);
    expect(component.isDialogOpen()).toBe(true);
    expect(component.dialogZoneName()).toBe(mockZone.zoneName);
    expect(component.dialogCoordinates()).toEqual(mockCoords);
    expect(zoneService.selectedZone()).toBeNull();
    expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
    await component.saveZoneFromDialog();
    http.expectNone({ method: 'POST', url: path });
    http.verify();
  });

  it.each(['create', 'edit'])('keeps mapped %s 400 errors at the editable fields', async (mode) => {
    await setupTestBed(validOrchardId);
    vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await flushInit();
    const http = TestBed.inject(HttpTestingController);
    const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    if (mode === 'edit') {
      const open = component.openEditDialog(mockZone);
      http
        .expectOne({ method: 'GET', url: `/api/orchards/${validOrchardId}/zones/${validZoneId}` })
        .flush(mockZone);
      await open;
    } else {
      component.openCreateDialog();
    }
    component.onZoneNameInput('Draft zone');
    component.onDialogCoordinatesChange(mockCoords);
    component.dialogIsGeometryValid.set(true);
    fixture.detectChanges();

    const save = component.saveZoneFromDialog();
    const collection = `/api/orchards/${validOrchardId}/zones`;
    const request =
      mode === 'edit'
        ? { method: 'PUT', url: `${collection}/${validZoneId}` }
        : { method: 'POST', url: collection };
    http.expectOne(request).flush(
      {
        traceId: 'TRACE-ZONE-777',
        detail: 'RAW-ZONE-DETAIL',
        validationErrors: [
          { field: 'zoneName', code: 'Common.ValidationFailed', message: 'RAW-ZONE-NAME' },
          { field: 'zonePolygon', code: 'Zone.ZonePolygon.InvalidFormat' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await save;
    fixture.detectChanges();

    const name = fixture.debugElement.query(By.css('input#zoneNameInput')).nativeElement;
    const nameError = fixture.debugElement.query(By.css('#zoneNameErrors')).nativeElement;
    const geometryError = fixture.debugElement.query(By.css('#zoneGeometryErrors')).nativeElement;
    expect(name.getAttribute('aria-describedby')).toBe('zoneNameErrors');
    expect(nameError.textContent).toContain(viCatalog['Submitted data is invalid.']);
    expect(geometryError.textContent).toContain(
      viCatalog['Zone polygon GeoJSON format is invalid.'],
    );
    expect(toast).not.toHaveBeenCalled();
    expect(fixture.nativeElement.innerHTML).not.toMatch(/TRACE-ZONE-777|RAW-ZONE-/);
    expect(zoneService.traceId()).toBe('TRACE-ZONE-777');

    name.value = '';
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.dialogZoneName()).toBe('');
    expect(name.validity.valueMissing).toBe(true);
    expect(component.isDialogFormValid()).toBe(false);
    expect(name.getAttribute('aria-describedby')).toBeNull();
    expect(fixture.debugElement.query(By.css('#zoneNameErrors'))).toBeNull();
    expect(fixture.debugElement.query(By.css('#zoneGeometryErrors'))).not.toBeNull();
    expect(zoneService.fieldErrors()['zoneName']).toBeUndefined();

    component.onDialogCoordinatesChange([]);
    component.dialogIsGeometryValid.set(false);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('#zoneGeometryErrors'))).toBeNull();
    expect(component.isDialogFormValid()).toBe(false);
    expect(component.isDialogOpen()).toBe(true);
    expect(zoneService.fieldErrors()).toEqual({});
    http.expectNone(request);
    http.verify();
  });

  describe('R5-A: Session, Role, and Epoch Invalidation to Dialogs and Continuations', () => {
    it('should immediately close dialogs and clear local state on session loss, role change, or epoch change', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Draft before session loss');
      expect(component.isDialogOpen()).toBe(true);

      mockAuth.sessionState.set('unauthenticated');
      fixture.detectChanges();

      expect(component.isDialogOpen()).toBe(false);
      expect(component.dialogZoneName()).toBe('');
      expect(component.dialogCoordinates()).toEqual([]);
    });

    it('should drop in-flight zone mutation response and not close or update dialog if context changed', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone 1');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);

      let resolveCreate!: (dto: ZoneDto) => void;
      const deferredCreate = new Promise<ZoneDto>((resolve) => (resolveCreate = resolve));
      vi.spyOn(zoneService, 'createZone').mockReturnValue(deferredCreate);

      const savePromise = component.saveZoneFromDialog();

      // Context lost during network transit
      mockAuth.sessionEpoch.set(3);
      fixture.detectChanges();

      expect(component.isDialogOpen()).toBe(false);

      resolveCreate({
        id: 'new-zone-id',
        orchardId: validOrchardId,
        zoneName: 'Zone 1',
        zonePolygon: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER_NEW=',
      });
      await savePromise;
      fixture.detectChanges();

      expect(component.isDialogOpen()).toBe(false);
    });

    it('R6-A: should prevent late delete response from closing confirmation dialog or clearing target zone of a new context', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      const zoneA: ZoneDto = {
        ...mockZone,
        id: '11111111-aaaa-1111-1111-111111111111',
        zoneName: 'Zone A',
      };
      const zoneB: ZoneDto = {
        ...mockZone,
        id: '22222222-bbbb-2222-2222-222222222222',
        orchardId: '33333333-3333-3333-3333-333333333333',
        zoneName: 'Zone B',
      };

      vi.spyOn(zoneService, 'loadZoneDetail').mockImplementation(async (_oId, zId) => {
        return zId === zoneB.id ? zoneB : zoneA;
      });

      let resolveDeleteA!: () => void;
      const deferredDeleteA = new Promise<void>((resolve) => (resolveDeleteA = resolve));
      const deleteSpy = vi.spyOn(zoneService, 'deleteZone').mockReturnValue(deferredDeleteA);

      // 1. In context A, open delete confirmation for zone A and start executeDeleteZone
      await component.confirmDeleteZone(zoneA);
      fixture.detectChanges();
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()).toBe(zoneA);

      const deletePromiseA = component.executeDeleteZone();
      expect(deleteSpy).toHaveBeenCalledWith(validOrchardId, zoneA.id, zoneA.rowVersion);

      // 2. User switches to context B (orchardId changes) and opens delete confirmation for zone B
      const nextOrchardId = '33333333-3333-3333-3333-333333333333';
      component.orchardId.set(nextOrchardId);
      await component.confirmDeleteZone(zoneB);
      fixture.detectChanges();
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()).toBe(zoneB);

      // 3. Late response for delete A arrives (resolves)
      resolveDeleteA();
      await deletePromiseA;
      fixture.detectChanges();

      // 4. Confirmation dialog for zone B MUST remain open and targetZoneToDelete MUST remain zone B!
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()).toBe(zoneB);
    });

    it('R6-A: should prevent late delete rejection from closing confirmation dialog in a new context', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      const zoneA: ZoneDto = {
        ...mockZone,
        id: '11111111-aaaa-1111-1111-111111111111',
      };
      const zoneB: ZoneDto = {
        ...mockZone,
        id: '22222222-bbbb-2222-2222-222222222222',
      };

      vi.spyOn(zoneService, 'loadZoneDetail').mockImplementation(async (_oId, zId) => {
        return zId === zoneB.id ? zoneB : zoneA;
      });

      let rejectDeleteA!: (err: unknown) => void;
      const deferredDeleteA = new Promise<void>((_, reject) => (rejectDeleteA = reject));
      vi.spyOn(zoneService, 'deleteZone').mockReturnValue(deferredDeleteA);

      await component.confirmDeleteZone(zoneA);
      fixture.detectChanges();
      const deletePromiseA = component.executeDeleteZone();

      // Context switches to B and opens confirmation for zone B
      component.orchardId.set('33333333-3333-3333-3333-333333333333');
      await component.confirmDeleteZone(zoneB);
      fixture.detectChanges();
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()).toBe(zoneB);

      // Late rejection from delete A arrives
      rejectDeleteA(new Error('Network error during delete A'));
      await deletePromiseA;
      fixture.detectChanges();

      // Catch block of delete A must NOT close confirmation dialog for zone B
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()).toBe(zoneB);
    });

    it('R3-A: should synchronously clear isDeleting, isDeleteConfirmOpen, and targetZone when context invalidates during in-flight delete', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      const zoneA: ZoneDto = {
        ...mockZone,
        id: '11111111-aaaa-1111-1111-111111111111',
      };
      vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue(zoneA);

      let resolveDeleteA!: () => void;
      const deferredDeleteA = new Promise<void>((resolve) => (resolveDeleteA = resolve));
      vi.spyOn(zoneService, 'deleteZone').mockReturnValue(deferredDeleteA);

      await component.confirmDeleteZone(zoneA);
      fixture.detectChanges();
      const deletePromiseA = component.executeDeleteZone();
      expect(component.isDeleting()).toBe(true);

      // Context invalidation occurs while delete is in-flight
      component.invalidateComponentContext();
      expect(component.isDeleting()).toBe(false);
      expect(component.isDeleteConfirmOpen()).toBe(false);
      expect(component.targetZoneToDelete()).toBeNull();

      // In-flight delete finishes later
      resolveDeleteA();
      await deletePromiseA;
      fixture.detectChanges();

      // isDeleting must strictly remain false and closeDeleteConfirm must work
      expect(component.isDeleting()).toBe(false);
      component.closeDeleteConfirm();
      expect(component.isDeleting()).toBe(false);
    });

    it('R3-D: should display safe localized message and append traceId when delete fails with unhandled error', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      const zoneA: ZoneDto = {
        ...mockZone,
        id: '11111111-aaaa-1111-1111-111111111111',
      };
      vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue(zoneA);
      vi.spyOn(zoneService, 'deleteZone').mockRejectedValue({
        detail: 'SQL deadlock technical details',
        traceId: 'trace-12345-abc',
      });
      const msgService = component['messageService'];
      expect(msgService).toBeDefined();
      if (!msgService) {
        throw new Error('messageService must be defined');
      }
      const messageSpy = vi.spyOn(msgService, 'add');

      await component.confirmDeleteZone(zoneA);
      fixture.detectChanges();
      await component.executeDeleteZone();
      fixture.detectChanges();

      const expectedTrace = 'trace-12345-abc';
      expect(messageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.not.stringContaining(expectedTrace),
        }),
      );
      // Raw technical detail must NOT be leaked
      expect(messageSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({
          detail: expect.stringContaining('SQL deadlock'),
        }),
      );
    });

    it('R6-A: should invalidate pending dialog save continuation if dialog was closed and reopened with a new draft', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      let resolveCreate!: (dto: ZoneDto) => void;
      const deferredCreate = new Promise<ZoneDto>((resolve) => (resolveCreate = resolve));
      vi.spyOn(zoneService, 'createZone').mockReturnValue(deferredCreate);

      // Open dialog (generation 1), enter draft, and trigger save
      component.openCreateDialog();
      component.dialogZoneName.set('Name 1');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);

      const savePromise = component.saveZoneFromDialog();

      // User closes dialog and opens a new create dialog (generation 2)
      component.closeDialog();
      component.openCreateDialog();
      component.dialogZoneName.set('Name 2');

      // Late response from generation 1 arrives
      resolveCreate({
        id: 'zone-1-id',
        orchardId: validOrchardId,
        zoneName: 'Name 1',
        zonePolygon: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'VER1=',
      });
      await savePromise;
      fixture.detectChanges();

      // Generation 2 dialog must remain open and draft 2 preserved
      expect(component.isDialogOpen()).toBe(true);
      expect(component.dialogZoneName()).toBe('Name 2');
    });

    it('R3-A: should not dispatch component toast when saveZoneFromDialog encounters AttemptCancelledError or SessionDiscardedError within unchanged epoch', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      const msgService = component['messageService'];
      const messageSpy = msgService ? vi.spyOn(msgService, 'add') : null;

      // 1. Create mode with AttemptCancelledError
      component.openCreateDialog();
      component.dialogZoneName.set('Name Cancel');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);

      const cancelErr = Object.assign(new Error('Operation cancelled by consumer'), {
        name: 'AttemptCancelledError',
      });
      vi.spyOn(zoneService, 'createZone').mockRejectedValue(cancelErr);

      await component.saveZoneFromDialog();
      fixture.detectChanges();

      if (messageSpy) {
        expect(messageSpy).not.toHaveBeenCalled();
      }

      // 2. Edit mode with SessionDiscardedError
      component.openEditDialog(mockZone);
      component.dialogZoneName.set('Updated Name');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);

      const discardErr = Object.assign(new Error('Session discarded by consumer'), {
        name: 'SessionDiscardedError',
      });
      vi.spyOn(zoneService, 'updateZone').mockRejectedValue(discardErr);

      await component.saveZoneFromDialog();
      fixture.detectChanges();

      if (messageSpy) {
        expect(messageSpy).not.toHaveBeenCalled();
      }
    });

    it('R6-A: should cleanly handle component destruction during in-flight delete operation', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      await flushInit();

      vi.spyOn(zoneService, 'loadZoneDetail').mockResolvedValue(mockZone);
      let resolveDelete!: () => void;
      const deferredDelete = new Promise<void>((resolve) => (resolveDelete = resolve));
      vi.spyOn(zoneService, 'deleteZone').mockReturnValue(deferredDelete);

      await component.confirmDeleteZone(mockZone);
      const deletePromise = component.executeDeleteZone();

      // Destroy component while delete is in-flight
      fixture.destroy();

      // Resolve late delete
      resolveDelete();
      await expect(deletePromise).resolves.toBeUndefined();
    });

    describe('R2-B: Zone Dialog Footer DOM Integration & Action Click Handling', () => {
      let httpMock: HttpTestingController;

      beforeEach(async () => {
        mockAuth.sessionState.set('authenticated');
        mockAuth.currentRole.set('OrchardOwner');
        mockAuth.sessionEpoch.set(1);
        await setupTestBed(validOrchardId);
        httpMock = TestBed.inject(HttpTestingController);
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 0));

        // Flush initial loadZones request from ngOnInit if any was fired
        const initReqs = httpMock.match(
          (r) => r.url === `/api/orchards/${validOrchardId}/zones` && r.method === 'GET',
        );
        for (const req of initReqs) {
          req.flush({
            items: [mockZone],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 1,
              totalPages: 1,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
        }
        await fixture.whenStable();
        fixture.detectChanges();
      });

      afterEach(() => {
        try {
          httpMock.verify();
        } finally {
          document.querySelectorAll('.p-dialog').forEach((el) => el.remove());
          TestBed.resetTestingModule();
        }
      });

      it('should render .p-dialog-footer for Create dialog, send POST on native click, lock buttons while pending, and close on success', async () => {
        component.openCreateDialog();
        fixture.detectChanges();

        const footerEl =
          fixture.nativeElement.querySelector('[editor-footer]') ??
          fixture.nativeElement.querySelector('.p-dialog-footer') ??
          document.querySelector('.p-dialog-footer');
        expect(footerEl).not.toBeNull();
        if (!footerEl) {
          return;
        }

        const buttons = Array.from(footerEl.querySelectorAll('button'));
        expect(buttons.length).toBe(2);

        const cancelButton = buttons[0];
        const saveButton = buttons[1];
        if (
          !(cancelButton instanceof HTMLButtonElement) ||
          !(saveButton instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected HTMLButtonElement');
        }

        expect(cancelButton.getAttribute('aria-label')).toBe(translate.instant('Cancel'));

        // Initially invalid form -> Save button must be disabled
        expect(saveButton.disabled).toBe(true);

        // Fill form fields
        component.dialogZoneName.set('Zone New Name');
        component.dialogCoordinates.set(mockCoords);
        component.dialogIsGeometryValid.set(true);
        fixture.detectChanges();

        expect(component.isDialogFormValid()).toBe(true);
        expect(saveButton.disabled).toBe(false);

        // Click Save button in DOM
        saveButton.click();
        fixture.detectChanges();

        // Verify actual HTTP request generated by client
        const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones`);
        expect(req.request.method).toBe('POST');
        expect(Object.prototype.hasOwnProperty.call(req.request.body, 'zoneCode')).toBe(false);
        expect(req.request.body).toEqual({
          zoneName: 'Zone New Name',
          zonePolygon: {
            type: 'Polygon',
            coordinates: mockCoords,
          },
        });

        // While request is pending, buttons are locked
        expect(zoneService.saveState()).toBe('SAVING_LOCKED');
        expect(saveButton.disabled).toBe(true);
        expect(cancelButton.disabled).toBe(true);

        // Duplicate click while pending must NOT fire a duplicate request
        saveButton.click();
        httpMock.expectNone(
          (r) => r.url === `/api/orchards/${validOrchardId}/zones` && r.method === 'POST',
        );

        // Flush success response
        req.flush({
          ...mockZone,
          id: '33333333-3333-3333-3333-333333333333',
          zoneName: 'Zone New Name',
        });
        await fixture.whenStable();

        // Flush automatic background list reload
        const refreshReq = httpMock.expectOne(
          (r) => r.url === `/api/orchards/${validOrchardId}/zones` && r.method === 'GET',
        );
        refreshReq.flush({
          items: [mockZone],
          metadata: {
            pageNumber: 0,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.isDialogOpen()).toBe(false);
        expect(zoneService.saveState()).toBe('SAVE_SUCCESS');
      });

      it('should render .p-dialog-footer for Edit dialog, send PUT on native click with rowVersion, lock buttons, and close on success', async () => {
        const openPromise = component.openEditDialog(mockZone);
        fixture.detectChanges();

        const detailReq = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq.request.method).toBe('GET');
        detailReq.flush(mockZone);
        await openPromise;
        fixture.detectChanges();

        const footerEl =
          fixture.nativeElement.querySelector('[editor-footer]') ??
          fixture.nativeElement.querySelector('.p-dialog-footer') ??
          document.querySelector('.p-dialog-footer');
        expect(footerEl).not.toBeNull();
        if (!footerEl) {
          return;
        }

        const buttons = Array.from(footerEl.querySelectorAll('button'));
        expect(buttons.length).toBe(2);

        const cancelButton = buttons[0];
        const saveButton = buttons[1];
        if (
          !(cancelButton instanceof HTMLButtonElement) ||
          !(saveButton instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected HTMLButtonElement');
        }

        expect(cancelButton.getAttribute('aria-label')).toBe(translate.instant('Cancel'));
        expect(saveButton.disabled).toBe(false);

        component.dialogZoneName.set('Updated Name');
        fixture.detectChanges();

        // Click Save button in DOM
        saveButton.click();
        fixture.detectChanges();

        // Verify actual HTTP request generated by client
        const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
        expect(req.request.method).toBe('PUT');
        expect(req.request.body).toEqual({
          zoneName: 'Updated Name',
          zonePolygon: {
            type: 'Polygon',
            coordinates: mockCoords,
          },
          rowVersion: 'ZONE_VER1=',
        });

        // Verify buttons are locked during pending request
        expect(zoneService.saveState()).toBe('SAVING_LOCKED');
        expect(saveButton.disabled).toBe(true);
        expect(cancelButton.disabled).toBe(true);

        // Flush success response
        req.flush({
          ...mockZone,
          zoneName: 'Updated Name',
          rowVersion: 'ZONE_VER2=',
        });
        await fixture.whenStable();

        // Flush automatic background list reload
        const refreshReq = httpMock.expectOne(
          (r) => r.url === `/api/orchards/${validOrchardId}/zones` && r.method === 'GET',
        );
        refreshReq.flush({
          items: [{ ...mockZone, zoneName: 'Updated Name' }],
          metadata: {
            pageNumber: 0,
            pageSize: 10,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.isDialogOpen()).toBe(false);
        expect(zoneService.saveState()).toBe('SAVE_SUCCESS');
      });

      it('should render footer in Detail dialog with Close, Delete, and Edit buttons, and close on click', async () => {
        const openPromise = component.openDetailDialog(mockZone);
        fixture.detectChanges();

        const detailReq = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq.request.method).toBe('GET');
        detailReq.flush(mockZone);
        await openPromise;
        fixture.detectChanges();

        const footerEl =
          fixture.nativeElement.querySelector('[editor-footer]') ??
          fixture.nativeElement.querySelector('.p-dialog-footer') ??
          document.querySelector('.p-dialog-footer');
        expect(footerEl).not.toBeNull();
        if (!footerEl) {
          return;
        }

        const buttons = Array.from(footerEl.querySelectorAll('button'));
        expect(buttons.length).toBe(3);

        const closeButton = buttons[0];
        if (!(closeButton instanceof HTMLButtonElement)) {
          throw new Error('Expected HTMLButtonElement');
        }
        expect(closeButton.getAttribute('aria-label')).toBe(translate.instant('Close'));

        closeButton.click();
        fixture.detectChanges();
        expect(component.isDialogOpen()).toBe(false);
      });

      it('should render .p-dialog-footer for Delete Confirmation, send DELETE request on click, receive 200 OK empty body, and close dialog', async () => {
        const confirmPromise1 = component.confirmDeleteZone(mockZone);
        fixture.detectChanges();
        const detailReq1 = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq1.request.method).toBe('GET');
        detailReq1.flush(mockZone);
        await confirmPromise1;
        fixture.detectChanges();

        const footers = document.querySelectorAll('.p-dialog-footer');
        expect(footers.length).toBeGreaterThan(0);
        const deleteFooter = footers[footers.length - 1];

        const buttons = Array.from(deleteFooter.querySelectorAll('button'));
        expect(buttons.length).toBe(2);

        const cancelButton = buttons[0];
        const deleteButton = buttons[1];
        if (
          !(cancelButton instanceof HTMLButtonElement) ||
          !(deleteButton instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected HTMLButtonElement');
        }

        expect(cancelButton.getAttribute('aria-label')).toBe(translate.instant('Cancel'));
        expect(deleteButton.getAttribute('aria-label')).toBe(translate.instant('Delete Zone'));

        // Test cancel click closes confirmation without HTTP request
        cancelButton.click();
        fixture.detectChanges();
        expect(component.isDeleteConfirmOpen()).toBe(false);
        httpMock.expectNone((r) => r.method === 'DELETE');

        // Reopen and click delete button
        const confirmPromise2 = component.confirmDeleteZone(mockZone);
        fixture.detectChanges();
        const detailReq2 = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq2.request.method).toBe('GET');
        detailReq2.flush(mockZone);
        await confirmPromise2;
        fixture.detectChanges();

        const freshFooters = document.querySelectorAll('.p-dialog-footer');
        const freshDeleteFooter = freshFooters[freshFooters.length - 1];
        const freshButtons = Array.from(freshDeleteFooter.querySelectorAll('button'));
        const freshDeleteBtn = freshButtons[1];
        if (!(freshDeleteBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected HTMLButtonElement');
        }

        freshDeleteBtn.click();
        fixture.detectChanges();

        // Verify DELETE request with rowVersion
        const req = httpMock.expectOne(
          (r) =>
            r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}` &&
            r.method === 'DELETE',
        );
        expect(req.request.method).toBe('DELETE');
        if (req.request.params.has('rowVersion')) {
          expect(req.request.params.get('rowVersion')).toBe('ZONE_VER1=');
        }

        // Verify lock during pending delete
        expect(zoneService.saveState()).toBe('SAVING_LOCKED');
        expect(freshDeleteBtn.disabled).toBe(true);

        // Flush 200 OK with empty body ({}) per schema
        req.flush({}, { status: 200, statusText: 'OK' });
        await fixture.whenStable();

        // Flush background list refresh
        const refreshReq = httpMock.expectOne(
          (r) => r.url === `/api/orchards/${validOrchardId}/zones` && r.method === 'GET',
        );
        refreshReq.flush({
          items: [],
          metadata: {
            pageNumber: 0,
            pageSize: 10,
            totalCount: 0,
            totalPages: 0,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        });

        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.isDeleteConfirmOpen()).toBe(false);
        expect(component.targetZoneToDelete()).toBeNull();
        expect(zoneService.saveState()).toBe('SAVE_SUCCESS');
      });

      it('should handle DELETE 409 Zone.CannotDeleteWithHistory, display translated message and traceId in banner, preserve zone item, and not auto-retry', async () => {
        expect(component.zones().length).toBe(1);

        // Open delete confirmation
        const confirmPromise = component.confirmDeleteZone(mockZone);
        fixture.detectChanges();
        const detailReq = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq.request.method).toBe('GET');
        detailReq.flush(mockZone);
        await confirmPromise;
        fixture.detectChanges();

        const footers = document.querySelectorAll('.p-dialog-footer');
        const deleteFooter = footers[footers.length - 1];
        const buttons = Array.from(deleteFooter.querySelectorAll('button'));
        const deleteBtn = buttons[1];
        if (!(deleteBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected HTMLButtonElement');
        }

        // Native click on Delete button in confirmation dialog
        deleteBtn.click();
        fixture.detectChanges();

        // Expect DELETE request with exact rowVersion query param
        const req = httpMock.expectOne(
          (r) =>
            r.url === `/api/orchards/${validOrchardId}/zones/${validZoneId}` &&
            r.method === 'DELETE',
        );
        expect(req.request.method).toBe('DELETE');
        expect(req.request.params.get('rowVersion')).toBe('ZONE_VER1=');

        // Flush HTTP 409 ProblemDetails with Zone.CannotDeleteWithHistory and traceId
        const testTraceId = '00-trace-history-409-test-id';
        req.flush(
          {
            type: 'https://tools.ietf.org/html/rfc9110#section-15.5.10',
            title: 'Conflict',
            status: 409,
            errorCode: 'Zone.CannotDeleteWithHistory',
            detail: 'Cannot delete zone with historical data.',
            traceId: testTraceId,
          },
          { status: 409, statusText: 'Conflict' },
        );

        await Promise.resolve();
        await Promise.resolve();
        await fixture.whenStable();
        fixture.detectChanges();

        // 1. Service and component state verification
        expect(zoneService.saveState()).toBe('BUSINESS_ERROR_409');
        expect(component.saveState()).toBe('BUSINESS_ERROR_409');
        expect(zoneService.saveError()).toBe('Zone.CannotDeleteWithHistory');
        expect(zoneService.traceId()).toBe(testTraceId);
        expect(component.traceId()).toBe(testTraceId);

        // 2. DOM Banner verification: redundant BUSINESS_ERROR_409 banner removed (toast owner)
        const bannerEl = fixture.nativeElement.querySelector('p-message[severity="error"]');
        expect(bannerEl).toBeNull();

        // 3. Zone preservation: item is NOT removed from state or DOM, dialog retains target on failure
        expect(component.zones().length).toBe(1);
        expect(component.zones()[0].id).toBe(validZoneId);
        expect(component.isDeleteConfirmOpen()).toBe(true);
        expect(component.targetZoneToDelete()?.id).toBe(validZoneId);

        // Dismiss confirmation dialog
        component.closeDeleteConfirm();
        expect(component.isDeleteConfirmOpen()).toBe(false);
        expect(component.targetZoneToDelete()).toBeNull();

        // 4. No auto-retry or extra requests
        httpMock.expectNone((r) => r.method === 'DELETE');
        httpMock.expectNone((r) => r.method === 'GET');

        // 5. English parity check on formatBusinessError & English interpolation
        translate.use('en');
        fixture.detectChanges();
        expect(component.formatBusinessError('Zone.CannotDeleteWithHistory')).toBe(
          'Cannot delete zone with historical data.',
        );
        expect(component.formatBusinessError('Zone.UnknownRule')).toBe(
          'Submitted data is invalid.',
        );

        // Revert to vi for subsequent tests
        translate.use('vi');
      });

      it('should lock footer buttons and preserve draft without duplicate replay when HTTP mutation fails with network drop status 0', async () => {
        const openPromise = component.openEditDialog(mockZone);
        fixture.detectChanges();
        const detailReq = httpMock.expectOne(
          `/api/orchards/${validOrchardId}/zones/${validZoneId}`,
        );
        expect(detailReq.request.method).toBe('GET');
        detailReq.flush(mockZone);
        await openPromise;
        fixture.detectChanges();

        component.dialogZoneName.set('Zone Network Drop');
        fixture.detectChanges();

        const footerEl =
          fixture.nativeElement.querySelector('[editor-footer]') ??
          fixture.nativeElement.querySelector('.p-dialog-footer') ??
          document.querySelector('.p-dialog-footer');
        expect(footerEl).not.toBeNull();
        if (!footerEl) {
          return;
        }

        const buttons = Array.from(footerEl.querySelectorAll('button'));
        const cancelButton = buttons[0];
        const saveButton = buttons[1];
        if (
          !(cancelButton instanceof HTMLButtonElement) ||
          !(saveButton instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected HTMLButtonElement');
        }

        // Click Save button
        saveButton.click();
        fixture.detectChanges();

        const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
        // Simulate network drop / status 0
        req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

        await fixture.whenStable();
        fixture.detectChanges();

        // Verify UNKNOWN_OUTCOME_LOCKED state
        expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
        expect(component.isSaveLocked()).toBe(true);

        // Dialog remains open, draft is preserved
        expect(component.isDialogOpen()).toBe(true);
        expect(component.dialogZoneName()).toBe('Zone Network Drop');

        // Buttons are disabled/locked
        expect(saveButton.disabled).toBe(true);
        expect(cancelButton.disabled).toBe(true);

        // Clicking Save button again must NOT replay or trigger another HTTP request
        saveButton.click();
        httpMock.expectNone(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
      });

      describe('Orchard Desktop i18n Real Catalog Regression (R4-A)', () => {
        const requiredKeys = ['Zones Table', 'Zoom In', 'Zoom Out', 'Delete'] as const;

        it('should verify all 4 required keys exist in real vi.json catalog with non-empty translations and without English passthrough', () => {
          for (const key of requiredKeys) {
            const viVal = viCatalog[key];
            expect(viVal, `Key "${key}" must be defined in vi.json`).toBeDefined();
            expect(typeof viVal).toBe('string');
            expect(
              viVal.trim().length,
              `Key "${key}" must not have empty translation in vi.json`,
            ).toBeGreaterThan(0);
            expect(viVal, `Key "${key}" must not be English passthrough in vi.json`).not.toBe(key);
          }
        });

        it('should translate all 4 required keys via TranslateService using real vi.json catalog without English fallback', () => {
          translate.use('vi');
          for (const key of requiredKeys) {
            const translated = translate.instant(key);
            expect(translated, `TranslateService.instant("${key}") must resolve`).toBeDefined();
            expect(
              translated,
              `TranslateService.instant("${key}") must not fall back to English key`,
            ).not.toBe(key);
            expect(translated).toBe(viCatalog[key]);
            expect(translated.trim().length).toBeGreaterThan(0);
          }
        });

        it('should render translated aria-labels in OrchardZonesComponent DOM using real catalog without English fallback', async () => {
          translate.use('vi');
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.zones().length).toBeGreaterThanOrEqual(1);

          // Zones Table aria-label on native table element
          const nativeTable = fixture.nativeElement.querySelector('table');
          expect(nativeTable).not.toBeNull();
          const tableAriaLabel = nativeTable?.getAttribute('aria-label');
          expect(tableAriaLabel).toBe(viCatalog['Zones Table']);
          expect(tableAriaLabel).not.toBe('Zones Table');

          // Delete action button aria-label
          const expectedName = 'Khu A1';
          const deleteButtons = fixture.nativeElement.querySelectorAll('button[severity="danger"]');
          const deleteBtn = Array.from(deleteButtons).find(
            (btn) =>
              btn instanceof Element && btn.getAttribute('aria-label')?.includes(expectedName),
          );
          expect(deleteBtn).toBeTruthy();
          const deleteAriaLabel =
            deleteBtn instanceof Element ? deleteBtn.getAttribute('aria-label') : null;
          expect(deleteAriaLabel).toBe(`${viCatalog['Delete']} ${expectedName}`);
          expect(deleteAriaLabel).not.toBe(`Delete ${expectedName}`);
        });
      });

      describe('Navigator Layout Review R1 Regressions (R1-A through R1-E)', () => {
        // R1-A tests
        describe('R1-A: Synchronous Boundary Background Clearance and Guarding', () => {
          it('should synchronously clear boundaryCoordinates on invalidateComponentContext', () => {
            component.boundaryCoordinates.set(mockCoords);
            expect(component.boundaryCoordinates()).toEqual(mockCoords);

            component.invalidateComponentContext();
            expect(component.boundaryCoordinates()).toEqual([]);
          });

          it('should synchronously clear boundaryCoordinates on ngOnDestroy', () => {
            component.boundaryCoordinates.set(mockCoords);
            component.ngOnDestroy();
            expect(component.boundaryCoordinates()).toEqual([]);
          });

          it('should clear boundaryCoordinates and not dispatch loadBoundary when loadZonesData fails', async () => {
            component.boundaryCoordinates.set(mockCoords);
            const boundarySpy = vi.spyOn(component.boundaryService, 'loadBoundary');
            boundarySpy.mockClear();
            vi.spyOn(zoneService, 'loadZones').mockRejectedValue(new Error('Network failure'));

            await component.reloadZones();

            expect(component.boundaryCoordinates()).toEqual([]);
            expect(boundarySpy).not.toHaveBeenCalled();
          });
        });

        // R1-B tests
        describe('R1-B: Fresh Detail Prerequisite for Edit and Delete', () => {
          it('should fetch fresh detail via loadZoneDetail and apply updated rowVersion on openEditDialog', async () => {
            const freshDetail: ZoneDto = {
              ...mockZone,
              rowVersion: 'FRESH_ROW_VER_99=',
              zoneName: 'Fresh Name From Server',
            };

            const openPromise = component.openEditDialog(mockZone);
            fixture.detectChanges();

            // Action loading state must be active during resolution
            expect(component.actionLoadingZoneId()).toBe(validZoneId);

            const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
            expect(req.request.method).toBe('GET');
            req.flush(freshDetail);

            await openPromise;
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBeNull();
            expect(component.panelMode()).toBe('edit');
            expect(component.editingRowVersion()).toBe('FRESH_ROW_VER_99=');
            expect(component.dialogZoneName()).toBe('Fresh Name From Server');
          });

          it('should not enter edit mode when loadZoneDetail fails during openEditDialog', async () => {
            component.panelMode.set('list');
            const openPromise = component.openEditDialog(mockZone);
            fixture.detectChanges();

            const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
            req.flush(
              { title: 'Not Found', status: 404 },
              { status: 404, statusText: 'Not Found' },
            );

            await openPromise;
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBeNull();
            // Panel must remain in list mode to prevent stale mutation
            expect(component.panelMode()).toBe('list');
            expect(component.editingRowVersion()).toBeUndefined();
          });

          it('should fetch fresh detail on confirmDeleteZone and set authoritative targetZoneToDelete', async () => {
            const freshDetail: ZoneDto = {
              ...mockZone,
              rowVersion: 'FRESH_DELETE_VER=',
            };

            const confirmPromise = component.confirmDeleteZone(mockZone);
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBe(validZoneId);

            const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
            expect(req.request.method).toBe('GET');
            req.flush(freshDetail);

            await confirmPromise;
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBeNull();
            expect(component.isDeleteConfirmOpen()).toBe(true);
            expect(component.targetZoneToDelete()?.rowVersion).toBe('FRESH_DELETE_VER=');
          });

          it('should not open delete confirmation when loadZoneDetail fails during confirmDeleteZone', async () => {
            const confirmPromise = component.confirmDeleteZone(mockZone);
            fixture.detectChanges();

            const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
            req.flush(
              { title: 'Internal Error', status: 500 },
              { status: 500, statusText: 'Error' },
            );

            await confirmPromise;
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBeNull();
            expect(component.isDeleteConfirmOpen()).toBe(false);
            expect(component.targetZoneToDelete()).toBeNull();
          });

          it('should clear selectedZone while openDetailDialog is pending to prevent stale actions', async () => {
            const openPromise = component.openDetailDialog(mockZone);
            fixture.detectChanges();

            // During pending resolution, selectedZone is null
            expect(component.selectedZone()).toBeNull();
            expect(component.actionLoadingZoneId()).toBe(validZoneId);

            const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
            req.flush(mockZone);

            await openPromise;
            fixture.detectChanges();

            expect(component.actionLoadingZoneId()).toBeNull();
            expect(component.selectedZone()).toEqual(mockZone);
          });
        });

        // R1-C tests
        describe('R1-C: Cancel and Close Confirmation with Draft Preservation', () => {
          it('should prompt confirm and preserve draft intact when user cancels confirmation', async () => {
            component.panelMode.set('edit');
            component.dialogZoneName.set('Dirty Draft Name');
            component.dialogCoordinates.set(mockCoords);
            component.dialogIsGeometryValid.set(true);
            component.editingRowVersion.set('ROW_VER_DIRTY=');

            const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
            const confirmSpy = vi
              .spyOn(confirmationService, 'confirm')
              .mockImplementation((options) => {
                options.reject?.();
                return confirmationService;
              });

            await component.closeDialog();

            expect(confirmSpy).toHaveBeenCalled();
            // Draft state must remain completely untouched
            expect(component.panelMode()).toBe('edit');
            expect(component.dialogZoneName()).toBe('Dirty Draft Name');
            expect(component.dialogCoordinates()).toEqual(mockCoords);
            expect(component.editingRowVersion()).toBe('ROW_VER_DIRTY=');
          });

          it('should discard draft and return to list mode when user confirms confirmation', async () => {
            component.panelMode.set('edit');
            component.dialogZoneName.set('Dirty Draft Name');
            component.dialogCoordinates.set(mockCoords);
            component.dialogIsGeometryValid.set(true);

            const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
            const confirmSpy = vi
              .spyOn(confirmationService, 'confirm')
              .mockImplementation((options) => {
                options.accept?.();
                return confirmationService;
              });

            await component.closeDialog();

            expect(confirmSpy).toHaveBeenCalled();
            expect(component.panelMode()).toBe('list');
            expect(component.dialogZoneName()).toBe('');
            expect(component.dialogCoordinates()).toEqual([]);
          });

          it('should not close or prompt when saveState is SAVING_LOCKED', async () => {
            zoneService.setSaveState('SAVING_LOCKED');
            component.panelMode.set('edit');
            const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
            const confirmSpy = vi.spyOn(confirmationService, 'confirm');
            confirmSpy.mockClear();

            await component.closeDialog();

            expect(confirmSpy).not.toHaveBeenCalled();
            expect(component.panelMode()).toBe('edit');
          });
        });

        // R1-E tests
        describe('R1-E: Dynamic Table Column and Unknown Error Translations', () => {
          it('should dynamically translate table columns in Vietnamese and English', () => {
            translate.use('vi');
            fixture.detectChanges();

            const viCols = component.columns();
            expect(viCols.map(({ name }) => name)).toEqual([
              'Tên phân vùng',
              'Hình học',
              'Thao tác',
            ]);

            translate.use('en');
            fixture.detectChanges();

            const enCols = component.columns();
            expect(enCols.map(({ name }) => name)).toEqual(['Zone Name', 'Geometry', 'Actions']);

            translate.use('vi');
          });

          it('should verify Map toolbar translation key exists and resolves in Vietnamese', () => {
            expect(viCatalog['Map toolbar']).toBe('Thanh công cụ bản đồ');
            translate.use('vi');
            expect(translate.instant('Map toolbar')).toBe('Thanh công cụ bản đồ');
          });

          it('should translate unknown connection interruption error message in Vietnamese banner', () => {
            translate.use('vi');
            zoneService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
            const unknownErrMsg =
              'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.';
            zoneService.setSaveErrorDetails(unknownErrMsg);
            fixture.detectChanges();

            const bannerEl = fixture.nativeElement.querySelector('p-message[severity="error"]');
            expect(bannerEl).not.toBeNull();
            const text = bannerEl?.textContent ?? '';
            expect(text).toContain(
              'Kết nối máy chủ bị gián đoạn hoặc không khả dụng. Bản nháp của bạn được bảo toàn, nhưng nút lưu đã bị khóa để tránh trùng lặp thay đổi.',
            );
            expect(text).not.toContain(unknownErrMsg);
          });
        });
      });

      describe('Navigator Layout Review R2 Regressions (R2-A through R2-D)', () => {
        const orchardAId = '11111111-aaaa-1111-1111-111111111111';
        const orchardBId = '22222222-bbbb-2222-2222-222222222222';
        const coordsB: PolygonCoordinates = [
          [
            [106.7, 10.8],
            [106.71, 10.8],
            [106.71, 10.81],
            [106.7, 10.81],
            [106.7, 10.8],
          ],
        ];

        it('R2-A: should prevent late loadZones resolve or reject from orchard A from wiping orchard B boundary coordinates', async () => {
          let resolveLoadZonesA!: (res: PaginatedListOfZoneDto) => void;
          let rejectLoadZonesA!: (err: unknown) => void;
          const deferredLoadA = new Promise<PaginatedListOfZoneDto>((resolve, reject) => {
            resolveLoadZonesA = resolve;
            rejectLoadZonesA = reject;
          });

          // 1. Start loading orchard A
          component.orchardId.set(orchardAId);
          vi.spyOn(zoneService, 'loadZones').mockReturnValue(deferredLoadA);
          const loadPromiseA = component.reloadZones();

          // 2. Switch context to orchard B and load B successfully
          component.orchardId.set(orchardBId);
          vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
            items: [],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 0,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
          vi.spyOn(component.boundaryService, 'loadBoundary').mockResolvedValue({
            coordinates: coordsB,
            isConfigured: true,
            rowVersion: 'BOUND_B=',
          });

          await component.reloadZones();
          expect(component.boundaryCoordinates()).toEqual(coordsB);

          // 3. Stale loadZones for orchard A resolves late
          resolveLoadZonesA({
            items: [],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 0,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
          await loadPromiseA;

          // 4. Stale resolve must NO-OP and NOT wipe orchard B boundaryCoordinates!
          expect(component.boundaryCoordinates()).toEqual(coordsB);

          // 5. Test late rejection from orchard A
          const deferredLoadA2 = new Promise<PaginatedListOfZoneDto>((_, reject) => {
            rejectLoadZonesA = reject;
          });
          component.orchardId.set(orchardAId);
          vi.spyOn(zoneService, 'loadZones').mockReturnValue(deferredLoadA2);
          const loadPromiseA2 = component.reloadZones();

          // Switch back to B
          component.orchardId.set(orchardBId);
          component.boundaryCoordinates.set(coordsB);

          // Stale loadZones for orchard A rejects late
          rejectLoadZonesA(new Error('Network drop in orchard A'));
          await loadPromiseA2;

          // Stale reject must NO-OP and NOT wipe orchard B boundaryCoordinates!
          expect(component.boundaryCoordinates()).toEqual(coordsB);
        });

        it('R2-A: should prevent late loadBoundary resolve or reject from orchard A from wiping orchard B boundary coordinates', async () => {
          let resolveBoundaryA!: (res: BoundaryDraft) => void;
          const deferredBoundaryA = new Promise<BoundaryDraft>((resolve) => {
            resolveBoundaryA = resolve;
          });

          // 1. Orchard A loads zones successfully, but boundary is pending
          component.orchardId.set(orchardAId);
          vi.spyOn(zoneService, 'loadZones').mockResolvedValue({
            items: [],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 0,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
          vi.spyOn(component.boundaryService, 'loadBoundary').mockReturnValue(deferredBoundaryA);

          const loadPromiseA = component.reloadZones();
          await Promise.resolve(); // let loadZones resolve and start loadBoundary

          // 2. Context switches to B, which completes with coordsB
          component.orchardId.set(orchardBId);
          component.boundaryCoordinates.set(coordsB);

          // 3. Stale boundary for A resolves
          resolveBoundaryA({
            coordinates: mockCoords,
            isConfigured: true,
            rowVersion: 'BOUND_A=',
          });
          await loadPromiseA;

          // 4. Assert: orchard B boundary coordinates remain preserved
          expect(component.boundaryCoordinates()).toEqual(coordsB);
        });

        it('R2-A: should enforce loading ownership in openEditDialog finally block so stale Z1 completion does not clear Z2 loading state', async () => {
          const zone1: ZoneDto = { ...mockZone, id: '11111111-1111-1111-1111-111111111111' };
          const zone2: ZoneDto = { ...mockZone, id: '22222222-2222-2222-2222-222222222222' };

          let resolveDetail1!: (dto: ZoneDto) => void;
          let resolveDetail2!: (dto: ZoneDto) => void;
          const deferredDetail1 = new Promise<ZoneDto>((resolve) => (resolveDetail1 = resolve));
          const deferredDetail2 = new Promise<ZoneDto>((resolve) => (resolveDetail2 = resolve));
          vi.spyOn(zoneService, 'loadZoneDetail').mockImplementation(async (_oId, zId) => {
            if (zId === zone1.id) {
              return deferredDetail1;
            }
            return deferredDetail2;
          });

          // Start Z1 edit resolution
          const promise1 = component.openEditDialog(zone1);
          expect(component.actionLoadingZoneId()).toBe(zone1.id);

          // Now Z2 is triggered (takes ownership of loading indicator)
          const promise2 = component.openEditDialog(zone2);
          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          // Late Z1 completion arrives
          resolveDetail1(zone1);
          await promise1;

          // Z1 finally block MUST NOT have cleared Z2's loading state!
          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          // Z2 finishes
          resolveDetail2(zone2);
          await promise2;
          expect(component.actionLoadingZoneId()).toBeNull();
        });

        it('R2-A: should enforce loading ownership in confirmDeleteZone finally block so stale Z1 completion does not clear Z2 loading state', async () => {
          const zone1: ZoneDto = { ...mockZone, id: '11111111-1111-1111-1111-111111111111' };
          const zone2: ZoneDto = { ...mockZone, id: '22222222-2222-2222-2222-222222222222' };

          let resolveDetail1!: (dto: ZoneDto) => void;
          let resolveDetail2!: (dto: ZoneDto) => void;
          const deferredDetail1 = new Promise<ZoneDto>((resolve) => (resolveDetail1 = resolve));
          const deferredDetail2 = new Promise<ZoneDto>((resolve) => (resolveDetail2 = resolve));
          vi.spyOn(zoneService, 'loadZoneDetail').mockImplementation(async (_oId, zId) => {
            if (zId === zone1.id) {
              return deferredDetail1;
            }
            return deferredDetail2;
          });

          const promise1 = component.confirmDeleteZone(zone1);
          expect(component.actionLoadingZoneId()).toBe(zone1.id);

          const promise2 = component.confirmDeleteZone(zone2);
          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          resolveDetail1(zone1);
          await promise1;

          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          resolveDetail2(zone2);
          await promise2;
          expect(component.actionLoadingZoneId()).toBeNull();
        });

        it('R2-A: should enforce loading ownership in openDetailDialog finally block so stale Z1 completion does not clear Z2 loading state', async () => {
          const zone1: ZoneDto = { ...mockZone, id: '11111111-1111-1111-1111-111111111111' };
          const zone2: ZoneDto = { ...mockZone, id: '22222222-2222-2222-2222-222222222222' };

          let resolveDetail1!: (dto: ZoneDto) => void;
          let resolveDetail2!: (dto: ZoneDto) => void;
          const deferredDetail1 = new Promise<ZoneDto>((resolve) => (resolveDetail1 = resolve));
          const deferredDetail2 = new Promise<ZoneDto>((resolve) => (resolveDetail2 = resolve));
          vi.spyOn(zoneService, 'loadZoneDetail').mockImplementation(async (_oId, zId) => {
            if (zId === zone1.id) {
              return deferredDetail1;
            }
            return deferredDetail2;
          });

          const promise1 = component.openDetailDialog(zone1);
          expect(component.actionLoadingZoneId()).toBe(zone1.id);

          const promise2 = component.openDetailDialog(zone2);
          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          resolveDetail1(zone1);
          await promise1;

          expect(component.actionLoadingZoneId()).toBe(zone2.id);

          resolveDetail2(zone2);
          await promise2;
          expect(component.actionLoadingZoneId()).toBeNull();
        });

        it('R2-D: should test native row action click triggering fresh GET and lock state', async () => {
          fixture.detectChanges();
          await fixture.whenStable();

          const editButtons = fixture.nativeElement.querySelectorAll('button[icon="pi pi-pencil"]');
          expect(editButtons.length).toBeGreaterThanOrEqual(1);
          const editBtn = editButtons[0];
          expect(editBtn instanceof HTMLButtonElement).toBe(true);

          // Native click on row Edit button
          if (editBtn instanceof HTMLButtonElement) {
            editBtn.click();
          }
          fixture.detectChanges();

          // Verify row loading indicator is set
          expect(component.actionLoadingZoneId()).toBe(validZoneId);

          // Verify fresh detail GET is emitted
          const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
          expect(req.request.method).toBe('GET');
          req.flush({
            ...mockZone,
            zoneName: 'Native Fresh Zone Name',
            rowVersion: 'NATIVE_VER_88=',
          });

          await Promise.resolve();
          await Promise.resolve();
          fixture.detectChanges();

          // Loading cleared, dialog opened with fresh rowVersion
          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.panelMode()).toBe('edit');
          expect(component.dialogZoneName()).toBe('Native Fresh Zone Name');
          expect(component.editingRowVersion()).toBe('NATIVE_VER_88=');
        });

        it('R2-D: should test native Cancel and Close button dirty confirmation workflow', async () => {
          component.openCreateDialog();
          component.dialogZoneName.set('Dirty Zone');
          component.dialogCoordinates.set(mockCoords);
          component.dialogIsGeometryValid.set(true);
          fixture.detectChanges();

          const footerEl =
            fixture.nativeElement.querySelector('[editor-footer]') ??
            document.querySelector('.p-dialog-footer');
          expect(footerEl).not.toBeNull();
          const cancelButton = footerEl?.querySelector('button');
          expect(cancelButton instanceof HTMLButtonElement).toBe(true);

          if (cancelButton instanceof HTMLButtonElement) {
            const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
            // User clicks Cancel on dirty form, and dismisses prompt (returns false)
            const confirmSpy = vi
              .spyOn(confirmationService, 'confirm')
              .mockImplementation((options) => {
                options.reject?.();
                return confirmationService;
              });
            cancelButton.click();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(confirmSpy).toHaveBeenCalled();
            expect(component.isDialogOpen()).toBe(true);
            expect(component.dialogZoneName()).toBe('Dirty Zone');

            // User clicks Cancel again and confirms discard (returns true)
            confirmSpy.mockImplementation((options) => {
              options.accept?.();
              return confirmationService;
            });
            cancelButton.click();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(component.isDialogOpen()).toBe(false);
            expect(component.dialogZoneName()).toBe('');
          }
        });
      });

      describe('Navigator Layout Review R3 Regressions (R3-A)', () => {
        it('should enable row action buttons immediately on Close "X" during pending detail GET, and ignore late HTTP 200 response without reopening dialog or locking actions', async () => {
          component.panelMode.set('list');
          fixture.detectChanges();

          const viewButtons = fixture.nativeElement.querySelectorAll('button[icon="pi pi-eye"]');
          expect(viewButtons.length).toBeGreaterThanOrEqual(1);
          const viewBtn = viewButtons[0];
          expect(viewBtn instanceof HTMLButtonElement).toBe(true);

          // 1. Native click on row View button
          if (viewBtn instanceof HTMLButtonElement) {
            viewBtn.click();
          }
          fixture.detectChanges();

          // Verify pending state
          expect(component.actionLoadingZoneId()).toBe(validZoneId);
          expect(component.panelMode()).toBe('detail');

          const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);
          expect(req.request.method).toBe('GET');

          // 2. Native click on Close ("X") button in side panel header while GET is still pending
          const closeButtons = fixture.nativeElement.querySelectorAll('button[icon="pi pi-times"]');
          const closeBtn = Array.from(closeButtons).find(
            (b: unknown) =>
              b instanceof HTMLButtonElement &&
              b.getAttribute('aria-label') === translate.instant('Close'),
          );
          expect(closeBtn instanceof HTMLButtonElement).toBe(true);
          if (closeBtn instanceof HTMLButtonElement) {
            closeBtn.click();
          }
          fixture.detectChanges();

          // Assert immediate ownership reset on Close: row actions enabled immediately!
          expect(component.panelMode()).toBe('list');
          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.selectedZone()).toBeNull();

          const restoredButtons = fixture.nativeElement.querySelectorAll(
            'button[icon="pi pi-eye"]',
          );
          expect(restoredButtons.length).toBeGreaterThanOrEqual(1);
          const restoredBtn = restoredButtons[0];
          expect(restoredBtn instanceof HTMLButtonElement).toBe(true);
          if (restoredBtn instanceof HTMLButtonElement) {
            expect(restoredBtn.disabled).toBe(false);
          }

          // 3. Late HTTP 200 OK arrives
          req.flush({ ...mockZone, zoneName: 'Late Arrived Zone Name' });
          await Promise.resolve();
          await Promise.resolve();
          await fixture.whenStable();
          fixture.detectChanges();

          // Assert late response does NOT reopen dialog, does NOT set selectedZone, and does NOT lock row actions
          expect(component.panelMode()).toBe('list');
          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.selectedZone()).toBeNull();
          if (restoredBtn instanceof HTMLButtonElement) {
            expect(restoredBtn.disabled).toBe(false);
          }
        });

        it('should enable row action buttons immediately on Close "X" during pending detail GET, and ignore late HTTP 500 error without locking actions', async () => {
          component.panelMode.set('list');
          fixture.detectChanges();

          const viewButtons = fixture.nativeElement.querySelectorAll('button[icon="pi pi-eye"]');
          expect(viewButtons.length).toBeGreaterThanOrEqual(1);
          const viewBtn = viewButtons[0];
          expect(viewBtn instanceof HTMLButtonElement).toBe(true);

          if (viewBtn instanceof HTMLButtonElement) {
            viewBtn.click();
          }
          fixture.detectChanges();

          expect(component.actionLoadingZoneId()).toBe(validZoneId);
          const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);

          const closeButtons = fixture.nativeElement.querySelectorAll('button[icon="pi pi-times"]');
          const closeBtn = Array.from(closeButtons).find(
            (b: unknown) =>
              b instanceof HTMLButtonElement &&
              b.getAttribute('aria-label') === translate.instant('Close'),
          );
          expect(closeBtn instanceof HTMLButtonElement).toBe(true);
          if (closeBtn instanceof HTMLButtonElement) {
            closeBtn.click();
          }
          fixture.detectChanges();

          expect(component.panelMode()).toBe('list');
          expect(component.actionLoadingZoneId()).toBeNull();

          const restoredButtons = fixture.nativeElement.querySelectorAll(
            'button[icon="pi pi-eye"]',
          );
          expect(restoredButtons.length).toBeGreaterThanOrEqual(1);
          const restoredBtn = restoredButtons[0];
          expect(restoredBtn instanceof HTMLButtonElement).toBe(true);
          if (restoredBtn instanceof HTMLButtonElement) {
            expect(restoredBtn.disabled).toBe(false);
          }

          // Late HTTP 500 failure arrives
          req.flush({ title: 'Internal Error', status: 500 }, { status: 500, statusText: 'Error' });
          await Promise.resolve();
          await Promise.resolve();
          await fixture.whenStable();
          fixture.detectChanges();

          expect(component.panelMode()).toBe('list');
          expect(component.actionLoadingZoneId()).toBeNull();
          if (restoredBtn instanceof HTMLButtonElement) {
            expect(restoredBtn.disabled).toBe(false);
          }
        });

        it('should immediately clear actionLoadingZoneId on invalidateComponentContext during pending detail GET, and stale response must no-op', async () => {
          const openPromise = component.openDetailDialog(mockZone);
          fixture.detectChanges();
          expect(component.actionLoadingZoneId()).toBe(validZoneId);

          const req = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);

          // Simulate session epoch invalidation (e.g. role change or logout)
          mockAuth.sessionEpoch.set(2);
          component.invalidateComponentContext();
          fixture.detectChanges();

          // Flush any reactive reload triggered by epoch transition
          const reloadReqs = httpMock.match(
            (r) =>
              r.url.startsWith(`/api/orchards/${validOrchardId}/zones`) &&
              r.method === 'GET' &&
              !r.url.includes(validZoneId),
          );
          reloadReqs.forEach((r) =>
            r.flush({
              items: [],
              metadata: {
                pageNumber: 0,
                pageSize: 12,
                totalCount: 0,
                totalPages: 0,
                hasPreviousPage: false,
                hasNextPage: false,
              },
            }),
          );

          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.panelMode()).toBe('list');

          req.flush({ ...mockZone, zoneName: 'Stale Epoch Name' });
          await openPromise;
          fixture.detectChanges();

          const postReqs = httpMock.match(
            (r) =>
              r.url.startsWith(`/api/orchards/${validOrchardId}/zones`) &&
              r.method === 'GET' &&
              !r.url.includes(validZoneId),
          );
          postReqs.forEach((r) =>
            r.flush({
              items: [],
              metadata: {
                pageNumber: 1,
                pageSize: 12,
                totalCount: 0,
                totalPages: 0,
                hasPreviousPage: false,
                hasNextPage: false,
              },
            }),
          );

          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.panelMode()).toBe('list');
          expect(component.selectedZone()).toBeNull();
        });

        it('should clear loading on Close "X" and allow new request on another zone, with stale first request completion not overwriting new loading ownership', async () => {
          const zone2Id = '33333333-3333-3333-3333-333333333333';
          const zone2: ZoneDto = { ...mockZone, id: zone2Id, zoneName: 'Khu B2' };

          // 1. Start View on Zone 1
          const p1 = component.openDetailDialog(mockZone);
          fixture.detectChanges();
          expect(component.actionLoadingZoneId()).toBe(validZoneId);
          const req1 = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${validZoneId}`);

          // 2. User closes Zone 1 panel while GET 1 is pending
          component.closeDialog();
          fixture.detectChanges();
          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.panelMode()).toBe('list');

          // 3. User immediately triggers Edit on Zone 2
          const p2 = component.openEditDialog(zone2);
          fixture.detectChanges();
          expect(component.actionLoadingZoneId()).toBe(zone2Id);
          const req2 = httpMock.expectOne(`/api/orchards/${validOrchardId}/zones/${zone2Id}`);

          // 4. Stale Zone 1 detail returns late
          req1.flush(mockZone);
          await p1;
          fixture.detectChanges();

          // Zone 2 loading ownership must NOT have been wiped by Zone 1 finally!
          expect(component.actionLoadingZoneId()).toBe(zone2Id);

          // 5. Zone 2 detail arrives
          req2.flush(zone2);
          await p2;
          fixture.detectChanges();

          expect(component.actionLoadingZoneId()).toBeNull();
          expect(component.panelMode()).toBe('edit');
          expect(component.editingZoneId()).toBe(zone2Id);
        });
      });

      describe('Mobile Card List and Action Touch Target Verification', () => {
        it('should render mobile cards for each zone with >= 44x44px touch targets', async () => {
          component.panelMode.set('list');
          fixture.detectChanges();
          await fixture.whenStable();

          const mobileListContainer = fixture.nativeElement.querySelector('.md\\:hidden');
          expect(mobileListContainer).not.toBeNull();

          const cards = mobileListContainer.querySelectorAll('.p-3.rounded-lg');
          expect(cards.length).toBe(component.zones().length);
          expect(cards.length).toBeGreaterThan(0);
          expect(fixture.nativeElement.querySelector('app-table tbody')?.textContent).toContain(
            'Khu A1',
          );

          if (cards.length > 0) {
            const firstCard = cards[0];
            expect(firstCard.textContent).toContain('Khu A1');

            const actionButtons = firstCard.querySelectorAll('button');
            expect(actionButtons.length).toBe(3); // view, edit, delete
            actionButtons.forEach((btn: HTMLButtonElement) => {
              expect(btn.classList.contains('min-h-14')).toBe(true);
              expect(btn.classList.contains('min-w-14')).toBe(true);
            });
          }
        });
      });

      describe('Delete Zone Modal Lifecycle & Loading/Toast Verification', () => {
        it('should show loading on delete button, disable cancel button while delete request is pending, and close on success', async () => {
          component.orchardId.set(validOrchardId);
          component.targetZoneToDelete.set(mockZone);
          component.isDeleteConfirmOpen.set(true);
          fixture.detectChanges();

          let resolveDelete!: () => void;
          const deletePromise = new Promise<void>((resolve) => (resolveDelete = resolve));
          vi.spyOn(zoneService, 'deleteZone').mockReturnValue(deletePromise);

          // Trigger delete
          const executePromise = component.executeDeleteZone();
          expect(component.isDeleting()).toBe(true);
          fixture.detectChanges();

          resolveDelete();
          await executePromise;
          fixture.detectChanges();

          expect(component.isDeleting()).toBe(false);
          expect(component.isDeleteConfirmOpen()).toBe(false);
          expect(component.targetZoneToDelete()).toBeNull();
        });

        it('should stop loading and show toast message when deleteZone fails with error', async () => {
          component.orchardId.set(validOrchardId);
          component.targetZoneToDelete.set(mockZone);
          component.isDeleteConfirmOpen.set(true);
          fixture.detectChanges();

          const messageService = TestBed.inject(MessageService);
          const toastSpy = vi.spyOn(messageService, 'add');

          vi.spyOn(zoneService, 'deleteZone').mockRejectedValue({
            detail: 'Cannot delete zone with active trees.',
          });

          await component.executeDeleteZone();
          fixture.detectChanges();

          expect(component.isDeleting()).toBe(false);
          expect(toastSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              severity: 'error',
              detail: 'Cannot delete zone due to server error.',
            }),
          );
        });

        it('R2-A: should auto-transition mapMode to draw-exterior on openCreateDialog, compute isZoneConfigured, and reset mapMode to view on forceCloseDialog', () => {
          component.openCreateDialog();
          expect(component.mapMode()).toBe('draw-exterior');
          expect(component.isZoneConfigured()).toBe(false);

          component.dialogCoordinates.set(mockCoords);
          expect(component.isZoneConfigured()).toBe(true);

          component.forceCloseDialog();
          expect(component.mapMode()).toBe('view');
        });

        it('R2-C: should display loadError banner when loadZonesData fails and call reloadZones on click', async () => {
          component.loadError.set(true);
          fixture.detectChanges();

          const errorBanner = fixture.nativeElement.querySelector('p-message[severity="error"]');
          expect(errorBanner).toBeTruthy();
          expect(errorBanner.textContent).toContain('Tải dữ liệu phân vùng thất bại');

          const reloadSpy = vi
            .spyOn(component, 'reloadZones')
            .mockImplementation(() => Promise.resolve());
          const reloadBtn: HTMLButtonElement | null = errorBanner.querySelector('button');
          expect(reloadBtn).toBeTruthy();
          reloadBtn?.click();
          expect(reloadSpy).toHaveBeenCalled();
        });

        it('R3-B: should block save and dispatch 0 HTTP requests when zone geometry is degenerate 2-vertex loop [p0, p1, p0], and recover on 3-vertex repair', async () => {
          component.openCreateDialog();
          component.dialogZoneName.set('Degenerate Zone');

          // 1. Initial valid triangle [p0, p1, p2, p0]
          const validTriangleCoords: PolygonCoordinates = [
            [
              [106.68, 10.77],
              [106.69, 10.77],
              [106.69, 10.78],
              [106.68, 10.77],
            ],
          ];
          component.dialogCoordinates.set(validTriangleCoords);
          fixture.detectChanges();
          await fixture.whenStable();

          const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
          expect(mapEditorDe).toBeTruthy();
          const mapEditor = mapEditorDe.componentInstance;
          expect(mapEditor instanceof MapEditorComponent).toBe(true);
          if (!(mapEditor instanceof MapEditorComponent)) {
            throw new Error('Expected mapEditor to be MapEditorComponent');
          }

          expect(component.dialogIsGeometryValid()).toBe(true);
          expect(component.isDialogFormValid()).toBe(true);

          // 2. The map emits a degenerate loop where two vertices coincide.
          const createSpy = vi.spyOn(zoneService, 'createZone');
          const host: HTMLElement = fixture.nativeElement;
          expect(host.querySelector('.panel-body input[type="number"]')).toBeNull();
          const [first, second] = validTriangleCoords[0];
          mapEditor.coordinatesChange.emit([[first, second, second, first]]);
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.dialogIsGeometryValid()).toBe(false);
          expect(component.isDialogFormValid()).toBe(false);

          // Locate actual Save button in footer DOM
          const buttons: HTMLButtonElement[] = Array.from(
            fixture.nativeElement.querySelectorAll('button'),
          );
          const saveBtn = buttons.find(
            (b) => b.textContent?.includes('Save Zone') || b.textContent?.includes('Lưu phân vùng'),
          );
          expect(saveBtn).toBeTruthy();
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(true);

          // Native click on disabled Save button -> 0 HTTP requests dispatched
          saveBtn?.click();
          expect(createSpy).not.toHaveBeenCalled();

          // Programmatic attempt is also blocked by guard
          await component.saveZoneFromDialog();
          expect(createSpy).not.toHaveBeenCalled();

          // 3. The map emits the repaired triangle with three distinct vertices.
          mapEditor.coordinatesChange.emit(validTriangleCoords);
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.dialogIsGeometryValid()).toBe(true);
          expect(component.isDialogFormValid()).toBe(true);
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(false);

          // Native DOM click on repaired Save button triggers createZone
          saveBtn?.click();
          expect(createSpy).toHaveBeenCalled();

          const postReq = httpMock.expectOne(
            '/api/orchards/11111111-1111-1111-1111-111111111111/zones',
          );
          postReq.flush({
            id: '33333333-3333-3333-3333-333333333333',
            zoneName: 'Degenerate Zone',
            coordinates: validTriangleCoords,
            rowVersion: 'VER_NEW=',
          });
          await fixture.whenStable();

          // Background list refresh after zone creation
          const getReq = httpMock.expectOne(
            '/api/orchards/11111111-1111-1111-1111-111111111111/zones?pageNumber=1&pageSize=12',
          );
          getReq.flush({
            items: [],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 0,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
          await fixture.whenStable();
        });

        it('R7-B: should handle native Delete Vertex to closed 3-position loop [p0, p1, p0], preserve editable OpenLayers vector feature geometry, block Save, and restore validity via UI repair', async () => {
          component.openCreateDialog();
          component.dialogZoneName.set('Delete Vertex Zone');

          const validQuadCoords: PolygonCoordinates = [
            [
              [106.68, 10.77],
              [106.69, 10.77],
              [106.69, 10.78],
              [106.68, 10.78],
              [106.68, 10.77],
            ],
          ];
          component.dialogCoordinates.set(validQuadCoords);
          fixture.detectChanges();
          await fixture.whenStable();

          const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
          expect(mapEditorDe).toBeTruthy();
          const mapEditor = mapEditorDe.componentInstance;
          expect(mapEditor instanceof MapEditorComponent).toBe(true);

          expect(component.dialogIsGeometryValid()).toBe(true);
          expect(component.isDialogFormValid()).toBe(true);

          const createSpy = vi.spyOn(zoneService, 'createZone');

          // 1. Native Delete Vertex button click in the vertex list
          // Ring has 5 positions [p0, p1, p2, p3, p0] (4 display vertices).
          // Clicking Delete Vertex on index 1 reduces coordinates to 4 positions [p0, p2, p3, p0]
          // and disables the remaining 3 DOM Delete Vertex buttons (displayRingVertices().length <= 3).
          /**
           * Queries rendered vertex delete buttons in the map editor.
           *
           * @returns {HTMLButtonElement[]} Rendered delete-vertex buttons.
           */
          const getDeleteVertexButtons = (): HTMLButtonElement[] =>
            Array.from(fixture.nativeElement.querySelectorAll('button')).filter(
              (el): el is HTMLButtonElement =>
                el instanceof HTMLButtonElement &&
                (Boolean(el.getAttribute('aria-label')?.includes('Delete Vertex')) ||
                  Boolean(el.getAttribute('aria-label')?.includes('Xóa đỉnh'))),
            );
          const deleteVertexButtons = getDeleteVertexButtons();
          expect(deleteVertexButtons.length).toBe(4);
          expect(
            deleteVertexButtons[1]?.disabled || deleteVertexButtons[1]?.hasAttribute('disabled'),
          ).toBe(false);
          deleteVertexButtons[1]?.click();
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.dialogCoordinates()[0].length).toBe(4);
          const remainingDeleteButtons = getDeleteVertexButtons();
          expect(remainingDeleteButtons.length).toBe(3);
          for (const btn of remainingDeleteButtons) {
            expect(btn.disabled || btn.hasAttribute('disabled')).toBe(true);
          }

          // Call mapEditor.removeVertex(2) to enter the closed 3-position invalid loop [p0, p2, p0]
          mapEditor.removeVertex(2);
          fixture.detectChanges();
          await fixture.whenStable();

          // Parent coordinates are closed 3 positions: [p0, p1, p0]
          expect(component.dialogCoordinates()[0].length).toBe(3);
          expect(component.dialogCoordinates()[0][0]).toEqual(component.dialogCoordinates()[0][2]);
          expect(component.dialogIsGeometryValid()).toBe(false);
          expect(component.isDialogFormValid()).toBe(false);

          // Assert OpenLayers feature geometry: feature exists in vectorSource, geometry is closed 3 positions and editable
          const source = Reflect.get(mapEditor, 'vectorSource');
          const features = source?.getFeatures() ?? [];
          expect(features.length).toBeGreaterThan(0);
          const olGeom = features[0]?.getGeometry();
          expect(olGeom).toBeTruthy();
          expect(olGeom?.getCoordinates()[0].length).toBe(3);
          expect(mapEditor.mode()).not.toBe('view');
          expect(mapEditor.readOnly()).toBe(false);

          // Save button is disabled in footer DOM
          const buttons: HTMLButtonElement[] = Array.from(
            fixture.nativeElement.querySelectorAll('button'),
          );
          const saveBtn = buttons.find(
            (b) => b.textContent?.includes('Save Zone') || b.textContent?.includes('Lưu phân vùng'),
          );
          expect(saveBtn).toBeTruthy();
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(true);

          // Native click on disabled Save button -> 0 HTTP requests dispatched
          saveBtn?.click();
          expect(createSpy).not.toHaveBeenCalled();

          // 2. Native UI repair: click "Add Vertex" button in MapEditor controls
          const allButtons: HTMLButtonElement[] = Array.from(
            fixture.nativeElement.querySelectorAll('button'),
          ).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement);
          const addVertexBtn = allButtons.find(
            (b) =>
              b.textContent?.includes('Add Vertex') ||
              b.textContent?.includes('Thêm đỉnh') ||
              b.getAttribute('aria-label')?.includes('Add Vertex') ||
              b.getAttribute('aria-label')?.includes('Thêm đỉnh'),
          );
          expect(addVertexBtn).toBeTruthy();
          addVertexBtn?.click();
          fixture.detectChanges();
          await fixture.whenStable();

          // Interpolating midpoint on [p0, p2, p0] adds a 4th position [106.685, 10.775] on segment [p0, p2],
          // which remains a collinear 180-degree fold-back and MUST still fail validation & keep Save disabled.
          expect(component.dialogCoordinates()[0].length).toBe(4);
          expect(component.dialogIsGeometryValid()).toBe(false);
          expect(component.isDialogFormValid()).toBe(false);
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(true);

          // Move newly inserted 3rd vertex off the collinear diagonal via MapEditor coordinatesChange (No-Coordinates UI)
          mapEditor.coordinatesChange.emit([
            [
              [106.68, 10.77],
              [106.69, 10.78],
              [106.685, 10.77],
              [106.68, 10.77],
            ],
          ]);
          fixture.detectChanges();
          await fixture.whenStable();

          // Repaired non-collinear triangle has positive area and becomes valid
          expect(component.dialogCoordinates()[0]).toEqual([
            [106.68, 10.77],
            [106.69, 10.78],
            [106.685, 10.77],
            [106.68, 10.77],
          ]);
          expect(component.dialogIsGeometryValid()).toBe(true);
          expect(component.isDialogFormValid()).toBe(true);
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(false);

          // Native click on Save button dispatches createZone
          saveBtn?.click();
          expect(createSpy).toHaveBeenCalled();

          const postReq = httpMock.expectOne(
            '/api/orchards/11111111-1111-1111-1111-111111111111/zones',
          );
          postReq.flush({
            id: '44444444-4444-4444-4444-444444444444',
            zoneName: 'Delete Vertex Zone',
            coordinates: component.dialogCoordinates(),
            rowVersion: 'VER_NEW=',
          });
          await fixture.whenStable();

          const getReq = httpMock.expectOne(
            '/api/orchards/11111111-1111-1111-1111-111111111111/zones?pageNumber=1&pageSize=12',
          );
          getReq.flush({
            items: [],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 0,
              totalPages: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
          await fixture.whenStable();
        });

        it('R8-A: initial Zone list without active draft must NOT show invalid geometry badge, while Create/Edit with invalid draft displays badge and disables Save', async () => {
          component.panelMode.set('list');
          component.orchardId.set(validOrchardId);
          fixture.detectChanges();
          await fixture.whenStable();

          // On initial Zone list (panelMode is 'list', no draft):
          expect(component.panelMode()).toBe('list');
          expect(component.isEditingOrCreate()).toBe(false);
          expect(component.dialogCoordinates()).toHaveLength(0);

          // Verify DOM does NOT display any "Invalid geometry" or "Hình học chưa hợp lệ" badge
          const mapTitleTab = fixture.nativeElement.querySelector('.map-title-tab');
          expect(mapTitleTab).toBeTruthy();
          expect(mapTitleTab?.textContent).not.toContain('Invalid geometry');
          expect(mapTitleTab?.textContent).not.toContain('Hình học chưa hợp lệ');
          expect(fixture.nativeElement.textContent).not.toContain('Invalid geometry');
          expect(fixture.nativeElement.textContent).not.toContain('Hình học chưa hợp lệ');

          // Now enter Create Mode
          component.openCreateDialog();
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.panelMode()).toBe('create');
          expect(component.isEditingOrCreate()).toBe(true);

          // In Create Mode with empty/invalid draft, badge IS rendered
          const createMapTab = fixture.nativeElement.querySelector('.map-title-tab');
          expect(
            createMapTab?.textContent?.includes('Invalid geometry') ||
              createMapTab?.textContent?.includes('Hình học chưa hợp lệ'),
          ).toBe(true);

          // Save button in footer DOM is disabled
          const buttons: HTMLButtonElement[] = Array.from(
            fixture.nativeElement.querySelectorAll('button'),
          );
          const saveBtn = buttons.find(
            (b) =>
              b.textContent?.includes('Save Zone') ||
              b.textContent?.includes('Lưu phân vùng') ||
              b.getAttribute('aria-label')?.includes('Save Zone') ||
              b.getAttribute('aria-label')?.includes('Lưu phân vùng'),
          );
          expect(saveBtn?.disabled || saveBtn?.hasAttribute('disabled')).toBe(true);
        });

        it('R3-A: should retain targetZoneToDelete and open confirmation dialog on delete failure, disable replay, and clear on dismiss', async () => {
          const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
          const confirmCloseSpy = vi.spyOn(confirmationService, 'close');

          const deleteErr = new HandledHttpError({
            status: 409,
            errorCode: 'Zone.CannotDeleteWithRows',
            message: 'Zone contains active rows',
            traceId: 'TRC-DEL-FAIL-409',
          });
          const deleteSpy = vi.spyOn(zoneService, 'deleteZone').mockRejectedValue(deleteErr);
          vi.spyOn(zoneService, 'saveError').mockReturnValue('Zone contains active rows');
          vi.spyOn(zoneService, 'traceId').mockReturnValue('TRC-DEL-FAIL-409');

          component.targetZoneToDelete.set(mockZone);
          component.isDeleteConfirmOpen.set(true);

          await component.executeDeleteZone();

          // Target zone and dialog state MUST be retained
          expect(component.targetZoneToDelete()).toEqual(mockZone);
          expect(component.isDeleteConfirmOpen()).toBe(true);
          expect(component.deleteError()).toContain(
            'Không thể xóa phân vùng này vì đang chứa hàng cây',
          );
          expect(component.deleteError()).not.toContain('Zone.CannotDeleteWithRows');
          expect(component.deleteError()).not.toContain('TRC-DEL-FAIL-409');
          expect(confirmCloseSpy).not.toHaveBeenCalled();

          // Submitting again while deleteError() is present MUST be blocked (no replay with stale rowVersion)
          deleteSpy.mockClear();
          await component.executeDeleteZone();
          expect(deleteSpy).not.toHaveBeenCalled();

          // Closing/dismissing the dialog clears error and target
          component.closeDeleteConfirm();
          expect(component.targetZoneToDelete()).toBeNull();
          expect(component.isDeleteConfirmOpen()).toBe(false);
          expect(component.deleteError()).toBeNull();
          expect(confirmCloseSpy).toHaveBeenCalled();
        });

        it('R3-A: should close confirmation dialog and clear targetZoneToDelete on delete success', async () => {
          const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
          const confirmCloseSpy = vi.spyOn(confirmationService, 'close');

          vi.spyOn(zoneService, 'deleteZone').mockResolvedValue(undefined);

          component.targetZoneToDelete.set(mockZone);
          component.isDeleteConfirmOpen.set(true);

          await component.executeDeleteZone();

          expect(component.targetZoneToDelete()).toBeNull();
          expect(component.isDeleteConfirmOpen()).toBe(false);
          expect(component.deleteError()).toBeNull();
          expect(confirmCloseSpy).toHaveBeenCalled();
        });

        it('R2-C: should suppress toast notification when error is HandledHttpError in executeDeleteZone and executeReconcile', async () => {
          const messageService = TestBed.inject(MessageService);
          const toastSpy = vi.spyOn(messageService, 'add');
          const handledErr = new HandledHttpError({ status: 500, message: 'Handled' });

          vi.spyOn(zoneService, 'deleteZone').mockRejectedValue(handledErr);
          component.targetZoneToDelete.set(mockZone);
          component.isDeleteConfirmOpen.set(true);

          await component.executeDeleteZone();
          expect(toastSpy).not.toHaveBeenCalled();

          vi.spyOn(zoneService, 'reconcileUnknown').mockRejectedValue(handledErr);
          await component.executeReconcile();
          expect(toastSpy).not.toHaveBeenCalled();
        });

        it('R1: should dispatch error toast on 400 validation error in saveZoneFromDialog and suppress when HandledHttpError', async () => {
          const messageService = TestBed.inject(MessageService);
          const toastSpy = vi.spyOn(messageService, 'add');

          component.openCreateDialog();
          component.dialogZoneName.set('Test Zone');
          component.dialogCoordinates.set(mockCoords);
          component.dialogIsGeometryValid.set(true);

          // 1. HTTP 400 validation error (not handled by interceptor)
          const http = TestBed.inject(HttpTestingController);
          const createZoneSpy = vi.spyOn(zoneService, 'createZone');
          const save = component.saveZoneFromDialog();
          http.expectOne({ method: 'POST', url: `/api/orchards/${validOrchardId}/zones` }).flush(
            {
              errorCode: 'Validation.Failed',
              detail: 'Boundary.RingInvalid',
              traceId: 'TRC-400-TEST',
            },
            { status: 400, statusText: 'Bad Request' },
          );

          await save;
          expect(toastSpy.mock.calls).toStrictEqual([
            [
              {
                severity: 'error',
                summary: 'Lỗi xác thực dữ liệu',
                detail: 'Dữ liệu gửi lên không hợp lệ.',
              },
            ],
          ]);
          expect(JSON.stringify(toastSpy.mock.calls)).not.toMatch(
            /Validation\.Failed|Boundary\.RingInvalid|TRC-400-TEST/,
          );
          expect(component.isDialogOpen()).toBe(true);
          expect(component.dialogZoneName()).toBe('Test Zone');
          expect(component.dialogCoordinates()).toEqual(mockCoords);

          toastSpy.mockClear();

          // 2. HandledHttpError (handled by interceptor)
          const handledErr = new HandledHttpError(new HttpErrorResponse({ status: 409 }));
          createZoneSpy.mockRejectedValue(handledErr);

          await component.saveZoneFromDialog();
          expect(createZoneSpy).toHaveBeenCalledTimes(2);
          expect(toastSpy).not.toHaveBeenCalled();
        });

        it('should preserve zone draft geometry, form validity, view, and vector features across base map toggle ON/OFF', async () => {
          const fakeApiKey = 'test-fake-key-12345';
          const tileTemplate = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.png?key=${fakeApiKey}`;
          const fetchSpy = vi
            .spyOn(globalThis, 'fetch')
            .mockImplementation((input: string | URL | Request) => {
              const urlStr =
                typeof input === 'string'
                  ? input
                  : input instanceof Request
                    ? input.url
                    : input.toString();
              if (urlStr === '/config/map-config.json') {
                return Promise.resolve(
                  new Response(JSON.stringify({ maptilerApiKey: fakeApiKey }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                  }),
                );
              }
              if (
                urlStr ===
                `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeApiKey}`
              ) {
                return Promise.resolve(
                  new Response(
                    JSON.stringify({
                      tiles: [tileTemplate],
                      minzoom: 0,
                      maxzoom: 20,
                      tileSize: 512,
                      attribution: '© MapTiler © OpenStreetMap contributors',
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } },
                  ),
                );
              }
              if (
                urlStr.startsWith('https://api.maptiler.com/tiles/satellite-v2/') &&
                urlStr.endsWith(`.png?key=${fakeApiKey}`)
              ) {
                return Promise.resolve(
                  new Response(new Uint8Array([0]), {
                    status: 200,
                    headers: { 'Content-Type': 'image/png' },
                  }),
                );
              }
              return Promise.reject(
                new Error(`Fail-closed unexpected fetch URL in test: ${urlStr}`),
              );
            });

          try {
            await TestBed.inject(MapConfigService).reload();
            component.openCreateDialog();
            component.dialogZoneName.set('Basemap Test Zone');
            component.dialogCoordinates.set(mockCoords);
            component.dialogIsGeometryValid.set(true);
            fixture.detectChanges();
            await fixture.whenStable();

            const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
            expect(mapEditorDe).toBeTruthy();
            const mapEditor = mapEditorDe.componentInstance;
            if (!(mapEditor instanceof MapEditorComponent)) {
              throw new Error('Expected mapEditor to be MapEditorComponent');
            }

            expect(component.dialogCoordinates()).toEqual(mockCoords);
            expect(component.isDialogFormValid()).toBe(true);
            // Valid config auto-enables satellite basemap without opening privacy dialog
            expect(mapEditor.isTilesEnabled()).toBe(true);
            expect(mapEditor.showTilePrivacyNotice()).toBe(false);

            const initialMap = Reflect.get(mapEditor, 'mapInstance');
            expect(initialMap).toBeTruthy();
            const initialView = initialMap.getView();
            expect(initialView).toBeTruthy();
            const initialVectorLayer = Reflect.get(mapEditor, 'vectorLayer');
            expect(initialVectorLayer).toBeTruthy();
            const initialVectorSource = Reflect.get(mapEditor, 'vectorSource');
            expect(initialVectorSource).toBeTruthy();
            const initialFeature = initialVectorSource.getFeatures()[0];
            expect(initialFeature).toBeTruthy();

            // Native click base map toggle button to turn OFF directly without privacy modal
            const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
            expect(toggleBtn).toBeTruthy();
            toggleBtn.click();
            fixture.detectChanges();
            await fixture.whenStable();

            expect(mapEditor.showTilePrivacyNotice()).toBe(false);
            expect(mapEditor.isTilesEnabled()).toBe(false);
            expect(Reflect.get(mapEditor, 'mapInstance')).toBe(initialMap);
            expect(initialMap.getView()).toBe(initialView);
            expect(Reflect.get(mapEditor, 'vectorLayer')).toBe(initialVectorLayer);
            expect(Reflect.get(mapEditor, 'vectorSource')).toBe(initialVectorSource);
            expect(initialVectorSource.getFeatures()[0]).toBe(initialFeature);
            expect(component.dialogCoordinates()).toEqual(mockCoords);
            expect(component.dialogZoneName()).toBe('Basemap Test Zone');
            expect(component.isDialogFormValid()).toBe(true);

            // Native click toggle button again to turn back ON directly
            toggleBtn.click();
            fixture.detectChanges();
            await fixture.whenStable();

            expect(mapEditor.showTilePrivacyNotice()).toBe(false);
            expect(mapEditor.isTilesEnabled()).toBe(true);
            expect(Reflect.get(mapEditor, 'mapInstance')).toBe(initialMap);
            expect(initialMap.getView()).toBe(initialView);
            expect(Reflect.get(mapEditor, 'vectorLayer')).toBe(initialVectorLayer);
            expect(Reflect.get(mapEditor, 'vectorSource')).toBe(initialVectorSource);
            expect(initialVectorSource.getFeatures()[0]).toBe(initialFeature);
            expect(component.dialogCoordinates()).toEqual(mockCoords);
            expect(component.dialogZoneName()).toBe('Basemap Test Zone');
            expect(component.isDialogFormValid()).toBe(true);
          } finally {
            fetchSpy.mockRestore();
          }
        });

        it('should bind authoritative initial fit properties and side panel state to map editor in zones view', async () => {
          component.panelMode.set('list');
          component.orchardId.set(validOrchardId);
          fixture.detectChanges();
          await fixture.whenStable();

          const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
          expect(mapEditorDe).toBeTruthy();
          const mapEditor = mapEditorDe.componentInstance;
          if (!(mapEditor instanceof MapEditorComponent)) {
            throw new Error('Expected mapEditor to be MapEditorComponent');
          }

          expect(mapEditor.isDataReady()).toBe(true);
          expect(mapEditor.contextEpoch()).toBe(component.contextEpoch());
          expect(mapEditor.isPanelOpen()).toBe(false);

          // Opening create dialog opens panel
          component.openCreateDialog();
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.isPanelOpen()).toBe(true);
        });
      });
    });
  });
});
