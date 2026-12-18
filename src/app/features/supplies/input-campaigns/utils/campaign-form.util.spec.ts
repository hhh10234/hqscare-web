import { campaignCreation, validateCampaignRows } from './campaign-form.util';
import { CampaignDraftRow } from '../models/coordination-ui.model';
const info = {
  campaignName: ' Round ',
  supplierArrangement: ' Supplier ',
  registrationDeadline: '2026-11-12',
  registrationStartDate: '2026-11-01',
  expectedDeliveryDate: '',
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
  it.each(['', '2026-02-30', '2026-11-13'])(
    'rejects missing, invalid or late registration start %s',
    (start) => {
      expect(
        campaignCreation({ ...info, registrationStartDate: start }, [row], 'vi', '2026-11-01'),
      ).toBeNull();
    },
  );
  it('allows start on the deadline and requires optional delivery on or after the deadline', () => {
    const sameDay = campaignCreation(
      { ...info, registrationStartDate: info.registrationDeadline },
      [row],
      'vi',
      '2026-11-01',
    );
    expect(sameDay?.registrationStartDate).toBe(info.registrationDeadline);
    expect(sameDay?.expectedDeliveryDate).toBeNull();
    expect(
      campaignCreation({ ...info, expectedDeliveryDate: '2026-10-20' }, [row], 'vi', '2026-11-01'),
    ).toBeNull();
    expect(
      campaignCreation({ ...info, expectedDeliveryDate: '2026-12-25' }, [row], 'vi', '2026-11-01')
        ?.expectedDeliveryDate,
    ).toBe('2026-12-25');
    expect(
      campaignCreation({ ...info, expectedDeliveryDate: '2026-02-30' }, [row], 'vi', '2026-11-01'),
    ).toBeNull();
  });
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
    const result = campaignCreation(info, [other, row], 'vi', '2026-11-01');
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
    expect(campaignCreation(info, [row], 'vi', '2026-11-01')).toEqual({
      campaignName: 'Round',
      supplierArrangement: 'Supplier',
      registrationDeadline: '2026-11-12',
      registrationStartDate: '2026-11-01',
      expectedDeliveryDate: null,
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
      campaignCreation({ ...info, mode: 'QuantityLimitedOffer' }, [row], 'vi', '2026-11-01')
        ?.items?.[0]?.offeredQuantity,
    ).toBe(5.25);
    expect(
      campaignCreation(
        { ...info, mode: 'QuantityLimitedOffer' },
        [{ ...row, offered: '' }],
        'vi',
        '2026-11-01',
      ),
    ).toBeNull();
  });
  it.each(['campaignName', 'supplierArrangement', 'registrationDeadline'])(
    'requires %s',
    (field) => {
      expect(campaignCreation({ ...info, [field]: '' }, [row], 'vi', '2026-11-01')).toBeNull();
    },
  );
  it.each([
    ['campaignName', 201],
    ['supplierArrangement', 251],
    ['deliveryWindowNote', 501],
    ['notes', 1001],
  ] satisfies [string, number][])('rejects oversized %s', (field, length) => {
    expect(
      campaignCreation({ ...info, [field]: 'x'.repeat(length) }, [row], 'vi', '2026-11-01'),
    ).toBeNull();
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
    expect(campaignCreation(info, rows, 'vi', '2026-11-01')).toBeNull();
  });
  it('rejects noncalendar days and malformed reference IDs', () => {
    expect(
      campaignCreation({ ...info, registrationDeadline: '2026-02-30' }, [row], 'vi', '2026-11-01'),
    ).toBeNull();
    expect(
      campaignCreation(
        info,
        [{ ...row, product: row.product ? { ...row.product, id: 'invalid' } : null }],
        'vi',
        '2026-11-01',
      ),
    ).toBeNull();
  });
  it('rejects past dates and invalid calendar floors while allowing all three dates today', () => {
    expect(campaignCreation(info, [row], 'vi', '2026-11-02')).toBeNull();
    expect(campaignCreation(info, [row], 'vi', 'invalid')).toBeNull();
    expect(
      campaignCreation(
        { ...info, registrationStartDate: '2026-11-12', expectedDeliveryDate: '2026-11-12' },
        [row],
        'vi',
        '2026-11-12',
      ),
    ).not.toBeNull();
    expect(
      campaignCreation({ ...info, expectedDeliveryDate: '2026-11-11' }, [row], 'vi', '2026-11-01'),
    ).toBeNull();
  });

  it.each(['campaignName', 'supplierArrangement'] as const)(
    'validates whitespace and exact trimmed length for %s',
    (field) => {
      const limit = field === 'campaignName' ? 200 : 250;
      expect(campaignCreation({ ...info, [field]: '   ' }, [row], 'vi', '2026-11-01')).toBeNull();
      expect(
        campaignCreation(
          { ...info, [field]: ' ' + 'x'.repeat(limit) + ' ' },
          [row],
          'vi',
          '2026-11-01',
        )?.[field],
      ).toBe('x'.repeat(limit));
      expect(
        campaignCreation({ ...info, [field]: 'x'.repeat(limit + 1) }, [row], 'vi', '2026-11-01'),
      ).toBeNull();
    },
  );

  it('collects independent missing and invalid references and identifies duplicates across units', () => {
    if (!row.product || !row.unit) throw new Error('Missing reference fixture');
    const otherUnit = { ...row.unit, id: '88888888-8888-4888-8888-888888888888' };
    const [missingProduct, missingUnit, invalid, original, duplicate] = validateCampaignRows(
      [
        { ...row, key: 'missing-product', product: null, unit: otherUnit },
        {
          ...row,
          key: 'missing-unit',
          product: { ...row.product, id: '99999999-9999-4999-8999-999999999999' },
          unit: null,
        },
        {
          ...row,
          key: 'inactive',
          product: { ...row.product, status: 'Inactive' },
          unit: { ...row.unit, id: 'bad' },
        },
        row,
        { ...row, key: 'duplicate', unit: otherUnit },
      ],
      info.mode,
      'vi',
    );
    expect(missingProduct?.errors).toEqual({ product: { key: 'Please choose an input product.' } });
    expect(missingUnit?.errors).toEqual({ unit: { key: 'Please choose a unit of measure.' } });
    expect(invalid?.errors).toEqual({
      product: { key: 'Choose an active input product again.' },
      unit: { key: 'Choose an active unit of measure again.' },
    });
    expect(original?.item?.unitId).toBe(row.unit.id);
    expect(duplicate?.errors.product).toEqual({
      key: 'This input product was already selected in row {{number}}.',
      number: 4,
    });
    expect(duplicate?.item).toBeNull();
  });

  it.each([
    ['vi', ' ', 'Please enter an estimated unit price.'],
    ['vi', '1.25', 'Use a comma for decimals, without grouping separators.'],
    ['en', '1,25', 'Use a dot for decimals, without grouping separators.'],
    ['vi', '1,234', 'Enter a nonnegative VND price with at most two decimal places.'],
    [
      'vi',
      '9007199254740993',
      'This value cannot be sent without losing precision. Enter a smaller exact value.',
    ],
  ])('reports price failures separately in %s for %s', (locale, price, key) => {
    const [result] = validateCampaignRows([{ ...row, price }], info.mode, locale);
    expect(result?.errors.price?.key).toBe(key);
    expect(result?.item).toBeNull();
  });
});
