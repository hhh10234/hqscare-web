import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { Api } from '@api/api';
import { BoundaryDto } from '@api/models/boundary-dto';
import { AuthService } from '@core/auth/auth.service';
import { MapConfigService } from '@core/config/map-config.service';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import { MapEditorComponent } from '../map-editor/map-editor';
import { PolygonCoordinates } from '../models/orchard-geo.model';
import { OrchardBoundaryService } from '../services/orchard-boundary.service';
import {
  OrchardContextData,
  OrchardContextService,
  OrchardContextState,
} from '../services/orchard-context.service';
import { OrchardBoundaryComponent } from './orchard-boundary';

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

describe('OrchardBoundaryComponent', () => {
  let component: OrchardBoundaryComponent;
  let fixture: ComponentFixture<OrchardBoundaryComponent>;
  let boundaryService: OrchardBoundaryService;
  let translate: TranslateService;

  const validOrchardId = '11111111-1111-1111-1111-111111111111';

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
    } else if (routeParam === 'invalid-uuid-format') {
      mockContextState.set('ERROR');
      mockContextData.set(null);
      mockContextErrorCode.set('MemberOrchard.InvalidId');
      mockContextError.set('An error occurred while loading orchard details.');
      mockContextTraceId.set('TRC-ERR-999');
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
      imports: [OrchardBoundaryComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        Api,
        OrchardBoundaryService,
        MessageService,
        {
          provide: AuthService,
          useValue: mockAuth,
        },
        {
          provide: OrchardContextService,
          useValue: mockContextService,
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
    translate.use('vi');

    boundaryService = TestBed.inject(OrchardBoundaryService);
    vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
      coordinates: mockCoords,
      isConfigured: true,
      rowVersion: 'VER1=',
    });
    vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);

    fixture = TestBed.createComponent(OrchardBoundaryComponent);
    component = fixture.componentInstance;
  };

  const flushInit = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should parse valid orchardId and load boundary on init', async () => {
    await setupTestBed(validOrchardId);
    const loadSpy = vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
      coordinates: mockCoords,
      isConfigured: true,
      rowVersion: 'VER1=',
    });

    await flushInit();

    expect(component.orchardId()).toBe(validOrchardId);
    expect(loadSpy).toHaveBeenCalledWith(validOrchardId);
    expect(component.draftCoordinates()).toEqual(mockCoords);
    expect(component.isConfigured()).toBe(true);
    expect(component.isDirty()).toBe(false);
  });

  it('should render error banner and handle retry when contextService is in ERROR state', async () => {
    await setupTestBed('invalid-uuid-format');
    await flushInit();

    expect(component.contextService.isError()).toBe(true);
    const errorBanner = fixture.nativeElement.querySelector('[data-testid="context-error"]');
    expect(errorBanner).toBeTruthy();
    const traceSpan = fixture.nativeElement.querySelector('[data-testid="context-error-trace"]');
    expect(traceSpan).toBeTruthy();
    expect(traceSpan.textContent).toContain('TRC-ERR-999');
    expect(fixture.nativeElement.querySelector('[editor-footer]')).toBeNull();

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

    await component.retryContextAndBoundary();
    await flushInit();

    expect(component.contextService.isReady()).toBe(true);
  });

  it('should render no-orchard banner when contextService is in NO_ORCHARD state', async () => {
    await setupTestBed(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.contextService.isNoOrchard()).toBe(true);
    const noOrchardBanner = fixture.nativeElement.querySelector(
      '[data-testid="context-no-orchard"]',
    );
    expect(noOrchardBanner).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[editor-footer]')).toBeNull();
  });

  it('should track dirty state when draft coordinates are modified', async () => {
    await setupTestBed(validOrchardId);
    vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
    vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
      coordinates: mockCoords,
      isConfigured: true,
      rowVersion: 'VER1=',
    });

    await flushInit();

    expect(component.isDirty()).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);

    // Modify coordinate
    const modifiedCoords: PolygonCoordinates = [
      [
        [106.685, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.685, 10.77],
      ],
    ];
    component.onCoordinatesChange(modifiedCoords);
    fixture.detectChanges();

    expect(component.isDirty()).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(true);

    // Revert changes
    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    vi.spyOn(confirmationService, 'confirm').mockImplementation((options) => {
      options.accept?.();
      return confirmationService;
    });
    await component.revertChanges();
    fixture.detectChanges();

    expect(component.isDirty()).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('should call saveBoundary when save button is clicked and state is valid', async () => {
    await setupTestBed(validOrchardId);
    vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
    vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
      coordinates: mockCoords,
      isConfigured: true,
      rowVersion: 'VER1=',
    });
    const saveSpy = vi.spyOn(boundaryService, 'saveBoundary').mockResolvedValue({
      orchardId: validOrchardId,
      boundary: { type: 'Polygon', coordinates: mockCoords },
      rowVersion: 'VER2=',
    });

    await flushInit();

    // Make dirty and valid
    component.isValid.set(true);
    const dirtyCoords: PolygonCoordinates = [
      [
        [106.681, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.681, 10.77],
      ],
    ];
    component.onCoordinatesChange(dirtyCoords);
    fixture.detectChanges();

    await component.saveBoundary();

    expect(saveSpy).toHaveBeenCalledWith(validOrchardId, dirtyCoords, 'VER1=');
    expect(component.rowVersion()).toBe('VER2=');
    // Ensure draft coordinates synchronized with server return value (mockCoords)
    expect(component.draftCoordinates()).toEqual(mockCoords);
  });

  it('should display safe-save banner and lock save when state is UNKNOWN_OUTCOME_LOCKED', async () => {
    await setupTestBed(validOrchardId);
    fixture.detectChanges();

    boundaryService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
    fixture.detectChanges();

    expect(component.isSaveLocked()).toBe(true);
    const banner = fixture.nativeElement.querySelector('p-message[severity="error"]');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Mất kết nối máy chủ');
  });

  it('should display concurrency conflict banner when state is CONFLICT_409', async () => {
    await setupTestBed(validOrchardId);
    fixture.detectChanges();

    boundaryService.setSaveState('CONFLICT_409');
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('p-message[severity="warn"]');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain('Xung đột phiên bản');
  });

  it('should format business error MemberOrchard.ZonesOutsideCorrectedBoundary', async () => {
    await setupTestBed(validOrchardId);
    const msg = component.formatBusinessError('MemberOrchard.ZonesOutsideCorrectedBoundary');
    expect(msg).toContain('Không thể thu nhỏ ranh giới');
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

  it('should block reloadBoundary when state is SAVING_LOCKED', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    const loadSpy = vi
      .spyOn(boundaryService, 'loadBoundary')
      .mockResolvedValue({ coordinates: [], isConfigured: false, rowVersion: undefined });
    boundaryService.setSaveState('SAVING_LOCKED');

    await component.reloadBoundary();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('should open reconcile dialog and call reconcileBoundary upon explicit executeReconcile when state is UNKNOWN_OUTCOME_LOCKED', async () => {
    await setupTestBed(validOrchardId);
    component.orchardId.set(validOrchardId);
    boundaryService.setSaveState('UNKNOWN_OUTCOME_LOCKED');

    const reconcileSpy = vi
      .spyOn(boundaryService, 'reconcileBoundary')
      .mockImplementation(async () => {
        boundaryService.setCanonicalBoundary({
          orchardId: validOrchardId,
          boundary: { type: 'Polygon', coordinates: mockCoords },
          rowVersion: 'VER_REC=',
        });
        boundaryService.setSaveState('IDLE_PRISTINE');
        return { coordinates: mockCoords, isConfigured: true, rowVersion: 'VER_REC=' };
      });

    await component.reloadBoundary();
    expect(component.isReconcileConfirmOpen()).toBe(true);

    await component.executeReconcile();

    expect(reconcileSpy).toHaveBeenCalledWith(validOrchardId);
    expect(component.draftCoordinates()).toEqual(mockCoords);
    expect(component.rowVersion()).toBe('VER_REC=');
    expect(component.isDirty()).toBe(false);
    expect(component.isReconcileConfirmOpen()).toBe(false);
  });

  it('should dispatch an error toast via MessageService for HTTP 400 validation error without duplicate banner', async () => {
    await setupTestBed(validOrchardId);
    await flushInit();

    component.isValid.set(true);
    const dirtyCoords: PolygonCoordinates = [
      [
        [106.681, 10.77],
        [106.75, 10.77],
        [106.75, 10.78],
        [106.681, 10.78],
        [106.681, 10.77],
      ],
    ];
    component.onCoordinatesChange(dirtyCoords);
    component.rowVersion.set('VER1=');
    fixture.detectChanges();

    const messageService = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messageService, 'add');
    const mockHttpError = new HttpErrorResponse({
      status: 400,
      error: {
        errorCode: 'Validation.Failed',
        detail: 'Validation failed',
        traceId: 'TRACE-UUID-999',
        unmappedErrors: ['Boundary.RingInvalid'],
      },
    });

    vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(mockHttpError);

    await component.saveBoundary();

    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Lỗi xác thực dữ liệu',
        detail: expect.stringContaining('TRACE-UUID-999'),
      }),
    );
    expect(addSpy.mock.calls[0][0].detail).toContain('Dữ liệu gửi lên không hợp lệ.');
    expect(addSpy.mock.calls[0][0].detail).not.toContain('Validation failed');

    // Verify duplicate inline banner is NOT rendered
    const banner = fixture.nativeElement.querySelector('p-message[data-testid="business-error"]');
    expect(banner).toBeNull();
  });

  it('should not dispatch component toast when error is already handled by errorInterceptor (HandledHttpError)', async () => {
    await setupTestBed(validOrchardId);
    await flushInit();

    component.isValid.set(true);
    const dirtyCoords: PolygonCoordinates = [
      [
        [106.681, 10.77],
        [106.75, 10.77],
        [106.75, 10.78],
        [106.681, 10.78],
        [106.681, 10.77],
      ],
    ];
    component.onCoordinatesChange(dirtyCoords);
    component.rowVersion.set('VER1=');
    fixture.detectChanges();

    const messageService = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messageService, 'add');
    const handledErr = new HandledHttpError(new HttpErrorResponse({ status: 409 }));
    vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(handledErr);

    await component.saveBoundary();

    expect(addSpy).not.toHaveBeenCalled();
  });

  it('R3-A: should not dispatch component toast when error is AttemptCancelledError or SessionDiscardedError within unchanged epoch', async () => {
    await setupTestBed(validOrchardId);
    await flushInit();

    component.isValid.set(true);
    const dirtyCoords: PolygonCoordinates = [
      [
        [106.681, 10.77],
        [106.75, 10.77],
        [106.75, 10.78],
        [106.681, 10.78],
        [106.681, 10.77],
      ],
    ];
    component.onCoordinatesChange(dirtyCoords);
    component.rowVersion.set('VER1=');
    fixture.detectChanges();

    const messageService = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messageService, 'add');

    // Reject with AttemptCancelledError
    const cancelledErr = Object.assign(new Error('Operation cancelled by consumer'), {
      name: 'AttemptCancelledError',
    });
    vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(cancelledErr);

    await component.saveBoundary();

    expect(addSpy).not.toHaveBeenCalled();

    // Reject with SessionDiscardedError
    const discardedErr = Object.assign(new Error('Session discarded by consumer'), {
      name: 'SessionDiscardedError',
    });
    vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(discardedErr);

    await component.saveBoundary();

    expect(addSpy).not.toHaveBeenCalled();
  });

  describe('R5-A: Session, Role, and Epoch Invalidation to Local Draft and Continuations', () => {
    it('should immediately clear draft, rowVersion, and isConfigured when session becomes unauthenticated', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      component.draftCoordinates.set(mockCoords);
      component.isConfigured.set(true);
      component.rowVersion.set('VER1=');
      component.mapMode.set('draw-exterior');
      fixture.detectChanges();

      mockAuth.sessionState.set('unauthenticated');
      fixture.detectChanges();

      expect(component.draftCoordinates()).toEqual([]);
      expect(component.isConfigured()).toBe(false);
      expect(component.rowVersion()).toBeUndefined();
      expect(component.mapMode()).toBe('view');
    });

    it('should immediately clear draft when currentRole changes away from OrchardOwner', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      component.draftCoordinates.set(mockCoords);
      component.rowVersion.set('VER1=');
      fixture.detectChanges();

      mockAuth.currentRole.set('Worker');
      fixture.detectChanges();

      expect(component.draftCoordinates()).toEqual([]);
      expect(component.rowVersion()).toBeUndefined();
    });

    it('should drop in-flight save response and not revive state if context changes during save', async () => {
      mockAuth.sessionState.set('authenticated');
      mockAuth.currentRole.set('OrchardOwner');
      mockAuth.sessionEpoch.set(1);

      await setupTestBed(validOrchardId);
      component.orchardId.set(validOrchardId);
      component.draftCoordinates.set(mockCoords);
      component.isValid.set(true);

      let resolveSave!: (dto: BoundaryDto) => void;
      const deferredSave = new Promise<BoundaryDto>((resolve) => (resolveSave = resolve));
      vi.spyOn(boundaryService, 'saveBoundary').mockReturnValue(deferredSave);

      const savePromise = component.saveBoundary();

      // Context changes while save is in-flight
      mockAuth.sessionEpoch.set(2);
      fixture.detectChanges();

      expect(component.draftCoordinates()).toEqual([]);

      // Resolve the delayed save response
      resolveSave({
        orchardId: validOrchardId,
        boundary: { type: 'Polygon', coordinates: mockCoords },
        rowVersion: 'REVIVED_VER=',
      });
      await savePromise;
      fixture.detectChanges();

      // State remains cleared; stale response did NOT revive state
      expect(component.draftCoordinates()).toEqual([]);
      expect(component.rowVersion()).toBeUndefined();
      expect(component.isConfigured()).toBe(false);
    });
  });

  describe('Split Workspace Slot Projection & Metrics', () => {
    it('should project boundary metrics header and footer save buttons into map-editor slots', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });
      await flushInit();

      const headerSlot = fixture.nativeElement.querySelector('[editor-header]');
      expect(headerSlot).not.toBeNull();
      expect(headerSlot.textContent).toContain('Thông số ranh giới');
      expect(headerSlot.textContent).toContain('Đã cấu hình');
      expect(component.vertexCount()).toBe(4);
      expect(component.holeCount()).toBe(0);

      // Make dirty to render Discard button in footer
      component.onCoordinatesChange([]);
      fixture.detectChanges();

      const footerSlot = fixture.nativeElement.querySelector('[editor-footer]');
      expect(footerSlot).not.toBeNull();
      const buttons = footerSlot.querySelectorAll('button');
      expect(buttons.length).toBe(2);
      expect(buttons[0].textContent).toContain('Hủy thay đổi');
      expect(buttons[1].textContent).toContain('Lưu ranh giới');
    });
  });

  describe('Condition A & B: Intermediate 2-Vertex Path, Guard, and Error Handling', () => {
    it('should display intermediate 2-vertex diagnostic warning banner when ring has fewer than 3 distinct vertices', async () => {
      await setupTestBed(validOrchardId);
      await flushInit();

      // Degenerate intermediate ring with 2 distinct vertices (length 3: [p0, p1, p0])
      const twoVertexCoords: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.68, 10.77],
        ],
      ];

      component.onCoordinatesChange(twoVertexCoords);
      fixture.detectChanges();

      expect(component.isUnderMinVertices()).toBe(true);
      expect(component.isValid()).toBe(false);

      const warnBanner = fixture.nativeElement.querySelector('p-message[severity="warn"]');
      expect(warnBanner).toBeTruthy();
      expect(warnBanner.textContent).toMatch(/Notice|Lưu ý/);
    });

    it('should guard saveBoundary and not dispatch HTTP call when invalid, not dirty, or save locked', async () => {
      await setupTestBed(validOrchardId);
      await flushInit();

      const saveSpy = vi.spyOn(boundaryService, 'saveBoundary');

      // 1. Not dirty
      component.isValid.set(true);
      boundaryService.setSaveState('IDLE_PRISTINE');
      await component.saveBoundary();
      expect(saveSpy).not.toHaveBeenCalled();

      // 2. Dirty but invalid
      const twoVertexCoords: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.68, 10.77],
        ],
      ];
      component.onCoordinatesChange(twoVertexCoords);
      component.isValid.set(false);
      await component.saveBoundary();
      expect(saveSpy).not.toHaveBeenCalled();

      // 3. Save locked
      component.isValid.set(true);
      boundaryService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      await component.saveBoundary();
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('should preserve lock, draft, and rings when reconcileBoundary fails with unknown error', async () => {
      await setupTestBed(validOrchardId);
      await flushInit();
      component.orchardId.set(validOrchardId);
      boundaryService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      component.draftCoordinates.set(mockCoords);

      vi.spyOn(boundaryService, 'reconcileBoundary').mockRejectedValue(new Error('Network Fail'));

      await component.reloadBoundary();
      expect(component.isReconcileConfirmOpen()).toBe(true);

      await component.executeReconcile();
      fixture.detectChanges();

      expect(component.isSaveLocked()).toBe(true);
      expect(component.draftCoordinates()).toEqual(mockCoords);
    });

    it('should disable Save button in DOM when polygon is degraded to intermediate 2-vertex ring resulting in 0 HTTP calls, and re-enable upon repair', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });
      const saveSpy = vi.spyOn(boundaryService, 'saveBoundary');

      fixture.detectChanges();
      await fixture.whenStable();

      // Degenerate intermediate ring with 2 distinct vertices (length 3: [p0, p1, p0])
      const twoVertexCoords: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.68, 10.77],
        ],
      ];

      component.onCoordinatesChange(twoVertexCoords);
      component.onValidationChange({
        isValid: false,
        errors: ['Polygon must have at least 3 distinct vertices.'],
        warnings: [],
      });
      fixture.detectChanges();

      expect(component.isDirty()).toBe(true);
      expect(component.isValid()).toBe(false);
      expect(component.isUnderMinVertices()).toBe(true);

      // Verify Save button in DOM is disabled
      const footerSlot = fixture.nativeElement.querySelector('[editor-footer]');
      const saveBtn: HTMLButtonElement = footerSlot.querySelector('button[severity="primary"]');
      expect(saveBtn.disabled).toBe(true);

      // Trigger saveBoundary - must produce 0 HTTP calls
      await component.saveBoundary();
      expect(saveSpy).not.toHaveBeenCalled();

      // Repair polygon by adding a 3rd distinct vertex
      const repairedCoords: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.78],
          [106.68, 10.77],
        ],
      ];
      component.onCoordinatesChange(repairedCoords);
      component.onValidationChange({
        isValid: true,
        errors: [],
        warnings: [],
      });
      fixture.detectChanges();

      expect(component.isValid()).toBe(true);
      expect(component.isUnderMinVertices()).toBe(false);
      expect(saveBtn.disabled).toBe(false);
    });
  });

  describe('Existing vs Empty Boundary State (Orchard A vs Orchard B)', () => {
    it('should display Configured tag and metrics and hide No Boundary banner when isConfigured is true', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await flushInit();

      expect(component.isConfigured()).toBe(true);
      const noBoundaryBanner = fixture.nativeElement.querySelector('p-message[severity="info"]');
      expect(noBoundaryBanner).toBeNull();

      const headerSlot = fixture.nativeElement.querySelector('[editor-header]');
      expect(headerSlot.textContent).toContain('Đã cấu hình');
    });

    it('should display map drawing instructions and the Not Configured tag when the boundary is empty', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: [],
        isConfigured: false,
        rowVersion: undefined,
      });

      await flushInit();

      expect(component.isConfigured()).toBe(false);
      const noBoundaryBanner = fixture.nativeElement.querySelector('p-message[severity="info"]');
      expect(noBoundaryBanner).toBeTruthy();
      expect(noBoundaryBanner.textContent).toContain('Vườn chưa cấu hình ranh giới');
      expect(noBoundaryBanner.textContent).toContain(
        'Trong chế độ vẽ, nhấp hoặc chạm vào bản đồ để đặt ít nhất ba đỉnh, rồi chọn lại đỉnh đầu tiên để khép kín ranh giới.',
      );

      const headerSlot = fixture.nativeElement.querySelector('[editor-header]');
      expect(headerSlot.textContent).toContain('Chưa cấu hình');
    });

    it('R2-C: should display loadError banner with Reload button when loadBoundary fails, and isolate from empty boundary', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'loadBoundary').mockRejectedValue(new Error('Network error'));

      await flushInit();

      expect(component.loadError()).toBe(true);
      expect(component.isConfigured()).toBe(false);

      // Error banner must be rendered
      const errorBanner = fixture.nativeElement.querySelector('p-message[severity="error"]');
      expect(errorBanner).toBeTruthy();
      expect(errorBanner.textContent).toContain('Tải dữ liệu ranh giới thất bại');

      // Unconfigured notice must NOT be rendered when loadError is true
      const infoBanner = fixture.nativeElement.querySelector('p-message[severity="info"]');
      expect(infoBanner).toBeNull();

      // Click reload button in banner
      const reloadSpy = vi.spyOn(component, 'reloadBoundary');
      const reloadBtn: HTMLButtonElement | null = errorBanner.querySelector('button');
      expect(reloadBtn).toBeTruthy();
      reloadBtn?.click();
      expect(reloadSpy).toHaveBeenCalled();
    });

    it('should not render a permanent Reload button in the page header', async () => {
      await setupTestBed(validOrchardId);
      await flushInit();

      const header = fixture.nativeElement.querySelector('header');
      expect(header).toBeTruthy();
      const headerReloadBtn = header.querySelector('button');
      expect(headerReloadBtn).toBeNull();
    });

    it('R2-B: should apply min-h-14 to action buttons in header and footer', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      fixture.detectChanges();
      await fixture.whenStable();

      // Make dirty to reveal discard button
      component.onCoordinatesChange([]);
      component.onValidationChange({ isValid: false, errors: [], warnings: [] });
      fixture.detectChanges();

      const footerSlot = fixture.nativeElement.querySelector('[editor-footer]');
      const buttons: HTMLButtonElement[] = Array.from(footerSlot.querySelectorAll('button'));
      expect(buttons.length).toBe(2); // Discard Changes and Save Boundary
      buttons.forEach((btn) => {
        expect(btn.classList.contains('min-h-14')).toBe(true);
      });
    });

    it('should preserve boundary draft geometry, ring count, view, and vector features across base map toggle ON/OFF', async () => {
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
            urlStr === `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeApiKey}`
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
          return Promise.reject(new Error(`Fail-closed unexpected fetch URL in test: ${urlStr}`));
        });

      try {
        await setupTestBed(validOrchardId);
        vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
        vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
          coordinates: mockCoords,
          isConfigured: true,
          rowVersion: 'VER1=',
        });
        await flushInit();
        await TestBed.inject(MapConfigService).reload();
        fixture.detectChanges();

        const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
        expect(mapEditorDe).toBeTruthy();
        const mapEditor = mapEditorDe.componentInstance;
        if (!(mapEditor instanceof MapEditorComponent)) {
          throw new Error('Expected mapEditor to be MapEditorComponent');
        }

        expect(component.draftCoordinates()).toEqual(mockCoords);
        expect(component.vertexCount()).toBe(4);
        expect(mapEditor.isTilesEnabled()).toBe(false);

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
        const initialCoords = component.draftCoordinates();

        // Native click base map toggle button -> opens privacy dialog
        const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
        expect(toggleBtn).toBeTruthy();
        toggleBtn.click();
        fixture.detectChanges();
        expect(mapEditor.showTilePrivacyNotice()).toBe(true);

        // Native click Enable button inside dialog
        const dialogButtons: HTMLButtonElement[] = Array.from(
          document.querySelectorAll('.p-dialog-footer button, .p-dialog button'),
        );
        const enableBtn = dialogButtons.find(
          (btn) =>
            btn.textContent?.includes('Enable') ||
            btn.textContent?.includes('Kích hoạt') ||
            btn.classList.contains('p-button-primary'),
        );
        expect(enableBtn).toBeTruthy();
        enableBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(mapEditor.isTilesEnabled()).toBe(true);
        expect(Reflect.get(mapEditor, 'mapInstance')).toBe(initialMap);
        expect(initialMap.getView()).toBe(initialView);
        expect(Reflect.get(mapEditor, 'vectorLayer')).toBe(initialVectorLayer);
        expect(Reflect.get(mapEditor, 'vectorSource')).toBe(initialVectorSource);
        expect(initialVectorSource.getFeatures()[0]).toBe(initialFeature);
        expect(component.draftCoordinates()).toEqual(initialCoords);
        expect(component.vertexCount()).toBe(4);
        expect(component.holeCount()).toBe(0);

        // Native click toggle button to turn OFF
        toggleBtn.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(mapEditor.isTilesEnabled()).toBe(false);
        expect(Reflect.get(mapEditor, 'mapInstance')).toBe(initialMap);
        expect(initialMap.getView()).toBe(initialView);
        expect(Reflect.get(mapEditor, 'vectorLayer')).toBe(initialVectorLayer);
        expect(Reflect.get(mapEditor, 'vectorSource')).toBe(initialVectorSource);
        expect(initialVectorSource.getFeatures()[0]).toBe(initialFeature);
        expect(component.draftCoordinates()).toEqual(initialCoords);
        expect(component.vertexCount()).toBe(4);
        expect(component.holeCount()).toBe(0);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('should bind authoritative initial fit properties and side panel state to map editor', async () => {
      await setupTestBed(validOrchardId);
      vi.spyOn(boundaryService, 'canonicalCoordinates').mockReturnValue(mockCoords);
      vi.spyOn(boundaryService, 'loadBoundary').mockResolvedValue({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });
      await flushInit();

      const mapEditorDe = fixture.debugElement.query(By.directive(MapEditorComponent));
      expect(mapEditorDe).toBeTruthy();
      const mapEditor = mapEditorDe.componentInstance;
      if (!(mapEditor instanceof MapEditorComponent)) {
        throw new Error('Expected mapEditor to be MapEditorComponent');
      }

      expect(mapEditor.initialFitCoordinates()).toEqual(mockCoords);
      expect(mapEditor.isDataReady()).toBe(true);
      expect(mapEditor.contextEpoch()).toBe(component.contextEpoch());
      expect(mapEditor.isPanelOpen()).toBe(false);
    });
  });
});
