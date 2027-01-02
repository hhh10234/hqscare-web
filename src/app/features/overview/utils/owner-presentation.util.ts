import { OrchardIndicatorItemResponse } from '@api/models/orchard-indicator-item-response';

const LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  task: { RoutineCare: 'Routine care task', Corrective: 'Corrective care task' },
  CareTask: {
    Scheduled: 'Scheduled',
    InProgress: 'In Progress',
    Completed: 'Completed',
    Verified: 'Verified',
    Cancelled: 'Cancelled',
    PendingScheduling: 'Awaiting scheduling',
  },
  Finding: {
    OpenMonitoring: 'Finding under monitoring',
    UnderTreatment: 'Finding under treatment',
    Resolved: 'Resolved',
  },
  InventoryItem: { ConsumableMaterial: 'Consumable material', ReusableTool: 'Reusable tool' },
  CropSeason: { Active: 'Active', Closed: 'Closed' },
  scope: { Zone: 'Zone', Row: 'Row', Plant: 'Plant', SpecificPlants: 'Selected plants' },
  priority: { High: 'High', Medium: 'Medium', Low: 'Low' },
  attribution: {
    Attributed: 'Season costs attributed',
    UnknownConsumableCost: 'Consumable costs not determined',
    InconsistentAttribution: 'Inconsistent Attribution',
  },
};

/**
 * Maps system values only within their known domain without translating user content.
 * @param value - Wire enum value.
 * @param context - Domain in which the value is interpreted.
 * @returns English translation key or an explicit missing/unknown placeholder.
 */
export function ownerSystemLabel(value: string | null | undefined, context: string): string {
  if (!value) return '—';
  const labels = Object.hasOwn(LABELS, context) ? LABELS[context] : undefined;
  return labels && Object.hasOwn(labels, value) ? labels[value] : 'System value not recognized';
}

/**
 * Translates known task types while preserving names supplied by users.
 * @param value - Task name or task type returned by the API.
 * @returns Known task label key or null to preserve the original name outside translation.
 */
export function ownerTaskName(value: string): string | null {
  return Object.hasOwn(LABELS['task'], value) ? LABELS['task'][value] : null;
}

/**
 * Selects the correct enum domain for an indicator status.
 * @param indicator - Selected indicator.
 * @returns Safe-record status domain.
 */
export function ownerIndicatorContext(indicator: string): string {
  if (indicator === 'UnresolvedFindings') return 'Finding';
  if (indicator === 'InventoryShortages') return 'InventoryItem';
  if (indicator === 'ActiveSeasons') return 'CropSeason';
  return 'CareTask';
}

/**
 * Reads only the exact inventory summary format emitted by the backend, without arithmetic.
 * @param item - Indicator record containing backend summary strings.
 * @returns Original numeric strings, or null when the format is not recognized.
 */
export function ownerShortageQuantities(item: OrchardIndicatorItemResponse): {
  onHand: string;
  reserved: string;
  available: string;
} | null {
  const quantities = /^OnHand: ([+-]?\d+(?:[.,]\d+)*), Reserved: ([+-]?\d+(?:[.,]\d+)*)$/.exec(
    item.subtitle ?? '',
  );
  const available = /^Available: ([+-]?\d+(?:[.,]\d+)*)$/.exec(item.additionalInfo ?? '');
  return quantities && available
    ? { onHand: quantities[1], reserved: quantities[2], available: available[1] }
    : null;
}
