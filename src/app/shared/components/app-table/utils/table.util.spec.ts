import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { describe, expect, it } from 'vitest';

registerLocaleData(localeVi, 'vi');
import {
  AppTableBooleanColumn,
  AppTableColumn,
  AppTableCustomColumn,
  AppTableDateColumn,
  AppTableNumberColumn,
  AppTableTextColumn,
  RowKeyFn,
  StringOrNumberPropertyKeys,
  TableAlign,
  TableColumnType,
} from '../models/table.model';
import {
  formatCellValue,
  getCellValue,
  getColumnKey,
  isValidIsoTimestampString,
  resolveBodyClasses,
  resolveCellAlignmentClass,
  resolveHeaderClasses,
  resolveRowKeyValue,
  validateColumnKeys,
} from './table.util';

interface TestUser {
  id: string;
  code: number;
  fullName: string;
  birthDate: string;
  active: boolean;
  score: number;
  metadata: { role: string };
}

/* --- Type-level compiler proofs --- */
type Expect<T extends true> = T;
type Not<T extends boolean> = T extends true ? false : true;
type IsAssignable<T, U> = [T] extends [U] ? true : false;

// 1. Data column field must belong to keyof T
type FieldMustBeKeyOfT = Expect<IsAssignable<'fullName', AppTableTextColumn<TestUser>['field']>>;
type InvalidFieldRejected = Expect<
  Not<IsAssignable<'nonExistent', AppTableTextColumn<TestUser>['field']>>
>;

// 2. TableAlign union restriction
type AlignAcceptsStart = Expect<IsAssignable<'start', TableAlign>>;
type AlignAcceptsCenter = Expect<IsAssignable<'center', TableAlign>>;
type AlignAcceptsEnd = Expect<IsAssignable<'end', TableAlign>>;
type AlignRejectsLeft = Expect<Not<IsAssignable<'left', TableAlign>>>;
type AlignRejectsRight = Expect<Not<IsAssignable<'right', TableAlign>>>;

// 3. TableColumnType restriction
type TypeAcceptsText = Expect<IsAssignable<'text', TableColumnType>>;
type TypeAcceptsNumber = Expect<IsAssignable<'number', TableColumnType>>;
type TypeAcceptsDate = Expect<IsAssignable<'date', TableColumnType>>;
type TypeAcceptsBoolean = Expect<IsAssignable<'boolean', TableColumnType>>;
type TypeRejectsUnknown = Expect<Not<IsAssignable<'select', TableColumnType>>>;

// 4. Boolean column requires trueLabel and falseLabel
type BooleanRequiresTrueLabel = Expect<
  IsAssignable<
    {
      kind: 'data';
      field: 'active';
      type: 'boolean';
      name: 'Active';
      trueLabel: 'Yes';
      falseLabel: 'No';
    },
    AppTableBooleanColumn<TestUser>
  >
>;
type BooleanMissingLabelsRejected = Expect<
  Not<
    IsAssignable<
      {
        kind: 'data';
        field: 'active';
        type: 'boolean';
        name: 'Active';
      },
      AppTableBooleanColumn<TestUser>
    >
  >
>;

// 5. StringOrNumberPropertyKeys restricts to string or number properties of T
type KeysIncludeId = Expect<IsAssignable<'id', StringOrNumberPropertyKeys<TestUser>>>;
type KeysIncludeCode = Expect<IsAssignable<'code', StringOrNumberPropertyKeys<TestUser>>>;
type KeysExcludeMetadata = Expect<
  Not<IsAssignable<'metadata', StringOrNumberPropertyKeys<TestUser>>>
>;
type KeysExcludeActive = Expect<Not<IsAssignable<'active', StringOrNumberPropertyKeys<TestUser>>>>;

export type {
  AlignAcceptsCenter,
  AlignAcceptsEnd,
  AlignAcceptsStart,
  AlignRejectsLeft,
  AlignRejectsRight,
  BooleanMissingLabelsRejected,
  BooleanRequiresTrueLabel,
  FieldMustBeKeyOfT,
  InvalidFieldRejected,
  KeysExcludeActive,
  KeysExcludeMetadata,
  KeysIncludeCode,
  KeysIncludeId,
  TypeAcceptsBoolean,
  TypeAcceptsDate,
  TypeAcceptsNumber,
  TypeAcceptsText,
  TypeRejectsUnknown,
};

