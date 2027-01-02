import { CooperativeCanonicalIndicator } from '@core/monitoring/models/cooperative-dashboard.model';

/**
 * Maps only statuses whose meaning is known in the cooperative record context.
 * @param status - Wire status, not a translation key or user-entered title.
 * @param recordType - Safe record discriminator or canonical list indicator.
 * @returns {string} English-text key with a neutral fallback for unsupported values.
 */
export function cooperativeStatusKey(
  status: string | null | undefined,
  recordType: string | null | undefined,
): string {
  switch (recordType) {
    case 'InputCampaign':
    case 'ActiveCampaigns':
      switch (status) {
        case 'Draft':
          return 'Draft';
        case 'Open':
          return 'Campaign accepting registrations';
        case 'RegistrationClosed':
          return 'Registration closed';
        case 'Purchased':
          return 'Purchased';
      }
      break;
    case 'OutputContract':
    case 'OutputContracts':
      switch (status) {
        case 'Open':
          return 'Contract open for deliveries';
        case 'Completed':
          return 'Completed';
        case 'ClosedShort':
          return 'Contract closed with a shortfall';
        case 'Cancelled':
          return 'Cancelled';
      }
      break;
    case 'SupplementaryRequest':
    case 'OpenSupplementaryRequests':
      if (status === 'Open') return 'Supplementary request open';
      if (status === 'Closed') return 'Closed';
      break;
    case 'SeasonProductionSummary':
    case 'PublishedSummaries':
      if (status === 'Published') return 'Already published';
      break;
    case 'ItemDemands':
      if (status === 'Active') return 'Demand being tracked';
      break;
    case 'UnpublishedOrchards':
      if (status === 'Unshared') return 'No published summaries';
      break;
  }
  return 'Technical status unavailable';
}

/**
 * Permits subtitles only when the contract supplies names rather than English metadata.
 * @param indicator - Selected canonical list, not a response-supplied discriminator.
 * @returns {boolean} Whether the subtitle can be displayed without parsing free text.
 */
export function hasCooperativeNameSubtitle(indicator: CooperativeCanonicalIndicator): boolean {
  return (
    indicator === 'OutputContracts' ||
    indicator === 'PublishedSummaries' ||
    indicator === 'ItemDemands'
  );
}
