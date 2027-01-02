import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Api } from '@api/api';
import { OwnedOrchardResponse } from '@api/models/owned-orchard-response';
import { PaginatedListOfOwnedOrchardResponse } from '@api/models/paginated-list-of-owned-orchard-response';
import { OrchardMapResponse } from '@api/models/orchard-map-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { OrchardReferenceBoundariesService } from './orchard-reference-boundaries.service';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const D = '44444444-4444-4444-4444-444444444444';
const E = '55555555-5555-5555-5555-555555555555';

/**
 * Builds a typed owned-list fixture.
 * @param id - Orchard identity.
 * @param hasBoundary - Whether a successful boundary exists.
 * @returns {OwnedOrchardResponse} Minimal owned metadata.
 */
function owned(id: string, hasBoundary = true): OwnedOrchardResponse {
  return { id, hasBoundary, orchardName: id, address: 'Fixture', status: 'Active' };
}

/**
 * Builds a typed paged list.
 * @param items - Page entries.
 * @param pageNumber - Current page.
 * @param hasNextPage - Whether another page exists.
 * @returns {PaginatedListOfOwnedOrchardResponse} Generated response shape.
 */
function page(
  items: OwnedOrchardResponse[],
  pageNumber = 1,
  hasNextPage = false,
): PaginatedListOfOwnedOrchardResponse {
  return {
    items,
    metadata: {
      pageNumber,
      pageSize: 100,
      totalCount: items.length,
      totalPages: hasNextPage ? 2 : pageNumber,
      hasNextPage,
      hasPreviousPage: pageNumber > 1,
    },
  };
}

/**
 * Builds a boundary-only map fixture with a closed polygon.
 * @param orchardId - Response identity.
 * @returns {OrchardMapResponse} Map response without hierarchy.
 */
function boundary(orchardId: string): OrchardMapResponse {
  return {
    orchardId,
    orchardName: 'Reference ' + orchardId,
    status: 'Active',
    hasBoundary: true,
    boundary: {
      type: 'Polygon',
      coordinates: [
        [
          [106, 21],
          [106.01, 21],
          [106.01, 21.01],
          [106, 21],
        ],
      ],
    },
    zones: [],
    rows: [],
    positions: [],
    truncatedLayers: [],
  };
}

