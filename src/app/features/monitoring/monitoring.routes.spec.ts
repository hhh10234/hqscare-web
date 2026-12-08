import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { authGuard } from '@core/routing/auth.guard';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { MONITORING_ROUTES } from './monitoring.routes';
import { CooperativeDashboard } from './pages/cooperative-dashboard/cooperative-dashboard';
import { Notifications } from './pages/notifications/notifications';
import { OwnerDashboard } from './pages/owner-dashboard/owner-dashboard';
import { ProductionSummary } from './pages/production-summary/production-summary';
import { SeasonCompare } from './pages/season-compare/season-compare';
import { NotificationsGetService } from './services/notifications-get.service';
import { OwnerIndicatorDataService } from './services/owner-indicator-data.service';
import { OwnerOperationalDataService } from './services/owner-operational-data.service';

class TestMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

@Component({ selector: 'app-mock-login', template: '' })
class MockLoginComponent {}

@Component({ selector: 'app-mock-forbidden', template: '' })
class MockForbiddenComponent {}

describe('MONITORING_ROUTES', () => {
  it('includes both VietGAP report routes with the cooperative guard', () => {
    expect(MONITORING_ROUTES).toHaveLength(7);
    for (const reportRoute of [
      ROUTES_REGISTRY.cooperativeProtocolCompliance,
      ROUTES_REGISTRY.orchardProtocolCompliance,
    ]) {
      const route = MONITORING_ROUTES.find((item) => item.path === reportRoute.path);
      expect(route?.canActivate).toContain(authGuard);
      expect(route?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    }
  });

  it('should configure monitoring/owner with authGuard and OrchardOwner role requirement', async () => {
    const ownerRoute = MONITORING_ROUTES.find((r) => r.path === 'monitoring/owner');
    expect(ownerRoute).toBeTruthy();
    expect(ownerRoute?.canActivate).toContain(authGuard);
    expect(ownerRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(ownerRoute?.data?.['routeItem']).toBe(ROUTES_REGISTRY.monitoringOwner);

    const loadOwner = ownerRoute?.loadComponent;
    expect(typeof loadOwner).toBe('function');
    if (typeof loadOwner === 'function') {
      const comp = await loadOwner();
      expect(comp).toBe(OwnerDashboard);
    }
  });

  it('should configure monitoring/cooperative with authGuard and CooperativeRepresentative role requirement', async () => {
    const coopRoute = MONITORING_ROUTES.find((r) => r.path === 'monitoring/cooperative');
    expect(coopRoute).toBeTruthy();
    expect(coopRoute?.canActivate).toContain(authGuard);
    expect(coopRoute?.data?.['roles']).toEqual(['CooperativeRepresentative']);
    expect(coopRoute?.data?.['routeItem']).toBe(ROUTES_REGISTRY.monitoringCooperative);

    const loadCoop = coopRoute?.loadComponent;
    expect(typeof loadCoop).toBe('function');
    if (typeof loadCoop === 'function') {
      const comp = await loadCoop();
      expect(comp).toBe(CooperativeDashboard);
    }
  });

  it('should configure monitoring/compare with authGuard and OrchardOwner role requirement', async () => {
    const compareRoute = MONITORING_ROUTES.find((r) => r.path === 'monitoring/compare');
    expect(compareRoute).toBeTruthy();
    expect(compareRoute?.canActivate).toContain(authGuard);
    expect(compareRoute?.data?.['roles']).toEqual(['OrchardOwner']);
    expect(compareRoute?.data?.['routeItem']).toBe(ROUTES_REGISTRY.monitoringCompare);

    const loadCompare = compareRoute?.loadComponent;
    expect(typeof loadCompare).toBe('function');
    if (typeof loadCompare === 'function') {
      const comp = await loadCompare();
      expect(comp).toBe(SeasonCompare);
    }
  });

  it('should configure monitoring/production-summary with authGuard and roles OrchardOwner + CooperativeRepresentative', async () => {
    const summaryRoute = MONITORING_ROUTES.find((r) => r.path === 'monitoring/production-summary');
    expect(summaryRoute).toBeTruthy();
    expect(summaryRoute?.canActivate).toContain(authGuard);
    expect(summaryRoute?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(summaryRoute?.data?.['routeItem']).toBe(ROUTES_REGISTRY.monitoringProductionSummary);

    const loadSummary = summaryRoute?.loadComponent;
    expect(typeof loadSummary).toBe('function');
    if (typeof loadSummary === 'function') {
      const comp = await loadSummary();
      expect(comp).toBe(ProductionSummary);
    }
  });

  it('should configure notifications with authGuard and role requirement for OrchardOwner and CooperativeRepresentative', async () => {
    const notifRoute = MONITORING_ROUTES.find((r) => r.path === 'notifications');
    expect(notifRoute).toBeTruthy();
    expect(notifRoute?.canActivate).toContain(authGuard);
    expect(notifRoute?.data?.['roles']).toEqual(['OrchardOwner', 'CooperativeRepresentative']);
    expect(notifRoute?.data?.['routeItem']).toBe(ROUTES_REGISTRY.notifications);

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

    it('denies direct access to a cooperative report and drill-down from the owner portal', async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/reports/protocol-compliance', MockForbiddenComponent);
      expect(TestBed.inject(Router).url).toBe('/403');
      await harness.navigateByUrl(
        '/reports/protocol-compliance/orchards/11111111-1111-4111-8111-111111111111',
        MockForbiddenComponent,
      );
      expect(TestBed.inject(Router).url).toBe('/403');
    });

    beforeEach(() => {
      mockSessionState = signal<SessionState>('authenticated');
      mockSessionEpoch = signal<number>(1);
      mockCurrentRole = signal<string | null>('OrchardOwner');

      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            ...MONITORING_ROUTES,
            { path: 'auth/login', component: MockLoginComponent },
            { path: '403', component: MockForbiddenComponent },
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
              bootstrap: vi.fn().mockResolvedValue(undefined),
            },
          },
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

    it('should permit OrchardOwner navigating to /monitoring/owner and load OwnerDashboard', async () => {
      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/monitoring/owner', OwnerDashboard);
      expect(comp).toBeInstanceOf(OwnerDashboard);
      expect(router.url).toBe('/monitoring/owner');
    });

    it('should redirect anonymous user navigating to /monitoring/owner to /auth/login with returnUrl', async () => {
      mockSessionState.set('anonymous');
      mockCurrentRole.set(null);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/monitoring/owner');
      expect(router.url).toBe('/auth/login?returnUrl=%2Fmonitoring%2Fowner');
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

    it('should permit CooperativeRepresentative navigating to /monitoring/cooperative and load CooperativeDashboard', async () => {
      mockSessionState.set('authenticated');
      mockCurrentRole.set('CooperativeRepresentative');

      const harness = await RouterTestingHarness.create();
      const comp = await harness.navigateByUrl('/monitoring/cooperative', CooperativeDashboard);
      expect(comp).toBeInstanceOf(CooperativeDashboard);
      expect(router.url).toBe('/monitoring/cooperative');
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
