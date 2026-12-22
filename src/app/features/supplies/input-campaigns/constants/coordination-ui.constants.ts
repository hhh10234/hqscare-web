import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { InputCampaignStatus } from '@api/models/input-campaign-status';
export const CAMPAIGN_MODE_LABELS: Readonly<Record<InputCampaignMode, string>> = {
  DemandCollection: 'Collect member demand',
  QuantityLimitedOffer: 'Limited quantity offer',
};
export const CAMPAIGN_STATUS_LABELS: Readonly<Record<InputCampaignStatus, string>> = {
  Draft: 'Draft',
  Open: 'Open for registration',
  RegistrationClosed: 'Registration closed',
  Purchased: 'Purchased',
  Cancelled: 'Cancelled',
};
