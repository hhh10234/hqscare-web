import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import {
  ORCHARD_MAP_CONTEXT,
  ORCHARD_MAP_SOURCE_CONTEXT,
} from '@core/orchard-context/orchard-map-context';

/**
 * Supported initial sub-views inside the unified `/orchard-management/orchard-map?mode=positions` side panel.
 */
export type OrchardMapDeepLinkSubView = 'list' | 'configure' | 'register' | 'history';

/**
 * Ephemeral in-memory deep-link target intent bound to session epoch and active orchard context.
 */
export interface OrchardMapDeepLinkIntent {
  readonly subView: OrchardMapDeepLinkSubView;
  readonly zoneId?: string | null;
  readonly rowId?: string | null;
  readonly positionId?: string | null;
  readonly sessionEpoch: number;
  readonly orchardId: string | null;
  readonly invalidPositionId?: boolean;
}

/**
 * Input payload accepted when staging an ephemeral positions-mode deep-link intent.
 */
export interface OrchardMapDeepLinkIntentInput {
  readonly subView: OrchardMapDeepLinkSubView;
  readonly zoneId?: string | null;
  readonly rowId?: string | null;
  readonly positionId?: string | null;
  readonly orchardId?: string | null;
  readonly invalidPositionId?: boolean;
}

/**
 * Normalizes optional deep-link identifier strings without persisting any IDs externally.
 *
 * @param {string | null | undefined} value - Optional raw identifier string.
 * @returns {string | null} Trimmed identifier string or `null` when absent.
 */
function normalizeOptionalId(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Ephemeral in-memory bridge that passes targeted positions-panel deep-link intent into
 * `/orchard-management/orchard-map?mode=positions` without encoding entity IDs into URL parameters or storage.
 */
@Injectable({ providedIn: 'root' })
export class OrchardMapDeepLinkService {
  private readonly authService = inject(AuthService);
  private readonly orchardContext = inject(ORCHARD_MAP_CONTEXT);
  private readonly sourceContext = inject(ORCHARD_MAP_SOURCE_CONTEXT);
  private aligningIntent: OrchardMapDeepLinkIntent | null = null;
  private requiresAlignment = false;
  private alignmentPromise: Promise<boolean> | null = null;

  private readonly _intent = signal<OrchardMapDeepLinkIntent | null>(null);
  private lastOrchardId: string | null = this.orchardContext.orchardId();
  private intentSelectionRevision = this.orchardContext.selectionRevision?.() ?? 0;

  /**
   * Indicates whether an unconsumed intent is currently staged in memory.
   */
  public readonly hasPendingIntent = computed<boolean>(() => this._intent() !== null);

  constructor() {
    effect(() => {
      const epoch = this.authService.sessionEpoch();
      const revision = this.orchardContext.selectionRevision?.() ?? 0;
      const currentOrchardId = this.orchardContext.orchardId();
      const previousOrchardId = this.lastOrchardId;
      this.lastOrchardId = currentOrchardId;

      untracked(() => {
        const pending = this._intent();
        if (!pending) {
          return;
        }
        if (pending.sessionEpoch !== epoch) {
          this._intent.set(null);
          return;
        }
        if (pending === this.aligningIntent) {
          return;
        }
        if (revision !== this.intentSelectionRevision) {
          this._intent.set(null);
          return;
        }
        if (this.requiresAlignment) {
          return;
        }
        if (pending.orchardId === null && currentOrchardId !== null) {
          this._intent.set({
            ...pending,
            orchardId: currentOrchardId,
          });
          return;
        }
        if (
          pending.orchardId !== null &&
          ((currentOrchardId !== null && pending.orchardId !== currentOrchardId) ||
            (previousOrchardId !== null && currentOrchardId === null))
        ) {
          this._intent.set(null);
        }
      });
    });
  }

  /**
   * Stages a one-shot ephemeral navigation intent bound to the current auth session epoch and orchard context.
   * Allows `orchardId` to be `null` when triggered in a route guard prior to orchard context settlement.
   *
   * @param {OrchardMapDeepLinkIntentInput} input - Desired positions panel sub-view and target context identifiers.
   * @returns {void}
   */
  public setIntent(input: OrchardMapDeepLinkIntentInput): void {
    const orchardId =
      input.orchardId !== undefined ? input.orchardId : this.sourceContext.orchardId();
    const intent: OrchardMapDeepLinkIntent = {
      subView: input.subView,
      zoneId: normalizeOptionalId(input.zoneId),
      rowId: normalizeOptionalId(input.rowId),
      positionId: normalizeOptionalId(input.positionId),
      sessionEpoch: this.authService.sessionEpoch(),
      orchardId,
      ...(input.invalidPositionId ? { invalidPositionId: true } : {}),
    };
    this.intentSelectionRevision = this.orchardContext.selectionRevision?.() ?? 0;
    this.requiresAlignment =
      this.sourceContext !== this.orchardContext &&
      orchardId !== null &&
      orchardId !== this.orchardContext.orchardId();
    this._intent.set(intent);
  }

  /**
   * Aligns the map with a legacy source before any target entities are loaded.
   * Uses the normal guarded switch, including ownership validation and pending-write protection.
   * @returns {Promise<boolean>} False when the source target cannot be selected safely.
   */
  public alignPendingOrchard(): Promise<boolean> {
    if (this.alignmentPromise) {
      return this.alignmentPromise;
    }
    const pending = this._intent();
    if (!pending || !this.requiresAlignment) {
      return Promise.resolve(true);
    }
    if (
      pending.sessionEpoch !== this.authService.sessionEpoch() ||
      this.intentSelectionRevision !== (this.orchardContext.selectionRevision?.() ?? 0) ||
      pending.orchardId === null
    ) {
      this.clearIntent();
      return Promise.resolve(false);
    }
    const targetOrchardId = pending.orchardId;
    this.aligningIntent = pending;
    const promise = (async () => {
      try {
        const selected = await this.orchardContext.selectOrchard(targetOrchardId);
        if (
          this._intent() !== pending ||
          pending.sessionEpoch !== this.authService.sessionEpoch()
        ) {
          return false;
        }
        if (!selected || this.orchardContext.orchardId() !== pending.orchardId) {
          this.clearIntent();
          return false;
        }
        this.intentSelectionRevision = this.orchardContext.selectionRevision?.() ?? 0;
        this.requiresAlignment = false;
        return true;
      } finally {
        this.aligningIntent = null;
        this.alignmentPromise = null;
      }
    })();
    this.alignmentPromise = promise;
    return promise;
  }

  /**
   * Reads and clears the staged intent only if the active session epoch matches and the active
   * orchard context has not switched away from the captured orchard.
   *
   * @returns {OrchardMapDeepLinkIntent | null} Matching ephemeral intent, or `null` when missing or stale.
   */
  public consumeIntent(): OrchardMapDeepLinkIntent | null {
    const pending = this._intent();
    if (!pending) {
      return null;
    }

    const currentEpoch = this.authService.sessionEpoch();
    const currentOrchardId = this.orchardContext.orchardId();

    this._intent.set(null);

    if (
      pending.sessionEpoch !== currentEpoch ||
      this.intentSelectionRevision !== (this.orchardContext.selectionRevision?.() ?? 0)
    ) {
      return null;
    }
    if (pending.orchardId !== null && pending.orchardId !== currentOrchardId) {
      return null;
    }

    return pending;
  }

  /**
   * Immediately discards any staged deep-link intent.
   *
   * @returns {void}
   */
  public clearIntent(): void {
    this._intent.set(null);
  }
}
