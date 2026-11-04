import {
  HttpClient,
  HttpErrorResponse,
  HttpHandlerFn,
  HttpRequest,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { By } from '@angular/platform-browser';
import {
  Event as RouterEvent,
  NavigationCancel,
  NavigationEnd,
  provideRouter,
  Router,
} from '@angular/router';
import { MessageService } from 'primeng/api';
import { provideTranslateService } from '@ngx-translate/core';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { Sidebar } from '@layout/sidebar/sidebar';
import { TopBar } from '@layout/top-bar/top-bar';
import { OrchardBoundaryComponent } from '@features/orchard/boundary/orchard-boundary';
import { PolygonCoordinates } from '@features/orchard/models/orchard-geo.model';
import { OrchardZonesComponent } from '@features/orchard/zones/orchard-zones';
import { orchardsConfigureBoundary } from '@api/fn/orchards/orchards-configure-boundary';
import { orchardsCreateZone } from '@api/fn/orchards/orchards-create-zone';
import { orchardsDeleteZone } from '@api/fn/orchards/orchards-delete-zone';
import { orchardsGetBoundary } from '@api/fn/orchards/orchards-get-boundary';
import { orchardsGetZone } from '@api/fn/orchards/orchards-get-zone';
import { orchardsGetZones } from '@api/fn/orchards/orchards-get-zones';
import { orchardsUpdateZone } from '@api/fn/orchards/orchards-update-zone';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import { isRecord } from '@shared/utils/type-guards.util';
import { firstValueFrom, of, Subject } from 'rxjs';
import {
  getActiveScenario,
  getBoundaryFixture,
  INITIAL_BOUNDARY_COORDS_A,
  resetFixtures,
  setActiveScenario,
  SYNTHETIC_ORCHARD_A,
  SYNTHETIC_ORCHARD_B,
  updateBoundaryFixture,
} from './orchard-preview.fixtures';
import { orchardPreviewHttpInterceptor } from './orchard-preview-http.interceptor';
import { OrchardPreviewHostComponent } from './orchard-preview.host';
import { PREVIEW_ROUTES } from './orchard-preview.routes';
import { PreviewAuthService } from './preview-auth.fixture';

describe('Synthetic Orchard Preview Tooling', () => {
  describe('PreviewAuthService Fixture', () => {
    it('should provide authenticated OrchardOwner status without real tokens or credentials', async () => {
      const auth = new PreviewAuthService();
      expect(auth.sessionState()).toBe('authenticated');
      expect(auth.currentRole()).toBe('OrchardOwner');
      expect(auth.role()).toBe('OrchardOwner');
      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.sessionEpoch()).toBe(1);
      expect(auth.currentEpoch).toBe(1);
      await expect(auth.bootstrap()).resolves.toBeUndefined();
    });
  });

  describe('orchardPreviewHttpInterceptor (Fail-Closed Backend)', () => {
    let http: HttpClient;
    let httpTestingController: HttpTestingController;

    beforeEach(() => {
      resetFixtures();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(withInterceptors([orchardPreviewHttpInterceptor])),
          provideHttpClientTesting(),
        ],
      });
      http = TestBed.inject(HttpClient);
      httpTestingController = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
      httpTestingController.verify();
      TestBed.resetTestingModule();
      resetFixtures();
    });

    it('should pass-through only exact whitelisted GET /i18n/ assets to next handler', async () => {
      const reqVi = new HttpRequest('GET', '/i18n/vi.json');
      const reqEn = new HttpRequest('GET', '/i18n/en.json');
      const mockNext: HttpHandlerFn = (r) => {
        return of(new HttpResponse({ status: 200, url: r.url }));
      };

      const resultVi = await firstValueFrom(orchardPreviewHttpInterceptor(reqVi, mockNext));
      expect(resultVi).toBeInstanceOf(HttpResponse);
      if (resultVi instanceof HttpResponse) {
        expect(resultVi.status).toBe(200);
      }

      const resultEn = await firstValueFrom(orchardPreviewHttpInterceptor(reqEn, mockNext));
      expect(resultEn).toBeInstanceOf(HttpResponse);
      if (resultEn instanceof HttpResponse) {
        expect(resultEn.status).toBe(200);
      }
    });

    it('should reject non-GET methods on whitelisted assets', async () => {
      const nextSpy = vi.fn();
      const postReq = new HttpRequest('POST', '/i18n/vi.json', {});

      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(postReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should reject non-whitelisted assets containing /i18n/', async () => {
      const nextSpy = vi.fn();
      const invalidAssetReq = new HttpRequest('GET', '/i18n/not-a-fixture.json');

      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(invalidAssetReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should reject external origins even when targeting /i18n/ paths', async () => {
      const nextSpy = vi.fn();
      const externalAssetReq = new HttpRequest('GET', 'https://external.invalid/i18n/vi.json');

      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(externalAssetReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should reject protocol-relative URLs without executing downstream handler', async () => {
      const nextSpy = vi.fn();
      const protoRelativeReq = new HttpRequest('GET', '//external.invalid/i18n/vi.json');

      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(protoRelativeReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should reject external origins targeting synthetic API paths without returning fixtures', async () => {
      const nextSpy = vi.fn();
      const externalApiReq = new HttpRequest(
        'GET',
        `https://external.invalid/api/orchards/${SYNTHETIC_ORCHARD_A}/boundary`,
      );

      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(externalApiReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should strictly FAIL-CLOSED for unknown endpoints, unknown methods, and unknown orchards', async () => {
      const nextSpy = vi.fn();

      // 1. Unknown API endpoint
      const unknownApiReq = new HttpRequest('GET', '/api/v1/unknown-endpoint');
      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(unknownApiReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();

      // 2. Unknown orchard ID
      const unknownOrchardReq = new HttpRequest(
        'GET',
        '/api/orchards/99999999-9999-9999-9999-999999999999/boundary',
      );
      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(unknownOrchardReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();

      // 3. Unknown HTTP method
      const invalidMethodReq = new HttpRequest(
        'PATCH',
        `/api/orchards/${SYNTHETIC_ORCHARD_A}/boundary`,
        null,
      );
      await expect(
        firstValueFrom(orchardPreviewHttpInterceptor(invalidMethodReq, nextSpy)),
      ).rejects.toThrow();
      expect(nextSpy).not.toHaveBeenCalled();
    });

    it('should return synthetic BoundaryDto for Orchard A and unconfigured for Orchard B', async () => {
      const resA = await firstValueFrom(
        orchardsGetBoundary(http, '', { orchardId: SYNTHETIC_ORCHARD_A }),
      );
      expect(resA.status).toBe(200);
      expect(resA.body.orchardId).toBe(SYNTHETIC_ORCHARD_A);
      expect(resA.body.boundary?.type).toBe('Polygon');
      expect(resA.body.boundary?.coordinates).toEqual(INITIAL_BOUNDARY_COORDS_A);

      const resB = await firstValueFrom(
        orchardsGetBoundary(http, '', { orchardId: SYNTHETIC_ORCHARD_B }),
      );
      expect(resB.status).toBe(200);
      expect(resB.body.orchardId).toBe(SYNTHETIC_ORCHARD_B);
      expect(resB.body.boundary).toBeNull();
    });

    it('should update boundary and increment rowVersion on POST', async () => {
      const res = await firstValueFrom(
        orchardsConfigureBoundary(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          body: {
            boundary: {
              type: 'Polygon',
              coordinates: INITIAL_BOUNDARY_COORDS_A,
            },
            rowVersion: 'VER_PREVIEW_BOUNDARY_A_1',
          },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.body.rowVersion).toMatch(/^VER_BOUNDARY_/);
    });

    it('should correctly parse pagination parameters via HttpParams across pages and sizes', async () => {
      // 1. Page 1, Size 12 (default)
      const resPage1 = await firstValueFrom(
        orchardsGetZones(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          pageNumber: 1,
          pageSize: 12,
        }),
      );
      expect(resPage1.status).toBe(200);
      expect(resPage1.body.items).toHaveLength(2);
      expect(resPage1.body.metadata.pageNumber).toBe(1);
      expect(resPage1.body.metadata.pageSize).toBe(12);
      expect(resPage1.body.metadata.totalCount).toBe(2);
      expect(resPage1.body.metadata.totalPages).toBe(1);
      expect(resPage1.body.metadata.hasPreviousPage).toBe(false);
      expect(resPage1.body.metadata.hasNextPage).toBe(false);

      // 2. Page 2, Size 25 (out of range -> empty items, valid metadata)
      const resPage2Empty = await firstValueFrom(
        orchardsGetZones(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          pageNumber: 2,
          pageSize: 25,
        }),
      );
      expect(resPage2Empty.status).toBe(200);
      expect(resPage2Empty.body.items).toEqual([]);
      expect(resPage2Empty.body.metadata.pageNumber).toBe(2);
      expect(resPage2Empty.body.metadata.pageSize).toBe(25);
      expect(resPage2Empty.body.metadata.totalCount).toBe(2);
      expect(resPage2Empty.body.metadata.totalPages).toBe(1);
      expect(resPage2Empty.body.metadata.hasPreviousPage).toBe(true);
      expect(resPage2Empty.body.metadata.hasNextPage).toBe(false);

      // 3. Page 2, Size 1 (valid second page with 1 item)
      const resPage2One = await firstValueFrom(
        orchardsGetZones(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          pageNumber: 2,
          pageSize: 1,
        }),
      );
      expect(resPage2One.status).toBe(200);
      expect(resPage2One.body.items).toHaveLength(1);
      expect(resPage2One.body.items[0].zoneCode).toBe('ZONE-A2');
      expect(resPage2One.body.metadata.pageNumber).toBe(2);
      expect(resPage2One.body.metadata.pageSize).toBe(1);
      expect(resPage2One.body.metadata.totalCount).toBe(2);
      expect(resPage2One.body.metadata.totalPages).toBe(2);
      expect(resPage2One.body.metadata.hasPreviousPage).toBe(true);
      expect(resPage2One.body.metadata.hasNextPage).toBe(false);

      // 4. Page 1, Size 50
      const resPage1Size50 = await firstValueFrom(
        orchardsGetZones(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          pageNumber: 1,
          pageSize: 50,
        }),
      );
      expect(resPage1Size50.status).toBe(200);
      expect(resPage1Size50.body.items).toHaveLength(2);
      expect(resPage1Size50.body.metadata.pageNumber).toBe(1);
      expect(resPage1Size50.body.metadata.pageSize).toBe(50);
      expect(resPage1Size50.body.metadata.totalCount).toBe(2);
      expect(resPage1Size50.body.metadata.totalPages).toBe(1);

      // 5. Orchard B (empty list)
      const resB = await firstValueFrom(
        orchardsGetZones(http, '', { orchardId: SYNTHETIC_ORCHARD_B }),
      );
      expect(resB.status).toBe(200);
      expect(resB.body.items).toEqual([]);
      expect(resB.body.metadata.totalCount).toBe(0);
      expect(resB.body.metadata.totalPages).toBe(0);
    });

    it('should support full Zone CRUD lifecycle in-memory and return status 200 for DELETE', async () => {
      // 1. Create Zone
      const createRes = await firstValueFrom(
        orchardsCreateZone(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          body: {
            zoneCode: 'ZONE-NEW',
            zoneName: 'New Zone',
            zonePolygon: {
              type: 'Polygon',
              coordinates: [
                [
                  [106.681, 10.771],
                  [106.682, 10.771],
                  [106.682, 10.772],
                  [106.681, 10.772],
                  [106.681, 10.771],
                ],
              ],
            },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const newZoneId = createRes.body.id ?? '';
      expect(newZoneId).toBeTruthy();

      // 2. Get Detail
      const detailRes = await firstValueFrom(
        orchardsGetZone(http, '', { orchardId: SYNTHETIC_ORCHARD_A, zoneId: newZoneId }),
      );
      expect(detailRes.body.zoneCode).toBe('ZONE-NEW');

      // 3. Update Zone
      const updateRes = await firstValueFrom(
        orchardsUpdateZone(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          zoneId: newZoneId,
          body: {
            zoneName: 'Updated Zone',
            zonePolygon: {
              type: 'Polygon',
              coordinates: [
                [
                  [106.681, 10.771],
                  [106.683, 10.771],
                  [106.683, 10.773],
                  [106.681, 10.773],
                  [106.681, 10.771],
                ],
              ],
            },
            rowVersion: createRes.body.rowVersion ?? '',
          },
        }),
      );
      expect(updateRes.body.zoneName).toBe('Updated Zone');

      // 4. Delete Zone (must return status 200 with empty body per pinned schema)
      const deleteRes = await firstValueFrom(
        orchardsDeleteZone(http, '', {
          orchardId: SYNTHETIC_ORCHARD_A,
          zoneId: newZoneId,
          rowVersion: updateRes.body.rowVersion ?? '',
        }),
      );
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body).toBeNull();

      // Verify deletion from fixture
      await expect(
        firstValueFrom(
          orchardsGetZone(http, '', { orchardId: SYNTHETIC_ORCHARD_A, zoneId: newZoneId }),
        ),
      ).rejects.toThrow();
    });

    it('should simulate 400 validation error scenario with ProblemDetails', async () => {
      setActiveScenario('ERROR_400');

      try {
        await firstValueFrom(
          orchardsCreateZone(http, '', {
            orchardId: SYNTHETIC_ORCHARD_A,
            body: {
              zoneCode: 'ZONE-FAIL',
              zoneName: 'Zone Fail',
              zonePolygon: {
                type: 'Polygon',
                coordinates: [
                  [
                    [106.681, 10.771],
                    [106.682, 10.771],
                    [106.682, 10.772],
                    [106.681, 10.772],
                    [106.681, 10.771],
                  ],
                ],
              },
            },
          }),
        );
        expect.unreachable('Should have failed with 400');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(HttpErrorResponse);
        if (err instanceof HttpErrorResponse && isRecord(err.error)) {
          expect(err.status).toBe(400);
          expect(err.error['errorCode']).toBe('MemberOrchard.ZoneOutsideBoundary');
          expect(err.error['traceId']).toBe('TRC-PREVIEW-400');
        }
      }
    });

    it('should simulate 409 concurrency conflict scenario with ProblemDetails', async () => {
      setActiveScenario('ERROR_409');

      try {
        await firstValueFrom(
          orchardsConfigureBoundary(http, '', {
            orchardId: SYNTHETIC_ORCHARD_A,
            body: {
              boundary: {
                type: 'Polygon',
                coordinates: INITIAL_BOUNDARY_COORDS_A,
              },
              rowVersion: 'STALE',
            },
          }),
        );
        expect.unreachable('Should have failed with 409');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(HttpErrorResponse);
        if (err instanceof HttpErrorResponse && isRecord(err.error)) {
          expect(err.status).toBe(409);
          expect(err.error['errorCode']).toBe('Common.ConcurrencyConflict');
        }
      }
    });

    it('should simulate 500 unknown error scenario', async () => {
      setActiveScenario('ERROR_500_UNKNOWN');

      try {
        await firstValueFrom(
          orchardsCreateZone(http, '', {
            orchardId: SYNTHETIC_ORCHARD_A,
            body: {
              zoneCode: 'ZONE-FAIL',
              zoneName: 'Zone Fail',
              zonePolygon: {
                type: 'Polygon',
                coordinates: [
                  [
                    [106.681, 10.771],
                    [106.682, 10.771],
                    [106.682, 10.772],
                    [106.681, 10.772],
                    [106.681, 10.771],
                  ],
                ],
              },
            },
          }),
        );
        expect.unreachable('Should have failed with 500');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(HttpErrorResponse);
        if (err instanceof HttpErrorResponse) {
          expect(err.status).toBe(500);
        }
      }
    });
  });

  describe('OrchardPreviewHostComponent Navigation & Context Synchronization', () => {
    let routerEvents$: Subject<RouterEvent>;
    let mockRouter: Partial<Router>;

    beforeEach(() => {
      routerEvents$ = new Subject<RouterEvent>();
      mockRouter = {
        events: routerEvents$.asObservable(),
        navigateByUrl: vi.fn().mockImplementation((url: string) => {
          if (url.includes('reject-navigation')) {
            routerEvents$.next(new NavigationCancel(1, url, 'Navigation cancelled by guard'));
            return Promise.resolve(false);
          }
          routerEvents$.next(new NavigationEnd(1, url, url));
          return Promise.resolve(true);
        }),
      };

      TestBed.configureTestingModule({
        providers: [
          provideTranslateService(),
          { provide: Router, useValue: mockRouter },
          {
            provide: ThemeService,
            useValue: { isDark: () => false, setTheme: vi.fn() },
          },
          {
            provide: LanguageService,
            useValue: { currentLang: () => 'vi', setLanguage: vi.fn() },
          },
        ],
      });
    });

    it('should synchronize activeOrchardId and activeFeature solely on confirmed NavigationEnd', () => {
      const host = TestBed.runInInjectionContext(() => new OrchardPreviewHostComponent());

      // Initial state
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
      expect(host.activeFeature()).toBe('boundary');

      // Successful navigation to Orchard B Zones
      host.switchOrchard(SYNTHETIC_ORCHARD_B);
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/orchard/boundary');
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_B);
      expect(host.activeFeature()).toBe('boundary');

      host.switchFeature('zones');
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/orchard/zones');
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_B);
      expect(host.activeFeature()).toBe('zones');
    });

    it('should NOT update toolbar signals when router navigation is cancelled by dirty guard', () => {
      const host = TestBed.runInInjectionContext(() => new OrchardPreviewHostComponent());

      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
      expect(host.activeFeature()).toBe('boundary');

      // Trigger navigation cancellation (simulate dirty guard returning false)
      routerEvents$.next(
        new NavigationCancel(2, '/orchard/zones', 'Cancelled by dirtyNavigationGuard'),
      );

      // Signals must remain unchanged
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
      expect(host.activeFeature()).toBe('boundary');
    });
  });

  describe('R2-A: Actual Router Navigation, Reset Context Preservation & Dirty Guard Integrity', () => {
    let fixture: ComponentFixture<OrchardPreviewHostComponent>;
    let host: OrchardPreviewHostComponent;
    let router: Router;
    let location: Location;

    beforeAll(() => {
      if (!globalThis.ResizeObserver) {
        globalThis.ResizeObserver = class {
          observe(): void {
            // Test stub
          }
          unobserve(): void {
            // Test stub
          }
          disconnect(): void {
            // Test stub
          }
        };
      }
    });

    beforeEach(async () => {
      resetFixtures();
      setActiveScenario('NORMAL');

      await TestBed.configureTestingModule({
        imports: [OrchardPreviewHostComponent],
        providers: [
          provideRouter(PREVIEW_ROUTES),
          provideHttpClient(withInterceptors([orchardPreviewHttpInterceptor])),
          provideHttpClientTesting(),
          provideTranslateService(),
          MessageService,
          Api,
          {
            provide: AuthService,
            useClass: PreviewAuthService,
          },
          ThemeService,
          LanguageService,
        ],
      }).compileComponents();

      router = TestBed.inject(Router);
      location = TestBed.inject(Location);
      fixture = TestBed.createComponent(OrchardPreviewHostComponent);
      host = fixture.componentInstance;
      fixture.detectChanges();
    });

    afterEach(() => {
      resetFixtures();
      setActiveScenario('NORMAL');
      TestBed.resetTestingModule();
    });

    it('should render real Sidebar and TopBar components in preview host with full inputs and outputs', () => {
      const sidebarEl = fixture.debugElement.query(By.directive(Sidebar));
      expect(sidebarEl).not.toBeNull();
      const sidebarInstance: Sidebar = sidebarEl.componentInstance;
      expect(sidebarInstance.routesRegistry()).toBeDefined();
      expect(sidebarInstance.isMobileViewport()).toBe(host.isMobileViewport());
      expect(sidebarInstance.isMobileDrawerOpen()).toBe(host.isMobileDrawerOpen());

      const topBarEl = fixture.debugElement.query(By.directive(TopBar));
      expect(topBarEl).not.toBeNull();
      const topBarInstance: TopBar = topBarEl.componentInstance;
      expect(topBarInstance.isMobileViewport()).toBe(host.isMobileViewport());
      expect(topBarInstance.isMobileDrawerOpen()).toBe(host.isMobileDrawerOpen());
      expect(topBarInstance.isDesktopSidebarCollapsed()).toBe(host.isDesktopSidebarCollapsed());
      expect(topBarInstance.currentRouteTitle()).toBe(host.currentRouteTitle());
    });

    it('should collapse preview control ribbon by default and toggle visibility on button click', () => {
      expect(host.isToolbarCollapsed()).toBe(true);
      host.toggleToolbar();
      expect(host.isToolbarCollapsed()).toBe(false);
      host.toggleToolbar();
      expect(host.isToolbarCollapsed()).toBe(true);
    });

    it('should toggle mobile drawer when topBar emits toggleSidebar on mobile viewport and restore focus on close', () => {
      host.isMobileViewport.set(true);
      fixture.detectChanges();

      const topBarEl = fixture.debugElement.query(By.directive(TopBar));
      expect(topBarEl).not.toBeNull();
      const topBarInstance: TopBar = topBarEl.componentInstance;
      const focusSpy = vi.spyOn(topBarInstance, 'focusToggleButton');

      topBarInstance.toggleSidebar.emit();
      expect(host.isMobileDrawerOpen()).toBe(true);

      host.onMobileDrawerClosed();
      expect(host.isMobileDrawerOpen()).toBe(false);
      expect(focusSpy).toHaveBeenCalled();
    });

    it('should preserve Orchard B Zones committed context on onReset() without redirecting to Orchard A Boundary', async () => {
      // 1. Navigate to Orchard B Zones
      host.switchOrchard(SYNTHETIC_ORCHARD_B);
      host.switchFeature('zones');
      const targetB = '/orchard/zones';
      const navSuccess = await router.navigateByUrl(targetB);
      expect(navSuccess).toBe(true);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_B);
      expect(host.activeFeature()).toBe('zones');
      expect(location.path()).toBe(targetB);

      const zonesDebugEl = fixture.debugElement.query(By.directive(OrchardZonesComponent));
      expect(zonesDebugEl).not.toBeNull();

      // Mutate scenario to verify reset restores it
      host.setScenario('ERROR_409');
      expect(host.currentScenario()).toBe('ERROR_409');
      expect(getActiveScenario()).toBe('ERROR_409');

      // 2. Trigger onReset()
      host.onReset();
      await fixture.whenStable();
      fixture.detectChanges();

      // 3. Confirm target context is preserved: Orchard B Zones, NOT Orchard A Boundary!
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_B);
      expect(host.activeFeature()).toBe('zones');
      expect(location.path()).toBe(targetB);
      expect(host.currentScenario()).toBe('NORMAL');
      expect(getActiveScenario()).toBe('NORMAL');

      const reloadedZonesEl = fixture.debugElement.query(By.directive(OrchardZonesComponent));
      expect(reloadedZonesEl).not.toBeNull();
    });

    it('should reload, remount a new component instance, and fetch fresh GET baseline data on same-URL reset', async () => {
      const targetA = '/orchard/boundary';
      await router.navigateByUrl(targetA);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
      expect(host.activeFeature()).toBe('boundary');
      expect(location.path()).toBe(targetA);

      // Verify initial component instance and baseline data loaded from GET
      const initialBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(initialBoundaryEl).not.toBeNull();
      const initialComp = initialBoundaryEl.componentInstance;
      if (!(initialComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }
      expect(initialComp.isConfigured()).toBe(true);
      expect(initialComp.draftCoordinates()).toEqual(INITIAL_BOUNDARY_COORDS_A);

      // Mutate draft coordinates and scenario
      const modifiedCoords: PolygonCoordinates = [
        [
          [106.701, 10.701],
          [106.702, 10.701],
          [106.702, 10.702],
          [106.701, 10.701],
        ],
      ];
      initialComp.onCoordinatesChange(modifiedCoords);
      fixture.detectChanges();
      expect(initialComp.isDirty()).toBe(true);

      host.setScenario('ERROR_400');
      expect(getActiveScenario()).toBe('ERROR_400');

      // Spy on confirmDiscardChanges to simulate user confirming discard of changes
      const confirmSpy = vi.spyOn(initialComp, 'confirmDiscardChanges').mockResolvedValue(true);

      // Trigger reset
      host.onReset();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(confirmSpy).toHaveBeenCalled();

      // Query active component after reset
      const reloadedBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(reloadedBoundaryEl).not.toBeNull();
      const reloadedComp = reloadedBoundaryEl.componentInstance;
      if (!(reloadedComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }

      // Assert remount: different component instance proves destruction and remounting!
      expect(reloadedComp).not.toBe(initialComp);

      // Assert fresh GET baseline data reloaded from pristine fixtures
      expect(reloadedComp.draftCoordinates()).toEqual(INITIAL_BOUNDARY_COORDS_A);
      expect(reloadedComp.isDirty()).toBe(false);
      expect(reloadedComp.isConfigured()).toBe(true);

      // Assert scenario reset to NORMAL
      expect(host.currentScenario()).toBe('NORMAL');
      expect(getActiveScenario()).toBe('NORMAL');
      expect(location.path()).toBe(targetA);
    });

    it('should abort reset and preserve both modified committed fixtures, local draft, scenario, and context when dirtyNavigationGuard cancels navigation via window.confirm', async () => {
      // 1. Mutate committed fixture in store so it is distinctly DIFFERENT from pristine
      const committedModifiedCoords: PolygonCoordinates = [
        [
          [106.67, 10.76],
          [106.71, 10.76],
          [106.71, 10.8],
          [106.67, 10.8],
          [106.67, 10.76],
        ],
      ];
      updateBoundaryFixture(SYNTHETIC_ORCHARD_A, {
        rowVersion: 'VER_PREVIEW_BOUNDARY_A_1',
        boundary: { type: 'Polygon', coordinates: committedModifiedCoords },
      });
      expect(getBoundaryFixture(SYNTHETIC_ORCHARD_A).boundary?.coordinates).toEqual(
        committedModifiedCoords,
      );
      expect(getBoundaryFixture(SYNTHETIC_ORCHARD_A).boundary?.coordinates).not.toEqual(
        INITIAL_BOUNDARY_COORDS_A,
      );

      // 2. Navigate to Orchard A Boundary
      const targetA = '/orchard/boundary';
      await router.navigateByUrl(targetA);
      await fixture.whenStable();
      fixture.detectChanges();

      const initialBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(initialBoundaryEl).not.toBeNull();
      const initialComp = initialBoundaryEl.componentInstance;
      if (!(initialComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }

      // Verify component loaded the committed modified fixture as its baseline
      expect(initialComp.draftCoordinates()).toEqual(committedModifiedCoords);
      expect(initialComp.isDirty()).toBe(false);

      // 3. User modifies draft coordinates on component so local draft is DIFFERENT from committed fixture
      const dirtyDraftCoords: PolygonCoordinates = [
        [
          [106.705, 10.705],
          [106.706, 10.705],
          [106.706, 10.706],
          [106.705, 10.705],
        ],
      ];
      initialComp.onCoordinatesChange(dirtyDraftCoords);
      fixture.detectChanges();
      expect(initialComp.isDirty()).toBe(true);
      expect(initialComp.hasUnsavedChanges()).toBe(true);

      // 4. Set scenario to ERROR_409
      host.setScenario('ERROR_409');
      expect(getActiveScenario()).toBe('ERROR_409');

      // 5. User rejects the discard confirmation prompt
      const confirmSpy = vi.spyOn(initialComp, 'confirmDiscardChanges').mockResolvedValue(false);

      // Trigger reset
      host.onReset();
      await fixture.whenStable();
      fixture.detectChanges();

      // Verify dirtyNavigationGuard ran and called confirm
      expect(confirmSpy).toHaveBeenCalled();

      // Because navigation was cancelled by guard:
      // 1. Navigation was aborted: router remained on targetA
      expect(location.path()).toBe(targetA);

      // 2. Component was NOT unmounted or remounted
      const stayedBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(stayedBoundaryEl.componentInstance).toBe(initialComp);

      // 3. Local draft coordinates and dirty state are preserved
      expect(initialComp.draftCoordinates()).toEqual(dirtyDraftCoords);
      expect(initialComp.isDirty()).toBe(true);

      // 4. Committed in-memory fixture was NOT reset to pristine! It is STILL committedModifiedCoords!
      const currentCommittedFixture = getBoundaryFixture(SYNTHETIC_ORCHARD_A);
      expect(currentCommittedFixture.boundary?.coordinates).toEqual(committedModifiedCoords);
      expect(currentCommittedFixture.boundary?.coordinates).not.toEqual(INITIAL_BOUNDARY_COORDS_A);

      // 5. Scenario was NOT reset to NORMAL
      expect(host.currentScenario()).toBe('ERROR_409');
      expect(getActiveScenario()).toBe('ERROR_409');

      // 6. Signals remain on Orchard A Boundary
      expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
      expect(host.activeFeature()).toBe('boundary');
    });

    it('should handle reset during in-flight PENDING_SAVE mutation: preserve SAVING_LOCKED on cancel, and resolve cleanly without state corruption', async () => {
      const targetA = '/orchard/boundary';
      await router.navigateByUrl(targetA);
      await fixture.whenStable();
      fixture.detectChanges();

      const initialBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(initialBoundaryEl).not.toBeNull();
      const initialComp = initialBoundaryEl.componentInstance;
      if (!(initialComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }

      // Modify draft coordinates and mark valid
      const pendingDraftCoords: PolygonCoordinates = [
        [
          [106.701, 10.701],
          [106.702, 10.701],
          [106.702, 10.702],
          [106.701, 10.701],
        ],
      ];
      initialComp.onCoordinatesChange(pendingDraftCoords);
      initialComp.isValid.set(true);
      fixture.detectChanges();
      expect(initialComp.isDirty()).toBe(true);

      // Set scenario to PENDING_SAVE (synthetic interceptor will delay 4000ms via timer)
      host.setScenario('PENDING_SAVE');
      expect(getActiveScenario()).toBe('PENDING_SAVE');

      vi.useFakeTimers();
      try {
        // Trigger saveBoundary() without awaiting it immediately
        const savePromise = initialComp.saveBoundary();
        fixture.detectChanges();

        // Verify component is actively in SAVING_LOCKED state
        expect(initialComp.saveState()).toBe('SAVING_LOCKED');
        expect(initialComp.isSaveLocked()).toBe(true);
        expect(initialComp.hasUnsavedChanges()).toBe(true);

        // Attempting to save again while locked should not replay or trigger duplicate request
        await initialComp.saveBoundary();
        expect(initialComp.saveState()).toBe('SAVING_LOCKED');

        // While request is pending, user clicks Reset Data and cancels confirmation
        const confirmSpy = vi.spyOn(initialComp, 'confirmDiscardChanges').mockResolvedValue(false);
        host.onReset();
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();

        expect(confirmSpy).toHaveBeenCalled();

        // Assert state is completely preserved during pending lock
        expect(location.path()).toBe(targetA);
        expect(initialComp.saveState()).toBe('SAVING_LOCKED');
        expect(initialComp.isSaveLocked()).toBe(true);
        expect(initialComp.draftCoordinates()).toEqual(pendingDraftCoords);
        expect(host.currentScenario()).toBe('PENDING_SAVE');
        expect(getActiveScenario()).toBe('PENDING_SAVE');
        expect(host.activeOrchardId()).toBe(SYNTHETIC_ORCHARD_A);
        expect(host.activeFeature()).toBe('boundary');

        // Now advance timer to complete the pending 4000ms HTTP transit
        await vi.advanceTimersByTimeAsync(4000);
        await savePromise;
        fixture.detectChanges();

        // Verify completion succeeded cleanly: SAVE_SUCCESS, isConfigured true, not dirty
        expect(initialComp.saveState()).toBe('SAVE_SUCCESS');
        expect(initialComp.isSaveLocked()).toBe(false);
        expect(initialComp.isConfigured()).toBe(true);
        expect(initialComp.isDirty()).toBe(false);
        expect(initialComp.draftCoordinates()).toEqual(pendingDraftCoords);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should handle confirmed discard during in-flight PENDING_SAVE mutation: remount fresh baseline and ignore stale save completion', async () => {
      const targetA = '/orchard/boundary';
      await router.navigateByUrl(targetA);
      await fixture.whenStable();
      fixture.detectChanges();

      const initialBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      const initialComp = initialBoundaryEl.componentInstance;
      if (!(initialComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }

      const pendingDraftCoords: PolygonCoordinates = [
        [
          [106.703, 10.703],
          [106.704, 10.703],
          [106.704, 10.704],
          [106.703, 10.703],
        ],
      ];
      initialComp.onCoordinatesChange(pendingDraftCoords);
      initialComp.isValid.set(true);
      fixture.detectChanges();

      host.setScenario('PENDING_SAVE');

      vi.useFakeTimers();
      try {
        const savePromise = initialComp.saveBoundary();
        fixture.detectChanges();

        expect(initialComp.saveState()).toBe('SAVING_LOCKED');

        // User CONFIRMS discard during pending save
        const confirmSpy = vi.spyOn(initialComp, 'confirmDiscardChanges').mockResolvedValue(true);
        host.onReset();
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();

        expect(confirmSpy).toHaveBeenCalled();

        // Query active component after reset: should be a brand new remounted component instance
        const reloadedBoundaryEl = fixture.debugElement.query(
          By.directive(OrchardBoundaryComponent),
        );
        const reloadedComp = reloadedBoundaryEl.componentInstance;
        if (!(reloadedComp instanceof OrchardBoundaryComponent)) {
          throw new Error('Expected OrchardBoundaryComponent instance');
        }
        expect(reloadedComp).not.toBe(initialComp);

        // Remounted component has pristine baseline and NORMAL scenario
        expect(reloadedComp.draftCoordinates()).toEqual(INITIAL_BOUNDARY_COORDS_A);
        expect(reloadedComp.isDirty()).toBe(false);
        expect(host.currentScenario()).toBe('NORMAL');

        // Now let the old pending request finish in background
        await vi.advanceTimersByTimeAsync(4000);
        await savePromise;
        fixture.detectChanges();

        // Verify that stale save completion does NOT overwrite the new component instance or corrupt state
        expect(reloadedComp.draftCoordinates()).toEqual(INITIAL_BOUNDARY_COORDS_A);
        expect(reloadedComp.isDirty()).toBe(false);
        expect(host.currentScenario()).toBe('NORMAL');
      } finally {
        vi.useRealTimers();
      }
    });

    it('should preserve UNKNOWN_OUTCOME_LOCKED state and local draft on reset when discard is cancelled', async () => {
      const targetA = '/orchard/boundary';
      await router.navigateByUrl(targetA);
      await fixture.whenStable();
      fixture.detectChanges();

      const initialBoundaryEl = fixture.debugElement.query(By.directive(OrchardBoundaryComponent));
      expect(initialBoundaryEl).not.toBeNull();
      const initialComp = initialBoundaryEl.componentInstance;
      if (!(initialComp instanceof OrchardBoundaryComponent)) {
        throw new Error('Expected OrchardBoundaryComponent instance');
      }

      // Modify draft coordinates and mark valid
      const dirtyCoords: PolygonCoordinates = [
        [
          [106.701, 10.701],
          [106.702, 10.701],
          [106.702, 10.702],
          [106.701, 10.701],
        ],
      ];
      initialComp.onCoordinatesChange(dirtyCoords);
      initialComp.isValid.set(true);
      fixture.detectChanges();

      // Set scenario to ERROR_500_UNKNOWN to simulate unexpected network drop / server failure
      host.setScenario('ERROR_500_UNKNOWN');
      expect(getActiveScenario()).toBe('ERROR_500_UNKNOWN');

      // Execute saveBoundary() which triggers 500 error from synthetic interceptor
      await initialComp.saveBoundary();
      fixture.detectChanges();

      expect(initialComp.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(initialComp.isSaveLocked()).toBe(true);
      expect(initialComp.hasUnsavedChanges()).toBe(true);

      // User cancels the discard confirmation prompt
      const confirmSpy = vi.spyOn(initialComp, 'confirmDiscardChanges').mockResolvedValue(false);

      // Trigger reset
      host.onReset();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(confirmSpy).toHaveBeenCalled();

      // State is not corrupted or reset
      expect(location.path()).toBe(targetA);
      expect(initialComp.saveState()).toBe('UNKNOWN_OUTCOME_LOCKED');
      expect(initialComp.isSaveLocked()).toBe(true);
      expect(initialComp.draftCoordinates()).toEqual(dirtyCoords);
      expect(host.currentScenario()).toBe('ERROR_500_UNKNOWN');
      expect(getActiveScenario()).toBe('ERROR_500_UNKNOWN');
    });
  });
});
