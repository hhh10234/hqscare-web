import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { catalogReadError } from '../utils/catalog-error.util';

/** Internal result of adapting a page, independent of the transport representation. */
export interface CropVarietyBatch<T> {
  readonly rows: readonly T[];
  readonly nextCursor?: string;
}

type LoadBatch<T> = (parentId: string, cursor: string | undefined) => Promise<CropVarietyBatch<T>>;

export interface CropVarietyGroup<T> {
  readonly rows: readonly T[];
  readonly loading: boolean;
  readonly loaded: boolean;
  readonly canLoadMore: boolean;
  readonly error: FeatureError | null;
}

interface GroupState<T> extends CropVarietyGroup<T> {
  readonly nextCursor?: string;
  readonly usedCursors: ReadonlySet<string>;
  readonly rowIds: ReadonlySet<string>;
}

const initialGroup: GroupState<never> = {
  rows: [],
  loading: false,
  loaded: false,
  canLoadMore: false,
  error: null,
  usedCursors: new Set<string>(),
  rowIds: new Set<string>(),
};

/** Owns the independently loaded groups within one applied filter context. */
export class CropVarietyPages<T extends { id: string }> {
  private readonly groups = signal<ReadonlyMap<string, GroupState<T>>>(new Map());
  private filterKey: string | undefined;
  private disposed = false;

  /**
   * Drops expired data and pending results when the applied filters change.
   * @param filterKey - Identity of the normalized filters, excluding parent pagination.
   */
  setFilter(filterKey: string): void {
    if (filterKey === this.filterKey || this.disposed) return;
    this.filterKey = filterKey;
    this.groups.set(new Map());
  }

  /**
   * Reads reactive display state for a single parent, including before its first load.
   * @param parentId - Parent fruit-type identifier.
   * @returns {CropVarietyGroup<T>} Current group state.
   */
  group(parentId: string): CropVarietyGroup<T> {
    return this.groups().get(parentId) ?? initialGroup;
  }

  /**
   * Loads an unopened group once. Reopening a group keeps its valid rows and retry state.
   * @param parentId - Parent fruit-type identifier.
   * @param fetch - Catalog adapter for the current filters.
   * @returns {Promise<void>} Settlement of the initial load, if needed.
   */
  async open(parentId: string, fetch: LoadBatch<T>): Promise<void> {
    if (!this.groups().has(parentId)) await this.loadMore(parentId, fetch);
  }

  /**
   * Loads the next batch or retries a failed batch, starting over when its continuation was rejected.
   * Concurrent triggers share the pending load.
   * @param parentId - Parent fruit-type identifier.
   * @param fetch - Catalog adapter for the current filters.
   * @returns {Promise<void>} Settlement of the request started by this trigger.
   */
  async loadMore(parentId: string, fetch: LoadBatch<T>): Promise<void> {
    const current = this.groups().get(parentId) ?? initialGroup;
    if (this.disposed || current.loading || (current.loaded && !current.canLoadMore)) return;

    const request = { ...current, loading: true, error: null };
    this.update(parentId, request);

    try {
      const result = await fetch(parentId, request.nextCursor);
      if (this.groups().get(parentId) !== request) return;

      const rowIds = new Set(request.rowIds);
      const newRows = result.rows.filter((row) => {
        if (rowIds.has(row.id)) return false;
        rowIds.add(row.id);
        return true;
      });
      const usedCursors = new Set(request.usedCursors);
      if (request.nextCursor !== undefined) usedCursors.add(request.nextCursor);
      const nextCursor = result.nextCursor;
      this.update(parentId, {
        rows: [...request.rows, ...newRows],
        loading: false,
        loaded: true,
        error: null,
        canLoadMore: nextCursor !== undefined && !usedCursors.has(nextCursor),
        nextCursor,
        usedCursors,
        rowIds,
      });
    } catch (error: unknown) {
      if (this.groups().get(parentId) === request) {
        const rejectedCursor =
          request.nextCursor !== undefined &&
          error instanceof HttpErrorResponse &&
          error.status === 400 &&
          extractProblemDetails(error)?.validationErrors?.some(
            (item) => item.code === API_ERROR_CODES.CropCatalog_Cursor_InvalidValue,
          );
        this.update(parentId, {
          ...(rejectedCursor ? initialGroup : request),
          loading: false,
          error: catalogReadError(error),
        });
      }
    }
  }

  /**
   * Expires one group's data and any pending request. The caller may reopen a visible group.
   * @param parentId - Fruit type affected by a successful write.
   */
  invalidate(parentId: string): void {
    if (!this.groups().has(parentId)) return;
    this.groups.update((groups) => {
      const updated = new Map(groups);
      updated.delete(parentId);
      return updated;
    });
  }

  /** Drops the state and prevents background callbacks from starting or applying further loads. */
  dispose(): void {
    this.disposed = true;
    this.groups.set(new Map());
  }

  /**
   * Replaces one group's immutable snapshot and preserves all other snapshots.
   * @param parentId - Parent fruit-type identifier.
   * @param group - Replacement group state.
   */
  private update(parentId: string, group: GroupState<T>): void {
    this.groups.update((groups) => new Map(groups).set(parentId, group));
  }
}
