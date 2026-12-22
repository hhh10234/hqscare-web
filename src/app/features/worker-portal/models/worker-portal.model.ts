import { WorkerAttachmentResponse as WorkerAttachmentDto } from '@api/models/worker-attachment-response';
import { WorkerBootstrapResponse as WorkerBootstrapResponseDto } from '@api/models/worker-bootstrap-response';
import { WorkerCompleteTaskResponse as WorkerCompleteTaskResponseDto } from '@api/models/worker-complete-task-response';
import { WorkerCompletionHistoryItemResponse as WorkerCompletionHistoryItemDto } from '@api/models/worker-completion-history-item-response';
import { WorkerCompletionPhotoItemResponse as WorkerCompletionPhotoItemDto } from '@api/models/worker-completion-photo-item-response';
import { WorkerCompletionTextChunkResponse as WorkerCompletionTextChunkDto } from '@api/models/worker-completion-text-chunk-response';
import { WorkerCompletionTextDescriptorResponse as WorkerCompletionTextDescriptorDto } from '@api/models/worker-completion-text-descriptor-response';
import { WorkerCurrentCompletionResponse as WorkerCurrentCompletionDto } from '@api/models/worker-current-completion-response';
import { WorkerJoinSessionResponse as WorkerJoinSessionDto } from '@api/models/worker-join-session-response';
import { WorkerProgressUpdateResponse as WorkerProgressUpdateResponseDto } from '@api/models/worker-progress-update-response';
import { WorkerRecoveryReceiptResponse as WorkerRecoveryReceiptDto } from '@api/models/worker-recovery-receipt-response';
import { WorkerRejoinStatusResponse as WorkerRejoinStatusResponseDto } from '@api/models/worker-rejoin-status-response';
import { WorkerTaskDetailResponse as WorkerTaskDetailDto } from '@api/models/worker-task-detail-response';
import {
  WORKER_PORTAL_ALLOWED_PHOTO_MIME_TYPES,
  WORKER_PORTAL_UUID_REGEX,
} from '../constants/worker-portal.constants';

export type WorkerPortalPhase =
  'entry' | 'bootstrapping' | 'invalid' | 'join' | 'recovery' | 'task' | 'submitted' | 'expired';

export interface WorkerJoinClaims {
  taskId: string;
  sid: string;
  generation: number;
  purpose: 'WorkerJoin';
  exp: number;
}

export interface WorkerJoinPrincipal {
  scheme: 'WorkerJoin';
  accessToken: string;
  expiresAtMs: number;
  taskId: string;
  sid: string;
  generation: number;
  admissionReceiptId: string;
}

export interface WorkerRecoveryPrincipal {
  scheme: 'WorkerRecovery';
  accessToken: string;
  expiresAtMs: number;
  expiresAtIso: string;
  taskId: string;
  requestId: string;
  admissionReceiptId: string;
  status: string;
}

export interface WorkerRecoverySnapshotV1 {
  taskId: string;
  requestId: string;
  admissionReceiptId: string;
  accessToken: string;
  expiresAt: string;
}

export interface WorkerTaskPrincipal {
  scheme: 'WorkerTask';
  accessToken: string;
  expiresAtMs: number;
  taskId: string;
  workerId: string;
  participantId: string;
}

export type WorkerCommitUnknownMutation =
  'join' | 'createRejoin' | 'redeem' | 'createProgress' | 'uploadPhoto' | 'completeTask';

export interface WorkerCommitUnknownInfo {
  mutation: WorkerCommitUnknownMutation;
  messageKey: string;
  traceId?: string;
  itemId?: string;
}

export type WorkerPortalFieldName =
  'name' | 'phoneNumber' | 'note' | 'issueFlag' | 'completionNotes' | 'photoAttachmentIds';

export type WorkerPortalFieldErrors = Partial<Record<WorkerPortalFieldName, string>>;

export type WorkerPortalErrorKind =
  | 'commitUnknown'
  | 'credentialRejected'
  | 'invitationRejected'
  | 'explicitRejoinRequired'
  | 'taskAlreadyAssigned'
  | 'joinIntentMismatch'
  | 'rejoinNotReady'
  | 'rejoinDenied'
  | 'requestExpired'
  | 'requestNotFound'
  | 'concurrencyConflict'
  | 'invalidStatusTransition'
  | 'rateLimited'
  | 'leaseExpired'
  | 'idempotencyMismatch'
  | 'leaseFencedOut'
  | 'uploadInProgress'
  | 'validation'
  | 'projectionUnavailable'
  | 'unavailable'
  | 'forbidden'
  | 'notFound'
  | 'unknown';

export interface WorkerPortalParsedError {
  kind: WorkerPortalErrorKind;
  messageKey: string;
  messageParams?: Record<string, string | number>;
  traceId?: string;
  retryAfterSeconds: number | null;
  fieldErrors: WorkerPortalFieldErrors;
  errorCode?: string;
  status: number | null;
}

export type WorkerPhotoMimeType = (typeof WORKER_PORTAL_ALLOWED_PHOTO_MIME_TYPES)[number];

