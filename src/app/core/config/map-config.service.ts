import { computed, Injectable, signal } from '@angular/core';
import { MapConfigSnapshot, MapConfigState } from './map-config.model';

/**
 * Runtime URL for the git-ignored local map configuration file.
 */
export const MAP_CONFIG_URL = '/config/map-config.json';

/**
 * Maximum request timeout in milliseconds when loading runtime map configuration.
 */
export const MAP_CONFIG_TIMEOUT_MS = 3000;

/**
 * Maximum accepted byte/character length for the runtime map configuration payload.
 */
export const MAP_CONFIG_MAX_BYTES = 4096;

/**
 * Maximum accepted character length for the trimmed MapTiler API key.
 */
export const MAP_CONFIG_MAX_KEY_LENGTH = 128;

const MAPTILER_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Outcome returned by runtime map configuration response classification.
 */
interface ClassifiedMapConfigOutcome {
  readonly state: MapConfigState;
  readonly apiKey: string;
}

/**
 * Checks whether a trimmed response body represents an Angular/Vite SPA HTML fallback page.
 *
 * @param {string} bodyText - Raw response text returned by the server.
 * @returns {boolean} True when the response body starts with an HTML document marker.
 */
function isHtmlFallbackBody(bodyText: string): boolean {
  const prefix = bodyText.trimStart().slice(0, 32).toLowerCase();
  return prefix.startsWith('<!doctype html') || prefix.startsWith('<html');
}

/**
 * Parses and strictly validates the runtime map configuration JSON string.
 * Rejects malformed JSON, non-plain objects, unknown or missing keys, oversize values,
 * and keys failing the allowed character pattern without ever logging key material.
 *
 * @param {string} bodyText - Response text bounded by MAP_CONFIG_MAX_BYTES.
 * @returns {ClassifiedMapConfigOutcome} Classified configuration state and sanitized key.
 */
function parseAndValidateConfigJson(bodyText: string): ClassifiedMapConfigOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return { state: 'invalid', apiKey: '' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { state: 'invalid', apiKey: '' };
  }

  const proto: unknown = Object.getPrototypeOf(parsed);
  if (proto !== Object.prototype && proto !== null) {
    return { state: 'invalid', apiKey: '' };
  }

  const keys = Object.keys(parsed);
  if (keys.length !== 1 || keys[0] !== 'maptilerApiKey') {
    return { state: 'invalid', apiKey: '' };
  }

  const rawValue: unknown = Reflect.get(parsed, 'maptilerApiKey');
  if (typeof rawValue !== 'string') {
    return { state: 'invalid', apiKey: '' };
  }

  const trimmedKey = rawValue.trim();
  if (trimmedKey.length === 0) {
    return { state: 'absent', apiKey: '' };
  }

  if (trimmedKey.length > MAP_CONFIG_MAX_KEY_LENGTH || !MAPTILER_KEY_PATTERN.test(trimmedKey)) {
    return { state: 'invalid', apiKey: '' };
  }

  return { state: 'loaded', apiKey: trimmedKey };
}

/**
 * Singleton service that loads and validates the local runtime MapTiler API key
 * without triggering Angular HttpClient interceptors or leaking credentials.
 */
@Injectable({
  providedIn: 'root',
})
export class MapConfigService {
  private readonly _configState = signal<MapConfigState>('idle');
  private readonly _apiKey = signal<string>('');
  private readonly _configEpoch = signal<number>(0);

  /** Current runtime configuration loading/validation state. */
  readonly configState = this._configState.asReadonly();

  /** Validated trimmed MapTiler API key when loaded; empty string otherwise. */
  readonly apiKey = this._apiKey.asReadonly();

  /** Monotonic epoch incremented whenever the effective configuration state or key changes. */
  readonly configEpoch = this._configEpoch.asReadonly();

  /** Whether a valid non-empty API key is currently loaded. */
  readonly isKeyConfigured = computed<boolean>(
    () => this._configState() === 'loaded' && this._apiKey().length > 0,
  );

  private configRequestSeq = 0;
  private activeController: AbortController | null = null;
  private pendingLoadPromise: Promise<MapConfigSnapshot> | null = null;
  private lastCommittedState: MapConfigState = 'idle';
  private lastCommittedKey = '';

  /**
   * Returns a read-only snapshot of the current configuration state.
   *
   * @returns {MapConfigSnapshot} Current configuration snapshot.
   */
  public getSnapshot(): MapConfigSnapshot {
    return {
      state: this._configState(),
      apiKey: this._apiKey(),
      epoch: this._configEpoch(),
    };
  }

  /**
   * Ensures local runtime configuration is loaded once using single-flight deduplication.
   * Returns the cached snapshot when already settled; performs a network fetch only from 'idle'.
   *
   * @returns {Promise<MapConfigSnapshot>} Resolved configuration snapshot.
   */
  public ensureLoaded(): Promise<MapConfigSnapshot> {
    if (this.pendingLoadPromise !== null) {
      return this.pendingLoadPromise;
    }
    if (this._configState() !== 'idle') {
      return Promise.resolve(this.getSnapshot());
    }
    const requestSeq = ++this.configRequestSeq;
    return this.beginFetch(requestSeq);
  }

