import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateAttemptId, generateHolderId } from './auth-id.util';

describe('auth-id.util', () => {
  describe('with native crypto.randomUUID available', () => {
    it('generates non-empty attemptId with expected format', () => {
      const id = generateAttemptId();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });

    it('generates non-empty holderId with expected format', () => {
      const id = generateHolderId();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });

    it('generates distinct IDs on consecutive invocations with crypto.randomUUID', () => {
      const id1 = generateAttemptId();
      const id2 = generateAttemptId();
      expect(id1).not.toBe(id2);

      const h1 = generateHolderId();
      const h2 = generateHolderId();
      expect(h1).not.toBe(h2);
    });
  });

  describe('with fallback when crypto.randomUUID is unavailable', () => {
    let originalCrypto: Crypto | undefined;

    beforeEach(() => {
      originalCrypto = globalThis.crypto;
    });

    afterEach(() => {
      Object.defineProperty(globalThis, 'crypto', {
        value: originalCrypto,
        configurable: true,
        writable: true,
      });
    });

    it('generates formatted pseudo-random attemptId with entropy when randomUUID is undefined', () => {
      Object.defineProperty(globalThis, 'crypto', {
        value: {
          ...originalCrypto,
          randomUUID: undefined,
        },
        configurable: true,
        writable: true,
      });

      const id1 = generateAttemptId();
      const id2 = generateAttemptId();

      expect(id1.startsWith('attempt-')).toBe(true);
      expect(/^attempt-[a-z0-9]+-\d+$/.test(id1)).toBe(true);
      expect(id1).not.toBe(id2);
    });

    it('generates formatted pseudo-random holderId with entropy when randomUUID is undefined', () => {
      Object.defineProperty(globalThis, 'crypto', {
        value: {
          ...originalCrypto,
          randomUUID: undefined,
        },
        configurable: true,
        writable: true,
      });

      const h1 = generateHolderId();
      const h2 = generateHolderId();

      expect(h1.startsWith('tab-')).toBe(true);
      expect(/^tab-[a-z0-9]+-[a-z0-9]+$/.test(h1)).toBe(true);
      expect(h1).not.toBe(h2);
    });

    it('handles environment where crypto object is entirely undefined', () => {
      Object.defineProperty(globalThis, 'crypto', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      const id1 = generateAttemptId();
      const id2 = generateAttemptId();
      expect(id1.startsWith('attempt-')).toBe(true);
      expect(id1).not.toBe(id2);

      const h1 = generateHolderId();
      const h2 = generateHolderId();
      expect(h1.startsWith('tab-')).toBe(true);
      expect(h1).not.toBe(h2);
    });
  });
});
