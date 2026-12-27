import { signal } from '@angular/core';

/** Grade names suggested per variety, loaded once per variety (AMENDMENT-v0.7 F1 a). */
export interface GradeSuggestions {
  /**
   * Suggestions of a variety; none until loaded or for an item without variety.
   * @param varietyId - Variety UUID or null.
   * @returns {readonly string[]} Grade names.
   */
  namesFor(varietyId: string | null): readonly string[];
  /**
   * Loads the suggestions of a variety unless already loaded; failures leave the list empty.
   * @param varietyId - Variety UUID, or null for an item without variety.
   * @returns {Promise<void>} Completion of the request.
   */
  load(varietyId: string | null): Promise<void>;
}

/**
 * Creates a per-variety cache of grade name suggestions for contract item forms.
 * @param fetch - Reads the suggestions of one variety.
 * @returns {GradeSuggestions} Suggestions signal and loader.
 */
export function gradeSuggestions(
  fetch: (varietyId: string) => Promise<string[]>,
): GradeSuggestions {
  const byVariety = signal<ReadonlyMap<string, readonly string[]>>(new Map());
  const requested = new Set<string>();
  return {
    namesFor: (varietyId) => (varietyId ? (byVariety().get(varietyId) ?? []) : []),
    async load(varietyId: string | null): Promise<void> {
      if (!varietyId || requested.has(varietyId)) return;
      requested.add(varietyId);
      try {
        const names = await fetch(varietyId);
        byVariety.update((current) => new Map(current).set(varietyId, names));
      } catch {
        // Suggestions are optional: the grade stays free text.
        requested.delete(varietyId);
      }
    },
  };
}
