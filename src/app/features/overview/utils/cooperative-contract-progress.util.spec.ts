import { describe, expect, it } from 'vitest';
import { FulfillmentSummaryResponse } from '@api/models/fulfillment-summary-response';
import { OutputContractDetailResponse } from '@api/models/output-contract-detail-response';
import { UnitResponse } from '@api/models/unit-response';
import { FruitTypeResponse } from '@api/models/fruit-type-response';
import { buildCooperativeContractProgress } from './cooperative-contract-progress.util';

describe('buildCooperativeContractProgress', () => {
  const summary: FulfillmentSummaryResponse = {
    contractId: 'c1',
    status: 'Open',
    rowVersion: 'v1',
    items: [
      {
        contractItemId: 'i1',
        unitId: 'u1',
        deliveryDeadline: '2026-12-30',
        isOverdue: false,
        requiredQuantity: 100,
        totalCommitted: 90,
        totalAllocated: 80,
        totalDelivered: 70,
        pendingInspectionQuantity: 10,
        totalAccepted: 55,
        totalRejected: 5,
        remainingQuantity: 45,
      },
      {
        contractItemId: 'i2',
        unitId: 'u2',
        deliveryDeadline: '2026-12-01',
        isOverdue: true,
        requiredQuantity: 20,
        totalCommitted: 0,
        totalAllocated: 0,
        totalDelivered: 0,
        pendingInspectionQuantity: 0,
        totalAccepted: 0,
        totalRejected: 0,
        remainingQuantity: 20,
      },
    ],
  };
  const contract: OutputContractDetailResponse = {
    id: 'c1',
    status: 'Open',
    rowVersion: 'v1',
    items: summary.items.map((row) => ({
      id: row.contractItemId,
      unitId: row.unitId,
      fruitTypeId: 'f1',
      varietyId: null,
      deliveryTranches: [],
      tolerancePercent: 0,
      deliveryDeadline: row.deliveryDeadline,
      requiredQuantity: row.requiredQuantity,
      agreedUnitPrice: 999999,
      qualityCriteria: `Quality for ${row.contractItemId}`,
      quantityDeliveredToBuyer: 0,
    })),
  };
  const units: UnitResponse[] = ['kg', 'Thùng'].map((name, index) => ({
    id: `u${index + 1}`,
    name,
    code: name,
    description: null,
    rowVersion: 'v1',
    status: 'Active',
  }));
  const fruits: FruitTypeResponse[] = [
    { id: 'f1', name: 'Sầu riêng', description: null, rowVersion: 'v1', status: 'Active' },
  ];

  it('keeps accepted distinct from delivered and preserves different units and zero', () => {
    const result = buildCooperativeContractProgress('c1', summary, contract, units, fruits, []);
    expect(
      result?.items.map((item) => [
        item.totalAccepted,
        item.totalDelivered,
        item.unitName,
        item.remainingQuantity,
      ]),
    ).toEqual([
      [55, 70, 'kg', 45],
      [0, 0, 'Thùng', 20],
    ]);
    expect(result?.items.map((item) => item.qualityCriteria)).toEqual([
      'Quality for i1',
      'Quality for i2',
    ]);
    expect(result?.items[0].fruitName).toBe('Sầu riêng');
    expect(result?.items[0]).not.toHaveProperty('agreedUnitPrice');
    expect(result).not.toHaveProperty('totalQuantity');
  });

  it('rejects wrong identities, versions, units, missing rows, labels and nonfinite quantities', () => {
    expect(
      buildCooperativeContractProgress('other', summary, contract, units, fruits, []),
    ).toBeNull();
    expect(
      buildCooperativeContractProgress(
        'c1',
        { ...summary, contractId: 'other' },
        contract,
        units,
        fruits,
        [],
      ),
    ).toBeNull();
    expect(
      buildCooperativeContractProgress(
        'c1',
        { ...summary, rowVersion: 'v2' },
        contract,
        units,
        fruits,
        [],
      ),
    ).toBeNull();
    for (const patch of [
      { unitId: 'u2' },
      { contractItemId: 'wrong' },
      { totalAccepted: NaN },
      { requiredQuantity: 101 },
      { deliveryDeadline: '2026-12-29' },
    ]) {
      expect(
        buildCooperativeContractProgress(
          'c1',
          { ...summary, items: [{ ...summary.items[0], ...patch }, summary.items[1]] },
          contract,
          units,
          fruits,
          [],
        ),
      ).toBeNull();
    }
    expect(
      buildCooperativeContractProgress(
        'c1',
        { ...summary, items: [summary.items[0]] },
        contract,
        units,
        fruits,
        [],
      ),
    ).toBeNull();
    expect(buildCooperativeContractProgress('c1', summary, contract, [], fruits, [])).toBeNull();
    expect(buildCooperativeContractProgress('c1', summary, contract, units, [], [])).toBeNull();
    expect(
      buildCooperativeContractProgress(
        'c1',
        { ...summary, items: [summary.items[0], summary.items[0]] },
        contract,
        units,
        fruits,
        [],
      ),
    ).toBeNull();
  });

  it('requires the exact variety and parent fruit, without interpreting user labels', () => {
    const withVariety = {
      ...contract,
      items: contract.items?.map((item) => ({ ...item, varietyId: 'v1', grade: 'A' })),
    };
    expect(
      buildCooperativeContractProgress('c1', summary, withVariety, units, fruits, []),
    ).toBeNull();
    const variety = {
      id: 'v1',
      name: '<Tên giống>',
      fruitTypeId: 'f1',
      fruitTypeName: 'Sầu riêng',
      description: null,
      rowVersion: '1',
      status: 'Active',
    } satisfies import('@api/models/variety-response').VarietyResponse;
    expect(
      buildCooperativeContractProgress('c1', summary, withVariety, units, fruits, [variety])
        ?.items[0].varietyName,
    ).toBe('<Tên giống>');
    expect(
      buildCooperativeContractProgress('c1', summary, withVariety, units, fruits, [
        { ...variety, fruitTypeId: 'other' },
      ]),
    ).toBeNull();
  });
});
