import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { isValidCalendarDateString } from '@shared/utils/calendar-date.util';

/**
 * Checks publish eligibility against the server business date and reviewed item count.
 * @param campaign - Fresh server snapshot.
 * @param itemCount - Authoritative item total.
 * @returns {boolean} Whether publication can be offered.
 */
export function canPublishCampaign(campaign: CampaignDetailDto, itemCount: number): boolean {
  return (
    campaign.storedStatus === 'Draft' &&
    campaign.effectiveStatus === 'Draft' &&
    itemCount > 0 &&
    isValidCalendarDateString(campaign.registrationDeadline) &&
    isValidCalendarDateString(campaign.serverBusinessDate) &&
    campaign.registrationDeadline > campaign.serverBusinessDate
  );
}

/**
 * Checks demand eligibility using server dates and an owner-scoped orchard.
 * @param campaign - Fresh server snapshot.
 * @param owner - Verified JWT-scoped orchard.
 * @returns {boolean} Whether a demand editor may be opened.
 */
export function canEditDemand(campaign: CampaignDetailDto, owner: OrchardMapDto): boolean {
  return (
    owner.status === 'Active' &&
    campaign.effectiveStatus === 'Open' &&
    isValidCalendarDateString(campaign.registrationDeadline) &&
    isValidCalendarDateString(campaign.serverBusinessDate) &&
    (campaign.registrationStartDate === null ||
      (isValidCalendarDateString(campaign.registrationStartDate) &&
        campaign.registrationStartDate <= campaign.serverBusinessDate)) &&
    campaign.registrationDeadline >= campaign.serverBusinessDate
  );
}

/**
 * Accepts explicit closure immediately and checks server dates for automatic expiry.
 * @param campaign - Current server campaign snapshot.
 * @returns {boolean} Whether a complete purchase may be reviewed.
 */
export function canConfirmPurchase(campaign: CampaignDetailDto): boolean {
  if (campaign.effectiveStatus !== 'RegistrationClosed') return false;
  if (campaign.storedStatus === 'RegistrationClosed') return true;
  return (
    campaign.storedStatus === 'Open' &&
    isValidCalendarDateString(campaign.registrationDeadline) &&
    isValidCalendarDateString(campaign.serverBusinessDate) &&
    campaign.registrationDeadline < campaign.serverBusinessDate
  );
}

/**
 * Checks whether both server statuses permit allocation changes.
 * @param campaign - Current server campaign snapshot.
 * @returns {boolean} Whether allocation changes may be reviewed.
 */
export function canSetAllocations(campaign: CampaignDetailDto): boolean {
  return campaign.storedStatus === 'Purchased' && campaign.effectiveStatus === 'Purchased';
}
