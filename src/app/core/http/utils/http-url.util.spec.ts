import { describe, expect, it } from 'vitest';
import {
  isExcludedAuthEndpoint,
  isTargetApiUrl,
  isWorkerPortalBootstrapEndpoint,
  isWorkerPortalEndpoint,
  isWorkerPortalEndpointAllowedForScheme,
  isWorkerPortalRequestUrl,
} from './http-url.util';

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

  describe('worker-portal URL and scheme matrix guards', () => {
    it('identifies bootstrap and worker-portal endpoints strictly', () => {
      expect(isWorkerPortalBootstrapEndpoint('/api/worker-portal/bootstrap')).toBe(true);
      expect(isWorkerPortalBootstrapEndpoint('/api/worker-portal/bootstrap/')).toBe(false);
      expect(isWorkerPortalBootstrapEndpoint('/api/worker-portal/tasks/123')).toBe(false);

      expect(isWorkerPortalEndpoint('/api/worker-portal')).toBe(true);
      expect(isWorkerPortalEndpoint('/api/worker-portal/bootstrap')).toBe(true);
      expect(isWorkerPortalEndpoint('/api/worker-portal/tasks/123/photos')).toBe(true);
      expect(isWorkerPortalEndpoint('/api/worker-portals')).toBe(false);
      expect(isWorkerPortalEndpoint('/api/care-tasks/123')).toBe(false);

      expect(
        isWorkerPortalRequestUrl(
          'https://localhost:54021/api/worker-portal/tasks/1',
          'http://localhost:4200',
        ),
      ).toBe(true);
      expect(isWorkerPortalRequestUrl('http://[bad', 'http://localhost:4200')).toBe(false);
    });

    it('enforces strict purpose separation across all 19 endpoints and rejects traversal', () => {
      expect(
        isWorkerPortalEndpointAllowedForScheme('/api/worker-portal/bootstrap', 'POST', 'bootstrap'),
      ).toBe(true);
      expect(
        isWorkerPortalEndpointAllowedForScheme('/api/worker-portal/bootstrap', 'GET', 'bootstrap'),
      ).toBe(false);
      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/join',
          'POST',
          'bootstrap',
        ),
      ).toBe(false);

      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/join',
          'POST',
          'WorkerJoin',
        ),
      ).toBe(true);
      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/rejoin-requests',
          'POST',
          'WorkerJoin',
        ),
      ).toBe(true);
      expect(
        isWorkerPortalEndpointAllowedForScheme('/api/worker-portal/tasks/t1', 'GET', 'WorkerJoin'),
      ).toBe(false);

      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/rejoin-requests/r1',
          'GET',
          'WorkerRecovery',
        ),
      ).toBe(true);
      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/rejoin-requests/r1/redeem',
          'POST',
          'WorkerRecovery',
        ),
      ).toBe(true);
      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1',
          'GET',
          'WorkerRecovery',
        ),
      ).toBe(false);

      const allowedTaskEndpoints: readonly [string, string][] = [
        ['/api/worker-portal/tasks/t1', 'GET'],
        ['/api/worker-portal/tasks/t1/resources', 'GET'],
        ['/api/worker-portal/tasks/t1/target-plants', 'GET'],
        ['/api/worker-portal/tasks/t1/progress-updates', 'GET'],
        ['/api/worker-portal/tasks/t1/progress-updates', 'POST'],
        ['/api/worker-portal/tasks/t1/photos', 'POST'],
        ['/api/worker-portal/tasks/t1/photos/p1', 'GET'],
        ['/api/worker-portal/tasks/t1/complete', 'POST'],
        ['/api/worker-portal/tasks/t1/current-completion', 'GET'],
        ['/api/worker-portal/tasks/t1/current-completion/photos', 'GET'],
        ['/api/worker-portal/tasks/t1/current-completion/text-chunks', 'GET'],
        ['/api/worker-portal/tasks/t1/completion-history', 'GET'],
        ['/api/worker-portal/tasks/t1/completion-history/2/photos', 'GET'],
        ['/api/worker-portal/tasks/t1/completion-history/2/text-chunks', 'GET'],
      ];
      for (const [pathname, method] of allowedTaskEndpoints) {
        expect(isWorkerPortalEndpointAllowedForScheme(pathname, method, 'WorkerTask')).toBe(true);
      }

      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1/join',
          'POST',
          'WorkerTask',
        ),
      ).toBe(false);
      expect(
        isWorkerPortalEndpointAllowedForScheme(
          '/api/worker-portal/tasks/t1%2f../resources',
          'GET',
          'WorkerTask',
        ),
      ).toBe(false);
    });
  });
});
