import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import {
  formatOrchardToastError,
  normalizeValidationErrors,
  parseOrchardError,
  resolveValidationErrorText,
} from './orchard-error.util';

describe('OrchardErrorUtil', () => {
  describe('resolveValidationErrorText', () => {
    it('should resolve PlantingRow.InvalidGeometry code', () => {
      const res = resolveValidationErrorText({
        code: 'PlantingRow.InvalidGeometry',
        field: 'rowLineGeometry',
      });
      expect(res).toBe('Planting row geometry is invalid or empty.');
    });

    it('should resolve PlantingRow.NotWithinZonePolygon code', () => {
      const res = resolveValidationErrorText({
        code: 'PlantingRow.NotWithinZonePolygon',
        field: 'rowLineGeometry',
      });
      expect(res).toBe('Planting row line must be entirely within the zone polygon.');
    });

    it('should resolve PlantingRow.RowName.Required and underscore variant', () => {
      expect(resolveValidationErrorText({ code: 'PlantingRow.RowName.Required' })).toBe(
        'Row name is required.',
      );
      expect(resolveValidationErrorText({ code: 'PlantingRow_RowName_Required' })).toBe(
        'Row name is required.',
      );
    });

    it('should resolve Zone.NameAlreadyExists and PlantingRow.NameAlreadyExists', () => {
      expect(resolveValidationErrorText({ code: 'Zone.NameAlreadyExists' })).toBe(
        'This name is already in use.',
      );
      expect(resolveValidationErrorText({ code: 'Zone_NameAlreadyExists' })).toBe(
        'This name is already in use.',
      );
      expect(resolveValidationErrorText({ code: 'PlantingRow.NameAlreadyExists' })).toBe(
        'This name is already in use.',
      );
      expect(resolveValidationErrorText({ code: 'PlantingRow_NameAlreadyExists' })).toBe(
        'This name is already in use.',
      );
    });

    it('should resolve PlantingRow.CannotDeleteWithPositions and CannotDeleteWithHistory', () => {
      expect(resolveValidationErrorText({ code: 'PlantingRow.CannotDeleteWithPositions' })).toBe(
        'Cannot delete this planting row because it contains plant positions.',
      );
      expect(resolveValidationErrorText({ code: 'PlantingRow.CannotDeleteWithHistory' })).toBe(
        'Cannot delete planting row with historical data.',
      );
    });

    it('should resolve PlantingRow.DistanceCalculationFailed', () => {
      expect(resolveValidationErrorText({ code: 'PlantingRow.DistanceCalculationFailed' })).toBe(
        'Geodesic distance calculation failed on server.',
      );
    });

    it('should fallback to generic validation key for unmapped code', () => {
      const res = resolveValidationErrorText({ code: 'Unknown.PlantingRow.ErrorCode' });
      expect(res).toBe('Submitted data is invalid.');
    });

    it('should resolve VarietyLifecycle domain validation and conflict codes', () => {
      expect(
        resolveValidationErrorText({ code: 'VarietyLifecycle.ActiveLifecycleAlreadyExists' }),
      ).toBe('An active lifecycle template already exists for this variety in the orchard.');
      expect(
        resolveValidationErrorText({ code: 'VarietyLifecycle.CannotUpdateHistoricalVersion' }),
      ).toBe('Historical lifecycle versions are read-only and cannot be updated.');
      expect(
        resolveValidationErrorText({ code: 'VarietyLifecycle.EffectiveDatePrecedesCurrent' }),
      ).toBe('New version effective date must be on or after the current version effective date.');
      expect(resolveValidationErrorText({ code: 'VarietyLifecycle.OneTimeRule.Invalid' })).toBe(
        'One-time care actions require a milestone (up to 150 characters) and must not set a cycle interval.',
      );
      expect(resolveValidationErrorText({ code: 'VarietyLifecycle.RecurringRule.Invalid' })).toBe(
        'Recurring care actions require a positive cycle interval (days) and must not set a milestone.',
      );
      expect(
        resolveValidationErrorText({ code: 'VarietyLifecycle.DefaultQuantity.ScalePrecision' }),
      ).toBe('Default quantity must have at most 4 decimal places.');
      expect(resolveValidationErrorText({ code: 'VarietyLifecycle.StageOrder.Duplicate' })).toBe(
        'Growth stage order must be unique within the lifecycle.',
      );
      expect(
        resolveValidationErrorText({ code: 'VarietyLifecycle.SeasonalStageOrder.Duplicate' }),
      ).toBe('Seasonal stage order must be unique within the growth stage.');
    });

    it('should resolve CropSeason and SeasonProductionSummary domain codes', () => {
      expect(resolveValidationErrorText({ code: 'CropSeason.ActiveSeasonAlreadyExists' })).toBe(
        'An active crop season already exists for this zone and variety.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.InitialSeasonalStageMismatch' })).toBe(
        'Initial seasonal stage does not belong to the selected growth stage.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.CarePlanAlreadyApplied' })).toBe(
        'A seasonal care plan has already been applied to this crop season.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.OneTimeExpectedDateRequired' })).toBe(
        'Provide an expected date for every one-time care action in the initial seasonal stage.',
      );
      expect(resolveValidationErrorText({ code: 'SeasonProductionSummary.NotFound' })).toBe(
        'Production summary has not been published for this crop season yet.',
      );
      expect(resolveValidationErrorText({ code: 'SeasonProductionSummary.AlreadyPublished' })).toBe(
        'Production summary has already been published for this crop season.',
      );
      expect(resolveValidationErrorText({ code: 'SeasonProductionSummary.NoHarvestRecords' })).toBe(
        'No harvest records exist for this crop season yet.',
      );
    });

    it('should resolve CareTask domain validation, conflict, and transition codes', () => {
      expect(resolveValidationErrorText({ code: 'CareTask.TargetZoneId.Required' })).toBe(
        'Target zone is required.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.SpecificPlantIds.Required' })).toBe(
        'Select at least one active plant.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.SpecificPlantIds.DuplicateItem' })).toBe(
        'Specific plants cannot contain duplicate selections.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.PlannedResources.DuplicateItem' })).toBe(
        'Each planned inventory item can only be added once.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.PastExecutionDateNotAllowed' })).toBe(
        'Execution date cannot be earlier than today.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.DetailsLockedAfterStart' })).toBe(
        'This care task is no longer scheduled, so details and schedule changes are locked.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.InvalidStatusTransition' })).toBe(
        'This operation is not allowed in the current care task status.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.CancellationReason.Required' })).toBe(
        'Cancellation reason is required.',
      );
      expect(resolveValidationErrorText({ code: 'CareTask.FromDate.GreaterThanToDate' })).toBe(
        'The end date must be on or after the start date.',
      );
    });

    it('should resolve UC-049, UC-050, and UC-051 error catalog codes safely', () => {
      expect(resolveValidationErrorText({ code: 'CropSeason.CarePlanReadLimitExceeded' })).toBe(
        'This seasonal care plan exceeds the display read limit of 200 expected care items.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.NoCarePlan' })).toBe(
        'Seasonal care plan has not been applied to this crop season yet.',
      );
      expect(
        resolveValidationErrorText({ code: 'CropSeason.AdjustmentAlreadyExistsForDate' }),
      ).toBe('An adjustment already exists for this care action on the selected effective date.');
      expect(resolveValidationErrorText({ code: 'CropSeason.BackdatedAdjustmentConflict' })).toBe(
        'Effective date cannot be on or before an adjustment that has already been applied.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.ReviewReason.Required' })).toBe(
        'Reason is required when keeping the current stage.',
      );
      expect(resolveValidationErrorText({ code: 'CropSeason.UnfinishedTasksRemain' })).toBe(
        'All care tasks in the current stage must be verified or cancelled before transitioning stages.',
      );
      expect(resolveValidationErrorText({ code: 'CareSchedule.ConsistentReadUnavailable' })).toBe(
        'Care schedule snapshot read is temporarily unavailable. No data was changed; try again.',
      );
      expect(resolveValidationErrorText({ code: 'CareSchedule.Status.Invalid' })).toBe(
        'Select valid care schedule statuses.',
      );
    });

    it('should resolve Plant, PlantPosition, Variety.Inactive, and MemberOrchard.OrchardInactive codes', () => {
      expect(
        resolveValidationErrorText({ code: 'Plant.OccupiedPositionsConfirmationRequired' }),
      ).toBe(
        'Some selected positions are already occupied. Confirm skipping them to plant the remaining empty positions.',
      );
      expect(resolveValidationErrorText({ code: 'Plant.PositionRequiresReplacement' })).toBe(
        'One or more positions previously had plants and must be handled via the plant replacement workflow.',
      );
      expect(resolveValidationErrorText({ code: 'Plant.OpenTasksNotConfirmed' })).toBe(
        'This plant has open care or corrective tasks that must be confirmed before continuing.',
      );
      expect(resolveValidationErrorText({ code: 'Plant.NewStatus.InvalidValue' })).toBe(
        'New plant status must be Dead or Removed.',
      );
      expect(resolveValidationErrorText({ code: 'Plant.RowVersion.NotAllowed' })).toBe(
        'Plant version token must be omitted when replacing at a position without an active plant.',
      );
      expect(resolveValidationErrorText({ code: 'PlantPosition.NotFound' })).toBe(
        'Plant position was not found.',
      );
      expect(resolveValidationErrorText({ code: 'Variety.Inactive' })).toBe(
        'The selected variety is inactive. Choose an active variety.',
      );
      expect(resolveValidationErrorText({ code: 'MemberOrchard.OrchardInactive' })).toBe(
        'This orchard is inactive and cannot be modified.',
      );
      expect(
        resolveValidationErrorText({
          code: 'CareTask.PhotoAttachment.IdempotencyKeyPayloadMismatch',
        }),
      ).toBe(
        'Upload retry key did not match the previous file. Retry with a fresh upload attempt.',
      );
      expect(resolveValidationErrorText({ code: 'WorkerPortal.AdmissionSeatBusy' })).toBe(
        'The owner-reserved admission seat is currently occupied.',
      );
      expect(resolveValidationErrorText({ code: 'Storage.BlobUnavailable' })).toBe(
        'Photo storage service is temporarily unavailable. Try again.',
      );
    });
  });

  describe('normalizeValidationErrors', () => {
    it('should map field errors to camelCase control names and strip $. prefix', () => {
      const errors = [
        { field: '$.rowName', code: 'PlantingRow.RowName.Required' },
        { field: 'zoneName', code: 'Zone.ZoneName.TooLong' },
      ];
      const normalized = normalizeValidationErrors(errors);
      expect(normalized.fieldErrors['rowName']).toContain('Row name is required.');
      expect(normalized.fieldErrors['zoneName']).toContain(
        'Zone name must not exceed 100 characters.',
      );
    });

    it('should collect root and Common.* errors into unmappedErrors', () => {
      const errors = [
        { field: '', code: 'Common.ValidationFailed' },
        { field: '$', code: 'PlantingRow.InvalidGeometry' },
      ];
      const normalized = normalizeValidationErrors(errors);
      expect(normalized.unmappedErrors).toContain('Submitted data is invalid.');
      expect(normalized.unmappedErrors).toContain('Planting row geometry is invalid or empty.');
    });
  });

  describe('legacy geometry errors', () => {
    let translate: TranslateService;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      translate = TestBed.inject(TranslateService);
      translate.setTranslation('vi', {
        'Invalid geometry': 'Hình học chưa hợp lệ',
        'Boundary GeoJSON format is invalid.': 'Định dạng GeoJSON ranh giới không hợp lệ.',
        ' (Trace ID: {{traceId}})': ' (Mã truy vết: {{traceId}})',
        'Validation Error': 'Lỗi kiểm tra dữ liệu',
      });
      translate.use('vi');
    });

    it.each([
      'Invalid vertex at 106.123456, -10.654321',
      'Invalid vertex at 106, -10',
      'Invalid vertex [106, -10]',
      'Invalid vertex at -106, -10',
      'Invalid vertex (-106, 10)',
      'Invalid shape {"type":"Point","coordinates":[106,10]}',
      'Invalid shape POINT (106.123456 -10.654321)',
      'Invalid longitude 106.123456',
    ])('uses translated geometry feedback for coordinate-bearing problem detail: %s', (detail) => {
      const error = new HttpErrorResponse({
        status: 400,
        error: { status: 400, detail, traceId: 'trace-geo' },
      });

      expect(parseOrchardError(error).detail).toBe('Invalid geometry');
      expect(formatOrchardToastError(error, translate)).toEqual({
        summary: 'Lỗi kiểm tra dữ liệu',
        detail: 'Hình học chưa hợp lệ (Mã truy vết: trace-geo)',
      });
    });

    it('sanitizes a single geometry value in the legacy field map and toast', () => {
      const error = new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          traceId: 'trace-fields',
          errors: {
            '$.zonePolygon.coordinates[0][0]': ['Rejected value 106.123456'],
            ZoneName: ['Name must be at least 3 characters.'],
          },
        },
      });

      const parsed = parseOrchardError(error);
      expect(parsed.validationErrors?.[0].message).toBe('Invalid geometry');
      expect(parsed.fieldErrors).toEqual({
        zonePolygon: ['Invalid geometry'],
        zoneName: ['Name must be at least 3 characters.'],
      });
      expect(formatOrchardToastError(error, translate)?.detail).toBe(
        'zonePolygon.coordinates[0][0]: Hình học chưa hợp lệ (Mã truy vết: trace-fields)',
      );
    });

    it('preserves a recognized validation code and its translation despite coordinate-bearing text', () => {
      const error = new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          errorCode: 'Common.ValidationFailed',
          traceId: 'trace-code',
          validationErrors: [
            {
              field: 'boundary',
              code: 'MemberOrchard.Boundary.InvalidFormat',
              message: 'Invalid vertex at -106, -10',
            },
          ],
        },
      });

      const parsed = parseOrchardError(error);
      expect(parsed.errorCode).toBe('Common.ValidationFailed');
      expect(parsed.validationErrors?.[0].code).toBe('MemberOrchard.Boundary.InvalidFormat');
      expect(parsed.fieldErrors?.['boundary']).toEqual(['Boundary GeoJSON format is invalid.']);
      expect(formatOrchardToastError(error, translate)?.detail).toBe(
        'boundary: Định dạng GeoJSON ranh giới không hợp lệ. (Mã truy vết: trace-code)',
      );
    });

    it('sanitizes integer coordinates in legacy field errors and retains the indexed field path', () => {
      const error = new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          traceId: 'trace-vertex',
          errors: { '$.vertices[2]': ['Invalid vertex [-106, -10]'] },
        },
      });

      const parsed = parseOrchardError(error);
      expect(parsed.validationErrors?.[0].message).toBe('Invalid geometry');
      expect(parsed.unmappedErrors).toEqual(['vertices[2]: Invalid geometry']);
      expect(formatOrchardToastError(error, translate)?.detail).toBe(
        'vertices[2]: Hình học chưa hợp lệ (Mã truy vết: trace-vertex)',
      );
    });

    it.each([
      'The name must be unique.',
      'The quantity must be between 2 and 10.',
      'Allowed quantities are 2, 10; item index 3 is invalid.',
      'Item [106, -10] is invalid.',
      'Invalid vertex index 3.',
    ])('preserves unrelated legacy detail: %s', (detail) => {
      const error = new HttpErrorResponse({
        status: 400,
        error: { status: 400, detail },
      });

      expect(formatOrchardToastError(error, translate)?.detail).toBe(detail);
      expect(resolveValidationErrorText({ field: 'Vertices[2]', message: detail })).toBe(detail);
    });
  });

  describe('parseOrchardError', () => {
    it('should parse RFC 9457 ProblemDetails with validation errors and traceId', () => {
      const httpError = new HttpErrorResponse({
        status: 400,
        error: {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'One or more validation errors occurred.',
          status: 400,
          errorCode: 'Common.ValidationFailed',
          traceId: 'trace-12345',
          validationErrors: [{ field: 'rowName', code: 'PlantingRow.NameAlreadyExists' }],
        },
      });

      const parsed = parseOrchardError(httpError);
      expect(parsed.status).toBe(400);
      expect(parsed.errorCode).toBe('Common.ValidationFailed');
      expect(parsed.traceId).toBe('trace-12345');
      expect(parsed.fieldErrors?.['rowName']).toContain('This name is already in use.');
    });
  });
});
