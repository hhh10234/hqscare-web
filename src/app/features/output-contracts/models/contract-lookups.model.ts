/**
 * One selectable catalog or orchard entry shown by its display label.
 */
export interface LookupOption {
  /** Record UUID. */
  readonly id: string;
  /** Human-readable label (name, optionally with code). */
  readonly label: string;
  /** Whether the record may be chosen for new data. */
  readonly active: boolean;
  /** Owning fruit type for varieties. */
  readonly parentId?: string;
  /** Compact label shown next to quantities and prices (unit code). */
  readonly shortLabel?: string;
}

/**
 * Catalog and orchard lookups used to label contract, request and lot rows.
 */
export interface ContractLookups {
  readonly units: readonly LookupOption[];
  readonly fruitTypes: readonly LookupOption[];
  readonly varieties: readonly LookupOption[];
  readonly orchards: readonly LookupOption[];
}

/** Lookups used before the catalogs have loaded. */
export const EMPTY_LOOKUPS: ContractLookups = {
  units: [],
  fruitTypes: [],
  varieties: [],
  orchards: [],
};
