import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpTimeoutError, withTimeout } from './async-timeout.util';

describe('async-timeout.util', () => {
  describe('HttpTimeoutError', () => {
    it('initializes with default message and correct name', () => {
      const err = new HttpTimeoutError();
      expect(err.name).toBe('HttpTimeoutError');
      expect(err.message).toBe('Request timed out');
      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(HttpTimeoutError);
    });

    it('initializes with custom message', () => {
      const err = new HttpTimeoutError('Custom timeout occurred');
      expect(err.name).toBe('HttpTimeoutError');
      expect(err.message).toBe('Custom timeout occurred');
    });
  });

  describe('withTimeout', () => {
    beforeEach(() => {
      vi.useRealTimers();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('resolves with the promise value when promise settles before timeout', async () => {
      const result = await withTimeout(Promise.resolve('success-value'), 500);
      expect(result).toBe('success-value');
    });

    it('rejects with the original error when promise rejects before timeout', async () => {
      const originalError = new Error('Original failure');
      await expect(withTimeout(Promise.reject(originalError), 500)).rejects.toThrow(
        'Original failure',
      );
    });

    it('rejects with HttpTimeoutError when timeout expires first', async () => {
      const neverResolving = new Promise<string>((_resolve) => {
        void _resolve;
      });
      const promise = withTimeout(neverResolving, 50);
      await expect(promise).rejects.toThrow(HttpTimeoutError);
      await expect(promise).rejects.toThrow('Operation timed out after 50ms');
    });

    it('cleans up timeout timer upon promise resolution', async () => {
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
      const result = await withTimeout(Promise.resolve('done'), 1000);
      expect(result).toBe('done');
      expect(clearSpy).toHaveBeenCalled();
    });

    it('cleans up timeout timer upon promise rejection', async () => {
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
      try {
        await withTimeout(Promise.reject(new Error('fail')), 1000);
      } catch {
        // expected
      }
      expect(clearSpy).toHaveBeenCalled();
    });
  });
});
