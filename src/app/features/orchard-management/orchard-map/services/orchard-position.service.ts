import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, map } from 'rxjs';
import { Api } from '@api/api';
import { plantPositionsClearRowPositions } from '@api/fn/plant-positions/plant-positions-clear-row-positions';
import { plantPositionsConfigurePositions } from '@api/fn/plant-positions/plant-positions-configure-positions';
import { plantPositionsCorrectPositionCoordinates } from '@api/fn/plant-positions/plant-positions-correct-position-coordinates';
import { plantPositionsDeletePosition } from '@api/fn/plant-positions/plant-positions-delete-position';
import { plantPositionsGetPositions } from '@api/fn/plant-positions/plant-positions-get-positions';
import { plantPositionsPreviewPositions } from '@api/fn/plant-positions/plant-positions-preview-positions';
import { ClearRowPositionsResponse as ClearRowPositionsResponseDto } from '@api/models/clear-row-positions-response';
import { ConfigurePlantPositionsRequest } from '@api/models/configure-plant-positions-request';
import { ConfigurePlantPositionsResponse } from '@api/models/configure-plant-positions-response';
import { CorrectPlantPositionCoordinatesRequest } from '@api/models/correct-plant-position-coordinates-request';
import { DeletePlantPositionResponse as DeletePlantPositionResponseDto } from '@api/models/delete-plant-position-response';
import { PlantPositionListResponse } from '@api/models/plant-position-list-response';
import { PlantPositionPreviewResponse } from '@api/models/plant-position-preview-response';
import { PlantPositionResponse } from '@api/models/plant-position-response';
import { PreviewPlantPositionsRequest } from '@api/models/preview-plant-positions-request';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveValidationErrorText,
} from '@core/orchard-context/utils/orchard-error.util';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

/**
 * Categorized failure outcome returned by `OrchardPositionService`.
 */
export type OrchardPositionFailureKind =
  | 'discarded'
  | 'forbidden'
  | 'notFound'
  | 'orchardInactive'
  | 'orchardNotFound'
  | 'zoneNotFound'
  | 'rowNotFound'
  | 'layoutStale'
  | 'conflict'
  | 'businessConflict'
  | 'validation'
  | 'error';

/**
 * Structured RFC 9457 failure details returned by `OrchardPositionService`.
 */
export interface OrchardPositionFailure {
  readonly kind: OrchardPositionFailureKind;
  readonly messageKey: string;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly unmappedErrors: readonly string[];
  readonly uncertain: boolean;
}

/**
 * Discriminated result wrapper returned by `OrchardPositionService` operations.
 */
export type OrchardPositionResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: OrchardPositionFailure; readonly globallyHandled?: true };

const POSITION_BUSINESS_CONFLICT_CODES = new Set<string>([
  API_ERROR_CODES.PlantPosition_AppendRequiresExistingPositions,
  API_ERROR_CODES.PlantPosition_Mode_AppendRequiresExistingPositions,
  API_ERROR_CODES.PlantPosition_CannotRegenerateWithPlants,
  API_ERROR_CODES.PlantPosition_CannotDeleteWithActivePlant,
  API_ERROR_CODES.PlantPosition_CannotClearRowWithActivePlants,
  API_ERROR_CODES.PlantPosition_ReductionNotSupported,
  API_ERROR_CODES.PlantPosition_RowLengthExhausted,
  API_ERROR_CODES.PlantPosition_ResourceBudgetExceeded,
  API_ERROR_CODES.PlantPosition_NotWithinZonePolygon,
]);

/**
 * Normalizes a raw validation error field path for position configuration or coordinate forms.
 *
 * @param {string | undefined} rawField - Raw field string emitted by ProblemDetails validation errors.
 * @returns {string} Canonical form control key or empty string for root errors.
 */
function normalizePositionFieldKey(rawField: string | undefined): string {
  let clean = rawField?.trim() ?? '';
  if (clean.startsWith('$.')) {
    clean = clean.substring(2);
  }
  if (clean.startsWith('/')) {
    clean = clean.substring(1);
  }
  if (!clean || clean === '$') {
    return '';
  }

  const lower = clean.toLowerCase();
  if (lower === 'coordinates.longitude' || lower === 'longitude') {
    return 'longitude';
  }
  if (lower === 'coordinates.latitude' || lower === 'latitude') {
    return 'latitude';
  }
  if (lower === 'coordinates' || lower.startsWith('coordinates[')) {
    return 'coordinates';
  }
  if (lower === 'count') {
    return 'count';
  }
  if (lower === 'mode') {
    return 'mode';
  }
  if (lower === 'layoutsnapshottoken') {
    return 'layoutSnapshotToken';
  }
  if (lower === 'rowversion') {
    return 'rowVersion';
  }
  return clean.charAt(0).toLowerCase() + clean.slice(1);
}

