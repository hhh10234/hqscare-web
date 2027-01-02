import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import { orchardWriteInterceptor } from './orchard-write.interceptor';
import { ORCHARD_WRITE_STATE } from './orchard-write-state';

const endpoint = `${environment.apiBaseUrl}/api/member-orchards/example`;

describe('Orchard write holds', () => {
  const epoch = signal(1);
  const role = signal('OrchardOwner');
  const session = signal('authenticated');
  let client: HttpClient;
  let http: HttpTestingController;

  beforeEach(() => {
    epoch.set(1);
    role.set('OrchardOwner');
    session.set('authenticated');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([orchardWriteInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { sessionEpoch: epoch, currentRole: role, sessionState: session },
        },
      ],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('keeps concurrent writes held until both complete without changing the payload', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    client.post(endpoint, { orchardId: 'A' }).subscribe();
    client.patch(endpoint, { name: 'Updated' }).subscribe();
    expect(state.pending().get(1)).toBe(2);
    const requests = http.match(endpoint);
    expect(requests[0].request.body).toEqual({ orchardId: 'A' });
    requests[0].flush({});
    expect(state.pending().get(1)).toBe(1);
    requests[1].flush({});
    expect(state.pending().size).toBe(0);
  });

  it('releases error and cancelled requests', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    client.delete(endpoint).subscribe({ error: () => undefined });
    http.expectOne(endpoint).flush({}, { status: 409, statusText: 'Conflict' });
    expect(state.pending().size).toBe(0);
    const subscription = client.put(endpoint, {}).subscribe();
    const request = http.expectOne(endpoint);
    expect(state.pending().get(1)).toBe(1);
    subscription.unsubscribe();
    expect(request.cancelled).toBe(true);
    expect(state.pending().size).toBe(0);
  });

  it('does not let completion from an old session release a new session write', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    client.post(endpoint, {}).subscribe();
    const old = http.expectOne(endpoint);
    epoch.set(2);
    client.post(endpoint, {}).subscribe();
    const current = http.expectOne(endpoint);
    old.flush({});
    expect(state.pending().has(1)).toBe(false);
    expect(state.pending().get(2)).toBe(1);
    current.flush({});
    expect(state.pending().size).toBe(0);
  });

  it('rejects writes before dispatch while switching', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    state.switching.set(true);
    let failure: unknown;
    client.post(endpoint, {}).subscribe({
      error: (error: unknown) => {
        failure = error;
      },
    });
    expect(failure).toEqual(new Error('An orchard switch is in progress.'));
    http.expectNone(endpoint);
    expect(state.pending().size).toBe(0);
  });

  it('leaves reads, auth, worker portal and foreign-origin traffic alone while switching', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    state.switching.set(true);
    const paths = [
      `${environment.apiBaseUrl}/api/auth/refresh`,
      `${environment.apiBaseUrl}/api/worker-portal/bootstrap`,
      'https://example.invalid/api/member-orchards/example',
    ];
    client.get(endpoint).subscribe();
    http.expectOne(endpoint).flush({});
    for (const path of paths) {
      client.post(path, {}).subscribe();
      http.expectOne(path).flush({});
    }
    expect(state.pending().size).toBe(0);
  });

  it('does not lock another role or an anonymous session', () => {
    const state = TestBed.inject(ORCHARD_WRITE_STATE);
    state.switching.set(true);
    role.set('CooperativeAdmin');
    client.post(endpoint, {}).subscribe();
    http.expectOne(endpoint).flush({});
    role.set('OrchardOwner');
    session.set('anonymous');
    client.post(endpoint, {}).subscribe();
    http.expectOne(endpoint).flush({});
    expect(state.pending().size).toBe(0);
  });
});
