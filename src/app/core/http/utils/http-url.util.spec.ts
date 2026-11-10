import { describe, expect, it } from 'vitest';
import { isExcludedAuthEndpoint, isTargetApiUrl } from './http-url.util';

describe('http-url.util', () => {
  describe('isExcludedAuthEndpoint', () => {
    it('returns true for defined excluded auth endpoint paths', () => {
      expect(isExcludedAuthEndpoint('/api/auth/login')).toBe(true);
      expect(isExcludedAuthEndpoint('/api/auth/register')).toBe(true);
      expect(isExcludedAuthEndpoint('/api/auth/refresh-token')).toBe(true);
      expect(isExcludedAuthEndpoint('/api/auth/password-reset/request')).toBe(true);
      expect(isExcludedAuthEndpoint('/api/auth/password-reset/confirm')).toBe(true);
    });

    it('returns false for non-excluded paths', () => {
      expect(isExcludedAuthEndpoint('/api/auth/logout')).toBe(false);
      expect(isExcludedAuthEndpoint('/api/users')).toBe(false);
      expect(isExcludedAuthEndpoint('/demo')).toBe(false);
    });
  });

  describe('isTargetApiUrl', () => {
    const apiBase = 'https://api.example.com/api';
    const origin = 'https://app.example.com';

    it('returns true when request strictly matches target API origin and pathname prefix', () => {
      expect(isTargetApiUrl('https://api.example.com/api/users', apiBase, origin)).toBe(true);
      expect(isTargetApiUrl('https://api.example.com/api/items/1', apiBase, origin)).toBe(true);
    });

    it('returns false when request origin differs from API origin (kills M4 bypass origin check)', () => {
      expect(isTargetApiUrl('https://evil.com/api/users', apiBase, origin)).toBe(false);
      expect(isTargetApiUrl('https://api.example.org/api/users', apiBase, origin)).toBe(false);
    });

    it('returns false when request pathname does not start with API base path', () => {
      expect(isTargetApiUrl('https://api.example.com/other/users', apiBase, origin)).toBe(false);
    });

    it('handles relative request URLs with pageOrigin matching API origin', () => {
      const sameOriginApi = 'http://localhost:4200/api';
      const pageOrigin = 'http://localhost:4200';
      expect(isTargetApiUrl('/api/users', sameOriginApi, pageOrigin)).toBe(true);
      expect(isTargetApiUrl('/other/path', sameOriginApi, pageOrigin)).toBe(false);
    });

    it('returns false for unparseable or malformed URLs', () => {
      expect(isTargetApiUrl('http://[invalid-url', apiBase, origin)).toBe(false);
    });
  });
});
