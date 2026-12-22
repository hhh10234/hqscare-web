import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import { inputCampaignsGetDemandSummaryPaged } from '@api/fn/input-campaigns/input-campaigns-get-demand-summary-paged';
import { inputCampaignsExportDemandSummary } from '@api/fn/input-campaigns/input-campaigns-export-demand-summary';
import { StrictHttpResponse } from '@api/strict-http-response';
import { inputCampaignsConfirmPurchase } from '@api/fn/input-campaigns/input-campaigns-confirm-purchase';
import { inputDemandsGetPaged } from '@api/fn/input-demands/input-demands-get-paged';
import { inputDemandsGetAllocationsPaged } from '@api/fn/input-demands/input-demands-get-allocations-paged';
import { inputDemandsSetAllocations } from '@api/fn/input-demands/input-demands-set-allocations';
import {
  memberOrchardsGetPaged,
  MemberOrchardsGetPaged$Params,
} from '@api/fn/member-orchards/member-orchards-get-paged';
import { ConfirmPurchaseInput } from '@api/models/confirm-purchase-input';
import { SetAllocationsInput } from '@api/models/set-allocations-input';
import { CampaignItemBalanceResponse as CampaignItemBalanceDto } from '@api/models/campaign-item-balance-response';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { PaginatedListOfCampaignItemBalanceResponse as PaginatedListOfCampaignItemBalanceDto } from '@api/models/paginated-list-of-campaign-item-balance-response';
import { PaginatedListOfInputDemandResponse as PaginatedListOfInputDemandDto } from '@api/models/paginated-list-of-input-demand-response';
import { PaginatedListOfMemberOrchardDetailResponse as PaginatedListOfMemberOrchardDetailDto } from '@api/models/paginated-list-of-member-orchard-detail-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  AllocationSnapshot,
  CoordinationPage,
  CoordinationQuery,
  PurchaseSnapshot,
} from '../models/purchase-coordination.model';
import {
  COORDINATION_COMMAND_LIMIT,
  COORDINATION_READ_SIZE,
} from '../constants/purchase-coordination.constants';
import { validCoordinationPage, sameCoordinationSnapshot } from '../utils/coordination-page.util';
import { canConfirmPurchase, canSetAllocations } from '../utils/coordination-state.util';
import { InputCampaignsService } from './input-campaigns.service';

@Injectable({ providedIn: 'root' })
export class CooperativeCoordinationService {
  private readonly api = inject(Api);
  private readonly campaigns = inject(InputCampaignsService);

  /**
   * Exports the complete campaign without forwarding the visible table's pagination or filters.
   * @param campaignId - Campaign scope.
   * @param owns - Current presentation ownership.
   * @returns {Promise<StrictHttpResponse<Blob>>} Original CSV bytes and filename headers.
   */
  exportSummary(campaignId: string, owns: () => boolean): Promise<StrictHttpResponse<Blob>> {
    this.assertOwned(owns);
    return this.api.invoke$Response(
      inputCampaignsExportDemandSummary,
      { campaignId },
      this.context(owns),
    );
  }

