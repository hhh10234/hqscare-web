import type { UnitNameOptionResponse } from '@api/models/unit-name-option-response';

export type UnitRole = 'pending' | 'stock' | 'purchase' | 'both';
export type UnitChoice = Pick<UnitNameOptionResponse, 'id' | 'name' | 'status'>;

// Draft for one product. Preserve partial decimal input until the user finishes typing.
export interface ProductUnitDraft {
  readonly unit: UnitChoice;
  readonly role: UnitRole;
  readonly factorText: string;
  readonly defaultPurchase: boolean;
}
export type UnitEdit =
  | { kind: 'add'; unit: UnitChoice }
  | { kind: 'remove'; id: string }
  | { kind: 'role'; id: string; role: UnitRole }
  | { kind: 'default'; id: string }
  | { kind: 'factor'; id: string; text: string };

/**
 * Identify the stock role which also establishes the conversion base.
 * @param role - Current usage.
 * @returns {boolean} Whether the unit holds stock.
 */
export function isStock(role: UnitRole): boolean {
  return role === 'stock' || role === 'both';
}

/**
 * Identify eligible purchase defaults.
 * @param role - Current usage.
 * @returns {boolean} Whether the unit supports purchases.
 */
export function isPurchase(role: UnitRole): boolean {
  return role === 'purchase' || role === 'both';
}

/**
 * Accept decimal input without rounding excessive precision.
 * @param text - Raw decimal with a comma or period separator.
 * @returns {number|null} Positive factor or null for incomplete or invalid input.
 */
export function parseUnitFactor(text: string): number | null {
  if (!/^\d+(?:[.,]\d{1,4})?$/.test(text)) return null;
  const [whole = '', fraction = ''] = text.replace(',', '.').split('.');
  const integer = whole.replace(/^0+/, '') || '0';
  if (integer.length > 14) return null;
  const decimals = fraction.replace(/0+$/, '');
  const canonical = decimals ? integer + '.' + decimals : integer;
  const value = Number(canonical);
  // Decimal(18,4) extends beyond the precision of a JavaScript number.
  return value > 0 && JSON.stringify(value) === canonical ? value : null;
}

/**
 * Match links by unit ID, allowing distinct units with the same name.
 * @param rows - Current links for one product.
 * @param unit - Candidate from the active page.
 * @returns {boolean} Whether adding the option would duplicate a link.
 */
export function hasProductUnit(rows: readonly ProductUnitDraft[], unit: UnitChoice): boolean {
  return rows.some((row) => row.unit.id === unit.id);
}

/**
 * Keep existing inactive stock and purchase defaults until explicitly removed.
 * @param rows - Current product links.
 * @returns {{stock: boolean, defaultPurchase: boolean}} Roles reserved by inactive units.
 */
export function inactiveUnitLocks(rows: readonly ProductUnitDraft[]) {
  return {
    stock: rows.some((row) => row.unit.status !== 'Active' && isStock(row.role)),
    defaultPurchase: rows.some((row) => row.unit.status !== 'Active' && row.defaultPurchase),
  };
}

/**
 * Apply a single editor action without retaining ratios against an obsolete base.
 * @param rows - Draft scoped to one product.
 * @param edit - User action.
 * @returns {readonly ProductUnitDraft[]} Updated links with a single base and at most one default.
 */
export function editProductUnits(
  rows: readonly ProductUnitDraft[],
  edit: UnitEdit,
): readonly ProductUnitDraft[] {
  if (edit.kind === 'add') {
    const { unit } = edit;
    if (!unit.id.trim() || unit.status !== 'Active' || hasProductUnit(rows, unit)) return rows;
    const { id, name, status } = unit;
    return [
      ...rows,
      { unit: { id, name, status }, role: 'pending', factorText: '', defaultPurchase: false },
    ];
  }
  const target = rows.find((row) => row.unit.id === edit.id);
  if (!target || (target.unit.status !== 'Active' && edit.kind !== 'remove')) return rows;
  if (edit.kind === 'default') {
    if (!isPurchase(target.role) || inactiveUnitLocks(rows).defaultPurchase) return rows;
    return rows.map((row) =>
      row === target || row.defaultPurchase
        ? { ...row, defaultPurchase: row === target && !target.defaultPurchase }
        : row,
    );
  }
  if (edit.kind === 'factor') {
    if (target.role !== 'purchase' || !rows.some((row) => isStock(row.role))) return rows;
    return rows.map((row) => (row === target ? { ...row, factorText: edit.text } : row));
  }
  const nextRole = edit.kind === 'remove' ? 'pending' : edit.role;
  if (
    edit.kind === 'role' &&
    (nextRole === target.role || (isStock(nextRole) && inactiveUnitLocks(rows).stock))
  )
    return rows;
  const baseChanged = isStock(target.role) !== isStock(nextRole);
  return rows
    .filter((row) => edit.kind !== 'remove' || row !== target)
    .map((row) => {
      if (row.unit.status !== 'Active' || (row !== target && !baseChanged)) return row;
      let role = row.role;
      if (row === target) role = nextRole;
      else if (isStock(nextRole) && isStock(role)) role = role === 'both' ? 'purchase' : 'pending';
      return {
        ...row,
        role,
        defaultPurchase: isPurchase(role) && row.defaultPurchase,
        factorText: isStock(role) ? '1' : role === 'purchase' && !baseChanged ? row.factorText : '',
      };
    });
}

/**
 * Validate an entire draft including links supplied by a parent.
 * @param rows - Unit selections for one product.
 * @returns {boolean} Whether the draft can be accepted, including pending links.
 */
export function validProductUnits(rows: readonly ProductUnitDraft[]): boolean {
  const bases = rows.filter((row) => isStock(row.role)).length;
  if (bases > 1 || rows.filter((row) => row.defaultPurchase).length > 1) return false;
  const ids = new Set(rows.map((row) => row.unit.id));
  if (ids.size !== rows.length) return false;
  return rows.every((row) => {
    if (!row.unit.id.trim() || (row.defaultPurchase && !isPurchase(row.role))) return false;
    if (row.role === 'pending') return row.factorText === '';
    const factor = parseUnitFactor(row.factorText);
    return bases === 1 && (isStock(row.role) ? factor === 1 : factor !== null);
  });
}
