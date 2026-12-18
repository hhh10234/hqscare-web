import { allocationCommand, purchaseCommand } from './purchase-coordination-form.util';
const row = {
  campaignItemId: 'item',
  purchasedQuantity: '0',
  unitPrice: '0',
  supplierReference: ' SUP ',
  expectedDeliveryDate: new Date(2026, 0, 2),
};
describe('complete purchase and selected allocation payloads', () => {
  it('keeps explicit zero, trimmed supplier, local calendar date and campaign token', () => {
    expect(purchaseCommand([row], ['item'], 'campaign-version', 'vi')).toEqual({
      expectedVersion: 'campaign-version',
      items: [
        {
          campaignItemId: 'item',
          purchasedQuantity: 0,
          unitPrice: 0,
          supplierReference: 'SUP',
          expectedDeliveryDate: '2026-01-02',
        },
      ],
    });
    expect(
      purchaseCommand(
        [{ ...row, purchasedQuantity: '1,2345', unitPrice: '2,25' }],
        ['item'],
        'v',
        'vi',
      )?.items?.[0],
    ).toMatchObject({ purchasedQuantity: 1.2345, unitPrice: 2.25 });
  });
  it.each([
    { purchasedQuantity: '' },
    { purchasedQuantity: '-1' },
    { purchasedQuantity: '0.00001' },
    { unitPrice: '' },
    { unitPrice: '1.001' },
    { unitPrice: '9007199254740993' },
    { supplierReference: '' },
    { supplierReference: 'a'.repeat(101) },
    { expectedDeliveryDate: null },
    { expectedDeliveryDate: new Date(NaN) },
    { campaignItemId: 'other' },
  ])('rejects invalid required row %j', (changes) =>
    expect(purchaseCommand([{ ...row, ...changes }], ['item'], 'v', 'en')).toBeNull(),
  );
  it('requires the exact unique complete set within one command', () => {
    expect(purchaseCommand([], [], 'v', 'en')).toBeNull();
    expect(purchaseCommand([row], ['item'], '', 'en')).toBeNull();
    expect(purchaseCommand([row], ['item', 'missing'], 'v', 'en')).toBeNull();
    expect(purchaseCommand([row, row], ['item', 'item'], 'v', 'en')).toBeNull();
    expect(purchaseCommand([row, row], ['item', 'other'], 'v', 'en')).toBeNull();
    const many = Array.from({ length: 101 }, (_, i) => ({ ...row, campaignItemId: String(i) }));
    expect(
      purchaseCommand(
        many,
        many.map((r) => r.campaignItemId),
        'v',
        'en',
      ),
    ).toBeNull();
  });
  it('patches selected IDs only, accepts zero and quantities greater than demand without a fabricated cap', () => {
    expect(
      allocationCommand(
        [
          { demandId: 'offscreen', allocatedQuantity: '0' },
          { demandId: 'other', allocatedQuantity: '999,25' },
        ],
        ' reason ',
        'campaign-token',
        'vi',
      ),
    ).toEqual({
      expectedVersion: 'campaign-token',
      reason: 'reason',
      allocations: [
        { demandId: 'offscreen', allocatedQuantity: 0 },
        { demandId: 'other', allocatedQuantity: 999.25 },
      ],
    });
  });
  it('rejects blank, invalid decimals, duplicates, missing reason/token and more than 100 edits', () => {
    const selected = [{ demandId: 'd', allocatedQuantity: '0' }];
    for (const reason of ['', ' ', 'a'.repeat(501)])
      expect(allocationCommand(selected, reason, 'v', 'en')).toBeNull();
    expect(allocationCommand(selected, 'r', '', 'en')).toBeNull();
    expect(allocationCommand([], 'r', 'v', 'en')).toBeNull();
    expect(allocationCommand([...selected, ...selected], 'r', 'v', 'en')).toBeNull();
    for (const allocatedQuantity of ['', '-1', '1.00001', '9007199254740993'])
      expect(allocationCommand([{ demandId: 'd', allocatedQuantity }], 'r', 'v', 'en')).toBeNull();
    expect(
      allocationCommand(
        Array.from({ length: 101 }, (_, i) => ({ demandId: String(i), allocatedQuantity: '1' })),
        'r',
        'v',
        'en',
      ),
    ).toBeNull();
  });
});
