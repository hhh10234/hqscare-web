import { HarvestGradeStatus } from '@api/models/harvest-grade-status';

/** Status filter of the grade grid; 'All' shows every grade. Filtering happens on the client. */
export type HarvestGradeStatusFilter = 'All' | HarvestGradeStatus;

/** PrimeNG tag severities used by this feature. */
export type HarvestGradeTagSeverity = 'success' | 'secondary' | 'info' | 'warn';

/** Controls of the create/edit dialog that can receive field errors. */
export type HarvestGradeField = 'gradeName' | 'gradeOrder' | 'description';

/** Raw values of the create/edit dialog form. */
export interface HarvestGradeFormValue {
  gradeName: string;
  gradeOrder: number | null;
  description: string;
}

/** Row actions available for a grade (D2 button matrix). */
export interface HarvestGradeActions {
  readonly canEdit: true;
  readonly canRetire: boolean;
  readonly canDelete: boolean;
}

/** One option of the variety dropdown. */
export interface VarietyOption {
  readonly id: string;
  /** Plain (untranslated) text "{name} · {fruitTypeName}". */
  readonly label: string;
  /** Plain variety name (dialog header). */
  readonly name: string;
  readonly isInactive: boolean;
}

/** Categorization of harvest grade errors for UI routing. */
export type HarvestGradeErrorKind =
  | 'validation'
  | 'duplicateName'
  | 'limitExceeded'
  | 'varietyInactive'
  | 'varietyNotFound'
  | 'gradeNotFound'
  | 'alreadyRetired'
  | 'cannotDeleteReferenced'
  | 'concurrency'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

/** Normalized error structure for harvest grade operations. */
export interface ParsedHarvestGradeError {
  readonly kind: HarvestGradeErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Partial<Record<HarvestGradeField, readonly string[]>>>;
  readonly formErrors: readonly string[];
}

/** Result wrapper for harvest grade async actions. */
export type HarvestGradeResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ParsedHarvestGradeError;
      readonly globallyHandled?: boolean;
      readonly ownsScope?: () => boolean;
    };
