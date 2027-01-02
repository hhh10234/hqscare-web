import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from './orchard-context.service';
import { SelectedOrchardContextService } from './selected-orchard-context.service';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

describe('Legacy and selected owner workspaces', () => {
  it('keeps implicit legacy A while map/reporting selects B and refuses legacy switching', async () => {
    const sessionEpoch = signal(1);
    const sessionState = signal('authenticated');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch,
            sessionState,
            currentRole: signal('OrchardOwner'),
          },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(Api);
    const legacy = TestBed.inject(OrchardContextService);
    const selected = TestBed.inject(SelectedOrchardContextService);
    const oldInit = legacy.ensureInitialized();
    const implicit = http.expectOne((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(implicit.request.params.has('OrchardId')).toBe(false);
    implicit.flush({ orchardId: A, orchardName: 'First boundary', hasBoundary: true });
    await oldInit;
    const next = selected.selectOrchard(B);
    const explicit = http.expectOne((r) => r.params.get('OrchardId') === B);
    explicit.flush({ orchardId: B, orchardName: 'Selected boundary', hasBoundary: true });
    expect(await next).toBe(true);
    expect(selected.orchardId()).toBe(B);
    expect(legacy.orchardId()).toBe(A);
    expect(await legacy.selectOrchard(B)).toBe(false);
    expect((await legacy.ensureInitialized())?.orchardId).toBe(A);
    for (const load of [
      () => legacy.refreshMapSummary(),
      () => legacy.refreshMapBaseSummary(),
      () => legacy.refreshMapPositionsSummary(),
    ]) {
      const pending = load();
      await Promise.resolve();
      const summary = http.expectOne((r) => r.params.get('OrchardId') === A);
      summary.flush({ orchardId: A, orchardName: 'First boundary', hasBoundary: true });
      expect((await pending)?.orchardId).toBe(A);
      expect(legacy.orchardId()).toBe(A);
      expect(selected.orchardId()).toBe(B);
    }
    sessionState.set('anonymous');
    sessionEpoch.set(2);
    expect(legacy.orchardId()).toBeNull();
    expect(selected.orchardId()).toBeNull();
    TestBed.tick();
    sessionState.set('authenticated');
    TestBed.tick();
    const reinitialized = legacy.ensureInitialized();
    const nextImplicit = http.expectOne((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(nextImplicit.request.params.has('OrchardId')).toBe(false);
    nextImplicit.flush({ orchardId: A, orchardName: 'First boundary', hasBoundary: true });
    expect((await reinitialized)?.orchardId).toBe(A);
    expect(selected.orchardId()).toBeNull();
    http.verify();
  });
});
