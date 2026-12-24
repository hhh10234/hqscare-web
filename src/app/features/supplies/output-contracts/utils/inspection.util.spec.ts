import { describe, expect, it } from 'vitest';
import { DeliveryLotDetailResponse as DeliveryLotDetailDto } from '@api/models';
import {
  dispositionBalanced,
  inspectedBase,
  massBalanced,
  needsWeighingNote,
  permitsLotInspection,
} from './inspection.util';

const lot: DeliveryLotDetailDto = {
  id: 'lot-1',
  lotCode: 'LOT-01',
  memberOrchardId: 'orchard',
  supplyRequestItemId: 'item',
  cropSeasonId: 'season-1',
  zoneId: 'zone-1',
  harvestRecordId: null,
  supplementaryRequestId: null,
  deliveryDate: '2026-11-20',
  deliveredQuantity: 10,
  deliveryInformation: 'Truck 1',
  deliveryTripReference: null,
  deliveredAt: '2026-11-20T02:00:00Z',
  status: 'Received',
  receivedQuantity: 9,
  acceptedQuantity: null,
  rejectedQuantity: null,
  qualityResult: null,
  grade: null,
  rejectionReason: null,
  inspectedAt: null,
  inspectedBy: null,
  cancelledAt: null,
  cancellationReason: null,
  rowVersion: 'token',
  phiAssessment: {
    status: 'Compliant',
    harvestDate: '2026-11-19',
    earliestSafeHarvestDate: '2026-11-19',
    permitsDelivery: true,
    permitsAcceptance: true,
    applications: [],
    reasonCodes: [],
  },
};

describe('inspection.util', () => {
  it('accepts quantities that add up exactly at four decimals', () => {
    expect(massBalanced(10, 7.5, 2.5)).toBe(true);
    expect(massBalanced(0.3, 0.1, 0.2)).toBe(true);
    expect(massBalanced(1.0001, 1, 0.0001)).toBe(true);
  });

  it('rejects mismatched, missing or negative quantities', () => {
    expect(massBalanced(10, 7, 2)).toBe(false);
    expect(massBalanced(10, null, 10)).toBe(false);
    expect(massBalanced(10, 11, -1)).toBe(false);
  });

  it('asks for a weighing note only above a 5% difference', () => {
    expect(needsWeighingNote(100, 95)).toBe(false);
    expect(needsWeighingNote(100, 105)).toBe(false);
    expect(needsWeighingNote(100, 94.9999)).toBe(true);
    expect(needsWeighingNote(0, 5)).toBe(false);
  });

  it('splits the rejected quantity exactly into its three parts', () => {
    expect(dispositionBalanced(3, 1, 1, 1)).toBe(true);
    expect(dispositionBalanced(0.3, 0.1, 0.2, 0)).toBe(true);
    expect(dispositionBalanced(3, 1, 1, 0)).toBe(false);
    expect(dispositionBalanced(3, -1, 4, 0)).toBe(false);
  });

  it('inspects the weighed quantity of a received lot', () => {
    expect(inspectedBase({ deliveredQuantity: 10, receivedQuantity: 9 })).toBe(9);
    expect(inspectedBase({ deliveredQuantity: 10, receivedQuantity: null })).toBe(10);

    expect(permitsLotInspection(lot, 5)).toBe(true);
    expect(permitsLotInspection({ ...lot, status: 'Delivered' }, 5)).toBe(false);
  });
});
