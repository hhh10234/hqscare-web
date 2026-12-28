import { API_ERROR_CODES } from '../api-error-codes';
/**
 * Centralized HTTP error constants and partial mappings from backend error codes and HTTP statuses to English text translation keys.
 * Used for typed partial lookups and localized error message resolution.
 */

/**
 * Bounded constants for the 14 OpenAPI-documented `CareTask.PhotoAttachment.*` wire error codes
 * awaiting catalog export in `x-error-catalog` (`openapi/openapi.json`).
 */
export const CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES = {
  AnimatedImagesNotAllowed: 'CareTask.PhotoAttachment.AnimatedImagesNotAllowed',
  DecodeFailed: 'CareTask.PhotoAttachment.DecodeFailed',
  DecodeTimeout: 'CareTask.PhotoAttachment.DecodeTimeout',
  DimensionsExceeded: 'CareTask.PhotoAttachment.DimensionsExceeded',
  IdempotencyKeyPayloadMismatch: 'CareTask.PhotoAttachment.IdempotencyKeyPayloadMismatch',
  InvalidAttachment: 'CareTask.PhotoAttachment.InvalidAttachment',
  InvalidBinaryFormat: 'CareTask.PhotoAttachment.InvalidBinaryFormat',
  InvalidImageEnvelope: 'CareTask.PhotoAttachment.InvalidImageEnvelope',
  LeaseExpired: 'CareTask.PhotoAttachment.LeaseExpired',
  LeaseFencedOut: 'CareTask.PhotoAttachment.LeaseFencedOut',
  ReusedHistoricPhoto: 'CareTask.PhotoAttachment.ReusedHistoricPhoto',
  StagingQuotaExceeded: 'CareTask.PhotoAttachment.StagingQuotaExceeded',
  UnexpectedMultipartSection: 'CareTask.PhotoAttachment.UnexpectedMultipartSection',
  UploadInProgress: 'CareTask.PhotoAttachment.UploadInProgress',
} as const;

const REQUIRED_FIELD_MESSAGE = 'This field is required.';
const STATUS_ALREADY_CHANGED_MESSAGE = 'The status has already changed. Reload the record.';
const VALUE_TOO_LONG_MESSAGE = 'This value is too long.';
const POSITIVE_QUANTITY_MESSAGE = 'Enter a positive quantity with at most four decimal places.';
const OUTPUT_REASON_LENGTH_MESSAGE = 'Enter a reason of at most 500 characters.';
const INVALID_LIST_FILTERS_MESSAGE = 'Invalid list filters. Reset the filters and try again.';
const RELOAD_RECORD_MESSAGE = 'Reload the record before saving again.';
const RESOURCE_NOT_FOUND_MESSAGE = 'Requested resource not found.';
const NAME_ALREADY_IN_USE_MESSAGE = 'This name is already in use.';
const INPUT_REASON_LENGTH_MESSAGE = 'Enter a reason with at most 500 characters.';
const NONNEGATIVE_QUANTITY_MESSAGE =
  'Enter a nonnegative quantity with at most four decimal places.';
const ACCOUNT_WITHOUT_ORCHARD_MESSAGE =
  'Your account is not linked to any member orchard yet. Please contact the cooperative.';
const RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE =
  'Choose both deadlines; the response deadline cannot be after the delivery deadline.';
const CODE_ALREADY_IN_USE_MESSAGE = 'This code is already in use.';
const GRADE_LIST_CHANGED_MESSAGE =
  'The grade list has changed. It has been reloaded; please check again.';
const TOO_MANY_REQUESTS_MESSAGE =
  'System is busy due to too many requests. Please try again later.';
const INVALID_EVIDENCE_CONTENT_MESSAGE =
  'Complete the required evidence fields and check their values.';
const NO_CHANGES_MESSAGE = 'Nothing was changed. Edit at least one value before saving.';
const INVALID_CARE_TASK_VERSION_MESSAGE =
  'Care task version token is invalid. Reload the latest data.';
const INVALID_REVIEW_VERSION_MESSAGE = 'The reviewed version is invalid. Reload the current state.';
const ATTACHMENT_CONFLICT_MESSAGE = 'An attached document changed or expired. Attach it again.';
const EXPIRY_BEFORE_SIGNING_MESSAGE = 'The expiry date cannot be before the signing date.';
const INVALID_REGISTRATION_PERIOD_MESSAGE = 'Registration must start on or before its deadline.';
const FORBIDDEN_MESSAGE = 'You do not have permission to perform this action.';
const FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE = 'Attach at least one final delivery receipt.';
const SHIPMENT_INVALID_MESSAGE =
  'Enter the shipment details and a quantity above zero for at least one lot.';
const SCHEDULE_DEADLINE_MESSAGE =
  'Tranche deadlines must follow each other and end by the delivery deadline of the item.';
const PAYMENT_INVALID_MESSAGE =
  'Enter a payment date from the issue date up to today and a reference of at most 100 characters.';
const ALLOCATION_ROW_COUNT_MESSAGE = 'Select between one and 100 allocation rows.';

/**
 * Partial mapping from backend error codes to standard English text translation keys.
 */
