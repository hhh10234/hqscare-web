import { HandledHttpError } from '@core/http/utils/http-error.util';
import { RecordHarvestResponse as RecordHarvestResponseDto } from '@api/models/record-harvest-response';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { cropSeasonsGetById } from '@api/fn/crop-seasons/crop-seasons-get-by-id';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { harvestGradesGetList } from '@api/fn/harvest-grades/harvest-grades-get-list';
import { harvestRecordsCorrect } from '@api/fn/harvest-records/harvest-records-correct';
import { harvestRecordsCreate } from '@api/fn/harvest-records/harvest-records-create';
import { harvestRecordsGetById } from '@api/fn/harvest-records/harvest-records-get-by-id';
import { harvestRecordsGetList } from '@api/fn/harvest-records/harvest-records-get-list';
import { unitsGetPaged } from '@api/fn/units/units-get-paged';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { HarvestRecordResponse as HarvestRecordDto } from '@api/models/harvest-record-response';
import { UnitResponse as UnitDto } from '@api/models/unit-response';
import { AuthService } from '@core/auth/auth.service';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from '@shared/components/app-pagination/constants/pagination.constants';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import {
  HARVEST_SEASON_MAX_PAGES,
  HARVEST_SEASON_PAGE_SIZE,
  HARVEST_UNIT_PAGE_SIZE,
} from '@core/harvests/constants/harvest-record.constants';
import {
  CropSeasonOption,
  HarvestErrorParseOptions,
  HarvestGradeLine,
  HarvestRecordFormValue,
  HarvestRecordResult,
  HarvestSeasonDetail,
  HarvestUnitOption,
  ParsedHarvestRecordError,
} from '@core/harvests/models/harvest-record.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { parseHarvestRecordError } from '@core/harvests/utils/harvest-record-error.util';
import {
  sentGradeIds,
  toCorrectHarvestRecordRequest,
  toCropSeasonOptions,
  toHarvestUnitOptions,
  toRecordHarvestRequest,
  toSeasonDetail,
} from '@core/harvests/utils/harvest-record.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/** Reason why recording a new harvest is currently blocked in the UI. */
export type HarvestRecordBlockReason =
  'noSeason' | 'seasonLoading' | 'seasonClosed' | 'unitsLoading' | 'unitsError' | 'noUnits';

/**
 * Checks pagination events against the shared supported sizes.
 * @param value - Page size emitted by the UI.
 * @returns {boolean} Whether the value is a supported PageSize.
 */
function isPageSize(value: number): value is PageSize {
  return PAGE_SIZE_OPTIONS.some((option) => option === value);
}

