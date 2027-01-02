import { AuthService } from '@core/auth/auth.service';
import { Injectable, inject, Injector } from '@angular/core';
import {
  supplementaryRequestsCorrect,
  SupplementaryRequestsCorrect$Params,
} from '@api/fn/supplementary-requests/supplementary-requests-correct';
import {
  supplementaryRequestsClose,
  SupplementaryRequestsClose$Params,
} from '@api/fn/supplementary-requests/supplementary-requests-close';
import { supplementaryRequestsGetById } from '@api/fn/supplementary-requests/supplementary-requests-get-by-id';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import {
  AdjustmentDecisionBody,
  AllocationBatchResultResponse as AllocationBatchResultDto,
  AllocationPreviewResponse as AllocationPreviewDto,
  BuyerShipmentResponse as BuyerShipmentDto,
  CommitmentAdjustmentResponse as CommitmentAdjustmentDto,
  ContractAllocationResponse as ContractAllocationDto,
  CommitmentAdjustmentResultResponse as CommitmentAdjustmentResultDto,
  ContractCommitmentSummaryResponse as ContractCommitmentSummaryDto,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  DeliveryLotMutationResponse as DeliveryLotMutationDto,
  FulfillmentSummaryResponse as FulfillmentSummaryDto,
  InspectedDeliveryLotResponse as InspectedDeliveryLotDto,
  OutputContractDetailResponse as OutputContractDetailDto,
  PaginatedListOfAttachmentMetadataResponse as PaginatedListOfAttachmentMetadataDto,
  PaginatedListOfContractAmendmentResponse as PaginatedListOfContractAmendmentDto,
  PaginatedListOfContractFulfillmentContributionResponse as PaginatedListOfContractFulfillmentContributionDto,
  PaginatedListOfCooperativeIndicatorItemResponse as PaginatedListOfCooperativeIndicatorItemDto,
  PaginatedListOfDeliveryLotDetailResponse as PaginatedListOfDeliveryLotDetailDto,
  PaginatedListOfOrchardCommitmentDetailResponse as PaginatedListOfOrchardCommitmentDetailDto,
  PaginatedListOfSupplementaryRequestDetailResponse as PaginatedListOfSupplementaryRequestDetailDto,
  PaginatedListOfSupplyRequestDetailResponse as PaginatedListOfSupplyRequestDetailDto,
  SettlementMutationResponse as SettlementMutationDto,
  SettlementStatementResponse as SettlementStatementDto,
  ShipmentMutationResponse as ShipmentMutationDto,
  ShipmentProposalResponse as ShipmentProposalDto,
  StagedContractUploadReceipt,
  SupplementaryBatchResultResponse as SupplementaryBatchResultDto,
  SupplementaryRequestDetailResponse,
  SupplyCapacityResponse as SupplyCapacityDto,
  SupplyRequestMutationResponse as SupplyRequestMutationDto,
} from '@api/models';
import { offerResponsesCloseRegistration } from '@api/fn/offer-responses/offer-responses-close-registration';
import { offerResponsesGetAdjustments } from '@api/fn/offer-responses/offer-responses-get-adjustments';
import { offerResponsesGetContractAllocations } from '@api/fn/offer-responses/offer-responses-get-contract-allocations';
import { offerResponsesDecideAdjustment } from '@api/fn/offer-responses/offer-responses-decide-adjustment';
import {
  dashboardsGetCooperativeCoordinationIndicator,
  DashboardsGetCooperativeCoordinationIndicator$Params,
} from '@api/fn/dashboards/dashboards-get-cooperative-coordination-indicator';
import {
  outputContractsCreate,
  OutputContractsCreate$Params,
} from '@api/fn/output-contracts/output-contracts-create';
import {
  outputContractsGetById,
  OutputContractsGetById$Params,
} from '@api/fn/output-contracts/output-contracts-get-by-id';
import {
  outputContractsComplete,
  OutputContractsComplete$Params,
} from '@api/fn/output-contracts/output-contracts-complete';
import {
  outputContractsCloseShort,
  OutputContractsCloseShort$Params,
} from '@api/fn/output-contracts/output-contracts-close-short';
import {
  outputContractsCancel,
  OutputContractsCancel$Params,
} from '@api/fn/output-contracts/output-contracts-cancel';
import {
  outputContractsGetAttachments,
  OutputContractsGetAttachments$Params,
} from '@api/fn/output-contracts/output-contracts-get-attachments';
import {
  outputContractsGetAttachmentContent,
  OutputContractsGetAttachmentContent$Params,
} from '@api/fn/output-contracts/output-contracts-get-attachment-content';
import {
  outputContractsRemoveAttachment,
  OutputContractsRemoveAttachment$Params,
} from '@api/fn/output-contracts/output-contracts-remove-attachment';
import { contractDocumentUploadsUpload } from '@api/fn/contract-document-uploads/contract-document-uploads-upload';
import {
  supplyRequestsGetPaged,
  SupplyRequestsGetPaged$Params,
} from '@api/fn/supply-requests/supply-requests-get-paged';
import {
  supplyRequestsCreate,
  SupplyRequestsCreate$Params,
} from '@api/fn/supply-requests/supply-requests-create';
import {
  supplyRequestsUpdate,
  SupplyRequestsUpdate$Params,
} from '@api/fn/supply-requests/supply-requests-update';
import {
  supplyRequestsPublish,
  SupplyRequestsPublish$Params,
} from '@api/fn/supply-requests/supply-requests-publish';
import {
  contractCommitmentsGetPaged,
  ContractCommitmentsGetPaged$Params,
} from '@api/fn/contract-commitments/contract-commitments-get-paged';
import {
  contractCommitmentsGetSummary,
  ContractCommitmentsGetSummary$Params,
} from '@api/fn/contract-commitments/contract-commitments-get-summary';
import {
  allocationsPreview,
  AllocationsPreview$Params,
} from '@api/fn/allocations/allocations-preview';
import { allocationsApply, AllocationsApply$Params } from '@api/fn/allocations/allocations-apply';
import {
  deliveryLotsGetPaged,
  DeliveryLotsGetPaged$Params,
} from '@api/fn/delivery-lots/delivery-lots-get-paged';
import {
  deliveryLotsGetById,
  DeliveryLotsGetById$Params,
} from '@api/fn/delivery-lots/delivery-lots-get-by-id';
import {
  deliveryLotsInspect,
  DeliveryLotsInspect$Params,
} from '@api/fn/delivery-lots/delivery-lots-inspect';
import {
  supplementaryRequestsCreate,
  SupplementaryRequestsCreate$Params,
} from '@api/fn/supplementary-requests/supplementary-requests-create';
import {
  supplementaryRequestsGetPaged,
  SupplementaryRequestsGetPaged$Params,
} from '@api/fn/supplementary-requests/supplementary-requests-get-paged';
import {
  fulfillmentGetSummary,
  FulfillmentGetSummary$Params,
} from '@api/fn/fulfillment/fulfillment-get-summary';
import {
  fulfillmentGetContributions,
  FulfillmentGetContributions$Params,
} from '@api/fn/fulfillment/fulfillment-get-contributions';
import {
  outputContractsUpdate,
  OutputContractsUpdate$Params,
} from '@api/fn/output-contracts/output-contracts-update';
import {
  outputContractsGetAmendments,
  OutputContractsGetAmendments$Params,
} from '@api/fn/output-contracts/output-contracts-get-amendments';
import {
  supplyRequestsChange,
  SupplyRequestsChange$Params,
} from '@api/fn/supply-requests/supply-requests-change';
import {
  supplyRequestsClose,
  SupplyRequestsClose$Params,
} from '@api/fn/supply-requests/supply-requests-close';
import { supplyRequestsDelete } from '@api/fn/supply-requests/supply-requests-delete';
import {
  deliveryLotsCorrectInspection,
  DeliveryLotsCorrectInspection$Params,
} from '@api/fn/delivery-lots/delivery-lots-correct-inspection';
import {
  deliveryLotsReceive,
  DeliveryLotsReceive$Params,
} from '@api/fn/delivery-lots/delivery-lots-receive';
import {
  deliveryLotsCorrectReceipt,
  DeliveryLotsCorrectReceipt$Params,
} from '@api/fn/delivery-lots/delivery-lots-correct-receipt';
import {
  gradeSuggestionsGet,
  GradeSuggestionsGet$Params,
} from '@api/fn/grade-suggestions/grade-suggestions-get';
import {
  buyerShipmentsGetProposal,
  BuyerShipmentsGetProposal$Params,
} from '@api/fn/buyer-shipments/buyer-shipments-get-proposal';
import {
  buyerShipmentsGetList,
  BuyerShipmentsGetList$Params,
} from '@api/fn/buyer-shipments/buyer-shipments-get-list';
import {
  buyerShipmentsRecord,
  BuyerShipmentsRecord$Params,
} from '@api/fn/buyer-shipments/buyer-shipments-record';
import {
  buyerShipmentsRecordReturn,
  BuyerShipmentsRecordReturn$Params,
} from '@api/fn/buyer-shipments/buyer-shipments-record-return';
import {
  outputContractsSetDeliverySchedule,
  OutputContractsSetDeliverySchedule$Params,
} from '@api/fn/output-contracts/output-contracts-set-delivery-schedule';
import {
  settlementStatementsGetList,
  SettlementStatementsGetList$Params,
} from '@api/fn/settlement-statements/settlement-statements-get-list';
import {
  settlementStatementsPrepare,
  SettlementStatementsPrepare$Params,
} from '@api/fn/settlement-statements/settlement-statements-prepare';
import {
  settlementStatementsUpdateDeductions,
  SettlementStatementsUpdateDeductions$Params,
} from '@api/fn/settlement-statements/settlement-statements-update-deductions';
import {
  settlementStatementsIssue,
  SettlementStatementsIssue$Params,
} from '@api/fn/settlement-statements/settlement-statements-issue';
import {
  settlementStatementsCancel,
  SettlementStatementsCancel$Params,
} from '@api/fn/settlement-statements/settlement-statements-cancel';
import {
  settlementStatementsRecordPayment,
  SettlementStatementsRecordPayment$Params,
} from '@api/fn/settlement-statements/settlement-statements-record-payment';
import {
  supplyCapacityGet,
  SupplyCapacityGet$Params,
} from '@api/fn/supply-capacity/supply-capacity-get';
import { unitsGetPaged } from '@api/fn/units/units-get-paged';
import { fruitTypesGetPaged } from '@api/fn/fruit-types/fruit-types-get-paged';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { memberOrchardsGetPaged } from '@api/fn/member-orchards/member-orchards-get-paged';
import { ContractLookups, LookupOption } from '../models/contract-lookups.model';
import { collectPages, LOOKUP_PAGE_SIZE } from '../utils/contract-format.util';

