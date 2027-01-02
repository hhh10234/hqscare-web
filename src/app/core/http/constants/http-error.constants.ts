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
const TOO_MANY_REQUESTS_MESSAGE =
  'System is busy due to too many requests. Please try again later.';
const FORBIDDEN_MESSAGE = 'You do not have permission to perform this action.';
const OUTPUT_REASON_LENGTH_MESSAGE = 'Enter a reason of at most 500 characters.';
const INVALID_LIST_FILTERS_MESSAGE = 'Invalid list filters. Reset the filters and try again.';
const RELOAD_RECORD_MESSAGE = 'Reload the record before saving again.';
const NAME_ALREADY_IN_USE_MESSAGE = 'This name is already in use.';
const INPUT_REASON_LENGTH_MESSAGE = 'Enter a reason with at most 500 characters.';
const NONNEGATIVE_QUANTITY_MESSAGE =
  'Enter a nonnegative quantity with at most four decimal places.';
const RESOURCE_NOT_FOUND_MESSAGE = 'Requested resource not found.';
const CODE_ALREADY_IN_USE_MESSAGE = 'This code is already in use.';
const ACCOUNT_WITHOUT_ORCHARD_MESSAGE =
  'Your account is not linked to any member orchard yet. Please contact the cooperative.';
const RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE =
  'Choose both deadlines; the response deadline cannot be after the delivery deadline.';
const INVALID_EVIDENCE_CONTENT_MESSAGE =
  'Complete the required evidence fields and check their values.';
const NO_CHANGES_MESSAGE = 'Nothing was changed. Edit at least one value before saving.';
const INVALID_CARE_TASK_VERSION_MESSAGE =
  'Care task version token is invalid. Reload the latest data.';
const INVALID_REVIEW_VERSION_MESSAGE = 'The reviewed version is invalid. Reload the current state.';
const ATTACHMENT_CONFLICT_MESSAGE = 'An attached document changed or expired. Attach it again.';
const EXPIRY_BEFORE_SIGNING_MESSAGE = 'The expiry date cannot be before the signing date.';
const INVALID_REGISTRATION_PERIOD_MESSAGE = 'Registration must start on or before its deadline.';
const FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE = 'Attach at least one final delivery receipt.';
const SHIPMENT_INVALID_MESSAGE =
  'Enter the shipment details and a quantity above zero for at least one lot.';
const SCHEDULE_DEADLINE_MESSAGE =
  'Tranche deadlines must follow each other and end by the delivery deadline of the item.';
const PAYMENT_INVALID_MESSAGE =
  'Enter a payment date from the issue date up to today and a reference of at most 100 characters.';
const ALLOCATION_ROW_COUNT_MESSAGE = 'Select between one and 100 allocation rows.';
const HARVEST_QUANTITY_TOO_LARGE_MESSAGE = 'The total harvested quantity is too large.';
const DEMAND_DUPLICATED_MESSAGE = 'Select each active demand only once.';
const QUANTITY_SCALE_MESSAGE = 'Use at most 4 decimal places.';

/**
 * Partial mapping from backend error codes to standard English text translation keys.
 */
