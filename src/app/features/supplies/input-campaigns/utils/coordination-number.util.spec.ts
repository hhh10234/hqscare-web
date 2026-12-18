import { coordinationNumber, coordinationNumberText } from './coordination-number.util';
describe('coordination decimal wire precision', () => {
  it.each([
    ['0', 'en', 'price', 0],
    ['0,01', 'vi', 'price', 0.01],
    ['0001,2500', 'vi', 'quantity', 1.25],
    ['0.0001', 'en', 'quantity', 0.0001],
    ['0.1', 'en', 'price', 0.1],
    ['9007199254740992', 'en', 'price', 9007199254740992],
    ['99999999999999', 'en', 'quantity', 99999999999999],
  ] satisfies [string, string, 'price' | 'quantity', number][])(
    'accepts %s in %s for %s',
    (text, locale, kind, value) => {
      expect(coordinationNumber(text, locale, kind)).toEqual({ ok: true, value });
    },
  );
  it.each(['', ' ', '-1', '+1', '1e2', 'Infinity', 'NaN', '.1', '1.', '1,000.5', '1 000', '0x10'])(
    'rejects malformed input %s',
    (text) => {
      expect(coordinationNumber(text, 'en', 'price').ok).toBe(false);
    },
  );
  it.each([
    ['0', 'quantity'],
    ['0.00001', 'quantity'],
    ['1.001', 'price'],
    ['10000000000000000', 'price'],
    ['100000000000000', 'quantity'],
    ['9007199254740993', 'price'],
    ['99999999999999.9999', 'quantity'],
  ] satisfies [string, 'price' | 'quantity'][])(
    'rejects scale, range or serialization loss for %s',
    (text, kind) => {
      expect(coordinationNumber(text, 'en', kind).ok).toBe(false);
    },
  );
  it('rejects foreign decimal separators and never interprets grouping', () => {
    expect(coordinationNumber('1.234', 'vi', 'quantity').ok).toBe(false);
    expect(coordinationNumber('1,234', 'en', 'quantity').ok).toBe(false);
  });
  it('formats existing values without grouping or rounding', () => {
    expect(coordinationNumberText(1234.0001, 'vi')).toBe('1234,0001');
    expect(coordinationNumberText(0, 'en')).toBe('0');
  });
});

describe('nonnegative purchase and allocation decimals', () => {
  it('allows explicit zero without relaxing existing positive demand quantities', () => {
    expect(coordinationNumber('0', 'vi', 'nonnegativeQuantity')).toEqual({ ok: true, value: 0 });
    expect(coordinationNumber('0', 'vi', 'quantity').ok).toBe(false);
    expect(coordinationNumber('1,2345', 'vi', 'nonnegativeQuantity')).toEqual({
      ok: true,
      value: 1.2345,
    });
    expect(coordinationNumber('1.2345', 'en', 'nonnegativeQuantity')).toEqual({
      ok: true,
      value: 1.2345,
    });
    for (const text of ['', '-1', '1.00001', '100000000000000', '9007199254740993'])
      expect(coordinationNumber(text, 'en', 'nonnegativeQuantity').ok).toBe(false);
  });
});
