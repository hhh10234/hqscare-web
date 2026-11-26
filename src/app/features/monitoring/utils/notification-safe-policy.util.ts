/**
 * Checks whether a canonical record type is authorized for the given active role.
 *
 * @param role - Active authenticated role or null.
 * @param recordType - Canonical PascalCase record type identifier.
 * @returns {boolean} True if the role is whitelisted for the record type, false otherwise.
 */
export function isBranchAllowedForRole(role: string | null, recordType: string): boolean {
  if (!role) {
    return false;
  }

  switch (role) {
    case 'OrchardOwner':
      return (
        recordType === 'CareTask' ||
        recordType === 'CropSeason' ||
        recordType === 'ExpectedCare' ||
        recordType === 'Finding' ||
        recordType === 'InventoryItem' ||
        recordType === 'SeasonProductionSummary' ||
        recordType === 'InputCampaign' ||
        recordType === 'SupplementaryRequest'
      );
    case 'CooperativeRepresentative':
      return (
        recordType === 'InputCampaign' ||
        recordType === 'OutputContract' ||
        recordType === 'SeasonProductionSummary' ||
        recordType === 'SupplementaryRequest'
      );
    default:
      return false;
  }
}
