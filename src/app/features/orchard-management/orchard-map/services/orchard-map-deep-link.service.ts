import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';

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
  private readonly orchardContext = inject(OrchardContextService);

  private readonly _intent = signal<OrchardMapDeepLinkIntent | null>(null);
  private lastOrchardId: string | null = this.orchardContext.orchardId();

  /**
   * Indicates whether an unconsumed intent is currently staged in memory.
   */
  public readonly hasPendingIntent = computed<boolean>(() => this._intent() !== null);

  constructor() {
    effect(() => {
      const epoch = this.authService.sessionEpoch();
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
      input.orchardId !== undefined ? input.orchardId : this.orchardContext.orchardId();
    const intent: OrchardMapDeepLinkIntent = {
      subView: input.subView,
      zoneId: normalizeOptionalId(input.zoneId),
      rowId: normalizeOptionalId(input.rowId),
      positionId: normalizeOptionalId(input.positionId),
      sessionEpoch: this.authService.sessionEpoch(),
      orchardId,
      ...(input.invalidPositionId ? { invalidPositionId: true } : {}),
    };
    this._intent.set(intent);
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

    if (pending.sessionEpoch !== currentEpoch) {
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
