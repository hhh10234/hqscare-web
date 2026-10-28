/**
 * Type guard validating whether a value is a non-null, non-array object record.
 * Accepts empty dictionaries like `{}`.
 *
 * @param dict - The unknown value to validate.
 * @returns {dict is Record<string, unknown>} True if dict is a plain dictionary object.
 */
export function isDictionaryObject(dict: unknown): dict is Record<string, unknown> {
  return typeof dict === 'object' && dict !== null && !Array.isArray(dict);
}

/**
 * Type guard validating whether a loaded translation dictionary is a valid object containing at least one key.
 *
 * @param dict - The unknown dictionary value to validate.
 * @returns {dict is Record<string, unknown>} True if dict is a non-empty dictionary object.
 */
export function isNonEmptyDictionary(dict: unknown): dict is Record<string, unknown> {
  return isDictionaryObject(dict) && Object.keys(dict).length > 0;
}
