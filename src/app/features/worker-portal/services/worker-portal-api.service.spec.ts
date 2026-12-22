import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideApiConfiguration } from '@api/api-configuration';
import { AuthService } from '@core/auth/auth.service';
import { TokenStorageService } from '@core/auth/token-storage.service';
import { bearerInterceptor } from '@core/http/bearer.interceptor';
import { errorInterceptor } from '@core/http/error.interceptor';
import { refreshInterceptor } from '@core/http/refresh.interceptor';
import { WorkerPortalAuthIsolationError } from '@core/http/utils/http-url.util';
import { environment } from '@env/environment';
import { TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKER_PORTAL_MUTATION_TIMEOUT_MS } from '../constants/worker-portal.constants';
import {
  isSafeNonNegativeInt64,
  isSafePositiveInt64,
  isValidUuid,
  isWorkerAttachmentDto,
  isWorkerBootstrapResponseDto,
  isWorkerCompleteTaskResponseDto,
  isWorkerCompletionTextDescriptorDto,
  isWorkerCurrentCompletionDto,
  isWorkerJoinSessionDto,
  isWorkerProgressUpdateResponseDto,
  isWorkerRecoveryReceiptDto,
  isWorkerRecoverySnapshotV1,
  isWorkerRejoinStatusResponseDto,
  isWorkerTaskDetailDto,
} from '../models/worker-portal.model';
import { WorkerPortalApiService, WorkerProjectionSafetyError } from './worker-portal-api.service';
import { WorkerPortalSessionService } from './worker-portal-session.service';

