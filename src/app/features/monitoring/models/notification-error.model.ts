/**
 * Structured domain error union for notification data operations.
 * Discriminated by the 'kind' property across standard session, network, and validation failure modes.
 */
export type NotificationError =
  | { readonly kind: 'discarded' }
  | { readonly kind: 'timeout' }
  | {
      readonly kind: 'validation';
      readonly errorCode: string | null;
      readonly traceId: string | null;
      readonly validationErrors: readonly {
        readonly field?: string;
        readonly code?: string;
      }[];
    }
  | {
      readonly kind: 'handled';
      readonly status: number | null;
      readonly retryAfter: number | null;
      readonly errorCode: string | null;
      readonly traceId: string | null;
    }
  | {
      readonly kind: 'http';
      readonly status: number | null;
      readonly errorCode: string | null;
      readonly traceId: string | null;
    }
  | { readonly kind: 'unknown' };