export interface WorkerPhotoQueueItem {
  clientId: string;
  file: File;
  fileName: string;
  fileSize: number;
  contentType: WorkerPhotoMimeType;
  idempotencyKey: string;
  status: 'uploading' | 'uploaded' | 'commitUnknown' | 'error';
  attachment: WorkerAttachmentDto | null;
  previewUrl: string | null;
  error: WorkerPortalParsedError | null;
}

export interface WorkerProtectedPhotoView {
  item: WorkerCompletionPhotoItemDto;
  blobUrl: string | null;
  loading: boolean;
  error: WorkerPortalParsedError | null;
}

export interface WorkerCurrentCompletionView {
  dto: WorkerCurrentCompletionDto;
  historyRowVersion: string | null;
  completionNotesText: string | null;
  reworkReasonText: string | null;
  photos: WorkerProtectedPhotoView[];
  photoPageNumber: number;
  photoTotalCount: number;
  photoTotalPages: number;
  loadingDetails: boolean;
}

export interface WorkerHistoryDetailView {
  item: WorkerCompletionHistoryItemDto;
  completionNotesText: string | null;
  reworkReasonText: string | null;
  photos: WorkerProtectedPhotoView[];
  photoPageNumber: number;
  photoTotalCount: number;
  photoTotalPages: number;
  loading: boolean;
}

export interface WorkerJoinOutcome {
  kind: 'session' | 'recovery';
  session?: WorkerJoinSessionDto;
  recovery?: WorkerRecoveryReceiptDto;
}

export interface WorkerLocationTokenResult {
  status: 'present' | 'missing' | 'malformed';
  rawToken: string | null;
}

/**
 * Runtime type guard checking whether an unknown value is a plain key-value record.
 *
 * @param {unknown} value - Value to inspect.
 * @returns {boolean} True when value is a non-null, non-array object.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Runtime guard validating canonical UUID format on untrusted strings.
 *
 * @param {unknown} value - Value to inspect.
 * @returns {boolean} True when value is a valid UUID string.
 */
export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && WORKER_PORTAL_UUID_REGEX.test(value.trim());
}

/**
 * Runtime guard validating positive Int64 values (`>= 1`) within JS `Number.isSafeInteger` bounds.
 * Prevents precision loss when passing page numbers back to API URLs/queries (`FE-WP-013`).
 *
 * @param {unknown} value - Numeric candidate value from API response.
 * @returns {boolean} True when value is a finite safe integer `>= 1`.
 */
