import { DecimalResult } from '../models/coordination-ui.model';

/**
 * Normalizes an unsigned decimal without changing its mathematical value.
 * @param text - Digits using a dot decimal separator.
 * @returns {string} Canonical decimal representation.
 */
function canonical(text: string): string {
  const [whole = '0', fraction = ''] = text.split('.');
  const integer = whole.replace(/^0+(?=\d)/, '');
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed ? `${integer}.${trimmed}` : integer;
}

/**
 * Validates locale text, decimal bounds and the actual JSON-number round trip.
 * @param raw - Original input text without grouping.
 * @param locale - Current input locale.
 * @param kind - Price, strictly positive demand quantity or nonnegative purchase/allocation quantity.
 * @returns {DecimalResult} Exact serializable value or a safe translation key.
 */
export function coordinationNumber(
  raw: string,
  locale: string,
  kind: 'price' | 'quantity' | 'nonnegativeQuantity',
): DecimalResult {
  const text = raw.trim();
  const pattern = locale.startsWith('vi') ? /^\d+(,\d+)?$/ : /^\d+(\.\d+)?$/;
  if (!pattern.test(text))
    return { ok: false, key: 'Enter a decimal without grouping separators.' };
  const normalized = canonical(text.replace(',', '.'));
  const [integer = '', fraction = ''] = normalized.split('.');
  const maxInteger = kind === 'price' ? '9999999999999999' : '99999999999999';
  const scale = kind === 'price' ? 2 : 4;
  if (
    fraction.length > scale ||
    integer.length > maxInteger.length ||
    (integer.length === maxInteger.length && integer > maxInteger) ||
    (kind === 'quantity' && normalized === '0')
  )
    return {
      ok: false,
      key:
        kind === 'price'
          ? 'Enter a nonnegative VND price with at most two decimal places.'
          : kind === 'quantity'
            ? 'Enter a positive quantity with at most four decimal places.'
            : 'Enter a nonnegative quantity with at most four decimal places.',
    };
  const value = Number(normalized);
  const serialized = JSON.stringify(value);
  if (
    !Number.isFinite(value) ||
    !/^\d+(\.\d+)?$/.test(serialized) ||
    canonical(serialized) !== normalized
  )
    return {
      ok: false,
      key: 'This value cannot be sent without losing precision. Enter a smaller exact value.',
    };
  return { ok: true, value };
}

/**
 * Formats a number for decimal editing without grouping or silent fraction rounding.
 * @param value - Existing server number.
 * @param locale - Current edit locale.
 * @returns {string} Ungrouped editable text.
 */
export function coordinationNumberText(value: number, locale: string): string {
  return locale.startsWith('vi') ? String(value).replace('.', ',') : String(value);
}
