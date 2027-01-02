import { FulfillmentSummaryResponse } from '@api/models/fulfillment-summary-response';
import { OutputContractDetailResponse } from '@api/models/output-contract-detail-response';
import { UnitResponse } from '@api/models/unit-response';
import { FruitTypeResponse } from '@api/models/fruit-type-response';
import { VarietyResponse } from '@api/models/variety-response';
import { CooperativeContractProgress } from '@core/monitoring/models/cooperative-dashboard.model';

/**
 * Joins independently published contract quantities to their exact item and unit labels.
 * @param contractId - Requested contract identity.
 * @param summary - Accepted-after-inspection fulfillment projection.
 * @param contract - Contract item metadata, never used for financial presentation.
 * @param units - Only units referenced by these items.
 * @param fruits - Only fruit types referenced by these items.
 * @param varieties - Only varieties referenced by these items.
 * @returns {CooperativeContractProgress | null} Matched per-item progress, or null for inconsistent data.
 */
export function buildCooperativeContractProgress(
  contractId: string,
  summary: FulfillmentSummaryResponse,
  contract: OutputContractDetailResponse,
  units: UnitResponse[],
  fruits: FruitTypeResponse[],
  varieties: VarietyResponse[],
): CooperativeContractProgress | null {
  if (
    summary?.contractId !== contractId ||
    contract?.id !== contractId ||
    summary.status !== contract.status ||
    !summary.rowVersion ||
    summary.rowVersion !== contract.rowVersion ||
    !Array.isArray(summary.items) ||
    !Array.isArray(contract.items) ||
    summary.items.length !== contract.items.length ||
    new Set(summary.items.map((item) => item.contractItemId)).size !== summary.items.length ||
    new Set(contract.items.map((item) => item.id)).size !== contract.items.length
  )
    return null;

  const items: CooperativeContractProgress['items'] = [];
  for (const row of summary.items) {
    const item = contract.items.find((candidate) => candidate.id === row.contractItemId);
    if (
      !item ||
      !row.contractItemId?.trim() ||
      row.unitId !== item.unitId ||
      row.requiredQuantity !== item.requiredQuantity ||
      row.deliveryDeadline !== item.deliveryDeadline ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.deliveryDeadline) ||
      typeof row.isOverdue !== 'boolean' ||
      ![
        row.requiredQuantity,
        row.totalCommitted,
        row.totalAllocated,
        row.totalDelivered,
        row.pendingInspectionQuantity,
        row.totalAccepted,
        row.totalRejected,
        row.remainingQuantity,
      ].every((value) => typeof value === 'number' && Number.isFinite(value))
    )
      return null;
    const unit = units.find((candidate) => candidate?.id === row.unitId);
    const fruit = fruits.find((candidate) => candidate?.id === item.fruitTypeId);
    const variety = item.varietyId
      ? varieties.find((candidate) => candidate?.id === item.varietyId)
      : null;
    if (
      !unit?.name?.trim() ||
      !fruit?.name?.trim() ||
      (item.varietyId && (!variety?.name?.trim() || variety.fruitTypeId !== item.fruitTypeId))
    )
      return null;
    items.push({
      ...row,
      fruitName: fruit.name,
      varietyName: variety?.name ?? null,
      qualityCriteria: item.qualityCriteria,
      unitName: unit.name,
    });
  }
  return { contractId, items };
}
