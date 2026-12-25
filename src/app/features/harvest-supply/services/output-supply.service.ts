import { AuthService } from '@core/auth/auth.service';
import { settlementStatementsGetOrchardList } from '@api/fn/settlement-statements/settlement-statements-get-orchard-list';
import { settlementStatementsRespond } from '@api/fn/settlement-statements/settlement-statements-respond';
import { Injectable, inject, Injector } from '@angular/core';
import { harvestRecordsGetList } from '@api/fn/harvest-records/harvest-records-get-list';
import { deliveryLotsGetById } from '@api/fn/delivery-lots/delivery-lots-get-by-id';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { offerResponsesGetOrchardAllocations } from '@api/fn/offer-responses/offer-responses-get-orchard-allocations';
import { offerResponsesRespondToAllocation } from '@api/fn/offer-responses/offer-responses-respond-to-allocation';
import { offerResponsesRespondToSupplementary } from '@api/fn/offer-responses/offer-responses-respond-to-supplementary';
import { offerResponsesRequestAdjustment } from '@api/fn/offer-responses/offer-responses-request-adjustment';
import {
  AdjustmentRequestBody,
  AllocationResponseBody,
  CancelDeliveryLotRequest as CancelDeliveryLotBody,
  CommitmentAdjustmentResultResponse as CommitmentAdjustmentResultDto,
  CommitmentBatchResultResponse as CommitmentBatchResultDto,
  CommitmentMutationResponse as CommitmentMutationDto,
  CreateDeliveryLotRequest as CreateDeliveryLotBody,
  CreatedDeliveryLotResponse as CreatedDeliveryLotDto,
  CropSeasonSummaryResponse as CropSeasonSummaryDto,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  DeliveryLotMutationResponse as DeliveryLotMutationDto,
  HarvestRecordResponse as HarvestRecordDto,
  OfferResultResponse as OfferResponseResultDto,
  OrchardAllocationResponse as OrchardAllocationDto,
  OrchardSettlementStatementResponse as OrchardSettlementStatementDto,
  OrchardSupplyContributionResponse as OrchardSupplyContributionDto,
  OutputCommitmentDetailResponse as OutputCommitmentDetailDto,
  ReconfirmCommitmentRequest as ReconfirmCommitmentBody,
  RespondToReceiptRequest as RespondToReceiptBody,
  RespondToStatementRequest as RespondToStatementBody,
  ReviseCommitmentRequest as ReviseCommitmentBody,
  SettlementMutationResponse as SettlementMutationDto,
  SubmitCommitmentItem,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  SupplementaryResponseBody,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
  UnitResponse as UnitDto,
  UpdateDeliveryLotRequest as UpdateDeliveryLotBody,
} from '@api/models';
import { accountGetMyProfile } from '@api/fn/account/account-get-my-profile';
import { supplyRequestsGetPaged } from '@api/fn/supply-requests/supply-requests-get-paged';
import { commitmentsGetPaged } from '@api/fn/commitments/commitments-get-paged';
import { commitmentsSubmit } from '@api/fn/commitments/commitments-submit';
import { commitmentsRevise } from '@api/fn/commitments/commitments-revise';
import { commitmentsWithdraw } from '@api/fn/commitments/commitments-withdraw';
import { commitmentsReconfirm } from '@api/fn/commitments/commitments-reconfirm';
import { deliveryLotsGetPaged } from '@api/fn/delivery-lots/delivery-lots-get-paged';
import { deliveryLotsCreate } from '@api/fn/delivery-lots/delivery-lots-create';
import { deliveryLotsUpdate } from '@api/fn/delivery-lots/delivery-lots-update';
import { deliveryLotsCancel } from '@api/fn/delivery-lots/delivery-lots-cancel';
import { deliveryLotsRespondToReceipt } from '@api/fn/delivery-lots/delivery-lots-respond-to-receipt';
import { supplementaryRequestsGetPaged } from '@api/fn/supplementary-requests/supplementary-requests-get-paged';
import { orchardSupplyContributionsGetPaged } from '@api/fn/orchard-supply-contributions/orchard-supply-contributions-get-paged';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { unitsGetPaged } from '@api/fn/units/units-get-paged';
import { collectPages, LOOKUP_PAGE_SIZE } from '../utils/supply-format.util';

