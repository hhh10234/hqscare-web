import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { inventoryItemsGetItems } from '@api/fn/inventory-items/inventory-items-get-items';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { varietyLifecyclesCreate } from '@api/fn/variety-lifecycles/variety-lifecycles-create';
import { varietyLifecyclesGetById } from '@api/fn/variety-lifecycles/variety-lifecycles-get-by-id';
import { varietyLifecyclesGetCurrentByVariety } from '@api/fn/variety-lifecycles/variety-lifecycles-get-current-by-variety';
import { varietyLifecyclesGetPaged } from '@api/fn/variety-lifecycles/variety-lifecycles-get-paged';
import { varietyLifecyclesGetVersions } from '@api/fn/variety-lifecycles/variety-lifecycles-get-versions';
import { varietyLifecyclesUpdate } from '@api/fn/variety-lifecycles/variety-lifecycles-update';
import { CreateVarietyLifecycleCommand } from '@api/models/create-variety-lifecycle-command';
import { CreateVarietyLifecycleResponseDto } from '@api/models/create-variety-lifecycle-response-dto';
import { UpdateVarietyLifecycleRequest } from '@api/models/update-variety-lifecycle-request';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { VarietyLifecycleSummaryDto } from '@api/models/variety-lifecycle-summary-dto';
import { VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-dto';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { PAGE_SIZE_OPTIONS } from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { VARIETY_LIFECYCLE_LIMITS } from '../constants/variety-lifecycle.constants';
import { InventoryOrchardState } from '../models/inventory-item.model';
import {
  InventoryItemLookupOption,
  LifecycleSnapshotKeys,
  LookupCollectionState,
  VarietyLifecycleFailure,
  VarietyLifecycleResult,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { parseVarietyLifecycleError } from '../utils/variety-lifecycle-error.util';
import {
  buildVarietyLifecyclesPagedQuery,
  compareLifecycleVersions,
  toInventoryItemLookupOptions,
  toVarietyLookupOptions,
} from '../utils/variety-lifecycle.util';
import { OrchardContextService } from './orchard-context.service';

const EMPTY_VARIETY_LOOKUP: LookupCollectionState<VarietyLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

const EMPTY_INVENTORY_LOOKUP: LookupCollectionState<InventoryItemLookupOption> = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

/**
 * Checks whether a numeric page size is a supported shared pagination option.
 *
 * @param value - Page size emitted by pagination controls.
 * @returns {boolean} True if value matches one of PAGE_SIZE_OPTIONS.
 */
function isSupportedPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/**
 * Creates a standardized discarded-session failure result without touching UI banners.
 *
 * @returns {VarietyLifecycleResult<never>} Failure wrapper with kind `'discarded'`.
 */
function discardedResult(): VarietyLifecycleResult<never> {
  return {
    ok: false,
    error: parseVarietyLifecycleError({ name: 'SessionDiscardedError' }),
  };
}

/**
 * Builds an HttpContext configured for feature-managed form/error handling and optional ownership checking.
 *
 * @param owns - Optional ownership predicate verified before deferred error side effects.
 * @returns {HttpContext} Configured Angular HttpContext.
 */
function buildFeatureHttpContext(owns?: () => boolean): HttpContext {
  const ctx = new HttpContext().set(FEATURE_FORM_ERRORS, true);
  if (owns) {
    ctx.set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
  return ctx;
}

/**
 * Coordinates orchard variety lifecycle templates, version history reads, lookup collections,
 * and concurrent updates with strict sessionEpoch and orchardId race safety.
 */
@Injectable({ providedIn: 'root' })
export class VarietyLifecycleService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private contextToken = 0;
  private listToken = 0;
  private currentByVarietyToken = 0;
  private detailToken = 0;
  private versionsToken = 0;
  private lookupVarietiesToken = 0;
  private lookupInventoryToken = 0;
  private pendingMutations = 0;

  private readonly _items = signal<VarietyLifecycleSummaryDto[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(12);
  private readonly _selectedVarietyId = signal<string | null>(null);
  private readonly _loading = signal(false);
  private readonly _loadError = signal<VarietyLifecycleFailure | null>(null);
  private readonly _saving = signal(false);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  private readonly _varieties =
    signal<LookupCollectionState<VarietyLookupOption>>(EMPTY_VARIETY_LOOKUP);
  private readonly _inventoryItems =
    signal<LookupCollectionState<InventoryItemLookupOption>>(EMPTY_INVENTORY_LOOKUP);

  readonly items = this._items.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly selectedVarietyId = this._selectedVarietyId.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly orchardId = computed(() => this.context.orchardId());
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');
  readonly varieties = this._varieties.asReadonly();
  readonly inventoryItems = this._inventoryItems.asReadonly();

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
   * Synchronizes service state and request generation tokens when the session epoch or active orchard changes.
   * Prevents cross-session or cross-orchard stale cache reads and in-flight response contamination.
   *
   * @returns {{ epoch: number; orchardId: string | null }} Synchronized session epoch and orchard ID.
   */
  private synchronizeSession(): { epoch: number; orchardId: string | null } {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.context.orchardId();

    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.activeOrchardId = orchardId;
      this.contextToken++;
      this.listToken++;
      this.currentByVarietyToken++;
      this.detailToken++;
      this.versionsToken++;
      this.lookupVarietiesToken++;
      this.lookupInventoryToken++;
      this.pendingMutations = 0;
      this._orchardState.set('idle');
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._pageSize.set(12);
      this._selectedVarietyId.set(null);
      this._loading.set(false);
      this._loadError.set(null);
      this._saving.set(false);
      this._varieties.set(EMPTY_VARIETY_LOOKUP);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
      return { epoch, orchardId };
    }

    if (orchardId !== this.activeOrchardId) {
      this.activeOrchardId = orchardId;
      this.listToken++;
      this.currentByVarietyToken++;
      this.detailToken++;
      this.versionsToken++;
      this.lookupInventoryToken++;
      this._items.set([]);
      this._totalCount.set(0);
      this._pageIndex.set(0);
      this._loading.set(false);
      this._loadError.set(null);
      this._inventoryItems.set(EMPTY_INVENTORY_LOOKUP);
    }

    return { epoch, orchardId };
  }

  /**
   * Checks whether the current session epoch and active orchard ID still match captured operation tokens.
   *
   * @param capturedEpoch - Session epoch captured when the operation started.
   * @param capturedOrchardId - Orchard ID captured when the operation started.
   * @param owns - Optional mounted component ownership predicate.
   * @returns {boolean} True when still valid to apply state updates.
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
   * Initializes orchard context, variety filter lookup, and the initial variety lifecycle page.
   *
   * @returns {Promise<void>} Resolves once context initialization and initial data loading settle.
   */
  init(): Promise<void> {
    return this.initializeAndLoadList(false);
  }

  /**
   * Retries orchard context initialization after an error and reloads the list when ready.
   *
   * @returns {Promise<void>} Resolves once retry and initial list loading settle.
   */
  retryContext(): Promise<void> {
    return this.initializeAndLoadList(true);
  }

  /**
   * Ensures the owner orchard context is ready without immediately reloading the paginated list.
   * Used by create and detail routes to capture authoritative `orchardId` before orchard-scoped requests.
   *
   * @param retry - Whether to bypass cached context via `OrchardContextService.retry()`.
   * @returns {Promise<string | null>} Resolved active orchard ID, or null if unavailable/discarded.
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
   * Coordinates orchard context bootstrap before loading active varieties and the first lifecycle page.
   *
   * @param retry - Whether to force retrying orchard context bootstrap.
   * @returns {Promise<void>} Completes when initial list work settles or exits early on error/discard.
   */
  private async initializeAndLoadList(retry: boolean): Promise<void> {
    const orchardId = await this.ensureOrchardReady(retry);
    if (!orchardId) {
      return;
    }
    this._selectedVarietyId.set(null);
    this._pageIndex.set(0);
    await Promise.all([this.ensureVarieties(), this.load()]);
  }

  /**
   * Loads the current page of variety lifecycle summaries while guarding against stale responses.
   *
   * @returns {Promise<void>} Completes after page state settles or stale result is discarded.
   */
  async load(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.listToken;
    if (!orchardId) {
      return;
    }

    this._loading.set(true);
    this._loadError.set(null);
    let reloadLastPage = false;

    try {
      const response = await this.api.invoke(
        varietyLifecyclesGetPaged,
        buildVarietyLifecyclesPagedQuery(
          this._selectedVarietyId(),
          this._pageIndex(),
          this._pageSize(),
        ),
        buildFeatureHttpContext(),
      );

      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }

      this._orchardState.set('ready');
      this._items.set(response.items);
      this._totalCount.set(response.metadata.totalCount);

      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.listToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      const parsed = parseVarietyLifecycleError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      } else if (parsed.kind !== 'discarded') {
        this._loadError.set(parsed);
      }
    } finally {
      if (token === this.listToken && this.isOperationCurrent(epoch, orchardId)) {
        this._loading.set(false);
      }
    }

    if (reloadLastPage) {
      await this.load();
    }
  }

  /**
   * Updates the active variety filter, resets pagination to page 0, and reloads the list.
   *
   * @param varietyId - Selected variety UUID filter or null to show all varieties.
   * @returns {Promise<void>} Completes once the filtered page finishes loading.
   */
  setVarietyFilter(varietyId: string | null): Promise<void> {
    this.synchronizeSession();
    const normalized =
      typeof varietyId === 'string' && varietyId.trim().length > 0 ? varietyId : null;
    this._selectedVarietyId.set(normalized);
    this._pageIndex.set(0);
    return this.load();
  }

  /**
   * Applies pagination events using supported page sizes and reloads the requested page.
   *
   * @param event - Zero-based shared pagination change event.
   * @returns {Promise<void>} Completes once the requested page finishes loading.
   */
  setPage(event: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._pageIndex.set(event.pageIndex);
    if (isSupportedPageSize(event.pageSize)) {
      this._pageSize.set(event.pageSize);
    }
    return this.load();
  }

  /**
   * Ensures active varieties are loaded for filter and create selectors.
   *
   * @returns {Promise<void>} Resolves once variety lookup options settle.
   */
  ensureVarieties(): Promise<void> {
    this.synchronizeSession();
    if (this._varieties().loaded || this._varieties().loading) {
      return Promise.resolve();
    }
    return this.reloadVarieties();
  }

  /**
   * Forces reloading active varieties from `varietiesGetPaged`.
   *
   * @returns {Promise<void>} Resolves once lookup fetch completes or is discarded.
   */
  async reloadVarieties(): Promise<void> {
    const { epoch } = this.synchronizeSession();
    const token = ++this.lookupVarietiesToken;
    this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(varietiesGetPaged, {
        PageNumber: 1,
        PageSize: VARIETY_LIFECYCLE_LIMITS.lookupPageSize,
        Status: 'Active',
      });
      if (token !== this.lookupVarietiesToken || epoch !== this.authService.sessionEpoch()) {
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
      if (token !== this.lookupVarietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._varieties.set({ ...EMPTY_VARIETY_LOOKUP, failed: true });
    }
  }

  /**
   * Ensures active orchard inventory items are loaded for care action default material selects.
   *
   * @returns {Promise<void>} Resolves once inventory lookup options settle.
   */
  ensureInventoryItems(): Promise<void> {
    this.synchronizeSession();
    if (this._inventoryItems().loaded || this._inventoryItems().loading) {
      return Promise.resolve();
    }
    return this.reloadInventoryItems();
  }

  /**
   * Forces reloading active orchard inventory items scoped to the current orchard ID.
   *
   * @returns {Promise<void>} Resolves once inventory item lookup completes or is discarded.
   */
  async reloadInventoryItems(): Promise<void> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId) {
      return;
    }

    const token = ++this.lookupInventoryToken;
    this._inventoryItems.set({ ...EMPTY_INVENTORY_LOOKUP, loading: true });

    try {
      const res = await this.api.invoke(inventoryItemsGetItems, {
        orchardId,
        pageNumber: 1,
        pageSize: VARIETY_LIFECYCLE_LIMITS.lookupPageSize,
        status: 'Active',
      });
      if (token !== this.lookupInventoryToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._inventoryItems.set({
        options: toInventoryItemLookupOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (token !== this.lookupInventoryToken || !this.isOperationCurrent(epoch, orchardId)) {
        return;
      }
      this._inventoryItems.set({ ...EMPTY_INVENTORY_LOOKUP, failed: true });
    }
  }

  /**
   * Looks up the currently active lifecycle template for a selected variety.
   * Uses `FEATURE_FORM_ERRORS` so a 404 (`VarietyLifecycle.NotFound`) is surfaced cleanly inline without global error toasts.
   *
   * @param varietyId - Selected variety UUID.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>>} Active lifecycle details or classified error.
   */
  async getCurrentByVariety(
    varietyId: string,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.currentByVarietyToken;
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        varietyLifecyclesGetCurrentByVariety,
        { varietyId },
        buildFeatureHttpContext(owns),
      );
      if (
        token !== this.currentByVarietyToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (
        token !== this.currentByVarietyToken ||
        !this.isOperationCurrent(epoch, orchardId, owns)
      ) {
        return discardedResult();
      }
      const parsed = parseVarietyLifecycleError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Fetches full details (including stages, seasonal stages, and care actions) for a specific lifecycle version ID.
   *
   * @param id - Lifecycle version UUID.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>>} Detailed lifecycle version or classified error.
   */
  async getById(
    id: string,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.detailToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const value = await this.api.invoke(
        varietyLifecyclesGetById,
        { id },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (token !== this.detailToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseVarietyLifecycleError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Fetches all version summaries for a variety lifecycle and sorts them with current version first.
   *
   * @param id - Any lifecycle version UUID belonging to the template history.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<VarietyLifecycleVersionDto[]>>} Sorted version history or classified error.
   */
  async getVersions(
    id: string,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<VarietyLifecycleVersionDto[]>> {
    const { epoch, orchardId } = this.synchronizeSession();
    const token = ++this.versionsToken;
    if (owns && !owns()) {
      return discardedResult();
    }

    try {
      const versions = await this.api.invoke(
        varietyLifecyclesGetVersions,
        { id },
        buildFeatureHttpContext(owns),
      );
      if (token !== this.versionsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value: [...versions].sort(compareLifecycleVersions) };
    } catch (err: unknown) {
      if (token !== this.versionsToken || !this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseVarietyLifecycleError(err);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Creates a new variety lifecycle template (`POST /api/variety-lifecycles`).
   *
   * @param body - Validated creation command payload.
   * @param snapshot - Submit-time node UID snapshot for resolving nested validation errors.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<CreateVarietyLifecycleResponseDto>>} Created lifecycle summary or classified failure.
   */
  create(
    body: CreateVarietyLifecycleCommand,
    snapshot: LifecycleSnapshotKeys,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<CreateVarietyLifecycleResponseDto>> {
    return this.runMutation(
      () => this.api.invoke(varietyLifecyclesCreate, { body }, buildFeatureHttpContext(owns)),
      snapshot,
      owns,
    );
  }

  /**
   * Updates the current variety lifecycle template creating a new effective version (`PUT /api/variety-lifecycles/{id}`).
   *
   * @param id - Current lifecycle version UUID.
   * @param body - Validated update request including `rowVersion` concurrency token and optional `reason`.
   * @param snapshot - Submit-time node UID snapshot for resolving nested validation errors.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>>} Updated current lifecycle DTO or classified failure.
   */
  update(
    id: string,
    body: UpdateVarietyLifecycleRequest,
    snapshot: LifecycleSnapshotKeys,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<VarietyLifecycleDetailDto>> {
    return this.runMutation(
      () => this.api.invoke(varietyLifecyclesUpdate, { id, body }, buildFeatureHttpContext(owns)),
      snapshot,
      owns,
    );
  }

  /**
   * Executes a lifecycle write operation while coordinating `saving` state, epoch/orchard guards,
   * and nested error attribution.
   *
   * @param operation - Asynchronous API mutation callback.
   * @param snapshot - Submit-time tree UID snapshot.
   * @param owns - Optional mounted component ownership guard.
   * @returns {Promise<VarietyLifecycleResult<T>>} Mutation result or structured failure.
   */
  private async runMutation<T>(
    operation: () => Promise<T>,
    snapshot: LifecycleSnapshotKeys,
    owns?: () => boolean,
  ): Promise<VarietyLifecycleResult<T>> {
    const { epoch, orchardId } = this.synchronizeSession();
    if (!orchardId || (owns && !owns())) {
      return discardedResult();
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await operation();
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(epoch, orchardId, owns)) {
        return discardedResult();
      }
      const parsed = parseVarietyLifecycleError(err, snapshot);
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      }
      return { ok: false, error: parsed };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }
}
