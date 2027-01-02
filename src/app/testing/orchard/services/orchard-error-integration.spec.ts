import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef, Component, signal, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateService,
} from '@ngx-translate/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Toast } from 'primeng/toast';
import { Api } from '@api/api';
import { provideApiConfiguration } from '@api/api-configuration';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import { environment } from '@env/environment';
import { errorInterceptor } from '@core/http/error.interceptor';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { OrchardBoundaryComponent } from '@features/orchard-management/orchard-map/components/orchard-boundary';
import { PolygonCoordinates } from '@features/orchard-management/orchard-map/models/orchard-geo.model';
import { parseOrchardError } from '@core/orchard-context/utils/orchard-error.util';
import { OrchardZonesComponent } from '@features/orchard-management/orchard-map/components/orchard-zones';
import { OrchardBoundaryService } from '@features/orchard-management/orchard-map/services/orchard-boundary.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardZoneService } from '@features/orchard-management/orchard-map/services/orchard-zone.service';

@Component({
  selector: 'app-test-toast-boundary-host',
  template: `
    <p-toast />
    <app-orchard-boundary />
  `,
  imports: [Toast, OrchardBoundaryComponent],
})
class TestToastBoundaryHostComponent {
  @ViewChild(OrchardBoundaryComponent) boundaryComponent!: OrchardBoundaryComponent;
}

@Component({
  selector: 'app-test-toast-zones-host',
  template: `
    <p-toast />
    <app-orchard-zones />
  `,
  imports: [Toast, OrchardZonesComponent],
})
class TestToastZonesHostComponent {
  @ViewChild(OrchardZonesComponent) zonesComponent!: OrchardZonesComponent;
}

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
const enContent = fs.readFileSync(path.resolve(process.cwd(), 'public/i18n/en.json'), 'utf-8');
const viCatalog: Record<string, string> = JSON.parse(viContent);
const enCatalog: Record<string, string> = JSON.parse(enContent);

/**
 * Checks markup, including accessibility attributes and copy affordances, for error metadata leaks.
 * @param root - Rendered feature or document element.
 * @param sentinels - Backend strings supplied by the current HTTP response.
 */
function expectSafeErrorMarkup(root: Element, ...sentinels: string[]): void {
  for (const sentinel of [...sentinels, 'Trace ID', 'Mã vết']) {
    expect(root.outerHTML).not.toContain(sentinel);
  }
  expect(root.querySelector('[cdkCopyToClipboard], [data-testid*="copy-trace"]')).toBeNull();
}

