import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { InputCampaignStatus } from '@api/models/input-campaign-status';
import { InputProductDto } from '@api/models/input-product-dto';
import { UnitDto } from '@api/models/unit-dto';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';

export type DecimalResult =
  { readonly ok: true; readonly value: number } | { readonly ok: false; readonly key: string };
export interface CampaignQuery {
  readonly pageNumber: number;
  readonly pageSize: PageSize;
  readonly searchTerm: string;
  readonly status: InputCampaignStatus | '';
  readonly mode: InputCampaignMode | '';
}
export interface CampaignDraftRow {
  readonly key: string;
  readonly product: InputProductDto | null;
  readonly unit: UnitDto | null;
  readonly price: string;
  readonly offered: string;
}
export type ReferenceSelection =
  | { readonly kind: 'product'; readonly value: InputProductDto }
  | { readonly kind: 'unit'; readonly value: UnitDto };
export interface CoordinationFailure {
  readonly key: string;
  readonly traceId?: string;
  readonly code?: string;
  readonly status?: number;
  readonly fields: Readonly<Record<string, string>>;
  readonly rows: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly conflict: boolean;
  readonly uncertain: boolean;
}
export type CommandState =
  'idle' | 'saving' | 'saved-awaiting-refresh' | 'synchronized' | 'outcome-unknown' | 'conflict';
