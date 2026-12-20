import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import {
  inputDemandsGetMinePaged,
  InputDemandsGetMinePaged$Params,
} from '@api/fn/input-demands/input-demands-get-mine-paged';
import { inputDemandsRegister } from '@api/fn/input-demands/input-demands-register';
import { inputDemandsUpdate } from '@api/fn/input-demands/input-demands-update';
import { inputDemandsWithdraw } from '@api/fn/input-demands/input-demands-withdraw';
import { RegisterDemandInput } from '@api/models/register-demand-input';
import { UpdateDemandInput } from '@api/models/update-demand-input';
import { WithdrawDemandInput } from '@api/models/withdraw-demand-input';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { CoordinationResourceResponse as CoordinationResourceDto } from '@api/models/coordination-resource-response';
import { PaginatedListOfInputDemandResponse as PaginatedListOfInputDemandDto } from '@api/models/paginated-list-of-input-demand-response';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';

@Injectable({ providedIn: 'root' })
export class InputDemandsService {
  private readonly api = inject(Api);

  /**
   * Creates isolated feature error context.
   * @param owns - Current caller ownership.
   * @returns {HttpContext} Context for one request.
   */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  /**
   * Reads active demands owned by the authenticated caller.
   * @param params - Generated parameters, narrowed to supported filters.
   * @param owns - Current caller ownership.
   * @returns {Promise<PaginatedListOfInputDemandDto>} Server demand page.
   */
  mine(
    params: InputDemandsGetMinePaged$Params,
    owns: () => boolean,
  ): Promise<PaginatedListOfInputDemandDto> {
    const { campaignId, pageNumber, pageSize, campaignItemId, targetOrchardId } = params;
    return this.api.invoke(
      inputDemandsGetMinePaged,
      { campaignId, pageNumber, pageSize, campaignItemId, targetOrchardId },
      this.context(owns),
    );
  }

  /**
   * Resolves the exact orchard/item pair, rejecting inconsistent or duplicate active records.
   * @param campaignId - Campaign identifier.
   * @param campaignItemId - Item identifier.
   * @param targetOrchardId - Verified owner orchard identifier.
   * @param owns - Current caller ownership.
   * @returns {Promise<InputDemandDto | null>} Unique active demand or verified absence.
   */
  async find(
    campaignId: string,
    campaignItemId: string,
    targetOrchardId: string,
    owns: () => boolean,
  ): Promise<InputDemandDto | null> {
    const records: InputDemandDto[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    let pages: number | undefined;
    for (let page = 1; ; page++) {
      if (!owns()) throw new Error('Request ownership lost');
      const result = await this.mine(
        {
          campaignId,
          campaignItemId,
          targetOrchardId,
          pageNumber: page,
          pageSize: 25,
        },
        owns,
      );
      const m = result.metadata;
      if (
        !Number.isSafeInteger(m.totalCount) ||
        m.totalCount < 0 ||
        !Number.isSafeInteger(m.totalPages) ||
        m.totalPages < 0 ||
        m.pageNumber !== page ||
        m.pageSize !== 25 ||
        m.totalPages !== Math.ceil(m.totalCount / 25) ||
        (total !== undefined && m.totalCount !== total) ||
        (pages !== undefined && m.totalPages !== pages) ||
        m.hasNextPage !== page < m.totalPages ||
        m.hasPreviousPage !== page > 1
      )
        throw new Error('Inconsistent demand pagination');
      total = m.totalCount;
      pages = m.totalPages;
      for (const item of result.items) {
        if (
          seen.has(item.id) ||
          item.campaignItemId !== campaignItemId ||
          item.targetOrchardId !== targetOrchardId ||
          !(item.requestedQuantity > 0)
        )
          throw new Error('Inconsistent active demand scope');
        seen.add(item.id);
        records.push(item);
      }
      if (records.length > 1 || (m.hasNextPage && result.items.length !== 25))
        throw new Error('Ambiguous active demand');
      if (!m.hasNextPage) {
        if (records.length !== total) throw new Error('Incomplete demand pagination');
        return records[0] ?? null;
      }
    }
  }

  /**
   * Registers one item without inventing a version field.
   * @param campaignId - Campaign identifier.
   * @param body - Generated registration command.
   * @param owns - Current caller ownership.
   * @returns {Promise<CoordinationResourceDto>} Registered or restored demand identifier.
   */
  register(
    campaignId: string,
    body: RegisterDemandInput,
    owns: () => boolean,
  ): Promise<CoordinationResourceDto> {
    return this.api.invoke(inputDemandsRegister, { campaignId, body }, this.context(owns));
  }

  /**
   * Updates a demand using its own reviewed version.
   * @param campaignId - Campaign identifier.
   * @param id - Demand identifier.
   * @param body - Generated update command.
   * @param owns - Current caller ownership.
   * @returns {Promise<void>} Resolves when the update succeeds.
   */
  update(
    campaignId: string,
    id: string,
    body: UpdateDemandInput,
    owns: () => boolean,
  ): Promise<void> {
    return this.api.invoke(inputDemandsUpdate, { campaignId, id, body }, this.context(owns));
  }

  /**
   * Withdraws through the dedicated POST command.
   * @param campaignId - Campaign identifier.
   * @param id - Demand identifier.
   * @param body - Generated withdrawal command.
   * @param owns - Current caller ownership.
   * @returns {Promise<void>} Resolves when withdrawal succeeds.
   */
  withdraw(
    campaignId: string,
    id: string,
    body: WithdrawDemandInput,
    owns: () => boolean,
  ): Promise<void> {
    return this.api.invoke(inputDemandsWithdraw, { campaignId, id, body }, this.context(owns));
  }
}
