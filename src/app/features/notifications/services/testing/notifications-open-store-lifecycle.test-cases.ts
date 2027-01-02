import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { OpenNotificationResultResponse as OpenNotificationResultDto } from '@api/models/open-notification-result-response';
import type { NotificationOpenTarget } from '@app/features/notifications/models/notification-open.model';
import { createCareTaskBranch } from '@app/testing/notification-safe-fixtures.test-support';
import { NotificationsOpenStore } from '../notifications-open.store';
import { createDeferred, type OpenStoreTestContext } from './notifications-open-store.test-support';

/**
 * Registers R6 adverse lifecycle, flight isolation, and error witness matrix test cases.
 *
 * @param getContext - Lazy accessor returning the current test suite context.
 */
export function registerOpenStoreLifecycleTests(getContext: () => OpenStoreTestContext): void {
  describe('R6 adverse lifecycle, flight isolation, and error witness matrix', () => {
    it('handles synchronous throw from transport callback without locking the flight map', async () => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'sync-throw-id',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-sync',
      };

      const syncThrowMock = vi.fn().mockImplementation(() => {
        throw new Error('Immediate sync throw');
      });

      const outcome1 = await store.open(target, 1, syncThrowMock, vi.fn(), vi.fn());
      expect(outcome1.kind).toBe('error');
      expect(store.detailState()).toBe('error');
      expect(store.openLoading()).toBe(false);

      // Verify that retry with new transport succeeds and is not locked by the previous sync throw
      const dRetry = createDeferred<OpenNotificationResultDto>();
      const retryMock = vi.fn().mockReturnValue(dRetry.promise);

      const pRetry = store.open(target, 1, retryMock, vi.fn(), vi.fn());
      expect(retryMock).toHaveBeenCalledTimes(1);
      expect(store.selectedId()).toBe('sync-throw-id');
      expect(store.detailState()).toBe('loading');

      dRetry.resolve({
        id: 'sync-throw-id',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcome2 = await pRetry;
      expect(outcome2).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(store.detailState()).toBe('unavailable');
    });

    it('manages pending clearSelection and re-opening the same ID with exact Promise reuse', async () => {
      const { store } = getContext();
      const d = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValue(d.promise);

      const target: NotificationOpenTarget = {
        id: 'pending-clear-id',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-clear',
      };

      const onConfirmRead = vi.fn();
      const p1 = store.open(target, 1, transportMock, onConfirmRead, vi.fn());
      expect(store.selectedId()).toBe('pending-clear-id');
      expect(store.openLoading()).toBe(true);

      // User calls clearSelection while request is in-flight
      store.clearSelection();
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');

      // User re-opens the same ID before resolution
      const p2 = store.open(target, 1, transportMock, onConfirmRead, vi.fn());
      expect(p2).toBe(p1);
      expect(transportMock).toHaveBeenCalledTimes(1); // No redundant POST!
      expect(store.selectedId()).toBe('pending-clear-id');
      expect(store.detailState()).toBe('loading');

      d.resolve({
        id: 'pending-clear-id',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcome = await p2;
      expect(outcome).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(store.selectedId()).toBe('pending-clear-id');
      expect(onConfirmRead).toHaveBeenCalledWith('pending-clear-id', true);
    });

    it('discards selection resolution when clearSelection is called and not re-selected, yet acknowledges read', async () => {
      const { store } = getContext();
      const d = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValue(d.promise);

      const target: NotificationOpenTarget = {
        id: 'clear-no-reselect',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-clear-2',
      };

      const onConfirmRead = vi.fn();
      const p = store.open(target, 1, transportMock, onConfirmRead, vi.fn());

      store.clearSelection();
      expect(store.selectedId()).toBeNull();

      d.resolve({
        id: 'clear-no-reselect',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcome = await p;
      expect(outcome).toStrictEqual({ kind: 'discarded' });
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      // Read acknowledgement is still reported for valid context
      expect(onConfirmRead).toHaveBeenCalledWith('clear-no-reselect', true);
    });

    it('isolates flights across auth context changes: old flight completion does not delete new same-ID flight', async () => {
      const { sessionEpochSignal, store } = getContext();
      const dOld = createDeferred<OpenNotificationResultDto>();
      const dNew = createDeferred<OpenNotificationResultDto>();

      const transportMock = vi.fn().mockImplementation(() => {
        return transportMock.mock.calls.length === 1 ? dOld.promise : dNew.promise;
      });

      const target: NotificationOpenTarget = {
        id: 'ctx-item',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-ctx',
      };

      // 1. Open in context 1
      const pOld = store.open(target, 1, transportMock, vi.fn(), vi.fn());
      expect(store.selectedId()).toBe('ctx-item');

      // 2. Auth context changes (session epoch increments)
      sessionEpochSignal.set(2);
      expect(store.selectedId()).toBeNull();

      // 3. Open same ID in context 2
      const pNew = store.open(target, 2, transportMock, vi.fn(), vi.fn());
      expect(pNew).not.toBe(pOld);
      expect(store.selectedId()).toBe('ctx-item');
      expect(store.openLoading()).toBe(true);

      // 4. Old flight completes from context 1
      dOld.resolve({
        id: 'ctx-item',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcomeOld = await pOld;
      expect(outcomeOld).toStrictEqual({ kind: 'discarded' });

      // Crucial: Old flight finally must NOT have deleted new flight in context 2!
      expect(store.selectedId()).toBe('ctx-item');
      expect(store.openLoading()).toBe(true);

      // 5. New flight completes
      dNew.resolve({
        id: 'ctx-item',
        isRead: true,
        targetAvailability: 'Unavailable',
        target: null,
      });

      const outcomeNew = await pNew;
      expect(outcomeNew).toStrictEqual({ kind: 'success', isRead: true, target: null });
      expect(store.selectedId()).toBe('ctx-item');
      expect(store.detailState()).toBe('unavailable');
    });

    it('R2-A: preserves observable state on destroy without snapshot writes; pending loading remains loading immediately and after late success', async () => {
      const { store } = getContext();
      const dSuccess = createDeferred<OpenNotificationResultDto>();
      const targetSuccess: NotificationOpenTarget = {
        id: 'destroy-success',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-dest-1',
      };

      const onConfirmedRead = vi.fn();
      const onMembershipConfirmed = vi.fn();

      let targetPropertiesAccessed: string[] = [];
      const createProxyTarget = () =>
        new Proxy(
          {
            recordId: 'task-dest-1',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Task Title',
            careTask: createCareTaskBranch('task-dest-1', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Task Title',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                targetPropertiesAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        );

      const pSuccess = store.open(
        targetSuccess,
        1,
        () => dSuccess.promise,
        onConfirmedRead,
        onMembershipConfirmed,
      );

      // 1. Capture all 5 public selectors before destroy
      const preSelectedId = store.selectedId();
      const preDetailState = store.detailState();
      const preSafeDetail = store.safeDetail();
      const preOpenError = store.openError();
      const preOpenLoading = store.openLoading();

      expect(preSelectedId).toBe('destroy-success');
      expect(preDetailState).toBe('loading');
      expect(preSafeDetail).toBeNull();
      expect(preOpenError).toBeNull();
      expect(preOpenLoading).toBe(true);

      // 2. Destroy store (first destroy)
      store.ngOnDestroy();

      // State is preserved immediately after destroy; pending loading remains loading!
      expect(store.selectedId()).toBe(preSelectedId);
      expect(store.detailState()).toBe(preDetailState);
      expect(store.safeDetail()).toBe(preSafeDetail);
      expect(store.openError()).toBe(preOpenError);
      expect(store.openLoading()).toBe(preOpenLoading);

      // 3. Repeated destroy is idempotent and preserves observable state
      store.ngOnDestroy();
      expect(store.selectedId()).toBe(preSelectedId);
      expect(store.detailState()).toBe(preDetailState);
      expect(store.safeDetail()).toBe(preSafeDetail);
      expect(store.openError()).toBe(preOpenError);
      expect(store.openLoading()).toBe(preOpenLoading);

      // 4. Resolve late success after destroy
      targetPropertiesAccessed = [];
      dSuccess.resolve({
        id: 'destroy-success',
        isRead: true,
        targetAvailability: 'Available',
        target: createProxyTarget(),
      });

      const outcome = await pSuccess;
      expect(outcome).toStrictEqual({ kind: 'discarded' });

      // Callbacks suppressed:
      expect(onConfirmedRead).not.toHaveBeenCalled();
      expect(onMembershipConfirmed).not.toHaveBeenCalled();

      // Private resolver NOT touched on destroyed store:
      expect(targetPropertiesAccessed.length).toBe(0);

      // Selectors still retain their exact pre-destroy state (no snapshot write occurred):
      expect(store.selectedId()).toBe(preSelectedId);
      expect(store.detailState()).toBe(preDetailState);
      expect(store.safeDetail()).toBe(preSafeDetail);
      expect(store.openError()).toBe(preOpenError);
      expect(store.openLoading()).toBe(preOpenLoading);
    });

    it('R2-A: preserves observable state on destroy without snapshot writes; pending loading remains loading immediately and after late error', async () => {
      const { store } = getContext();
      const dError = createDeferred<OpenNotificationResultDto>();
      const targetError: NotificationOpenTarget = {
        id: 'destroy-err',
        isRead: false,
        referenceRecordType: null,
        referenceRecordId: null,
      };

      let errorPropertiesAccessed: string[] = [];
      const createProxyError = () =>
        new Proxy(new Error('fail post destroy'), {
          get(target, prop, receiver) {
            if (typeof prop === 'string') {
              errorPropertiesAccessed.push(prop);
            }
            return Reflect.get(target, prop, receiver);
          },
        });

      const pError = store.open(targetError, 1, () => dError.promise, vi.fn(), vi.fn());

      // Capture all 5 public selectors before destroy
      const preSelectedId = store.selectedId();
      const preDetailState = store.detailState();
      const preSafeDetail = store.safeDetail();
      const preOpenError = store.openError();
      const preOpenLoading = store.openLoading();

      expect(preSelectedId).toBe('destroy-err');
      expect(preDetailState).toBe('loading');

      store.ngOnDestroy();
      store.ngOnDestroy(); // Repeated destroy

      expect(store.selectedId()).toBe(preSelectedId);
      expect(store.detailState()).toBe(preDetailState);
      expect(store.safeDetail()).toBe(preSafeDetail);
      expect(store.openError()).toBe(preOpenError);
      expect(store.openLoading()).toBe(preOpenLoading);

      errorPropertiesAccessed = [];
      dError.reject(createProxyError());
      const outcome = await pError;
      expect(outcome).toStrictEqual({ kind: 'discarded' });

      // Raw normalizer was suppressed:
      expect(errorPropertiesAccessed.length).toBe(0);

      // Selectors still retain exact pre-destroy state:
      expect(store.selectedId()).toBe(preSelectedId);
      expect(store.detailState()).toBe(preDetailState);
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(true);
    });

    it('R2-A: retains already-available detail through first and repeated destroy, while clearSelection explicitly resets to idle', async () => {
      const { store } = getContext();
      const target: NotificationOpenTarget = {
        id: 'detail-retention',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-retain',
      };

      const d = createDeferred<OpenNotificationResultDto>();
      const p = store.open(target, 1, () => d.promise, vi.fn(), vi.fn());

      d.resolve({
        id: 'detail-retention',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-retain',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Retain Task',
          careTask: createCareTaskBranch('task-retain', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Retain Task',
            totalLaborCost: 100000,
          }),
        },
      });

      const outcome = await p;
      expect(outcome.kind).toBe('success');
      expect(store.selectedId()).toBe('detail-retention');
      expect(store.detailState()).toBe('available');
      const safeDetailRef = store.safeDetail();
      expect(safeDetailRef).not.toBeNull();

      // First destroy retains detail
      store.ngOnDestroy();
      expect(store.selectedId()).toBe('detail-retention');
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()).toBe(safeDetailRef); // Reference equality!

      // Repeated destroy retains detail
      store.ngOnDestroy();
      expect(store.selectedId()).toBe('detail-retention');
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()).toBe(safeDetailRef);

      // Contrast with clearSelection() on an active selection which explicitly resets to idle
      const activeStore = TestBed.runInInjectionContext(() => new NotificationsOpenStore());
      const dActive = createDeferred<OpenNotificationResultDto>();
      const pActive = activeStore.open(target, 1, () => dActive.promise, vi.fn(), vi.fn());
      dActive.resolve({
        id: 'detail-retention',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-retain',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Retain Task',
          careTask: createCareTaskBranch('task-retain', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Retain Task',
            totalLaborCost: 100000,
          }),
        },
      });
      await pActive;
      expect(activeStore.detailState()).toBe('available');
      activeStore.clearSelection();
      expect(activeStore.selectedId()).toBeNull();
      expect(activeStore.detailState()).toBe('idle');
      expect(activeStore.safeDetail()).toBeNull();
    });

    it('suppresses error normalization on stale flight using Proxy rawerror witness', async () => {
      const { store } = getContext();
      let accessedProperties: string[] = [];
      const createProxyError = () =>
        new Proxy(new Error('proxy failure'), {
          get(target, prop, receiver) {
            if (typeof prop === 'string') {
              accessedProperties.push(prop);
            }
            return Reflect.get(target, prop, receiver);
          },
        });

      const d1 = createDeferred<OpenNotificationResultDto>();
      const d2 = createDeferred<OpenNotificationResultDto>();

      const target1: NotificationOpenTarget = {
        id: 'stale-witness-1',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-1',
      };
      const target2: NotificationOpenTarget = {
        id: 'live-witness-2',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'ct-2',
      };

      // 1. Open target1, then select target2 making target1 stale
      const p1 = store.open(target1, 1, () => d1.promise, vi.fn(), vi.fn());
      store.open(target2, 1, () => d2.promise, vi.fn(), vi.fn());

      // 2. Reject stale flight target1 with proxy error
      accessedProperties = [];
      d1.reject(createProxyError());
      const outcome1 = await p1;

      expect(outcome1).toStrictEqual({ kind: 'discarded' });
      // Normalizer was suppressed: no error properties inspected!
      expect(accessedProperties.length).toBe(0);

      // 3. Reject active flight target2: positive witness proves normalizer is invoked
      accessedProperties = [];
      d2.reject(createProxyError());
      const outcome2 = await store.open(target2, 1, () => d2.promise, vi.fn(), vi.fn());

      expect(outcome2.kind).toBe('error');
      // Normalizer read error properties
      expect(accessedProperties.length).toBeGreaterThan(0);
    });

    it('ensures targetCopy snapshot is immutable against external caller mutation', async () => {
      const { store } = getContext();
      const target: {
        id: string;
        isRead: boolean;
        referenceRecordType: string | null;
        referenceRecordId: string | null;
      } = {
        id: 'immutable-id',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-original',
      };

      const d = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValue(d.promise);

      const p = store.open(target, 1, transportMock, vi.fn(), vi.fn());

      // Caller mutates the original object
      target.id = 'tampered-id';
      target.referenceRecordType = 'Malicious';

      expect(store.selectedId()).toBe('immutable-id');
      expect(transportMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'immutable-id',
          referenceRecordType: 'CareTask',
        }),
      );

      d.resolve({
        id: 'immutable-id',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-original',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Care Task Original',
          careTask: createCareTaskBranch('task-original', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Care Task Original',
            totalLaborCost: 100000,
          }),
        },
      });

      const outcome = await p;
      expect(outcome.kind).toBe('success');
      expect(store.safeDetail()?.recordId).toBe('task-original');
    });

    it('clears previous safeDetail to null synchronously when opening a new notification', async () => {
      const { store } = getContext();
      const target1: NotificationOpenTarget = {
        id: 'first-notif',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'task-first',
      };

      const d1 = createDeferred<OpenNotificationResultDto>();
      const p1 = store.open(target1, 1, () => d1.promise, vi.fn(), vi.fn());

      d1.resolve({
        id: 'first-notif',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-first',
          recordType: 'CareTask',
          status: 'Done',
          title: 'First Task',
          careTask: createCareTaskBranch('task-first', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'First Task',
            totalLaborCost: 100000,
          }),
        },
      });

      await p1;
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()?.recordId).toBe('task-first');

      // Now open second item
      const d2 = createDeferred<OpenNotificationResultDto>();
      store.open(
        {
          id: 'second-notif',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-second',
        },
        1,
        () => d2.promise,
        vi.fn(),
        vi.fn(),
      );

      // Synchronously, before d2 settles:
      expect(store.selectedId()).toBe('second-notif');
      expect(store.detailState()).toBe('loading');
      expect(store.safeDetail()).toBeNull(); // Cleared synchronously!

      d2.resolve({
        id: 'second-notif',
        isRead: false,
        targetAvailability: 'Unavailable',
        target: null,
      });
      await new Promise((r) => setTimeout(r, 0));
    });

    it('R3-2: positive available detail resets on anonymous transition and does not reappear on return with same role/epoch', async () => {
      const { sessionStateSignal, roleSignal, sessionEpochSignal, store } = getContext();
      // 1. Setup authenticated with OrchardOwner and epoch 1
      sessionStateSignal.set('authenticated');
      roleSignal.set('OrchardOwner');
      sessionEpochSignal.set(1);

      // 2. Open notification to achieve positive 'available' detailState
      const d = createDeferred<OpenNotificationResultDto>();
      const p = store.open(
        {
          id: 'pos-detail-item',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-101',
        },
        1,
        () => d.promise,
        vi.fn(),
        vi.fn(),
      );

      d.resolve({
        id: 'pos-detail-item',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'task-101',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Care Task 101',
          careTask: createCareTaskBranch('task-101', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 0,
            priority: 'Medium',
            status: 'Done',
            taskName: 'Care Task 101',
            totalLaborCost: 50000,
          }),
        },
      });

      const outcome = await p;
      expect(outcome.kind).toBe('success');

      // Assert positive setup
      expect(store.selectedId()).toBe('pos-detail-item');
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()?.recordId).toBe('task-101');
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 3. Observed anonymous transition (session state alone changed)
      sessionStateSignal.set('anonymous');
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 4. Return authenticated with the SAME original role and epoch
      sessionStateSignal.set('authenticated');
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('R3-2: positive normalized error resets on anonymous transition and does not reappear on return with same role/epoch', async () => {
      const { sessionStateSignal, roleSignal, sessionEpochSignal, store } = getContext();
      // 1. Setup authenticated with OrchardOwner and epoch 1
      sessionStateSignal.set('authenticated');
      roleSignal.set('OrchardOwner');
      sessionEpochSignal.set(1);

      // 2. Open notification and reject to achieve positive 'error' detailState
      const d = createDeferred<OpenNotificationResultDto>();
      const p = store.open(
        {
          id: 'pos-err-item',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-err',
        },
        1,
        () => d.promise,
        vi.fn(),
        vi.fn(),
      );

      d.reject(new Error('simulated network failure'));

      const outcome = await p;
      expect(outcome.kind).toBe('error');

      // Assert positive error setup
      expect(store.selectedId()).toBe('pos-err-item');
      expect(store.detailState()).toBe('error');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).not.toBeNull();
      expect(store.openLoading()).toBe(false);

      // 3. Observed anonymous transition
      sessionStateSignal.set('anonymous');
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 4. Return authenticated with the SAME original role and epoch
      sessionStateSignal.set('authenticated');
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('R2-D: duplicate same-ID rebind with conflicting reference metadata retains ORIGINAL target', async () => {
      const { store } = getContext();
      const d = createDeferred<OpenNotificationResultDto>();
      const transportMock = vi.fn().mockReturnValue(d.promise);

      const target1: NotificationOpenTarget = {
        id: 'dup-id',
        isRead: false,
        referenceRecordType: 'CareTask',
        referenceRecordId: 'orig-task-id',
      };

      const target2: NotificationOpenTarget = {
        id: 'dup-id',
        isRead: true,
        referenceRecordType: 'ConflictingHarvest',
        referenceRecordId: 'conflict-id',
      };

      // 1. First open with target1
      const p1 = store.open(target1, 1, transportMock, vi.fn(), vi.fn());

      // 2. Duplicate open with same ID but conflicting reference metadata
      const p2 = store.open(target2, 1, transportMock, vi.fn(), vi.fn());

      // Shared in-flight promise reused
      expect(p2).toBe(p1);
      // Transport only invoked ONCE with ORIGINAL target1
      expect(transportMock).toHaveBeenCalledTimes(1);
      expect(transportMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'dup-id',
          referenceRecordType: 'CareTask',
          referenceRecordId: 'orig-task-id',
        }),
      );

      d.resolve({
        id: 'dup-id',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'orig-task-id',
          recordType: 'CareTask',
          status: 'Done',
          title: 'Original Task',
          careTask: createCareTaskBranch('orig-task-id', {
            executionDate: '2026-11-10T08:00:00Z',
            materialsCount: 1,
            priority: 'High',
            status: 'Done',
            taskName: 'Original Task',
            totalLaborCost: 100000,
          }),
        },
      });

      const outcome = await p1;
      expect(outcome.kind).toBe('success');
      // Resolved detail matches ORIGINAL recordType 'CareTask', not ConflictingHarvest
      expect(store.safeDetail()?.recordId).toBe('orig-task-id');
      expect(store.safeDetail()?.recordType).toBe('CareTask');
    });

    it('R3-3: positive controls confirm normal flights inspect target on success and normalize error on failure', async () => {
      const { store } = getContext();
      // 1. Positive control for success: normal authenticated flight accesses target properties and acknowledges read
      const dNormal = createDeferred<OpenNotificationResultDto>();
      const normalPropsAccessed: string[] = [];
      const onConfirmedReadNormal = vi.fn();

      const pNormal = store.open(
        {
          id: 'pos-control',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-pos',
        },
        1,
        () => dNormal.promise,
        onConfirmedReadNormal,
        vi.fn(),
      );

      dNormal.resolve({
        id: 'pos-control',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'task-pos',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Pos Task',
            careTask: createCareTaskBranch('task-pos', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Pos Task',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                normalPropsAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcomeSuccess = await pNormal;
      expect(outcomeSuccess.kind).toBe('success');
      expect(onConfirmedReadNormal).toHaveBeenCalledWith('pos-control', true);
      expect(normalPropsAccessed.length).toBeGreaterThan(0);
      expect(store.detailState()).toBe('available');
      expect(store.safeDetail()?.recordId).toBe('task-pos');

      // 2. Positive control for raw-error: normal authenticated flight normalizes error and inspects error properties
      const dErrNormal = createDeferred<OpenNotificationResultDto>();
      const normalErrPropsAccessed: string[] = [];

      const pErrNormal = store.open(
        {
          id: 'pos-err-control',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-err-pos',
        },
        1,
        () => dErrNormal.promise,
        vi.fn(),
        vi.fn(),
      );

      const rawErrorNormal = new Proxy(new Error('normal network failure'), {
        get(target, prop, receiver) {
          if (typeof prop === 'string') {
            normalErrPropsAccessed.push(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      dErrNormal.reject(rawErrorNormal);

      const outcomeErr = await pErrNormal;
      expect(outcomeErr.kind).toBe('error');
      expect(normalErrPropsAccessed.length).toBeGreaterThan(0);
      expect(store.detailState()).toBe('error');
      expect(store.openError()).not.toBeNull();
    });

    it('R3-3: pending POST session epoch change suppresses callbacks and private target/error inspection', async () => {
      const { sessionEpochSignal, store } = getContext();
      // 1. Pending POST + epoch change + success settlement
      const dSuccess = createDeferred<OpenNotificationResultDto>();
      const stalePropsAccessed: string[] = [];
      const onConfirmedReadSuccess = vi.fn();
      const onMembershipSuccess = vi.fn();

      const pSuccess = store.open(
        {
          id: 'stale-epoch-item-success',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-stale-1',
        },
        1,
        () => dSuccess.promise,
        onConfirmedReadSuccess,
        onMembershipSuccess,
      );

      sessionEpochSignal.set(2);

      dSuccess.resolve({
        id: 'stale-epoch-item-success',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'task-stale-1',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Stale Task 1',
            careTask: createCareTaskBranch('task-stale-1', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Stale Task 1',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                stalePropsAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcomeSuccess = await pSuccess;
      expect(outcomeSuccess).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadSuccess).not.toHaveBeenCalled();
      expect(onMembershipSuccess).not.toHaveBeenCalled();
      expect(stalePropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 2. Pending POST + epoch change + raw-error settlement
      const dError = createDeferred<OpenNotificationResultDto>();
      const staleErrorPropsAccessed: string[] = [];
      const onConfirmedReadErr = vi.fn();
      const onMembershipErr = vi.fn();

      const pError = store.open(
        {
          id: 'stale-epoch-item-error',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-stale-2',
        },
        2,
        () => dError.promise,
        onConfirmedReadErr,
        onMembershipErr,
      );

      sessionEpochSignal.set(3);

      const rawErrorEpoch = new Proxy(new Error('stale network error'), {
        get(target, prop, receiver) {
          if (typeof prop === 'string') {
            staleErrorPropsAccessed.push(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      dError.reject(rawErrorEpoch);

      const outcomeError = await pError;
      expect(outcomeError).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadErr).not.toHaveBeenCalled();
      expect(onMembershipErr).not.toHaveBeenCalled();
      expect(staleErrorPropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('R3-3: pending POST session state change to anonymous suppresses callbacks and private target/error inspection', async () => {
      const { sessionStateSignal, store } = getContext();
      // 1. Pending POST + state change to anonymous + success settlement
      const dSuccess = createDeferred<OpenNotificationResultDto>();
      const stalePropsAccessed: string[] = [];
      const onConfirmedReadSuccess = vi.fn();
      const onMembershipSuccess = vi.fn();

      const pSuccess = store.open(
        {
          id: 'stale-state-item-success',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-state-1',
        },
        1,
        () => dSuccess.promise,
        onConfirmedReadSuccess,
        onMembershipSuccess,
      );

      sessionStateSignal.set('anonymous');

      dSuccess.resolve({
        id: 'stale-state-item-success',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'task-state-1',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Stale State Task 1',
            careTask: createCareTaskBranch('task-state-1', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Stale State Task 1',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                stalePropsAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcomeSuccess = await pSuccess;
      expect(outcomeSuccess).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadSuccess).not.toHaveBeenCalled();
      expect(onMembershipSuccess).not.toHaveBeenCalled();
      expect(stalePropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 2. Pending POST + state change to anonymous + raw-error settlement
      sessionStateSignal.set('authenticated');
      const dError = createDeferred<OpenNotificationResultDto>();
      const staleErrorPropsAccessed: string[] = [];
      const onConfirmedReadErr = vi.fn();
      const onMembershipErr = vi.fn();

      const pError = store.open(
        {
          id: 'stale-state-item-error',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-state-2',
        },
        1,
        () => dError.promise,
        onConfirmedReadErr,
        onMembershipErr,
      );

      sessionStateSignal.set('anonymous');

      const rawErrorState = new Proxy(new Error('anonymous transition error'), {
        get(target, prop, receiver) {
          if (typeof prop === 'string') {
            staleErrorPropsAccessed.push(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      dError.reject(rawErrorState);

      const outcomeError = await pError;
      expect(outcomeError).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadErr).not.toHaveBeenCalled();
      expect(onMembershipErr).not.toHaveBeenCalled();
      expect(staleErrorPropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('R3-3: pending POST role transition between valid roles suppresses callbacks and private target/error inspection', async () => {
      const { sessionStateSignal, roleSignal, store } = getContext();
      // 1. Pending POST + role change (OrchardOwner -> CooperativeRepresentative) + success settlement
      sessionStateSignal.set('authenticated');
      roleSignal.set('OrchardOwner');

      const dSuccess = createDeferred<OpenNotificationResultDto>();
      const stalePropsAccessed: string[] = [];
      const onConfirmedReadSuccess = vi.fn();
      const onMembershipSuccess = vi.fn();

      const pSuccess = store.open(
        {
          id: 'stale-role-item-success',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-role-1',
        },
        1,
        () => dSuccess.promise,
        onConfirmedReadSuccess,
        onMembershipSuccess,
      );

      // Transition to another valid role
      roleSignal.set('CooperativeRepresentative');

      dSuccess.resolve({
        id: 'stale-role-item-success',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'task-role-1',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Stale Role Task 1',
            careTask: createCareTaskBranch('task-role-1', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Stale Role Task 1',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                stalePropsAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcomeSuccess = await pSuccess;
      expect(outcomeSuccess).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadSuccess).not.toHaveBeenCalled();
      expect(onMembershipSuccess).not.toHaveBeenCalled();
      expect(stalePropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);

      // 2. Pending POST + role change + raw-error settlement
      roleSignal.set('OrchardOwner');
      const dError = createDeferred<OpenNotificationResultDto>();
      const staleErrorPropsAccessed: string[] = [];
      const onConfirmedReadErr = vi.fn();
      const onMembershipErr = vi.fn();

      const pError = store.open(
        {
          id: 'stale-role-item-error',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-role-2',
        },
        1,
        () => dError.promise,
        onConfirmedReadErr,
        onMembershipErr,
      );

      roleSignal.set('CooperativeRepresentative');

      const rawErrorRole = new Proxy(new Error('role transition error'), {
        get(target, prop, receiver) {
          if (typeof prop === 'string') {
            staleErrorPropsAccessed.push(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      dError.reject(rawErrorRole);

      const outcomeError = await pError;
      expect(outcomeError).toStrictEqual({ kind: 'discarded' });
      expect(onConfirmedReadErr).not.toHaveBeenCalled();
      expect(onMembershipErr).not.toHaveBeenCalled();
      expect(staleErrorPropsAccessed.length).toBe(0);
      expect(store.selectedId()).toBeNull();
      expect(store.detailState()).toBe('idle');
      expect(store.safeDetail()).toBeNull();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
    });

    it('R2-D: stale success flight suppresses private target access while preserving valid read acknowledgement', async () => {
      const { store } = getContext();
      const d1 = createDeferred<OpenNotificationResultDto>();
      const d2 = createDeferred<OpenNotificationResultDto>();

      const onConfirmedRead1 = vi.fn();
      const onConfirmedRead2 = vi.fn();

      const target1PropsAccessed: string[] = [];

      // 1. Dispatch flight 1
      const p1 = store.open(
        {
          id: 'item-stale-select',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-1',
        },
        1,
        () => d1.promise,
        onConfirmedRead1,
        vi.fn(),
      );

      // 2. User immediately selects item 2, making flight 1 a stale selection
      store.open(
        {
          id: 'item-active-select',
          isRead: false,
          referenceRecordType: 'CareTask',
          referenceRecordId: 'task-2',
        },
        1,
        () => d2.promise,
        onConfirmedRead2,
        vi.fn(),
      );

      expect(store.selectedId()).toBe('item-active-select');

      // 3. Flight 1 resolves with Proxy target
      d1.resolve({
        id: 'item-stale-select',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'task-1',
            recordType: 'CareTask',
            status: 'Done',
            title: 'Task 1',
            careTask: createCareTaskBranch('task-1', {
              executionDate: '2026-11-10T08:00:00Z',
              materialsCount: 1,
              priority: 'High',
              status: 'Done',
              taskName: 'Task 1',
              totalLaborCost: 100000,
            }),
          },
          {
            get(target, prop, receiver) {
              if (typeof prop === 'string') {
                target1PropsAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcome1 = await p1;
      expect(outcome1).toStrictEqual({ kind: 'discarded' });
      // Valid read acknowledgement occurs for item 1
      expect(onConfirmedRead1).toHaveBeenCalledWith('item-stale-select', true);
      // But private target resolver was suppressed: target properties never accessed!
      expect(target1PropsAccessed.length).toBe(0);
      // Item 2 remains selected
      expect(store.selectedId()).toBe('item-active-select');
    });

    it('R2-D: OutputContract under CooperativeRepresentative has EXACT four-field payload and OrchardOwner denies before branch access', async () => {
      const { roleSignal, store } = getContext();
      // 1. CooperativeRepresentative permitted access
      roleSignal.set('CooperativeRepresentative');

      const dCoop = createDeferred<OpenNotificationResultDto>();
      const pCoop = store.open(
        {
          id: 'contract-notif',
          isRead: false,
          referenceRecordType: 'OutputContract',
          referenceRecordId: 'ctr-123',
        },
        1,
        () => dCoop.promise,
        vi.fn(),
        vi.fn(),
      );

      dCoop.resolve({
        id: 'contract-notif',
        isRead: true,
        targetAvailability: 'Available',
        target: {
          recordId: 'ctr-123',
          recordType: 'OutputContract',
          status: 'Active',
          title: 'Contract CTR-123',
          outputContract: {
            id: 'ctr-123',
            contractCode: 'CTR-123',
            deliveryDeadline: '2026-12-01T00:00:00Z',
            status: 'Signed',
            progress: { totalItemsCount: 2, fulfilledItemsCount: 1, items: [] },
          },
        },
      });

      const outcomeCoop = await pCoop;
      expect(outcomeCoop.kind).toBe('success');
      expect(store.detailState()).toBe('available');
      const safeDetail = store.safeDetail();
      expect(safeDetail?.recordType).toBe('OutputContract');
      if (safeDetail?.recordType === 'OutputContract') {
        const payload = safeDetail.payload;
        expect(payload).toBeDefined();
        // Exact safe metadata and server-provided item progress; no composite quantity.
        expect(Object.keys(payload).sort()).toEqual([
          'contractCode',
          'deliveryDeadline',
          'id',
          'progress',
          'status',
        ]);
        expect(payload.id).toBe('ctr-123');
        expect(payload.contractCode).toBe('CTR-123');
        expect(payload.deliveryDeadline).toBe('2026-12-01T00:00:00Z');
        expect(payload.status).toBe('Signed');
      }

      // 2. OrchardOwner role denied before branch access
      roleSignal.set('OrchardOwner');
      const dOwner = createDeferred<OpenNotificationResultDto>();
      const parentBranchAccessed: string[] = [];

      const pOwner = store.open(
        {
          id: 'contract-notif-owner',
          isRead: false,
          referenceRecordType: 'OutputContract',
          referenceRecordId: 'ctr-999',
        },
        1,
        () => dOwner.promise,
        vi.fn(),
        vi.fn(),
      );

      dOwner.resolve({
        id: 'contract-notif-owner',
        isRead: true,
        targetAvailability: 'Available',
        target: new Proxy(
          {
            recordId: 'ctr-999',
            recordType: 'OutputContract',
            status: 'Active',
            title: 'Contract 999',
            outputContract: {
              id: 'ctr-999',
              contractCode: 'CTR-999',
              deliveryDeadline: '2026-12-01T00:00:00Z',
              status: 'Draft',
              progress: { totalItemsCount: 1, fulfilledItemsCount: 0, items: [] },
            },
          },
          {
            get(target, prop, receiver) {
              if (prop === 'outputContract') {
                parentBranchAccessed.push(prop);
              }
              return Reflect.get(target, prop, receiver);
            },
          },
        ),
      });

      const outcomeOwner = await pOwner;
      expect(outcomeOwner.kind).toBe('success');
      // OrchardOwner is denied: detailState is unavailable, safeDetail is null!
      expect(store.detailState()).toBe('unavailable');
      expect(store.safeDetail()).toBeNull();
      // Owner denial witnesses NO branch access on the parent target envelope:
      expect(parentBranchAccessed.length).toBe(0);
    });

    it.each(['CooperativeRepresentative', 'OrchardOwner'])(
      'keeps commitment withdrawal read acknowledgement independent of role projection: %s',
      async (role) => {
        const { store, roleSignal } = getContext();
        roleSignal.set(role);
        const response: OpenNotificationResultDto = {
          id: 'commitment-notification',
          isRead: true,
          targetAvailability: 'Available',
          target: {
            recordId: 'commitment-1',
            recordType: 'OutputCommitment',
            title: 'Output commitment',
            status: 'Withdrawn',
            outputCommitment: {
              id: 'commitment-1',
              memberOrchardId: 'orchard-1',
              supplyRequestItemId: 'request-1',
              contractItemId: 'item-1',
              unitId: 'unit-1',
              committedQuantity: 15,
              commitmentDate: '2026-12-20',
              deletedAt: '2026-12-22T08:00:00Z',
            },
          },
        };
        const onRead = vi.fn();
        await store.open(
          {
            id: response.id,
            isRead: false,
            referenceRecordType: 'OutputCommitment',
            referenceRecordId: 'commitment-1',
          },
          1,
          () => Promise.resolve(response),
          onRead,
          vi.fn(),
        );
        expect(onRead).toHaveBeenCalledOnce();
        if (role === 'CooperativeRepresentative') {
          expect(store.detailState()).toBe('available');
          expect(store.safeDetail()?.recordType).toBe('OutputCommitment');
          expect(store.safeDetail()?.status).toBe('Withdrawn');
        } else {
          expect(store.detailState()).toBe('unavailable');
          expect(store.safeDetail()).toBeNull();
        }
      },
    );

    it('R2-D: null original reference metadata produces unavailable detail while preserving server isRead=false acknowledgement', async () => {
      const { store } = getContext();
      const dNull = createDeferred<OpenNotificationResultDto>();
      const onConfirmedRead = vi.fn();

      const pNull = store.open(
        {
          id: 'null-ref-item',
          isRead: false,
          referenceRecordType: null,
          referenceRecordId: null,
        },
        1,
        () => dNull.promise,
        onConfirmedRead,
        vi.fn(),
      );

      dNull.resolve({
        id: 'null-ref-item',
        isRead: false,
        targetAvailability: 'Available',
        target: null,
      });

      const outcome = await pNull;
      expect(outcome).toStrictEqual({ kind: 'success', isRead: false, target: null });
      // Preserves server isRead=false acknowledgement
      expect(onConfirmedRead).toHaveBeenCalledWith('null-ref-item', false);
      expect(store.selectedId()).toBe('null-ref-item');
      expect(store.detailState()).toBe('unavailable');
      expect(store.safeDetail()).toBeNull();
    });
  });
}
