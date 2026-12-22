import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { CooperativeDashboard } from './cooperative-dashboard/cooperative-dashboard';
import { OwnerDashboard } from './owner-dashboard/owner-dashboard';
import { Overview } from './overview';

@Component({ selector: 'app-owner-dashboard', template: '<p>Owner view</p>' })
class OwnerDashboardStub {}

@Component({ selector: 'app-cooperative-dashboard', template: '<p>Cooperative view</p>' })
class CooperativeDashboardStub {}

describe('Overview', () => {
  const sessionState = signal<SessionState>('checking');
  const sessionEpoch = signal(1);
  const role = signal<string | null>(null);

  beforeEach(() => {
    sessionState.set('checking');
    sessionEpoch.set(1);
    role.set(null);

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: AuthService, useValue: { sessionState, sessionEpoch, role } },
      ],
    });

    TestBed.overrideComponent(Overview, {
      remove: { imports: [OwnerDashboard, CooperativeDashboard] },
      add: { imports: [OwnerDashboardStub, CooperativeDashboardStub] },
    });

    const translations = TestBed.inject(TranslateService);
    translations.setTranslation('vi', {
      HQSCare: 'HQSCare',
      'Welcome to {{brand}}': 'Chào mừng bạn đến với {{brand}}',
    });
    translations.use('vi');
  });

  it('waits for a settled session and renders only the matching dashboard', async () => {
    const fixture = TestBed.createComponent(Overview);
    const root: HTMLElement = fixture.nativeElement;
    role.set('OrchardOwner');
    await fixture.whenStable();
    expect(root.querySelector('app-owner-dashboard, app-cooperative-dashboard')).toBeNull();

    sessionState.set('authenticated');
    await fixture.whenStable();
    expect(root.querySelector('app-owner-dashboard')).toBeTruthy();
    expect(root.querySelector('app-cooperative-dashboard')).toBeNull();

    role.set('CooperativeRepresentative');
    await fixture.whenStable();
    expect(root.querySelector('app-owner-dashboard')).toBeNull();
    expect(root.querySelector('app-cooperative-dashboard')).toBeTruthy();

    sessionState.set('anonymous');
    await fixture.whenStable();
    expect(root.querySelector('app-owner-dashboard, app-cooperative-dashboard, h1')).toBeNull();
  });

  it('discards a dashboard on a new session epoch even when the role is unchanged', async () => {
    sessionState.set('authenticated');
    role.set('OrchardOwner');
    const fixture = TestBed.createComponent(Overview);
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    const firstDashboard = root.querySelector('app-owner-dashboard');
    expect(firstDashboard).toBeTruthy();

    sessionEpoch.set(2);
    await fixture.whenStable();
    const nextDashboard = root.querySelector('app-owner-dashboard');
    expect(nextDashboard).toBeTruthy();
    expect(nextDashboard).not.toBe(firstDashboard);
    expect(firstDashboard?.isConnected).toBe(false);
  });

  it('uses the translated brand welcome for another authenticated role', async () => {
    sessionState.set('authenticated');
    role.set('Admin');
    const fixture = TestBed.createComponent(Overview);
    const root: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Chào mừng bạn đến với HQSCare');
    expect(root.querySelector('a[href="/demo"]')).toBeNull();
    expect(root.querySelector('app-owner-dashboard, app-cooperative-dashboard')).toBeNull();
  });
});
