import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { authGuard } from '@core/routing/auth.guard';
import { guardOverviewAlias } from '@core/routing/overview-redirect';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { describe, expect, it, vi } from 'vitest';
import { routePrefix } from '@core/routing/route-prefix';
import { MONITORING_ROUTES, MONITORING_SECTION_ROUTES } from './app-sidebar.routes';
import { PROTOCOL_COMPLIANCE_ROUTES } from '@features/vietgap-governance/protocol-compliance/protocol-compliance.routes';

const routes: Routes = [
  ...MONITORING_ROUTES,
  routePrefix(ROUTES_REGISTRY.monitoring, MONITORING_SECTION_ROUTES),
  routePrefix(ROUTES_REGISTRY.vietgapGovernance, PROTOCOL_COMPLIANCE_ROUTES),
];
import { CooperativeDashboard } from '@features/overview/cooperative-dashboard/cooperative-dashboard';
import { Notifications } from '@features/notifications/notifications';
import { OwnerDashboard } from '@features/overview/owner-dashboard/owner-dashboard';
import { Overview } from '@features/overview/overview';
import { ProductionSummary } from '@features/monitoring/production-summary/production-summary';
import { SeasonCompare } from '@features/monitoring/compare/season-compare';
import { NotificationsGetService } from '@features/notifications/services/notifications-get.service';
import { OwnerIndicatorDataService } from '@features/overview/services/owner-indicator-data.service';
import { OwnerOperationalDataService } from '@features/overview/services/owner-operational-data.service';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

@Component({ selector: 'app-mock-login', template: '' })
class MockLoginComponent {}

@Component({ selector: 'app-mock-forbidden', template: '' })
class MockForbiddenComponent {}

@Component({ selector: 'app-mock-profile', template: '' })
class MockProfileComponent {}

@Component({ selector: 'app-cooperative-dashboard', template: '' })
class CooperativeDashboardStub {}

/**
 * Resolves the monitored page at a route pattern.
 * @param path - Absolute URL pattern.
 * @returns {Route | undefined} The configured lazy page.
 */
function monitoringPage(path: string): Route | undefined {
  let children: Routes | undefined = routes;
  let route: Route | undefined;
  for (const segment of path.slice(1).split('/')) {
    route = children?.find((candidate) => candidate.path === segment);
    children = route?.children;
  }
  return children?.find((candidate) => candidate.path === '') ?? route;
}

