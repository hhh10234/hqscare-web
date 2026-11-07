import { HttpErrorResponse } from '@angular/common/http';
import {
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

    it('should resolve PlantingRow.RowCode.Required and underscore variant', () => {
      expect(resolveValidationErrorText({ code: 'PlantingRow.RowCode.Required' })).toBe(
        'Row code is required.',
      );
      expect(resolveValidationErrorText({ code: 'PlantingRow_RowCode_Required' })).toBe(
        'Row code is required.',
      );
    });

    it('should resolve PlantingRow.RowCodeAlreadyExists', () => {
      const res = resolveValidationErrorText({ code: 'PlantingRow.RowCodeAlreadyExists' });
      expect(res).toBe('This row code already exists in the zone. Please choose a different code.');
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
  });

  describe('normalizeValidationErrors', () => {
    it('should map field errors to camelCase control names and strip $. prefix', () => {
      const errors = [
        { field: '$.rowCode', code: 'PlantingRow.RowCode.Required' },
        { field: 'rowName', code: 'PlantingRow.RowName.TooLong' },
      ];
      const normalized = normalizeValidationErrors(errors);
      expect(normalized.fieldErrors['rowCode']).toContain('Row code is required.');
      expect(normalized.fieldErrors['rowName']).toContain(
        'Row name must not exceed 100 characters.',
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
          validationErrors: [{ field: 'rowCode', code: 'PlantingRow.RowCodeAlreadyExists' }],
        },
      });

      const parsed = parseOrchardError(httpError);
      expect(parsed.status).toBe(400);
      expect(parsed.errorCode).toBe('Common.ValidationFailed');
      expect(parsed.traceId).toBe('trace-12345');
      expect(parsed.fieldErrors?.['rowCode']).toContain(
        'This row code already exists in the zone. Please choose a different code.',
      );
    });
  });
});