export const BACKEND_ERROR_MESSAGES: Readonly<Partial<Record<string, string>>> = {
  [API_ERROR_CODES.CropSeason_EditFieldsLocked]:
    'Season setup is locked. Only the name can be changed.',
  [API_ERROR_CODES.CropSeason_CancelDependenciesExist]:
    'Seasons with related records cannot be cancelled.',
  [API_ERROR_CODES.VarietyLifecycle_DraftDeletionNotAllowed]:
    'Only unreferenced drafts can be deleted.',
  [API_ERROR_CODES.Finding_AlreadyCancelled]: 'This finding has already been cancelled.',
  [API_ERROR_CODES.Finding_CancelHasTasks]:
    'A finding with linked corrective tasks cannot be cancelled.',
  [API_ERROR_CODES.Inspection_LinkedFieldsLocked]:
    'A finding is linked. Reload to correct notes only.',
  [API_ERROR_CODES.InputCampaign_CancellationNotAllowed]:
    'Only open or registration-closed purchase rounds without purchase activity can be cancelled.',
  [API_ERROR_CODES.ProductUnit_InvalidConfiguration]: 'The product unit configuration is invalid.',
  [API_ERROR_CODES.ProductUnit_Inactive]:
    'The product or unit is inactive. Select an active product and unit.',
  [API_ERROR_CODES.ProductUnit_InUse]:
    'This product and unit link is in use and cannot be changed.',
  [API_ERROR_CODES.InventoryItem_ReceiptCorrectionLocked]:
    'This receipt cannot be corrected again or its stock history prevents a price change.',
  [API_ERROR_CODES.InventoryItem_ReceiptNotFound]: 'The stock receipt was not found.',
  [API_ERROR_CODES.SupplementaryRequest_EditHasDeliveries]:
    'This request has delivery lots and can no longer be edited.',
  [API_ERROR_CODES.WorkerPortal_TaskAlreadyAssigned]:
    'This task is already assigned. Contact the orchard owner to check your access.',
  [API_ERROR_CODES.SeasonOperation_Conflict]:
    'The season operation conflicts with the current record.',
  [API_ERROR_CODES.SeasonOperation_Missing]: 'The season record is unavailable.',
  [API_ERROR_CODES.SeasonOperation_Input_Invalid]: 'Check the season operation details.',
  [API_ERROR_CODES.DeliveryHold_Active]: 'An active safety hold prevents delivery.',
  [API_ERROR_CODES.DeliveryHold_Conflict]:
    'The safety hold decision conflicts with the current record.',
  [API_ERROR_CODES.DeliveryHold_NotFound]: 'The safety hold is not available.',
  [API_ERROR_CODES.DeliveryHold_Decision_Invalid]: 'A decision must place or release one hold.',
  [API_ERROR_CODES.DeliveryHold_Field_Required]: 'A safety hold identifier is required.',
  [API_ERROR_CODES.DeliveryLot_PhiViolation]: 'This delivery lot violates PHI.',
  [API_ERROR_CODES.DeliveryLot_PhiEvidenceInsufficient]:
    'PHI evidence is insufficient for this delivery lot.',
  [API_ERROR_CODES.CarePlanAdjustment_PhiShorteningForbidden]:
    'PHI cannot be shortened by a care plan adjustment.',
  [API_ERROR_CODES.CarePlanAdjustment_PhiEvidenceInsufficient]:
    'PHI evidence is insufficient for this care plan adjustment.',
  [API_ERROR_CODES.CareTask_VerificationDateOutOfRange]:
    'The verification date would put the next occurrence outside the supported calendar.',
  [API_ERROR_CODES.CareTask_NextOccurrenceDateOutOfRange]:
    'The saved recurrence places the next occurrence or its due window outside the supported calendar.',
  [API_ERROR_CODES.CropSeason_CarePlanDateOutOfRange]:
    'The proposed care plan or review would produce a date outside the supported calendar.',
  [API_ERROR_CODES.CropSeason_CarePlanOccurrenceDateOutOfRange]:
    'The saved care plan occurrence prevents this adjustment because the resulting date is outside the supported calendar.',
  [API_ERROR_CODES.ProtocolCompliance_PeriodEnd_BeforeStart]:
    'Report end date must be on or after the start date.',
  [API_ERROR_CODES.PhiEvidence_ApplicationAlreadyRecorded]:
    'Evidence for this application is already recorded.',
  [API_ERROR_CODES.PhiEvidence_InvalidContent]: INVALID_EVIDENCE_CONTENT_MESSAGE,
  [API_ERROR_CODES.PhiEvidence_Content_Invalid]: INVALID_EVIDENCE_CONTENT_MESSAGE,
  [API_ERROR_CODES.PhiEvidence_Review_Invalid]:
    'Choose a decision for the current evidence revision.',
  [API_ERROR_CODES.PhiEvidence_RowVersion_Invalid]:
    'Reload the current evidence before saving a correction.',
  [API_ERROR_CODES.PhiEvidence_NotFound]: 'The evidence record was not found.',
  [API_ERROR_CODES.PhiEvidence_SelfReviewForbidden]: 'You cannot review evidence you submitted.',
  // FE-02 output contract fulfillment (UC-023 to UC-032).
  [API_ERROR_CODES.MemberOrchard_NotAvailableForSupply]:
    'The orchard or its owner account is inactive, so nobody can answer. Choose another orchard.',
  [API_ERROR_CODES.OrchardSupplyRequest_CodeAlreadyExists]: 'This request code is already in use.',
  [API_ERROR_CODES.DeliveryLot_CodeAlreadyExists]:
    'This lot code is already in use. Enter another code.',
  [API_ERROR_CODES.OutputContract_CodeAlreadyExists]: 'This contract code is already in use.',
  [API_ERROR_CODES.OutputContract_NotFound]: 'The output contract was not found.',
  [API_ERROR_CODES.OutputContract_ContractAlreadyCompleted]:
    'This contract is already completed and can no longer change.',
  [API_ERROR_CODES.OutputContract_ExpiryDatePrecedesSigning]: EXPIRY_BEFORE_SIGNING_MESSAGE,
  [API_ERROR_CODES.OutputContract_ExpiryDate_PrecedesSigning]: EXPIRY_BEFORE_SIGNING_MESSAGE,
  [API_ERROR_CODES.OutputContract_DeliveryDeadline_InPast]:
    'Choose a delivery deadline from today onward.',
  [API_ERROR_CODES.OutputContract_Items_Required]: 'Add at least one contract item.',
  [API_ERROR_CODES.OutputContract_Items_RequiredField]: 'Complete every contract item row.',
  [API_ERROR_CODES.OutputContract_Items_InvalidValue]: 'A contract item has an invalid value.',
  [API_ERROR_CODES.OutputContract_UploadRowVersions_InvalidValue]: ATTACHMENT_CONFLICT_MESSAGE,
  [API_ERROR_CODES.ContractItem_NotFound]: 'The contract item was not found.',
  [API_ERROR_CODES.OutputContract_ContractCompletionConditionsNotMet]:
    'The contract cannot be completed yet: every item must be shipped in full and no lot may await inspection.',
  [API_ERROR_CODES.OutputContract_FinalHandoverDocumentRequired]:
    FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE,
  [API_ERROR_CODES.OutputContract_FinalUploadIds_Required]: FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE,
  [API_ERROR_CODES.OutputContract_SigningDate_InFuture]: 'The signing date cannot be after today.',
  [API_ERROR_CODES.OutputContract_DeliveryDeadline_ExceedsExpiry]:
    'The delivery deadline cannot be after the contract expires.',
  [API_ERROR_CODES.SupplementaryRequest_DeliveryDeadline_ExceedsExpiry]:
    'The delivery deadline cannot be after the contract expires.',
  [API_ERROR_CODES.OutputContract_Items_UnitNotMass]: 'Choose kg, quintal or tonne.',
  [API_ERROR_CODES.OutputContract_HandoverDate_BeforeSigning]:
    'The handover date cannot be before the signing date.',
  [API_ERROR_CODES.ContractItem_ScheduleDeadlineInPast]:
    'A new delivery cannot be due before today.',
  [API_ERROR_CODES.SupplyRequestItem_DeliveryDeadlineExceedsContract]:
    'The delivery deadline of an item cannot be after its deadline in the contract.',
  [API_ERROR_CODES.DeliveryLot_DeliveryDate_InFuture]: 'The delivery date cannot be after today.',
  [API_ERROR_CODES.OutputContract_HandoverDate_InFuture]:
    'The handover date cannot be in the future.',
  // FE-02 contract closure (AMENDMENT-v0.5 §1).
  [API_ERROR_CODES.OutputContract_ContractNotOpen]:
    'This contract has been closed short or cancelled and can no longer change.',
  [API_ERROR_CODES.OutputContract_DeliveryLotAwaitingInspection]:
    'A delivery lot is still awaiting inspection. Inspect it before closing the contract.',
  [API_ERROR_CODES.OutputContract_ContractHasDeliveryLots]:
    'This contract already has delivery lots. Close it short instead of cancelling.',
  [API_ERROR_CODES.OutputContract_Reason_Required]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.OutputContract_Reason_TooLong]: OUTPUT_REASON_LENGTH_MESSAGE,
  // Shipments to the buyer, returns and delivery schedule (UC-095, UC-096, UC-101).
  [API_ERROR_CODES.BuyerShipment_AboveTolerance]:
    'This shipment takes an item above the contract quantity and its tolerance. Confirm to continue.',
  [API_ERROR_CODES.BuyerShipment_CodeAlreadyExists]:
    'This shipment code is already used in this contract.',
  [API_ERROR_CODES.BuyerShipment_DateInvalid]:
    'The date cannot be in the future, and a return cannot be earlier than its shipment.',
  [API_ERROR_CODES.BuyerShipment_ExceedsUnshipped]:
    'The quantity is above what is still in stock from this lot. Reload and enter it again.',
  [API_ERROR_CODES.BuyerShipment_LinesInvalid]: SHIPMENT_INVALID_MESSAGE,
  [API_ERROR_CODES.BuyerShipment_Shipment_InvalidValue]: SHIPMENT_INVALID_MESSAGE,
  [API_ERROR_CODES.BuyerShipment_Return_InvalidValue]: SHIPMENT_INVALID_MESSAGE,
  [API_ERROR_CODES.BuyerShipment_NotFound]: 'The shipment was not found.',
  [API_ERROR_CODES.BuyerShipment_ReturnExceedsShipped]:
    'The returned quantity is above what is left of this shipment line.',
  [API_ERROR_CODES.BuyerShipment_ReturnPeriodEnded]:
    'Returns can only be recorded within 30 days after the contract ended.',
  [API_ERROR_CODES.ContractItem_ScheduleQuantityMismatch]:
    'The tranche quantities must add up to the required quantity.',
  [API_ERROR_CODES.ContractItem_ScheduleDeadlineInvalid]: SCHEDULE_DEADLINE_MESSAGE,
  [API_ERROR_CODES.ContractItem_TrancheLocked]:
    'A tranche that is already shipped in full cannot be changed.',
  [API_ERROR_CODES.OutputContract_DeliverySchedule_InvalidValue]:
    'Enter a quantity and a deadline for every tranche.',
  [API_ERROR_CODES.OutputContract_PenaltyTerms_TooLong]:
    'Enter penalty terms of at most 2000 characters.',
  [API_ERROR_CODES.DeliveryLot_AcceptedBelowShipped]:
    'The accepted quantity cannot be lower than what was already shipped to the buyer.',
  // Settlement with member orchards (UC-097 to UC-099).
  [API_ERROR_CODES.SettlementStatement_ContractNotEnded]:
    'Statements can only be prepared after the contract is completed or closed short.',
  [API_ERROR_CODES.SettlementStatement_LotsPending]:
    'A delivery lot still awaits receipt or inspection. Finish it before preparing statements.',
  [API_ERROR_CODES.SettlementStatement_ShipmentsMissing]:
    'This contract ended before shipments were recorded, so the quantity sold per orchard is unknown.',
  [API_ERROR_CODES.SettlementStatement_PriceMissing]:
    'A supply request item has no member purchase price, so its orchards cannot be settled.',
  [API_ERROR_CODES.SettlementStatement_NothingToSettle]:
    'There is nothing new to settle: every orchard already has a statement.',
  [API_ERROR_CODES.SettlementStatement_InvalidStatus]:
    'The status of this statement has changed. The list was reloaded.',
  [API_ERROR_CODES.SettlementStatement_DraftOutdated]:
    'The figures changed after this draft was prepared. Prepare the statements again.',
  [API_ERROR_CODES.SettlementStatement_InputAlreadyDeducted]:
    'An input advance is already deducted in another statement. Prepare the statements again.',
  [API_ERROR_CODES.SettlementStatement_DeductionInvalid]:
    'Enter a description and a whole VND amount above zero for every deduction.',
  [API_ERROR_CODES.SettlementStatement_NotConfirmed]:
    'Payment can only be recorded after the orchard has confirmed the statement.',
  [API_ERROR_CODES.SettlementStatement_NotFound]: 'The settlement statement was not found.',
  [API_ERROR_CODES.SettlementStatement_PaymentInvalid]: PAYMENT_INVALID_MESSAGE,
  [API_ERROR_CODES.SettlementStatement_Payment_InvalidValue]: PAYMENT_INVALID_MESSAGE,
  [API_ERROR_CODES.SettlementStatement_ReasonRequired]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.SettlementStatement_ReturnNotSettled]:
    'The buyer returned goods after this statement was issued. Cancel it and prepare a new one before paying.',
  [API_ERROR_CODES.SettlementStatement_Input_InvalidValue]:
    'The statement data is not valid. Reload the page and try again.',
  // Expected yield and supply capacity (UC-100).
  [API_ERROR_CODES.CropSeason_ExpectedYieldInvalid]:
    'Enter the expected yield together with the harvest start and end dates.',
  [API_ERROR_CODES.OutputCommitment_AboveExpectedYield]:
    'Your commitments would be above the expected yield still available. Confirm to continue.',
  [API_ERROR_CODES.SupplyCapacity_Filter_InvalidValue]:
    'Choose a fruit type and a period of at most 24 months.',
  [API_ERROR_CODES.SupplyRequestItem_ServiceFeeInvalid]:
    'Enter a fee from 0 up to the member purchase price, with at most two decimals.',
  // FE-02 changes after publishing (AMENDMENT-v0.5 §2–§6).
  [API_ERROR_CODES.OutputContract_NoChanges]:
    'Nothing was changed. Edit the contract or attach an appendix before saving.',
  [API_ERROR_CODES.ContractItem_InUse]:
    'This item is already used by a supply request. Its fruit type, variety and unit cannot change, it cannot be removed, and its deadline cannot be earlier than the request.',
  [API_ERROR_CODES.ContractItem_RequiredBelowAccepted]:
    'The required quantity cannot be lower than the quantity already accepted.',
  [API_ERROR_CODES.OrchardSupplyRequest_AlreadyClosed]:
    'This supply request has already been closed.',
  [API_ERROR_CODES.OrchardSupplyRequest_NoChanges]: NO_CHANGES_MESSAGE,
  [API_ERROR_CODES.OrchardSupplyRequest_Reason_Required]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.OrchardSupplyRequest_Reason_TooLong]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.SupplyRequestItem_HasActiveCommitments]:
    'Orchards have already committed to this item. You can only extend the response deadline or raise the quantity.',
  [API_ERROR_CODES.SupplyRequestItem_MemberPurchasePriceInvalid]:
    'Enter a member purchase price greater than 0, with at most two decimals.',
  [API_ERROR_CODES.SupplyRequestItem_MemberPurchasePriceRequired]:
    'Enter the member purchase price for every item before publishing.',
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadlineInPast]:
    'The new response deadline cannot be in the past.',
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadlineNotExtended]:
    'The response deadline can only be extended.',
  [API_ERROR_CODES.OutputCommitment_SupplyRequestClosed]:
    'This supply request is closed. Commitments can no longer change.',
  [API_ERROR_CODES.ContractAllocation_BelowDeliveredQuantity]:
    'The allocation cannot be lower than what the orchard has already supplied: the accepted quantity of inspected lots plus lots awaiting inspection.',
  [API_ERROR_CODES.DeliveryLot_AllocationExceededConfirmationRequired]:
    'This delivery exceeds the orchard allocation. Confirm to continue.',
  [API_ERROR_CODES.OutputCommitment_TermsChanged]:
    'The terms have just changed. The page was reloaded; review them and submit again.',
  [API_ERROR_CODES.OutputCommitment_NoReconfirmationNeeded]:
    'This commitment already follows the latest terms.',
  [API_ERROR_CODES.DeliveryLot_TermsReconfirmationRequired]:
    'Reconfirm the commitment under the new terms before delivering.',
  [API_ERROR_CODES.DeliveryLot_ExceedsHarvestRemaining]:
    'This is more than what is left of the harvest record. The orchard must correct the harvest record first.',
  [API_ERROR_CODES.DeliveryLot_HarvestUnitMismatch]:
    'This item is not measured in kg, quintal or tonne, so it cannot be delivered from a harvest record. Ask the cooperative.',
  [API_ERROR_CODES.HarvestRecord_BelowDeliveredQuantity]:
    'The harvest cannot be reduced below what has already been delivered from it.',
  [API_ERROR_CODES.DeliveryLot_NotDelivered]:
    'This lot has already been received or is no longer awaiting receipt.',
  [API_ERROR_CODES.DeliveryLot_NotReceived]: 'This lot is not weighed and awaiting inspection.',
  [API_ERROR_CODES.DeliveryLot_ReceivedQuantityInvalid]:
    'Enter a quantity greater than zero with at most four decimal places.',
  [API_ERROR_CODES.DeliveryLot_WeighingNoteRequired]:
    'The weighed quantity differs from the declared one by more than 5%; explain why.',
  [API_ERROR_CODES.DeliveryLot_ReceiptDisputeReasonRequired]: 'Enter why you dispute the weighing.',
  [API_ERROR_CODES.DeliveryLot_ReceiptTextTooLong]: 'Enter at most 500 characters.',
  [API_ERROR_CODES.DeliveryLot_RejectionDispositionRequired]:
    'The three parts must add up to the rejected quantity.',
  [API_ERROR_CODES.DeliveryLot_DestructionReasonRequired]: 'Enter why the fruit is destroyed.',
  [API_ERROR_CODES.DeliveryLot_DowngradedPriceMissing]:
    'This item has no substandard purchase price.',
  [API_ERROR_CODES.ContractAllocation_RegistrationOpen]:
    'Close registration for this supply request before allocating.',
  [API_ERROR_CODES.OrchardSupplyRequest_RegistrationAlreadyClosed]:
    'Registration for this supply request is already closed.',
  [API_ERROR_CODES.ContractAllocation_ResponseNotPending]:
    'This offer is no longer waiting for your answer.',
  [API_ERROR_CODES.ContractAllocation_ResponsePeriodEnded]:
    'The time to answer this offer has ended.',
  [API_ERROR_CODES.ContractAllocation_DeclineReasonRequired]:
    'Enter why you decline, in at most 500 characters.',
  [API_ERROR_CODES.ContractAllocation_Response_InvalidValue]:
    'The answer is not valid. Reload the page and try again.',
  [API_ERROR_CODES.DeliveryLot_AllocationNotAccepted]:
    'Accept your allocation before recording a delivery.',
  [API_ERROR_CODES.DeliveryLot_SupplementaryNotAccepted]:
    'Accept the supplementary request before delivering against it.',
  [API_ERROR_CODES.OutputCommitment_RegistrationClosed]:
    'Registration is closed; the committed quantity can no longer change here.',
  [API_ERROR_CODES.OutputCommitment_AllocationAccepted]:
    'You accepted an allocation; send an adjustment request instead.',
  [API_ERROR_CODES.CommitmentAdjustment_NoAcceptedAllocation]:
    'Only a commitment with an accepted allocation can request an adjustment.',
  [API_ERROR_CODES.CommitmentAdjustment_InvalidQuantity]:
    'Enter a quantity lower than the current commitment, with at most four decimals.',
  [API_ERROR_CODES.CommitmentAdjustment_BelowDelivered]:
    'The new quantity cannot be lower than what has been delivered.',
  [API_ERROR_CODES.CommitmentAdjustment_PendingExists]:
    'This commitment already has an adjustment request waiting for a decision.',
  [API_ERROR_CODES.CommitmentAdjustment_NotPending]:
    'This adjustment request has already been decided.',
  [API_ERROR_CODES.CommitmentAdjustment_TextRequired]: 'Enter a reason of at most 500 characters.',
  [API_ERROR_CODES.CommitmentAdjustment_NotFound]: 'The adjustment request was not found.',
  [API_ERROR_CODES.CommitmentAdjustment_Input_InvalidValue]:
    'The adjustment data is not valid. Reload the page and try again.',
  [API_ERROR_CODES.SupplyRequestItem_DowngradedPriceInvalid]:
    'Enter a positive price lower than the member purchase price, with at most two decimals.',
  [API_ERROR_CODES.DeliveryLot_DeliveryTripReferenceTooLong]:
    'Enter a trip code of at most 50 characters.',
  [API_ERROR_CODES.DeliveryLot_NoChanges]: NO_CHANGES_MESSAGE,
  [API_ERROR_CODES.DeliveryLot_NotEditable]:
    'This lot has already been inspected or cancelled and can no longer change.',
  [API_ERROR_CODES.DeliveryLot_NotInspected]:
    'Only an inspected lot can have its result corrected.',
  [API_ERROR_CODES.DeliveryLot_Reason_Required]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.DeliveryLot_Reason_TooLong]: OUTPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.Attachment_UnsupportedFileType]:
    'Only PDF, JPEG, PNG, DOCX and XLSX files are accepted.',
  [API_ERROR_CODES.Attachment_InvalidFileContent]:
    'The file content is empty or does not match its type.',
  [API_ERROR_CODES.Attachment_AlreadyRemoved]: 'This file was already taken out.',
  [API_ERROR_CODES.Attachment_RemovalNotAllowed]:
    'Handover records and payment receipts cannot be taken out.',
  [API_ERROR_CODES.Attachment_UploadExpired]: 'An attached document expired. Attach it again.',
  [API_ERROR_CODES.Attachment_UploadNotFound]: 'An attached document is no longer available.',
  [API_ERROR_CODES.Attachment_UploadConflict]: ATTACHMENT_CONFLICT_MESSAGE,
  [API_ERROR_CODES.OrchardSupplyRequest_NotFound]: 'The supply request was not found.',
  [API_ERROR_CODES.OrchardSupplyRequest_InvalidStatusTransition]:
    'Only draft supply requests can be edited or published.',
  [API_ERROR_CODES.OrchardSupplyRequest_ResponseDeadlineExpired]:
    'The response deadline of this supply request has passed.',
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadlineExceedsDelivery]:
    RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE,
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadline_ExceedsDelivery]:
    RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE,
  [API_ERROR_CODES.SupplyRequestItem_NotFound]: 'The supply request item was not found.',
  [API_ERROR_CODES.OutputCommitment_AlreadyCommitted]:
    'Your orchard already committed to this item. Revise the existing commitment instead.',
  [API_ERROR_CODES.OutputCommitment_AlreadyWithdrawn]: 'This commitment was already withdrawn.',
  [API_ERROR_CODES.OutputCommitment_ResponseDeadlineExpired]:
    'The response deadline has passed; commitments can no longer change.',
  [API_ERROR_CODES.OutputCommitment_NotFound]: 'The commitment was not found.',
  [API_ERROR_CODES.OutputCommitment_QuantityMustBePositive]: POSITIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.OutputCommitment_QuantityPrecisionInvalid]: POSITIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.ContractAllocation_SnapshotStale]:
    'Commitments or allocations changed since the preview. Preview the plan again.',
  [API_ERROR_CODES.ContractAllocation_ConfirmationRequired]:
    'Confirm every warning of the preview before applying.',
  [API_ERROR_CODES.ContractAllocation_NegativeAllocatedQuantity]: NONNEGATIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.ContractAllocation_NotFound]:
    'An orchard or item in the plan does not belong to this contract.',
  [API_ERROR_CODES.ContractAllocation_Pairs_InvalidValue]: 'Each orchard and item may appear once.',
  [API_ERROR_CODES.DeliveryLot_OrchardNotEligibleForDelivery]:
    'Your orchard has no allocation or open supplementary request for this item.',
  [API_ERROR_CODES.DeliveryLot_OriginOrchardMismatch]:
    'The crop season or zone does not belong to your orchard.',
  [API_ERROR_CODES.DeliveryLot_CropSeasonVarietyMismatch]:
    'The crop season grows a different variety from the contract item.',
  [API_ERROR_CODES.DeliveryLot_HarvestRecordMismatch]:
    'The harvest record does not match the crop season and zone.',
  [API_ERROR_CODES.DeliveryLot_SupplementaryRequestMismatch]:
    'The supplementary request does not match your orchard or this item.',
  [API_ERROR_CODES.DeliveryLot_DeliveredQuantityExceedsSupplementaryQuota]:
    'The delivered quantity exceeds the remaining supplementary quantity.',
  [API_ERROR_CODES.DeliveryLot_DeliveredQuantityMustBePositive]: POSITIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.DeliveryLot_ContextResolutionFailed]:
    'The supply item, crop season or zone could not be found.',
  [API_ERROR_CODES.DeliveryLot_NotFound]: 'The delivery lot was not found.',
  [API_ERROR_CODES.DeliveryLot_InvalidStatusForInspection]:
    'This lot was already inspected; inspection results cannot change.',
  [API_ERROR_CODES.DeliveryLot_MassConservationViolation]:
    'Accepted plus rejected must equal the delivered quantity exactly (at most four decimal places).',
  [API_ERROR_CODES.DeliveryLot_QualityResultRequired]:
    'Describe the inspection result (at most 500 characters).',
  [API_ERROR_CODES.DeliveryLot_RejectionReasonRequired]:
    'Enter the rejection reason when part of the lot is rejected.',
  [API_ERROR_CODES.DeliveryLot_DeliveryInformationRequired]:
    'Describe the delivery (at most 1000 characters).',
  [API_ERROR_CODES.SupplementaryRequest_ShortageConditionNotMet]:
    'This item already has enough accepted quantity; no supplementary request is needed.',
  [API_ERROR_CODES.SupplementaryRequest_QuantityExceedsRemaining]:
    'The requested quantities exceed the remaining shortfall of this item.',
  [API_ERROR_CODES.SupplementaryRequest_AdditionalQuantityMustBePositive]:
    'Choose an orchard and a positive quantity with at most four decimal places.',
  [API_ERROR_CODES.SupplementaryRequest_ResponseInformationRequired]:
    'Enter how orchards should respond (at most 500 characters).',
  [API_ERROR_CODES.SupplementaryRequest_NotFound]: 'The supplementary request was not found.',
  [API_ERROR_CODES.SupplementaryRequest_AlreadyClosed]:
    'This supplementary request has already been closed.',
  [API_ERROR_CODES.CampaignItem_AllocationExceedsPurchasedQuantity]:
    'Total allocations cannot exceed the purchased quantity, including unchanged rows.',
  [API_ERROR_CODES.CampaignItem_PurchasedQuantityAndPriceRequired]:
    'Complete every purchase row before reviewing.',
  [API_ERROR_CODES.InputCampaign_CampaignNotReadyForPurchase]:
    'Registration must be closed after the server deadline before confirming a purchase.',
  [API_ERROR_CODES.InputDemand_AllocationBelowHandedOverQuantity]:
    'Allocation cannot be reduced below quantities in created handovers, including those awaiting confirmation.',
  [API_ERROR_CODES.InputCampaign_Allocations_Duplicate]: 'Select each active demand only once.',
  [API_ERROR_CODES.InputCampaign_Allocations_InvalidValue]: 'Select each active demand only once.',
  [API_ERROR_CODES.InputCampaign_Allocations_OutOfRange]: ALLOCATION_ROW_COUNT_MESSAGE,
  [API_ERROR_CODES.InputCampaign_Allocations_Required]: ALLOCATION_ROW_COUNT_MESSAGE,
  [API_ERROR_CODES.InputCampaign_PurchasedQuantity_OutOfRange]: NONNEGATIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.InputDemand_AllocatedQuantity_OutOfRange]: NONNEGATIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.InputCampaign_UnitPrice_OutOfRange]:
    'Enter a nonnegative VND price with at most two decimal places.',
  [API_ERROR_CODES.InputCampaign_SupplierReference_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.InputCampaign_PurchasedQuantity_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.InputDemand_AllocatedQuantity_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.InputCampaign_UnitPrice_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.InputCampaign_SupplierReference_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.InputCampaign_ExpectedDeliveryDate_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.User_Identifier_Required]: 'Username or email is required.',
  [API_ERROR_CODES.User_Identifier_TooShort]: 'Username or email is too short.',
  [API_ERROR_CODES.User_Identifier_TooLong]: 'Username or email is too long.',
  [API_ERROR_CODES.User_Identifier_InvalidFormat]: 'Enter a valid username or email address.',
  [API_ERROR_CODES.User_EmailChangeCooldown]:
    'Please wait before requesting another verification code.',
  [API_ERROR_CODES.User_InvalidEmailChangeCode]: 'The verification code is invalid or has expired.',
  [API_ERROR_CODES.User_Code_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.User_Code_InvalidFormat]: 'Enter the 6-digit code.',
  [API_ERROR_CODES.User_PhoneNumber_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.User_PhoneNumberAlreadyExists]: 'This phone number is already in use.',
  [API_ERROR_CODES.User_OrchardId_Required]: 'Select an orchard.',
  [API_ERROR_CODES.User_CurrentPassword_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.User_InvalidCurrentPassword]: 'The current password is incorrect.',
  [API_ERROR_CODES.User_Reason_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.User_Reason_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.User_RowVersion_Required]: RELOAD_RECORD_MESSAGE,
  [API_ERROR_CODES.User_IdentityVerified_Required]:
    "Confirm that you have verified the owner's identity.",
  [API_ERROR_CODES.User_NotFound]: RESOURCE_NOT_FOUND_MESSAGE,
  [API_ERROR_CODES.User_StatusAlreadySet]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.User_AccountNotLocked]: 'This account is not locked. Reload the record.',
  [API_ERROR_CODES.User_AccountInactive]: 'Activate this account before continuing.',
  [API_ERROR_CODES.User_CannotModifyNonOrchardOwner]:
    'Only orchard owner accounts can be managed here.',
  [API_ERROR_CODES.User_CannotDeactivateSelf]: 'You cannot change the status of your own account.',
  [API_ERROR_CODES.MemberOrchard_AlreadyHasOwner]:
    'This orchard already has an owner. Choose another orchard.',
  [API_ERROR_CODES.MemberOrchard_OrchardInactive]:
    'This orchard is inactive. Choose an active orchard.',
  [API_ERROR_CODES.InputDemand_DemandAlreadySubmitted]:
    'Demand already exists. Load the current demand before editing it.',
  [API_ERROR_CODES.InputDemand_NotFound]:
    'This demand is no longer active. Load the current state.',
  [API_ERROR_CODES.InputDemand_QuantityMustBePositive]: POSITIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.InputDemand_RequestedQuantity_OutOfRange]: POSITIVE_QUANTITY_MESSAGE,
  [API_ERROR_CODES.InputDemand_RequestExceedsOfferedQuantity]:
    'The requested quantity exceeds the available offer. Review your quantity.',
  [API_ERROR_CODES.InputDemand_Reason_Required]: INPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.InputDemand_Reason_TooLong]: INPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.InputDemand_ExpectedVersion_InvalidFormat]: INVALID_REVIEW_VERSION_MESSAGE,
  [API_ERROR_CODES.InputCampaign_NotFound]: 'This purchase round is no longer available.',
  [API_ERROR_CODES.CoordinationDocument_InvalidFile]: 'Choose a PDF, PNG or JPEG file.',
  [API_ERROR_CODES.CoordinationDocument_FileName_InvalidFormat]:
    'Choose a file with a valid name of at most 255 characters.',
  [API_ERROR_CODES.CoordinationDocument_Content_OutOfRange]:
    'Choose a non-empty file no larger than 10 MiB.',
  [API_ERROR_CODES.CoordinationDocument_NotFound]:
    'This supporting document is no longer available.',
  [API_ERROR_CODES.CoordinationDocument_StorageNotConfigured]:
    'Document storage is temporarily unavailable. Please contact support.',
  [API_ERROR_CODES.InputCampaign_RegistrationStartDate_Required]:
    'Choose a valid registration start date.',
  [API_ERROR_CODES.InputCampaign_RegistrationStartDate_OutOfRange]:
    INVALID_REGISTRATION_PERIOD_MESSAGE,
  [API_ERROR_CODES.InputCampaign_InvalidRegistrationPeriod]: INVALID_REGISTRATION_PERIOD_MESSAGE,
  [API_ERROR_CODES.InputCampaign_RegistrationNotStarted]:
    'Registration for this round has not started yet.',
  [API_ERROR_CODES.InputCampaign_CampaignNotOpen]: 'This round is not open for registration.',
  [API_ERROR_CODES.InputCampaign_CampaignAlreadyClosed]: 'Registration for this round has closed.',
  [API_ERROR_CODES.InputCampaign_RegistrationDeadlineExpired]:
    'The registration deadline has passed.',
  [API_ERROR_CODES.InputCampaign_CannotPublishWithoutItemsOrValidDeadline]:
    'Publication requires materials and a deadline after the server business date.',
  [API_ERROR_CODES.InputCampaign_InactiveReference]:
    'A selected reference is inactive. Choose an active product and unit.',
  [API_ERROR_CODES.InputCampaign_Items_Duplicate]: 'Use each input product only once in a round.',
  [API_ERROR_CODES.InputCampaign_ExpectedVersion_InvalidFormat]: INVALID_REVIEW_VERSION_MESSAGE,
  [API_ERROR_CODES.InputCampaign_Reason_Required]: INPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.InputCampaign_Reason_TooLong]: INPUT_REASON_LENGTH_MESSAGE,
  [API_ERROR_CODES.InputProduct_NotFound]: 'This input product is no longer available.',
  [API_ERROR_CODES.InputProduct_Category_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.InputProduct_Status_InvalidValue]: INVALID_LIST_FILTERS_MESSAGE,
  [API_ERROR_CODES.InputProduct_Id_Required]: 'Enter a valid record ID.',
  [API_ERROR_CODES.Common_PageNumber_OutOfRange]: INVALID_LIST_FILTERS_MESSAGE,
  [API_ERROR_CODES.Common_PageSize_OutOfRange]: INVALID_LIST_FILTERS_MESSAGE,
  [API_ERROR_CODES.Common_SearchTerm_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Status_InvalidValue]: INVALID_LIST_FILTERS_MESSAGE,
  [API_ERROR_CODES.FruitType_AlreadyActive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.FruitType_AlreadyInactive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.FruitType_Code_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.FruitType_Code_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.FruitType_CodeAlreadyExists]: CODE_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.FruitType_Description_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.FruitType_Id_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.FruitType_IsActive_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.FruitType_Name_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.FruitType_Name_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.FruitType_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.FruitType_NotFound]: RESOURCE_NOT_FOUND_MESSAGE,
  [API_ERROR_CODES.FruitType_RowVersion_InvalidFormat]: RELOAD_RECORD_MESSAGE,
  [API_ERROR_CODES.FruitType_RowVersion_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Address_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Address_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_AlreadyActive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_AlreadyInactive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_ApproximateArea_OutOfRange]:
    'Enter a non-negative area with at most four decimal places and no loss of precision.',
  [API_ERROR_CODES.MemberOrchard_CodeAlreadyExists]: CODE_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_ContactInformation_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Id_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_IsActive_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_NotFound]: RESOURCE_NOT_FOUND_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_OrchardCode_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_OrchardCode_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_OrchardName_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_OrchardName_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Reason_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_Reason_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_ReasonRequired]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_RowVersion_InvalidFormat]: RELOAD_RECORD_MESSAGE,
  [API_ERROR_CODES.MemberOrchard_RowVersion_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Unit_AlreadyActive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.Unit_AlreadyInactive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.Unit_Code_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Unit_Code_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Unit_CodeAlreadyExists]: CODE_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Unit_Description_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Unit_Id_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Unit_IsActive_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Unit_Name_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Unit_Name_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Unit_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Unit_NotFound]: RESOURCE_NOT_FOUND_MESSAGE,
  [API_ERROR_CODES.Unit_RowVersion_InvalidFormat]: RELOAD_RECORD_MESSAGE,
  [API_ERROR_CODES.Unit_RowVersion_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_AlreadyActive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.Variety_AlreadyInactive]: STATUS_ALREADY_CHANGED_MESSAGE,
  [API_ERROR_CODES.Variety_Code_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_Code_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Variety_CodeAlreadyExists]: CODE_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Variety_Description_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Variety_FruitTypeId_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_Id_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_IsActive_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_Name_Required]: REQUIRED_FIELD_MESSAGE,
  [API_ERROR_CODES.Variety_Name_TooLong]: VALUE_TOO_LONG_MESSAGE,
  [API_ERROR_CODES.Variety_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Variety_NotFound]: RESOURCE_NOT_FOUND_MESSAGE,
  [API_ERROR_CODES.Variety_RowVersion_InvalidFormat]: RELOAD_RECORD_MESSAGE,
  [API_ERROR_CODES.Variety_RowVersion_Required]: REQUIRED_FIELD_MESSAGE,
  'Auth.Unauthorized': 'Unauthorized request.',
  'Auth.Forbidden': FORBIDDEN_MESSAGE,
  'Auth.RefreshTokenReused': 'Refresh token was reused.',
  'Auth.InvalidRefreshToken': 'Refresh token is invalid or expired.',
  'Auth.RefreshToken.Required': 'Refresh token is required.',
  'Auth.InvalidPasswordResetCode': 'The reset code is invalid or has expired.',
  'Auth.PasswordResetCode.Required': 'Password reset code is required.',
  'Auth.PasswordResetCode.InvalidFormat': 'Password reset code format is invalid.',
  'User.InvalidCredentials': 'Username or password is incorrect.',
  'User.AccountLocked': 'Your account has been locked. Please contact administrator.',
  'User.AccountLockedTemporarily':
    'Account is temporarily locked due to multiple failed login attempts. Please try again later.',
  [API_ERROR_CODES.MemberOrchard_TargetOwnerId_Required]: 'Select an owner account.',
  [API_ERROR_CODES.MemberOrchard_OwnerInactive]:
    'This owner account is inactive. Select another owner.',
  [API_ERROR_CODES.MemberOrchard_OwnerAlreadyAssigned]:
    'This owner already has an orchard. Select another owner.',
  [API_ERROR_CODES.Common_UniqueConstraintViolation]:
    'Data conflict. Refresh the data and review your selection before trying again.',
  'User.UsernameAlreadyExists': 'This username is already in use.',
  'User.Username.Required': 'Username is required.',
  'User.Username.InvalidFormat': 'Invalid username format.',
  'User.Username.TooShort': 'Username is too short.',
  'User.Username.TooLong': 'Username is too long.',
  'User.EmailAlreadyExists': 'This email is already in use.',
  'User.Email.Required': 'Email is required.',
  'User.Email.InvalidFormat': 'Invalid email format.',
  'User.Email.TooLong': 'Email is too long.',
  'User.Password.Required': 'Password is required.',
  'User.Password.TooShort': 'Password is too short.',
  'User.Password.MissingUppercase': 'Password must contain at least one uppercase letter.',
  'User.Password.MissingLowercase': 'Password must contain at least one lowercase letter.',
  'User.Password.MissingDigit': 'Password must contain at least one digit.',
  'User.Password.MissingSpecialChar': 'Password must contain at least one special character.',
  'User.NewPassword.Required': 'New password is required.',
  'User.NewPassword.TooShort': 'New password is too short.',
  'User.NewPassword.MissingUppercase': 'New password must contain at least one uppercase letter.',
  'User.NewPassword.MissingLowercase': 'New password must contain at least one lowercase letter.',
  'User.NewPassword.MissingDigit': 'New password must contain at least one digit.',
  'User.NewPassword.MissingSpecialChar':
    'New password must contain at least one special character.',
  'User.NewPassword.SameAsCurrent': 'New password cannot be the same as the current password.',
  'User.FullName.Required': 'Full name is required.',
  'User.FullName.TooLong': 'Full name is too long.',
  'User.PhoneNumber.TooLong': 'Phone number is too long.',
  'User.PhoneNumber.InvalidFormat': 'Invalid phone number format.',
  'Common.ConcurrencyConflict': 'Concurrency conflict. Please try again.',
  [API_ERROR_CODES.PlantingRow_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Zone_NameAlreadyExists]: NAME_ALREADY_IN_USE_MESSAGE,
  [API_ERROR_CODES.Zone_ZoneCodeAllocationFailed]:
    'Failed to allocate a unique zone code. Please try saving again.',
  'Common.UnexpectedError': 'An unexpected system error occurred.',
  'Common.TooManyRequests': TOO_MANY_REQUESTS_MESSAGE,
  'Common.EndpointNotFound': 'API endpoint not found.',
  'Common.MethodNotAllowed': 'HTTP method not allowed.',
  'Common.UnsupportedMediaType': 'Unsupported media type.',
  'Common.ValidationFailed': 'Submitted data is invalid.',
  'Common.InvalidJsonFormat': 'Invalid JSON format.',
  'Common.InvalidInputType': 'Invalid input type.',
  'Common.InvalidInput': 'Invalid input data.',
  // CareTask & Worker Portal shared execution/upload error codes (`UC-056`, `UC-059`..`UC-062`).
  [API_ERROR_CODES.CareTask_NotFound]: 'Care task was not found.',
  [API_ERROR_CODES.CareTask_InvalidStatusTransition]:
    'This operation is not allowed in the current care task status.',
  [API_ERROR_CODES.CareTask_RowVersion_Invalid]: INVALID_CARE_TASK_VERSION_MESSAGE,
  [API_ERROR_CODES.CareTask_RowVersion_InvalidFormat]: INVALID_CARE_TASK_VERSION_MESSAGE,
  [API_ERROR_CODES.CareTask_RowVersion_Required]:
    'Care task version token is required. Reload the latest data.',
  [API_ERROR_CODES.CareTask_FileSource_Required]: 'Select a valid image file to upload.',
  [API_ERROR_CODES.CareTask_CompletionNotes_MaxLength]:
    'Completion notes must not exceed 500 characters.',
  [API_ERROR_CODES.CareTask_OnlyWorkerCanReportCompletion]:
    'Only the worker can upload photos and submit the completion report.',
  [API_ERROR_CODES.CareTask_CompletionReportRequired]:
    'A completion report with photo evidence is required.',
  [API_ERROR_CODES.CareTask_PhotoAttachmentIds_Required]:
    'Upload at least one completion photo (maximum 10).',
  [API_ERROR_CODES.CareTask_PhotoAttachmentIds_ExceedsLimit]:
    'You can attach at most 10 completion photos.',
  [API_ERROR_CODES.Worker_NotFound]: 'The selected worker was not found in this orchard.',
  // All 48 cataloged `WorkerPortal.*` error codes.
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_Required]: 'Admission receipt ID is required.',
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_TooLong]:
    'Admission receipt ID must not exceed 128 characters.',
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptUnavailable]:
    'This admission receipt ID is invalid, expired, or no longer available.',
  [API_ERROR_CODES.WorkerPortal_AdmissionRequiresExplicitRejoin]:
    'Your previous join attempt requires an explicit rejoin request.',
  [API_ERROR_CODES.WorkerPortal_AdmissionSeatBusy]:
    'The owner-reserved admission seat is currently occupied.',
  [API_ERROR_CODES.WorkerPortal_Body_NotAllowed]: 'This request must not include a request body.',
  [API_ERROR_CODES.WorkerPortal_CommitAmbiguous]:
    'The server commit outcome is ambiguous. Refresh the task and rejoin queue before retrying.',
  [API_ERROR_CODES.WorkerPortal_CompletionRecordNotFound]:
    'No completion report was found for this task.',
  [API_ERROR_CODES.WorkerPortal_CompletionTextField_Invalid]:
    'Selected completion text field is invalid.',
  [API_ERROR_CODES.WorkerPortal_CoordinationUnavailable]:
    'Worker portal coordination lock timed out. No changes were saved; try again.',
  [API_ERROR_CODES.WorkerPortal_CredentialRejected]:
    'Your worker session is invalid or has expired. Open the invitation link again.',
  [API_ERROR_CODES.WorkerPortal_DuplicateField]: 'Duplicate field detected in the request.',
  [API_ERROR_CODES.WorkerPortal_HistoryOrdinal_Invalid]:
    'Completion history entry index is invalid.',
  [API_ERROR_CODES.WorkerPortal_HistoryRowVersion_InvalidFormat]:
    'Completion history version token is invalid. Refresh and try again.',
  [API_ERROR_CODES.WorkerPortal_HistoryRowVersion_Required]:
    'Completion history version token is required. Refresh and try again.',
  [API_ERROR_CODES.WorkerPortal_InvitationNotFound]:
    'No active worker invitation exists for this care task.',
  [API_ERROR_CODES.WorkerPortal_InvitationRejected]:
    'This worker invitation link is invalid, revoked, or no longer active.',
  [API_ERROR_CODES.WorkerPortal_IssueFlag_Invalid]: 'Select a valid issue flag.',
  [API_ERROR_CODES.WorkerPortal_IssueFlag_Required]: 'Issue flag is required.',
  [API_ERROR_CODES.WorkerPortal_JoinIntentMismatch]:
    'Your name or phone number does not match your earlier join attempt. Open a new invitation link.',
  [API_ERROR_CODES.WorkerPortal_Name_MaxLength]: 'Worker name must not exceed 100 characters.',
  [API_ERROR_CODES.WorkerPortal_Name_Required]: 'Worker name is required.',
  [API_ERROR_CODES.WorkerPortal_Note_MaxLength]: 'Progress note must not exceed 1000 characters.',
  [API_ERROR_CODES.WorkerPortal_Note_Required]: 'Progress note is required.',
  [API_ERROR_CODES.WorkerPortal_Page_WindowExceeded]:
    'Requested page offset exceeds the maximum pagination window.',
  [API_ERROR_CODES.WorkerPortal_PageNumber_OutOfRange]: 'Page number is out of range.',
  [API_ERROR_CODES.WorkerPortal_PageSize_OutOfRange]: 'Page size must be between 1 and 100.',
  [API_ERROR_CODES.WorkerPortal_PhoneNumber_MaxLength]:
    'Phone number must not exceed 20 characters.',
  [API_ERROR_CODES.WorkerPortal_PhoneNumber_Required]: 'Phone number is required.',
  [API_ERROR_CODES.WorkerPortal_PhotoAttachmentIds_Duplicate]:
    'Duplicate completion photo attachments are not allowed.',
  [API_ERROR_CODES.WorkerPortal_PhotoAttachmentIds_InvalidItem]:
    'One or more selected photo attachment IDs are invalid.',
  [API_ERROR_CODES.WorkerPortal_PhotoId_Required]: 'Photo ID is required.',
  [API_ERROR_CODES.WorkerPortal_ProjectionUnavailable]:
    'Completion history data is temporarily unavailable. Try again shortly.',
  [API_ERROR_CODES.WorkerPortal_RateLimitUnavailable]:
    'Rate limiting service is temporarily unavailable. Try again shortly.',
  [API_ERROR_CODES.WorkerPortal_RejoinDenied]: 'The orchard owner denied your rejoin request.',
  [API_ERROR_CODES.WorkerPortal_RejoinNotReady]:
    'Your rejoin request is still waiting for orchard owner approval.',
  [API_ERROR_CODES.WorkerPortal_RequestExpired]:
    'This rejoin request has expired. Refresh the queue to check newer requests.',
  [API_ERROR_CODES.WorkerPortal_RequestId_Required]: 'Rejoin request ID is required.',
  [API_ERROR_CODES.WorkerPortal_RequestNotFound]: 'The worker rejoin request was not found.',
  [API_ERROR_CODES.WorkerPortal_RequestNotPending]:
    'This rejoin request is no longer pending approval. Refresh the queue.',
  [API_ERROR_CODES.WorkerPortal_RequestRowVersion_InvalidFormat]:
    'Rejoin request version token format is invalid. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_RequestRowVersion_Required]:
    'Rejoin request version token is required. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_SecurityStateUnavailable]:
    'Worker invitation security state is temporarily unavailable. Try again.',
  [API_ERROR_CODES.WorkerPortal_SelectedWorkerId_Required]:
    'Select or enter a valid worker ID to approve this rejoin request.',
  [API_ERROR_CODES.WorkerPortal_TaskId_Required]: 'Care task ID is required.',
  [API_ERROR_CODES.WorkerPortal_TaskRowVersion_InvalidFormat]:
    'Care task version token format is invalid. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_TaskRowVersion_Required]:
    'Care task version token is required. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_UnknownField]: 'Unsupported field detected in the request.',
  // All 11 cataloged `Storage.*` error codes.
  [API_ERROR_CODES.Storage_BlobUnavailable]:
    'Photo storage service is temporarily unavailable. Try again.',
  [API_ERROR_CODES.Storage_CapacityUnknownOrExceeded]:
    'Photo storage capacity limit is exceeded or unavailable.',
  [API_ERROR_CODES.Storage_CommitAmbiguous]:
    'Photo upload finalization status is unknown. Refresh or try uploading again.',
  [API_ERROR_CODES.Storage_DailyIngestionCeilingExceeded]:
    'Daily photo upload quota has been reached. Try again later.',
  [API_ERROR_CODES.Storage_DatabaseUnavailable]:
    'Photo storage database is temporarily unavailable. Try again.',
  [API_ERROR_CODES.Storage_DecoderBusy]: 'Image processing service is busy. Try uploading again.',
  [API_ERROR_CODES.Storage_IngressBusy]:
    'Too many uploads are running right now. Try again shortly.',
  [API_ERROR_CODES.Storage_LockCancelled]: 'Photo upload accounting lock was cancelled. Try again.',
  [API_ERROR_CODES.Storage_LockFailed]:
    'Unexpected storage lock failure occurred while saving the photo.',
  [API_ERROR_CODES.Storage_LockTimeout]: 'Photo upload accounting lock timed out. Try again.',
  [API_ERROR_CODES.Storage_PayloadTooLarge]:
    'Selected photo exceeds the maximum allowed size of 10 MB.',
  // Bounded 14 OpenAPI `CareTask.PhotoAttachment.*` codes.
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.AnimatedImagesNotAllowed]:
    'Animated images are not supported. Upload a static JPEG, PNG, or WEBP photo.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.DecodeFailed]:
    'Unable to decode the selected image file.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.DecodeTimeout]:
    'Image processing timed out. Try a smaller JPEG, PNG, or WEBP photo.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.DimensionsExceeded]:
    'Photo pixel dimensions exceed the maximum allowed size.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.IdempotencyKeyPayloadMismatch]:
    'Upload retry key did not match the previous file. Retry with a fresh upload attempt.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.InvalidAttachment]:
    'One or more completion photo attachments are invalid or no longer staged.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.InvalidBinaryFormat]:
    'The file content does not match a valid JPEG, PNG, or WEBP image.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.InvalidImageEnvelope]:
    'The image file header or container is invalid.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired]:
    'The photo upload session expired. Retry to start a new upload.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseFencedOut]:
    'The photo upload was superseded by a newer request.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.ReusedHistoricPhoto]:
    'Photos from previous completion reports cannot be reused. Upload new photos.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.StagingQuotaExceeded]:
    'Maximum staged completion photo quota was reached. Submit or remove unused uploads.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.UnexpectedMultipartSection]:
    'Unexpected multipart upload format.',
  [CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.UploadInProgress]:
    'This photo upload is already in progress. Wait a moment before retrying.',
  // Synchronized OpenAPI business & validation error codes from feature error catalogs.
  [API_ERROR_CODES.CareAction_NotFound]: 'Selected planned care action was not found.',
  [API_ERROR_CODES.CareSchedule_ConsistentReadUnavailable]:
    'Care schedule snapshot read is temporarily unavailable. No data was changed; try again.',
  [API_ERROR_CODES.CareTask_AmbiguousCarePlanAdjustment]:
    'Multiple care plan adjustments conflict on the same effective date.',
  [API_ERROR_CODES.CareTask_CancellationReasonRequired]: 'Cancellation reason is required.',
  [API_ERROR_CODES.CareTask_CropSeasonNotActive]:
    'Routine care tasks can only be created for an active crop season.',
  [API_ERROR_CODES.CareTask_CropSeasonRequired]:
    'Crop season and stage are required for routine care tasks.',
  [API_ERROR_CODES.CareTask_CrossOrchardTarget]:
    'The selected target or resource does not belong to this orchard.',
  [API_ERROR_CODES.CareTask_DetailsLockedAfterStart]:
    'This care task is no longer scheduled, so details and schedule changes are locked.',
  [API_ERROR_CODES.CareTask_DuplicateAssignment]:
    'Duplicate inventory item or worker assignment on the care task.',
  [API_ERROR_CODES.CareTask_ExpectedCareTaskAlreadyExists]:
    'A care task already exists for this occurrence. Open it from the care schedule or task list.',
  [API_ERROR_CODES.CareTask_InsufficientMaterialReservation]:
    'Insufficient reserved material quantity to release.',
  [API_ERROR_CODES.CareTask_InvalidLaborCost]:
    'Total labor cost must be 0 or more with at most 2 decimal places.',
  [API_ERROR_CODES.CareTask_InvalidPlannedQuantity]: 'Planned quantity must be greater than 0.',
  [API_ERROR_CODES.CareTask_InvalidResourceQuantity]: 'Resource quantity is invalid.',
  [API_ERROR_CODES.CareTask_InvalidStructuralAdjustmentInterval]:
    'Care plan adjustment interval must be greater than 0.',
  [API_ERROR_CODES.CareTask_InvitationInvalid]: 'Worker invitation is invalid or inactive.',
  [API_ERROR_CODES.CareTask_InvitationNotAllowed]:
    'Worker invitations are only allowed while the care task is scheduled or in progress.',
  [API_ERROR_CODES.CareTask_LaborCostCorrectionReasonRequired]:
    'Enter a reason for changing the recorded cost.',
  [API_ERROR_CODES.CareTask_LaborCostNotAllowed]:
    'This task is not completed or verified, so its labor cost cannot be recorded.',
  [API_ERROR_CODES.CareTask_LaborCostUnchanged]: 'The amount and note have not changed.',
  [API_ERROR_CODES.CareTask_OnlyOwnerCanVerify]:
    'Only the orchard owner can verify or request rework on a task.',
  [API_ERROR_CODES.CareTask_ExecutionDateOutsideDueWindow]:
    'Execution date must be within the scheduling window.',
  [API_ERROR_CODES.CareTask_ExecutionDate_PastDateNotAllowed]:
    'Execution date cannot be earlier than today.',
  [API_ERROR_CODES.CareTask_PastExecutionDateNotAllowed]:
    'Execution date cannot be earlier than today.',
  [API_ERROR_CODES.CareTask_ReworkReasonRequired]: 'Rework reason is required.',
  [API_ERROR_CODES.CareTask_ToolQuantityMismatch]:
    'Returned, damaged, and lost quantities must sum to the planned tool quantity.',
  [API_ERROR_CODES.CareTask_TreatmentRequired]:
    'Corrective care tasks require an active finding and treatment.',
  [API_ERROR_CODES.CropSeason_ActiveSeasonAlreadyExists]:
    'An active crop season already exists for this zone and variety.',
  [API_ERROR_CODES.CropSeason_ActiveStageAlreadyExists]:
    'An active stage already exists for this crop season.',
  [API_ERROR_CODES.CropSeason_AdjustmentAlreadyExistsForDate]:
    'An adjustment already exists for this care action on the selected effective date.',
  [API_ERROR_CODES.CropSeason_AdjustmentBacklogPending]:
    'Too many pending adjustments are queued for this care action (maximum 50).',
  [API_ERROR_CODES.CropSeason_AdjustmentChainBlocked]:
    'Adjustments for this care action are blocked by a previously failed adjustment.',
  [API_ERROR_CODES.CropSeason_AdjustmentOrderViolation]:
    'An earlier due pending adjustment exists and must be applied first.',
  [API_ERROR_CODES.CropSeason_AdjustmentReasonRequired]: 'Adjustment reason is required.',
  [API_ERROR_CODES.CropSeason_AppliedTimestampRequired]:
    'A valid UTC timestamp is required for applying the adjustment.',
  [API_ERROR_CODES.CropSeason_BackdatedAdjustmentConflict]:
    'Effective date cannot be on or before an adjustment that has already been applied.',
  [API_ERROR_CODES.CropSeason_BaselineLifecycleMismatch]:
    'Baseline lifecycle template does not match this crop season.',
  [API_ERROR_CODES.CropSeason_BaselineLifecycleRequired]:
    'A baseline lifecycle template is required to transition to the next stage.',
  [API_ERROR_CODES.CropSeason_CareActionNotFound]:
    'Care action was not found in the seasonal care plan.',
  [API_ERROR_CODES.CropSeason_CarePlanAlreadyApplied]:
    'A seasonal care plan has already been applied to this crop season.',
  [API_ERROR_CODES.CropSeason_CarePlanReadLimitExceeded]:
    'This seasonal care plan exceeds the display read limit of 200 expected care items.',
  [API_ERROR_CODES.CropSeason_CycleIntervalNotAllowedForOneTime]:
    'Cycle interval cannot be set for a one-time care action.',
  [API_ERROR_CODES.CropSeason_InitialSeasonalStageMismatch]:
    'Initial seasonal stage does not belong to the selected growth stage.',
  [API_ERROR_CODES.CropSeason_InvalidAdjustmentPayload]:
    'Adjustment details are invalid or mutually exclusive fields were provided.',
  [API_ERROR_CODES.CropSeason_InvalidAdjustmentStatusTransition]:
    'This care plan adjustment is already finalized and cannot transition.',
  [API_ERROR_CODES.CropSeason_InvalidCareActionInOneTimeDates]:
    'One or more one-time care actions do not belong to the initial seasonal stage.',
  [API_ERROR_CODES.CropSeason_InvalidCycleIntervalDays]:
    'Cycle interval must be a whole number greater than 0 days.',
  [API_ERROR_CODES.CropSeason_InvalidDates]: 'Season end date must be on or after the start date.',
  [API_ERROR_CODES.CropSeason_InvalidFailureErrorCode]: 'The adjustment failure code is invalid.',
  [API_ERROR_CODES.CropSeason_InvalidSeasonalStageInExpectedReviewDates]:
    'One or more seasonal stages in expected review dates do not belong to the pinned growth stage.',
  [API_ERROR_CODES.CropSeason_InvalidStageTransition]:
    'The selected stage cannot transition in its current status.',
  [API_ERROR_CODES.CropSeason_KeepReviewRequiresReasonAndNextDate]:
    'Keeping the current stage requires a reason and a next review date after the review date.',
  [API_ERROR_CODES.CropSeason_LifecycleStageNotFound]:
    'Selected growth stage does not belong to the baseline lifecycle.',
  [API_ERROR_CODES.CropSeason_NoActivePlantsInZone]:
    'The selected zone does not contain any active plants of the selected variety.',
  [API_ERROR_CODES.CropSeason_NoCarePlan]:
    'Seasonal care plan has not been applied to this crop season yet.',
  [API_ERROR_CODES.CropSeason_NotFound]:
    'The selected crop season no longer exists. Select another one.',
  [API_ERROR_CODES.CropSeason_ObservationsRequired]: 'Field observations are required.',
  [API_ERROR_CODES.CropSeason_OneTimeDateNotAllowedForRecurring]:
    'A one-time date cannot be set for a recurring care action.',
  [API_ERROR_CODES.CropSeason_OneTimeExpectedDateRequired]:
    'Provide an expected date for every one-time care action in the initial seasonal stage.',
  [API_ERROR_CODES.CropSeason_PendingExceptionAlreadyExists]:
    'A request for cooperative exception review is already pending for this care action.',
  [API_ERROR_CODES.CropSeason_ProtocolNotEffective]:
    'This protocol is not effective for the orchard. Reload the protocol before continuing.',
  [API_ERROR_CODES.CropSeason_ProtocolNotPublished]:
    'The selected VietGAP protocol version must be published.',
  [API_ERROR_CODES.CropSeason_ProtocolScopeExcluded]:
    'This orchard is outside the scope of the selected VietGAP protocol.',
  [API_ERROR_CODES.CropSeason_SeasonNameRequired]: 'Season name is required.',
  [API_ERROR_CODES.CropSeason_SeasonNotActive]:
    'This operation is only available for active crop seasons.',
  [API_ERROR_CODES.CropSeason_SeasonalStageNotFound]:
    'The next seasonal stage was not found in the baseline lifecycle.',
  [API_ERROR_CODES.CropSeason_StageNotFound]: 'Crop season stage was not found.',
  [API_ERROR_CODES.CropSeason_TargetStageMismatch]:
    'The target stage is inactive or does not match the active stage.',
  [API_ERROR_CODES.CropSeason_UnfinishedTasksRemain]:
    'All care tasks in the current stage must be verified or cancelled before transitioning stages.',
  [API_ERROR_CODES.CropSeason_UnresolvedMandatoryObligations]:
    'Resolve all due mandatory VietGAP obligations before transitioning stages or closing the crop season.',
  [API_ERROR_CODES.CropSeason_VarietyMismatch]:
    'Baseline lifecycle variety does not match the selected crop season variety.',
  [API_ERROR_CODES.Finding_AlreadyResolved]:
    'This finding is already resolved and can no longer be modified.',
  [API_ERROR_CODES.Finding_CrossOrchardTarget]:
    'The selected target or linked inspection does not belong to this orchard.',
  [API_ERROR_CODES.Finding_InvalidScope]:
    'Provide exactly one affected target matching the selected scope.',
  [API_ERROR_CODES.Finding_NotFound]: 'Finding was not found.',
  [API_ERROR_CODES.Finding_ObservationRequired]: 'Observation is required.',
  [API_ERROR_CODES.Finding_PhotoNotFound]: 'Finding photo was not found.',
  [API_ERROR_CODES.Finding_TooManyPhotos]:
    'Maximum limit of 10 photos per finding has been reached.',
  [API_ERROR_CODES.HarvestGrade_AlreadyRetired]: 'This grade was already retired.',
  [API_ERROR_CODES.HarvestGrade_CannotDeleteReferenced]:
    'This harvest grade has been used in harvest data and cannot be deleted. Please retire it instead.',
  [API_ERROR_CODES.HarvestGrade_DuplicateName]:
    'This grade name already exists for the variety (including retired grades).',
  [API_ERROR_CODES.HarvestGrade_LimitExceeded]:
    'This variety already has the maximum of 50 grades (including retired grades). Delete an unused grade to add a new one.',
  [API_ERROR_CODES.HarvestGrade_NotFound]: 'This grade no longer exists.',
  [API_ERROR_CODES.HarvestRecord_AccumulationOverflow]: 'The quantities are too large to add up.',
  [API_ERROR_CODES.HarvestRecord_DiscardedQuantityExceedsAllowedRange]:
    'The discarded quantity is too large.',
  [API_ERROR_CODES.HarvestRecord_DiscardedQuantityMustBeNonNegative]:
    'The discarded quantity cannot be negative.',
  [API_ERROR_CODES.HarvestRecord_DiscardedQuantityScaleExceeded]: 'Use at most 4 decimal places.',
  [API_ERROR_CODES.HarvestRecord_EnteredQuantityExceedsAllowedRange]:
    'The total harvested quantity is too large.',
  [API_ERROR_CODES.HarvestRecord_EnteredQuantityMustBePositive]:
    'The total harvested quantity must be greater than 0.',
  [API_ERROR_CODES.HarvestRecord_EnteredQuantityScaleExceeded]: 'Use at most 4 decimal places.',
  [API_ERROR_CODES.HarvestRecord_ExceedsTotalHarvested]:
    'Graded and discarded quantities exceed the total harvested quantity.',
  [API_ERROR_CODES.HarvestRecord_GradeQuantityExceedsAllowedRange]:
    'A grade quantity is too large.',
  [API_ERROR_CODES.HarvestRecord_GradeQuantityMustBePositive]:
    'Quantity must be greater than 0; leave it blank if none.',
  [API_ERROR_CODES.HarvestRecord_GradeQuantityScaleExceeded]:
    'Grade quantities allow at most 4 decimal places.',
  [API_ERROR_CODES.HarvestRecord_GradeVarietyMismatch]: GRADE_LIST_CHANGED_MESSAGE,
  [API_ERROR_CODES.HarvestRecord_HarvestDateBeforeSeasonStart]:
    'The harvest date cannot be before the crop season start date.',
  [API_ERROR_CODES.HarvestRecord_InvalidMassUnit]: 'Choose kg, quintal or tonne.',
  [API_ERROR_CODES.HarvestRecord_MeasurementUnitInactive]:
    'This unit is no longer in use. Choose another unit.',
  [API_ERROR_CODES.HarvestRecord_NormalizedQuantityOverflow]:
    'The total harvested quantity is too large.',
  [API_ERROR_CODES.HarvestRecord_NotFound]: 'This harvest record no longer exists.',
  [API_ERROR_CODES.HarvestRecord_RetiredGradeNotAllowedForNewSelection]: GRADE_LIST_CHANGED_MESSAGE,
  [API_ERROR_CODES.HarvestRecord_SeasonClosed]:
    'The crop season is closed, so new harvests cannot be recorded. You can still correct recorded harvests.',
  [API_ERROR_CODES.InputProduct_AlreadyActive]: 'The product is already in use.',
  [API_ERROR_CODES.InputProduct_AlreadyInactive]: 'The product is already retired.',
  [API_ERROR_CODES.InputProduct_InUse]:
    'This product is used by input campaigns or orchard inventory and cannot be deleted. Retire it instead.',
  [API_ERROR_CODES.InputProduct_NameAlreadyExists]:
    'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
  [API_ERROR_CODES.Inspection_CrossOrchardTarget]:
    'The selected target does not belong to this orchard.',
  [API_ERROR_CODES.Inspection_FutureDateNotAllowed]: 'Inspection date cannot be in the future.',
  [API_ERROR_CODES.Inspection_InvalidScope]:
    'Provide exactly one target matching the selected inspection scope.',
  [API_ERROR_CODES.Inspection_NotFound]: 'Inspection was not found.',
  [API_ERROR_CODES.InventoryItem_AdjustmentNoChange]:
    'The physical quantity equals the current stock. There is nothing to adjust.',
  [API_ERROR_CODES.InventoryItem_AdjustmentValueOutOfRange]:
    'The adjustment is outside the range the system can store. Check the physical quantity.',
  [API_ERROR_CODES.InventoryItem_AlreadyActive]: 'The item is already active.',
  [API_ERROR_CODES.InventoryItem_AlreadyRetired]: 'The item is already retired.',
  [API_ERROR_CODES.InventoryItem_ConversionFactorLocked]:
    'The default conversion factor cannot change after the first stock receipt.',
  [API_ERROR_CODES.InventoryItem_DuplicateName]:
    'Another active inventory item in this orchard already has this name.',
  [API_ERROR_CODES.InventoryItem_InputProductInactive]:
    'The shared product was just retired. Choose another product.',
  [API_ERROR_CODES.InventoryItem_InsufficientSourcePool]:
    'Insufficient reusable tool inventory pool quantity to record the selected status.',
  [API_ERROR_CODES.InventoryItem_InvalidConversionFactor]:
    'Conversion factor must be greater than 0 with at most 4 decimal places.',
  [API_ERROR_CODES.InventoryItem_InvalidItemType]:
    'Tools cannot be linked to a shared product, have a purchase package or a conversion factor other than 1.',
  [API_ERROR_CODES.InventoryItem_InvalidReceiptPrice]:
    'The package price is invalid for this item.',
  [API_ERROR_CODES.InventoryItem_InvalidToolPrice]: 'The total amount is invalid for this tool.',
  [API_ERROR_CODES.InventoryItem_InvalidToolQuantity]: 'The quantity is invalid for this tool.',
  [API_ERROR_CODES.InventoryItem_InvalidTransition]:
    'This status change is not allowed. Choose another pair.',
  [API_ERROR_CODES.InventoryItem_ItemNameRequired]: 'Item name is required.',
  [API_ERROR_CODES.InventoryItem_ItemRetired]:
    'This item is retired and cannot be edited. Reactivate it first.',
  [API_ERROR_CODES.InventoryItem_NotFound]: 'The item no longer exists.',
  [API_ERROR_CODES.InventoryItem_PackageUnitInactive]:
    'The selected purchase package unit is inactive. Choose another unit.',
  [API_ERROR_CODES.InventoryItem_ProductAlreadyMapped]:
    'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.',
  [API_ERROR_CODES.InventoryItem_ReceiptValueOutOfRange]:
    'The received quantity or total value is out of range. Check the package quantity and price.',
  [API_ERROR_CODES.InventoryItem_StockUnitInactive]:
    'The stock unit was just retired. Choose another unit.',
  [API_ERROR_CODES.InventoryItem_ToolPurchaseValueOutOfRange]:
    'The purchase value is out of range. Check the quantity and total amount.',
  [API_ERROR_CODES.InventoryItem_ToolStatusValueOutOfRange]:
    'The status change is outside the range the system can store.',
  [API_ERROR_CODES.InventoryItem_UnitCannotBeChanged]:
    'This item already has stock movements, so its stock unit cannot be changed.',
  [API_ERROR_CODES.MemberOrchard_ZonesOutsideCorrectedBoundary]:
    'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
  [API_ERROR_CODES.OperationalExpense_NotFound]: 'This expense no longer exists.',
  [API_ERROR_CODES.OperationalExpense_RelatedCareTaskCancelled]:
    'The selected task was cancelled, so the expense cannot be linked to it. Select another task.',
  [API_ERROR_CODES.Plant_ActivePlantAlreadyExistsAtPosition]:
    'An active plant already exists at this plant position.',
  [API_ERROR_CODES.Plant_AllPositionsOccupied]:
    'All selected plant positions are already occupied by active plants.',
  [API_ERROR_CODES.Plant_AlreadyActive]: 'This plant is already active.',
  [API_ERROR_CODES.Plant_BatchSizeExceeded]:
    'You can register at most 500 plant positions in one request.',
  [API_ERROR_CODES.Plant_CannotChangeTerminalPlant]:
    'This plant has already ended its lifecycle and cannot be modified.',
  [API_ERROR_CODES.Plant_CannotEndNonActivePlant]:
    'Only active plants can transition to a terminal status.',
  [API_ERROR_CODES.Plant_CurrentPlantChanged]:
    'The plant at this position changed in another session. Reload position history before continuing.',
  [API_ERROR_CODES.Plant_InvalidLifecycleStatus]: 'The plant lifecycle status is invalid.',
  [API_ERROR_CODES.Plant_InvalidReplacementTerminalStatus]:
    'Replacing an active plant must end the previous plant as Removed or Ended.',
  [API_ERROR_CODES.Plant_InvalidTerminalStatus]:
    'Select a valid terminal status (Dead or Removed).',
  [API_ERROR_CODES.Plant_NoPlantToReplace]:
    'This position has never had a plant. Register a new plant instead of replacing.',
  [API_ERROR_CODES.Plant_NotFound]: 'Plant was not found.',
  [API_ERROR_CODES.Plant_OccupiedPositionsConfirmationRequired]:
    'Some selected positions are already occupied. Confirm skipping them to plant the remaining empty positions.',
  [API_ERROR_CODES.Plant_OpenTasksNotConfirmed]:
    'This plant has open care or corrective tasks that must be confirmed before continuing.',
  [API_ERROR_CODES.Plant_PlantingDateInFuture]: 'Planting date cannot be in the future.',
  [API_ERROR_CODES.Plant_PositionRequiresReplacement]:
    'One or more positions previously had plants and must be handled via the plant replacement workflow.',
  [API_ERROR_CODES.Plant_ReplacementPlantingDateBeforeOldPlantEffectiveDate]:
    'Replacement planting date cannot be earlier than the previous plant status effective date.',
  [API_ERROR_CODES.Plant_RowHasNoPositions]:
    'This planting row has no configured physical plant positions. Configure row positions on the map first.',
  [API_ERROR_CODES.Plant_StaleConfirmationSnapshot]:
    'Position occupancy changed before confirmation. Positions have been refreshed; review and try again.',
  [API_ERROR_CODES.Plant_StatusEffectiveDateBeforePlantingDate]:
    'Status effective date cannot be earlier than the planting date.',
  [API_ERROR_CODES.Plant_StatusEffectiveDateInFuture]:
    'Status effective date cannot be in the future.',
  [API_ERROR_CODES.Plant_StatusEffectiveDateMismatchWithPlantingDate]:
    'For an active plant, status effective date must match the planting date.',
  [API_ERROR_CODES.Plant_StatusReasonNotAllowedForActiveStatus]:
    'Status reason is not allowed when initial status is Active.',
  [API_ERROR_CODES.Plant_StatusReasonRequired]: 'Status reason is required.',
  [API_ERROR_CODES.PlantPosition_AppendRequiresExistingPositions]:
    'Appending positions requires existing positions on the planting row.',
  [API_ERROR_CODES.PlantPosition_CannotRegenerateWithPlants]:
    'Cannot regenerate positions for a row that already has plants.',
  [API_ERROR_CODES.PlantPosition_ConcurrencyConflict]:
    'Plant position was updated by another session. Reload the latest data.',
  [API_ERROR_CODES.PlantPosition_InvalidCoordinates]: 'Plant position coordinates are invalid.',
  [API_ERROR_CODES.PlantPosition_InvalidPositionCode]: 'Plant position code must be positive.',
  [API_ERROR_CODES.PlantPosition_InvalidSrid]: 'Plant position coordinates must use SRID 4326.',
  [API_ERROR_CODES.PlantPosition_LayoutStale]:
    'Row layout changed in another session. Reload before continuing.',
  [API_ERROR_CODES.PlantPosition_NotFound]: 'Plant position was not found.',
  [API_ERROR_CODES.PlantPosition_NotWithinZonePolygon]:
    'Plant position coordinates must be inside the zone polygon.',
  [API_ERROR_CODES.PlantPosition_ReductionNotSupported]:
    'Reducing the number of positions on a planting row is not supported.',
  [API_ERROR_CODES.PlantPosition_ResourceBudgetExceeded]:
    'Position generation exceeds resource budget limits.',
  [API_ERROR_CODES.PlantPosition_RowLengthExhausted]:
    'Planting row length cannot accommodate more positions.',
  [API_ERROR_CODES.PlantingRow_CannotDeleteWithHistory]:
    'Cannot delete planting row with historical data.',
  [API_ERROR_CODES.PlantingRow_CannotDeleteWithPositions]:
    'Cannot delete this planting row because it contains plant positions.',
  [API_ERROR_CODES.PlantingRow_DistanceCalculationFailed]:
    'Geodesic distance calculation failed on server.',
  [API_ERROR_CODES.PlantingRow_InvalidGeometry]: 'Planting row geometry is invalid or empty.',
  [API_ERROR_CODES.PlantingRow_NotFound]: 'Planting row was not found.',
  [API_ERROR_CODES.PlantingRow_NotWithinZonePolygon]:
    'Planting row line must be entirely within the zone polygon.',
  [API_ERROR_CODES.PlantingRow_RowCodeAlreadyExists]:
    'This row code already exists in the zone. Please choose a different code.',
  [API_ERROR_CODES.SeasonProductionSummary_AlreadyPublished]:
    'Production summary has already been published for this crop season.',
  [API_ERROR_CODES.SeasonProductionSummary_CropSeasonIdRequired]: 'Crop season ID is required.',
  [API_ERROR_CODES.SeasonProductionSummary_NoHarvestRecords]:
    'No harvest records exist for this crop season yet.',
  [API_ERROR_CODES.SeasonProductionSummary_NotFound]:
    'Production summary has not been published for this crop season yet.',
  [API_ERROR_CODES.SeasonProductionSummary_PublishedByUserIdRequired]:
    'Publisher user account is required to publish production summary.',
  [API_ERROR_CODES.SeasonProductionSummary_PublisherUnauthorized]:
    'You are not authorized to publish the production summary for this crop season.',
  [API_ERROR_CODES.SeasonProductionSummary_TotalYieldExceedsAllowedRange]:
    'Total yield exceeds the allowed range.',
  [API_ERROR_CODES.SeasonProductionSummary_TotalYieldMustBePositive]:
    'Total yield must be greater than 0.',
  [API_ERROR_CODES.SeasonProductionSummary_TotalYieldScaleExceeded]:
    'Total yield has too many decimal places.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_GradeIdRequired]: 'Harvest grade ID is required.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_GradeNameExceedsLength]:
    'Harvest grade name exceeds maximum allowed length.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_GradeNameRequired]:
    'Harvest grade name is required.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_QuantityExceedsAllowedRange]:
    'Grade quantity exceeds the allowed range.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_QuantityMustBePositive]:
    'Grade quantity must be greater than 0.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_QuantityScaleExceeded]:
    'Grade quantity has too many decimal places.',
  [API_ERROR_CODES.SeasonProductionSummaryGrades_SummaryIdRequired]:
    'Production summary ID is required.',
  [API_ERROR_CODES.Variety_Inactive]: 'The selected variety is inactive. Choose an active variety.',
  [API_ERROR_CODES.VarietyLifecycle_ActiveLifecycleAlreadyExists]:
    'An active lifecycle template already exists for this variety in the orchard.',
  [API_ERROR_CODES.VarietyLifecycle_AdoptionNotFound]:
    'No protocol adoption record was found for this orchard.',
  [API_ERROR_CODES.VarietyLifecycle_AdoptionSuperseded]:
    'This protocol adoption record is no longer current. Reload the protocol before acknowledging.',
  [API_ERROR_CODES.VarietyLifecycle_CannotUpdateHistoricalVersion]:
    'Historical lifecycle versions are read-only and cannot be updated.',
  [API_ERROR_CODES.VarietyLifecycle_CareTypeRequired]: 'Care type is required.',
  [API_ERROR_CODES.VarietyLifecycle_DuplicateStageOrder]:
    'Stage order must be unique within the same parent scope.',
  [API_ERROR_CODES.VarietyLifecycle_EffectiveDatePrecedesCurrent]:
    'New version effective date must be on or after the current version effective date.',
  [API_ERROR_CODES.VarietyLifecycle_ExceptionAdjustmentNotFound]:
    'The care plan exception request was not found.',
  [API_ERROR_CODES.VarietyLifecycle_ExceptionAlreadyReviewed]:
    'This protocol exception request has already been reviewed or is no longer pending.',
  [API_ERROR_CODES.VarietyLifecycle_InvalidDefaultQuantity]:
    'Default quantity must be greater than 0.',
  [API_ERROR_CODES.VarietyLifecycle_InvalidRecurrenceRule]:
    'Care action recurrence configuration is invalid.',
  [API_ERROR_CODES.VarietyLifecycle_InvalidStageOrder]: 'Stage order must be greater than 0.',
  [API_ERROR_CODES.VarietyLifecycle_InvalidVersion]: 'Lifecycle version must be at least 1.',
  [API_ERROR_CODES.VarietyLifecycle_ImpactChanged]:
    'Review the current publication impact before publishing.',
  [API_ERROR_CODES.VarietyLifecycle_ScopeConflict]:
    'The protocol dates or orchard scopes conflict. Contact the cooperative.',
  [API_ERROR_CODES.VarietyLifecycle_NotFound]: 'Variety lifecycle template was not found.',
  [API_ERROR_CODES.VarietyLifecycle_SeasonalStagesRequired]:
    'At least one growth stage must contain at least one seasonal stage.',
  [API_ERROR_CODES.VarietyLifecycle_StageNameRequired]: 'Growth stage name is required.',
  [API_ERROR_CODES.VarietyLifecycle_StagesRequired]: 'At least one growth stage is required.',
  [API_ERROR_CODES.Zone_CannotDeleteWithHistory]: 'Cannot delete zone with historical data.',
  [API_ERROR_CODES.Zone_CannotDeleteWithRows]:
    'Cannot delete this zone because it contains planting rows.',
  [API_ERROR_CODES.Zone_DoesNotContainAllPlantingRows]: 'Zone does not contain all planting rows.',
  [API_ERROR_CODES.Zone_NotFound]: 'Selected zone was not found.',
  [API_ERROR_CODES.Zone_NotWithinOrchardBoundary]:
    'Zone polygon is not within member orchard boundary.',
  [API_ERROR_CODES.Zone_OrchardBoundaryRequired]: 'Orchard boundary is required.',
  [API_ERROR_CODES.Zone_OverlapsWithExistingZone]: 'Zone polygon overlaps with an existing zone.',
  [API_ERROR_CODES.Zone_ZoneCodeAlreadyExists]:
    'This zone code already exists in the orchard. Please choose a different code.',
  [API_ERROR_CODES.Attachment_ContentNotFound]: 'The attached file content could not be found.',
  [API_ERROR_CODES.Attachment_NotFound]: 'The attachment was not found.',
  [API_ERROR_CODES.CampaignItem_NotFound]: 'The purchase round item was not found.',
  [API_ERROR_CODES.Dashboard_NotFound]: 'The requested dashboard data was not found.',
  [API_ERROR_CODES.Dashboard_OrchardNotFound]: ACCOUNT_WITHOUT_ORCHARD_MESSAGE,
  [API_ERROR_CODES.HarvestGrade_InvalidStatusTransition]:
    'This operation is not allowed in the current harvest grade status.',
  [API_ERROR_CODES.HarvestGrade_OrchardOwnershipMismatch]:
    'The harvest grade does not belong to your orchard.',
  [API_ERROR_CODES.HarvestRecord_OrchardOwnershipMismatch]:
    'The harvest record does not belong to your orchard.',
  [API_ERROR_CODES.InputHandover_AlreadyConfirmed]:
    'This material handover has already been confirmed.',
  [API_ERROR_CODES.InputHandover_NotFound]: 'The material handover record was not found.',
  [API_ERROR_CODES.MemberOrchard_BoundaryRequiresActiveOrchard]:
    'The orchard must be active before configuring its boundary.',
  [API_ERROR_CODES.MemberOrchard_NotFoundForOwner]: ACCOUNT_WITHOUT_ORCHARD_MESSAGE,
  [API_ERROR_CODES.Notification_NotFound]: 'The notification was not found.',
  [API_ERROR_CODES.Orchard_BoundaryModificationForbidden]:
    'Orchard boundary cannot be modified from administrative settings. Use the Orchard Map instead.',
  [API_ERROR_CODES.RevenueTransaction_NotFound]: 'The revenue transaction was not found.',
  [API_ERROR_CODES.RevenueTransaction_OrchardOwnershipMismatch]:
    'The revenue transaction does not belong to your orchard.',
  [API_ERROR_CODES.SecurityOperation_BindingConflict]:
    'This security request conflicts with an earlier attempt. Reload and try again.',
  [API_ERROR_CODES.SecurityOperation_CredentialAlreadyIssued]:
    'A temporary password was already issued for this reset request.',
  [API_ERROR_CODES.SecurityOperation_NotAuthorized]:
    'Only cooperative representatives are authorized to perform this security action.',
  [API_ERROR_CODES.SecurityOperation_Pending]:
    'A previous security operation is still being processed. Please wait and try again.',
  [API_ERROR_CODES.SupplierDelivery_NotFound]: 'The supplier delivery record was not found.',
  [API_ERROR_CODES.User_AccessResetDeliveryFailed]:
    'Could not send the access reset email right now. Please try again later.',
  [API_ERROR_CODES.User_ContactEmailNotVerified]: 'The account email has not been verified yet.',
  [API_ERROR_CODES.User_EmailAlreadyVerified]: 'This email address is already verified.',
  [API_ERROR_CODES.User_EmailUnchanged]:
    'Enter a different email address from the current account email.',
  [API_ERROR_CODES.User_EmailVerificationCooldown]:
    'Please wait before requesting another email verification code.',
  [API_ERROR_CODES.Worker_DuplicatePhoneInOrchard]:
    'A worker with this phone number already exists in your orchard.',
  [API_ERROR_CODES.Zone_MapReadLimitExceeded]:
    'The orchard zone data exceeds the map display limit.',
  [API_ERROR_CODES.User_InvalidEmailVerificationCode]:
    'The email verification code is invalid or has expired.',
  [API_ERROR_CODES.User_InvalidAccessResetToken]:
    'The access reset link is invalid or has expired.',
  [API_ERROR_CODES.User_CannotDeleteSelf]: 'You cannot delete your own account.',
  [API_ERROR_CODES.MemberOrchard_InvalidBoundaryGeometry]: 'Boundary geometry is invalid or empty.',
  [API_ERROR_CODES.MemberOrchard_InvalidBoundarySrid]:
    'Boundary coordinates must use WGS84 (SRID 4326).',
  [API_ERROR_CODES.MemberOrchard_InvalidOwnerId]: 'Select a valid orchard owner account.',
  [API_ERROR_CODES.Zone_InvalidGeometry]: 'Zone polygon geometry is invalid or empty.',
  [API_ERROR_CODES.Zone_InvalidSrid]: 'Zone polygon coordinates must use WGS84 (SRID 4326).',
  [API_ERROR_CODES.PlantingRow_InsufficientPoints]:
    'Planting row line must contain at least 2 points.',
  [API_ERROR_CODES.PlantingRow_InvalidSrid]: 'Planting row coordinates must use WGS84 (SRID 4326).',
  [API_ERROR_CODES.PlantPosition_CannotDeleteWithActivePlant]:
    'Cannot delete a plant position that currently has an active plant.',
  [API_ERROR_CODES.PlantPosition_CannotClearRowWithActivePlants]:
    'Cannot clear positions from a planting row that still has active plants.',
  [API_ERROR_CODES.MemberOrchard_BoundaryRequiredForRelocation]:
    'Configure an orchard boundary first before relocating the orchard.',
  [API_ERROR_CODES.Zone_AlreadyHasPlantingRows]:
    'This zone already contains planting rows. Clear or use a zone without existing rows.',
  [API_ERROR_CODES.Zone_InsufficientAreaForAutoLayout]:
    'The zone polygon is too small for the requested boundary margin and layout spacing.',
  [API_ERROR_CODES.Zone_VersionLayoutIncompatibleWithCurrentPolygon]:
    'The layout from the selected version does not fit cleanly inside the current zone polygon.',
  [API_ERROR_CODES.OrchardLayoutVersion_NotFound]: 'The orchard layout version was not found.',
  [API_ERROR_CODES.OrchardLayoutVersion_CannotDeleteSystemVersion]:
    'System-generated layout versions cannot be deleted.',
  [API_ERROR_CODES.OrchardLayoutVersion_MaxManualVersionsExceeded]:
    'Maximum manual layout versions reached. Delete an older manual version before creating a new one.',
  [API_ERROR_CODES.OrchardLayoutVersion_SourceZoneNotFoundInVersion]:
    'The selected source zone was not found in this layout version.',
  'Contract.NotImplemented': 'This feature is awaiting backend core processing completion.',
};

