/** Contract item as recorded in an amendment snapshot (BE `UpdateOutputContractCommandHandler`). */
export interface SnapshotItem {
  readonly id: string;
  readonly fruitTypeId: string | null;
  readonly varietyId: string | null;
  readonly unitId: string | null;
  readonly qualityCriteria: string | null;
  /** Only in amendments made before grades were removed from contracts. */
  readonly grade: string | null;
  readonly requiredQuantity: number | null;
  readonly agreedUnitPrice: number | null;
  readonly deliveryDeadline: string | null;
}

/** Contract header and items as recorded before or after an amendment. */
export interface ContractSnapshot {
  readonly buyerName: string | null;
  readonly signingDate: string | null;
  readonly expiryDate: string | null;
  readonly notes: string | null;
  readonly items: readonly SnapshotItem[];
}

/** Kind of value a change shows, so the view can format it. */
export type ChangeValueKind = 'text' | 'date' | 'quantity' | 'price' | 'none';

/** One line of an amendment summary. `label` is an English i18n key. */
export interface AmendmentChange {
  readonly label: string;
  /** Contract item the change belongs to; null for header fields. */
  readonly item: SnapshotItem | null;
  readonly kind: ChangeValueKind;
  readonly before: string | number | null;
  readonly after: string | number | null;
}

/**
 * Reads a property of a parsed JSON object accepting PascalCase (BE default) or camelCase.
 * @param source - Parsed object.
 * @param name - camelCase property name.
 * @returns {unknown} Property value.
 */
function read(source: Record<string, unknown>, name: string): unknown {
  const pascal = name.charAt(0).toUpperCase() + name.slice(1);
  return pascal in source ? source[pascal] : source[name];
}

/**
 * Narrows a value to a plain object.
 * @param value - Unknown value.
 * @returns {value is Record<string, unknown>} Whether the value is an object.
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const date = (value: unknown): string | null => text(value)?.slice(0, 10) ?? null;

/**
 * Parses an amendment snapshot; unknown or malformed JSON yields null instead of throwing.
 * @param json - `previousValues` or `newValues` of a contract amendment.
 * @returns {ContractSnapshot | null} Parsed snapshot.
 */
export function parseSnapshot(json: string): ContractSnapshot | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  const items = read(raw, 'items');
  return {
    buyerName: text(read(raw, 'buyerName')),
    signingDate: date(read(raw, 'signingDate')),
    expiryDate: date(read(raw, 'expiryDate')),
    notes: text(read(raw, 'notes')),
    items: (Array.isArray(items) ? items : []).filter(isObject).flatMap((item) => {
      const id = text(read(item, 'id'));
      return id
        ? [
            {
              id,
              fruitTypeId: text(read(item, 'fruitTypeId')),
              varietyId: text(read(item, 'varietyId')),
              unitId: text(read(item, 'unitId')),
              qualityCriteria: text(read(item, 'qualityCriteria')),
              grade: text(read(item, 'grade')),
              requiredQuantity: num(read(item, 'requiredQuantity')),
              agreedUnitPrice: num(read(item, 'agreedUnitPrice')),
              deliveryDeadline: date(read(item, 'deliveryDeadline')),
            },
          ]
        : [];
    }),
  };
}

const ITEM_FIELDS: readonly {
  readonly key: keyof SnapshotItem;
  readonly label: string;
  readonly kind: ChangeValueKind;
}[] = [
  { key: 'requiredQuantity', label: 'Required quantity', kind: 'quantity' },
  { key: 'agreedUnitPrice', label: 'Agreed unit price', kind: 'price' },
  { key: 'deliveryDeadline', label: 'Delivery deadline', kind: 'date' },
  { key: 'qualityCriteria', label: 'Quality criteria', kind: 'text' },
  { key: 'grade', label: 'Grade', kind: 'text' },
  { key: 'fruitTypeId', label: 'Fruit type', kind: 'none' },
  { key: 'varietyId', label: 'Variety', kind: 'none' },
  { key: 'unitId', label: 'Unit', kind: 'none' },
];

/**
 * Lists what an amendment changed, header first, then added, changed and removed items.
 * @param before - Snapshot before the amendment.
 * @param after - Snapshot after the amendment.
 * @returns {AmendmentChange[]} Change lines.
 */
export function amendmentChanges(
  before: ContractSnapshot,
  after: ContractSnapshot,
): AmendmentChange[] {
  const changes: AmendmentChange[] = [];
  const header: {
    key: 'buyerName' | 'signingDate' | 'expiryDate' | 'notes';
    label: string;
    kind: ChangeValueKind;
  }[] = [
    { key: 'buyerName', label: 'Buyer', kind: 'text' },
    { key: 'signingDate', label: 'Signing date', kind: 'date' },
    { key: 'expiryDate', label: 'Expiry date', kind: 'date' },
    { key: 'notes', label: 'Notes', kind: 'text' },
  ];
  for (const field of header)
    if (before[field.key] !== after[field.key])
      changes.push({
        label: field.label,
        item: null,
        kind: field.kind,
        before: before[field.key],
        after: after[field.key],
      });
  const old = new Map(before.items.map((i) => [i.id, i]));
  const kept = new Set(after.items.map((i) => i.id));
  for (const item of after.items) {
    const previous = old.get(item.id);
    if (!previous) {
      changes.push({ label: 'Contract item added', item, kind: 'none', before: null, after: null });
      continue;
    }
    for (const field of ITEM_FIELDS)
      if (previous[field.key] !== item[field.key])
        changes.push({
          label: field.label,
          item,
          kind: field.kind,
          before: previous[field.key],
          after: item[field.key],
        });
  }
  for (const item of before.items)
    if (!kept.has(item.id))
      changes.push({
        label: 'Contract item removed',
        item,
        kind: 'none',
        before: null,
        after: null,
      });
  return changes;
}