export const BACKEND_ERROR_MESSAGES: Readonly<Partial<Record<string, string>>> = {
  'CropSeason.EditFieldsLocked': 'Season setup is locked. Only the name can be changed.',
  'CropSeason.CancelDependenciesExist': 'Seasons with related records cannot be cancelled.',
  'VarietyLifecycle.DraftDeletionNotAllowed': 'Only unreferenced drafts can be deleted.',
  'Finding.AlreadyCancelled': 'This finding has already been cancelled.',
  'Finding.CancelHasTasks': 'A finding with linked corrective tasks cannot be cancelled.',
  'Inspection.LinkedFieldsLocked': 'A finding is linked. Reload to correct notes only.',
  'InputCampaign.CancellationNotAllowed':
    'Only open or registration-closed purchase rounds without purchase activity can be cancelled.',
  'ProductUnit.InvalidConfiguration': 'The product unit configuration is invalid.',
  'ProductUnit.Inactive': 'The product or unit is inactive. Select an active product and unit.',
  'ProductUnit.InUse': 'This product and unit link is in use and cannot be changed.',
  'InventoryItem.ReceiptCorrectionLocked':
    'This receipt cannot be corrected again or its stock history prevents a price change.',
  'InventoryItem.ReceiptNotFound': 'The stock receipt was not found.',
  'SupplementaryRequest.EditHasDeliveries':
    'This request has delivery lots and can no longer be edited.',
  'WorkerPortal.TaskAlreadyAssigned':
    'This task is already assigned. Contact the orchard owner to check your access.',
  'SeasonOperation.Conflict': 'The season operation conflicts with the current record.',
  'SeasonOperation.Missing': 'The season record is unavailable.',
  'SeasonOperation.Input.Invalid': 'Check the season operation details.',
  'DeliveryHold.Active': 'An active safety hold prevents delivery.',
  'DeliveryHold.Conflict': 'The safety hold decision conflicts with the current record.',
  'DeliveryHold.NotFound': 'The safety hold is not available.',
  'DeliveryHold.Decision.Invalid': 'A decision must place or release one hold.',
  'DeliveryHold.Field.Required': 'A safety hold identifier is required.',
  'DeliveryLot.PhiViolation': 'This delivery lot violates PHI.',
  'DeliveryLot.PhiEvidenceInsufficient': 'PHI evidence is insufficient for this delivery lot.',
  'CarePlanAdjustment.NotFound': 'This adjustment is unavailable.',
  'CarePlanAdjustment.PhiShorteningForbidden': 'PHI cannot be shortened by a care plan adjustment.',
  'CarePlanAdjustment.PhiEvidenceInsufficient':
    'PHI evidence is insufficient for this care plan adjustment.',
  'CareTask.VerificationDateOutOfRange':
    'The verification date would put the next occurrence outside the supported calendar.',
  'CareTask.NextOccurrenceDateOutOfRange':
    'The saved recurrence places the next occurrence or its due window outside the supported calendar.',
  'CropSeason.CarePlanDateOutOfRange':
    'The proposed care plan or review would produce a date outside the supported calendar.',
  'CropSeason.CarePlanOccurrenceDateOutOfRange':
    'The saved care plan occurrence prevents this adjustment because the resulting date is outside the supported calendar.',
  'ProtocolCompliance.PeriodEnd.BeforeStart': 'Report end date must be on or after the start date.',
  'PhiEvidence.ApplicationAlreadyRecorded': 'Evidence for this application is already recorded.',
  'PhiEvidence.InvalidContent': INVALID_EVIDENCE_CONTENT_MESSAGE,
  'PhiEvidence.Content.Invalid': INVALID_EVIDENCE_CONTENT_MESSAGE,
  'PhiEvidence.Review.Invalid': 'Choose a decision for the current evidence revision.',
  'PhiEvidence.RowVersion.Invalid': 'Reload the current evidence before saving a correction.',
  'PhiEvidence.NotFound': 'The evidence record was not found.',
  'PhiEvidence.SelfReviewForbidden': 'You cannot review evidence you submitted.',
  // FE-02 output contract fulfillment (UC-023 to UC-032).
  'MemberOrchard.NotAvailableForSupply':
    'The orchard or its owner account is inactive, so nobody can answer. Choose another orchard.',
  'OrchardSupplyRequest.CodeAlreadyExists': 'This request code is already in use.',
  'DeliveryLot.CodeAlreadyExists': 'This lot code is already in use. Enter another code.',
  'OutputContract.CodeAlreadyExists': 'This contract code is already in use.',
  'OutputContract.NotFound': 'The output contract was not found.',
  'OutputContract.ContractAlreadyCompleted':
    'This contract is already completed and can no longer change.',
  'OutputContract.ExpiryDatePrecedesSigning': EXPIRY_BEFORE_SIGNING_MESSAGE,
  'OutputContract.ExpiryDate.PrecedesSigning': EXPIRY_BEFORE_SIGNING_MESSAGE,
  'OutputContract.DeliveryDeadline.InPast': 'Choose a delivery deadline from today onward.',
  'OutputContract.Items.Required': 'Add at least one contract item.',
  'OutputContract.Items.RequiredField': 'Complete every contract item row.',
  'OutputContract.Items.InvalidValue': 'A contract item has an invalid value.',
  'OutputContract.UploadRowVersions.InvalidValue': ATTACHMENT_CONFLICT_MESSAGE,
  'ContractItem.NotFound': 'The contract item was not found.',
  'OutputContract.ContractCompletionConditionsNotMet':
    'The contract cannot be completed yet: every item must be shipped in full and no lot may await inspection.',
  'OutputContract.FinalHandoverDocumentRequired': FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE,
  'OutputContract.FinalUploadIds.Required': FINAL_DELIVERY_RECEIPT_REQUIRED_MESSAGE,
  'OutputContract.SigningDate.InFuture': 'The signing date cannot be after today.',
  'OutputContract.DeliveryDeadline.ExceedsExpiry':
    'The delivery deadline cannot be after the contract expires.',
  'SupplementaryRequest.DeliveryDeadline.ExceedsExpiry':
    'The delivery deadline cannot be after the contract expires.',
  'OutputContract.Items.UnitNotMass': 'Choose kg, quintal or tonne.',
  'OutputContract.HandoverDate.BeforeSigning':
    'The handover date cannot be before the signing date.',
  'ContractItem.ScheduleDeadlineInPast': 'A new delivery cannot be due before today.',
  'SupplyRequestItem.DeliveryDeadlineExceedsContract':
    'The delivery deadline of an item cannot be after its deadline in the contract.',
  'DeliveryLot.DeliveryDate.InFuture': 'The delivery date cannot be after today.',
  'OutputContract.HandoverDate.InFuture': 'The handover date cannot be in the future.',
  // FE-02 contract closure (AMENDMENT-v0.5 §1).
  'OutputContract.ContractNotOpen':
    'This contract has been closed short or cancelled and can no longer change.',
  'OutputContract.DeliveryLotAwaitingInspection':
    'A delivery lot is still awaiting inspection. Inspect it before closing the contract.',
  'OutputContract.ContractHasDeliveryLots':
    'This contract already has delivery lots. Close it short instead of cancelling.',
  'OutputContract.Reason.Required': OUTPUT_REASON_LENGTH_MESSAGE,
  'OutputContract.Reason.TooLong': OUTPUT_REASON_LENGTH_MESSAGE,
  // Shipments to the buyer, returns and delivery schedule (UC-095, UC-096, UC-101).
  'BuyerShipment.AboveTolerance':
    'This shipment takes an item above the contract quantity and its tolerance. Confirm to continue.',
  'BuyerShipment.CodeAlreadyExists': 'This shipment code is already used in this contract.',
  'BuyerShipment.DateInvalid':
    'The date cannot be in the future, and a return cannot be earlier than its shipment.',
  'BuyerShipment.ExceedsUnshipped':
    'The quantity is above what is still in stock from this lot. Reload and enter it again.',
  'BuyerShipment.LinesInvalid': SHIPMENT_INVALID_MESSAGE,
  'BuyerShipment.Shipment.InvalidValue': SHIPMENT_INVALID_MESSAGE,
  'BuyerShipment.Return.InvalidValue': SHIPMENT_INVALID_MESSAGE,
  'BuyerShipment.NotFound': 'The shipment was not found.',
  'BuyerShipment.ReturnExceedsShipped':
    'The returned quantity is above what is left of this shipment line.',
  'BuyerShipment.ReturnPeriodEnded':
    'Returns can only be recorded within 30 days after the contract ended.',
  'ContractItem.ScheduleQuantityMismatch':
    'The tranche quantities must add up to the required quantity.',
  'ContractItem.ScheduleDeadlineInvalid': SCHEDULE_DEADLINE_MESSAGE,
  'ContractItem.TrancheLocked': 'A tranche that is already shipped in full cannot be changed.',
  'OutputContract.DeliverySchedule.InvalidValue':
    'Enter a quantity and a deadline for every tranche.',
  'OutputContract.PenaltyTerms.TooLong': 'Enter penalty terms of at most 2000 characters.',
  'DeliveryLot.AcceptedBelowShipped':
    'The accepted quantity cannot be lower than what was already shipped to the buyer.',
  // Settlement with member orchards (UC-097 to UC-099).
  'SettlementStatement.ContractNotEnded':
    'Statements can only be prepared after the contract is completed or closed short.',
  'SettlementStatement.LotsPending':
    'A delivery lot still awaits receipt or inspection. Finish it before preparing statements.',
  'SettlementStatement.ShipmentsMissing':
    'This contract ended before shipments were recorded, so the quantity sold per orchard is unknown.',
  'SettlementStatement.PriceMissing':
    'A supply request item has no member purchase price, so its orchards cannot be settled.',
  'SettlementStatement.NothingToSettle':
    'There is nothing new to settle: every orchard already has a statement.',
  'SettlementStatement.InvalidStatus':
    'The status of this statement has changed. The list was reloaded.',
  'SettlementStatement.DraftOutdated':
    'The figures changed after this draft was prepared. Prepare the statements again.',
  'SettlementStatement.InputAlreadyDeducted':
    'An input advance is already deducted in another statement. Prepare the statements again.',
  'SettlementStatement.DeductionInvalid':
    'Enter a description and a whole VND amount above zero for every deduction.',
  'SettlementStatement.NotConfirmed':
    'Payment can only be recorded after the orchard has confirmed the statement.',
  'SettlementStatement.NotFound': 'The settlement statement was not found.',
  'SettlementStatement.PaymentInvalid': PAYMENT_INVALID_MESSAGE,
  'SettlementStatement.Payment.InvalidValue': PAYMENT_INVALID_MESSAGE,
  'SettlementStatement.ReasonRequired': OUTPUT_REASON_LENGTH_MESSAGE,
  'SettlementStatement.ReturnNotSettled':
    'The buyer returned goods after this statement was issued. Cancel it and prepare a new one before paying.',
  'SettlementStatement.Input.InvalidValue':
    'The statement data is not valid. Reload the page and try again.',
  // Expected yield and supply capacity (UC-100).
  'CropSeason.ExpectedYieldInvalid':
    'Enter the expected yield together with the harvest start and end dates.',
  'OutputCommitment.AboveExpectedYield':
    'Your commitments would be above the expected yield still available. Confirm to continue.',
  'SupplyCapacity.Filter.InvalidValue': 'Choose a fruit type and a period of at most 24 months.',
  'SupplyRequestItem.ServiceFeeInvalid':
    'Enter a fee from 0 up to the member purchase price, with at most two decimals.',
  // FE-02 changes after publishing (AMENDMENT-v0.5 §2–§6).
  'OutputContract.NoChanges':
    'Nothing was changed. Edit the contract or attach an appendix before saving.',
  'ContractItem.InUse':
    'This item is already used by a supply request. Its fruit type, variety and unit cannot change, it cannot be removed, and its deadline cannot be earlier than the request.',
  'ContractItem.RequiredBelowAccepted':
    'The required quantity cannot be lower than the quantity already accepted.',
  'OrchardSupplyRequest.AlreadyClosed': 'This supply request has already been closed.',
  'OrchardSupplyRequest.NoChanges': NO_CHANGES_MESSAGE,
  'OrchardSupplyRequest.Reason.Required': OUTPUT_REASON_LENGTH_MESSAGE,
  'OrchardSupplyRequest.Reason.TooLong': OUTPUT_REASON_LENGTH_MESSAGE,
  'SupplyRequestItem.HasActiveCommitments':
    'Orchards have already committed to this item. You can only extend the response deadline or raise the quantity.',
  'SupplyRequestItem.MemberPurchasePriceInvalid':
    'Enter a member purchase price greater than 0, with at most two decimals.',
  'SupplyRequestItem.MemberPurchasePriceRequired':
    'Enter the member purchase price for every item before publishing.',
  'SupplyRequestItem.ResponseDeadlineInPast': 'The new response deadline cannot be in the past.',
  'SupplyRequestItem.DeliveryDeadlineInPast': 'The new delivery deadline cannot be in the past.',
  'SupplyRequestItem.ResponseDeadlineNotExtended': 'The response deadline can only be extended.',
  'OutputCommitment.SupplyRequestClosed':
    'This supply request is closed. Commitments can no longer change.',
  'ContractAllocation.BelowDeliveredQuantity':
    'The allocation cannot be lower than what the orchard has already supplied: the accepted quantity of inspected lots plus lots awaiting inspection.',
  'DeliveryLot.AllocationExceededConfirmationRequired':
    'This delivery exceeds the orchard allocation. Confirm to continue.',
  'OutputCommitment.TermsChanged':
    'The terms have just changed. The page was reloaded; review them and submit again.',
  'OutputCommitment.NoReconfirmationNeeded': 'This commitment already follows the latest terms.',
  'DeliveryLot.TermsReconfirmationRequired':
    'Reconfirm the commitment under the new terms before delivering.',
  'DeliveryLot.ExceedsHarvestRemaining':
    'This is more than what is left of the harvest record. The orchard must correct the harvest record first.',
  'DeliveryLot.HarvestUnitMismatch':
    'This item is not measured in kg, quintal or tonne, so it cannot be delivered from a harvest record. Ask the cooperative.',
  'HarvestRecord.BelowDeliveredQuantity':
    'The harvest cannot be reduced below what has already been delivered from it.',
  'DeliveryLot.NotDelivered':
    'This lot has already been received or is no longer awaiting receipt.',
  'DeliveryLot.NotReceived': 'This lot is not weighed and awaiting inspection.',
  'DeliveryLot.ReceivedQuantityInvalid':
    'Enter a quantity greater than zero with at most four decimal places.',
  'DeliveryLot.WeighingNoteRequired':
    'The weighed quantity differs from the declared one by more than 5%; explain why.',
  'DeliveryLot.ReceiptDisputeReasonRequired': 'Enter why you dispute the weighing.',
  'DeliveryLot.ReceiptTextTooLong': 'Enter at most 500 characters.',
  'DeliveryLot.RejectionDispositionRequired':
    'The three parts must add up to the rejected quantity.',
  'DeliveryLot.DestructionReasonRequired': 'Enter why the fruit is destroyed.',
  'DeliveryLot.DowngradedPriceMissing': 'This item has no substandard purchase price.',
  'ContractAllocation.RegistrationOpen':
    'Close registration for this supply request before allocating.',
  'OrchardSupplyRequest.RegistrationAlreadyClosed':
    'Registration for this supply request is already closed.',
  'ContractAllocation.ResponseNotPending': 'This offer is no longer waiting for your answer.',
  'ContractAllocation.ResponsePeriodEnded': 'The time to answer this offer has ended.',
  'ContractAllocation.DeclineReasonRequired': 'Enter why you decline, in at most 500 characters.',
  'ContractAllocation.Response.InvalidValue':
    'The answer is not valid. Reload the page and try again.',
  'DeliveryLot.AllocationNotAccepted': 'Accept your allocation before recording a delivery.',
  'DeliveryLot.SupplementaryNotAccepted':
    'Accept the supplementary request before delivering against it.',
  'OutputCommitment.RegistrationClosed':
    'Registration is closed; the committed quantity can no longer change here.',
  'OutputCommitment.AllocationAccepted':
    'You accepted an allocation; send an adjustment request instead.',
  'CommitmentAdjustment.NoAcceptedAllocation':
    'Only a commitment with an accepted allocation can request an adjustment.',
  'CommitmentAdjustment.InvalidQuantity':
    'Enter a quantity lower than the current commitment, with at most four decimals.',
  'CommitmentAdjustment.BelowDelivered':
    'The new quantity cannot be lower than what has been delivered.',
  'CommitmentAdjustment.PendingExists':
    'This commitment already has an adjustment request waiting for a decision.',
  'CommitmentAdjustment.NotPending': 'This adjustment request has already been decided.',
  'CommitmentAdjustment.TextRequired': 'Enter a reason of at most 500 characters.',
  'CommitmentAdjustment.NotFound': 'The adjustment request was not found.',
  'CommitmentAdjustment.Input.InvalidValue':
    'The adjustment data is not valid. Reload the page and try again.',
  'SupplyRequestItem.DowngradedPriceInvalid':
    'Enter a positive price lower than the member purchase price, with at most two decimals.',
  'DeliveryLot.DeliveryTripReferenceTooLong': 'Enter a trip code of at most 50 characters.',
  'DeliveryLot.NoChanges': NO_CHANGES_MESSAGE,
  'DeliveryLot.NotEditable':
    'This lot has already been inspected or cancelled and can no longer change.',
  'DeliveryLot.NotInspected': 'Only an inspected lot can have its result corrected.',
  'DeliveryLot.Reason.Required': OUTPUT_REASON_LENGTH_MESSAGE,
  'DeliveryLot.Reason.TooLong': OUTPUT_REASON_LENGTH_MESSAGE,
  'Attachment.UnsupportedFileType': 'Only PDF, JPEG, PNG, DOCX and XLSX files are accepted.',
  'Attachment.InvalidFileContent': 'The file content is empty or does not match its type.',
  'Attachment.AlreadyRemoved': 'This file was already taken out.',
  'Attachment.RemovalNotAllowed': 'Handover records and payment receipts cannot be taken out.',
  'Attachment.UploadExpired': 'An attached document expired. Attach it again.',
  'Attachment.UploadNotFound': 'An attached document is no longer available.',
  'Attachment.UploadConflict': ATTACHMENT_CONFLICT_MESSAGE,
  'OrchardSupplyRequest.NotFound': 'The supply request was not found.',
  'OrchardSupplyRequest.InvalidStatusTransition':
    'Only draft supply requests can be edited or published.',
  'OrchardSupplyRequest.ResponseDeadlineExpired':
    'The response deadline of this supply request has passed.',
  'SupplyRequestItem.ResponseDeadlineExceedsDelivery': RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE,
  'SupplyRequestItem.ResponseDeadline.ExceedsDelivery': RESPONSE_DEADLINE_AFTER_DELIVERY_MESSAGE,
  'SupplyRequestItem.NotFound': 'The supply request item was not found.',
  'OutputCommitment.AlreadyCommitted':
    'Your orchard already committed to this item. Revise the existing commitment instead.',
  'OutputCommitment.AlreadyWithdrawn': 'This commitment was already withdrawn.',
  'OutputCommitment.ResponseDeadlineExpired':
    'The response deadline has passed; commitments can no longer change.',
  'OutputCommitment.NotFound': 'The commitment was not found.',
  'OutputCommitment.QuantityMustBePositive': POSITIVE_QUANTITY_MESSAGE,
  'OutputCommitment.QuantityPrecisionInvalid': POSITIVE_QUANTITY_MESSAGE,
  'ContractAllocation.SnapshotStale':
    'Commitments or allocations changed since the preview. Preview the plan again.',
  'ContractAllocation.ConfirmationRequired':
    'Confirm every warning of the preview before applying.',
  'ContractAllocation.NegativeAllocatedQuantity': NONNEGATIVE_QUANTITY_MESSAGE,
  'ContractAllocation.NotFound': 'An orchard or item in the plan does not belong to this contract.',
  'ContractAllocation.Pairs.InvalidValue': 'Each orchard and item may appear once.',
  'DeliveryLot.OrchardNotEligibleForDelivery':
    'Your orchard has no allocation or open supplementary request for this item.',
  'DeliveryLot.OriginOrchardMismatch': 'The crop season or zone does not belong to your orchard.',
  'DeliveryLot.CropSeasonVarietyMismatch':
    'The crop season grows a different variety from the contract item.',
  'DeliveryLot.HarvestRecordMismatch':
    'The harvest record does not match the crop season and zone.',
  'DeliveryLot.SupplementaryRequestMismatch':
    'The supplementary request does not match your orchard or this item.',
  'DeliveryLot.DeliveredQuantityExceedsSupplementaryQuota':
    'The delivered quantity exceeds the remaining supplementary quantity.',
  'DeliveryLot.DeliveredQuantityMustBePositive': POSITIVE_QUANTITY_MESSAGE,
  'DeliveryLot.ContextResolutionFailed': 'The supply item, crop season or zone could not be found.',
  'DeliveryLot.NotFound': 'The delivery lot was not found.',
  'DeliveryLot.InvalidStatusForInspection':
    'This lot was already inspected; inspection results cannot change.',
  'DeliveryLot.MassConservationViolation':
    'Accepted plus rejected must equal the delivered quantity exactly (at most four decimal places).',
  'DeliveryLot.QualityResultRequired': 'Describe the inspection result (at most 500 characters).',
  'DeliveryLot.RejectionReasonRequired':
    'Enter the rejection reason when part of the lot is rejected.',
  'DeliveryLot.DeliveryInformationRequired': 'Describe the delivery (at most 1000 characters).',
  'SupplementaryRequest.ShortageConditionNotMet':
    'This item already has enough accepted quantity; no supplementary request is needed.',
  'SupplementaryRequest.QuantityExceedsRemaining':
    'The requested quantities exceed the remaining shortfall of this item.',
  'SupplementaryRequest.AdditionalQuantityMustBePositive':
    'Choose an orchard and a positive quantity with at most four decimal places.',
  'SupplementaryRequest.ResponseInformationRequired':
    'Enter how orchards should respond (at most 500 characters).',
  'SupplementaryRequest.NotFound': 'The supplementary request was not found.',
  'SupplementaryRequest.AlreadyClosed': 'This supplementary request has already been closed.',
  'CampaignItem.AllocationExceedsPurchasedQuantity':
    'Total allocations cannot exceed the purchased quantity, including unchanged rows.',
  'CampaignItem.PurchasedQuantityAndPriceRequired': 'Complete every purchase row before reviewing.',
  'InputCampaign.CampaignNotReadyForPurchase':
    'Registration must be closed after the server deadline before confirming a purchase.',
  'InputDemand.AllocationBelowHandedOverQuantity':
    'Allocation cannot be reduced below quantities in created handovers, including those awaiting confirmation.',
  'InputCampaign.Allocations.Duplicate': DEMAND_DUPLICATED_MESSAGE,
  'InputCampaign.Allocations.InvalidValue': DEMAND_DUPLICATED_MESSAGE,
  'InputCampaign.Allocations.OutOfRange': ALLOCATION_ROW_COUNT_MESSAGE,
  'InputCampaign.Allocations.Required': ALLOCATION_ROW_COUNT_MESSAGE,
  'InputCampaign.PurchasedQuantity.OutOfRange': NONNEGATIVE_QUANTITY_MESSAGE,
  'InputDemand.AllocatedQuantity.OutOfRange': NONNEGATIVE_QUANTITY_MESSAGE,
  'InputCampaign.UnitPrice.OutOfRange':
    'Enter a nonnegative VND price with at most two decimal places.',
  'InputCampaign.SupplierReference.TooLong': VALUE_TOO_LONG_MESSAGE,
  'InputCampaign.PurchasedQuantity.Required': REQUIRED_FIELD_MESSAGE,
  'InputDemand.AllocatedQuantity.Required': REQUIRED_FIELD_MESSAGE,
  'InputCampaign.UnitPrice.Required': REQUIRED_FIELD_MESSAGE,
  'InputCampaign.SupplierReference.Required': REQUIRED_FIELD_MESSAGE,
  'InputCampaign.ExpectedDeliveryDate.Required': REQUIRED_FIELD_MESSAGE,
  'User.Identifier.Required': 'Username or email is required.',
  'User.Identifier.TooShort': 'Username or email is too short.',
  'User.Identifier.TooLong': 'Username or email is too long.',
  'User.Identifier.InvalidFormat': 'Enter a valid username or email address.',
  'User.EmailChangeCooldown': 'Please wait before requesting another verification code.',
  'User.InvalidEmailChangeCode': 'The verification code is invalid or has expired.',
  'User.Code.Required': REQUIRED_FIELD_MESSAGE,
  'User.Code.InvalidFormat': 'Enter the 6-digit code.',
  'User.PhoneNumber.Required': REQUIRED_FIELD_MESSAGE,
  'User.PhoneNumberAlreadyExists': 'This phone number is already in use.',
  'User.OrchardId.Required': 'Select an orchard.',
  'User.CurrentPassword.Required': REQUIRED_FIELD_MESSAGE,
  'User.InvalidCurrentPassword': 'The current password is incorrect.',
  'User.Reason.Required': REQUIRED_FIELD_MESSAGE,
  'User.Reason.TooLong': VALUE_TOO_LONG_MESSAGE,
  'User.RowVersion.Required': RELOAD_RECORD_MESSAGE,
  'User.IdentityVerified.Required': "Confirm that you have verified the owner's identity.",
  'User.NotFound': RESOURCE_NOT_FOUND_MESSAGE,
  'User.StatusAlreadySet': STATUS_ALREADY_CHANGED_MESSAGE,
  'User.AccountNotLocked': 'This account is not locked. Reload the record.',
  'User.AccountInactive': 'Activate this account before continuing.',
  'User.CannotModifyNonOrchardOwner': 'Only orchard owner accounts can be managed here.',
  'User.CannotDeactivateSelf': 'You cannot change the status of your own account.',
  'MemberOrchard.AlreadyHasOwner': 'This orchard already has an owner. Choose another orchard.',
  'MemberOrchard.OrchardInactive': 'This orchard is inactive. Choose an active orchard.',
  'InputDemand.DemandAlreadySubmitted':
    'Demand already exists. Load the current demand before editing it.',
  'InputDemand.NotFound': 'This demand is no longer active. Load the current state.',
  'InputDemand.QuantityMustBePositive': POSITIVE_QUANTITY_MESSAGE,
  'InputDemand.RequestedQuantity.OutOfRange': POSITIVE_QUANTITY_MESSAGE,
  'InputDemand.RequestExceedsOfferedQuantity':
    'The requested quantity exceeds the available offer. Review your quantity.',
  'InputDemand.Reason.Required': INPUT_REASON_LENGTH_MESSAGE,
  'InputDemand.Reason.TooLong': INPUT_REASON_LENGTH_MESSAGE,
  'InputDemand.ExpectedVersion.InvalidFormat': INVALID_REVIEW_VERSION_MESSAGE,
  'InputCampaign.NotFound': 'This purchase round is no longer available.',
  'CoordinationDocument.InvalidFile': 'Choose a PDF, PNG or JPEG file.',
  'CoordinationDocument.FileName.InvalidFormat':
    'Choose a file with a valid name of at most 255 characters.',
  'CoordinationDocument.Content.OutOfRange': 'Choose a non-empty file no larger than 10 MiB.',
  'CoordinationDocument.NotFound': 'This supporting document is no longer available.',
  'CoordinationDocument.StorageNotConfigured':
    'Document storage is temporarily unavailable. Please contact support.',
  'InputCampaign.RegistrationStartDate.Required': 'Choose a valid registration start date.',
  'InputCampaign.RegistrationStartDate.OutOfRange': INVALID_REGISTRATION_PERIOD_MESSAGE,
  'InputCampaign.InvalidRegistrationPeriod': INVALID_REGISTRATION_PERIOD_MESSAGE,
  'InputCampaign.RegistrationNotStarted': 'Registration for this round has not started yet.',
  'InputCampaign.CampaignNotOpen': 'This round is not open for registration.',
  'InputCampaign.CampaignAlreadyClosed': 'Registration for this round has closed.',
  'InputCampaign.RegistrationDeadlineExpired': 'The registration deadline has passed.',
  'InputCampaign.CannotPublishWithoutItemsOrValidDeadline':
    'Publication requires materials and a deadline after the server business date.',
  'InputCampaign.InactiveReference':
    'A selected reference is inactive. Choose an active product and unit.',
  'InputCampaign.Items.Duplicate': 'Use each input product only once in a round.',
  'InputCampaign.ExpectedVersion.InvalidFormat': INVALID_REVIEW_VERSION_MESSAGE,
  'InputCampaign.Reason.Required': INPUT_REASON_LENGTH_MESSAGE,
  'InputCampaign.Reason.TooLong': INPUT_REASON_LENGTH_MESSAGE,
  'InputProduct.NotFound': 'This input product is no longer available.',
  'InputProduct.Category.TooLong': VALUE_TOO_LONG_MESSAGE,
  'InputProduct.Status.InvalidValue': INVALID_LIST_FILTERS_MESSAGE,
  'InputProduct.Id.Required': 'Enter a valid record ID.',
  'Common.PageNumber.OutOfRange': INVALID_LIST_FILTERS_MESSAGE,
  'Common.PageSize.OutOfRange': INVALID_LIST_FILTERS_MESSAGE,
  'Common.SearchTerm.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.Status.InvalidValue': INVALID_LIST_FILTERS_MESSAGE,
  'FruitType.AlreadyActive': STATUS_ALREADY_CHANGED_MESSAGE,
  'FruitType.AlreadyInactive': STATUS_ALREADY_CHANGED_MESSAGE,
  'FruitType.Code.Required': REQUIRED_FIELD_MESSAGE,
  'FruitType.Code.TooLong': VALUE_TOO_LONG_MESSAGE,
  'FruitType.CodeAlreadyExists': CODE_ALREADY_IN_USE_MESSAGE,
  'FruitType.Description.TooLong': VALUE_TOO_LONG_MESSAGE,
  'FruitType.Id.Required': REQUIRED_FIELD_MESSAGE,
  'FruitType.IsActive.Required': REQUIRED_FIELD_MESSAGE,
  'FruitType.Name.Required': REQUIRED_FIELD_MESSAGE,
  'FruitType.Name.TooLong': VALUE_TOO_LONG_MESSAGE,
  'FruitType.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'FruitType.NotFound': RESOURCE_NOT_FOUND_MESSAGE,
  'FruitType.RowVersion.InvalidFormat': RELOAD_RECORD_MESSAGE,
  'FruitType.RowVersion.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.Address.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.Address.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.AlreadyActive': STATUS_ALREADY_CHANGED_MESSAGE,
  'MemberOrchard.AlreadyInactive': STATUS_ALREADY_CHANGED_MESSAGE,
  'MemberOrchard.ApproximateArea.OutOfRange':
    'Enter a non-negative area with at most four decimal places and no loss of precision.',
  'MemberOrchard.CodeAlreadyExists': CODE_ALREADY_IN_USE_MESSAGE,
  'MemberOrchard.ContactInformation.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.Id.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.IsActive.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'MemberOrchard.NotFound': RESOURCE_NOT_FOUND_MESSAGE,
  'MemberOrchard.OrchardCode.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.OrchardCode.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.OrchardName.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.OrchardName.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.Reason.Required': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.Reason.TooLong': VALUE_TOO_LONG_MESSAGE,
  'MemberOrchard.ReasonRequired': REQUIRED_FIELD_MESSAGE,
  'MemberOrchard.RowVersion.InvalidFormat': RELOAD_RECORD_MESSAGE,
  'MemberOrchard.RowVersion.Required': REQUIRED_FIELD_MESSAGE,
  'Unit.AlreadyActive': STATUS_ALREADY_CHANGED_MESSAGE,
  'Unit.AlreadyInactive': STATUS_ALREADY_CHANGED_MESSAGE,
  'Unit.Code.Required': REQUIRED_FIELD_MESSAGE,
  'Unit.Code.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Unit.CodeAlreadyExists': CODE_ALREADY_IN_USE_MESSAGE,
  'Unit.Description.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Unit.Id.Required': REQUIRED_FIELD_MESSAGE,
  'Unit.IsActive.Required': REQUIRED_FIELD_MESSAGE,
  'Unit.Name.Required': REQUIRED_FIELD_MESSAGE,
  'Unit.Name.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Unit.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'Unit.NotFound': RESOURCE_NOT_FOUND_MESSAGE,
  'Unit.RowVersion.InvalidFormat': RELOAD_RECORD_MESSAGE,
  'Unit.RowVersion.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.AlreadyActive': STATUS_ALREADY_CHANGED_MESSAGE,
  'Variety.AlreadyInactive': STATUS_ALREADY_CHANGED_MESSAGE,
  'Variety.Code.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.Code.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Variety.CodeAlreadyExists': CODE_ALREADY_IN_USE_MESSAGE,
  'Variety.Description.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Variety.FruitTypeId.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.Id.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.IsActive.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.Name.Required': REQUIRED_FIELD_MESSAGE,
  'Variety.Name.TooLong': VALUE_TOO_LONG_MESSAGE,
  'Variety.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'Variety.NotFound': RESOURCE_NOT_FOUND_MESSAGE,
  'Variety.RowVersion.InvalidFormat': RELOAD_RECORD_MESSAGE,
  'Variety.RowVersion.Required': REQUIRED_FIELD_MESSAGE,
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
  'MemberOrchard.TargetOwnerId.Required': 'Select an owner account.',
  'MemberOrchard.OwnerInactive': 'This owner account is inactive. Select another owner.',
  'MemberOrchard.OwnerAlreadyAssigned': 'This owner already has an orchard. Select another owner.',
  'Common.UniqueConstraintViolation':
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
  'PlantingRow.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'Zone.NameAlreadyExists': NAME_ALREADY_IN_USE_MESSAGE,
  'Zone.ZoneCodeAllocationFailed':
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
  'CareTask.NotFound': 'Care task was not found.',
  'CareTask.InvalidStatusTransition':
    'This operation is not allowed in the current care task status.',
  'CareTask.RowVersion.Invalid': INVALID_CARE_TASK_VERSION_MESSAGE,
  'CareTask.RowVersion.InvalidFormat': INVALID_CARE_TASK_VERSION_MESSAGE,
  'CareTask.RowVersion.Required': 'Care task version token is required. Reload the latest data.',
  'CareTask.FileSource.Required': 'Select a valid image file to upload.',
  'CareTask.CompletionNotes.MaxLength': 'Completion notes must not exceed 500 characters.',
  'CareTask.OnlyWorkerCanReportCompletion':
    'Only the worker can upload photos and submit the completion report.',
  'CareTask.CompletionReportRequired': 'A completion report with photo evidence is required.',
  'CareTask.PhotoAttachmentIds.Required': 'Upload at least one completion photo (maximum 10).',
  'CareTask.PhotoAttachmentIds.ExceedsLimit': 'You can attach at most 10 completion photos.',
  'Worker.NotFound': 'The selected worker was not found in this orchard.',
  // All 48 cataloged `WorkerPortal.*` error codes.
  'WorkerPortal.AdmissionReceiptId.Required': 'Admission receipt ID is required.',
  'WorkerPortal.AdmissionReceiptId.TooLong': 'Admission receipt ID must not exceed 128 characters.',
  'WorkerPortal.AdmissionReceiptUnavailable':
    'This admission receipt ID is invalid, expired, or no longer available.',
  'WorkerPortal.AdmissionRequiresExplicitRejoin':
    'Your previous join attempt requires an explicit rejoin request.',
  'WorkerPortal.AdmissionSeatBusy': 'The owner-reserved admission seat is currently occupied.',
  'WorkerPortal.Body.NotAllowed': 'This request must not include a request body.',
  'WorkerPortal.CommitAmbiguous':
    'The server commit outcome is ambiguous. Refresh the task and rejoin queue before retrying.',
  'WorkerPortal.CompletionRecordNotFound': 'No completion report was found for this task.',
  'WorkerPortal.CompletionTextField.Invalid': 'Selected completion text field is invalid.',
  'WorkerPortal.CoordinationUnavailable':
    'Worker portal coordination lock timed out. No changes were saved; try again.',
  'WorkerPortal.CredentialRejected':
    'Your worker session is invalid or has expired. Open the invitation link again.',
  'WorkerPortal.DuplicateField': 'Duplicate field detected in the request.',
  'WorkerPortal.HistoryOrdinal.Invalid': 'Completion history entry index is invalid.',
  'WorkerPortal.HistoryRowVersion.InvalidFormat':
    'Completion history version token is invalid. Refresh and try again.',
  'WorkerPortal.HistoryRowVersion.Required':
    'Completion history version token is required. Refresh and try again.',
  'WorkerPortal.InvitationNotFound': 'No active worker invitation exists for this care task.',
  'WorkerPortal.InvitationRejected':
    'This worker invitation link is invalid, revoked, or no longer active.',
  'WorkerPortal.IssueFlag.Invalid': 'Select a valid issue flag.',
  'WorkerPortal.IssueFlag.Required': 'Issue flag is required.',
  'WorkerPortal.JoinIntentMismatch':
    'Your name or phone number does not match your earlier join attempt. Open a new invitation link.',
  'WorkerPortal.Name.MaxLength': 'Worker name must not exceed 100 characters.',
  'WorkerPortal.Name.Required': 'Worker name is required.',
  'WorkerPortal.Note.MaxLength': 'Progress note must not exceed 1000 characters.',
  'WorkerPortal.Note.Required': 'Progress note is required.',
  'WorkerPortal.Page.WindowExceeded':
    'Requested page offset exceeds the maximum pagination window.',
  'WorkerPortal.PageNumber.OutOfRange': 'Page number is out of range.',
  'WorkerPortal.PageSize.OutOfRange': 'Page size must be between 1 and 100.',
  'WorkerPortal.PhoneNumber.MaxLength': 'Phone number must not exceed 20 characters.',
  'WorkerPortal.PhoneNumber.Required': 'Phone number is required.',
  'WorkerPortal.PhotoAttachmentIds.Duplicate':
    'Duplicate completion photo attachments are not allowed.',
  'WorkerPortal.PhotoAttachmentIds.InvalidItem':
    'One or more selected photo attachment IDs are invalid.',
  'WorkerPortal.PhotoId.Required': 'Photo ID is required.',
  'WorkerPortal.ProjectionUnavailable':
    'Completion history data is temporarily unavailable. Try again shortly.',
  'WorkerPortal.RateLimitUnavailable':
    'Rate limiting service is temporarily unavailable. Try again shortly.',
  'WorkerPortal.RejoinDenied': 'The orchard owner denied your rejoin request.',
  'WorkerPortal.RejoinNotReady': 'Your rejoin request is still waiting for orchard owner approval.',
  'WorkerPortal.RequestExpired':
    'This rejoin request has expired. Refresh the queue to check newer requests.',
  'WorkerPortal.RequestId.Required': 'Rejoin request ID is required.',
  'WorkerPortal.RequestNotFound': 'The worker rejoin request was not found.',
  'WorkerPortal.RequestNotPending':
    'This rejoin request is no longer pending approval. Refresh the queue.',
  'WorkerPortal.RequestRowVersion.InvalidFormat':
    'Rejoin request version token format is invalid. Reload the queue and try again.',
  'WorkerPortal.RequestRowVersion.Required':
    'Rejoin request version token is required. Reload the queue and try again.',
  'WorkerPortal.SecurityStateUnavailable':
    'Worker invitation security state is temporarily unavailable. Try again.',
  'WorkerPortal.SelectedWorkerId.Required':
    'Select or enter a valid worker ID to approve this rejoin request.',
  'WorkerPortal.TaskId.Required': 'Care task ID is required.',
  'WorkerPortal.TaskRowVersion.InvalidFormat':
    'Care task version token format is invalid. Reload the queue and try again.',
  'WorkerPortal.TaskRowVersion.Required':
    'Care task version token is required. Reload the queue and try again.',
  'WorkerPortal.UnknownField': 'Unsupported field detected in the request.',
  // All 11 cataloged `Storage.*` error codes.
  'Storage.BlobUnavailable': 'Photo storage service is temporarily unavailable. Try again.',
  'Storage.CapacityUnknownOrExceeded': 'Photo storage capacity limit is exceeded or unavailable.',
  'Storage.CommitAmbiguous':
    'Photo upload finalization status is unknown. Refresh or try uploading again.',
  'Storage.DailyIngestionCeilingExceeded':
    'Daily photo upload quota has been reached. Try again later.',
  'Storage.DatabaseUnavailable': 'Photo storage database is temporarily unavailable. Try again.',
  'Storage.DecoderBusy': 'Image processing service is busy. Try uploading again.',
  'Storage.IngressBusy': 'Too many uploads are running right now. Try again shortly.',
  'Storage.LockCancelled': 'Photo upload accounting lock was cancelled. Try again.',
  'Storage.LockFailed': 'Unexpected storage lock failure occurred while saving the photo.',
  'Storage.LockTimeout': 'Photo upload accounting lock timed out. Try again.',
  'Storage.PayloadTooLarge': 'Selected photo exceeds the maximum allowed size of 10 MB.',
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
  'CareAction.NotFound': 'Selected planned care action was not found.',
  'CareSchedule.ConsistentReadUnavailable':
    'Care schedule snapshot read is temporarily unavailable. No data was changed; try again.',
  'CareTask.AmbiguousCarePlanAdjustment':
    'Multiple care plan adjustments conflict on the same effective date.',
  'CareTask.CancellationReasonRequired': 'Cancellation reason is required.',
  'CareTask.CropSeasonNotActive':
    'Routine care tasks can only be created for an active crop season.',
  'CareTask.CropSeasonRequired': 'Crop season and stage are required for routine care tasks.',
  'CareTask.CrossOrchardTarget': 'The selected target or resource does not belong to this orchard.',
  'CareTask.DetailsLockedAfterStart':
    'This care task is no longer scheduled, so details and schedule changes are locked.',
  'CareTask.DuplicateAssignment': 'Duplicate inventory item or worker assignment on the care task.',
  'CareTask.ExpectedCareTaskAlreadyExists':
    'A care task already exists for this occurrence. Open it from the care schedule or task list.',
  'CareTask.InsufficientMaterialReservation': 'Insufficient reserved material quantity to release.',
  'CareTask.InvalidLaborCost': 'Total labor cost must be 0 or more with at most 2 decimal places.',
  'CareTask.InvalidPlannedQuantity': 'Planned quantity must be greater than 0.',
  'CareTask.InvalidResourceQuantity': 'Resource quantity is invalid.',
  'CareTask.InvalidStructuralAdjustmentInterval':
    'Care plan adjustment interval must be greater than 0.',
  'CareTask.InvitationInvalid': 'Worker invitation is invalid or inactive.',
  'CareTask.InvitationNotAllowed':
    'Worker invitations are only allowed while the care task is scheduled or in progress.',
  'CareTask.LaborCostCorrectionReasonRequired': 'Enter a reason for changing the recorded cost.',
  'CareTask.LaborCostNotAllowed':
    'This task is not completed or verified, so its labor cost cannot be recorded.',
  'CareTask.LaborCostUnchanged': 'The amount and note have not changed.',
  'CareTask.OnlyOwnerCanVerify': 'Only the orchard owner can verify or request rework on a task.',
  'CareTask.ExecutionDateOutsideDueWindow': 'Execution date must be within the scheduling window.',
  'CareTask.ExecutionDate.PastDateNotAllowed': 'Execution date cannot be earlier than today.',
  'CareTask.PastExecutionDateNotAllowed': 'Execution date cannot be earlier than today.',
  'CareTask.ReworkReasonRequired': 'Rework reason is required.',
  'CareTask.ToolQuantityMismatch':
    'Returned, damaged, and lost quantities must sum to the planned tool quantity.',
  'CareTask.TreatmentRequired': 'Corrective care tasks require an active finding and treatment.',
  'CropSeason.ActiveSeasonAlreadyExists':
    'An active crop season already exists for this zone and variety.',
  'CropSeason.ActiveStageAlreadyExists': 'An active stage already exists for this crop season.',
  'CropSeason.AdjustmentAlreadyExistsForDate':
    'An adjustment already exists for this care action on the selected effective date.',
  'CropSeason.AdjustmentBacklogPending':
    'Too many pending adjustments are queued for this care action (maximum 50).',
  'CropSeason.AdjustmentChainBlocked':
    'Adjustments for this care action are blocked by a previously failed adjustment.',
  'CropSeason.AdjustmentOrderViolation':
    'An earlier due pending adjustment exists and must be applied first.',
  'CropSeason.AdjustmentReasonRequired': 'Adjustment reason is required.',
  'CropSeason.AppliedTimestampRequired':
    'A valid UTC timestamp is required for applying the adjustment.',
  'CropSeason.BackdatedAdjustmentConflict':
    'Effective date cannot be on or before an adjustment that has already been applied.',
  'CropSeason.BaselineLifecycleMismatch':
    'Baseline lifecycle template does not match this crop season.',
  'CropSeason.BaselineLifecycleRequired':
    'A baseline lifecycle template is required to transition to the next stage.',
  'CropSeason.CareActionNotFound': 'Care action was not found in the seasonal care plan.',
  'CropSeason.CarePlanAlreadyApplied':
    'A seasonal care plan has already been applied to this crop season.',
  'CropSeason.CarePlanReadLimitExceeded':
    'This seasonal care plan exceeds the display read limit of 200 expected care items.',
  'CropSeason.CycleIntervalNotAllowedForOneTime':
    'Cycle interval cannot be set for a one-time care action.',
  'CropSeason.InitialSeasonalStageMismatch':
    'Initial seasonal stage does not belong to the selected growth stage.',
  'CropSeason.InvalidAdjustmentPayload':
    'Adjustment details are invalid or mutually exclusive fields were provided.',
  'CropSeason.InvalidAdjustmentStatusTransition':
    'This care plan adjustment is already finalized and cannot transition.',
  'CropSeason.InvalidCareActionInOneTimeDates':
    'One or more one-time care actions do not belong to the initial seasonal stage.',
  'CropSeason.InvalidCycleIntervalDays':
    'Cycle interval must be a whole number greater than 0 days.',
  'CropSeason.InvalidDates': 'Season end date must be on or after the start date.',
  'CropSeason.InvalidFailureErrorCode': 'The adjustment failure code is invalid.',
  'CropSeason.InvalidSeasonalStageInExpectedReviewDates':
    'One or more seasonal stages in expected review dates do not belong to the pinned growth stage.',
  'CropSeason.InvalidStageTransition':
    'The selected stage cannot transition in its current status.',
  'CropSeason.KeepReviewRequiresReasonAndNextDate':
    'Keeping the current stage requires a reason and a next review date after the review date.',
  'CropSeason.LifecycleStageNotFound':
    'Selected growth stage does not belong to the baseline lifecycle.',
  'CropSeason.NoActivePlantsInZone':
    'The selected zone does not contain any active plants of the selected variety.',
  'CropSeason.NoCarePlan': 'Seasonal care plan has not been applied to this crop season yet.',
  'CropSeason.NotFound': 'The selected crop season no longer exists. Select another one.',
  'CropSeason.ObservationsRequired': 'Field observations are required.',
  'CropSeason.OneTimeDateNotAllowedForRecurring':
    'A one-time date cannot be set for a recurring care action.',
  'CropSeason.OneTimeExpectedDateRequired':
    'Provide an expected date for every one-time care action in the initial seasonal stage.',
  'CropSeason.PendingExceptionAlreadyExists':
    'A request for cooperative exception review is already pending for this care action.',
  'CropSeason.ProtocolNotEffective':
    'This protocol is not effective for the orchard. Reload the protocol before continuing.',
  'CropSeason.ProtocolNotPublished': 'The selected VietGAP protocol version must be published.',
  'CropSeason.ProtocolScopeExcluded':
    'This orchard is outside the scope of the selected VietGAP protocol.',
  'CropSeason.SeasonNameRequired': 'Season name is required.',
  'CropSeason.SeasonNotActive': 'This operation is only available for active crop seasons.',
  'CropSeason.SeasonalStageNotFound':
    'The next seasonal stage was not found in the baseline lifecycle.',
  'CropSeason.StageNotFound': 'Crop season stage was not found.',
  'CropSeason.TargetStageMismatch':
    'The target stage is inactive or does not match the active stage.',
  'CropSeason.UnfinishedTasksRemain':
    'All care tasks in the current stage must be verified or cancelled before transitioning stages.',
  'CropSeason.UnresolvedMandatoryObligations':
    'Resolve all due mandatory VietGAP obligations before transitioning stages or closing the crop season.',
  'CropSeason.VarietyMismatch':
    'Baseline lifecycle variety does not match the selected crop season variety.',
  'Finding.AlreadyResolved': 'This finding is already resolved and can no longer be modified.',
  'Finding.CrossOrchardTarget':
    'The selected target or linked inspection does not belong to this orchard.',
  'Finding.InvalidScope': 'Provide exactly one affected target matching the selected scope.',
  'Finding.NotFound': 'Finding was not found.',
  'Finding.ObservationRequired': 'Observation is required.',
  'Finding.PhotoNotFound': 'Finding photo was not found.',
  'Finding.TooManyPhotos': 'Maximum limit of 10 photos per finding has been reached.',
  'HarvestRecord.DiscardedQuantityExceedsAllowedRange': 'The discarded quantity is too large.',
  'HarvestRecord.DiscardedQuantityMustBeNonNegative': 'The discarded quantity cannot be negative.',
  'HarvestRecord.DiscardedQuantityScaleExceeded': QUANTITY_SCALE_MESSAGE,
  'HarvestRecord.EnteredQuantityExceedsAllowedRange': HARVEST_QUANTITY_TOO_LARGE_MESSAGE,
  'HarvestRecord.EnteredQuantityMustBePositive':
    'The total harvested quantity must be greater than 0.',
  'HarvestRecord.EnteredQuantityScaleExceeded': QUANTITY_SCALE_MESSAGE,
  'HarvestRecord.ExceedsTotalHarvested':
    'The discarded quantity exceeds the total harvested quantity.',
  'HarvestRecord.HarvestDateBeforeSeasonStart':
    'The harvest date cannot be before the crop season start date.',
  'HarvestRecord.InvalidMassUnit': 'Choose kg, quintal or tonne.',
  'HarvestRecord.MeasurementUnitInactive': 'This unit is no longer in use. Choose another unit.',
  'HarvestRecord.NormalizedQuantityOverflow': HARVEST_QUANTITY_TOO_LARGE_MESSAGE,
  'HarvestRecord.NotFound': 'This harvest record no longer exists.',
  'HarvestRecord.SeasonClosed':
    'The crop season is closed, so new harvests cannot be recorded. You can still correct recorded harvests.',
  'InputProduct.AlreadyActive': 'The product is already in use.',
  'InputProduct.AlreadyInactive': 'The product is already retired.',
  'InputProduct.InUse':
    'This product is used by input campaigns or orchard inventory and cannot be deleted. Retire it instead.',
  'InputProduct.NameAlreadyExists':
    'A product with the same name and manufacturer already exists (it may be retired). Change the name or manufacturer.',
  'Inspection.CrossOrchardTarget': 'The selected target does not belong to this orchard.',
  'Inspection.FutureDateNotAllowed': 'Inspection date cannot be in the future.',
  'Inspection.InvalidScope': 'Provide exactly one target matching the selected inspection scope.',
  'Inspection.NotFound': 'Inspection was not found.',
  'InventoryItem.AdjustmentNoChange':
    'The physical quantity equals the current stock. There is nothing to adjust.',
  'InventoryItem.AdjustmentValueOutOfRange':
    'The adjustment is outside the range the system can store. Check the physical quantity.',
  'InventoryItem.AlreadyActive': 'The item is already active.',
  'InventoryItem.AlreadyRetired': 'The item is already retired.',
  'InventoryItem.ConversionFactorLocked':
    'The default conversion factor cannot change after the first stock receipt.',
  'InventoryItem.DuplicateName':
    'Another active inventory item in this orchard already has this name.',
  'InventoryItem.InputProductInactive':
    'The shared product was just retired. Choose another product.',
  'InventoryItem.InsufficientSourcePool':
    'Insufficient reusable tool inventory pool quantity to record the selected status.',
  'InventoryItem.InvalidConversionFactor':
    'Conversion factor must be greater than 0 with at most 4 decimal places.',
  'InventoryItem.InvalidItemType':
    'Tools cannot be linked to a shared product, have a purchase package or a conversion factor other than 1.',
  'InventoryItem.InvalidReceiptPrice': 'The package price is invalid for this item.',
  'InventoryItem.InvalidToolPrice': 'The total amount is invalid for this tool.',
  'InventoryItem.InvalidToolQuantity': 'The quantity is invalid for this tool.',
  'InventoryItem.InvalidTransition': 'This status change is not allowed. Choose another pair.',
  'InventoryItem.ItemNameRequired': 'Item name is required.',
  'InventoryItem.ItemRetired': 'This item is retired and cannot be edited. Reactivate it first.',
  'InventoryItem.NotFound': 'The item no longer exists.',
  'InventoryItem.PackageUnitInactive':
    'The selected purchase package unit is inactive. Choose another unit.',
  'InventoryItem.ProductAlreadyMapped':
    'This shared product is already linked to another item of this orchard (including retired items). Choose another product or remove the link.',
  'InventoryItem.ReceiptValueOutOfRange':
    'The received quantity or total value is out of range. Check the package quantity and price.',
  'InventoryItem.StockUnitInactive': 'The stock unit was just retired. Choose another unit.',
  'InventoryItem.ToolPurchaseValueOutOfRange':
    'The purchase value is out of range. Check the quantity and total amount.',
  'InventoryItem.ToolStatusValueOutOfRange':
    'The status change is outside the range the system can store.',
  'InventoryItem.UnitCannotBeChanged':
    'This item already has stock movements, so its stock unit cannot be changed.',
  'MemberOrchard.ZonesOutsideCorrectedBoundary':
    'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
  'OperationalExpense.NotFound': 'This expense no longer exists.',
  'OperationalExpense.RelatedCareTaskCancelled':
    'The selected task was cancelled, so the expense cannot be linked to it. Select another task.',
  'Plant.ActivePlantAlreadyExistsAtPosition':
    'An active plant already exists at this plant position.',
  'Plant.AllPositionsOccupied':
    'All selected plant positions are already occupied by active plants.',
  'Plant.AlreadyActive': 'This plant is already active.',
  'Plant.BatchSizeExceeded': 'You can register at most 500 plant positions in one request.',
  'Plant.CannotChangeTerminalPlant':
    'This plant has already ended its lifecycle and cannot be modified.',
  'Plant.CannotEndNonActivePlant': 'Only active plants can transition to a terminal status.',
  'Plant.CurrentPlantChanged':
    'The plant at this position changed in another session. Reload position history before continuing.',
  'Plant.InvalidLifecycleStatus': 'The plant lifecycle status is invalid.',
  'Plant.InvalidReplacementTerminalStatus':
    'Replacing an active plant must end the previous plant as Removed or Ended.',
  'Plant.InvalidTerminalStatus': 'Select a valid terminal status (Dead or Removed).',
  'Plant.NoPlantToReplace':
    'This position has never had a plant. Register a new plant instead of replacing.',
  'Plant.NotFound': 'Plant was not found.',
  'Plant.OccupiedPositionsConfirmationRequired':
    'Some selected positions are already occupied. Confirm skipping them to plant the remaining empty positions.',
  'Plant.OpenTasksNotConfirmed':
    'This plant has open care or corrective tasks that must be confirmed before continuing.',
  'Plant.PlantingDateInFuture': 'Planting date cannot be in the future.',
  'Plant.PositionRequiresReplacement':
    'One or more positions previously had plants and must be handled via the plant replacement workflow.',
  'Plant.ReplacementPlantingDateBeforeOldPlantEffectiveDate':
    'Replacement planting date cannot be earlier than the previous plant status effective date.',
  'Plant.RowHasNoPositions':
    'This planting row has no configured physical plant positions. Configure row positions on the map first.',
  'Plant.StaleConfirmationSnapshot':
    'Position occupancy changed before confirmation. Positions have been refreshed; review and try again.',
  'Plant.StatusEffectiveDateBeforePlantingDate':
    'Status effective date cannot be earlier than the planting date.',
  'Plant.StatusEffectiveDateInFuture': 'Status effective date cannot be in the future.',
  'Plant.StatusEffectiveDateMismatchWithPlantingDate':
    'For an active plant, status effective date must match the planting date.',
  'Plant.StatusReasonNotAllowedForActiveStatus':
    'Status reason is not allowed when initial status is Active.',
  'Plant.StatusReasonRequired': 'Status reason is required.',
  'PlantPosition.AppendRequiresExistingPositions':
    'Appending positions requires existing positions on the planting row.',
  'PlantPosition.CannotRegenerateWithPlants':
    'Cannot regenerate positions for a row that already has plants.',
  'PlantPosition.ConcurrencyConflict':
    'Plant position was updated by another session. Reload the latest data.',
  'PlantPosition.InvalidCoordinates': 'Plant position coordinates are invalid.',
  'PlantPosition.InvalidPositionCode': 'Plant position code must be positive.',
  'PlantPosition.InvalidSrid': 'Plant position coordinates must use SRID 4326.',
  'PlantPosition.LayoutStale': 'Row layout changed in another session. Reload before continuing.',
  'PlantPosition.NotFound': 'Plant position was not found.',
  'PlantPosition.NotWithinZonePolygon':
    'Plant position coordinates must be inside the zone polygon.',
  'PlantPosition.ReductionNotSupported':
    'Reducing the number of positions on a planting row is not supported.',
  'PlantPosition.ResourceBudgetExceeded': 'Position generation exceeds resource budget limits.',
  'PlantPosition.RowLengthExhausted': 'Planting row length cannot accommodate more positions.',
  'PlantingRow.CannotDeleteWithHistory': 'Cannot delete planting row with historical data.',
  'PlantingRow.CannotDeleteWithPositions':
    'Cannot delete this planting row because it contains plant positions.',
  'PlantingRow.DistanceCalculationFailed': 'Geodesic distance calculation failed on server.',
  'PlantingRow.InvalidGeometry': 'Planting row geometry is invalid or empty.',
  'PlantingRow.NotFound': 'Planting row was not found.',
  'PlantingRow.NotWithinZonePolygon': 'Planting row line must be entirely within the zone polygon.',
  'PlantingRow.RowCodeAlreadyExists':
    'This row code already exists in the zone. Please choose a different code.',
  'SeasonProductionSummary.AlreadyPublished':
    'Production summary has already been published for this crop season.',
  'SeasonProductionSummary.CropSeasonIdRequired': 'Crop season ID is required.',
  'SeasonProductionSummary.NoHarvestRecords': 'No harvest records exist for this crop season yet.',
  'SeasonProductionSummary.NotFound':
    'Production summary has not been published for this crop season yet.',
  'SeasonProductionSummary.PublishedByUserIdRequired':
    'Publisher user account is required to publish production summary.',
  'SeasonProductionSummary.PublisherUnauthorized':
    'You are not authorized to publish the production summary for this crop season.',
  'SeasonProductionSummary.TotalYieldExceedsAllowedRange': 'Total yield exceeds the allowed range.',
  'SeasonProductionSummary.TotalYieldMustBePositive': 'Total yield must be greater than 0.',
  'SeasonProductionSummary.TotalYieldScaleExceeded': 'Total yield has too many decimal places.',
  'Variety.Inactive': 'The selected variety is inactive. Choose an active variety.',
  'VarietyLifecycle.ActiveLifecycleAlreadyExists':
    'An active lifecycle template already exists for this variety in the orchard.',
  'VarietyLifecycle.AdoptionNotFound': 'No protocol adoption record was found for this orchard.',
  'VarietyLifecycle.AdoptionSuperseded':
    'This protocol adoption record is no longer current. Reload the protocol before acknowledging.',
  'VarietyLifecycle.CannotUpdateHistoricalVersion':
    'Historical lifecycle versions are read-only and cannot be updated.',
  'VarietyLifecycle.CareTypeRequired': 'Care type is required.',
  'VarietyLifecycle.DuplicateStageOrder':
    'Stage order must be unique within the same parent scope.',
  'VarietyLifecycle.EffectiveDatePrecedesCurrent':
    'New version effective date must be on or after the current version effective date.',
  'VarietyLifecycle.ExceptionAdjustmentNotFound': 'The care plan exception request was not found.',
  'VarietyLifecycle.ExceptionAlreadyReviewed':
    'This protocol exception request has already been reviewed or is no longer pending.',
  'VarietyLifecycle.InvalidDefaultQuantity': 'Default quantity must be greater than 0.',
  'VarietyLifecycle.InvalidRecurrenceRule': 'Care action recurrence configuration is invalid.',
  'VarietyLifecycle.InvalidStageOrder': 'Stage order must be greater than 0.',
  'VarietyLifecycle.InvalidVersion': 'Lifecycle version must be at least 1.',
  'VarietyLifecycle.ImpactChanged': 'Review the current publication impact before publishing.',
  'VarietyLifecycle.ScopeConflict':
    'The protocol dates or orchard scopes conflict. Contact the cooperative.',
  'VarietyLifecycle.NotFound': 'Variety lifecycle template was not found.',
  'VarietyLifecycle.SeasonalStagesRequired':
    'At least one growth stage must contain at least one seasonal stage.',
  'VarietyLifecycle.StageNameRequired': 'Growth stage name is required.',
  'VarietyLifecycle.StagesRequired': 'At least one growth stage is required.',
  'Zone.CannotDeleteWithHistory': 'Cannot delete zone with historical data.',
  'Zone.CannotDeleteWithRows': 'Cannot delete this zone because it contains planting rows.',
  'Zone.DoesNotContainAllPlantingRows': 'Zone does not contain all planting rows.',
  'Zone.NotFound': 'Selected zone was not found.',
  'Zone.NotWithinOrchardBoundary': 'Zone polygon is not within member orchard boundary.',
  'Zone.OrchardBoundaryRequired': 'Orchard boundary is required.',
  'Zone.OverlapsWithExistingZone': 'Zone polygon overlaps with an existing zone.',
  'Zone.ZoneCodeAlreadyExists':
    'This zone code already exists in the orchard. Please choose a different code.',
  'Attachment.ContentNotFound': 'The attached file content could not be found.',
  'Attachment.NotFound': 'The attachment was not found.',
  'CampaignItem.NotFound': 'The purchase round item was not found.',
  'Dashboard.NotFound': 'The requested dashboard data was not found.',
  'Dashboard.OrchardNotFound': ACCOUNT_WITHOUT_ORCHARD_MESSAGE,
  'HarvestRecord.OrchardOwnershipMismatch': 'The harvest record does not belong to your orchard.',
  'InputHandover.AlreadyConfirmed': 'This material handover has already been confirmed.',
  'InputHandover.NotFound': 'The material handover record was not found.',
  'MemberOrchard.BoundaryRequiresActiveOrchard':
    'The orchard must be active before configuring its boundary.',
  'MemberOrchard.NotFoundForOwner': ACCOUNT_WITHOUT_ORCHARD_MESSAGE,
  'Notification.NotFound': 'The notification was not found.',
  'Orchard.BoundaryModificationForbidden':
    'Orchard boundary cannot be modified from administrative settings. Use the Orchard Map instead.',
  'RevenueTransaction.NotFound': 'The revenue transaction was not found.',
  'RevenueTransaction.OrchardOwnershipMismatch':
    'The revenue transaction does not belong to your orchard.',
  'SecurityOperation.BindingConflict':
    'This security request conflicts with an earlier attempt. Reload and try again.',
  'SecurityOperation.CredentialAlreadyIssued':
    'A temporary password was already issued for this reset request.',
  'SecurityOperation.NotAuthorized':
    'Only cooperative representatives are authorized to perform this security action.',
  'SecurityOperation.Pending':
    'A previous security operation is still being processed. Please wait and try again.',
  'SupplierDelivery.NotFound': 'The supplier delivery record was not found.',
  'User.AccessResetDeliveryFailed':
    'Could not send the access reset email right now. Please try again later.',
  'User.ContactEmailNotVerified': 'The account email has not been verified yet.',
  'User.EmailAlreadyVerified': 'This email address is already verified.',
  'User.EmailUnchanged': 'Enter a different email address from the current account email.',
  'User.EmailVerificationCooldown':
    'Please wait before requesting another email verification code.',
  'Worker.DuplicatePhoneInOrchard':
    'A worker with this phone number already exists in your orchard.',
  'Zone.MapReadLimitExceeded': 'The orchard zone data exceeds the map display limit.',
  'User.InvalidEmailVerificationCode': 'The email verification code is invalid or has expired.',
  'User.InvalidAccessResetToken': 'The access reset link is invalid or has expired.',
  'User.CannotDeleteSelf': 'You cannot delete your own account.',
  'MemberOrchard.InvalidBoundaryGeometry': 'Boundary geometry is invalid or empty.',
  'MemberOrchard.InvalidBoundarySrid': 'Boundary coordinates must use WGS84 (SRID 4326).',
  'MemberOrchard.InvalidOwnerId': 'Select a valid orchard owner account.',
  'Zone.InvalidGeometry': 'Zone polygon geometry is invalid or empty.',
  'Zone.InvalidSrid': 'Zone polygon coordinates must use WGS84 (SRID 4326).',
  'PlantingRow.InsufficientPoints': 'Planting row line must contain at least 2 points.',
  'PlantingRow.InvalidSrid': 'Planting row coordinates must use WGS84 (SRID 4326).',
  'PlantPosition.CannotDeleteWithActivePlant':
    'Cannot delete a plant position that currently has an active plant.',
  'PlantPosition.CannotClearRowWithActivePlants':
    'Cannot clear positions from a planting row that still has active plants.',
  'MemberOrchard.BoundaryRequiredForRelocation':
    'Configure an orchard boundary first before relocating the orchard.',
  'Zone.AlreadyHasPlantingRows':
    'This zone already contains planting rows. Clear or use a zone without existing rows.',
  'Zone.InsufficientAreaForAutoLayout':
    'The zone polygon is too small for the requested boundary margin and layout spacing.',
  'Zone.VersionLayoutIncompatibleWithCurrentPolygon':
    'The layout from the selected version does not fit cleanly inside the current zone polygon.',
  'OrchardLayoutVersion.NotFound': 'The orchard layout version was not found.',
  'OrchardLayoutVersion.CannotDeleteSystemVersion':
    'System-generated layout versions cannot be deleted.',
  'OrchardLayoutVersion.MaxManualVersionsExceeded':
    'Maximum manual layout versions reached. Delete an older manual version before creating a new one.',
  'OrchardLayoutVersion.SourceZoneNotFoundInVersion':
    'The selected source zone was not found in this layout version.',
  'MemberOrchard.BoundaryOverlapsAnotherOrchard':
    'The orchard boundary overlaps another orchard. Adjust the boundary and save again.',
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