  /**
   * Delegates feature failures and delayed notification ownership.
   * @param owns - Current presentation ownership.
   * @returns {HttpContext} Per-request context.
   */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
  /**
   * Stops sequential work immediately after losing the mounted session or record.
   * @param owns - Current presentation ownership.
   */
  private assertOwned(owns: () => boolean): void {
    if (!owns()) throw new SessionDiscardedError();
  }
  /**
   * Reads one server summary page using its supported filter subset.
   * @param campaignId - Campaign scope.
   * @param query - Region pagination and item filter.
   * @param owns - Current presentation ownership.
   * @param ownsToast - Whether global notifications may present read errors.
   * @returns {Promise<PaginatedListOfCampaignItemBalanceDto>} Authoritative server page.
   */
  summary(
    campaignId: string,
    query: CoordinationQuery,
    owns: () => boolean,
    ownsToast = owns,
  ): Promise<PaginatedListOfCampaignItemBalanceDto> {
    this.assertOwned(owns);
    return this.api.invoke(
      inputCampaignsGetDemandSummaryPaged,
      {
        campaignId,
        pageNumber: query.pageNumber,
        pageSize: query.pageSize,
        ...(query.campaignItemId ? { campaignItemId: query.campaignItemId } : {}),
      },
      this.context(ownsToast),
    );
  }
  /**
   * Reads active demands or allocations without inventing a demand-by-id endpoint.
   * @param campaignId - Campaign scope.
   * @param query - Supported pagination/item/orchard filters.
   * @param allocations - Whether to use the allocation projection endpoint.
   * @param owns - Current presentation ownership.
   * @param ownsToast - Whether global notifications may present read errors.
   * @returns {Promise<PaginatedListOfInputDemandDto>} Authoritative server demand page.
   */
  demands(
    campaignId: string,
    query: CoordinationQuery,
    allocations: boolean,
    owns: () => boolean,
    ownsToast = owns,
  ): Promise<PaginatedListOfInputDemandDto> {
    this.assertOwned(owns);
    return this.api.invoke(
      allocations ? inputDemandsGetAllocationsPaged : inputDemandsGetPaged,
      {
        campaignId,
        pageNumber: query.pageNumber,
        pageSize: query.pageSize,
        ...(query.campaignItemId ? { campaignItemId: query.campaignItemId } : {}),
        ...(query.targetOrchardId ? { targetOrchardId: query.targetOrchardId } : {}),
      },
      this.context(ownsToast),
    );
  }
  /**
   * Reads cooperative orchard references, including historical inactive orchards.
   * @param params - Generated lookup pagination/search parameters.
   * @param owns - Current presentation ownership.
   * @returns {Promise<PaginatedListOfMemberOrchardDetailDto>} Reference page.
   */
  orchards(
    params: MemberOrchardsGetPaged$Params,
    owns: () => boolean,
  ): Promise<PaginatedListOfMemberOrchardDetailDto> {
    this.assertOwned(owns);
    const { PageNumber, PageSize, SearchTerm } = params;
    return this.api.invoke(
      memberOrchardsGetPaged,
      { PageNumber, PageSize, ...(SearchTerm?.trim() ? { SearchTerm: SearchTerm.trim() } : {}) },
      this.context(owns),
    );
  }
  /**
   * Sends exactly one reviewed purchase command; success has an empty body.
   * @param campaignId - Campaign scope.
   * @param body - Immutable reviewed generated command.
   * @param owns - Current presentation ownership.
   * @returns {Promise<void>} Resolves after the command response only.
   */
  confirmPurchase(
    campaignId: string,
    body: ConfirmPurchaseInput,
    owns: () => boolean,
  ): Promise<void> {
    this.assertOwned(owns);
    return this.api.invoke(inputCampaignsConfirmPurchase, { campaignId, body }, this.context(owns));
  }
  /**
   * Sends one selected-row patch using the campaign version reviewed by the user.
   * @param campaignId - Campaign scope.
   * @param body - Reviewed generated allocation patch.
   * @param owns - Current presentation ownership.
   * @returns {Promise<void>} Resolves after the empty command response only.
   */
  setAllocations(
    campaignId: string,
    body: SetAllocationsInput,
    owns: () => boolean,
  ): Promise<void> {
    this.assertOwned(owns);
    return this.api.invoke(inputDemandsSetAllocations, { campaignId, body }, this.context(owns));
  }
  /**
   * Traverses a complete typed collection while enforcing metadata, unique IDs and ownership.
   * @param read - Page reader scoped by its caller.
   * @param owns - Current presentation ownership.
   * @param limit - Maximum collection size for this command.
   * @returns {Promise<readonly T[]>} Complete collection, never a partial result.
   */
  private async collect<T extends { id: string }>(
    read: (page: number) => Promise<CoordinationPage<T>>,
    owns: () => boolean,
    limit: number,
  ): Promise<readonly T[]> {
    const items: T[] = [],
      seen = new Set<string>();
    let total: number | undefined;
    for (let pageNumber = 1; ; pageNumber++) {
      this.assertOwned(owns);
      const page = await read(pageNumber);
      this.assertOwned(owns);
      if (
        !validCoordinationPage(page, pageNumber, COORDINATION_READ_SIZE, seen, total) ||
        page.metadata.totalCount > limit
      )
        throw new Error('Incomplete or inconsistent coordination collection');
      total = page.metadata.totalCount;
      for (const item of page.items) {
        seen.add(item.id);
        items.push(item);
      }
      if (!page.metadata.hasNextPage) return items;
    }
  }
  /**
   * Obtains every item and summary between matching campaign authority envelopes.
   * @param campaignId - Campaign scope.
   * @param owns - Current presentation ownership.
   * @param reviewable - Whether purchase eligibility is required rather than read-only comparison.
   * @param ownsToast - Notification ownership for all reads in this snapshot.
   * @returns {Promise<PurchaseSnapshot>} Complete reviewable purchase snapshot.
   */
  async loadPurchaseSnapshot(
    campaignId: string,
    owns: () => boolean,
    reviewable = true,
    ownsToast = owns,
  ): Promise<PurchaseSnapshot> {
    this.assertOwned(owns);
    const before = await this.campaigns.detail(campaignId, ownsToast);
    this.assertOwned(owns);
    if (before.id !== campaignId || (reviewable && !canConfirmPurchase(before)))
      throw new Error('Purchase is not permitted');
    const items = await this.collect<CampaignItemDto>(
      (page) => this.campaigns.items(campaignId, page, COORDINATION_READ_SIZE, ownsToast),
      owns,
      COORDINATION_COMMAND_LIMIT,
    );
    const summary = await this.collect<CampaignItemBalanceDto>(
      (page) =>
        this.summary(
          campaignId,
          {
            pageNumber: page,
            pageSize: COORDINATION_READ_SIZE,
            campaignItemId: '',
            targetOrchardId: '',
          },
          owns,
          ownsToast,
        ),
      owns,
      COORDINATION_COMMAND_LIMIT,
    );
    this.assertOwned(owns);
    const after = await this.campaigns.detail(campaignId, ownsToast);
    this.assertOwned(owns);
    if (
      !items.length ||
      items.length !== summary.length ||
      !items.every((item) =>
        summary.some((row) => row.id === item.id && row.unitId === item.unitId),
      ) ||
      !sameCoordinationSnapshot(before, after) ||
      (reviewable && !canConfirmPurchase(after))
    )
      throw new Error('Campaign changed during purchase review');
    return { campaign: after, items, summary };
  }
  /**
   * Verifies selected active demands by exact IDs using only supported filtered paging.
   * @param campaignId - Campaign scope.
   * @param selected - Original demand records retained by the draft.
   * @param owns - Current presentation ownership.
   * @returns {Promise<AllocationSnapshot>} Latest records separate from the original draft.
   */
  async loadAllocationReview(
    campaignId: string,
    selected: readonly InputDemandDto[],
    owns: () => boolean,
  ): Promise<AllocationSnapshot> {
    this.assertOwned(owns);
    if (
      !selected.length ||
      selected.length > COORDINATION_COMMAND_LIMIT ||
      new Set(selected.map((row) => row.id)).size !== selected.length
    )
      throw new Error('Invalid allocation selection');
    const before = await this.campaigns.detail(campaignId, owns);
    this.assertOwned(owns);
    if (before.id !== campaignId || !canSetAllocations(before))
      throw new Error('Allocation is not permitted');
    const current: InputDemandDto[] = [];
    const groups = new Map<string, InputDemandDto[]>();
    for (const row of selected) {
      const key = row.campaignItemId + '/' + row.targetOrchardId;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const rows of groups.values()) {
      const scope = rows[0];
      if (!scope) throw new Error('Empty allocation scope');
      const found = await this.collect<InputDemandDto>(
        (page) =>
          this.demands(
            campaignId,
            {
              pageNumber: page,
              pageSize: COORDINATION_READ_SIZE,
              campaignItemId: scope.campaignItemId,
              targetOrchardId: scope.targetOrchardId,
            },
            false,
            owns,
          ),
        owns,
        COORDINATION_COMMAND_LIMIT,
      );
      if (
        found.some(
          (row) =>
            row.campaignItemId !== scope.campaignItemId ||
            row.targetOrchardId !== scope.targetOrchardId ||
            row.requestedQuantity <= 0,
        )
      )
        throw new Error('Invalid demand scope');
      for (const original of rows) {
        const exact = found.find((row) => row.id === original.id);
        if (!exact) throw new Error('Selected demand is no longer active');
        current.push(exact);
      }
    }
    this.assertOwned(owns);
    const after = await this.campaigns.detail(campaignId, owns);
    this.assertOwned(owns);
    if (!sameCoordinationSnapshot(before, after) || !canSetAllocations(after))
      throw new Error('Campaign changed during allocation review');
    return { campaign: after, demands: current };
  }
  /**
   * Looks up labels for one exact campaign item without scanning unrelated demands.
   * @param campaignId - Campaign scope.
   * @param itemId - Item identifier referenced by a visible demand.
   * @param owns - Current presentation ownership.
   * @returns {Promise<CampaignItemBalanceDto>} Exact item label and unit reference.
   */
  async itemLabel(
    campaignId: string,
    itemId: string,
    owns: () => boolean,
  ): Promise<CampaignItemBalanceDto> {
    const result = await this.summary(
      campaignId,
      { pageNumber: 1, pageSize: 25, campaignItemId: itemId, targetOrchardId: '' },
      owns,
    );
    this.assertOwned(owns);
    if (
      !validCoordinationPage(result, 1, 25) ||
      result.metadata.totalCount !== 1 ||
      result.items[0]?.id !== itemId
    )
      throw new Error('Item reference unavailable');
    const item = result.items[0];
    if (!item) throw new Error('Item reference unavailable');
    return item;
  }
}
