import type { SeasonBadgeRegistry } from '@core/monitoring/models/season-compare.model';

/**
 * Creates or updates an immutable SeasonBadgeRegistry by registering unique cropSeasonIds.
 * Preserves existing established badges and maps newly encountered IDs to the next available sequential
 * alias badge (S1, S2, ...), never recycling aliases within the same context.
 *
 * @param {readonly (string | { id?: string; cropSeasonId?: string })[]} items - List of IDs or objects.
 * @param {SeasonBadgeRegistry} [existingRegistry] - Previous registry to preserve existing mappings.
 * @returns {SeasonBadgeRegistry} Immutable mapping from full cropSeasonId to badge.
 */
export function createSeasonBadgeRegistry(
  items: readonly (string | { id?: string; cropSeasonId?: string })[],
  existingRegistry?: SeasonBadgeRegistry,
): SeasonBadgeRegistry {
  const map = new Map<string, string>(existingRegistry ?? []);
  let nextIndex = map.size + 1;

  for (const item of items) {
    const rawId = typeof item === 'string' ? item : (item.cropSeasonId ?? item.id ?? '');
    const id = rawId.trim();
    if (id && !map.has(id)) {
      map.set(id, `S${nextIndex}`);
      nextIndex++;
    }
  }

  return map;
}

/**
 * Resolves an unambiguous non-color secondary encoding badge stable to entity identity.
 * Looks up the entity's full cropSeasonId in the authoritative SeasonBadgeRegistry (e.g. 'S1', 'S2', ...).
 * When no registry mapping exists, gracefully falls back to sequential numeric formatting or prefix.
 *
 * @param {string | number} indexOrId - Unique cropSeasonId or numeric index fallback.
 * @param {SeasonBadgeRegistry | null} [registry] - Optional badge registry mapping.
 * @returns {string} Short badge string, e.g. 'S1', 'S2', ...
 */
export function getSeasonBadge(
  indexOrId: string | number,
  registry?: SeasonBadgeRegistry | null,
): string {
  if (typeof indexOrId === 'number') {
    return `S${indexOrId + 1}`;
  }
  const id = indexOrId.trim();
  if (!id) {
    return 'S';
  }
  if (registry) {
    const badge = registry.get(id);
    if (badge) {
      return badge;
    }
  }
  return `S${id.slice(0, 6).toUpperCase()}`;
}
