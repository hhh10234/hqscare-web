import { inject, Injectable, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { isRecord } from '@shared/utils/type-guards.util';
import {
  AUTH_BROADCAST_CHANNEL_NAME,
  AUTH_STORAGE_KEYS,
  REFRESH_FLIGHT_LOCK_NAME,
  SHARED_STATE_LOCK_NAME,
  TOKEN_QUERY_TIMEOUT_MS,
  WAITER_TIMEOUT_MS,
} from './constants/tab-sync.constants';
import {
  AuthBroadcastMessage,
  PendingQuery,
  TokenAnswerMessage,
  TokenQueryMessage,
} from './models/tab-sync.model';
import { TokenStorageService } from './token-storage.service';
import { generateHolderId } from './utils/auth-id.util';
import { WaiterTimeoutError, WebLocksUnsupportedError } from './utils/auth-errors.util';
import { parseAuthBroadcastMessage } from './utils/tab-sync.util';

@Injectable({
  providedIn: 'root',
})
export class TabSyncService implements OnDestroy {
  private readonly tokenStorage = inject(TokenStorageService);

  readonly holderId: string = generateHolderId();

  private channel: BroadcastChannel | null = null;
  private readonly _messages$ = new Subject<AuthBroadcastMessage>();
  readonly messages$ = this._messages$.asObservable();

  private pendingQuery: PendingQuery | null = null;
  private localTokenProvider:
    (() => { accessToken: string; expiresAt: number; role: string; epoch: number } | null) | null =
    null;

  private readonly _reconcileSignal$ = new Subject<string>();
  readonly reconcileSignal$ = this._reconcileSignal$.asObservable();

  /**
   * Event listener callback responding to storage events on window for cross-tab state reconciliation.
   *
   * @param event - The StorageEvent dispatched by the browser.
   */
  private readonly handleStorageEvent = (event: StorageEvent): void => {
    if (event.key === null || AUTH_STORAGE_KEYS.has(event.key)) {
      this._reconcileSignal$.next(event.key === null ? 'STORAGE_CLEAR' : `STORAGE_${event.key}`);
    }
  };

  /**
   * Event listener callback triggering tab reconciliation when document visibility switches to visible.
   */
  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this._reconcileSignal$.next('VISIBILITY_CHANGE');
    }
  };

  /**
   * Event listener callback triggering tab reconciliation when the browser window gains focus.
   */
  private readonly handleWindowFocus = (): void => {
    this._reconcileSignal$.next('WINDOW_FOCUS');
  };

  constructor() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME);
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        this.handleBroadcastMessage(event.data);
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.handleStorageEvent);
      window.addEventListener('focus', this.handleWindowFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.handleStorageEvent);
      window.removeEventListener('focus', this.handleWindowFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this._reconcileSignal$.complete();
    this.cancelPendingQuery();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this._messages$.complete();
  }

  /**
   * Determines whether the Web Locks API (navigator.locks) is supported in the current runtime environment.
   *
   * @returns {boolean} True if navigator.locks.request is available, otherwise false.
   */
  isWebLocksSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'locks' in navigator &&
      typeof navigator.locks === 'object' &&
      navigator.locks !== null &&
      typeof navigator.locks.request === 'function'
    );
  }

  /**
   * Acquires the cross-tab single-flight token refresh Web Lock with an abortable timeout deadline.
   * Prevents duplicate simultaneous token refresh requests across multiple tabs.
   *
   * @param callback - Async function executed exclusively while holding the refresh flight lock.
   * @param options - Lock acquisition options including timeout threshold in milliseconds.
   * @returns {Promise<T>} Promise resolving with the callback result, or rejecting with WaiterTimeoutError.
   */
  async acquireRefreshFlightLock<T>(
    callback: () => Promise<T>,
    options: { timeoutMs?: number } = { timeoutMs: WAITER_TIMEOUT_MS },
  ): Promise<T> {
    if (!this.isWebLocksSupported()) {
      throw new WebLocksUnsupportedError();
    }

    const timeoutMs = options.timeoutMs ?? WAITER_TIMEOUT_MS;
    const abortController = new AbortController();
    const timer = setTimeout(() => {
      abortController.abort(new WaiterTimeoutError());
    }, timeoutMs);

    try {
      return await navigator.locks.request(
        REFRESH_FLIGHT_LOCK_NAME,
        { signal: abortController.signal },
        async () => {
          clearTimeout(timer);
          return await callback();
        },
      );
    } catch (error: unknown) {
      clearTimeout(timer);
      if (
        abortController.signal.aborted ||
        (isRecord(error) && error['name'] === 'AbortError') ||
        error instanceof WaiterTimeoutError
      ) {
        throw new WaiterTimeoutError();
      }
      throw error;
    }
  }

  /**
   * Acquires the cross-tab shared state Web Lock to serialize atomic storage and cookie mutations.
   *
   * @param callback - Function or async callback executed while holding the shared state lock.
   * @returns {Promise<T>} Promise resolving with the callback result.
   */
  async acquireSharedStateLock<T>(callback: () => T | Promise<T>): Promise<T> {
    if (!this.isWebLocksSupported()) {
      throw new WebLocksUnsupportedError();
    }

    return await navigator.locks.request(SHARED_STATE_LOCK_NAME, async () => {
      return await callback();
    });
  }

  /**
   * Publishes an authentication broadcast message to all other browser tabs listening on the channel.
   *
   * @param message - The typed AuthBroadcastMessage payload to send.
   */
  broadcast(message: AuthBroadcastMessage): void {
    if (this.channel) {
      this.channel.postMessage(message);
    }
  }

  /**
   * Registers a token provider callback used to answer token queries from other browser tabs.
   *
   * @param provider - Function returning active in-memory token details or null, or null to unregister.
   */
  setLocalTokenProvider(
    provider:
      (() => { accessToken: string; expiresAt: number; role: string; epoch: number } | null) | null,
  ): void {
    this.localTokenProvider = provider;
  }

  /**
   * Writes a refresh-in-flight marker into shared storage to announce this tab is refreshing tokens.
   *
   * @param refreshingTokenVersion - The token version currently being rotated.
   * @param epoch - The session epoch under which refresh is being performed.
   */
  writeInflightMarker(refreshingTokenVersion: number, epoch: number): void {
    this.tokenStorage.setInflightMarker({
      holderId: this.holderId,
      refreshingTokenVersion,
      epoch,
      timestamp: Date.now(),
    });
  }

  /**
   * Clears the refresh-in-flight marker from storage only if owned by this tab and matching the active epoch.
   *
   * @param epoch - The session epoch to verify against the stored marker.
   * @returns {boolean} True if the marker was owned and cleared or already absent, otherwise false.
   */
  clearInflightMarkerIfOwned(epoch: number): boolean {
    const marker = this.tokenStorage.getInflightMarker();
    if (!marker) {
      return true;
    }
    if (marker.holderId === this.holderId && marker.epoch === epoch) {
      this.tokenStorage.clearInflightMarker();
      return true;
    }
    return false;
  }

  /**
   * Unconditionally removes any lingering orphan refresh-in-flight marker from shared storage.
   */
  clearOrphanInflightMarker(): void {
    this.tokenStorage.clearInflightMarker();
  }

  /**
   * Broadcasts a TOKEN_QUERY message and awaits a valid TOKEN_ANSWER from another tab within a timeout window.
   *
   * @param query - The query parameters specifying queryId, target epoch, version, and origin session epoch.
   * @param timeoutMs - The timeout window in milliseconds before giving up (defaults to TOKEN_QUERY_TIMEOUT_MS).
   * @returns {Promise<TokenAnswerMessage | null>} The verified answer message or null if timed out or invalid.
   */
  async requestTokenAnswer(
    query: {
      queryId: string;
      epoch: number;
      tokenVersion: number;
      originSessionEpoch: number;
    },
    timeoutMs = TOKEN_QUERY_TIMEOUT_MS,
  ): Promise<TokenAnswerMessage | null> {
    this.cancelPendingQuery();

    return new Promise<TokenAnswerMessage | null>((resolve) => {
      const timerId = setTimeout(() => {
        if (this.pendingQuery && this.pendingQuery.queryId === query.queryId) {
          this.pendingQuery = null;
          resolve(null);
        }
      }, timeoutMs);

      this.pendingQuery = {
        queryId: query.queryId,
        epoch: query.epoch,
        tokenVersion: query.tokenVersion,
        originSessionEpoch: query.originSessionEpoch,
        timerId,
        resolve,
      };

      this.broadcast({
        type: 'TOKEN_QUERY',
        queryId: query.queryId,
        epoch: query.epoch,
        tokenVersion: query.tokenVersion,
        timestamp: Date.now(),
      });
    });
  }

  /**
   * Cancels any pending token query timer and immediately resolves the waiting promise with null.
   */
  cancelPendingQuery(): void {
    if (this.pendingQuery) {
      if (this.pendingQuery.timerId) {
        clearTimeout(this.pendingQuery.timerId);
      }
      const resolve = this.pendingQuery.resolve;
      this.pendingQuery = null;
      resolve(null);
    }
  }

  /**
   * Evaluates lingering in-flight markers after an ungraceful crash or tab close to recover or fail-closed safely.
   * If token version was advanced on disk, cleans the marker; if indeterminate, sets tombstone and revokes session.
   *
   * @param currentVersion - The current numeric token version read from shared storage, or null.
   * @returns {Promise<{ status: 'CLEAN' | 'ROTATED_CLEANED' | 'FAIL_CLOSED'; reason?: string }>} Recovery outcome status.
   */
  async recoverFromCrash(currentVersion: number | null): Promise<{
    status: 'CLEAN' | 'ROTATED_CLEANED' | 'FAIL_CLOSED';
    reason?: string;
  }> {
    const marker = this.tokenStorage.getInflightMarker();
    if (!marker) {
      return { status: 'CLEAN' };
    }

    let result: {
      status: 'CLEAN' | 'ROTATED_CLEANED' | 'FAIL_CLOSED';
      reason?: string;
    } = { status: 'CLEAN' };

    await this.acquireSharedStateLock(() => {
      const latestSharedEpoch = this.tokenStorage.getSharedEpoch();
      const currentMarker = this.tokenStorage.getInflightMarker();
      if (!currentMarker) {
        result = { status: 'CLEAN' };
        return;
      }

      if (currentMarker.epoch < latestSharedEpoch) {
        this.tokenStorage.clearInflightMarker();
        result = { status: 'CLEAN', reason: 'OLD_EPOCH_MARKER_CLEANED' };
        return;
      }

      if (currentVersion === null || currentVersion <= currentMarker.refreshingTokenVersion) {
        this.tokenStorage.setRevoked(true, currentMarker.epoch);

        let tombstoneSuccess: boolean;
        let cookieSuccess: boolean;

        try {
          this.tokenStorage.setTombstone('CRASH_INDETERMINATE');
          tombstoneSuccess = this.tokenStorage.hasTombstone();
        } catch {
          tombstoneSuccess = false;
        }

        try {
          this.tokenStorage.deleteCookie();
          cookieSuccess = this.tokenStorage.readCookie() === null;
        } catch {
          cookieSuccess = false;
        }

        if (tombstoneSuccess && cookieSuccess) {
          this.tokenStorage.clearInflightMarker();
        }

        this.broadcast({
          type: 'SESSION_TERMINATED',
          reason: 'CRASH_INDETERMINATE',
          epoch: latestSharedEpoch,
        });

        result = { status: 'FAIL_CLOSED', reason: 'INDETERMINATE_ROTATION_FAIL_CLOSED' };
        return;
      }

      if (currentVersion > currentMarker.refreshingTokenVersion) {
        this.tokenStorage.clearInflightMarker();
        result = { status: 'ROTATED_CLEANED', reason: 'ROTATION_ALREADY_COMMITTED' };
        return;
      }

      result = { status: 'CLEAN' };
    });

    return result;
  }

  /**
   * Dispatches incoming BroadcastChannel messages to appropriate internal handlers and reactive streams.
   *
   * @param data - The raw event data payload received from BroadcastChannel.
   */
  private handleBroadcastMessage(data: unknown): void {
    const message = parseAuthBroadcastMessage(data);
    if (!message) {
      return;
    }

    if (message.type === 'TOKEN_QUERY') {
      this.handleTokenQuery(message);
      this._messages$.next(message);
      return;
    }

    if (message.type === 'TOKEN_ANSWER') {
      this.handleTokenAnswer(message);
      this._messages$.next(message);
      return;
    }

    this._messages$.next(message);
  }

  /**
   * Handles incoming TOKEN_QUERY messages from peer tabs, responding with active in-memory credentials if valid.
   *
   * @param query - The parsed TOKEN_QUERY message received from a peer tab.
   */
  private handleTokenQuery(query: TokenQueryMessage): void {
    if (!this.localTokenProvider) {
      return;
    }

    const tokenData = this.localTokenProvider();
    if (!tokenData) {
      return;
    }

    const sharedEpoch = this.tokenStorage.getSharedEpoch();
    const tokenVersion = this.tokenStorage.getTokenVersion();
    const hasTombstone = this.tokenStorage.hasTombstone();
    const isRevoked = this.tokenStorage.isRevoked();

    if (
      !hasTombstone &&
      !isRevoked &&
      tokenData.epoch === query.epoch &&
      query.epoch === sharedEpoch &&
      query.tokenVersion === tokenVersion &&
      tokenData.expiresAt > Date.now() + 5000
    ) {
      this.broadcast({
        type: 'TOKEN_ANSWER',
        queryId: query.queryId,
        epoch: tokenData.epoch,
        tokenVersion: query.tokenVersion,
        accessToken: tokenData.accessToken,
        expiresAt: tokenData.expiresAt,
        role: tokenData.role,
      });
    }
  }

  /**
   * Handles incoming TOKEN_ANSWER messages from peer tabs, verifying credentials against storage before resolving.
   *
   * @param answer - The parsed TOKEN_ANSWER message received from a peer tab.
   */
  private handleTokenAnswer(answer: TokenAnswerMessage): void {
    if (!this.pendingQuery) {
      return;
    }

    if (answer.queryId !== this.pendingQuery.queryId) {
      return;
    }

    const sharedEpoch = this.tokenStorage.getSharedEpoch();
    const tokenVersion = this.tokenStorage.getTokenVersion();
    const revokedEpoch = this.tokenStorage.getRevokedEpoch();
    const hasTombstone = this.tokenStorage.hasTombstone();
    const isRevoked = this.tokenStorage.isRevoked();

    const isSessionValid =
      answer.epoch === this.pendingQuery.originSessionEpoch &&
      answer.epoch === sharedEpoch &&
      !hasTombstone &&
      !isRevoked &&
      (revokedEpoch === null || revokedEpoch < answer.epoch);

    const isVersionValid = tokenVersion !== null && answer.tokenVersion === tokenVersion;
    const isNotExpired = answer.expiresAt > Date.now() + 5000;

    if (isSessionValid && isVersionValid && isNotExpired) {
      const { resolve, timerId } = this.pendingQuery;
      if (timerId) {
        clearTimeout(timerId);
      }
      this.pendingQuery = null;
      resolve(answer);
    }
  }
}
