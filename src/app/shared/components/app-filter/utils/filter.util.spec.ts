import { describe, expect, it } from 'vitest';
import { FilterField, FilterSort, FilterValues } from '../models/filter.model';
import {
  cloneFilterSort,
  cloneFilterValues,
  getBooleanFilterValue,
  getCustomSelectFilterValue,
  getDateFilterValue,
  getDateRangeFilterValue,
  getEmptyFilterValue,
  getMultiSelectFilterValue,
  getNumberFilterValue,
  getSelectFilterValue,
  getStringFilterValue,
  isStringOrNumberArray,
  normalizeFilterSort,
  normalizeFilterValues,
  validateFilterFields,
} from './filter.util';

describe('filter.util', () => {
  describe('TypeScript compile-time checks', () => {
    it('strictly checks valid field configurations against discriminated union', () => {
      const textField: FilterField = {
        type: 'text',
        key: 'name',
        labelKey: 'Name',
        defaultValue: 'test',
      };
      const numberField: FilterField = {
        type: 'number',
        key: 'age',
        labelKey: 'Age',
        defaultValue: 25,
      };
      const booleanField: FilterField = {
        type: 'boolean',
        key: 'active',
        labelKey: 'Active',
        defaultValue: false,
      };

      expect(textField.type).toBe('text');
      expect(numberField.type).toBe('number');
      expect(booleanField.type).toBe('boolean');
    });

    it('proves compile-time negative rejection of malformed field types via type-level constraints', () => {
      type Expect<T extends true> = T;
      type Not<T extends boolean> = T extends true ? false : true;
      type IsAssignable<T, U> = T extends U ? true : false;

      // Negative compile-time type proofs
      type InvalidNumberDefault = IsAssignable<
        { type: 'number'; key: 'age'; labelKey: 'Age'; defaultValue: 'not-a-number' },
        FilterField
      >;
      const check1: Expect<Not<InvalidNumberDefault>> = true;

      type InvalidBooleanDefault = IsAssignable<
        { type: 'boolean'; key: 'active'; labelKey: 'Active'; defaultValue: 'yes' },
        FilterField
      >;
      const check2: Expect<Not<InvalidBooleanDefault>> = true;

      type InvalidOptionValue = IsAssignable<
        {
          type: 'select';
          key: 'status';
          labelKey: 'Status';
          options: [{ labelKey: 'Bad'; value: true }];
        },
        FilterField
      >;
      const check3: Expect<Not<InvalidOptionValue>> = true;

      type InvalidSortType = IsAssignable<{ sortBy: 'code'; sortType: 'INVALID' }, FilterSort>;
      const check4: Expect<Not<InvalidSortType>> = true;

      // Positive compile-time type proofs
      type ValidNumberDefault = IsAssignable<
        { type: 'number'; key: 'age'; labelKey: 'Age'; defaultValue: 10 },
        FilterField
      >;
      const pos1: Expect<ValidNumberDefault> = true;

      type ValidBooleanDefault = IsAssignable<
        { type: 'boolean'; key: 'active'; labelKey: 'Active'; defaultValue: true },
        FilterField
      >;
      const pos2: Expect<ValidBooleanDefault> = true;

      type ValidOptionValue = IsAssignable<
        {
          type: 'select';
          key: 'status';
          labelKey: 'Status';
          options: [{ labelKey: 'Good'; value: 'good' }];
        },
        FilterField
      >;
      const pos3: Expect<ValidOptionValue> = true;

      type ValidSort = IsAssignable<{ sortBy: 'code'; sortType: 'ASC' }, FilterSort>;
      const pos4: Expect<ValidSort> = true;

      // Runtime assertions verifying the type evaluation results
      const neg1: InvalidNumberDefault = false;
      const neg2: InvalidBooleanDefault = false;
      const neg3: InvalidOptionValue = false;
      const neg4: InvalidSortType = false;

      expect(check1).toBe(true);
      expect(check2).toBe(true);
      expect(check3).toBe(true);
      expect(check4).toBe(true);
      expect(neg1).toBe(false);
      expect(neg2).toBe(false);
      expect(neg3).toBe(false);
      expect(neg4).toBe(false);
      expect(pos1).toBe(true);
      expect(pos2).toBe(true);
      expect(pos3).toBe(true);
      expect(pos4).toBe(true);
    });
  });

  describe('validateFilterFields', () => {
    it('passes for a valid configuration of all 7 field types', () => {
      const fields: readonly FilterField[] = [
        { type: 'text', key: 'q', labelKey: 'Search', minLength: 2, maxLength: 50 },
        { type: 'number', key: 'minPrice', labelKey: 'Min Price', min: 0, max: 1000 },
        {
          type: 'select',
          key: 'status',
          labelKey: 'Status',
          options: [
            { labelKey: 'Active', value: 'active' },
            { labelKey: 'Inactive', value: 'inactive' },
          ],
        },
        {
          type: 'multi-select',
          key: 'tags',
          labelKey: 'Tags',
          options: [
            { labelKey: 'Tag 1', value: 1 },
            { labelKey: 'Tag 2', value: 2 },
          ],
        },
        {
          type: 'date',
          key: 'createdDate',
          labelKey: 'Created Date',
          minDate: '2026-01-01',
          maxDate: '2026-12-31',
        },
        {
          type: 'date-range',
          key: 'dateRange',
          labelKey: 'Range',
          minDate: '2026-01-01',
          maxDate: '2026-12-31',
        },
        { type: 'boolean', key: 'isPublished', labelKey: 'Published' },
      ];

      expect(() => validateFilterFields(fields)).not.toThrow();
    });

    it('throws Error if duplicate keys are detected', () => {
      const fields: readonly FilterField[] = [
        { type: 'text', key: 'status', labelKey: 'Status 1' },
        { type: 'select', key: 'status', labelKey: 'Status 2', options: [] },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(
        /Duplicate filter field key detected: "status"/,
      );
    });

    it('throws Error if text bounds are invalid (minLength > maxLength)', () => {
      const fields: readonly FilterField[] = [
        { type: 'text', key: 'q', labelKey: 'Search', minLength: 10, maxLength: 5 },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(/Invalid text bounds for "q"/);
    });

    it('throws Error if number bounds are invalid (min > max)', () => {
      const fields: readonly FilterField[] = [
        { type: 'number', key: 'price', labelKey: 'Price', min: 100, max: 50 },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(/Invalid number bounds for "price"/);
    });

    it('throws Error if select option value is empty string', () => {
      const fields: readonly FilterField[] = [
        {
          type: 'select',
          key: 'category',
          labelKey: 'Category',
          options: [{ labelKey: 'None', value: '' }],
        },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(/empty string '' is not permitted/);
    });

    it('throws Error if select options contain duplicate values', () => {
      const fields: readonly FilterField[] = [
        {
          type: 'select',
          key: 'category',
          labelKey: 'Category',
          options: [
            { labelKey: 'First', value: 'dupe' },
            { labelKey: 'Second', value: 'dupe' },
          ],
        },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(/Duplicate option value "dupe"/);
    });

    it('throws Error if date minDate/maxDate are invalid calendar strings', () => {
      const fields: readonly FilterField[] = [
        { type: 'date', key: 'due', labelKey: 'Due', minDate: '2026-02-31' },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(/Invalid minDate calendar format/);
    });

    it('throws Error if date bounds are reversed (minDate > maxDate)', () => {
      const fields: readonly FilterField[] = [
        { type: 'date', key: 'due', labelKey: 'Due', minDate: '2026-10-30', maxDate: '2026-10-01' },
      ];
      expect(() => validateFilterFields(fields)).toThrowError(
        /Invalid date bounds for field "due"/,
      );
    });
  });

  describe('getEmptyFilterValue', () => {
    it('returns empty array for multi-select and null for all other 6 types', () => {
      expect(
        getEmptyFilterValue({ type: 'multi-select', key: 'k', labelKey: 'l', options: [] }),
      ).toEqual([]);
      expect(getEmptyFilterValue({ type: 'text', key: 'k', labelKey: 'l' })).toBeNull();
      expect(getEmptyFilterValue({ type: 'number', key: 'k', labelKey: 'l' })).toBeNull();
      expect(
        getEmptyFilterValue({ type: 'select', key: 'k', labelKey: 'l', options: [] }),
      ).toBeNull();
      expect(getEmptyFilterValue({ type: 'date', key: 'k', labelKey: 'l' })).toBeNull();
      expect(getEmptyFilterValue({ type: 'date-range', key: 'k', labelKey: 'l' })).toBeNull();
      expect(getEmptyFilterValue({ type: 'boolean', key: 'k', labelKey: 'l' })).toBeNull();
    });
  });

  describe('normalizeFilterValues', () => {
    const fields: readonly FilterField[] = [
      { type: 'text', key: 'search', labelKey: 'Search', defaultValue: 'defaultSearch' },
      { type: 'number', key: 'count', labelKey: 'Count', defaultValue: 10 },
      {
        type: 'select',
        key: 'status',
        labelKey: 'Status',
        defaultValue: 'active',
        options: [
          { labelKey: 'Active', value: 'active' },
          { labelKey: 'Archived', value: 'archived' },
          { labelKey: 'Zero ID', value: 0 },
        ],
      },
      {
        type: 'multi-select',
        key: 'tags',
        labelKey: 'Tags',
        options: [
          { labelKey: 'Tag A', value: 'a' },
          { labelKey: 'Tag B', value: 'b' },
          { labelKey: 'Tag 10', value: 10 },
        ],
      },
      { type: 'date', key: 'startDate', labelKey: 'Start Date' },
      { type: 'date-range', key: 'period', labelKey: 'Period' },
      { type: 'boolean', key: 'verified', labelKey: 'Verified', defaultValue: true },
    ];

    it('enforces key presence: preserves explicit null over defaultValue (Navigator R2 requirement)', () => {
      const raw = {
        status: null, // User intentionally wants "All"
        verified: false, // User intentionally chose false
        count: 0, // User intentionally chose 0
      };

      const normalized = normalizeFilterValues(fields, raw);

      expect(normalized['status']).toBeNull();
      expect(normalized['verified']).toBe(false);
      expect(normalized['count']).toBe(0);
      // Missing keys fall back to defaultValue
      expect(normalized['search']).toBe('defaultSearch');
    });

    it('falls back to defaultValue when key is missing', () => {
      const normalized = normalizeFilterValues(fields, {});
      expect(normalized['search']).toBe('defaultSearch');
      expect(normalized['count']).toBe(10);
      expect(normalized['status']).toBe('active');
      expect(normalized['verified']).toBe(true);
      expect(normalized['tags']).toEqual([]);
      expect(normalized['startDate']).toBeNull();
      expect(normalized['period']).toBeNull();
    });

    it('converts present undefined key to empty representation rather than defaultValue', () => {
      const raw = { search: undefined };
      const normalized = normalizeFilterValues(fields, raw);
      expect(normalized['search']).toBeNull();
    });

    it('normalizes text fields: whitespace-only becomes null, non-empty text is preserved without trimming search content', () => {
      const raw = {
        search: '  mango plot  ',
      };
      const normalized = normalizeFilterValues(fields, raw);
      expect(normalized['search']).toBe('  mango plot  ');

      const rawWhitespace = { search: '    ' };
      expect(normalizeFilterValues(fields, rawWhitespace)['search']).toBeNull();
    });

    it('normalizes number fields: rejects NaN, Infinity, -Infinity and non-numbers', () => {
      expect(normalizeFilterValues(fields, { count: NaN })['count']).toBeNull();
      expect(normalizeFilterValues(fields, { count: Infinity })['count']).toBeNull();
      expect(normalizeFilterValues(fields, { count: -Infinity })['count']).toBeNull();
      expect(normalizeFilterValues(fields, { count: '100' })['count']).toBeNull();
      expect(normalizeFilterValues(fields, { count: 42 })['count']).toBe(42);
    });

    it('normalizes select fields: validates against options list and supports number ID 0', () => {
      expect(normalizeFilterValues(fields, { status: 'archived' })['status']).toBe('archived');
      expect(normalizeFilterValues(fields, { status: 0 })['status']).toBe(0);
      expect(normalizeFilterValues(fields, { status: 'nonExistent' })['status']).toBeNull();
      expect(normalizeFilterValues(fields, { status: true })['status']).toBeNull();
    });

    it('normalizes multi-select fields: filters out items missing from options', () => {
      const raw = {
        tags: ['a', 'missing', 10, true, {}],
      };
      const normalized = normalizeFilterValues(fields, raw);
      expect(normalized['tags']).toEqual(['a', 10]);
    });

    it('normalizes date fields: validates calendar date and rejects non-existent dates', () => {
      expect(normalizeFilterValues(fields, { startDate: '2026-10-24' })['startDate']).toBe(
        '2026-10-24',
      );
      expect(normalizeFilterValues(fields, { startDate: '2026-02-31' })['startDate']).toBeNull();
      expect(normalizeFilterValues(fields, { startDate: 'invalid' })['startDate']).toBeNull();
    });

    it('normalizes date-range fields: converts [null, null] to null and normalizes valid dates', () => {
      expect(normalizeFilterValues(fields, { period: [null, null] })['period']).toBeNull();
      expect(
        normalizeFilterValues(fields, { period: ['2026-10-01', '2026-10-31'] })['period'],
      ).toEqual(['2026-10-01', '2026-10-31']);
      expect(normalizeFilterValues(fields, { period: ['2026-10-01', null] })['period']).toEqual([
        '2026-10-01',
        null,
      ]);
      expect(normalizeFilterValues(fields, { period: 'not an array' })['period']).toBeNull();
    });

    it('normalizes boolean fields: strictly accepts only boolean primitives', () => {
      expect(normalizeFilterValues(fields, { verified: false })['verified']).toBe(false);
      expect(normalizeFilterValues(fields, { verified: true })['verified']).toBe(true);
      expect(normalizeFilterValues(fields, { verified: 'true' })['verified']).toBeNull();
    });
  });

  describe('cloneFilterValues', () => {
    it('defensively clones both the record and nested array/tuple values', () => {
      const original: FilterValues = {
        name: 'Plot 1',
        tags: ['a', 'b'],
        range: ['2026-01-01', '2026-01-10'],
      };

      const cloned = cloneFilterValues(original);

      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
      expect(cloned['tags']).not.toBe(original['tags']);
      expect(cloned['range']).not.toBe(original['range']);

      // Mutating cloned does not mutate original
      const clonedTags = cloned['tags'];
      if (Array.isArray(clonedTags)) {
        Array.prototype.push.call(clonedTags, 'c');
      }
      expect(original['tags']).toEqual(['a', 'b']);
    });
  });

  describe('typed accessors', () => {
    const values: FilterValues = {
      title: 'Garden Plot',
      yield: 150,
      status: 'active',
      statusNumber: 42,
      regions: ['north', 'south'],
      inspectionDate: '2026-10-24',
      harvestPeriod: ['2026-11-01', '2026-11-15'],
      isCertified: true,
    };

    it('getStringFilterValue reads string values or fallback', () => {
      expect(getStringFilterValue(values, 'title')).toBe('Garden Plot');
      expect(getStringFilterValue(values, 'missing', 'fallback')).toBe('fallback');
      expect(getStringFilterValue(values, 'yield')).toBeNull();
    });

    it('getNumberFilterValue reads number values or fallback', () => {
      expect(getNumberFilterValue(values, 'yield')).toBe(150);
      expect(getNumberFilterValue(values, 'missing', 0)).toBe(0);
      expect(getNumberFilterValue(values, 'title')).toBeNull();
    });

    it('getSelectFilterValue reads string or number option values', () => {
      expect(getSelectFilterValue(values, 'status')).toBe('active');
      expect(getSelectFilterValue(values, 'statusNumber')).toBe(42);
      expect(getSelectFilterValue(values, 'missing', 'defaultStatus')).toBe('defaultStatus');
    });

    it('getCustomSelectFilterValue validates via type-guard predicate', () => {
      type StatusType = 'active' | 'archived';
      const isStatus = (val: unknown): val is StatusType => val === 'active' || val === 'archived';

      expect(getCustomSelectFilterValue(values, 'status', isStatus)).toBe('active');
      expect(getCustomSelectFilterValue(values, 'statusNumber', isStatus, 'archived')).toBe(
        'archived',
      );
    });

    it('getMultiSelectFilterValue reads string/number arrays or fallback', () => {
      expect(getMultiSelectFilterValue(values, 'regions')).toEqual(['north', 'south']);
      expect(getMultiSelectFilterValue(values, 'missing')).toEqual([]);
    });

    it('getDateFilterValue reads valid calendar dates or fallback', () => {
      expect(getDateFilterValue(values, 'inspectionDate')).toBe('2026-10-24');
      expect(getDateFilterValue(values, 'missing', '2026-01-01')).toBe('2026-01-01');
    });

    it('getDateRangeFilterValue reads date-range tuples or fallback', () => {
      expect(getDateRangeFilterValue(values, 'harvestPeriod')).toEqual([
        '2026-11-01',
        '2026-11-15',
      ]);
      expect(getDateRangeFilterValue(values, 'missing')).toBeNull();
    });

    it('getBooleanFilterValue reads boolean values or fallback', () => {
      expect(getBooleanFilterValue(values, 'isCertified')).toBe(true);
      expect(getBooleanFilterValue(values, 'missing', false)).toBe(false);
    });
  });

  describe('cloneFilterSort', () => {
    it('returns null for null or undefined input', () => {
      expect(cloneFilterSort(null)).toBeNull();
      expect(cloneFilterSort(undefined)).toBeNull();
    });

    it('returns an independent cloned FilterSort object', () => {
      const original: FilterSort = { sortBy: 'code', sortType: 'DESC' };
      const cloned = cloneFilterSort(original);

      expect(cloned).toEqual(original);
      expect(cloned).not.toBe(original);
    });
  });

  describe('normalizeFilterSort', () => {
    const fields: readonly FilterField[] = [
      { type: 'text', key: 'keyword', labelKey: 'Keyword' },
      { type: 'number', key: 'yield', labelKey: 'Yield' },
      { type: 'text', key: 'sortBy', labelKey: 'Sort Field Key' }, // field named 'sortBy' for collision check
    ];

    it('returns null for non-object, null, or malformed sort payloads', () => {
      expect(normalizeFilterSort(fields, null)).toBeNull();
      expect(normalizeFilterSort(fields, undefined)).toBeNull();
      expect(normalizeFilterSort(fields, 'not-an-object')).toBeNull();
      expect(normalizeFilterSort(fields, { sortBy: 'keyword' })).toBeNull();
      expect(normalizeFilterSort(fields, { sortType: 'ASC' })).toBeNull();
      expect(normalizeFilterSort(fields, { sortBy: 'keyword', sortType: 'INVALID' })).toBeNull();
    });

    it('returns null if sortBy does not match any active field key', () => {
      expect(normalizeFilterSort(fields, { sortBy: 'nonExistent', sortType: 'ASC' })).toBeNull();
    });

    it('normalizes valid sort object when sortBy exists in fields', () => {
      const valid = normalizeFilterSort(fields, { sortBy: 'yield', sortType: 'DESC' });
      expect(valid).toEqual({ sortBy: 'yield', sortType: 'DESC' });
    });

    it('allows a field whose key is "sortBy" without collision or confusion', () => {
      const valid = normalizeFilterSort(fields, { sortBy: 'sortBy', sortType: 'ASC' });
      expect(valid).toEqual({ sortBy: 'sortBy', sortType: 'ASC' });
    });

    it('accepts plain sortable key lists that are not filter fields', () => {
      expect(
        normalizeFilterSort([{ key: 'ItemName' }], { sortBy: 'ItemName', sortType: 'DESC' }),
      ).toEqual({
        sortBy: 'ItemName',
        sortType: 'DESC',
      });
      expect(
        normalizeFilterSort([{ key: 'ItemName' }], { sortBy: 'keyword', sortType: 'ASC' }),
      ).toBeNull();
    });
  });

  describe('isStringOrNumberArray', () => {
    it('returns true for arrays containing only strings and/or numbers', () => {
      expect(isStringOrNumberArray(['a', 'b', 'c'])).toBe(true);
      expect(isStringOrNumberArray([1, 2, 3])).toBe(true);
      expect(isStringOrNumberArray(['a', 1, 'b', 2])).toBe(true);
      expect(isStringOrNumberArray([])).toBe(true);
    });

    it('returns false for arrays containing other types', () => {
      expect(isStringOrNumberArray(['a', true, 'b'])).toBe(false);
      expect(isStringOrNumberArray([1, null, 3])).toBe(false);
      expect(isStringOrNumberArray([undefined])).toBe(false);
      expect(isStringOrNumberArray([{}])).toBe(false);
    });

    it('returns false for non-arrays', () => {
      expect(isStringOrNumberArray(null)).toBe(false);
      expect(isStringOrNumberArray(undefined)).toBe(false);
      expect(isStringOrNumberArray('string')).toBe(false);
      expect(isStringOrNumberArray(123)).toBe(false);
      expect(isStringOrNumberArray({})).toBe(false);
    });
  });
});
