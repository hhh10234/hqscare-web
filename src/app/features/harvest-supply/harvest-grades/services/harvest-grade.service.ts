import { HandledHttpError } from '@core/http/utils/http-error.util';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { harvestGradesCreate } from '@api/fn/harvest-grades/harvest-grades-create';
import { harvestGradesDelete } from '@api/fn/harvest-grades/harvest-grades-delete';
import { harvestGradesGetList } from '@api/fn/harvest-grades/harvest-grades-get-list';
import { harvestGradesRetire } from '@api/fn/harvest-grades/harvest-grades-retire';
import { harvestGradesUpdate } from '@api/fn/harvest-grades/harvest-grades-update';
import { varietiesGetPaged } from '@api/fn/varieties/varieties-get-paged';
import { HarvestGradeResponse as HarvestGradeDto } from '@api/models/harvest-grade-response';
import { VarietyResponse as VarietyDto } from '@api/models/variety-response';
import { AuthService } from '@core/auth/auth.service';
import {
  HARVEST_GRADE_VARIETY_MAX_PAGES,
  HARVEST_GRADE_VARIETY_PAGE_SIZE,
} from '../constants/harvest-grade.constants';
import {
  HarvestGradeFormValue,
  HarvestGradeResult,
  HarvestGradeStatusFilter,
  ParsedHarvestGradeError,
  VarietyOption,
} from '../models/harvest-grade.model';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import { parseHarvestGradeError } from '../utils/harvest-grade-error.util';
import {
  canCreateGrade,
  filterGradesByStatus,
  toCreateHarvestGradeRequest,
  toUpdateHarvestGradeRequest,
  toVarietyOptions,
} from '../utils/harvest-grade.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/** Manages harvest grade configurations and variety selections within the current owner session. */
@Injectable({ providedIn: 'root' })
export class HarvestGradeService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private activeEpoch = this.authService.sessionEpoch();
  private contextToken = 0;
  private varietiesToken = 0;
  private gradesToken = 0;
  private pendingMutations = 0;

  private readonly _varieties = signal<VarietyOption[]>([]);
  private readonly _varietiesLoading = signal(false);
  private readonly _varietiesError = signal<ParsedHarvestGradeError | null>(null);
  private readonly _varietiesTruncated = signal(false);
  private readonly _selectedVarietyId = signal<string | null>(null);
  private readonly _grades = signal<HarvestGradeDto[]>([]);
  private readonly _gradesLoading = signal(false);
  private readonly _gradesError = signal<ParsedHarvestGradeError | null>(null);
  private readonly _statusFilter = signal<HarvestGradeStatusFilter>('All');
  private readonly _notice = signal<ParsedHarvestGradeError | null>(null);
  private readonly _orchardState = signal<InventoryOrchardState>('idle');
  private readonly _saving = signal(false);
  private readonly _busyGradeId = signal<string | null>(null);

  readonly varieties = this._varieties.asReadonly();
  readonly varietiesLoading = this._varietiesLoading.asReadonly();
  readonly varietiesError = this._varietiesError.asReadonly();
  readonly varietiesTruncated = this._varietiesTruncated.asReadonly();
  readonly selectedVarietyId = this._selectedVarietyId.asReadonly();
  readonly grades = this._grades.asReadonly();
  readonly gradesLoading = this._gradesLoading.asReadonly();
  readonly gradesError = this._gradesError.asReadonly();
  readonly statusFilter = this._statusFilter.asReadonly();
  readonly notice = this._notice.asReadonly();
  readonly orchardState = this._orchardState.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly busyGradeId = this._busyGradeId.asReadonly();

  readonly selectedVariety = computed(
    () => this._varieties().find((v) => v.id === this._selectedVarietyId()) ?? null,
  );
  readonly visibleGrades = computed(() =>
    filterGradesByStatus(this._grades(), this._statusFilter()),
  );
  readonly canCreate = computed(
    () =>
      !this._gradesLoading() &&
      this._gradesError() === null &&
      canCreateGrade(this._grades(), this.selectedVariety()),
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
      this.varietiesToken++;
      this.gradesToken++;
      this.pendingMutations = 0;
      this._varieties.set([]);
      this._varietiesLoading.set(false);
      this._varietiesError.set(null);
      this._varietiesTruncated.set(false);
      this._selectedVarietyId.set(null);
      this._grades.set([]);
      this._gradesLoading.set(false);
      this._gradesError.set(null);
      this._statusFilter.set('All');
      this._notice.set(null);
      this._orchardState.set('idle');
      this._saving.set(false);
      this._busyGradeId.set(null);
    }
    return epoch;
  }

  /**
   * Initializes the owner context and loads variety options for the dropdown.
   * @param id - Optional selection restored from the active route.
   * @returns {Promise<void>} Resolves when context and variety loading settle.
   */
  init(id?: string | null): Promise<void> {
    return this.initializeContext(false, id);
  }

  /**
   * Retries context initialization after a failure and refreshes varieties.
   * @returns {Promise<void>} Resolves when context retry and variety loading settle.
   */
  retryContext(): Promise<void> {
    return this.initializeContext(true);
  }

  /**
   * Coordinates context initialization with session guards and loads initial variety data.
   * @param retry - Whether to force a retry of context initialization.
   * @param id - Optional selection restored from the active route.
   * @returns {Promise<void>} Resolves when initialization settles.
   */
  private async initializeContext(retry: boolean, id?: string | null): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.contextToken;
    this._orchardState.set('loading');
    if (id !== undefined) void this.selectVariety(id);
    const data = await (retry ? this.context.retry() : this.context.ensureInitialized());
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return;
    }
    if (!data) {
      this._orchardState.set(this.context.isNoOrchard() ? 'noOrchard' : 'error');
      return;
    }
    await this.loadVarieties();
    if (epoch !== this.authService.sessionEpoch() || token !== this.contextToken) {
      return;
    }
    this._orchardState.set('ready');
    if (this._selectedVarietyId() !== null) {
      await this.loadGrades();
    }
  }

  /**
   * Loads all paginated varieties up to the page limit without filtering by status.
   * @returns {Promise<void>} Resolves when variety paging completes or errors.
   */
  async loadVarieties(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.varietiesToken;
    this._varietiesLoading.set(true);
    this._varietiesError.set(null);

    const allItems: VarietyDto[] = [];
    let hasNext = false;

    try {
      for (let pageNumber = 1; pageNumber <= HARVEST_GRADE_VARIETY_MAX_PAGES; pageNumber++) {
        const response = await this.api.invoke(varietiesGetPaged, {
          PageNumber: pageNumber,
          PageSize: HARVEST_GRADE_VARIETY_PAGE_SIZE,
        });

        if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
          return;
        }

        allItems.push(...response.items);
        hasNext = response.metadata.hasNextPage;
        if (!hasNext) {
          break;
        }
      }

      this._varietiesTruncated.set(hasNext);
      const options = toVarietyOptions(allItems);
      this._varieties.set(options);

      const currentSelectedId = this._selectedVarietyId();
      if (currentSelectedId !== null && !options.some((v) => v.id === currentSelectedId)) {
        this.clearSelection();
      }
    } catch (err: unknown) {
      if (token !== this.varietiesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestGradeError(err);
      if (parsed.kind !== 'discarded') {
        this._varietiesError.set(parsed);
      }
    } finally {
      if (token === this.varietiesToken && epoch === this.authService.sessionEpoch()) {
        this._varietiesLoading.set(false);
      }
    }
  }

  /**
   * Sets the active variety and triggers grade loading for the selection.
   * @param id - Identifier of the selected variety, or null to clear selection.
   * @returns {Promise<void>} Resolves when grades are loaded or selection is cleared.
   */
  async selectVariety(id: string | null): Promise<void> {
    this.synchronizeSession();
    this._selectedVarietyId.set(id);
    this._grades.set([]);
    this._gradesError.set(null);
    this._notice.set(null);
    if (id === null) {
      this.gradesToken++;
      this._gradesLoading.set(false);
      return;
    }
    if (this._orchardState() !== 'loading') await this.loadGrades();
  }

  /**
   * Updates the client-side status filter without triggering an API request.
   * @param filter - Desired harvest grade status filter.
   */
  setStatusFilter(filter: HarvestGradeStatusFilter): void {
    this._statusFilter.set(filter);
  }

  /**
   * Clears the current table notice banner.
   */
  clearNotice(): void {
    this._notice.set(null);
  }

  /**
   * Loads all harvest grades for the active orchard and selected variety without status filtering.
   * @returns {Promise<void>} Resolves when grade loading succeeds or fails.
   */
  async loadGrades(): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.gradesToken;
    const orchardId = this.context.orchardId();
    const varietyId = this._selectedVarietyId();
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
      });
      if (token !== this.gradesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      this._orchardState.set('ready');
      this._grades.set(response);
    } catch (err: unknown) {
      if (token !== this.gradesToken || epoch !== this.authService.sessionEpoch()) {
        return;
      }
      const parsed = parseHarvestGradeError(err);
      if (parsed.kind === 'discarded') {
        return;
      }
      if (parsed.kind === 'orchardNotFound') {
        this._orchardState.set('orchardNotFound');
      } else if (parsed.kind === 'varietyNotFound') {
        this._notice.set(parsed);
        await this.handleVarietyGone();
      } else {
        this._gradesError.set(parsed);
      }
    } finally {
      if (token === this.gradesToken && epoch === this.authService.sessionEpoch()) {
        this._gradesLoading.set(false);
      }
    }
  }

  /**
   * Creates a new harvest grade for the selected variety and reloads the grade list.
   * @param value - Validated form values for the new grade.
   * @returns {Promise<HarvestGradeResult<string>>} Newly created grade identifier or parsed error.
   */
  create(value: HarvestGradeFormValue): Promise<HarvestGradeResult<string>> {
    return this.runMutation(null, false, async (orchardId, varietyId) => {
      const res = await this.api.invoke(harvestGradesCreate, {
        orchardId,
        varietyId,
        body: toCreateHarvestGradeRequest(value),
      });
      return res.id;
    });
  }

  /**
   * Updates an existing harvest grade and reloads the grade list.
   * @param grade - Target grade DTO being updated.
   * @param value - Validated updated form values.
   * @returns {Promise<HarvestGradeResult<void>>} Success indicator or parsed error.
   */
  update(grade: HarvestGradeDto, value: HarvestGradeFormValue): Promise<HarvestGradeResult<void>> {
    return this.runMutation(grade.id, false, async (orchardId, varietyId) => {
      await this.api.invoke(harvestGradesUpdate, {
        orchardId,
        varietyId,
        gradeId: grade.id,
        body: toUpdateHarvestGradeRequest(value, grade.rowVersion),
      });
    });
  }

  /**
   * Retires an active harvest grade, preventing future harvest associations.
   * @param grade - Target grade DTO to retire.
   * @returns {Promise<HarvestGradeResult<void>>} Success indicator or parsed error.
   */
  retire(grade: HarvestGradeDto): Promise<HarvestGradeResult<void>> {
    return this.runMutation(grade.id, true, async (orchardId, varietyId) => {
      await this.api.invoke(harvestGradesRetire, {
        orchardId,
        varietyId,
        gradeId: grade.id,
        body: { rowVersion: grade.rowVersion },
      });
    });
  }

  /**
   * Permanently deletes an unreferenced harvest grade.
   * @param grade - Target grade DTO to delete.
   * @returns {Promise<HarvestGradeResult<void>>} Success indicator or parsed error.
   */
  remove(grade: HarvestGradeDto): Promise<HarvestGradeResult<void>> {
    return this.runMutation(grade.id, true, async (orchardId, varietyId) => {
      await this.api.invoke(harvestGradesDelete, {
        orchardId,
        varietyId,
        gradeId: grade.id,
        rowVersion: grade.rowVersion,
      });
    });
  }

  /**
   * Executes a mutation operation, managing saving indicators, busy grade locks, and reloads.
   * @param gradeId - Identifier of the affected grade, or null for creations.
   * @param noticeGeneralErrors - Whether unclassified or general errors should be routed to notice banner.
   * @param operation - Invocation callback dispatching the API mutation.
   * @returns {Promise<HarvestGradeResult<T>>} Outcome containing result payload or parsed failure.
   */
  private async runMutation<T>(
    gradeId: string | null,
    noticeGeneralErrors: boolean,
    operation: (orchardId: string, varietyId: string) => Promise<T>,
  ): Promise<HarvestGradeResult<T>> {
    const epoch = this.synchronizeSession();
    const orchardId = this.context.orchardId();
    const varietyId = this._selectedVarietyId();
    if (!orchardId || !varietyId) {
      return {
        ok: false,
        error: parseHarvestGradeError({ name: 'SessionDiscardedError' }),
      };
    }

    this.pendingMutations++;
    this._saving.set(true);
    this._busyGradeId.set(gradeId);

    try {
      const value = await operation(orchardId, varietyId);
      if (epoch !== this.authService.sessionEpoch()) {
        return {
          ok: false,
          error: parseHarvestGradeError({ name: 'SessionDiscardedError' }),
        };
      }
      this._notice.set(null);
      await this.loadGrades();
      return { ok: true, value };
    } catch (err: unknown) {
      const isDiscardedSession = epoch !== this.authService.sessionEpoch();
      const parsed = parseHarvestGradeError(
        isDiscardedSession ? { name: 'SessionDiscardedError' } : err,
      );
      if (!isDiscardedSession) {
        await this.applyMutationError(parsed, noticeGeneralErrors);
      }
      return {
        ok: false,
        error: parsed,
        ownsScope: () =>
          this.authService.sessionEpoch() === epoch &&
          this.context.orchardId() === orchardId &&
          this._selectedVarietyId() === varietyId,
        ...(err instanceof HandledHttpError ? { globallyHandled: true } : {}),
      };
    } finally {
      if (epoch === this.authService.sessionEpoch()) {
        this.pendingMutations--;
        this._saving.set(this.pendingMutations > 0);
        if (this._busyGradeId() === gradeId) {
          this._busyGradeId.set(null);
        }
      }
    }
  }

  /**
   * Applies classified error outcomes to banners, selections, and grade/variety reload flows.
   * @param parsed - Structured harvest grade error.
   * @param noticeGeneralErrors - Whether general and network errors populate the table notice banner.
   * @returns {Promise<void>} Resolves when associated reloads or state updates complete.
   */
  private async applyMutationError(
    parsed: ParsedHarvestGradeError,
    noticeGeneralErrors: boolean,
  ): Promise<void> {
    switch (parsed.kind) {
      case 'orchardNotFound':
        this._orchardState.set('orchardNotFound');
        break;
      case 'varietyNotFound':
        this._notice.set(parsed);
        await this.handleVarietyGone();
        break;
      case 'varietyInactive':
        this._notice.set(parsed);
        await this.loadVarieties();
        await this.loadGrades();
        break;
      case 'limitExceeded':
      case 'concurrency':
      case 'gradeNotFound':
      case 'alreadyRetired':
      case 'cannotDeleteReferenced':
        this._notice.set(parsed);
        await this.loadGrades();
        break;
      case 'validation':
      case 'forbidden':
      case 'network':
      case 'unknown':
        if (noticeGeneralErrors) {
          this._notice.set(parsed);
        }
        break;
      case 'duplicateName':
      case 'discarded':
        break;
    }
  }

  /**
   * Clears the current variety selection, grades, and related error states.
   */
  private clearSelection(): void {
    this._selectedVarietyId.set(null);
    this._grades.set([]);
    this._gradesError.set(null);
    this.gradesToken++;
    this._gradesLoading.set(false);
  }

  /**
   * Handles disappearance of the selected variety by clearing selection and refreshing varieties.
   * @returns {Promise<void>} Resolves when variety list is reloaded.
   */
  private async handleVarietyGone(): Promise<void> {
    this.clearSelection();
    await this.loadVarieties();
  }
}
