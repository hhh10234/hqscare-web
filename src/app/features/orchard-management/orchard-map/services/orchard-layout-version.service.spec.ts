import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { OrchardLayoutVersionDetailResponse as OrchardLayoutVersionDetailDto } from '@api/models/orchard-layout-version-detail-response';
import { OrchardLayoutVersionSummaryResponse as OrchardLayoutVersionSummaryDto } from '@api/models/orchard-layout-version-summary-response';
import { PaginatedListOfOrchardLayoutVersionSummaryResponse as PaginatedListOfOrchardLayoutVersionSummaryDto } from '@api/models/paginated-list-of-orchard-layout-version-summary-response';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OrchardLayoutVersionService } from './orchard-layout-version.service';

describe('OrchardLayoutVersionService', () => {
  let service: OrchardLayoutVersionService;
  let httpTesting: HttpTestingController;

  const orchardId = '11111111-1111-1111-1111-111111111111';
  const versionId = '22222222-2222-2222-2222-222222222222';
  const seasonId = '33333333-3333-3333-3333-333333333333';

  const summaryMock: OrchardLayoutVersionSummaryDto = {
    id: versionId,
    orchardId,
    versionNumber: 3,
    versionName: 'Vụ Đông Xuân 2026',
    sourceType: 'Manual',
    cropSeasonId: seasonId,
    cropSeasonName: 'Đông Xuân 2026',
    notes: 'Bố trí mới',
    zoneCount: 2,
    rowCount: 10,
    positionCount: 120,
    activePlantCount: 115,
    capturedAt: '2026-01-10T08:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        Api,
        OrchardLayoutVersionService,
      ],
    });
    service = TestBed.inject(OrchardLayoutVersionService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('lists layout versions with optional filters omitted when null', async () => {
    const page: PaginatedListOfOrchardLayoutVersionSummaryDto = {
      items: [summaryMock],
      metadata: {
        pageNumber: 1,
        pageSize: 10,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };

    const promise = service.getVersions(orchardId, {
      pageNumber: 1,
      pageSize: 10,
      sourceType: null,
      cropSeasonId: null,
    });

    const req = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url.endsWith(`/api/orchards/${orchardId}/versions`) &&
        r.params.get('pageNumber') === '1' &&
        r.params.get('pageSize') === '10' &&
        !r.params.has('sourceType') &&
        !r.params.has('cropSeasonId'),
    );
    req.flush(page);

    const result = await promise;
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.versionName).toBe('Vụ Đông Xuân 2026');
  });

  it('fetches full version detail and supports create, update, and delete', async () => {
    const detailMock: OrchardLayoutVersionDetailDto = {
      ...summaryMock,
      boundary: null,
      boundaryAreaSquareMeters: 5000,
      zones: [],
    };

    const detailPromise = service.getVersionById(orchardId, versionId);
    const getReq = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${versionId}`),
    );
    getReq.flush(detailMock);
    expect((await detailPromise).id).toBe(versionId);

    const createPromise = service.createVersion(orchardId, {
      versionName: 'Mùa 2',
      cropSeasonId: seasonId,
      notes: null,
    });
    const postReq = httpTesting.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith(`/api/orchards/${orchardId}/versions`),
    );
    expect(postReq.request.body).toEqual({
      versionName: 'Mùa 2',
      cropSeasonId: seasonId,
      notes: null,
    });
    postReq.flush(summaryMock);
    expect((await createPromise).versionNumber).toBe(3);

    const updatePromise = service.updateVersion(orchardId, versionId, {
      versionName: 'Mùa 2 cập nhật',
      notes: 'Đã chỉnh sửa',
    });
    const patchReq = httpTesting.expectOne(
      (r) =>
        r.method === 'PATCH' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${versionId}`),
    );
    patchReq.flush({ ...summaryMock, versionName: 'Mùa 2 cập nhật' });
    expect((await updatePromise).versionName).toBe('Mùa 2 cập nhật');

    const deletePromise = service.deleteVersion(orchardId, versionId);
    const delReq = httpTesting.expectOne(
      (r) =>
        r.method === 'DELETE' && r.url.endsWith(`/api/orchards/${orchardId}/versions/${versionId}`),
    );
    delReq.flush(null);
    await deletePromise;
  });

  it('loads crop seasons gracefully and returns empty array on lookup error', async () => {
    const seasonsPromise = service.loadCropSeasons(orchardId);
    const req1 = httpTesting.expectOne(
      (r) =>
        r.method === 'GET' &&
        r.url.endsWith('/api/crop-seasons') &&
        r.params.get('memberOrchardId') === orchardId,
    );
    req1.flush({
      items: [{ id: seasonId, seasonName: 'Hè Thu 2026' }],
      metadata: {
        pageNumber: 1,
        pageSize: 100,
        totalCount: 1,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    expect(await seasonsPromise).toHaveLength(1);

    const failPromise = service.loadCropSeasons(orchardId);
    const req2 = httpTesting.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/api/crop-seasons'),
    );
    req2.flush({ detail: 'error' }, { status: 500, statusText: 'Server Error' });
    expect(await failPromise).toEqual([]);
  });
});
