import { computed, Injectable, signal } from '@angular/core';
import { SessionState } from '@core/auth/models/auth.model';

/**
 * Synthetic Authentication Service fixture used exclusively within the preview entry point.
 * Exposes the public API interface expected by feature components and route guards,
 * without using real tokens, passwords, cookies, storage, or backend authentication services.
 */
@Injectable()
export class PreviewAuthService {
  private readonly _sessionState = signal<SessionState>('authenticated');
  /** Readonly signal reflecting the active authenticated session status */
  readonly sessionState = this._sessionState.asReadonly();

  private readonly _currentRole = signal<string | null>('OrchardOwner');
  /** Readonly signal reflecting the active role */
  readonly currentRole = this._currentRole.asReadonly();
  /** Legacy alias for currentRole */
  readonly role = this._currentRole.asReadonly();

  private readonly _sessionEpoch = signal<number>(1);
  /** Monotonic epoch counter signal */
  readonly sessionEpoch = this._sessionEpoch.asReadonly();

  /** Computed indicator for authenticated status */
  readonly isAuthenticated = computed(() => this._sessionState() === 'authenticated');
  /** Computed indicator for session checking status */
  readonly isChecking = computed(() => this._sessionState() === 'checking');
  /** Computed indicator for anonymous status */
  readonly isAnonymous = computed(() => this._sessionState() === 'anonymous');

  /**
   * Retrieves the current local session epoch counter untracked.
   *
   * @returns {number} Active epoch integer.
   */
  get currentEpoch(): number {
    return this._sessionEpoch();
  }

  /**
   * No-op bootstrap implementation resolving immediately.
   *
   * @returns {Promise<void>} Resolved promise.
   */
  bootstrap(): Promise<void> {
    return Promise.resolve();
  }
}
