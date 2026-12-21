/**
 * Collapse whitespace without changing the spelling of a category.
 * @param name - Raw category name.
 * @returns {string} Compact category text for display or submission.
 */
export function normalizeCategory(name: string): string {
  return name.trim().replace(/\s+/gu, ' ');
}

/**
 * Ignore case and whitespace differences while preserving Vietnamese accents.
 * @param name - Raw category name.
 * @returns {string} Canonical comparison key.
 */
function categoryKey(name: string): string {
  return normalizeCategory(name).normalize('NFC').toLowerCase();
}

/**
 * Compare canonical Unicode spellings without losing Vietnamese accents.
 * @param name - New category draft.
 * @param categories - Known names, including historical selections.
 * @returns {boolean} Whether the draft matches an existing name.
 */
export function categoryExists(name: string, categories: readonly string[]): boolean {
  const key = categoryKey(name);
  return !!key && categories.some((item) => categoryKey(item) === key);
}

/**
 * Keep exact values selectable across asynchronous option refreshes.
 * @param categories - Names returned by the catalog.
 * @param retained - The last nonblank value for each key takes precedence.
 * @returns {string[]} Unique nonblank options in catalog order.
 */
export function categoryNames(categories: readonly string[], ...retained: string[]): string[] {
  const names = new Map<string, string>();
  for (const name of categories) {
    const key = categoryKey(name);
    if (key && !names.has(key)) {
      names.set(key, name);
    }
  }
  for (const name of retained) {
    const key = categoryKey(name);
    if (key) {
      names.set(key, name);
    }
  }
  return [...names.values()];
}
