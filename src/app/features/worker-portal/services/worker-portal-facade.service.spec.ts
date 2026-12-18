import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/http/constants/http-error.constants';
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
        historyRowVersion: null,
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

    await vi.advanceTimersByTimeAsync(15_000);
    expect(apiMock['redeemRejoinRequest']).toHaveBeenCalledTimes(1);
    expect(session.phase()).toBe('task');
    expect(sessionStorage.getItem(WORKER_PORTAL_RECOVERY_STORAGE_KEY)).toBeNull();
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
          { chunkOrdinal: 2, text: ' world' },
          { chunkOrdinal: 1, text: 'Hello' },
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
    apiMock['getCompletionHistory'].mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 503,
        error: { traceId: 'history-read-failure' },
      }),
    );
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
        items: [{ chunkOrdinal: 1, text: 'Completed nicely' }],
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
            photoOrdinal: 1,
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

    apiMock['completeTask'].mockResolvedValueOnce({
      body: { id: taskId, rowVersion: 'rv-3', status: 'Completed' },
      taskRowVersion: 'rv-3',
      historyRowVersion: null,
    });
    expect(await facade.submitCompleteTask('All done')).toBe(true);
    expect(facade.photoQueue()).toEqual([]);
    facade.closeHistoryDetail();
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
            photoOrdinal: 1,
            uploadedAt: '2026-11-27T08:00:00Z',
          },
        ],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 1, totalPages: 1 },
      },
      taskRowVersion: null,
      historyRowVersion: 'hrv-h1',
    });
    await facade.openHistoryDetail({
      completedAt: '2026-11-27T08:00:00Z',
      completedByWorkerId: 'w-1',
      completionNotes: { isNull: true, chunkCount: 0 },
      historyOrdinal: 1,
      photoCount: 1,
      reworkReason: { isNull: true, chunkCount: 0 },
      reworkRequestedAt: null,
    });
    expect(facade.selectedHistoryDetail()?.photos[0].blobUrl).toContain('blob:');
    facade.closeHistoryDetail();
  });
});
