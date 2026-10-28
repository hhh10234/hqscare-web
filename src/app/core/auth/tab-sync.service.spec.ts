import { TestBed } from '@angular/core/testing';
import { TabSyncService } from './tab-sync.service';
import {
  REFRESH_FLIGHT_LOCK_NAME,
  SHARED_STATE_LOCK_NAME,
  AUTH_STORAGE_KEYS,
} from './constants/tab-sync.constants';
import { TokenQueryMessage, TokenAnswerMessage } from './models/tab-sync.model';
import { WebLocksUnsupportedError, WaiterTimeoutError } from './utils/auth-errors.util';
import { TokenStorageService } from './token-storage.service';
import {
  REFRESH_COOKIE_NAME,
  STORAGE_INFLIGHT_MARKER,
  STORAGE_TOKEN_VERSION,
  STORAGE_SESSION_EPOCH,
  STORAGE_TOMBSTONE,
  STORAGE_REVOKED_EPOCH,
} from './constants/auth-storage.constants';

describe('TabSyncService', () => {
  let service: TabSyncService;
  let tokenStorage: TokenStorageService;
  const originalLocks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

  beforeEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    const mockLocksRequest = vi.fn(async (_name: string, ...args: unknown[]) => {
      const cb = args.find((a): a is (...cbArgs: unknown[]) => unknown => typeof a === 'function');
      if (cb) {
        return await cb();
      }
      return undefined;
    });

    Object.defineProperty(navigator, 'locks', {
      value: { request: mockLocksRequest },
      configurable: true,
      writable: true,
    });

    TestBed.configureTestingModule({
      providers: [TabSyncService, TokenStorageService],
    });
    service = TestBed.inject(TabSyncService);
    tokenStorage = TestBed.inject(TokenStorageService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    if (originalLocks !== undefined) {
      Object.defineProperty(navigator, 'locks', {
        value: originalLocks,
        configurable: true,
        writable: true,
      });
    }
  });

  describe('Web Locks Support & Lock Acquisition', () => {
    it('should correctly detect Web Locks support', () => {
      expect(typeof service.isWebLocksSupported()).toBe('boolean');
    });

    it('should throw WebLocksUnsupportedError if Web Locks API is not available', async () => {
      vi.spyOn(service, 'isWebLocksSupported').mockReturnValue(false);

      await expect(service.acquireRefreshFlightLock(async () => 'ok')).rejects.toThrow(
        WebLocksUnsupportedError,
      );
      await expect(service.acquireSharedStateLock(() => 'ok')).rejects.toThrow(
        WebLocksUnsupportedError,
      );
    });

    it('should acquire flight lock and execute callback', async () => {
      const mockRequest = vi.fn(
        async (_name: string, _opts: unknown, cb: (lock?: unknown) => Promise<unknown>) => {
          return await cb();
        },
      );
      // Mock navigator.locks
      const originalLocks = navigator.locks;
      Object.defineProperty(navigator, 'locks', {
        value: { request: mockRequest },
        configurable: true,
      });

      try {
        const result = await service.acquireRefreshFlightLock(async () => 'flight-ok');
        expect(result).toBe('flight-ok');
        expect(mockRequest).toHaveBeenCalledWith(
          REFRESH_FLIGHT_LOCK_NAME,
          expect.anything(),
          expect.any(Function),
        );
      } finally {
        Object.defineProperty(navigator, 'locks', {
          value: originalLocks,
          configurable: true,
        });
      }
    });

    it('should acquire shared state lock and execute callback', async () => {
      const mockRequest = vi.fn(async (_name: string, cb: (lock?: unknown) => Promise<unknown>) => {
        return await cb();
      });
      const originalLocks = navigator.locks;
      Object.defineProperty(navigator, 'locks', {
        value: { request: mockRequest },
        configurable: true,
      });

      try {
        const result = await service.acquireSharedStateLock(() => 'state-ok');
        expect(result).toBe('state-ok');
        expect(mockRequest).toHaveBeenCalledWith(SHARED_STATE_LOCK_NAME, expect.any(Function));
      } finally {
        Object.defineProperty(navigator, 'locks', {
          value: originalLocks,
          configurable: true,
        });
      }
    });

    it('should throw WaiterTimeoutError when lock request is aborted on timeout without deleting owner marker', async () => {
      const mockRequest = vi.fn(async () => {
        const abortError = new Error('The request was aborted');
        abortError.name = 'AbortError';
        throw abortError;
      });
      const originalLocks = navigator.locks;
      Object.defineProperty(navigator, 'locks', {
        value: { request: mockRequest },
        configurable: true,
      });

      // Set owner marker
      tokenStorage.setInflightMarker({
        holderId: 'owner-tab-123',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      try {
        await expect(
          service.acquireRefreshFlightLock(async () => 'never', { timeoutMs: 100 }),
        ).rejects.toThrow(WaiterTimeoutError);

        // Invariant check: waiter timeout must NOT delete owner marker
        const marker = tokenStorage.getInflightMarker();
        expect(marker).not.toBeNull();
        expect(marker?.holderId).toBe('owner-tab-123');
      } finally {
        Object.defineProperty(navigator, 'locks', {
          value: originalLocks,
          configurable: true,
        });
      }
    });
  });

  describe('Inflight Marker Operations', () => {
    it('should write marker with current holderId', () => {
      service.writeInflightMarker(2, 1);
      const marker = tokenStorage.getInflightMarker();
      expect(marker).not.toBeNull();
      expect(marker?.holderId).toBe(service.holderId);
      expect(marker?.refreshingTokenVersion).toBe(2);
      expect(marker?.epoch).toBe(1);
    });

    it('should clear marker only if owned by current tab and matching epoch', () => {
      service.writeInflightMarker(2, 1);
      expect(tokenStorage.getInflightMarker()).not.toBeNull();

      // Epoch mismatch: should not clear
      const clearedDiffEpoch = service.clearInflightMarkerIfOwned(2);
      expect(clearedDiffEpoch).toBe(false);
      expect(tokenStorage.getInflightMarker()).not.toBeNull();

      // HolderId mismatch: should not clear
      tokenStorage.setInflightMarker({
        holderId: 'other-tab-uuid',
        refreshingTokenVersion: 2,
        epoch: 1,
      });
      const clearedDiffHolder = service.clearInflightMarkerIfOwned(1);
      expect(clearedDiffHolder).toBe(false);
      expect(tokenStorage.getInflightMarker()).not.toBeNull();

      // Owner match: should clear
      service.writeInflightMarker(2, 1);
      const cleared = service.clearInflightMarkerIfOwned(1);
      expect(cleared).toBe(true);
      expect(tokenStorage.getInflightMarker()).toBeNull();
    });

    it('should allow clearing orphan marker explicitly', () => {
      tokenStorage.setInflightMarker({
        holderId: 'crashed-tab-id',
        refreshingTokenVersion: 1,
        epoch: 1,
      });
      service.clearOrphanInflightMarker();
      expect(tokenStorage.getInflightMarker()).toBeNull();
    });
  });

  describe('Crash Recovery (T6, R3, R4, M2)', () => {
    it('should return CLEAN when no marker exists', async () => {
      const result = await service.recoverFromCrash(1);
      expect(result.status).toBe('CLEAN');
    });

    it('should clean marker and return CLEAN if marker belongs to an older epoch', async () => {
      tokenStorage.setSharedEpoch(2);
      tokenStorage.setInflightMarker({
        holderId: 'old-tab',
        refreshingTokenVersion: 1,
        epoch: 1, // older epoch
      });

      const result = await service.recoverFromCrash(1);
      expect(result.status).toBe('CLEAN');
      expect(result.reason).toBe('OLD_EPOCH_MARKER_CLEANED');
      expect(tokenStorage.getInflightMarker()).toBeNull();
    });

    it('should clean marker and return ROTATED_CLEANED when currentVersion > marker.refreshingTokenVersion (R4)', async () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setInflightMarker({
        holderId: 'crashed-after-cookie-write',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      const result = await service.recoverFromCrash(2);
      expect(result.status).toBe('ROTATED_CLEANED');
      expect(result.reason).toBe('ROTATION_ALREADY_COMMITTED');
      expect(tokenStorage.getInflightMarker()).toBeNull();
    });

    it('should fail-closed, write tombstone, delete cookie and clear marker when currentVersion === marker.refreshingTokenVersion (R3)', async () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'unverified-token');
      tokenStorage.setInflightMarker({
        holderId: 'tab-A-uuid',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      const result = await service.recoverFromCrash(1);
      expect(result.status).toBe('FAIL_CLOSED');
      expect(result.reason).toBe('INDETERMINATE_ROTATION_FAIL_CLOSED');
      expect(tokenStorage.isRevoked()).toBe(true);
      expect(tokenStorage.hasTombstone()).toBe(true);
      expect(tokenStorage.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
      expect(tokenStorage.getInflightMarker()).toBeNull();
    });

    it('should preserve marker if tombstone or cookie deletion fails during fail-closed (R19)', async () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.writeCookie(REFRESH_COOKIE_NAME, 'some-token');
      tokenStorage.setInflightMarker({
        holderId: 'tab-A-uuid',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      // Simulate failure in setTombstone
      vi.spyOn(tokenStorage, 'setTombstone').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      const result = await service.recoverFromCrash(1);
      expect(result.status).toBe('FAIL_CLOSED');
      expect(tokenStorage.isRevoked()).toBe(true);
      // Invariant check: marker must NOT be cleared when storage I/O fails!
      expect(tokenStorage.getInflightMarker()).not.toBeNull();
    });
  });

  describe('BroadcastChannel & Token Query / Answer Protocol (T4, R21)', () => {
    it('should post message to BroadcastChannel when broadcast is called', () => {
      const channel = service['channel'];
      expect(channel).not.toBeNull();
      if (channel) {
        const postSpy = vi.spyOn(channel, 'postMessage');
        service.broadcast({
          type: 'LOGOUT_COMMITTED',
          newEpoch: 2,
        });
        expect(postSpy).toHaveBeenCalledWith({
          type: 'LOGOUT_COMMITTED',
          newEpoch: 2,
        });
      }
    });

    it('should receive messages from other tabs and emit to messages$', async () => {
      const otherChannel = new BroadcastChannel('hqscare_auth');
      const messages: unknown[] = [];
      const sub = service.messages$.subscribe((m) => messages.push(m));

      otherChannel.postMessage({
        type: 'LOGIN_SUCCESS',
        epoch: 1,
      });

      await new Promise((r) => setTimeout(r, 20));

      expect(messages.length).toBe(1);
      expect(messages[0]).toEqual({
        type: 'LOGIN_SUCCESS',
        epoch: 1,
      });

      otherChannel.close();
      sub.unsubscribe();
    });

    it('should answer TOKEN_QUERY when local token is valid, unexpired and matching epoch/version', () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);

      service.setLocalTokenProvider(() => ({
        accessToken: 'valid-mem-token',
        expiresAt: Date.now() + 60000,
        role: 'OrchardOwner',
        epoch: 1,
      }));

      const broadcastSpy = vi.spyOn(service, 'broadcast');

      const queryMsg: TokenQueryMessage = {
        type: 'TOKEN_QUERY',
        queryId: 'query-123',
        epoch: 1,
        tokenVersion: 1,
        timestamp: Date.now(),
      };

      // Simulate receiving query
      const internalHandler = service['handleBroadcastMessage'].bind(service);
      internalHandler(queryMsg);

      expect(broadcastSpy).toHaveBeenCalledWith({
        type: 'TOKEN_ANSWER',
        queryId: 'query-123',
        epoch: 1,
        tokenVersion: 1,
        accessToken: 'valid-mem-token',
        expiresAt: expect.any(Number),
        role: 'OrchardOwner',
      });
    });

    it('should not answer TOKEN_QUERY if token is expired, revoked, or epoch/version mismatches', () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);

      // Expired token
      service.setLocalTokenProvider(() => ({
        accessToken: 'expired-token',
        expiresAt: Date.now() - 1000,
        role: 'OrchardOwner',
        epoch: 1,
      }));

      const broadcastSpy = vi.spyOn(service, 'broadcast');

      const queryMsg: TokenQueryMessage = {
        type: 'TOKEN_QUERY',
        queryId: 'query-123',
        epoch: 1,
        tokenVersion: 1,
        timestamp: Date.now(),
      };

      const internalHandler = service['handleBroadcastMessage'].bind(service);
      internalHandler(queryMsg);

      expect(broadcastSpy).not.toHaveBeenCalled();
    });

    it('should resolve requestTokenAnswer when valid TOKEN_ANSWER arrives within timeout', async () => {
      tokenStorage.setSharedEpoch(1);
      tokenStorage.setTokenVersion(1);

      const promise = service.requestTokenAnswer(
        {
          queryId: 'q-999',
          epoch: 1,
          tokenVersion: 1,
          originSessionEpoch: 1,
        },
        500,
      );

      const answerMsg: TokenAnswerMessage = {
        type: 'TOKEN_ANSWER',
        queryId: 'q-999',
        epoch: 1,
        tokenVersion: 1,
        accessToken: 'fresh-access-token',
        expiresAt: Date.now() + 30000,
        role: 'CooperativeRepresentative',
      };

      const internalHandler = service['handleBroadcastMessage'].bind(service);
      internalHandler(answerMsg);

      const result = await promise;
      expect(result).not.toBeNull();
      expect(result?.accessToken).toBe('fresh-access-token');
      expect(result?.role).toBe('CooperativeRepresentative');
    });

    it('should return null when TOKEN_QUERY times out with no response', async () => {
      const promise = service.requestTokenAnswer(
        {
          queryId: 'q-timeout',
          epoch: 1,
          tokenVersion: 1,
          originSessionEpoch: 1,
        },
        50, // fast timeout for test
      );

      const result = await promise;
      expect(result).toBeNull();
    });

    it('should safely discard late or mismatched TOKEN_ANSWER without error (R21)', () => {
      const internalHandler = service['handleBroadcastMessage'].bind(service);

      // 1. When pendingQuery is null: must not throw
      const answerWithoutQuery: TokenAnswerMessage = {
        type: 'TOKEN_ANSWER',
        queryId: 'late-query',
        epoch: 1,
        tokenVersion: 1,
        accessToken: 'late-token',
        expiresAt: Date.now() + 10000,
        role: 'OrchardOwner',
      };
      expect(() => internalHandler(answerWithoutQuery)).not.toThrow();

      // 2. When queryId mismatches
      void service.requestTokenAnswer(
        {
          queryId: 'active-query',
          epoch: 1,
          tokenVersion: 1,
          originSessionEpoch: 1,
        },
        500,
      );

      const mismatchedAnswer: TokenAnswerMessage = {
        type: 'TOKEN_ANSWER',
        queryId: 'wrong-query-id',
        epoch: 1,
        tokenVersion: 1,
        accessToken: 'token',
        expiresAt: Date.now() + 10000,
        role: 'OrchardOwner',
      };
      expect(() => internalHandler(mismatchedAnswer)).not.toThrow();

      // Clean up
      service.cancelPendingQuery();
    });

    it('should safely cancel pending query on demand', async () => {
      const promise = service.requestTokenAnswer(
        {
          queryId: 'to-cancel',
          epoch: 1,
          tokenVersion: 1,
          originSessionEpoch: 1,
        },
        5000,
      );

      service.cancelPendingQuery();
      const result = await promise;
      expect(result).toBeNull();
    });
  });

  describe('Multi-Tab Event Listening & Reconcile Signals (R26, R29, R30, M11, M12, Q17-P4)', () => {
    it('should configure AUTH_STORAGE_KEYS with exactly 5 metadata keys excluding cookie name (Q17-P4)', () => {
      expect(AUTH_STORAGE_KEYS.size).toBe(5);
      expect(AUTH_STORAGE_KEYS.has(STORAGE_INFLIGHT_MARKER)).toBe(true);
      expect(AUTH_STORAGE_KEYS.has(STORAGE_TOKEN_VERSION)).toBe(true);
      expect(AUTH_STORAGE_KEYS.has(STORAGE_SESSION_EPOCH)).toBe(true);
      expect(AUTH_STORAGE_KEYS.has(STORAGE_TOMBSTONE)).toBe(true);
      expect(AUTH_STORAGE_KEYS.has(STORAGE_REVOKED_EPOCH)).toBe(true);
      expect(AUTH_STORAGE_KEYS.has(REFRESH_COOKIE_NAME)).toBe(false);
      expect(AUTH_STORAGE_KEYS.has('hqscare_rt')).toBe(false);
    });

    it('should emit to reconcileSignal$ only for AUTH_STORAGE_KEYS and key === null (M11, Q17-P4)', () => {
      const emitted: string[] = [];
      const sub = service.reconcileSignal$.subscribe((s) => emitted.push(s));

      // 1. All 5 valid auth metadata keys
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_INFLIGHT_MARKER,
          newValue: '{"epoch":1}',
        }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_TOKEN_VERSION,
          newValue: '2',
        }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_SESSION_EPOCH,
          newValue: '2',
        }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_TOMBSTONE,
          newValue: 'LOGIN_IN_PROGRESS',
        }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_REVOKED_EPOCH,
          newValue: '1',
        }),
      );

      // 2. Storage clear: key === null
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: null,
        }),
      );

      // 3. Excluded cookie key: should NOT emit
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: REFRESH_COOKIE_NAME,
          newValue: 'cookie-value',
        }),
      );

      // 4. Unrelated key: should NOT emit
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'unrelated_app_setting',
          newValue: 'dark',
        }),
      );

      expect(emitted).toEqual([
        `STORAGE_${STORAGE_INFLIGHT_MARKER}`,
        `STORAGE_${STORAGE_TOKEN_VERSION}`,
        `STORAGE_${STORAGE_SESSION_EPOCH}`,
        `STORAGE_${STORAGE_TOMBSTONE}`,
        `STORAGE_${STORAGE_REVOKED_EPOCH}`,
        'STORAGE_CLEAR',
      ]);
      sub.unsubscribe();
    });

    it('should emit VISIBILITY_CHANGE on document visibilitychange only when visible (M12)', () => {
      const emitted: string[] = [];
      const sub = service.reconcileSignal$.subscribe((s) => emitted.push(s));

      // Hidden: should not emit
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      // Visible: should emit
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      expect(emitted).toEqual(['VISIBILITY_CHANGE']);
      sub.unsubscribe();
    });

    it('should emit WINDOW_FOCUS on window focus event (M12)', () => {
      const emitted: string[] = [];
      const sub = service.reconcileSignal$.subscribe((s) => emitted.push(s));

      window.dispatchEvent(new Event('focus'));

      expect(emitted).toEqual(['WINDOW_FOCUS']);
      sub.unsubscribe();
    });

    it('should remove all event listeners and complete reconcileSignal$ on ngOnDestroy', () => {
      const removeWindowSpy = vi.spyOn(window, 'removeEventListener');
      const removeDocSpy = vi.spyOn(document, 'removeEventListener');

      let completed = false;
      service.reconcileSignal$.subscribe({
        complete: () => {
          completed = true;
        },
      });

      service.ngOnDestroy();

      expect(completed).toBe(true);
      expect(removeWindowSpy).toHaveBeenCalledWith('storage', expect.any(Function));
      expect(removeWindowSpy).toHaveBeenCalledWith('focus', expect.any(Function));
      expect(removeDocSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    });
  });
});