export function isSafePositiveInt64(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

/**
 * Runtime guard validating non-negative Int64 counts and zero-based ordinals (`>= 0`) within `Number.isSafeInteger` bounds.
 *
 * @param {unknown} value - Numeric candidate value from API response.
 * @returns {boolean} True when value is a finite safe integer `>= 0`.
 */
export function isSafeNonNegativeInt64(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * Runtime type guard validating `WorkerBootstrapResponseDto` without `as` casting.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerBootstrapResponseDto`.
 */
export function isWorkerBootstrapResponseDto(value: unknown): value is WorkerBootstrapResponseDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['accessToken'] === 'string' &&
    value['accessToken'].length > 0 &&
    typeof value['tokenType'] === 'string' &&
    typeof value['expiresAt'] === 'string' &&
    typeof value['admissionReceiptId'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerJoinSessionDto` (`200`/`201` join or redeem outcome).
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerJoinSessionDto`.
 */
export function isWorkerJoinSessionDto(value: unknown): value is WorkerJoinSessionDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['accessToken'] === 'string' &&
    value['accessToken'].length > 0 &&
    typeof value['expiresAt'] === 'string' &&
    typeof value['participantId'] === 'string' &&
    typeof value['taskId'] === 'string' &&
    typeof value['tokenType'] === 'string' &&
    typeof value['workerId'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerRecoveryReceiptDto` (`202` recovery/rejoin outcome).
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerRecoveryReceiptDto`.
 */
export function isWorkerRecoveryReceiptDto(value: unknown): value is WorkerRecoveryReceiptDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['accessToken'] === 'string' &&
    value['accessToken'].length > 0 &&
    typeof value['expiresAt'] === 'string' &&
    typeof value['pollUrl'] === 'string' &&
    typeof value['requestId'] === 'string' &&
    typeof value['status'] === 'string' &&
    typeof value['tokenType'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerRejoinStatusResponseDto`.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerRejoinStatusResponseDto`.
 */
export function isWorkerRejoinStatusResponseDto(
  value: unknown,
): value is WorkerRejoinStatusResponseDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['requestId'] === 'string' &&
    typeof value['status'] === 'string' &&
    typeof value['expiresAt'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerTaskDetailDto`.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerTaskDetailDto`.
 */
export function isWorkerTaskDetailDto(value: unknown): value is WorkerTaskDetailDto {
  if (!isRecord(value) || !isRecord(value['target'])) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['executionDate'] === 'string' &&
    typeof value['rowVersion'] === 'string' &&
    typeof value['status'] === 'string' &&
    typeof value['taskType'] === 'string' &&
    typeof value['target']['scope'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerProgressUpdateResponseDto`.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerProgressUpdateResponseDto`.
 */
export function isWorkerProgressUpdateResponseDto(
  value: unknown,
): value is WorkerProgressUpdateResponseDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['issueFlag'] === 'string' &&
    typeof value['note'] === 'string' &&
    typeof value['rowVersion'] === 'string' &&
    typeof value['taskId'] === 'string' &&
    typeof value['updatedAt'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerAttachmentDto`.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerAttachmentDto`.
 */
export function isWorkerAttachmentDto(value: unknown): value is WorkerAttachmentDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['contentType'] === 'string' &&
    typeof value['downloadUrl'] === 'string' &&
    typeof value['fileName'] === 'string' &&
    typeof value['fileSize'] === 'number' &&
    typeof value['taskId'] === 'string' &&
    typeof value['uploadedAt'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerCompleteTaskResponseDto`.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerCompleteTaskResponseDto`.
 */
export function isWorkerCompleteTaskResponseDto(
  value: unknown,
): value is WorkerCompleteTaskResponseDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['rowVersion'] === 'string' &&
    typeof value['status'] === 'string'
  );
}

/**
 * Runtime type guard validating `WorkerCompletionTextDescriptorDto` including Int64 `chunkCount`.
 *
 * @param {unknown} value - Descriptor object candidate.
 * @returns {boolean} True when descriptor has boolean `isNull` and safe non-negative integer `chunkCount`.
 */
export function isWorkerCompletionTextDescriptorDto(
  value: unknown,
): value is WorkerCompletionTextDescriptorDto {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value['isNull'] === 'boolean' && isSafeNonNegativeInt64(value['chunkCount']);
}

/**
 * Runtime type guard validating `WorkerCurrentCompletionDto` including safe zero-based `Int64` descriptors.
 *
 * @param {unknown} value - Parsed response payload.
 * @returns {boolean} True when payload conforms to `WorkerCurrentCompletionDto`.
 */
export function isWorkerCurrentCompletionDto(value: unknown): value is WorkerCurrentCompletionDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['completedAt'] === 'string' &&
    isSafeNonNegativeInt64(value['photoCount']) &&
    isWorkerCompletionTextDescriptorDto(value['completionNotes']) &&
    isWorkerCompletionTextDescriptorDto(value['reworkReason'])
  );
}

/**
 * Runtime type guard validating `WorkerCompletionHistoryItemDto` including safe zero-based `Int64` ordinals.
 *
 * @param {unknown} value - History item candidate.
 * @returns {boolean} True when item satisfies DTO schema and safe integer invariants.
 */
export function isSafeWorkerCompletionHistoryItem(
  value: unknown,
): value is WorkerCompletionHistoryItemDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['completedAt'] === 'string' &&
    isSafeNonNegativeInt64(value['historyOrdinal']) &&
    isSafeNonNegativeInt64(value['photoCount']) &&
    isWorkerCompletionTextDescriptorDto(value['completionNotes']) &&
    isWorkerCompletionTextDescriptorDto(value['reworkReason'])
  );
}

/**
 * Runtime type guard validating `WorkerCompletionPhotoItemDto` including safe zero-based `Int64` photoOrdinal.
 *
 * @param {unknown} value - Photo item candidate.
 * @returns {boolean} True when item satisfies DTO schema and safe integer bounds.
 */
export function isSafeWorkerCompletionPhotoItem(
  value: unknown,
): value is WorkerCompletionPhotoItemDto {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['contentType'] === 'string' &&
    typeof value['fileName'] === 'string' &&
    typeof value['fileSize'] === 'number' &&
    isSafeNonNegativeInt64(value['photoOrdinal'])
  );
}

/**
 * Runtime type guard validating `WorkerCompletionTextChunkDto` including safe zero-based `Int64` chunkOrdinal.
 *
 * @param {unknown} value - Chunk item candidate.
 * @returns {boolean} True when item satisfies DTO schema and safe integer bounds.
 */
export function isSafeWorkerCompletionTextChunk(
  value: unknown,
): value is WorkerCompletionTextChunkDto {
  if (!isRecord(value)) {
    return false;
  }
  return isSafeNonNegativeInt64(value['chunkOrdinal']) && typeof value['text'] === 'string';
}

/**
 * Runtime type guard validating `WorkerRecoverySnapshotV1` loaded from `sessionStorage`.
 *
 * @param {unknown} value - Parsed JSON object from `sessionStorage`.
 * @returns {boolean} True when all recovery snapshot fields are valid non-empty strings/UUIDs.
 */
export function isWorkerRecoverySnapshotV1(value: unknown): value is WorkerRecoverySnapshotV1 {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isValidUuid(value['taskId']) &&
    isValidUuid(value['requestId']) &&
    typeof value['admissionReceiptId'] === 'string' &&
    value['admissionReceiptId'].trim().length > 0 &&
    typeof value['accessToken'] === 'string' &&
    value['accessToken'].trim().length > 0 &&
    typeof value['expiresAt'] === 'string' &&
    value['expiresAt'].trim().length > 0
  );
}