/**
 * Resolves a safe English translation key for a plant-position backend error code or HTTP status.
 *
 * @param {string | undefined} errorCode - Optional backend wire error code.
 * @param {number} status - HTTP status code.
 * @returns {string} Safe English translation key.
 */
function resolvePositionSafeMessage(errorCode: string | undefined, status: number): string {
  if (errorCode && errorCode.trim().length > 0) {
    const trimmed = errorCode.trim();
    const cleanCode = trimmed.startsWith('error.') ? trimmed.substring(6) : trimmed;
    if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, cleanCode)) {
      return ORCHARD_VALIDATION_ERROR_MESSAGES[cleanCode];
    }
    const coreKey = getBackendErrorMessageKey(cleanCode);
    if (coreKey) {
      return coreKey;
    }
  }
  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  return getHttpStatusMessageKey(status) ?? UNKNOWN_ERROR_MESSAGE;
}

/**
 * Builds a discarded-session failure descriptor when session epoch, orchard context, or
 * caller ownership becomes stale mid-request.
 *
 * @returns {OrchardPositionFailure} Discarded failure payload.
 */
function buildDiscardedFailure(): OrchardPositionFailure {
  return {
    kind: 'discarded',
    messageKey: 'Session discarded',
    errorCode: 'Auth.SessionDiscarded',
    fieldErrors: {},
    unmappedErrors: [],
    uncertain: false,
  };
}

/**
 * Parses an HTTP/ProblemDetails error thrown by PlantPositions endpoints into a structured
 * `OrchardPositionFailure` preserving `errorCode`, `traceId`, and normalized field errors.
 *
 * @param {unknown} err - Unknown error instance caught from Angular `HttpClient`.
 * @returns {OrchardPositionFailure} Normalized failure descriptor.
 */
