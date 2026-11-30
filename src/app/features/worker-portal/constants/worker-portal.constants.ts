/**
 * Validation limits, storage keys, polling schedules, and semantic i18n lookup tables
 * for the isolated Worker Portal feature (`FE04-7`).
 */

/** Canonical 43-character unpadded base64url invitation token format (`WIRE-04`). */
export const WORKER_PORTAL_INVITATION_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;

/** Standard UUID v4/canonical format check used for JWT claims and route/resource IDs. */
export const WORKER_PORTAL_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tab-scoped `sessionStorage` key strictly isolated to `WorkerRecovery` (`Q1 = 1B`). */
export const WORKER_PORTAL_RECOVERY_STORAGE_KEY = 'hqscare_wp_recovery_v1';

/** Rejoin status polling cadence in milliseconds (`Q4`). */
export const WORKER_PORTAL_POLL_INTERVAL_MS = 5000;

/** Debounce interval before firing an immediate poll after tab visibility or network recovery. */
export const WORKER_PORTAL_POLL_RESUME_DEBOUNCE_MS = 300;

/** Minimum valid HTTP 429 `Retry-After` clamp bound in seconds (`Q3`). */
export const WORKER_PORTAL_RETRY_AFTER_MIN_SECONDS = 0;

/** Maximum valid HTTP 429 `Retry-After` clamp bound in seconds (`Q3`). */
export const WORKER_PORTAL_RETRY_AFTER_MAX_SECONDS = 300;

/** Request timeout threshold in milliseconds so network stalls transition cleanly to `CommitUnknown`. */
export const WORKER_PORTAL_MUTATION_TIMEOUT_MS = 30_000;

/** Client validation bounds aligned with OpenAPI contracts. */
export const WORKER_PORTAL_NAME_MAX_LENGTH = 100;
export const WORKER_PORTAL_PHONE_MAX_LENGTH = 20;
export const WORKER_PORTAL_NOTE_MAX_LENGTH = 1000;
export const WORKER_PORTAL_COMPLETION_NOTES_MAX_LENGTH = 500;
export const WORKER_PORTAL_MAX_COMPLETION_PHOTOS = 10;
export const WORKER_PORTAL_MAX_PHOTO_BYTES = 10_000_000;
export const WORKER_PORTAL_BLOB_ERROR_MAX_BYTES = 65_536;
export const WORKER_PORTAL_DEFAULT_PAGE_SIZE = 12;
export const WORKER_PORTAL_COMPLETION_CHUNKS_PAGE_SIZE = 50;
export const WORKER_PORTAL_PAGING_MAX_OFFSET = 10_000;

/** Supported private photo MIME types accepted by `WorkerPortal_UploadPhoto`. */
export const WORKER_PORTAL_ALLOWED_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

/** Allowed lowercase extensions used strictly as fallback when `File.type` is empty. */
export const WORKER_PORTAL_ALLOWED_PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

/** Supported progress issue flags matching `CreateWorkerProgressUpdateRequestDto.issueFlag`. */
export const WORKER_PORTAL_ISSUE_FLAGS = ['None', 'MaterialShortage', 'ToolIssue'] as const;

export type WorkerIssueFlagValue = (typeof WORKER_PORTAL_ISSUE_FLAGS)[number];

/** Semantic i18n keys for Worker rejoin request statuses (avoids collision with `Pending: Chờ nghiệm thu`). */
export const WORKER_PORTAL_REJOIN_STATUS_KEYS: Readonly<Record<string, string>> = {
  Pending: 'WorkerPortal.RejoinStatus.Pending',
  Approved: 'WorkerPortal.RejoinStatus.Approved',
  Denied: 'WorkerPortal.RejoinStatus.Denied',
  Expired: 'WorkerPortal.RejoinStatus.Expired',
  Redeemed: 'WorkerPortal.RejoinStatus.Redeemed',
};

/** Semantic i18n keys for care task statuses in Worker Portal. */
export const WORKER_PORTAL_TASK_STATUS_KEYS: Readonly<Record<string, string>> = {
  Scheduled: 'WorkerPortal.TaskStatus.Scheduled',
  InProgress: 'WorkerPortal.TaskStatus.InProgress',
  Completed: 'WorkerPortal.TaskStatus.Completed',
  Verified: 'WorkerPortal.TaskStatus.Verified',
  Cancelled: 'WorkerPortal.TaskStatus.Cancelled',
};

/** Semantic i18n keys for care task types shown to workers. */
export const WORKER_PORTAL_TASK_TYPE_KEYS: Readonly<Record<string, string>> = {
  RoutineCare: 'WorkerPortal.TaskType.RoutineCare',
  AbnormalFindingFix: 'WorkerPortal.TaskType.AbnormalFindingFix',
  Corrective: 'WorkerPortal.TaskType.CorrectiveCare',
  CorrectiveCare: 'WorkerPortal.TaskType.CorrectiveCare',
};

/** Semantic i18n keys for progress issue flags (`UC-060`). */
export const WORKER_PORTAL_ISSUE_FLAG_KEYS: Readonly<Record<string, string>> = {
  None: 'WorkerPortal.IssueFlag.None',
  MaterialShortage: 'WorkerPortal.IssueFlag.MaterialShortage',
  ToolIssue: 'WorkerPortal.IssueFlag.ToolIssue',
};

/** Semantic i18n keys for task target scopes (`UC-059`). */
export const WORKER_PORTAL_TARGET_SCOPE_KEYS: Readonly<Record<string, string>> = {
  Orchard: 'WorkerPortal.TargetScope.Orchard',
  Zone: 'WorkerPortal.TargetScope.Zone',
  Row: 'WorkerPortal.TargetScope.Row',
  Plant: 'WorkerPortal.TargetScope.Plant',
};

/**
 * Resolves a semantic i18n key safely using own-property lookup with fallback.
 *
 * @param {Readonly<Record<string, string>>} table - Lookup table mapping backend enum strings to i18n keys.
 * @param {string | null | undefined} value - Raw backend enum string.
 * @param {string} fallbackKey - Default i18n key when value is unmapped or missing.
 * @returns {string} Resolved i18n key.
 */
export function resolveWorkerPortalLabelKey(
  table: Readonly<Record<string, string>>,
  value: string | null | undefined,
  fallbackKey: string,
): string {
  if (!value || !Object.prototype.hasOwnProperty.call(table, value)) {
    return fallbackKey;
  }
  const key = table[value];
  return typeof key === 'string' && key.length > 0 ? key : fallbackKey;
}
