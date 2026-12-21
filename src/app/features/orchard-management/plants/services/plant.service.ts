import { HandledHttpError } from '@core/http/utils/http-error.util';
import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { fruitTypesGetPaged } from '@api/fn/fruit-types/fruit-types-get-paged';
import { orchardMapSearch } from '@api/fn/orchard-map/orchard-map-search';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { plantPositionsGetPositions } from '@api/fn/plant-positions/plant-positions-get-positions';
import { plantingRowsGetRows } from '@api/fn/planting-rows/planting-rows-get-rows';
import { plantsChangeStatus } from '@api/fn/plants/plants-change-status';
import { plantsGetById } from '@api/fn/plants/plants-get-by-id';
import { plantsGetPositionHistory } from '@api/fn/plants/plants-get-position-history';
import { plantsRegisterPlants } from '@api/fn/plants/plants-register-plants';
import { plantsReplace } from '@api/fn/plants/plants-replace';
import { plantsUpdateInformation } from '@api/fn/plants/plants-update-information';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { ChangePlantStatusRequest } from '@api/models/change-plant-status-request';
import { PlantDetailResponse as PlantDetailDto } from '@api/models/plant-detail-response';
import { PlantInformationResponse as PlantInformationDto } from '@api/models/plant-information-response';
import { PlantPositionHistoryResponse as PlantPositionHistoryDto } from '@api/models/plant-position-history-response';
import { RegisterPlantsRequest } from '@api/models/register-plants-request';
import { RegisterPlantsResponse as RegisterPlantsResponseDto } from '@api/models/register-plants-response';
import { ReplacePlantRequest } from '@api/models/replace-plant-request';
import { ReplacePlantResponse as ReplacePlantResponseDto } from '@api/models/replace-plant-response';
import { UpdatePlantInformationRequest } from '@api/models/update-plant-information-request';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { PLANT_LIMITS } from '../constants/plant.constants';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import {
  PlantOrchardState,
  PlantResult,
  PlantRowPositionsSnapshot,
  PlantSearchFilter,
  PlantSearchResult,
} from '../models/plant.model';
import {
  FruitTypeLookupOption,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { toPlantingRowLookupOptions } from '@core/care-tasks/utils/care-task.util';
import { toZoneLookupOptions } from '@core/crop-seasons/utils/crop-season.util';
import { parsePlantError } from '../utils/plant-error.util';
import { buildPlantSearchParams, toPlantPositionOptions } from '../utils/plant.util';
import {
  toFruitTypeLookupOptions,
  toVarietyLookupOptions,
} from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

const EMPTY_ZONE_LOOKUP: LookupCollectionState<ZoneLookupOption> = {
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

const EMPTY_FRUIT_TYPE_LOOKUP: LookupCollectionState<FruitTypeLookupOption> = {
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
 * Creates a standardized discarded-session failure result when session epoch, orchard context,
 * or component ownership changed during an asynchronous plant operation.
 *
 * @returns {PlantResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): PlantResult<never> {
  return {
    ok: false,
    error: parsePlantError({ name: 'SessionDiscardedError' }),
  };
}

/**
 * Builds an Angular `HttpContext` with `FEATURE_FORM_ERRORS` enabled so RFC 9457 `400`/`404`/`409`
 * responses preserve extension fields for inline form/dialog workflows.
 *
 * @param owns - Optional mounted component ownership predicate verified before deferred error side effects.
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
 * Coordinates orchard context resolution, lookup queries (zones, planting rows, active varieties,
 * row physical positions), plant search (`orchardMapSearch`), and all plant lifecycle use cases
 * (`UC-037`, `UC-038`, `UC-039`, `UC-040`, `UC-043`) with strict `sessionEpoch` & `orchardId` race safety.
 */
@Injectable({ providedIn: 'root' })
export class PlantService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private zonesToken = 0;
  private rowsToken = 0;
  private varietiesToken = 0;
  private fruitTypesToken = 0;
  private positionsToken = 0;
  private searchToken = 0;
  private detailToken = 0;
  private historyToken = 0;
  private pendingMutations = 0;

  private readonly _orchardState = signal<PlantOrchardState>('idle');
  private readonly _zones = signal<LookupCollectionState<ZoneLookupOption>>(EMPTY_ZONE_LOOKUP);
  private readonly _fruitTypes =
    signal<LookupCollectionState<FruitTypeLookupOption>>(EMPTY_FRUIT_TYPE_LOOKUP);
  private readonly _varieties =
    signal<LookupCollectionState<VarietyLookupOption>>(EMPTY_VARIETY_LOOKUP);
  private readonly _rows = signal<LookupCollectionState<PlantingRowLookupOption>>(EMPTY_ROW_LOOKUP);
  private readonly _saving = signal(false);

  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardId = computed(() => this.context.orchardId());
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');
  readonly zones = this._zones.asReadonly();
  readonly fruitTypes = this._fruitTypes.asReadonly();
  readonly varieties = this._varieties.asReadonly();
  readonly rows = this._rows.asReadonly();
  readonly saving = this._saving.asReadonly();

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
   * Synchronizes generation tokens and scoped lookup caches when `sessionEpoch` or `orchardId` changes.
   *
   * @returns {{ epoch: number; orchardId: string | null }} Synchronized epoch and orchard ID.
   */
  private synchronizeSession(): { epoch: number; orchardId: string | null } {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.context.orchardId();

    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.activeOrchardId = orchardId;
      this.contextToken++;
      this.zonesToken++;
      this.rowsToken++;
      this.varietiesToken++;
      this.fruitTypesToken++;
      this.positionsToken++;
      this.searchToken++;
      this.detailToken++;
      this.historyToken++;
      this.pendingMutations = 0;
      this._orchardState.set('idle');
      this._saving.set(false);
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._fruitTypes.set(EMPTY_FRUIT_TYPE_LOOKUP);
      this._varieties.set(EMPTY_VARIETY_LOOKUP);
      this._rows.set(EMPTY_ROW_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.zonesToken++;
      this.rowsToken++;
      this.positionsToken++;
      this.searchToken++;
      this.detailToken++;
      this.historyToken++;
      this._zones.set(EMPTY_ZONE_LOOKUP);
      this._rows.set(EMPTY_ROW_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Checks whether captured session epoch, active orchard ID, and optional component ownership remain valid.
   *
   * @param capturedEpoch - Session epoch captured prior to an async call.
   * @param capturedOrchardId - Active orchard ID captured prior to an async call.
   * @param owns - Optional component ownership predicate.
   * @returns {boolean} True when state updates and responses may still be committed.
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
   * Resolves the active orchard owner context without mutating cached plant lookups unless needed.
   *
   * @returns {Promise<string | null>} Active orchard UUID or null when unavailable/discarded.
   */
  init(): Promise<string | null> {
    return this.ensureOrchardReady(false);
  }

  /**
   * Retries orchard context initialization after an error state.
   *
   * @returns {Promise<string | null>} Active orchard UUID or null when unavailable/discarded.
   */
  retryContext(): Promise<string | null> {
    return this.ensureOrchardReady(true);
  }

  /**
   * Ensures the owner orchard context is ready via `OrchardContextService`.
   *
   * @param retry - When true, bypasses cached context via `OrchardContextService.retry()`.
   * @returns {Promise<string | null>} Resolved orchard UUID or null when missing/error/discarded.
   */
  async ensureOrchardReady(retry = false): Promise<string | null> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return null;
    }
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return null;
    }
    this.activeOrchardId = data.orchardId;
    this._orchardState.set('ready');
    return data.orchardId;
  }

  /**
   * Ensures zones for the active orchard are loaded.
   *
   * @returns {Promise<void>} Resolves once cached or freshly loaded.
   */
  ensureZones(): Promise<void> {
    this.synchronizeSession();
    if (this._zones().loaded || this._zones().loading) {
      return Promise.resolve();
    }
    return this.reloadZones();
  }

  /**
   * Forces reloading all orchard zones via `orchardsGetAllZones`.
   *
   * @returns {Promise<void>} Resolves once zone lookup state settles.
   */
  async reloadZones(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.zonesToken;
    this._zones.set({ ...EMPTY_ZONE_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(
        orchardsGetAllZones,
        { orchardId },
        buildFeatureHttpContext(),
      );
      if (token !== this.zonesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._zones.set({
        options: toZoneLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: false,
        loaded: true,
      });
    } catch {
      if (token !== this.zonesToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._zones.set({ ...EMPTY_ZONE_LOOKUP, failed: true });
    }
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
   * Forces reloading catalog fruit types via `fruitTypesGetPaged`.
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
        {
          PageNumber: 1,
          PageSize: PLANT_LIMITS.lookupPageSize,
        },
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
   * Ensures active varieties are loaded (`varietiesGetPaged` with `Status: 'Active'`).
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
   * Forces reloading active varieties via `varietiesGetPaged`.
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
        {
          PageNumber: 1,
          PageSize: PLANT_LIMITS.lookupPageSize,
          Status: 'Active',
        },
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
   * Clears cached planting row options and invalidates pending row lookup calls.
   *
   * @returns {void}
   */
  clearRows(): void {
    this.synchronizeSession();
    this.rowsToken++;
    this._rows.set(EMPTY_ROW_LOOKUP);
  }

  /**
   * Loads planting rows belonging to the specified zone (`plantingRowsGetRows`).
   *
   * @param zoneId - Selected orchard zone UUID.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<readonly PlantingRowLookupOption[]>>} Sorted row options or classified error.
   */
  async loadPlantingRows(
    zoneId: string,
    owns?: () => boolean,
  ): Promise<PlantResult<readonly PlantingRowLookupOption[]>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.rowsToken;
    if (!orchardId || (owns && !owns())) {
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
      const parsed = parsePlantError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Loads physical plant positions for a planting row (`plantPositionsGetPositions`).
   *
   * @param zoneId - Zone UUID containing the row.
   * @param rowId - Planting row UUID.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<PlantRowPositionsSnapshot>>} Sorted position snapshot or classified error.
   */
  async loadRowPositions(
    zoneId: string,
    rowId: string,
    owns?: () => boolean,
  ): Promise<PlantResult<PlantRowPositionsSnapshot>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.positionsToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const res = await this.api.invoke(
        plantPositionsGetPositions,
        { orchardId, zoneId, rowId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.positionsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return {
        ok: true,
        value: {
          rowCount: res.rowCount,
          options: toPlantPositionOptions(res.positions),
        },
      };
    } catch (err: unknown) {
      if (token !== this.positionsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parsePlantError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Searches orchard plants via `orchardMapSearch` strictly scoped to `ObjectTypes: ['Plant']`.
   *
   * @param filter - Normalized workspace search criteria.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<PlantSearchResult>>} Matched plants + truncation flag, or classified error.
   */
  async searchPlants(
    filter: PlantSearchFilter,
    owns?: () => boolean,
  ): Promise<PlantResult<PlantSearchResult>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.searchToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const res = await this.api.invoke(
        orchardMapSearch,
        buildPlantSearchParams(filter),
        buildFeatureHttpContext(owns),
      );
      if (token !== this.searchToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return {
        ok: true,
        value: {
          items: res.plants,
          truncated: res.truncatedTypes.includes('Plant'),
        },
      };
    } catch (err: unknown) {
      if (token !== this.searchToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parsePlantError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Loads full plant details, history arrays, and linked care/finding/inspection entries (`GET /api/plants/{id}`).
   *
   * @param id - Plant UUID.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<PlantDetailDto>>} Plant detail payload or classified error.
   */
  async getById(id: string, owns?: () => boolean): Promise<PlantResult<PlantDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(plantsGetById, { id }, buildFeatureHttpContext(owns));
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parsePlantError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Loads complete plant occupancy timeline for a physical planting position (`GET /api/plants/positions/{positionId}/history`).
   *
   * @param positionId - Plant position UUID.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<PlantPositionHistoryDto>>} Position history payload or classified error.
   */
  async getPositionHistory(
    positionId: string,
    owns?: () => boolean,
  ): Promise<PlantResult<PlantPositionHistoryDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.historyToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        plantsGetPositionHistory,
        { positionId },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.historyToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.historyToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parsePlantError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Registers one or more plants into empty row positions (`UC-037`, `POST /api/orchards/{orchardId}/plants/registrations`).
   *
   * @param body - Validated `RegisterPlantsRequest` payload.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<RegisterPlantsResponseDto>>} Registration response or classified error (`409` confirmation/replacement/etc.).
   */
  registerPlants(
    body: RegisterPlantsRequest,
    owns?: () => boolean,
  ): Promise<PlantResult<RegisterPlantsResponseDto>> {
    return this.runMutation(
      (orchardId) =>
        this.api.invoke(plantsRegisterPlants, { orchardId, body }, buildFeatureHttpContext(owns)),
      { effectiveDateField: 'statusEffectiveDate', reasonField: 'statusReason' },
      owns,
    );
  }

  /**
   * Updates editable plant metadata (`UC-038`, `PUT /api/plants/{id}`).
   *
   * @param id - Plant UUID.
   * @param body - Validated `UpdatePlantInformationRequest` payload.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<PlantInformationDto>>} Updated plant info or classified error.
   */
  updateInformation(
    id: string,
    body: UpdatePlantInformationRequest,
    owns?: () => boolean,
  ): Promise<PlantResult<PlantInformationDto>> {
    return this.runMutation(
      () => this.api.invoke(plantsUpdateInformation, { id, body }, buildFeatureHttpContext(owns)),
      undefined,
      owns,
    );
  }

  /**
   * Transitions an active plant to `'Dead'` or `'Removed'` (`UC-039`, `POST /api/plants/{id}/status-changes`).
   *
   * @param id - Active plant UUID.
   * @param body - Validated `ChangePlantStatusRequest` payload.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<void>>} Empty success result or classified error (`409` open tasks confirmation/conflict).
   */
  changeStatus(
    id: string,
    body: ChangePlantStatusRequest,
    owns?: () => boolean,
  ): Promise<PlantResult<void>> {
    return this.runMutation(
      () => this.api.invoke(plantsChangeStatus, { id, body }, buildFeatureHttpContext(owns)),
      { effectiveDateField: 'effectiveDate', reasonField: 'reason' },
      owns,
    );
  }

  /**
   * Replaces a plant at a physical planting position (`UC-040`, `POST /api/plants/positions/{positionId}/replacements`).
   *
   * @param positionId - Plant position UUID.
   * @param body - Validated `ReplacePlantRequest` payload.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<ReplacePlantResponseDto>>} Newly created plant response or classified error.
   */
  replacePlant(
    positionId: string,
    body: ReplacePlantRequest,
    owns?: () => boolean,
  ): Promise<PlantResult<ReplacePlantResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(plantsReplace, { positionId, body }, buildFeatureHttpContext(owns)),
      { effectiveDateField: 'plantingDate', reasonField: 'reason' },
      owns,
    );
  }

  /**
   * Executes a plant write mutation while guarding `saving`, `sessionEpoch`, `orchardId`, and ownership across `await`.
   *
   * @param operation - Asynchronous API callback receiving the active `orchardId`.
   * @param errorOptions - Field attribution hints for `parsePlantError`.
   * @param owns - Optional component ownership predicate.
   * @returns {Promise<PlantResult<T>>} Mutation result or structured failure.
   */
  private async runMutation<T>(
    operation: (orchardId: string) => Promise<T>,
    errorOptions?: {
      readonly effectiveDateField?: 'statusEffectiveDate' | 'effectiveDate' | 'plantingDate';
      readonly reasonField?: 'statusReason' | 'reason';
    },
    owns?: () => boolean,
  ): Promise<PlantResult<T>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await operation(orchardId);
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parsePlantError(err, errorOptions);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return err instanceof HandledHttpError
        ? { ok: false, error: parsed, globallyHandled: true }
        : { ok: false, error: parsed };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }
}
