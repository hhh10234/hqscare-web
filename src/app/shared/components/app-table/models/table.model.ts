export type TableAlign = 'start' | 'center' | 'end';

export type TableColumnType = 'text' | 'number' | 'date' | 'boolean';

export interface BaseTableColumn {
  readonly id?: string;
  readonly name: string;
  readonly align?: TableAlign;
  readonly width?: string;
  readonly class?: string;
  readonly headerClass?: string;
  readonly bodyClass?: string;
}

export interface AppTableTextColumn<T> extends BaseTableColumn {
  readonly kind: 'data';
  readonly field: Extract<keyof T, string>;
  readonly type?: 'text';
}

export interface AppTableNumberColumn<T> extends BaseTableColumn {
  readonly kind: 'data';
  readonly field: Extract<keyof T, string>;
  readonly type: 'number';
  readonly numberFormat?: string;
}

export interface AppTableDateColumn<T> extends BaseTableColumn {
  readonly kind: 'data';
  readonly field: Extract<keyof T, string>;
  readonly type: 'date';
  readonly dateFormat?: string;
}

export interface AppTableBooleanColumn<T> extends BaseTableColumn {
  readonly kind: 'data';
  readonly field: Extract<keyof T, string>;
  readonly type: 'boolean';
  readonly trueLabel: string;
  readonly falseLabel: string;
}

export type AppTableDataColumn<T> =
  | AppTableTextColumn<T>
  | AppTableNumberColumn<T>
  | AppTableDateColumn<T>
  | AppTableBooleanColumn<T>;

export interface AppTableCustomColumn extends BaseTableColumn {
  readonly kind: 'custom';
  readonly key: string;
  readonly type?: 'custom';
}

export type AppTableColumn<T> = AppTableDataColumn<T> | AppTableCustomColumn;

export type StringOrNumberPropertyKeys<T> = {
  [K in Extract<keyof T, string>]: T[K] extends string | number ? K : never;
}[Extract<keyof T, string>];

export type RowKeyFn<T> = (row: T) => string | number;

export interface AppTableCellContext<T> {
  readonly $implicit: T;
  readonly row: T;
  readonly value: unknown;
  readonly col: AppTableColumn<T>;
  readonly index: number;
}