/** Manages harvest recording, corrections, seasons and catalog units within the current owner session. */
@Injectable({ providedIn: 'root' })
export class HarvestRecordService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private contextToken = 0;
  private seasonsToken = 0;
  private detailToken = 0;
  private recordsToken = 0;
  private gradesToken = 0;
  private unitsToken = 0;
  private pendingMutations = 0;

  private readonly _seasons = signal<CropSeasonOption[]>([]);
  private readonly _seasonsLoading = signal(false);
  private readonly _seasonsLoaded = signal(false);
  private readonly _seasonsError = signal<ParsedHarvestRecordError | null>(null);
  private readonly _seasonsTruncated = signal(false);
  private readonly _selectedSeasonId = signal<string | null>(null);
  private readonly _seasonDetail = signal<HarvestSeasonDetail | null>(null);
  private readonly _seasonDetailLoading = signal(false);
  private readonly _seasonDetailError = signal<ParsedHarvestRecordError | null>(null);
  private readonly _records = signal<HarvestRecordDto[]>([]);
  private readonly _recordsLoading = signal(false);
  private readonly _recordsError = signal<ParsedHarvestRecordError | null>(null);
  private readonly _pageIndex = signal(0);
  private readonly _pageSize = signal<PageSize>(DEFAULT_PAGE_SIZE);
  private readonly _totalCount = signal(0);
  private readonly _grades = signal<HarvestGradeDto[]>([]);
  private readonly _gradesLoading = signal(false);
  private readonly _gradesError = signal<ParsedHarvestRecordError | null>(null);
  private readonly _unitDtos = signal<UnitDto[]>([]);
  private readonly _unitsLoading = signal(false);
  private readonly _unitsLoaded = signal(false);
  private readonly _unitsError = signal<ParsedHarvestRecordError | null>(null);
  private readonly _notice = signal<ParsedHarvestRecordError | null>(null);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  private readonly _saving = signal(false);

  readonly seasons = this._seasons.asReadonly();
  readonly seasonsLoading = this._seasonsLoading.asReadonly();
  readonly seasonsLoaded = this._seasonsLoaded.asReadonly();
  readonly seasonsError = this._seasonsError.asReadonly();
  readonly seasonsTruncated = this._seasonsTruncated.asReadonly();
  readonly selectedSeasonId = this._selectedSeasonId.asReadonly();
  readonly seasonDetail = this._seasonDetail.asReadonly();
  readonly seasonDetailLoading = this._seasonDetailLoading.asReadonly();
  readonly seasonDetailError = this._seasonDetailError.asReadonly();
  readonly records = this._records.asReadonly();
  readonly recordsLoading = this._recordsLoading.asReadonly();
  readonly recordsError = this._recordsError.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly pageSize = this._pageSize.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly grades = this._grades.asReadonly();
  readonly gradesLoading = this._gradesLoading.asReadonly();
  readonly gradesError = this._gradesError.asReadonly();
  readonly unitDtos = this._unitDtos.asReadonly();
  readonly unitsLoading = this._unitsLoading.asReadonly();
  readonly unitsLoaded = this._unitsLoaded.asReadonly();
  readonly unitsError = this._unitsError.asReadonly();
  readonly notice = this._notice.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly saving = this._saving.asReadonly();

  readonly selectedSeason = computed(
    () => this._seasons().find((s) => s.id === this._selectedSeasonId()) ?? null,
  );

  readonly isSeasonClosed = computed(
    () => (this._seasonDetail()?.status ?? this.selectedSeason()?.status) === 'Closed',
  );

  readonly units = computed<HarvestUnitOption[]>(() => toHarvestUnitOptions(this._unitDtos()));

  readonly recordBlockReason = computed<HarvestRecordBlockReason | null>(() => {
    if (this._selectedSeasonId() === null) {
      return 'noSeason';
    }
    if (this._seasonDetailLoading() || this._seasonDetail() === null) {
      return 'seasonLoading';
    }
    if (this.isSeasonClosed()) {
      return 'seasonClosed';
    }
    if (this._unitsError() !== null) {
      return 'unitsError';
    }
    if (this._unitsLoading() || !this._unitsLoaded()) {
      return 'unitsLoading';
    }
    if (this.units().length === 0) {
      return 'noUnits';
    }
    return null;
  });

  readonly canRecord = computed(
    () => this._orchardState() === 'ready' && this.recordBlockReason() === null && !this._saving(),
  );

  readonly orchardName = computed(() => this.context.data()?.orchardName ?? '');

  constructor() {
    effect(() => {
      this.synchronizeSession();
    });
  }

  /**
   * Resets internal state and increments tokens when the session epoch changes.
   * @returns {number} Active session epoch.
   */
  private synchronizeSession(): number {
    const epoch = this.authService.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.contextToken++;
      this.seasonsToken++;
      this.detailToken++;
      this.recordsToken++;
      this.gradesToken++;
      this.unitsToken++;
      this.pendingMutations = 0;
      this._seasons.set([]);
      this._seasonsLoading.set(false);
      this._seasonsLoaded.set(false);
      this._seasonsError.set(null);
      this._seasonsTruncated.set(false);
      this._selectedSeasonId.set(null);
      this._seasonDetail.set(null);
      this._seasonDetailLoading.set(false);
      this._seasonDetailError.set(null);
      this._records.set([]);
      this._recordsLoading.set(false);
      this._recordsError.set(null);
      this._pageIndex.set(0);
      this._pageSize.set(DEFAULT_PAGE_SIZE);
      this._totalCount.set(0);
      this._grades.set([]);
      this._gradesLoading.set(false);
      this._gradesError.set(null);
      this._unitDtos.set([]);
      this._unitsLoading.set(false);
      this._unitsLoaded.set(false);
      this._unitsError.set(null);
      this._notice.set(null);
      this._orchardState.set('idle');
      this._saving.set(false);
    }
    return epoch;
  }

  /**
   * Initializes the owner context and loads season options and active units.
   * @param id - Optional selection restored from the active route.
   * @param page - Optional record pagination restored from the active route.
   * @returns {Promise<void>} Resolves when context, seasons and units loading settle.
   */
  init(id?: string | null, page?: PageChangeEvent): Promise<void> {
    return this.initializeContext(false, id, page);
  }

  /**
   * Retries context initialization after a failure and refreshes seasons and units.
   * @returns {Promise<void>} Resolves when context retry, seasons and units settle.
   */
  retryContext(): Promise<void> {
    return this.initializeContext(true);
  }

  /**
   * Coordinates context initialization with session guards and loads initial seasons and units.
   * @param retry - Whether to force a retry of context initialization.
   * @param id - Optional selection restored from the active route.
   * @param page - Optional record pagination restored from the active route.
   * @returns {Promise<void>} Resolves when initialization settles.
   */
  private async initializeContext(
    retry: boolean,
    id?: string | null,
    page?: PageChangeEvent,
  ): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    if (id !== undefined) void this.selectSeason(id, page);
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return;
    }
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return;
    }
    await Promise.all([this.loadSeasons(), this.loadUnits()]);
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return;
    }
    this._orchardState.set('ready');
    if (this._selectedSeasonId() !== null) {
      await this.reloadSeason();
    }
  }

  /**
   * Loads all paginated crop seasons for the current orchard up to the maximum page limit.
   * @returns {Promise<void>} Resolves when seasons paging completes or errors.
   */
  async loadSeasons(): Promise<void> {
    const epoch = this.synchronizeSession();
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

        if (token !== this.seasonsToken || epoch !== this.authService.sessionEpoch()) {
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
      if (token !== this.seasonsToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind !== 'discarded') {
        this._seasonsError.set(parsed);
      }
    } finally {
      if (token === this.seasonsToken && epoch === this.authService.sessionEpoch()) {
        this._seasonsLoading.set(false);
      }
    }
  }

  /**
   * Selects an active crop season and loads its detail and harvest records, or clears the selection.
   * @param id - Crop season identifier, or null to clear.
   * @param page - Optional record pagination restored with the selection.
   * @returns {Promise<void>} Resolves when season detail and records settle.
   */
  async selectSeason(id: string | null, page?: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._selectedSeasonId.set(id);
    this._seasonDetail.set(null);
    this._seasonDetailError.set(null);
    this._records.set([]);
    this._recordsError.set(null);
    this._totalCount.set(0);
    this._grades.set([]);
    this._gradesError.set(null);
    this._notice.set(null);
    this._pageIndex.set(page?.pageIndex ?? 0);
    if (page && isPageSize(page.pageSize)) this._pageSize.set(page.pageSize);

    if (id === null) {
      this.detailToken++;
      this.recordsToken++;
      this.gradesToken++;
      this._seasonDetailLoading.set(false);
      this._recordsLoading.set(false);
      this._gradesLoading.set(false);
      return;
    }

    if (this._orchardState() !== 'loading') await this.reloadSeason();
  }

  /**
   * Concurrently reloads the detail and harvest records for the currently selected crop season.
   * @returns {Promise<void>} Resolves when both requests settle.
   */
  async reloadSeason(): Promise<void> {
    await Promise.all([this.loadSeasonDetail(), this.loadRecords()]);
  }

  /**
   * Loads the details of the selected crop season, then triggers harvest grades loading.
   * @returns {Promise<void>} Resolves when season detail and grades loading settle.
   */
  async loadSeasonDetail(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.detailToken;
    const seasonId = this._selectedSeasonId();
    if (!seasonId) {
      this._seasonDetailLoading.set(false);
      return;
    }
    this._seasonDetailLoading.set(true);
    this._seasonDetailError.set(null);

    try {
      const dto = await this.api.invoke(cropSeasonsGetById, { id: seasonId });
      if (token !== this.detailToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const detail = toSeasonDetail(dto);
      if (!detail) {
        this._seasonDetailError.set(parseHarvestRecordError(undefined));
      } else {
        this._seasonDetail.set(detail);
        await this.loadGrades();
      }
    } catch (err: unknown) {
      if (token !== this.detailToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind === 'discarded') {
        return;
      }
      if (parsed.kind === 'seasonNotFound') {
        await this.handleSeasonGone(parsed);
      } else {
        this._seasonDetailError.set(parsed);
      }
    } finally {
      if (token === this.detailToken && epoch === this.authService.sessionEpoch()) {
        this._seasonDetailLoading.set(false);
      }
    }
  }

  /**
   * Loads a paginated list of harvest records for the currently selected season.
   * @returns {Promise<void>} Resolves when records list request settles.
   */
  async loadRecords(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.recordsToken;
    const cropSeasonId = this._selectedSeasonId();
    if (!cropSeasonId) {
      this._recordsLoading.set(false);
      return;
    }
    this._recordsLoading.set(true);
    this._recordsError.set(null);
    let reloadLastPage = false;

    try {
      const response = await this.api.invoke(harvestRecordsGetList, {
        cropSeasonId,
        pageNumber: this._pageIndex() + 1,
        pageSize: this._pageSize(),
      });

      if (token !== this.recordsToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }

      this._records.set(response.items);
      this._totalCount.set(response.metadata.totalCount);

      const lastPage = Math.max(0, Math.ceil(response.metadata.totalCount / this._pageSize()) - 1);
      if (response.items.length === 0 && this._pageIndex() > lastPage) {
        this._pageIndex.set(lastPage);
        reloadLastPage = true;
      }
    } catch (err: unknown) {
      if (token !== this.recordsToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind === 'discarded') {
        return;
      }
      if (parsed.kind === 'seasonNotFound') {
        await this.handleSeasonGone(parsed);
      } else if (
        parsed.errorCode === 'Common.PageNumber.OutOfRange' ||
        parsed.errorCode === 'Common.PageSize.OutOfRange'
      ) {
        this._pageIndex.set(0);
        this._pageSize.set(DEFAULT_PAGE_SIZE);
        this._recordsError.set(parsed);
      } else {
        this._recordsError.set(parsed);
      }
    } finally {
      if (token === this.recordsToken && epoch === this.authService.sessionEpoch()) {
        this._recordsLoading.set(false);
      }
    }

    if (reloadLastPage) {
      await this.loadRecords();
    }
  }

  /**
   * Updates pagination parameters and requests the selected harvest records page.
   * @param event - Zero-based pagination change event.
   * @returns {Promise<void>} Resolves when record page request settles.
   */
  setPage(event: PageChangeEvent): Promise<void> {
    this.synchronizeSession();
    this._pageIndex.set(event.pageIndex);
    if (isPageSize(event.pageSize)) {
      this._pageSize.set(event.pageSize);
    }
    return this._orchardState() === 'loading' ? Promise.resolve() : this.loadRecords();
  }

  /**
   * Loads active harvest grades for the selected season's variety.
   * @returns {Promise<void>} Resolves when grades query settles.
   */
  async loadGrades(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.gradesToken;
    const orchardId = this.context.orchardId();
    const varietyId = this._seasonDetail()?.varietyId;
    if (!orchardId || !varietyId) {
      this._gradesLoading.set(false);
      return;
    }
    this._gradesLoading.set(true);
    this._gradesError.set(null);

    try {
      const response = await this.api.invoke(harvestGradesGetList, {
        orchardId,
        varietyId,
        status: 'Active',
      });
      if (token !== this.gradesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._grades.set(response);
    } catch (err: unknown) {
      if (token !== this.gradesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind !== 'discarded') {
        this._gradesError.set(parsed);
      }
    } finally {
      if (token === this.gradesToken && epoch === this.authService.sessionEpoch()) {
        this._gradesLoading.set(false);
      }
    }
  }

  /**
   * Loads the active measurement units from the catalog.
   * @returns {Promise<void>} Resolves when units query settles.
   */
  async loadUnits(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.unitsToken;
    this._unitsLoading.set(true);
    this._unitsError.set(null);

    try {
      const response = await this.api.invoke(unitsGetPaged, {
        PageNumber: 1,
        PageSize: HARVEST_UNIT_PAGE_SIZE,
        Status: 'Active',
      });
      if (token !== this.unitsToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._unitDtos.set(response.items);
      this._unitsLoaded.set(true);
      this._unitsError.set(null);
    } catch (err: unknown) {
      if (token !== this.unitsToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind !== 'discarded') {
        this._unitsError.set(parsed);
      }
    } finally {
      if (token === this.unitsToken && epoch === this.authService.sessionEpoch()) {
        this._unitsLoading.set(false);
      }
    }
  }

  /**
   * Clears the current table or page notice banner.
   */
  clearNotice(): void {
    this._notice.set(null);
  }

  /**
   * Creates a new harvest record and returns to the first page of records.
   * @param value - Validated form values for recording a harvest.
   * @param lines - Configured grade lines in presentation order.
   * @returns {Promise<HarvestRecordResult<RecordHarvestResponseDto>>} Created record and any PHI warning, or parsed error.
   */
  create(
    value: HarvestRecordFormValue,
    lines: readonly HarvestGradeLine[],
  ): Promise<HarvestRecordResult<RecordHarvestResponseDto>> {
    const body = toRecordHarvestRequest(value, lines);
    return this.runMutation(
      { seasonClosed: false, sentGradeIds: sentGradeIds(body) },
      (cropSeasonId) => this.api.invoke(harvestRecordsCreate, { cropSeasonId, body }),
      async () => {
        this._notice.set(null);
        this._pageIndex.set(0);
        await this.loadRecords();
      },
    );
  }

  /**
   * Corrects an existing harvest record with reason and reloads the current page.
   * @param record - Target harvest record being corrected.
   * @param value - Validated form values including correction reason.
   * @param lines - Configured grade lines in presentation order.
   * @returns {Promise<HarvestRecordResult<void>>} Success indicator or parsed error.
   */
  correct(
    record: HarvestRecordDto,
    value: HarvestRecordFormValue,
    lines: readonly HarvestGradeLine[],
  ): Promise<HarvestRecordResult<void>> {
    const body = toCorrectHarvestRecordRequest(value, lines, record.rowVersion);
    return this.runMutation(
      { seasonClosed: this.isSeasonClosed(), sentGradeIds: sentGradeIds(body) },
      async (cropSeasonId) => {
        await this.api.invoke(harvestRecordsCorrect, {
          cropSeasonId,
          harvestRecordId: record.id,
          body,
        });
      },
      async () => {
        this._notice.set(null);
        const [, refreshed] = await Promise.all([
          this.loadRecords(),
          this.refreshRecord(record.id),
        ]);
        if (refreshed.ok && this._selectedSeasonId() === refreshed.value.cropSeasonId) {
          this._records.update((records) =>
            records.map((item) => (item.id === record.id ? refreshed.value : item)),
          );
        }
      },
    );
  }

  /**
   * Refreshes a single harvest record from the server, or flags disappearance if not found.
   * @param recordId - Harvest record identifier.
   * @returns {Promise<HarvestRecordResult<HarvestRecordDto>>} Fresh record DTO or parsed error.
   */
  async refreshRecord(recordId: string): Promise<HarvestRecordResult<HarvestRecordDto>> {
    const epoch = this.synchronizeSession();
    const cropSeasonId = this._selectedSeasonId();
    if (!cropSeasonId) {
      return {
        ok: false,
        error: parseHarvestRecordError({ name: 'SessionDiscardedError' }),
      };
    }

    try {
      const value = await this.api.invoke(harvestRecordsGetById, {
        cropSeasonId,
        harvestRecordId: recordId,
      });
      if (epoch !== this.authService.sessionEpoch() || cropSeasonId !== this._selectedSeasonId()) {
        return {
          ok: false,
          error: parseHarvestRecordError({ name: 'SessionDiscardedError' }),
        };
      }
      return { ok: true, value };
    } catch (err: unknown) {
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: parseHarvestRecordError({ name: 'SessionDiscardedError' }),
        };
      }
      const parsed = parseHarvestRecordError(err);
      if (parsed.kind === 'recordNotFound') {
        this._notice.set(parsed);
        await this.loadRecords();
      } else if (parsed.kind === 'seasonNotFound') {
        await this.handleSeasonGone(parsed);
      }
      return { ok: false, error: parsed };
    }
  }

  /**
   * Executes a mutation operation, managing saving indicators and post-mutation error handling.
   * @param options - Error parse options (e.g. sentGradeIds, seasonClosed).
   * @param operation - Dispatched API mutation callback.
   * @param onSuccess - Post-success callback (e.g. page reset and reloading).
   * @returns {Promise<HarvestRecordResult<T>>} Mutation payload or parsed failure.
   */
  private async runMutation<T>(
    options: HarvestErrorParseOptions,
    operation: (cropSeasonId: string) => Promise<T>,
    onSuccess: () => Promise<void>,
  ): Promise<HarvestRecordResult<T>> {
    const epoch = this.synchronizeSession();
    const cropSeasonId = this._selectedSeasonId();
    if (!cropSeasonId) {
      return {
        ok: false,
        error: parseHarvestRecordError({ name: 'SessionDiscardedError' }),
      };
    }

    this.pendingMutations++;
    this._saving.set(true);

    try {
      const value = await operation(cropSeasonId);
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: parseHarvestRecordError({ name: 'SessionDiscardedError' }),
        };
      }
      await onSuccess();
      return { ok: true, value };
    } catch (err: unknown) {
      const isDiscardedSession = epoch !== this.authService.sessionEpoch();
      const parsed = parseHarvestRecordError(
        isDiscardedSession ? { name: 'SessionDiscardedError' } : err,
        options,
      );
      if (!isDiscardedSession) {
        await this.applyMutationError(parsed);
      }
      return {
        ok: false,
        error: parsed,
        ownsScope: () =>
          this.authService.sessionEpoch() === epoch && this._selectedSeasonId() === cropSeasonId,
        ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
      };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
      }
    }
  }

  /**
   * Applies classified error outcomes to banners, notices, and reload flows.
   * @param parsed - Structured harvest record error.
   * @returns {Promise<void>} Resolves when associated reloads or state updates complete.
   */
  private async applyMutationError(parsed: ParsedHarvestRecordError): Promise<void> {
    switch (parsed.kind) {
      case 'seasonClosed':
        this._notice.set(parsed);
        await this.reloadSeason();
        break;
      case 'seasonNotFound':
        await this.handleSeasonGone(parsed);
        break;
      case 'recordNotFound':
        this._notice.set(parsed);
        await this.loadRecords();
        break;
      case 'concurrency':
        await this.loadRecords();
        break;
      case 'unitInactive':
      case 'unitNotFound':
        await this.loadUnits();
        break;
      case 'gradesChanged':
        await this.loadGrades();
        break;
      case 'validation':
      case 'forbidden':
      case 'network':
      case 'unknown':
      case 'discarded':
        break;
    }
  }

  /**
   * Resets season detail, records, grades, pagination and increments tokens.
   */
  private clearSelection(): void {
    this._selectedSeasonId.set(null);
    this._seasonDetail.set(null);
    this._seasonDetailError.set(null);
    this._records.set([]);
    this._recordsError.set(null);
    this._totalCount.set(0);
    this._grades.set([]);
    this._gradesError.set(null);
    this._pageIndex.set(0);
    this.detailToken++;
    this.recordsToken++;
    this.gradesToken++;
    this._seasonDetailLoading.set(false);
    this._recordsLoading.set(false);
    this._gradesLoading.set(false);
  }

  /**
   * Handles disappearance of the selected season by displaying a notice, clearing selection, and reloading seasons.
   * @param parsed - Season not found error.
   * @returns {Promise<void>} Resolves when seasons list is reloaded.
   */
  private async handleSeasonGone(parsed: ParsedHarvestRecordError): Promise<void> {
    this._notice.set(parsed);
    this.clearSelection();
    await this.loadSeasons();
  }
}
