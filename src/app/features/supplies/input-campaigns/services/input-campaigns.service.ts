import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import {
  inputCampaignsGetPaged,
  InputCampaignsGetPaged$Params,
} from '@api/fn/input-campaigns/input-campaigns-get-paged';
import { inputCampaignsGetById } from '@api/fn/input-campaigns/input-campaigns-get-by-id';
import { inputCampaignsGetItemsPaged } from '@api/fn/input-campaigns/input-campaigns-get-items-paged';
import { inputCampaignsCreate } from '@api/fn/input-campaigns/input-campaigns-create';
import { inputCampaignsPublish } from '@api/fn/input-campaigns/input-campaigns-publish';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CreateCampaignInput } from '@api/models/create-campaign-input';
import { CoordinationResourceResponse as CoordinationResourceDto } from '@api/models/coordination-resource-response';
import { PaginatedListOfCampaignSummaryResponse as PaginatedListOfCampaignSummaryDto } from '@api/models/paginated-list-of-campaign-summary-response';
import { PaginatedListOfCampaignItemResponse as PaginatedListOfCampaignItemDto } from '@api/models/paginated-list-of-campaign-item-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

@Injectable({ providedIn: 'root' })
export class InputCampaignsService {
  private readonly api = inject(Api);

  /**
   * Delegates business errors and guards deferred notifications for the caller.
   * @param owns - Request presentation ownership callback.
   * @returns {HttpContext} Isolated context for this invocation.
   */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  /**
   * Reads campaigns using only supported campaign filters.
   * @param params - Generated filter parameters.
   * @param owns - Current caller ownership.
   * @returns {Promise<PaginatedListOfCampaignSummaryDto>} Server page with authoritative metadata.
   */
  list(
    params: InputCampaignsGetPaged$Params,
    owns: () => boolean,
  ): Promise<PaginatedListOfCampaignSummaryDto> {
    const { pageNumber, pageSize, searchTerm, status, mode } = params;
    return this.api.invoke(
      inputCampaignsGetPaged,
      { pageNumber, pageSize, searchTerm, status, mode },
      this.context(owns),
    );
  }

  /**
   * Reads a fresh campaign snapshot without deriving its effective status locally.
   * @param id - Campaign identifier.
   * @param owns - Current caller ownership.
   * @returns {Promise<CampaignDetailDto>} Server campaign snapshot.
   */
  detail(id: string, owns: () => boolean): Promise<CampaignDetailDto> {
    return this.api.invoke(inputCampaignsGetById, { id }, this.context(owns));
  }

  /**
   * Reads one page of campaign items.
   * @param campaignId - Campaign identifier.
   * @param pageNumber - One-based page number.
   * @param pageSize - Requested page size.
   * @param owns - Current caller ownership.
   * @returns {Promise<PaginatedListOfCampaignItemDto>} Server item page.
   */
  items(
    campaignId: string,
    pageNumber: number,
    pageSize: number,
    owns: () => boolean,
  ): Promise<PaginatedListOfCampaignItemDto> {
    return this.api.invoke(
      inputCampaignsGetItemsPaged,
      { campaignId, pageNumber, pageSize },
      this.context(owns),
    );
  }

  /**
   * Creates exactly one reviewed draft without publishing it.
   * @param body - Validated generated creation payload.
   * @param owns - Current caller ownership.
   * @returns {Promise<CoordinationResourceDto>} Created resource identifier.
   */
  create(body: CreateCampaignInput, owns: () => boolean): Promise<CoordinationResourceDto> {
    return this.api.invoke(inputCampaignsCreate, { body }, this.context(owns));
  }

  /**
   * Publishes the campaign version explicitly reviewed by the user.
   * @param campaignId - Campaign identifier.
   * @param expectedVersion - Opaque version from the reviewed snapshot.
   * @param owns - Current caller ownership.
   * @returns {Promise<void>} Resolves on the empty successful response.
   */
  publish(campaignId: string, expectedVersion: string, owns: () => boolean): Promise<void> {
    return this.api.invoke(
      inputCampaignsPublish,
      { campaignId, body: { expectedVersion } },
      this.context(owns),
    );
  }
}