describe('MONITORING_ROUTES', () => {
  it('includes both VietGAP report routes with the cooperative guard', () => {
    expect(routes.map((route) => route.path)).toEqual([
      'overview',
      'notifications',
      'monitoring',
      'vietgap-governance',
    ]);
    for (const reportRoute of [
      ROUTE_LINKS.cooperativeProtocolCompliance,
      ROUTE_LINKS.orchardProtocolCompliance,
    ]) {
      const route = monitoringPage(reportRoute.router);
      expect(route?.canActivate).toContain(authGuard);
      expect(route?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    }
  });

  it('should configure monitoring/owner as a guarded, full-match owner alias', async () => {
    const ownerRoute = monitoringPage('/monitoring/owner');
    expect(ownerRoute).toBeTruthy();
    expect(ownerRoute?.canActivate).toEqual([guardOverviewAlias]);
    expect(ownerRoute?.pathMatch).toBe('full');
    expect(ownerRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(ownerRoute?.data?.['routeItem']).toBe(ROUTE_LINKS.monitoringOwner);

    const loadOwner = ownerRoute?.loadComponent;
    expect(typeof loadOwner).toBe('function');
    if (typeof loadOwner === 'function') {
      const comp = await loadOwner();
      expect(comp).toBe(Overview);
    }
  });

  it('should configure monitoring/cooperative as a guarded, full-match cooperative alias', async () => {
    const coopRoute = monitoringPage('/monitoring/cooperative');
    expect(coopRoute).toBeTruthy();
    expect(coopRoute?.canActivate).toEqual([guardOverviewAlias]);
    expect(coopRoute?.pathMatch).toBe('full');
    expect(coopRoute?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    expect(coopRoute?.data?.['routeItem']).toBe(ROUTE_LINKS.monitoringCooperative);

    const loadCoop = coopRoute?.loadComponent;
    expect(typeof loadCoop).toBe('function');
    if (typeof loadCoop === 'function') {
      const comp = await loadCoop();
      expect(comp).toBe(Overview);
    }
  });

  it('should configure monitoring/compare with authGuard and OrchardOwner role requirement', async () => {
    const compareRoute = monitoringPage('/monitoring/compare');
    expect(compareRoute).toBeTruthy();
    expect(compareRoute?.canActivate).toContain(authGuard);
    expect(compareRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(compareRoute?.data?.['routeItem']).toBe(ROUTE_LINKS.monitoringCompare);

    const loadCompare = compareRoute?.loadComponent;
    expect(typeof loadCompare).toBe('function');
    if (typeof loadCompare === 'function') {
      const comp = await loadCompare();
      expect(comp).toBe(SeasonCompare);
    }
  });

  it('should configure monitoring/production-summary with authGuard and roles OrchardOwner + CooperativeRepresentative', async () => {
    const summaryRoute = monitoringPage('/monitoring/production-summary');
    expect(summaryRoute).toBeTruthy();
    expect(summaryRoute?.canActivate).toContain(authGuard);
    expect(summaryRoute?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(summaryRoute?.data?.['routeItem']).toBe(ROUTE_LINKS.monitoringProductionSummary);

    const loadSummary = summaryRoute?.loadComponent;
    expect(typeof loadSummary).toBe('function');
    if (typeof loadSummary === 'function') {
      const comp = await loadSummary();
      expect(comp).toBe(ProductionSummary);
    }
  });

  it('should configure notifications with authGuard and role requirement for OrchardOwner and CooperativeRepresentative', async () => {
    const notifRoute = monitoringPage('/notifications');
    expect(notifRoute).toBeTruthy();
    expect(notifRoute?.canActivate).toContain(authGuard);
    expect(notifRoute?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(notifRoute?.data?.['routeItem']).toBe(ROUTE_LINKS.notifications);

    const loadNotif = notifRoute?.loadComponent;
    expect(typeof loadNotif).toBe('function');
    if (typeof loadNotif === 'function') {
      const comp = await loadNotif();
      expect(comp).toBe(Notifications);
    }
  });

  describe('Router Navigation and Guard Integration', () => {
    let router: Router;
    let mockSessionState: ReturnType<typeof signal<SessionState>>;
    let mockSessionEpoch: ReturnType<typeof signal<number>>;
    let mockCurrentRole: ReturnType<typeof signal<string | null>>;
    let mustChangePassword: ReturnType<typeof signal<boolean>>;

    it('denies direct access to a cooperative report and drill-down from the owner portal', async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(
        '/vietgap-governance/protocol-compliance',
        MockForbiddenComponent,
      );
      expect(TestBed.inject(Router).url).toBe('/403');
      await harness.navigateByUrl(
        '/vietgap-governance/protocol-compliance/orchards/11111111-1111-4111-8111-111111111111',
        MockForbiddenComponent,
      );
      expect(TestBed.inject(Router).url).toBe('/403');
    });

    beforeEach(() => {
      mockSessionState = signal<SessionState>('authenticated');
      mockSessionEpoch = signal<number>(1);
      mockCurrentRole = signal<string | null>('OrchardOwner');
      mustChangePassword = signal(false);

      TestBed.configureTestingModule({
        providers: [
          MessageService,
          provideRouter([
            ...routes,
            { path: 'auth/login', component: MockLoginComponent },
            { path: '403', component: MockForbiddenComponent },
            { path: 'profile', component: MockProfileComponent },
          ]),
          provideTranslateService({
            missingTranslationHandler: {
              provide: MissingTranslationHandler,
              useClass: TestMissingTranslationHandler,
            },
          }),
          {
            provide: AuthService,
            useValue: {
              sessionState: mockSessionState,
              sessionEpoch: mockSessionEpoch,
              currentRole: mockCurrentRole,
              role: mockCurrentRole,
              mustChangePassword,
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
          MessageService,
        ],
      });

      TestBed.overrideComponent(OwnerDashboard, {
        set: {
          providers: [
            {
              provide: OwnerOperationalDataService,
              useValue: {
                data: signal(null),
                dashboard: signal(null),
                loading: signal(false),
                error: signal(null),
                isOrchardNotFound: signal(false),
                loadDashboard: vi.fn().mockResolvedValue(undefined),
                clear: vi.fn(),
              },
            },
            {
              provide: OwnerIndicatorDataService,
              useValue: {
                indicatorPage: signal(null),
                loadingIndicator: signal(false),
                selectedIndicator: signal(null),
                recordDetail: signal(null),
                loadingDetail: signal(false),
                detailError: signal(null),
                indicatorError: signal(null),
                loadIndicator: vi.fn().mockResolvedValue(undefined),
                loadRecordDetail: vi.fn().mockResolvedValue(undefined),
                clear: vi.fn(),
                clearRecordDetail: vi.fn(),
              },
            },
          ],
        },
      });

      TestBed.overrideComponent(Overview, {
        remove: { imports: [CooperativeDashboard] },
        add: { imports: [CooperativeDashboardStub] },
      });

      TestBed.overrideComponent(Notifications, {
        set: {
          providers: [
            {
              provide: NotificationsGetService,
              useValue: {
                loadNotifications: vi.fn().mockResolvedValue(undefined),
                notificationsPage: signal(null),
                loading: signal(false),
                refreshLoading: signal(false),
                error: signal(null),
                refreshError: signal(null),
                selectedId: signal(null),
                detailState: signal('idle'),
                safeDetail: signal(null),
                openError: signal(null),
                openLoading: signal(false),
                filter: signal('All'),
                closeSelection: vi.fn(),
              },
            },
          ],
        },
      });

      router = TestBed.inject(Router);
    });

    afterEach(() => {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    });

    it('should canonicalize the owner alias and preserve all query values and the fragment', async () => {
      const harness = await RouterTestingHarness.create();
      const queryAndFragment =
        '?Indicator=TodayWork&PageNumber=2&PageSize=10&PageSize=invalid#detail';
      const comp = await harness.navigateByUrl(`/monitoring/owner${queryAndFragment}`, Overview);
      expect(comp).toBeInstanceOf(Overview);
      expect(harness.routeNativeElement?.querySelector('app-owner-dashboard')).toBeTruthy();
      expect(router.url).toBe(`/overview${queryAndFragment}`);
    });

    it('should redirect anonymous user navigating to /monitoring/owner to /auth/login with returnUrl', async () => {
      mockSessionState.set('anonymous');
      mockCurrentRole.set(null);

      const harness = await RouterTestingHarness.create();
      const legacy = '/monitoring/owner?Indicator=TodayWork&PageNumber=2#detail';
      await harness.navigateByUrl(legacy);
      expect(router.url.split('?')[0]).toBe('/auth/login');
      const returnUrl: unknown = router.parseUrl(router.url).queryParams['returnUrl'];
      expect(returnUrl).toBe(legacy);
      mockSessionState.set('authenticated');
      mockCurrentRole.set('OrchardOwner');
      await harness.navigateByUrl(legacy, Overview);
      expect(router.url).toBe('/overview?Indicator=TodayWork&PageNumber=2#detail');
    });

    it('should redirect unauthorized role navigating to /monitoring/owner to /403', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('Admin');

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/monitoring/owner');
      expect(router.url).toBe('/403');
    });

    it('should permit OrchardOwner navigating to /notifications and load Notifications', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('OrchardOwner');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/notifications', Notifications);
      expect(comp).toBeInstanceOf(Notifications);
      expect(router.url).toBe('/notifications');
    });

    it('should permit CooperativeRepresentative navigating to /notifications and load Notifications', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('CooperativeRepresentative');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/notifications', Notifications);
      expect(comp).toBeInstanceOf(Notifications);
      expect(router.url).toBe('/notifications');
    });

    it('should redirect anonymous user navigating to /notifications to /auth/login with returnUrl', async () => {
      mockSessionState.set('anonymous');
      mockCurrentRole.set(null);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/notifications');
      expect(router.url).toBe('/auth/login?returnUrl=%2Fnotifications');
    });

    it('should redirect unauthorized role navigating to /notifications to /403', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('Admin');

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/notifications');
      expect(router.url).toBe('/403');
    });

    it('should canonicalize the cooperative alias and mount the cooperative view', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('CooperativeRepresentative');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl(
        '/monitoring/cooperative?Indicator=PhiWarnings#detail',
        Overview,
      );
      expect(comp).toBeInstanceOf(Overview);
      expect(harness.routeNativeElement?.querySelector('app-cooperative-dashboard')).toBeTruthy();
      expect(harness.routeNativeElement?.querySelector('app-owner-dashboard')).toBeFalsy();
      expect(router.url).toBe('/overview?Indicator=PhiWarnings#detail');
    });

    it('keeps mandatory password change ahead of either overview destination', async () => {
      mustChangePassword.set(true);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/overview', MockProfileComponent);
      await harness.navigateByUrl('/monitoring/owner?Indicator=TodayWork', MockProfileComponent);
      expect(router.url).toBe('/profile');
    });

    it('should redirect OrchardOwner navigating to /monitoring/cooperative to /403', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('OrchardOwner');

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/monitoring/cooperative');
      expect(router.url).toBe('/403');
    });

    it('should permit OrchardOwner navigating to /monitoring/compare and load SeasonCompare', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('OrchardOwner');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/monitoring/compare', SeasonCompare);
      expect(comp).toBeInstanceOf(SeasonCompare);
      expect(router.url).toBe('/monitoring/compare');
    });

    it('should redirect CooperativeRepresentative navigating to /monitoring/compare to /403', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('CooperativeRepresentative');

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/monitoring/compare');
      expect(router.url).toBe('/403');
    });

    it('should permit OrchardOwner navigating to /monitoring/production-summary and load ProductionSummary', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('OrchardOwner');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/monitoring/production-summary', ProductionSummary);
      expect(comp).toBeInstanceOf(ProductionSummary);
      expect(router.url).toBe('/monitoring/production-summary');
    });

    it('should permit CooperativeRepresentative navigating to /monitoring/production-summary and load ProductionSummary', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('CooperativeRepresentative');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/monitoring/production-summary', ProductionSummary);
      expect(comp).toBeInstanceOf(ProductionSummary);
      expect(router.url).toBe('/monitoring/production-summary');
    });
  });
});
