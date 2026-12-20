import { compareCalendarDates, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { isRecord } from '@shared/utils/type-guards.util';
import { FilterField, FilterFieldValue, FilterSort, FilterValues } from '../models/filter.model';

/**
 * Validates the static configuration of filter fields.
 * Throws a descriptive Error if duplicate keys, invalid bounds, or malformed options are found.
 *
 * @param fields - The list of filter fields to validate.
 */
export function validateFilterFields(fields: readonly FilterField[]): void {
  const seenKeys = new Set<string>();

  for (const field of fields) {
    if (seenKeys.has(field.key)) {
      throw new Error(`Duplicate filter field key detected: "${field.key}"`);
    }
    seenKeys.add(field.key);

    if (field.type === 'text') {
      if (
        field.minLength !== undefined &&
        field.maxLength !== undefined &&
        field.minLength > field.maxLength
      ) {
        throw new Error(
          `Invalid text bounds for "${field.key}": minLength (${field.minLength}) > maxLength (${field.maxLength})`,
        );
      }
    } else if (field.type === 'number') {
      if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
        throw new Error(
          `Invalid number bounds for "${field.key}": min (${field.min}) > max (${field.max})`,
        );
      }
    } else if (field.type === 'select' || field.type === 'multi-select') {
      const seenOptionValues = new Set<string | number>();
      for (const opt of field.options) {
        if (opt.value === '') {
          throw new Error(
            `Invalid option value in field "${field.key}": empty string '' is not permitted as an option ID.`,
          );
        }
        if (seenOptionValues.has(opt.value)) {
          throw new Error(`Duplicate option value "${opt.value}" in field "${field.key}".`);
        }
        seenOptionValues.add(opt.value);
      }
    } else if (field.type === 'date' || field.type === 'date-range') {
      if (field.minDate !== undefined && !isValidCalendarDateString(field.minDate)) {
        throw new Error(
          `Invalid minDate calendar format for field "${field.key}": "${field.minDate}". Expected YYYY-MM-DD.`,
        );
      }
      if (field.maxDate !== undefined && !isValidCalendarDateString(field.maxDate)) {
        throw new Error(
          `Invalid maxDate calendar format for field "${field.key}": "${field.maxDate}". Expected YYYY-MM-DD.`,
        );
      }
      if (
        field.minDate !== undefined &&
        field.maxDate !== undefined &&
        compareCalendarDates(field.minDate, field.maxDate) > 0
      ) {
        throw new Error(
          `Invalid date bounds for field "${field.key}": minDate (${field.minDate}) > maxDate (${field.maxDate}).`,
        );
      }
    }
  }
}

/**
 * Returns the canonical empty representation for a filter field.
 *
 * @param field - The filter field configuration.
 * @returns An empty array for multi-select, or null for all other field types.
 */
export function getEmptyFilterValue(field: FilterField): FilterFieldValue {
  if (field.type === 'multi-select') {
    return [];
  }
  return null;
}

/**
 * Normalizes an untrusted or raw values dictionary against the specified filter field configurations.
 * Enforces key-presence semantics over nullish fallbacks, drops invalid types, and filters options.
 *
 * @param fields - The list of filter fields defining the expected structure.
 * @param rawValues - The dictionary of values to normalize.
 * @returns A normalized FilterValues record containing entries for all defined fields.
 */
export function normalizeFilterValues(
  fields: readonly FilterField[],
  rawValues: Record<string, unknown> | null | undefined,
): FilterValues {
  const normalized: FilterValues = {};

  for (const field of fields) {
    const hasKey =
      rawValues !== null &&
      rawValues !== undefined &&
      Object.prototype.hasOwnProperty.call(rawValues, field.key);

    let rawVal: unknown;
    if (hasKey && rawValues !== null && rawValues !== undefined) {
      rawVal = rawValues[field.key];
      // If key is present but value is undefined, treat as empty (not defaultValue)
      if (rawVal === undefined) {
        normalized[field.key] = getEmptyFilterValue(field);
        continue;
      }
    } else {
      // Key missing: fall back to defaultValue if defined, else empty
      if (field.defaultValue !== undefined) {
        rawVal = field.defaultValue;
      } else {
        normalized[field.key] = getEmptyFilterValue(field);
        continue;
      }
    }

    normalized[field.key] = normalizeSingleFieldValue(field, rawVal);
  }

  return normalized;
}

