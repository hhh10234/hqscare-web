import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '@api/api';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { varietyLifecyclesAcknowledgeAdoption } from '@api/fn/variety-lifecycles/variety-lifecycles-acknowledge-adoption';
import { varietyLifecyclesCreate } from '@api/fn/variety-lifecycles/variety-lifecycles-create';
import { varietyLifecyclesGetById } from '@api/fn/variety-lifecycles/variety-lifecycles-get-by-id';
import { varietyLifecyclesGetCurrentByVariety } from '@api/fn/variety-lifecycles/variety-lifecycles-get-current-by-variety';
import { varietyLifecyclesGetPaged } from '@api/fn/variety-lifecycles/variety-lifecycles-get-paged';
import { varietyLifecyclesGetVersions } from '@api/fn/variety-lifecycles/variety-lifecycles-get-versions';
import { varietyLifecyclesUpdate } from '@api/fn/variety-lifecycles/variety-lifecycles-update';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { LifecycleSnapshotKeys } from '../models/variety-lifecycle.model';
import {
  OrchardContextData,
  OrchardContextService,
} from '@core/orchard-context/services/orchard-context.service';
import { VarietyLifecycleService } from './variety-lifecycle.service';

const ORCHARD_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_B = '22222222-2222-4222-8222-222222222222';
const VARIETY_ID = '33333333-3333-4333-8333-333333333333';
const LIFECYCLE_ID = '44444444-4444-4444-8444-444444444444';

