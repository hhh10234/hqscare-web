import { TestBed } from '@angular/core/testing';
import { TokenStorageService } from './token-storage.service';
import {
  REFRESH_COOKIE_NAME,
  STORAGE_TOKEN_VERSION,
  STORAGE_INFLIGHT_MARKER,
} from './constants/auth-storage.constants';
import { AttemptCancelledError } from './utils/auth-errors.util';

describe('TokenStorageService', () => {
  let service: TokenStorageService;

  beforeEach(() => {
    localStorage.clear();
    // Clear cookies
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });

    TestBed.configureTestingModule({
      providers: [TokenStorageService],
    });
    service = TestBed.inject(TokenStorageService);
  });

  afterEach(() => {
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const eqPos = c.indexOf('=');
      const name = eqPos > -1 ? c.substring(0, eqPos).trim() : c.trim();
      document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    });
  });

  describe('In-Memory Access Token & Poison Pill', () => {
    it('should hold access token strictly in memory and allow setting and clearing', () => {
      expect(service.accessToken()).toBeNull();
      service.setAccessToken('test-access-token-123');
      expect(service.accessToken()).toBe('test-access-token-123');
      service.clearAccessToken();
      expect(service.accessToken()).toBeNull();
    });

    it('should initialize isRevoked as false and allow setting poison pill with epoch', () => {
      expect(service.isRevoked()).toBe(false);
      expect(service.getRevokedAtEpoch()).toBeNull();

      service.setRevoked(true, 3);
      expect(service.isRevoked()).toBe(true);
      expect(service.getRevokedAtEpoch()).toBe(3);

      service.setRevoked(true);
      expect(service.isRevoked()).toBe(true);
      expect(service.getRevokedAtEpoch()).toBeNull();

      service.setRevoked(false);
      expect(service.isRevoked()).toBe(false);
      expect(service.getRevokedAtEpoch()).toBeNull();
    });
  });

  describe('Cookie Operations', () => {
    it('should write, read and delete cookie correctly', () => {
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
      service.writeCookie(REFRESH_COOKIE_NAME, 'sample_refresh_token_xyz');
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBe('sample_refresh_token_xyz');

      service.deleteCookie(REFRESH_COOKIE_NAME);
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
    });

    it('should return null from getRefreshToken when isRevoked is true', () => {
      service.writeCookie(REFRESH_COOKIE_NAME, 'valid-token');
      expect(service.getRefreshToken()).toBe('valid-token');

      service.setRevoked(true);
      expect(service.getRefreshToken()).toBeNull();
    });

    it('should return null from getRefreshToken when tombstone is present', () => {
      service.writeCookie(REFRESH_COOKIE_NAME, 'valid-token');
      expect(service.getRefreshToken()).toBe('valid-token');

      service.setTombstone('LOGOUT');
      expect(service.getRefreshToken()).toBeNull();
    });

    it('should return true for hasRawRefreshCookie even if isRevoked or tombstone is present', () => {
      expect(service.hasRawRefreshCookie()).toBe(false);
      service.writeCookie(REFRESH_COOKIE_NAME, 'raw-cookie-val');
      service.setRevoked(true, 1);
      service.setTombstone('LOGOUT');

      expect(service.getRefreshToken()).toBeNull();
      expect(service.hasRawRefreshCookie()).toBe(true);
    });
  });

  describe('Token Version & Epoch Management', () => {
    it('should return null for missing or invalid token_version without defaulting to 1', () => {
      expect(service.getTokenVersion()).toBeNull();
      localStorage.setItem(STORAGE_TOKEN_VERSION, 'invalid');
      expect(service.getTokenVersion()).toBeNull();
      localStorage.setItem(STORAGE_TOKEN_VERSION, '-5');
      expect(service.getTokenVersion()).toBeNull();
    });

    it('should get, set and increment token version correctly', () => {
      service.setTokenVersion(1);
      expect(service.getTokenVersion()).toBe(1);
      const next = service.incrementTokenVersion();
      expect(next).toBe(2);
      expect(service.getTokenVersion()).toBe(2);
    });

    it('should get, set and increment shared session epoch with default 1', () => {
      expect(service.getSharedEpoch()).toBe(1);
      service.setSharedEpoch(5);
      expect(service.getSharedEpoch()).toBe(5);
      const next = service.incrementSharedEpoch();
      expect(next).toBe(6);
      expect(service.getSharedEpoch()).toBe(6);
    });
  });

  describe('Persistent Tombstone & Revoked Epoch', () => {
    it('should manage tombstone correctly', () => {
      expect(service.hasTombstone()).toBe(false);
      expect(service.getTombstone()).toBeNull();

      service.setTombstone('REVOKED_REASON');
      expect(service.hasTombstone()).toBe(true);
      expect(service.getTombstone()).toBe('REVOKED_REASON');

      service.clearTombstone();
      expect(service.hasTombstone()).toBe(false);
      expect(service.getTombstone()).toBeNull();
    });

    it('should manage revoked_epoch correctly', () => {
      expect(service.getRevokedEpoch()).toBeNull();
      service.setRevokedEpoch(3);
      expect(service.getRevokedEpoch()).toBe(3);
      service.clearRevokedEpoch();
      expect(service.getRevokedEpoch()).toBeNull();
    });
  });

  describe('Inflight Marker Management', () => {
    it('should set, get and clear inflight marker', () => {
      expect(service.getInflightMarker()).toBeNull();

      const marker = {
        holderId: 'tab-1-uuid',
        refreshingTokenVersion: 2,
        epoch: 1,
      };
      service.setInflightMarker(marker);

      const retrieved = service.getInflightMarker();
      expect(retrieved).not.toBeNull();
      expect(retrieved?.holderId).toBe('tab-1-uuid');
      expect(retrieved?.refreshingTokenVersion).toBe(2);
      expect(retrieved?.epoch).toBe(1);

      service.clearInflightMarker();
      expect(service.getInflightMarker()).toBeNull();
    });

    it('should handle corrupt or invalid JSON in inflight marker safely', () => {
      localStorage.setItem(STORAGE_INFLIGHT_MARKER, 'invalid-json{{{');
      expect(service.getInflightMarker()).toBeNull();

      localStorage.setItem(STORAGE_INFLIGHT_MARKER, JSON.stringify({ wrongField: 123 }));
      expect(service.getInflightMarker()).toBeNull();
    });
  });

  describe('Verified Cookie Commit (R18)', () => {
    it('should commit token version and clear marker when cookie write is verified', () => {
      service.setTokenVersion(1);
      service.setInflightMarker({
        holderId: 'tab-owner',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      const success = service.commitRefreshTokenRotation('valid_new_token_abc');
      expect(success).toBe(true);
      expect(service.getTokenVersion()).toBe(2);
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBe('valid_new_token_abc');
      expect(service.getInflightMarker()).toBeNull();
      expect(service.isRevoked()).toBe(false);
      expect(service.hasTombstone()).toBe(false);
    });

    it('should fail-closed, keep marker, set isRevoked and tombstone when cookie verification fails', () => {
      service.setTokenVersion(1);
      service.setInflightMarker({
        holderId: 'tab-owner',
        refreshingTokenVersion: 1,
        epoch: 1,
      });

      // Spy on writeCookie to simulate cookie setter failure (e.g. storage blocked/no-op)
      vi.spyOn(service, 'writeCookie').mockImplementation(() => {
        // do not actually set document.cookie
      });

      const success = service.commitRefreshTokenRotation('desired_new_token');
      expect(success).toBe(false);
      // token_version must NOT be incremented
      expect(service.getTokenVersion()).toBe(1);
      // In-flight marker must NOT be deleted
      expect(service.getInflightMarker()).not.toBeNull();
      // Poison pill and tombstone must be set
      expect(service.isRevoked()).toBe(true);
      expect(service.hasTombstone()).toBe(true);
      expect(service.getTombstone()).toBe('COOKIE_VERIFY_FAILED');
    });
  });

  describe('Session Recovery on Login (T9)', () => {
    it('should execute full 7-step recovery sequence successfully', () => {
      // Setup dirty state: tombstone, revoked_epoch, poison pill, old versions
      service.setTombstone('OLD_TOMBSTONE');
      service.setRevokedEpoch(2);
      service.setSharedEpoch(2);
      service.setTokenVersion(5);
      service.setRevoked(true);
      service.setInflightMarker({
        holderId: 'old-tab',
        refreshingTokenVersion: 5,
        epoch: 2,
      });

      const ok = service.recoverSessionOnLogin('brand_new_refresh_token', 'new_access_token');
      expect(ok).toBe(true);

      // (1) New cookie set
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBe('brand_new_refresh_token');
      // (2) Epoch incremented: 2 -> 3
      expect(service.getSharedEpoch()).toBe(3);
      // (3) Token version reset to 1
      expect(service.getTokenVersion()).toBe(1);
      // (4) Old revoked_epoch consumed (2 < 3)
      expect(service.getRevokedEpoch()).toBeNull();
      // (5) Tombstone cleared & marker cleared
      expect(service.hasTombstone()).toBe(false);
      expect(service.getInflightMarker()).toBeNull();
      // (6) isRevoked reset
      expect(service.isRevoked()).toBe(false);
      // (7) Access token loaded in memory
      expect(service.accessToken()).toBe('new_access_token');
    });

    it('should throw AttemptCancelledError if attemptEpoch does not match latestSharedEpoch before write (M25)', () => {
      service.setSharedEpoch(2);

      expect(() => {
        service.recoverSessionOnLogin({
          attemptEpoch: 1, // Stale attempt!
          refreshToken: 'rt-stale',
          newAccessToken: 'at-stale',
        });
      }).toThrow(AttemptCancelledError);

      // Verify no changes were made to storage
      expect(service.getSharedEpoch()).toBe(2);
      expect(service.hasTombstone()).toBe(false);
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
    });

    it('should throw AttemptCancelledError if validateAttempt returns false before write', () => {
      service.setSharedEpoch(1);

      expect(() => {
        service.recoverSessionOnLogin({
          attemptEpoch: 1,
          validateAttempt: () => false, // Cancelled!
          refreshToken: 'rt-cancelled',
          newAccessToken: 'at-cancelled',
        });
      }).toThrow(AttemptCancelledError);

      expect(service.getSharedEpoch()).toBe(1);
      expect(service.hasTombstone()).toBe(false);
      expect(service.readCookie(REFRESH_COOKIE_NAME)).toBeNull();
    });

    it('should set LOGIN_IN_PROGRESS at step 0 and abort if cookie write verification fails at step 2', () => {
      service.setSharedEpoch(1);
      service.setRevoked(false);

      vi.spyOn(service, 'writeCookie').mockImplementation(() => {
        // do not write cookie
      });

      const ok = service.recoverSessionOnLogin({
        attemptEpoch: 1,
        refreshToken: 'rt-fail',
        newAccessToken: 'at-fail',
      });

      expect(ok).toBe(false);
      expect(service.isRevoked()).toBe(true);
      expect(service.getRevokedAtEpoch()).toBe(2); // nextEpoch = 2
      expect(service.getTombstone()).toBe('LOGIN_IN_PROGRESS');
    });

    it('should abort if clearTombstone throws at step 6a and preserve orphan marker without reaching 6b (M26a, M26b)', () => {
      service.setSharedEpoch(1);
      service.setInflightMarker({
        holderId: 'tab-orphan',
        refreshingTokenVersion: 1,
        epoch: 1,
      });
      expect(service.getInflightMarker()).not.toBeNull();

      vi.spyOn(service, 'clearTombstone').mockImplementation(() => {
        throw new Error('Storage error at step 6a');
      });

      expect(() => {
        service.recoverSessionOnLogin({
          attemptEpoch: 1,
          refreshToken: 'rt-6a',
          newAccessToken: 'at-6a',
        });
      }).toThrow('Storage error at step 6a');

      // Memory must not have been loaded
      expect(service.accessToken()).toBeNull();
      // Tombstone LOGIN_IN_PROGRESS remains on disk
      expect(service.getTombstone()).toBe('LOGIN_IN_PROGRESS');
      // Step 6b was not reached, so orphan marker remains on disk
      expect(service.getInflightMarker()).not.toBeNull();
    });

    it('should succeed even if clearInflightMarker throws at step 6b after commit', () => {
      service.setSharedEpoch(1);

      vi.spyOn(service, 'clearInflightMarker').mockImplementation(() => {
        throw new Error('Storage error at step 6b');
      });

      const ok = service.recoverSessionOnLogin({
        attemptEpoch: 1,
        refreshToken: 'rt-6b',
        newAccessToken: 'at-6b',
      });

      expect(ok).toBe(true);
      expect(service.accessToken()).toBe('at-6b');
      expect(service.hasTombstone()).toBe(false);
    });
  });

  describe('Shared State Snapshots', () => {
    it('should read snapshot correctly and identify partially committed states', () => {
      service.setSharedEpoch(2);
      service.setTokenVersion(1);
      service.setTombstone('LOGIN_IN_PROGRESS');
      service.writeCookie(REFRESH_COOKIE_NAME, 'rt-snap');

      const snapshot = service.readSharedStateSnapshot();
      expect(snapshot.epoch).toBe(2);
      expect(snapshot.tokenVersion).toBe(1);
      expect(snapshot.tombstone).toBe('LOGIN_IN_PROGRESS');
      expect(snapshot.hasRawRtCookie).toBe(true);
      expect(snapshot.isPartiallyCommitted).toBe(true);
      expect(snapshot.ioError).toBe(false);
    });

    it('should handle storage exceptions safely in safeReadSnapshot and safeGetSharedEpoch', () => {
      vi.spyOn(service, 'getSharedEpoch').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      expect(service.safeGetSharedEpoch()).toBeNull();

      const safeSnap = service.safeReadSnapshot(5);
      expect(safeSnap.ioError).toBe(true);
      expect(safeSnap.epoch).toBe(5);
      expect(safeSnap.tombstone).toBe('IO_ERROR');
    });
  });
});