describe('OrchardErrorIntegrationSpec with ErrorInterceptor', () => {
  let boundaryService: OrchardBoundaryService;
  let zoneService: OrchardZoneService;
  let httpTesting: HttpTestingController;
  let authEpochSignal: ReturnType<typeof signal<number>>;
  let authStateSignal: ReturnType<
    typeof signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>
  >;
  let authRoleSignal: ReturnType<typeof signal<string | null>>;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const zoneId = '22222222-2222-2222-2222-222222222222';

  /**
   * Completes owned-list discovery before checking the selected boundary request.
   * @returns {Promise<TestRequest>} Orchard map request for the selected orchard.
   */
  async function selectedMap(): Promise<TestRequest> {
    const lists = httpTesting.match((request) => request.url.endsWith('/api/member-orchards/mine'));
    expect(lists.length).toBeLessThanOrEqual(1);
    for (const list of lists)
      list.flush({ items: [{ id: orchardId }], metadata: { totalCount: 1 } });
    await Promise.resolve();
    await Promise.resolve();
    const map = httpTesting.expectOne((request) => request.url.includes('/api/orchardmap'));
    expect(map.request.params.get('OrchardId')).toBe(orchardId);
    return map;
  }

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

  beforeEach(() => {
    authEpochSignal = signal<number>(1);
    authStateSignal = signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>(
      'authenticated',
    );
    authRoleSignal = signal<string | null>('OrchardOwner');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'not-found', component: class {} }]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        MessageService,
        {
          provide: TokenStorageService,
          useValue: {
            getSharedEpoch: () => 1,
            getTombstone: () => null,
            getRevokedEpoch: () => null,
            isRevoked: () => false,
          },
        },
        Api,
        provideApiConfiguration(environment.apiBaseUrl),
        OrchardBoundaryService,
        OrchardZoneService,
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: signal(orchardId),
            status: signal('READY'),
            errorMessage: signal(null),
            isLoading: signal(false),
            isReady: signal(true),
            isNoOrchard: signal(false),
            isError: signal(false),
            ensureInitialized: vi.fn().mockResolvedValue({ orchardId, status: 'Active' }),
            retry: vi.fn().mockResolvedValue({ orchardId, status: 'Active' }),
            refreshContext: vi.fn().mockResolvedValue({ orchardId, status: 'Active' }),
          },
        },
        {
          provide: AuthService,
          useValue: {
            sessionState: authStateSignal,
            sessionEpoch: authEpochSignal,
            currentRole: authRoleSignal,
          },
        },
      ],
    });

    boundaryService = TestBed.inject(OrchardBoundaryService);
    zoneService = TestBed.inject(OrchardZoneService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      httpTesting.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  describe('parseOrchardError standalone normalization', () => {
    it('should correctly normalize HandledHttpError', () => {
      const err = new HandledHttpError({
        status: 409,
        errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
        traceId: 'trace-123',
        problem: {
          title: 'Conflict',
          detail: 'Zone falls outside',
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          traceId: 'trace-123',
        },
      });

      const parsed = parseOrchardError(err);
      expect(parsed.status).toBe(409);
      expect(parsed.errorCode).toBe('MemberOrchard.ZonesOutsideCorrectedBoundary');
      expect(parsed.traceId).toBe('trace-123');
      expect(parsed.detail).toBe('Zone falls outside');
    });

    it('should correctly normalize ValidationErrors', () => {
      const err = new ValidationErrors(
        [{ field: 'ZoneName', code: 'NotEmpty', message: 'ZoneName is required' }],
        { errorCode: 'Common.ValidationError', traceId: 'trace-val', detail: 'Invalid input' },
      );

      const parsed = parseOrchardError(err);
      expect(parsed.status).toBe(400);
      expect(parsed.errorCode).toBe('Common.ValidationError');
      expect(parsed.traceId).toBe('trace-val');
      expect(parsed.validationErrors).toHaveLength(1);
      expect(parsed.validationErrors?.[0].field).toBe('ZoneName');
    });
  });

  describe('Boundary Error Pipeline with errorInterceptor', () => {
    it('should intercept 404 MemberOrchard.OrchardNotFound on GET and transition to readable error', async () => {
      const loadPromise = boundaryService.loadBoundary(orchardId);

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.OrchardNotFound',
          title: 'Not Found',
          detail: 'Orchard does not exist',
          status: 404,
        },
        { status: 404, statusText: 'Not Found' },
      );

      await expect(loadPromise).rejects.toBeInstanceOf(HandledHttpError);
      await expect(loadPromise).rejects.toMatchObject({
        status: 404,
        errorCode: 'MemberOrchard.OrchardNotFound',
        problem: { title: 'Not Found', detail: 'Orchard does not exist' },
      });
      expect(boundaryService.isLoading()).toBe(false);
      expect(boundaryService.loadError()).toBe('Failed to load orchard boundary');
    });

    it('should intercept 409 MemberOrchard.ZonesOutsideCorrectedBoundary and transition to BUSINESS_ERROR_409', async () => {
      const savePromise = boundaryService.saveBoundary(orchardId, mockCoords, 'VER1=');

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          title: 'Zones outside boundary',
          detail: 'Existing zone coordinates extend beyond adjusted boundary',
          status: 409,
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(savePromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(boundaryService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(boundaryService.saveError()).toBe(
        'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
      );
    });

    it('should intercept 409 Common.ConcurrencyConflict and transition to CONFLICT_409', async () => {
      const savePromise = boundaryService.saveBoundary(orchardId, mockCoords, 'OLD_VER=');

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      req.flush(
        {
          errorCode: 'Common.ConcurrencyConflict',
          title: 'Concurrency conflict',
          status: 409,
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(savePromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(boundaryService.saveState()).toBe('CONFLICT_409');
      expect(boundaryService.saveError()).toContain('updated by another session');
    });

    it('should intercept 503 Service Unavailable, wrap as HandledHttpError, and lock mutation state', async () => {
      const savePromise = boundaryService.saveBoundary(orchardId, mockCoords, 'VER1=');

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      req.flush(
        { title: 'Service Unavailable', status: 503 },
        { status: 503, statusText: 'Service Unavailable' },
      );

      await expect(savePromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(boundaryService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(boundaryService.saveError()).toContain('saving is locked');
    });
  });

  describe('Zone Error Pipeline with errorInterceptor', () => {
    it('should intercept 409 Zone.CannotDeleteWithRows on DELETE and transition to BUSINESS_ERROR_409', async () => {
      const delPromise = zoneService.deleteZone(orchardId, zoneId, 'ROW_VER=');

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.params.get('rowVersion') === 'ROW_VER=',
      );
      delReq.flush(
        {
          errorCode: 'Zone.CannotDeleteWithRows',
          title: 'Zone contains rows',
          status: 409,
          traceId: 'trace-409-rows-1',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(delPromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(zoneService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(zoneService.saveError()).toBe('Zone.CannotDeleteWithRows');
      expect(zoneService.traceId()).toBe('trace-409-rows-1');
    });

    it('should intercept 409 Zone.OverlapsWithExistingZone on create and transition to BUSINESS_ERROR_409', async () => {
      const createPromise = zoneService.createZone(orchardId, {
        zoneName: 'Overlapping',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      req.flush(
        {
          errorCode: 'Zone.OverlapsWithExistingZone',
          title: 'Geometry overlaps existing zone',
          status: 409,
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(zoneService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(zoneService.saveError()).toBe('Zone.OverlapsWithExistingZone');
    });

    it('should intercept 409 Zone.NameAlreadyExists on create, retain draft, and handle via interceptor without double toast', async () => {
      const createPromise = zoneService.createZone(orchardId, {
        zoneName: 'Allocation Fail Zone',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      req.flush(
        {
          errorCode: 'Zone.NameAlreadyExists',
          title: 'Zone name already exists',
          status: 409,
          traceId: 'TRACE-ALLOC-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await expect(createPromise).rejects.toBeInstanceOf(HandledHttpError);
      expect(zoneService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(zoneService.traceId()).toBe('TRACE-ALLOC-409');
      expect(zoneService.fieldErrors()).toEqual({ zoneName: ['This name is already in use.'] });
      // Single request dispatched, no client-side retry loop
      httpTesting.expectNone(`${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`);
    });

    it('should reject with ValidationErrors and map legacy dictionary fields to safe keys', async () => {
      const createPromise = zoneService.createZone(orchardId, {
        zoneName: 'No Code',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: {
            ZoneName: ['The ZoneName field is required.'],
          },
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(createPromise).rejects.toBeInstanceOf(ValidationErrors);
      expect(zoneService.saveState()).toBe('EDITING_DIRTY');
      expect(zoneService.saveError()).toBeNull();
      expect(zoneService.fieldErrors()).toEqual({ zoneName: ['Submitted data is invalid.'] });
      expect(zoneService.unmappedErrors()).toEqual([]);
    });

    it('should intercept 400 validation error with detail, mapped, unmapped, indexed, and empty fields', async () => {
      const createPromise = zoneService.createZone(orchardId, {
        zoneName: 'Khu A1',
        coordinates: mockCoords,
      });

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'One or more validation errors occurred.',
          status: 400,
          detail: 'Validation failed across multiple fields.',
          traceId: 'TRACE-HTTP-400-ALL',
          validationErrors: [
            {
              field: 'ZoneName',
              code: 'Zone.ZoneName.TooLong',
              message: 'Zone name is too long',
            },
            {
              field: 'zonePolygon.coordinates[0]',
              code: 'Coordinates.RingUnclosed',
              message: 'Linear ring must be closed',
            },
            {
              field: 'CustomUnmappedProperty',
              code: 'Custom.InvalidRule',
              message: 'Custom field invalid',
            },
            { field: '', code: 'GeneralEntityError', message: 'Entity-level constraint broken' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(createPromise).rejects.toBeInstanceOf(ValidationErrors);
      expect(zoneService.saveState()).toBe('EDITING_DIRTY');
      expect(zoneService.saveError()).toBeNull();
      expect(zoneService.traceId()).toBe('TRACE-HTTP-400-ALL');

      const fields = zoneService.fieldErrors();
      expect(fields['zoneCode']).toBeUndefined();
      expect(fields['zoneName']).toEqual(['Zone name must not exceed 100 characters.']);
      expect(fields['zonePolygon']).toBeUndefined();

      const unmapped = zoneService.unmappedErrors();
      expect(unmapped).toEqual(['Submitted data is invalid.']);
    });

    it('should intercept 400 boundary validation error with detail, traceId, and unmapped errors', async () => {
      const savePromise = boundaryService.saveBoundary(orchardId, mockCoords, 'VER1=');

      const req = httpTesting.expectOne(
        `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Boundary validation failed',
          status: 400,
          detail: 'Boundary coordinates violate spatial constraints.',
          traceId: 'TRACE-BOUNDARY-400',
          validationErrors: [
            {
              field: 'boundary.coordinates[0]',
              code: 'MemberOrchard.Boundary.InvalidFormat',
              message: 'Ring invalid',
            },
            { field: '', code: 'Common.ValidationFailed', message: 'Boundary area too small' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await expect(savePromise).rejects.toBeInstanceOf(ValidationErrors);
      await expect(savePromise).rejects.toMatchObject({
        validationErrors: expect.arrayContaining([
          expect.objectContaining({ field: 'boundary.coordinates[0]' }),
        ]),
      });
      expect(boundaryService.saveState()).toBe('EDITING_DIRTY');
      // Code-first: 'MemberOrchard.Boundary.InvalidFormat' resolves to translated message, NOT raw detail
      expect(boundaryService.saveError()).toBe('Boundary GeoJSON format is invalid.');
      expect(boundaryService.traceId()).toBe('TRACE-BOUNDARY-400');
      expect(boundaryService.unmappedErrors()).toEqual([
        'Boundary GeoJSON format is invalid.',
        'Submitted data is invalid.',
      ]);
    });
  });

  describe('Actual Interceptor -> Service -> Component DOM Error Rendering', () => {
    const flushInit = async (fixture: ComponentFixture<unknown>) => {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const initZonesReqs = httpTesting.match(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'GET',
      );
      for (const req of initZonesReqs) {
        req.flush({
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
      }
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const initBoundaryReqs = httpTesting.match(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      for (const req of initBoundaryReqs) {
        req.flush({
          coordinates: [],
          isConfigured: false,
          rowVersion: 'VER1=',
        });
      }
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('should translate ProblemDetails validation error codes through interceptor and service to Boundary component DOM', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Validation Error': 'Lỗi xác thực',
        'Boundary geometry is required.': 'Hình học ranh giới là bắt buộc.',
        'Boundary GeoJSON format is invalid.': 'Định dạng GeoJSON ranh giới không hợp lệ.',
        'Submitted data is invalid.': 'Dữ liệu đã gửi không hợp lệ.',
      });
      translate.use('vi');

      const fixture = TestBed.createComponent(OrchardBoundaryComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const savePromise = component.saveBoundary();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Validation failed',
          status: 400,
          traceId: 'TRACE-HTTP-400-DOM',
          validationErrors: [
            { field: 'boundary', code: 'MemberOrchard.Boundary.Required' },
            { field: 'coordinates[0]', code: 'MemberOrchard.Boundary.InvalidFormat' },
            { field: '', code: 'Common.ValidationFailed' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      // R1: Redundant inline validation banner removed; single-owner error toast dispatched
      const banner = fixture.nativeElement.querySelector('p-message[severity="error"]');
      expect(banner).toBeNull();

      expect(addSpy).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi xác thực',
          detail:
            'Hình học ranh giới là bắt buộc., Định dạng GeoJSON ranh giới không hợp lệ., Dữ liệu đã gửi không hợp lệ.',
        }),
      );
      expect(boundaryService.traceId()).toBe('TRACE-HTTP-400-DOM');
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRACE-HTTP-400-DOM',
        'coordinates[0]',
        'Validation failed',
        'MemberOrchard.Boundary.Required',
        'MemberOrchard.Boundary.InvalidFormat',
        'Common.ValidationFailed',
      );
    });

    it('R2-A: should discard error toast when session epoch changes before Boundary save rejects', async () => {
      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(OrchardBoundaryComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveBoundary();

      // Change session epoch to simulate session expiry/switch during in-flight request
      authEpochSignal.set(2);

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          title: 'Conflict',
          detail: 'STALE_SENTINEL',
          status: 400,
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Flush reload request triggered by the sessionEpoch change effect
      const reloadReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      reloadReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER2=',
      });

      // R2-A: Stale error toast MUST NOT be dispatched
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('R2-A: should discard error toast when dialog is closed before Zone save rejects', async () => {
      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(OrchardZonesComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone Name');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveZoneFromDialog();

      // Close dialog while request is in flight
      component.forceCloseDialog();
      fixture.detectChanges();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'Zone.NameAlreadyExists',
          title: 'Conflict',
          detail: 'STALE_ZONE_SENTINEL',
          status: 409,
        },
        { status: 409, statusText: 'Conflict' },
      );

      await savePromise;
      fixture.detectChanges();

      // R2-A: Stale error toast MUST NOT be dispatched
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('R2-B: should prioritize code-first catalog translation and reject raw backend detail sentinel when errorCode is present', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);
      translate.setTranslation('en', enCatalog, true);
      translate.use('vi');

      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(OrchardBoundaryComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveBoundary();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          title: 'RAW_BACKEND_VALIDATION_TITLE',
          detail: 'RAW_BACKEND_SENTINEL_NEVER_LEAK',
          status: 400,
          traceId: 'TRACE-RAW-SENTINEL-TEST',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      expect(addSpy).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Lỗi xác thực dữ liệu',
          detail:
            'Không thể thu nhỏ ranh giới: có một hoặc nhiều phân vùng nằm ngoài ranh giới mới.',
        }),
      );
      expect(boundaryService.traceId()).toBe('TRACE-RAW-SENTINEL-TEST');
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRACE-RAW-SENTINEL-TEST',
        'RAW_BACKEND_SENTINEL_NEVER_LEAK',
        'MemberOrchard.ZonesOutsideCorrectedBoundary',
        'RAW_BACKEND_VALIDATION_TITLE',
      );
    });

    it('R3-A: should discard error toast when AttemptCancelledError or SessionDiscardedError is thrown within unchanged epoch', async () => {
      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(OrchardBoundaryComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      // Reject boundary save with AttemptCancelledError (same epoch)
      vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(
        Object.assign(new Error('Cancelled'), { name: 'AttemptCancelledError' }),
      );

      await component.saveBoundary();
      fixture.detectChanges();

      expect(addSpy).not.toHaveBeenCalled();

      // Reject boundary save with SessionDiscardedError (same epoch)
      vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(
        Object.assign(new Error('Discarded'), { name: 'SessionDiscardedError' }),
      );

      await component.saveBoundary();
      fixture.detectChanges();

      expect(addSpy).not.toHaveBeenCalled();
    });

    it('R3-C: should render translated business error toast in actual unkeyed p-toast DOM in Vietnamese', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);
      translate.use('vi');

      const fixture = TestBed.createComponent(TestToastBoundaryHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.boundaryComponent;
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveBoundary();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          title: 'Validation Error',
          detail: 'RAW_BACKEND_SENTINEL_NEVER_LEAK',
          status: 400,
          traceId: 'TRACE-HOST-DOM-VI',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const toastSummary = fixture.nativeElement.querySelector('.p-toast-summary');
      const toastDetail = fixture.nativeElement.querySelector('.p-toast-detail');

      expect(fixture.nativeElement.querySelectorAll('.p-toast-detail')).toHaveLength(1);
      expect(toastSummary?.textContent?.trim()).toBe('Lỗi xác thực dữ liệu');
      expect(toastDetail?.textContent?.trim()).toBe(
        'Không thể thu nhỏ ranh giới: có một hoặc nhiều phân vùng nằm ngoài ranh giới mới.',
      );
      expect(boundaryService.traceId()).toBe('TRACE-HOST-DOM-VI');
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRACE-HOST-DOM-VI',
        'RAW_BACKEND_SENTINEL_NEVER_LEAK',
        'MemberOrchard.ZonesOutsideCorrectedBoundary',
        'Validation Error',
      );
    });

    it('R3-C: should render translated business error toast in actual unkeyed p-toast DOM in English', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', enCatalog, true);
      translate.use('en');

      const fixture = TestBed.createComponent(TestToastBoundaryHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.boundaryComponent;
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveBoundary();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'MemberOrchard.ZonesOutsideCorrectedBoundary',
          title: 'RAW_BACKEND_VALIDATION_TITLE',
          detail: 'RAW_BACKEND_SENTINEL_NEVER_LEAK',
          status: 400,
          traceId: 'TRACE-HOST-DOM-EN',
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const toastSummary = fixture.nativeElement.querySelector('.p-toast-summary');
      const toastDetail = fixture.nativeElement.querySelector('.p-toast-detail');

      expect(fixture.nativeElement.querySelectorAll('.p-toast-detail')).toHaveLength(1);
      expect(toastSummary?.textContent?.trim()).toBe('Validation Error');
      expect(toastDetail?.textContent?.trim()).toBe(
        'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
      );
      expect(boundaryService.traceId()).toBe('TRACE-HOST-DOM-EN');
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRACE-HOST-DOM-EN',
        'RAW_BACKEND_SENTINEL_NEVER_LEAK',
        'MemberOrchard.ZonesOutsideCorrectedBoundary',
        'RAW_BACKEND_VALIDATION_TITLE',
      );
    });

    it('R3-C: should render all translated unmapped and indexed validation messages in one toast', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);
      translate.use('vi');

      const fixture = TestBed.createComponent(TestToastBoundaryHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.boundaryComponent;
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveBoundary();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'POST',
      );
      req.flush(
        {
          errorCode: 'Common.ValidationFailed',
          title: 'Validation failed',
          detail: 'RAW_DETAIL_NEVER_LEAK',
          status: 400,
          traceId: 'TRACE-UNMAPPED-DOM-SINGLE',
          validationErrors: [
            { field: 'coordinates[0]', code: 'MemberOrchard.Boundary.InvalidFormat' },
            { field: '', code: 'MemberOrchard.Boundary.Required' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const toastDetail = fixture.nativeElement.querySelector('.p-toast-detail');
      expect(fixture.nativeElement.querySelectorAll('.p-toast-detail')).toHaveLength(1);
      expect(toastDetail?.textContent?.trim()).toBe(
        'Định dạng GeoJSON ranh giới không hợp lệ., Hình học ranh giới là bắt buộc.',
      );
      expect(boundaryService.traceId()).toBe('TRACE-UNMAPPED-DOM-SINGLE');
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRACE-UNMAPPED-DOM-SINGLE',
        'coordinates[0]',
        'Common.ValidationFailed',
        'MemberOrchard.Boundary.InvalidFormat',
        'MemberOrchard.Boundary.Required',
        'Validation failed',
        'RAW_DETAIL_NEVER_LEAK',
      );
    });

    it('R3-C: should NOT render any p-toast message in DOM when request fails due to cancellation', async () => {
      const fixture = TestBed.createComponent(TestToastBoundaryHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.boundaryComponent;
      component.orchardId.set(orchardId);
      component.rowVersion.set('VER1=');
      component.onCoordinatesChange(mockCoords);
      component.isValid.set(true);
      fixture.detectChanges();

      vi.spyOn(boundaryService, 'saveBoundary').mockRejectedValue(
        Object.assign(new Error('Operation cancelled by user'), { name: 'AttemptCancelledError' }),
      );

      await component.saveBoundary();
      fixture.detectChanges();

      const toastMsg = fixture.nativeElement.querySelector('.p-toast-message');
      expect(toastMsg).toBeNull();
    });

    it('should show mapped zone errors inline and notify once for an indexed path without a control', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Validation Error': 'Lỗi xác thực',
        'Zone code is required.': 'Mã khu vực là bắt buộc.',
        'Zone name is required.': 'Tên khu vực là bắt buộc.',
        'Zone polygon GeoJSON format is invalid.':
          'Định dạng GeoJSON hình học khu vực không hợp lệ.',
      });
      translate.use('vi');

      const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
      const fixture = TestBed.createComponent(OrchardZonesComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone Name');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Validation failed',
          status: 400,
          traceId: 'TRACE-ZONE-DOM',
          validationErrors: [
            { field: 'ZoneName', code: 'Zone.ZoneName.Required' },
            { field: 'coordinates[0]', code: 'Zone.ZonePolygon.InvalidFormat' },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog') ?? fixture.nativeElement;
      const text = dialogEl.textContent;

      expect(text).not.toContain('Mã khu vực');
      expect(text).toContain('Tên khu vực là bắt buộc.');
      expect(text).not.toContain('Định dạng GeoJSON hình học khu vực không hợp lệ.');
      expect(fixture.nativeElement.innerHTML).not.toContain('TRACE-ZONE-DOM');
      expect(zoneService.traceId()).toBe('TRACE-ZONE-DOM');
      expect(toast.mock.calls).toEqual([
        [
          {
            severity: 'error',
            summary: 'Lỗi xác thực',
            detail: 'Định dạng GeoJSON hình học khu vực không hợp lệ.',
          },
        ],
      ]);
      expect(component.dialogZoneName()).toBe('Zone Name');
      expect(component.isDialogFormValid()).toBe(true);

      // Assert raw wire codes are not present in DOM
      expect(text).not.toContain('Zone.ZoneCode.Required');
      expect(text).not.toContain('Zone.ZoneName.Required');
    });

    it('R6-B: should render translated code text in DOM and reject raw server message or detail sentinels', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Validation Error': 'Lỗi xác thực',
        'Zone name must not exceed 100 characters.': 'Tên khu vực không được vượt quá 100 ký tự.',
        'Submitted data is invalid.': 'Dữ liệu đã gửi không hợp lệ.',
      });
      translate.use('vi');

      const fixture = TestBed.createComponent(OrchardZonesComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone Dupe');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Validation failed',
          status: 400,
          detail: 'RAW_SERVER_DETAIL_SENTINEL_NEVER_LEAK',
          traceId: 'TRACE-RAW-CHECK',
          validationErrors: [
            {
              field: 'ZoneName',
              code: 'Zone.ZoneName.TooLong',
              message: 'RAW_SERVER_MESSAGE_SENTINEL_NEVER_LEAK',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog') ?? fixture.nativeElement;
      const text = dialogEl.textContent;

      // Summary and field MUST use translated text from error code
      expect(text).toContain('Tên khu vực không được vượt quá 100 ký tự.');

      // Raw server detail and message sentinels MUST NOT leak into DOM
      expect(text).not.toContain('RAW_SERVER_DETAIL_SENTINEL_NEVER_LEAK');
      expect(text).not.toContain('RAW_SERVER_MESSAGE_SENTINEL_NEVER_LEAK');
      expect(text).not.toContain('Zone.ZoneName.TooLong');
    });

    it('R6-B: should render translated generic fallback in DOM for unknown or unmapped codes with raw messages', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Validation Error': 'Lỗi xác thực',
        'Submitted data is invalid.': 'Dữ liệu đã gửi không hợp lệ.',
      });
      translate.use('vi');

      const fixture = TestBed.createComponent(OrchardZonesComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone Unknown');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Validation failed',
          status: 400,
          detail: 'RAW_UNKNOWN_DETAIL_SENTINEL',
          traceId: 'TRACE-UNKNOWN-CHECK',
          validationErrors: [
            {
              field: 'ZoneName',
              code: 'Custom.SyntheticUnmappedCode',
              message: 'SYNTHETIC_SERVER_ONLY_TEXT',
            },
            {
              field: '',
              code: 'Common.ValidationFailed',
              message: 'RAW_COMMON_SERVER_MSG',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog') ?? fixture.nativeElement;
      const text = dialogEl.textContent;

      // Unmapped and Common.* codes MUST fall back to generic translated message
      expect(text).toContain('Dữ liệu đã gửi không hợp lệ.');

      // Synthetic raw message and raw detail sentinels MUST NOT leak into DOM
      expect(text).not.toContain('RAW_UNKNOWN_DETAIL_SENTINEL');
      expect(text).not.toContain('SYNTHETIC_SERVER_ONLY_TEXT');
      expect(text).not.toContain('RAW_COMMON_SERVER_MSG');
      expect(text).not.toContain('Custom.SyntheticUnmappedCode');
    });

    it('R6-B: should replace legacy message-only errors with a safe inline fallback', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Validation Error': 'Lỗi xác thực',
        'Submitted data is invalid.': 'Dữ liệu đã gửi không hợp lệ.',
      });
      translate.use('vi');

      const fixture = TestBed.createComponent(OrchardZonesComponent);
      const component = fixture.componentInstance;
      await flushInit(fixture);
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Zone Legacy');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      req.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'Validation failed',
          status: 400,
          traceId: 'TRACE-LEGACY-CHECK',
          validationErrors: [
            {
              field: 'ZoneName',
              message: 'Legacy message when code is absent',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      await savePromise;
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog') ?? fixture.nativeElement;
      const text = dialogEl.textContent;

      expect(text).toContain('Dữ liệu đã gửi không hợp lệ.');
      expect(text).not.toContain('Legacy message when code is absent');
    });

    it('R3-C: should render translated Zone.NameAlreadyExists toast in actual p-toast DOM in Vietnamese, retain component draft, and prevent retry', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);

      const languageService = TestBed.inject(LanguageService);
      languageService.setLanguage('vi');
      expect(languageService.lastSettlement()?.status).toBe('target-success');
      expect(languageService.lastSettlement()?.lang).toBe('vi');

      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(TestToastZonesHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.zonesComponent;
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Phân khu Trái cây 01');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.panelMode()).toBe('create');
      expect(component.isDialogFormValid()).toBe(true);

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      expect(req.request.method).toBe('POST');
      expect(Object.prototype.hasOwnProperty.call(req.request.body, 'zoneCode')).toBe(false);

      req.flush(
        {
          errorCode: 'Zone.NameAlreadyExists',
          title: 'Zone name already exists',
          detail: 'RAW_BACKEND_SENTINEL_NEVER_LEAK',
          status: 409,
          traceId: 'TRACE-ALLOC-DOM-VI',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await savePromise;
      await fixture.whenStable();
      fixture.detectChanges();

      // Exactly ONE toast was added (no double toast from component + interceptor)
      expect(addSpy).toHaveBeenCalledTimes(1);

      const toastDetail = fixture.nativeElement.querySelector('.p-toast-detail');
      expect(toastDetail).toBeTruthy();
      const text = toastDetail.textContent;
      expect(text).toContain('Tên này đã được sử dụng.');
      expect(fixture.nativeElement.innerHTML).not.toContain('TRACE-ALLOC-DOM-VI');
      expect(zoneService.traceId()).toBe('TRACE-ALLOC-DOM-VI');
      expect(text).not.toContain('Zone.NameAlreadyExists');
      expect(text).not.toContain('RAW_BACKEND_SENTINEL_NEVER_LEAK');

      expect(fixture.nativeElement.querySelector('#zoneNameErrors')).toBeNull();

      // Verify draft and panel are retained
      expect(component.isPanelOpen()).toBe(true);
      expect(component.panelMode()).toBe('create');
      expect(component.dialogZoneName()).toBe('Phân khu Trái cây 01');
      expect(component.dialogCoordinates()).toEqual(mockCoords);
      expect(component.isDialogFormValid()).toBe(true);
      expect(component.saveState()).toBe('BUSINESS_ERROR_409');

      // Assert no client-side POST retry was triggered
      httpTesting.expectNone(`${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`);
    });

    it('R3-C: should render translated Zone.NameAlreadyExists toast in actual p-toast DOM in English, retain component draft, and prevent retry', async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', enCatalog, true);

      const languageService = TestBed.inject(LanguageService);
      languageService.setLanguage('en');
      expect(languageService.lastSettlement()?.status).toBe('target-success');
      expect(languageService.lastSettlement()?.lang).toBe('en');

      const messageService = TestBed.inject(MessageService);
      const addSpy = vi.spyOn(messageService, 'add');

      const fixture = TestBed.createComponent(TestToastZonesHostComponent);
      fixture.detectChanges();
      await flushInit(fixture);

      const component = fixture.componentInstance.zonesComponent;
      component.orchardId.set(orchardId);
      component.openCreateDialog();
      component.dialogZoneName.set('Fruit Zone English 01');
      component.dialogCoordinates.set(mockCoords);
      component.dialogIsGeometryValid.set(true);
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.panelMode()).toBe('create');
      expect(component.isDialogFormValid()).toBe(true);

      const savePromise = component.saveZoneFromDialog();

      const req = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'POST',
      );
      expect(req.request.method).toBe('POST');
      expect(Object.prototype.hasOwnProperty.call(req.request.body, 'zoneCode')).toBe(false);

      req.flush(
        {
          errorCode: 'Zone.NameAlreadyExists',
          title: 'Zone name already exists',
          detail: 'RAW_BACKEND_SENTINEL_NEVER_LEAK',
          status: 409,
          traceId: 'TRACE-ALLOC-DOM-EN',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await savePromise;
      await fixture.whenStable();
      fixture.detectChanges();

      // Exactly ONE toast was added (no double toast from component + interceptor)
      expect(addSpy).toHaveBeenCalledTimes(1);

      const toastDetail = fixture.nativeElement.querySelector('.p-toast-detail');
      expect(toastDetail).toBeTruthy();
      const text = toastDetail.textContent;
      expect(text).toContain('This name is already in use.');
      expect(fixture.nativeElement.innerHTML).not.toContain('TRACE-ALLOC-DOM-EN');
      expect(zoneService.traceId()).toBe('TRACE-ALLOC-DOM-EN');
      expect(text).not.toContain('Zone.NameAlreadyExists');
      expect(text).not.toContain('RAW_BACKEND_SENTINEL_NEVER_LEAK');

      expect(fixture.nativeElement.querySelector('#zoneNameErrors')).toBeNull();

      // Verify draft and panel are retained
      expect(component.isPanelOpen()).toBe(true);
      expect(component.panelMode()).toBe('create');
      expect(component.dialogZoneName()).toBe('Fruit Zone English 01');
      expect(component.dialogCoordinates()).toEqual(mockCoords);
      expect(component.isDialogFormValid()).toBe(true);
      expect(component.saveState()).toBe('BUSINESS_ERROR_409');

      // Assert no client-side POST retry was triggered
      httpTesting.expectNone(`${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`);
    });
  });

  describe('Real OrchardContextService Lifecycle, Settlement, Error/Retry and ConfirmDialog', () => {
    let fixture: ComponentFixture<OrchardBoundaryComponent>;
    let component: OrchardBoundaryComponent;
    let realContextService: OrchardContextService;
    let authSessionState: ReturnType<
      typeof signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>
    >;
    let authSessionEpoch: ReturnType<typeof signal<number>>;
    let authCurrentRole: ReturnType<typeof signal<string | null>>;

    beforeEach(async () => {
      authSessionState = signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>(
        'checking',
      );
      authSessionEpoch = signal<number>(1);
      authCurrentRole = signal<string | null>('OrchardOwner');

      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OrchardBoundaryComponent],
        providers: [
          provideHttpClient(withInterceptors([errorInterceptor])),
          provideHttpClientTesting(),
          provideRouter([{ path: 'not-found', component: class {} }]),
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
          }),
          MessageService,
          ConfirmationService,
          {
            provide: TokenStorageService,
            useValue: {
              getSharedEpoch: () => 1,
              getTombstone: () => null,
              getRevokedEpoch: () => null,
              isRevoked: () => false,
            },
          },
          Api,
          provideApiConfiguration(environment.apiBaseUrl),
          OrchardBoundaryService,
          OrchardZoneService,
          OrchardContextService,
          {
            provide: AuthService,
            useValue: {
              sessionState: authSessionState.asReadonly(),
              sessionEpoch: authSessionEpoch.asReadonly(),
              currentRole: authCurrentRole.asReadonly(),
            },
          },
        ],
      }).compileComponents();

      httpTesting = TestBed.inject(HttpTestingController);
      realContextService = TestBed.inject(OrchardContextService);
      zoneService = TestBed.inject(OrchardZoneService);
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);
      translate.setTranslation('en', enCatalog, true);
      translate.use('vi');

      fixture = TestBed.createComponent(OrchardBoundaryComponent);
      component = fixture.componentInstance;
    });

    afterEach(() => {
      try {
        httpTesting.verify();
      } finally {
        TestBed.resetTestingModule();
      }
    });

    it('should render a safe Vietnamese context error after session settlement and retry without double load', async () => {
      // 1. Initial mounted state with session checking -> context IDLE, no request
      fixture.detectChanges();
      expect(realContextService.state()).toBe('IDLE');
      httpTesting.expectNone((r) => r.url.includes('/api/orchardmap'));

      // 2. Session settlement: transition from checking -> authenticated
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      // Exactly ONE request for orchardmap Layers=Boundary is sent
      const mapReq = await selectedMap();
      expect(mapReq.request.params.get('Layers')).toBe('Boundary');

      const contextReady = realContextService.ensureInitialized();

      // Server returns HTTP 500 with inherited errorCode 'constructor' and secret backend detail
      mapReq.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.6.1',
          title: 'Internal Server Error',
          status: 500,
          errorCode: 'constructor',
          detail: 'NAV_PRIVATE_BACKEND_DETAIL',
          traceId: 'TRC-INHERIT-DOM',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await contextReady;
      await fixture.whenStable();
      fixture.detectChanges();

      // Real context service must safely resolve to translated string, NOT a function
      expect(realContextService.state()).toBe('ERROR');
      expect(typeof realContextService.errorMessage()).toBe('string');
      expect(typeof realContextService.errorMessage()).not.toBe('function');
      expect(realContextService.errorMessage()).toBe(
        'Internal server error. Please try again later.',
      );
      expect(realContextService.errorCode()).toBe('constructor');
      expect(realContextService.traceId()).toBe('TRC-INHERIT-DOM');

      const errorMsgEl = fixture.nativeElement.querySelector('[data-testid="context-error"]');
      expect(errorMsgEl).toBeTruthy();
      expect(errorMsgEl.textContent.replace(/\s+/g, ' ').trim()).toBe(
        'Tải thông tin vườn thất bại: Lỗi máy chủ nội bộ. Vui lòng thử lại sau. Thử lại',
      );
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRC-INHERIT-DOM',
        'NAV_PRIVATE_BACKEND_DETAIL',
        'Internal Server Error',
        'constructor',
      );

      // 3. Click Retry: retryContextAndBoundary() calls contextService.retry()
      const retryBtn = errorMsgEl.querySelector('button');
      expect(retryBtn).toBeTruthy();
      retryBtn.click();
      fixture.detectChanges();

      // Exactly ONE new request is sent
      const retryMapReq = httpTesting.expectOne((r) => r.url.includes('/api/orchardmap'));
      retryMapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
        boundary: null,
        positions: [],
        rows: [],
        status: 'Active',
        truncatedLayers: [],
        zones: [],
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Context enters READY state
      expect(realContextService.state()).toBe('READY');
      expect(realContextService.orchardId()).toBe(orchardId);

      // Boundary component automatically proceeds to load authoritative boundary
      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        boundary: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
        orchardId,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Boundary loaded without manual initializers
      expect(component.isConfigured()).toBe(true);
      expect(component.draftCoordinates()).toEqual(mockCoords);
    });

    it('should support PrimeNG ConfirmDialog reconcile workflow with loading state and guards', async () => {
      // Settle session to authenticated
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const boundaryReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      boundaryReq.flush({
        boundary: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
        orchardId,
        rowVersion: 'VER1=',
      });
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Simulate UNKNOWN_OUTCOME_LOCKED state and reloadBoundary()
      const boundaryService = TestBed.inject(OrchardBoundaryService);
      boundaryService.setSaveState('UNKNOWN_OUTCOME_LOCKED');
      fixture.detectChanges();

      void component.reloadBoundary();
      fixture.detectChanges();
      expect(component.isReconcileConfirmOpen()).toBe(true);

      // Verify reconcile confirm dialog structure and trigger via DOM click
      const confirmDialogEl = fixture.nativeElement.querySelector(
        'p-confirmdialog[key="reconcile"]',
      );
      expect(confirmDialogEl).toBeTruthy();

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      const buttons: HTMLButtonElement[] = Array.from(dialogEl?.querySelectorAll('button') ?? []);
      const reconcileBtn = buttons.find(
        (b) =>
          b.textContent?.includes('Reconcile & Fetch') ||
          b.textContent?.includes('Đồng bộ & Tải lại') ||
          b.textContent?.includes('Đối chiếu & Tải lại'),
      );
      expect(reconcileBtn).toBeTruthy();

      reconcileBtn?.click();
      fixture.detectChanges();
      expect(component.isReconciling()).toBe(true);

      const reloadReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary`,
      );
      reloadReq.flush({
        boundary: {
          type: 'Polygon',
          coordinates: mockCoords,
        },
        orchardId,
        rowVersion: 'VER2=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.isReconciling()).toBe(false);
      expect(component.isReconcileConfirmOpen()).toBe(false);
      expect(component.rowVersion()).toBe('VER2=');
    });
  });

  describe('Real OrchardContextService Lifecycle, Settlement, Error/Retry and Zone ConfirmDialog', () => {
    let fixture: ComponentFixture<OrchardZonesComponent>;
    let component: OrchardZonesComponent;
    let realContextService: OrchardContextService;
    let authSessionState: ReturnType<
      typeof signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>
    >;
    let authSessionEpoch: ReturnType<typeof signal<number>>;
    let authCurrentRole: ReturnType<typeof signal<string | null>>;

    const mockZoneItem: ZoneDto = {
      id: zoneId,
      orchardId,
      zoneName: 'Khu A1',
      zonePolygon: {
        type: 'Polygon',
        coordinates: mockCoords,
      },
      rowVersion: 'ZONE_VER1=',
    };
    const mockZoneADetail: ZoneDto = { ...mockZoneItem, zoneName: 'Zone Alpha 1' };

    beforeEach(async () => {
      authSessionState = signal<'unauthenticated' | 'authenticated' | 'expired' | 'checking'>(
        'checking',
      );
      authSessionEpoch = signal<number>(1);
      authCurrentRole = signal<string | null>('OrchardOwner');

      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OrchardZonesComponent],
        providers: [
          provideHttpClient(withInterceptors([errorInterceptor])),
          provideHttpClientTesting(),
          provideRouter([{ path: 'not-found', component: class {} }]),
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: AppMissingTranslationHandler,
            },
          }),
          MessageService,
          ConfirmationService,
          {
            provide: TokenStorageService,
            useValue: {
              getSharedEpoch: () => 1,
              getTombstone: () => null,
              getRevokedEpoch: () => null,
              isRevoked: () => false,
            },
          },
          Api,
          provideApiConfiguration(environment.apiBaseUrl),
          OrchardBoundaryService,
          OrchardZoneService,
          OrchardContextService,
          {
            provide: AuthService,
            useValue: {
              sessionState: authSessionState.asReadonly(),
              sessionEpoch: authSessionEpoch.asReadonly(),
              currentRole: authCurrentRole.asReadonly(),
            },
          },
        ],
      }).compileComponents();

      httpTesting = TestBed.inject(HttpTestingController);
      realContextService = TestBed.inject(OrchardContextService);
      zoneService = TestBed.inject(OrchardZoneService);
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', viCatalog, true);
      translate.setTranslation('en', enCatalog, true);
      translate.use('vi');

      fixture = TestBed.createComponent(OrchardZonesComponent);
      component = fixture.componentInstance;
    });

    afterEach(() => {
      try {
        httpTesting.verify();
      } finally {
        TestBed.resetTestingModule();
      }
    });

    it('should render a safe Vietnamese Zone context error after session settlement and retry without double load', async () => {
      fixture.detectChanges();
      expect(realContextService.state()).toBe('IDLE');
      httpTesting.expectNone((r) => r.url.includes('/api/orchardmap'));

      // Session settlement: checking -> authenticated
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      const contextReady = realContextService.ensureInitialized();
      mapReq.flush(
        {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.6.1',
          title: 'Internal Server Error',
          status: 500,
          errorCode: 'Zone.ContextError',
          traceId: 'TRC-ZONE-CTX-500',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await contextReady;
      await fixture.whenStable();
      fixture.detectChanges();

      expect(realContextService.state()).toBe('ERROR');
      expect(realContextService.traceId()).toBe('TRC-ZONE-CTX-500');

      // Assert DOM rendering in Zone component
      const errorMsgEl = fixture.nativeElement.querySelector('[data-testid="context-error"]');
      expect(errorMsgEl).toBeTruthy();
      expect(errorMsgEl.textContent.replace(/\s+/g, ' ').trim()).toBe(
        'Tải thông tin vườn thất bại: Lỗi máy chủ nội bộ. Vui lòng thử lại sau. Thử lại',
      );
      expectSafeErrorMarkup(
        fixture.nativeElement,
        'TRC-ZONE-CTX-500',
        'Zone.ContextError',
        'Internal Server Error',
      );

      // Click Retry
      const retryBtn = errorMsgEl.querySelector('button');
      expect(retryBtn).toBeTruthy();
      retryBtn.click();
      fixture.detectChanges();

      const retryMapReq = httpTesting.expectOne((r) => r.url.includes('/api/orchardmap'));
      retryMapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
        boundary: null,
        positions: [],
        rows: [],
        status: 'Active',
        truncatedLayers: [],
        zones: [],
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(realContextService.state()).toBe('READY');
      expect(realContextService.orchardId()).toBe(orchardId);

      // Automatically fetches authoritative zones
      const zonesReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones` &&
          r.method === 'GET',
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.zones().length).toBe(1);
      expect(component.zones()[0].zoneName).toBe('Khu A1');
    });

    it('R3-A: should handle real DOM delete footer click -> interceptor -> HTTP reject, preserve targetZone, keep dialog open, disable replay, and clear on dismiss', async () => {
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const zonesReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Click delete trash icon on the zone row in the DOM to start fresh detail flow
      const trashBtns: HTMLButtonElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('button[icon="pi pi-trash"]'),
      );
      expect(trashBtns.length).toBeGreaterThan(0);
      trashBtns[0].click();
      fixture.detectChanges();

      // Expect GET detail request for fresh zone detail and rowVersion
      const detailReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'GET',
      );
      detailReq.flush(mockZoneADetail);

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneId);

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();

      // Locate Delete and Cancel/Close buttons in footer
      const buttons: HTMLButtonElement[] = Array.from(dialogEl?.querySelectorAll('button') ?? []);
      const deleteBtn = buttons.find(
        (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
      );
      const initialCloseBtn = buttons.find(
        (b) =>
          b.textContent?.includes('Đóng') ||
          b.textContent?.includes('Close') ||
          b.textContent?.includes('Hủy') ||
          b.textContent?.includes('Cancel'),
      );
      expect(deleteBtn).toBeTruthy();
      expect(initialCloseBtn).toBeTruthy();

      TestBed.inject(LanguageService).setLanguage('vi');
      const addSpy = vi.spyOn(TestBed.inject(MessageService), 'add');

      // Click Delete button
      deleteBtn?.click();
      fixture.detectChanges();

      expect(component.isDeleting()).toBe(true);
      expect(initialCloseBtn?.disabled || initialCloseBtn?.hasAttribute('disabled')).toBe(true);

      // In-flight rejection: closeDeleteConfirm is blocked during pending request
      component.closeDeleteConfirm();
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneId);

      // Verify double action does not send a duplicate request
      deleteBtn?.click();
      fixture.detectChanges();

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'DELETE' &&
          r.params.get('rowVersion') === 'ZONE_VER1=',
      );

      // Server responds with 409 Conflict
      delReq.flush(
        {
          errorCode: 'Zone.CannotDeleteWithRows',
          title: 'Conflict',
          detail: 'Zone contains rows',
          status: 409,
          traceId: 'TRC-DEL-FOOTER-409',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.isDeleting()).toBe(false);

      // R3-A / R4-B Assertions: Target zone and dialog state MUST be retained
      expect(component.targetZoneToDelete()).not.toBeNull();
      expect(component.targetZoneToDelete()?.id).toBe(zoneId);
      expect(component.isDeleteConfirmOpen()).toBe(true);

      const recoveryMessage =
        'Không thể xóa phân vùng này vì đang chứa hàng cây. Vui lòng di chuyển hoặc xóa các hàng cây trước.';
      expect(zoneService.traceId()).toBe('TRC-DEL-FOOTER-409');
      expect(zoneService.saveState()).toBe('BUSINESS_ERROR_409');
      expect(component.deleteError()).toBe(recoveryMessage);
      expect(dialogEl?.querySelector('p-message')?.textContent?.trim()).toBe(recoveryMessage);
      expect(addSpy).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          severity: 'error',
          summary: 'Xung đột dữ liệu.',
          detail: 'Không thể xóa phân vùng này vì đang chứa hàng cây.',
        }),
      );
      expectSafeErrorMarkup(
        document.body,
        'Zone.CannotDeleteWithRows',
        'TRC-DEL-FOOTER-409',
        'Zone contains rows',
        'Conflict',
      );

      // Delete button is now disabled to prevent stale rowVersion replay
      const updatedButtons: HTMLButtonElement[] = Array.from(
        dialogEl?.querySelectorAll('button') ?? [],
      );
      const updatedDeleteBtn = updatedButtons.find(
        (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
      );
      expect(updatedDeleteBtn?.hasAttribute('disabled') || updatedDeleteBtn?.disabled).toBe(true);

      // Subsequent programmatic attempt is also blocked
      await component.executeDeleteZone();
      httpTesting.expectNone((r) => r.method === 'DELETE');

      // Dismiss dialog via Close button
      const closeBtn = updatedButtons.find(
        (b) =>
          b.textContent?.includes('Đóng') ||
          b.textContent?.includes('Close') ||
          b.textContent?.includes('Hủy') ||
          b.textContent?.includes('Cancel'),
      );
      expect(closeBtn).toBeTruthy();
      expect(closeBtn?.disabled || closeBtn?.hasAttribute('disabled')).toBe(false);
      closeBtn?.click();
      fixture.detectChanges();

      expect(component.targetZoneToDelete()).toBeNull();
      expect(component.isDeleteConfirmOpen()).toBe(false);
      expect(component.deleteError()).toBeNull();
    });

    it('R4-A: should allow dialog dismissal via Close button after HTTP 500 server error while strictly preserving UNKNOWN_OUTCOME_LOCKED on service and 0 mutation replay', async () => {
      const loadZones = vi.spyOn(zoneService, 'loadZones');
      const confirmDelete = vi.spyOn(component, 'confirmDeleteZone');
      const executeDelete = vi.spyOn(component, 'executeDeleteZone');
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });

      await fixture.whenStable();
      fixture.detectChanges();

      const zonesReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await loadZones.mock.results[0]?.value;
      fixture.detectChanges();

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      fixture.detectChanges();

      // Click delete trash icon on the row
      const trashBtns: HTMLButtonElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('button[icon="pi pi-trash"]'),
      );
      trashBtns[0].click();
      fixture.detectChanges();

      const detailReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'GET',
      );
      detailReq.flush(mockZoneADetail);

      await confirmDelete.mock.results[0]?.value;
      await fixture.whenStable();
      fixture.detectChanges();

      /**
       * Finds the live delete confirmation overlay by its accessible name.
       * @returns {HTMLElement | undefined} The visible zone deletion dialog, if present.
       */
      const findDeleteDialog = (): HTMLElement | undefined =>
        Array.from(document.querySelectorAll<HTMLElement>('.p-dialog[role="alertdialog"]')).find(
          (dialog) => {
            const titleId = dialog.getAttribute('aria-labelledby');
            const title = titleId ? document.getElementById(titleId) : null;
            return (
              dialog.isConnected &&
              getComputedStyle(dialog).display !== 'none' &&
              !!title &&
              dialog.contains(title) &&
              title.textContent?.trim() === 'Xác nhận xóa phân vùng'
            );
          },
        );
      const dialogEl = findDeleteDialog();
      expect(dialogEl).toBeTruthy();

      const buttons: HTMLButtonElement[] = Array.from(dialogEl?.querySelectorAll('button') ?? []);
      const deleteBtn = buttons.find(
        (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
      );
      expect(deleteBtn).toBeTruthy();

      // Trigger delete
      const messageService = TestBed.inject(MessageService);
      const messageSpy = vi.spyOn(messageService, 'add');

      deleteBtn?.click();
      fixture.detectChanges();
      expect(component.isDeleting()).toBe(true);

      // Verify double-click protection: second click dispatches 0 additional HTTP requests
      deleteBtn?.click();
      fixture.detectChanges();

      // Verify dismissal controls are locked while delete is pending
      // Header close 'X' is absent or disabled according to PrimeNG [closable]="!isDeleting()"
      const rawCloseXBtn = dialogEl?.querySelector(
        '.p-dialog-header-close, .p-dialog-header-actions button, button[aria-label="Close"], button[aria-label="Đóng"]',
      );
      const closeXBtn = rawCloseXBtn instanceof HTMLButtonElement ? rawCloseXBtn : null;
      expect(!closeXBtn || closeXBtn.disabled || closeXBtn.hasAttribute('disabled')).toBe(true);

      // Focus an eligible control/container in dialog and verify activeElement before Escape
      if (dialogEl instanceof HTMLElement) {
        dialogEl.setAttribute('tabindex', '-1');
        dialogEl.focus();
        expect(
          document.activeElement === dialogEl || dialogEl.contains(document.activeElement),
        ).toBe(true);
        dialogEl.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        );
      }
      fixture.detectChanges();
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneId);
      expect(component.isDeleting()).toBe(true);

      expect(findDeleteDialog() === dialogEl, 'Escape closed the pending delete dialog').toBe(true);
      // Verify loading indicator is active in the target dialog/footer while delete is in-flight (DOM only, no signal/global fallback)
      const dialogLoadingIndicator = dialogEl?.querySelector(
        '.p-button-loading-icon, .p-button-loading, .pi-spinner, [role="progressbar"], .p-progressspinner',
      );
      expect(
        deleteBtn?.classList.contains('p-button-loading') ||
          deleteBtn?.querySelector('.p-button-loading-icon, .pi-spinner') !== null ||
          dialogLoadingIndicator !== null,
      ).toBe(true);
      expect(deleteBtn?.disabled || deleteBtn?.hasAttribute('disabled')).toBe(true);

      // Verify exactly 1 DELETE request is in-flight
      const pendingDelReqs = httpTesting.match(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'DELETE',
      );
      expect(pendingDelReqs.length).toBe(1);
      const delReq = pendingDelReqs[0];

      // Server responds with HTTP 500 Internal Server Error without error code
      delReq.flush(
        {
          title: 'Internal Server Error',
          status: 500,
          traceId: 'TRC-DEL-500-ERR',
        },
        { status: 500, statusText: 'Internal Server Error' },
      );

      await executeDelete.mock.results[0]?.value;
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isDeleting()).toBe(false);

      // Service enters UNKNOWN_OUTCOME_LOCKED
      expect(component.isSaveLocked()).toBe(true);
      expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');

      // Dialog is open and target retained
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneId);

      const expectedSafeViMsg =
        'Kết nối máy chủ bị gián đoạn hoặc không khả dụng. Bản nháp của bạn được bảo toàn, nhưng nút lưu đã bị khóa để tránh trùng lặp thay đổi.';
      expect(zoneService.traceId()).toBe('TRC-DEL-500-ERR');
      expect(component.deleteError()).toBe(expectedSafeViMsg);
      // Re-query the connected overlay after PrimeNG receives the recovery confirmation.
      const targetDialog = findDeleteDialog();
      expect(targetDialog?.isConnected).toBe(true);
      expect(targetDialog?.textContent).toContain(mockZoneADetail.zoneName);
      expect(targetDialog?.querySelector('p-message')?.textContent?.trim()).toBe(expectedSafeViMsg);
      expectSafeErrorMarkup(
        document.body,
        'TRC-DEL-500-ERR',
        'Internal Server Error',
        'Submitted data is invalid',
        'Zone.',
      );

      // Verify single toast owner: component does NOT emit duplicate toast when handled
      expect(messageSpy).not.toHaveBeenCalled();

      // Delete button is disabled
      const updatedButtons: HTMLButtonElement[] = Array.from(
        targetDialog?.querySelectorAll('.p-dialog-footer button') ?? [],
      );
      const updatedDeleteBtn = updatedButtons.find(
        (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
      );
      expect(updatedDeleteBtn?.hasAttribute('disabled') || updatedDeleteBtn?.disabled).toBe(true);
      updatedDeleteBtn?.click();
      httpTesting.expectNone((r) => r.method === 'DELETE');

      // Programmatic attempt is blocked
      await component.executeDeleteZone();
      httpTesting.expectNone((r) => r.method === 'DELETE');

      // R4-A CRITICAL ASSERTION: Dismissal via Close button is NOT disabled despite isSaveLocked()
      const closeBtn = updatedButtons.find((b) => b.getAttribute('aria-label') === 'Đóng');
      expect(closeBtn).toBeTruthy();
      expect(closeBtn?.disabled || closeBtn?.hasAttribute('disabled')).toBe(false);

      // Dismiss dialog
      closeBtn?.click();
      fixture.detectChanges();

      // Dialog is closed
      expect(component.isDeleteConfirmOpen()).toBe(false);
      expect(component.targetZoneToDelete()).toBeNull();

      // UNKNOWN_OUTCOME_LOCKED remains locked on service
      expect(component.isSaveLocked()).toBe(true);
      expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectNone((r) => r.method === 'DELETE');

      // User can now access Reload / Retry Connection button on main view to resolve unknown lock
      const mainButtons: HTMLButtonElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('button'),
      );
      const reloadBtn = mainButtons.find(
        (b) =>
          b.textContent?.includes('Reload') ||
          b.textContent?.includes('Tải lại') ||
          b.textContent?.includes('Retry Connection') ||
          b.textContent?.includes('Thử lại') ||
          b.getAttribute('aria-label')?.includes('Reload') ||
          b.getAttribute('aria-label')?.includes('Tải lại') ||
          b.getAttribute('aria-label')?.includes('Thử lại'),
      );
      expect(reloadBtn).toBeTruthy();

      // Clicking reload triggers reconcile confirmation flow because isSaveLocked() is true
      reloadBtn?.click();
      fixture.detectChanges();
      expect(component.isReconcileConfirmOpen()).toBe(true);
    });

    it('R8-B: should localize fresh network, server and conflict failures without exposing diagnostics', async () => {
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const zonesReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const languageService = TestBed.inject(LanguageService);
      const addSpy = vi.spyOn(TestBed.inject(MessageService), 'add');

      interface HttpTestCase {
        lang: 'vi' | 'en';
        status: number;
        errorCode?: string;
        traceId?: string;
        expectedText: string;
        expectedToast: string;
        expectedToastSummary?: string;
        rawSentinels: string[];
      }

      const testCases: HttpTestCase[] = [
        {
          lang: 'vi',
          status: 0,
          expectedToast: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.',
          expectedText:
            viCatalog[
              'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.'
            ] ||
            'Kết nối máy chủ bị gián đoạn hoặc không khả dụng. Bản nháp của bạn được bảo toàn, nhưng nút lưu đã bị khóa để tránh trùng lặp thay đổi.',
          rawSentinels: ['Submitted data is invalid', 'Zone.'],
        },
        {
          lang: 'vi',
          status: 500,
          expectedToast: 'Lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
          errorCode: 'constructor',
          traceId: 'TRC-INHERIT-REAL',
          expectedText:
            viCatalog[
              'Server connection interrupted or unavailable. Your draft is preserved, but saving is locked to prevent duplicate changes.'
            ] ||
            'Kết nối máy chủ bị gián đoạn hoặc không khả dụng. Bản nháp của bạn được bảo toàn, nhưng nút lưu đã bị khóa để tránh trùng lặp thay đổi.',
          rawSentinels: ['constructor', 'Submitted data is invalid'],
        },
        {
          lang: 'vi',
          status: 409,
          expectedToast: 'Xung đột xử lý đồng thời. Vui lòng thử lại.',
          expectedToastSummary: 'Xung đột dữ liệu.',
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'TRC-409-VI-REAL',
          expectedText:
            viCatalog[
              'The zone was updated by another session. Please reload to review the latest state.'
            ] ||
            'Phân vùng đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại dữ liệu mới nhất.',
          rawSentinels: ['Common.ConcurrencyConflict'],
        },
        {
          lang: 'en',
          status: 409,
          expectedToast: 'Concurrency conflict. Please try again.',
          expectedToastSummary: 'Data conflict.',
          errorCode: 'Common.ConcurrencyConflict',
          traceId: 'TRC-409-EN-REAL',
          expectedText:
            enCatalog[
              'The zone was updated by another session. Please reload to review the latest state.'
            ] ||
            'The zone was updated by another session. Please reload to review the latest state.',
          rawSentinels: ['Common.ConcurrencyConflict'],
        },
      ];

      for (const tc of testCases) {
        languageService.setLanguage(tc.lang);
        await fixture.whenStable();
        expect(languageService.lastSettlement()).toMatchObject({
          status: 'target-success',
          lang: tc.lang,
        });
        addSpy.mockClear();

        // Fresh service & component state per case
        zoneService.setSaveState('IDLE_PRISTINE');
        component.deleteError.set(null);
        component.isDeleting.set(false);

        // Open delete confirm dialog via confirmDeleteZone and flush detail
        void component.confirmDeleteZone(mockZoneItem);
        fixture.detectChanges();

        const detailReq = httpTesting.expectOne(
          (r) =>
            r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
            r.method === 'GET',
        );
        detailReq.flush(mockZoneADetail);

        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 0));
        fixture.detectChanges();

        const allDialogs = Array.from(document.querySelectorAll('.p-dialog'));
        const currentDialog =
          allDialogs
            .reverse()
            .find(
              (d): d is HTMLElement => d instanceof HTMLElement && d.style.display !== 'none',
            ) ?? document.querySelector('.p-dialog');
        expect(currentDialog).toBeTruthy();

        const currentButtons: HTMLButtonElement[] = Array.from(
          currentDialog?.querySelectorAll('button') ?? [],
        ).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement);
        const currentDeleteBtn = currentButtons.find(
          (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
        );
        expect(currentDeleteBtn).toBeTruthy();

        currentDeleteBtn?.click();
        fixture.detectChanges();

        const req = httpTesting.expectOne(
          (r) =>
            r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
            r.method === 'DELETE',
        );

        if (tc.status === 0) {
          req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
        } else {
          req.flush(
            {
              title: 'HTTP Error',
              status: tc.status,
              errorCode: tc.errorCode,
              traceId: tc.traceId,
            },
            {
              status: tc.status,
              statusText: tc.status === 409 ? 'Conflict' : 'Internal Server Error',
            },
          );
        }

        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 0));
        TestBed.inject(ApplicationRef).tick();
        fixture.detectChanges();

        expect(component.isDeleteConfirmOpen()).toBe(true);
        expect(component.targetZoneToDelete()?.rowVersion).toBe('ZONE_VER1=');
        expect(zoneService.traceId()).toBe(tc.traceId ?? null);
        expect(zoneService.saveState()).toBe(
          tc.status === 409 ? 'CONFLICT_409' : 'UNKNOWN_OUTCOME_LOCKED',
        );
        expect(component.deleteError()).toBe(tc.expectedText);
        const activeDialog = currentDialog;
        expect(activeDialog?.querySelector('p-message')?.textContent?.trim()).toBe(tc.expectedText);
        expectSafeErrorMarkup(
          document.body,
          'HTTP Error',
          ...tc.rawSentinels,
          ...(tc.traceId ? [tc.traceId] : []),
        );
        expect(addSpy).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            severity: 'error',
            summary: tc.expectedToastSummary ?? tc.expectedToast,
            detail: tc.expectedToast,
          }),
        );

        // Dismiss via close button to leave clean state for next iteration
        const updatedBtns: HTMLButtonElement[] = Array.from(
          activeDialog?.querySelectorAll('button') ?? [],
        ).filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement);
        const closeBtn = updatedBtns.find(
          (b) =>
            b.textContent?.includes('Đóng') ||
            b.textContent?.includes('Close') ||
            b.textContent?.includes('Hủy') ||
            b.textContent?.includes('Cancel'),
        );
        expect(closeBtn).toBeTruthy();
        closeBtn?.click();
        fixture.detectChanges();
        await fixture.whenStable();
      }

      // Restore default language to 'vi'
      languageService.setLanguage('vi');
    });

    it('should drop in-flight delete late error on epoch change without clearing or clobbering new dialog B', async () => {
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const zonesReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Open delete dialog via trash button
      const trashBtns: HTMLButtonElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('button[icon="pi pi-trash"]'),
      );
      trashBtns[0].click();
      fixture.detectChanges();

      const detailReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'GET',
      );
      detailReq.flush(mockZoneADetail);

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog');
      const buttons: HTMLButtonElement[] = Array.from(dialogEl?.querySelectorAll('button') ?? []);
      const deleteBtn = buttons.find(
        (b) => b.textContent?.includes('Xóa phân vùng') || b.textContent?.includes('Delete Zone'),
      );

      deleteBtn?.click();
      fixture.detectChanges();
      expect(component.isDeleting()).toBe(true);

      const delReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}` &&
          r.method === 'DELETE',
      );

      // Advance session epoch while request A is in-flight (e.g. re-auth or logout)
      authSessionEpoch.update((e) => e + 1);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Flush owned discovery and selected map reload triggered by epoch change.
      const restoredMap = await selectedMap();
      restoredMap.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Flush zones list and boundary reloads triggered by orchard context restoration
      httpTesting
        .match((r) => r.url.includes('/zones') && r.method === 'GET' && !r.url.includes('/zones/'))
        .forEach((r) =>
          r.flush({
            items: [mockZoneItem],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 1,
              totalPages: 1,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          }),
        );
      httpTesting
        .match((r) => r.url.includes('/boundary'))
        .forEach((r) =>
          r.flush({
            coordinates: mockCoords,
            isConfigured: true,
            rowVersion: 'VER1=',
          }),
        );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // In the new epoch, user opens delete confirmation dialog for Zone B
      const zoneBId = '22222222-2222-2222-2222-222222222222';
      const mockZoneB: ZoneDto = {
        ...mockZoneItem,
        id: zoneBId,
        zoneName: 'Zone Beta',
        rowVersion: 'ZONE_B_VER1=',
      };
      const confirmBPromise = component.confirmDeleteZone(mockZoneB);
      fixture.detectChanges();

      const detailReqB = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneBId}` &&
          r.method === 'GET',
      );
      detailReqB.flush(mockZoneB);
      await confirmBPromise;
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Zone B dialog is now open and target is Zone B
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneBId);
      expect(component.deleteError()).toBeNull();

      // Now server responds with 409 for the stale request A (Zone A from previous epoch)
      delReq.flush(
        {
          errorCode: 'Zone.CannotDeleteWithRows',
          status: 409,
          traceId: 'TRC-DEL-STALE-EPOCH',
        },
        { status: 409, statusText: 'Conflict' },
      );

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Drain any background reload requests triggered by context restoration
      httpTesting
        .match((r) => r.url.includes('/zones'))
        .forEach((r) =>
          r.flush({
            items: [mockZoneItem],
            metadata: {
              pageNumber: 1,
              pageSize: 12,
              totalCount: 1,
              totalPages: 1,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          }),
        );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      httpTesting
        .match((r) => r.url.includes('/boundary'))
        .forEach((r) =>
          r.flush({
            coordinates: mockCoords,
            isConfigured: true,
            rowVersion: 'VER1=',
          }),
        );
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      // Stale epoch dropped: Request A's late 409 error did NOT clobber Zone B dialog or reset targetZoneToDelete
      expect(component.isDeleteConfirmOpen()).toBe(true);
      expect(component.targetZoneToDelete()?.id).toBe(zoneBId);
      expect(component.deleteError()).toBeNull();
    });

    it('should support PrimeNG ConfirmDialog zone reconcile workflow with loading state and guards', async () => {
      authSessionState.set('authenticated');
      fixture.detectChanges();
      await fixture.whenStable();

      const mapReq = await selectedMap();
      mapReq.flush({
        orchardId,
        orchardName: 'Green Valley Orchard',
        hasBoundary: true,
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const zonesReq = httpTesting.expectOne(
        (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
      );
      zonesReq.flush({
        items: [mockZoneItem],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const boundaryReq = httpTesting.expectOne(
        (r) =>
          r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/boundary` &&
          r.method === 'GET',
      );
      boundaryReq.flush({
        coordinates: mockCoords,
        isConfigured: true,
        rowVersion: 'VER1=',
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const zoneService = TestBed.inject(OrchardZoneService);
      const detailPath = `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones/${zoneId}`;
      const edit = component.openEditDialog(mockZoneItem);
      httpTesting.expectOne({ method: 'GET', url: detailPath }).flush(mockZoneItem);
      await edit;
      component.dialogZoneName.set('Draft after interrupted update');
      const save = component.saveZoneFromDialog();
      httpTesting.expectOne({ method: 'PUT', url: detailPath }).error(new ProgressEvent('error'));
      await save;
      expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      fixture.detectChanges();

      void component.reloadZones();
      fixture.detectChanges();
      expect(component.isReconcileConfirmOpen()).toBe(true);

      const confirmDialogEl = fixture.nativeElement.querySelector(
        'p-confirmdialog[key="reconcile"]',
      );
      expect(confirmDialogEl).toBeTruthy();

      // Execute reconcile via DOM click
      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      const buttons: HTMLButtonElement[] = Array.from(dialogEl?.querySelectorAll('button') ?? []);
      const reconcileBtn = buttons.find(
        (b) =>
          b.textContent?.includes('Reconcile & Fetch') ||
          b.textContent?.includes('Đồng bộ & Tải lại') ||
          b.textContent?.includes('Đối chiếu & Tải lại'),
      );
      expect(reconcileBtn).toBeTruthy();

      reconcileBtn?.click();
      fixture.detectChanges();
      expect(component.isReconciling()).toBe(true);
      expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      httpTesting.expectOne({ method: 'GET', url: detailPath }).flush({
        ...mockZoneItem,
        rowVersion: 'ZONE_VER2=',
      });

      const reloadReq = await vi.waitFor(() =>
        httpTesting.expectOne(
          (r) => r.url === `${environment.apiBaseUrl}/api/orchards/${orchardId}/zones`,
        ),
      );
      expect(zoneService.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      reloadReq.flush({
        items: [{ ...mockZoneItem, rowVersion: 'ZONE_VER2=' }],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      });

      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.isReconciling()).toBe(false);
      expect(component.isReconcileConfirmOpen()).toBe(false);
      expect(component.zones()[0].rowVersion).toBe('ZONE_VER2=');
    });
  });
});
