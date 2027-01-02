import { ProtocolDeviationSummaryItemResponse } from '@api/models/protocol-deviation-summary-item-response';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { careObligationLevelLabel } from '@core/monitoring/utils/care-obligation-presentation.util';
import {
  formatDrawerDateOnly,
  formatDrawerDateTime,
} from '@core/monitoring/utils/notification-drawer-formatting.util';

/** Escaped technical fact; only mapped labels are translated. */
export interface DeviationFact {
  readonly label: string;
  readonly value: string;
  readonly translated: boolean;
}

/**
 * Maps only published enum values and treats future values as unavailable.
 * @param value - Published wire enum.
 * @param labels - Context-specific English translation keys.
 * @returns Safe label key rather than an unrecognized wire value.
 */
function enumLabel(value: string, labels: Readonly<Record<string, string>>): string {
  return Object.hasOwn(labels, value) ? labels[value] : 'Technical status unavailable';
}

/**
 * Preserves missing data without converting it to success or numeric zero.
 * @param label - English field label.
 * @param value - API text or formatted calendar/time value.
 * @param translated - Whether value is an explicitly mapped translation key.
 * @returns Read-only display metadata rendered by interpolation.
 */
function fact(label: string, value: string | null | undefined, translated = false): DeviationFact {
  const missing = !value || value === '—';
  return {
    label,
    value: missing ? 'Technical detail not recorded' : value,
    translated: missing || translated,
  };
}

/**
 * Suppresses identifiers accidentally returned in human-readable name fields.
 * @param value - Published orchard or season label.
 * @returns Human-readable text or missing data.
 */
function displayName(value: string | null | undefined): string | null {
  const label = value?.trim();
  return label && !isValidUuid(label) ? label : null;
}

/**
 * Projects technical adjustment fields without adding workflow permissions or raw identifiers.
 * @param item - Validated generated exact-read response.
 * @returns Display rows for the read-only cooperative detail.
 */
export function deviationFacts(
  item: ProtocolDeviationSummaryItemResponse,
): readonly DeviationFact[] {
  return [
    fact('Orchard', displayName(item.orchardName)),
    fact('Season', displayName(item.seasonName)),
    fact(
      'Care activity',
      item.careType,
      ['Watering', 'Fertilizing', 'Fertilization', 'Pruning', 'Pesticide'].includes(item.careType),
    ),
    fact('Care requirement level', careObligationLevelLabel(item.enforcementLevel), true),
    fact(
      'Deviation classification',
      enumLabel(item.deviationClassification, {
        MinorDeviation: 'Minor deviation',
        MajorExceptionRequired: 'Exception review required',
      }),
      true,
    ),
    fact('Baseline rule', item.baselineRuleSnapshot),
    fact('Original rule', item.originalRule),
    fact('Proposed rule', item.adjustedRule),
    fact('Reason', item.reason),
    fact('Effective date', formatDrawerDateOnly(item.effectiveDate)),
    fact(
      'Exception decision',
      enumLabel(item.approvalStatus, {
        AutoApproved: 'Exception automatically approved',
        PendingExceptionReview: 'Exception awaiting review',
        ApprovedException: 'Exception approved, not verified',
        Rejected: 'Exception rejected',
      }),
      true,
    ),
    fact(
      'Adjustment status',
      enumLabel(item.adjustmentStatus, {
        Pending: 'Adjustment pending',
        Applied: 'Adjustment applied',
        Superseded: 'Adjustment superseded',
        Failed: 'Adjustment failed',
      }),
      true,
    ),
    fact('Reviewed at', formatDrawerDateTime(item.reviewedAt)),
    fact('Reviewer credential reference', item.reviewerCredentialRef),
    fact('Applied at', formatDrawerDateTime(item.appliedAt)),
  ];
}
