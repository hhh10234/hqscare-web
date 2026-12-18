import { effect, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { careTasksGetPaged } from '@api/fn/care-tasks/care-tasks-get-paged';
import { cropSeasonsGetPaged } from '@api/fn/crop-seasons/crop-seasons-get-paged';
import { orchardsGetAllZones } from '@api/fn/orchards/orchards-get-all-zones';
import { AuthService } from '@core/auth/auth.service';
import { EXPENSE_LOOKUP_PAGE_SIZE } from '../constants/operational-expense.constants';
import { ExpenseTargetOption } from '../models/operational-expense.model';
import {
  taskWindow,
  toCareTaskOptions,
  toCropSeasonOptions,
  toZoneOptions,
} from '../utils/operational-expense.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/** Loading state of one dropdown source. */
export interface ExpenseLookupState {
  readonly options: readonly ExpenseTargetOption[];
  readonly loading: boolean;
  readonly failed: boolean;
  readonly truncated: boolean;
  readonly loaded: boolean;
}

const EMPTY_LOOKUP: ExpenseLookupState = {
  options: [],
  loading: false,
  failed: false,
  truncated: false,
  loaded: false,
};

/** Provides dropdown options for zones, crop seasons, and care tasks within an orchard. */
@Injectable()
export class OperationalExpenseLookupService {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly context = inject(OrchardContextService);

  private readonly _zones = signal<ExpenseLookupState>(EMPTY_LOOKUP);
  private readonly _cropSeasons = signal<ExpenseLookupState>(EMPTY_LOOKUP);
  private readonly _careTasks = signal<ExpenseLookupState>(EMPTY_LOOKUP);

  readonly zones = this._zones.asReadonly();
  readonly cropSeasons = this._cropSeasons.asReadonly();
  readonly careTasks = this._careTasks.asReadonly();

  private zonesToken = 0;
  private seasonsToken = 0;
  private tasksToken = 0;
  private activeEpoch = this.auth.sessionEpoch();

  constructor() {
    effect(() => this.synchronizeSession());
  }

  /**
   * Clears lookup options and increments tokens when the session changes.
   * @returns {number} Current session epoch after synchronization.
   */
  private synchronizeSession(): number {
    const epoch = this.auth.sessionEpoch();
    if (epoch !== this.activeEpoch) {
      this.activeEpoch = epoch;
      this.zonesToken++;
      this.seasonsToken++;
      this.tasksToken++;
      this._zones.set(EMPTY_LOOKUP);
      this._cropSeasons.set(EMPTY_LOOKUP);
      this._careTasks.set(EMPTY_LOOKUP);
    }
    return epoch;
  }

  /**
   * Ensures orchard zones are loaded, fetching only if not yet loaded or in flight.
   * @returns {Promise<void>} Resolves when zones have settled.
   */
  ensureZones(): Promise<void> {
    this.synchronizeSession();
    if (this._zones().loaded || this._zones().loading) {
      return Promise.resolve();
    }
    return this.reloadZones();
  }

  /**
   * Fetches fresh zones from the API for the current orchard.
   * @returns {Promise<void>} Resolves when zone fetch completes or is discarded.
   */
  async reloadZones(): Promise<void> {
    const epoch = this.synchronizeSession();
    const orchardId = this.context.orchardId();
    if (!orchardId) return;

    const token = ++this.zonesToken;
    this._zones.set({ ...EMPTY_LOOKUP, loading: true });
    try {
      const res = await this.api.invoke(orchardsGetAllZones, { orchardId });
      if (epoch !== this.auth.sessionEpoch() || token !== this.zonesToken) return;
      this._zones.set({
        options: toZoneOptions(res.items),
        loading: false,
        failed: false,
        truncated: false,
        loaded: true,
      });
    } catch {
      if (epoch !== this.auth.sessionEpoch() || token !== this.zonesToken) return;
      this._zones.set({ ...EMPTY_LOOKUP, failed: true });
    }
  }

  /**
   * Ensures crop seasons are loaded, fetching only if not yet loaded or in flight.
   * @returns {Promise<void>} Resolves when crop seasons have settled.
   */
  ensureCropSeasons(): Promise<void> {
    this.synchronizeSession();
    if (this._cropSeasons().loaded || this._cropSeasons().loading) {
      return Promise.resolve();
    }
    return this.reloadCropSeasons();
  }

  /**
   * Fetches fresh crop seasons from the API for the current orchard.
   * @returns {Promise<void>} Resolves when crop seasons fetch completes or is discarded.
   */
  async reloadCropSeasons(): Promise<void> {
    const epoch = this.synchronizeSession();
    const orchardId = this.context.orchardId();
    if (!orchardId) return;

    const token = ++this.seasonsToken;
    this._cropSeasons.set({ ...EMPTY_LOOKUP, loading: true });
    try {
      const res = await this.api.invoke(cropSeasonsGetPaged, {
        memberOrchardId: orchardId,
        pageNumber: 1,
        pageSize: EXPENSE_LOOKUP_PAGE_SIZE,
      });
      if (epoch !== this.auth.sessionEpoch() || token !== this.seasonsToken) return;
      this._cropSeasons.set({
        options: toCropSeasonOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (epoch !== this.auth.sessionEpoch() || token !== this.seasonsToken) return;
      this._cropSeasons.set({ ...EMPTY_LOOKUP, failed: true });
    }
  }

  /**
   * Loads care tasks within a +/-30 calendar day window around the specified expense date.
   * @param expenseDate - Expense date string (yyyy-MM-dd) or null.
   * @returns {Promise<void>} Resolves when care tasks fetch completes or is discarded.
   */
  async loadCareTasks(expenseDate: string | null): Promise<void> {
    const epoch = this.synchronizeSession();
    const token = ++this.tasksToken;
    const orchardId = this.context.orchardId();
    if (!orchardId || expenseDate === null) {
      this._careTasks.set(EMPTY_LOOKUP);
      return;
    }
    const window = taskWindow(expenseDate);
    if (window === null) {
      this._careTasks.set(EMPTY_LOOKUP);
      return;
    }
    this._careTasks.set({ ...EMPTY_LOOKUP, loading: true });
    try {
      const res = await this.api.invoke(careTasksGetPaged, {
        memberOrchardId: orchardId,
        fromDate: window.fromDate,
        toDate: window.toDate,
        pageNumber: 1,
        pageSize: EXPENSE_LOOKUP_PAGE_SIZE,
      });
      if (epoch !== this.auth.sessionEpoch() || token !== this.tasksToken) return;
      this._careTasks.set({
        options: toCareTaskOptions(res.items),
        loading: false,
        failed: false,
        truncated: res.metadata.totalCount > res.items.length,
        loaded: true,
      });
    } catch {
      if (epoch !== this.auth.sessionEpoch() || token !== this.tasksToken) return;
      this._careTasks.set({ ...EMPTY_LOOKUP, failed: true });
    }
  }
}
