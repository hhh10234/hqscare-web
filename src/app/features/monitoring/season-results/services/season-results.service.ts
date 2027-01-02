import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Api } from '@api/api';
import { cropSeasonResultsGet } from '@api/fn/crop-season-results/crop-season-results-get';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { CropSeasonProductionResultsResponse as CropSeasonProductionResultsDto } from '@api/models/crop-season-production-results-response';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { AuthService } from '@core/auth/auth.service';
import {
  HARVEST_SEASON_MAX_PAGES,
  HARVEST_SEASON_PAGE_SIZE,
} from '@core/harvests/constants/harvest-record.constants';
import { CropSeasonOption } from '@core/harvests/models/harvest-record.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { ParsedSeasonResultsError } from '../models/season-results.model';
import { toCropSeasonOptions } from '@core/harvests/utils/harvest-record.util';
import { parseSeasonResultsError } from '../utils/season-results-error.util';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

/**
 * Loads crop season options and the production results of the selected season for the current owner session.
 */
@Injectable({ providedIn: 'root' })
export class SeasonResultsService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private activeOrchardId = this.context.orchardId();
  private activeSelectionRevision = this.context.selectionRevision();
  private scopeGeneration = 0;
  private contextToken = 0;
  private seasonsToken = 0;
  private resultsToken = 0;

  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  private readonly _seasons = signal<CropSeasonOption[]>([]);
  private readonly _seasonsLoading = signal(false);
  private readonly _seasonsLoaded = signal(false);
  private readonly _seasonsTruncated = signal(false);
  private readonly _seasonsError = signal<ParsedSeasonResultsError | null>(null);
  private readonly _selectedSeasonId = signal<string | null>(null);
  private readonly _results = signal<CropSeasonProductionResultsDto | null>(null);
  private readonly _resultsLoading = signal(false);
  private readonly _resultsError = signal<ParsedSeasonResultsError | null>(null);
  private readonly _notice = signal<ParsedSeasonResultsError | null>(null);

  readonly orchardState = this._orchardState.asReadonly();
  readonly seasons = this._seasons.asReadonly();
  readonly seasonsLoading = this._seasonsLoading.asReadonly();
  readonly seasonsLoaded = this._seasonsLoaded.asReadonly();
  readonly seasonsTruncated = this._seasonsTruncated.asReadonly();
  readonly seasonsError = this._seasonsError.asReadonly();
  readonly selectedSeasonId = this._selectedSeasonId.asReadonly();
  readonly results = this._results.asReadonly();
  readonly resultsLoading = this._resultsLoading.asReadonly();
  readonly resultsError = this._resultsError.asReadonly();
  readonly notice = this._notice.asReadonly();

  readonly selectedSeason = computed(
    () => this._seasons().find((s) => s.id === this._selectedSeasonId()) ?? null,
  );
  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.authService.sessionEpoch();
      this.context.orchardId();
      this.context.selectionRevision();
      untracked(() => this.synchronizeSession());
    });
  }

  /**
   * Resets internal state when the session or selected orchard changes.
   * @returns {number} Active scope generation.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    const orchardId = this.context.orchardId();
    const revision = this.context.selectionRevision();
    if (
      epoch !== this.activeEpoch ||
      orchardId !== this.activeOrchardId ||
      revision !== this.activeSelectionRevision
    ) {
      if (epoch !== this.activeEpoch || revision !== this.activeSelectionRevision)
        this.contextToken++;
      this.activeEpoch = epoch;
      this.activeOrchardId = orchardId;
      this.activeSelectionRevision = revision;
      this.scopeGeneration++;
      this.seasonsToken++;
      this.resultsToken++;
      this._orchardState.set('idle');
      this._seasons.set([]);
      this._seasonsLoading.set(false);
      this._seasonsLoaded.set(false);
      this._seasonsTruncated.set(false);
      this._seasonsError.set(null);
      this._selectedSeasonId.set(null);
      this._results.set(null);
      this._resultsLoading.set(false);
      this._resultsError.set(null);
      this._notice.set(null);
    }
    return this.scopeGeneration;
  }

  /**
   * Synchronizes scope before committing asynchronous work.
   * @param generation - Captured session and orchard generation.
   * @returns {boolean} Whether the continuation owns the current scope.
   */
  private isScopeCurrent(generation: number): boolean {
    return generation === this.synchronizeSession();
  }

  /**
   * Initializes the owner context and loads season options.
   * @param id - Optional selection restored from the active route.
   * @returns {Promise<void>} Resolves when context and seasons loading settle.
   */
  init(id?: string | null): Promise<void> {
    return this.initializeContext(false, id);
  }

  /**
   * Retries context initialization after a failure and refreshes seasons.
   * @returns {Promise<void>} Resolves when context retry and seasons settle.
   */
  retryContext(): Promise<void> {
    return this.initializeContext(true);
  }

  /**
   * Coordinates context initialization with session guards and loads seasons.
   * @param retry - Whether to force a retry of context initialization.
   * @param id - Optional selection restored from the active route.
   * @returns {Promise<void>} Resolves when initialization settles.
   */
  private async initializeContext(retry: boolean, id?: string | null): Promise<void> {
    this.synchronizeSession();
    const epoch = this.authService.sessionEpoch();
    const token = ++this.contextToken;
    const selectedId = this.context.orchardId();
    const revision = this.context.selectionRevision();
    this._orchardState.set('loading');
    if (id !== undefined) void this.selectSeason(id);
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (
      epoch !== this.authService.sessionEpoch() ||
      token !== this.contextToken ||
      revision !== this.context.selectionRevision()
    )
      return;
    const currentId = this.context.orchardId();
    if (selectedId !== null && currentId !== null && selectedId !== currentId) return;
    if (data ? data.orchardId !== currentId : selectedId === null && currentId !== null) return;
    const scope = this.synchronizeSession();
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return;
    }
    this._orchardState.set('loading');
    if (id !== undefined) await this.selectSeason(id);
    if (!this.isScopeCurrent(scope) || token !== this.contextToken) return;
    await this.loadSeasons();
    if (!this.isScopeCurrent(scope) || token !== this.contextToken) {
      return;
    }
    this._orchardState.set('ready');
    if (this._selectedSeasonId() !== null) {
      await this.reloadResults();
    }
  }

  /**
   * Loads all paginated crop seasons for the current orchard up to the maximum page limit.
   * @returns {Promise<void>} Resolves when seasons paging completes or errors.
   */
  async loadSeasons(): Promise<void> {
    const scope = this.synchronizeSession();
    const token = ++this.seasonsToken;
    const orchardId = this.context.orchardId();
    if (!orchardId) {
      return;
    }
    this._seasonsLoading.set(true);
    this._seasonsError.set(null);

    const allItems: CropSeasonSummaryDto[] = [];
    let hasNext = false;

    try {
      for (let pageNumber = 1; pageNumber <= HARVEST_SEASON_MAX_PAGES; pageNumber++) {
        const response = await this.api.invoke(cropSeasonsGetPaged, {
          memberOrchardId: orchardId,
          pageNumber,
          pageSize: HARVEST_SEASON_PAGE_SIZE,
        });

        if (token !== this.seasonsToken || !this.isScopeCurrent(scope)) {
          return;
        }

        allItems.push(...response.items);
        hasNext = response.metadata.hasNextPage;
        if (!hasNext) {
          break;
        }
      }

      this._seasonsTruncated.set(hasNext);
      const options = toCropSeasonOptions(allItems);
      this._seasons.set(options);
      this._seasonsLoaded.set(true);

      const currentSelectedId = this._selectedSeasonId();
      if (currentSelectedId !== null && !options.some((s) => s.id === currentSelectedId)) {
        this.clearSelection();
      }
    } catch (err: unknown) {
      if (token !== this.seasonsToken || !this.isScopeCurrent(scope)) {
        return;
      }
      const parsed = parseSeasonResultsError(err);
      if (parsed.kind !== 'discarded') {
        this._seasonsError.set(parsed);
      }
    } finally {
      if (token === this.seasonsToken && this.isScopeCurrent(scope)) {
        this._seasonsLoading.set(false);
      }
    }
  }

  /**
   * Selects a crop season and loads its production results, or clears the selection.
   * @param id - Crop season identifier, or null to clear.
   * @returns {Promise<void>} Resolves when results loading settles.
   */
  async selectSeason(id: string | null): Promise<void> {
    this.synchronizeSession();
    this._selectedSeasonId.set(id);
    this._results.set(null);
    this._resultsError.set(null);
    this._notice.set(null);

    if (id === null) {
      this.resultsToken++;
      this._resultsLoading.set(false);
      return;
    }

    if (this._orchardState() !== 'loading') await this.reloadResults();
  }

  /**
   * Reloads the production results for the currently selected crop season.
   * @returns {Promise<void>} Resolves when results request settles.
   */
  async reloadResults(): Promise<void> {
    const scope = this.synchronizeSession();
    const token = ++this.resultsToken;
    const cropSeasonId = this._selectedSeasonId();
    if (cropSeasonId === null) {
      this._resultsLoading.set(false);
      return;
    }
    this._resultsLoading.set(true);
    this._resultsError.set(null);

    try {
      const dto = await this.api.invoke(cropSeasonResultsGet, { cropSeasonId });
      if (token !== this.resultsToken || !this.isScopeCurrent(scope)) {
        return;
      }
      this._results.set(dto);
    } catch (err: unknown) {
      if (token !== this.resultsToken || !this.isScopeCurrent(scope)) {
        return;
      }
      const parsed = parseSeasonResultsError(err);
      if (parsed.kind === 'discarded') {
        return;
      }
      if (parsed.kind === 'seasonNotFound') {
        await this.handleSeasonGone(parsed);
      } else {
        this._resultsError.set(parsed);
      }
    } finally {
      if (token === this.resultsToken && this.isScopeCurrent(scope)) {
        this._resultsLoading.set(false);
      }
    }
  }

  /**
   * Clears the current page notice banner.
   */
  clearNotice(): void {
    this._notice.set(null);
  }

  /**
   * Clears the selected season and resets results state.
   */
  private clearSelection(): void {
    this._selectedSeasonId.set(null);
    this._results.set(null);
    this._resultsError.set(null);
    this.resultsToken++;
    this._resultsLoading.set(false);
  }

  /**
   * Handles disappearance of the selected season by displaying a notice, clearing selection, and reloading seasons.
   * @param parsed - Season not found error.
   * @returns {Promise<void>} Resolves when seasons list is reloaded.
   */
  private async handleSeasonGone(parsed: ParsedSeasonResultsError): Promise<void> {
    this._notice.set(parsed);
    this.clearSelection();
    await this.loadSeasons();
  }
}
