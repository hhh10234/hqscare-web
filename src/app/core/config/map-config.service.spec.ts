import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAP_CONFIG_MAX_BYTES,
  MAP_CONFIG_MAX_KEY_LENGTH,
  MAP_CONFIG_TIMEOUT_MS,
  MAP_CONFIG_URL,
  MapConfigService,
} from './map-config.service';

describe('MapConfigService', () => {
  let service: MapConfigService;
  let httpTesting: HttpTestingController;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), MapConfigService],
    });
    service = TestBed.inject(MapConfigService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('should initialize in idle state without dispatching any fetch in constructor', () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [MapConfigService],
    });
    const freshService = TestBed.inject(MapConfigService);

    expect(freshService.configState()).toBe('idle');
    expect(freshService.apiKey()).toBe('');
    expect(freshService.isKeyConfigured()).toBe(false);
    expect(freshService.configEpoch()).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should fetch once via native window.fetch with strict security options and bypass HttpClient interceptors', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    globalThis.fetch = vi
      .fn()
      .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = typeof url === 'string' ? url : url.toString();
        capturedInit = init;
        return Promise.resolve(
          new Response(JSON.stringify({ maptilerApiKey: '  test_key-123  ' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });

    const promise1 = service.ensureLoaded();
    const promise2 = service.ensureLoaded();
    expect(promise1).toBe(promise2);

    const [snap1, snap2] = await Promise.all([promise1, promise2]);
    expect(snap1).toEqual(snap2);
    expect(snap1.state).toBe('loaded');
    expect(snap1.apiKey).toBe('test_key-123');
    expect(snap1.epoch).toBe(1);
    expect(service.isKeyConfigured()).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe(MAP_CONFIG_URL);
    expect(capturedInit?.method).toBe('GET');
    expect(capturedInit?.cache).toBe('no-store');
    expect(capturedInit?.credentials).toBe('omit');
    expect(capturedInit?.redirect).toBe('error');
    expect(capturedInit?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(capturedInit?.headers).get('Accept')).toBe('application/json');

    // Subsequent ensureLoaded returns cached snapshot without re-fetching
    const cached = await service.ensureLoaded();
    expect(cached).toEqual(snap1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('should classify HTTP 404 and Angular/Vite SPA HTML fallback responses as absent', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    const snap404 = await service.ensureLoaded();
    expect(snap404.state).toBe('absent');
    expect(snap404.apiKey).toBe('');
    expect(service.isKeyConfigured()).toBe(false);

    // HTTP 200 with Content-Type: text/html (even if larger than 4096 bytes) -> absent
    const largeHtml = `<!doctype html><html><body>${'x'.repeat(5000)}</body></html>`;
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(largeHtml, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
    const snapHtmlHeader = await service.reload();
    expect(snapHtmlHeader.state).toBe('absent');
    expect(snapHtmlHeader.apiKey).toBe('');

    // HTTP 200 without text/html header but starting with <!doctype html or <html> -> absent
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response('  <HTML><head></head><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
    );
    const snapHtmlBody = await service.reload();
    expect(snapHtmlBody.state).toBe('absent');
    expect(snapHtmlBody.apiKey).toBe('');

    // Empty / whitespace maptilerApiKey -> absent
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ maptilerApiKey: '   ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const snapEmptyKey = await service.reload();
    expect(snapEmptyKey.state).toBe('absent');
    expect(snapEmptyKey.apiKey).toBe('');
  });

  it('should reject oversize payloads, malformed JSON, unknown fields, and invalid keys as invalid', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const invalidCases: { name: string; res: Response }[] = [
      {
        name: 'Content-Length > 4096',
        res: new Response('{"maptilerApiKey":"valid"}', {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(MAP_CONFIG_MAX_BYTES + 1),
          },
        }),
      },
      {
        name: 'Body text > 4096',
        res: new Response(
          JSON.stringify({ maptilerApiKey: 'a'.repeat(MAP_CONFIG_MAX_BYTES + 10) }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      },
      {
        name: 'Malformed JSON',
        res: new Response('{bad', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
      {
        name: 'Array payload',
        res: new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
      {
        name: 'Missing maptilerApiKey',
        res: new Response('{}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
      {
        name: 'Unknown extra field',
        res: new Response(JSON.stringify({ maptilerApiKey: 'valid_123', extra: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
      {
        name: 'Non-string key',
        res: new Response(JSON.stringify({ maptilerApiKey: 12345 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
      {
        name: 'Key exceeds max length 128',
        res: new Response(
          JSON.stringify({ maptilerApiKey: 'k'.repeat(MAP_CONFIG_MAX_KEY_LENGTH + 1) }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      },
      {
        name: 'Key with disallowed characters',
        res: new Response(JSON.stringify({ maptilerApiKey: 'bad key!?' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
    ];

    for (const testCase of invalidCases) {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(testCase.res);
      const snap = await service.reload();
      expect(snap.state, testCase.name).toBe('invalid');
      expect(snap.apiKey, testCase.name).toBe('');
      expect(service.isKeyConfigured(), testCase.name).toBe(false);
    }

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it('should classify HTTP 500, network failures, and 3000ms timeouts as error', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(new Response('Server Error', { status: 500 }));
    const snap500 = await service.ensureLoaded();
    expect(snap500.state).toBe('error');
    expect(snap500.apiKey).toBe('');

    globalThis.fetch = vi.fn().mockRejectedValueOnce(new Error('Network down'));
    const snapNet = await service.reload();
    expect(snapNet.state).toBe('error');

    // Timeout after MAP_CONFIG_TIMEOUT_MS aborts AbortController
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    globalThis.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const timeoutPromise = service.reload();
    await vi.advanceTimersByTimeAsync(MAP_CONFIG_TIMEOUT_MS + 10);
    const snapTimeout = await timeoutPromise;

    expect(capturedSignal?.aborted).toBe(true);
    expect(snapTimeout.state).toBe('error');
    expect(snapTimeout.apiKey).toBe('');
  });

  it('should abort in-flight request on reload, drop stale late completions, and bump configEpoch on effective changes', async () => {
    let resolveFirst!: (res: Response) => void;
    let firstSignal: AbortSignal | undefined;

    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce((_url: string, init?: RequestInit) => {
        firstSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      })
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ maptilerApiKey: 'second_key_abc' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ maptilerApiKey: 'third_key_xyz' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const firstLoad = service.ensureLoaded();
    expect(service.configState()).toBe('loading');
    expect(firstSignal?.aborted).toBe(false);

    // Reload supersedes firstLoad immediately
    const secondLoad = service.reload();
    expect(firstSignal?.aborted).toBe(true);

    const snap2 = await secondLoad;
    expect(snap2.state).toBe('loaded');
    expect(snap2.apiKey).toBe('second_key_abc');
    const epochAfterSecond = service.configEpoch();
    expect(epochAfterSecond).toBeGreaterThanOrEqual(1);

    // Resolve stale first response late -> must NOT overwrite second_key_abc or bump epoch
    resolveFirst(
      new Response(JSON.stringify({ maptilerApiKey: 'stale_first_key' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await firstLoad;

    expect(service.configState()).toBe('loaded');
    expect(service.apiKey()).toBe('second_key_abc');
    expect(service.configEpoch()).toBe(epochAfterSecond);

    // Reloading from loaded immediately revokes key & increments epoch, then commits third key
    const thirdPromise = service.reload();
    expect(service.apiKey()).toBe('');
    expect(service.configEpoch()).toBeGreaterThan(epochAfterSecond);
    const snap3 = await thirdPromise;
    expect(snap3.state).toBe('loaded');
    expect(snap3.apiKey).toBe('third_key_xyz');
    expect(service.configEpoch()).toBeGreaterThan(epochAfterSecond + 1);
  });
});
