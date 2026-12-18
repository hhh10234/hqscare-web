import { CropSeasonProductionResultsResponse as CropSeasonProductionResultsDto } from '@api/models/crop-season-production-results-response';

/** Classified failure of the season results page. */
export type SeasonResultsErrorKind =
  'seasonNotFound' | 'validation' | 'forbidden' | 'network' | 'discarded' | 'unknown';

/** Parsed, display-safe error. `message` is an English i18n key. */
export interface ParsedSeasonResultsError {
  readonly kind: SeasonResultsErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly message: string;
}

/** Why the estimated operational cost and margin are unavailable (D7). */
export type CostUnavailableReason = 'unknownConsumableCost' | 'inconsistentAttribution' | 'generic';

/** Result container representing either success with a value or failure with a parsed error. */
export type SeasonResultsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ParsedSeasonResultsError };

/** Re-export for consumers of this model. */
export type { CropSeasonProductionResultsDto };
