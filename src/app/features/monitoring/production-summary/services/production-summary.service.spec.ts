import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Api } from '@api/api';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { dashboardsGetOrchardOperationalDashboard } from '@api/fn/dashboards/dashboards-get-orchard-operational-dashboard';
import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';
import { AuthService } from '@core/auth/auth.service';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';
import { SessionState } from '@core/auth/models/auth.model';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { HandledHttpError, ValidationErrors } from '@core/http/utils/http-error.util';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { isRecord } from '@shared/utils/type-guards.util';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductionSummaryService } from './production-summary.service';

describe('ProductionSummaryService', () => {
  it('scopes season discovery to the selected orchard and ignores an old failure', async () => {
    let rejectOld: (reason: Error) => void = () => undefined;
    mockApi.invoke.mockReturnValueOnce(
      new Promise<never>((_resolve, reject) => {
        rejectOld = reject;
      }),
    );
    const previous = service.loadAvailableSeasons();
    expect(mockApi.invoke).toHaveBeenLastCalledWith(dashboardsGetOrchardOperationalDashboard, {
      boundedLimit: 5,
      orchardId: 'orchard-2',
    });
    selectedId.set('orchard-3');
    revision.update((value) => value + 1);
    expect(service.availableSeasons()).toEqual([]);
    mockApi.invoke.mockResolvedValueOnce({ orchardId: 'orchard-3' });
    mockApi.invoke.mockResolvedValueOnce({ items: [], metadata: { hasNextPage: false } });
    await service.loadAvailableSeasons();
    expect(mockApi.invoke).toHaveBeenCalledWith(dashboardsGetOrchardOperationalDashboard, {
      boundedLimit: 5,
      orchardId: 'orchard-3',
    });
    expect(mockApi.invoke).toHaveBeenCalledWith(cropSeasonsGetPaged, {
      memberOrchardId: 'orchard-3',
      pageNumber: 1,
      pageSize: 50,
    });
    rejectOld(new Error('Old orchard failed.'));
    await previous;
    expect(service.seasonsError()).toBeNull();
    expect(service.seasonsLoading()).toBe(false);
  });
  let service: ProductionSummaryService;

  const sessionStateSignal = signal<SessionState>('authenticated');
  const roleSignal = signal<string | null>(SYSTEM_ROLES[1]); // OrchardOwner
  const sessionEpochSignal = signal<number>(1);
  const selectedId = signal('orchard-2');
  const revision = signal(0);

  const mockAuthService = {
    sessionState: sessionStateSignal,
    role: roleSignal,
    sessionEpoch: sessionEpochSignal,
  };

  const mockApi = {
    invoke: vi.fn(),
  };

  const mockTranslateService = {
    instant: (key: string, params?: Record<string, unknown>) => {
      if (params && params['traceId']) {
        return ` (Trace ID: ${params['traceId']})`;
      }
      return key;
    },
  };

  const mockPreviewDto: SeasonProductionSummaryPreviewDto = {
    cropSeasonId: 'season-101',
    seasonName: 'Autumn 2026',
    orchardId: 'orchard-2',
    orchardName: 'Green Orchard',
    zoneId: 'zone-3',
    zoneName: 'North Slope',
    totalYield: 45000,
    harvestRecordsCount: 20,
  };

  const mockPublishedDto: SeasonProductionSummaryDto = {
    id: 'pub-sum-1',
    cropSeasonId: 'season-101',
    isPublished: true,
    publishedByUserId: 'user-owner-1',
    seasonName: 'Autumn 2026',
    orchardId: 'orchard-2',
    orchardName: 'Green Orchard',
    zoneId: 'zone-3',
    zoneName: 'North Slope',
    totalYield: 45000,
    publicationDate: '2026-11-24',
    publishedAt: '2026-11-24T12:00:00Z',
  };

  beforeEach(() => {
    sessionStateSignal.set('authenticated');
    roleSignal.set(SYSTEM_ROLES[1]); // OrchardOwner default
    sessionEpochSignal.set(1);
    selectedId.set('orchard-2');
    revision.set(0);
    vi.clearAllMocks();

    TestBed.configureTestingModule({
      providers: [
        ProductionSummaryService,
        { provide: AuthService, useValue: mockAuthService },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: selectedId,
            selectionRevision: revision,
            data: () => ({ orchardId: selectedId() }),
          },
        },
        { provide: Api, useValue: mockApi },
        { provide: TranslateService, useValue: mockTranslateService },
      ],
    });

    service = TestBed.inject(ProductionSummaryService);
  });

  it('rejects a dashboard for another orchard before discovering its seasons', async () => {
    mockApi.invoke.mockReset().mockResolvedValueOnce({ orchardId: 'other' });
    mockApi.invoke.mockResolvedValue({ items: [], metadata: { hasNextPage: false } });
    await service.loadAvailableSeasons();
    expect(mockApi.invoke).toHaveBeenCalledTimes(1);
    expect(service.availableSeasons()).toEqual([]);
    expect(service.seasonsLoading()).toBe(false);
    expect(service.seasonsError()).not.toBeNull();
  });

  it('determines role authorization flags accurately', () => {
    expect(service.isOwner()).toBe(true);
    expect(service.isCooperative()).toBe(false);
    expect(service.isAuthorized()).toBe(true);

    roleSignal.set(SYSTEM_ROLES[0]); // CooperativeRepresentative
    expect(service.isOwner()).toBe(false);
    expect(service.isCooperative()).toBe(true);
    expect(service.isAuthorized()).toBe(true);

    roleSignal.set('UnknownRole');
    expect(service.isOwner()).toBe(false);
    expect(service.isCooperative()).toBe(false);
    expect(service.isAuthorized()).toBe(false);
  });

  it('loads preview summary for OrchardOwner and computes draft properties', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);

    await service.loadSummary('season-101');

    const summary = service.summary();
    expect(summary).toBeTruthy();
    expect(summary?.cropSeasonId).toBe('season-101');
    expect(summary?.isPublished).toBe(false);
    expect(summary?.harvestRecordsCount).toBe(20);
    expect(service.mode()).toBe('preview');
    expect(service.canPublish()).toBe(true);
  });

  it('loads the published summary for an AlreadyPublished preview conflict', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
      }),
    );
    vi.spyOn(service, 'callGetPublishedSummary').mockResolvedValue(mockPublishedDto);

    await service.loadSummary('season-101');

    const summary = service.summary();
    expect(summary).toBeTruthy();
    expect(summary?.isPublished).toBe(true);
    expect(service.mode()).toBe('published');
    expect(service.canPublish()).toBe(false);
  });

  it('CooperativeRepresentative only queries published endpoint, never preview', async () => {
    roleSignal.set(SYSTEM_ROLES[0]); // Cooperative
    const previewSpy = vi.spyOn(service, 'callGetSummaryPreview');
    const publishedSpy = vi
      .spyOn(service, 'callGetPublishedSummary')
      .mockResolvedValue(mockPublishedDto);

    await service.loadSummary('season-101');

    expect(previewSpy).not.toHaveBeenCalled();
    expect(publishedSpy).toHaveBeenCalledWith('season-101');
    expect(service.summary()?.isPublished).toBe(true);
    expect(service.canPublish()).toBe(false);
  });

  it('publishes summary for OrchardOwner and transitions state to published', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');
    expect(service.canPublish()).toBe(true);

    vi.spyOn(service, 'callPublishSummary').mockResolvedValue(mockPublishedDto);

    const success = await service.publishSummary('season-101');
    expect(success).toBe(true);
    expect(service.summary()?.isPublished).toBe(true);
    expect(service.publishSuccess()).toBe(true);
    expect(service.canPublish()).toBe(false);
  });

  it('allows publishing when totalYield is 0 as long as harvestRecordsCount > 0', async () => {
    const zeroYieldDto = { ...mockPreviewDto, totalYield: 0, harvestRecordsCount: 20 };
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(zeroYieldDto);
    await service.loadSummary('season-101');
    expect(service.canPublish()).toBe(true);
  });

  it('disallows publishing when harvestRecordsCount is 0 (R3)', async () => {
    const zeroCountDto = { ...mockPreviewDto, totalYield: 50000, harvestRecordsCount: 0 };
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(zeroCountDto);
    await service.loadSummary('season-101');
    expect(service.canPublish()).toBe(false);
  });

  it('recognizes ValidationErrors as 400 Bad Request and does NOT trigger GET reconciliation (R3)', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');

    const validationErr = new ValidationErrors([
      { field: 'CropSeasonId', message: 'Season has no completed harvests' },
    ]);
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue(validationErr);
    const getPublishedSpy = vi.spyOn(service, 'callGetPublishedSummary');

    const success = await service.publishSummary('season-101');
    expect(success).toBe(false);
    expect(getPublishedSpy).not.toHaveBeenCalled();
    expect(service.error()?.status).toBe(400);
  });

  it('resets season discovery state immediately upon session epoch change (R2)', async () => {
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({ orchardId: 'orchard-2' });
      }
      if (fn === cropSeasonsGetPaged) {
        return Promise.resolve({
          items: [{ id: 's-1', seasonName: 'Season 1', varietyName: 'Cat Hoa Loc' }],
          metadata: { hasNextPage: false },
        });
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadAvailableSeasons();
    expect(service.availableSeasons().length).toBe(1);

    // Increment session epoch
    sessionEpochSignal.set(2);
    TestBed.flushEffects();

    expect(service.availableSeasons()).toEqual([]);
    expect(service.seasonsLoading()).toBe(false);
    expect(service.seasonsError()).toBeNull();
  });

  it('discards stale discovery response A without toggling seasonsLoading of active request B (R2)', async () => {
    let resolveA!: (val: unknown) => void;
    const promiseA = new Promise((res) => {
      resolveA = res;
    });

    let resolveB!: (val: unknown) => void;
    const promiseB = new Promise((res) => {
      resolveB = res;
    });

    let pagedCallCount = 0;
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({ orchardId: 'orchard-2' });
      }
      if (fn === cropSeasonsGetPaged) {
        pagedCallCount++;
        if (pagedCallCount === 1) {
          return promiseA;
        }
        return promiseB;
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    // Request A starts
    const loadAPromise = service.loadAvailableSeasons();
    expect(service.seasonsLoading()).toBe(true);

    // Allow A to finish its dashboard microtask and initiate cropSeasonsGetPaged
    await Promise.resolve();

    // Request B starts (increments _seasonsGeneration)
    const loadBPromise = service.loadAvailableSeasons();
    expect(service.seasonsLoading()).toBe(true);

    // Allow B to finish its dashboard microtask and initiate cropSeasonsGetPaged
    await Promise.resolve();

    // Request A completes while request B is still pending
    resolveA({
      items: [{ id: 'season-A', seasonName: 'Season A' }],
      metadata: { hasNextPage: false },
    });
    await loadAPromise;

    // Loading must REMAIN true because request B is still active, and availableSeasons must NOT take A's data
    expect(service.seasonsLoading()).toBe(true);
    expect(service.availableSeasons()).toEqual([]);

    // Request B completes
    resolveB({
      items: [{ id: 'season-B', seasonName: 'Season B', status: 'Active' }],
      metadata: { hasNextPage: false },
    });
    await loadBPromise;

    // Loading now false, and data matches B
    expect(service.seasonsLoading()).toBe(false);
    expect(service.availableSeasons()).toEqual([{ id: 'season-B', name: 'Season B (Active)' }]);
  });

  it('reconciles 409 Conflict via GET published summary without replaying POST', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');

    const conflictError = new HandledHttpError({
      status: 409,
      message: 'Conflict',
      problem: { status: 409, title: 'Conflict', detail: 'Already published' },
    });
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue(conflictError);
    const getPublishedSpy = vi
      .spyOn(service, 'callGetPublishedSummary')
      .mockResolvedValue(mockPublishedDto);

    const success = await service.publishSummary('season-101');
    expect(success).toBe(true);
    expect(getPublishedSpy).toHaveBeenCalledWith('season-101');
    expect(service.summary()?.isPublished).toBe(true);
    expect(service.publishSuccess()).toBe(true);
  });

  it('does NOT reconcile via GET on definitive 400 Bad Request error', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');

    const badRequestError = new HandledHttpError({
      status: 400,
      message: 'No harvest recorded',
      problem: { status: 400, title: 'Bad Request', detail: 'No harvest recorded' },
    });
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue(badRequestError);
    const getPublishedSpy = vi.spyOn(service, 'callGetPublishedSummary');

    const success = await service.publishSummary('season-101');
    expect(success).toBe(false);
    expect(getPublishedSpy).not.toHaveBeenCalled();
    expect(service.error()?.status).toBe(400);
  });

  it('refuses to publish summary when user is not OrchardOwner', async () => {
    roleSignal.set(SYSTEM_ROLES[0]); // Cooperative
    const publishSpy = vi.spyOn(service, 'callPublishSummary');

    const success = await service.publishSummary('season-101');
    expect(success).toBe(false);
    expect(publishSpy).not.toHaveBeenCalled();
  });

  it('handles publication error gracefully and sets error state', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');

    const httpError = new HandledHttpError({
      status: 400,
      message: 'Already published',
      problem: {
        status: 400,
        title: 'Bad Request',
        detail: 'Cannot re-publish season summary',
      },
    });
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue(httpError);

    const success = await service.publishSummary('season-101');
    expect(success).toBe(false);
    expect(service.publishing()).toBe(false);
    expect(service.error()?.message).toBe('Invalid request.');
  });

  it('reconciles status 0 (network loss) and 500 ambiguous error via GET published summary', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');

    // Status 0 (network loss)
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue({ status: 0 });
    const getPublishedSpy = vi
      .spyOn(service, 'callGetPublishedSummary')
      .mockResolvedValue(mockPublishedDto);

    let success = await service.publishSummary('season-101');
    expect(success).toBe(true);
    expect(getPublishedSpy).toHaveBeenCalledWith('season-101');

    // Status 500 error where GET reconciliation fails
    vi.spyOn(service, 'callGetSummaryPreview').mockResolvedValue(mockPreviewDto);
    await service.loadSummary('season-101');
    vi.spyOn(service, 'callPublishSummary').mockRejectedValue({ status: 500 });
    vi.spyOn(service, 'callGetPublishedSummary').mockRejectedValue(new Error('GET failed'));

    success = await service.publishSummary('season-101');
    expect(success).toBe(false);
    expect(service.error()?.status).toBe(500);
  });

  it('does not discover seasons for Cooperative user', async () => {
    roleSignal.set(SYSTEM_ROLES[0]);
    const pagedSpy = vi.spyOn(mockApi, 'invoke');
    await service.loadAvailableSeasons();
    expect(service.availableSeasons()).toEqual([]);
    expect(pagedSpy).not.toHaveBeenCalled();
  });

  it('loads published summary directly when preferredMode is published', async () => {
    const pubSpy = vi.spyOn(service, 'callGetPublishedSummary').mockResolvedValue(mockPublishedDto);
    await service.loadSummary('season-101', 'published');
    expect(pubSpy).toHaveBeenCalledWith('season-101');
    expect(service.mode()).toBe('published');
    expect(service.summary()?.isPublished).toBe(true);
  });

  it('recovers an AlreadyPublished conflict represented by HandledHttpError', async () => {
    vi.spyOn(service, 'callGetSummaryPreview').mockRejectedValue(
      new HandledHttpError({
        status: 409,
        problem: { errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
      }),
    );
    const pubSpy = vi.spyOn(service, 'callGetPublishedSummary').mockResolvedValue(mockPublishedDto);
    await service.loadSummary('season-101');
    expect(pubSpy).toHaveBeenCalledWith('season-101');
    expect(service.mode()).toBe('published');
  });

  it.each([
    { status: 400, errorCode: API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords },
    { status: 400, errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
    { status: 409, errorCode: 'Unexpected.Conflict' },
    { status: 404, errorCode: 'CropSeason.NotFound' },
    { status: 500, errorCode: undefined },
    { status: 0, errorCode: undefined },
  ])(
    'preserves preview failure $status/$errorCode without a published GET',
    async ({ status, errorCode }) => {
      vi.spyOn(service, 'callGetSummaryPreview').mockRejectedValue(
        new HttpErrorResponse({ status, error: { errorCode, traceId: 'preview-trace' } }),
      );
      const publishedSpy = vi.spyOn(service, 'callGetPublishedSummary');

      await service.loadSummary('season-101');

      expect(publishedSpy).not.toHaveBeenCalled();
      expect(service.summary()).toBeNull();
      expect(service.error()?.errorCode).toBe(errorCode);
      expect(service.error()).toMatchObject({ traceId: 'preview-trace' });
      expect(service.error()?.message).not.toContain('preview-trace');
      expect(service.canPublish()).toBe(false);
      expect(service.loading()).toBe(false);
    },
  );

  it('does not recover a stale AlreadyPublished preview after selecting another season', async () => {
    let rejectPreview: (error: unknown) => void = () => undefined;
    vi.spyOn(service, 'callGetSummaryPreview')
      .mockReturnValueOnce(
        new Promise<SeasonProductionSummaryPreviewDto>((_resolve, reject) => {
          rejectPreview = reject;
        }),
      )
      .mockResolvedValueOnce({ ...mockPreviewDto, cropSeasonId: 'season-102' });
    const publishedSpy = vi.spyOn(service, 'callGetPublishedSummary');
    const staleLoad = service.loadSummary('season-101');
    await service.loadSummary('season-102');
    rejectPreview(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished },
      }),
    );
    await staleLoad;

    expect(publishedSpy).not.toHaveBeenCalled();
    expect(service.summary()?.cropSeasonId).toBe('season-102');
    expect(service.error()).toBeNull();
  });

  it('loads published summary for cooperative user', async () => {
    roleSignal.set(SYSTEM_ROLES[0]);
    const pubSpy = vi.spyOn(service, 'callGetPublishedSummary').mockResolvedValue(mockPublishedDto);
    await service.loadSummary('season-101');
    expect(pubSpy).toHaveBeenCalledWith('season-101');
    expect(service.mode()).toBe('published');
  });

  it('paginates available seasons across multiple pages passing memberOrchardId (§7.12)', async () => {
    const passedCalls: { fn: unknown; params: unknown }[] = [];
    mockApi.invoke.mockImplementation((fn: unknown, params: unknown) => {
      passedCalls.push({ fn, params });
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({ orchardId: 'orchard-2' });
      }
      if (fn === cropSeasonsGetPaged) {
        const pageNumber =
          isRecord(params) && typeof params['pageNumber'] === 'number'
            ? params['pageNumber']
            : undefined;
        if (pageNumber === 1) {
          return Promise.resolve({
            items: [{ id: 's-1', seasonName: 'Season 1', varietyName: 'Cat Hoa Loc' }],
            metadata: { hasNextPage: true, pageNumber: 1, pageSize: 50 },
          });
        }
        return Promise.resolve({
          items: [{ id: 's-2', seasonName: 'Season 2', status: 'Completed' }],
          metadata: { hasNextPage: false, pageNumber: 2, pageSize: 50 },
        });
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadAvailableSeasons();
    expect(service.availableSeasons().length).toBe(2);
    expect(service.availableSeasons()[0].id).toBe('s-1');
    expect(service.availableSeasons()[1].id).toBe('s-2');

    const pagedCalls = passedCalls.filter((c) => c.fn === cropSeasonsGetPaged);
    expect(pagedCalls.length).toBe(2);
    expect(pagedCalls[0].params).toEqual({
      memberOrchardId: 'orchard-2',
      pageNumber: 1,
      pageSize: 50,
    });
    expect(pagedCalls[1].params).toEqual({
      memberOrchardId: 'orchard-2',
      pageNumber: 2,
      pageSize: 50,
    });
  });

  it('fails closed and suppresses cropSeasonsGetPaged when orchardId is missing from dashboard (§7.12)', async () => {
    const pagedSpy = vi.fn();
    mockApi.invoke.mockImplementation((fn: unknown) => {
      if (fn === dashboardsGetOrchardOperationalDashboard) {
        return Promise.resolve({ orchardId: null });
      }
      if (fn === cropSeasonsGetPaged) {
        pagedSpy();
        return Promise.resolve({ items: [], metadata: { hasNextPage: false } });
      }
      return Promise.reject(new Error('Unknown fn'));
    });

    await service.loadAvailableSeasons();

    expect(pagedSpy).not.toHaveBeenCalled();
    expect(service.availableSeasons()).toEqual([]);
    expect(service.seasonsLoading()).toBe(false);
    expect(service.seasonsError()).toBeNull();
  });

  it('resets snapshot on clear or ngOnDestroy', () => {
    service.clear();
    expect(service.summary()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });
});
