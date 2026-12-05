import { HttpErrorResponse } from '@angular/common/http';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  TRACE_ID_SUFFIX_TEMPLATE,
} from '@core/http/constants/http-error.constants';
import {
  extractProblemDetails,
  extractValidationErrors,
  HandledHttpError,
  isProblemDetails,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { TranslateService } from '@ngx-translate/core';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '../constants/care-task.constants';

/**
 * Normalized structure representing an API or network error parsed from the HTTP pipeline.
 */
export interface ParsedOrchardError {
  /** HTTP status code (0 for network interruption, -1 for session discard) */
  status: number;
  /** Application error code (e.g. Common.ConcurrencyConflict, MemberOrchard.ZonesOutsideCorrectedBoundary) */
  errorCode?: string;
  /** RFC 9457 traceId for diagnostic tracking */
  traceId?: string;
  /** Human-readable error detail if provided by server */
  detail?: string | null;
  /** Field-level validation error entries if present */
  validationErrors?: { field?: string; code?: string; message?: string }[];
  /** Normalized field error map keyed by form control field name */
  fieldErrors?: Record<string, string[]>;
  /** Unmapped, empty, or indexed validation errors destined for general form banner */
  unmappedErrors?: string[];
  /** Flag indicating error was due to discarded session state or revoked epoch */
  isSessionDiscarded?: boolean;
}

/**
 * Translation dictionary mapping known orchard and zone backend wire error codes to English translation keys.
 */
export const ORCHARD_VALIDATION_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'Zone.ZoneCode.Required': 'Zone code is required.',
  Zone_ZoneCode_Required: 'Zone code is required.',
  'Zone.ZoneCode.TooLong': 'Zone code must not exceed 50 characters.',
  Zone_ZoneCode_TooLong: 'Zone code must not exceed 50 characters.',
  'Zone.ZoneCodeAlreadyExists':
    'This zone code already exists in the orchard. Please choose a different code.',
  Zone_ZoneCodeAlreadyExists:
    'This zone code already exists in the orchard. Please choose a different code.',
  'Zone.ZoneCode.MustBeUnique':
    'This zone code already exists in the orchard. Please choose a different code.',
  Zone_ZoneCode_MustBeUnique:
    'This zone code already exists in the orchard. Please choose a different code.',
  'ZoneCode.MustBeUnique':
    'This zone code already exists in the orchard. Please choose a different code.',
  'Zone.NameAlreadyExists': 'This name is already in use.',
  Zone_NameAlreadyExists: 'This name is already in use.',
  'Zone.ZoneName.Required': 'Zone name is required.',
  Zone_ZoneName_Required: 'Zone name is required.',
  'Zone.ZoneName.TooLong': 'Zone name must not exceed 100 characters.',
  Zone_ZoneName_TooLong: 'Zone name must not exceed 100 characters.',
  'Zone.ZoneName.MaxLength': 'Zone name must not exceed 100 characters.',
  'ZoneName.MaxLength': 'Zone name must not exceed 100 characters.',
  'Zone.ZonePolygon.Required': 'Zone polygon is required.',
  Zone_ZonePolygon_Required: 'Zone polygon is required.',
  'Zone.ZonePolygon.InvalidFormat': 'Zone polygon GeoJSON format is invalid.',
  Zone_ZonePolygon_InvalidFormat: 'Zone polygon GeoJSON format is invalid.',
  'Zone.OverlapsWithExistingZone': 'Zone polygon overlaps with an existing zone.',
  Zone_OverlapsWithExistingZone: 'Zone polygon overlaps with an existing zone.',
  'Zone.NotWithinOrchardBoundary': 'Zone polygon is not within member orchard boundary.',
  Zone_NotWithinOrchardBoundary: 'Zone polygon is not within member orchard boundary.',
  'Zone.CannotDeleteWithRows': 'Cannot delete this zone because it contains planting rows.',
  Zone_CannotDeleteWithRows: 'Cannot delete this zone because it contains planting rows.',
  'Zone.RowVersion.Required': 'Zone row version is required.',
  Zone_RowVersion_Required: 'Zone row version is required.',
  'Zone.RowVersion.InvalidFormat': 'Zone row version format is invalid.',
  Zone_RowVersion_InvalidFormat: 'Zone row version format is invalid.',
  'MemberOrchard.RowVersion.Required': 'Orchard row version is required.',
  MemberOrchard_RowVersion_Required: 'Orchard row version is required.',
  'MemberOrchard.RowVersion.InvalidFormat': 'Orchard row version format is invalid.',
  MemberOrchard_RowVersion_InvalidFormat: 'Orchard row version format is invalid.',
  'Zone.CannotDeleteWithHistory': 'Cannot delete zone with historical data.',
  Zone_CannotDeleteWithHistory: 'Cannot delete zone with historical data.',
  'Zone.OrchardBoundaryRequired': 'Orchard boundary is required.',
  Zone_OrchardBoundaryRequired: 'Orchard boundary is required.',
  'Zone.DoesNotContainAllPlantingRows': 'Zone does not contain all planting rows.',
  Zone_DoesNotContainAllPlantingRows: 'Zone does not contain all planting rows.',
  'MemberOrchard.Boundary.Required': 'Boundary geometry is required.',
  MemberOrchard_Boundary_Required: 'Boundary geometry is required.',
  'MemberOrchard.Boundary.InvalidFormat': 'Boundary GeoJSON format is invalid.',
  MemberOrchard_Boundary_InvalidFormat: 'Boundary GeoJSON format is invalid.',
  'MemberOrchard.ZonesOutsideCorrectedBoundary':
    'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
  MemberOrchard_ZonesOutsideCorrectedBoundary:
    'Boundary adjustment rejected: some existing zones fall outside the new boundary.',
  'PlantingRow.InvalidGeometry': 'Planting row geometry is invalid or empty.',
  PlantingRow_InvalidGeometry: 'Planting row geometry is invalid or empty.',
  'PlantingRow.NotWithinZonePolygon': 'Planting row line must be entirely within the zone polygon.',
  PlantingRow_NotWithinZonePolygon: 'Planting row line must be entirely within the zone polygon.',
  'PlantingRow.RowCode.Required': 'Row code is required.',
  PlantingRow_RowCode_Required: 'Row code is required.',
  'RowCode.Required': 'Row code is required.',
  'PlantingRow.RowCode.TooLong': 'Row code must not exceed 50 characters.',
  PlantingRow_RowCode_TooLong: 'Row code must not exceed 50 characters.',
  'RowCode.TooLong': 'Row code must not exceed 50 characters.',
  'PlantingRow.RowCodeAlreadyExists':
    'This row code already exists in the zone. Please choose a different code.',
  PlantingRow_RowCodeAlreadyExists:
    'This row code already exists in the zone. Please choose a different code.',
  RowCodeAlreadyExists: 'This row code already exists in the zone. Please choose a different code.',
  'PlantingRow.RowCode.MustBeUnique':
    'This row code already exists in the zone. Please choose a different code.',
  PlantingRow_RowCode_MustBeUnique:
    'This row code already exists in the zone. Please choose a different code.',
  'RowCode.MustBeUnique':
    'This row code already exists in the zone. Please choose a different code.',
  'PlantingRow.NameAlreadyExists': 'This name is already in use.',
  PlantingRow_NameAlreadyExists: 'This name is already in use.',
  'PlantingRow.RowName.Required': 'Row name is required.',
  PlantingRow_RowName_Required: 'Row name is required.',
  'RowName.Required': 'Row name is required.',
  'PlantingRow.RowName.TooLong': 'Row name must not exceed 100 characters.',
  PlantingRow_RowName_TooLong: 'Row name must not exceed 100 characters.',
  'RowName.TooLong': 'Row name must not exceed 100 characters.',
  'RowName.MaxLength': 'Row name must not exceed 100 characters.',
  'PlantingRow.RowLineGeometry.Required': 'Row line geometry is required.',
  PlantingRow_RowLineGeometry_Required: 'Row line geometry is required.',
  'RowLineGeometry.Required': 'Row line geometry is required.',
  'PlantingRow.RowLineGeometry.InvalidFormat': 'Row line geometry GeoJSON format is invalid.',
  PlantingRow_RowLineGeometry_InvalidFormat: 'Row line geometry GeoJSON format is invalid.',
  'RowLineGeometry.InvalidFormat': 'Row line geometry GeoJSON format is invalid.',
  'PlantingRow.RowVersion.Required': 'Row version is required.',
  PlantingRow_RowVersion_Required: 'Row version is required.',
  'RowVersion.Required': 'Row version is required.',
  'PlantingRow.RowVersion.InvalidFormat': 'Row version format is invalid.',
  PlantingRow_RowVersion_InvalidFormat: 'Row version format is invalid.',
  'RowVersion.InvalidFormat': 'Row version format is invalid.',
  'PlantingRow.NotFound': 'Planting row was not found.',
  PlantingRow_NotFound: 'Planting row was not found.',
  'PlantingRow.CannotDeleteWithPositions':
    'Cannot delete this planting row because it contains plant positions.',
  PlantingRow_CannotDeleteWithPositions:
    'Cannot delete this planting row because it contains plant positions.',
  'PlantingRow.CannotDeleteWithHistory': 'Cannot delete planting row with historical data.',
  PlantingRow_CannotDeleteWithHistory: 'Cannot delete planting row with historical data.',
  'PlantingRow.DistanceCalculationFailed': 'Geodesic distance calculation failed on server.',
  PlantingRow_DistanceCalculationFailed: 'Geodesic distance calculation failed on server.',
  'Variety.NotFound': 'Selected variety was not found.',
  Variety_NotFound: 'Selected variety was not found.',
  'InventoryItem.NotFound': 'Selected inventory item was not found.',
  InventoryItem_NotFound: 'Selected inventory item was not found.',
  'VarietyLifecycle.ActiveLifecycleAlreadyExists':
    'An active lifecycle template already exists for this variety in the orchard.',
  VarietyLifecycle_ActiveLifecycleAlreadyExists:
    'An active lifecycle template already exists for this variety in the orchard.',
  'VarietyLifecycle.CannotUpdateHistoricalVersion':
    'Historical lifecycle versions are read-only and cannot be updated.',
  VarietyLifecycle_CannotUpdateHistoricalVersion:
    'Historical lifecycle versions are read-only and cannot be updated.',
  'VarietyLifecycle.CareActions.ElementRequired': 'Care action entry cannot be empty.',
  VarietyLifecycle_CareActions_ElementRequired: 'Care action entry cannot be empty.',
  'VarietyLifecycle.CareActions.NotNull': 'Care actions list is invalid.',
  VarietyLifecycle_CareActions_NotNull: 'Care actions list is invalid.',
  'VarietyLifecycle.CareType.Required': 'Care type is required.',
  VarietyLifecycle_CareType_Required: 'Care type is required.',
  'VarietyLifecycle.CareType.TooLong': 'Care type must not exceed 100 characters.',
  VarietyLifecycle_CareType_TooLong: 'Care type must not exceed 100 characters.',
  'VarietyLifecycle.CareTypeRequired': 'Care type is required.',
  VarietyLifecycle_CareTypeRequired: 'Care type is required.',
  'VarietyLifecycle.CrossOrchardInventoryItem':
    'Default inventory item must belong to the current orchard.',
  VarietyLifecycle_CrossOrchardInventoryItem:
    'Default inventory item must belong to the current orchard.',
  'VarietyLifecycle.DefaultInventoryItemId.Invalid': 'Selected default inventory item is invalid.',
  VarietyLifecycle_DefaultInventoryItemId_Invalid: 'Selected default inventory item is invalid.',
  'VarietyLifecycle.DefaultQuantity.Invalid': 'Default quantity must be greater than 0.',
  VarietyLifecycle_DefaultQuantity_Invalid: 'Default quantity must be greater than 0.',
  'VarietyLifecycle.DefaultQuantity.ScalePrecision':
    'Default quantity must have at most 4 decimal places.',
  VarietyLifecycle_DefaultQuantity_ScalePrecision:
    'Default quantity must have at most 4 decimal places.',
  'VarietyLifecycle.DuplicateStageOrder':
    'Stage order must be unique within the same parent scope.',
  VarietyLifecycle_DuplicateStageOrder: 'Stage order must be unique within the same parent scope.',
  'VarietyLifecycle.EffectiveDate.Required': 'Effective date is required.',
  VarietyLifecycle_EffectiveDate_Required: 'Effective date is required.',
  'VarietyLifecycle.EffectiveDatePrecedesCurrent':
    'New version effective date must be on or after the current version effective date.',
  VarietyLifecycle_EffectiveDatePrecedesCurrent:
    'New version effective date must be on or after the current version effective date.',
  'VarietyLifecycle.Id.Required': 'Lifecycle template ID is required.',
  VarietyLifecycle_Id_Required: 'Lifecycle template ID is required.',
  'VarietyLifecycle.InvalidDefaultQuantity': 'Default quantity must be greater than 0.',
  VarietyLifecycle_InvalidDefaultQuantity: 'Default quantity must be greater than 0.',
  'VarietyLifecycle.InvalidRecurrenceRule': 'Care action recurrence configuration is invalid.',
  VarietyLifecycle_InvalidRecurrenceRule: 'Care action recurrence configuration is invalid.',
  'VarietyLifecycle.InvalidStageOrder': 'Stage order must be greater than 0.',
  VarietyLifecycle_InvalidStageOrder: 'Stage order must be greater than 0.',
  'VarietyLifecycle.InvalidVersion': 'Lifecycle version must be at least 1.',
  VarietyLifecycle_InvalidVersion: 'Lifecycle version must be at least 1.',
  'VarietyLifecycle.NotFound': 'Variety lifecycle template was not found.',
  VarietyLifecycle_NotFound: 'Variety lifecycle template was not found.',
  'VarietyLifecycle.OneTimeRule.Invalid':
    'One-time care actions require a milestone (up to 150 characters) and must not set a cycle interval.',
  VarietyLifecycle_OneTimeRule_Invalid:
    'One-time care actions require a milestone (up to 150 characters) and must not set a cycle interval.',
  'VarietyLifecycle.Reason.TooLong': 'Update reason must not exceed 500 characters.',
  VarietyLifecycle_Reason_TooLong: 'Update reason must not exceed 500 characters.',
  'VarietyLifecycle.Recurrence.Invalid': 'Select a valid recurrence rule (Recurring or One-time).',
  VarietyLifecycle_Recurrence_Invalid: 'Select a valid recurrence rule (Recurring or One-time).',
  'VarietyLifecycle.RecurringRule.Invalid':
    'Recurring care actions require a positive cycle interval (days) and must not set a milestone.',
  VarietyLifecycle_RecurringRule_Invalid:
    'Recurring care actions require a positive cycle interval (days) and must not set a milestone.',
  'VarietyLifecycle.RowVersion.Invalid':
    'Lifecycle version token is invalid. Reload the latest version.',
  VarietyLifecycle_RowVersion_Invalid:
    'Lifecycle version token is invalid. Reload the latest version.',
  'VarietyLifecycle.RowVersion.Required':
    'Lifecycle version token is required. Reload the latest version.',
  VarietyLifecycle_RowVersion_Required:
    'Lifecycle version token is required. Reload the latest version.',
  'VarietyLifecycle.SeasonalStageName.Required': 'Seasonal stage name is required.',
  VarietyLifecycle_SeasonalStageName_Required: 'Seasonal stage name is required.',
  'VarietyLifecycle.SeasonalStageName.TooLong':
    'Seasonal stage name must not exceed 100 characters.',
  VarietyLifecycle_SeasonalStageName_TooLong: 'Seasonal stage name must not exceed 100 characters.',
  'VarietyLifecycle.SeasonalStageOrder.Duplicate':
    'Seasonal stage order must be unique within the growth stage.',
  VarietyLifecycle_SeasonalStageOrder_Duplicate:
    'Seasonal stage order must be unique within the growth stage.',
  'VarietyLifecycle.SeasonalStageOrder.Invalid': 'Seasonal stage order must be greater than 0.',
  VarietyLifecycle_SeasonalStageOrder_Invalid: 'Seasonal stage order must be greater than 0.',
  'VarietyLifecycle.SeasonalStages.ElementRequired': 'Seasonal stage entry cannot be empty.',
  VarietyLifecycle_SeasonalStages_ElementRequired: 'Seasonal stage entry cannot be empty.',
  'VarietyLifecycle.SeasonalStages.NotNull': 'Seasonal stages list is invalid.',
  VarietyLifecycle_SeasonalStages_NotNull: 'Seasonal stages list is invalid.',
  'VarietyLifecycle.SeasonalStages.Required':
    'At least one growth stage must contain at least one seasonal stage.',
  VarietyLifecycle_SeasonalStages_Required:
    'At least one growth stage must contain at least one seasonal stage.',
  'VarietyLifecycle.SeasonalStagesRequired':
    'At least one growth stage must contain at least one seasonal stage.',
  VarietyLifecycle_SeasonalStagesRequired:
    'At least one growth stage must contain at least one seasonal stage.',
  'VarietyLifecycle.StageName.Required': 'Growth stage name is required.',
  VarietyLifecycle_StageName_Required: 'Growth stage name is required.',
  'VarietyLifecycle.StageName.TooLong': 'Growth stage name must not exceed 100 characters.',
  VarietyLifecycle_StageName_TooLong: 'Growth stage name must not exceed 100 characters.',
  'VarietyLifecycle.StageNameRequired': 'Growth stage name is required.',
  VarietyLifecycle_StageNameRequired: 'Growth stage name is required.',
  'VarietyLifecycle.StageOrder.Duplicate':
    'Growth stage order must be unique within the lifecycle.',
  VarietyLifecycle_StageOrder_Duplicate: 'Growth stage order must be unique within the lifecycle.',
  'VarietyLifecycle.StageOrder.Invalid': 'Growth stage order must be greater than 0.',
  VarietyLifecycle_StageOrder_Invalid: 'Growth stage order must be greater than 0.',
  'VarietyLifecycle.Stages.ElementRequired': 'Growth stage entry cannot be empty.',
  VarietyLifecycle_Stages_ElementRequired: 'Growth stage entry cannot be empty.',
  'VarietyLifecycle.Stages.Required': 'At least one growth stage is required.',
  VarietyLifecycle_Stages_Required: 'At least one growth stage is required.',
  'VarietyLifecycle.StagesRequired': 'At least one growth stage is required.',
  VarietyLifecycle_StagesRequired: 'At least one growth stage is required.',
  'VarietyLifecycle.VarietyId.Required': 'Variety is required.',
  VarietyLifecycle_VarietyId_Required: 'Variety is required.',
  'Zone.NotFound': 'Selected zone was not found.',
  Zone_NotFound: 'Selected zone was not found.',
  'CropSeason.ActiveSeasonAlreadyExists':
    'An active crop season already exists for this zone and variety.',
  CropSeason_ActiveSeasonAlreadyExists:
    'An active crop season already exists for this zone and variety.',
  'CropSeason.ActiveStageAlreadyExists': 'An active stage already exists for this crop season.',
  CropSeason_ActiveStageAlreadyExists: 'An active stage already exists for this crop season.',
  'CropSeason.BaselineLifecycleId.Required': 'Baseline lifecycle template is required.',
  CropSeason_BaselineLifecycleId_Required: 'Baseline lifecycle template is required.',
  'CropSeason.CarePlanAlreadyApplied':
    'A seasonal care plan has already been applied to this crop season.',
  CropSeason_CarePlanAlreadyApplied:
    'A seasonal care plan has already been applied to this crop season.',
  'CropSeason.CurrentLifecycleStageId.Required': 'Growth stage is required.',
  CropSeason_CurrentLifecycleStageId_Required: 'Growth stage is required.',
  'CropSeason.Id.Required': 'Crop season ID is required.',
  CropSeason_Id_Required: 'Crop season ID is required.',
  'CropSeason.InitialSeasonalStageId.Required': 'Initial seasonal stage is required.',
  CropSeason_InitialSeasonalStageId_Required: 'Initial seasonal stage is required.',
  'CropSeason.InitialSeasonalStageMismatch':
    'Initial seasonal stage does not belong to the selected growth stage.',
  CropSeason_InitialSeasonalStageMismatch:
    'Initial seasonal stage does not belong to the selected growth stage.',
  'CropSeason.InvalidCareActionInOneTimeDates':
    'One or more one-time care actions do not belong to the initial seasonal stage.',
  CropSeason_InvalidCareActionInOneTimeDates:
    'One or more one-time care actions do not belong to the initial seasonal stage.',
  'CropSeason.InvalidDates': 'Season end date must be on or after the start date.',
  CropSeason_InvalidDates: 'Season end date must be on or after the start date.',
  'CropSeason.InvalidSeasonalStageInExpectedReviewDates':
    'One or more seasonal stages in expected review dates do not belong to the pinned growth stage.',
  CropSeason_InvalidSeasonalStageInExpectedReviewDates:
    'One or more seasonal stages in expected review dates do not belong to the pinned growth stage.',
  'CropSeason.LifecycleStageNotFound':
    'Selected growth stage does not belong to the baseline lifecycle.',
  CropSeason_LifecycleStageNotFound:
    'Selected growth stage does not belong to the baseline lifecycle.',
  'CropSeason.MemberOrchardId.Required': 'Orchard selection is required.',
  CropSeason_MemberOrchardId_Required: 'Orchard selection is required.',
  'CropSeason.NoActivePlantsInZone':
    'The selected zone does not contain any active plants of the selected variety.',
  CropSeason_NoActivePlantsInZone:
    'The selected zone does not contain any active plants of the selected variety.',
  'CropSeason.NotFound': 'Crop season was not found.',
  CropSeason_NotFound: 'Crop season was not found.',
  'CropSeason.OneTimeExpectedDateRequired':
    'Provide an expected date for every one-time care action in the initial seasonal stage.',
  CropSeason_OneTimeExpectedDateRequired:
    'Provide an expected date for every one-time care action in the initial seasonal stage.',
  'CropSeason.RowVersion.InvalidFormat':
    'Crop season concurrency token is invalid. Reload the crop season.',
  CropSeason_RowVersion_InvalidFormat:
    'Crop season concurrency token is invalid. Reload the crop season.',
  'CropSeason.RowVersion.Required':
    'Crop season concurrency token is required. Reload the crop season.',
  CropSeason_RowVersion_Required:
    'Crop season concurrency token is required. Reload the crop season.',
  'CropSeason.SeasonName.Required': 'Season name is required.',
  CropSeason_SeasonName_Required: 'Season name is required.',
  'CropSeason.SeasonName.TooLong': 'Season name must not exceed 150 characters.',
  CropSeason_SeasonName_TooLong: 'Season name must not exceed 150 characters.',
  'CropSeason.SeasonNameRequired': 'Season name is required.',
  CropSeason_SeasonNameRequired: 'Season name is required.',
  'CropSeason.SeasonNotActive': 'This operation is only available for active crop seasons.',
  CropSeason_SeasonNotActive: 'This operation is only available for active crop seasons.',
  'CropSeason.StageNotFound': 'Crop season stage was not found.',
  CropSeason_StageNotFound: 'Crop season stage was not found.',
  'CropSeason.StartDate.Required': 'Start date is required.',
  CropSeason_StartDate_Required: 'Start date is required.',
  'CropSeason.Status.InvalidValue': 'Select a valid crop season status filter.',
  CropSeason_Status_InvalidValue: 'Select a valid crop season status filter.',
  'CropSeason.VarietyId.Required': 'Variety is required.',
  CropSeason_VarietyId_Required: 'Variety is required.',
  'CropSeason.VarietyMismatch':
    'Baseline lifecycle variety does not match the selected crop season variety.',
  CropSeason_VarietyMismatch:
    'Baseline lifecycle variety does not match the selected crop season variety.',
  'CropSeason.ZoneId.Required': 'Zone is required.',
  CropSeason_ZoneId_Required: 'Zone is required.',
  [API_ERROR_CODES.CareAction_NotFound]: 'The care action was not found.',
  [API_ERROR_CODES.CropSeason_NoCarePlan]:
    'Seasonal care plan has not been applied to this crop season yet.',
  [API_ERROR_CODES.CropSeason_CarePlanReadLimitExceeded]:
    'This seasonal care plan exceeds the display read limit of 200 expected care items.',
  [API_ERROR_CODES.CropSeason_CareActionNotFound]:
    'Care action was not found in the seasonal care plan.',
  [API_ERROR_CODES.CropSeason_CareActionId_Required]: 'Care action selection is required.',
  [API_ERROR_CODES.CropSeason_AdjustedRule_Required]: 'Adjusted rule description is required.',
  [API_ERROR_CODES.CropSeason_AdjustedRule_TooLong]:
    'Adjusted rule must not exceed 500 characters.',
  [API_ERROR_CODES.CropSeason_AdjustmentReasonRequired]: 'Adjustment reason is required.',
  [API_ERROR_CODES.CropSeason_Reason_Required]: 'Adjustment reason is required.',
  [API_ERROR_CODES.CropSeason_Reason_TooLong]: 'Adjustment reason must not exceed 500 characters.',
  [API_ERROR_CODES.CropSeason_EffectiveDate_Required]: 'Effective date is required.',
  [API_ERROR_CODES.CropSeason_NewCycleIntervalDays_Positive]:
    'Cycle interval must be a whole number greater than 0 days.',
  [API_ERROR_CODES.CropSeason_InvalidCycleIntervalDays]:
    'Cycle interval must be a whole number greater than 0 days.',
  [API_ERROR_CODES.CropSeason_NewOneTimeDate_InvalidValue]: 'Enter a valid new one-time date.',
  [API_ERROR_CODES.CropSeason_AdjustmentPayload_MutuallyExclusive]:
    'Cycle interval and new one-time date cannot both be specified.',
  [API_ERROR_CODES.CropSeason_InvalidAdjustmentPayload]:
    'Adjustment details are invalid or mutually exclusive fields were provided.',
  [API_ERROR_CODES.CropSeason_OneTimeDateNotAllowedForRecurring]:
    'A one-time date cannot be set for a recurring care action.',
  [API_ERROR_CODES.CropSeason_CycleIntervalNotAllowedForOneTime]:
    'Cycle interval cannot be set for a one-time care action.',
  [API_ERROR_CODES.CropSeason_TargetStageMismatch]:
    'The target stage is inactive or does not match the active stage.',
  [API_ERROR_CODES.CropSeason_AdjustmentAlreadyExistsForDate]:
    'An adjustment already exists for this care action on the selected effective date.',
  [API_ERROR_CODES.CropSeason_BackdatedAdjustmentConflict]:
    'Effective date cannot be on or before an adjustment that has already been applied.',
  [API_ERROR_CODES.CropSeason_AdjustmentChainBlocked]:
    'Adjustments for this care action are blocked by a previously failed adjustment.',
  [API_ERROR_CODES.CropSeason_AdjustmentBacklogPending]:
    'Too many pending adjustments are queued for this care action (maximum 50).',
  [API_ERROR_CODES.CropSeason_AdjustmentOrderViolation]:
    'An earlier due pending adjustment exists and must be applied first.',
  [API_ERROR_CODES.CropSeason_InvalidAdjustmentStatusTransition]:
    'This care plan adjustment is already finalized and cannot transition.',
  [API_ERROR_CODES.CropSeason_AppliedTimestampRequired]:
    'A valid UTC timestamp is required for applying the adjustment.',
  [API_ERROR_CODES.CropSeason_InvalidFailureErrorCode]: 'The adjustment failure code is invalid.',
  [API_ERROR_CODES.CropSeason_Limit_OutOfRange]:
    'Adjustment history page limit must be between 1 and 50.',
  [API_ERROR_CODES.CropSeason_Cursor_InvalidFormat]:
    'Adjustment history pagination cursor is invalid. Reload from the beginning.',
  [API_ERROR_CODES.CropSeason_StageId_Required]: 'Crop season stage is required.',
  [API_ERROR_CODES.CropSeason_ReviewDate_Required]: 'Review date is required.',
  [API_ERROR_CODES.CropSeason_ObservationsRequired]: 'Field observations are required.',
  [API_ERROR_CODES.CropSeason_Observations_Required]: 'Field observations are required.',
  [API_ERROR_CODES.CropSeason_Observations_TooLong]:
    'Field observations must not exceed 1000 characters.',
  [API_ERROR_CODES.CropSeason_Decision_Required]: 'Review decision is required.',
  [API_ERROR_CODES.CropSeason_Decision_Invalid]:
    'Select a valid review decision (Keep or Transition).',
  [API_ERROR_CODES.CropSeason_ReviewReason_Required]:
    'Reason is required when keeping the current stage.',
  [API_ERROR_CODES.CropSeason_ReviewReason_TooLong]: 'Reason must not exceed 500 characters.',
  [API_ERROR_CODES.CropSeason_NextReviewDate_Required]:
    'Next review date is required when keeping the current stage.',
  [API_ERROR_CODES.CropSeason_NextReviewDate_Invalid]:
    'Next review date must be strictly after the review date.',
  [API_ERROR_CODES.CropSeason_KeepReviewRequiresReasonAndNextDate]:
    'Keeping the current stage requires a reason and a next review date after the review date.',
  [API_ERROR_CODES.CropSeason_UnfinishedTasksRemain]:
    'All care tasks in the current stage must be verified or cancelled before transitioning stages.',
  [API_ERROR_CODES.CropSeason_InvalidStageTransition]:
    'The selected stage cannot transition in its current status.',
  [API_ERROR_CODES.CropSeason_BaselineLifecycleRequired]:
    'A baseline lifecycle template is required to transition to the next stage.',
  [API_ERROR_CODES.CropSeason_BaselineLifecycleMismatch]:
    'Baseline lifecycle template does not match this crop season.',
  [API_ERROR_CODES.CropSeason_SeasonalStageNotFound]:
    'The next seasonal stage was not found in the baseline lifecycle.',
  [API_ERROR_CODES.CareSchedule_ConsistentReadUnavailable]:
    'Care schedule snapshot read is temporarily unavailable. No data was changed; try again.',
  [API_ERROR_CODES.CareSchedule_DateRange_Invalid]: 'Start date must be on or before end date.',
  [API_ERROR_CODES.CareSchedule_CareType_Invalid]:
    'Select a valid care type filter (Recurring or One-time).',
  [API_ERROR_CODES.CareSchedule_Status_Invalid]: 'Select valid care schedule statuses.',
  [API_ERROR_CODES.CareSchedule_OperationalState_Invalid]: 'Select valid operational states.',
  [API_ERROR_CODES.Common_OrchardId_Invalid]: 'Orchard identifier is invalid.',
  [API_ERROR_CODES.Common_CropSeasonId_Invalid]: 'Crop season identifier is invalid.',
  [API_ERROR_CODES.Common_ZoneId_Invalid]: 'Zone identifier is invalid.',
  [API_ERROR_CODES.Common_StageId_Invalid]: 'Stage identifier is invalid.',
  [API_ERROR_CODES.Common_PageNumber_Invalid]: 'Page number must be at least 1.',
  [API_ERROR_CODES.Common_PageSize_Invalid]: 'Page size must be between 1 and 100.',
  [API_ERROR_CODES.CareTask_TaskId_Required]: 'Care task ID is required.',
  [API_ERROR_CODES.CareTask_PhotoId_Required]: 'Photo ID is required.',
  [API_ERROR_CODES.CareTask_FileSource_Required]: 'Select a valid image file to upload.',
  [API_ERROR_CODES.CareTask_PhotoAttachmentIds_Required]:
    'Upload at least one completion photo (maximum 10).',
  [API_ERROR_CODES.CareTask_PhotoAttachmentIds_ExceedsLimit]:
    'You can attach at most 10 completion photos.',
  [API_ERROR_CODES.CareTask_CompletionNotes_MaxLength]:
    'Completion notes must not exceed 500 characters.',
  [API_ERROR_CODES.CareTask_ReworkReason_Required]: 'Rework reason is required.',
  [API_ERROR_CODES.CareTask_ReworkReason_MaxLength]:
    'Rework reason must not exceed 500 characters.',
  [API_ERROR_CODES.CareTask_ActualVerifiedDate_FutureDate]:
    'Actual verified date cannot be in the future.',
  [API_ERROR_CODES.CareTask_TotalLaborCost_Invalid]:
    'Total labor cost must be 0 or more with at most 2 decimal places.',
  [API_ERROR_CODES.CareTask_ResourceVerifications_ItemInvalid]:
    'Resource verification quantities are invalid or exceed allowed decimal precision.',
  [API_ERROR_CODES.InventoryItem_InsufficientSourcePool]:
    'Insufficient reusable tool inventory pool quantity to record the selected status.',
  [API_ERROR_CODES.Worker_NotFound]: 'The selected worker was not found in this orchard.',
  [API_ERROR_CODES.WorkerPortal_TaskId_Required]: 'Care task ID is required.',
  [API_ERROR_CODES.WorkerPortal_RequestId_Required]: 'Rejoin request ID is required.',
  [API_ERROR_CODES.WorkerPortal_SelectedWorkerId_Required]:
    'Select or enter a valid worker ID to approve this rejoin request.',
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_Required]: 'Admission receipt ID is required.',
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptId_TooLong]:
    'Admission receipt ID must not exceed 128 characters.',
  [API_ERROR_CODES.WorkerPortal_TaskRowVersion_Required]:
    'Care task version token is required. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_TaskRowVersion_InvalidFormat]:
    'Care task version token format is invalid. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_RequestRowVersion_Required]:
    'Rejoin request version token is required. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_RequestRowVersion_InvalidFormat]:
    'Rejoin request version token format is invalid. Reload the queue and try again.',
  [API_ERROR_CODES.WorkerPortal_DuplicateField]: 'Duplicate field detected in the request.',
  [API_ERROR_CODES.WorkerPortal_UnknownField]: 'Unsupported field detected in the request.',
  [API_ERROR_CODES.WorkerPortal_PageNumber_OutOfRange]: 'Page number is out of range.',
  [API_ERROR_CODES.WorkerPortal_PageSize_OutOfRange]: 'Page size must be between 1 and 100.',
  [API_ERROR_CODES.WorkerPortal_Page_WindowExceeded]:
    'Requested page offset exceeds the maximum pagination window.',
  [API_ERROR_CODES.WorkerPortal_InvitationNotFound]:
    'No active worker invitation exists for this care task.',
  [API_ERROR_CODES.WorkerPortal_RequestNotFound]: 'The worker rejoin request was not found.',
  [API_ERROR_CODES.WorkerPortal_RequestExpired]:
    'This rejoin request has expired. Refresh the queue to check newer requests.',
  [API_ERROR_CODES.WorkerPortal_RequestNotPending]:
    'This rejoin request is no longer pending approval. Refresh the queue.',
  [API_ERROR_CODES.WorkerPortal_AdmissionSeatBusy]:
    'The owner-reserved admission seat is currently occupied.',
  [API_ERROR_CODES.WorkerPortal_AdmissionReceiptUnavailable]:
    'This admission receipt ID is invalid, expired, or no longer available.',
  [API_ERROR_CODES.WorkerPortal_CommitAmbiguous]:
    'The server commit outcome is ambiguous. Refresh the task and rejoin queue before retrying.',
  [API_ERROR_CODES.WorkerPortal_CoordinationUnavailable]:
    'Worker portal coordination lock timed out. No changes were saved; try again.',
  [API_ERROR_CODES.WorkerPortal_RateLimitUnavailable]:
    'Rate limiting service is temporarily unavailable. Try again shortly.',
  [API_ERROR_CODES.WorkerPortal_SecurityStateUnavailable]:
    'Worker invitation security state is temporarily unavailable. Try again.',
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
  'SeasonProductionSummary.AlreadyPublished':
    'Production summary has already been published for this crop season.',
  SeasonProductionSummary_AlreadyPublished:
    'Production summary has already been published for this crop season.',
  'SeasonProductionSummary.CropSeasonId.Required': 'Crop season ID is required.',
  SeasonProductionSummary_CropSeasonId_Required: 'Crop season ID is required.',
  'SeasonProductionSummary.CropSeasonIdRequired': 'Crop season ID is required.',
  SeasonProductionSummary_CropSeasonIdRequired: 'Crop season ID is required.',
  'SeasonProductionSummary.NoHarvestRecords': 'No harvest records exist for this crop season yet.',
  SeasonProductionSummary_NoHarvestRecords: 'No harvest records exist for this crop season yet.',
  'SeasonProductionSummary.NotFound':
    'Production summary has not been published for this crop season yet.',
  SeasonProductionSummary_NotFound:
    'Production summary has not been published for this crop season yet.',
  'SeasonProductionSummary.PublishedByUserIdRequired':
    'Publisher user account is required to publish production summary.',
  SeasonProductionSummary_PublishedByUserIdRequired:
    'Publisher user account is required to publish production summary.',
  'SeasonProductionSummary.PublisherUnauthorized':
    'You are not authorized to publish the production summary for this crop season.',
  SeasonProductionSummary_PublisherUnauthorized:
    'You are not authorized to publish the production summary for this crop season.',
  'SeasonProductionSummary.TotalYieldExceedsAllowedRange': 'Total yield exceeds the allowed range.',
  SeasonProductionSummary_TotalYieldExceedsAllowedRange: 'Total yield exceeds the allowed range.',
  'SeasonProductionSummary.TotalYieldMustBePositive': 'Total yield must be greater than 0.',
  SeasonProductionSummary_TotalYieldMustBePositive: 'Total yield must be greater than 0.',
  'SeasonProductionSummary.TotalYieldScaleExceeded': 'Total yield has too many decimal places.',
  SeasonProductionSummary_TotalYieldScaleExceeded: 'Total yield has too many decimal places.',
  'SeasonProductionSummaryGrades.GradeIdRequired': 'Harvest grade ID is required.',
  SeasonProductionSummaryGrades_GradeIdRequired: 'Harvest grade ID is required.',
  'SeasonProductionSummaryGrades.GradeNameExceedsLength':
    'Harvest grade name exceeds maximum allowed length.',
  SeasonProductionSummaryGrades_GradeNameExceedsLength:
    'Harvest grade name exceeds maximum allowed length.',
  'SeasonProductionSummaryGrades.GradeNameRequired': 'Harvest grade name is required.',
  SeasonProductionSummaryGrades_GradeNameRequired: 'Harvest grade name is required.',
  'SeasonProductionSummaryGrades.QuantityExceedsAllowedRange':
    'Grade quantity exceeds the allowed range.',
  SeasonProductionSummaryGrades_QuantityExceedsAllowedRange:
    'Grade quantity exceeds the allowed range.',
  'SeasonProductionSummaryGrades.QuantityMustBePositive': 'Grade quantity must be greater than 0.',
  SeasonProductionSummaryGrades_QuantityMustBePositive: 'Grade quantity must be greater than 0.',
  'SeasonProductionSummaryGrades.QuantityScaleExceeded':
    'Grade quantity has too many decimal places.',
  SeasonProductionSummaryGrades_QuantityScaleExceeded:
    'Grade quantity has too many decimal places.',
  'SeasonProductionSummaryGrades.SummaryIdRequired': 'Production summary ID is required.',
  SeasonProductionSummaryGrades_SummaryIdRequired: 'Production summary ID is required.',
  'CareTask.AmbiguousCarePlanAdjustment':
    'Multiple care plan adjustments conflict on the same effective date.',
  CareTask_AmbiguousCarePlanAdjustment:
    'Multiple care plan adjustments conflict on the same effective date.',
  'CareTask.CancellationReason.Required': 'Cancellation reason is required.',
  CareTask_CancellationReason_Required: 'Cancellation reason is required.',
  'CareTask.CancellationReason.TooLong': 'Cancellation reason must not exceed 500 characters.',
  CareTask_CancellationReason_TooLong: 'Cancellation reason must not exceed 500 characters.',
  'CareTask.CancellationReasonRequired': 'Cancellation reason is required.',
  CareTask_CancellationReasonRequired: 'Cancellation reason is required.',
  'CareTask.CompletionReportRequired': 'A completion report with photo evidence is required.',
  CareTask_CompletionReportRequired: 'A completion report with photo evidence is required.',
  'CareTask.CorrectionReason.TooLong': 'The reason must not exceed 500 characters.',
  CareTask_CorrectionReason_TooLong: 'The reason must not exceed 500 characters.',
  'CareTask.CropSeasonId.Required': 'Crop season is required.',
  CareTask_CropSeasonId_Required: 'Crop season is required.',
  'CareTask.CropSeasonNotActive':
    'Routine care tasks can only be created for an active crop season.',
  CareTask_CropSeasonNotActive: 'Routine care tasks can only be created for an active crop season.',
  'CareTask.CropSeasonRequired': 'Crop season and stage are required for routine care tasks.',
  CareTask_CropSeasonRequired: 'Crop season and stage are required for routine care tasks.',
  'CareTask.CropSeasonStageId.Required': 'Crop season stage is required.',
  CareTask_CropSeasonStageId_Required: 'Crop season stage is required.',
  'CareTask.CrossOrchardTarget': 'The selected target or resource does not belong to this orchard.',
  CareTask_CrossOrchardTarget: 'The selected target or resource does not belong to this orchard.',
  'CareTask.DetailsLockedAfterStart':
    'This care task is no longer scheduled, so details and schedule changes are locked.',
  CareTask_DetailsLockedAfterStart:
    'This care task is no longer scheduled, so details and schedule changes are locked.',
  'CareTask.DuplicateAssignment': 'Duplicate inventory item or worker assignment on the care task.',
  CareTask_DuplicateAssignment: 'Duplicate inventory item or worker assignment on the care task.',
  'CareTask.ExecutionDate.Required': 'Execution date is required.',
  CareTask_ExecutionDate_Required: 'Execution date is required.',
  'CareTask.ExecutionMethod.InvalidValue': 'Select a valid execution method.',
  CareTask_ExecutionMethod_InvalidValue: 'Select a valid execution method.',
  'CareTask.FromDate.GreaterThanToDate': 'The end date must be on or after the start date.',
  CareTask_FromDate_GreaterThanToDate: 'The end date must be on or after the start date.',
  'CareTask.FromDate.OutOfRange': 'The start date must be between 01/01/2000 and 31/12/2100.',
  CareTask_FromDate_OutOfRange: 'The start date must be between 01/01/2000 and 31/12/2100.',
  'CareTask.Id.Required': 'Care task ID is required.',
  CareTask_Id_Required: 'Care task ID is required.',
  'CareTask.InsufficientMaterialReservation': 'Insufficient reserved material quantity to release.',
  CareTask_InsufficientMaterialReservation: 'Insufficient reserved material quantity to release.',
  'CareTask.InvalidLaborCost': 'Total labor cost must be 0 or more with at most 2 decimal places.',
  CareTask_InvalidLaborCost: 'Total labor cost must be 0 or more with at most 2 decimal places.',
  'CareTask.InvalidPlannedQuantity': 'Planned quantity must be greater than 0.',
  CareTask_InvalidPlannedQuantity: 'Planned quantity must be greater than 0.',
  'CareTask.InvalidResourceQuantity': 'Resource quantity is invalid.',
  CareTask_InvalidResourceQuantity: 'Resource quantity is invalid.',
  'CareTask.InvalidStatusTransition':
    'This operation is not allowed in the current care task status.',
  CareTask_InvalidStatusTransition:
    'This operation is not allowed in the current care task status.',
  'CareTask.InvalidStructuralAdjustmentInterval':
    'Care plan adjustment interval must be greater than 0.',
  CareTask_InvalidStructuralAdjustmentInterval:
    'Care plan adjustment interval must be greater than 0.',
  'CareTask.InvitationInvalid': 'Worker invitation is invalid or inactive.',
  CareTask_InvitationInvalid: 'Worker invitation is invalid or inactive.',
  'CareTask.InvitationNotAllowed':
    'Worker invitations are only allowed while the care task is scheduled or in progress.',
  CareTask_InvitationNotAllowed:
    'Worker invitations are only allowed while the care task is scheduled or in progress.',
  'CareTask.LaborCostCorrectionReasonRequired': 'Enter a reason for changing the recorded cost.',
  CareTask_LaborCostCorrectionReasonRequired: 'Enter a reason for changing the recorded cost.',
  'CareTask.LaborCostNotAllowed':
    'This task is not completed or verified, so its labor cost cannot be recorded.',
  CareTask_LaborCostNotAllowed:
    'This task is not completed or verified, so its labor cost cannot be recorded.',
  'CareTask.LaborCostNote.TooLong': 'Note must not exceed 500 characters.',
  CareTask_LaborCostNote_TooLong: 'Note must not exceed 500 characters.',
  'CareTask.LaborCostUnchanged': 'The amount and note have not changed.',
  CareTask_LaborCostUnchanged: 'The amount and note have not changed.',
  'CareTask.MemberOrchardId.Required': 'Orchard selection is required.',
  CareTask_MemberOrchardId_Required: 'Orchard selection is required.',
  'CareTask.NewExecutionDate.Required': 'New execution date is required.',
  CareTask_NewExecutionDate_Required: 'New execution date is required.',
  'CareTask.NotFound': 'Care task was not found.',
  CareTask_NotFound: 'Care task was not found.',
  'CareTask.Notes.TooLong': 'Notes must not exceed 1000 characters.',
  CareTask_Notes_TooLong: 'Notes must not exceed 1000 characters.',
  'CareTask.OnlyOwnerCanVerify': 'Only the orchard owner can verify or request rework on a task.',
  CareTask_OnlyOwnerCanVerify: 'Only the orchard owner can verify or request rework on a task.',
  'CareTask.OrchardId.Required': 'Orchard selection is required.',
  CareTask_OrchardId_Required: 'Orchard selection is required.',
  'CareTask.PageNumber.OutOfRange': 'The page or page size is invalid.',
  CareTask_PageNumber_OutOfRange: 'The page or page size is invalid.',
  'CareTask.PageSize.OutOfRange': 'The page or page size is invalid.',
  CareTask_PageSize_OutOfRange: 'The page or page size is invalid.',
  'CareTask.PastExecutionDateNotAllowed': 'Execution date cannot be earlier than today.',
  CareTask_PastExecutionDateNotAllowed: 'Execution date cannot be earlier than today.',
  'CareTask.PlannedResources.DuplicateItem': 'Each planned inventory item can only be added once.',
  CareTask_PlannedResources_DuplicateItem: 'Each planned inventory item can only be added once.',
  'CareTask.PlannedResources.ElementRequired': 'Planned resource entry cannot be empty.',
  CareTask_PlannedResources_ElementRequired: 'Planned resource entry cannot be empty.',
  'CareTask.PlannedResources.InvalidQuantity':
    'Planned quantity must be greater than 0 with at most 4 decimal places.',
  CareTask_PlannedResources_InvalidQuantity:
    'Planned quantity must be greater than 0 with at most 4 decimal places.',
  'CareTask.PlannedResources.ItemIdRequired': 'Inventory item is required.',
  CareTask_PlannedResources_ItemIdRequired: 'Inventory item is required.',
  'CareTask.Reason.TooLong': 'Reschedule reason must not exceed 1000 characters.',
  CareTask_Reason_TooLong: 'Reschedule reason must not exceed 1000 characters.',
  'CareTask.ReworkReasonRequired': 'Rework reason is required.',
  CareTask_ReworkReasonRequired: 'Rework reason is required.',
  'CareTask.RowVersion.Invalid': 'Care task version token is invalid. Reload the latest data.',
  CareTask_RowVersion_Invalid: 'Care task version token is invalid. Reload the latest data.',
  'CareTask.RowVersion.InvalidFormat':
    'Care task version token is invalid. Reload the latest data.',
  CareTask_RowVersion_InvalidFormat: 'Care task version token is invalid. Reload the latest data.',
  'CareTask.RowVersion.Required': 'Care task version token is required. Reload the latest data.',
  CareTask_RowVersion_Required: 'Care task version token is required. Reload the latest data.',
  'CareTask.SpecificPlantIds.DuplicateItem': 'Specific plants cannot contain duplicate selections.',
  CareTask_SpecificPlantIds_DuplicateItem: 'Specific plants cannot contain duplicate selections.',
  'CareTask.SpecificPlantIds.Required': 'Select at least one active plant.',
  CareTask_SpecificPlantIds_Required: 'Select at least one active plant.',
  'CareTask.Status.InvalidValue': 'The selected status is invalid.',
  CareTask_Status_InvalidValue: 'The selected status is invalid.',
  'CareTask.TargetPlantId.Required': 'Target plant is required.',
  CareTask_TargetPlantId_Required: 'Target plant is required.',
  'CareTask.TargetRowId.Required': 'Target planting row is required.',
  CareTask_TargetRowId_Required: 'Target planting row is required.',
  'CareTask.TargetScope.InvalidValue': 'Select a valid target scope.',
  CareTask_TargetScope_InvalidValue: 'Select a valid target scope.',
  'CareTask.TargetZoneId.Required': 'Target zone is required.',
  CareTask_TargetZoneId_Required: 'Target zone is required.',
  'CareTask.TaskType.InvalidValue': 'Select a valid care task type.',
  CareTask_TaskType_InvalidValue: 'Select a valid care task type.',
  'CareTask.ToDate.OutOfRange': 'The end date must be between 01/01/2000 and 31/12/2100.',
  CareTask_ToDate_OutOfRange: 'The end date must be between 01/01/2000 and 31/12/2100.',
  'CareTask.ToolQuantityMismatch':
    'Returned, damaged, and lost quantities must sum to the planned tool quantity.',
  CareTask_ToolQuantityMismatch:
    'Returned, damaged, and lost quantities must sum to the planned tool quantity.',
  'CareTask.TotalLaborCost.OutOfRange':
    'Total labor cost must be 0 or more with at most 2 decimal places.',
  CareTask_TotalLaborCost_OutOfRange:
    'Total labor cost must be 0 or more with at most 2 decimal places.',
  'CareTask.TotalLaborCost.Required': 'Total labor cost is required.',
  CareTask_TotalLaborCost_Required: 'Total labor cost is required.',
  'CareTask.TreatmentRequired': 'Corrective care tasks require an active finding and treatment.',
  CareTask_TreatmentRequired: 'Corrective care tasks require an active finding and treatment.',
  'CareTask.WorkInstructions.TooLong': 'Work instructions must not exceed 2000 characters.',
  CareTask_WorkInstructions_TooLong: 'Work instructions must not exceed 2000 characters.',
  'MemberOrchard.OrchardInactive': 'This orchard is inactive and cannot be modified.',
  MemberOrchard_OrchardInactive: 'This orchard is inactive and cannot be modified.',
  'Variety.Inactive': 'The selected variety is inactive. Choose an active variety.',
  Variety_Inactive: 'The selected variety is inactive. Choose an active variety.',
  'Plant.ActivePlantAlreadyExistsAtPosition':
    'An active plant already exists at this plant position.',
  Plant_ActivePlantAlreadyExistsAtPosition:
    'An active plant already exists at this plant position.',
  'Plant.AllPositionsOccupied':
    'All selected plant positions are already occupied by active plants.',
  Plant_AllPositionsOccupied: 'All selected plant positions are already occupied by active plants.',
  'Plant.AlreadyActive': 'This plant is already active.',
  Plant_AlreadyActive: 'This plant is already active.',
  'Plant.BatchSizeExceeded': 'You can register at most 500 plant positions in one request.',
  Plant_BatchSizeExceeded: 'You can register at most 500 plant positions in one request.',
  'Plant.CannotChangeTerminalPlant':
    'This plant has already ended its lifecycle and cannot be modified.',
  Plant_CannotChangeTerminalPlant:
    'This plant has already ended its lifecycle and cannot be modified.',
  'Plant.CannotEndNonActivePlant': 'Only active plants can transition to a terminal status.',
  Plant_CannotEndNonActivePlant: 'Only active plants can transition to a terminal status.',
  'Plant.Confirmation.NotAllowedForEmptyMode':
    'Occupied-position confirmation is not allowed in All Empty Positions mode.',
  Plant_Confirmation_NotAllowedForEmptyMode:
    'Occupied-position confirmation is not allowed in All Empty Positions mode.',
  'Plant.ConfirmationSnapshotToken.Invalid':
    'Confirmation snapshot token format is invalid. Reload positions and try again.',
  Plant_ConfirmationSnapshotToken_Invalid:
    'Confirmation snapshot token format is invalid. Reload positions and try again.',
  'Plant.ConfirmationSnapshotToken.NotAllowed':
    'Confirmation snapshot token is not allowed unless confirming remaining empty positions.',
  Plant_ConfirmationSnapshotToken_NotAllowed:
    'Confirmation snapshot token is not allowed unless confirming remaining empty positions.',
  'Plant.ConfirmationSnapshotToken.Required':
    'Confirmation snapshot token is required when confirming remaining empty positions.',
  Plant_ConfirmationSnapshotToken_Required:
    'Confirmation snapshot token is required when confirming remaining empty positions.',
  'Plant.ConfirmedOpenTasksVersion.TooLong':
    'Open tasks confirmation token exceeds the allowed length.',
  Plant_ConfirmedOpenTasksVersion_TooLong:
    'Open tasks confirmation token exceeds the allowed length.',
  'Plant.CurrentPlantChanged':
    'The plant at this position changed in another session. Reload position history before continuing.',
  Plant_CurrentPlantChanged:
    'The plant at this position changed in another session. Reload position history before continuing.',
  'Plant.EffectiveDate.Required': 'Status effective date is required.',
  Plant_EffectiveDate_Required: 'Status effective date is required.',
  'Plant.Id.Required': 'Plant ID is required.',
  Plant_Id_Required: 'Plant ID is required.',
  'Plant.InitialStatus.InvalidValue': 'Select a valid initial plant status.',
  Plant_InitialStatus_InvalidValue: 'Select a valid initial plant status.',
  'Plant.InvalidLifecycleStatus': 'The plant lifecycle status is invalid.',
  Plant_InvalidLifecycleStatus: 'The plant lifecycle status is invalid.',
  'Plant.InvalidReplacementTerminalStatus':
    'Replacing an active plant must end the previous plant as Removed or Ended.',
  Plant_InvalidReplacementTerminalStatus:
    'Replacing an active plant must end the previous plant as Removed or Ended.',
  'Plant.InvalidTerminalStatus': 'Select a valid terminal status (Dead or Removed).',
  Plant_InvalidTerminalStatus: 'Select a valid terminal status (Dead or Removed).',
  'Plant.Mode.Required': 'Registration mode is required.',
  Plant_Mode_Required: 'Registration mode is required.',
  'Plant.NewStatus.InvalidValue': 'New plant status must be Dead or Removed.',
  Plant_NewStatus_InvalidValue: 'New plant status must be Dead or Removed.',
  'Plant.NewStatus.Required': 'New plant status is required.',
  Plant_NewStatus_Required: 'New plant status is required.',
  'Plant.NoPlantToReplace':
    'This position has never had a plant. Register a new plant instead of replacing.',
  Plant_NoPlantToReplace:
    'This position has never had a plant. Register a new plant instead of replacing.',
  'Plant.NotFound': 'Plant was not found.',
  Plant_NotFound: 'Plant was not found.',
  'Plant.Notes.TooLong': 'Plant notes must not exceed 500 characters.',
  Plant_Notes_TooLong: 'Plant notes must not exceed 500 characters.',
  'Plant.OccupiedPositionsConfirmationRequired':
    'Some selected positions are already occupied. Confirm skipping them to plant the remaining empty positions.',
  Plant_OccupiedPositionsConfirmationRequired:
    'Some selected positions are already occupied. Confirm skipping them to plant the remaining empty positions.',
  'Plant.OpenTasksNotConfirmed':
    'This plant has open care or corrective tasks that must be confirmed before continuing.',
  Plant_OpenTasksNotConfirmed:
    'This plant has open care or corrective tasks that must be confirmed before continuing.',
  'Plant.OrchardId.Required': 'Orchard selection is required.',
  Plant_OrchardId_Required: 'Orchard selection is required.',
  'Plant.PlantPositionId.Required': 'Plant position ID is required.',
  Plant_PlantPositionId_Required: 'Plant position ID is required.',
  'Plant.PlantingDate.InFuture': 'Planting date cannot be in the future.',
  Plant_PlantingDate_InFuture: 'Planting date cannot be in the future.',
  'Plant.PlantingDate.Required': 'Planting date is required.',
  Plant_PlantingDate_Required: 'Planting date is required.',
  'Plant.PlantingDateInFuture': 'Planting date cannot be in the future.',
  Plant_PlantingDateInFuture: 'Planting date cannot be in the future.',
  'Plant.PositionIds.Duplicate': 'Selected plant positions cannot contain duplicates.',
  Plant_PositionIds_Duplicate: 'Selected plant positions cannot contain duplicates.',
  'Plant.PositionIds.Empty': 'Select at least one plant position.',
  Plant_PositionIds_Empty: 'Select at least one plant position.',
  'Plant.PositionIds.InvalidElement': 'Selected plant position ID is invalid.',
  Plant_PositionIds_InvalidElement: 'Selected plant position ID is invalid.',
  'Plant.PositionIds.NotAllowed':
    'Specific position IDs are not allowed in All Empty Positions in Row mode.',
  Plant_PositionIds_NotAllowed:
    'Specific position IDs are not allowed in All Empty Positions in Row mode.',
  'Plant.PositionIds.OutOfRange': 'Select between 1 and 500 plant positions.',
  Plant_PositionIds_OutOfRange: 'Select between 1 and 500 plant positions.',
  'Plant.PositionIds.Required': 'Select at least one plant position.',
  Plant_PositionIds_Required: 'Select at least one plant position.',
  'Plant.PositionRequiresReplacement':
    'One or more positions previously had plants and must be handled via the plant replacement workflow.',
  Plant_PositionRequiresReplacement:
    'One or more positions previously had plants and must be handled via the plant replacement workflow.',
  'Plant.Reason.Required': 'Status reason is required.',
  Plant_Reason_Required: 'Status reason is required.',
  'Plant.Reason.TooLong': 'Status reason must not exceed 500 characters.',
  Plant_Reason_TooLong: 'Status reason must not exceed 500 characters.',
  'Plant.ReplacementPlantingDateBeforeOldPlantEffectiveDate':
    'Replacement planting date cannot be earlier than the previous plant status effective date.',
  Plant_ReplacementPlantingDateBeforeOldPlantEffectiveDate:
    'Replacement planting date cannot be earlier than the previous plant status effective date.',
  'Plant.RowHasNoPositions':
    'This planting row has no configured physical plant positions. Configure row positions on the map first.',
  Plant_RowHasNoPositions:
    'This planting row has no configured physical plant positions. Configure row positions on the map first.',
  'Plant.RowId.NotAllowed': 'Row selection is not allowed in Selected Positions payload.',
  Plant_RowId_NotAllowed: 'Row selection is not allowed in Selected Positions payload.',
  'Plant.RowId.Required': 'Planting row is required.',
  Plant_RowId_Required: 'Planting row is required.',
  'Plant.RowVersion.InvalidFormat': 'Plant version token is invalid. Reload the latest plant data.',
  Plant_RowVersion_InvalidFormat: 'Plant version token is invalid. Reload the latest plant data.',
  'Plant.RowVersion.NotAllowed':
    'Plant version token must be omitted when replacing at a position without an active plant.',
  Plant_RowVersion_NotAllowed:
    'Plant version token must be omitted when replacing at a position without an active plant.',
  'Plant.RowVersion.Required': 'Plant version token is required. Reload the latest plant data.',
  Plant_RowVersion_Required: 'Plant version token is required. Reload the latest plant data.',
  'Plant.StaleConfirmationSnapshot':
    'Position occupancy changed before confirmation. Positions have been refreshed; review and try again.',
  Plant_StaleConfirmationSnapshot:
    'Position occupancy changed before confirmation. Positions have been refreshed; review and try again.',
  'Plant.StatusEffectiveDate.BeforePlantingDate':
    'Status effective date cannot be earlier than the planting date.',
  Plant_StatusEffectiveDate_BeforePlantingDate:
    'Status effective date cannot be earlier than the planting date.',
  'Plant.StatusEffectiveDate.InFuture': 'Status effective date cannot be in the future.',
  Plant_StatusEffectiveDate_InFuture: 'Status effective date cannot be in the future.',
  'Plant.StatusEffectiveDate.MismatchWithPlantingDate':
    'For an active plant, status effective date must match the planting date.',
  Plant_StatusEffectiveDate_MismatchWithPlantingDate:
    'For an active plant, status effective date must match the planting date.',
  'Plant.StatusEffectiveDate.Required':
    'Status effective date is required for non-active plant status.',
  Plant_StatusEffectiveDate_Required:
    'Status effective date is required for non-active plant status.',
  'Plant.StatusEffectiveDateBeforePlantingDate':
    'Status effective date cannot be earlier than the planting date.',
  Plant_StatusEffectiveDateBeforePlantingDate:
    'Status effective date cannot be earlier than the planting date.',
  'Plant.StatusEffectiveDateInFuture': 'Status effective date cannot be in the future.',
  Plant_StatusEffectiveDateInFuture: 'Status effective date cannot be in the future.',
  'Plant.StatusEffectiveDateMismatchWithPlantingDate':
    'For an active plant, status effective date must match the planting date.',
  Plant_StatusEffectiveDateMismatchWithPlantingDate:
    'For an active plant, status effective date must match the planting date.',
  'Plant.StatusReason.NotAllowed': 'Status reason is not allowed when initial status is Active.',
  Plant_StatusReason_NotAllowed: 'Status reason is not allowed when initial status is Active.',
  'Plant.StatusReason.Required': 'Status reason is required for non-active plant status.',
  Plant_StatusReason_Required: 'Status reason is required for non-active plant status.',
  'Plant.StatusReasonNotAllowedForActiveStatus':
    'Status reason is not allowed when initial status is Active.',
  Plant_StatusReasonNotAllowedForActiveStatus:
    'Status reason is not allowed when initial status is Active.',
  'Plant.StatusReasonRequired': 'Status reason is required.',
  Plant_StatusReasonRequired: 'Status reason is required.',
  'Plant.VarietyId.Required': 'Variety is required.',
  Plant_VarietyId_Required: 'Variety is required.',
  'Plant.ZoneId.NotAllowed': 'Zone selection is not allowed in Selected Positions payload.',
  Plant_ZoneId_NotAllowed: 'Zone selection is not allowed in Selected Positions payload.',
  'Plant.ZoneId.Required': 'Zone is required.',
  Plant_ZoneId_Required: 'Zone is required.',
  'PlantPosition.AppendRequiresExistingPositions':
    'Appending positions requires existing positions on the planting row.',
  PlantPosition_AppendRequiresExistingPositions:
    'Appending positions requires existing positions on the planting row.',
  'PlantPosition.CannotRegenerateWithPlants':
    'Cannot regenerate positions for a row that already has plants.',
  PlantPosition_CannotRegenerateWithPlants:
    'Cannot regenerate positions for a row that already has plants.',
  'PlantPosition.ConcurrencyConflict':
    'Plant position was updated by another session. Reload the latest data.',
  PlantPosition_ConcurrencyConflict:
    'Plant position was updated by another session. Reload the latest data.',
  'PlantPosition.Coordinates.InvalidFormat': 'Plant position coordinates format is invalid.',
  PlantPosition_Coordinates_InvalidFormat: 'Plant position coordinates format is invalid.',
  'PlantPosition.Coordinates.LatitudeOutOfRange': 'Latitude must be between -90 and 90.',
  PlantPosition_Coordinates_LatitudeOutOfRange: 'Latitude must be between -90 and 90.',
  'PlantPosition.Coordinates.LongitudeOutOfRange': 'Longitude must be between -180 and 180.',
  PlantPosition_Coordinates_LongitudeOutOfRange: 'Longitude must be between -180 and 180.',
  'PlantPosition.Coordinates.Required': 'Plant position coordinates are required.',
  PlantPosition_Coordinates_Required: 'Plant position coordinates are required.',
  'PlantPosition.Count.OutOfRange': 'Requested plant position count is out of allowed range.',
  PlantPosition_Count_OutOfRange: 'Requested plant position count is out of allowed range.',
  'PlantPosition.Count.PositiveRequired': 'Plant position count must be positive.',
  PlantPosition_Count_PositiveRequired: 'Plant position count must be positive.',
  'PlantPosition.InvalidCoordinates': 'Plant position coordinates are invalid.',
  PlantPosition_InvalidCoordinates: 'Plant position coordinates are invalid.',
  'PlantPosition.InvalidPositionCode': 'Plant position code must be positive.',
  PlantPosition_InvalidPositionCode: 'Plant position code must be positive.',
  'PlantPosition.InvalidSrid': 'Plant position coordinates must use SRID 4326.',
  PlantPosition_InvalidSrid: 'Plant position coordinates must use SRID 4326.',
  'PlantPosition.LayoutSnapshotToken.InvalidFormat': 'Layout snapshot token format is invalid.',
  PlantPosition_LayoutSnapshotToken_InvalidFormat: 'Layout snapshot token format is invalid.',
  'PlantPosition.LayoutSnapshotToken.Required': 'Layout snapshot token is required.',
  PlantPosition_LayoutSnapshotToken_Required: 'Layout snapshot token is required.',
  'PlantPosition.LayoutStale': 'Row layout changed in another session. Reload before continuing.',
  PlantPosition_LayoutStale: 'Row layout changed in another session. Reload before continuing.',
  'PlantPosition.Mode.AppendRequiresExistingPositions':
    'Appending positions requires existing positions on the planting row.',
  PlantPosition_Mode_AppendRequiresExistingPositions:
    'Appending positions requires existing positions on the planting row.',
  'PlantPosition.Mode.Invalid': 'Select a valid position configuration mode.',
  PlantPosition_Mode_Invalid: 'Select a valid position configuration mode.',
  'PlantPosition.NotFound': 'Plant position was not found.',
  PlantPosition_NotFound: 'Plant position was not found.',
  'PlantPosition.NotWithinZonePolygon':
    'Plant position coordinates must be inside the zone polygon.',
  PlantPosition_NotWithinZonePolygon: 'Plant position coordinates must be inside the zone polygon.',
  'PlantPosition.OrchardId.Required': 'Orchard selection is required.',
  PlantPosition_OrchardId_Required: 'Orchard selection is required.',
  'PlantPosition.PositionCode.Overflow': 'Plant position code exceeds maximum numeric limit.',
  PlantPosition_PositionCode_Overflow: 'Plant position code exceeds maximum numeric limit.',
  'PlantPosition.PositionId.Required': 'Plant position ID is required.',
  PlantPosition_PositionId_Required: 'Plant position ID is required.',
  'PlantPosition.ReductionNotSupported':
    'Reducing the number of positions on a planting row is not supported.',
  PlantPosition_ReductionNotSupported:
    'Reducing the number of positions on a planting row is not supported.',
  'PlantPosition.ResourceBudgetExceeded': 'Position generation exceeds resource budget limits.',
  PlantPosition_ResourceBudgetExceeded: 'Position generation exceeds resource budget limits.',
  'PlantPosition.RowId.Required': 'Planting row is required.',
  PlantPosition_RowId_Required: 'Planting row is required.',
  'PlantPosition.RowLengthExhausted': 'Planting row length cannot accommodate more positions.',
  PlantPosition_RowLengthExhausted: 'Planting row length cannot accommodate more positions.',
  'PlantPosition.RowVersion.InvalidFormat': 'Plant position version token format is invalid.',
  PlantPosition_RowVersion_InvalidFormat: 'Plant position version token format is invalid.',
  'PlantPosition.RowVersion.Required': 'Plant position version token is required.',
  PlantPosition_RowVersion_Required: 'Plant position version token is required.',
  'PlantPosition.ZoneId.Required': 'Zone is required.',
  PlantPosition_ZoneId_Required: 'Zone is required.',
  [API_ERROR_CODES.PlantPosition_CannotDeleteWithActivePlant]:
    'Cannot delete a plant position that currently has an active plant.',
  [API_ERROR_CODES.PlantPosition_CannotClearRowWithActivePlants]:
    'Cannot clear positions from a planting row that still has active plants.',
  [API_ERROR_CODES.MemberOrchard_BoundaryRequiredForRelocation]:
    'Configure an orchard boundary first before relocating the orchard.',
  [API_ERROR_CODES.Orchard_BoundaryRowVersion_Required]:
    'Orchard boundary version token is required. Reload and try again.',
  [API_ERROR_CODES.Orchard_BoundaryRowVersion_InvalidFormat]:
    'Orchard boundary version token format is invalid. Reload and try again.',
  [API_ERROR_CODES.Orchard_TargetCenter_Required]: 'Target center coordinates are required.',
  [API_ERROR_CODES.Orchard_TargetCenter_InvalidFormat]:
    'Target center coordinates format is invalid.',
  [API_ERROR_CODES.Orchard_TargetCenter_LongitudeOutOfRange]:
    'Target center longitude must be between -180 and 180.',
  [API_ERROR_CODES.Orchard_TargetCenter_LatitudeOutOfRange]:
    'Target center latitude must be between -90 and 90.',
  [API_ERROR_CODES.Zone_AlreadyHasPlantingRows]:
    'This zone already contains planting rows. Clear or use a zone without existing rows.',
  [API_ERROR_CODES.Zone_InsufficientAreaForAutoLayout]:
    'The zone polygon is too small for the requested boundary margin and layout spacing.',
  [API_ERROR_CODES.Zone_VersionLayoutIncompatibleWithCurrentPolygon]:
    'The layout from the selected version does not fit cleanly inside the current zone polygon.',
  [API_ERROR_CODES.Zone_MapReadLimitExceeded]:
    'The orchard zone data exceeds the map display limit.',
  [API_ERROR_CODES.PlantingRow_DirectionMode_Required]: 'Row direction mode is required.',
  [API_ERROR_CODES.PlantingRow_DirectionMode_InvalidValue]: 'Select a valid row direction mode.',
  [API_ERROR_CODES.PlantingRow_ReferenceEdgeIndex_Required]:
    'Select a zone reference edge for the row direction.',
  [API_ERROR_CODES.PlantingRow_ReferenceEdgeIndex_OutOfRange]:
    'Selected zone reference edge index is out of range.',
  [API_ERROR_CODES.PlantingRow_BearingDegrees_Required]:
    'Custom compass bearing angle is required.',
  [API_ERROR_CODES.PlantingRow_BearingDegrees_OutOfRange]:
    'Compass bearing must be at least 0 and less than 360 degrees.',
  [API_ERROR_CODES.PlantingRow_RowSizingMode_Required]: 'Row sizing mode is required.',
  [API_ERROR_CODES.PlantingRow_RowSizingMode_InvalidValue]: 'Select a valid row sizing mode.',
  [API_ERROR_CODES.PlantingRow_RowCount_Required]: 'Target row count is required.',
  [API_ERROR_CODES.PlantingRow_RowCount_OutOfRange]: 'Row count must be between 1 and 500.',
  [API_ERROR_CODES.PlantingRow_RowSpacingMeters_Required]: 'Row spacing in meters is required.',
  [API_ERROR_CODES.PlantingRow_RowSpacingMeters_OutOfRange]:
    'Row spacing must be greater than 0 and at most 1000 meters.',
  [API_ERROR_CODES.PlantingRow_PositionSizingMode_Required]: 'Position sizing mode is required.',
  [API_ERROR_CODES.PlantingRow_PositionSizingMode_InvalidValue]:
    'Select a valid position sizing mode.',
  [API_ERROR_CODES.PlantingRow_PositionsPerRow_Required]: 'Positions per row is required.',
  [API_ERROR_CODES.PlantingRow_PositionsPerRow_OutOfRange]:
    'Positions per row must be between 1 and 500.',
  [API_ERROR_CODES.PlantingRow_PlantSpacingMeters_Required]: 'Plant spacing in meters is required.',
  [API_ERROR_CODES.PlantingRow_PlantSpacingMeters_OutOfRange]:
    'Plant spacing must be greater than 0 and at most 1000 meters.',
  [API_ERROR_CODES.PlantingRow_BoundaryMarginMeters_OutOfRange]:
    'Boundary margin must be between 0 and 100 meters.',
  [API_ERROR_CODES.PlantingRow_RowNamePrefix_TooLong]:
    'Row name prefix must not exceed 50 characters.',
  [API_ERROR_CODES.PlantingRow_RowNamePrefix_InvalidUnicode]:
    'Row name prefix contains unsupported characters.',
  [API_ERROR_CODES.PlantingRow_ZoneRowVersion_Required]:
    'Zone version token is required. Reload the zone and try again.',
  [API_ERROR_CODES.PlantingRow_ZoneRowVersion_InvalidFormat]:
    'Zone version token format is invalid. Reload the zone and try again.',
  [API_ERROR_CODES.OrchardLayoutVersion_NotFound]: 'The orchard layout version was not found.',
  [API_ERROR_CODES.OrchardLayoutVersion_CannotDeleteSystemVersion]:
    'System-generated layout versions cannot be deleted.',
  [API_ERROR_CODES.OrchardLayoutVersion_MaxManualVersionsExceeded]:
    'Maximum manual layout versions reached. Delete an older manual version before creating a new one.',
  [API_ERROR_CODES.OrchardLayoutVersion_SourceZoneNotFoundInVersion]:
    'The selected source zone was not found in this layout version.',
  [API_ERROR_CODES.OrchardLayoutVersion_VersionId_Required]:
    'Layout version selection is required.',
  [API_ERROR_CODES.OrchardLayoutVersion_VersionName_Required]: 'Version name is required.',
  [API_ERROR_CODES.OrchardLayoutVersion_VersionName_TooLong]:
    'Version name must not exceed 150 characters.',
  [API_ERROR_CODES.OrchardLayoutVersion_VersionName_InvalidUnicode]:
    'Version name contains unsupported characters.',
  [API_ERROR_CODES.OrchardLayoutVersion_Notes_TooLong]:
    'Version notes must not exceed 1000 characters.',
  [API_ERROR_CODES.OrchardLayoutVersion_CropSeasonId_InvalidValue]:
    'Crop season identifier is invalid.',
  [API_ERROR_CODES.OrchardLayoutVersion_SourceType_InvalidValue]:
    'Version source type filter is invalid.',
  [API_ERROR_CODES.OrchardLayoutVersion_SourceZoneId_Required]:
    'Source zone selection is required.',
  'Contract.NotImplemented': 'This feature is awaiting backend core processing completion.',
};

