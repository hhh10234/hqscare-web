import { HttpContext } from '@angular/common/http';
import {
  inventoryItemsCorrectReceiptPrice,
  InventoryItemsCorrectReceiptPrice$Params,
} from '@api/fn/inventory-items/inventory-items-correct-receipt-price';
import { InventoryMovementResponse } from '@api/models/inventory-movement-response';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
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

export const RECEIPT_REFRESH = new InjectionToken<(id: string) => void>('Receipt refresh');

/** Loads one item's movement history for the movement history dialog; provided per dialog instance. */
@Injectable()
export class InventoryMovementService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly context = inject(OrchardContextService);
  private token = 0;
  private readonly epoch = this.authService.sessionEpoch();
  private readonly movements = signal(new Map<string, InventoryMovementResponse>());
  private readonly correctedIds = signal(new Set<string>());
  readonly corrected = this.correctedIds.asReadonly();

  /**
   * Resolves the original source reference for the displayed movement.
   * @param id - Movement identifier.
   * @returns {InventoryMovementResponse | undefined} Current page record.
   */
  movement(id: string): InventoryMovementResponse | undefined {
    return this.movements().get(id);
  }

  /**
   * Restricts price changes to the current orchard owner.
   * @param orchardId - Orchard from the selected inventory item.
   * @returns {boolean} Whether the original session is active.
   */
  owns(orchardId: string): boolean {
    return (
      this.authService.sessionEpoch() === this.epoch &&
      this.authService.sessionState() === 'authenticated' &&
      this.authService.currentRole() === 'OrchardOwner' &&
      this.context.orchardId() === orchardId
    );
  }

  /**
   * Appends a cost correction without issuing any quantity movements.
   * @param params - Original movement, item version and replacement price.
   * @returns {Promise<void>} Settles after the atomic correction.
   */
  correctPrice(params: InventoryItemsCorrectReceiptPrice$Params): Promise<void> {
    return this.api.invoke(
      inventoryItemsCorrectReceiptPrice,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }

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
      if (this.context.orchardId() !== orchardId) return;
      this.movements.set(new Map(response.items.map((movement) => [movement.id, movement])));
      const corrected = new Set(this.correctedIds());
      for (const movement of response.items) {
        if (movement.movementType === 'ReceiptCorrection' && movement.sourceReferenceId) {
          corrected.add(movement.sourceReferenceId);
        }
      }
      this.correctedIds.set(corrected);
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
    this.movements.set(new Map());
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
