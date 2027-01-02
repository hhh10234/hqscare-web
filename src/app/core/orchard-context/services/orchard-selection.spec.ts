import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { SessionState } from '@core/auth/models/auth.model';
import { SelectedOrchardContextService as OrchardContextService } from './selected-orchard-context.service';

const firstId = '11111111-1111-1111-1111-111111111111';
const secondId = '22222222-2222-2222-2222-222222222222';

/**
 * Creates the canonical map response used by explicit selection requests.
 * @param orchardId - Orchard returned by the backend.
 * @returns {object} A boundary-only response fixture.
 */
function mapResponse(orchardId: string): object {
  return {
    orchardId,
    orchardName: orchardId === firstId ? 'Bac Giang' : 'Bac Ninh',
    hasBoundary: false,
    status: 'Active',
    boundary: null,
    zones: [],
    rows: [],
    positions: [],
    truncatedLayers: [],
  };
}

describe('Owned orchard selection', () => {
  const epoch = signal(1);
  const sessionState = signal<SessionState>('authenticated');
  let service: OrchardContextService;
  let http: HttpTestingController;

  beforeEach(() => {
    epoch.set(1);
    sessionState.set('authenticated');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: epoch,
            sessionState,
            currentRole: signal('OrchardOwner'),
          },
        },
      ],
    });
    service = TestBed.inject(OrchardContextService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Completes the paginated default selection and explicit map bootstrap.
   * @returns {Promise<void>} Resolves once the first orchard is ready.
   */
  async function initialize(): Promise<void> {
    const pending = service.ensureInitialized();
    const list = http.expectOne((request) => request.url === '/api/member-orchards/mine');
    expect(list.request.params.get('PageSize')).toBe('20');
    list.flush({
      items: [
        {
          id: firstId,
          orchardName: 'Bac Giang',
          address: 'BG',
          status: 'Active',
          hasBoundary: false,
        },
      ],
      metadata: { totalCount: 2, pageNumber: 1, pageSize: 20 },
    });
    await Promise.resolve();
    await Promise.resolve();
    const map = http.expectOne((request) => request.url === '/api/orchardmap');
    expect(map.request.params.get('OrchardId')).toBe(firstId);
    map.flush(mapResponse(firstId));
    await pending;
    expect(service.orchardId()).toBe(firstId);
  }

  it('uses the first server-sorted item and explicitly scopes every map request', async () => {
    await initialize();
    const pending = service.refreshMapBaseSummary();
    await Promise.resolve();
    const map = http.expectOne((request) => request.url === '/api/orchardmap');
    expect(map.request.params.get('OrchardId')).toBe(firstId);
    map.flush(mapResponse(firstId));
    await pending;
    expect(service.mapSummary()?.orchardId).toBe(firstId);
  });

  it('distinguishes an empty owned page from an error without an implicit map request', async () => {
    const pending = service.ensureInitialized();
    http
      .expectOne((request) => request.url === '/api/member-orchards/mine')
      .flush({
        items: [],
        metadata: { totalCount: 0 },
      });
    expect(await pending).toBeNull();
    expect(service.state()).toBe('NO_ORCHARD');
    http.expectNone((request) => request.url === '/api/orchardmap');
  });

  it('keeps orchard A and its cache when the workspace rejects discarding its draft', async () => {
    await initialize();
    const unregister = service.registerSwitchGuard(() => false);
    expect(await service.selectOrchard(secondId)).toBe(false);
    expect(service.orchardId()).toBe(firstId);
    expect(service.selectionRevision()).toBe(0);
    expect(service.switching()).toBe(false);
    http.expectNone((request) => request.url === '/api/orchardmap');
    unregister();
  });

  it('blocks switching during a write and releases the hold idempotently', async () => {
    await initialize();
    const release = service.beginWrite();
    const blocked = service.selectOrchard(secondId);
    expect(service.orchardId()).toBe(firstId);
    expect(service.switching()).toBe(false);
    http.expectNone((request) => request.url === '/api/orchardmap');
    expect(await blocked).toBe(false);
    expect(service.orchardId()).toBe(firstId);
    release();
    release();
    expect(service.hasPendingWrites()).toBe(false);
    const pending = service.selectOrchard(secondId);
    const map = http.expectOne((request) => request.url === '/api/orchardmap');
    expect(map.request.params.get('OrchardId')).toBe(secondId);
    map.flush(mapResponse(secondId));
    expect(await pending).toBe(true);
    expect(service.orchardId()).toBe(secondId);
    expect(service.selectionRevision()).toBe(1);
  });

  it('invalidates A summary before B and ignores A response and finally', async () => {
    await initialize();
    const summaryA = service.refreshMapSummary();
    await Promise.resolve();
    const old = http.expectOne((request) => request.url === '/api/orchardmap');
    const switchB = service.selectOrchard(secondId);
    expect(service.data()).toBeNull();
    expect(service.mapSummary()).toBeNull();
    const mapB = http.expectOne((request) => request.url === '/api/orchardmap');
    mapB.flush(mapResponse(secondId));
    expect(await switchB).toBe(true);
    const summaryB = service.refreshMapSummary();
    await Promise.resolve();
    const current = http.expectOne((request) => request.url === '/api/orchardmap');
    old.flush(mapResponse(firstId));
    expect(await summaryA).toBeNull();
    expect(service.isMapSummaryLoading()).toBe(true);
    expect(service.orchardId()).toBe(secondId);
    current.flush(mapResponse(secondId));
    await summaryB;
    expect(service.mapSummary()?.orchardId).toBe(secondId);
  });

  it('discards a stale owned-list response after the session epoch changes', async () => {
    const pending = service.ensureInitialized();
    const list = http.expectOne((request) => request.url === '/api/member-orchards/mine');
    epoch.set(2);
    expect(service.data()).toBeNull();
    list.flush({ items: [{ id: firstId }], metadata: { totalCount: 1 } });
    expect(await pending).toBeNull();
    http.expectNone((request) => request.url === '/api/orchardmap');
  });

  it('keeps B summary clean when a stale A request fails', async () => {
    await initialize();
    const summaryA = service.refreshMapSummary();
    await Promise.resolve();
    const old = http.expectOne((request) => request.url === '/api/orchardmap');
    const switchB = service.selectOrchard(secondId);
    http.expectOne((request) => request.url === '/api/orchardmap').flush(mapResponse(secondId));
    await switchB;
    old.flush(
      { errorCode: 'MemberOrchard.NotFoundForOwner' },
      { status: 404, statusText: 'Not Found' },
    );
    expect(await summaryA).toBeNull();
    expect(service.orchardId()).toBe(secondId);
    expect(service.state()).toBe('READY');
    expect(service.mapSummaryError()).toBeNull();
  });

  it('does not erase A when ownership list loading fails', async () => {
    const pending = service.ensureInitialized();
    http
      .expectOne((request) => request.url === '/api/member-orchards/mine')
      .flush({ errorCode: 'Unexpected' }, { status: 500, statusText: 'Server Error' });
    expect(await pending).toBeNull();
    expect(service.state()).toBe('ERROR');
    expect(service.isNoOrchard()).toBe(false);
    http.expectNone((request) => request.url === '/api/orchardmap');
  });

  it('preserves a single orchard default and rejects concurrent switches while confirming', async () => {
    const pending = service.ensureInitialized();
    http
      .expectOne((request) => request.url === '/api/member-orchards/mine')
      .flush({
        items: [{ id: firstId }],
        metadata: { totalCount: 1 },
      });
    await Promise.resolve();
    await Promise.resolve();
    http.expectOne((request) => request.url === '/api/orchardmap').flush(mapResponse(firstId));
    await pending;
    let confirm: (accepted: boolean) => void = () => undefined;
    const decision = new Promise<boolean>((resolve) => {
      confirm = resolve;
    });
    service.registerSwitchGuard(() => decision);
    const switchB = service.selectOrchard(secondId);
    expect(service.orchardId()).toBe(firstId);
    expect(await service.selectOrchard(secondId)).toBe(false);
    expect(() => service.beginWrite()).toThrow('An orchard switch is in progress.');
    confirm(false);
    expect(await switchB).toBe(false);
    expect(service.orchardId()).toBe(firstId);
  });

  it('keeps a missing selected target distinct from no owned orchards and permits selecting B', async () => {
    await initialize();
    const refresh = service.refreshMapSummary();
    await Promise.resolve();
    http
      .expectOne((request) => request.url === '/api/orchardmap')
      .flush(
        { errorCode: 'MemberOrchard.NotFoundForOwner' },
        { status: 404, statusText: 'Not Found' },
      );
    await refresh;
    expect(service.state()).toBe('READY');
    expect(service.orchardId()).toBe(firstId);
    expect(service.mapSummaryError()).toBeTruthy();
    const retry = service.retry();
    const missing = http.expectOne((request) => request.url === '/api/orchardmap');
    expect(missing.request.params.get('OrchardId')).toBe(firstId);
    missing.flush(
      { errorCode: 'MemberOrchard.NotFoundForOwner', traceId: 'missing-selected-orchard' },
      { status: 404, statusText: 'Not Found' },
    );
    await retry;
    expect(service.state()).toBe('ERROR');
    expect(service.isNoOrchard()).toBe(false);
    expect(service.errorCode()).toBe('MemberOrchard.NotFoundForOwner');
    expect(service.traceId()).toBe('missing-selected-orchard');
    const selected = service.selectOrchard(secondId);
    http.expectOne((request) => request.url === '/api/orchardmap').flush(mapResponse(secondId));
    expect(await selected).toBe(true);
    expect(service.orchardId()).toBe(secondId);
  });

  it('fails closed when the map response belongs to a different orchard', async () => {
    const pending = service.selectOrchard(secondId);
    http.expectOne((request) => request.url === '/api/orchardmap').flush(mapResponse(firstId));
    expect(await pending).toBe(false);
    expect(service.orchardId()).toBeNull();
    expect(service.state()).toBe('ERROR');
  });
});
