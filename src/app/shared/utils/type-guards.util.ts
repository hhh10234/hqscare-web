/**
 * Checks whether an unknown value is a non-null object record.
 * Accepts plain objects, prototype instances, and arrays, preserving existing auth, HTTP, and Filter runtime contracts.
 *
 * @param value - The unknown value to inspect.
 * @returns True if value is typeof 'object' and not null.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