/**
 * Partial mapping from HTTP status codes to standard English text translation keys.
 */
export const HTTP_STATUS_MESSAGES: Readonly<Partial<Record<number, string>>> = {
  400: 'Invalid request.',
  401: 'Unauthorized request.',
  403: FORBIDDEN_MESSAGE,
  404: RESOURCE_NOT_FOUND_MESSAGE,
  409: 'Data conflict.',
  429: TOO_MANY_REQUESTS_MESSAGE,
  500: 'Internal server error. Please try again later.',
};

/**
 * Standard English text key for network connection failures (status 0).
 */
export const NETWORK_ERROR_MESSAGE =
  'Could not connect to server. Please check your network connection.';

/**
 * Standard English text key for unclassified or unexpected errors.
 */
export const UNKNOWN_ERROR_MESSAGE = 'An unexpected error occurred.';

/**
 * Standard English text key for a list with more pages than the client reads.
 */
export const INCOMPLETE_LIST_MESSAGE =
  'The list is too long to load completely. Contact the system administrator.';

/**
 * Server detail sentinel returned by Backend temporary-password middleware on HTTP 403 Auth.Forbidden.
 */
export const PASSWORD_CHANGE_REQUIRED_DETAIL_SENTINEL =
  'Password change is required before accessing other resources.';

