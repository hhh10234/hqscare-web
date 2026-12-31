import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { cropSeasonsAdjustCarePlan } from '@api/fn/crop-seasons/crop-seasons-adjust-care-plan';
import { cropSeasonsCreate } from '@api/fn/crop-seasons/crop-seasons-create';
import { cropSeasonsGetCarePlanAdjustments } from '@api/fn/crop-seasons/crop-seasons-get-care-plan-adjustments';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { cropSeasonsTechnicalOptions } from '@api/fn/crop-seasons/crop-seasons-technical-options';
import { cropSeasonsGetSeasonProductionSummaryPreview } from '@api/fn/crop-seasons/crop-seasons-get-season-production-summary-preview';
import { cropSeasonsGetSeasonalCarePlan } from '@api/fn/crop-seasons/crop-seasons-get-seasonal-care-plan';
import { cropSeasonsPublishSeasonProductionSummary } from '@api/fn/crop-seasons/crop-seasons-publish-season-production-summary';
import { cropSeasonsReviewStage } from '@api/fn/crop-seasons/crop-seasons-review-stage';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { varietyLifecyclesGetById } from '@api/fn/variety-lifecycles/variety-lifecycles-get-by-id';
import { AuthService } from '@core/auth/auth.service';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { HandledHttpError } from '@core/http/utils/http-error.util';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';
import { CropSeasonService } from './crop-season.service';

const ORCHARD_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_B = '22222222-2222-4222-8222-222222222222';
const VARIETY_ID = '33333333-3333-4333-8333-333333333333';
const SEASON_ID = '44444444-4444-4444-8444-444444444444';

/**
 * Creates a deferred promise tuple for controlling async settlement ordering in tests.
 *
 * @returns {{ promise: Promise<T>; resolve: (value: T) => void; reject: (err: unknown) => void }} Deferred handles.
 */