describe('Orchard reference boundary-only reads', () => {
  const orchardId = signal<string | null>(A);
  const sessionEpoch = signal(1);
  const sessionState = signal('authenticated');
  const currentRole = signal('OrchardOwner');
  let service: OrchardReferenceBoundariesService;
  let http: HttpTestingController;
  let api: Api;

  beforeEach(() => {
    orchardId.set(A);
    sessionEpoch.set(1);
    sessionState.set('authenticated');
    currentRole.set('OrchardOwner');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        OrchardReferenceBoundariesService,
        { provide: SelectedOrchardContextService, useValue: { orchardId } },
        { provide: AuthService, useValue: { sessionEpoch, sessionState, currentRole } },
      ],
    });
    service = TestBed.inject(OrchardReferenceBoundariesService);
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(Api);
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  /**
   * Allows firstValueFrom and worker/finally continuations to settle without clocks or sleeps.
   * @returns {Promise<void>} Resolves after the known promise continuation chain.
   */
  async function settle(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.tick();
  }

  it('paginates owned entries, excludes selected/unconfigured, deduplicates and requests Boundary only', async () => {
    TestBed.tick();
    expect(service.loading()).toBe(true);
    const first = http.expectOne((r) => r.url === api.rootUrl + '/api/member-orchards/mine');
    expect(first.request.params.get('PageSize')).toBe('100');
    expect(first.request.params.get('PageNumber')).toBe('1');
    first.flush(page([owned(A), owned(B), owned(C, false)], 1, true));
    await settle();
    const second = http.expectOne((r) => r.url.endsWith('/mine'));
    expect(second.request.params.get('PageNumber')).toBe('2');
    second.flush(page([owned(B), owned(D)], 2));
    await settle();
    const requests = http.match((r) => r.url === api.rootUrl + '/api/orchardmap');
    expect(requests.map((r) => r.request.params.get('OrchardId')).sort()).toEqual([B, D]);
    for (const request of requests) {
      expect(request.request.method).toBe('GET');
      expect(request.request.params.getAll('Layers')).toEqual(['Boundary']);
      request.flush(boundary(request.request.params.get('OrchardId') ?? ''));
    }
    await settle();
    expect(
      service
        .boundaries()
        .map((b) => b.orchardId)
        .sort(),
    ).toEqual([B, D]);
    expect(service.loading()).toBe(false);
    expect(service.failed()).toBe(false);
    http.expectNone(() => true);
  });

  it('limits in-flight outline reads to three', async () => {
    TestBed.tick();
    http
      .expectOne((r) => r.url.endsWith('/mine'))
      .flush(page([owned(B), owned(C), owned(D), owned(E)]));
    await settle();
    const active = http.match((r) => r.url.endsWith('/orchardmap'));
    expect(active).toHaveLength(3);
    active[0].flush(boundary(B));
    await settle();
    const fourth = http.expectOne((r) => r.params.get('OrchardId') === E);
    active[1].flush(boundary(C));
    active[2].flush(boundary(D));
    fourth.flush(boundary(E));
    await settle();
    expect(service.boundaries()).toHaveLength(4);
  });

  it('keeps successful outlines and reports a partial read failure', async () => {
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B), owned(C)]));
    await settle();
    http.expectOne((r) => r.params.get('OrchardId') === B).flush(boundary(B));
    http
      .expectOne((r) => r.params.get('OrchardId') === C)
      .flush({}, { status: 500, statusText: 'Failure' });
    await settle();
    expect(service.boundaries().map((b) => b.orchardId)).toEqual([B]);
    expect(service.failed()).toBe(true);
    expect(service.loading()).toBe(false);
  });

  it.each(['list failure', 'bad pagination', 'empty next page'])(
    'reports %s without pretending an empty success',
    async (mode) => {
      TestBed.tick();
      const request = http.expectOne((r) => r.url.endsWith('/mine'));
      if (mode === 'list failure') request.flush({}, { status: 500, statusText: 'Failure' });
      else request.flush(mode === 'bad pagination' ? page([owned(B)], 2) : page([], 1, true));
      await settle();
      expect(service.failed()).toBe(true);
      expect(service.loading()).toBe(false);
      expect(service.boundaries()).toEqual([]);
      http.expectNone(() => true);
    },
  );

  it.each(['wrong identity', 'invalid polygon', 'extreme coordinates'])(
    'rejects %s in reference responses',
    async (mode) => {
      TestBed.tick();
      http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B)]));
      await settle();
      const response = boundary(mode === 'wrong identity' ? C : B);
      if (mode === 'invalid polygon') response.boundary = { type: 'Polygon', coordinates: [] };
      if (mode === 'extreme coordinates')
        response.boundary = {
          type: 'Polygon',
          coordinates: [
            [
              [106, 89],
              [107, 89],
              [107, 90],
              [106, 89],
            ],
          ],
        };
      http.expectOne((r) => r.params.get('OrchardId') === B).flush(response);
      await settle();
      expect(service.boundaries()).toEqual([]);
      expect(service.failed()).toBe(true);
    },
  );

  it('accepts an orchard whose boundary was removed after listing without treating it as a failure', async () => {
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B)]));
    await settle();
    http
      .expectOne((r) => r.params.get('OrchardId') === B)
      .flush({ ...boundary(B), hasBoundary: false, boundary: null });
    await settle();
    expect(service.boundaries()).toEqual([]);
    expect(service.failed()).toBe(false);
    expect(service.loading()).toBe(false);
  });

  it('masks cached outlines immediately on selection change and ignores the previous load', async () => {
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B)]));
    await settle();
    const late = http.expectOne((r) => r.params.get('OrchardId') === B);
    orchardId.set(C);
    expect(service.boundaries()).toEqual([]);
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(A), owned(C)]));
    await settle();
    http.expectOne((r) => r.params.get('OrchardId') === A).flush(boundary(A));
    await settle();
    late.flush(boundary(B));
    await settle();
    expect(service.boundaries().map((b) => b.orchardId)).toEqual([A]);
  });

  it('masks successful outlines synchronously at logout and does not dispatch for anonymous or another role', async () => {
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B)]));
    await settle();
    http.expectOne((r) => r.params.get('OrchardId') === B).flush(boundary(B));
    await settle();
    expect(service.boundaries()).toHaveLength(1);
    sessionState.set('anonymous');
    expect(service.boundaries()).toEqual([]);
    TestBed.tick();
    sessionState.set('authenticated');
    currentRole.set('CooperativeManager');
    TestBed.tick();
    http.expectNone(() => true);
  });

  it('does not dispatch queued references after logout or publish their late results', async () => {
    TestBed.tick();
    http
      .expectOne((r) => r.url.endsWith('/mine'))
      .flush(page([owned(B), owned(C), owned(D), owned(E)]));
    await settle();
    const active = http.match((r) => r.url.endsWith('/orchardmap'));
    sessionEpoch.set(2);
    sessionState.set('anonymous');
    TestBed.tick();
    for (const request of active)
      request.flush(boundary(request.request.params.get('OrchardId') ?? ''));
    await settle();
    expect(service.boundaries()).toEqual([]);
    http.expectNone(() => true);
  });

  it('ignores a late owned page after context loss and skips invalid or missing selected IDs', async () => {
    TestBed.tick();
    const late = http.expectOne((r) => r.url.endsWith('/mine'));
    orchardId.set(null);
    TestBed.tick();
    late.flush(page([owned(B)], 1, true));
    await settle();
    orchardId.set('invalid');
    TestBed.tick();
    http.expectNone(() => true);
    expect(service.boundaries()).toEqual([]);
  });

  it('ignores a boundary continuation after the workspace is destroyed', async () => {
    TestBed.tick();
    http.expectOne((r) => r.url.endsWith('/mine')).flush(page([owned(B)]));
    await settle();
    const late = http.expectOne((r) => r.params.get('OrchardId') === B);
    TestBed.resetTestingModule();
    late.flush(boundary(B));
    await Promise.resolve();
    await Promise.resolve();
    expect(service.boundaries()).toEqual([]);
  });
});
