import { CostSummaryScope } from '@api/models/cost-summary-scope';
import { CostFlag } from '../models/cost-summary.model';

/** Available summary grouping scopes. */
export const COST_SUMMARY_SCOPES: readonly CostSummaryScope[] = ['Task', 'Zone', 'CropSeason'];

/** English-text i18n keys for grouping scopes. */
export const COST_SUMMARY_SCOPE_LABELS: Readonly<Record<CostSummaryScope, string>> = {
  Task: 'By task',
  Zone: 'By zone',
  CropSeason: 'By crop season',
};

/** Scope choices with their English-text i18n keys. */
export const COST_SUMMARY_SCOPE_OPTIONS: readonly {
  readonly value: CostSummaryScope;
  readonly labelKey: string;
}[] = COST_SUMMARY_SCOPES.map((value) => ({ value, labelKey: COST_SUMMARY_SCOPE_LABELS[value] }));

/** Initial grouping scope. */
export const COST_SUMMARY_DEFAULT_SCOPE: CostSummaryScope = 'Zone';

/** Initial number of summary rows per page. */
export const COST_SUMMARY_DEFAULT_PAGE_SIZE = 12;

/** Fixed display order for data-quality flags. */
export const COST_FLAGS: readonly CostFlag[] = [
  'unknownConsumableCost',
  'unrecordedLabor',
  'inconsistentAttribution',
];

/** English-text i18n keys for row flags. */
export const COST_FLAG_ROW_LABELS: Readonly<Record<CostFlag, string>> = {
  unknownConsumableCost: 'Missing unit cost',
  unrecordedLabor: 'Labor not recorded ({{count}})',
  inconsistentAttribution: 'Inconsistent link',
};

/** English-text i18n keys explaining flags. */
export const COST_FLAG_TOOLTIPS: Readonly<Record<CostFlag, string>> = {
  unknownConsumableCost:
    'Some consumed materials have no unit cost, so the estimate cannot be calculated.',
  unrecordedLabor: 'Some completed tasks have no labor cost recorded yet.',
  inconsistentAttribution: 'Cost links are inconsistent, so the estimate cannot be calculated.',
};

/** English-text i18n keys for summary flag messages. */
export const COST_FLAG_SUMMARY_MESSAGES: Readonly<Record<CostFlag, string>> = {
  unknownConsumableCost:
    'Some consumed materials have no unit cost; the estimated operational cost of the affected part cannot be determined.',
  unrecordedLabor: '{{count}} tasks have no labor cost recorded.',
  inconsistentAttribution:
    'Cost links are inconsistent; the estimated operational cost of the affected part cannot be determined.',
};

/** English-text i18n key for inconsistent attribution. */
export const ESTIMATE_REASON_INCONSISTENT =
  'Cannot be determined because cost links are inconsistent.';
/** English-text i18n key for missing unit costs. */
export const ESTIMATE_REASON_UNKNOWN_COST =
  'Cannot be determined because some materials have no unit cost.';
/** English-text i18n key for an unspecified missing estimate. */
export const ESTIMATE_REASON_GENERIC = 'Cannot be determined.';