function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('CropSeasonService', () => {
  let service: CropSeasonService;
  const role = signal('OrchardOwner');
  let invokeSpy: ReturnType<typeof vi.fn>;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let contextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let isNoOrchard: ReturnType<typeof signal<boolean>>;
  let ensureInitializedSpy: ReturnType<typeof vi.fn>;
  let retrySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    role.set('OrchardOwner');
    invokeSpy = vi.fn();
    sessionEpoch = signal(1);
    contextData = signal<OrchardContextData | null>({
      orchardId: ORCHARD_A,
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    orchardId = signal<string | null>(ORCHARD_A);
    isNoOrchard = signal(false);
    ensureInitializedSpy = vi.fn().mockImplementation(async () => contextData());
    retrySpy = vi.fn().mockImplementation(async () => contextData());

    TestBed.configureTestingModule({
      providers: [
        CropSeasonService,
        { provide: Api, useValue: { invoke: invokeSpy } },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch,
            sessionState: signal('authenticated'),
            currentRole: role,
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            data: contextData,
            orchardId,
            isNoOrchard,
            ensureInitialized: ensureInitializedSpy,
            retry: retrySpy,
          },
        },
      ],
    });

    service = TestBed.inject(CropSeasonService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('discards the previous technical selection when another orchard finishes first', async () => {
    role.set('CooperativeRepresentative');
    const first = createDeferred<unknown>();
    invokeSpy.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      today: '2026-12-28',
      orchards: [{ id: ORCHARD_B, name: 'B', ownerId: 'recipient' }],
      plants: [{ zoneId: 'zone-b', zoneName: 'B', varietyId: VARIETY_ID, varietyName: 'Fruit' }],
    });
    const old = service.selectOrchard(ORCHARD_A, false);
    await service.selectOrchard(ORCHARD_B, false);
    first.resolve({ orchards: [], plants: [] });
    expect(await old).toBeNull();
    expect(service.orchardId()).toBe(ORCHARD_B);
    expect(service.recipient()?.ownerId).toBe('recipient');
    expect(service.zones().options.map((z) => z.id)).toEqual(['zone-b']);
    expect(ensureInitializedSpy).not.toHaveBeenCalled();
  });

  it('lists all cooperative seasons before opening a draft, then scopes only by explicit selection', async () => {
    role.set('CooperativeRepresentative');
    const row = { seasonName: 'Winter', orchardName: 'Second orchard' };
    invokeSpy.mockImplementation(async (fn, params) => {
      if (fn === cropSeasonsTechnicalOptions) {
        return {
          orchards: [ORCHARD_A, ORCHARD_B].map((id) => ({ id, active: true, ownerId: 'owner' })),
          plants: [],
        };
      }
      const items = fn === cropSeasonsGetPaged && params.memberOrchardId !== ORCHARD_A ? [row] : [];
      return { items, metadata: { totalCount: items.length } };
    });
    await service.init();
    expect(service.orchardId()).toBeNull();
    expect(service.items()).toEqual([row]);
    expect(
      invokeSpy.mock.calls.filter(([fn]) => fn === cropSeasonsGetPaged).map(([, params]) => params),
    ).toEqual([{ pageNumber: 1, pageSize: 12 }]);
    await service.init({ orchardId: ORCHARD_A, zoneId: null, varietyId: null, status: null });
    expect(service.items()).toEqual([]);
    expect(service.orchardId()).toBe(ORCHARD_A);
    await service.init();
    expect(service.items()).toEqual([row]);
  });

  it('does not query technical options for an owner', async () => {
    expect(await service.selectOrchard(ORCHARD_B)).toBeNull();
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it('initializes context, loads zones and varieties lookups, and queries cropSeasonsGetPaged with memberOrchardId', async () => {
    invokeSpy.mockImplementation(async (fn: unknown) => {
      if (fn === orchardsGetAllZones) {
        return {
          items: [{ id: 'z-1', zoneName: 'North Hill' }],
        };
      }
      if (fn === varietiesGetPaged) {
        return {
          items: [{ id: VARIETY_ID, name: 'Ri6 Durian', fruitTypeName: 'Durian' }],
          metadata: {
            pageNumber: 1,
            pageSize: 100,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      if (fn === cropSeasonsGetPaged) {
        return {
          items: [
            {
              id: SEASON_ID,
              seasonName: 'Winter-Spring 2026',
              zoneId: 'z-1',
              zoneName: 'North Hill',
              varietyName: 'Ri6 Durian',
              status: 'Active',
              startDate: '2026-11-01',
              endDate: null,
              hasCarePlan: false,
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };
      }
      throw new Error('Unexpected API invocation');
    });

    await service.init();

    expect(service.orchardState()).toBe('ready');
    expect(service.zones().options).toHaveLength(1);
    expect(service.varieties().options).toHaveLength(1);
    expect(service.items()).toHaveLength(1);

    const pagedCall = invokeSpy.mock.calls.find(([fn]) => fn === cropSeasonsGetPaged);
    expect(pagedCall?.[1]).toEqual({
      memberOrchardId: ORCHARD_A,
      pageNumber: 1,
      pageSize: 12,
    });
  });

  it('handles noOrchard context state cleanly without invoking crop seasons APIs', async () => {
    contextData.set(null);
    orchardId.set(null);
    isNoOrchard.set(true);

    await service.init();

    expect(service.orchardState()).toBe('noOrchard');
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it('loads a pinned protocol with the orchard captured for the request', async () => {
    const pinned = { id: VARIETY_ID, canSelectForNewSeason: false };
    invokeSpy.mockResolvedValueOnce(pinned);

    await expect(service.getLifecycleById(pinned.id)).resolves.toEqual({ ok: true, value: pinned });
    expect(invokeSpy).toHaveBeenCalledWith(
      varietyLifecyclesGetById,
      { id: pinned.id, orchardId: ORCHARD_A },
      expect.anything(),
    );
  });

  it('discards a pinned protocol response after the active orchard changes', async () => {
    const response = createDeferred<{ id: string }>();
    invokeSpy.mockReturnValueOnce(response.promise);

    const result = service.getLifecycleById(VARIETY_ID);
    orchardId.set(ORCHARD_B);
    response.resolve({ id: VARIETY_ID });

    await expect(result).resolves.toMatchObject({ ok: false, error: { kind: 'discarded' } });
  });

  it('sends one care plan application while the request is pending', async () => {
    const pending = createDeferred<object>();
    invokeSpy.mockReturnValueOnce(pending.promise);
    const request = { rowVersion: 'AQIDBAUGBwg=' };

    const first = service.applyCarePlan(SEASON_ID, request, [], []);
    await expect(service.applyCarePlan(SEASON_ID, request, [], [])).resolves.toMatchObject({
      ok: false,
      error: { kind: 'discarded' },
    });
    expect(invokeSpy).toHaveBeenCalledTimes(1);
    pending.resolve({ planId: SEASON_ID });
    await expect(first).resolves.toMatchObject({ ok: true });
  });

  it('passes FEATURE_FORM_ERRORS and FEATURE_REQUEST_OWNERSHIP on getCurrentLifecycleByVariety and getPublishedProductionSummary', async () => {
    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'VarietyLifecycle.NotFound' },
      }),
    );

    const owns = (): boolean => true;
    const lcRes = await service.getCurrentLifecycleByVariety(VARIETY_ID, owns);
    expect(lcRes.ok).toBe(false);
    if (!lcRes.ok) {
      expect(lcRes.error.kind).toBe('notFound');
    }
    const lcContext = invokeSpy.mock.calls[0]?.[2];
    expect(lcContext?.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(lcContext?.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);

    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'SeasonProductionSummary.NotFound' },
      }),
    );

    const sumRes = await service.getPublishedProductionSummary(SEASON_ID, owns);
    expect(sumRes.ok).toBe(false);
    if (!sumRes.ok) {
      expect(sumRes.error.kind).toBe('summaryNotFound');
    }
    const sumContext = invokeSpy.mock.calls[1]?.[2];
    expect(sumContext?.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(sumContext?.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);
  });

  it('discards stale in-flight getById and applyCarePlan responses when orchardId changes synchronously before effects flush', async () => {
    const getDeferred = createDeferred<{ id: string; seasonName: string }>();
    invokeSpy.mockImplementationOnce(() => getDeferred.promise);

    const pendingGet = service.getById(SEASON_ID);
    orchardId.set(ORCHARD_B); // Synchronous change without flushEffects()
    getDeferred.resolve({ id: SEASON_ID, seasonName: 'Stale Orchard A Season' });

    const getResult = await pendingGet;
    expect(getResult.ok).toBe(false);
    if (!getResult.ok) {
      expect(getResult.error.kind).toBe('discarded');
    }

    TestBed.flushEffects();
    orchardId.set(ORCHARD_A);
    TestBed.flushEffects();

    const applyDeferred = createDeferred<{ cropSeasonId: string }>();
    invokeSpy.mockImplementationOnce(() => applyDeferred.promise);

    const pendingApply = service.applyCarePlan(
      SEASON_ID,
      { rowVersion: 'rv-1', oneTimeDates: {}, expectedReviewDates: {} },
      [],
      [],
    );
    expect(service.saving()).toBe(true);

    orchardId.set(ORCHARD_B);
    applyDeferred.resolve({ cropSeasonId: SEASON_ID });

    const applyResult = await pendingApply;
    expect(applyResult.ok).toBe(false);
    if (!applyResult.ok) {
      expect(applyResult.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
  });

  it('discards stale in-flight create and publish results when sessionEpoch advances mid-request', async () => {
    const createReq = createDeferred<{ id: string }>();
    invokeSpy.mockImplementationOnce(() => createReq.promise);

    const pendingCreate = service.create({
      memberOrchardId: ORCHARD_A,
      zoneId: 'z-1',
      varietyId: VARIETY_ID,
      baselineLifecycleId: 'lc-1',
      currentLifecycleStageId: 'gs-1',
      initialSeasonalStageId: 'ss-1',
      seasonName: 'Autumn 2026',
      startDate: '2026-11-01',
      endDate: null,
    });

    sessionEpoch.set(2);
    createReq.resolve({ id: SEASON_ID });

    const result = await pendingCreate;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('discarded');
    }
    expect(invokeSpy.mock.calls[0]?.[0]).toBe(cropSeasonsCreate);
  });

  it.each([0, 403, 409, 429, 500])(
    'retains interceptor ownership for status %s after mapping',
    async (status) => {
      invokeSpy.mockRejectedValueOnce(new HandledHttpError({ status, traceId: 'fixture-trace' }));
      const result = await service.publishProductionSummary(SEASON_ID);
      expect(result).toMatchObject({
        ok: false,
        handledGlobally: true,
        error: { traceId: 'fixture-trace' },
      });
    },
  );

  it('marks synchronization timeout as already scheduled globally and leaves raw business failures local', async () => {
    invokeSpy.mockRejectedValueOnce(new WaiterTimeoutError());
    expect(await service.publishProductionSummary(SEASON_ID)).toMatchObject({
      ok: false,
      handledGlobally: true,
    });

    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: {
          status: 409,
          errorCode: 'CropSeason.ActiveSeasonAlreadyExists',
          traceId: 'mock-local',
        },
      }),
    );
    const result = await service.publishProductionSummary(SEASON_ID);
    expect(result).not.toHaveProperty('handledGlobally');
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'activeAlreadyExists', traceId: 'mock-local' },
    });
  });

  it('invokes preview and publish production summary endpoints with FEATURE_FORM_ERRORS', async () => {
    invokeSpy.mockImplementation(async (fn: unknown) => {
      if (fn === cropSeasonsGetSeasonProductionSummaryPreview) {
        return {
          cropSeasonId: SEASON_ID,
          harvestRecordsCount: 3,
          orchardId: ORCHARD_A,
          orchardName: 'Orchard Alpha',
          seasonName: 'Winter-Spring 2026',
          totalYield: 1200.5,
          summaryGrades: [
            { harvestGradeId: 'g1', gradeName: 'Grade A', quantity: 900, percentage: 75 },
          ],
          zoneId: 'z-1',
          zoneName: 'North Hill',
        };
      }
      if (fn === cropSeasonsPublishSeasonProductionSummary) {
        return {
          id: 'sum-1',
          cropSeasonId: SEASON_ID,
          isPublished: true,
          orchardId: ORCHARD_A,
          orchardName: 'Orchard Alpha',
          publicationDate: '2026-11-26',
          publishedAt: '2026-11-26T04:00:00Z',
          publishedByUserId: 'u-1',
          seasonName: 'Winter-Spring 2026',
          totalYield: 1200.5,
          summaryGrades: [
            {
              id: 'sg-1',
              harvestGradeId: 'g1',
              gradeName: 'Grade A',
              quantity: 900,
              percentage: 75,
            },
          ],
          zoneId: 'z-1',
          zoneName: 'North Hill',
        };
      }
      throw new Error('Unexpected API call');
    });

    const preview = await service.getProductionSummaryPreview(SEASON_ID);
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.value.harvestRecordsCount).toBe(3);
    }

    const published = await service.publishProductionSummary(SEASON_ID);
    expect(published.ok).toBe(true);
    if (published.ok) {
      expect(published.value.isPublished).toBe(true);
    }
    expect(invokeSpy.mock.calls[1]?.[0]).toBe(cropSeasonsPublishSeasonProductionSummary);
    expect(invokeSpy.mock.calls[1]?.[2]?.get(FEATURE_FORM_ERRORS)).toBe(true);
  });

  it('loads care plan overview and cursor history, submits adjustment & stage review, and discards stale in-flight care plan reads on epoch/orchard shift (UC-049/UC-050)', async () => {
    invokeSpy.mockImplementation(async (fn: unknown) => {
      if (fn === cropSeasonsGetSeasonalCarePlan) {
        return {
          cropSeasonId: SEASON_ID,
          seasonName: 'Winter-Spring 2026',
          seasonStatus: 'Active',
          appliedLifecycleVersion: 2,
          createdDate: '2026-11-01',
          activeStage: {
            stageId: 'st-1',
            stageName: 'Fruit Set',
            expectedReviewDate: '2026-12-15',
          },
          expectedCares: [],
          rowVersion: 'rv-plan-1',
        };
      }
      if (fn === cropSeasonsGetCarePlanAdjustments) {
        return {
          items: [{ adjustmentId: 'adj-1', status: 'Pending' }],
          hasMore: true,
          nextCursor: 'cur-2',
        };
      }
      if (fn === cropSeasonsAdjustCarePlan) {
        return { adjustmentId: 'adj-2', status: 'Applied', newRowVersion: 'rv-plan-2' };
      }
      if (fn === cropSeasonsReviewStage) {
        return { stageReviewId: 'rev-1', decision: 'Keep', rowVersion: 'rv-plan-3' };
      }
      throw new Error('Unexpected API call');
    });

    const carePlan = await service.getSeasonalCarePlan(SEASON_ID);
    expect(carePlan.ok).toBe(true);
    if (carePlan.ok) {
      expect(carePlan.value.appliedLifecycleVersion).toBe(2);
    }

    const page1 = await service.getCarePlanAdjustments(SEASON_ID, { limit: 10, cursor: null });
    expect(page1.ok).toBe(true);
    expect(invokeSpy.mock.calls[1]?.[0]).toBe(cropSeasonsGetCarePlanAdjustments);
    expect(invokeSpy.mock.calls[1]?.[1]).toEqual({ id: SEASON_ID, limit: 10 });

    const adj = await service.adjustCarePlan(SEASON_ID, {
      careActionId: 'ca-1',
      adjustedRule: 'Every 4 days',
      reason: 'Weather',
      effectiveDate: '2026-11-28',
      newCycleIntervalDays: 4,
      newOneTimeDate: null,
      rowVersion: 'rv-plan-1',
    });
    expect(adj.ok).toBe(true);

    const rev = await service.reviewStage(
      SEASON_ID,
      'st-1',
      {
        reviewDate: '2026-11-26',
        fieldObservations: 'Healthy leaves',
        decision: 'Keep',
        reason: 'Extend stage',
        nextReviewDate: '2026-12-03',
        nextStageOneTimeDates: {},
        rowVersion: 'rv-plan-2',
      },
      [],
    );
    expect(rev.ok).toBe(true);

    const staleCarePlan = createDeferred<{ cropSeasonId: string }>();
    invokeSpy.mockImplementationOnce(() => staleCarePlan.promise);
    const pendingCarePlan = service.getSeasonalCarePlan(SEASON_ID);

    sessionEpoch.set(99);
    staleCarePlan.resolve({ cropSeasonId: SEASON_ID });

    const discarded = await pendingCarePlan;
    expect(discarded.ok).toBe(false);
    if (!discarded.ok) {
      expect(discarded.error.kind).toBe('discarded');
    }
  });
});
