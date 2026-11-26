import { HttpErrorResponse } from '@angular/common/http';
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
};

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

  // 4. Legacy message-only error (code is absent or empty): return message if present, else fallback
  if (item.message && typeof item.message === 'string' && item.message.trim().length > 0) {
    return item.message.trim();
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
    // 'zoneCode', 'zoneName', 'rowCode', 'rowName' have text inputs on the dialog/panel forms.
    // 'boundary', 'coordinates', 'zonePolygon', 'rowLineGeometry', 'orchardId', 'zoneId', 'rowVersion' do not have text input controls.
    // They must appear on the form banner.
    const controlsWithInputs = ['zoneCode', 'zoneName', 'rowCode', 'rowName'];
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
      detail: problem?.detail,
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
      detail: err.problem?.detail,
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
      detail: err.detail,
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
      detail: err.detail,
      validationErrors: vErrors,
      fieldErrors: normalized.fieldErrors,
      unmappedErrors: normalized.unmappedErrors,
    };
  }

  return {
    status: 0,
    detail: err instanceof Error ? err.message : String(err),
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
