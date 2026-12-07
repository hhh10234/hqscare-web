import { amendmentChanges, parseSnapshot } from './amendment-diff.util';

const before = JSON.stringify({
  BuyerName: 'Buyer A',
  SigningDate: '2026-11-01',
  ExpiryDate: '2026-12-31',
  Notes: null,
  Items: [
    {
      Id: 'i1',
      FruitTypeId: 'f',
      VarietyId: null,
      UnitId: 'u',
      QualityCriteria: 'Grade A',
      Grade: null,
      RequiredQuantity: 100,
      AgreedUnitPrice: 50000,
      DeliveryDeadline: '2026-12-20',
    },
    {
      Id: 'i2',
      FruitTypeId: 'f',
      VarietyId: null,
      UnitId: 'u',
      QualityCriteria: 'Grade B',
      Grade: null,
      RequiredQuantity: 10,
      AgreedUnitPrice: 1000,
      DeliveryDeadline: '2026-12-20',
    },
  ],
});

describe('amendment-diff.util', () => {
  it('parses the PascalCase snapshot written by the backend', () => {
    const snapshot = parseSnapshot(before);
    expect(snapshot?.buyerName).toBe('Buyer A');
    expect(snapshot?.items.map((i) => i.requiredQuantity)).toEqual([100, 10]);
  });

  it('returns null for malformed JSON instead of throwing', () => {
    expect(parseSnapshot('{oops')).toBeNull();
    expect(parseSnapshot('[]')).toBeNull();
  });

  it('lists header, changed, added and removed items', () => {
    const previous = parseSnapshot(before);
    const next = parseSnapshot(
      JSON.stringify({
        BuyerName: 'Buyer B',
        SigningDate: '2026-11-01',
        ExpiryDate: '2026-12-31',
        Notes: null,
        Items: [
          {
            Id: 'i1',
            FruitTypeId: 'f',
            VarietyId: null,
            UnitId: 'u',
            QualityCriteria: 'Grade A',
            Grade: null,
            RequiredQuantity: 120,
            AgreedUnitPrice: 50000,
            DeliveryDeadline: '2026-12-20',
          },
          { Id: 'i3', RequiredQuantity: 5 },
        ],
      }),
    );
    if (!previous || !next) throw new Error('snapshot');
    expect(
      amendmentChanges(previous, next).map((c) => [c.label, c.item?.id ?? null, c.before, c.after]),
    ).toEqual([
      ['Buyer', null, 'Buyer A', 'Buyer B'],
      ['Required quantity', 'i1', 100, 120],
      ['Contract item added', 'i3', null, null],
      ['Contract item removed', 'i2', null, null],
    ]);
  });
});
