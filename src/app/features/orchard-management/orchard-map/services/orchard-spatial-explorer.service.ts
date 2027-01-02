import { HttpContext } from '@angular/common/http';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { fruitTypesGetPaged } from '@api/fn/fruit-types/fruit-types-get-paged';
import { orchardMapSearch } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetSpatialSummary } from '@api/fn/orchards/orchards-get-spatial-summary';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { MapSearchResultResponse as MapSearchResultDto } from '@api/models/map-search-result-response';
import { OrchardSpatialSummaryResponse as OrchardSpatialSummaryDto } from '@api/models/orchard-spatial-summary-response';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { PLANT_LIMITS } from '@app/features/orchard-management/plants/constants/plant.constants';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import {
  OrchardMapObjectSearchFilter,
  SpatialExplorerResult,
  SpatialSummaryFilter,
} from '../models/orchard-spatial-explorer.model';
import {
  FruitTypeLookupOption,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { toPlantingRowLookupOptions } from '@core/care-tasks/utils/care-task.util';
import {
  buildOrchardMapObjectSearchParams,
  buildSpatialSummaryParams,
  parseSpatialExplorerError,
} from '../utils/orchard-spatial-explorer.util';
import {
  toFruitTypeLookupOptions,
  toVarietyLookupOptions,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

const EMPTY_FRUIT_TYPE_LOOKUP: LookupCollectionState<FruitTypeLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_VARIETY_LOOKUP: LookupCollectionState<VarietyLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_ROW_LOOKUP: LookupCollectionState<PlantingRowLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

/**
 * Builds an Angular `HttpContext` with `FEATURE_FORM_ERRORS` enabled and optional ownership predicate.
 *
 * @param owns - Optional component ownership predicate checked before deferred HTTP side effects.
 * @returns {HttpContext} Configured `HttpContext`.
 */
function buildFeatureHttpContext(owns?: () => boolean): HttpContext {
  const ctx = new HttpContext().set(FEATURE_FORM_ERRORS, true);
  if (owns) {
    ctx.set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
  return ctx;
}

/**
 * Returns a discarded-session failure when epoch, orchard context, or ownership changed in flight.
 *
 * @returns {SpatialExplorerResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): SpatialExplorerResult<never> {
  return {
    ok: false,
    error: parseSpatialExplorerError({ name: 'SessionDiscardedError' }),
  };
}

/**
 * Lazy-loaded data access service for Orchard Map Spatial Summary (`UC-044`), Object Search (`UC-042`),
 * and catalog/planting-row filter lookups. Performs zero HTTP requests on construction or cold map bootstrap.
 */
@Injectable({ providedIn: 'root' })
export class OrchardSpatialExplorerService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private fruitTypesToken = 0;
  private varietiesToken = 0;
  private rowsToken = 0;
  private summaryToken = 0;
  private searchToken = 0;

  private readonly _fruitTypes =
    signal<LookupCollectionState<FruitTypeLookupOption>>(EMPTY_FRUIT_TYPE_LOOKUP);
  private readonly _varieties =
    signal<LookupCollectionState<VarietyLookupOption>>(EMPTY_VARIETY_LOOKUP);
  private readonly _rows = signal<LookupCollectionState<PlantingRowLookupOption>>(EMPTY_ROW_LOOKUP);

  readonly fruitTypes = this._fruitTypes.asReadonly();
  readonly varieties = this._varieties.asReadonly();
  readonly rows = this._rows.asReadonly();

  constructor() {
    effect(() => {
      this.authService.sessionEpoch();
      this.context.orchardId();
      untracked(() => {
        this.synchronizeSession();
      });
    });
  }

  /**
   * Synchronizes request generation tokens and lookup state when `sessionEpoch` or `orchardId` changes.
   *
   * @returns {{ epoch: number; orchardId: string | null }} Current synchronized epoch and orchard ID.
   */
  private synchronizeSession(): { epoch: number; orchardId: string | null } {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.context.orchardId();

    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.activeOrchardId = orchardId;
      this.fruitTypesToken++;
      this.varietiesToken++;
      this.rowsToken++;
      this.summaryToken++;
      this.searchToken++;
      this._fruitTypes.set(EMPTY_FRUIT_TYPE_LOOKUP);
      this._varieties.set(EMPTY_VARIETY_LOOKUP);
      this._rows.set(EMPTY_ROW_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.rowsToken++;
      this.summaryToken++;
      this.searchToken++;
      this._rows.set(EMPTY_ROW_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Verifies that session epoch, active orchard ID, and optional ownership remain current.
   *
   * @param capturedEpoch - Session epoch captured prior to the request.
   * @param capturedOrchardId - Target orchard UUID captured prior to the request.
   * @param owns - Optional component ownership predicate.
   * @returns {boolean} True when response state can still be committed.
   */
  private isOperationCurrent(
    capturedEpoch: number,
    capturedOrchardId: string | null,
    owns?: () => boolean,
  ): boolean {
    if (
      capturedEpoch !== this.authService.sessionEpoch() ||
      capturedOrchardId !== this.context.orchardId()
    ) {
      return false;
    }
    return owns ? owns() : true;
  }

  /**
   * Ensures both fruit type and variety catalog lookups are loaded when the explorer opens.
   *
   * @returns {Promise<void>} Completes once both lookup attempts settle.
   */
  async ensureCatalogLookups(): Promise<void> {
    await Promise.all([this.ensureFruitTypes(), this.ensureVarieties()]);
  }

  /**
   * Ensures catalog fruit types are loaded (`fruitTypesGetPaged`).
   *
   * @returns {Promise<void>} Resolves once cached or freshly loaded.
   */
  ensureFruitTypes(): Promise<void> {
    this.synchronizeSession();
    if (this._fruitTypes().loaded || this._fruitTypes().loading) {
      return Promise.resolve();
    }
    return this.reloadFruitTypes();
  }

  /**
   * Forces reloading catalog fruit types (`fruitTypesGetPaged`).
   *
   * @returns {Promise<void>} Resolves once fruit type lookup state settles.
   */
  async reloadFruitTypes(): Promise<void> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.fruitTypesToken;
    this._fruitTypes.set({ ...EMPTY_FRUIT_TYPE_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        fruitTypesGetPaged,
        { PageNumber: 1, PageSize: PLANT_LIMITS.lookupPageSize },
        buildFeatureHttpContext(),
      );
      if (token !== this.fruitTypesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._fruitTypes.set({
        options: toFruitTypeLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.fruitTypesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._fruitTypes.set({ ...EMPTY_FRUIT_TYPE_LOOKUP, failed: true });
    }
  }

  /**
   * Ensures catalog varieties are loaded across statuses (`varietiesGetPaged`) for summary/search filters.
   *
   * @returns {Promise<void>} Resolves once cached or freshly loaded.
   */
  ensureVarieties(): Promise<void> {
    this.synchronizeSession();
    if (this._varieties().loaded || this._varieties().loading) {
      return Promise.resolve();
    }
    return this.reloadVarieties();
  }

  /**
   * Forces reloading catalog varieties (`varietiesGetPaged`).
   *
   * @returns {Promise<void>} Resolves once variety lookup state settles.
   */
  async reloadVarieties(): Promise<void> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.varietiesToken;
    this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        varietiesGetPaged,
        { PageNumber: 1, PageSize: PLANT_LIMITS.lookupPageSize },
        buildFeatureHttpContext(),
      );
      if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._varieties.set({
        options: toVarietyLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, failed: true });
    }
  }

  /**
   * Clears cached planting row options and invalidates pending row requests.
   */
  clearRows(): void {
    this.synchronizeSession();
    this.rowsToken++;
    this._rows.set(EMPTY_ROW_LOOKUP);
  }

  /**
   * Loads planting rows for a zone (`plantingRowsGetRows`) for the search filter dropdown.
   *
   * @param orchardId - Active orchard UUID.
   * @param zoneId - Selected orchard zone UUID.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<SpatialExplorerResult<readonly PlantingRowLookupOption[]>>} Sorted row options or error.
   */
  async loadRowsForZone(
    orchardId: string,
    zoneId: string,
    owns?: () => boolean,
  ): Promise<SpatialExplorerResult<readonly PlantingRowLookupOption[]>> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.rowsToken;
    if (!orchardId || !zoneId || (owns && !owns())) {
      return discardedResult();
    }

    this._rows.set({ ...EMPTY_ROW_LOOKUP, loading: true });
    try {
      const res = await this.api.invoke(
        plantingRowsGetRows,
        {
          orchardId,
          zoneId,
          pageNumber: 1,
          pageSize: PLANT_LIMITS.lookupPageSize,
        },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.rowsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const options = toPlantingRowLookupOptions(res.items);
      this._rows.set({
        options,
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
      return { ok: true, value: options };
    } catch (err: unknown) {
      if (token !== this.rowsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      this._rows.set({ ...EMPTY_ROW_LOOKUP, failed: true });
      return { ok: false, error: parseSpatialExplorerError(err) };
    }
  }

  /**
   * Loads orchard spatial summary breakdown metrics (`GET /api/orchards/{orchardId}/spatial-summary`, `UC-044`).
   *
   * @param orchardId - Active orchard UUID.
   * @param filter - Selected zone/fruit-type/variety summary scope filters.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<SpatialExplorerResult<OrchardSpatialSummaryDto>>} Summary DTO or classified failure.
   */
  async loadSummary(
    orchardId: string,
    filter: SpatialSummaryFilter,
    owns?: () => boolean,
  ): Promise<SpatialExplorerResult<OrchardSpatialSummaryDto>> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.summaryToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        orchardsGetSpatialSummary,
        buildSpatialSummaryParams(orchardId, filter),
        buildFeatureHttpContext(owns),
      );
      if (token !== this.summaryToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.summaryToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: false, error: parseSpatialExplorerError(err) };
    }
  }

  /**
   * Searches orchard spatial objects (`GET /api/orchardmap/search`, `UC-042`).
   *
   * @param orchardId - Active orchard UUID.
   * @param filter - Search filter criteria across zone, row, position, and plant objects.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<SpatialExplorerResult<MapSearchResultDto>>} Grouped search results or classified failure.
   */
  async searchObjects(
    orchardId: string,
    filter: OrchardMapObjectSearchFilter,
    owns?: () => boolean,
  ): Promise<SpatialExplorerResult<MapSearchResultDto>> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.searchToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        orchardMapSearch,
        { ...buildOrchardMapObjectSearchParams(filter), OrchardId: orchardId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.searchToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.searchToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: false, error: parseSpatialExplorerError(err) };
    }
  }
}
