import { CostSummaryScope } from '@api/models/cost-summary-scope';

/** Query state of the operational cost summary page, with calendar dates. */
export interface CostSummaryFilter {
  scope: CostSummaryScope;
  fromDate: string | null;
  toDate: string | null;
  targetId: string | null;
}

/** Data-quality flags reported for a cost breakdown or row. */
export type CostFlag = 'unknownConsumableCost' | 'unrecordedLabor' | 'inconsistentAttribution';

/** Display form of a flag with English-text i18n keys and interpolation parameters. */
export interface CostFlagView {
  readonly flag: CostFlag;
  readonly labelKey: string;
  readonly tooltipKey: string;
  readonly params: Readonly<Record<string, string>>;
}

/** Backend estimate or a reason why it cannot be determined. */
export interface EstimateView {
  readonly value: number | null;
  readonly reasonKey: string | null;
}

/** Tool purchase spending shown separately from the estimate. */
export interface ToolPurchaseView {
  readonly amount: number | null;
  readonly unknown: boolean;
  readonly count: number;
}

/** Classification of cost summary request failures. */
export type CostSummaryErrorKind =
  | 'dateRange'
  | 'targetNotFound'
  | 'orchardNotFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

/** Safe error classification and diagnostic metadata. */
export interface ParsedCostSummaryError {
  readonly kind: CostSummaryErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  /** English-text i18n key of the message to show, or null. */
  readonly message: string | null;
}
