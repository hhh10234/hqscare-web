import { CropSeasonComparisonResponse as CropSeasonComparisonDto } from '@api/models/crop-season-comparison-response';
import { CropSeasonComparisonItemResponse as CropSeasonComparisonItemDto } from '@api/models/crop-season-comparison-item-response';

/**
 * Operational state status for Season Compare workflow.
 */
export type SeasonCompareStatus =
  'idle' | 'loading-zones' | 'loading-seasons' | 'loading-comparison' | 'success' | 'error';

/**
 * Normalized zone descriptor option for the zone selector.
 */
export interface ZoneOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Normalized crop season descriptor option for comparison selection.
 */
export interface SeasonOption {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly variety: string;
}

/**
 * Season comparison error record.
 */
export interface SeasonCompareError {
  readonly kind: 'http' | 'client' | 'validation';
  readonly status?: number;
  readonly errorCode?: string;
  readonly message?: string;
  readonly messageKey?: string;
  readonly traceId?: string;
}

/**
 * Immutable registry mapping full cropSeasonId to sequential, non-recycling alias badges (S1, S2, ...).
 * Invariant under reordering, subsetting, and filtering within the same context.
 */
export type SeasonBadgeRegistry = ReadonlyMap<string, string>;

/**
 * Reactive state snapshot for Season Compare.
 */
export interface SeasonCompareSnapshot {
  readonly contextToken: object;
  readonly zones: readonly ZoneOption[];
  readonly selectedZoneId: string | null;
  readonly seasons: readonly SeasonOption[];
  readonly selectedSeasonIds: readonly string[];
  readonly comparison: CropSeasonComparisonDto | null;
  readonly badgeRegistry: SeasonBadgeRegistry;
  readonly loading: boolean;
  readonly status: SeasonCompareStatus;
  readonly error: SeasonCompareError | null;
}

/**
 * Formatted yield bar datum for SVG visualization.
 */
export interface SvgBarDatum {
  readonly seasonId: string;
  readonly seasonName: string;
  readonly value: number;
  readonly formattedValue: string;
  readonly color: string;
  readonly badge: string;
}

/**
 * Formatted financial metric comparison datum.
 */
export interface SvgFinancialDatum {
  readonly seasonId: string;
  readonly seasonName: string;
  readonly revenue: number;
  readonly operationalCost: number;
  readonly margin: number;
  readonly hasUnknownCost: boolean;
}

/**
 * Harvest grade comparison item for tabular breakdown.
 */
export interface GradeComparisonItem {
  readonly gradeName: string;
  readonly kg: number;
  readonly percentage: number;
  readonly color: string;
}

/**
 * Re-exports comparison DTOs for component consumption.
 */
export type { CropSeasonComparisonDto, CropSeasonComparisonItemDto };
