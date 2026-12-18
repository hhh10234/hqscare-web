import { SeasonProductionSummaryResponse as SeasonProductionSummaryDto } from '@api/models/season-production-summary-response';
import { SeasonProductionSummaryPreviewResponse as SeasonProductionSummaryPreviewDto } from '@api/models/season-production-summary-preview-response';

/**
 * Display mode for the production summary page.
 */
export type ProductionSummaryMode = 'preview' | 'published';

/**
 * Normalized grade distribution item with visual styling token.
 */
export interface ProductionSummaryGradeItem {
  readonly harvestGradeId: string;
  readonly gradeName: string;
  readonly quantity: number;
  readonly percentage: number;
  readonly color: string;
}

/**
 * Normalized production summary entity harmonizing preview and published contracts.
 */
export interface NormalizedProductionSummary {
  readonly cropSeasonId: string;
  readonly seasonName: string;
  readonly orchardId: string;
  readonly orchardName: string;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly totalYield: number;
  readonly isPublished: boolean;
  readonly publicationDate: string | null;
  readonly publishedAt: string | null;
  readonly harvestRecordsCount: number | null;
  readonly grades: readonly ProductionSummaryGradeItem[];
}

/**
 * Error state record for production summary operations.
 */
export interface ProductionSummaryError {
  readonly kind: 'http' | 'client' | 'authorization';
  readonly status?: number;
  readonly message?: string;
  readonly errorCode?: string;
}

/**
 * State snapshot for UC-087 Production Summary workflow.
 */
export interface ProductionSummarySnapshot {
  readonly contextToken: object;
  readonly cropSeasonId: string | null;
  readonly mode: ProductionSummaryMode;
  readonly summary: NormalizedProductionSummary | null;
  readonly loading: boolean;
  readonly publishing: boolean;
  readonly error: ProductionSummaryError | null;
  readonly publishSuccess: boolean;
}

/**
 * Re-exports raw DTOs for type references.
 */
export type { SeasonProductionSummaryDto, SeasonProductionSummaryPreviewDto };