/**
 * Helper to normalize a single field's value according to its discriminated type.
 *
 * @param field - The field definition.
 * @param val - The raw value to normalize.
 * @returns The normalized value matching the field's expected type.
 */
function normalizeSingleFieldValue(field: FilterField, val: unknown): FilterFieldValue {
  switch (field.type) {
    case 'text': {
      if (typeof val === 'string') {
        return val.trim().length === 0 ? null : val;
      }
      return null;
    }
    case 'number': {
      if (typeof val === 'number' && Number.isFinite(val)) {
        return val;
      }
      return null;
    }
    case 'select': {
      if (val === null) {
        return null;
      }
      if (typeof val === 'string' || typeof val === 'number') {
        const match = field.options.some((opt) => opt.value === val);
        return match ? val : null;
      }
      return null;
    }
    case 'multi-select': {
      if (Array.isArray(val)) {
        const validItems = val.filter(
          (item): item is string | number =>
            (typeof item === 'string' || typeof item === 'number') &&
            field.options.some((opt) => opt.value === item),
        );
        return validItems;
      }
      return [];
    }
    case 'date': {
      if (typeof val === 'string' && val.trim() && field.invalidDateMessageKey) {
        return val;
      }
      if (isValidCalendarDateString(val)) {
        return val;
      }
      return null;
    }
    case 'date-range': {
      if (Array.isArray(val) && val.length === 2) {
        const start = isValidCalendarDateString(val[0]) ? val[0] : null;
        const end = isValidCalendarDateString(val[1]) ? val[1] : null;
        if (start === null && end === null) {
          return null;
        }
        return [start, end];
      }
      return null;
    }
    case 'boolean': {
      if (typeof val === 'boolean') {
        return val;
      }
      return null;
    }
  }
}

/**
 * Deeply clones a FilterValues dictionary, duplicating both the record and nested array/tuple values.
 *
 * @param values - The FilterValues map to clone.
 * @returns A completely detached copy of the filter values.
 */
export function cloneFilterValues(values: FilterValues): FilterValues {
  const cloned: FilterValues = {};
  for (const key of Object.keys(values)) {
    const val = values[key];
    if (Array.isArray(val)) {
      cloned[key] = [...val];
    } else {
      cloned[key] = val;
    }
  }
  return cloned;
}

/**
 * Clones a FilterSort object or returns null if input is null or undefined.
 *
 * @param sort - The FilterSort object to clone.
 * @returns A new FilterSort object with identical properties, or null.
 */
export function cloneFilterSort(sort: FilterSort | null | undefined): FilterSort | null {
  if (sort === null || sort === undefined) {
    return null;
  }
  return {
    sortBy: sort.sortBy,
    sortType: sort.sortType,
  };
}

/**
 * Type guard checking whether a value is an array of strings or numbers.
 *
 * @param val - The value to test.
 * @returns True if val is a readonly array of string or number items.
 */
export function isStringOrNumberArray(val: unknown): val is readonly (string | number)[] {
  return (
    Array.isArray(val) && val.every((item) => typeof item === 'string' || typeof item === 'number')
  );
}

/**
 * Normalizes an untrusted or raw sort object against the sortable fields.
 * Ensures sortBy exists in the sortable fields and sortType is either 'ASC' or 'DESC'.
 *
 * @param sortableFields - Fields whose keys are valid sort targets.
 * @param rawSort - The raw sort object to normalize.
 * @returns A valid FilterSort object or null if invalid or missing.
 */
