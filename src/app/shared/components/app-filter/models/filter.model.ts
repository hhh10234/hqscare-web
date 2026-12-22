/**
 * Generic option item for select and multi-select filters.
 */
export interface FilterOption<T extends string | number = string | number> {
  readonly labelKey: string;
  readonly value: T;
  readonly disabled?: boolean;
}

/** A Select option whose label is display data, such as a name from the API. */
export interface FilterLiteralOption<T extends string | number = string | number> {
  readonly label: string;
  readonly labelKey: '';
  readonly value: T;
  readonly disabled?: boolean;
}

/**
 * Base properties shared across all filter field configurations.
 */
export interface BaseFilterField<TValue> {
  readonly key: string;
  readonly inputId?: string;
  readonly labelKey: string;
  readonly placeholderKey?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly defaultValue?: TValue;
}

export interface FilterTextField extends BaseFilterField<string | null> {
  readonly type: 'text';
  readonly minLength?: number;
  readonly maxLength?: number;
}

export interface FilterNumberField extends BaseFilterField<number | null> {
  readonly type: 'number';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly integerOnly?: boolean;
  readonly useGrouping?: boolean;
  readonly nativeInput?: boolean;
}

export interface FilterSelectField<
  T extends string | number = string | number,
> extends BaseFilterField<T | null> {
  readonly type: 'select';
  readonly options: readonly (FilterOption<T> | FilterLiteralOption<T>)[];
  readonly showClear?: boolean;
  readonly searchable?: boolean;
  readonly wrapOptionLabels?: boolean;
  readonly loading?: boolean;
  readonly allLabelKey?: string;
}

export interface FilterMultiSelectField<
  T extends string | number = string | number,
> extends BaseFilterField<readonly T[]> {
  readonly type: 'multi-select';
  readonly options: readonly FilterOption<T>[];
  readonly showClear?: boolean;
  readonly maxSelectedLabels?: number;
}

export interface FilterDateField extends BaseFilterField<string | null> {
  readonly type: 'date';
  readonly invalidDateMessageKey?: string;
  readonly externalErrorId?: string;
  readonly minDate?: string;
  readonly maxDate?: string;
  readonly showClear?: boolean;
}

export interface FilterDateRangeField extends BaseFilterField<
  readonly [string | null, string | null] | null
> {
  readonly type: 'date-range';
  readonly minDate?: string;
  readonly maxDate?: string;
  readonly showClear?: boolean;
  readonly allowPartial?: boolean;
}

export interface FilterBooleanField extends BaseFilterField<boolean | null> {
  readonly type: 'boolean';
  readonly trueLabelKey?: string;
  readonly falseLabelKey?: string;
  readonly allLabelKey?: string;
  readonly showClear?: boolean;
}

/**
 * Discriminated union of all supported filter field configurations.
 */
export type FilterField =
  | FilterTextField
  | FilterNumberField
  | FilterSelectField
  | FilterMultiSelectField
  | FilterDateField
  | FilterDateRangeField
  | FilterBooleanField;

/**
 * Discriminated string union of all 7 supported filter field types.
 */
export type FilterFieldType = FilterField['type'];

/**
 * Primitive and composite values allowed in filter values map.
 */
export type FilterFieldValue =
  | string
  | number
  | readonly (string | number)[]
  | readonly [string | null, string | null]
  | boolean
  | null;

/**
 * Output values dictionary emitted by app-filter.
 */
export type FilterValues = Record<string, FilterFieldValue>;

/**
 * Sorting direction: ASC (Ascending) or DESC (Descending).
 */
export type SortDirection = 'ASC' | 'DESC';

/**
 * Filter sorting configuration.
 */
export interface FilterSort {
  readonly sortBy: string;
  readonly sortType: SortDirection;
}

/**
 * Column the user may sort by when it differs from the filter fields.
 */
export interface FilterSortField {
  readonly key: string;
  readonly labelKey: string;
}

/**
 * Payload emitted on valuesChange output.
 */
export interface FilterChangePayload {
  readonly values: FilterValues;
  readonly valid: boolean;
  readonly dirty: boolean;
  readonly sort: FilterSort | null;
}

/**
 * Payload emitted on filterApply output.
 */
export interface FilterApplyPayload {
  readonly values: FilterValues;
  readonly sort: FilterSort | null;
}

/**
 * Payload emitted on filterReset output.
 */
export interface FilterResetPayload {
  readonly values: FilterValues;
  readonly sort: FilterSort | null;
}

/**
 * Primitive and composite values allowed inside internal FormControls.
 */
export type FilterControlValue =
  | string
  | number
  | boolean
  | readonly (string | number)[]
  | readonly [Date | null, Date | null]
  | Date
  | null;