/**
 * Translated summary heading key shown when an account must change its temporary password first.
 */
export const PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY = 'Change your temporary password';

/**
 * Translated detail message key instructing newly created accounts to change temporary password in My Profile.
 */
export const PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY =
  'Your account uses a temporary password. Please change your password in My Profile before using other features.';

/**
 * English translation key template for appending RFC 9457 traceId suffix.
 */
export const TRACE_ID_SUFFIX_TEMPLATE = ' (Trace ID: {{traceId}})';

/**
 * Safely retrieves the mapped English error message key for a backend error code.
 * Uses own property lookup to prevent prototype pollution from keys like 'toString' or 'constructor'.
 *
 * @param {string | undefined | null} code - The backend error code string to look up.
 * @returns {string | undefined} The corresponding English text key, or undefined if unmapped or inherited.
 */
export function getBackendErrorMessageKey(code: string | undefined | null): string | undefined {
  if (!code || typeof code !== 'string') {
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(BACKEND_ERROR_MESSAGES, code)) {
    return undefined;
  }
  const key = BACKEND_ERROR_MESSAGES[code];
  return typeof key === 'string' ? key : undefined;
}

/**
 * Safely retrieves the mapped English error message key for an HTTP status code.
 * Uses own property lookup to prevent prototype pollution.
 *
 * @param {number | undefined | null} status - The HTTP status code number to look up.
 * @returns {string | undefined} The corresponding English text key, or undefined if unmapped or inherited.
 */
export function getHttpStatusMessageKey(status: number | undefined | null): string | undefined {
  if (status === null || status === undefined || typeof status !== 'number') {
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(HTTP_STATUS_MESSAGES, status)) {
    return undefined;
  }
  const key = HTTP_STATUS_MESSAGES[status];
  return typeof key === 'string' ? key : undefined;
}
