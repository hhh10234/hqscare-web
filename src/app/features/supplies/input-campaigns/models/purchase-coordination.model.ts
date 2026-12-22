import { FormControl, FormGroup } from '@angular/forms';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { CampaignItemBalanceResponse as CampaignItemBalanceDto } from '@api/models/campaign-item-balance-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { MemberOrchardDetailResponse as MemberOrchardDetailDto } from '@api/models/member-orchard-detail-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';

export interface CoordinationPage<T> {
  readonly items: readonly T[];
  readonly metadata: PaginationMetadata;
}
export interface CoordinationQuery {
  readonly pageNumber: number;
  readonly pageSize: PageSize;
  readonly campaignItemId: string;
  readonly targetOrchardId: string;
}
export type CoordinationRegion = 'Summary' | 'Demand' | 'Allocation';
export interface PurchaseSnapshot {
  readonly campaign: CampaignDetailDto;
  readonly items: readonly CampaignItemDto[];
  readonly summary: readonly CampaignItemBalanceDto[];
}
export interface AllocationSnapshot {
  readonly campaign: CampaignDetailDto;
  readonly demands: readonly InputDemandDto[];
}
export type ScopeSelection =
  | { readonly kind: 'campaignItem'; readonly value: CampaignItemDto }
  | { readonly kind: 'orchard'; readonly value: MemberOrchardDetailDto };
export type PurchaseRowForm = FormGroup<{
  campaignItemId: FormControl<string>;
  purchasedQuantity: FormControl<string>;
  unitPrice: FormControl<string>;
  supplierReference: FormControl<string>;
  expectedDeliveryDate: FormControl<Date | null>;
}>;
export interface PurchaseRawRow {
  readonly campaignItemId: string;
  readonly purchasedQuantity: string;
  readonly unitPrice: string;
  readonly supplierReference: string;
  readonly expectedDeliveryDate: Date | null;
}
export interface AllocationDraft {
  readonly original: InputDemandDto;
  readonly productName: string;
  readonly unitName: string;
}
export interface AllocationRawRow {
  readonly demandId: string;
  readonly allocatedQuantity: string;
}
