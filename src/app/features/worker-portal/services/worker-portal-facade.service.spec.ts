import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/http/constants/http-error.constants';
import { firstValueFrom, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKER_PORTAL_POLL_INTERVAL_MS,
  WORKER_PORTAL_RECOVERY_STORAGE_KEY,
} from '../constants/worker-portal.constants';
import { WorkerPortalApiService, WorkerProjectionSafetyError } from './worker-portal-api.service';
import { WorkerPortalFacadeService } from './worker-portal-facade.service';
import { WorkerPortalSessionService } from './worker-portal-session.service';

/**
 * Encodes claims into a deterministic JWT token string for test fixtures.
 *
 * @param {Record<string, unknown>} payload - Claims payload.
 * @returns {string} JWT string.
 */
function encodeTestJwt(payload: Record<string, unknown>): string {
  const header = 'eyJhbGciOiJIUzI1NiJ9';
  const json = JSON.stringify(payload);
  const body = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

describe('WorkerPortalFacadeService', () => {
  let facade: WorkerPortalFacadeService;
  let session: WorkerPortalSessionService;
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;

  const taskId = '11111111-1111-4111-8111-111111111111';
  const requestId = '22222222-2222-4222-8222-222222222222';
  const sid = '33333333-3333-4333-8333-333333333333';
  const validRawToken = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE';

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    let blobSeq = 0;
    createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:wp-test-${++blobSeq}`);
    revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    let keySeq = 0;
    apiMock = {
      bootstrap: vi.fn(),
      joinTask: vi.fn(),
      createRejoinRequest: vi.fn(),
      getRejoinRequestStatus: vi.fn(),
      redeemRejoinRequest: vi.fn(),
      getTaskDetail: vi.fn().mockResolvedValue({
        body: {
          id: taskId,
          executionDate: '2026-11-27',
          notes: null,
          reworkReason: null,
          rowVersion: 'rv-1',
          startedAt: '2026-11-27T07:00:00Z',
          status: 'InProgress',
          target: {
            scope: 'Zone',
            zoneName: 'Zone A',
            rowName: null,
            plantCode: null,
            targetZoneId: 'z-1',
            targetRowId: null,
            targetPlantId: null,
          },
          taskType: 'RoutineCare',
          workInstructions: 'Water trees',
        },
        taskRowVersion: 'rv-1',
        historyRowVersion: null,
      }),
      getResources: vi.fn().mockResolvedValue({
        items: [],
        metadata: { pageNumber: 1, pageSize: 10, totalCount: 0, totalPages: 0 },
      }),
      getTargetPlants: vi.fn().mockResolvedValue({
        items: [],
        metadata: { pageNumber: 1, pageSize: 10, totalCount: 0, totalPages: 0 },
      }),
      getProgressUpdates: vi.fn().mockResolvedValue({
        items: [],
        metadata: { pageNumber: 1, pageSize: 10, totalCount: 0, totalPages: 0 },
      }),
      createProgressUpdate: vi.fn(),
      uploadPhoto: vi.fn(),
      getPhoto: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' })),
      completeTask: vi.fn(),
      getCurrentCompletion: vi.fn().mockRejectedValue(
        new HttpErrorResponse({
          status: 404,
          error: { status: 404, errorCode: API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound },
        }),
      ),
      getCurrentCompletionPhotos: vi.fn(),
      getCurrentCompletionTextChunks: vi.fn(),
      getCompletionHistory: vi.fn().mockResolvedValue({
        body: {
          items: [],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        taskRowVersion: null,
        historyRowVersion: 'hrv-1',
      }),
      getHistoryCompletionPhotos: vi.fn(),
      getHistoryCompletionTextChunks: vi.fn(),
      generateIdempotencyKey: vi.fn(() => `idem-key-${++keySeq}`),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: WorkerPortalApiService, useValue: apiMock }],
    });

    facade = TestBed.inject(WorkerPortalFacadeService);
    session = TestBed.inject(WorkerPortalSessionService);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
    if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
      window.history.replaceState(null, '', '/');
    }
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('transitions to CommitUnknown on 503 CommitAmbiguous during JoinTask without auto-retry or fake session upgrade', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const joinJwt = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValue({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-1',
    });

    await facade.bootstrapInvitation(validRawToken);
    expect(session.phase()).toBe('join');

    apiMock['joinTask'].mockRejectedValue(
      new HttpErrorResponse({
        status: 503,
        error: {
          status: 503,
          errorCode: API_ERROR_CODES.WorkerPortal_CommitAmbiguous,
          traceId: 'tr-amb',
        },
      }),
    );

    await facade.submitJoin('Nguyen Van A', '0901234567');
    expect(facade.joinCommitUnknown()?.mutation).toBe('join');
    expect(facade.joinCommitUnknown()?.traceId).toBe('tr-amb');
    expect(session.phase()).toBe('join');
    expect(apiMock['joinTask']).toHaveBeenCalledTimes(1);

    // Blind repeat submit while CommitUnknown is active stays blocked
    await facade.submitJoin('Nguyen Van A', '0901234567');
    expect(apiMock['joinTask']).toHaveBeenCalledTimes(1);
  });

  it('keeps assignment conflicts private across join, explicit rejoin and redeem', async () => {
    const assigned = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: 'WorkerPortal.TaskAlreadyAssigned', detail: 'private' },
    });
    const message =
      'This task is already assigned. Contact the orchard owner to check your access.';
    session.setWorkerJoinPrincipal({
      scheme: 'WorkerJoin',
      taskId,
      sid,
      generation: 2,
      accessToken: 'join-test',
      expiresAtMs: Date.now() + 300_000,
      admissionReceiptId: 'receipt',
    });
    apiMock['joinTask'].mockRejectedValueOnce(assigned);
    await facade.submitJoin('Worker', '0909');
    expect(facade.joinError()?.messageKey).toBe(message);
    expect(session.phase()).toBe('join');
    apiMock['createRejoinRequest'].mockRejectedValueOnce(assigned);
    await facade.submitJoin('Worker', '0909', true);
    expect(facade.joinError()?.messageKey).toBe(message);
    expect(session.phase()).toBe('join');
    session.setWorkerRecoveryPrincipal({
      scheme: 'WorkerRecovery',
      taskId,
      requestId,
      status: 'Pending',
      accessToken: 'recovery-test',
      expiresAtMs: Date.now() + 900_000,
      expiresAtIso: new Date(Date.now() + 900_000).toISOString(),
      admissionReceiptId: 'receipt',
    });
    apiMock['getRejoinRequestStatus'].mockResolvedValueOnce({ requestId, status: 'Approved' });
    apiMock['redeemRejoinRequest'].mockRejectedValueOnce(assigned);
    await facade.manualCheckRecoveryStatus();
    expect(facade.globalError()?.messageKey).toBe(message);
    expect(session.recoveryPrincipal()).toBeNull();
    expect(session.taskPrincipal()).toBeNull();
    await facade.manualCheckRecoveryStatus();
    expect(apiMock['redeemRejoinRequest']).toHaveBeenCalledTimes(1);
    expect(apiMock['getTaskDetail']).not.toHaveBeenCalled();
  });

  it('polls recovery every 5000ms, respects visibility pause & 429 cooldown, redeems single-flight once on Approved', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const joinJwt = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValue({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-1',
    });
    await facade.bootstrapInvitation(validRawToken);

    apiMock['joinTask'].mockResolvedValue({
      kind: 'recovery',
      recovery: {
        accessToken: 'rec-jwt',
        expiresAt: new Date(now + 900_000).toISOString(),
        pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
        requestId,
        status: 'Pending',
        tokenType: 'Bearer',
      },
    });
    await facade.submitJoin('Worker A', '0909');
    expect(session.phase()).toBe('recovery');

    // First poll hits 429 Retry-After: 10
    apiMock['getRejoinRequestStatus'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 429,
        headers: new HttpHeaders({ 'Retry-After': '10' }),
        error: { status: 429, errorCode: API_ERROR_CODES.Common_TooManyRequests },
      }),
    );
    await vi.advanceTimersByTimeAsync(WORKER_PORTAL_POLL_INTERVAL_MS);
    expect(facade.recoveryCooldownSeconds()).toBe(10);

    // Manual check blocked during cooldown
    await facade.manualCheckRecoveryStatus();
    expect(apiMock['getRejoinRequestStatus']).toHaveBeenCalledTimes(1);

    // Advance past cooldown -> next poll approves -> single-flight redeem
    apiMock['getRejoinRequestStatus'].mockResolvedValue({
      requestId,
      status: 'Approved',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    apiMock['redeemRejoinRequest'].mockResolvedValue({
      accessToken: 'task-jwt',
      expiresAt: new Date(now + 28_800_000).toISOString(),
      participantId: 'part-1',
      taskId,
      tokenType: 'Bearer',
      workerId: 'w-1',
    });

    const metadata = { pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 };
    apiMock['getCurrentCompletion'].mockResolvedValueOnce({
      body: null,
      historyRowVersion: 'history-2',
    });
    apiMock['getCompletionHistory'].mockResolvedValueOnce({
      body: {
        items: [
          {
            historyOrdinal: 1,
            completionNotes: { isNull: true, chunkCount: 0 },
            reworkReason: { isNull: false, chunkCount: 1 },
            photoCount: 0,
          },
        ],
        metadata,
      },
      historyRowVersion: 'history-2',
    });
    apiMock['getHistoryCompletionTextChunks'].mockResolvedValueOnce({
      body: { items: [{ chunkOrdinal: 0, text: 'Clear the remaining weeds' }], metadata },
      historyRowVersion: 'history-2',
    });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(apiMock['redeemRejoinRequest']).toHaveBeenCalledTimes(1);
    expect(session.phase()).toBe('task');
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
    await facade.openHistoryDetail(facade.historyItems()[0]);
    expect(facade.selectedHistoryDetail()?.reworkReasonText).toBe('Clear the remaining weeds');
    apiMock['uploadPhoto'].mockResolvedValueOnce({ id: 'new-proof' });
    await facade.addAndUploadPhotos([new File(['new'], 'updated.jpg', { type: 'image/jpeg' })]);
    apiMock['completeTask'].mockResolvedValueOnce({
      body: { id: taskId, status: 'Completed', rowVersion: 'rv-2' },
    });
    expect(await facade.submitCompleteTask('Reworked')).toBe(true);
    expect(apiMock['completeTask']).toHaveBeenCalledWith(taskId, {
      photoAttachmentIds: ['new-proof'],
      completionNotes: 'Reworked',
      rowVersion: 'rv-1',
    });
    expect(session.phase()).toBe('submitted');
  });

  it('pauses recovery polling while tab is hidden and schedules debounced poll upon returning visible', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const joinJwt = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValue({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-1',
    });
    await facade.bootstrapInvitation(validRawToken);

    apiMock['joinTask'].mockResolvedValue({
      kind: 'recovery',
      recovery: {
        accessToken: 'rec-jwt',
        expiresAt: new Date(now + 900_000).toISOString(),
        pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
        requestId,
        status: 'Pending',
        tokenType: 'Bearer',
      },
    });
    await facade.submitJoin('Worker B', '0908');

    const visGetter = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(WORKER_PORTAL_POLL_INTERVAL_MS * 2);
    expect(apiMock['getRejoinRequestStatus']).not.toHaveBeenCalled();
    expect(facade.recoveryPollingPausedReason()).toBe('hidden');

    apiMock['getRejoinRequestStatus'].mockResolvedValue({
      requestId,
      status: 'Pending',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    visGetter.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(400);
    expect(apiMock['getRejoinRequestStatus']).toHaveBeenCalledTimes(1);
    expect(facade.recoveryPollingPausedReason()).toBeNull();
    visGetter.mockRestore();
  });

  it('preserves Idempotency-Key across photo CommitUnknown retry and rotates key on 410 LeaseExpired', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    await facade.loadWorkspace();

    const file = new File([new Uint8Array([1, 2, 3])], 'proof.jpg', { type: 'image/jpeg' });
    apiMock['uploadPhoto'].mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));

    await facade.addAndUploadPhotos([file]);
    expect(facade.photoQueue()).toHaveLength(1);
    const itemAfter504 = facade.photoQueue()[0];
    expect(itemAfter504.status).toBe('commitUnknown');
    expect(itemAfter504.idempotencyKey).toBe('idem-key-1');

    // Retry after 504 preserves exact Idempotency-Key; return 410 LeaseExpired which rotates to key-2
    apiMock['uploadPhoto'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 410,
        error: { status: 410, errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired },
      }),
    );
    await facade.retryPhotoUpload(itemAfter504.clientId);
    expect(apiMock['uploadPhoto']).toHaveBeenNthCalledWith(2, taskId, file, 'idem-key-1');
    expect(facade.photoQueue()[0].status).toBe('error');
    expect(facade.photoQueue()[0].idempotencyKey).toBe('idem-key-2');
  });

  it('assembles UC-062 chunked completion text and auto-reloads from page 1 on 409 ConcurrencyConflict', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    // 1st attempt: page 2 triggers 409 ConcurrencyConflict -> clears stale rowVersion and reloads page 1
    apiMock['getCompletionHistory']
      .mockResolvedValueOnce({
        body: {
          items: [
            {
              completedAt: '2026-11-27T08:00:00Z',
              completedByWorkerId: 'w-1',
              completionNotes: { isNull: false, chunkCount: 2 },
              historyOrdinal: 1,
              photoCount: 0,
              reworkReason: { isNull: true, chunkCount: 0 },
              reworkRequestedAt: null,
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 15,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false,
          },
        },
        taskRowVersion: null,
        historyRowVersion: 'hrv-stale',
      })
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 409,
          error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
        }),
      )
      .mockResolvedValueOnce({
        body: {
          items: [
            {
              completedAt: '2026-11-27T09:00:00Z',
              completedByWorkerId: 'w-1',
              completionNotes: { isNull: false, chunkCount: 2 },
              historyOrdinal: 2,
              photoCount: 0,
              reworkReason: { isNull: true, chunkCount: 0 },
              reworkRequestedAt: null,
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 10,
            totalCount: 16,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false,
          },
        },
        taskRowVersion: null,
        historyRowVersion: 'hrv-fresh',
      });

    await facade.loadCompletionHistoryPage(1);
    expect(facade.historyRowVersion()).toBe('hrv-stale');

    await facade.loadCompletionHistoryPage(2);
    expect(apiMock['getCompletionHistory']).toHaveBeenNthCalledWith(3, taskId, 1, 12, undefined);
    expect(facade.historyRowVersion()).toBe('hrv-fresh');

    // Open history detail -> reads text chunks in ordinal order without invoking reworkReason (isNull=true)
    apiMock['getHistoryCompletionTextChunks'].mockResolvedValue({
      body: {
        items: [
          { chunkOrdinal: 1, text: ' world' },
          { chunkOrdinal: 0, text: 'Hello' },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 50,
          totalCount: 2,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-fresh',
    });

    await facade.openHistoryDetail(facade.historyItems()[0]);
    expect(apiMock['getHistoryCompletionTextChunks']).toHaveBeenCalledTimes(1);
    expect(facade.selectedHistoryDetail()?.completionNotesText).toBe('Hello world');
    expect(facade.selectedHistoryDetail()?.reworkReasonText).toBeNull();
  });

  it('defers browser-return reads during write recovery and retries only the requested history page', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-fixture',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    facade.progressConflictKey.set('Review the progress conflict.');
    await facade.readTaskOnReturn(true);
    expect(apiMock['getTaskDetail']).not.toHaveBeenCalled();
    expect(apiMock['getCompletionHistory']).not.toHaveBeenCalled();
    expect(facade.progressConflictKey()).toBe('Review the progress conflict.');

    facade.progressConflictKey.set(null);
    facade.completeSubmitting.set(true);
    await facade.readTaskOnReturn(false);
    expect(apiMock['getTaskDetail']).not.toHaveBeenCalled();
    facade.completeSubmitting.set(false);

    facade.historyRowVersion.set('history-1');
    apiMock['getCompletionHistory']
      .mockRejectedValueOnce(
        new HttpErrorResponse({ status: 503, error: { traceId: 'history-read-failure' } }),
      )
      .mockResolvedValueOnce({
        body: {
          items: [],
          metadata: {
            pageNumber: 2,
            pageSize: 12,
            totalCount: 12,
            totalPages: 1,
            hasPreviousPage: true,
            hasNextPage: false,
          },
        },
        taskRowVersion: null,
        historyRowVersion: 'history-1',
      });

    await facade.loadCompletionHistoryPage(2);
    expect(facade.historyError()?.traceId).toBe('history-read-failure');
    await facade.retryHistoryRead();
    expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(2);
    expect(apiMock['getCompletionHistory']).toHaveBeenLastCalledWith(
      taskId,
      2,
      expect.any(Number),
      'history-1',
    );
    expect(apiMock['getCurrentCompletion']).not.toHaveBeenCalled();
    expect(facade.historyError()).toBeNull();

    const returnRead = facade.readTaskOnReturn(false);
    await Promise.all([returnRead, facade.readTaskOnReturn(false)]);
    expect(apiMock['getTaskDetail']).toHaveBeenCalledExactlyOnceWith(taskId);
    expect(apiMock['createProgressUpdate']).not.toHaveBeenCalled();
    expect(apiMock['completeTask']).not.toHaveBeenCalled();
  });

  it('drops stale async task responses when session resets mid-flight (FE-WP-014)', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    const deferred: { resolve: (val: unknown) => void } = {
      resolve: () => undefined,
    };
    apiMock['getTaskDetail'].mockReturnValue(
      new Promise((resolve) => {
        deferred.resolve = resolve;
      }),
    );

    const refreshPromise = facade.refreshTaskDetail();
    facade.exitPortal();
    deferred.resolve({
      body: {
        id: taskId,
        executionDate: '2026-11-27',
        notes: 'Stale note',
        reworkReason: null,
        rowVersion: 'rv-stale',
        startedAt: null,
        status: 'InProgress',
        target: { scope: 'Orchard' },
        taskType: 'RoutineCare',
        workInstructions: null,
      },
      taskRowVersion: 'rv-stale',
      historyRowVersion: null,
    });
    await refreshPromise;
    expect(facade.taskDetail()).toBeNull();
  });

  it('initializes from #token fragment or saved WorkerRecovery snapshot and handles explicit rejoin & recovery terminal states', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const joinJwt = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValue({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-1',
    });

    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    window.history.replaceState(null, '', `/worker-portal#token=${validRawToken}`);
    await facade.initializeFromWindow();
    expect(session.phase()).toBe('join');
    expect(replaceSpy).toHaveBeenCalled();
    replaceSpy.mockRestore();

    // Test AdmissionRequiresExplicitRejoin -> explicit rejoin -> Pending -> Denied
    apiMock['joinTask'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: {
          status: 409,
          errorCode: API_ERROR_CODES.WorkerPortal_AdmissionRequiresExplicitRejoin,
        },
      }),
    );
    await facade.submitJoin('Worker C', '0907');
    expect(facade.requiresExplicitRejoin()).toBe(true);

    apiMock['createRejoinRequest'].mockResolvedValueOnce({
      accessToken: 'rec-jwt-2',
      expiresAt: new Date(now + 900_000).toISOString(),
      pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
      requestId,
      status: 'Pending',
      tokenType: 'Bearer',
    });
    await facade.submitJoin('Worker C', '0907', true);
    expect(session.phase()).toBe('recovery');

    apiMock['getRejoinRequestStatus'].mockResolvedValueOnce({
      requestId,
      status: 'Denied',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    await facade.manualCheckRecoveryStatus();
    expect(facade.recoveryTerminalStatus()).toBe('Denied');
    expect(session.phase()).toBe('invalid');
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();

    // Direct 201 join -> active WorkerTask session -> loadCurrentCompletion 200 with notes & photos -> leave
    apiMock['bootstrap'].mockResolvedValue({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-1',
    });
    await facade.bootstrapInvitation(validRawToken);
    apiMock['joinTask'].mockResolvedValueOnce({
      kind: 'session',
      session: {
        accessToken: 'task-jwt-2',
        expiresAt: new Date(now + 28_800_000).toISOString(),
        participantId: 'p-2',
        taskId,
        tokenType: 'Bearer',
        workerId: 'w-2',
      },
    });
    apiMock['getCompletionHistory'].mockResolvedValueOnce({
      body: {
        items: [],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-cur',
    });
    apiMock['getCurrentCompletion'].mockResolvedValueOnce({
      body: {
        completedAt: '2026-11-27T10:00:00Z',
        completedByWorkerId: 'w-2',
        completionNotes: { isNull: false, chunkCount: 1 },
        photoCount: 1,
        reworkReason: { isNull: false, chunkCount: 1 },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-cur',
    });
    apiMock['getCurrentCompletionTextChunks'].mockResolvedValue({
      body: {
        items: [{ chunkOrdinal: 0, text: 'Completed nicely' }],
        metadata: { pageNumber: 1, pageSize: 50, totalCount: 1, totalPages: 1 },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-cur',
    });
    apiMock['getCurrentCompletionPhotos'].mockResolvedValue({
      body: {
        items: [
          {
            id: 'cur-ph-1',
            contentType: 'image/jpeg',
            downloadUrl: '/x',
            fileName: 'c.jpg',
            fileSize: 100,
            photoOrdinal: 0,
            uploadedAt: '2026-11-27T10:00:00Z',
          },
        ],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-cur',
    });

    await facade.submitJoin('Worker C', '0907');
    expect(session.phase()).toBe('task');
    expect(facade.currentCompletion()?.completionNotesText).toBe('Completed nicely');
    expect(facade.currentCompletion()?.photos[0].blobUrl).toContain('blob:');

    await facade.loadCurrentCompletionPhotosPage(2);
    expect(apiMock['getCurrentCompletionPhotos']).toHaveBeenCalledWith(taskId, 2, 12, 'hrv-cur');
    facade.exitPortal();
    expect(session.phase()).toBe('entry');
  });

  it('restores saved WorkerRecovery from sessionStorage on refresh, handles Expired/bootstrap errors, join Sid mismatch, and retryJoinAfterCommitUnknown', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    sessionStorage.setItem(
      WORKER_PORTAL_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        taskId,
        requestId,
        admissionReceiptId: 'rec-saved',
        accessToken: 'saved-rec-jwt',
        expiresAt: new Date(now + 900_000).toISOString(),
      }),
    );
    apiMock['getRejoinRequestStatus'].mockResolvedValueOnce({
      requestId,
      status: 'Expired',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    window.history.replaceState(null, '', '/worker-portal');
    await facade.initializeFromWindow();
    expect(facade.recoveryTerminalStatus()).toBe('Expired');
    expect(session.phase()).toBe('expired');

    // Invalid tokenType on bootstrap -> invalid phase
    apiMock['bootstrap'].mockResolvedValueOnce({
      accessToken: 'ignored',
      tokenType: 'Mac',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-bad',
    });
    await facade.bootstrapInvitation(validRawToken);
    expect(session.phase()).toBe('invalid');

    // Bootstrap HTTP rejection -> invalid phase with globalError
    apiMock['bootstrap'].mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await facade.bootstrapInvitation(validRawToken);
    expect(facade.globalError()?.kind).toBe('forbidden');
    expect(session.phase()).toBe('invalid');

    // CommitUnknown manual retry + JoinIntentMismatch blocks sid
    const joinJwt = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValueOnce({
      accessToken: joinJwt,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-2',
    });
    await facade.bootstrapInvitation(validRawToken);

    apiMock['joinTask'].mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    await facade.submitJoin('Worker D', '0905');
    expect(facade.joinCommitUnknown()?.mutation).toBe('join');

    apiMock['joinTask'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: API_ERROR_CODES.WorkerPortal_JoinIntentMismatch },
      }),
    );
    await facade.retryJoinAfterCommitUnknown();
    expect(facade.joinSidBlocked()).toBe(true);
  });

  it('handles progress updates, completion submission, 409 conflicts, CommitUnknown verify, and pagination', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    await facade.loadWorkspace();
    await facade.loadResourcesPage(2);
    await facade.loadTargetPlantsPage(2);
    await facade.loadProgressUpdatesPage(2);
    expect(apiMock['getResources']).toHaveBeenCalledWith(taskId, 2, 12);
    expect(apiMock['getTargetPlants']).toHaveBeenCalledWith(taskId, 2, 12);
    expect(apiMock['getProgressUpdates']).toHaveBeenCalledWith(taskId, 2, 12);

    // Progress update success updates rowVersion
    apiMock['createProgressUpdate'].mockResolvedValueOnce({
      body: {
        id: 'pu-1',
        taskId,
        note: 'Watered rows',
        issueFlag: 'None',
        rowVersion: 'rv-2',
        updatedAt: '2026-11-27T08:30:00Z',
      },
      taskRowVersion: 'rv-2',
      historyRowVersion: null,
    });
    expect(await facade.submitProgressUpdate('Watered rows', 'None')).toBe(true);
    expect(facade.taskRowVersion()).toBe('rv-2');

    // Progress update 409 conflict & CommitUnknown verify
    apiMock['createProgressUpdate'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
      }),
    );
    expect(await facade.submitProgressUpdate('Stale row', 'ToolIssue')).toBe(false);
    expect(facade.progressConflictKey()).toBeTruthy();

    apiMock['createProgressUpdate'].mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    expect(await facade.submitProgressUpdate('Ambiguous', 'None')).toBe(false);
    expect(facade.progressCommitUnknown()?.mutation).toBe('createProgress');
    await facade.verifyAfterProgressCommitUnknown();
    expect(facade.progressCommitUnknown()).toBeNull();

    // Photo upload validation rejection + valid upload + remove + completeTask success & CommitUnknown
    const invalidFile = new File([new Uint8Array([1])], 'bad.gif', { type: 'image/gif' });
    await facade.addAndUploadPhotos([invalidFile]);
    expect(facade.photoSelectionMessageKey()).toBeTruthy();

    const validFile = new File([new Uint8Array([1, 2, 3])], 'ok.jpg', { type: 'image/jpeg' });
    apiMock['uploadPhoto'].mockResolvedValueOnce({
      id: 'att-ok',
      taskId,
      contentType: 'image/jpeg',
      downloadUrl: '/x',
      fileName: 'ok.jpg',
      fileSize: 3,
      width: 100,
      height: 100,
      uploadedAt: '2026-11-27T09:00:00Z',
    });
    await facade.addAndUploadPhotos([validFile]);
    expect(facade.photoQueue()[0].status).toBe('uploaded');

    // Upload temporary second photo and removeQueuedPhoto while InProgress
    const secondFile = new File([new Uint8Array([4, 5, 6])], 'temp.jpg', { type: 'image/jpeg' });
    apiMock['uploadPhoto'].mockResolvedValueOnce({
      id: 'att-rem',
      taskId,
      contentType: 'image/jpeg',
      downloadUrl: '/x',
      fileName: 'temp.jpg',
      fileSize: 3,
      width: 100,
      height: 100,
      uploadedAt: '2026-11-27T09:00:00Z',
    });
    await facade.addAndUploadPhotos([secondFile]);
    expect(facade.photoQueue()).toHaveLength(2);
    facade.removeQueuedPhoto(facade.photoQueue()[1].clientId);
    expect(facade.photoQueue()).toHaveLength(1);

    apiMock['completeTask'].mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    expect(await facade.submitCompleteTask('All done')).toBe(false);
    expect(facade.completeCommitUnknown()?.mutation).toBe('completeTask');
    await facade.verifyAfterCompleteCommitUnknown();
    expect(facade.completeCommitUnknown()).toBeNull();

    const completion = new Subject<unknown>();
    const late = new Subject<unknown>();
    apiMock['completeTask'].mockReturnValueOnce(firstValueFrom(completion));
    apiMock['getResources'].mockReturnValueOnce(firstValueFrom(late));
    apiMock['createProgressUpdate'].mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    apiMock['getTaskDetail'].mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    apiMock['getCompletionHistory'].mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    const resources = facade.loadResourcesPage(1);
    const detail = facade.refreshTaskDetail(true);
    const history = facade.loadCompletionHistoryPage(1);
    const progress = facade.submitProgressUpdate('Concurrent', 'None');
    const submitted = facade.submitCompleteTask('All done');
    await Promise.all([detail, history, progress]);
    expect(session.phase()).toBe('task');
    expect(facade.globalError()).toBeNull();
    apiMock['getCurrentCompletion'].mockClear();
    apiMock['getCompletionHistory'].mockClear();
    apiMock['getTaskDetail'].mockClear();
    completion.next({
      body: { id: taskId, rowVersion: 'rv-3', status: 'Completed' },
      taskRowVersion: 'rv-3',
      historyRowVersion: null,
    });
    expect(await submitted).toBe(true);
    late.error(new HttpErrorResponse({ status: 401 }));
    await resources;
    await facade.readTaskOnReturn(true);
    expect(session.phase()).toBe('submitted');
    expect(session.taskPrincipal()).toBeNull();
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
    expect(facade.globalError()).toBeNull();
    expect(facade.photoQueue()).toEqual([]);
    expect(apiMock['getCurrentCompletion']).not.toHaveBeenCalled();
    expect(apiMock['getCompletionHistory']).not.toHaveBeenCalled();
    expect(apiMock['getTaskDetail']).not.toHaveBeenCalled();
  });

  it('ignores a prior completion for the same task but handles the current POST 401', async () => {
    const principal = {
      scheme: 'WorkerTask',
      taskId,
      workerId: 'worker',
      participantId: 'participant',
      accessToken: 'first',
      expiresAtMs: Date.now() + 28_800_000,
    } as const;
    const photo = new File(['abc'], 'proof.jpg', { type: 'image/jpeg' });
    apiMock['uploadPhoto'].mockResolvedValue({ id: 'proof' });
    session.setWorkerTaskPrincipal(principal);
    await facade.loadWorkspace();
    await facade.addAndUploadPhotos([photo]);
    const old = new Subject<unknown>();
    const current = new Subject<unknown>();
    apiMock['completeTask']
      .mockReturnValueOnce(firstValueFrom(old))
      .mockReturnValueOnce(firstValueFrom(current));
    const previous = facade.submitCompleteTask('First');
    session.setWorkerTaskPrincipal({ ...principal, accessToken: 'second' });
    await facade.loadWorkspace();
    await facade.addAndUploadPhotos([photo]);
    const latest = facade.submitCompleteTask('Second');
    old.next({ body: { id: taskId, status: 'Completed', rowVersion: 'old' } });
    expect(await previous).toBe(false);
    expect(facade.completeSubmitting()).toBe(true);
    expect(session.phase()).toBe('task');
    expect(facade.photoQueue()).toHaveLength(1);
    current.error(new HttpErrorResponse({ status: 401 }));
    expect(await latest).toBe(false);
    expect(session.phase()).toBe('expired');
    expect(facade.globalError()?.kind).toBe('credentialRejected');
  });

  it('validates completion guards, handles 409/401/projection errors, and covers redeem CommitUnknown', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    await facade.loadWorkspace();

    // Missing photo attachmentIds -> client validation error without HTTP call
    expect(await facade.submitCompleteTask('No photos')).toBe(false);
    expect(facade.completeError()?.fieldErrors.photoAttachmentIds).toBeTruthy();

    // Notes > 500 chars with uploaded photo -> client validation error without HTTP call
    const okFile = new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' });
    apiMock['uploadPhoto'].mockResolvedValueOnce({
      id: 'att-guard',
      taskId,
      contentType: 'image/jpeg',
      downloadUrl: '/x',
      fileName: 'a.jpg',
      fileSize: 3,
      width: 10,
      height: 10,
      uploadedAt: '2026-11-27T09:00:00Z',
    });
    await facade.addAndUploadPhotos([okFile]);
    expect(await facade.submitCompleteTask('z'.repeat(501))).toBe(false);
    expect(facade.completeError()?.fieldErrors.completionNotes).toBeTruthy();

    // 409 ConcurrencyConflict on completeTask preserves staged photos and sets completeConflictKey
    apiMock['completeTask'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
      }),
    );
    expect(await facade.submitCompleteTask('Valid notes')).toBe(false);
    expect(facade.completeConflictKey()).toBeTruthy();
    expect(facade.photoQueue()).toHaveLength(1);

    // Offline event pauses recovery polling cleanly
    session.setWorkerRecoveryPrincipal(
      {
        scheme: 'WorkerRecovery',
        accessToken: 'rec-jwt-amb',
        expiresAtMs: now + 900_000,
        expiresAtIso: new Date(now + 900_000).toISOString(),
        taskId,
        requestId,
        admissionReceiptId: 'rec-amb',
        status: 'Pending',
      },
      now,
    );
    apiMock['getRejoinRequestStatus'].mockResolvedValueOnce({
      requestId,
      status: 'Approved',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    apiMock['redeemRejoinRequest'].mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    await facade.manualCheckRecoveryStatus();
    expect(facade.recoveryCommitUnknown()?.mutation).toBe('redeem');

    // 401 credentialRejected on workspace load clears Worker session cleanly
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt-exp',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    apiMock['getResources'].mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    await facade.loadResourcesPage(1);
    expect(session.phase()).toBe('expired');
    expect(facade.globalError()?.kind).toBe('credentialRejected');

    // Offline / online events toggle recovery polling paused state cleanly
    session.setWorkerRecoveryPrincipal(
      {
        scheme: 'WorkerRecovery',
        accessToken: 'rec-jwt-net',
        expiresAtMs: now + 900_000,
        expiresAtIso: new Date(now + 900_000).toISOString(),
        taskId,
        requestId,
        admissionReceiptId: 'rec-net',
        status: 'Pending',
      },
      now,
    );
    await facade.bootstrapInvitation(validRawToken).catch(() => undefined);
    // Start recovery via submitJoin -> 202 recovery
    const joinJwtNet = encodeTestJwt({
      taskId,
      sid,
      generation: 1,
      purpose: 'WorkerJoin',
      exp: Math.floor(now / 1000) + 300,
    });
    apiMock['bootstrap'].mockResolvedValueOnce({
      accessToken: joinJwtNet,
      tokenType: 'Bearer',
      expiresAt: new Date(now + 300_000).toISOString(),
      admissionReceiptId: 'rec-net',
    });
    await facade.bootstrapInvitation(validRawToken);
    apiMock['joinTask'].mockResolvedValueOnce({
      kind: 'recovery',
      recovery: {
        accessToken: 'rec-jwt-net',
        expiresAt: new Date(now + 900_000).toISOString(),
        pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
        requestId,
        status: 'Pending',
        tokenType: 'Bearer',
      },
    });
    await facade.submitJoin('Net Worker', '0901');
    const onlineGetter = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(facade.recoveryPollingPausedReason()).toBe('offline');
    apiMock['getRejoinRequestStatus'].mockResolvedValueOnce({
      requestId,
      status: 'Pending',
      expiresAt: new Date(now + 900_000).toISOString(),
    });
    onlineGetter.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(400);
    expect(facade.recoveryPollingPausedReason()).toBeNull();
    onlineGetter.mockRestore();
  });

  it('covers UC-062 projection safety fallback, 409 current-completion reload, history photo blobs, and write guards', async () => {
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt-uc062',
        expiresAtMs: now + 28_800_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    await facade.loadWorkspace();

    // Empty progress note rejected without API call
    expect(await facade.submitProgressUpdate('   ', 'None')).toBe(false);

    // 409 ConcurrencyConflict during loadCurrentCompletionPhotosPage resets & reloads loadCurrentCompletion()
    apiMock['getCurrentCompletion']
      .mockResolvedValueOnce({
        body: {
          completedAt: '2026-11-27T10:00:00Z',
          completedByWorkerId: 'w-1',
          completionNotes: { isNull: true, chunkCount: 0 },
          photoCount: 0,
          reworkReason: { isNull: true, chunkCount: 0 },
        },
        taskRowVersion: null,
        historyRowVersion: 'hrv-1',
      })
      .mockRejectedValueOnce(new WorkerProjectionSafetyError('Unsafe Int64'));
    await facade.loadCurrentCompletion();
    expect(facade.currentCompletion()?.historyRowVersion).toBe('hrv-1');

    apiMock['getCurrentCompletionPhotos'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
      }),
    );
    await facade.loadCurrentCompletionPhotosPage(2);
    expect(facade.currentCompletionError()?.kind).toBe('projectionUnavailable');

    // openHistoryDetail with photoCount > 0 hydrates protected Blob URL
    apiMock['getHistoryCompletionPhotos'].mockResolvedValueOnce({
      body: {
        items: [
          {
            id: 'h-ph-1',
            contentType: 'image/png',
            downloadUrl: '/x',
            fileName: 'h.png',
            fileSize: 50,
            photoOrdinal: 0,
            uploadedAt: '2026-11-27T08:00:00Z',
          },
        ],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-h1',
    });
    const photoItem = {
      completedAt: '2026-11-27T08:00:00Z',
      completedByWorkerId: 'w-1',
      completionNotes: { isNull: true, chunkCount: 0 },
      historyOrdinal: 1,
      photoCount: 1,
      reworkReason: { isNull: true, chunkCount: 0 },
      reworkRequestedAt: null,
    };
    facade.historyItems.set([photoItem]);
    facade.historyRowVersion.set('hrv-h1');
    await facade.openHistoryDetail(photoItem);
    expect(facade.selectedHistoryDetail()?.photos[0].blobUrl).toContain('blob:');
    const detailUrl = facade.selectedHistoryDetail()?.photos[0].blobUrl;
    facade.closeHistoryDetail();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith(detailUrl);
  });

  describe('completion timeline', () => {
    const item = {
      completedAt: '2026-12-20T10:00:00Z',
      completedByWorkerId: null,
      completionNotes: { isNull: false, chunkCount: 1 },
      reworkReason: { isNull: true, chunkCount: 0 },
      reworkRequestedAt: null,
      historyOrdinal: 7,
      photoCount: 0,
    };
    const absent = { body: null, taskRowVersion: null, historyRowVersion: 'hrv-1' };
    const history = {
      ...absent,
      body: {
        items: [item],
        metadata: {
          pageNumber: 1,
          pageSize: 12,
          totalCount: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    };
    beforeEach(() => {
      const now = Date.now();
      session.setWorkerTaskPrincipal(
        {
          scheme: 'WorkerTask',
          accessToken: 'task-jwt',
          expiresAtMs: now + 28_800_000,
          taskId,
          workerId: 'w-1',
          participantId: 'p-1',
        },
        now,
      );
    });
    it('keeps successful history and retries only the failed current read after Retry-After', async () => {
      apiMock['getCurrentCompletion']
        .mockRejectedValueOnce(
          new HttpErrorResponse({ status: 503, headers: new HttpHeaders({ 'Retry-After': '3' }) }),
        )
        .mockResolvedValueOnce(absent);
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history);
      await facade.readVisibleHistory();
      expect(facade.currentCompletionAbsent()).toBe(false);
      expect(facade.currentCompletionError()?.status).toBe(503);
      expect(facade.historyItems()).toEqual([item]);
      await facade.retryCurrentCompletionRead();
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(3000);
      await facade.retryCurrentCompletionRead();
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.currentCompletionError()).toBeNull();
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(1);
    });
    it('distinguishes HTTP 404 on either summary or photos from confirmed absence', async () => {
      await facade.loadCurrentCompletion();
      expect(facade.currentCompletionError()?.status).toBe(404);
      expect(facade.currentCompletionAbsent()).toBe(false);
      apiMock['getCurrentCompletion'].mockResolvedValueOnce({
        ...absent,
        body: { ...item, photoCount: 1, completionNotes: item.reworkReason },
      });
      apiMock['getCurrentCompletionPhotos'].mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 404,
          error: { errorCode: API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound },
        }),
      );
      await facade.loadCurrentCompletion();
      expect(facade.currentCompletionError()?.status).toBe(404);
      expect(facade.currentCompletionAbsent()).toBe(false);
    });
    it('keeps a network read failure retryable without implying an unknown write outcome', async () => {
      apiMock['getCurrentCompletion']
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
        .mockResolvedValueOnce(absent);
      await facade.loadCurrentCompletion();
      expect(facade.currentCompletionError()).toMatchObject({ status: 0, kind: 'unavailable' });
      await facade.retryCurrentCompletionRead();
      expect(facade.currentCompletionAbsent()).toBe(true);
    });
    it('bounds conflict recovery and discards stale pages', async () => {
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history).mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
        }),
      );
      await facade.loadCompletionHistoryPage(1);
      await facade.loadCompletionHistoryPage(2);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(3);
      expect(facade.historyRowVersion()).toBeNull();
      expect(facade.historyError()?.status).toBe(409);
      expect(facade.historyItems()).toEqual([]);
    });
    it('rejects a different snapshot even when current is absent', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(absent);
      await facade.loadCurrentCompletion();
      apiMock['getCompletionHistory'].mockResolvedValueOnce({
        ...history,
        historyRowVersion: 'other',
      });
      await facade.loadCompletionHistoryPage(1);
      expect(facade.historyError()?.kind).toBe('projectionUnavailable');
      expect(facade.historyItems()).toEqual([]);
    });
    it('retries only detail and ignores a late chunk after changing page', async () => {
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history);
      await facade.loadCompletionHistoryPage(1);
      apiMock['getHistoryCompletionTextChunks']
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockResolvedValueOnce({
          ...history,
          body: { ...history.body, items: [{ chunkOrdinal: 0, text: 'ready' }] },
        });
      await facade.openHistoryDetail(item);
      expect(facade.historyError()?.status).toBe(503);
      await facade.retryHistoryRead();
      expect(facade.selectedHistoryDetail()?.completionNotesText).toBe('ready');
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(1);
      apiMock['getHistoryCompletionTextChunks'].mockResolvedValueOnce({
        ...history,
        body: { ...history.body, items: [{ chunkOrdinal: 0, text: 'late' }] },
      });
      const pending = facade.openHistoryDetail(item);
      await facade.loadCompletionHistoryPage(2);
      await pending;
      expect(facade.selectedHistoryDetail()).toBeNull();
      expect(facade.historyError()).toBeNull();
    });
    it('stops reading subsequent chunks when detail closes', async () => {
      const multiple = { ...item, completionNotes: { isNull: false, chunkCount: 2 } };
      apiMock['getCompletionHistory'].mockResolvedValueOnce({
        ...history,
        body: { ...history.body, items: [multiple] },
      });
      await facade.loadCompletionHistoryPage(1);
      apiMock['getHistoryCompletionTextChunks'].mockResolvedValueOnce({
        ...absent,
        body: {
          items: [{ chunkOrdinal: 0, text: 'first' }],
          metadata: {
            pageNumber: 1,
            pageSize: 1,
            totalCount: 2,
            totalPages: 2,
            hasPreviousPage: false,
            hasNextPage: true,
          },
        },
      });
      const pending = facade.openHistoryDetail(multiple);
      facade.closeHistoryDetail();
      await pending;
      expect(apiMock['getHistoryCompletionTextChunks']).toHaveBeenCalledTimes(1);
      expect(facade.selectedHistoryDetail()).toBeNull();
    });

    const photoItem = { ...item, completionNotes: item.reworkReason, photoCount: 1 };
    const current = { ...absent, body: photoItem };
    const photoHistory = { ...history, body: { ...history.body, items: [photoItem] } };
    const photos = {
      ...history,
      body: {
        ...history.body,
        items: [
          {
            id: requestId,
            contentType: 'image/jpeg',
            fileName: 'photo.jpg',
            fileSize: 3,
            photoOrdinal: 0,
            uploadedAt: item.completedAt,
            downloadUrl: '/photo',
          },
        ],
      },
    };
    const conflict = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: API_ERROR_CODES.Common_ConcurrencyConflict },
    });
    const missing = new HttpErrorResponse({
      status: 404,
      error: { status: 404, errorCode: API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound },
    });

    it.each(['current', 'history'])(
      'recovers crossed versions from the %s retry with clean first pages',
      async (lane) => {
        apiMock['getCurrentCompletion']
          .mockResolvedValueOnce({
            ...absent,
            historyRowVersion: lane === 'current' ? 'other' : 'hrv-1',
          })
          .mockResolvedValueOnce({ ...absent, historyRowVersion: 'advanced' });
        apiMock['getCompletionHistory']
          .mockResolvedValueOnce({
            ...history,
            historyRowVersion: lane === 'history' ? 'other' : 'hrv-1',
          })
          .mockResolvedValueOnce({
            ...history,
            historyRowVersion: 'advanced',
            body: { ...history.body, items: [{ ...item, historyOrdinal: 8 }] },
          });
        if (lane === 'current') {
          await facade.loadCompletionHistoryPage(1);
          await facade.loadCurrentCompletion();
          expect(facade.currentCompletionError()?.kind).toBe('projectionUnavailable');
          expect(facade.currentCompletionAbsent()).toBe(false);
          await facade.retryCurrentCompletionRead();
        } else {
          await facade.loadCurrentCompletion();
          await facade.loadCompletionHistoryPage(1);
          expect(facade.historyError()?.kind).toBe('projectionUnavailable');
          expect(facade.historyItems()).toEqual([]);
          await facade.retryHistoryRead();
        }
        expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(2);
        expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(2);
        expect(apiMock['getCompletionHistory']).toHaveBeenLastCalledWith(taskId, 1, 12, undefined);
        expect(facade.historyRowVersion()).toBe('advanced');
        expect(facade.historyItems()).toEqual([{ ...item, historyOrdinal: 8 }]);
        expect(facade.currentCompletionAbsent()).toBe(true);
        expect(facade.currentCompletionError()).toBeNull();
        expect(facade.historyError()).toBeNull();
      },
    );

    it('sorts zero-based chunks for ordinal zero and rejects duplicates, gaps and shifted runs', async () => {
      const entry = {
        ...item,
        historyOrdinal: 0,
        completionNotes: { isNull: false, chunkCount: 2 },
      };
      apiMock['getCompletionHistory'].mockResolvedValueOnce({
        ...history,
        body: { ...history.body, items: [entry] },
      });
      await facade.loadCompletionHistoryPage(1);
      for (const [first, second] of [
        [1, 0],
        [0, 0],
        [0, 2],
        [1, 2],
      ]) {
        apiMock['getHistoryCompletionTextChunks'].mockResolvedValueOnce({
          ...history,
          body: {
            metadata: { ...history.body.metadata, totalCount: 2 },
            items: [
              { chunkOrdinal: first, text: 'B' },
              { chunkOrdinal: second, text: 'A' },
            ],
          },
        });
        await facade.openHistoryDetail(entry);
        expect(apiMock['getHistoryCompletionTextChunks']).toHaveBeenLastCalledWith(
          taskId,
          0,
          'completionNotes',
          1,
          50,
          'hrv-1',
        );
        if (first === 1 && second === 0) {
          expect(facade.selectedHistoryDetail()?.completionNotesText).toBe('AB');
          expect(facade.historyError()).toBeNull();
        } else {
          expect(facade.selectedHistoryDetail()?.completionNotesText).toBeNull();
          expect(facade.historyError()?.kind).toBe('projectionUnavailable');
        }
      }
    });

    it.each(['current', 'history'])(
      'retains %s text and counts through a failed photo page and retries',
      async (lane) => {
        const entry = { ...item, photoCount: 1, reworkReason: item.completionNotes };
        const isCurrent = lane === 'current';
        const chunks =
          apiMock[isCurrent ? 'getCurrentCompletionTextChunks' : 'getHistoryCompletionTextChunks'];
        for (const text of ['note', 'reason', 'note', 'reason'])
          chunks.mockResolvedValueOnce({
            ...history,
            body: { ...history.body, items: [{ chunkOrdinal: 0, text }] },
          });
        const pages =
          apiMock[isCurrent ? 'getCurrentCompletionPhotos' : 'getHistoryCompletionPhotos'];
        pages
          .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
          .mockResolvedValueOnce(photos);
        if (isCurrent) {
          apiMock['getCurrentCompletion'].mockResolvedValue({ ...absent, body: entry });
          await facade.loadCurrentCompletion();
        } else {
          apiMock['getCompletionHistory'].mockResolvedValueOnce({
            ...history,
            body: { ...history.body, items: [entry] },
          });
          await facade.loadCompletionHistoryPage(1);
          await facade.openHistoryDetail(entry);
        }
        const view = isCurrent ? facade.currentCompletion : facade.selectedHistoryDetail;
        const error = isCurrent ? facade.currentCompletionError : facade.historyError;
        expect(view()).toMatchObject({
          completionNotesText: 'note',
          reworkReasonText: 'reason',
          photoTotalCount: 1,
          photos: [],
        });
        expect(error()?.status).toBe(503);
        expect(apiMock['getPhoto']).not.toHaveBeenCalled();
        if (isCurrent) {
          apiMock['getCompletionHistory'].mockResolvedValueOnce({
            ...history,
            historyRowVersion: 'other',
          });
          await facade.loadCompletionHistoryPage(1);
          expect(facade.historyItems()).toEqual([]);
          expect(facade.historyError()?.kind).toBe('projectionUnavailable');
          await facade.retryCurrentCompletionRead();
        } else await facade.retryHistoryRead();
        expect(error()).toBeNull();
        expect(pages).toHaveBeenCalledTimes(2);
        expect(view()?.photos[0].blobUrl).toBe('blob:wp-test-1');
        facade.exitPortal();
        expect(view()).toBeNull();
        expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
      },
    );

    it.each(['current', 'history'])(
      'keeps %s metadata, sibling text and protected photos when a chunk fails',
      async (lane) => {
        const isCurrent = lane === 'current';
        const entry = { ...item, photoCount: 1, reworkReason: item.completionNotes };
        const chunks =
          apiMock[isCurrent ? 'getCurrentCompletionTextChunks' : 'getHistoryCompletionTextChunks'];
        const note = {
          ...history,
          body: { ...history.body, items: [{ chunkOrdinal: 0, text: 'note' }] },
        };
        const reason = {
          ...history,
          body: { ...history.body, items: [{ chunkOrdinal: 0, text: 'reason' }] },
        };
        const unavailable = new HttpErrorResponse({ status: 503 });
        if (isCurrent) chunks.mockRejectedValueOnce(unavailable).mockResolvedValueOnce(reason);
        else chunks.mockResolvedValueOnce(note).mockRejectedValueOnce(unavailable);
        chunks.mockResolvedValueOnce(note).mockResolvedValueOnce(reason);
        apiMock[
          isCurrent ? 'getCurrentCompletionPhotos' : 'getHistoryCompletionPhotos'
        ].mockResolvedValue(photos);
        if (isCurrent) {
          apiMock['getCurrentCompletion'].mockResolvedValue({ ...absent, body: entry });
          await facade.loadCurrentCompletion();
          expect(facade.currentCompletion()?.dto).toEqual(entry);
        } else {
          apiMock['getCompletionHistory'].mockResolvedValueOnce({
            ...history,
            body: { ...history.body, items: [entry] },
          });
          await facade.loadCompletionHistoryPage(1);
          await facade.openHistoryDetail(entry);
          expect(facade.selectedHistoryDetail()?.item).toEqual(entry);
        }
        const view = isCurrent ? facade.currentCompletion : facade.selectedHistoryDetail;
        const error = isCurrent ? facade.currentCompletionError : facade.historyError;
        expect(error()?.status).toBe(503);
        expect(facade.currentCompletionAbsent()).toBe(false);
        expect(view()).toMatchObject({
          completionNotesText: isCurrent ? null : 'note',
          reworkReasonText: isCurrent ? 'reason' : null,
          photoTotalCount: 1,
          photoTotalPages: 1,
          photos: [{ blobUrl: 'blob:wp-test-1', loading: false }],
        });
        if (isCurrent) await facade.retryCurrentCompletionRead();
        else await facade.retryHistoryRead();
        expect(error()).toBeNull();
        expect(view()).toMatchObject({
          completionNotesText: 'note',
          reworkReasonText: 'reason',
          photos: [{ blobUrl: 'blob:wp-test-2' }],
        });
        expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
      },
    );

    it('recovers a parallel conflict even when notes fail first', async () => {
      apiMock['getCurrentCompletion']
        .mockResolvedValueOnce({ ...absent, body: { ...item, reworkReason: item.completionNotes } })
        .mockResolvedValueOnce(absent);
      apiMock['getCurrentCompletionTextChunks']
        .mockRejectedValueOnce(missing)
        .mockRejectedValueOnce(conflict);
      await facade.loadCurrentCompletion();
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(2);
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.currentCompletionError()).toBeNull();
    });

    it('expires the session before recovering a parallel photo conflict', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce({
        ...absent,
        body: { ...item, photoCount: 1 },
      });
      apiMock['getCurrentCompletionPhotos'].mockRejectedValueOnce(conflict);
      apiMock['getCurrentCompletionTextChunks'].mockRejectedValueOnce(
        new HttpErrorResponse({ status: 401 }),
      );
      await facade.loadCurrentCompletion();
      expect(session.taskPrincipal()).toBeNull();
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(1);
    });

    it('does not mask rejected credentials behind a failed photo page', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce({
        ...absent,
        body: { ...item, photoCount: 1 },
      });
      apiMock['getCurrentCompletionPhotos'].mockRejectedValueOnce(missing);
      apiMock['getCurrentCompletionTextChunks'].mockRejectedValueOnce(
        new HttpErrorResponse({ status: 401 }),
      );
      await facade.loadCurrentCompletion();
      expect(session.taskPrincipal()).toBeNull();
      expect(facade.currentCompletion()).toBeNull();
    });

    it('honors the longest retry delay across parallel chunk and photo failures', async () => {
      apiMock['getCurrentCompletion']
        .mockResolvedValueOnce({ ...absent, body: { ...item, photoCount: 1 } })
        .mockResolvedValueOnce(absent);
      apiMock['getCurrentCompletionPhotos'].mockRejectedValueOnce(
        new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ 'Retry-After': '1' }) }),
      );
      apiMock['getCurrentCompletionTextChunks'].mockRejectedValueOnce(
        new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ 'Retry-After': '3' }) }),
      );
      await facade.loadCurrentCompletion();
      expect(facade.currentCompletionError()?.retryAfterSeconds).toBe(3);
      vi.advanceTimersByTime(2000);
      await facade.retryCurrentCompletionRead();
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      await facade.retryCurrentCompletionRead();
      expect(facade.currentCompletionAbsent()).toBe(true);
    });

    it('rejects a mismatched current retry until both visible reads agree', async () => {
      apiMock['getCompletionHistory']
        .mockResolvedValueOnce(history)
        .mockResolvedValueOnce({ ...history, historyRowVersion: 'new' });
      apiMock['getCurrentCompletion']
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockResolvedValue({ ...absent, historyRowVersion: 'new' });
      await facade.readVisibleHistory();
      await facade.retryCurrentCompletionRead();
      expect(facade.currentCompletionError()?.kind).toBe('projectionUnavailable');
      expect(facade.currentCompletionAbsent()).toBe(false);
      expect(facade.historyItems()).toEqual([item]);
      await facade.readVisibleHistory();
      expect(facade.historyRowVersion()).toBe('new');
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.currentCompletionError()).toBeNull();
    });

    it('requires a fresh first page before deep linking and rejects version drift on page two', async () => {
      apiMock['getCompletionHistory']
        .mockResolvedValueOnce({ ...history, historyRowVersion: null })
        .mockResolvedValueOnce(history)
        .mockResolvedValueOnce({ ...history, historyRowVersion: 'new' });
      await facade.loadCompletionHistoryPage(2);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(1);
      expect(facade.historyError()?.kind).toBe('projectionUnavailable');
      await facade.retryHistoryRead();
      expect(apiMock['getCompletionHistory']).toHaveBeenLastCalledWith(taskId, 2, 12, 'hrv-1');
      expect(facade.historyItems()).toEqual([]);
      expect(facade.historyError()?.kind).toBe('projectionUnavailable');
    });

    it('reloads both visible summaries once on photo conflict and drops their old versions', async () => {
      apiMock['getCompletionHistory']
        .mockResolvedValueOnce(history)
        .mockResolvedValueOnce({ ...history, historyRowVersion: 'new' });
      apiMock['getCurrentCompletion']
        .mockResolvedValueOnce(current)
        .mockResolvedValueOnce({ ...absent, historyRowVersion: 'new' });
      apiMock['getCurrentCompletionPhotos']
        .mockResolvedValueOnce(photos)
        .mockRejectedValueOnce(conflict);
      await facade.readVisibleHistory();
      await facade.loadCurrentCompletionPhotosPage(2);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
      expect(apiMock['getCompletionHistory']).toHaveBeenLastCalledWith(taskId, 1, 12, undefined);
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(2);
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.historyRowVersion()).toBe('new');
      expect(facade.currentCompletion()).toBeNull();
    });

    it('bounds automatic reload when the replacement detail also conflicts', async () => {
      apiMock['getCompletionHistory'].mockResolvedValue(history);
      apiMock['getHistoryCompletionTextChunks'].mockRejectedValue(conflict);
      await facade.loadCompletionHistoryPage(1);
      await facade.openHistoryDetail(item);
      expect(facade.selectedHistoryDetail()).toBeNull();
      await facade.openHistoryDetail(item);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(2);
      expect(facade.historyError()?.status).toBe(409);
      expect(facade.selectedHistoryDetail()?.loading).toBe(false);
    });

    it('keeps photo and chunk 404 failures local to the selected record', async () => {
      apiMock['getCompletionHistory']
        .mockResolvedValueOnce(photoHistory)
        .mockResolvedValueOnce(history);
      apiMock['getHistoryCompletionPhotos'].mockRejectedValueOnce(missing);
      apiMock['getHistoryCompletionTextChunks'].mockRejectedValueOnce(missing);
      for (const entry of [photoItem, item]) {
        await facade.loadCompletionHistoryPage(1);
        await facade.openHistoryDetail(entry);
        expect(facade.historyError()?.status).toBe(404);
        expect(facade.historyItems()).toEqual([entry]);
        expect(facade.selectedHistoryDetail()?.loading).toBe(false);
        expect(facade.currentCompletionAbsent()).toBe(false);
        facade.closeHistoryDetail();
        expect(facade.historyError()).toBeNull();
      }
    });

    it('rejects inconsistent, empty and non-contiguous chunks without publishing partial notes', async () => {
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history);
      await facade.loadCompletionHistoryPage(1);
      const chunks = {
        ...history,
        body: { ...history.body, items: [{ chunkOrdinal: 0, text: 'partial' }] },
      };
      for (const response of [
        { ...chunks, historyRowVersion: 'new' },
        {
          ...chunks,
          body: { ...chunks.body, metadata: { ...history.body.metadata, totalCount: 2 } },
        },
        { ...chunks, body: { ...chunks.body, items: [] } },
        { ...chunks, body: { ...chunks.body, items: [{ chunkOrdinal: 2, text: 'gap' }] } },
      ]) {
        apiMock['getHistoryCompletionTextChunks'].mockResolvedValueOnce(response);
        await facade.openHistoryDetail(item);
        expect(facade.historyError()?.kind).toBe('projectionUnavailable');
        expect(facade.selectedHistoryDetail()?.completionNotesText).toBeNull();
      }
    });

    it('blocks changed photo versions on initial load, pagination and historical detail', async () => {
      const changed = { ...photos, historyRowVersion: 'other' };
      apiMock['getCurrentCompletion'].mockResolvedValue(current);
      apiMock['getCurrentCompletionPhotos']
        .mockResolvedValueOnce(changed)
        .mockResolvedValueOnce(photos)
        .mockResolvedValueOnce(changed);
      await facade.loadCurrentCompletion();
      expect(facade.currentCompletionError()?.kind).toBe('projectionUnavailable');
      expect(facade.currentCompletion()).toBeNull();
      await facade.retryCurrentCompletionRead();
      await facade.loadCurrentCompletionPhotosPage(2);
      expect(facade.currentCompletionError()?.kind).toBe('projectionUnavailable');
      expect(facade.currentCompletion()).toMatchObject({ loadingDetails: false, photos: [] });
      apiMock['getCompletionHistory'].mockResolvedValueOnce(photoHistory);
      apiMock['getHistoryCompletionPhotos'].mockResolvedValueOnce(changed);
      await facade.loadCompletionHistoryPage(1);
      await facade.openHistoryDetail(photoItem);
      expect(facade.historyError()?.kind).toBe('projectionUnavailable');
      expect(apiMock['getPhoto']).toHaveBeenCalledTimes(1);
    });

    it('keeps a missing binary on its photo and revokes the replacement on close', async () => {
      apiMock['getCompletionHistory'].mockResolvedValueOnce(photoHistory);
      apiMock['getHistoryCompletionPhotos'].mockResolvedValue(photos);
      apiMock['getPhoto'].mockRejectedValueOnce(missing);
      await facade.loadCompletionHistoryPage(1);
      await facade.openHistoryDetail(photoItem);
      expect(facade.selectedHistoryDetail()?.photos[0]).toMatchObject({
        loading: false,
        blobUrl: null,
        error: { status: 404 },
      });
      expect(facade.historyError()).toBeNull();
      await facade.openHistoryDetail(photoItem);
      expect(facade.selectedHistoryDetail()?.photos[0].blobUrl).toBe('blob:wp-test-1');
      facade.closeHistoryDetail();
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
    });

    it('disposes a late blob and suppresses a late failure after detail closes', async () => {
      apiMock['getCompletionHistory'].mockResolvedValueOnce(photoHistory);
      apiMock['getHistoryCompletionPhotos'].mockResolvedValue(photos);
      await facade.loadCompletionHistoryPage(1);
      for (const fail of [false, true]) {
        apiMock['getPhoto'].mockImplementationOnce(async () => {
          facade.closeHistoryDetail();
          if (fail) throw missing;
          return new Blob(['img'], { type: 'image/jpeg' });
        });
        await facade.openHistoryDetail(photoItem);
        expect(facade.selectedHistoryDetail()).toBeNull();
        expect(facade.historyError()).toBeNull();
      }
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
    });

    it('ignores superseded first-page probes, list results and failures', async () => {
      const list = apiMock['getCompletionHistory'].mockResolvedValue(history);
      const probe = facade.loadCompletionHistoryPage(3);
      await facade.loadCompletionHistoryPage(1);
      await probe;
      expect(list).toHaveBeenCalledTimes(2);
      list
        .mockResolvedValueOnce({ ...history, historyRowVersion: 'old' })
        .mockRejectedValueOnce(missing);
      await Promise.all([
        facade.loadCompletionHistoryPage(1),
        facade.loadCompletionHistoryPage(1),
        facade.loadCompletionHistoryPage(1),
      ]);
      expect(facade.historyRowVersion()).toBe('hrv-1');
      expect(facade.historyError()).toBeNull();
      expect(facade.historyItems()).toEqual([item]);
    });

    it('ignores stale photo pages and failures after a new current read confirms absence', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(current).mockResolvedValue(absent);
      apiMock['getCurrentCompletionPhotos']
        .mockResolvedValueOnce(photos)
        .mockResolvedValueOnce(photos)
        .mockRejectedValueOnce(missing);
      await facade.loadCurrentCompletion();
      await Promise.all([
        facade.loadCurrentCompletionPhotosPage(2),
        facade.loadCurrentCompletionPhotosPage(3),
        facade.loadCurrentCompletion(),
      ]);
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.currentCompletion()).toBeNull();
      expect(facade.currentCompletionError()).toBeNull();
      expect(apiMock['getPhoto']).toHaveBeenCalledTimes(1);
    });

    it('drops stale child results and errors when a newer summary takes ownership', async () => {
      for (const fail of [false, true]) {
        apiMock['getCurrentCompletion']
          .mockResolvedValueOnce(current)
          .mockResolvedValueOnce(absent);
        apiMock['getCurrentCompletionPhotos'].mockImplementationOnce(async () => {
          await facade.loadCurrentCompletion();
          if (fail) throw missing;
          return photos;
        });
        await facade.loadCurrentCompletion();
        expect(facade.currentCompletionAbsent()).toBe(true);
        expect(facade.currentCompletionError()).toBeNull();
      }
      expect(apiMock['getPhoto']).not.toHaveBeenCalled();
    });

    it('ignores detail errors after close and stale items after navigation', async () => {
      apiMock['getCompletionHistory']
        .mockResolvedValueOnce(history)
        .mockResolvedValueOnce(photoHistory);
      apiMock['getHistoryCompletionTextChunks'].mockRejectedValueOnce(conflict);
      await facade.loadCompletionHistoryPage(1);
      const detail = facade.openHistoryDetail(item);
      facade.closeHistoryDetail();
      await detail;
      await facade.loadCompletionHistoryPage(1);
      await facade.openHistoryDetail(item);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(2);
      expect(apiMock['getHistoryCompletionTextChunks']).toHaveBeenCalledTimes(1);
      expect(facade.historyError()).toBeNull();
      expect(facade.selectedHistoryDetail()).toBeNull();
    });

    it('respects both retry delays across browser returns and explicit retries', async () => {
      const limited = new HttpErrorResponse({
        status: 429,
        headers: new HttpHeaders({ 'Retry-After': '2' }),
        error: { status: 429, errorCode: API_ERROR_CODES.Common_TooManyRequests },
      });
      apiMock['getCurrentCompletion'].mockRejectedValueOnce(limited).mockResolvedValueOnce(absent);
      apiMock['getCompletionHistory'].mockRejectedValueOnce(limited).mockResolvedValueOnce(history);
      await facade.readVisibleHistory();
      await facade.readVisibleHistory();
      await facade.retryHistoryRead();
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(1);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(2000);
      await facade.retryHistoryRead();
      await facade.retryCurrentCompletionRead();
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.historyItems()).toEqual([item]);
    });

    it('does not start duplicate reads on return or any report reads after exit', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(absent);
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history);
      await Promise.all([facade.readVisibleHistory(), facade.readVisibleHistory()]);
      facade.exitPortal();
      await Promise.all([
        facade.loadCurrentCompletion(),
        facade.loadCompletionHistoryPage(1),
        facade.readVisibleHistory(),
        facade.loadCurrentCompletionPhotosPage(2),
        facade.openHistoryDetail(item),
        facade.readTaskOnReturn(true),
      ]);
      expect(apiMock['getCompletionHistory']).toHaveBeenCalledTimes(1);
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(1);
      expect(apiMock['getCurrentCompletionPhotos']).not.toHaveBeenCalled();
      expect(apiMock['getHistoryCompletionTextChunks']).not.toHaveBeenCalled();
      expect(facade.historyItems()).toEqual([]);
      expect(facade.currentCompletionAbsent()).toBe(false);
    });

    it('expires the worker session on a rejected history credential', async () => {
      apiMock['getCompletionHistory'].mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
      await facade.loadCompletionHistoryPage(1);
      expect(session.phase()).toBe('expired');
      expect(facade.historyRowVersion()).toBeNull();
      expect(facade.historyLoading()).toBe(false);
    });

    it('restores the selected photo page while a current summary is pending', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(absent).mockResolvedValueOnce({
        ...current,
        body: { ...photoItem, photoCount: 13 },
      });
      apiMock['getCurrentCompletionPhotos']
        .mockResolvedValueOnce({
          ...photos,
          body: {
            ...photos.body,
            metadata: {
              ...photos.body.metadata,
              pageNumber: 2,
              totalCount: 13,
              totalPages: 2,
              hasPreviousPage: true,
            },
          },
        })
        .mockRejectedValueOnce(missing);
      const pending = facade.loadCurrentCompletion();
      facade.restoreWorkspacePage('CurrentPhoto', 2, true);
      await pending;
      await vi.advanceTimersByTimeAsync(0);
      expect(apiMock['getCurrentCompletionPhotos']).toHaveBeenCalledWith(taskId, 2, 12, 'hrv-1');
      expect(facade.currentCompletionAbsent()).toBe(false);
      expect(facade.currentCompletion()?.photoPageNumber).toBe(2);
      expect(facade.currentCompletion()?.photos[0].blobUrl).toBe('blob:wp-test-1');
      facade.restoreWorkspacePage('CurrentPhoto', 1, true);
      await vi.advanceTimersByTimeAsync(0);
      expect(facade.currentCompletionError()?.status).toBe(404);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:wp-test-1');
    });

    it('stops after a second current conflict without launching a hidden list', async () => {
      apiMock['getCurrentCompletion'].mockRejectedValue(conflict);
      await facade.loadCurrentCompletion(3);
      expect(apiMock['getCurrentCompletion']).toHaveBeenCalledTimes(2);
      expect(apiMock['getCompletionHistory']).not.toHaveBeenCalled();
      expect(facade.currentCompletionError()?.status).toBe(409);
      expect(facade.currentCompletionLoading()).toBe(false);
    });

    it('ignores a credential error superseded during parsing', async () => {
      apiMock['getCurrentCompletion']
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }))
        .mockResolvedValueOnce(absent);
      const pending = facade.loadCurrentCompletion();
      await Promise.resolve();
      await facade.loadCurrentCompletion();
      await pending;
      expect(session.phase()).toBe('task');
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(facade.globalError()).toBeNull();
    });

    it('ignores protected media resolving after session teardown', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(current);
      apiMock['getCurrentCompletionPhotos'].mockResolvedValueOnce(photos);
      apiMock['getPhoto'].mockImplementationOnce(async () => {
        session.clearSession();
        return new Blob(['img'], { type: 'image/jpeg' });
      });
      await facade.loadCurrentCompletion();
      expect(apiMock['getPhoto']).toHaveBeenCalledTimes(1);
      expect(createObjectUrlSpy).not.toHaveBeenCalled();
      expect(facade.currentCompletion()).toBeNull();
      expect(facade.currentCompletionError()).toBeNull();
    });

    it('defers history and task refresh while submitting a completion', async () => {
      facade.completeSubmitting.set(true);
      await Promise.all([
        facade.readTaskOnReturn(true),
        facade.readVisibleHistory(),
        facade.loadCurrentCompletion(),
        facade.loadCompletionHistoryPage(1),
      ]);
      expect(apiMock['getTaskDetail']).not.toHaveBeenCalled();
      expect(apiMock['getCurrentCompletion']).not.toHaveBeenCalled();
      expect(apiMock['getCompletionHistory']).not.toHaveBeenCalled();
      facade.completeSubmitting.set(false);
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(absent);
      apiMock['getCompletionHistory'].mockResolvedValueOnce(history);
      await facade.readTaskOnReturn(true);
      expect(facade.historyItems()).toEqual([item]);
      expect(facade.currentCompletionAbsent()).toBe(true);
      expect(apiMock['getTaskDetail']).toHaveBeenCalledTimes(1);
    });

    it('ignores current responses after session cleanup', async () => {
      apiMock['getCurrentCompletion'].mockResolvedValueOnce(absent);
      const pending = facade.loadCurrentCompletion();
      session.clearSession();
      await pending;
      expect(facade.currentCompletionAbsent()).toBe(false);
      expect(facade.currentCompletionLoading()).toBe(false);
    });
  });
});
