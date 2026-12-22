import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';

interface ConfirmedReadEntry {
  readonly isRead: boolean;
  readonly revision: number;
}

/**
 * Manages monotonic request-relative read confirmation barriers and overlay reconciliation for notifications.
 *
 * Encapsulates confirmation revisions, active dispatch tracking, immutable item overlays,
 * and memory pruning guarantees across client-server read settlement lifecycles.
 */
export class NotificationReadBarrier {
  private _confirmationRevision = 0;
  private _activeDispatchRevision: number | null = null;
  private readonly _confirmedReads = new Map<string, ConfirmedReadEntry>();

  /**
   * Current monotonic confirmation revision sequence number.
   *
   * @returns {number} Strictly incrementing revision number across the instance lifetime.
   */
  get confirmationRevision(): number {
    return this._confirmationRevision;
  }

  /**
   * Current active dispatch revision threshold, or null if no GET request is in flight.
   *
   * @returns {number | null} Active dispatch revision or null.
   */
  get activeDispatchRevision(): number | null {
    return this._activeDispatchRevision;
  }

  /**
   * Total number of tracked confirmed read entries currently in memory.
   *
   * @returns {number} Map size count.
   */
  get size(): number {
    return this._confirmedReads.size;
  }

  /**
   * Records a confirmed read status for a given notification ID and advances the monotonic revision.
   *
   * @param notificationId - Unique identifier of the notification being confirmed.
   * @param isRead - Confirmed read status (true for read, false for unread).
   * @returns {number} The newly advanced confirmation revision assigned to this record.
   */
  recordConfirmation(notificationId: string, isRead: boolean): number {
    const revision = ++this._confirmationRevision;
    this._confirmedReads.set(notificationId, { isRead, revision });
    return revision;
  }

  /**
   * Sets the active dispatch threshold revision for an in-flight GET dispatch and prunes obsolete entries.
   *
   * @param dispatchRevision - The snapshot revision captured when the GET request was dispatched.
   */
  beginDispatch(dispatchRevision: number): void {
    this._activeDispatchRevision = dispatchRevision;
    this.prune();
  }

  /**
   * Clears the active dispatch slot if it matches the settled dispatch revision, then prunes obsolete entries.
   *
   * @param dispatchRevision - The dispatch revision of the settling request ticket.
   */
  clearActiveDispatch(dispatchRevision: number): void {
    if (this._activeDispatchRevision === dispatchRevision) {
      this._activeDispatchRevision = null;
      this.prune();
    }
  }

  /**
   * Resets active dispatch slot and in-memory confirmed reads map while preserving monotonic revision sequence.
   */
  reset(): void {
    this._confirmedReads.clear();
    this._activeDispatchRevision = null;
  }

  /**
   * Prunes confirmed read entries that can no longer overlay any active eligible tickets.
   */
  prune(): void {
    if (this._activeDispatchRevision === null) {
      this._confirmedReads.clear();
      return;
    }

    for (const [id, entry] of this._confirmedReads) {
      if (entry.revision <= this._activeDispatchRevision) {
        this._confirmedReads.delete(id);
      }
    }
  }

  /**
   * Overlays confirmed reads onto page items only if the confirmation occurred after the GET was dispatched.
   * Preserves exact DTO and array reference identity if no items change.
   *
   * @param page - Notification page received from backend.
   * @param dispatchRevision - Confirmation revision captured at GET dispatch time.
   * @returns {PaginatedListOfNotificationDto} Same page reference if no-op, or immutably updated page.
   */
  applyOverlay(
    page: PaginatedListOfNotificationDto,
    dispatchRevision: number,
  ): PaginatedListOfNotificationDto {
    if (!page || !page.items || page.items.length === 0 || this._confirmedReads.size === 0) {
      return page;
    }

    let hasChanges = false;
    const newItems = page.items.map((item) => {
      const entry = this._confirmedReads.get(item.id);
      if (
        entry !== undefined &&
        entry.revision > dispatchRevision &&
        entry.isRead !== item.isRead
      ) {
        hasChanges = true;
        return { ...item, isRead: entry.isRead };
      }
      return item;
    });

    if (!hasChanges) {
      return page;
    }

    return {
      ...page,
      items: newItems,
    };
  }
}
