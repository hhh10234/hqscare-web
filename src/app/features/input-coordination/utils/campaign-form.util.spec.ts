import { campaignCreation } from './campaign-form.util';
import { CampaignDraftRow } from '../models/coordination-ui.model';
const info = {
  campaignName: ' Round ',
  supplierArrangement: ' Supplier ',
  registrationDeadline: '2026-11-12',
  deliveryWindowNote: ' ',
  notes: ' note ',
  mode: 'DemandCollection',
} satisfies Parameters<typeof campaignCreation>[0];
const row: CampaignDraftRow = {
  key: 'stable',
  product: {
    id: '11111111-1111-4111-8111-111111111111',
    productName: 'NPK',
    category: 'Fertilizer',
    purchasePackage: 'Bag',
    rowVersion: '+/8AAQIDBAU=',
    brand: null,
    manufacturer: null,
    activeIngredient: null,
    status: 'Active',
  },
  unit: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Kilogram',
    code: 'KG',
    description: null,
    rowVersion: 'version',
    status: 'Active',
  },
  price: '0',
  offered: '5,25',
};
describe('reviewed campaign payload', () => {
  it('keeps same-name products distinct by ID after reordering without copying product tokens', () => {
    if (!row.product) throw new Error('The product fixture is required.');
    const other = {
      ...row,
      key: 'other',
      product: {
        ...row.product,
        id: '33333333-3333-4333-8333-333333333333',
        manufacturer: 'Another manufacturer',
        rowVersion: 'AQIDBAUGBwg=',
      },
    };
    const result = campaignCreation(info, [other, row], 'vi');
    expect(result?.items).toEqual([
      {
        inputProductId: other.product.id,
        unitId: row.unit?.id,
        estimatedUnitPrice: 0,
        offeredQuantity: null,
      },
      {
        inputProductId: row.product.id,
        unitId: row.unit?.id,
        estimatedUnitPrice: 0,
        offeredQuantity: null,
      },
    ]);
  });
  it('trims text, preserves free pricing and clears irrelevant offers without a conversion factor', () => {
    expect(campaignCreation(info, [row], 'vi')).toEqual({
      campaignName: 'Round',
      supplierArrangement: 'Supplier',
      registrationStartDate: null,
      registrationDeadline: '2026-11-12',
      deliveryWindowNote: null,
      notes: 'note',
      mode: 'DemandCollection',
      items: [
        {
          inputProductId: row.product?.id,
          unitId: row.unit?.id,
          estimatedUnitPrice: 0,
          offeredQuantity: null,
        },
      ],
    });
  });
  it('requires positive offered quantities for a limited offer', () => {
    expect(
      campaignCreation({ ...info, mode: 'QuantityLimitedOffer' }, [row], 'vi')?.items?.[0]
        ?.offeredQuantity,
    ).toBe(5.25);
    expect(
      campaignCreation({ ...info, mode: 'QuantityLimitedOffer' }, [{ ...row, offered: '' }], 'vi'),
    ).toBeNull();
  });
  it.each(['campaignName', 'supplierArrangement', 'registrationDeadline'])(
    'requires %s',
    (field) => {
      expect(campaignCreation({ ...info, [field]: '' }, [row], 'vi')).toBeNull();
    },
  );
  it.each([
    ['campaignName', 201],
    ['supplierArrangement', 251],
    ['deliveryWindowNote', 501],
    ['notes', 1001],
  ] satisfies [string, number][])('rejects oversized %s', (field, length) => {
    expect(campaignCreation({ ...info, [field]: 'x'.repeat(length) }, [row], 'vi')).toBeNull();
  });
  it.each(
    (
      [
        [],
        Array.from({ length: 101 }, () => row),
        [row, row],
        [{ ...row, product: null }],
        [{ ...row, unit: null }],
        [{ ...row, price: '9007199254740993' }],
        [{ ...row, product: row.product ? { ...row.product, status: 'Inactive' } : null }],
        [{ ...row, unit: row.unit ? { ...row.unit, status: 'Inactive' } : null }],
      ] satisfies CampaignDraftRow[][]
    ).map((rows) => ({ rows })),
  )('rejects invalid items %#', ({ rows }) => {
    expect(campaignCreation(info, rows, 'vi')).toBeNull();
  });
  it('rejects noncalendar days and malformed reference IDs', () => {
    expect(
      campaignCreation({ ...info, registrationDeadline: '2026-02-30' }, [row], 'vi'),
    ).toBeNull();
    expect(
      campaignCreation(
        info,
        [{ ...row, product: row.product ? { ...row.product, id: 'invalid' } : null }],
        'vi',
      ),
    ).toBeNull();
  });
});
