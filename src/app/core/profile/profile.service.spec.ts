import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { provideApiConfiguration } from '@api/api-configuration';
import { UserProfileDto } from '@api/models/user-profile-dto';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  let service: ProfileService;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;

  const sessionStateSignal = signal<SessionState>('anonymous');
  const sessionEpochSignal = signal<number>(1);
  const currentRoleSignal = signal<string | null>(null);

  const mockAuthService = {
    sessionState: sessionStateSignal.asReadonly(),
    sessionEpoch: sessionEpochSignal.asReadonly(),
    currentRole: currentRoleSignal.asReadonly(),
    get currentEpoch() {
      return sessionEpochSignal();
    },
  };

  const mockProfile: UserProfileDto = {
    id: 'user-123',
    username: 'testcoop',
    fullName: 'Test Cooperative',
    email: 'coop@example.com',
    role: 'CooperativeRepresentative',
    phoneNumber: '0123456789',
  };

  beforeEach(() => {
    sessionStateSignal.set('anonymous');
    sessionEpochSignal.set(1);
    currentRoleSignal.set(null);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([bearerInterceptor])),
        provideHttpClientTesting(),
        provideApiConfiguration('https://localhost:54021'),
        { provide: AuthService, useValue: mockAuthService },
        TokenStorageService,
        ProfileService,
      ],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.setAccessToken('initial-token');
    service = TestBed.inject(ProfileService);
    TestBed.flushEffects();
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should initialize with empty projections when unauthenticated', () => {
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    expect(service.role()).toBeNull();
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);

    httpTesting.expectNone('https://localhost:54021/api/account/me');
  });

  it('should dispatch GET /api/account/me when authenticated and update signals on success', () => {
    currentRoleSignal.set('OrchardOwner');
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    expect(service.isLoading()).toBe(true);
    expect(service.username()).toBe('');
    expect(service.role()).toBe('OrchardOwner'); // falls back to currentRole while profile loading
    expect(service.profile()).toBeNull();
    expect(service.hasError()).toBe(false);

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe('Bearer initial-token');

    req.flush(mockProfile);

    expect(service.isLoading()).toBe(false);
    expect(service.username()).toBe('testcoop');
    expect(service.role()).toBe('CooperativeRepresentative'); // profile role takes precedence
    expect(service.profile()).toEqual(mockProfile);
    expect(service.hasError()).toBe(false);
  });

  it('should fallback to currentRole when profile role is blank or whitespace-only', () => {
    currentRoleSignal.set('OrchardOwner');
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush({
      ...mockProfile,
      role: '   ',
    });

    expect(service.username()).toBe('testcoop');
    // Blank/spaces profile role must not mask currentRole!
    expect(service.role()).toBe('OrchardOwner');
  });

  it('should synchronously mask projections immediately upon epoch change before flushEffects runs', () => {
    currentRoleSignal.set('OrchardOwner');
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush(mockProfile);

    // Profile is loaded for epoch 1
    expect(service.profile()).toEqual(mockProfile);
    expect(service.username()).toBe('testcoop');
    expect(service.role()).toBe('CooperativeRepresentative');

    // Simulate session transition from User A (epoch 1) to User B (epoch 2)
    // Synchronous state change: epoch increments to 2, new session role is OrchardOwner
    currentRoleSignal.set('OrchardOwner');
    sessionEpochSignal.set(2);

    // CRITICAL: Read projections IMMEDIATELY without calling TestBed.flushEffects()
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    expect(service.role()).toBe('OrchardOwner'); // Must use new session role, NOT epoch 1 profile role!
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);

    // Now flush effects to allow network effect to run for epoch 2
    TestBed.flushEffects();
    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(service.isLoading()).toBe(true);

    req2.flush({
      ...mockProfile,
      id: 'user-456',
      username: 'orchardboss',
      role: 'OrchardOwner',
    });

    expect(service.profile()?.username).toBe('orchardboss');
    expect(service.username()).toBe('orchardboss');
    expect(service.role()).toBe('OrchardOwner');
    expect(service.isLoading()).toBe(false);
  });

  it('should synchronously mask loading and error states when epoch changes', () => {
    // 1. Loading masking
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req1 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(service.isLoading()).toBe(true);

    // Increment epoch while loading
    sessionEpochSignal.set(2);
    expect(service.isLoading()).toBe(false); // Synchronously masked!

    TestBed.flushEffects();
    expect(req1.cancelled).toBe(true); // Prior in-flight request was cancelled

    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');

    // 2. Error masking
    req2.flush('Server Error', { status: 500, statusText: 'Internal Server Error' });
    expect(service.hasError()).toBe(true);
    expect(service.isLoading()).toBe(false);

    // Increment epoch while in error state
    sessionEpochSignal.set(3);
    expect(service.hasError()).toBe(false); // Synchronously masked!

    TestBed.flushEffects();
    const req3 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req3.flush(mockProfile);
    expect(service.hasError()).toBe(false);
    expect(service.username()).toBe('testcoop');
  });

  it('should cancel in-flight HTTP request when user logs out', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req.cancelled).toBe(false);

    // User logs out
    sessionStateSignal.set('anonymous');
    TestBed.flushEffects();

    expect(req.cancelled).toBe(true);
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    expect(service.isLoading()).toBe(false);
  });

  it('should not re-trigger profile fetch or retry on same-epoch access token refresh (isolated from HTTP signal tracking)', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush(mockProfile);
    expect(service.username()).toBe('testcoop');

    // Simulate same-epoch background token refresh (bearerInterceptor reads tokenStorage.accessToken)
    tokenStorage.setAccessToken('refreshed-token-epoch-1');
    TestBed.flushEffects();

    // MUST NOT send a duplicate request
    httpTesting.expectNone('https://localhost:54021/api/account/me');
    expect(service.username()).toBe('testcoop');
  });

  it('should not cancel or duplicate pending profile GET when access token refreshes while request is in-flight', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req.cancelled).toBe(false);
    expect(service.isLoading()).toBe(true);

    // Token refreshes while request is pending in-flight
    tokenStorage.setAccessToken('refreshed-token-while-in-flight');
    TestBed.flushEffects();

    // MUST NOT cancel existing request or dispatch duplicate
    expect(req.cancelled).toBe(false);
    httpTesting.expectNone('https://localhost:54021/api/account/me');

    req.flush(mockProfile);

    expect(service.isLoading()).toBe(false);
    expect(service.username()).toBe('testcoop');
    expect(service.profile()).toEqual(mockProfile);
  });

  it('should not retry profile fetch on same-epoch token refresh after HTTP 500 error', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush('Internal Server Error', { status: 500, statusText: 'Internal Server Error' });

    expect(service.hasError()).toBe(true);
    expect(service.isLoading()).toBe(false);

    // Simulate same-epoch token refresh
    tokenStorage.setAccessToken('new-token-after-error');
    TestBed.flushEffects();

    // MUST NOT retry on error within same epoch
    httpTesting.expectNone('https://localhost:54021/api/account/me');
    expect(service.hasError()).toBe(true);
  });

  it('should not retry profile fetch on token refresh after network error within same epoch', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    // Simulate network error (status 0, ProgressEvent)
    req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect(service.hasError()).toBe(true);
    expect(service.isLoading()).toBe(false);

    // Simulate background token refresh after network error
    tokenStorage.setAccessToken('new-token-after-network-error');
    TestBed.flushEffects();

    // MUST NOT retry on network error within same epoch
    httpTesting.expectNone('https://localhost:54021/api/account/me');
    expect(service.hasError()).toBe(true);
  });

  it('should deduplicate concurrent reads across desktop and mobile without duplicate requests', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    // Simulate multiple consumers reading signals concurrently
    const p1 = service.profile();
    const u1 = service.username();
    const r1 = service.role();
    const l1 = service.isLoading();

    const p2 = service.profile();
    const u2 = service.username();

    expect(p1).toBeNull();
    expect(p2).toBeNull();
    expect(u1).toBe('');
    expect(u2).toBe('');
    expect(r1).toBeNull();
    expect(l1).toBe(true);

    // Exactly one request was dispatched
    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush(mockProfile);

    expect(service.username()).toBe('testcoop');
    httpTesting.expectNone('https://localhost:54021/api/account/me');
  });

  it('should handle HTTP error gracefully without losing currentRole fallback', () => {
    currentRoleSignal.set('OrchardOwner');
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req.flush('Failed to fetch profile', { status: 500, statusText: 'Internal Server Error' });

    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(true);
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    // Role must still fallback to currentRole so UI doesn't crash or hide logout
    expect(service.role()).toBe('OrchardOwner');
  });

  it('should cancel prior in-flight request when session epoch transitions and load new profile', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req1 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req1.cancelled).toBe(false);

    // Force transition to epoch 2
    sessionEpochSignal.set(2);
    TestBed.flushEffects();

    // Prior request is cancelled via activeSub.unsubscribe()
    expect(req1.cancelled).toBe(true);

    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req2.cancelled).toBe(false);

    const newProfile: UserProfileDto = {
      ...mockProfile,
      id: 'user-789',
      username: 'epoch2user',
    };
    req2.flush(newProfile);

    expect(service.profile()?.username).toBe('epoch2user');
    expect(service.username()).toBe('epoch2user');
  });

  it('should isolate pending request of epoch 1 from epoch 2 across real lifecycle without polluting new session', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req1 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req1.cancelled).toBe(false);

    // Transition to epoch 2
    sessionEpochSignal.set(2);
    // Before flushEffects: projections are synchronously masked
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');

    // Now flushEffects triggers cancellation of req1 and dispatches req2
    TestBed.flushEffects();
    expect(req1.cancelled).toBe(true);

    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    req2.flush({
      ...mockProfile,
      id: 'user-epoch-2',
      username: 'correct-epoch-2-user',
    });

    expect(service.profile()?.username).toBe('correct-epoch-2-user');
    expect(service.username()).toBe('correct-epoch-2-user');
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);
  });

  it('should discard stale success response arriving before effect cleanup when epoch transitions', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req1 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req1.cancelled).toBe(false);

    // Transition to epoch 2
    sessionEpochSignal.set(2);

    // Synchronously masked before effect cleanup
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);

    // Stale success arrives BEFORE TestBed.flushEffects() runs
    req1.flush(mockProfile);

    // Guard (sessionEpoch === targetEpoch) prevented writing stale data to internal state
    expect(service['_rawProfile']()).toBeNull();
    expect(service['_loadingEpoch']()).toBe(1); // Not cleared by stale response; remains targetEpoch until effect cleanup

    // Public projections remain null/false (synchronously masked)
    expect(service.profile()).toBeNull();
    expect(service.username()).toBe('');
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);

    // Now flushEffects executes effect for epoch 2
    TestBed.flushEffects();
    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(service.isLoading()).toBe(true);

    const epoch2Profile: UserProfileDto = {
      ...mockProfile,
      id: 'user-epoch-2',
      username: 'epoch2user',
    };
    req2.flush(epoch2Profile);

    expect(service.profile()).toEqual(epoch2Profile);
    expect(service.username()).toBe('epoch2user');
    expect(service.isLoading()).toBe(false);
    expect(service.hasError()).toBe(false);
  });

  it('should discard stale error response arriving before effect cleanup when epoch transitions', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req1 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req1.cancelled).toBe(false);

    // Transition to epoch 2
    sessionEpochSignal.set(2);

    // Synchronously masked
    expect(service.hasError()).toBe(false);

    // Stale error arrives BEFORE TestBed.flushEffects() runs
    req1.flush('Internal Server Error', { status: 500, statusText: 'Internal Server Error' });

    // Guard prevented setting _errorEpoch to stale epoch 1
    expect(service['_errorEpoch']()).toBeNull();
    expect(service.hasError()).toBe(false);

    // Now flushEffects executes effect for epoch 2
    TestBed.flushEffects();
    const req2 = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(service.isLoading()).toBe(true);

    const epoch2Profile: UserProfileDto = {
      ...mockProfile,
      id: 'user-epoch-2',
      username: 'epoch2user',
    };
    req2.flush(epoch2Profile);

    expect(service.profile()).toEqual(epoch2Profile);
    expect(service.username()).toBe('epoch2user');
    expect(service.hasError()).toBe(false);
    expect(service.isLoading()).toBe(false);
  });

  it('should cancel pending request on service destruction', () => {
    sessionEpochSignal.set(1);
    sessionStateSignal.set('authenticated');
    TestBed.flushEffects();

    const req = httpTesting.expectOne('https://localhost:54021/api/account/me');
    expect(req.cancelled).toBe(false);

    service.ngOnDestroy();
    expect(req.cancelled).toBe(true);
  });
});
