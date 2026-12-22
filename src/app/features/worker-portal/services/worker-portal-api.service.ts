import { HttpContext, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import { workerPortalBootstrap } from '@api/fn/worker-portal/worker-portal-bootstrap';
import { workerPortalCompleteTask } from '@api/fn/worker-portal/worker-portal-complete-task';
import { workerPortalCreateProgressUpdate } from '@api/fn/worker-portal/worker-portal-create-progress-update';
import { workerPortalCreateRejoinRequest } from '@api/fn/worker-portal/worker-portal-create-rejoin-request';
import { workerPortalGetCompletionHistory } from '@api/fn/worker-portal/worker-portal-get-completion-history';
import { workerPortalGetCurrentCompletion } from '@api/fn/worker-portal/worker-portal-get-current-completion';
import { workerPortalGetCurrentCompletionPhotos } from '@api/fn/worker-portal/worker-portal-get-current-completion-photos';
import { workerPortalGetCurrentCompletionTextChunks } from '@api/fn/worker-portal/worker-portal-get-current-completion-text-chunks';
import { workerPortalGetHistoryCompletionPhotos } from '@api/fn/worker-portal/worker-portal-get-history-completion-photos';
import { workerPortalGetHistoryCompletionTextChunks } from '@api/fn/worker-portal/worker-portal-get-history-completion-text-chunks';
import { workerPortalGetPhoto$Jpeg } from '@api/fn/worker-portal/worker-portal-get-photo-jpeg';
import { workerPortalGetPhoto$Png } from '@api/fn/worker-portal/worker-portal-get-photo-png';
import { workerPortalGetPhoto$Webp } from '@api/fn/worker-portal/worker-portal-get-photo-webp';
import { workerPortalGetProgressUpdates } from '@api/fn/worker-portal/worker-portal-get-progress-updates';
import { workerPortalGetRejoinRequestStatus } from '@api/fn/worker-portal/worker-portal-get-rejoin-request-status';
import { workerPortalGetResources } from '@api/fn/worker-portal/worker-portal-get-resources';
import { workerPortalGetTargetPlants } from '@api/fn/worker-portal/worker-portal-get-target-plants';
import { workerPortalGetTaskDetail } from '@api/fn/worker-portal/worker-portal-get-task-detail';
import { workerPortalJoinTask } from '@api/fn/worker-portal/worker-portal-join-task';
import { workerPortalRedeemRejoinRequest } from '@api/fn/worker-portal/worker-portal-redeem-rejoin-request';
import { workerPortalUploadPhoto } from '@api/fn/worker-portal/worker-portal-upload-photo';
import { CompleteWorkerTaskRequest as CompleteWorkerTaskRequestDto } from '@api/models/complete-worker-task-request';
import { CreateWorkerProgressUpdateRequest as CreateWorkerProgressUpdateRequestDto } from '@api/models/create-worker-progress-update-request';
import { PaginatedListOfWorkerProgressUpdateItemResponse as PaginatedListOfWorkerProgressUpdateItemDto } from '@api/models/paginated-list-of-worker-progress-update-item-response';
import { PaginatedListOfWorkerResourceItemResponse as PaginatedListOfWorkerResourceItemDto } from '@api/models/paginated-list-of-worker-resource-item-response';
import { PaginatedListOfWorkerTargetPlantItemResponse as PaginatedListOfWorkerTargetPlantItemDto } from '@api/models/paginated-list-of-worker-target-plant-item-response';
import { WorkerAttachmentResponse as WorkerAttachmentDto } from '@api/models/worker-attachment-response';
import { WorkerBootstrapResponse as WorkerBootstrapResponseDto } from '@api/models/worker-bootstrap-response';
import { WorkerCompleteTaskResponse as WorkerCompleteTaskResponseDto } from '@api/models/worker-complete-task-response';
import { WorkerCurrentCompletionResponse as WorkerCurrentCompletionDto } from '@api/models/worker-current-completion-response';
import { WorkerJoinSessionResponse as WorkerJoinSessionDto } from '@api/models/worker-join-session-response';
import { WorkerPortalPaginatedListOfWorkerCompletionHistoryItemResponse as WorkerPortalPaginatedListOfWorkerCompletionHistoryItemDto } from '@api/models/worker-portal-paginated-list-of-worker-completion-history-item-response';
import { WorkerPortalPaginatedListOfWorkerCompletionPhotoItemResponse as WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto } from '@api/models/worker-portal-paginated-list-of-worker-completion-photo-item-response';
import { WorkerPortalPaginatedListOfWorkerCompletionTextChunkResponse as WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto } from '@api/models/worker-portal-paginated-list-of-worker-completion-text-chunk-response';
import { WorkerPortalPaginationMetadata } from '@api/models/worker-portal-pagination-metadata';
import { WorkerProgressUpdateResponse as WorkerProgressUpdateResponseDto } from '@api/models/worker-progress-update-response';
import { WorkerRecoveryReceiptResponse as WorkerRecoveryReceiptDto } from '@api/models/worker-recovery-receipt-response';
import { WorkerRejoinStatusResponse as WorkerRejoinStatusResponseDto } from '@api/models/worker-rejoin-status-response';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import {
  WORKER_PORTAL_BEARER_TOKEN,
  WORKER_PORTAL_REQUIRED_SCHEME,
  WorkerPortalAuthScheme,
} from '@core/constants/http-context.constants';
import { WorkerPortalAuthIsolationError } from '@core/http/utils/http-url.util';
import { TimeoutError } from 'rxjs';
import { WORKER_PORTAL_MUTATION_TIMEOUT_MS } from '../constants/worker-portal.constants';
import {
  isSafeNonNegativeInt64,
  isSafePositiveInt64,
  isSafeWorkerCompletionHistoryItem,
  isSafeWorkerCompletionPhotoItem,
  isSafeWorkerCompletionTextChunk,
  isWorkerAttachmentDto,
  isWorkerBootstrapResponseDto,
  isWorkerCompleteTaskResponseDto,
  isWorkerCurrentCompletionDto,
  isWorkerJoinSessionDto,
  isWorkerProgressUpdateResponseDto,
  isWorkerRecoveryReceiptDto,
  isWorkerRejoinStatusResponseDto,
  isWorkerTaskDetailDto,
  WorkerJoinOutcome,
} from '../models/worker-portal.model';
import { WorkerPortalSessionService } from './worker-portal-session.service';

/**
 * Error thrown fail-closed when `UC-062` Int64 fields overflow JavaScript safe integers
 * or fail runtime projection invariants (`FE-WP-013`).
 */
export class WorkerProjectionSafetyError extends Error {
  readonly errorCode = 'WorkerPortal.ProjectionUnavailable';

  /**
   * Initializes a projection integrity error.
   *
   * @param {string} message - Diagnostic explanation of the unsafe Int64 or malformed payload.
   */
  constructor(message: string) {
    super(message);
    this.name = 'WorkerProjectionSafetyError';
  }
}

export interface WorkerPortalHeaderResult<T> {
  body: T;
  taskRowVersion: string | null;
  historyRowVersion: string | null;
}

/**
 * Typed OpenAPI wrapper for all 19 Worker Portal endpoints (`21` generated client functions).
 * Enforces scheme-scoped `HttpContext`, runtime DTO type guards, `CommitUnknown` mutation timeout handling,
 * `X-History-RowVersion` / `X-Task-RowVersion` header capture, and Int64 safe bounds.
 */
@Injectable({ providedIn: 'root' })
export class WorkerPortalApiService {
  private readonly api = inject(Api);
  private readonly session = inject(WorkerPortalSessionService);

  /**
   * Exchanges a validated raw invitation token at the public bootstrap endpoint (`0` Authorization headers).
   *
   * @param {string} invitationToken - Canonical 43-character invitation token extracted from `#token=`.
   * @returns {Promise<WorkerBootstrapResponseDto>} Short-lived `WorkerJoin` (`5m`) bootstrap payload.
   */
  async bootstrap(invitationToken: string): Promise<WorkerBootstrapResponseDto> {
    const context = new HttpContext().set(WORKER_PORTAL_REQUIRED_SCHEME, 'bootstrap');
    const body = await this.api.invoke(
      workerPortalBootstrap,
      { body: { invitationToken } },
      context,
    );
    const raw: unknown = body;
    if (!isWorkerBootstrapResponseDto(raw)) {
      throw new WorkerPortalAuthIsolationError('Bootstrap response did not match expected schema.');
    }
    return raw;
  }

  /**
   * Submits worker join credentials via `invoke$Response` and inspects HTTP status (`200/201` vs `202`).
   *
   * @param {string} taskId - Target care task UUID.
   * @param {string} name - Trimmed worker full name.
   * @param {string} phoneNumber - Trimmed worker phone number.
   * @returns {Promise<WorkerJoinOutcome>} Either active `WorkerTask` session or `202` `WorkerRecovery` receipt.
   */
  async joinTask(taskId: string, name: string, phoneNumber: string): Promise<WorkerJoinOutcome> {
    const context = this.buildAuthenticatedContext('WorkerJoin');
    const response = await this.withMutationTimeout(() =>
      this.api.invoke$Response(
        workerPortalJoinTask,
        { id: taskId, body: { name, phoneNumber } },
        context,
      ),
    );
    const rawBody: unknown = response.body;
    if (response.status === 202 && isWorkerRecoveryReceiptDto(rawBody)) {
      return { kind: 'recovery', recovery: rawBody };
    }
    if ((response.status === 200 || response.status === 201) && isWorkerJoinSessionDto(rawBody)) {
      return { kind: 'session', session: rawBody };
    }
    throw new WorkerPortalAuthIsolationError(
      `Unexpected joinTask response status (${response.status}) or payload shape.`,
    );
  }

  /**
   * Creates an explicit rejoin request using the active `WorkerJoin` session after `409 AdmissionRequiresExplicitRejoin`.
   *
   * @param {string} taskId - Target care task UUID.
   * @param {string} name - Trimmed worker name matching the `sid` attempt.
   * @param {string} phoneNumber - Trimmed worker phone matching the `sid` attempt.
   * @returns {Promise<WorkerRecoveryReceiptDto>} `202` `WorkerRecovery` receipt.
   */
  async createRejoinRequest(
    taskId: string,
    name: string,
    phoneNumber: string,
  ): Promise<WorkerRecoveryReceiptDto> {
    const context = this.buildAuthenticatedContext('WorkerJoin');
    const body = await this.withMutationTimeout(() =>
      this.api.invoke(
        workerPortalCreateRejoinRequest,
        { id: taskId, body: { name, phoneNumber } },
        context,
      ),
    );
    const raw: unknown = body;
    if (!isWorkerRecoveryReceiptDto(raw)) {
      throw new WorkerPortalAuthIsolationError('CreateRejoinRequest payload shape invalid.');
    }
    return raw;
  }

  /**
   * Polls approval status for a pending `WorkerRecovery` request using `WorkerRecovery` scheme.
   *
   * @param {string} taskId - Care task UUID.
   * @param {string} requestId - Rejoin request UUID.
   * @returns {Promise<WorkerRejoinStatusResponseDto>} Latest status and expiry snapshot.
   */
  async getRejoinRequestStatus(
    taskId: string,
    requestId: string,
  ): Promise<WorkerRejoinStatusResponseDto> {
    const context = this.buildAuthenticatedContext('WorkerRecovery');
    const body = await this.api.invoke(
      workerPortalGetRejoinRequestStatus,
      { id: taskId, requestId },
      context,
    );
    const raw: unknown = body;
    if (!isWorkerRejoinStatusResponseDto(raw)) {
      throw new WorkerPortalAuthIsolationError('Rejoin status payload shape invalid.');
    }
    return raw;
  }

  /**
   * Redeems an approved rejoin request into an `8h` `WorkerTask` session (`POST` with zero request body).
   *
   * @param {string} taskId - Care task UUID.
   * @param {string} requestId - Approved rejoin request UUID.
   * @returns {Promise<WorkerJoinSessionDto>} Activated `WorkerTask` session DTO.
   */
  async redeemRejoinRequest(taskId: string, requestId: string): Promise<WorkerJoinSessionDto> {
    const context = this.buildAuthenticatedContext('WorkerRecovery');
    const body = await this.withMutationTimeout(() =>
      this.api.invoke(workerPortalRedeemRejoinRequest, { id: taskId, requestId }, context),
    );
    const raw: unknown = body;
    if (!isWorkerJoinSessionDto(raw)) {
      throw new WorkerPortalAuthIsolationError('Redeem response did not return a valid session.');
    }
    return raw;
  }

  /**
   * Loads minimal care task detail (`UC-059`) along with synchronized `rowVersion`.
   *
   * @param {string} taskId - Care task UUID.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerTaskDetailDto>>} Task detail and resolved `rowVersion`.
   */
  async getTaskDetail(taskId: string): Promise<WorkerPortalHeaderResult<WorkerTaskDetailDto>> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetTaskDetail,
      { id: taskId },
      context,
    );
    const raw: unknown = response.body;
    if (!isWorkerTaskDetailDto(raw)) {
      throw new WorkerProjectionSafetyError('Task detail payload failed runtime validation.');
    }
    return {
      body: raw,
      taskRowVersion: this.resolveTaskRowVersion(response.headers, raw.rowVersion),
      historyRowVersion: null,
    };
  }

  /**
   * Fetches paginated planned resources (`PlannedQuantity` only, `UC-059`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} pageNumber - 1-based page number.
   * @param {number} pageSize - Items per page.
   * @returns {Promise<PaginatedListOfWorkerResourceItemDto>} Paginated resources list.
   */
  async getResources(
    taskId: string,
    pageNumber: number,
    pageSize: number,
  ): Promise<PaginatedListOfWorkerResourceItemDto> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    return this.api.invoke(workerPortalGetResources, { id: taskId, pageNumber, pageSize }, context);
  }

  /**
   * Fetches paginated target plants (`UC-059`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} pageNumber - 1-based page number.
   * @param {number} pageSize - Items per page.
   * @returns {Promise<PaginatedListOfWorkerTargetPlantItemDto>} Paginated target plants list.
   */
  async getTargetPlants(
    taskId: string,
    pageNumber: number,
    pageSize: number,
  ): Promise<PaginatedListOfWorkerTargetPlantItemDto> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    return this.api.invoke(
      workerPortalGetTargetPlants,
      { id: taskId, pageNumber, pageSize },
      context,
    );
  }

  /**
   * Fetches paginated progress updates (`UC-060`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} pageNumber - 1-based page number.
   * @param {number} pageSize - Items per page.
   * @returns {Promise<PaginatedListOfWorkerProgressUpdateItemDto>} Paginated progress list.
   */
  async getProgressUpdates(
    taskId: string,
    pageNumber: number,
    pageSize: number,
  ): Promise<PaginatedListOfWorkerProgressUpdateItemDto> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    return this.api.invoke(
      workerPortalGetProgressUpdates,
      { id: taskId, pageNumber, pageSize },
      context,
    );
  }

  /**
   * Submits a worker progress update (`UC-060`) with optimistic concurrency `rowVersion`.
   *
   * @param {string} taskId - Care task UUID.
   * @param {CreateWorkerProgressUpdateRequestDto} payload - Progress note, issue flag, and rowVersion.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerProgressUpdateResponseDto>>} Created update and next `rowVersion`.
   */
  async createProgressUpdate(
    taskId: string,
    payload: CreateWorkerProgressUpdateRequestDto,
  ): Promise<WorkerPortalHeaderResult<WorkerProgressUpdateResponseDto>> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.withMutationTimeout(() =>
      this.api.invoke$Response(
        workerPortalCreateProgressUpdate,
        { id: taskId, body: payload },
        context,
      ),
    );
    const raw: unknown = response.body;
    if (!isWorkerProgressUpdateResponseDto(raw)) {
      throw new WorkerProjectionSafetyError('Progress update response failed validation.');
    }
    return {
      body: raw,
      taskRowVersion: this.resolveTaskRowVersion(response.headers, raw.rowVersion),
      historyRowVersion: null,
    };
  }

  /**
   * Uploads one private completion photo via `multipart/form-data` and a per-upload `Idempotency-Key` (`UC-061`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {Blob} file - Validated photo file blob.
   * @param {string} idempotencyKey - UUIDv4 `Idempotency-Key` (`<= 64` chars).
   * @returns {Promise<WorkerAttachmentDto>} Staged photo attachment DTO.
   */
  async uploadPhoto(
    taskId: string,
    file: Blob,
    idempotencyKey: string,
  ): Promise<WorkerAttachmentDto> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const body = await this.withMutationTimeout(() =>
      this.api.invoke(
        workerPortalUploadPhoto,
        {
          id: taskId,
          'Idempotency-Key': idempotencyKey,
          body: { file },
        },
        context,
      ),
    );
    const raw: unknown = body;
    if (!isWorkerAttachmentDto(raw)) {
      throw new WorkerProjectionSafetyError('Uploaded attachment response failed validation.');
    }
    return raw;
  }

  /**
   * Downloads a protected completion photo as a binary `Blob` using the matching media variant (`UC-061`/`UC-062`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {string} photoId - Attachment UUID.
   * @param {string} contentType - Server MIME contentType (`image/jpeg | image/png | image/webp`).
   * @returns {Promise<Blob>} Binary image `Blob`.
   */
  async getPhoto(taskId: string, photoId: string, contentType: string): Promise<Blob> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const normalizedMime = contentType.trim().toLowerCase();
    if (normalizedMime === 'image/png') {
      return this.api.invoke(workerPortalGetPhoto$Png, { id: taskId, photoId }, context);
    }
    if (normalizedMime === 'image/webp') {
      return this.api.invoke(workerPortalGetPhoto$Webp, { id: taskId, photoId }, context);
    }
    return this.api.invoke(workerPortalGetPhoto$Jpeg, { id: taskId, photoId }, context);
  }

  /**
   * Submits final task completion (`1..10` staged photo IDs + optional `completionNotes`) (`UC-061`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {CompleteWorkerTaskRequestDto} payload - Attachment IDs, optional notes, and latest `rowVersion`.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerCompleteTaskResponseDto>>} Completed task state and next `rowVersion`.
   */
  async completeTask(
    taskId: string,
    payload: CompleteWorkerTaskRequestDto,
  ): Promise<WorkerPortalHeaderResult<WorkerCompleteTaskResponseDto>> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.withMutationTimeout(() =>
      this.api.invoke$Response(workerPortalCompleteTask, { id: taskId, body: payload }, context),
    );
    const raw: unknown = response.body;
    if (
      response.status !== 200 ||
      !isWorkerCompleteTaskResponseDto(raw) ||
      raw.id !== taskId ||
      raw.status !== 'Completed' ||
      !raw.rowVersion.trim()
    ) {
      throw new WorkerProjectionSafetyError('Complete task response failed validation.');
    }
    return {
      body: raw,
      taskRowVersion: this.resolveTaskRowVersion(response.headers, raw.rowVersion),
      historyRowVersion: null,
    };
  }

  /**
   * Loads the current completion summary (`UC-062`) via `invoke$Response` to capture `X-History-RowVersion`.
   *
   * @param {string} taskId - Care task UUID.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerCurrentCompletionDto | null>>} Current completion DTO and `X-History-RowVersion`.
   */
  async getCurrentCompletion(
    taskId: string,
  ): Promise<WorkerPortalHeaderResult<WorkerCurrentCompletionDto | null>> {
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetCurrentCompletion,
      { id: taskId },
      context,
    );
    const raw: unknown = response.body;
    if (
      response.status !== 200 ||
      (raw !== null && (!isWorkerCurrentCompletionDto(raw) || !this.validCompletion(raw)))
    ) {
      throw new WorkerProjectionSafetyError('Current completion payload failed Int64/type check.');
    }
    return {
      body: raw,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers),
    };
  }

  /**
   * Loads paginated photos for the current completion (`UC-062`), passing continuity `historyRowVersion`.
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} pageNumber - Safe positive integer page number (`>= 1`).
   * @param {number} pageSize - Page size (`1..100`).
   * @param {string | undefined} historyRowVersion - Snapshot token from `X-History-RowVersion`.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto>>} Photo page & token.
   */
  async getCurrentCompletionPhotos(
    taskId: string,
    pageNumber: number,
    pageSize: number,
    historyRowVersion?: string,
  ): Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto>> {
    this.assertSafePositiveInt64(pageNumber, 'pageNumber');
    this.requireVersion(historyRowVersion);
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetCurrentCompletionPhotos,
      {
        id: taskId,
        pageNumber,
        pageSize,
        historyRowVersion,
      },
      context,
    );
    this.assertHistoryPage(response.status, response.body, pageNumber);
    for (const item of response.body.items) {
      if (
        !isSafeWorkerCompletionPhotoItem(item) ||
        !isSafeNonNegativeInt64(item.fileSize) ||
        typeof item.downloadUrl !== 'string' ||
        !this.validTimestamp(item.uploadedAt)
      ) {
        throw new WorkerProjectionSafetyError('Current completion photo Int64 ordinal overflow.');
      }
    }
    return {
      body: response.body,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers, historyRowVersion),
    };
  }

  /**
   * Loads paginated text chunks (`completionNotes` or `reworkReason`) for the current completion (`UC-062`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {'completionNotes' | 'reworkReason'} field - Text field descriptor identifier.
   * @param {number} pageNumber - Safe positive integer page number (`>= 1`).
   * @param {number} pageSize - Chunk page size.
   * @param {string | undefined} historyRowVersion - Snapshot continuity token.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto>>} Chunk page & token.
   */
  async getCurrentCompletionTextChunks(
    taskId: string,
    field: 'completionNotes' | 'reworkReason',
    pageNumber: number,
    pageSize: number,
    historyRowVersion?: string,
  ): Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto>> {
    this.assertSafePositiveInt64(pageNumber, 'pageNumber');
    this.requireVersion(historyRowVersion);
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetCurrentCompletionTextChunks,
      {
        id: taskId,
        field,
        pageNumber,
        pageSize,
        historyRowVersion,
      },
      context,
    );
    this.assertHistoryPage(response.status, response.body, pageNumber);
    for (const item of response.body.items) {
      if (!isSafeWorkerCompletionTextChunk(item)) {
        throw new WorkerProjectionSafetyError(
          'Current completion text chunk Int64 ordinal overflow.',
        );
      }
    }
    return {
      body: response.body,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers, historyRowVersion),
    };
  }

  /**
   * Loads paginated completion history snapshots (`UC-062`), validating `X-History-RowVersion` and Int64 bounds.
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} pageNumber - Safe positive integer page number (`>= 1`).
   * @param {number} pageSize - Page size (`1..100`).
   * @param {string | undefined} historyRowVersion - Required when `pageNumber > 1` for snapshot consistency.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionHistoryItemDto>>} History list & token.
   */
  async getCompletionHistory(
    taskId: string,
    pageNumber: number,
    pageSize: number,
    historyRowVersion?: string,
  ): Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionHistoryItemDto>> {
    this.assertSafePositiveInt64(pageNumber, 'pageNumber');
    if (pageNumber > 1) this.requireVersion(historyRowVersion);
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetCompletionHistory,
      {
        id: taskId,
        pageNumber,
        pageSize,
        historyRowVersion: pageNumber > 1 ? historyRowVersion : undefined,
      },
      context,
    );
    this.assertHistoryPage(response.status, response.body, pageNumber);
    for (const item of response.body.items) {
      if (
        !isSafeWorkerCompletionHistoryItem(item) ||
        !this.validCompletion(item) ||
        (item.reworkRequestedAt !== null && !this.validTimestamp(item.reworkRequestedAt))
      ) {
        throw new WorkerProjectionSafetyError('Completion history item Int64 field overflow.');
      }
    }
    return {
      body: response.body,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers, historyRowVersion),
    };
  }

  /**
   * Loads paginated photos for a specific historical completion ordinal (`UC-062`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} historyOrdinal - Safe zero-based Int64 ordinal (`>= 0`).
   * @param {number} pageNumber - Safe positive Int64 page number (`>= 1`).
   * @param {number} pageSize - Page size.
   * @param {string | undefined} historyRowVersion - Snapshot continuity token.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto>>} History photo page.
   */
  async getHistoryCompletionPhotos(
    taskId: string,
    historyOrdinal: number,
    pageNumber: number,
    pageSize: number,
    historyRowVersion?: string,
  ): Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto>> {
    if (!isSafeNonNegativeInt64(historyOrdinal)) {
      throw new WorkerProjectionSafetyError('Invalid historyOrdinal.');
    }
    this.assertSafePositiveInt64(pageNumber, 'pageNumber');
    this.requireVersion(historyRowVersion);
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetHistoryCompletionPhotos,
      {
        id: taskId,
        historyOrdinal,
        pageNumber,
        pageSize,
        historyRowVersion,
      },
      context,
    );
    this.assertHistoryPage(response.status, response.body, pageNumber);
    for (const item of response.body.items) {
      if (
        !isSafeWorkerCompletionPhotoItem(item) ||
        !isSafeNonNegativeInt64(item.fileSize) ||
        typeof item.downloadUrl !== 'string' ||
        !this.validTimestamp(item.uploadedAt)
      ) {
        throw new WorkerProjectionSafetyError('History completion photo Int64 ordinal overflow.');
      }
    }
    return {
      body: response.body,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers, historyRowVersion),
    };
  }

  /**
   * Loads paginated text chunks (`completionNotes` / `reworkReason`) for a historical ordinal (`UC-062`).
   *
   * @param {string} taskId - Care task UUID.
   * @param {number} historyOrdinal - Safe zero-based Int64 ordinal (`>= 0`).
   * @param {'completionNotes' | 'reworkReason'} field - Text field selector.
   * @param {number} pageNumber - Safe positive Int64 page number (`>= 1`).
   * @param {number} pageSize - Chunk page size.
   * @param {string | undefined} historyRowVersion - Snapshot continuity token.
   * @returns {Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto>>} History chunk page.
   */
  async getHistoryCompletionTextChunks(
    taskId: string,
    historyOrdinal: number,
    field: 'completionNotes' | 'reworkReason',
    pageNumber: number,
    pageSize: number,
    historyRowVersion?: string,
  ): Promise<WorkerPortalHeaderResult<WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto>> {
    if (!isSafeNonNegativeInt64(historyOrdinal)) {
      throw new WorkerProjectionSafetyError('Invalid historyOrdinal.');
    }
    this.assertSafePositiveInt64(pageNumber, 'pageNumber');
    this.requireVersion(historyRowVersion);
    const context = this.buildAuthenticatedContext('WorkerTask');
    const response = await this.api.invoke$Response(
      workerPortalGetHistoryCompletionTextChunks,
      {
        id: taskId,
        historyOrdinal,
        field,
        pageNumber,
        pageSize,
        historyRowVersion,
      },
      context,
    );
    this.assertHistoryPage(response.status, response.body, pageNumber);
    for (const item of response.body.items) {
      if (!isSafeWorkerCompletionTextChunk(item)) {
        throw new WorkerProjectionSafetyError('History text chunk Int64 ordinal overflow.');
      }
    }
    return {
      body: response.body,
      taskRowVersion: null,
      historyRowVersion: this.resolveHistoryRowVersion(response.headers, historyRowVersion),
    };
  }

  /**
   * Generates a UUIDv4 string (`<= 64` chars) suitable for `Idempotency-Key` headers on photo uploads.
   *
   * @returns {string} Newly generated UUIDv4 string.
   */
  generateIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  /**
   * Builds a fail-closed `HttpContext` bound strictly to the requested Worker token scheme.
   *
   * @param {Exclude<WorkerPortalAuthScheme, 'bootstrap'>} scheme - Required Worker token scheme.
   * @returns {HttpContext} Configured `HttpContext` containing scheme and active Bearer token.
   */
  private buildAuthenticatedContext(
    scheme: Exclude<WorkerPortalAuthScheme, 'bootstrap'>,
  ): HttpContext {
    const token = this.session.getValidTokenForScheme(scheme);
    if (!token) {
      throw new WorkerPortalAuthIsolationError(
        `Missing or expired ${scheme} token before dispatching Worker Portal request.`,
      );
    }
    return new HttpContext()
      .set(WORKER_PORTAL_REQUIRED_SCHEME, scheme)
      .set(WORKER_PORTAL_BEARER_TOKEN, token);
  }

  /**
   * Resolves optimistic task `rowVersion` preferring header `X-Task-RowVersion` when exposed by CORS,
   * falling back cleanly to JSON `body.rowVersion`.
   *
   * @param {HttpHeaders} headers - Response headers from `invoke$Response`.
   * @param {string} bodyRowVersion - `rowVersion` field from JSON body.
   * @returns {string | null} Synchronized `rowVersion` token or `null`.
   */
  private resolveTaskRowVersion(headers: HttpHeaders, bodyRowVersion: string): string | null {
    const headerVal = headers.get('X-Task-RowVersion')?.trim();
    if (headerVal && headerVal.length > 0) {
      return headerVal;
    }
    const bodyVal = bodyRowVersion.trim();
    return bodyVal.length > 0 ? bodyVal : null;
  }

  /** Rejects inconsistent pages.
   * @param status - HTTP status.
   * @param body - Generated response.
   * @param pageNumber - Requested page.
   */
  private assertHistoryPage(
    status: number,
    body:
      | WorkerPortalPaginatedListOfWorkerCompletionPhotoItemDto
      | WorkerPortalPaginatedListOfWorkerCompletionHistoryItemDto
      | WorkerPortalPaginatedListOfWorkerCompletionTextChunkDto,
    pageNumber: number,
  ): void {
    if (status !== 200 || !Array.isArray(body?.items))
      throw new WorkerProjectionSafetyError('Invalid history page.');
    this.assertPaginationMetadataSafe(body.metadata);
    const { metadata, items } = body;
    if (
      metadata.pageNumber !== pageNumber ||
      typeof metadata.hasNextPage !== 'boolean' ||
      typeof metadata.hasPreviousPage !== 'boolean' ||
      metadata.totalPages !== Math.ceil(metadata.totalCount / metadata.pageSize) ||
      metadata.hasNextPage !== pageNumber < metadata.totalPages ||
      metadata.hasPreviousPage !== pageNumber > 1 ||
      items.length !==
        Math.max(
          0,
          Math.min(metadata.pageSize, metadata.totalCount - (pageNumber - 1) * metadata.pageSize),
        )
    )
      throw new WorkerProjectionSafetyError('Inconsistent history metadata.');
  }
  /** Checks the calendar date and timestamp before rendering.
   * @param value - Candidate API date-time.
   * @returns {boolean} Whether the timestamp is valid.
   */
  private validTimestamp(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      /^\d{4}-\d{2}-\d{2}T/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10)
    );
  }
  /** Checks nullable fields and descriptor consistency after the numeric guards.
   * @param item - Guarded completion.
   * @returns {boolean} Whether completion fields are consistent.
   */
  private validCompletion(item: WorkerCurrentCompletionDto): boolean {
    return (
      this.validTimestamp(item.completedAt) &&
      (item.completedByWorkerId === null || typeof item.completedByWorkerId === 'string') &&
      [item.completionNotes, item.reworkReason].every((d) => !d.isNull || d.chunkCount === 0)
    );
  }
  /** Rejects missing or ambiguous snapshot identifiers.
   * @param value - Opaque continuity token.
   */
  private requireVersion(value: string | null | undefined): asserts value is string {
    if (!value || /[\s,]/.test(value))
      throw new WorkerProjectionSafetyError('Invalid history version.');
  }
  /** Requires a unique response version matching the requested snapshot.
   * @param headers - Response headers.
   * @param expected - Requested continuity token.
   * @returns {string} Validated version.
   */
  private resolveHistoryRowVersion(headers: HttpHeaders, expected?: string): string {
    const values = headers.getAll('X-History-RowVersion');
    const value = values?.length === 1 ? values[0].trim() : null;
    this.requireVersion(value);
    if (expected !== undefined && expected !== value)
      throw new WorkerProjectionSafetyError('History version changed.');
    return value;
  }
  /**
   * Asserts that a numeric Int64 identifier/pageNumber is a safe positive integer (`>= 1`).
   *
   * @param {unknown} value - Value to check before issuing network call or consuming response.
   * @param {string} fieldName - Diagnostic field name.
   * @returns {void}
   */
  private assertSafePositiveInt64(value: unknown, fieldName: string): void {
    if (!isSafePositiveInt64(value)) {
      throw new WorkerProjectionSafetyError(
        `Unsafe or invalid Int64 value for ${fieldName}: ${String(value)}`,
      );
    }
  }

  /**
   * Validates `WorkerPortalPaginationMetadata` Int64 fields against JavaScript safe-integer limits.
   *
   * @param {WorkerPortalPaginationMetadata | undefined | null} metadata - Pagination metadata block.
   * @returns {void}
   */
  private assertPaginationMetadataSafe(
    metadata: WorkerPortalPaginationMetadata | undefined | null,
  ): void {
    if (!metadata) {
      throw new WorkerProjectionSafetyError(
        'Missing pagination metadata on Worker Portal response.',
      );
    }
    if (
      !isSafePositiveInt64(metadata.pageNumber) ||
      !isSafePositiveInt64(metadata.pageSize) ||
      !isSafeNonNegativeInt64(metadata.totalCount) ||
      !isSafeNonNegativeInt64(metadata.totalPages)
    ) {
      throw new WorkerProjectionSafetyError('Unsafe Int64 pagination bounds detected.');
    }
  }

  /**
   * Enforces a bounded timeout on write mutations so stalled requests transition safely to `CommitUnknown`.
   *
   * @param {() => Promise<T>} invokeFn - Callback triggering the mutation API call.
   * @returns {Promise<T>} Resolved response or `TimeoutError`.
   */
  private async withMutationTimeout<T>(invokeFn: () => Promise<T>): Promise<T> {
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new TimeoutError());
      }, WORKER_PORTAL_MUTATION_TIMEOUT_MS);
    });

    try {
      return await Promise.race([invokeFn(), timeoutPromise]);
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}