const INVALID_GEOMETRY_KEY = 'Invalid geometry';
const GEOMETRY_FIELD_PATH =
  /(?:^|[./])(?:boundary|coordinates?|geojson|geometry|lat|latitude|lng|lon|longitude|positionCoordinates|rowLineGeometry|zonePolygon)(?=$|[.[/])/i;
const DECIMAL_COORDINATE_PAIR = /(?:\d*\.\d+\s*[,;]\s*[+-]?(?:\d|\.\d)|\d+\s*[,;]\s*[+-]?\d*\.\d+)/;
const INTEGER_VERTEX_COORDINATE_PAIR =
  /\bvertex\s+(?:at\s+|(?=[[(]))[[(]?\s*[+-]?\d+\s*[,;]\s*[+-]?\d+(?=$|[\s)\],.;:!?])/i;
const COORDINATE_VALUE =
  /\b(?:coordinates?|lat(?:itude)?|lng|lon(?:gitude)?)\b["']?(?:\s*[:=]\s*[\s[("']*|\s+(?:value\s+)?)[+-]?(?:\d|\.\d)/i;
const WKT_COORDINATES =
  /\b(?:POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*(?:ZM?\s*|M\s*)?\(\s*\(*\s*[+-]?(?:\d|\.\d)/i;

/**
 * Replaces legacy API text that can contain coordinates with a translatable geometry error.
 * @param text - Legacy message or problem detail.
 * @param field - Optional field path that identifies geometry even for a single value.
 * @returns {string | null | undefined} Safe error text, preserving absent and unrelated values.
 */
function sanitizeGeometryErrorText(
  text: string | null | undefined,
  field?: string,
): string | null | undefined {
  if (
    typeof text === 'string' &&
    ((GEOMETRY_FIELD_PATH.test(field?.trim() ?? '') && /\d/.test(text)) ||
      DECIMAL_COORDINATE_PAIR.test(text) ||
      INTEGER_VERTEX_COORDINATE_PAIR.test(text) ||
      COORDINATE_VALUE.test(text) ||
      WKT_COORDINATES.test(text))
  ) {
    return INVALID_GEOMETRY_KEY;
  }
  return text;
}

/**
 * Resolves user-facing localized translation key or message for a validation error entry using error code precedence.
 * Fallbacks to standard Common.ValidationFailed translation key rather than leaking raw wire error codes.
 *
 * @param item - Validation error object containing code, message, and field.
 * @returns {string} Translation key or human-readable message.
 */
export function resolveValidationErrorText(item: {
  field?: string;
  code?: string;
  message?: string;
}): string {
  const genericFallback =
    getBackendErrorMessageKey('Common.ValidationFailed') ?? 'Submitted data is invalid.';

  if (item.code && typeof item.code === 'string' && item.code.trim().length > 0) {
    const code = item.code.trim();

    // 1. Check known orchard validation error mappings
    if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, code)) {
      return ORCHARD_VALIDATION_ERROR_MESSAGES[code];
    }

    // 2. Check core HTTP backend error mappings (e.g. Common.*, Auth.*, User.*)
    const backendKey = getBackendErrorMessageKey(code);
    if (backendKey) {
      return backendKey;
    }

    // 3. Any unmapped or unknown error code defaults to the generic translated validation fallback.
    // Raw server messages are never returned when an error code is present to prevent sentinel leaks.
    return genericFallback;
  }

  // 4. Legacy message-only errors are forwarded after checking for coordinate values.
  if (typeof item.message === 'string' && item.message.trim().length > 0) {
    return sanitizeGeometryErrorText(item.message.trim(), item.field) ?? genericFallback;
  }

  return genericFallback;
}

/**
 * Normalizes validation error entries into mapped control errors and an unmapped errors list.
 * Strips leading '$.' prefixes and ensures camelCase matching for form controls (BE ADR-016 §4).
 * Unmapped errors (empty field '', two-segment Common.* codes, indexed paths like coordinates[0],
 * and controls without dedicated inputs) are collected for form banners.
 *
 * @param validationErrors - Raw validation error entries from RFC 9457 ProblemDetails.
 * @returns {{ fieldErrors: Record<string, string[]>; unmappedErrors: string[] }}
 */
export function normalizeValidationErrors(
  validationErrors?: { field?: string; code?: string; message?: string }[] | null,
): { fieldErrors: Record<string, string[]>; unmappedErrors: string[] } {
  const fieldErrors: Record<string, string[]> = {};
  const unmappedErrors: string[] = [];

  if (!validationErrors || !Array.isArray(validationErrors)) {
    return { fieldErrors, unmappedErrors };
  }

  for (const item of validationErrors) {
    const errorText = resolveValidationErrorText(item);
    let rawField = item.field?.trim() ?? '';
    if (rawField.startsWith('$.')) {
      rawField = rawField.substring(2);
    }
    if (rawField.startsWith('/')) {
      rawField = rawField.substring(1);
    }

    // 1. Two-segment Common.* codes or empty/root field are form-level general fallbacks
    const isCommonCode = typeof item.code === 'string' && item.code.startsWith('Common.');
    const isEmptyField = !rawField || rawField === '$';

    if (isEmptyField || isCommonCode) {
      if (!fieldErrors['']) {
        fieldErrors[''] = [];
      }
      fieldErrors[''].push(errorText);
      if (!unmappedErrors.includes(errorText)) {
        unmappedErrors.push(errorText);
      }
      continue;
    }

    // 2. Indexed or nested path (e.g. zonePolygon.coordinates[0], boundary.coordinates[0])
    if (rawField.includes('[') || rawField.includes(']') || rawField.includes('.')) {
      unmappedErrors.push(`${rawField}: ${errorText}`);
      if (rawField.startsWith('zonePolygon') || rawField.startsWith('coordinates')) {
        const key = rawField.startsWith('zonePolygon') ? 'zonePolygon' : 'coordinates';
        if (!fieldErrors[key]) {
          fieldErrors[key] = [];
        }
        fieldErrors[key].push(errorText);
      } else if (rawField.startsWith('boundary')) {
        if (!fieldErrors['boundary']) {
          fieldErrors['boundary'] = [];
        }
        fieldErrors['boundary'].push(errorText);
      } else if (rawField.startsWith('rowLineGeometry')) {
        if (!fieldErrors['rowLineGeometry']) {
          fieldErrors['rowLineGeometry'] = [];
        }
        fieldErrors['rowLineGeometry'].push(errorText);
      }
      continue;
    }

    // 3. Simple field path
    const normalizedField = rawField.charAt(0).toLowerCase() + rawField.slice(1);
    if (!fieldErrors[normalizedField]) {
      fieldErrors[normalizedField] = [];
    }
    fieldErrors[normalizedField].push(errorText);

    // Form controls that have dedicated inputs on the form:
    // Zone and row names have text inputs on the dialog and panel forms.
    // 'boundary', 'coordinates', 'zonePolygon', 'rowLineGeometry', 'orchardId', 'zoneId', 'rowVersion' do not have text input controls.
    // They must appear on the form banner.
    const controlsWithInputs = ['zoneName', 'rowName'];
    if (!controlsWithInputs.includes(normalizedField)) {
      unmappedErrors.push(`${rawField}: ${errorText}`);
    }
  }

  return { fieldErrors, unmappedErrors };
}

/**
 * Normalizes field-level validation errors into a dictionary of field names to error messages/codes.
 * Strips leading '$.' prefixes and ensures camelCase matching for form controls (BE ADR-016 §4).
 *
 * @param validationErrors - Raw validation error entries from RFC 9457 ProblemDetails.
 * @returns {Record<string, string[]>} Normalized map of field paths to error strings.
 */
export function extractNormalizedFieldErrors(
  validationErrors?: { field?: string; code?: string; message?: string }[] | null,
): Record<string, string[]> {
  return normalizeValidationErrors(validationErrors).fieldErrors;
}

/**
 * Helper to ensure each validation error object has its human-readable message populated
 * using error code resolution when missing.
 */
function ensureResolvedValidationErrors(
  errors?: { field?: string; code?: string; message?: string }[] | null,
): { field?: string; code?: string; message?: string }[] {
  if (!errors || !Array.isArray(errors)) {
    return [];
  }
  return errors.map((ve) => ({
    ...ve,
    message: resolveValidationErrorText(ve),
  }));
}

/**
 * Extracts and normalizes error metadata across HandledHttpError, ValidationErrors,
 * ProblemDetails, and raw HttpErrorResponse instances thrown during API requests.
 *
 * @param {unknown} err - The error object to inspect.
 * @returns {ParsedOrchardError} Normalized error representation.
 */
export function parseOrchardError(err: unknown): ParsedOrchardError {
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err.name === 'SessionDiscardedError' || err.name === 'AttemptCancelledError')
  ) {
    let detail = 'Session discarded';
    if (err instanceof Error) {
      detail = err.message;
    } else if ('message' in err && typeof err.message === 'string') {
      detail = err.message;
    }
    return {
      status: -1,
      errorCode: 'Auth.SessionDiscarded',
      detail,
      isSessionDiscarded: true,
    };
  }

  if (err instanceof HttpErrorResponse) {
    const errorObj = err.error;
    const isNamedDiscarded =
      typeof errorObj === 'object' &&
      errorObj !== null &&
      'name' in errorObj &&
      (errorObj.name === 'SessionDiscardedError' || errorObj.name === 'AttemptCancelledError');

    if (isNamedDiscarded) {
      let detail = 'Session discarded';
      if (errorObj instanceof Error) {
        detail = errorObj.message;
      } else if (
        typeof errorObj === 'object' &&
        errorObj !== null &&
        'message' in errorObj &&
        typeof errorObj.message === 'string'
      ) {
        detail = errorObj.message;
      }

      return {
        status: -1,
        errorCode: 'Auth.SessionDiscarded',
        detail,
        isSessionDiscarded: true,
      };
    }

    const problem = extractProblemDetails(err);
    const vErrors = ensureResolvedValidationErrors(extractValidationErrors(problem));
    const normalized = normalizeValidationErrors(vErrors);
    return {
      status: err.status,
      errorCode: problem?.errorCode,
      traceId: problem?.traceId,
      detail: sanitizeGeometryErrorText(problem?.detail),
      validationErrors: vErrors,
      fieldErrors: normalized.fieldErrors,
      unmappedErrors: normalized.unmappedErrors,
    };
  }

  if (err instanceof HandledHttpError) {
    const vErrors = ensureResolvedValidationErrors(extractValidationErrors(err.problem ?? null));
    const normalized = normalizeValidationErrors(vErrors);
    return {
      status: err.status,
      errorCode: err.errorCode || err.problem?.errorCode,
      traceId: err.traceId || err.problem?.traceId,
      detail: sanitizeGeometryErrorText(err.problem?.detail),
      validationErrors: vErrors,
      fieldErrors: normalized.fieldErrors,
      unmappedErrors: normalized.unmappedErrors,
    };
  }

  if (err instanceof ValidationErrors) {
    const vErrors = ensureResolvedValidationErrors(err.validationErrors ?? []);
    const normalized = normalizeValidationErrors(vErrors);
    return {
      status: 400,
      errorCode: err.errorCode,
      traceId: err.traceId,
      detail: sanitizeGeometryErrorText(err.detail),
      validationErrors: vErrors,
      fieldErrors: normalized.fieldErrors,
      unmappedErrors: normalized.unmappedErrors,
    };
  }

  if (isProblemDetails(err)) {
    const vErrors = ensureResolvedValidationErrors(extractValidationErrors(err));
    const normalized = normalizeValidationErrors(vErrors);
    return {
      status: err.status ?? 400,
      errorCode: err.errorCode,
      traceId: err.traceId,
      detail: sanitizeGeometryErrorText(err.detail),
      validationErrors: vErrors,
      fieldErrors: normalized.fieldErrors,
      unmappedErrors: normalized.unmappedErrors,
    };
  }

  return {
    status: 0,
    detail: sanitizeGeometryErrorText(err instanceof Error ? err.message : String(err)),
  };
}

/**
 * Standardized error representation prepared for PrimeNG toast dispatch.
 */
export interface FormattedToastError {
  /** Localized summary title (e.g. Validation Error) */
  summary: string;
  /** Fully localized and sanitized error detail text */
  detail: string;
}

/**
 * Formats an unknown error or ProblemDetails into a localized toast message.
 * Enforces code-first error resolution: known error codes are translated through catalog constants,
 * raw server details/sentinels are never leaked when an error code is present,
 * unmapped/form-level validation errors are comprehensively formatted and translated,
 * and RFC 9457 traceId suffix is appended exactly once.
 *
 * @param {unknown} err - The error object to inspect.
 * @param {TranslateService} translate - ngx-translate service instance for localized lookups.
 * @param {string} [defaultSummaryKey='Validation Error'] - Translation key for toast summary.
 * @returns {FormattedToastError | null} Object containing localized summary and detail, or null if error is cancelled or discarded.
 */
export function formatOrchardToastError(
  err: unknown,
  translate: TranslateService,
  defaultSummaryKey = 'Validation Error',
): FormattedToastError | null {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return null;
  }
  const summary = translate.instant(defaultSummaryKey) || defaultSummaryKey;

  let detail: string;

  // 1. If valid error code is present, resolve code-first translation.
  // Raw server details or sentinels are NEVER used when an error code is present.
  if (
    parsed.errorCode &&
    typeof parsed.errorCode === 'string' &&
    parsed.errorCode.trim().length > 0
  ) {
    const rawCode = parsed.errorCode.trim();
    const cleanCode = rawCode.startsWith('error.') ? rawCode.substring(6) : rawCode;

    if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, cleanCode)) {
      const key = ORCHARD_VALIDATION_ERROR_MESSAGES[cleanCode];
      detail = translate.instant(key) || key;
    } else if (cleanCode === 'Common.ValidationFailed' || cleanCode === 'Common.ValidationError') {
      if (parsed.unmappedErrors && parsed.unmappedErrors.length > 0) {
        const formattedList = parsed.unmappedErrors.map((item) => {
          const colonIdx = item.indexOf(': ');
          if (colonIdx > 0) {
            const field = item.substring(0, colonIdx);
            const msg = item.substring(colonIdx + 2);
            const translatedMsg = translate.instant(msg) || msg;
            return `${field}: ${translatedMsg}`;
          }
          return translate.instant(item) || item;
        });
        detail = formattedList.join(', ');
      } else {
        const fallback =
          getBackendErrorMessageKey('Common.ValidationFailed') ?? 'Submitted data is invalid.';
        detail = translate.instant(fallback) || fallback;
      }
    } else {
      const backendKey = getBackendErrorMessageKey(cleanCode);
      if (backendKey) {
        detail = translate.instant(backendKey) || backendKey;
      } else if (parsed.unmappedErrors && parsed.unmappedErrors.length > 0) {
        const formattedList = parsed.unmappedErrors.map((item) => {
          const colonIdx = item.indexOf(': ');
          if (colonIdx > 0) {
            const field = item.substring(0, colonIdx);
            const msg = item.substring(colonIdx + 2);
            const translatedMsg = translate.instant(msg) || msg;
            return `${field}: ${translatedMsg}`;
          }
          return translate.instant(item) || item;
        });
        detail = formattedList.join(', ');
      } else {
        const fallback =
          getBackendErrorMessageKey('Common.ValidationFailed') ?? 'Submitted data is invalid.';
        detail = translate.instant(fallback) || fallback;
      }
    }
  } else if (parsed.unmappedErrors && parsed.unmappedErrors.length > 0) {
    // 2. No specific errorCode, but unmapped form-level errors exist
    const formattedList = parsed.unmappedErrors.map((item) => {
      const colonIdx = item.indexOf(': ');
      if (colonIdx > 0) {
        const field = item.substring(0, colonIdx);
        const msg = item.substring(colonIdx + 2);
        const translatedMsg = translate.instant(msg) || msg;
        return `${field}: ${translatedMsg}`;
      }
      return translate.instant(item) || item;
    });
    detail = formattedList.join(', ');
  } else if (
    parsed.detail &&
    typeof parsed.detail === 'string' &&
    parsed.detail.trim().length > 0
  ) {
    // 3. Fallback to server detail only when no error code is present
    detail = translate.instant(parsed.detail) || parsed.detail;
  } else {
    // 4. Default generic fallback
    const genericKey = 'Submitted data is invalid.';
    detail = translate.instant(genericKey) || genericKey;
  }

  // Exactly one trace ID suffix
  if (parsed.traceId && !detail.includes(parsed.traceId)) {
    const traceSuffix =
      translate.instant(TRACE_ID_SUFFIX_TEMPLATE, { traceId: parsed.traceId }) ||
      ` (Trace ID: ${parsed.traceId})`;
    detail = `${detail}${traceSuffix}`;
  }

  return { summary, detail };
}

/**
 * Resolves a stored coordinator/service `saveError` value (raw backend errorCode or already-normalized translation key)
 * to a human-readable i18n translation key without leaking raw wire error codes.
 *
 * @param {string | null | undefined} raw - Raw saveError signal value from service/coordinator.
 * @returns {string | null} Resolved English translation key, or null when absent.
 */
export function resolveOrchardSaveErrorKey(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const backendKey = getBackendErrorMessageKey(trimmed);
  if (backendKey) {
    return backendKey;
  }
  if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, trimmed)) {
    return ORCHARD_VALIDATION_ERROR_MESSAGES[trimmed];
  }
  return trimmed;
}