/** Raised when the signed-in owner has no member orchard linked to the account. */
export class NoOrchardError extends Error {
  constructor() {
    super('The signed-in account has no linked orchard');
  }
}

/**
 * Feature gateway for the orchard owner side of output contract fulfillment
 * (UC-025, UC-027, UC-032). Every call is scoped to the owner's own orchard.
 */
@Injectable({ providedIn: 'root' })
export class OutputSupplyService {
  private readonly api = inject(Api);
  private readonly injector = inject(Injector);

  /**
   * Captures the authenticated session for asynchronous mutation presentation.
   * @returns {() => boolean} A check that the original session still owns the result.
   */
  captureMutationScope(): () => boolean {
    const auth = this.injector.get(AuthService);
    const epoch = auth.sessionEpoch();
    return () => auth.sessionEpoch() === epoch;
  }

  /**
   * Creates a context that lets the feature render validation errors itself.
   * @returns {HttpContext} Context flagged for feature-level form errors.
   */
  private context(): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true);
  }

  /**
   * Resolves the orchard linked to the signed-in owner from the profile endpoint.
   * @returns {Promise<string>} Orchard UUID.
   */
  async orchardId(): Promise<string> {
    const profile = await this.api.invoke(accountGetMyProfile, undefined, this.context());
    if (!profile.orchardId) throw new NoOrchardError();
    return profile.orchardId;
  }

  /**
   * Reads every published or closed supply request visible to member orchards.
   * Closed requests are still needed to label commitments and delivery lots made before closing.
   * @returns {Promise<SupplyRequestDetailDto[]>} Published requests first, then closed ones.
   */
  async visibleRequests(): Promise<SupplyRequestDetailDto[]> {
    const read = (status: 'Published' | 'Closed') =>
      collectPages((pageNumber) =>
        this.api.invoke(
          supplyRequestsGetPaged,
          { status, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
          this.context(),
        ),
      );
    const [published, closed] = await Promise.all([read('Published'), read('Closed')]);
    return [...published, ...closed];
  }

  /**
   * Reads every commitment of the owner's orchard, including withdrawn ones.
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<OutputCommitmentDetailDto[]>} Commitments.
   */
  commitments(orchardId: string): Promise<OutputCommitmentDetailDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        commitmentsGetPaged,
        { orchardId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Submits new commitments for one or more supply request items (UC-025).
   * @param orchardId - Owner orchard UUID.
   * @param items - Items with committed quantity and notes.
   * @param confirmAboveExpectedYield - Whether the owner accepted going above the expected yield.
   * @returns {Promise<CommitmentBatchResultDto>} Created commitments.
   */
  submitCommitments(
    orchardId: string,
    items: SubmitCommitmentItem[],
    confirmAboveExpectedYield = false,
  ): Promise<CommitmentBatchResultDto> {
    return this.api.invoke(
      commitmentsSubmit,
      { orchardId, body: { items, confirmAboveExpectedYield } },
      this.context(),
    );
  }

  /**
   * Revises a commitment before the response deadline (UC-025).
   * @param orchardId - Owner orchard UUID.
   * @param id - Commitment UUID.
   * @param body - New quantity, notes, reason and row version.
   * @returns {Promise<CommitmentMutationDto>} Revised commitment.
   */
  reviseCommitment(
    orchardId: string,
    id: string,
    body: ReviseCommitmentBody,
  ): Promise<CommitmentMutationDto> {
    return this.api.invoke(commitmentsRevise, { orchardId, id, body }, this.context());
  }

  /**
   * Accepts the current terms of an item for a commitment awaiting reconfirmation (UC-090).
   * @param orchardId - Owner orchard UUID.
   * @param id - Commitment UUID.
   * @param body - Terms version seen, optional new quantity and row version.
   * @returns {Promise<CommitmentMutationDto>} Reconfirmed commitment.
   */
  reconfirmCommitment(
    orchardId: string,
    id: string,
    body: ReconfirmCommitmentBody,
  ): Promise<CommitmentMutationDto> {
    return this.api.invoke(commitmentsReconfirm, { orchardId, id, body }, this.context());
  }

  /**
   * Withdraws a commitment before the response deadline (UC-025).
   * @param orchardId - Owner orchard UUID.
   * @param id - Commitment UUID.
   * @param reason - Optional reason.
   * @param rowVersion - Current row version.
   * @returns {Promise<CommitmentMutationDto>} Withdrawn commitment.
   */
  withdrawCommitment(
    orchardId: string,
    id: string,
    reason: string | null,
    rowVersion: string,
  ): Promise<CommitmentMutationDto> {
    return this.api.invoke(
      commitmentsWithdraw,
      { orchardId, id, body: { reason, rowVersion } },
      this.context(),
    );
  }

  /**
   * Reads every delivery lot of the owner's orchard.
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<DeliveryLotDetailDto[]>} Delivery lots.
   */
  deliveryLots(orchardId: string): Promise<DeliveryLotDetailDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        deliveryLotsGetPaged,
        { orchardId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Reads the delivery lot and current PHI assessment.
   * @param id - Lot identifier.
   * @returns {Promise<DeliveryLotDetailDto>} Current lot detail.
   */
  deliveryLot(id: string): Promise<DeliveryLotDetailDto> {
    return this.api.invoke(deliveryLotsGetById, { id }, this.context());
  }

  /**
   * Reads all candidate harvests for the selected crop season and zone.
   * @param cropSeasonId - Crop season identifier.
   * @param zoneId - Selected zone.
   * @returns {Promise<HarvestRecordDto[]>} Harvest records within the selected origin.
   */
  async harvests(cropSeasonId: string, zoneId: string): Promise<HarvestRecordDto[]> {
    const records = await collectPages((pageNumber) =>
      this.api.invoke(
        harvestRecordsGetList,
        { cropSeasonId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
    return records.filter(
      (record) => record.cropSeasonId === cropSeasonId && record.zoneId === zoneId,
    );
  }

  /**
   * Records a lot delivered to the cooperative collection point (UC-027).
   * @param orchardId - Owner orchard UUID.
   * @param body - Lot details with origin season and zone.
   * @returns {Promise<CreatedDeliveryLotDto>} Created lot.
   */
  createDeliveryLot(
    orchardId: string,
    body: CreateDeliveryLotBody,
  ): Promise<CreatedDeliveryLotDto> {
    return this.api.invoke(deliveryLotsCreate, { orchardId, body }, this.context());
  }

  /**
   * Edits a lot that is still awaiting inspection, with a mandatory reason (UC-028 Alt).
   * @param id - Delivery lot UUID.
   * @param body - New values, reason and row version.
   * @returns {Promise<DeliveryLotMutationDto>} Updated lot summary.
   */
  updateDeliveryLot(id: string, body: UpdateDeliveryLotBody): Promise<DeliveryLotMutationDto> {
    return this.api.invoke(deliveryLotsUpdate, { id, body }, this.context());
  }

  /**
   * Cancels a lot that is still awaiting inspection, with a mandatory reason (UC-028 Alt).
   * @param id - Delivery lot UUID.
   * @param body - Reason and row version.
   * @returns {Promise<DeliveryLotMutationDto>} Cancelled lot summary.
   */
  cancelDeliveryLot(id: string, body: CancelDeliveryLotBody): Promise<DeliveryLotMutationDto> {
    return this.api.invoke(deliveryLotsCancel, { id, body }, this.context());
  }

  /**
   * Agrees with or disputes the cooperative's weighing of the owner's lot (UC-091 Step 5.1).
   * @param id - Delivery lot UUID.
   * @param body - Action, optional dispute reason and row version.
   * @returns {Promise<DeliveryLotMutationDto>} Lot summary.
   */
  respondToReceipt(id: string, body: RespondToReceiptBody): Promise<DeliveryLotMutationDto> {
    return this.api.invoke(deliveryLotsRespondToReceipt, { id, body }, this.context());
  }

  /**
   * Reads the allocations of the owner's orchard with their answer state (UC-092).
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<OrchardAllocationDto[]>} Allocations.
   */
  allocations(orchardId: string): Promise<OrchardAllocationDto[]> {
    return this.api.invoke(offerResponsesGetOrchardAllocations, { orchardId }, this.context());
  }

  /**
   * Accepts or declines an allocation offered to the owner's orchard (UC-092).
   * @param orchardId - Owner orchard UUID.
   * @param id - Allocation UUID.
   * @param body - Action, decline reason and row version.
   * @returns {Promise<OfferResponseResultDto>} Answer state.
   */
  respondToAllocation(
    orchardId: string,
    id: string,
    body: AllocationResponseBody,
  ): Promise<OfferResponseResultDto> {
    return this.api.invoke(
      offerResponsesRespondToAllocation,
      { orchardId, id, body },
      this.context(),
    );
  }

  /**
   * Accepts or declines a supplementary request sent to the owner's orchard (UC-093).
   * @param orchardId - Owner orchard UUID.
   * @param id - Supplementary request UUID.
   * @param body - Action and decline reason.
   * @returns {Promise<OfferResponseResultDto>} Answer state.
   */
  respondToSupplementary(
    orchardId: string,
    id: string,
    body: SupplementaryResponseBody,
  ): Promise<OfferResponseResultDto> {
    return this.api.invoke(
      offerResponsesRespondToSupplementary,
      { orchardId, id, body },
      this.context(),
    );
  }

  /**
   * Asks the cooperative to lower a commitment whose allocation was accepted (UC-094).
   * @param orchardId - Owner orchard UUID.
   * @param id - Commitment UUID.
   * @param body - Requested quantity, reason and row version.
   * @returns {Promise<CommitmentAdjustmentResultDto>} Created request.
   */
  requestAdjustment(
    orchardId: string,
    id: string,
    body: AdjustmentRequestBody,
  ): Promise<CommitmentAdjustmentResultDto> {
    return this.api.invoke(
      offerResponsesRequestAdjustment,
      { orchardId, id, body },
      this.context(),
    );
  }

  /**
   * Reads every supplementary request addressed to the owner's orchard.
   * @returns {Promise<SupplementaryRequestDetailDto[]>} Supplementary requests.
   */
  supplementaryRequests(): Promise<SupplementaryRequestDetailDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        supplementaryRequestsGetPaged,
        { pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Reads the owner's per-item supply contribution totals (UC-032).
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<OrchardSupplyContributionDto[]>} Contributions.
   */
  contributions(orchardId: string): Promise<OrchardSupplyContributionDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        orchardSupplyContributionsGetPaged,
        { orchardId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Reads the settlement statements the cooperative issued to the owner's orchard (UC-098).
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<OrchardSettlementStatementDto[]>} Issued, answered, paid and cancelled statements.
   */
  settlementStatements(orchardId: string): Promise<OrchardSettlementStatementDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        settlementStatementsGetOrchardList,
        { orchardId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Confirms or disputes a statement issued to the owner's orchard (UC-098).
   * @param orchardId - Owner orchard UUID.
   * @param id - Statement UUID.
   * @param body - Action, dispute reason and row version.
   * @returns {Promise<SettlementMutationDto>} Statement state after the answer.
   */
  respondToStatement(
    orchardId: string,
    id: string,
    body: RespondToStatementBody,
  ): Promise<SettlementMutationDto> {
    return this.api.invoke(settlementStatementsRespond, { orchardId, id, body }, this.context());
  }

  /**
   * Reads the crop seasons of the owner's orchard, used as lot origin.
   * @param orchardId - Owner orchard UUID.
   * @returns {Promise<CropSeasonSummaryDto[]>} Crop seasons with their zones.
   */
  cropSeasons(orchardId: string): Promise<CropSeasonSummaryDto[]> {
    return collectPages((pageNumber) =>
      this.api.invoke(
        cropSeasonsGetPaged,
        { memberOrchardId: orchardId, pageNumber, pageSize: LOOKUP_PAGE_SIZE },
        this.context(),
      ),
    );
  }

  /**
   * Reads the unit catalog used to label quantities.
   * @returns {Promise<UnitDto[]>} Units.
   */
  units(): Promise<UnitDto[]> {
    return collectPages((PageNumber) =>
      this.api.invoke(unitsGetPaged, { PageNumber, PageSize: LOOKUP_PAGE_SIZE }, this.context()),
    );
  }
}
