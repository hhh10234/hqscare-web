import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { InputCampaignStatus } from '@api/models/input-campaign-status';
import { InputProductResponse as InputProductDto } from '@api/models/input-product-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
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
export type CampaignUnit = UnitDto | Pick<UnitDto, 'id' | 'name' | 'status'>;

export interface CampaignDraftRow {
  readonly key: string;
  readonly product: InputProductDto | null;
  readonly unit: CampaignUnit | null;
  readonly price: string;
  readonly offered: string;
}
export type ReferenceSelection =
  | { readonly kind: 'product'; readonly value: InputProductDto }
  | { readonly kind: 'unit'; readonly value: CampaignUnit };
export interface CoordinationFailure {
  readonly modalPresented?: boolean;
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
