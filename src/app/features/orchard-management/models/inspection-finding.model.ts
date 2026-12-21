import { CareTaskCreatedResponse as CareTaskCreatedResponseDto } from '@api/models/care-task-created-response';
import { FindingStatus } from '@api/models/finding-status';
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import {
  CareTaskPhotoMimeType,
  PhotoUploadDraftStatus,
  PlannedResourceRowErrors,
} from '@core/care-tasks/models/care-task.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';

/**
 * Orchard context bootstrap state reused across inspection and finding workflows.
 */
export type InspectionFindingOrchardState = InventoryOrchardState;

/**
 * Composite view state for the orchard inspections list page (`UC-063`).
 */
export type InspectionListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * View state for the orchard inspection detail page (`UC-063`).
 */
export type InspectionDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * Composite view state for the orchard abnormal findings list page (`UC-064`).
 */
export type FindingListViewState =
  | 'loading'
  | 'noOrchard'
  | 'orchardNotFound'
  | 'orchardError'
  | 'listError'
  | 'empty'
  | 'emptyFiltered'
  | 'data';

/**
 * View state for the orchard abnormal finding detail page (`UC-064`..`UC-066`).
 */
export type FindingDetailViewState =
  'loading' | 'invalidId' | 'orchardNotFound' | 'notFound' | 'error' | 'ready';

/**
 * Supported PrimeNG Tag severity values for inspection and finding badges.
 */
export type InspectionFindingTagSeverity =
  'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';

/**
 * Normalized filter state bound to `Inspections_GetPaged` (`UC-063`).
 */
export interface InspectionFilterState {
  /** Optional target scope filter (`Zone | Row | Plant`). */
  readonly scope: InspectionScope | null;
  /** Optional inspection outcome filter (`NoAbnormality | AbnormalityFound`). */
  readonly result: InspectionOutcome | null;
  /** Optional inclusive lower inspection calendar date (`YYYY-MM-DD`). */
  readonly fromDate: string | null;
  /** Optional inclusive upper inspection calendar date (`YYYY-MM-DD`). */
  readonly toDate: string | null;
}

/**
 * Normalized filter state bound to `Findings_GetPaged` (`UC-064`).
 */
export interface FindingFilterState {
  /** Optional finding lifecycle status (`OpenMonitoring | UnderTreatment | Resolved`). */
  readonly status: FindingStatus | null;
  /** True when filtering strictly to unresolved findings (`OpenMonitoring | UnderTreatment`). */
  readonly isUnresolved: boolean;
  /** Optional affected target scope filter (`Zone | Row | Plant`). */
  readonly affectedScope: InspectionScope | null;
  /** Optional inclusive lower recorded calendar date (`YYYY-MM-DD`). */
  readonly fromDate: string | null;
  /** Optional inclusive upper recorded calendar date (`YYYY-MM-DD`). */
  readonly toDate: string | null;
}

/**
 * Deduplicated planned care action candidate extracted from `Orchards_GetCareSchedule`
 * for optional linkage on `Inspections_Create` (`UC-063`).
 */
export interface CareActionLookupOption {
  /** Planned care action UUID (`careActionId`). */
  readonly id: string;
  /** Care action display name from schedule items. */
  readonly name: string;
  /** Disambiguated display label for PrimeNG Select filtering. */
  readonly label: string;
}

/**
 * Selectable `AbnormalityFound` inspection option displayed on `FindingCreate`
 * when creating a finding directly without prefill query parameters (`UC-064`).
 */
export interface AbnormalInspectionOption {
  /** Inspection UUID (`inspectionResultId`). */
  readonly id: string;
  /** Calendar date (`YYYY-MM-DD`) when the inspection occurred. */
  readonly inspectionDate: string;
  /** Inspected target scope (`Zone | Row | Plant`). */
  readonly scope: InspectionScope | null;
  /** Direct target zone UUID if `scope === 'Zone'`. */
  readonly targetZoneId: string | null;
  /** Direct target row UUID if `scope === 'Row'`. */
  readonly targetRowId: string | null;
  /** Direct target plant UUID if `scope === 'Plant'`. */
  readonly targetPlantId: string | null;
  /** Human-readable target label returned by backend summary. */
  readonly targetDisplayName: string;
  /** Combined display label for PrimeNG Select dropdowns. */
  readonly label: string;
}

/**
 * Parsed query-param prefill values passed into `FindingCreate` from `InspectionDetail` (`UC-063` -> `UC-064`).
 */
export interface CreateFindingQueryPrefill {
  /** Optional linked `AbnormalityFound` inspection UUID. */
  readonly inspectionResultId: string | null;
  /** Optional affected scope (`Zone | Row | Plant`). */
  readonly scope: InspectionScope | null;
  /** Optional zone UUID for pre-selecting cascading dropdowns. */
  readonly zoneId: string | null;
  /** Optional planting row UUID for pre-selecting cascading dropdowns. */
  readonly rowId: string | null;
  /** Optional plant UUID for pre-selecting cascading dropdowns. */
  readonly plantId: string | null;
}