export function normalizeFilterSort(
  sortableFields: readonly { readonly key: string }[],
  rawSort: unknown,
): FilterSort | null {
  if (!isRecord(rawSort)) {
    return null;
  }
  const sortBy = rawSort['sortBy'];
  const sortType = rawSort['sortType'];

  if (typeof sortBy !== 'string' || (sortType !== 'ASC' && sortType !== 'DESC')) {
    return null;
  }

  const fieldExists = sortableFields.some((f) => f.key === sortBy);
  if (!fieldExists) {
    return null;
  }

  return {
    sortBy,
    sortType,
  };
}

/**
 * Typed accessor for reading a string filter value with runtime type validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The string value or fallback.
 */
export function getStringFilterValue(
  values: FilterValues,
  key: string,
  fallback: string | null = null,
): string | null {
  const val = values[key];
  return typeof val === 'string' ? val : fallback;
}

/**
 * Typed accessor for reading a number filter value with runtime type validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The number value or fallback.
 */
export function getNumberFilterValue(
  values: FilterValues,
  key: string,
  fallback: number | null = null,
): number | null {
  const val = values[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

/**
 * Typed accessor for reading a select filter value with runtime type validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The select value or fallback.
 */
export function getSelectFilterValue(
  values: FilterValues,
  key: string,
  fallback: string | number | null = null,
): string | number | null {
  const val = values[key];
  if (typeof val === 'string' || typeof val === 'number') {
    return val;
  }
  return fallback;
}

/**
 * Typed accessor for reading a select filter value matching a specific type-guard predicate.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param predicate - Custom type-guard predicate validating the value.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The strongly-typed value or fallback.
 */
export function getCustomSelectFilterValue<T extends string | number>(
  values: FilterValues,
  key: string,
  predicate: (val: unknown) => val is T,
  fallback: T | null = null,
): T | null {
  const val = values[key];
  if (predicate(val)) {
    return val;
  }
  return fallback;
}

/**
 * Typed accessor for reading a multi-select filter value with runtime type validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The array of selected items or fallback.
 */
export function getMultiSelectFilterValue(
  values: FilterValues,
  key: string,
  fallback: readonly (string | number)[] = [],
): readonly (string | number)[] {
  const val = values[key];
  if (Array.isArray(val)) {
    const isAllStringOrNumber = val.every(
      (item) => typeof item === 'string' || typeof item === 'number',
    );
    if (isAllStringOrNumber) {
      return val;
    }
  }
  return fallback;
}

/**
 * Typed accessor for reading a date filter value with runtime calendar validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The YYYY-MM-DD string or fallback.
 */
export function getDateFilterValue(
  values: FilterValues,
  key: string,
  fallback: string | null = null,
): string | null {
  const val = values[key];
  return isValidCalendarDateString(val) ? val : fallback;
}

/**
 * Typed accessor for reading a date-range filter value with runtime calendar validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The tuple of start/end dates or fallback.
 */
export function getDateRangeFilterValue(
  values: FilterValues,
  key: string,
  fallback: readonly [string | null, string | null] | null = null,
): readonly [string | null, string | null] | null {
  const val = values[key];
  if (Array.isArray(val) && val.length === 2) {
    const start = isValidCalendarDateString(val[0]) ? val[0] : null;
    const end = isValidCalendarDateString(val[1]) ? val[1] : null;
    if (start === null && end === null) {
      return null;
    }
    return [start, end];
  }
  return fallback;
}

/**
 * Typed accessor for reading a boolean filter value with runtime type validation.
 *
 * @param values - The filter values dictionary.
 * @param key - The field key to look up.
 * @param fallback - Fallback value if missing or invalid.
 * @returns The boolean value or fallback.
 */
export function getBooleanFilterValue(
  values: FilterValues,
  key: string,
  fallback: boolean | null = null,
): boolean | null {
  const val = values[key];
  return typeof val === 'boolean' ? val : fallback;
}
