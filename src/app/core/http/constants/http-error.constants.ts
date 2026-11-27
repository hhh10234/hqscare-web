import { API_ERROR_CODES } from '../api-error-codes';
/**
 * Centralized HTTP error constants and partial mappings from backend error codes and HTTP statuses to English text translation keys.
 * Used for typed partial lookups and localized error message resolution.
 */

/**
 * Partial mapping from backend error codes to standard English text translation keys.
 */
export const BACKEND_ERROR_MESSAGES: Readonly<Partial<Record<string, string>>> = {
  [API_ERROR_CODES.User_InvalidAccessResetToken]:
    'This reset link has expired or was already used. Ask the cooperative for a new link.',
  [API_ERROR_CODES.User_InvalidEmailVerificationCode]:
    'The verification code is invalid or expired. Request a new code.',
  [API_ERROR_CODES.User_EmailVerificationCooldown]:
    'Please wait before requesting another verification code.',
  // FE-02 output contract fulfillment (UC-023 to UC-032).
  [API_ERROR_CODES.OutputContract_CodeAlreadyExists]: 'This contract code is already in use.',
  [API_ERROR_CODES.OutputContract_NotFound]: 'The output contract was not found.',
  [API_ERROR_CODES.OutputContract_ContractAlreadyCompleted]:
    'This contract is already completed and can no longer change.',
  [API_ERROR_CODES.OutputContract_ExpiryDatePrecedesSigning]:
    'The expiry date cannot be before the signing date.',
  [API_ERROR_CODES.OutputContract_ExpiryDate_PrecedesSigning]:
    'The expiry date cannot be before the signing date.',
  [API_ERROR_CODES.OutputContract_DeliveryDeadline_InPast]:
    'Choose a delivery deadline from today onward.',
  [API_ERROR_CODES.OutputContract_Items_Required]: 'Add at least one contract item.',
  [API_ERROR_CODES.OutputContract_Items_RequiredField]: 'Complete every contract item row.',
  [API_ERROR_CODES.OutputContract_Items_InvalidValue]: 'A contract item has an invalid value.',
  [API_ERROR_CODES.OutputContract_UploadRowVersions_InvalidValue]:
    'An attached document changed or expired. Attach it again.',
  [API_ERROR_CODES.ContractItem_NotFound]: 'The contract item was not found.',
  [API_ERROR_CODES.OutputContract_ContractCompletionConditionsNotMet]:
    'The contract cannot be completed yet: every item needs enough accepted quantity and no lot may await inspection.',
  [API_ERROR_CODES.OutputContract_BuyerDeliveryExceedsAcceptedQuantity]:
    'The quantity cannot exceed the accepted quantity.',
  [API_ERROR_CODES.OutputContract_FinalHandoverDocumentRequired]:
    'Attach at least one final delivery receipt.',
  [API_ERROR_CODES.OutputContract_FinalUploadIds_Required]:
    'Attach at least one final delivery receipt.',
  [API_ERROR_CODES.OutputContract_HandoverDate_InFuture]:
    'The handover date cannot be in the future.',
  [API_ERROR_CODES.OutputContract_BuyerDeliveries_InvalidValue]:
    'Enter a non-negative quantity with at most four decimal places.',
  [API_ERROR_CODES.Attachment_UnsupportedFileType]:
    'Only PDF, JPEG, PNG, DOCX and XLSX files are accepted.',
  [API_ERROR_CODES.Attachment_InvalidFileContent]:
    'The file content is empty or does not match its type.',
  [API_ERROR_CODES.Attachment_UploadExpired]: 'An attached document expired. Attach it again.',
  [API_ERROR_CODES.Attachment_UploadNotFound]: 'An attached document is no longer available.',
  [API_ERROR_CODES.Attachment_UploadConflict]:
    'An attached document changed or was already used. Attach it again.',
  [API_ERROR_CODES.OrchardSupplyRequest_NotFound]: 'The supply request was not found.',
  [API_ERROR_CODES.OrchardSupplyRequest_InvalidStatusTransition]:
    'Only draft supply requests can be edited or published.',
  [API_ERROR_CODES.OrchardSupplyRequest_ResponseDeadlineExpired]:
    'The response deadline of this supply request has passed.',
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadlineExceedsDelivery]:
    'Choose both deadlines; the response deadline cannot be after the delivery deadline.',
  [API_ERROR_CODES.SupplyRequestItem_ResponseDeadline_ExceedsDelivery]:
    'Choose both deadlines; the response deadline cannot be after the delivery deadline.',
  [API_ERROR_CODES.SupplyRequestItem_NotFound]: 'The supply request item was not found.',
  [API_ERROR_CODES.OutputCommitment_AlreadyCommitted]:
    'Your orchard already committed to this item. Revise the existing commitment instead.',
  [API_ERROR_CODES.OutputCommitment_AlreadyWithdrawn]: 'This commitment was already withdrawn.',
  [API_ERROR_CODES.OutputCommitment_ResponseDeadlineExpired]:
    'The response deadline has passed; commitments can no longer change.',
  [API_ERROR_CODES.OutputCommitment_NotFound]: 'The commitment was not found.',
  [API_ERROR_CODES.OutputCommitment_QuantityMustBePositive]:
    'Enter a positive quantity with at most four decimal places.',
  [API_ERROR_CODES.OutputCommitment_QuantityPrecisionInvalid]:
    'Enter a positive quantity with at most four decimal places.',
  [API_ERROR_CODES.ContractAllocation_SnapshotStale]:
    'Commitments or allocations changed since the preview. Preview the plan again.',
  [API_ERROR_CODES.ContractAllocation_ConfirmationRequired]:
    'Confirm every warning of the preview before applying.',
  [API_ERROR_CODES.ContractAllocation_NegativeAllocatedQuantity]:
    'Enter a nonnegative quantity with at most four decimal places.',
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
  [API_ERROR_CODES.DeliveryLot_DeliveredQuantityMustBePositive]:
    'Enter a positive quantity with at most four decimal places.',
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
  [API_ERROR_CODES.InputCampaign_Allocations_OutOfRange]:
    'Select between one and 100 allocation rows.',
  [API_ERROR_CODES.InputCampaign_Allocations_Required]:
    'Select between one and 100 allocation rows.',
  [API_ERROR_CODES.InputCampaign_PurchasedQuantity_OutOfRange]:
    'Enter a nonnegative quantity with at most four decimal places.',
  [API_ERROR_CODES.InputDemand_AllocatedQuantity_OutOfRange]:
    'Enter a nonnegative quantity with at most four decimal places.',
  [API_ERROR_CODES.InputCampaign_UnitPrice_OutOfRange]:
    'Enter a nonnegative VND price with at most two decimal places.',
  [API_ERROR_CODES.InputCampaign_SupplierReference_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.InputCampaign_PurchasedQuantity_Required]: 'This field is required.',
  [API_ERROR_CODES.InputDemand_AllocatedQuantity_Required]: 'This field is required.',
  [API_ERROR_CODES.InputCampaign_UnitPrice_Required]: 'This field is required.',
  [API_ERROR_CODES.InputCampaign_SupplierReference_Required]: 'This field is required.',
  [API_ERROR_CODES.InputCampaign_ExpectedDeliveryDate_Required]: 'This field is required.',
  [API_ERROR_CODES.User_Identifier_Required]: 'Username or email is required.',
  [API_ERROR_CODES.User_Identifier_TooShort]: 'Username or email is too short.',
  [API_ERROR_CODES.User_Identifier_TooLong]: 'Username or email is too long.',
  [API_ERROR_CODES.User_Identifier_InvalidFormat]: 'Enter a valid username or email address.',
  [API_ERROR_CODES.User_EmailChangeCooldown]:
    'Please wait before requesting another verification code.',
  [API_ERROR_CODES.User_InvalidEmailChangeCode]: 'The verification code is invalid or has expired.',
  [API_ERROR_CODES.User_Code_Required]: 'This field is required.',
  [API_ERROR_CODES.User_Code_InvalidFormat]: 'Enter the 6-digit code.',
  [API_ERROR_CODES.User_PhoneNumber_Required]: 'This field is required.',
  [API_ERROR_CODES.User_PhoneNumberAlreadyExists]: 'This phone number is already in use.',
  [API_ERROR_CODES.User_OrchardId_Required]: 'Select an orchard.',
  [API_ERROR_CODES.User_CurrentPassword_Required]: 'This field is required.',
  [API_ERROR_CODES.User_InvalidCurrentPassword]: 'The current password is incorrect.',
  [API_ERROR_CODES.User_Reason_Required]: 'This field is required.',
  [API_ERROR_CODES.User_Reason_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.User_RowVersion_Required]: 'Reload the record before saving again.',
  [API_ERROR_CODES.User_IdentityVerified_Required]:
    "Confirm that you have verified the owner's identity.",
  [API_ERROR_CODES.User_NotFound]: 'Requested resource not found.',
  [API_ERROR_CODES.User_StatusAlreadySet]: 'The status has already changed. Reload the record.',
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
  [API_ERROR_CODES.InputDemand_QuantityMustBePositive]:
    'Enter a positive quantity with at most four decimal places.',
  [API_ERROR_CODES.InputDemand_RequestedQuantity_OutOfRange]:
    'Enter a positive quantity with at most four decimal places.',
  [API_ERROR_CODES.InputDemand_RequestExceedsOfferedQuantity]:
    'The requested quantity exceeds the available offer. Review your quantity.',
  [API_ERROR_CODES.InputDemand_Reason_Required]: 'Enter a reason with at most 500 characters.',
  [API_ERROR_CODES.InputDemand_Reason_TooLong]: 'Enter a reason with at most 500 characters.',
  [API_ERROR_CODES.InputDemand_ExpectedVersion_InvalidFormat]:
    'The reviewed version is invalid. Reload the current state.',
  [API_ERROR_CODES.InputCampaign_NotFound]: 'This purchase round is no longer available.',
  [API_ERROR_CODES.InputCampaign_CampaignNotOpen]: 'This round is not open for registration.',
  [API_ERROR_CODES.InputCampaign_CampaignAlreadyClosed]: 'Registration for this round has closed.',
  [API_ERROR_CODES.InputCampaign_RegistrationDeadlineExpired]:
    'The registration deadline has passed.',
  [API_ERROR_CODES.InputCampaign_CannotPublishWithoutItemsOrValidDeadline]:
    'Publication requires materials and a deadline after the server business date.',
  [API_ERROR_CODES.InputCampaign_InactiveReference]:
    'A selected reference is inactive. Choose an active product and unit.',
  [API_ERROR_CODES.InputCampaign_Items_Duplicate]: 'Use each input product only once in a round.',
  [API_ERROR_CODES.InputCampaign_ExpectedVersion_InvalidFormat]:
    'The reviewed version is invalid. Reload the current state.',
  [API_ERROR_CODES.InputCampaign_Reason_Required]: 'Enter a reason with at most 500 characters.',
  [API_ERROR_CODES.InputCampaign_Reason_TooLong]: 'Enter a reason with at most 500 characters.',
  [API_ERROR_CODES.InputProduct_NotFound]: 'This input product is no longer available.',
  [API_ERROR_CODES.InputProduct_Category_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.InputProduct_Status_InvalidValue]:
    'Invalid list filters. Reset the filters and try again.',
  [API_ERROR_CODES.InputProduct_Id_Required]: 'Enter a valid record ID.',
  [API_ERROR_CODES.Common_PageNumber_OutOfRange]:
    'Invalid list filters. Reset the filters and try again.',
  [API_ERROR_CODES.Common_PageSize_OutOfRange]:
    'Invalid list filters. Reset the filters and try again.',
  [API_ERROR_CODES.Common_SearchTerm_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_Status_InvalidValue]:
    'Invalid list filters. Reset the filters and try again.',
  [API_ERROR_CODES.FruitType_AlreadyActive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.FruitType_AlreadyInactive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.FruitType_Code_Required]: 'This field is required.',
  [API_ERROR_CODES.FruitType_Code_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.FruitType_CodeAlreadyExists]: 'This code is already in use.',
  [API_ERROR_CODES.FruitType_Description_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.FruitType_Id_Required]: 'This field is required.',
  [API_ERROR_CODES.FruitType_IsActive_Required]: 'This field is required.',
  [API_ERROR_CODES.FruitType_Name_Required]: 'This field is required.',
  [API_ERROR_CODES.FruitType_Name_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.FruitType_NameAlreadyExists]: 'This name is already in use.',
  [API_ERROR_CODES.FruitType_NotFound]: 'Requested resource not found.',
  [API_ERROR_CODES.FruitType_RowVersion_InvalidFormat]: 'Reload the record before saving again.',
  [API_ERROR_CODES.FruitType_RowVersion_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_Address_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_Address_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_AlreadyActive]:
    'The status has already changed. Reload the record.',
  [API_ERROR_CODES.MemberOrchard_AlreadyInactive]:
    'The status has already changed. Reload the record.',
  [API_ERROR_CODES.MemberOrchard_ApproximateArea_OutOfRange]:
    'Enter a non-negative area with at most four decimal places and no loss of precision.',
  [API_ERROR_CODES.MemberOrchard_CodeAlreadyExists]: 'This code is already in use.',
  [API_ERROR_CODES.MemberOrchard_ContactInformation_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_Id_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_IsActive_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_NotFound]: 'Requested resource not found.',
  [API_ERROR_CODES.MemberOrchard_OrchardCode_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_OrchardCode_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_OrchardName_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_OrchardName_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_Reason_Required]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_Reason_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.MemberOrchard_ReasonRequired]: 'This field is required.',
  [API_ERROR_CODES.MemberOrchard_RowVersion_InvalidFormat]:
    'Reload the record before saving again.',
  [API_ERROR_CODES.MemberOrchard_RowVersion_Required]: 'This field is required.',
  [API_ERROR_CODES.Unit_AlreadyActive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.Unit_AlreadyInactive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.Unit_Code_Required]: 'This field is required.',
  [API_ERROR_CODES.Unit_Code_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Unit_CodeAlreadyExists]: 'This code is already in use.',
  [API_ERROR_CODES.Unit_Description_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Unit_Id_Required]: 'This field is required.',
  [API_ERROR_CODES.Unit_IsActive_Required]: 'This field is required.',
  [API_ERROR_CODES.Unit_Name_Required]: 'This field is required.',
  [API_ERROR_CODES.Unit_Name_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Unit_NameAlreadyExists]: 'This name is already in use.',
  [API_ERROR_CODES.Unit_NotFound]: 'Requested resource not found.',
  [API_ERROR_CODES.Unit_RowVersion_InvalidFormat]: 'Reload the record before saving again.',
  [API_ERROR_CODES.Unit_RowVersion_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_AlreadyActive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.Variety_AlreadyInactive]: 'The status has already changed. Reload the record.',
  [API_ERROR_CODES.Variety_Code_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_Code_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Variety_CodeAlreadyExists]: 'This code is already in use.',
  [API_ERROR_CODES.Variety_Description_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Variety_FruitTypeId_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_Id_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_IsActive_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_Name_Required]: 'This field is required.',
  [API_ERROR_CODES.Variety_Name_TooLong]: 'This value is too long.',
  [API_ERROR_CODES.Variety_NameAlreadyExists]: 'This name is already in use.',
  [API_ERROR_CODES.Variety_NotFound]: 'Requested resource not found.',
  [API_ERROR_CODES.Variety_RowVersion_InvalidFormat]: 'Reload the record before saving again.',
  [API_ERROR_CODES.Variety_RowVersion_Required]: 'This field is required.',
  'Auth.Unauthorized': 'Unauthorized request.',
  'Auth.Forbidden': 'You do not have permission to perform this action.',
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
  [API_ERROR_CODES.Zone_ZoneCodeAllocationFailed]:
    'Failed to allocate a unique zone code. Please try saving again.',
  'Common.UnexpectedError': 'An unexpected system error occurred.',
  'Common.TooManyRequests': 'System is busy due to too many requests. Please try again later.',
  'Common.EndpointNotFound': 'API endpoint not found.',
  'Common.MethodNotAllowed': 'HTTP method not allowed.',
  'Common.UnsupportedMediaType': 'Unsupported media type.',
  'Common.ValidationFailed': 'Submitted data is invalid.',
  'Common.InvalidJsonFormat': 'Invalid JSON format.',
  'Common.InvalidInputType': 'Invalid input type.',
  'Common.InvalidInput': 'Invalid input data.',
};

/**
 * Partial mapping from HTTP status codes to standard English text translation keys.
 */
export const HTTP_STATUS_MESSAGES: Readonly<Partial<Record<number, string>>> = {
  400: 'Invalid request.',
  401: 'Unauthorized request.',
  403: 'You do not have permission to perform this action.',
  404: 'Requested resource not found.',
  409: 'Data conflict.',
  429: 'System is busy due to too many requests. Please try again later.',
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