/**
 * Supported private finding photo MIME types accepted by `Findings_UploadPhoto` (`UC-064`).
 */
export type FindingPhotoMimeType = CareTaskPhotoMimeType;

/**
 * Tracked upload item rendered in `FindingPhotoPanel` (`UC-064`) while uploading or retrying.
 */
export interface FindingPhotoUploadItem {
  /** Stable client-generated UID for `@for` tracking. */
  readonly uid: string;
  /** Selected browser File instance retained for in-place retries without re-picking. */
  readonly file: File;
  /** Original client filename. */
  readonly fileName: string;
  /** File byte size. */
  readonly fileSize: number;
  /** Normalized supported MIME content type (`image/jpeg | image/png | image/webp`). */
  readonly contentType: FindingPhotoMimeType;
  /** Local object URL created for preview thumbnail (must be revoked on removal/unmount). */
  readonly localPreviewUrl: string;
  /** UUIDv4 `Idempotency-Key` header sent on upload attempts. */
  readonly idempotencyKey: string;
  /** Current upload lifecycle status. */
  readonly status: PhotoUploadDraftStatus;
  /** Server-assigned `FindingPhotoAttachmentDto.id` when uploaded, else null. */
  readonly attachmentId: string | null;
  /** Localized error translation key when `status === 'error'`, else null. */
  readonly errorKey: string | null;
  /** True when next retry must rotate to a fresh UUIDv4 `Idempotency-Key` (`410` / `422`). */
  readonly rotateIdempotencyKeyOnRetry: boolean;
}

/**
 * State of an authenticated private finding photo fetched via `Findings_GetPhoto` (`UC-064`).
 */
export interface FindingPhotoBlobEntry {
  /** Photo attachment UUID (`FindingPhotoItemDto.id`). */
  readonly photoId: string;
  /** Current Blob download status. */
  readonly status: 'loading' | 'ready' | 'error';
  /** Managed `URL.createObjectURL(blob)` when `status === 'ready'`, else null. */
  readonly objectUrl: string | null;
  /** Localized error translation key when `status === 'error'`, else null. */
  readonly errorKey: string | null;
}

/**
 * Inventory shortage warning enriched with orchard inventory item name and unit (`UC-066`).
 */
export interface ShortageWarningDisplayItem {
  /** Short inventory item UUID. */
  readonly inventoryItemId: string;
  /** Resolved inventory item display name (or UUID fallback when lookup unavailable). */
  readonly itemName: string;
  /** Stock measurement unit name if known. */
  readonly unitName: string;
  /** Quantity short relative to available unreserved stock. */
  readonly shortageQuantity: number;
}

/**
 * Result emitted by `FindingCorrectiveTaskPanel` after `Findings_CreateCorrectiveTask` succeeds (`UC-066`).
 */
export interface CorrectiveTaskCreatedBannerState {
  /** Created corrective care task response DTO from backend. */
  readonly createdTask: CareTaskCreatedResponseDto;
  /** Resolved inventory shortage warning rows to highlight immediately on `FindingDetail`. */
  readonly shortageWarnings: readonly ShortageWarningDisplayItem[];
}

/**
 * Discriminated classification for inspection and finding endpoint failures.
 */
export type InspectionFindingFailureKind =
  | 'discarded'
  | 'validation'
  | 'conflict'
  | 'alreadyResolved'
  | 'tooManyPhotos'
  | 'photoAttachmentError'
  | 'storageUnavailable'
  | 'orchardNotFound'
  | 'notFound'
  | 'forbidden'
  | 'error';

/**
 * Normalized failure state for inspection and finding reads/mutations.
 */
export interface InspectionFindingFailure {
  /** Discriminated error category driving UI banners and recovery controls. */
  readonly kind: InspectionFindingFailureKind;
  /** Safe localized English translation key for banner display. */
  readonly messageKey: string;
  /** Optional backend wire error code. */
  readonly errorCode?: string;
  /** Optional RFC 9457 trace identifier. */
  readonly traceId?: string;
  /** Top-level form field errors mapped to localized translation keys. */
  readonly fieldErrors: Readonly<Record<string, string>>;
  /** Per-row planned resource validation errors keyed by stable row UID. */
  readonly resourceErrors: PlannedResourceRowErrors;
  /** Additional form-level or unmapped validation error keys. */
  readonly unmappedErrors: readonly string[];
  /** True when transport or server error indicates an unknown commit outcome. */
  readonly uncertain: boolean;
}

/**
 * Discriminated result returned by `InspectionService` and `FindingService` operations.
 */
export type InspectionFindingResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: InspectionFindingFailure;
      readonly globallyHandled?: true;
    };