export function parsePositionError(err: unknown): OrchardPositionFailure {
  const parsed = parseOrchardError(err);
  if (parsed.isSessionDiscarded) {
    return buildDiscardedFailure();
  }

  const rawCode = parsed.errorCode?.trim();
  const errorCode =
    rawCode && rawCode.startsWith('error.') ? rawCode.substring(6) : rawCode || undefined;
  const traceId = parsed.traceId;
  const fieldErrors: Record<string, string> = {};
  const unmappedErrors: string[] = [];

  for (const item of parsed.validationErrors ?? []) {
    const resolvedKey = resolveValidationErrorText(item);
    const fieldKey = normalizePositionFieldKey(item.field);
    if (!fieldKey) {
      if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }
    if (
      fieldKey === 'count' ||
      fieldKey === 'mode' ||
      fieldKey === 'longitude' ||
      fieldKey === 'latitude'
    ) {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, fieldKey)) {
        fieldErrors[fieldKey] = resolvedKey;
      }
      continue;
    }
    if (fieldKey === 'coordinates') {
      if (!Object.prototype.hasOwnProperty.call(fieldErrors, 'coordinates')) {
        fieldErrors['coordinates'] = resolvedKey;
      }
      if (!unmappedErrors.includes(resolvedKey)) {
        unmappedErrors.push(resolvedKey);
      }
      continue;
    }
    if (!unmappedErrors.includes(resolvedKey)) {
      unmappedErrors.push(resolvedKey);
    }
  }

  if (parsed.status === 403 || errorCode === API_ERROR_CODES.Auth_Forbidden) {
    return {
      kind: 'forbidden',
      messageKey: resolvePositionSafeMessage(errorCode, 403),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.MemberOrchard_OrchardInactive) {
    return {
      kind: 'orchardInactive',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.MemberOrchard_NotFound ||
    errorCode === API_ERROR_CODES.MemberOrchard_NotFoundForOwner
  ) {
    return {
      kind: 'orchardNotFound',
      messageKey: 'The orchard does not exist or you do not manage it.',
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.Zone_NotFound) {
    return {
      kind: 'zoneNotFound',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.PlantingRow_NotFound) {
    return {
      kind: 'rowNotFound',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 404 || errorCode === API_ERROR_CODES.PlantPosition_NotFound) {
    return {
      kind: 'notFound',
      messageKey: resolvePositionSafeMessage(
        errorCode ?? API_ERROR_CODES.PlantPosition_NotFound,
        404,
      ),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode === API_ERROR_CODES.PlantPosition_LayoutStale) {
    return {
      kind: 'layoutStale',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode &&
    (errorCode === API_ERROR_CODES.PlantPosition_ConcurrencyConflict ||
      errorCode === API_ERROR_CODES.Common_ConcurrencyConflict)
  ) {
    return {
      kind: 'conflict',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (errorCode && POSITION_BUSINESS_CONFLICT_CODES.has(errorCode)) {
    return {
      kind: 'businessConflict',
      messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (parsed.status === 409) {
    return {
      kind: 'conflict',
      messageKey: resolvePositionSafeMessage(errorCode, 409),
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  if (
    errorCode === API_ERROR_CODES.PlantPosition_Coordinates_LongitudeOutOfRange &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'longitude')
  ) {
    fieldErrors['longitude'] = resolvePositionSafeMessage(errorCode, parsed.status);
  } else if (
    errorCode === API_ERROR_CODES.PlantPosition_Coordinates_LatitudeOutOfRange &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'latitude')
  ) {
    fieldErrors['latitude'] = resolvePositionSafeMessage(errorCode, parsed.status);
  } else if (
    (errorCode === API_ERROR_CODES.PlantPosition_Count_OutOfRange ||
      errorCode === API_ERROR_CODES.PlantPosition_Count_PositiveRequired) &&
    !Object.prototype.hasOwnProperty.call(fieldErrors, 'count')
  ) {
    fieldErrors['count'] = resolvePositionSafeMessage(errorCode, parsed.status);
  }

  const isValidation =
    parsed.status === 400 ||
    parsed.status === 422 ||
    Object.keys(fieldErrors).length > 0 ||
    unmappedErrors.length > 0;

  if (isValidation) {
    const messageKey =
      errorCode &&
      errorCode !== API_ERROR_CODES.Common_ValidationFailed &&
      errorCode !== 'Common.ValidationError'
        ? resolvePositionSafeMessage(errorCode, parsed.status)
        : (unmappedErrors[0] ?? 'Submitted data is invalid. Review the highlighted fields.');

    return {
      kind: 'validation',
      messageKey,
      errorCode,
      traceId,
      fieldErrors,
      unmappedErrors,
      uncertain: false,
    };
  }

  return {
    kind: 'error',
    messageKey: resolvePositionSafeMessage(errorCode, parsed.status),
    errorCode,
    traceId,
    fieldErrors,
    unmappedErrors,
    uncertain: parsed.status === 0 || parsed.status >= 500,
  };
}

/**
 * Service wrapping generated `PlantPositions` endpoints (`UC-036`) with RFC 9457 error parsing,
 * `FEATURE_FORM_ERRORS`, `FEATURE_REQUEST_OWNERSHIP`, and session/orchard race protection.
 */
@Injectable({ providedIn: 'root' })
export class OrchardPositionService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);

  /**
   * Loads all physical plant positions currently configured on a planting row.
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<PlantPositionListResponse>>} Positions list result or failure.
   */
  public async getPositions(
    orchardId: string,
    zoneId: string,
    rowId: string,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<PlantPositionListResponse>> {
    return this.execute(orchardId, owns, () =>
      firstValueFrom(
        plantPositionsGetPositions(
          this.http,
          this.api.rootUrl,
          { orchardId, zoneId, rowId },
          this.buildOwnershipContext(owns),
        ).pipe(map((response) => response.body)),
      ),
    );
  }

  /**
   * Previews generating or appending plant positions along a planting row (`UC-036`).
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {PreviewPlantPositionsRequest} request - Configuration mode (`Generate` | `Append`) and count.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<PlantPositionPreviewResponse>>} Preview payload and snapshot token or failure.
   */
  public async previewPositions(
    orchardId: string,
    zoneId: string,
    rowId: string,
    request: PreviewPlantPositionsRequest,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<PlantPositionPreviewResponse>> {
    return this.execute(orchardId, owns, () =>
      firstValueFrom(
        plantPositionsPreviewPositions(
          this.http,
          this.api.rootUrl,
          { orchardId, zoneId, rowId, body: request },
          this.buildOwnershipContext(owns),
        ).pipe(map((response) => response.body)),
      ),
    );
  }

  /**
   * Commits generated or appended plant positions using the server-issued `layoutSnapshotToken` (`UC-036`).
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {ConfigurePlantPositionsRequest} request - Mode, count, and preview `layoutSnapshotToken`.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<ConfigurePlantPositionsResponse>>} Configured positions result or failure.
   */
  public async configurePositions(
    orchardId: string,
    zoneId: string,
    rowId: string,
    request: ConfigurePlantPositionsRequest,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<ConfigurePlantPositionsResponse>> {
    return this.execute(
      orchardId,
      owns,
      () =>
        firstValueFrom(
          plantPositionsConfigurePositions(
            this.http,
            this.api.rootUrl,
            { orchardId, zoneId, rowId, body: request },
            this.buildOwnershipContext(owns),
          ).pipe(map((response) => response.body)),
        ),
      true,
    );
  }

  /**
   * Corrects the WGS84 longitude/latitude coordinates of a single plant position (`UC-036`).
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {string} positionId - Plant position identifier to relocate.
   * @param {CorrectPlantPositionCoordinatesRequest} request - New coordinates and optimistic `rowVersion`.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<PlantPositionResponse>>} Updated plant position or failure.
   */
  public async correctCoordinates(
    orchardId: string,
    zoneId: string,
    rowId: string,
    positionId: string,
    request: CorrectPlantPositionCoordinatesRequest,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<PlantPositionResponse>> {
    return this.execute(
      orchardId,
      owns,
      () =>
        firstValueFrom(
          plantPositionsCorrectPositionCoordinates(
            this.http,
            this.api.rootUrl,
            { orchardId, zoneId, rowId, positionId, body: request },
            this.buildOwnershipContext(owns),
          ).pipe(map((response) => response.body)),
        ),
      true,
    );
  }

  /**
   * Deletes an individual plant position using hybrid deletion rules:
   * hard-deletes positions with no plant history and soft-deletes positions with ended history,
   * while rejecting deletion when an Active plant currently occupies the position.
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {string} positionId - Plant position identifier to delete.
   * @param {string} rowVersion - Optimistic concurrency token of the plant position.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<DeletePlantPositionResponseDto>>} Deletion summary or failure.
   */
  public async deletePosition(
    orchardId: string,
    zoneId: string,
    rowId: string,
    positionId: string,
    rowVersion: string,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<DeletePlantPositionResponseDto>> {
    return this.execute(
      orchardId,
      owns,
      () =>
        firstValueFrom(
          plantPositionsDeletePosition(
            this.http,
            this.api.rootUrl,
            { orchardId, zoneId, rowId, positionId, rowVersion },
            this.buildOwnershipContext(owns),
          ).pipe(map((response) => response.body)),
        ),
      true,
    );
  }

  /**
   * Clears all plant positions configured on a planting row when no active plants occupy it.
   *
   * @param {string} orchardId - Active member orchard identifier.
   * @param {string} zoneId - Parent orchard zone identifier.
   * @param {string} rowId - Target planting row identifier.
   * @param {string} rowVersion - Optimistic concurrency token of the planting row.
   * @param {() => boolean} [owns] - Optional caller ownership predicate checked after completion.
   * @returns {Promise<OrchardPositionResult<ClearRowPositionsResponseDto>>} Clear operation summary or failure.
   */
  public async clearRowPositions(
    orchardId: string,
    zoneId: string,
    rowId: string,
    rowVersion: string,
    owns: () => boolean = () => true,
  ): Promise<OrchardPositionResult<ClearRowPositionsResponseDto>> {
    return this.execute(
      orchardId,
      owns,
      () =>
        firstValueFrom(
          plantPositionsClearRowPositions(
            this.http,
            this.api.rootUrl,
            { orchardId, zoneId, rowId, rowVersion },
            this.buildOwnershipContext(owns),
          ).pipe(map((response) => response.body)),
        ),
      true,
    );
  }

  /**
   * Creates an `HttpContext` tagged with feature form-error and request-ownership flags.
   *
   * @param {() => boolean} owns - Caller ownership predicate verified before deferred error side effects.
   * @returns {HttpContext} Configured Angular HTTP request context.
   */
  private buildOwnershipContext(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  /**
   * Executes an HTTP operation guarded by `sessionEpoch`, active orchard context, and caller ownership.
   *
   * @param {string} orchardId - Expected orchard identifier for the call.
   * @param {() => boolean} owns - Caller ownership predicate.
   * @param {() => Promise<T>} operation - Asynchronous HTTP promise factory.
   * @param mutation - Whether the result carries mutation presentation ownership.
   * @returns {Promise<OrchardPositionResult<T>>} Result wrapper with discarded/parsed error safety.
   */
  private async execute<T>(
    orchardId: string,
    owns: () => boolean,
    operation: () => Promise<T>,
    mutation = false,
  ): Promise<OrchardPositionResult<T>> {
    const startEpoch = this.authService.sessionEpoch();
    const startContextOrchardId = this.orchardContext.orchardId();

    if (!owns() || (startContextOrchardId !== null && startContextOrchardId !== orchardId)) {
      return { ok: false, error: buildDiscardedFailure() };
    }

    try {
      const value = await operation();
      if (
        !owns() ||
        this.authService.sessionEpoch() !== startEpoch ||
        this.orchardContext.orchardId() !== startContextOrchardId
      ) {
        return { ok: false, error: buildDiscardedFailure() };
      }
      return { ok: true, value };
    } catch (err) {
      if (
        !owns() ||
        this.authService.sessionEpoch() !== startEpoch ||
        this.orchardContext.orchardId() !== startContextOrchardId
      ) {
        return { ok: false, error: buildDiscardedFailure() };
      }
      const error = parsePositionError(err);
      return mutation && err instanceof HandledHttpError
        ? { ok: false, error, globallyHandled: true }
        : { ok: false, error };
    }
  }
}