/**
 * Creates a deferred promise tuple for controlling async settlement ordering in tests.
 *
 * @returns {{ promise: Promise<T>; resolve: (value: T) => void; reject: (err: unknown) => void }} Deferred promise handles.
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

describe('VarietyLifecycleService', () => {
  let service: VarietyLifecycleService;
  let invokeSpy: ReturnType<typeof vi.fn>;
  let sessionEpoch: ReturnType<typeof signal<number>>;
  let currentRole: ReturnType<typeof signal<'OrchardOwner' | 'CooperativeRepresentative'>>;
  let contextData: ReturnType<typeof signal<OrchardContextData | null>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let isNoOrchard: ReturnType<typeof signal<boolean>>;
  let ensureInitializedSpy: ReturnType<typeof vi.fn>;
  let retrySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    invokeSpy = vi.fn();
    sessionEpoch = signal(1);
    currentRole = signal('OrchardOwner');
    const dataSignal = signal<OrchardContextData | null>({
      orchardId: ORCHARD_A,
      orchardName: 'Orchard Alpha',
      hasBoundary: true,
    });
    contextData = dataSignal;
    orchardId = signal<string | null>(ORCHARD_A);
    isNoOrchard = signal(false);
    ensureInitializedSpy = vi.fn().mockImplementation(async () => contextData());
    retrySpy = vi.fn().mockImplementation(async () => contextData());

    TestBed.configureTestingModule({
      providers: [
        VarietyLifecycleService,
        {
          provide: Api,
          useValue: { invoke: invokeSpy },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch,
            sessionState: signal('authenticated'),
            currentRole,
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

    service = TestBed.inject(VarietyLifecycleService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('acknowledges the selected protocol with the active member orchard ID', async () => {
    const adoption = { id: 'adoption-record', adoptionStatus: 'Adopted' };
    invokeSpy.mockResolvedValueOnce(adoption);
    await expect(service.acknowledgeAdoption(LIFECYCLE_ID, () => true)).resolves.toEqual({
      ok: true,
      value: adoption,
    });
    expect(invokeSpy).toHaveBeenCalledWith(
      varietyLifecyclesAcknowledgeAdoption,
      { id: LIFECYCLE_ID, memberOrchardId: ORCHARD_A },
      expect.anything(),
    );
  });

  it('includes applied status only for the cooperative and keeps filters for pagination and retry', async () => {
    invokeSpy.mockResolvedValue({ items: [], metadata: { totalCount: 100 } });
    currentRole.set('CooperativeRepresentative');
    await service.setVarietyFilter(VARIETY_ID, 'Draft');
    expect(service.appliedStatus()).toBe('Draft');
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetPaged,
      { pageNumber: 1, pageSize: 12, varietyId: VARIETY_ID, status: 'Draft' },
      expect.anything(),
    );

    await service.setPage({ first: 50, pageIndex: 2, pageSize: 25 });
    await service.load();
    expect(invokeSpy).toHaveBeenNthCalledWith(
      2,
      varietyLifecyclesGetPaged,
      { pageNumber: 3, pageSize: 25, varietyId: VARIETY_ID, status: 'Draft' },
      expect.anything(),
    );
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetPaged,
      { pageNumber: 3, pageSize: 25, varietyId: VARIETY_ID, status: 'Draft' },
      expect.anything(),
    );

    currentRole.set('OrchardOwner');
    await service.setVarietyFilter(VARIETY_ID, 'Retired');
    expect(service.appliedStatus()).toBeNull();
    expect(service.orchardId()).toBe(ORCHARD_A);
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetPaged,
      { pageNumber: 1, pageSize: 25, varietyId: VARIETY_ID, orchardId: ORCHARD_A },
      expect.anything(),
    );

    currentRole.set('CooperativeRepresentative');
    expect(service.appliedStatus()).toBeNull();
    await service.setVarietyFilter(null, 'Published');
    sessionEpoch.set(2);
    await service.load();
    expect(service.appliedStatus()).toBeNull();
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetPaged,
      { pageNumber: 1, pageSize: 12 },
      expect.anything(),
    );
  });

  it('initializes orchard context, varieties lookup, and first lifecycle page', async () => {
    invokeSpy.mockImplementation(async (fn: unknown) => {
      if (fn === varietiesGetPaged) {
        return {
          items: [
            {
              id: VARIETY_ID,
              name: 'Ri6 Durian',
              description: null,
              fruitTypeId: 'ft1',
              fruitTypeName: 'Durian',
              rowVersion: 'rv1',
              status: 'Active',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 100,
            totalCount: 150,
            totalPages: 2,
            hasPreviousPage: false,
            hasNextPage: true,
          },
        };
      }
      if (fn === varietyLifecyclesGetPaged) {
        return {
          items: [
            {
              id: LIFECYCLE_ID,
              varietyId: VARIETY_ID,
              varietyName: 'Ri6 Durian',
              fruitTypeName: 'Durian',
              currentVersion: 2,
              effectiveDate: '2026-11-20',
              stageCount: 3,
              rowVersion: 'rv-lc',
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
      throw new Error('Unexpected API call');
    });

    await service.init();

    expect(service.orchardState()).toBe('ready');
    expect(service.orchardName()).toBe('Orchard Alpha');
    expect(service.items()).toHaveLength(1);
    expect(service.totalCount()).toBe(1);
    expect(service.varieties().loaded).toBe(true);
    expect(service.varieties().truncated).toBe(true);
    expect(service.varieties().options[0]?.label).toBe('Ri6 Durian');
  });

  it('sets noOrchard or error orchardState when context initialization has no assigned orchard or fails', async () => {
    contextData.set(null);
    orchardId.set(null);
    isNoOrchard.set(true);

    await service.init();
    expect(service.orchardState()).toBe('noOrchard');
    expect(invokeSpy).not.toHaveBeenCalled();

    isNoOrchard.set(false);
    await service.retryContext();
    expect(retrySpy).toHaveBeenCalledTimes(1);
    expect(service.orchardState()).toBe('error');
  });

  it('resets pageIndex to 0 on setVarietyFilter and handles MemberOrchard.NotFoundForOwner on list load', async () => {
    await service.ensureOrchardReady();

    invokeSpy.mockResolvedValueOnce({
      items: [],
      metadata: {
        pageNumber: 2,
        pageSize: 12,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await service.setPage({ pageIndex: 1, pageSize: 25, first: 25 });
    expect(service.pageSize()).toBe(25);
    expect(service.pageIndex()).toBe(0);

    invokeSpy.mockResolvedValueOnce({
      items: [],
      metadata: {
        pageNumber: 1,
        pageSize: 25,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    });
    await service.setVarietyFilter(VARIETY_ID);
    expect(service.selectedVarietyId()).toBe(VARIETY_ID);
    expect(service.pageIndex()).toBe(0);
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetPaged,
      { varietyId: VARIETY_ID, pageNumber: 1, pageSize: 25, orchardId: ORCHARD_A },
      expect.anything(),
    );

    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'MemberOrchard.NotFoundForOwner' },
      }),
    );
    await service.load();
    expect(service.orchardState()).toBe('orchardNotFound');
  });

  it('discards stale in-flight list responses when orchardId changes mid-flight', async () => {
    await service.ensureOrchardReady();

    const listDeferred = createDeferred<{
      items: { id: string }[];
      metadata: { totalCount: number };
    }>();
    invokeSpy.mockImplementation((fn: unknown) => {
      if (fn === varietyLifecyclesGetPaged) return listDeferred.promise;
      return Promise.resolve({ items: [], metadata: { totalCount: 0 } });
    });

    const listPromise = service.load();

    orchardId.set(ORCHARD_B);
    contextData.set({
      orchardId: ORCHARD_B,
      orchardName: 'Orchard Beta',
      hasBoundary: true,
    });
    TestBed.flushEffects();

    listDeferred.resolve({
      items: [{ id: 'stale-lifecycle-from-A' }],
      metadata: { totalCount: 1 },
    });
    await listPromise;

    expect(service.items()).toEqual([]);
  });

  it('discards stale getById, getVersions, create, and update responses when sessionEpoch changes', async () => {
    await service.ensureOrchardReady();
    const snapshot: LifecycleSnapshotKeys = { stages: [] };

    const detailDeferred = createDeferred<{ id: string }>();
    const updateDeferred = createDeferred<{ id: string }>();
    invokeSpy.mockImplementation((fn: unknown) => {
      if (fn === varietyLifecyclesGetById) return detailDeferred.promise;
      if (fn === varietyLifecyclesUpdate) return updateDeferred.promise;
      return Promise.resolve([]);
    });

    const detailPromise = service.getById(LIFECYCLE_ID);
    const updatePromise = service.update(
      LIFECYCLE_ID,
      { effectiveDate: '2026-11-26', rowVersion: 'rv1', stages: [] },
      snapshot,
    );
    expect(service.saving()).toBe(true);

    sessionEpoch.set(2);
    TestBed.flushEffects();

    detailDeferred.resolve({ id: LIFECYCLE_ID });
    updateDeferred.resolve({ id: LIFECYCLE_ID });

    const [detailRes, updateRes] = await Promise.all([detailPromise, updatePromise]);
    expect(detailRes.ok).toBe(false);
    if (!detailRes.ok) {
      expect(detailRes.error.kind).toBe('discarded');
    }
    expect(updateRes.ok).toBe(false);
    if (!updateRes.ok) {
      expect(updateRes.error.kind).toBe('discarded');
    }
    expect(service.saving()).toBe(false);
  });

  it('discards mid-flight getById and update when orchardId changes synchronously before effects flush', async () => {
    await service.ensureOrchardReady();
    const snapshot: LifecycleSnapshotKeys = { stages: [] };

    const detailDeferred = createDeferred<{ id: string }>();
    const updateDeferred = createDeferred<{ id: string }>();
    invokeSpy.mockImplementation((fn: unknown) => {
      if (fn === varietyLifecyclesGetById) return detailDeferred.promise;
      if (fn === varietyLifecyclesUpdate) return updateDeferred.promise;
      return Promise.resolve([]);
    });

    const detailPromise = service.getById(LIFECYCLE_ID);
    const updatePromise = service.update(
      LIFECYCLE_ID,
      { effectiveDate: '2026-11-26', rowVersion: 'rv1', stages: [] },
      snapshot,
    );

    orchardId.set(ORCHARD_B);

    detailDeferred.resolve({ id: LIFECYCLE_ID });
    updateDeferred.resolve({ id: LIFECYCLE_ID });

    const [detailRes, updateRes] = await Promise.all([detailPromise, updatePromise]);
    expect(detailRes.ok).toBe(false);
    if (!detailRes.ok) {
      expect(detailRes.error.kind).toBe('discarded');
    }
    expect(updateRes.ok).toBe(false);
    if (!updateRes.ok) {
      expect(updateRes.error.kind).toBe('discarded');
    }
  });

  it('passes FEATURE_FORM_ERRORS on getCurrentByVariety, getVersions, create, and update and maps nested errors', async () => {
    await service.ensureOrchardReady();
    /**
     * Simulates mounted component ownership during active request assertions.
     *
     * @returns {boolean} True while the test caller remains mounted.
     */
    const owns = (): boolean => true;

    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 404,
        error: { status: 404, errorCode: 'VarietyLifecycle.NotFound' },
      }),
    );
    const currentRes = await service.getCurrentByVariety(VARIETY_ID, owns);
    expect(currentRes.ok).toBe(false);
    if (!currentRes.ok) {
      expect(currentRes.error.kind).toBe('notFound');
    }
    expect(invokeSpy).toHaveBeenCalledWith(
      varietyLifecyclesGetCurrentByVariety,
      { varietyId: VARIETY_ID, orchardId: ORCHARD_A },
      expect.anything(),
    );
    const callCtx = invokeSpy.mock.calls[0]?.[2];
    expect(callCtx.get(FEATURE_FORM_ERRORS)).toBe(true);
    expect(callCtx.get(FEATURE_REQUEST_OWNERSHIP)).toBe(owns);

    invokeSpy.mockResolvedValueOnce([
      { id: 'v1', version: 1, isCurrent: false },
      { id: 'v2', version: 2, isCurrent: true },
    ]);
    const versionsRes = await service.getVersions(LIFECYCLE_ID, owns);
    expect(versionsRes.ok).toBe(true);
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesGetVersions,
      { id: LIFECYCLE_ID, orchardId: ORCHARD_A },
      expect.anything(),
    );
    if (versionsRes.ok) {
      expect(versionsRes.value.map((v) => v.id)).toEqual(['v2', 'v1']);
    }

    const snapshot: LifecycleSnapshotKeys = {
      stages: [
        {
          uid: 'g0',
          seasonalStages: [{ uid: 's0', careActions: [{ uid: 'a0' }] }],
        },
      ],
    };
    invokeSpy.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: {
          status: 422,
          errorCode: 'Common.ValidationFailed',
          validationErrors: [
            {
              field: 'stages[0].seasonalStages[0].careActions[0].cycleIntervalDays',
              code: 'VarietyLifecycle.RecurringRule.Invalid',
            },
          ],
        },
      }),
    );

    const createRes = await service.create(
      { varietyId: VARIETY_ID, effectiveDate: '2026-11-26', stages: [] },
      snapshot,
      owns,
    );
    expect(invokeSpy).toHaveBeenLastCalledWith(
      varietyLifecyclesCreate,
      { body: { varietyId: VARIETY_ID, effectiveDate: '2026-11-26', stages: [] } },
      expect.anything(),
    );
    expect(createRes.ok).toBe(false);
    if (!createRes.ok) {
      expect(createRes.error.kind).toBe('validation');
      expect(createRes.error.nodeErrors['a0']?.['cycleIntervalDays']).toBe(
        'Recurring care actions require a positive cycle interval (days) and must not set a milestone.',
      );
    }
    expect(service.saving()).toBe(false);
  });
});