/** Dashboard indicator that pages every output contract (no dedicated list endpoint exists yet). */
export const OUTPUT_CONTRACTS_INDICATOR = 'OutputContracts';

/**
 * Feature gateway for the cooperative side of output contract fulfillment (UC-023 to UC-032).
 */
@Injectable({ providedIn: 'root' })
export class OutputContractsService {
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
   * Reads one page of output contracts through the cooperative dashboard indicator.
   * @param params - Page number and size; the indicator is fixed by this method.
   * @returns {Promise<PaginatedListOfCooperativeIndicatorItemDto>} Contract rows and pagination metadata.
   */
  listContracts(
    params: Omit<DashboardsGetCooperativeCoordinationIndicator$Params, 'indicator'>,
  ): Promise<PaginatedListOfCooperativeIndicatorItemDto> {
    return this.api.invoke(
      dashboardsGetCooperativeCoordinationIndicator,
      { ...params, indicator: OUTPUT_CONTRACTS_INDICATOR },
      this.context(),
    );
  }

  /**
   * Creates an output contract with its items and claimed commercial documents (UC-023).
   * @param params - Create command.
   * @returns {Promise<OutputContractDetailDto>} The created contract.
   */
  createContract(params: OutputContractsCreate$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsCreate, params, this.context());
  }

  /**
   * Reads one output contract with commercial terms and items.
   * @param params - Contract ID.
   * @returns {Promise<OutputContractDetailDto>} Contract detail.
   */
  getContract(params: OutputContractsGetById$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsGetById, params, this.context());
  }

  /**
   * Stages one final delivery receipt for an open contract before completing it (UC-031).
   * @param file - Selected PDF, image, DOCX or XLSX file.
   * @param contractId - Contract the receipt belongs to.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  uploadFinalReceipt(file: Blob, contractId: string): Promise<StagedContractUploadReceipt> {
    return this.api.invoke(
      contractDocumentUploadsUpload,
      { body: { file, purpose: 'FinalDeliveryReceipt', targetContractId: contractId } },
      this.context(),
    );
  }

  /**
   * Completes an open contract with its final handover (UC-031).
   * @param params - Contract ID and completion body.
   * @returns {Promise<OutputContractDetailDto>} The completed contract.
   */
  completeContract(params: OutputContractsComplete$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsComplete, params, this.context());
  }

  /**
   * Ends an open contract that cannot be fully fulfilled (UC-031 Alt 1.1).
   * @param params - Contract ID and close-short body.
   * @returns {Promise<OutputContractDetailDto>} The contract in Closed Short status.
   */
  closeShortContract(params: OutputContractsCloseShort$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsCloseShort, params, this.context());
  }

  /**
   * Cancels an open contract that has no delivery lot (UC-031 Alt 1.2).
   * @param params - Contract ID and cancel body.
   * @returns {Promise<OutputContractDetailDto>} The contract in Cancelled status.
   */
  cancelContract(params: OutputContractsCancel$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsCancel, params, this.context());
  }
  /**
   * Amends an open contract with a mandatory reason and an optional appendix (UC-088).
   * @param params - Contract ID and amendment body with row version.
   * @returns {Promise<OutputContractDetailDto>} The amended contract.
   */
  amendContract(params: OutputContractsUpdate$Params): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsUpdate, params, this.context());
  }

  /**
   * Reads one page of the contract amendment history, newest first (UC-088).
   * @param params - Contract ID and paging.
   * @returns {Promise<PaginatedListOfContractAmendmentDto>} Amendment records.
   */
  listAmendments(
    params: OutputContractsGetAmendments$Params,
  ): Promise<PaginatedListOfContractAmendmentDto> {
    return this.api.invoke(outputContractsGetAmendments, params, this.context());
  }

  /**
   * Stages one contract appendix document for an amendment (UC-088).
   * @param file - Selected PDF, image, DOCX or XLSX file.
   * @param contractId - Contract the appendix belongs to.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  uploadAmendmentAppendix(file: Blob, contractId: string): Promise<StagedContractUploadReceipt> {
    return this.api.invoke(
      contractDocumentUploadsUpload,
      { body: { file, purpose: 'Amendment', targetContractId: contractId } },
      this.context(),
    );
  }

  /**
   * Splits the required quantity of one contract item into delivery tranches (UC-101).
   * @param params - Contract and item IDs, tranches and row version.
   * @returns {Promise<OutputContractDetailDto>} Contract with its new schedule.
   */
  setDeliverySchedule(
    params: OutputContractsSetDeliverySchedule$Params,
  ): Promise<OutputContractDetailDto> {
    return this.api.invoke(outputContractsSetDeliverySchedule, params, this.context());
  }

  /**
   * Reads the accepted quantity still in stock per lot with a proposed first-in-first-out split (UC-095).
   * @param params - Contract ID.
   * @returns {Promise<ShipmentProposalDto>} Proposal per contract item.
   */
  shipmentProposal(params: BuyerShipmentsGetProposal$Params): Promise<ShipmentProposalDto> {
    return this.api.invoke(buyerShipmentsGetProposal, params, this.context());
  }

  /**
   * Reads the shipments sent to the buyer with their returns and documents (UC-095, UC-096).
   * @param params - Contract ID.
   * @returns {Promise<BuyerShipmentDto[]>} Shipments, newest first.
   */
  listShipments(params: BuyerShipmentsGetList$Params): Promise<BuyerShipmentDto[]> {
    return this.api.invoke(buyerShipmentsGetList, params, this.context());
  }

  /**
   * Stages one delivery note of a shipment (UC-095).
   * @param file - Selected PDF, image, DOCX or XLSX file.
   * @param contractId - Contract the document belongs to.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  uploadShipmentDocument(file: Blob, contractId: string): Promise<StagedContractUploadReceipt> {
    return this.api.invoke(
      contractDocumentUploadsUpload,
      { body: { file, purpose: 'BuyerShipment', targetContractId: contractId } },
      this.context(),
    );
  }

  /**
   * Records one shipment to the buyer (UC-095).
   * @param params - Contract ID and shipment body.
   * @returns {Promise<ShipmentMutationDto>} Recorded shipment.
   */
  recordShipment(params: BuyerShipmentsRecord$Params): Promise<ShipmentMutationDto> {
    return this.api.invoke(buyerShipmentsRecord, params, this.context());
  }

  /**
   * Records goods the buyer returned from one shipment (UC-096).
   * @param params - Contract and shipment IDs with the return body.
   * @returns {Promise<ShipmentMutationDto>} Shipment with the return.
   */
  recordReturn(params: BuyerShipmentsRecordReturn$Params): Promise<ShipmentMutationDto> {
    return this.api.invoke(buyerShipmentsRecordReturn, params, this.context());
  }

  /**
   * Reads the settlement statements of an ended contract (UC-097).
   * @param params - Contract ID.
   * @returns {Promise<SettlementStatementDto[]>} Statements of every orchard.
   */
  listStatements(params: SettlementStatementsGetList$Params): Promise<SettlementStatementDto[]> {
    return this.api.invoke(settlementStatementsGetList, params, this.context());
  }

  /**
   * Calculates a draft statement for every orchard that has something to settle (UC-097).
   * @param params - Contract ID.
   * @returns {Promise<void>} Completion of the calculation.
   */
  prepareStatements(params: SettlementStatementsPrepare$Params): Promise<void> {
    return this.api.invoke(settlementStatementsPrepare, params, this.context());
  }

  /**
   * Changes the deductions of a draft statement (UC-097 Alt).
   * @param params - Contract and statement IDs with the deduction body.
   * @returns {Promise<SettlementMutationDto>} Recalculated statement.
   */
  updateDeductions(
    params: SettlementStatementsUpdateDeductions$Params,
  ): Promise<SettlementMutationDto> {
    return this.api.invoke(settlementStatementsUpdateDeductions, params, this.context());
  }

  /**
   * Issues draft statements to their orchards (UC-097).
   * @param params - Contract ID and the drafts to issue.
   * @returns {Promise<SettlementMutationDto[]>} Issued statements with their numbers.
   */
  issueStatements(params: SettlementStatementsIssue$Params): Promise<SettlementMutationDto[]> {
    return this.api.invoke(settlementStatementsIssue, params, this.context());
  }

  /**
   * Cancels an issued statement that is not paid (UC-097 Alt).
   * @param params - Contract and statement IDs with the reason.
   * @returns {Promise<SettlementMutationDto>} Cancelled statement.
   */
  cancelStatement(params: SettlementStatementsCancel$Params): Promise<SettlementMutationDto> {
    return this.api.invoke(settlementStatementsCancel, params, this.context());
  }

  /**
   * Stages the receipt of a payment to an orchard (UC-099).
   * @param file - Selected PDF, image, DOCX or XLSX file.
   * @param contractId - Contract the document belongs to.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  uploadPaymentReceipt(file: Blob, contractId: string): Promise<StagedContractUploadReceipt> {
    return this.api.invoke(
      contractDocumentUploadsUpload,
      { body: { file, purpose: 'SettlementPayment', targetContractId: contractId } },
      this.context(),
    );
  }

  /**
   * Records the payment of a confirmed statement (UC-099).
   * @param params - Contract and statement IDs with the payment body.
   * @returns {Promise<SettlementMutationDto>} Paid statement.
   */
  recordPayment(params: SettlementStatementsRecordPayment$Params): Promise<SettlementMutationDto> {
    return this.api.invoke(settlementStatementsRecordPayment, params, this.context());
  }

  /**
   * Reads expected yield, commitments and deliveries per month (UC-100).
   * @param params - Fruit type, optional variety and period.
   * @returns {Promise<SupplyCapacityDto>} Capacity per month in kilograms.
   */
  supplyCapacity(params: SupplyCapacityGet$Params): Promise<SupplyCapacityDto> {
    return this.api.invoke(supplyCapacityGet, params, this.context());
  }

  /**
   * Reads one page of the contract's commercial documents and final delivery receipt.
   * @param params - Contract ID and paging.
   * @returns {Promise<PaginatedListOfAttachmentMetadataDto>} Attachment metadata without storage locations.
   */
  listAttachments(
    params: OutputContractsGetAttachments$Params,
  ): Promise<PaginatedListOfAttachmentMetadataDto> {
    return this.api.invoke(outputContractsGetAttachments, params, this.context());
  }

  /**
   * Downloads the bytes of one contract attachment through the authenticated API.
   * @param params - Contract and attachment IDs.
   * @returns {Promise<Blob>} File content.
   */
  downloadAttachment(params: OutputContractsGetAttachmentContent$Params): Promise<Blob> {
    return this.api.invoke(outputContractsGetAttachmentContent, params, this.context());
  }

  /**
   * Takes a wrongly uploaded document out of a contract, optionally putting the right file in its place (UC-088).
   * @param params - Contract, attachment, reason and optional staged replacement.
   * @returns {Promise<void>} Completion of the removal.
   */
  removeDocument(params: OutputContractsRemoveAttachment$Params): Promise<void> {
    return this.api.invoke(outputContractsRemoveAttachment, params, this.context());
  }

  /**
   * Stages one commercial contract document before the contract is created.
   * @param file - Selected PDF, image, DOCX or XLSX file.
   * @returns {Promise<StagedContractUploadReceipt>} Staging receipt with ID and row version.
   */
  uploadCommercialDocument(file: Blob): Promise<StagedContractUploadReceipt> {
    return this.api.invoke(
      contractDocumentUploadsUpload,
      { body: { file, purpose: 'Commercial' } },
      this.context(),
    );
  }

  /**
   * Reads one page of supply requests (all contracts; the caller filters by contract).
   * @param params - Optional status and paging.
   * @returns {Promise<PaginatedListOfSupplyRequestDetailDto>} Supply requests.
   */
  listSupplyRequests(
    params: SupplyRequestsGetPaged$Params,
  ): Promise<PaginatedListOfSupplyRequestDetailDto> {
    return this.api.invoke(supplyRequestsGetPaged, params, this.context());
  }

  /**
   * Creates a draft supply request for a contract (UC-024).
   * @param params - Contract ID and request body.
   * @returns {Promise<SupplyRequestMutationDto>} Created draft.
   */
  createSupplyRequest(params: SupplyRequestsCreate$Params): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(supplyRequestsCreate, params, this.context());
  }

  /**
   * Replaces the notes and items of a draft supply request (UC-024).
   * @param params - Supply request ID and update body with row version.
   * @returns {Promise<SupplyRequestMutationDto>} Updated draft.
   */
  updateSupplyRequest(params: SupplyRequestsUpdate$Params): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(supplyRequestsUpdate, params, this.context());
  }

  /**
   * Publishes a draft supply request to member orchards (UC-024).
   * @param params - Supply request ID and row version.
   * @returns {Promise<SupplyRequestMutationDto>} Published request.
   */
  publishSupplyRequest(params: SupplyRequestsPublish$Params): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(supplyRequestsPublish, params, this.context());
  }
  /**
   * Changes a published supply request with a mandatory reason (UC-024 Alt 1).
   * @param params - Supply request ID and change body with row version.
   * @returns {Promise<SupplyRequestMutationDto>} Changed request.
   */
  changeSupplyRequest(params: SupplyRequestsChange$Params): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(supplyRequestsChange, params, this.context());
  }

  /**
   * Closes a published supply request so orchards can no longer commit (UC-024 Alt 2).
   * @param params - Supply request ID and close body with row version.
   * @returns {Promise<SupplyRequestMutationDto>} Closed request.
   */
  closeSupplyRequest(params: SupplyRequestsClose$Params): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(supplyRequestsClose, params, this.context());
  }

  /**
   * Deletes a draft that orchards never saw (UC-024 Step 4.2).
   * @param id - Supply request ID.
   * @param rowVersion - Version of the draft being deleted.
   * @returns {Promise<void>} Completion of the delete request.
   */
  deleteSupplyRequest(id: string, rowVersion: string): Promise<void> {
    return this.api.invoke(supplyRequestsDelete, { id, rowVersion }, this.context());
  }

  /**
   * Reads per-item commitment totals, shortage and surplus for a contract (UC-025).
   * @param params - Contract ID and optional item filter.
   * @returns {Promise<ContractCommitmentSummaryDto>} Commitment summary.
   */
  commitmentSummary(
    params: ContractCommitmentsGetSummary$Params,
  ): Promise<ContractCommitmentSummaryDto> {
    return this.api.invoke(contractCommitmentsGetSummary, params, this.context());
  }

  /**
   * Reads one page of orchard commitments for a contract.
   * @param params - Contract ID, optional filters and paging.
   * @returns {Promise<PaginatedListOfOrchardCommitmentDetailDto>} Commitments.
   */
  listCommitments(
    params: ContractCommitmentsGetPaged$Params,
  ): Promise<PaginatedListOfOrchardCommitmentDetailDto> {
    return this.api.invoke(contractCommitmentsGetPaged, params, this.context());
  }

  /**
   * Previews an allocation plan and returns warnings plus the snapshot token to apply (UC-026).
   * @param params - Contract ID and desired allocation pairs.
   * @returns {Promise<AllocationPreviewDto>} Preview with warnings.
   */
  previewAllocation(params: AllocationsPreview$Params): Promise<AllocationPreviewDto> {
    return this.api.invoke(allocationsPreview, params, this.context());
  }

  /**
   * Applies a previewed allocation plan with explicit warning confirmations (UC-026).
   * @param params - Contract ID and apply body.
   * @returns {Promise<AllocationBatchResultDto>} Applied pairs and changed count.
   */
  applyAllocation(params: AllocationsApply$Params): Promise<AllocationBatchResultDto> {
    return this.api.invoke(allocationsApply, params, this.context());
  }

  /**
   * Closes commitment registration of a published supply request so it can be allocated (UC-091).
   * @param id - Supply request UUID.
   * @param rowVersion - Supply request row version.
   * @returns {Promise<SupplyRequestMutationDto>} Updated supply request.
   */
  closeRegistration(id: string, rowVersion: string): Promise<SupplyRequestMutationDto> {
    return this.api.invoke(
      offerResponsesCloseRegistration,
      { id, body: { rowVersion } },
      this.context(),
    );
  }

  /**
   * Reads every quota of a contract with the orchard's answer (UC-027).
   * @param id - Contract UUID.
   * @returns {Promise<ContractAllocationDto[]>} One quota per supply request item and orchard.
   */
  contractAllocations(id: string): Promise<ContractAllocationDto[]> {
    return this.api.invoke(offerResponsesGetContractAllocations, { id }, this.context());
  }

  /**
   * Reads the commitment adjustment requests of a contract (UC-094).
   * @param id - Contract UUID.
   * @returns {Promise<CommitmentAdjustmentDto[]>} Adjustment requests, newest first.
   */
  adjustments(id: string): Promise<CommitmentAdjustmentDto[]> {
    return this.api.invoke(offerResponsesGetAdjustments, { id }, this.context());
  }

  /**
   * Approves or rejects a commitment adjustment request (UC-094).
   * @param id - Adjustment request UUID.
   * @param body - Decision, note and row version.
   * @returns {Promise<CommitmentAdjustmentResultDto>} Decided request.
   */
  decideAdjustment(
    id: string,
    body: AdjustmentDecisionBody,
  ): Promise<CommitmentAdjustmentResultDto> {
    return this.api.invoke(offerResponsesDecideAdjustment, { id, body }, this.context());
  }

  /**
   * Reads one page of delivery lots.
   * @param params - Optional status, item and orchard filters with paging.
   * @returns {Promise<PaginatedListOfDeliveryLotDetailDto>} Delivery lots.
   */
  listDeliveryLots(
    params: DeliveryLotsGetPaged$Params,
  ): Promise<PaginatedListOfDeliveryLotDetailDto> {
    return this.api.invoke(deliveryLotsGetPaged, params, this.context());
  }

  /**
   * Reads one delivery lot with its current row version.
   * @param params - Delivery lot ID.
   * @returns {Promise<DeliveryLotDetailDto>} Delivery lot detail.
   */
  getDeliveryLot(params: DeliveryLotsGetById$Params): Promise<DeliveryLotDetailDto> {
    return this.api.invoke(deliveryLotsGetById, params, this.context());
  }

  /**
   * Records the quality inspection of a delivered lot (UC-028).
   * @param params - Delivery lot ID and inspection body.
   * @returns {Promise<InspectedDeliveryLotDto>} Inspected lot summary.
   */
  inspectDeliveryLot(params: DeliveryLotsInspect$Params): Promise<InspectedDeliveryLotDto> {
    return this.api.invoke(deliveryLotsInspect, params, this.context());
  }
  /**
   * Corrects the inspection result of an inspected lot with a mandatory reason (UC-029 Alt 11.1).
   * @param params - Delivery lot ID and correction body with row version.
   * @returns {Promise<InspectedDeliveryLotDto>} Corrected lot summary.
   */
  correctInspection(
    params: DeliveryLotsCorrectInspection$Params,
  ): Promise<InspectedDeliveryLotDto> {
    return this.api.invoke(deliveryLotsCorrectInspection, params, this.context());
  }

  /**
   * Records the weighed quantity of a lot awaiting receipt (UC-091, AMENDMENT-v0.7 §A2).
   * @param params - Delivery lot ID and receipt body with row version.
   * @returns {Promise<DeliveryLotMutationDto>} Received lot summary.
   */
  receiveDeliveryLot(params: DeliveryLotsReceive$Params): Promise<DeliveryLotMutationDto> {
    return this.api.invoke(deliveryLotsReceive, params, this.context());
  }

  /**
   * Corrects the weighing of a received lot before inspection, with a reason (GBR-136).
   * @param params - Delivery lot ID and correction body with row version.
   * @returns {Promise<DeliveryLotMutationDto>} Received lot summary.
   */
  correctReceipt(params: DeliveryLotsCorrectReceipt$Params): Promise<DeliveryLotMutationDto> {
    return this.api.invoke(deliveryLotsCorrectReceipt, params, this.context());
  }

  /**
   * Lists grade names already used for a variety, as suggestions for contract items (F1 a).
   * @param params - Variety ID.
   * @returns {Promise<string[]>} Grade names, lowest grade order first.
   */
  gradeSuggestions(params: GradeSuggestionsGet$Params): Promise<string[]> {
    return this.api.invoke(gradeSuggestionsGet, params, this.context());
  }

  /**
   * Reads a single request after a change.
   * @param id - Request identifier.
   * @returns {Promise<SupplementaryRequestDetailResponse>} Updated detail.
   */
  getSupplementary(id: string): Promise<SupplementaryRequestDetailResponse> {
    return this.api.invoke(supplementaryRequestsGetById, { id }, this.context());
  }

  /**
   * Corrects an open request without replacing its orchard.
   * @param params - Contract, request and versioned changes.
   * @returns {Promise<void>} Resolves after the correction.
   */
  correctSupplementary(params: SupplementaryRequestsCorrect$Params): Promise<void> {
    return this.api.invoke(supplementaryRequestsCorrect, params, this.context());
  }

  /**
   * Closes one supplementary request.
   * @param params - Contract, request and versioned reason.
   * @returns {Promise<void>} Resolves after closure.
   */
  closeSupplementary(params: SupplementaryRequestsClose$Params): Promise<void> {
    return this.api.invoke(supplementaryRequestsClose, params, this.context());
  }

  /**
   * Issues supplementary delivery requests to orchards for a short contract item (UC-029).
   * @param params - Contract ID, item ID and recipients.
   * @returns {Promise<SupplementaryBatchResultDto>} Created requests.
   */
  createSupplementaryRequests(
    params: SupplementaryRequestsCreate$Params,
  ): Promise<SupplementaryBatchResultDto> {
    return this.api.invoke(supplementaryRequestsCreate, params, this.context());
  }

  /**
   * Reads one page of supplementary requests visible to the cooperative.
   * @param params - Paging.
   * @returns {Promise<PaginatedListOfSupplementaryRequestDetailDto>} Supplementary requests.
   */
  listSupplementaryRequests(
    params: SupplementaryRequestsGetPaged$Params,
  ): Promise<PaginatedListOfSupplementaryRequestDetailDto> {
    return this.api.invoke(supplementaryRequestsGetPaged, params, this.context());
  }

  /**
   * Reads the per-item fulfillment summary of a contract (UC-030).
   * @param params - Contract ID and optional item filter.
   * @returns {Promise<FulfillmentSummaryDto>} Fulfillment summary.
   */
  fulfillmentSummary(params: FulfillmentGetSummary$Params): Promise<FulfillmentSummaryDto> {
    return this.api.invoke(fulfillmentGetSummary, params, this.context());
  }

  /**
   * Reads one page of per-orchard fulfillment contributions (UC-032).
   * @param params - Contract ID, optional filters and paging.
   * @returns {Promise<PaginatedListOfContractFulfillmentContributionDto>} Contributions.
   */
  fulfillmentContributions(
    params: FulfillmentGetContributions$Params,
  ): Promise<PaginatedListOfContractFulfillmentContributionDto> {
    return this.api.invoke(fulfillmentGetContributions, params, this.context());
  }

  /**
   * Loads the catalogs and member orchards used to label contract rows.
   * @returns {Promise<ContractLookups>} Lookup options keyed by ID.
   */
  async lookups(): Promise<ContractLookups> {
    const context = this.context();
    const [units, fruitTypes, varieties, orchards] = await Promise.all([
      collectPages((PageNumber) =>
        this.api.invoke(unitsGetPaged, { PageNumber, PageSize: LOOKUP_PAGE_SIZE }, context),
      ),
      collectPages((PageNumber) =>
        this.api.invoke(fruitTypesGetPaged, { PageNumber, PageSize: LOOKUP_PAGE_SIZE }, context),
      ),
      collectPages((PageNumber) =>
        this.api.invoke(varietiesGetPaged, { PageNumber, PageSize: LOOKUP_PAGE_SIZE }, context),
      ),
      collectPages((PageNumber) =>
        this.api.invoke(
          memberOrchardsGetPaged,
          { PageNumber, PageSize: LOOKUP_PAGE_SIZE },
          context,
        ),
      ),
    ]);
    const option = (id: string, label: string, active: boolean, parentId?: string): LookupOption =>
      parentId === undefined ? { id, label, active } : { id, label, active, parentId };
    return {
      units: units.map((u) => ({
        ...option(u.id, `${u.name} (${u.code})`, u.status === 'Active'),
        shortLabel: u.code,
      })),
      fruitTypes: fruitTypes.map((f) => option(f.id, f.name, f.status === 'Active')),
      varieties: varieties.map((v) => option(v.id, v.name, v.status === 'Active', v.fruitTypeId)),
      orchards: orchards.map((o) => option(o.id, o.orchardName, o.status === 'Active')),
    };
  }
}