describe('WorkerPortalApiService', () => {
  let apiService: WorkerPortalApiService;
  let session: WorkerPortalSessionService;
  let httpTesting: HttpTestingController;
  let tokenStorage: TokenStorageService;

  const taskId = '11111111-1111-4111-8111-111111111111';
  const requestId = '22222222-2222-4222-8222-222222222222';
  const sid = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    localStorage.clear();
    const authServiceMock = {
      currentEpoch: 1,
      refreshToken: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([errorInterceptor, refreshInterceptor, bearerInterceptor]),
        ),
        provideHttpClientTesting(),
        provideApiConfiguration(environment.apiBaseUrl),
        TokenStorageService,
        { provide: AuthService, useValue: authServiceMock },
      ],
    });

    apiService = TestBed.inject(WorkerPortalApiService);
    session = TestBed.inject(WorkerPortalSessionService);
    httpTesting = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
    localStorage.clear();
  });

  it('calls bootstrap without Authorization header even when User token exists', async () => {
    tokenStorage.setAccessToken('owner-jwt');
    const promise = apiService.bootstrap('AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE');

    const req = httpTesting.expectOne(`${environment.apiBaseUrl}/api/worker-portal/bootstrap`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({
      accessToken: 'join-jwt',
      tokenType: 'Bearer',
      expiresAt: '2026-11-28T00:00:00Z',
      admissionReceiptId: 'rec-1',
    });

    const result = await promise;
    expect(result.admissionReceiptId).toBe('rec-1');
  });

  it('fails closed before HTTP call when calling WorkerTask endpoints while holding only WorkerJoin', async () => {
    const now = Date.now();
    session.setWorkerJoinPrincipal(
      {
        scheme: 'WorkerJoin',
        accessToken: 'join-jwt',
        expiresAtMs: now + 300_000,
        taskId,
        sid,
        generation: 1,
        admissionReceiptId: 'rec-1',
      },
      now,
    );

    await expect(apiService.getTaskDetail(taskId)).rejects.toBeInstanceOf(
      WorkerPortalAuthIsolationError,
    );
    httpTesting.expectNone(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}`);
  });

  it('disambiguates polymorphic joinTask responses (201 session vs 202 recovery receipt) via invoke$Response', async () => {
    const now = Date.now();
    session.setWorkerJoinPrincipal(
      {
        scheme: 'WorkerJoin',
        accessToken: 'join-jwt',
        expiresAtMs: now + 300_000,
        taskId,
        sid,
        generation: 1,
        admissionReceiptId: 'rec-1',
      },
      now,
    );

    const join201Promise = apiService.joinTask(taskId, 'Nguyen Van A', '0901234567');
    const req1 = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/join`,
    );
    expect(req1.request.headers.get('Authorization')).toBe('Bearer join-jwt');
    req1.flush(
      {
        accessToken: 'task-jwt',
        expiresAt: '2026-11-28T08:00:00Z',
        participantId: 'part-1',
        taskId,
        tokenType: 'Bearer',
        workerId: 'worker-1',
      },
      { status: 201, statusText: 'Created' },
    );
    const out1 = await join201Promise;
    expect(out1.kind).toBe('session');
    expect(out1.session?.workerId).toBe('worker-1');

    const join202Promise = apiService.joinTask(taskId, 'Nguyen Van A', '0901234567');
    const req2 = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/join`,
    );
    req2.flush(
      {
        accessToken: 'rec-jwt',
        expiresAt: '2026-11-28T00:15:00Z',
        pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
        requestId,
        status: 'Pending',
        tokenType: 'Bearer',
      },
      { status: 202, statusText: 'Accepted' },
    );
    const out2 = await join202Promise;
    expect(out2.kind).toBe('recovery');
    expect(out2.recovery?.requestId).toBe(requestId);
  });

  it('sends ZERO body on redeemRejoinRequest with WorkerRecovery token', async () => {
    const now = Date.now();
    session.setWorkerRecoveryPrincipal(
      {
        scheme: 'WorkerRecovery',
        accessToken: 'rec-jwt',
        expiresAtMs: now + 900_000,
        expiresAtIso: new Date(now + 900_000).toISOString(),
        taskId,
        requestId,
        admissionReceiptId: 'rec-1',
        status: 'Approved',
      },
      now,
    );

    const promise = apiService.redeemRejoinRequest(taskId, requestId);
    const req = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}/redeem`,
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    expect(req.request.headers.get('Authorization')).toBe('Bearer rec-jwt');
    req.flush({
      accessToken: 'task-jwt',
      expiresAt: '2026-11-28T08:00:00Z',
      participantId: 'part-1',
      taskId,
      tokenType: 'Bearer',
      workerId: 'worker-1',
    });

    const redeemed = await promise;
    expect(redeemed.accessToken).toBe('task-jwt');
  });

  it('captures X-History-RowVersion via invoke$Response, passes continuity token, and rejects unsafe Int64 fail-closed', async () => {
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

    const historyPromise = apiService.getCompletionHistory(taskId, 2, 10, 'hrv-1');
    const req = httpTesting.expectOne(
      (r) =>
        r.url ===
          `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/completion-history` &&
        r.params.get('pageNumber') === '2' &&
        r.params.get('historyRowVersion') === 'hrv-1',
    );
    req.flush(
      {
        items: [
          {
            completedAt: '2026-11-27T10:00:00Z',
            completedByWorkerId: 'w-1',
            completionNotes: { isNull: false, chunkCount: 1 },
            historyOrdinal: 1,
            photoCount: 1,
            reworkReason: { isNull: true, chunkCount: 0 },
            reworkRequestedAt: null,
          },
        ],
        metadata: {
          pageNumber: 2,
          pageSize: 10,
          totalCount: 11,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        },
      },
      { headers: { 'X-History-RowVersion': 'hrv-1' } },
    );

    const historyRes = await historyPromise;
    expect(historyRes.historyRowVersion).toBe('hrv-1');
    expect(historyRes.body.items[0].historyOrdinal).toBe(1);

    // Int64 overflow (> Number.MAX_SAFE_INTEGER) rejected BEFORE sending HTTP request
    await expect(
      apiService.getHistoryCompletionPhotos(taskId, Number.MAX_SAFE_INTEGER + 1, 1, 10, 'hrv-1'),
    ).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    httpTesting.expectNone(
      (r) => r.url.includes('/completion-history/') && r.url.includes('/photos'),
    );

    // Int64 overflow returned inside response body rejected fail-closed
    const overflowPromise = apiService.getCompletionHistory(taskId, 1, 10);
    const reqOverflow = httpTesting.expectOne(
      (r) =>
        r.url === `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/completion-history`,
    );
    reqOverflow.flush(
      {
        items: [
          {
            completedAt: '2026-11-27T10:00:00Z',
            completedByWorkerId: 'w-1',
            completionNotes: { isNull: true, chunkCount: 0 },
            historyOrdinal: Number('9007199254740993'),
            photoCount: 0,
            reworkReason: { isNull: true, chunkCount: 0 },
            reworkRequestedAt: null,
          },
        ],
        metadata: {
          pageNumber: 1,
          pageSize: 10,
          totalCount: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
      { headers: { 'X-History-RowVersion': 'hrv-1' } },
    );
    await expect(overflowPromise).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
  });

  it('selects exact getPhoto variant ($Jpeg/$Png/$Webp) and triggers TimeoutError on mutation stall', async () => {
    vi.useFakeTimers();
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

    const pngPromise = apiService.getPhoto(taskId, 'photo-png', 'image/png');
    const pngReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos/photo-png`,
    );
    expect(pngReq.request.headers.get('Accept')).toBe('image/png');
    pngReq.flush(new Blob(['png'], { type: 'image/png' }));
    expect((await pngPromise).type).toBe('image/png');

    const stallPromise = apiService.createProgressUpdate(taskId, {
      note: 'Spraying row 2',
      issueFlag: 'None',
      rowVersion: 'rv-1',
    });
    const stallReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/progress-updates`,
    );
    vi.advanceTimersByTime(WORKER_PORTAL_MUTATION_TIMEOUT_MS + 10);
    await expect(stallPromise).rejects.toBeInstanceOf(TimeoutError);
    expect(stallReq.cancelled).toBe(false);
    stallReq.flush(null, { status: 0, statusText: 'Aborted' });
  });

  it('covers remaining WorkerJoin/WorkerRecovery/WorkerTask endpoints and runtime model validators', async () => {
    const now = Date.now();
    session.setWorkerJoinPrincipal(
      {
        scheme: 'WorkerJoin',
        accessToken: 'join-jwt',
        expiresAtMs: now + 300_000,
        taskId,
        sid,
        generation: 1,
        admissionReceiptId: 'rec-1',
      },
      now,
    );

    const rejoinPromise = apiService.createRejoinRequest(taskId, 'Nguyen Van A', '0901234567');
    const rejoinReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests`,
    );
    rejoinReq.flush({
      accessToken: 'rec-jwt',
      expiresAt: '2026-11-28T00:15:00Z',
      pollUrl: `/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
      requestId,
      status: 'Pending',
      tokenType: 'Bearer',
    });
    expect((await rejoinPromise).requestId).toBe(requestId);

    session.setWorkerRecoveryPrincipal(
      {
        scheme: 'WorkerRecovery',
        accessToken: 'rec-jwt',
        expiresAtMs: now + 900_000,
        expiresAtIso: new Date(now + 900_000).toISOString(),
        taskId,
        requestId,
        admissionReceiptId: 'rec-1',
        status: 'Pending',
      },
      now,
    );
    const pollPromise = apiService.getRejoinRequestStatus(taskId, requestId);
    const pollReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
    );
    pollReq.flush({ requestId, status: 'Approved', expiresAt: '2026-11-28T00:15:00Z' });
    expect((await pollPromise).status).toBe('Approved');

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

    const detailPromise = apiService.getTaskDetail(taskId);
    const detailReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}`,
    );
    detailReq.flush(
      {
        id: taskId,
        executionDate: '2026-11-27',
        notes: null,
        reworkReason: null,
        rowVersion: 'rv-body',
        startedAt: null,
        status: 'InProgress',
        target: {
          scope: 'Orchard',
          zoneName: null,
          rowName: null,
          plantCode: null,
          targetZoneId: null,
          targetRowId: null,
          targetPlantId: null,
        },
        taskType: 'RoutineCare',
        workInstructions: 'Do care',
      },
      { headers: { 'X-Task-RowVersion': 'rv-hdr' } },
    );
    expect((await detailPromise).taskRowVersion).toBe('rv-hdr');

    const resPromise = apiService.getResources(taskId, 1, 12);
    httpTesting
      .expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/resources?pageNumber=1&pageSize=12`,
      )
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 },
      });
    expect((await resPromise).items).toEqual([]);

    const plantsPromise = apiService.getTargetPlants(taskId, 1, 12);
    httpTesting
      .expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/target-plants?pageNumber=1&pageSize=12`,
      )
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 },
      });
    expect((await plantsPromise).items).toEqual([]);

    const progListPromise = apiService.getProgressUpdates(taskId, 1, 12);
    httpTesting
      .expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/progress-updates?pageNumber=1&pageSize=12`,
      )
      .flush({
        items: [],
        metadata: { pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 },
      });
    expect((await progListPromise).items).toEqual([]);

    const progCreatePromise = apiService.createProgressUpdate(taskId, {
      note: 'Row done',
      issueFlag: 'None',
      rowVersion: 'rv-hdr',
    });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/progress-updates`)
      .flush({
        id: 'pu-1',
        taskId,
        note: 'Row done',
        issueFlag: 'None',
        rowVersion: 'rv-2',
        updatedAt: '2026-11-27T08:00:00Z',
      });
    expect((await progCreatePromise).taskRowVersion).toBe('rv-2');

    const uploadPromise = apiService.uploadPhoto(
      taskId,
      new Blob(['jpg'], { type: 'image/jpeg' }),
      'idem-upload-1',
    );
    const uploadReq = httpTesting.expectOne(
      `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos`,
    );
    expect(uploadReq.request.headers.get('Idempotency-Key')).toBe('idem-upload-1');
    uploadReq.flush({
      id: 'ph-1',
      taskId,
      contentType: 'image/jpeg',
      downloadUrl: '/api/worker-portal/tasks/1/photos/ph-1',
      fileName: 'p.jpg',
      fileSize: 3,
      width: 10,
      height: 10,
      uploadedAt: '2026-11-27T08:00:00Z',
    });
    expect((await uploadPromise).id).toBe('ph-1');

    const jpegPromise = apiService.getPhoto(taskId, 'ph-1', 'image/jpeg');
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos/ph-1`)
      .flush(new Blob(['j'], { type: 'image/jpeg' }));
    expect((await jpegPromise).type).toBe('image/jpeg');

    const webpPromise = apiService.getPhoto(taskId, 'ph-2', 'image/webp');
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos/ph-2`)
      .flush(new Blob(['w'], { type: 'image/webp' }));
    expect((await webpPromise).type).toBe('image/webp');

    const completePromise = apiService.completeTask(taskId, {
      photoAttachmentIds: ['ph-1'],
      completionNotes: 'Done',
      rowVersion: 'rv-2',
    });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/complete`)
      .flush({ id: taskId, rowVersion: 'rv-3', status: 'Completed' });
    expect((await completePromise).body.status).toBe('Completed');

    const curCompPromise = apiService.getCurrentCompletion(taskId);
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/current-completion`)
      .flush(
        {
          completedAt: '2026-11-27T09:00:00Z',
          completedByWorkerId: 'w-1',
          completionNotes: { isNull: false, chunkCount: 1 },
          photoCount: 1,
          reworkReason: { isNull: true, chunkCount: 0 },
        },
        { headers: { 'X-History-RowVersion': 'hrv-cur-1' } },
      );
    expect((await curCompPromise).historyRowVersion).toBe('hrv-cur-1');

    const curPhotosPromise = apiService.getCurrentCompletionPhotos(taskId, 1, 12, 'hrv-cur-1');
    httpTesting
      .expectOne(
        (r) =>
          r.url ===
            `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/current-completion/photos` &&
          r.params.get('pageNumber') === '1' &&
          r.params.get('pageSize') === '12' &&
          r.params.get('historyRowVersion') === 'hrv-cur-1',
      )
      .flush(
        {
          items: [
            {
              id: 'ph-1',
              contentType: 'image/jpeg',
              downloadUrl: '/x',
              fileName: 'p.jpg',
              fileSize: 3,
              photoOrdinal: 1,
              uploadedAt: '2026-11-27T09:00:00Z',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        { headers: { 'X-History-RowVersion': 'hrv-cur-1' } },
      );
    expect((await curPhotosPromise).body.items).toHaveLength(1);

    const curChunksPromise = apiService.getCurrentCompletionTextChunks(
      taskId,
      'completionNotes',
      1,
      50,
      'hrv-cur-1',
    );
    httpTesting
      .expectOne(
        (r) =>
          r.url ===
            `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/current-completion/text-chunks` &&
          r.params.get('field') === 'completionNotes' &&
          r.params.get('historyRowVersion') === 'hrv-cur-1',
      )
      .flush(
        {
          items: [{ chunkOrdinal: 1, text: 'Ok' }],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        { headers: { 'X-History-RowVersion': 'hrv-cur-1' } },
      );
    expect((await curChunksPromise).body.items[0].text).toBe('Ok');

    const histPhotosPromise = apiService.getHistoryCompletionPhotos(taskId, 1, 1, 12, 'hrv-cur-1');
    httpTesting
      .expectOne(
        (r) =>
          r.url ===
            `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/completion-history/1/photos` &&
          r.params.get('historyRowVersion') === 'hrv-cur-1' &&
          r.params.get('pageNumber') === '1',
      )
      .flush(
        {
          items: [
            {
              id: 'ph-1',
              contentType: 'image/jpeg',
              downloadUrl: '/x',
              fileName: 'p.jpg',
              fileSize: 3,
              photoOrdinal: 1,
              uploadedAt: '2026-11-27T09:00:00Z',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 12,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        { headers: { 'X-History-RowVersion': 'hrv-cur-1' } },
      );
    expect((await histPhotosPromise).body.items).toHaveLength(1);

    const histChunksPromise = apiService.getHistoryCompletionTextChunks(
      taskId,
      1,
      'reworkReason',
      1,
      50,
      'hrv-cur-1',
    );
    httpTesting
      .expectOne(
        (r) =>
          r.url ===
            `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/completion-history/1/text-chunks` &&
          r.params.get('field') === 'reworkReason' &&
          r.params.get('historyRowVersion') === 'hrv-cur-1',
      )
      .flush(
        {
          items: [{ chunkOrdinal: 1, text: 'Redo edge' }],
          metadata: {
            pageNumber: 1,
            pageSize: 50,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        { headers: { 'X-History-RowVersion': 'hrv-cur-1' } },
      );
    expect((await histChunksPromise).body.items[0].text).toBe('Redo edge');
    expect(apiService.generateIdempotencyKey().length).toBeGreaterThan(10);

    // Direct runtime model guards coverage (valid + invalid shapes)
    expect(isValidUuid(taskId)).toBe(true);
    expect(isValidUuid('bad-uuid')).toBe(false);
    expect(isSafePositiveInt64(0)).toBe(false);
    expect(isSafeNonNegativeInt64(-1)).toBe(false);
    expect(isWorkerBootstrapResponseDto(null)).toBe(false);
    expect(isWorkerJoinSessionDto(null)).toBe(false);
    expect(isWorkerRecoveryReceiptDto(null)).toBe(false);
    expect(isWorkerRejoinStatusResponseDto(null)).toBe(false);
    expect(isWorkerTaskDetailDto(null)).toBe(false);
    expect(isWorkerProgressUpdateResponseDto(null)).toBe(false);
    expect(isWorkerAttachmentDto(null)).toBe(false);
    expect(isWorkerCompleteTaskResponseDto(null)).toBe(false);
    expect(isWorkerCompletionTextDescriptorDto(null)).toBe(false);
    expect(isWorkerCurrentCompletionDto(null)).toBe(false);
    expect(
      isWorkerRecoverySnapshotV1({
        taskId,
        requestId,
        admissionReceiptId: 'rec-1',
        accessToken: 'jwt',
        expiresAt: '2026-11-28T00:15:00Z',
      }),
    ).toBe(true);
    expect(isWorkerRecoverySnapshotV1(null)).toBe(false);
  });

  it('rejects malformed payload schemas fail-closed across Worker Portal endpoints', async () => {
    const now = Date.now();
    const badBootstrap = apiService.bootstrap('AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE');
    httpTesting.expectOne(`${environment.apiBaseUrl}/api/worker-portal/bootstrap`).flush({});
    await expect(badBootstrap).rejects.toBeInstanceOf(WorkerPortalAuthIsolationError);

    session.setWorkerJoinPrincipal(
      {
        scheme: 'WorkerJoin',
        accessToken: 'join-jwt',
        expiresAtMs: now + 300_000,
        taskId,
        sid,
        generation: 1,
        admissionReceiptId: 'rec-1',
      },
      now,
    );
    const badJoin = apiService.joinTask(taskId, 'A', '1');
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/join`)
      .flush({}, { status: 201, statusText: 'Created' });
    await expect(badJoin).rejects.toBeInstanceOf(WorkerPortalAuthIsolationError);

    const badRejoin = apiService.createRejoinRequest(taskId, 'A', '1');
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests`)
      .flush({});
    await expect(badRejoin).rejects.toBeInstanceOf(WorkerPortalAuthIsolationError);

    session.setWorkerRecoveryPrincipal(
      {
        scheme: 'WorkerRecovery',
        accessToken: 'rec-jwt',
        expiresAtMs: now + 900_000,
        expiresAtIso: new Date(now + 900_000).toISOString(),
        taskId,
        requestId,
        admissionReceiptId: 'rec-1',
        status: 'Pending',
      },
      now,
    );
    const badPoll = apiService.getRejoinRequestStatus(taskId, requestId);
    httpTesting
      .expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}`,
      )
      .flush({});
    await expect(badPoll).rejects.toBeInstanceOf(WorkerPortalAuthIsolationError);

    const badRedeem = apiService.redeemRejoinRequest(taskId, requestId);
    httpTesting
      .expectOne(
        `${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/rejoin-requests/${requestId}/redeem`,
      )
      .flush({});
    await expect(badRedeem).rejects.toBeInstanceOf(WorkerPortalAuthIsolationError);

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
    const badDetail = apiService.getTaskDetail(taskId);
    httpTesting.expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}`).flush({});
    await expect(badDetail).rejects.toBeInstanceOf(WorkerProjectionSafetyError);

    const badProg = apiService.createProgressUpdate(taskId, {
      note: 'x',
      issueFlag: 'None',
      rowVersion: 'rv-1',
    });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/progress-updates`)
      .flush({});
    await expect(badProg).rejects.toBeInstanceOf(WorkerProjectionSafetyError);

    const badUpload = apiService.uploadPhoto(taskId, new Blob(['a']), 'idem-bad-1');
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/photos`)
      .flush({});
    await expect(badUpload).rejects.toBeInstanceOf(WorkerProjectionSafetyError);

    for (const [status, id, state] of [
      [201, taskId, 'Completed'],
      [200, 'different-task', 'Completed'],
      [200, taskId, 'InProgress'],
    ] as const) {
      const invalid = apiService.completeTask(taskId, {
        photoAttachmentIds: ['ph-1'],
        completionNotes: null,
        rowVersion: 'rv-1',
      });
      httpTesting
        .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/complete`)
        .flush({ id, status: state, rowVersion: 'rv-2' }, { status, statusText: 'OK' });
      await expect(invalid).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }

    const badComplete = apiService.completeTask(taskId, {
      photoAttachmentIds: ['ph-1'],
      completionNotes: null,
      rowVersion: 'rv-1',
    });
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/complete`)
      .flush({});
    await expect(badComplete).rejects.toBeInstanceOf(WorkerProjectionSafetyError);

    const badCurComp = apiService.getCurrentCompletion(taskId);
    httpTesting
      .expectOne(`${environment.apiBaseUrl}/api/worker-portal/tasks/${taskId}/current-completion`)
      .flush({}, { headers: { 'X-History-RowVersion': 'hrv-1' } });
    await expect(badCurComp).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
  });

  it('accepts only versioned HTTP 200 null as current absence', async () => {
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

    const headers = { 'X-History-RowVersion': 'v1' };
    const pending = apiService.getCurrentCompletion(taskId);
    httpTesting
      .expectOne((r) => r.url.endsWith('/current-completion'))
      .flush(null, { status: 200, statusText: 'OK', headers });
    expect(await pending).toMatchObject({ body: null, historyRowVersion: 'v1' });
    for (const options of [
      { status: 200, statusText: 'OK' },
      { status: 204, statusText: 'No Content', headers },
    ]) {
      const invalid = apiService.getCurrentCompletion(taskId);
      httpTesting.expectOne((r) => r.url.endsWith('/current-completion')).flush(null, options);
      await expect(invalid).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
    const body = {
      completedAt: '2026-12-20T00:00:00Z',
      completedByWorkerId: null,
      photoCount: 0,
      completionNotes: { isNull: true, chunkCount: 0 },
      reworkReason: { isNull: true, chunkCount: 0 },
    };
    for (const patch of [
      { completedAt: '2026-02-30T00:00:00Z' },
      { completedByWorkerId: 12 },
      { photoCount: Number.MAX_SAFE_INTEGER + 1 },
      { completionNotes: { isNull: true, chunkCount: 2 } },
    ]) {
      const invalid = apiService.getCurrentCompletion(taskId);
      httpTesting
        .expectOne((r) => r.url.endsWith('/current-completion'))
        .flush({ ...body, ...patch }, { headers });
      await expect(invalid).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
  });

  it('passes history ordinal zero to both child GETs and accepts zero-based photo and chunk DTOs', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28800000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    const headers = { 'X-History-RowVersion': 'v1' };
    const metadata = {
      pageNumber: 1,
      pageSize: 12,
      totalCount: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    const empty = { isNull: true, chunkCount: 0 };
    const record = {
      completedAt: '2026-12-20T10:00:00Z',
      completedByWorkerId: null,
      completionNotes: { isNull: false, chunkCount: 1 },
      reworkReason: empty,
      reworkRequestedAt: null,
      photoCount: 1,
      historyOrdinal: 0,
    };

    const pending = apiService.getCompletionHistory(taskId, 1, 12);
    httpTesting
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/completion-history'))
      .flush({ items: [record], metadata }, { headers });
    const history = await pending;
    expect(history.body.items).toEqual([record]);
    const ordinal = history.body.items[0].historyOrdinal;
    const version = history.historyRowVersion ?? undefined;
    const photos = apiService.getHistoryCompletionPhotos(taskId, ordinal, 1, 12, version);
    const photo = {
      id: requestId,
      contentType: 'image/jpeg',
      fileName: 'photo.jpg',
      fileSize: 12,
      photoOrdinal: 0,
      downloadUrl: '/photo',
      uploadedAt: record.completedAt,
    };
    httpTesting
      .expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.endsWith('/completion-history/0/photos') &&
          r.params.get('historyRowVersion') === 'v1',
      )
      .flush({ items: [photo], metadata }, { headers });
    expect((await photos).body.items).toEqual([photo]);
    const chunks = apiService.getHistoryCompletionTextChunks(
      taskId,
      ordinal,
      'completionNotes',
      1,
      12,
      version,
    );
    const chunk = { chunkOrdinal: 0, text: 'First' };
    httpTesting
      .expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url.endsWith('/completion-history/0/text-chunks') &&
          r.params.get('historyRowVersion') === 'v1',
      )
      .flush({ items: [chunk], metadata }, { headers });
    expect((await chunks).body.items).toEqual([chunk]);
  });

  it('rejects invalid history path ordinals and page zero before dispatch', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28800000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    for (const [ordinal, page] of [
      [-1, 1],
      [0.5, 1],
      [Number.MAX_SAFE_INTEGER + 1, 1],
      [0, 0],
    ]) {
      await expect(
        apiService.getHistoryCompletionPhotos(taskId, ordinal, page, 12, 'v1'),
      ).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
      await expect(
        apiService.getHistoryCompletionTextChunks(
          taskId,
          ordinal,
          'completionNotes',
          page,
          12,
          'v1',
        ),
      ).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
    await expect(apiService.getCompletionHistory(taskId, 0, 12)).rejects.toBeInstanceOf(
      WorkerProjectionSafetyError,
    );
    httpTesting.expectNone(() => true);
  });

  it('rejects invalid history records and child DTOs even with matching versions and page counts', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 28800000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );
    const headers = { 'X-History-RowVersion': 'v1' };
    const metadata = {
      pageNumber: 1,
      pageSize: 12,
      totalCount: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    const empty = { isNull: true, chunkCount: 0 };
    const record = {
      completedAt: '2026-12-20T10:00:00Z',
      completedByWorkerId: null,
      completionNotes: empty,
      reworkReason: empty,
      reworkRequestedAt: null,
      photoCount: 0,
      historyOrdinal: 1,
    };
    for (const payload of [
      { items: [record] },
      ...[
        { historyOrdinal: -1 },
        { historyOrdinal: 0.5 },
        { historyOrdinal: Number.MAX_SAFE_INTEGER + 1 },
        { reworkRequestedAt: '2026-02-30T12:00:00Z' },
        { completedByWorkerId: 42 },
        { reworkReason: { isNull: true, chunkCount: 1 } },
      ].map((patch) => ({ items: [{ ...record, ...patch }], metadata })),
    ]) {
      const page = apiService.getCompletionHistory(taskId, 1, 12);
      httpTesting
        .expectOne((r) => r.url.endsWith('/completion-history'))
        .flush(payload, { headers });
      await expect(page).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
    const photo = {
      id: requestId,
      contentType: 'image/jpeg',
      fileName: 'photo.jpg',
      fileSize: 12,
      photoOrdinal: 1,
      downloadUrl: '/photo',
      uploadedAt: record.completedAt,
    };
    for (const historical of [false, true]) {
      const path = historical ? '/completion-history/1' : '/current-completion';
      for (const patch of [
        { photoOrdinal: -1 },
        { photoOrdinal: 0.5 },
        { photoOrdinal: Number.MAX_SAFE_INTEGER + 1 },
        { fileSize: Number.MAX_SAFE_INTEGER + 1 },
        { downloadUrl: null },
        { uploadedAt: 'invalid' },
      ]) {
        const page = historical
          ? apiService.getHistoryCompletionPhotos(taskId, 1, 1, 12, 'v1')
          : apiService.getCurrentCompletionPhotos(taskId, 1, 12, 'v1');
        httpTesting
          .expectOne(
            (r) => r.url.endsWith(path + '/photos') && r.params.get('historyRowVersion') === 'v1',
          )
          .flush({ items: [{ ...photo, ...patch }], metadata }, { headers });
        await expect(page).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
      }
      for (const chunk of [
        { chunkOrdinal: -1, text: 'negative' },
        { chunkOrdinal: 0.5, text: 'fraction' },
        { chunkOrdinal: Number.MAX_SAFE_INTEGER + 1, text: 'unsafe' },
        { chunkOrdinal: 1, text: null },
      ]) {
        const page = historical
          ? apiService.getHistoryCompletionTextChunks(taskId, 1, 'reworkReason', 1, 12, 'v1')
          : apiService.getCurrentCompletionTextChunks(taskId, 'completionNotes', 1, 12, 'v1');
        httpTesting
          .expectOne(
            (r) =>
              r.url.endsWith(path + '/text-chunks') && r.params.get('historyRowVersion') === 'v1',
          )
          .flush({ items: [chunk], metadata }, { headers });
        await expect(page).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
      }
    }
  });

  it('rejects missing continuity before dispatch and missing or changed photo headers', async () => {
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

    const metadata = {
      pageNumber: 1,
      pageSize: 12,
      totalCount: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    for (const payload of [
      { items: null, metadata },
      { items: [], metadata: { ...metadata, totalCount: Number.MAX_SAFE_INTEGER + 1 } },
      { items: [], metadata: { ...metadata, hasNextPage: true } },
      { items: [], metadata: { ...metadata, pageNumber: 2 } },
    ]) {
      const pending = apiService.getCompletionHistory(taskId, 1, 12);
      httpTesting
        .expectOne((r) => r.url.endsWith('/completion-history'))
        .flush(payload, { headers: { 'X-History-RowVersion': 'v1' } });
      await expect(pending).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
    await expect(apiService.getCompletionHistory(taskId, 2, 12)).rejects.toBeInstanceOf(
      WorkerProjectionSafetyError,
    );
    for (const version of [null, 'v2', ' ']) {
      const page = apiService.getCurrentCompletionPhotos(taskId, 1, 12, 'v1');
      httpTesting
        .expectOne((r) => r.url.endsWith('/photos'))
        .flush(
          {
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
          version === null ? {} : { headers: { 'X-History-RowVersion': version } },
        );
      await expect(page).rejects.toBeInstanceOf(WorkerProjectionSafetyError);
    }
  });
});