  /**
   * Cancels any in-flight configuration request, invalidates prior loaded credentials,
   * and fetches the local runtime configuration file again.
   *
   * @returns {Promise<MapConfigSnapshot>} Resolved configuration snapshot from the latest request.
   */
  public reload(): Promise<MapConfigSnapshot> {
    const requestSeq = ++this.configRequestSeq;
    if (this.activeController) {
      try {
        this.activeController.abort();
      } catch {
        // Ignore abort errors
      }
      this.activeController = null;
    }
    this.pendingLoadPromise = null;

    if (this._configState() === 'loaded' || this._apiKey().length > 0) {
      this._apiKey.set('');
      this._configState.set('loading');
      this.lastCommittedState = 'loading';
      this.lastCommittedKey = '';
      this._configEpoch.update((epoch) => epoch + 1);
    } else {
      this._configState.set('loading');
    }

    return this.beginFetch(requestSeq);
  }

  /**
   * Starts a tracked cancellable fetch for the given sequence number.
   *
   * @param {number} requestSeq - Monotonic request sequence identifier.
   * @returns {Promise<MapConfigSnapshot>} Promise resolving with the latest snapshot.
   */
  private beginFetch(requestSeq: number): Promise<MapConfigSnapshot> {
    this._configState.set('loading');
    const controller = new AbortController();
    this.activeController = controller;
    const loadPromise = this.executeFetch(requestSeq, controller);
    this.pendingLoadPromise = loadPromise;
    return loadPromise;
  }

  /**
   * Executes the native window.fetch request with AbortController timeout and sequence guard.
   *
   * @param {number} requestSeq - Monotonic request sequence identifier.
   * @param {AbortController} controller - Controller bound to this specific fetch attempt.
   * @returns {Promise<MapConfigSnapshot>} Settled snapshot after request completion.
   */
  private async executeFetch(
    requestSeq: number,
    controller: AbortController,
  ): Promise<MapConfigSnapshot> {
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, MAP_CONFIG_TIMEOUT_MS);

    try {
      const response = await window.fetch(MAP_CONFIG_URL, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (requestSeq !== this.configRequestSeq) {
        return this.getSnapshot();
      }

      const outcome = await this.classifyResponse(response);
      if (requestSeq !== this.configRequestSeq) {
        return this.getSnapshot();
      }

      return this.commitOutcome(outcome.state, outcome.apiKey);
    } catch {
      if (requestSeq !== this.configRequestSeq) {
        return this.getSnapshot();
      }
      return this.commitOutcome('error', '');
    } finally {
      clearTimeout(timeoutId);
      if (this.activeController === controller) {
        this.activeController = null;
      }
      if (requestSeq === this.configRequestSeq) {
        this.pendingLoadPromise = null;
      }
    }
  }

  /**
   * Classifies an HTTP Response into a validated runtime configuration outcome.
   * Treats both HTTP 404 and Angular/Vite SPA HTML fallbacks as 'absent'.
   *
   * @param {Response} response - Fetch Response object.
   * @returns {Promise<ClassifiedMapConfigOutcome>} Validated configuration outcome.
   */
  private async classifyResponse(response: Response): Promise<ClassifiedMapConfigOutcome> {
    if (response.status === 404) {
      return { state: 'absent', apiKey: '' };
    }

    if (response.status !== 200) {
      return { state: 'error', apiKey: '' };
    }

    const contentType = response.headers.get('Content-Type') ?? '';
    if (contentType.toLowerCase().includes('text/html')) {
      return { state: 'absent', apiKey: '' };
    }

    const rawContentLength = response.headers.get('Content-Length');
    if (rawContentLength !== null && rawContentLength.trim().length > 0) {
      const trimmedLen = rawContentLength.trim();
      if (!/^\d+$/.test(trimmedLen) || Number(trimmedLen) > MAP_CONFIG_MAX_BYTES) {
        return { state: 'invalid', apiKey: '' };
      }
    }

    const bodyText = await response.text();
    if (isHtmlFallbackBody(bodyText)) {
      return { state: 'absent', apiKey: '' };
    }

    if (bodyText.length > MAP_CONFIG_MAX_BYTES) {
      return { state: 'invalid', apiKey: '' };
    }

    return parseAndValidateConfigJson(bodyText);
  }

  /**
   * Commits a validated configuration outcome to reactive signals and advances configEpoch
   * whenever the effective state or API key changes.
   *
   * @param {MapConfigState} nextState - Validated configuration state.
   * @param {string} nextApiKey - Validated API key or empty string.
   * @returns {MapConfigSnapshot} Updated immutable snapshot.
   */
  private commitOutcome(nextState: MapConfigState, nextApiKey: string): MapConfigSnapshot {
    const hasChanged =
      nextState !== this.lastCommittedState || nextApiKey !== this.lastCommittedKey;

    this._configState.set(nextState);
    this._apiKey.set(nextApiKey);
    this.lastCommittedState = nextState;
    this.lastCommittedKey = nextApiKey;

    if (hasChanged) {
      this._configEpoch.update((epoch) => epoch + 1);
    }

    return this.getSnapshot();
  }
}