describe('table.util', () => {
  const sampleUser: TestUser = {
    id: 'u-101',
    code: 42,
    fullName: 'Nguyen Van A',
    birthDate: '2026-10-26',
    active: false,
    score: 0,
    metadata: { role: 'admin' },
  };

  describe('getColumnKey', () => {
    it('returns col.id when present on data column', () => {
      const col: AppTableTextColumn<TestUser> = {
        kind: 'data',
        field: 'fullName',
        id: 'user-full-name',
        name: 'Name',
      };
      expect(getColumnKey(col)).toBe('user-full-name');
    });

    it('returns col.field when col.id is omitted on data column', () => {
      const col: AppTableTextColumn<TestUser> = {
        kind: 'data',
        field: 'fullName',
        name: 'Name',
      };
      expect(getColumnKey(col)).toBe('fullName');
    });

    it('returns col.key for custom column', () => {
      const col: AppTableCustomColumn = {
        kind: 'custom',
        key: 'action-col',
        name: 'Actions',
      };
      expect(getColumnKey(col)).toBe('action-col');
    });
  });

  describe('validateColumnKeys', () => {
    it('does not throw when all keys are unique', () => {
      const columns: AppTableColumn<TestUser>[] = [
        { kind: 'data', field: 'fullName', name: 'Name' },
        { kind: 'data', field: 'score', name: 'Score' },
        { kind: 'custom', key: 'actions', name: 'Actions' },
      ];
      expect(() => validateColumnKeys(columns)).not.toThrow();
    });

    it('throws error when two data columns share the same field without id', () => {
      const columns: AppTableColumn<TestUser>[] = [
        { kind: 'data', field: 'fullName', name: 'Name 1' },
        { kind: 'data', field: 'fullName', name: 'Name 2' },
      ];
      expect(() => validateColumnKeys(columns)).toThrow(
        '[AppTable] Duplicate column key detected: "fullName"',
      );
    });

    it('throws error when a custom column key collides with a data column field', () => {
      const columns: AppTableColumn<TestUser>[] = [
        { kind: 'data', field: 'fullName', name: 'Name' },
        { kind: 'custom', key: 'fullName', name: 'Actions' },
      ];
      expect(() => validateColumnKeys(columns)).toThrow(
        '[AppTable] Duplicate column key detected: "fullName"',
      );
    });
  });

  describe('resolveCellAlignmentClass', () => {
    it('maps end to text-end', () => {
      expect(resolveCellAlignmentClass('end')).toBe('text-end');
    });

    it('maps center to text-center', () => {
      expect(resolveCellAlignmentClass('center')).toBe('text-center');
    });

    it('maps start or undefined to text-start', () => {
      expect(resolveCellAlignmentClass('start')).toBe('text-start');
      expect(resolveCellAlignmentClass(undefined)).toBe('text-start');
    });
  });

  describe('resolveHeaderClasses & resolveBodyClasses', () => {
    it('combines base class, headerClass, and alignment without dropping base class', () => {
      const col: AppTableTextColumn<TestUser> = {
        kind: 'data',
        field: 'fullName',
        name: 'Name',
        class: 'base-col',
        headerClass: 'header-only',
        bodyClass: 'body-only',
        align: 'start',
      };
      expect(resolveHeaderClasses(col)).toBe('base-col header-only text-start');
      expect(resolveBodyClasses(col)).toBe('base-col body-only text-start');
    });

    it('applies tabular-nums automatically to numeric body cells', () => {
      const col: AppTableNumberColumn<TestUser> = {
        kind: 'data',
        field: 'score',
        name: 'Score',
        type: 'number',
        align: 'end',
      };
      expect(resolveHeaderClasses(col)).toBe('text-end');
      expect(resolveBodyClasses(col)).toBe('tabular-nums text-end');
    });
  });

  describe('isValidIsoTimestampString', () => {
    it('accepts valid ISO timestamp with UTC Z indicator', () => {
      expect(isValidIsoTimestampString('2026-10-26T14:30:00Z')).toBe(true);
    });

    it('accepts valid ISO timestamp with timezone offset', () => {
      expect(isValidIsoTimestampString('2026-10-26T14:30:00+07:00')).toBe(true);
    });

    it('rejects ISO timestamp without timezone', () => {
      expect(isValidIsoTimestampString('2026-10-26T08:30:00')).toBe(false);
    });

    it('rejects invalid calendar date within timestamp such as February 31', () => {
      expect(isValidIsoTimestampString('2026-02-31T00:00:00Z')).toBe(false);
    });

    it('rejects invalid time components', () => {
      expect(isValidIsoTimestampString('2026-10-26T25:00:00Z')).toBe(false);
      expect(isValidIsoTimestampString('2026-10-26T12:65:00Z')).toBe(false);
    });
  });

  describe('resolveRowKeyValue', () => {
    it('extracts string key from record property', () => {
      expect(resolveRowKeyValue(sampleUser, 'id')).toBe('u-101');
    });

    it('extracts number key from record property', () => {
      expect(resolveRowKeyValue(sampleUser, 'code')).toBe(42);
    });

    it('calls extractor function and returns valid key', () => {
      const fn: RowKeyFn<TestUser> = (u) => `custom-${u.id}`;
      expect(resolveRowKeyValue(sampleUser, fn)).toBe('custom-u-101');
    });

    it('throws error when property value is empty string', () => {
      const emptyUser: TestUser = { ...sampleUser, id: '   ' };
      expect(() => resolveRowKeyValue(emptyUser, 'id')).toThrow(
        '[AppTable] Invalid rowKey value "   "',
      );
    });

    it('throws error when property value is null or undefined', () => {
      const brokenUser = { ...sampleUser };
      Reflect.set(brokenUser, 'id', null);
      expect(() => resolveRowKeyValue(brokenUser, 'id')).toThrow(
        '[AppTable] Invalid rowKey value "null"',
      );
    });

    it('throws error when function returns NaN or Infinity', () => {
      const nanFn: RowKeyFn<TestUser> = () => NaN;
      expect(() => resolveRowKeyValue(sampleUser, nanFn)).toThrow(
        '[AppTable] Invalid rowKey value "NaN"',
      );
    });
  });

  describe('getCellValue', () => {
    it('returns property value for data column', () => {
      const col: AppTableTextColumn<TestUser> = {
        kind: 'data',
        field: 'fullName',
        name: 'Name',
      };
      expect(getCellValue(sampleUser, col)).toBe('Nguyen Van A');
    });

    it('returns undefined for custom column', () => {
      const col: AppTableCustomColumn = {
        kind: 'custom',
        key: 'actions',
        name: 'Actions',
      };
      expect(getCellValue(sampleUser, col)).toBeUndefined();
    });
  });

  describe('formatCellValue', () => {
    const placeholder = '—';
    const textCol: AppTableTextColumn<TestUser> = {
      kind: 'data',
      field: 'fullName',
      name: 'Name',
      type: 'text',
    };
    const numberCol: AppTableNumberColumn<TestUser> = {
      kind: 'data',
      field: 'score',
      name: 'Score',
      type: 'number',
    };
    const dateCol: AppTableDateColumn<TestUser> = {
      kind: 'data',
      field: 'birthDate',
      name: 'Birth Date',
      type: 'date',
    };
    const booleanCol: AppTableBooleanColumn<TestUser> = {
      kind: 'data',
      field: 'active',
      name: 'Status',
      type: 'boolean',
      trueLabel: 'Hoạt động',
      falseLabel: 'Không hoạt động',
    };
    const customCol: AppTableCustomColumn = {
      kind: 'custom',
      key: 'actions',
      name: 'Actions',
    };

    it('returns placeholder when value is null or undefined', () => {
      expect(formatCellValue(null, textCol, 'vi', placeholder)).toBe(placeholder);
      expect(formatCellValue(undefined, textCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('preserves empty string without replacing with placeholder', () => {
      expect(formatCellValue('', textCol, 'vi', placeholder)).toBe('');
    });

    it('preserves numeric zero 0 without replacing with placeholder', () => {
      expect(formatCellValue(0, numberCol, 'vi', placeholder)).toBe('0');
      expect(formatCellValue(0, textCol, 'vi', placeholder)).toBe('0');
    });

    it('preserves boolean false and renders localized falseLabel', () => {
      expect(formatCellValue(false, booleanCol, 'vi', placeholder)).toBe('Không hoạt động');
    });

    it('renders boolean true with localized trueLabel', () => {
      expect(formatCellValue(true, booleanCol, 'vi', placeholder)).toBe('Hoạt động');
    });

    it('returns placeholder for boolean column if value is not boolean', () => {
      expect(formatCellValue('true', booleanCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('formats number with active locale', () => {
      expect(formatCellValue(1234567.89, numberCol, 'en', placeholder)).toBe('1,234,567.89');
    });

    it('returns placeholder for nonfinite numbers', () => {
      expect(formatCellValue(NaN, numberCol, 'vi', placeholder)).toBe(placeholder);
      expect(formatCellValue(Infinity, numberCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('formats valid calendar date string preserving calendar day without UTC timezone shift', () => {
      expect(formatCellValue('2026-10-26', dateCol, 'vi', placeholder)).toBe('26/10/2026');
    });

    it('returns placeholder for invalid calendar date like February 31', () => {
      expect(formatCellValue('2026-02-31', dateCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('formats valid Date object with +0700 offset', () => {
      const testDate = new Date('2026-10-26T08:30:00+07:00');
      expect(formatCellValue(testDate, dateCol, 'vi', placeholder)).toBe('26/10/2026 08:30');
    });

    it('formats valid ISO timestamp with UTC Z indicator with +0700 offset', () => {
      expect(formatCellValue('2026-10-26T14:30:00Z', dateCol, 'vi', placeholder)).toBe(
        '26/10/2026 21:30',
      );
    });

    it('formats valid ISO timestamp with timezone offset with +0700 offset', () => {
      expect(formatCellValue('2026-10-26T14:30:00+07:00', dateCol, 'vi', placeholder)).toBe(
        '26/10/2026 14:30',
      );
    });

    it('returns placeholder for ISO timestamp without explicit timezone', () => {
      expect(formatCellValue('2026-10-26T08:30:00', dateCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('returns placeholder for ISO timestamp with invalid calendar date such as February 31', () => {
      expect(formatCellValue('2026-02-31T00:00:00Z', dateCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('returns placeholder for invalid Date object', () => {
      const invalidDate = new Date('invalid-date');
      expect(formatCellValue(invalidDate, dateCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('does not render object as [object Object] in text column', () => {
      expect(formatCellValue({ foo: 'bar' }, textCol, 'vi', placeholder)).toBe(placeholder);
    });

    it('returns placeholder for custom column', () => {
      expect(formatCellValue(undefined, customCol, 'vi', placeholder)).toBe(placeholder);
    });
  });
});
