import { describe, it, expect } from 'vitest';
import { ProblemDetails } from '@api/models/problem-details';
import {
  API_ERROR_CODES,
  ROOT_ERROR_CODES,
  VALIDATION_ERROR_CODES,
  ApiErrorCode,
  RootErrorCode,
  ValidationErrorCode,
} from './api-error-codes';

interface FsModule {
  existsSync: (path: string) => boolean;
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

interface ErrorCodeMetadata {
  code: string;
  defaultLocation: string;
  defaultHttpStatus?: number;
  description?: string;
  conditions?: string;
  distinctions?: string;
  layer?: string;
}

interface ErrorCatalog {
  version?: string;
  codes: Record<string, ErrorCodeMetadata>;
}

/**
 * Type guard verifying if an unknown value is a non-null object record.
 *
 * @param value - Unknown value to check.
 * @returns True if value is a non-null record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Loads and extracts the x-error-catalog metadata from openapi/openapi.json using Node filesystem APIs.
 *
 * @returns Parsed ErrorCatalog object.
 */
function loadCatalog(): ErrorCatalog {
  const schemaPath = path.resolve(process.cwd(), 'openapi/openapi.json');
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`OpenAPI schema file not found at: ${schemaPath}`);
  }
  const rawContent = fs.readFileSync(schemaPath, 'utf8');
  const parsed: unknown = JSON.parse(rawContent);

  if (!isRecord(parsed)) {
    throw new Error('OpenAPI specification must be a non-null object');
  }

  const rawCatalog = parsed['x-error-catalog'];
  if (!isRecord(rawCatalog)) {
    throw new Error('Missing x-error-catalog in openapi/openapi.json');
  }

  const rawCodes = rawCatalog['codes'];
  if (!isRecord(rawCodes)) {
    throw new Error('Missing codes in x-error-catalog');
  }

  const codes: Record<string, ErrorCodeMetadata> = {};
  for (const [key, rawEntry] of Object.entries(rawCodes)) {
    if (isRecord(rawEntry) && typeof rawEntry['code'] === 'string') {
      codes[key] = {
        code: rawEntry['code'],
        defaultLocation: String(rawEntry['defaultLocation']),
        defaultHttpStatus:
          typeof rawEntry['defaultHttpStatus'] === 'number'
            ? rawEntry['defaultHttpStatus']
            : undefined,
        description:
          typeof rawEntry['description'] === 'string' ? rawEntry['description'] : undefined,
        conditions: typeof rawEntry['conditions'] === 'string' ? rawEntry['conditions'] : undefined,
        distinctions:
          typeof rawEntry['distinctions'] === 'string' ? rawEntry['distinctions'] : undefined,
        layer: typeof rawEntry['layer'] === 'string' ? rawEntry['layer'] : undefined,
      };
    }
  }

  return {
    version: typeof rawCatalog['version'] === 'string' ? rawCatalog['version'] : undefined,
    codes,
  };
}

