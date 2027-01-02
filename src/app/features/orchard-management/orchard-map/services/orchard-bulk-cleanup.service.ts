import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '@api/api';
import { orchardsDeleteZone } from '@api/fn/orchards/orchards-delete-zone';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { orchardsGetZone } from '@api/fn/orchards/orchards-get-zone';
import { plantPositionsClearRowPositions } from '@api/fn/plant-positions/plant-positions-clear-row-positions';
import { plantingRowsDeleteRow } from '@api/fn/planting-rows/planting-rows-delete-row';
import { plantingRowsGetRow } from '@api/fn/planting-rows/planting-rows-get-row';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { PlantingRowResponse as PlantingRowDto } from '@api/models/planting-row-response';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import {
  getBackendErrorMessageKey,
  getHttpStatusMessageKey,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '@core/http/constants/http-error.constants';
import {
  ORCHARD_VALIDATION_ERROR_MESSAGES,
  parseOrchardError,
  resolveOrchardSaveErrorKey,
} from '@core/orchard-context/utils/orchard-error.util';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

const ROW_PAGE_SIZE = 100;

/**
 * Outcome returned by cascading bulk cleanup mutations (`clearAllPositionsInRow`,
 * `deleteAllRowsInZone`, `deleteAllZonesInOrchard`).
 */
export type BulkCleanupResult =
  | { readonly ok: true; readonly deletedCount: number }
  | {
      readonly ok: false;
      readonly discarded: boolean;
      readonly messageKey: string;
      readonly partialDeleted: boolean;
      readonly globallyHandled?: true;
      readonly toastKey?: string;
      readonly traceId?: string;
    };

/**
 * Coordinates safe, session-guarded cascading deletions across orchard spatial layers
 * (`PlantPositions` -> `PlantingRows` -> `Zones`) using generated API clients.
 */
@Injectable({ providedIn: 'root' })
export class OrchardBulkCleanupService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(OrchardContextService);

  /**
   * Clears all empty or historical plant positions on a single planting row.
   *
   * @param {string} orchardId - Active member orchard UUID.
   * @param {string} zoneId - Parent zone UUID.
   * @param {string} rowId - Target planting row UUID.
   * @param {string | null} knownRowVersion - Known row concurrency token, or `null` to fetch fresh.
   * @param {() => boolean} [owns] - Optional caller ownership predicate.
   * @returns {Promise<BulkCleanupResult>} Operation outcome with deleted position count or error key.
   */
  public async clearAllPositionsInRow(
    orchardId: string,
    zoneId: string,
    rowId: string,
    knownRowVersion: string | null,
    owns: () => boolean = () => true,
  ): Promise<BulkCleanupResult> {
    const startEpoch = this.authService.sessionEpoch();
    const startContextOrchardId = this.orchardContext.orchardId();
    if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
      return this.buildDiscarded(false);
    }

    const ctx = this.buildHttpContext(owns);
    try {
      let rowVersion = knownRowVersion ?? '';
      if (!rowVersion) {
        const rowDetail = await this.api.invoke(
          plantingRowsGetRow,
          { orchardId, zoneId, rowId },
          ctx,
        );
        if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
          return this.buildDiscarded(false);
        }
        rowVersion = rowDetail.rowVersion ?? '';
      }

      const res = await this.api.invoke(
        plantPositionsClearRowPositions,
        { orchardId, zoneId, rowId, rowVersion: rowVersion || undefined },
        ctx,
      );
      if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
        return this.buildDiscarded(res.deletedCount > 0);
      }
      return { ok: true, deletedCount: res.deletedCount };
    } catch (err: unknown) {
      return this.buildFailure(err, orchardId, startEpoch, startContextOrchardId, owns, false);
    }
  }

  /**
   * Cascade-deletes all planting rows (and their empty/historical plant positions) inside a zone.
   *
   * @param {string} orchardId - Active member orchard UUID.
   * @param {string} zoneId - Target zone UUID.
   * @param {() => boolean} [owns] - Optional caller ownership predicate.
   * @returns {Promise<BulkCleanupResult>} Operation outcome with deleted row count or error key.
   */
  public async deleteAllRowsInZone(
    orchardId: string,
    zoneId: string,
    owns: () => boolean = () => true,
  ): Promise<BulkCleanupResult> {
    const startEpoch = this.authService.sessionEpoch();
    const startContextOrchardId = this.orchardContext.orchardId();
    if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
      return this.buildDiscarded(false);
    }

    const ctx = this.buildHttpContext(owns);
    let deletedRows = 0;

    try {
      const allRows = await this.fetchAllZoneRows(orchardId, zoneId, ctx);
      if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
        return this.buildDiscarded(false);
      }

      for (const row of allRows) {
        if (!row.id) {
          continue;
        }
        if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
          return this.buildDiscarded(deletedRows > 0);
        }

        let rowVersion = row.rowVersion ?? '';
        if (!rowVersion) {
          const freshRow = await this.api.invoke(
            plantingRowsGetRow,
            { orchardId, zoneId, rowId: row.id },
            ctx,
          );
          if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
            return this.buildDiscarded(deletedRows > 0);
          }
          rowVersion = freshRow.rowVersion ?? '';
        }

        const clearRes = await this.api.invoke(
          plantPositionsClearRowPositions,
          { orchardId, zoneId, rowId: row.id, rowVersion: rowVersion || undefined },
          ctx,
        );
        if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
          return this.buildDiscarded(deletedRows > 0 || clearRes.deletedCount > 0);
        }

        const nextRowVersion = clearRes.rowVersion || rowVersion;
        await this.api.invoke(
          plantingRowsDeleteRow,
          { orchardId, zoneId, rowId: row.id, rowVersion: nextRowVersion || undefined },
          ctx,
        );
        deletedRows++;
      }

      if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
        return this.buildDiscarded(deletedRows > 0);
      }
      return { ok: true, deletedCount: deletedRows };
    } catch (err: unknown) {
      return this.buildFailure(
        err,
        orchardId,
        startEpoch,
        startContextOrchardId,
        owns,
        deletedRows > 0,
      );
    }
  }

  /**
   * Cascade-deletes all zones in an orchard together with their planting rows and empty positions.
   *
   * @param {string} orchardId - Active member orchard UUID.
   * @param {() => boolean} [owns] - Optional caller ownership predicate.
   * @returns {Promise<BulkCleanupResult>} Operation outcome with deleted zone count or error key.
   */
  public async deleteAllZonesInOrchard(
    orchardId: string,
    owns: () => boolean = () => true,
  ): Promise<BulkCleanupResult> {
    const startEpoch = this.authService.sessionEpoch();
    const startContextOrchardId = this.orchardContext.orchardId();
    if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
      return this.buildDiscarded(false);
    }

    const ctx = this.buildHttpContext(owns);
    let deletedZones = 0;
    let anyChildDeleted = false;

    try {
      const zoneList = await this.api.invoke(orchardsGetAllZones, { orchardId }, ctx);
      if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
        return this.buildDiscarded(false);
      }

      for (const zone of zoneList.items) {
        if (!zone.id) {
          continue;
        }
        if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
          return this.buildDiscarded(deletedZones > 0 || anyChildDeleted);
        }

        const rowsRes = await this.deleteAllRowsInZone(orchardId, zone.id, owns);
        if (!rowsRes.ok) {
          return {
            ok: false,
            discarded: rowsRes.discarded,
            messageKey: rowsRes.messageKey,
            partialDeleted: deletedZones > 0 || anyChildDeleted || rowsRes.partialDeleted,
          };
        }
        if (rowsRes.deletedCount > 0) {
          anyChildDeleted = true;
        }

        const freshZone = await this.api.invoke(
          orchardsGetZone,
          { orchardId, zoneId: zone.id },
          ctx,
        );
        if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
          return this.buildDiscarded(deletedZones > 0 || anyChildDeleted);
        }

        await this.api.invoke(
          orchardsDeleteZone,
          {
            orchardId,
            zoneId: zone.id,
            rowVersion: freshZone.rowVersion ?? zone.rowVersion,
          },
          ctx,
        );
        deletedZones++;
      }

      if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
        return this.buildDiscarded(deletedZones > 0 || anyChildDeleted);
      }
      return { ok: true, deletedCount: deletedZones };
    } catch (err: unknown) {
      return this.buildFailure(
        err,
        orchardId,
        startEpoch,
        startContextOrchardId,
        owns,
        deletedZones > 0 || anyChildDeleted,
      );
    }
  }

  private async fetchAllZoneRows(
    orchardId: string,
    zoneId: string,
    ctx: HttpContext,
  ): Promise<PlantingRowDto[]> {
    const firstPage = await this.api.invoke(
      plantingRowsGetRows,
      { orchardId, zoneId, pageNumber: 1, pageSize: ROW_PAGE_SIZE },
      ctx,
    );
    const allRows: PlantingRowDto[] = [...firstPage.items];
    const totalPages = Math.max(1, firstPage.metadata?.totalPages ?? 1);
    for (let page = 2; page <= totalPages; page++) {
      const nextPage = await this.api.invoke(
        plantingRowsGetRows,
        { orchardId, zoneId, pageNumber: page, pageSize: ROW_PAGE_SIZE },
        ctx,
      );
      allRows.push(...nextPage.items);
    }
    return allRows;
  }

  private buildHttpContext(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  private isCurrent(
    orchardId: string,
    startEpoch: number,
    startContextOrchardId: string | null,
    owns: () => boolean,
  ): boolean {
    if (!owns() || this.authService.sessionEpoch() !== startEpoch) {
      return false;
    }
    if (startContextOrchardId !== null && startContextOrchardId !== orchardId) {
      return false;
    }
    return this.orchardContext.orchardId() === startContextOrchardId;
  }

  private buildDiscarded(partialDeleted: boolean): BulkCleanupResult {
    return {
      ok: false,
      discarded: true,
      messageKey: 'Session discarded',
      partialDeleted,
    };
  }

  private buildFailure(
    err: unknown,
    orchardId: string,
    startEpoch: number,
    startContextOrchardId: string | null,
    owns: () => boolean,
    partialDeleted: boolean,
  ): BulkCleanupResult {
    if (!this.isCurrent(orchardId, startEpoch, startContextOrchardId, owns)) {
      return this.buildDiscarded(partialDeleted);
    }
    const parsed = parseOrchardError(err);
    if (parsed.isSessionDiscarded) {
      return this.buildDiscarded(partialDeleted);
    }
    const rawCode = parsed.errorCode?.trim();
    const cleanCode = rawCode && rawCode.startsWith('error.') ? rawCode.substring(6) : rawCode;
    let messageKey: string | null = null;
    if (cleanCode) {
      if (Object.prototype.hasOwnProperty.call(ORCHARD_VALIDATION_ERROR_MESSAGES, cleanCode)) {
        messageKey = ORCHARD_VALIDATION_ERROR_MESSAGES[cleanCode];
      } else {
        messageKey = getBackendErrorMessageKey(cleanCode) ?? resolveOrchardSaveErrorKey(cleanCode);
      }
    }
    const toastKey =
      messageKey ??
      (parsed.status === 0
        ? NETWORK_ERROR_MESSAGE
        : (getHttpStatusMessageKey(parsed.status) ?? UNKNOWN_ERROR_MESSAGE));
    if (!messageKey && parsed.unmappedErrors && parsed.unmappedErrors.length > 0) {
      messageKey = parsed.unmappedErrors[0];
    }
    if (!messageKey) {
      messageKey =
        parsed.status === 0
          ? NETWORK_ERROR_MESSAGE
          : (getHttpStatusMessageKey(parsed.status) ?? UNKNOWN_ERROR_MESSAGE);
    }
    return {
      ok: false,
      discarded: false,
      messageKey,
      partialDeleted,
      ...(toastKey !== messageKey ? { toastKey } : {}),
      ...(parsed.traceId ? { traceId: parsed.traceId } : {}),
      ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
    };
  }
}
