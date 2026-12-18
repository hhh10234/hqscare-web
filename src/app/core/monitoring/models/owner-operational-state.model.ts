import { OrchardOperationalDashboardResponse as OrchardOperationalDashboardDto } from '@api/models/orchard-operational-dashboard-response';

/**
 * Lifecycle status of the Owner Operational monitoring data-access boundary.
 */
export type OwnerOperationalStateStatus = 'idle' | 'loading' | 'success' | 'error';

/**
 * Structured error state captured by OwnerOperationalDataService.
 * Sanitizes server details and preserves standard RFC 9457 tracing metadata.
 */
export interface OwnerOperationalError {
  /** High-level category of the operational failure. */
  readonly kind: 'http' | 'validation' | 'timeout' | 'unknown';
  /** HTTP status code when available from backend or interceptor. */
  readonly status?: number | null;
  /** Domain error code (e.g. Dashboard.OrchardNotFound). */
  readonly errorCode?: string | null;
  /** RFC 9457 trace identifier for support correlation. */
  readonly traceId?: string | null;
  /** Field-level validation metadata from RFC 9457 payload without raw server message. */
  readonly validationErrors?:
    | readonly {
        readonly field?: string;
        readonly code?: string;
      }[]
    | null;
}

/**
 * Immutable reactive snapshot encapsulating data, status, error, and context identity token.
 */
export interface OperationalSnapshot {
  /** Unique object identity token per auth context recomputation preventing stale callbacks. */
  readonly contextToken: object;
  /** Loaded operational dashboard DTO or null. */
  readonly data: OrchardOperationalDashboardDto | null;
  /** Unwrapped operational error or null. */
  readonly error: OwnerOperationalError | null;
  /** True when HTTP 404 AND Dashboard.OrchardNotFound match exactly. */
  readonly isOrchardNotFound: boolean;
  /** In-flight request loading state. */
  readonly loading: boolean;
  /** Reactive lifecycle state status. */
  readonly state: OwnerOperationalStateStatus;
}
