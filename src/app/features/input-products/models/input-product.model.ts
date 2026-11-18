import { MasterDataStatus } from '@api/models/master-data-status';

export interface InputProductFilter {
  readonly searchTerm: string;
  readonly category: string;
  readonly status: MasterDataStatus | null;
}

export interface InputProductFormValue {
  productName: string;
  category: string;
  purchasePackage: string;
  brand: string;
  manufacturer: string;
  activeIngredient: string;
}

export type InputProductField = keyof InputProductFormValue;

export type InputProductErrorKind =
  | 'validation'
  | 'duplicate'
  | 'conflict'
  | 'inUse'
  | 'statusChanged'
  | 'notFound'
  | 'forbidden'
  | 'network'
  | 'discarded'
  | 'unknown';

export interface ParsedInputProductError {
  readonly kind: InputProductErrorKind;
  readonly status: number;
  readonly errorCode?: string;
  readonly traceId?: string;
  /** English-text i18n keys per form field. */
  readonly fieldErrors: Readonly<Partial<Record<InputProductField, readonly string[]>>>;
  /** English-text i18n keys for the whole form banner. */
  readonly formErrors: readonly string[];
}

export type InputProductResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ParsedInputProductError };
