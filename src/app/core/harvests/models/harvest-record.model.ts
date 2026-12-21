import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';

/** Mass units accepted for harvest entry (GBR-106). TA = 100 kg, TAN = 1000 kg. */
export type HarvestMassUnitCode = 'KG' | 'TA' | 'TAN';

/** Lifecycle statuses of a crop season that the harvest page understands. */
export type HarvestSeasonStatus = 'Active' | 'Closed' | 'Cancelled';

/** Dialog mode: record a new harvest or correct an existing record. */
export type HarvestRecordMode = 'create' | 'correct';

/** PrimeNG tag severities used by this feature. */
export type HarvestTagSeverity = 'success' | 'secondary' | 'warn';

/** Option of the crop season dropdown (from CropSeasonSummaryDto). */
export interface CropSeasonOption {
  readonly id: string;
  /** Plain text "{seasonName} · {zoneName} · {varietyName}" (missing parts skipped). */
  readonly label: string;
  readonly seasonName: string;
  readonly status: HarvestSeasonStatus;
  /** yyyy-MM-dd */
  readonly startDate: string;
}

/** Crop season data needed to record harvests (from CropSeasonDetailDto). */
export interface HarvestSeasonDetail {
  readonly id: string;
  readonly varietyId: string;
  /** yyyy-MM-dd */
  readonly startDate: string;
  readonly status: HarvestSeasonStatus;
}

/** Option of the unit dropdown. */
export interface HarvestUnitOption {
  readonly id: string;
  readonly code: HarvestMassUnitCode;
  /** Unit name from the catalog (not translated). */
  readonly label: string;
  /** True only for the record's current unit that is no longer Active (correction). */
  readonly isInactive: boolean;
}

/** One grade input row of the dialog. */
export interface HarvestGradeLine {
  readonly harvestGradeId: string;
  readonly gradeName: string;
  readonly gradeOrder: number;
  readonly isRetired: boolean;
}

/** Raw values of the record/correct dialog. */
export interface HarvestRecordFormValue {
  /** yyyy-MM-dd or null. Read-only in correct mode. */
  harvestDate: string | null;
  measurementUnitId: string | null;
  enteredQuantity: number | null;
  estimatedDiscardedQuantityKg: number | null;
  /** Quantity in kg per harvestGradeId; null or missing = no line. */
  gradeQuantities: Readonly<Record<string, number | null>>;
  /** Used only in correct mode. */
  correctionReason: string;
}

/** Dialog controls that can receive field errors. */
export type HarvestRecordField =
  | 'harvestDate'
  | 'measurementUnitId'
  | 'enteredQuantity'
  | 'estimatedDiscardedQuantityKg'
  | 'correctionReason';

/** Live production balance in kg (D3.7). */
export interface HarvestBalance {
  readonly totalKg: number | null;
  readonly allocatedKg: number;
  readonly remainingKg: number | null;
  readonly exceeds: boolean;
}

/** Client-side validation result. */
export interface HarvestRecordFormErrors {
  readonly fieldErrors: Readonly<Partial<Record<HarvestRecordField, string>>>;
  /** Error key per harvestGradeId. */
  readonly gradeLineErrors: Readonly<Record<string, string>>;
  readonly balance: HarvestBalance;
}

/** Context for client-side validation. */
export interface HarvestValidationContext {
  readonly mode: HarvestRecordMode;
  /** yyyy-MM-dd, Vietnam calendar day. */
  readonly today: string;
  readonly seasonStartDate: string;
  readonly seasonClosed: boolean;
  readonly units: readonly HarvestUnitOption[];
  readonly lines: readonly HarvestGradeLine[];
}

export type HarvestRecordErrorKind =
  | 'validation'
  | 'gradesChanged'
  | 'unitInactive'
  | 'unitNotFound'
  | 'seasonClosed'
  | 'seasonNotFound'
  | 'recordNotFound'
  | 'concurrency'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

export interface ParsedHarvestRecordError {
  readonly kind: HarvestRecordErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Partial<Record<HarvestRecordField, readonly string[]>>>;
  /** Keyed by harvestGradeId (mapped from `gradeQuantities[i].quantityKg` via the sent grade ids). */
  readonly gradeLineErrors: Readonly<Record<string, readonly string[]>>;
  /** Messages shown at the top of the grade block. */
  readonly gradesErrors: readonly string[];
  /** Messages shown in the balance box. */
  readonly balanceErrors: readonly string[];
  /** Messages shown in the dialog/page banner. */
  readonly formErrors: readonly string[];
}

/** Options for error parsing. */
export interface HarvestErrorParseOptions {
  /** Picks MSG-64 for a missing correction reason when the season is Closed. */
  readonly seasonClosed?: boolean;
  /** harvestGradeId of each `gradeQuantities` entry in the order it was sent. */
  readonly sentGradeIds?: readonly string[];
}

export type HarvestRecordResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ParsedHarvestRecordError;
      readonly globallyHandled?: boolean;
      readonly ownsScope?: () => boolean;
    };

/** Re-export for consumers of this model. */
export type { HarvestRecordDto };
