import { CareTaskStatus } from '@api/models/care-task-status';

/** Task statuses for which a labor cost can be recorded and listed. */
export type ExecutedTaskStatus = Extract<CareTaskStatus, 'Completed' | 'Verified'>;

/** Form controls of the labor cost dialog that can receive field errors. */
export type LaborCostField = 'totalLaborCost' | 'laborCostNote' | 'correctionReason';

export interface LaborCostFilter {
  status: ExecutedTaskStatus | null;
  laborCostRecorded: boolean | null;
  fromDate: string | null; // yyyy-MM-dd
  toDate: string | null; // yyyy-MM-dd
}

export interface LaborCostFormValue {
  totalLaborCost: number;
  laborCostNote: string;
  correctionReason: string;
}

/** Translation key plus interpolation parameters for a task target label. */
export interface TargetLabel {
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export type LaborCostErrorKind =
  | 'validation'
  | 'unchanged'
  | 'notAllowed'
  | 'conflict'
  | 'notFound'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

export interface ParsedLaborCostError {
  readonly kind: LaborCostErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Partial<Record<LaborCostField, readonly string[]>>>;
  readonly formErrors: readonly string[];
}

export type LaborCostResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ParsedLaborCostError;
      readonly globallyHandled?: boolean;
      readonly ownsScope?: () => boolean;
    };