describe('api-error-codes contract and type parity', () => {
  const catalog = loadCatalog();
  const catalogEntries = Object.values(catalog.codes);

  it('should match all catalog error codes 1:1 in API_ERROR_CODES', () => {
    const apiCodesRecord: Record<string, string> = API_ERROR_CODES;
    const generatedKeys = Object.keys(API_ERROR_CODES);
    const expectedKeys = catalogEntries.map((e) => e.code.replace(/\./g, '_'));

    expect(generatedKeys.length).toBe(catalogEntries.length);
    expect(new Set(generatedKeys)).toEqual(new Set(expectedKeys));

    for (const entry of catalogEntries) {
      const expectedIdentifier = entry.code.replace(/\./g, '_');
      expect(apiCodesRecord[expectedIdentifier]).toBe(entry.code);
    }
  });

  it('should accurately categorize ROOT_ERROR_CODES based on defaultLocation hints', () => {
    const rootExpected = catalogEntries.filter(
      (e) => e.defaultLocation === 'errorCode' || e.defaultLocation === 'both',
    );
    expect(rootExpected.length).toBe(489);
    expect(Object.keys(ROOT_ERROR_CODES).length).toBe(489);
    const rootCodesRecord: Record<string, string> = ROOT_ERROR_CODES;
    const generatedRootKeys = Object.keys(ROOT_ERROR_CODES);
    const expectedRootKeys = rootExpected.map((e) => e.code.replace(/\./g, '_'));

    expect(generatedRootKeys.length).toBe(rootExpected.length);
    expect(new Set(generatedRootKeys)).toEqual(new Set(expectedRootKeys));

    for (const entry of rootExpected) {
      const expectedIdentifier = entry.code.replace(/\./g, '_');
      expect(rootCodesRecord[expectedIdentifier]).toBe(entry.code);
    }
  });

  it('should accurately categorize VALIDATION_ERROR_CODES based on defaultLocation hints', () => {
    const validationExpected = catalogEntries.filter(
      (e) => e.defaultLocation === 'validationErrorItem' || e.defaultLocation === 'both',
    );
    expect(validationExpected.length).toBe(713);
    expect(Object.keys(VALIDATION_ERROR_CODES).length).toBe(713);
    const validationCodesRecord: Record<string, string> = VALIDATION_ERROR_CODES;
    const generatedValidationKeys = Object.keys(VALIDATION_ERROR_CODES);
    const expectedValidationKeys = validationExpected.map((e) => e.code.replace(/\./g, '_'));

    expect(generatedValidationKeys.length).toBe(validationExpected.length);
    expect(new Set(generatedValidationKeys)).toEqual(new Set(expectedValidationKeys));

    for (const entry of validationExpected) {
      const expectedIdentifier = entry.code.replace(/\./g, '_');
      expect(validationCodesRecord[expectedIdentifier]).toBe(entry.code);
    }
  });

  it('should exhibit exact intersection and disjointness between root and validation groups', () => {
    const rootValues = new Set<string>(Object.values(ROOT_ERROR_CODES));
    const validationValues = new Set<string>(Object.values(VALIDATION_ERROR_CODES));

    const bothExpected = catalogEntries
      .filter((e) => e.defaultLocation === 'both')
      .map((e) => e.code)
      .sort();

    const intersection = [...rootValues].filter((code) => validationValues.has(code)).sort();
    expect(intersection).toEqual(bothExpected);
    expect(intersection).toEqual([
      'User.CannotDeactivateSelf',
      'User.CannotDeleteSelf',
      'User.InvalidAccessResetToken',
      'User.InvalidCurrentPassword',
      'User.InvalidEmailChangeCode',
      'User.InvalidEmailVerificationCode',
    ]);

    const errorCodeOnly = catalogEntries
      .filter((e) => e.defaultLocation === 'errorCode')
      .map((e) => e.code);
    expect(errorCodeOnly.length).toBe(
      catalogEntries.filter((e) => e.defaultLocation === 'errorCode').length,
    );
    for (const code of errorCodeOnly) {
      expect(rootValues.has(code)).toBe(true);
      expect(validationValues.has(code)).toBe(false);
    }

    const validationOnly = catalogEntries
      .filter((e) => e.defaultLocation === 'validationErrorItem')
      .map((e) => e.code);
    expect(validationOnly.length).toBe(
      catalogEntries.filter((e) => e.defaultLocation === 'validationErrorItem').length,
    );
    for (const code of validationOnly) {
      expect(validationValues.has(code)).toBe(true);
      expect(rootValues.has(code)).toBe(false);
    }
  });

  it('should preserve critical wire string literal values intact and anchor UC-033/034 codes', () => {
    expect(API_ERROR_CODES.Auth_InvalidRefreshToken).toBe('Auth.InvalidRefreshToken');
    expect(API_ERROR_CODES.Auth_Forbidden).toBe('Auth.Forbidden');
    expect(API_ERROR_CODES.Common_ConcurrencyConflict).toBe('Common.ConcurrencyConflict');
    expect(API_ERROR_CODES.Common_TooManyRequests).toBe('Common.TooManyRequests');
    expect(API_ERROR_CODES.User_Email_Required).toBe('User.Email.Required');
    expect(ROOT_ERROR_CODES.InputCampaign_RegistrationNotStarted).toBe(
      'InputCampaign.RegistrationNotStarted',
    );
    expect(ROOT_ERROR_CODES.InputCampaign_InvalidRegistrationPeriod).toBe(
      'InputCampaign.InvalidRegistrationPeriod',
    );
    expect(VALIDATION_ERROR_CODES.InputCampaign_RegistrationStartDate_Required).toBe(
      'InputCampaign.RegistrationStartDate.Required',
    );
    expect(VALIDATION_ERROR_CODES.InputCampaign_RegistrationStartDate_OutOfRange).toBe(
      'InputCampaign.RegistrationStartDate.OutOfRange',
    );
    expect(ROOT_ERROR_CODES.Auth_InvalidRefreshToken).toBe('Auth.InvalidRefreshToken');
    expect(VALIDATION_ERROR_CODES.Auth_RefreshToken_Required).toBe('Auth.RefreshToken.Required');

    // Owner-first registration contract anchors.
    expect(ROOT_ERROR_CODES.MemberOrchard_OwnerInactive).toBe('MemberOrchard.OwnerInactive');
    expect(ROOT_ERROR_CODES.MemberOrchard_OwnerAlreadyAssigned).toBe(
      'MemberOrchard.OwnerAlreadyAssigned',
    );
    expect(VALIDATION_ERROR_CODES.MemberOrchard_TargetOwnerId_Required).toBe(
      'MemberOrchard.TargetOwnerId.Required',
    );

    // UC-033/034 anchor codes
    expect(API_ERROR_CODES.Zone_ZoneCodeAlreadyExists).toBe('Zone.ZoneCodeAlreadyExists');
    expect(API_ERROR_CODES.Zone_OverlapsWithExistingZone).toBe('Zone.OverlapsWithExistingZone');
    expect(API_ERROR_CODES.Zone_OrchardBoundaryRequired).toBe('Zone.OrchardBoundaryRequired');
    expect(API_ERROR_CODES.Zone_CannotDeleteWithHistory).toBe('Zone.CannotDeleteWithHistory');
    expect(API_ERROR_CODES.Zone_CannotDeleteWithRows).toBe('Zone.CannotDeleteWithRows');
    expect(API_ERROR_CODES.MemberOrchard_BoundaryRequiresActiveOrchard).toBe(
      'MemberOrchard.BoundaryRequiresActiveOrchard',
    );
    expect(API_ERROR_CODES.MemberOrchard_ZonesOutsideCorrectedBoundary).toBe(
      'MemberOrchard.ZonesOutsideCorrectedBoundary',
    );
    expect(ROOT_ERROR_CODES.Zone_ZoneCodeAlreadyExists).toBe('Zone.ZoneCodeAlreadyExists');
    expect(ROOT_ERROR_CODES.MemberOrchard_BoundaryRequiresActiveOrchard).toBe(
      'MemberOrchard.BoundaryRequiresActiveOrchard',
    );
    expect(VALIDATION_ERROR_CODES.Zone_ZoneCode_Required).toBe('Zone.ZoneCode.Required');
    expect(VALIDATION_ERROR_CODES.Zone_ZonePolygon_InvalidFormat).toBe(
      'Zone.ZonePolygon.InvalidFormat',
    );
    expect(VALIDATION_ERROR_CODES.MemberOrchard_Boundary_InvalidFormat).toBe(
      'MemberOrchard.Boundary.InvalidFormat',
    );
    expect(VALIDATION_ERROR_CODES.MemberOrchard_RowVersion_Required).toBe(
      'MemberOrchard.RowVersion.Required',
    );

    // UC-049/UC-050/UC-051 anchor codes
    expect(ROOT_ERROR_CODES.CropSeason_NoCarePlan).toBe('CropSeason.NoCarePlan');
    expect(ROOT_ERROR_CODES.CropSeason_CarePlanReadLimitExceeded).toBe(
      'CropSeason.CarePlanReadLimitExceeded',
    );
    expect(ROOT_ERROR_CODES.CropSeason_AdjustmentAlreadyExistsForDate).toBe(
      'CropSeason.AdjustmentAlreadyExistsForDate',
    );
    expect(ROOT_ERROR_CODES.CropSeason_BackdatedAdjustmentConflict).toBe(
      'CropSeason.BackdatedAdjustmentConflict',
    );
    expect(ROOT_ERROR_CODES.CropSeason_AdjustmentChainBlocked).toBe(
      'CropSeason.AdjustmentChainBlocked',
    );
    expect(ROOT_ERROR_CODES.CropSeason_AdjustmentBacklogPending).toBe(
      'CropSeason.AdjustmentBacklogPending',
    );
    expect(ROOT_ERROR_CODES.CropSeason_UnfinishedTasksRemain).toBe(
      'CropSeason.UnfinishedTasksRemain',
    );
    expect(ROOT_ERROR_CODES.CareSchedule_ConsistentReadUnavailable).toBe(
      'CareSchedule.ConsistentReadUnavailable',
    );
    expect(VALIDATION_ERROR_CODES.CropSeason_ReviewReason_Required).toBe(
      'CropSeason.ReviewReason.Required',
    );
    expect(VALIDATION_ERROR_CODES.CropSeason_AdjustedRule_Required).toBe(
      'CropSeason.AdjustedRule.Required',
    );
    expect(VALIDATION_ERROR_CODES.CareSchedule_Status_Invalid).toBe('CareSchedule.Status.Invalid');
    expect(VALIDATION_ERROR_CODES.CareSchedule_OperationalState_Invalid).toBe(
      'CareSchedule.OperationalState.Invalid',
    );
  });

  it('should be seamlessly compatible with open string DTO properties on ProblemDetails', () => {
    // ProblemDetails.errorCode is open string | undefined
    const mockProblem: ProblemDetails = {
      status: 401,
      errorCode: 'Auth.InvalidRefreshToken',
      traceId: 'trace-123',
    };

    // Direct comparison with RootErrorCode compiles cleanly
    const isInvalidRefresh = mockProblem.errorCode === ROOT_ERROR_CODES.Auth_InvalidRefreshToken;
    expect(isInvalidRefresh).toBe(true);

    // Real ProblemDetails.validationErrors item where code is open string | undefined
    const validationProblem: ProblemDetails = {
      status: 400,
      validationErrors: [
        {
          field: 'refreshToken',
          code: 'Auth.RefreshToken.Required',
          message: 'Refresh token is required.',
        },
      ],
    };

    const firstValidationItem = validationProblem.validationErrors?.[0];
    const isMissingRefresh =
      firstValidationItem?.code === VALIDATION_ERROR_CODES.Auth_RefreshToken_Required;
    expect(isMissingRefresh).toBe(true);

    // Unknown error code directly on ProblemDetails: open string allows non-catalog codes without narrowing
    const unknownProblem: ProblemDetails = {
      status: 500,
      errorCode: 'Custom.UnknownCode',
    };
    const allKnownCodes: readonly string[] = Object.values(API_ERROR_CODES);
    const isKnown = allKnownCodes.includes(unknownProblem.errorCode ?? '');
    expect(isKnown).toBe(false);

    // Missing error code (undefined) on ProblemDetails
    const missingProblem: ProblemDetails = {
      status: 404,
    };
    expect(missingProblem.errorCode).toBeUndefined();
    const isMissingKnown = missingProblem.errorCode
      ? allKnownCodes.includes(missingProblem.errorCode)
      : false;
    expect(isMissingKnown).toBe(false);

    // Unknown code inside ProblemDetails.validationErrors item
    const unknownValidationProblem: ProblemDetails = {
      status: 400,
      validationErrors: [
        {
          field: 'customField',
          code: 'Custom.ValidationCode',
        },
      ],
    };
    const itemCode = unknownValidationProblem.validationErrors?.[0]?.code;
    const validationCodesList: readonly string[] = Object.values(VALIDATION_ERROR_CODES);
    const isValidationItemKnown = itemCode ? validationCodesList.includes(itemCode) : false;
    expect(isValidationItemKnown).toBe(false);

    // Type union assertions
    const sampleApiCode: ApiErrorCode = API_ERROR_CODES.Auth_Forbidden;
    const sampleRootCode: RootErrorCode = ROOT_ERROR_CODES.Auth_Forbidden;
    const sampleValCode: ValidationErrorCode = VALIDATION_ERROR_CODES.User_Email_Required;
    expect(sampleApiCode).toBe('Auth.Forbidden');
    expect(sampleRootCode).toBe('Auth.Forbidden');
    expect(sampleValCode).toBe('User.Email.Required');
  });
});
