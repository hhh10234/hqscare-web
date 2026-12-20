import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '@api/api';
import { inventoryItemsGetMovements } from '@api/fn/inventory-items/inventory-items-get-movements';
import { AuthService } from '@core/auth/auth.service';
import {
  MovementDateRange,
  MovementField,
  MovementRow,
  ParsedMovementHistoryError,
} from '../models/inventory-movement.model';
import { parseMovementHistoryError } from '../utils/inventory-movement-error.util';
import {
  buildMovementsQuery,
  toMovementRow,
  validateDateRange,
} from '../utils/inventory-movement.util';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

/** Loads one item's movement history for the movement history dialog; provided per dialog instance. */
@Injectable()
export class InventoryMovementService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private token = 0;

  private readonly _rows = signal<MovementRow[]>([]);
  private readonly _totalCount = signal(0);
  private readonly _pageIndex = signal(0);
  private readonly _appliedRange = signal<MovementDateRange>({ fromDate: null, toDate: null });
  private readonly _loading = signal(false);
  private readonly _loaded = signal(false);
  private readonly _fieldErrors = signal<Partial<Record<MovementField, string>>>({});
  private readonly _error = signal<ParsedMovementHistoryError | null>(null);
  private readonly _gone = signal<'item' | 'orchard' | null>(null);

  readonly rows = this._rows.asReadonly();
  readonly totalCount = this._totalCount.asReadonly();
  readonly pageIndex = this._pageIndex.asReadonly();
  readonly appliedRange = this._appliedRange.asReadonly();
  readonly loading = this._loading.asReadonly();
  /** True after at least one successful load since the last reset. */
  readonly loaded = this._loaded.asReadonly();
  readonly fieldErrors = this._fieldErrors.asReadonly();
  /** Non-field failure to show in the dialog error block; null when none. */
  readonly error = this._error.asReadonly();
  /** Set when the item or orchard no longer exists (404); the dialog closes and the drawer reloads. */
  readonly gone = this._gone.asReadonly();
  /** Whether the last successful load used a date filter. */
  readonly filtered = computed(() => {
    const range = this._appliedRange();
    return range.fromDate !== null || range.toDate !== null;
  });

  /**
   * Loads inventory movements for a specified item, date range, and pagination page.
   * Validates date parameters before issuing an HTTP request and coordinates request tokens.
   * @param itemId - Unique identifier of the inventory item.
   * @param range - Date range filter for movements.
   * @param pageIndex - Zero-based page index to retrieve.
   * @returns {Promise<void>} Resolves when the load completes or is discarded.
   */
  async load(itemId: string, range: MovementDateRange, pageIndex: number): Promise<void> {
    const invalid = validateDateRange(range);
    if (invalid) {
      const errors: Partial<Record<MovementField, string>> = {};
      errors[invalid.field] = invalid.message;
      this._fieldErrors.set(errors);
      return;
    }

    const orchardId = this.context.orchardId();
    if (!orchardId) {
      this._error.set({ kind: 'unknown', status: 0, fieldErrors: {}, formError: null });
      return;
    }

    const token = ++this.token;
    const epoch = this.authService.sessionEpoch();
    this._loading.set(true);
    this._fieldErrors.set({});
    this._error.set(null);

    try {
      const response = await this.api.invoke(
        inventoryItemsGetMovements,
        buildMovementsQuery(orchardId, itemId, range, pageIndex),
      );
      if (!this.isCurrent(token, epoch)) {
        return;
      }
      this._rows.set(response.items.map(toMovementRow));
      this._totalCount.set(response.metadata.totalCount);
      this._pageIndex.set(pageIndex);
      this._appliedRange.set({ ...range });
      this._loaded.set(true);
    } catch (err: unknown) {
      if (!this.isCurrent(token, epoch)) {
        return;
      }
      const parsed = parseMovementHistoryError(err);
      if (parsed.kind === 'discarded') {
        return;
      }
      if (parsed.kind === 'notFound') {
        this._gone.set('item');
      } else if (parsed.kind === 'orchardNotFound') {
        this._gone.set('orchard');
      } else if (parsed.kind === 'validation' && Object.keys(parsed.fieldErrors).length > 0) {
        this._fieldErrors.set(parsed.fieldErrors);
        if (parsed.formError !== null) {
          this._error.set(parsed);
        }
      } else {
        this._error.set(parsed);
      }
    } finally {
      if (this.isCurrent(token, epoch)) {
        this._loading.set(false);
      }
    }
  }

  /**
   * Resets all movement state signals to their initial values and cancels in-flight responses.
   * @returns {void}
   */
  reset(): void {
    this.token++;
    this._rows.set([]);
    this._totalCount.set(0);
    this._pageIndex.set(0);
    this._appliedRange.set({ fromDate: null, toDate: null });
    this._loading.set(false);
    this._loaded.set(false);
    this._fieldErrors.set({});
    this._error.set(null);
    this._gone.set(null);
  }

  /**
   * Verifies whether an in-flight operation matches the current request token and active session epoch.
   * @param token - Operation token captured when the request started.
   * @param epoch - Session epoch captured when the request started.
   * @returns {boolean} True if the operation is still active and valid.
   */
  private isCurrent(token: number, epoch: number): boolean {
    return token === this.token && epoch === this.authService.sessionEpoch();
  }
}
