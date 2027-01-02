import { ApplicationInitStatus, Component, ComponentRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import SimpleGeometry from 'ol/geom/SimpleGeometry';
import ImageTile from 'ol/ImageTile';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import MapBrowserEvent from 'ol/MapBrowserEvent';
import { fromLonLat, toLonLat } from 'ol/proj';
import BuilderGroup from 'ol/render/canvas/BuilderGroup';
import { renderFeature } from 'ol/renderer/vector';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Stroke, Style } from 'ol/style';
import TileState from 'ol/TileState';
import { providePrimeNG } from 'primeng/config';
import { Dialog } from 'primeng/dialog';
import { Tooltip } from 'primeng/tooltip';
import { vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

declare module 'vitest/browser' {
  interface UserEventClickOptions {
    position?: { x: number; y: number };
    force?: boolean;
    noWaitAfter?: boolean;
    button?: 'left' | 'right' | 'middle';
    clickCount?: number;
    delay?: number;
  }
}
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { MapConfigService } from '@core/config/map-config.service';
import { AppPreset } from '@core/theme/constants/app-preset.constants';
import {
  CanonicalVertex,
  LinearRing,
  LineStringCoordinates,
  PolygonCoordinates,
  PositionHoverSummary,
} from '../models/orchard-geo.model';
import {
  hasLinearRingSelfIntersection,
  validateLinearRing,
  validatePolygonCoordinates,
} from '../utils/orchard-geo.util';
import { MapEditorComponent } from './map-editor';

/**
 * Normalizes OpenLayers StyleFunction result into a guaranteed non-empty array of Style objects.
 * Throws explicit descriptive error if style function returned void or null.
 *
 * @param {Style | Style[] | void} result - The return value of OpenLayers StyleFunction.
 * @returns {Style[]} Normalized array of Style instances.
 */
function getStylesArray(result: Style | Style[] | void): Style[] {
  if (!result) {
    throw new Error('Expected Style or Style[] from style function, got void or null');
  }
  return Array.isArray(result) ? result : [result];
}

describe('MapEditorComponent', () => {
  const FAKE_MAPTILER_KEY = 'test-fake-key-12345';
  const DEFAULT_TILEJSON_URL = `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${FAKE_MAPTILER_KEY}`;
  const DEFAULT_TILE_TEMPLATE = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${FAKE_MAPTILER_KEY}`;
  const DEFAULT_ATTRIBUTION_HTML =
    '<a href="https://www.maptiler.com/copyright/" target="_blank">&copy; MapTiler</a> ' +
    '<a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a>';

  let component: MapEditorComponent;
  let componentRef: ComponentRef<MapEditorComponent>;
  let fixture: ComponentFixture<MapEditorComponent>;
  let translate: TranslateService;
  let originalFetch: typeof globalThis.fetch;
  let fetchHistory: { url: string; init?: RequestInit }[] = [];
  let configFetchHistoryCount = 0;
  let cachedTile256Blob: Blob;
  let cachedTile512Blob: Blob;

  const validPolygonCoords: PolygonCoordinates = [
    // Exterior ring
    [
      [106.68, 10.77],
      [106.7, 10.77],
      [106.7, 10.79],
      [106.68, 10.79],
      [106.68, 10.77],
    ],
    // Interior hole ring
    [
      [106.685, 10.775],
      [106.695, 10.775],
      [106.695, 10.785],
      [106.685, 10.785],
      [106.685, 10.775],
    ],
  ];

  const VALID_1X1_PNG_BYTES = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);

  /**
   * Creates a valid, decodable 1x1 PNG Blob for testing tileSize dimension mismatch fail-closed handling.
   *
   * @returns {Blob} Decodable 1x1 PNG blob.
   */
  function createValidPngBlob(): Blob {
    return new Blob([VALID_1X1_PNG_BYTES], { type: 'image/png' });
  }

  /**
   * Creates a valid square raster tile PNG Blob with dark canopy and light soil quadrants
   * for natural browser decoding and visual contrast verification.
   *
   * @param {256 | 512} size - Square pixel dimension.
   * @returns {Promise<Blob>} Decodable PNG blob matching exact pixel dimensions.
   */
  function createSquareTilePngBlob(size: 256 | 512): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      ctx.fillStyle = '#16301a';
      ctx.fillRect(0, 0, half, half);
      ctx.fillRect(half, half, half, half);
      ctx.fillStyle = '#e8e0c8';
      ctx.fillRect(half, 0, half, half);
      ctx.fillRect(0, half, half, half);
    }
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to create ${size}x${size} PNG blob`));
        }
      }, 'image/png');
    });
  }

  /**
   * Returns recorded external requests targeting api.maptiler.com or non-same-origin URLs.
   *
   * @returns {Array<{ url: string; init?: RequestInit }>} Filtered external request list.
   */
  function getExternalRequests(): { url: string; init?: RequestInit }[] {
    return fetchHistory.filter(
      (entry) =>
        entry.url.includes('api.maptiler.com') ||
        (!entry.url.startsWith('/') &&
          !entry.url.startsWith(window.location.origin) &&
          !entry.url.startsWith('blob:')),
    );
  }

  /**
   * Waits for async post-consent TileJSON metadata validation and XYZ TileLayer attachment.
   *
   * @returns {Promise<TileLayer<XYZ>>} Attached TileLayer instance.
   */
  async function waitForTileLayerAttached(): Promise<TileLayer<XYZ>> {
    const start = performance.now();
    while (performance.now() - start < 4000) {
      fixture.detectChanges();
      const layer: unknown = Reflect.get(component, 'tileLayer');
      if (layer instanceof TileLayer) {
        await fixture.whenStable();
        fixture.detectChanges();
        return layer;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out waiting for MapTiler TileLayer attachment after consent');
  }

  /**
   * Waits for post-consent fail-closed tileError transition when metadata or probe fails.
   *
   * @returns {Promise<void>} Resolves once tileError becomes true.
   */
  async function waitForTileErrorSet(): Promise<void> {
    const start = performance.now();
    while (performance.now() - start < 4000) {
      fixture.detectChanges();
      if (component.tileError()) {
        await fixture.whenStable();
        fixture.detectChanges();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out waiting for fail-closed tileError to become true');
  }

  /**
   * Rethrows combined primary test error and cleanup failure after try-finally settlement.
   *
   * @param hasPrimaryError Whether the primary test body threw an error.
   * @param primaryError The primary error thrown by the test body, if any.
   * @param hasCleanupError Whether the deferred cleanup block threw an error.
   * @param cleanupError The error thrown by the cleanup block, if any.
   * @returns Void, or throws the appropriate single or combined error.
   */
  function rethrowCombinedErrors(
    hasPrimaryError: boolean,
    primaryError: unknown,
    hasCleanupError: boolean,
    cleanupError: unknown,
  ): void {
    if (hasPrimaryError && hasCleanupError) {
      const primaryMsg =
        primaryError instanceof Error ? primaryError.message : String(primaryError);
      const cleanupMsg =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      const message = `Both test body and failure cleanup failed: ${primaryMsg} | Cleanup: ${cleanupMsg}`;
      if (typeof AggregateError === 'function') {
        const aggErr = new AggregateError([primaryError, cleanupError], message, {
          cause: cleanupError,
        });
        Reflect.set(aggErr, 'cause', cleanupError);
        throw aggErr;
      }
      const combined = new Error(message, { cause: cleanupError });
      Reflect.set(combined, 'cause', cleanupError);
      throw combined;
    }
    if (hasPrimaryError) {
      throw primaryError;
    }
    if (hasCleanupError) {
      throw cleanupError;
    }
  }

  class MockResizeObserver {
    observe(): void {
      // Mock implementation
    }
    unobserve(): void {
      // Mock implementation
    }
    disconnect(): void {
      // Mock implementation
    }
  }

  function isStringRecord(val: unknown): val is Record<string, string> {
    if (typeof val !== 'object' || val === null || Array.isArray(val)) {
      return false;
    }
    for (const [k, v] of Object.entries(val)) {
      if (typeof k !== 'string' || typeof v !== 'string') {
        return false;
      }
    }
    return true;
  }

  let viCatalog: Record<string, string> = {};
  let originalBodyStyle = '';
  let originalResizeObserver: typeof globalThis.ResizeObserver;

  beforeAll(async () => {
    originalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver;
    cachedTile256Blob = await createSquareTilePngBlob(256);
    cachedTile512Blob = await createSquareTilePngBlob(512);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/i18n/vi.json', { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Failed to load /i18n/vi.json: status ${res.status}`);
      }
      const rawJson: unknown = await res.json();
      if (!isStringRecord(rawJson)) {
        throw new Error('Parsed /i18n/vi.json is not a valid Record<string, string>');
      }
      viCatalog = rawJson;
    } finally {
      clearTimeout(timer);
    }
  });

  afterAll(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    fetchHistory = [];
    configFetchHistoryCount = 0;
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
        const urlStr =
          typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
        fetchHistory.push({ url: urlStr, init });
        if (
          (urlStr.includes('/i18n/vi.json') ||
            urlStr.includes('/assets/maptiler/maptiler-logo.svg')) &&
          originalFetch
        ) {
          return originalFetch(url, init);
        }
        if (urlStr === '/config/map-config.json') {
          return Promise.resolve(
            new Response(JSON.stringify({ maptilerApiKey: FAKE_MAPTILER_KEY }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        if (urlStr === DEFAULT_TILEJSON_URL) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                tiles: [DEFAULT_TILE_TEMPLATE],
                minzoom: 0,
                maxzoom: 20,
                tileSize: 256,
                attribution: DEFAULT_ATTRIBUTION_HTML,
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          );
        }
        if (
          urlStr.startsWith('https://api.maptiler.com/tiles/satellite-v2/') &&
          urlStr.endsWith(`?key=${FAKE_MAPTILER_KEY}`)
        ) {
          return Promise.resolve(
            new Response(cachedTile256Blob, {
              status: 200,
              headers: { 'Content-Type': 'image/jpeg' },
            }),
          );
        }
        return Promise.reject(new Error(`Fail-closed unexpected fetch call: ${urlStr}`));
      });

    await TestBed.configureTestingModule({
      imports: [MapEditorComponent],
      providers: [provideTranslateService()],
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'vi',
      {
        ...viCatalog,
        'Geometry Map': 'Bản đồ vườn',
        'Invalid geometry': 'Hình học chưa hợp lệ',
        'Valid geometry': 'Hình học hợp lệ',
        'Geometry warnings': 'Cảnh báo hình học',
        'Map base tiles are currently unavailable. Standard coordinate grid is displayed.':
          'Nền bản đồ không khả dụng',
        Dismiss: 'Bỏ qua',
        points: 'điểm',
        'Select ring': 'Chọn vành đai',
        'Delete Hole': 'Xóa lỗ thủng này',
        'Add Vertex': 'Thêm điểm',
        'Delete Vertex': 'Xóa điểm',
        Actions: 'Thao tác',
        View: 'Xem',
        'Draw Boundary': 'Vẽ ranh giới',
        'Add Hole': 'Vẽ lỗ thủng',
        'Modify Vertices': 'Sửa điểm',
        'Toggle base map': 'Bật/tắt bản đồ nền',
        'Base map is enabled': 'Bản đồ nền đang bật',
        'Base map is disabled': 'Bản đồ nền đang tắt',
        'Base map controls': 'Điều khiển bản đồ nền',
        'Base Map Privacy Notice': 'Thông báo quyền riêng tư bản đồ nền',
        'Only enable for non-sensitive locations.': 'Chỉ bật tại vị trí không nhạy cảm.',
        Enable: 'Kích hoạt',
        Cancel: 'Hủy',
      },
      true,
    );
    translate.use('vi');

    if (typeof document !== 'undefined' && document.body) {
      originalBodyStyle = document.body.style.cssText;
      document.body.style.fontSize = '14px';
      document.body.style.lineHeight = '1.5';
      document.body.style.fontFamily = 'Inter, system-ui, sans-serif';
    }

    fixture = TestBed.createComponent(MapEditorComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    fixture.detectChanges();
    await TestBed.inject(MapConfigService).ensureLoaded();
    await fixture.whenStable();
    fixture.detectChanges();
    configFetchHistoryCount = fetchHistory.filter((entry) =>
      entry.url.includes('/config/map-config.json'),
    ).length;
    fetchHistory = [];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.cssText = originalBodyStyle;
    }
    fixture.destroy();
  });

  it('renders other orchard outlines as independent dashed unfilled read-only features and clears them', () => {
    componentRef.setInput('referenceBoundaries', [
      { orchardId: 'reference-B', orchardName: 'Other orchard', coordinates: validPolygonCoords },
    ]);
    componentRef.setInput('coordinates', validPolygonCoords);
    componentRef.setInput('mode', 'modify');
    fixture.detectChanges();
    const source: unknown = Reflect.get(component, 'referenceBoundarySource');
    const editable: unknown = Reflect.get(component, 'vectorSource');
    const layer: unknown = Reflect.get(component, 'referenceBoundaryLayer');
    expect(source).toBeInstanceOf(VectorSource);
    expect(editable).toBeInstanceOf(VectorSource);
    expect(layer).toBeInstanceOf(VectorLayer);
    if (
      !(source instanceof VectorSource) ||
      !(editable instanceof VectorSource) ||
      !(layer instanceof VectorLayer)
    )
      throw new Error('Missing reference layers.');
    const map: Map = Reflect.get(component, 'mapInstance');
    expect(map.getLayers().getArray()).toContain(layer);
    expect(source).not.toBe(editable);
    expect(source.getFeatures()).toHaveLength(1);
    expect(source.getFeatures()[0].get('orchardId')).toBe('reference-B');
    expect(editable.getFeatures()).not.toContain(source.getFeatures()[0]);
    const styles = getStylesArray(layer.getStyleFunction()?.(source.getFeatures()[0], 1));
    expect(styles.every((style) => !style.getFill())).toBe(true);
    expect(styles[1].getStroke()?.getLineDash()).toEqual([8, 6]);
    expect(
      fixture.nativeElement.querySelector('[data-testid="reference-boundary-legend"]').textContent,
    ).toContain('Other orchard');
    componentRef.setInput('referenceBoundaries', []);
    fixture.detectChanges();
    expect(source.getFeatures()).toHaveLength(0);
    expect(
      fixture.nativeElement.querySelector('[data-testid="reference-boundary-legend"]'),
    ).toBeNull();
  });

  it('fits reference outlines for an empty orchard only after loading, without overriding selected geometry or user pan', () => {
    const map: Map = Reflect.get(component, 'mapInstance');
    const view = map.getView();
    const fit = vi.spyOn(view, 'fit');
    const container = fixture.nativeElement.querySelector('.map-viewport');
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 600 });
    map.updateSize();
    componentRef.setInput('contextEpoch', 910);
    componentRef.setInput('referenceBoundariesLoading', true);
    componentRef.setInput('isDataReady', true);
    fixture.detectChanges();
    expect(fit).not.toHaveBeenCalled();
    componentRef.setInput('referenceBoundaries', [
      { orchardId: 'B', orchardName: 'Reference', coordinates: validPolygonCoords },
    ]);
    componentRef.setInput('referenceBoundariesLoading', false);
    fixture.detectChanges();
    const source: VectorSource = Reflect.get(component, 'referenceBoundarySource');
    expect(fit).toHaveBeenLastCalledWith(
      source.getExtent(),
      expect.objectContaining({ maxZoom: 18 }),
    );
    componentRef.setInput('referenceBoundaries', []);
    fixture.detectChanges();
    expect(fit).toHaveBeenCalledTimes(1);
    componentRef.setInput('contextEpoch', 911);
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();
    expect(fit).toHaveBeenCalledTimes(2);
    componentRef.setInput('contextEpoch', 912);
    componentRef.setInput('coordinates', []);
    componentRef.setInput('referenceBoundariesLoading', true);
    fixture.detectChanges();
    map.dispatchEvent('pointerdrag');
    componentRef.setInput('referenceBoundaries', [
      { orchardId: 'B', orchardName: 'Reference', coordinates: validPolygonCoords },
    ]);
    componentRef.setInput('referenceBoundariesLoading', false);
    fixture.detectChanges();
    expect(fit).toHaveBeenCalledTimes(2);
  });

  it('should initialize with satellite basemap auto-enabled when valid key is configured without privacy dialog', () => {
    expect(component).toBeTruthy();
    expect(configFetchHistoryCount).toBe(1);
    expect(component.isTilesEnabled()).toBe(true);
    expect(component.hasConsentedMaptilerSatellite()).toBe(true);
    expect(component.showTilePrivacyNotice()).toBe(false);
    expect(component.mode()).toBe('view');
    expect(component.selectedRingIndex()).toBe(0);

    const viewport = fixture.nativeElement.querySelector('.map-viewport');
    expect(viewport.classList.contains('offline-grid')).toBe(false);
  });

  it('should remain silently offline with zero external requests when map config is absent or invalid', async () => {
    const mapConfigService = TestBed.inject(MapConfigService);
    const baseFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
        const urlStr =
          typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
        if (urlStr === '/config/map-config.json') {
          return Promise.resolve(new Response('Not Found', { status: 404 }));
        }
        return baseFetch(url, init);
      });

    await mapConfigService.reload();
    fixture.destroy();

    fetchHistory = [];
    const offlineFixture = TestBed.createComponent(MapEditorComponent);
    const offlineCmp = offlineFixture.componentInstance;
    offlineFixture.detectChanges();
    await mapConfigService.ensureLoaded();
    await offlineFixture.whenStable();
    offlineFixture.detectChanges();

    expect(offlineCmp.isTilesEnabled()).toBe(false);
    expect(offlineCmp.showTilePrivacyNotice()).toBe(false);
    expect(offlineCmp.showTileConfigBanner()).toBe(false);
    expect(getExternalRequests().length).toBe(0);
    expect(offlineFixture.nativeElement.querySelector('.map-attribution')).toBeNull();
    offlineFixture.destroy();
  });

  it('should not enable tiles via enableTiles input when key is absent', async () => {
    const mapConfigService = TestBed.inject(MapConfigService);
    const baseFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
        const urlStr =
          typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
        if (urlStr === '/config/map-config.json') {
          return Promise.resolve(new Response('Not Found', { status: 404 }));
        }
        return baseFetch(url, init);
      });
    await mapConfigService.reload();
    fixture.destroy();

    const freshFixture = TestBed.createComponent(MapEditorComponent);
    const freshCmp = freshFixture.componentInstance;
    freshFixture.componentRef.setInput('enableTiles', true);
    freshFixture.detectChanges();
    await freshFixture.whenStable();

    expect(freshCmp.isTilesEnabled()).toBe(false);
    expect(freshCmp.hasConsentedMaptilerSatellite()).toBe(false);
    expect(freshFixture.nativeElement.querySelector('.map-attribution')).toBeNull();
    freshFixture.destroy();
  });

  it('should calculate validationResult, ringOptions and currentRingVertices for polygon with holes', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    expect(component.validationResult().isValid).toBe(true);
    expect(component.ringOptions()).toHaveLength(2);
    expect(component.ringOptions()[0].isHole).toBe(false);
    expect(component.ringOptions()[1].isHole).toBe(true);
    expect(component.currentRingVertices()).toHaveLength(5);
  });

  it('should emit mode change when mode buttons are clicked', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    let emittedMode: string | undefined;
    component.mode.subscribe((m: string) => (emittedMode = m));

    component.setMode('draw-exterior');
    expect(emittedMode).toBe('draw-exterior');

    component.setMode('draw-hole');
    expect(emittedMode).toBe('draw-hole');

    component.setMode('modify');
    expect(emittedMode).toBe('modify');
  });

  it('should ignore mode changes when readOnly is true', () => {
    componentRef.setInput('readOnly', true);
    fixture.detectChanges();

    let emitted = false;
    component.mode.subscribe(() => (emitted = true));

    component.setMode('draw-exterior');
    expect(emitted).toBe(false);
  });

  it('keeps boundary and zone vertex controls and summaries free of coordinate values', () => {
    const coordinates: PolygonCoordinates = [
      [
        [106.123456, 10.654321],
        [106.234567, 10.654321],
        [106.234567, 10.765432],
        [106.123456, 10.765432],
        [106.123456, 10.654321],
      ],
    ];
    const host: HTMLElement = fixture.nativeElement;
    componentRef.setInput('coordinates', coordinates);
    component.openPanel();
    for (const entityType of ['boundary', 'zone']) {
      for (const readOnly of [true, false]) {
        componentRef.setInput('entityType', entityType);
        componentRef.setInput('readOnly', readOnly);
        fixture.detectChanges();
        expect(host.querySelector('[data-testid="ring-vertex-count"]')?.textContent).toContain('4');
        const buttons = host.querySelectorAll<HTMLButtonElement>(
          '[data-testid="ring-vertex-list"] button',
        );
        expect(buttons).toHaveLength(readOnly ? 0 : 4);
        if (!readOnly) {
          expect(buttons[0].getAttribute('aria-label')).toBeTruthy();
          expect(buttons[0].disabled).toBe(false);
        }
        expect(host.querySelector('input[type="number"]')).toBeNull();
        expect(host.innerHTML).not.toMatch(/106\.12345|10\.65432/);
      }
    }
  });

  it('shows a separate vertex count only when the selected ring needs its own count', () => {
    const exterior = validPolygonCoords[0];
    const host: HTMLElement = fixture.nativeElement;
    componentRef.setInput('coordinates', [exterior]);
    componentRef.setInput('showsTotalVertexCount', true);
    component.openPanel();
    fixture.detectChanges();

    expect(host.querySelector('[data-testid="ring-vertex-count"]')).toBeNull();
    expect(host.querySelector('[data-testid="ring-vertex-list"]')).not.toBeNull();

    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    expect(host.querySelector('[data-testid="ring-vertex-count"]')?.textContent).toBe(
      'Số đỉnh của vòng đang chọn: 4',
    );
    expect(host.querySelector('[data-testid="ring-select-btn-1"]')).not.toBeNull();
  });

  it('should add vertex to the selected ring', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    component.addVertexToSelectedRing();

    expect(emittedCoords).toBeTruthy();
    if (!emittedCoords) {
      throw new Error('Expected emittedCoords to be defined');
    }
    expect(emittedCoords[0]).toHaveLength(6);
    // Closure still holds
    expect(emittedCoords[0][0]).toEqual(emittedCoords[0][5]);
  });

  it('should remove vertex from selected ring while maintaining closure', () => {
    componentRef.setInput('coordinates', [
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.7, 10.77],
        [106.7, 10.79],
        [106.68, 10.79],
        [106.68, 10.77],
      ],
    ]);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    component.removeVertex(2);

    expect(emittedCoords).toBeTruthy();
    if (!emittedCoords) {
      throw new Error('Expected emittedCoords to be defined');
    }
    expect(emittedCoords[0]).toHaveLength(5);
    expect(emittedCoords[0][0]).toEqual(emittedCoords[0][4]);
  });

  it('should allow removing a vertex from a 3-vertex polygon to produce an intermediate 2-vertex degenerate ring without throwing', () => {
    // 3 distinct vertices (length 4: [p0, p1, p2, p0])
    const triangleCoords: PolygonCoordinates = [
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.77],
      ],
    ];

    componentRef.setInput('coordinates', triangleCoords);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    // Remove vertex 2
    expect(() => component.removeVertex(2)).not.toThrow();

    expect(emittedCoords).toBeDefined();
    if (!emittedCoords) throw new Error('Expected emitted coordinates');

    // Result is length 3: [p0, p1, p0]
    expect(emittedCoords[0]).toHaveLength(3);
    expect(emittedCoords[0][0]).toEqual(emittedCoords[0][2]);

    // OpenLayers feature remains Polygon type
    const source = Reflect.get(component, 'vectorSource');
    const feature = source.getFeatures()[0];
    expect(feature.getGeometry().getType()).toBe('Polygon');

    // Attempting to remove from a ring with length <= 3 is blocked
    componentRef.setInput('coordinates', emittedCoords);
    fixture.detectChanges();
    let secondEmitted: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (secondEmitted = c));

    component.removeVertex(1);
    expect(secondEmitted).toBeUndefined();
  });

  it('should delete selected hole ring and reset selectedRingIndex to 0', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    component.selectedRingIndex.set(1); // Select the hole
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    component.deleteSelectedHole();

    expect(emittedCoords).toBeTruthy();
    if (!emittedCoords) {
      throw new Error('Expected emittedCoords to be defined');
    }
    expect(emittedCoords).toHaveLength(1); // Hole removed, exterior remains
    expect(component.selectedRingIndex()).toBe(0);
  });

  it('should handle zoom and fitExtent controls without throwing', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    expect(() => {
      component.zoomIn();
      component.zoomOut();
      component.fitExtent();
    }).not.toThrow();
  });

  it('should display tileError warning banner when tileError is set', () => {
    component.tileError.set(true);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.tile-error-banner');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toMatch(
      /Some base map tiles could not be loaded|Một số ô bản đồ nền không thể tải được/,
    );

    const dismissBtn = banner.querySelector('button');
    dismissBtn.click();
    fixture.detectChanges();

    expect(component.tileError()).toBe(false);
  });

  it('should detect extreme latitudes and compute hasExtremeCoordinates without projection crash', () => {
    componentRef.setInput('coordinates', [
      [
        [106.68, 86.5],
        [106.69, 86.5],
        [106.69, 86.6],
        [106.68, 86.5],
      ],
    ]);
    fixture.detectChanges();

    expect(component.hasExtremeCoordinates()).toBe(true);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain(
      viCatalog[
        'This shape is outside the map display bounds and cannot be shown or edited on the map.'
      ],
    );
    expect(host.innerHTML).not.toMatch(/86\.5|86\.6|85\.05/);
  });

  it('should preserve untouched canonical coordinates bit-exact on modifyend while updating moved vertices', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    component.setMode('modify');
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    const source = Reflect.get(component, 'vectorSource');
    const geom = source.getFeatures()[0].getGeometry();
    const olCoords = geom.getCoordinates();

    // Shift only exterior vertex 1 by 50 meters in EPSG:3857
    olCoords[0][1] = [olCoords[0][1][0] + 50, olCoords[0][1][1] + 50];
    geom.setCoordinates(olCoords);

    // Trigger modifyend
    const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
    modifyInteraction.dispatchEvent('modifyend');

    expect(emittedCoords).toBeDefined();
    if (!emittedCoords) throw new Error('Expected emitted coordinates');

    // Untouched hole ring (ring 1) must be preserved bit-exact without floating-point drift
    expect(emittedCoords[1]).toEqual(validPolygonCoords[1]);

    // Untouched exterior ring vertices (0, 2, 3, 4) must match canonical coordinates bit-exact
    expect(emittedCoords[0][0]).toEqual(validPolygonCoords[0][0]);
    expect(emittedCoords[0][2]).toEqual(validPolygonCoords[0][2]);
    expect(emittedCoords[0][3]).toEqual(validPolygonCoords[0][3]);
    expect(emittedCoords[0][4]).toEqual(validPolygonCoords[0][4]);

    // Moved vertex 1 must have new values
    expect(emittedCoords[0][1]).not.toEqual(validPolygonCoords[0][1]);
  });

  it('should preserve untouched canonical coordinates bit-exact when inserting a vertex on the exterior ring', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    component.setMode('modify');
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    const source = Reflect.get(component, 'vectorSource');
    const geom = source.getFeatures()[0].getGeometry();
    const olCoords = geom.getCoordinates();

    // Insert a new vertex between exterior vertex 1 and 2 in EPSG:3857
    const newPt = [
      (olCoords[0][1][0] + olCoords[0][2][0]) / 2,
      (olCoords[0][1][1] + olCoords[0][2][1]) / 2,
    ];
    olCoords[0].splice(2, 0, newPt);
    geom.setCoordinates(olCoords);

    // Trigger modifyend
    const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
    modifyInteraction.dispatchEvent('modifyend');

    expect(emittedCoords).toBeDefined();
    if (!emittedCoords) throw new Error('Expected emitted coordinates');

    // Untouched hole ring (ring 1) must be preserved bit-exact
    expect(emittedCoords[1]).toEqual(validPolygonCoords[1]);

    // Untouched exterior ring vertices must match canonical coordinates bit-exact
    expect(emittedCoords[0][0]).toEqual(validPolygonCoords[0][0]);
    expect(emittedCoords[0][1]).toEqual(validPolygonCoords[0][1]);
    expect(emittedCoords[0][3]).toEqual(validPolygonCoords[0][2]);
    expect(emittedCoords[0][4]).toEqual(validPolygonCoords[0][3]);
    expect(emittedCoords[0][5]).toEqual(validPolygonCoords[0][4]);
  });

  it('should preserve untouched canonical coordinates bit-exact when deleting a vertex on the exterior ring', () => {
    // 6-vertex closed exterior ring
    const sixPtPolygon: PolygonCoordinates = [
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.7, 10.77],
        [106.7, 10.79],
        [106.68, 10.79],
        [106.68, 10.77],
      ],
      validPolygonCoords[1],
    ];

    componentRef.setInput('coordinates', sixPtPolygon);
    fixture.detectChanges();

    component.setMode('modify');
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    const source = Reflect.get(component, 'vectorSource');
    const geom = source.getFeatures()[0].getGeometry();
    const olCoords = geom.getCoordinates();

    // Delete vertex 1 (106.69, 10.77)
    olCoords[0].splice(1, 1);
    geom.setCoordinates(olCoords);

    const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
    modifyInteraction.dispatchEvent('modifyend');

    expect(emittedCoords).toBeDefined();
    if (!emittedCoords) throw new Error('Expected emitted coordinates');

    // Hole preserved bit-exact
    expect(emittedCoords[1]).toEqual(validPolygonCoords[1]);

    // Remaining exterior ring vertices preserved bit-exact
    expect(emittedCoords[0][0]).toEqual(sixPtPolygon[0][0]);
    expect(emittedCoords[0][1]).toEqual(sixPtPolygon[0][2]);
    expect(emittedCoords[0][2]).toEqual(sixPtPolygon[0][3]);
    expect(emittedCoords[0][3]).toEqual(sixPtPolygon[0][4]);
    expect(emittedCoords[0][4]).toEqual(sixPtPolygon[0][5]);
  });

  it('should preserve untouched canonical coordinates bit-exact when inserting and deleting vertices on an interior hole', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    component.setMode('modify');
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    const source = Reflect.get(component, 'vectorSource');
    const geom = source.getFeatures()[0].getGeometry();
    const olCoords = geom.getCoordinates();

    // Insert a new vertex between hole vertex 1 and 2 in EPSG:3857
    const newHolePt = [
      (olCoords[1][1][0] + olCoords[1][2][0]) / 2,
      (olCoords[1][1][1] + olCoords[1][2][1]) / 2,
    ];
    olCoords[1].splice(2, 0, newHolePt);
    geom.setCoordinates(olCoords);

    const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
    modifyInteraction.dispatchEvent('modifyend');

    expect(emittedCoords).toBeDefined();
    if (!emittedCoords) throw new Error('Expected emitted coordinates');

    // Exterior ring untouched bit-exact
    expect(emittedCoords[0]).toEqual(validPolygonCoords[0]);

    // Untouched hole vertices preserved bit-exact
    expect(emittedCoords[1][0]).toEqual(validPolygonCoords[1][0]);
    expect(emittedCoords[1][1]).toEqual(validPolygonCoords[1][1]);
    expect(emittedCoords[1][3]).toEqual(validPolygonCoords[1][2]);
    expect(emittedCoords[1][4]).toEqual(validPolygonCoords[1][3]);
    expect(emittedCoords[1][5]).toEqual(validPolygonCoords[1][4]);
  });

  describe('R5-C: Defensive Gate for Raw Invalid Coordinates', () => {
    it('should not crash and report invalid geometry when coordinates are null or undefined', () => {
      const invalidNull: unknown = null;
      const invalidUndefined: unknown = undefined;

      expect(() => {
        componentRef.setInput('coordinates', invalidNull);
        fixture.detectChanges();
      }).not.toThrow();

      expect(component.validationResult().isValid).toBe(false);
      expect(component.ringOptions()).toHaveLength(0);

      expect(() => {
        componentRef.setInput('coordinates', invalidUndefined);
        fixture.detectChanges();
      }).not.toThrow();

      expect(component.validationResult().isValid).toBe(false);
      expect(component.ringOptions()).toHaveLength(0);
    });

    it('should not crash and report invalid geometry when ring array contains null or non-array elements', () => {
      const invalidNullRing: unknown = [null];
      const invalidStringRing: unknown = [['not an array']];

      expect(() => {
        componentRef.setInput('coordinates', invalidNullRing);
        fixture.detectChanges();
      }).not.toThrow();

      expect(component.validationResult().isValid).toBe(false);

      expect(() => {
        componentRef.setInput('coordinates', invalidStringRing);
        fixture.detectChanges();
      }).not.toThrow();

      expect(component.validationResult().isValid).toBe(false);
    });

    it('should not crash when coordinate positions contain null, non-numbers, NaN, or 3D tuples', () => {
      const invalidPositions: unknown = [
        [
          [null, 10.77],
          [106.7, null],
          ['106.7', 10.79],
          [NaN, 10.79],
          [106.68, Infinity],
          [106.68, 10.77, 50],
        ],
      ];

      expect(() => {
        componentRef.setInput('coordinates', invalidPositions);
        fixture.detectChanges();
      }).not.toThrow();

      expect(component.validationResult().isValid).toBe(false);
    });
  });

  it('should ignore modifyend and drawend when readOnly is true', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    componentRef.setInput('readOnly', true);
    fixture.detectChanges();

    component.setMode('modify');
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
    if (modifyInteraction) {
      modifyInteraction.dispatchEvent('modifyend');
    }

    expect(emittedCoords).toBeUndefined();
  });

  it('should render zoom controls dock in top-right inside map with vertical stack and tooltips', () => {
    const zoomDock = fixture.nativeElement.querySelector('.map-zoom-dock');
    expect(zoomDock).toBeTruthy();
    expect(zoomDock.classList.contains('flex-col')).toBe(true);

    const zoomButtons = zoomDock.querySelectorAll('button');
    expect(zoomButtons.length).toBe(3);

    const zoomInBtn = zoomButtons[0];
    const zoomOutBtn = zoomButtons[1];
    const fitExtentBtn = zoomButtons[2];

    expect(zoomInBtn.getAttribute('aria-label')).toBeTruthy();
    expect(zoomOutBtn.getAttribute('aria-label')).toBeTruthy();
    expect(fitExtentBtn.getAttribute('aria-label')).toBeTruthy();
  });

  describe('Existing vs Empty Boundary State Toolbar', () => {
    it('should render Configure Boundary CTA in view mode when isConfigured is false', () => {
      componentRef.setInput('isConfigured', false);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const toolbar = fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(toolbar).toBeTruthy();

      const buttons = toolbar.querySelectorAll('button');
      const buttonLabels: string[] = [];
      for (const b of buttons) {
        buttonLabels.push(b.textContent?.trim() ?? '');
      }

      expect(
        buttonLabels.some(
          (l) => l?.includes('Configure Boundary') || l?.includes('Cấu hình ranh giới'),
        ),
      ).toBe(true);
      expect(buttonLabels.some((l) => l?.includes('Sửa điểm'))).toBe(false);
      expect(buttonLabels.some((l) => l?.includes('Vẽ lỗ thủng'))).toBe(false);
    });

    it('should render Draw Boundary button and suppress Modify/Hole buttons when isConfigured is false in edit mode', () => {
      componentRef.setInput('isConfigured', false);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'draw-exterior');
      fixture.detectChanges();

      const toolbar = fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(toolbar).toBeTruthy();

      const buttons = toolbar.querySelectorAll('button, [role="button"]');
      const buttonLabels: string[] = [];
      for (const b of buttons) {
        buttonLabels.push(b.textContent?.trim() ?? '');
      }

      expect(
        buttonLabels.some((l) => l?.includes('Draw Boundary') || l?.includes('Vẽ ranh giới')),
      ).toBe(true);
      expect(buttonLabels.some((l) => l?.includes('Sửa điểm'))).toBe(false);
      expect(buttonLabels.some((l) => l?.includes('Vẽ lỗ thủng'))).toBe(false);
    });

    it('should render Edit Boundary CTA in view mode when isConfigured is true', () => {
      componentRef.setInput('isConfigured', true);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const toolbar = fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(toolbar).toBeTruthy();

      const buttons = toolbar.querySelectorAll('button');
      const buttonLabels: string[] = [];
      for (const b of buttons) {
        buttonLabels.push(b.textContent?.trim() ?? '');
      }

      expect(
        buttonLabels.some(
          (l) => l?.includes('Edit Boundary') || l?.includes('Chỉnh sửa ranh giới'),
        ),
      ).toBe(true);
      expect(buttonLabels.some((l) => l?.includes('Vẽ ranh giới'))).toBe(false);
    });

    it('should render Modify Vertices and Add Hole and suppress Draw Boundary in modify mode when isConfigured is true', () => {
      componentRef.setInput('isConfigured', true);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();

      const toolbar = fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(toolbar).toBeTruthy();

      const buttons = toolbar.querySelectorAll('button, [role="button"]');
      const buttonLabels: string[] = [];
      for (const b of buttons) {
        buttonLabels.push(b.textContent?.trim() ?? '');
      }

      expect(
        buttonLabels.some((l) => l?.includes('Sửa điểm') || l?.includes('Modify Vertices')),
      ).toBe(true);
      expect(buttonLabels.some((l) => l?.includes('Vẽ lỗ thủng') || l?.includes('Add Hole'))).toBe(
        true,
      );
      expect(buttonLabels.some((l) => l?.includes('Vẽ ranh giới'))).toBe(false);
    });

    it('R2-A: should render Draw Zone / Edit Zone when entityType is zone', () => {
      translate.setTranslation(
        'vi',
        {
          'Draw Zone': 'Vẽ phân vùng',
          'Edit Zone': 'Chỉnh sửa phân vùng',
        },
        true,
      );

      // Unconfigured zone in view mode -> Draw Zone CTA
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('isConfigured', false);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const toolbar = fixture.nativeElement.querySelector('.map-action-toolbar');
      const buttons = toolbar.querySelectorAll('button');
      const buttonLabels: string[] = [];
      for (const b of buttons) {
        buttonLabels.push(b.textContent?.trim() ?? '');
      }

      expect(buttonLabels.some((l) => l.includes('Draw Zone') || l.includes('Vẽ phân vùng'))).toBe(
        true,
      );
      expect(buttonLabels.some((l) => l.includes('Configure Boundary'))).toBe(false);

      // Configured zone in view mode -> Edit Zone CTA
      componentRef.setInput('isConfigured', true);
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const buttonsConfigured = toolbar.querySelectorAll('button');
      const labelsConfigured: string[] = [];
      for (const b of buttonsConfigured) {
        labelsConfigured.push(b.textContent?.trim() ?? '');
      }

      expect(
        labelsConfigured.some((l) => l.includes('Edit Zone') || l.includes('Chỉnh sửa phân vùng')),
      ).toBe(true);
      expect(labelsConfigured.some((l) => l.includes('Edit Boundary'))).toBe(false);
    });

    it('Issue #64 r4: should switch drawActionLabel to Redraw Outer Boundary / Redraw Zone when ringCount > 0 and preserve SelectButton tracking', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('isConfigured', false);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'draw-exterior');
      fixture.detectChanges();

      expect(component.drawActionLabel()).toBe('Draw Boundary');
      const toggleButtonsBefore = fixture.nativeElement.querySelectorAll(
        '.map-action-toolbar p-togglebutton',
      );
      expect(toggleButtonsBefore.length).toBe(1);
      const drawToggleBtnBefore = toggleButtonsBefore[0];
      expect(drawToggleBtnBefore).toBeTruthy();

      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      expect(component.drawActionLabel()).toBe('Redraw Outer Boundary');
      const toggleButtonsAfter = fixture.nativeElement.querySelectorAll(
        '.map-action-toolbar p-togglebutton',
      );
      expect(toggleButtonsAfter.length).toBe(3);
      // Tracked by optionLabel="value" so the draw-exterior toggle button DOM node stays intact
      expect(toggleButtonsAfter[0]).toBe(drawToggleBtnBefore);
      expect(toggleButtonsAfter[0]?.textContent?.trim()).toContain(
        viCatalog['Redraw Outer Boundary'],
      );

      // Zone entity switches to Redraw Zone when ringCount > 0
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('coordinates', []);
      fixture.detectChanges();
      expect(component.drawActionLabel()).toBe('Draw Zone');

      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();
      expect(component.drawActionLabel()).toBe('Redraw Zone');
      const zoneDrawToggle = fixture.nativeElement.querySelectorAll(
        '.map-action-toolbar p-togglebutton',
      )[0];
      expect(zoneDrawToggle?.textContent?.trim()).toContain(viCatalog['Redraw Zone']);
    });

    it('Issue #64 r4: should align balanced rounded-lg action toolbar beside layer dock in view and edit modes without Map View Mode', async () => {
      await page.viewport(1280, 800);
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('isConfigured', false);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();
      await fixture.whenStable();

      const layerDock: HTMLElement | null = fixture.nativeElement.querySelector(
        '.map-layer-controls-dock',
      );
      const toolbarView: HTMLElement | null =
        fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(layerDock).toBeTruthy();
      expect(toolbarView).toBeTruthy();
      expect(toolbarView?.querySelector('p-selectbutton')).toBeNull();
      expect(toolbarView?.classList.contains('rounded-lg')).toBe(true);
      expect(toolbarView?.classList.contains('shadow-xs')).toBe(true);

      if (layerDock && toolbarView) {
        const layerRect = layerDock.getBoundingClientRect();
        const toolbarRect = toolbarView.getBoundingClientRect();
        expect(Math.abs(toolbarRect.top - layerRect.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(toolbarRect.height - layerRect.height)).toBeLessThanOrEqual(2);
        expect(toolbarRect.left).toBeGreaterThanOrEqual(layerRect.right + 4);
      }

      const singleCtaBtn = toolbarView?.querySelector('button');
      expect(singleCtaBtn?.classList.contains('min-h-[49px]')).toBe(true);
      expect(singleCtaBtn?.classList.contains('!rounded-md')).toBe(true);

      // Transition into edit mode -> PrimeNG SelectButton balanced inside rounded-lg dock
      singleCtaBtn?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.mode()).toBe('draw-exterior');

      const toolbarEdit: HTMLElement | null =
        fixture.nativeElement.querySelector('.map-action-toolbar');
      expect(toolbarEdit?.classList.contains('rounded-lg')).toBe(true);
      expect(toolbarEdit?.classList.contains('shadow-xs')).toBe(true);

      const selectBtn = toolbarEdit?.querySelector('p-selectbutton');
      expect(selectBtn).toBeTruthy();
      let optionButtons = Array.from(
        toolbarEdit?.querySelectorAll<HTMLElement>('p-togglebutton') ?? [],
      );
      expect(optionButtons.length).toBe(1);
      expect(
        optionButtons[0]?.classList.contains('p-togglebutton-checked'),
        `btn0 class=${optionButtons[0]?.className}, ariaPressed=${optionButtons[0]?.getAttribute('aria-pressed')}, dataPChecked=${optionButtons[0]?.getAttribute('data-p-checked')}, contentClass=${optionButtons[0]?.querySelector('span')?.className}`,
      ).toBe(true);
      expect(
        optionButtons[0]?.classList.contains('bg-primary'),
        `btn0 class=${optionButtons[0]?.className}`,
      ).toBe(true);
      expect(optionButtons.some((b) => b.textContent?.includes('Map View Mode'))).toBe(false);

      // With exterior ring present, toolbar shows [Redraw, Modify Vertices, Add Hole] (no Map View Mode)
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      optionButtons = Array.from(
        toolbarEdit?.querySelectorAll<HTMLElement>('p-togglebutton') ?? [],
      );
      expect(optionButtons.length).toBe(3);

      // Clicking the already active option keeps selection (allowEmpty=false)
      optionButtons[0]?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.mode()).toBe('draw-exterior');

      // Clicking Modify Vertices transitions mode cleanly
      optionButtons[1]?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.mode()).toBe('modify');

      // Configured mode with 0 rings keeps Modify/Hole disabled in SelectButton (2 options)
      componentRef.setInput('isConfigured', true);
      componentRef.setInput('coordinates', []);
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const configuredButtons = Array.from(
        fixture.nativeElement.querySelectorAll('.map-action-toolbar p-togglebutton'),
      ).filter((el): el is HTMLElement => el instanceof HTMLElement);
      expect(configuredButtons.length).toBe(2);
      expect(configuredButtons[0]?.classList.contains('p-disabled')).toBe(true);
      expect(configuredButtons[1]?.classList.contains('p-disabled')).toBe(true);
    });

    it('R2-B: should attach title tab to top border in flow layout and provide >= 44px touch targets on zoom buttons', () => {
      const titleTab = fixture.nativeElement.querySelector('.map-title-tab');
      expect(titleTab).toBeTruthy();
      expect(titleTab.classList.contains('border-b')).toBe(false);
      expect(titleTab.classList.contains('w-full')).toBe(false);
      expect(titleTab.classList.contains('absolute')).toBe(false);
      expect(titleTab.querySelector('.truncate')).toBeNull();

      const titleBar = fixture.nativeElement.querySelector('.map-title-bar');
      expect(titleBar).toBeTruthy();
      expect(titleBar.querySelector('.title-bar-leading')).toBeTruthy();
      expect(titleBar.querySelector('.title-bar-trailing')).toBeTruthy();

      const zoomButtons = fixture.nativeElement.querySelectorAll('.map-zoom-dock button');
      expect(zoomButtons.length).toBe(3);
      zoomButtons.forEach((btn: HTMLButtonElement) => {
        expect(btn.classList.contains('min-w-14')).toBe(true);
        expect(btn.classList.contains('min-h-14')).toBe(true);
      });
    });

    it('should render map icon and title text attached to frame header without floating badge styling', () => {
      componentRef.setInput('title', 'Orchard Boundary Map');
      fixture.detectChanges();

      const titleTab = fixture.nativeElement.querySelector('.map-title-tab');
      expect(titleTab).toBeTruthy();

      const mapIcon = titleTab.querySelector('i.pi-map');
      expect(mapIcon).toBeTruthy();
      expect(titleTab.textContent).toContain('Orchard Boundary Map');

      // Must not render floating badge styling (such as absolute)
      expect(titleTab.classList.contains('absolute')).toBe(false);
    });
  });

  describe('Dual Vector Layer & Slot Projection', () => {
    it('should render background coordinates on backgroundSource without affecting active vectorSource', () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('backgroundCoordinates', [
        [
          [106.65, 10.75],
          [106.75, 10.75],
          [106.75, 10.85],
          [106.65, 10.85],
          [106.65, 10.75],
        ],
      ]);
      fixture.detectChanges();

      const bgSource = Reflect.get(component, 'backgroundBoundarySource');
      expect(bgSource).not.toBeNull();
      expect(bgSource.getFeatures().length).toBe(1);

      const activeSource = Reflect.get(component, 'vectorSource');
      expect(activeSource.getFeatures().length).toBe(1);
    });

    it('should clear backgroundSource when backgroundCoordinates is set to null or empty', () => {
      componentRef.setInput('backgroundCoordinates', [
        [
          [106.65, 10.75],
          [106.75, 10.75],
          [106.75, 10.85],
          [106.65, 10.85],
          [106.65, 10.75],
        ],
      ]);
      fixture.detectChanges();

      const bgSource = Reflect.get(component, 'backgroundBoundarySource');
      expect(bgSource.getFeatures().length).toBe(1);

      componentRef.setInput('backgroundCoordinates', null);
      fixture.detectChanges();
      expect(bgSource.getFeatures().length).toBe(0);
    });

    it('should project editor-header, editor-body, and editor-footer slots into side panel', async () => {
      const hostFixture = TestBed.createComponent(TestSlotHostComponent);
      hostFixture.detectChanges();
      await hostFixture.whenStable();

      const header = hostFixture.nativeElement.querySelector('#test-header');
      const body = hostFixture.nativeElement.querySelector('#test-body');
      const footer = hostFixture.nativeElement.querySelector('#test-footer');

      expect(header).not.toBeNull();
      expect(header.textContent).toContain('Header Content');
      expect(body).not.toBeNull();
      expect(body.textContent).toContain('Body Content');
      expect(footer).not.toBeNull();
      expect(footer.textContent).toContain('Footer Content');
    });
  });

  describe('Production MapTiler Satellite Base Map Integration & Lifecycle', () => {
    it('should attach auto-enabled TileLayer at index 0, render attribution + logo, and toggle OFF/ON directly without privacy dialog', async () => {
      const mapInstance = Reflect.get(component, 'mapInstance');
      await waitForTileLayerAttached();

      expect(component.hasConsentedMaptilerSatellite()).toBe(true);
      expect(component.isTilesEnabled()).toBe(true);
      expect(component.showTilePrivacyNotice()).toBe(false);

      const updatedLayers = mapInstance.getLayers().getArray();
      expect(updatedLayers.length).toBe(14);
      expect(updatedLayers[0]).toBe(Reflect.get(component, 'tileLayer'));
      expect(updatedLayers[1]).toBe(Reflect.get(component, 'referenceBoundaryLayer'));
      expect(updatedLayers[2]).toBe(component.getBackgroundBoundaryLayer());
      expect(updatedLayers[3]).toBe(component.getBackgroundZoneLayer());
      expect(updatedLayers[4]).toBe(Reflect.get(component, 'completeZonesLayer'));
      expect(updatedLayers[5]).toBe(Reflect.get(component, 'vectorLayer'));
      expect(updatedLayers[6]).toBe(Reflect.get(component, 'highlightLayer'));

      const viewport = fixture.nativeElement.querySelector('.map-viewport');
      expect(viewport.classList.contains('offline-grid')).toBe(false);

      const attribution = fixture.nativeElement.querySelector('.map-attribution');
      expect(attribution).toBeTruthy();
      expect(attribution.textContent).toContain('MapTiler');
      expect(attribution.textContent).toContain('OpenStreetMap contributors');

      const logoLink = attribution.querySelector('[data-testid="maptiler-logo-link"]');
      expect(logoLink).toBeTruthy();
      expect(logoLink?.getAttribute('href')).toBe('https://www.maptiler.com/');
      const logoImg = logoLink?.querySelector('img');
      expect(logoImg?.getAttribute('src')).toBe('/assets/maptiler/maptiler-logo.svg');

      const links: HTMLAnchorElement[] = Array.from(attribution.querySelectorAll('a'));
      const hrefs = links.map((l) => l.getAttribute('href'));
      expect(hrefs).toContain('https://www.maptiler.com/');
      expect(hrefs).toContain('https://www.maptiler.com/copyright/');
      expect(hrefs).toContain('https://www.openstreetmap.org/copyright');

      const canvasContainer = fixture.nativeElement.querySelector('.map-canvas-container');
      expect(canvasContainer?.contains(attribution)).toBe(true);
      expect(attribution.classList.contains('absolute')).toBe(true);
      expect(attribution.classList.contains('bottom-2')).toBe(true);
      expect(attribution.classList.contains('rounded-md')).toBe(true);
      expect(attribution.classList.contains('pointer-events-auto')).toBe(true);

      expect(viewport.classList.contains('bg-surface-0')).toBe(true);
      expect(viewport.classList.contains('bg-surface-50')).toBe(false);

      const tilesDock = fixture.nativeElement.querySelector('.map-tiles-dock');
      expect(tilesDock?.classList.contains('p-0')).toBe(true);
      expect(tilesDock?.classList.contains('overflow-hidden')).toBe(true);
      expect(tilesDock?.classList.contains('border-transparent')).toBe(true);
      expect(tilesDock?.classList.contains('border-surface')).toBe(false);
      expect(tilesDock?.classList.contains('bg-transparent')).toBe(true);
      expect(tilesDock?.classList.contains('dark:bg-transparent')).toBe(true);
      expect(tilesDock?.classList.contains('shadow-none')).toBe(true);
      expect(tilesDock?.classList.contains('bg-surface-0/95')).toBe(false);
      if (tilesDock instanceof HTMLElement) {
        expect(getComputedStyle(tilesDock).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      }

      const toggleDockBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      expect(toggleDockBtn).toBeTruthy();
      expect(toggleDockBtn?.classList.contains('min-w-14')).toBe(true);
      expect(toggleDockBtn?.classList.contains('min-h-14')).toBe(true);
      expect(toggleDockBtn?.classList.contains('!rounded-lg')).toBe(true);
      // State-semantic ON styling: primary severity, filled, direct shadow-xs
      expect(toggleDockBtn?.classList.contains('p-button-primary')).toBe(true);
      expect(toggleDockBtn?.classList.contains('p-button-text')).toBe(false);
      expect(toggleDockBtn?.classList.contains('shadow-xs')).toBe(true);
      const tileBtnRectOn =
        toggleDockBtn instanceof HTMLButtonElement ? toggleDockBtn.getBoundingClientRect() : null;

      // Click toggles OFF cleanly without opening privacy dialog -> neutral secondary text styling
      if (toggleDockBtn instanceof HTMLButtonElement) {
        toggleDockBtn.click();
      }
      fixture.detectChanges();
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(viewport.classList.contains('offline-grid')).toBe(true);
      expect(tilesDock?.classList.contains('border-surface')).toBe(true);
      expect(tilesDock?.classList.contains('border-transparent')).toBe(false);
      expect(tilesDock?.classList.contains('bg-surface-0/95')).toBe(true);
      expect(tilesDock?.classList.contains('bg-transparent')).toBe(false);
      expect(toggleDockBtn?.classList.contains('p-button-secondary')).toBe(true);
      expect(toggleDockBtn?.classList.contains('p-button-text')).toBe(true);
      expect(toggleDockBtn?.classList.contains('shadow-xs')).toBe(false);
      if (toggleDockBtn instanceof HTMLButtonElement && tileBtnRectOn) {
        const tileBtnRectOff = toggleDockBtn.getBoundingClientRect();
        expect(Math.abs(tileBtnRectOff.left - tileBtnRectOn.left)).toBe(0);
        expect(Math.abs(tileBtnRectOff.top - tileBtnRectOn.top)).toBe(0);
        expect(Math.abs(tileBtnRectOff.width - tileBtnRectOn.width)).toBe(0);
        expect(Math.abs(tileBtnRectOff.height - tileBtnRectOn.height)).toBe(0);
      }

      // Click again toggles ON cleanly without opening privacy dialog
      if (toggleDockBtn instanceof HTMLButtonElement) {
        toggleDockBtn.click();
      }
      await waitForTileLayerAttached();
      fixture.detectChanges();
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.isTilesEnabled()).toBe(true);
      expect(tilesDock?.classList.contains('border-transparent')).toBe(true);
      expect(tilesDock?.classList.contains('bg-transparent')).toBe(true);
      if (tilesDock instanceof HTMLElement) {
        expect(getComputedStyle(tilesDock).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      }
      expect(toggleDockBtn?.classList.contains('p-button-primary')).toBe(true);
      expect(toggleDockBtn?.classList.contains('p-button-text')).toBe(false);
      expect(toggleDockBtn?.classList.contains('shadow-xs')).toBe(true);

      const fitBtn = fixture.nativeElement.querySelector(
        '.map-zoom-dock button[icon="pi pi-expand"]',
      );
      expect(fitBtn).toBeTruthy();
      if (fitBtn instanceof HTMLElement) {
        expect(fitBtn.classList.contains('min-w-14')).toBe(true);
        expect(fitBtn.classList.contains('min-h-14')).toBe(true);
      }
    });

    it('should apply state-semantic severity and text styling on #legendToggleBtn for OFF vs ON', () => {
      componentRef.setInput('showLayerControlsDock', true);
      fixture.detectChanges();

      const legendBtn = fixture.nativeElement.querySelector(
        '[data-testid="map-legend-toggle-btn"]',
      );
      const legendWrapper = legendBtn?.parentElement;
      expect(legendBtn instanceof HTMLButtonElement).toBe(true);
      expect(legendWrapper?.classList.contains('p-0')).toBe(true);
      expect(legendWrapper?.classList.contains('overflow-hidden')).toBe(true);
      expect(component.isLegendOpen()).toBe(false);
      expect(legendWrapper?.classList.contains('border-surface')).toBe(true);
      expect(legendWrapper?.classList.contains('border-transparent')).toBe(false);
      expect(legendWrapper?.classList.contains('bg-surface-0/95')).toBe(true);
      expect(legendWrapper?.classList.contains('bg-transparent')).toBe(false);
      expect(legendBtn?.classList.contains('!rounded-lg')).toBe(true);
      expect(legendBtn?.classList.contains('p-button-secondary')).toBe(true);
      expect(legendBtn?.classList.contains('p-button-text')).toBe(true);
      expect(legendBtn?.classList.contains('shadow-xs')).toBe(false);
      const legendRectOff =
        legendBtn instanceof HTMLButtonElement ? legendBtn.getBoundingClientRect() : null;

      if (legendBtn instanceof HTMLButtonElement) {
        legendBtn.click();
      }
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(true);
      expect(legendWrapper?.classList.contains('border-transparent')).toBe(true);
      expect(legendWrapper?.classList.contains('border-surface')).toBe(false);
      expect(legendWrapper?.classList.contains('bg-transparent')).toBe(true);
      expect(legendWrapper?.classList.contains('dark:bg-transparent')).toBe(true);
      expect(legendWrapper?.classList.contains('shadow-none')).toBe(true);
      expect(legendWrapper?.classList.contains('bg-surface-0/95')).toBe(false);
      if (legendWrapper instanceof HTMLElement) {
        expect(getComputedStyle(legendWrapper).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      }
      expect(legendBtn?.classList.contains('p-button-primary')).toBe(true);
      expect(legendBtn?.classList.contains('p-button-text')).toBe(false);
      expect(legendBtn?.classList.contains('shadow-xs')).toBe(true);
      if (legendBtn instanceof HTMLButtonElement && legendRectOff) {
        const legendRectOn = legendBtn.getBoundingClientRect();
        expect(Math.abs(legendRectOn.left - legendRectOff.left)).toBe(0);
        expect(Math.abs(legendRectOn.top - legendRectOff.top)).toBe(0);
        expect(Math.abs(legendRectOn.width - legendRectOff.width)).toBe(0);
        expect(Math.abs(legendRectOn.height - legendRectOff.height)).toBe(0);
      }

      if (legendBtn instanceof HTMLButtonElement) {
        legendBtn.click();
      }
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(false);
      expect(legendWrapper?.classList.contains('border-surface')).toBe(true);
      expect(legendWrapper?.classList.contains('border-transparent')).toBe(false);
      expect(legendWrapper?.classList.contains('bg-surface-0/95')).toBe(true);
      expect(legendWrapper?.classList.contains('bg-transparent')).toBe(false);
      expect(legendBtn?.classList.contains('p-button-secondary')).toBe(true);
      expect(legendBtn?.classList.contains('p-button-text')).toBe(true);
      expect(legendBtn?.classList.contains('shadow-xs')).toBe(false);
    });

    it('should cleanly detach TileLayer by exact reference on toggle OFF without deleting vector or background layers', async () => {
      component.confirmTilePrivacy();
      await waitForTileLayerAttached();

      const mapInstance = Reflect.get(component, 'mapInstance');
      expect(mapInstance.getLayers().getArray().length).toBe(14);

      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click(); // toggles OFF
      fixture.detectChanges();

      expect(component.isTilesEnabled()).toBe(false);

      const currentLayers = mapInstance.getLayers().getArray();
      expect(currentLayers.length).toBe(13);
      expect(currentLayers[0]).toBe(Reflect.get(component, 'referenceBoundaryLayer'));
      expect(currentLayers[1]).toBe(component.getBackgroundBoundaryLayer());
      expect(currentLayers[2]).toBe(component.getBackgroundZoneLayer());
      expect(currentLayers[3]).toBe(Reflect.get(component, 'completeZonesLayer'));
      expect(currentLayers[4]).toBe(Reflect.get(component, 'vectorLayer'));
      expect(currentLayers[5]).toBe(Reflect.get(component, 'highlightLayer'));

      const viewport = fixture.nativeElement.querySelector('.map-viewport');
      expect(viewport.classList.contains('offline-grid')).toBe(true);

      const attribution = fixture.nativeElement.querySelector('.map-attribution');
      expect(attribution).toBeNull();
    });

    it('should settle in-flight loading tiles to EMPTY and decrement real OpenLayers TileQueue loading slots on toggle OFF', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();

      const map = Reflect.get(component, 'mapInstance');
      const tileQueue = Reflect.get(map, 'tileQueue_');
      const activeLoads: Set<unknown> = Reflect.get(component, 'activeTileLoads');
      await vi.waitFor(
        () => {
          expect(activeLoads.size).toBe(0);
          expect(tileQueue.getTilesLoading()).toBe(0);
        },
        { timeout: 5000 },
      );

      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const tiles: ImageTile[] = [];
      for (let i = 0; i < 16; i++) {
        const tile = new ImageTile(
          [4, i, 0],
          TileState.IDLE,
          `https://api.maptiler.com/tiles/satellite-v2/4/${i}/0.jpg?key=${FAKE_MAPTILER_KEY}`,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );
        tile.addEventListener('change', (e: unknown) => {
          tileQueue.handleTileChange(e);
        });
        Reflect.set(tileQueue, 'tilesLoading_', (Reflect.get(tileQueue, 'tilesLoading_') ?? 0) + 1);
        Reflect.get(tileQueue, 'tilesLoadingKeys_')[tile.getKey()] = true;
        tiles.push(tile);

        tile.load();
      }

      expect(activeLoads.size).toBe(16);
      expect(tileQueue.getTilesLoading()).toBe(16);
      tiles.forEach((t) => expect(t.getState()).toBe(TileState.LOADING));

      // Toggle base map OFF -> must abort requests and settle all in-flight tiles to EMPTY
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();

      expect(component.isTilesEnabled()).toBe(false);
      expect(activeLoads.size).toBe(0);
      expect(tileQueue.getTilesLoading()).toBe(0);
      tiles.forEach((t) => expect(t.getState()).toBe(TileState.EMPTY));

      // Toggling base map back ON in same session skips dialog and re-attaches via TileJSON
      toggleBtn.click();
      await waitForTileLayerAttached();
      expect(component.isTilesEnabled()).toBe(true);
      await vi.waitFor(() => expect(tileQueue.getTilesLoading()).toBe(0), { timeout: 5000 });
    });

    it('should catch AbortError without treating it as provider error or setting tileError', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() =>
          Promise.reject(new DOMException('The user aborted a request.', 'AbortError')),
        );

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(component.tileError()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should set tileError on HTTP error or network failure while preserving 100% vector polygon coordinates', async () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response(null, { status: 429 })));

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(component.tileError()).toBe(true);
      expect(mockTile.getState()).toBe(TileState.ERROR);
      expect(component.coordinates()).toEqual(validPolygonCoords);
    });

    it('should discard stale tile fetch callbacks from older generations when rapidly toggled', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }

      const targetTileUrl = `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`;
      let resolveFirstFetch!: (val: Response) => void;
      const firstFetchPromise = new Promise<Response>((resolve) => {
        resolveFirstFetch = resolve;
      });

      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === targetTileUrl) {
            return firstFetchPromise;
          }
          return baseFetch(url, init);
        });

      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        targetTileUrl,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      // Rapidly toggle OFF and ON (advancing generation)
      component.toggleTiles(); // OFF -> gen +1
      component.toggleTiles(); // ON -> gen +1
      await waitForTileLayerAttached();

      // Now resolve the old generation fetch
      resolveFirstFetch(new Response(cachedTile256Blob));
      await new Promise((r) => setTimeout(r, 20));

      expect(component.tileError()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should clean up all tile loaders, revoke object URLs, and settle tiles on ngOnDestroy', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const activeLoads: Set<{ controller: AbortController }> = Reflect.get(
        component,
        'activeTileLoads',
      );
      await vi.waitFor(() => expect(activeLoads.size).toBe(0), { timeout: 5000 });

      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [1, 0, 0],
        TileState.IDLE,
        `https://api.maptiler.com/tiles/satellite-v2/1/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      expect(activeLoads.size).toBe(1);
      const load = Array.from(activeLoads)[0];
      expect(load.controller.signal.aborted).toBe(false);

      fixture.destroy();

      expect(load.controller.signal.aborted).toBe(true);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should create Blob Object URL and revoke it once 256x256 image load listener completes', async () => {
      const tileUrl = `https://api.maptiler.com/tiles/satellite-v2/2/1/1.jpg?key=${FAKE_MAPTILER_KEY}`;
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const targetTileBlob = cachedTile256Blob;
      const originalCreateObjectURL = URL.createObjectURL.bind(URL);
      const originalRevokeObjectURL = URL.revokeObjectURL.bind(URL);
      const baseFetch = globalThis.fetch;

      let mockTile: ImageTile | null = null;
      let mockTileBlobUrl: string | null = null;
      let resolveRevoke!: (url: string) => void;
      const revokePromise = new Promise<string>((resolve) => {
        resolveRevoke = resolve;
      });

      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === tileUrl) {
            const res = new Response(targetTileBlob);
            res.blob = () => Promise.resolve(targetTileBlob);
            return Promise.resolve(res);
          }
          return baseFetch(url, init);
        });

      const createObjectURLSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockImplementation((obj: Blob | MediaSource) => {
          const url = originalCreateObjectURL(obj);
          if (obj === targetTileBlob) {
            mockTileBlobUrl = url;
          }
          return url;
        });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation((url: string) => {
          originalRevokeObjectURL(url);
          if (mockTileBlobUrl && url === mockTileBlobUrl) {
            resolveRevoke(url);
          }
        });

      let loadListener: (() => void) | null = null;
      let errorListener: (() => void) | null = null;
      let timeoutReject!: (err: Error) => void;
      const timeoutGuard = new Promise<never>((_, reject) => {
        timeoutReject = reject;
      });
      const timeoutId = setTimeout(() => {
        timeoutReject(
          new Error('Timed out waiting for natural tile image decode and URL revocation'),
        );
      }, 10000);

      try {
        component.confirmTilePrivacy();
        const tileLayer = await waitForTileLayerAttached();
        const source = tileLayer.getSource();
        if (!source) {
          throw new Error('Expected XYZ source on tileLayer');
        }
        const tileLoadFn = source.getTileLoadFunction();

        mockTile = new ImageTile(
          [2, 1, 1],
          TileState.IDLE,
          tileUrl,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );

        const img = mockTile.getImage();
        expect(img).toBeInstanceOf(HTMLImageElement);
        if (!(img instanceof HTMLImageElement)) {
          throw new Error('Expected mockTile image to be an instance of HTMLImageElement');
        }

        const naturalLoadPromise = new Promise<void>((resolve, reject) => {
          loadListener = () => resolve();
          errorListener = () => reject(new Error('Tile image failed natural decode'));
          img.addEventListener('load', loadListener, { once: true });
          img.addEventListener('error', errorListener, { once: true });
        });

        mockTile.load();

        await Promise.race([naturalLoadPromise, timeoutGuard]);
        expect(createObjectURLSpy).toHaveBeenCalled();
        expect(mockTileBlobUrl).toBeTruthy();
        expect(img.src).toBe(mockTileBlobUrl);

        const revokedUrl = await Promise.race([revokePromise, timeoutGuard]);
        expect(revokedUrl).toBe(mockTileBlobUrl);
        expect(revokeObjectURLSpy).toHaveBeenCalledWith(mockTileBlobUrl);
        expect(component.tileError()).toBe(false);
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        const img = mockTile?.getImage();
        if (img instanceof HTMLImageElement) {
          if (loadListener) {
            img.removeEventListener('load', loadListener);
          }
          if (errorListener) {
            img.removeEventListener('error', errorListener);
          }
        }
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        globalThis.fetch = baseFetch;
      }
    });

    it('should have 49px touch target (min-w-14 min-h-14) on base map toggle button matching zoom controls', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      expect(toggleBtn).toBeTruthy();
      expect(toggleBtn.classList.contains('min-w-14')).toBe(true);
      expect(toggleBtn.classList.contains('min-h-14')).toBe(true);
    });

    it('should display honest tile error message and keep geometry editing functional', () => {
      component.tileError.set(true);
      fixture.detectChanges();

      const warningBanner = fixture.nativeElement.querySelector('.tile-error-banner');
      expect(warningBanner).toBeTruthy();
      expect(warningBanner.textContent).toMatch(
        /Some base map tiles could not be loaded\. Geometry editing remains functional\.|Một số ô bản đồ nền không thể tải được\. Chức năng chỉnh sửa hình học vẫn hoạt động bình thường\./,
      );
      expect(warningBanner.textContent).not.toContain('grid is displayed');
    });

    it('should configure custom tile loader with anonymous crossOrigin, origin referrerPolicy, omit credentials, and error redirect', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      fetchHistory = [];
      const tileUrl = `https://api.maptiler.com/tiles/satellite-v2/1/1/1.jpg?key=${FAKE_MAPTILER_KEY}`;
      const mockTile = new ImageTile(
        [1, 1, 1],
        TileState.IDLE,
        tileUrl,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      expect(fetchHistory.length).toBe(1);
      expect(fetchHistory[0].url).toBe(tileUrl);
      expect(fetchHistory[0].init?.credentials).toBe('omit');
      expect(fetchHistory[0].init?.referrerPolicy).toBe('origin');
      expect(fetchHistory[0].init?.mode).toBe('cors');
      expect(fetchHistory[0].init?.redirect).toBe('error');
    });

    it('should disclose in privacy notice that base map should only be enabled for non-sensitive locations', () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      component.showTilePrivacyNotice.set(true);
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      expect(dialogEl?.textContent).toMatch(
        /Only enable for non-sensitive locations\.|Chỉ bật tại vị trí không nhạy cảm\./,
      );
    });

    it('should unregister ImageTile internal listeners on toggle OFF so late image error or load does not mutate tile state from EMPTY to ERROR', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const tileUrl = `https://api.maptiler.com/tiles/satellite-v2/3/0/0.jpg?key=${FAKE_MAPTILER_KEY}`;
      let isFetchReleased = false;
      let isTerminalObserved = false;
      let hasPrimaryError = false;
      let primaryError: unknown = undefined;
      let hasCleanupError = false;
      let cleanupError: unknown = undefined;
      let resolveFetch!: (res: Response) => void;
      const fetchPromise = new Promise<Response>((resolve) => {
        resolveFetch = (res) => {
          if (!isFetchReleased) {
            isFetchReleased = true;
            resolve(res);
          }
        };
      });

      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === tileUrl) {
            return fetchPromise;
          }
          return baseFetch(url, init);
        });

      const originalSettleMethod = Reflect.get(component, 'settleAndDisposeTileLoad');
      let resolveTerminalWaiter: (() => void) | null = null;
      let isTerminalArmActive = false;
      let mockTile: ImageTile | null = null;
      let ownedLoadRecord: { controller: AbortController; tile: unknown } | null = null;

      try {
        mockTile = new ImageTile(
          [3, 0, 0],
          TileState.IDLE,
          tileUrl,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );

        const img = mockTile.getImage();
        expect(img).toBeInstanceOf(HTMLImageElement);
        if (!(img instanceof HTMLImageElement)) {
          throw new Error('Expected mockTile image to be an instance of HTMLImageElement');
        }

        mockTile.load();

        const activeLoads: Set<{ controller: AbortController; tile: unknown }> = Reflect.get(
          component,
          'activeTileLoads',
        );
        ownedLoadRecord = Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null;

        expect(mockTile.getState()).toBe(TileState.LOADING);
        expect(globalThis.fetch).toHaveBeenCalledWith(tileUrl, expect.anything());
        expect(ownedLoadRecord).toBeTruthy();
        expect(ownedLoadRecord?.controller.signal.aborted).toBe(false);

        component.toggleTiles();
        fixture.detectChanges();

        expect(component.isTilesEnabled()).toBe(false);
        expect(ownedLoadRecord?.controller.signal.aborted).toBe(true);
        expect(mockTile.getState()).toBe(TileState.EMPTY);

        img.dispatchEvent(new Event('error'));
        expect(mockTile.getState()).toBe(TileState.EMPTY);
        expect(component.tileError()).toBe(false);

        img.dispatchEvent(new Event('load'));
        expect(mockTile.getState()).toBe(TileState.EMPTY);

        isTerminalArmActive = true;
        const terminalWaiter = new Promise<void>((resolve) => {
          resolveTerminalWaiter = resolve;
        });

        Reflect.set(
          component,
          'settleAndDisposeTileLoad',
          function (this: unknown, load: unknown, markError: boolean) {
            originalSettleMethod.call(this, load, markError);
            if (isTerminalArmActive && load === ownedLoadRecord) {
              isTerminalObserved = true;
              if (resolveTerminalWaiter) {
                resolveTerminalWaiter();
              }
            }
          },
        );

        resolveFetch(new Response(cachedTile256Blob));

        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let timeoutReject!: (err: Error) => void;
        const timeoutGuard = new Promise<never>((_, reject) => {
          timeoutReject = reject;
        });
        timeoutId = setTimeout(() => {
          timeoutReject(
            new Error('Timed out waiting for owned tile terminal settlement (toggle OFF)'),
          );
        }, 10000);

        try {
          await Promise.race([terminalWaiter, timeoutGuard]);
        } finally {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
        }

        expect(mockTile.getState()).toBe(TileState.EMPTY);
        expect(component.tileError()).toBe(false);
      } catch (err) {
        hasPrimaryError = true;
        primaryError = err;
      } finally {
        try {
          if (!isTerminalObserved) {
            const activeLoads: Set<{ controller: AbortController; tile: unknown }> | undefined =
              Reflect.get(component, 'activeTileLoads');
            const ownedFromActive =
              mockTile && activeLoads
                ? (Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null)
                : null;
            const targetLoad = ownedFromActive ?? ownedLoadRecord;

            if (component.isTilesEnabled()) {
              component.toggleTiles();
              fixture.detectChanges();
            }

            if (targetLoad) {
              let failureResolve: (() => void) | null = null;
              const failureTerminalWaiter = new Promise<void>((resolve) => {
                failureResolve = resolve;
              });

              Reflect.set(
                component,
                'settleAndDisposeTileLoad',
                function (this: unknown, load: unknown, markError: boolean) {
                  originalSettleMethod.call(this, load, markError);
                  if (load === targetLoad) {
                    isTerminalObserved = true;
                    if (failureResolve) {
                      failureResolve();
                    }
                  }
                },
              );

              if (!isFetchReleased) {
                resolveFetch(new Response(cachedTile256Blob));
              }

              let failureTimeoutId: ReturnType<typeof setTimeout> | null = null;
              const failureTimeoutGuard = new Promise<never>((_, reject) => {
                failureTimeoutId = setTimeout(() => {
                  reject(
                    new Error(
                      'Timed out waiting for terminal settlement in failure cleanup (toggle OFF)',
                    ),
                  );
                }, 5000);
              });

              try {
                await Promise.race([failureTerminalWaiter, failureTimeoutGuard]);
              } finally {
                if (failureTimeoutId) {
                  clearTimeout(failureTimeoutId);
                }
              }
            } else if (!isFetchReleased) {
              resolveFetch(new Response(cachedTile256Blob));
            }
          }
        } catch (cleanupErr) {
          hasCleanupError = true;
          cleanupError = cleanupErr;
        } finally {
          Reflect.set(component, 'settleAndDisposeTileLoad', originalSettleMethod);
          globalThis.fetch = baseFetch;
        }
      }

      rethrowCombinedErrors(hasPrimaryError, primaryError, hasCleanupError, cleanupError);
    });

    it('should unregister ImageTile internal listeners on ngOnDestroy so late image error does not mutate tile state', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const tileUrl = `https://api.maptiler.com/tiles/satellite-v2/3/1/0.jpg?key=${FAKE_MAPTILER_KEY}`;
      let isFetchReleased = false;
      let isTerminalObserved = false;
      let isFixtureDestroyed = false;
      let hasPrimaryError = false;
      let primaryError: unknown = undefined;
      let hasCleanupError = false;
      let cleanupError: unknown = undefined;
      let resolveFetch!: (res: Response) => void;
      const fetchPromise = new Promise<Response>((resolve) => {
        resolveFetch = (res) => {
          if (!isFetchReleased) {
            isFetchReleased = true;
            resolve(res);
          }
        };
      });

      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === tileUrl) {
            return fetchPromise;
          }
          return baseFetch(url, init);
        });

      const originalSettleMethod = Reflect.get(component, 'settleAndDisposeTileLoad');
      let resolveTerminalWaiter: (() => void) | null = null;
      let isTerminalArmActive = false;
      let mockTile: ImageTile | null = null;
      let ownedLoadRecord: { controller: AbortController; tile: unknown } | null = null;

      try {
        mockTile = new ImageTile(
          [3, 1, 0],
          TileState.IDLE,
          tileUrl,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );

        const img = mockTile.getImage();
        expect(img).toBeInstanceOf(HTMLImageElement);
        if (!(img instanceof HTMLImageElement)) {
          throw new Error('Expected mockTile image to be an instance of HTMLImageElement');
        }

        mockTile.load();

        const activeLoads: Set<{ controller: AbortController; tile: unknown }> = Reflect.get(
          component,
          'activeTileLoads',
        );
        ownedLoadRecord = Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null;

        expect(mockTile.getState()).toBe(TileState.LOADING);
        expect(globalThis.fetch).toHaveBeenCalledWith(tileUrl, expect.anything());
        expect(ownedLoadRecord).toBeTruthy();
        expect(ownedLoadRecord?.controller.signal.aborted).toBe(false);

        fixture.destroy();
        isFixtureDestroyed = true;

        expect(ownedLoadRecord?.controller.signal.aborted).toBe(true);
        expect(mockTile.getState()).toBe(TileState.EMPTY);

        img.dispatchEvent(new Event('error'));
        expect(mockTile.getState()).toBe(TileState.EMPTY);

        isTerminalArmActive = true;
        const terminalWaiter = new Promise<void>((resolve) => {
          resolveTerminalWaiter = resolve;
        });

        Reflect.set(
          component,
          'settleAndDisposeTileLoad',
          function (this: unknown, load: unknown, markError: boolean) {
            originalSettleMethod.call(this, load, markError);
            if (isTerminalArmActive && load === ownedLoadRecord) {
              isTerminalObserved = true;
              if (resolveTerminalWaiter) {
                resolveTerminalWaiter();
              }
            }
          },
        );

        resolveFetch(new Response(cachedTile256Blob));

        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let timeoutReject!: (err: Error) => void;
        const timeoutGuard = new Promise<never>((_, reject) => {
          timeoutReject = reject;
        });
        timeoutId = setTimeout(() => {
          timeoutReject(
            new Error('Timed out waiting for owned tile terminal settlement (ngOnDestroy)'),
          );
        }, 10000);

        try {
          await Promise.race([terminalWaiter, timeoutGuard]);
        } finally {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
        }

        expect(mockTile.getState()).toBe(TileState.EMPTY);
      } catch (err) {
        hasPrimaryError = true;
        primaryError = err;
      } finally {
        try {
          if (!isTerminalObserved) {
            const activeLoads: Set<{ controller: AbortController; tile: unknown }> | undefined =
              Reflect.get(component, 'activeTileLoads');
            const ownedFromActive =
              mockTile && activeLoads
                ? (Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null)
                : null;
            const targetLoad = ownedFromActive ?? ownedLoadRecord;

            if (!isFixtureDestroyed) {
              fixture.destroy();
              isFixtureDestroyed = true;
            }

            if (targetLoad) {
              let failureResolve: (() => void) | null = null;
              const failureTerminalWaiter = new Promise<void>((resolve) => {
                failureResolve = resolve;
              });

              Reflect.set(
                component,
                'settleAndDisposeTileLoad',
                function (this: unknown, load: unknown, markError: boolean) {
                  originalSettleMethod.call(this, load, markError);
                  if (load === targetLoad) {
                    isTerminalObserved = true;
                    if (failureResolve) {
                      failureResolve();
                    }
                  }
                },
              );

              if (!isFetchReleased) {
                resolveFetch(new Response(cachedTile256Blob));
              }

              let failureTimeoutId: ReturnType<typeof setTimeout> | null = null;
              const failureTimeoutGuard = new Promise<never>((_, reject) => {
                failureTimeoutId = setTimeout(() => {
                  reject(
                    new Error(
                      'Timed out waiting for terminal settlement in failure cleanup (ngOnDestroy)',
                    ),
                  );
                }, 5000);
              });

              try {
                await Promise.race([failureTerminalWaiter, failureTimeoutGuard]);
              } finally {
                if (failureTimeoutId) {
                  clearTimeout(failureTimeoutId);
                }
              }
            } else if (!isFetchReleased) {
              resolveFetch(new Response(cachedTile256Blob));
            }
          }
        } catch (cleanupErr) {
          hasCleanupError = true;
          cleanupError = cleanupErr;
        } finally {
          Reflect.set(component, 'settleAndDisposeTileLoad', originalSettleMethod);
          globalThis.fetch = baseFetch;
        }
      }

      rethrowCombinedErrors(hasPrimaryError, primaryError, hasCleanupError, cleanupError);
    });

    it('should discard late fetch error from previous generation without setting tileError', async () => {
      const staleTileUrl = `https://api.maptiler.com/tiles/satellite-v2/3/2/0.jpg?key=${FAKE_MAPTILER_KEY}`;
      let isFetchReleased = false;
      let isTerminalObserved = false;
      let hasPrimaryError = false;
      let primaryError: unknown = undefined;
      let hasCleanupError = false;
      let cleanupError: unknown = undefined;
      let unhandledFirstFetchError: unknown = undefined;
      let rejectFirstFetch!: (err: Error) => void;
      const firstFetchPromise = new Promise<Response>((_, reject) => {
        rejectFirstFetch = (err) => {
          if (!isFetchReleased) {
            isFetchReleased = true;
            reject(err);
          }
        };
      });

      firstFetchPromise.catch((err: unknown) => {
        unhandledFirstFetchError = err;
      });

      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === staleTileUrl) {
            return firstFetchPromise;
          }
          return baseFetch(url, init);
        });

      const originalSettleMethod = Reflect.get(component, 'settleAndDisposeTileLoad');
      let resolveTerminalWaiter: (() => void) | null = null;
      let isTerminalArmActive = false;
      let mockTile: ImageTile | null = null;
      let ownedLoadRecord: { controller: AbortController; tile: unknown } | null = null;

      try {
        component.confirmTilePrivacy();
        const tileLayer = await waitForTileLayerAttached();
        const source = tileLayer.getSource();
        if (!source) {
          throw new Error('Expected XYZ source on tileLayer');
        }
        const tileLoadFn = source.getTileLoadFunction();

        mockTile = new ImageTile(
          [3, 2, 0],
          TileState.IDLE,
          staleTileUrl,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );

        const img = mockTile.getImage();
        expect(img).toBeInstanceOf(HTMLImageElement);
        if (!(img instanceof HTMLImageElement)) {
          throw new Error('Expected mockTile image to be an instance of HTMLImageElement');
        }

        mockTile.load();

        const activeLoads: Set<{ controller: AbortController; tile: unknown }> = Reflect.get(
          component,
          'activeTileLoads',
        );
        ownedLoadRecord = Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null;

        expect(mockTile.getState()).toBe(TileState.LOADING);
        expect(globalThis.fetch).toHaveBeenCalledWith(staleTileUrl, expect.anything());
        expect(ownedLoadRecord).toBeTruthy();
        expect(ownedLoadRecord?.controller.signal.aborted).toBe(false);

        component.toggleTiles();
        component.toggleTiles();
        await waitForTileLayerAttached();

        expect(ownedLoadRecord?.controller.signal.aborted).toBe(true);

        isTerminalArmActive = true;
        const terminalWaiter = new Promise<void>((resolve) => {
          resolveTerminalWaiter = resolve;
        });

        Reflect.set(
          component,
          'settleAndDisposeTileLoad',
          function (this: unknown, load: unknown, markError: boolean) {
            originalSettleMethod.call(this, load, markError);
            if (isTerminalArmActive && load === ownedLoadRecord) {
              isTerminalObserved = true;
              if (resolveTerminalWaiter) {
                resolveTerminalWaiter();
              }
            }
          },
        );

        rejectFirstFetch(new Error('Late network failure'));

        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let timeoutReject!: (err: Error) => void;
        const timeoutGuard = new Promise<never>((_, reject) => {
          timeoutReject = reject;
        });
        timeoutId = setTimeout(() => {
          timeoutReject(
            new Error('Timed out waiting for owned tile terminal settlement (stale rejection)'),
          );
        }, 10000);

        try {
          await Promise.race([terminalWaiter, timeoutGuard]);
        } finally {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
        }

        expect(component.tileError()).toBe(false);
        expect(mockTile.getState()).toBe(TileState.EMPTY);
        expect(unhandledFirstFetchError).toBeInstanceOf(Error);
      } catch (err) {
        hasPrimaryError = true;
        primaryError = err;
      } finally {
        try {
          if (!isTerminalObserved) {
            const activeLoads: Set<{ controller: AbortController; tile: unknown }> | undefined =
              Reflect.get(component, 'activeTileLoads');
            const ownedFromActive =
              mockTile && activeLoads
                ? (Array.from(activeLoads).find((l) => l.tile === mockTile) ?? null)
                : null;
            const targetLoad = ownedFromActive ?? ownedLoadRecord;

            if (targetLoad && !targetLoad.controller.signal.aborted) {
              component.toggleTiles();
              fixture.detectChanges();
            }

            if (targetLoad) {
              let failureResolve: (() => void) | null = null;
              const failureTerminalWaiter = new Promise<void>((resolve) => {
                failureResolve = resolve;
              });

              Reflect.set(
                component,
                'settleAndDisposeTileLoad',
                function (this: unknown, load: unknown, markError: boolean) {
                  originalSettleMethod.call(this, load, markError);
                  if (load === targetLoad) {
                    isTerminalObserved = true;
                    if (failureResolve) {
                      failureResolve();
                    }
                  }
                },
              );

              if (!isFetchReleased) {
                rejectFirstFetch(new Error('Cleanup rejection'));
              }

              let failureTimeoutId: ReturnType<typeof setTimeout> | null = null;
              const failureTimeoutGuard = new Promise<never>((_, reject) => {
                failureTimeoutId = setTimeout(() => {
                  reject(
                    new Error(
                      'Timed out waiting for terminal settlement in failure cleanup (stale rejection)',
                    ),
                  );
                }, 5000);
              });

              try {
                await Promise.race([failureTerminalWaiter, failureTimeoutGuard]);
              } finally {
                if (failureTimeoutId) {
                  clearTimeout(failureTimeoutId);
                }
              }
            } else if (!isFetchReleased) {
              rejectFirstFetch(new Error('Cleanup rejection'));
            }
          }
        } catch (cleanupErr) {
          hasCleanupError = true;
          cleanupError = cleanupErr;
        } finally {
          Reflect.set(component, 'settleAndDisposeTileLoad', originalSettleMethod);
          globalThis.fetch = baseFetch;
        }
      }

      rethrowCombinedErrors(hasPrimaryError, primaryError, hasCleanupError, cleanupError);
    });

    it('should configure XYZ source with TileJSON-verified maxZoom 20, tileSize 256, and preserve View center/zoom', async () => {
      const map = Reflect.get(component, 'mapInstance');
      const view = map.getView();
      const initialCenter = view.getCenter();
      const initialZoom = view.getZoom();

      expect(view.getMaxZoom()).toBeGreaterThanOrEqual(28);

      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      expect(source).toBeInstanceOf(XYZ);
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }

      const tileGrid = source.getTileGrid();
      expect(tileGrid).toBeTruthy();
      expect(tileGrid?.getMaxZoom()).toBe(20);
      expect(tileGrid?.getTileSize(0)).toBe(256);

      const urls = source.getUrls();
      expect(urls).toEqual([DEFAULT_TILE_TEMPLATE]);

      expect(view.getCenter()).toEqual(initialCenter);
      expect(view.getZoom()).toBe(initialZoom);

      view.setZoom(22);
      expect(view.getZoom()).toBe(22);
      const res22 = view.getResolution();
      expect(res22).toBeDefined();
      const tileZ22 = tileGrid?.getZForResolution(res22 ?? 1);
      expect(tileZ22).toBe(20);

      const tileCoordAt22 = tileGrid?.getTileCoordForCoordAndZ(
        initialCenter ?? [0, 0],
        tileZ22 ?? 20,
      );
      expect(tileCoordAt22?.[0]).toBe(20);
      const tileUrlFn = source.getTileUrlFunction();
      const resolvedUrl = tileUrlFn(tileCoordAt22 ?? [20, 0, 0], 1, view.getProjection());
      expect(resolvedUrl).toBe(
        `https://api.maptiler.com/tiles/satellite-v2/20/${tileCoordAt22?.[1]}/${tileCoordAt22?.[2]}.jpg?key=${FAKE_MAPTILER_KEY}`,
      );

      expect(component.coordinates()).toEqual(validPolygonCoords);
    });

    it('should strictly reject URLs violating MapTiler guard, settling tile to EMPTY and disposing without network fetch', async () => {
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const invalidUrls = [
        `http://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        `https://other.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        `https://api.maptiler.com/tiles/streets-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        `https://user:pass@api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        `https://api.maptiler.com:8080/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        'https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=wrong-key',
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}&key=${FAKE_MAPTILER_KEY}`,
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}&token=leak`,
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}#frag`,
        `https://api.maptiler.com/tiles/satellite-v2/1/2/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.png?key=${FAKE_MAPTILER_KEY}`,
        'not-a-valid-url',
      ];

      for (const badUrl of invalidUrls) {
        const fetchCountBefore = fetchHistory.length;
        const mockTile = new ImageTile(
          [0, 0, 0],
          TileState.IDLE,
          badUrl,
          { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
          tileLoadFn,
        );
        mockTile.load();

        expect(mockTile.getState(), badUrl).toBe(TileState.EMPTY);
        expect(fetchHistory.length, badUrl).toBe(fetchCountBefore);
      }
    });

    it('should disclose MapTiler Satellite details, IP/key/Origin/Referer/XYZ exposure, third-party policy, visual reference caveat, and navigate focus on Tab without closing', () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      fetchHistory = [];
      component.showTilePrivacyNotice.set(true);
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      const text = dialogEl?.textContent ?? '';

      expect(text).toContain('MapTiler');
      expect(text).toContain('api.maptiler.com');
      expect(text).toMatch(/IP address|địa chỉ IP/);
      expect(text).toMatch(/Origin\/Referer/);
      expect(text).toMatch(/viewport tile coordinates|tọa độ ô bản đồ vùng xem/);
      expect(text).toMatch(/approximate viewing area|khu vực đang xem ước tính/);
      expect(text).toMatch(
        /Only enable for non-sensitive locations|Chỉ bật tại vị trí không nhạy cảm/,
      );
      expect(text).toMatch(/visual reference|tham khảo trực quan/);

      const dialogLinks: HTMLAnchorElement[] = Array.from(dialogEl?.querySelectorAll('a') ?? []);
      const hrefs = dialogLinks.map((a) => a.getAttribute('href'));
      expect(hrefs).toContain('https://www.maptiler.com/privacy-policy/');
      expect(hrefs).toContain('https://www.maptiler.com/copyright/');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(true);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);
    });

    it('should handle absent, invalid, and error MapConfigService states with non-blocking Retry banner, 0 external requests, and intact vector editing', async () => {
      const mapConfigService = TestBed.inject(MapConfigService);
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const baseFetch = globalThis.fetch;
      let nextConfigResponse: () => Promise<Response> = () =>
        Promise.resolve(new Response('Not Found', { status: 404 }));

      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          fetchHistory.push({ url: urlStr, init });
          if (urlStr === '/config/map-config.json') {
            return nextConfigResponse();
          }
          return baseFetch(url, init);
        });

      await mapConfigService.reload();
      fixture.detectChanges();
      fetchHistory = [];

      const hostEl: HTMLElement = fixture.nativeElement;
      const toggleBtn = hostEl.querySelector<HTMLButtonElement>('.map-tiles-dock button');
      toggleBtn?.click();
      fixture.detectChanges();

      expect(component.showTileConfigBanner()).toBe(true);
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(getExternalRequests().length).toBe(0);
      expect(component.coordinates()).toEqual(validPolygonCoords);

      // Click Retry configuration while config returns loaded key -> hides banner and turns tiles ON
      nextConfigResponse = () =>
        Promise.resolve(
          new Response(JSON.stringify({ maptilerApiKey: FAKE_MAPTILER_KEY }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );

      const retryBtn = hostEl.querySelector<HTMLButtonElement>(
        '[data-testid="tile-config-retry-btn"]',
      );
      expect(retryBtn).toBeTruthy();
      retryBtn?.click();
      await vi.waitFor(() => expect(mapConfigService.configState()).toBe('loaded'));
      fixture.detectChanges();

      expect(component.showTileConfigBanner()).toBe(false);
      expect(component.isTilesEnabled()).toBe(true);
      fetchHistory = [];

      // Invalid config state also shows Retry banner and keeps 0 external requests
      nextConfigResponse = () =>
        Promise.resolve(
          new Response('{bad', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      await mapConfigService.reload();
      fixture.detectChanges();
      toggleBtn?.click();
      fixture.detectChanges();
      expect(mapConfigService.configState()).toBe('invalid');
      expect(component.showTileConfigBanner()).toBe(true);
      expect(getExternalRequests().length).toBe(0);

      // Error config state also shows Retry banner and keeps 0 external requests
      nextConfigResponse = () => Promise.resolve(new Response('ERR', { status: 503 }));
      await mapConfigService.reload();
      fixture.detectChanges();
      toggleBtn?.click();
      fixture.detectChanges();
      expect(mapConfigService.configState()).toBe('error');
      expect(component.showTileConfigBanner()).toBe(true);
      expect(getExternalRequests().length).toBe(0);
    });

    it('should revoke MapTiler consent, close dialog, detach layer, and abort pending requests when configEpoch changes', async () => {
      const mapConfigService = TestBed.inject(MapConfigService);
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      expect(component.hasConsentedMaptilerSatellite()).toBe(true);
      expect(component.isTilesEnabled()).toBe(true);

      const activeLoads: Set<{ controller: AbortController }> = Reflect.get(
        component,
        'activeTileLoads',
      );
      await vi.waitFor(() => expect(activeLoads.size).toBe(0), { timeout: 5000 });

      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();
      const mockTile = new ImageTile(
        [1, 0, 0],
        TileState.IDLE,
        `https://api.maptiler.com/tiles/satellite-v2/1/0/0.jpg?key=${FAKE_MAPTILER_KEY}`,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      const loadRecord = Array.from(activeLoads)[0];
      expect(loadRecord.controller.signal.aborted).toBe(false);

      // Reload configuration with a rotated key -> configEpoch increments and revokes consent immediately
      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === '/config/map-config.json') {
            return Promise.resolve(
              new Response(JSON.stringify({ maptilerApiKey: 'rotated_fake_key_999' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
            );
          }
          return baseFetch(url, init);
        });

      await mapConfigService.reload();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.hasConsentedMaptilerSatellite()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(Reflect.get(component, 'tileLayer')).toBeNull();
      expect(loadRecord.controller.signal.aborted).toBe(true);
      expect(fixture.nativeElement.querySelector('.map-attribution')).toBeNull();
    });

    it('should probe exactly one root tile when TileJSON omits tileSize and configure XYZ with probed 512x512 dimension', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const probeUrl = `https://api.maptiler.com/tiles/satellite-v2/1/0/0.png?key=${FAKE_MAPTILER_KEY}`;
      const baseFetch = globalThis.fetch;
      const recordedProbeUrls: string[] = [];

      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          fetchHistory.push({ url: urlStr, init });
          if (urlStr === DEFAULT_TILEJSON_URL) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  tiles: [
                    `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.png?key=${FAKE_MAPTILER_KEY}`,
                  ],
                  minzoom: 1,
                  maxzoom: 19,
                  attribution: DEFAULT_ATTRIBUTION_HTML,
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
              ),
            );
          }
          if (urlStr === probeUrl) {
            recordedProbeUrls.push(urlStr);
            return Promise.resolve(
              new Response(cachedTile512Blob, {
                status: 200,
                headers: { 'Content-Type': 'image/png' },
              }),
            );
          }
          return baseFetch(url, init);
        });

      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }

      expect(recordedProbeUrls).toEqual([probeUrl]);
      const tileGrid = source.getTileGrid();
      expect(tileGrid?.getMinZoom()).toBe(1);
      expect(tileGrid?.getMaxZoom()).toBe(19);
      expect(tileGrid?.getTileSize(1)).toBe(512);
    });

    it('should fail closed without attaching layer when TileJSON is invalid, lacks bounds/attribution, returns 403, or probe image dimensions are unsupported', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const invalidPayloads: unknown[] = [
        { tiles: [DEFAULT_TILE_TEMPLATE], maxzoom: 20, attribution: DEFAULT_ATTRIBUTION_HTML }, // missing minzoom
        { tiles: [DEFAULT_TILE_TEMPLATE], minzoom: 0, attribution: DEFAULT_ATTRIBUTION_HTML }, // missing maxzoom
        { tiles: [DEFAULT_TILE_TEMPLATE], minzoom: 0, maxzoom: 20, attribution: '' }, // empty attribution
        {
          tiles: [DEFAULT_TILE_TEMPLATE],
          minzoom: 0,
          maxzoom: 20,
          tileSize: 128,
          attribution: DEFAULT_ATTRIBUTION_HTML,
        }, // invalid tileSize
      ];

      for (const payload of invalidPayloads) {
        component.tileError.set(false);
        const baseFetch = globalThis.fetch;
        globalThis.fetch = vi
          .fn()
          .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
            const urlStr =
              typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
            if (urlStr === DEFAULT_TILEJSON_URL) {
              return Promise.resolve(
                new Response(JSON.stringify(payload), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json' },
                }),
              );
            }
            return baseFetch(url, init);
          });

        component.confirmTilePrivacy();
        await waitForTileErrorSet();
        expect(component.tileError()).toBe(true);
        expect(Reflect.get(component, 'tileLayer')).toBeNull();
        expect(component.coordinates()).toEqual(validPolygonCoords);

        component.toggleTiles();
        fixture.detectChanges();
        globalThis.fetch = baseFetch;
      }

      // Probe returns 1x1 image (mismatching 256/512) -> fail closed
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      component.tileError.set(false);
      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === DEFAULT_TILEJSON_URL) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  tiles: [DEFAULT_TILE_TEMPLATE],
                  minzoom: 0,
                  maxzoom: 20,
                  attribution: DEFAULT_ATTRIBUTION_HTML,
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
              ),
            );
          }
          if (
            urlStr ===
            `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${FAKE_MAPTILER_KEY}`
          ) {
            return Promise.resolve(
              new Response(createValidPngBlob(), {
                status: 200,
                headers: { 'Content-Type': 'image/png' },
              }),
            );
          }
          return baseFetch(url, init);
        });

      component.confirmTilePrivacy();
      await waitForTileErrorSet();
      expect(component.tileError()).toBe(true);
      expect(Reflect.get(component, 'tileLayer')).toBeNull();
    });

    it('should fail closed on runtime tile dimension mismatch in img.onload (1x1 vs verified 256x256), revoking Object URL and setting tileError', async () => {
      const tileUrl = `https://api.maptiler.com/tiles/satellite-v2/2/0/0.jpg?key=${FAKE_MAPTILER_KEY}`;
      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === tileUrl) {
            return Promise.resolve(
              new Response(createValidPngBlob(), {
                status: 200,
                headers: { 'Content-Type': 'image/png' },
              }),
            );
          }
          return baseFetch(url, init);
        });

      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [2, 0, 0],
        TileState.IDLE,
        tileUrl,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await waitForTileErrorSet();
      expect(component.tileError()).toBe(true);
      expect(mockTile.getState()).toBe(TileState.ERROR);
    });

    it('should abort pending TileJSON metadata fetch on toggle OFF and ngOnDestroy without setting tileError for stale completions', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      let metadataSignal: AbortSignal | undefined;
      let resolveMetadata!: (res: Response) => void;
      const baseFetch = globalThis.fetch;

      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === DEFAULT_TILEJSON_URL) {
            metadataSignal = init?.signal ?? undefined;
            return new Promise<Response>((resolve) => {
              resolveMetadata = resolve;
            });
          }
          return baseFetch(url, init);
        });

      component.confirmTilePrivacy();
      fixture.detectChanges();
      expect(metadataSignal?.aborted).toBe(false);

      component.toggleTiles();
      fixture.detectChanges();
      expect(metadataSignal?.aborted).toBe(true);

      resolveMetadata(
        new Response(
          JSON.stringify({
            tiles: [DEFAULT_TILE_TEMPLATE],
            minzoom: 0,
            maxzoom: 20,
            tileSize: 256,
            attribution: DEFAULT_ATTRIBUTION_HTML,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(component.tileError()).toBe(false);
      expect(Reflect.get(component, 'tileLayer')).toBeNull();
    });

    it('should safely parse attribution with DOMParser stripping XSS payloads and render via @for without innerHTML', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const baseFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          if (urlStr === DEFAULT_TILEJSON_URL) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  tiles: [DEFAULT_TILE_TEMPLATE],
                  minzoom: 0,
                  maxzoom: 20,
                  tileSize: 256,
                  attribution:
                    '<script>window.__xss=1</script><img src="https://evil.example/x.png" onerror="alert(1)">' +
                    '<a href="javascript:alert(1)">Untrusted</a> Imagery Partner',
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
              ),
            );
          }
          return baseFetch(url, init);
        });

      component.confirmTilePrivacy();
      await waitForTileLayerAttached();

      const hostEl: HTMLElement = fixture.nativeElement;
      const attrEl = hostEl.querySelector('.map-attribution');
      if (!attrEl) {
        throw new Error('Expected .map-attribution element');
      }
      expect(attrEl.querySelectorAll('script').length).toBe(0);
      expect(
        Array.from(attrEl.querySelectorAll('img')).every(
          (img) => img.getAttribute('src') === '/assets/maptiler/maptiler-logo.svg',
        ),
      ).toBe(true);
      const hrefs = Array.from(attrEl.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(hrefs.some((h) => typeof h === 'string' && h.startsWith('javascript:'))).toBe(false);
      expect(hrefs).toContain('https://www.maptiler.com/');
      expect(hrefs).toContain('https://www.maptiler.com/copyright/');
      expect(hrefs).toContain('https://www.openstreetmap.org/copyright');
      expect(attrEl.textContent).toContain('Untrusted Imagery Partner');
    });

    it('should preserve vector contrast and attribution/logo layout on local dark/light fixture across 1920x897 and 390x844', async () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const viewports = [
        { w: 1920, h: 897 },
        { w: 390, h: 844 },
      ];
      for (const vp of viewports) {
        await page.viewport(vp.w, vp.h);
        if (!component.isTilesEnabled()) {
          component.confirmTilePrivacy();
          await waitForTileLayerAttached();
        }
        fixture.detectChanges();
        await fixture.whenStable();

        const vectorLayer = component.getVectorLayer();
        const features = vectorLayer?.getSource()?.getFeatures() ?? [];
        expect(features.length).toBe(1);
        const styleFn = vectorLayer?.getStyleFunction();
        const styles = getStylesArray(styleFn?.(features[0], 1));
        const strokeWidths = styles
          .map((s) => s.getStroke()?.getWidth())
          .filter((w): w is number => typeof w === 'number');
        const strokeColors = styles.map((s) => s.getStroke()?.getColor());
        // Multi-surface casing (width 5.5) + emerald boundary primary (#10b981)
        expect(strokeWidths).toContain(5.5);
        expect(strokeColors).toContain('rgba(15, 23, 42, 0.85)');
        expect(strokeColors).toContain('#10b981');

        const attrEl = fixture.nativeElement.querySelector('.map-attribution');
        const canvasContainer = fixture.nativeElement.querySelector('.map-canvas-container');
        const tilesDock = fixture.nativeElement.querySelector('.map-tiles-dock');
        const legendToggle = fixture.nativeElement.querySelector(
          '[data-testid="map-legend-toggle-btn"]',
        );
        expect(attrEl).toBeTruthy();
        expect(canvasContainer).toBeTruthy();
        expect(tilesDock).toBeTruthy();
        expect(legendToggle).toBeTruthy();
        expect(canvasContainer.contains(attrEl)).toBe(true);
        const attrRect = attrEl.getBoundingClientRect();
        const canvasRect = canvasContainer.getBoundingClientRect();
        expect(attrRect.left).toBeGreaterThanOrEqual(canvasRect.left - 1);
        expect(attrRect.right).toBeLessThanOrEqual(canvasRect.right + 1);
        expect(attrRect.top).toBeGreaterThanOrEqual(canvasRect.top - 1);
        expect(attrRect.bottom).toBeLessThanOrEqual(canvasRect.bottom + 1);
        const tileRect = tilesDock.getBoundingClientRect();
        const legendBtnRect = legendToggle.getBoundingClientRect();
        expect(
          attrRect.right <= tileRect.left ||
            attrRect.left >= tileRect.right ||
            attrRect.bottom <= tileRect.top ||
            attrRect.top >= tileRect.bottom,
        ).toBe(true);
        expect(
          attrRect.right <= legendBtnRect.left ||
            attrRect.left >= legendBtnRect.right ||
            attrRect.bottom <= legendBtnRect.top ||
            attrRect.top >= legendBtnRect.bottom,
        ).toBe(true);
      }
    });

    it('Issue #59: should support direct toggle without modal AND preserve appendTo="body" mask/focus trap if privacy dialog is opened', async () => {
      await page.viewport(1280, 800);
      // 1. Setup production-equivalent shell layout in DOM with background interactive controls
      const header = document.createElement('header');
      header.className = 'layout-header layout-topbar sticky top-0 z-20';
      header.style.cssText =
        'position: sticky; top: 0; left: 0; width: 100vw; height: 80px; z-index: 20; background: rgba(255,0,0,0.5);';
      const headerBtn = document.createElement('button');
      headerBtn.id = 'test-header-action-btn';
      headerBtn.textContent = 'Header Action';
      headerBtn.style.cssText =
        'position: absolute; top: 20px; left: 400px; width: 120px; height: 40px;';
      let headerBtnClicks = 0;
      headerBtn.addEventListener('click', () => headerBtnClicks++);
      header.appendChild(headerBtn);

      const aside = document.createElement('aside');
      aside.className = 'layout-sidebar fixed inset-y-0 left-0 z-30';
      aside.style.cssText =
        'position: fixed; top: 0; bottom: 0; left: 0; width: 260px; z-index: 30; background: rgba(0,0,255,0.5);';
      const asideBtn = document.createElement('button');
      asideBtn.id = 'test-sidebar-action-btn';
      asideBtn.textContent = 'Sidebar Action';
      asideBtn.style.cssText =
        'position: absolute; top: 300px; left: 40px; width: 120px; height: 40px;';
      let asideBtnClicks = 0;
      asideBtn.addEventListener('click', () => asideBtnClicks++);
      aside.appendChild(asideBtn);

      const isolateContainer = document.createElement('div');
      isolateContainer.className = 'workspace-container isolate';
      isolateContainer.style.cssText =
        'isolation: isolate; position: relative; margin-top: 80px; margin-left: 260px; width: calc(100vw - 260px); height: calc(100vh - 80px);';

      document.body.appendChild(header);
      document.body.appendChild(aside);
      document.body.appendChild(isolateContainer);

      const originalParent = fixture.nativeElement.parentElement;
      isolateContainer.appendChild(fixture.nativeElement);
      fixture.detectChanges();

      const dialog = fixture.debugElement.query(By.directive(Dialog)).injector.get(Dialog);

      /**
       * Runs an action and waits for the dialog's corresponding motion lifecycle event.
       * @param action - Interaction or fixture setup that changes the dialog visibility.
       * @param opening - Whether to wait for the show or hide event.
       * @returns A promise that resolves after the event and Angular rendering.
       */
      const runDialogAction = async (
        action: () => void | Promise<void>,
        opening: boolean,
      ): Promise<void> => {
        let resolveMotion: (() => void) | undefined;
        const motionDone = new Promise<void>((resolve) => {
          resolveMotion = resolve;
        });
        const subscription = (opening ? dialog.onShow : dialog.onHide).subscribe(() =>
          resolveMotion?.(),
        );
        try {
          await action();
          expect(component.showTilePrivacyNotice()).toBe(opening);
          await motionDone;
          await fixture.whenStable();
        } finally {
          subscription.unsubscribe();
        }
      };

      /**
       * Opens the fixture dialog and checks that its shell receives browser focus.
       * @returns The mounted dialog and its modal mask.
       */
      const openPrivacyDialog = async (): Promise<{
        dialogEl: HTMLElement;
        dialogMask: HTMLElement;
      }> => {
        await runDialogAction(() => component.showTilePrivacyNotice.set(true), true);

        const dialogEl = dialog.container();
        expect(dialogEl).toBeTruthy();
        if (!dialogEl) {
          throw new Error('Dialog element not found');
        }

        expect(document.activeElement).toBe(dialogEl);

        const dialogMask = dialogEl.closest<HTMLElement>('.p-dialog-mask');
        expect(dialogMask).toBeTruthy();
        if (!dialogMask) {
          throw new Error('dialogMask not found');
        }
        expect(dialogMask.parentElement).toBe(document.body);
        return { dialogEl, dialogMask };
      };

      try {
        await userEvent.click(headerBtn);
        await userEvent.click(asideBtn);
        expect(headerBtnClicks).toBe(1);
        expect(asideBtnClicks).toBe(1);
        headerBtnClicks = 0;
        asideBtnClicks = 0;

        // Trigger button toggles satellite directly without opening per-session privacy modal
        const triggerBtn: HTMLButtonElement | null =
          fixture.nativeElement.querySelector('.map-tiles-dock button');
        expect(triggerBtn).toBeTruthy();
        if (!triggerBtn) {
          throw new Error('Trigger button not found');
        }
        await userEvent.click(triggerBtn);
        expect(document.activeElement).toBe(triggerBtn);
        fixture.detectChanges();
        expect(component.showTilePrivacyNotice()).toBe(false);
        expect(component.isTilesEnabled()).toBe(false);
        fetchHistory = [];

        // Exercise keyboard navigation from the modal shell.
        component.hasConsentedMaptilerSatellite.set(false);
        const { dialogMask: escapeDialogMask } = await openPrivacyDialog();
        expect(escapeDialogMask.contains(document.activeElement)).toBe(true);

        for (let i = 0; i < 4; i++) {
          await userEvent.tab();
          expect(escapeDialogMask.contains(document.activeElement)).toBe(true);
          expect(header.contains(document.activeElement)).toBe(false);
          expect(aside.contains(document.activeElement)).toBe(false);
        }

        for (let i = 0; i < 4; i++) {
          await userEvent.tab({ shift: true });
          expect(escapeDialogMask.contains(document.activeElement)).toBe(true);
          expect(header.contains(document.activeElement)).toBe(false);
          expect(aside.contains(document.activeElement)).toBe(false);
        }

        await runDialogAction(() => userEvent.keyboard('{Escape}'), false);
        expect(component.showTilePrivacyNotice()).toBe(false);
        expect(component.isTilesEnabled()).toBe(false);
        expect(document.activeElement).toBe(triggerBtn);

        // Re-open to test pointer blocking and close with the dialog's X button.
        const { dialogEl: closeDialogEl, dialogMask } = await openPrivacyDialog();

        let maskClicks = 0;
        let lastClickTrusted = false;
        const onMaskClick = (e: MouseEvent): void => {
          maskClicks++;
          lastClickTrusted = e.isTrusted;
        };
        dialogMask.addEventListener('click', onMaskClick);

        const maskRect = dialogMask.getBoundingClientRect();
        expect(maskRect.top).toBe(0);
        expect(maskRect.left).toBe(0);
        expect(maskRect.width).toBeGreaterThanOrEqual(window.innerWidth);
        expect(maskRect.height).toBeGreaterThanOrEqual(window.innerHeight);

        const headerRect = headerBtn.getBoundingClientRect();
        const asideRect = asideBtn.getBoundingClientRect();
        const hitTop = document.elementFromPoint(headerRect.left + 10, headerRect.top + 10);
        const hitSide = document.elementFromPoint(asideRect.left + 10, asideRect.top + 10);

        expect(hitTop).toBeTruthy();
        expect(hitSide).toBeTruthy();
        expect(dialogMask.contains(hitTop)).toBe(true);
        expect(dialogMask.contains(hitSide)).toBe(true);
        expect(header.contains(hitTop)).toBe(false);
        expect(aside.contains(hitSide)).toBe(false);

        const headerClickX = Math.round(headerRect.left + 10 - maskRect.left);
        const headerClickY = Math.round(headerRect.top + 10 - maskRect.top);
        const asideClickX = Math.round(asideRect.left + 10 - maskRect.left);
        const asideClickY = Math.round(asideRect.top + 10 - maskRect.top);

        await userEvent.click(dialogMask, { position: { x: headerClickX, y: headerClickY } });
        expect(lastClickTrusted).toBe(true);
        expect(headerBtnClicks).toBe(0);

        await userEvent.click(dialogMask, { position: { x: asideClickX, y: asideClickY } });
        expect(lastClickTrusted).toBe(true);
        expect(asideBtnClicks).toBe(0);
        expect(maskClicks).toBeGreaterThanOrEqual(2);
        dialogMask.removeEventListener('click', onMaskClick);

        const closeBtn = closeDialogEl.querySelector<HTMLElement>(
          '.p-dialog-header-close, .p-dialog-close-button, button[aria-label="Close"], .p-dialog-header-actions button',
        );
        expect(closeBtn).toBeTruthy();
        if (!closeBtn) {
          throw new Error('closeBtn not found');
        }
        await runDialogAction(() => userEvent.click(closeBtn), false);

        expect(component.showTilePrivacyNotice()).toBe(false);
        expect(document.activeElement).toBe(triggerBtn);

        // Re-open and dismiss via the Cancel button.
        const { dialogEl: cancelDialogEl } = await openPrivacyDialog();
        const cancelBtn = cancelDialogEl.querySelector<HTMLButtonElement>(
          'button[severity="secondary"], .p-button-secondary',
        );
        expect(cancelBtn).toBeTruthy();
        if (!cancelBtn) {
          throw new Error('cancelBtn not found');
        }
        await runDialogAction(() => userEvent.click(cancelBtn), false);

        expect(component.showTilePrivacyNotice()).toBe(false);
        expect(fetchHistory.length).toBe(0);
        expect(document.activeElement).toBe(triggerBtn);

        await userEvent.click(headerBtn);
        expect(headerBtnClicks).toBe(1);
        await userEvent.click(asideBtn);
        expect(asideBtnClicks).toBe(1);
      } finally {
        if (originalParent) {
          originalParent.appendChild(fixture.nativeElement);
        }
        header.remove();
        aside.remove();
        isolateContainer.remove();
      }
    });

    it('should probe extensionless real MapTiler TileJSON payload (format=jpg, omitted tileSize), attach XYZ, load tile, and render attribution + logo', async () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const extensionlessTemplate = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}?key=${FAKE_MAPTILER_KEY}`;
      const probeUrl = `https://api.maptiler.com/tiles/satellite-v2/0/0/0?key=${FAKE_MAPTILER_KEY}`;
      const targetTileUrl = `https://api.maptiler.com/tiles/satellite-v2/2/1/1?key=${FAKE_MAPTILER_KEY}`;
      const recordedProbeUrls: string[] = [];
      const recordedTileUrls: string[] = [];
      const baseFetch = globalThis.fetch;

      globalThis.fetch = vi
        .fn()
        .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
          const urlStr =
            typeof url === 'string' ? url : url instanceof Request ? url.url : url.toString();
          fetchHistory.push({ url: urlStr, init });
          if (urlStr === DEFAULT_TILEJSON_URL) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  tiles: [extensionlessTemplate],
                  minzoom: 0,
                  maxzoom: 22,
                  format: 'jpg',
                  attribution: DEFAULT_ATTRIBUTION_HTML,
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
              ),
            );
          }
          if (urlStr === probeUrl) {
            recordedProbeUrls.push(urlStr);
            return Promise.resolve(
              new Response(cachedTile256Blob, {
                status: 200,
                headers: { 'Content-Type': 'image/jpeg' },
              }),
            );
          }
          if (
            urlStr.startsWith('https://api.maptiler.com/tiles/satellite-v2/') &&
            urlStr.endsWith(`?key=${FAKE_MAPTILER_KEY}`)
          ) {
            recordedTileUrls.push(urlStr);
            return Promise.resolve(
              new Response(cachedTile256Blob, {
                status: 200,
                headers: { 'Content-Type': 'image/jpeg' },
              }),
            );
          }
          return baseFetch(url, init);
        });

      component.confirmTilePrivacy();
      const tileLayer = await waitForTileLayerAttached();
      const source = tileLayer.getSource();
      expect(source).toBeInstanceOf(XYZ);
      if (!source) {
        throw new Error('Expected XYZ source on tileLayer');
      }

      expect(recordedProbeUrls).toEqual([probeUrl]);
      const tileGrid = source.getTileGrid();
      expect(tileGrid?.getMinZoom()).toBe(0);
      expect(tileGrid?.getMaxZoom()).toBe(22);
      expect(tileGrid?.getTileSize(0)).toBe(256);
      expect(source.getUrls()).toEqual([extensionlessTemplate]);

      const activeLoads: Set<unknown> = Reflect.get(component, 'activeTileLoads');
      await vi.waitFor(() => expect(activeLoads.size).toBe(0), { timeout: 5000 });

      const tileLoadFn = source.getTileLoadFunction();
      const mockTile = new ImageTile(
        [2, 1, 1],
        TileState.IDLE,
        targetTileUrl,
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      const img = mockTile.getImage();
      expect(img).toBeInstanceOf(HTMLImageElement);
      if (!(img instanceof HTMLImageElement)) {
        throw new Error('Expected mockTile image to be an instance of HTMLImageElement');
      }

      let loadHandler!: () => void;
      let errorHandler!: () => void;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const decodedPromise = new Promise<void>((resolve, reject) => {
        loadHandler = () => resolve();
        errorHandler = () => reject(new Error('Extensionless tile image failed to decode'));
        img.addEventListener('load', loadHandler, { once: true });
        img.addEventListener('error', errorHandler, { once: true });
        timerId = setTimeout(() => {
          reject(new Error('Timed out waiting for extensionless tile decode'));
        }, 10000);
      });

      try {
        mockTile.load();
        await decodedPromise;
      } finally {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
        img.removeEventListener('load', loadHandler);
        img.removeEventListener('error', errorHandler);
      }

      expect(recordedTileUrls).toContain(targetTileUrl);
      await vi.waitFor(() => expect(activeLoads.size).toBe(0), { timeout: 5000 });
      expect(mockTile.getState()).toBe(TileState.LOADED);
      expect(component.tileError()).toBe(false);

      fixture.detectChanges();
      const attrEl: HTMLElement | null = fixture.nativeElement.querySelector('.map-attribution');
      expect(attrEl).toBeTruthy();
      const hrefs = Array.from(attrEl?.querySelectorAll('a') ?? []).map((a) =>
        a.getAttribute('href'),
      );
      expect(hrefs).toContain('https://www.maptiler.com/');
      expect(hrefs).toContain('https://www.maptiler.com/copyright/');
      expect(hrefs).toContain('https://www.openstreetmap.org/copyright');
      const logoImg = attrEl?.querySelector('img');
      expect(logoImg?.getAttribute('src')).toBe('/assets/maptiler/maptiler-logo.svg');
    });
  });

  describe('Selection, Fit & Dedup Protocol (§4.7 Delta UX)', () => {
    it('should not fit if isDataReady is false, and fit initialFitCoordinates once when isDataReady is true and container has positive size', () => {
      const map = Reflect.get(component, 'mapInstance');
      const view = map.getView();
      const fitSpy = vi.spyOn(view, 'fit');

      const container = fixture.nativeElement.querySelector('.map-viewport');
      if (container) {
        Object.defineProperty(container, 'clientWidth', { configurable: true, value: 800 });
        Object.defineProperty(container, 'clientHeight', { configurable: true, value: 600 });
      }

      // isDataReady is false initially
      componentRef.setInput('isDataReady', false);
      componentRef.setInput('initialFitCoordinates', validPolygonCoords);
      componentRef.setInput('contextEpoch', 1);
      fixture.detectChanges();

      component.tryAuthoritativeFit();
      expect(fitSpy).not.toHaveBeenCalled();

      // isDataReady is true -> fits once
      componentRef.setInput('isDataReady', true);
      fixture.detectChanges();

      component.tryAuthoritativeFit();
      expect(fitSpy).toHaveBeenCalledTimes(1);

      // Subsequent call in the same epoch should not fit again
      component.tryAuthoritativeFit();
      expect(fitSpy).toHaveBeenCalledTimes(1);
    });

    it('should guard against view hijacking if user has panned or zoomed before data is ready', () => {
      const map = Reflect.get(component, 'mapInstance');
      const view = map.getView();
      const fitSpy = vi.spyOn(view, 'fit');

      const container = fixture.nativeElement.querySelector('.map-viewport');
      if (container) {
        Object.defineProperty(container, 'clientWidth', { configurable: true, value: 800 });
        Object.defineProperty(container, 'clientHeight', { configurable: true, value: 600 });
      }

      componentRef.setInput('contextEpoch', 1);
      componentRef.setInput('isDataReady', false);
      componentRef.setInput('initialFitCoordinates', validPolygonCoords);
      fixture.detectChanges();

      // User interacts via native pointerdrag gesture
      map.dispatchEvent({ type: 'pointerdrag' });
      expect(Reflect.get(component, 'userHasInteracted')).toBe(true);

      // Now data arrives in the same epoch 1
      componentRef.setInput('isDataReady', true);
      fixture.detectChanges();

      component.tryAuthoritativeFit();
      expect(fitSpy).not.toHaveBeenCalled();

      // Advancing contextEpoch resets userHasInteracted
      componentRef.setInput('contextEpoch', 2);
      fixture.detectChanges();
      expect(Reflect.get(component, 'userHasInteracted')).toBe(false);
    });

    it('should collapse adjacent coincident pair in projected space during edit while preserving canonical untouched coordinates', () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      component.setMode('modify');
      fixture.detectChanges();

      const emittedCoordsList: PolygonCoordinates[] = [];
      component.coordinatesChange.subscribe((c) => emittedCoordsList.push(c));

      const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
      modifyInteraction.dispatchEvent('modifystart');

      const source = Reflect.get(component, 'vectorSource');
      const feature = source.getFeatures()[0];
      const geom = feature.getGeometry();
      const coords = geom.getCoordinates();

      // Make vertex 1 coincident with vertex 0 in projected coordinates
      coords[0][1] = [coords[0][0][0], coords[0][0][1]];
      geom.setCoordinates(coords);

      modifyInteraction.dispatchEvent('modifyend');

      const latest = emittedCoordsList[emittedCoordsList.length - 1];
      const ring = latest && latest.length > 0 ? latest[0] : [];
      // Ring was 5 positions [p0, p1, p2, p3, p0], collapsed pair reduces to 4 positions [p0, p2, p3, p0]
      expect(ring.length).toBe(4);
    });

    it('should rollback both model and canvas feature if distinct vertices excluding closure falls below 3 after deduplication', () => {
      // 4-position triangle [p0, p1, p2, p0]
      const triangleCoords: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.78],
          [106.68, 10.77],
        ],
      ];
      componentRef.setInput('coordinates', triangleCoords);
      component.setMode('modify');
      fixture.detectChanges();

      const emittedCoordsList: PolygonCoordinates[] = [];
      component.coordinatesChange.subscribe((c) => emittedCoordsList.push(c));

      const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
      modifyInteraction.dispatchEvent('modifystart');

      const source = Reflect.get(component, 'vectorSource');
      const feature = source.getFeatures()[0];
      const geom = feature.getGeometry();
      const preEditCoords: number[][][] = geom.getCoordinates();

      // Make vertex 1 coincident with vertex 0, leaving only 2 distinct vertices [p0, p2]
      const modCoords: number[][][] = preEditCoords.map((ring) => ring.map((pt) => [pt[0], pt[1]]));
      modCoords[0][1] = [modCoords[0][0][0], modCoords[0][0][1]];
      geom.setCoordinates(modCoords);

      modifyInteraction.dispatchEvent('modifyend');

      // Model must not emit invalid coords and remains original triangle
      if (emittedCoordsList.length > 0) {
        expect(emittedCoordsList[emittedCoordsList.length - 1]).toEqual(triangleCoords);
      } else {
        expect(component.coordinates()).toEqual(triangleCoords);
      }
      // Canvas feature geometry must be rolled back to preEditProjected
      expect(geom.getCoordinates()).toEqual(preEditCoords);
    });

    it('R41/R42: should omit closing duplicate in displayRingVertices for closed polygon rings while preserving full closure in model, disabling vertex removal at minimum 3, and preserving interior duplicates and row LineStrings', () => {
      // 1. Closed exterior triangle with 4 positions [p0, p1, p2, p0]
      const closedTriangle: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.78],
          [106.68, 10.77],
        ],
      ];
      componentRef.setInput('coordinates', closedTriangle);
      componentRef.setInput('readOnly', false);
      component.openPanel();
      fixture.detectChanges();

      // Display array omits duplicate closing point -> exactly 3 distinct rows
      expect(component.displayRingVertices().length).toBe(3);
      const rows = fixture.nativeElement.querySelectorAll('[data-testid="ring-vertex-list"] li');
      expect(rows.length).toBe(3);

      // Underlying coordinates remain closed with 4 positions
      expect(component.coordinates()[0].length).toBe(4);

      // Vertex removal buttons are disabled at minimum display 3 vertices
      const removalButtons = fixture.nativeElement.querySelectorAll(
        '[data-testid="ring-vertex-list"] li button[severity="danger"]',
      );
      expect(removalButtons.length).toBe(3);
      removalButtons.forEach((btn: HTMLButtonElement) => {
        expect(btn.disabled || btn.hasAttribute('disabled')).toBe(true);
      });

      // 3. Interior hole selected triangle: 4 model positions -> exactly 3 display rows
      const polyWithHole: PolygonCoordinates = [
        [
          [106.6, 10.7],
          [106.7, 10.7],
          [106.7, 10.8],
          [106.6, 10.8],
          [106.6, 10.7],
        ],
        [
          [106.62, 10.72],
          [106.65, 10.72],
          [106.65, 10.75],
          [106.62, 10.72],
        ],
      ];
      componentRef.setInput('coordinates', polyWithHole);
      component.selectedRingIndex.set(1);
      fixture.detectChanges();

      expect(component.currentRingVertices().length).toBe(4);
      expect(component.displayRingVertices().length).toBe(3);
      const holeRows = fixture.nativeElement.querySelectorAll(
        '[data-testid="ring-vertex-list"] li',
      );
      expect(holeRows.length).toBe(3);

      const holeRemovalButtons = fixture.nativeElement.querySelectorAll(
        '[data-testid="ring-vertex-list"] li button[severity="danger"]',
      );
      expect(holeRemovalButtons.length).toBe(3);
      holeRemovalButtons.forEach((btn: HTMLButtonElement) => {
        expect(btn.disabled || btn.hasAttribute('disabled')).toBe(true);
      });

      // 4. Interior duplicate position is not blanket deduped (only closing position omitted)
      const ringWithInteriorDuplicate: PolygonCoordinates = [
        [
          [106.6, 10.7],
          [106.65, 10.75],
          [106.65, 10.75],
          [106.7, 10.7],
          [106.6, 10.7],
        ],
      ];
      component.selectedRingIndex.set(0);
      componentRef.setInput('coordinates', ringWithInteriorDuplicate);
      fixture.detectChanges();

      expect(component.coordinates()[0].length).toBe(5);
      expect(component.displayRingVertices().length).toBe(4);
      expect(component.displayRingVertices()[1]).toEqual([106.65, 10.75]);
      expect(component.displayRingVertices()[2]).toEqual([106.65, 10.75]);

      // 5. Open (unclosed) ring retains all positions in display without hiding last vertex
      const unclosedRing: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.78],
        ],
      ];
      componentRef.setInput('coordinates', unclosedRing);
      fixture.detectChanges();

      expect(component.displayRingVertices().length).toBe(3);
      expect(component.displayRingVertices()[2]).toEqual([106.69, 10.78]);

      // 6. LineString row coordinates path is unaffected
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowLineCoordinates', [
        [106.68, 10.77],
        [106.69, 10.78],
      ]);
      fixture.detectChanges();
      expect(component.rowLineCoordinates()?.length).toBe(2);
    });

    it('R42: should auto-collapse legend when opening side panel', () => {
      component.isLegendOpen.set(true);
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(true);

      // Opening panel closes legend
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(component.isLegendOpen()).toBe(false);
    });

    it('R56: should contain legend rail and controls within map bounds across breakpoints', async () => {
      const hostEl = fixture.nativeElement;
      expect(hostEl instanceof HTMLElement).toBe(true);
      if (!(hostEl instanceof HTMLElement)) {
        throw new Error('Expected hostEl to be HTMLElement');
      }

      const originalViewportWidth = window.innerWidth;
      const originalViewportHeight = window.innerHeight;
      const originalHostStyle = hostEl.style.cssText;
      const originalScrollX = window.scrollX;
      const originalScrollY = window.scrollY;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const wrapper = document.createElement('div');
      wrapper.style.display = 'flex';
      wrapper.style.flexDirection = 'column';
      document.body.appendChild(wrapper);
      wrapper.appendChild(hostEl);

      /**
       * Waits for Angular change detection, active CSS transitions on the panel column,
       * and the subsequent animation frame so transitionend handlers settle layout.
       *
       * @returns {Promise<void>} Resolves once layout and transitions have settled.
       */
      const settlePanelLayout = async (): Promise<void> => {
        fixture.detectChanges();
        await fixture.whenStable();
        const panelEl = hostEl.querySelector('.panel-column');
        if (panelEl instanceof HTMLElement) {
          void panelEl.offsetWidth;
          const animations = panelEl.getAnimations({ subtree: true });
          if (animations.length > 0) {
            await Promise.allSettled(animations.map((anim) => anim.finished));
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            fixture.detectChanges();
            await fixture.whenStable();
            const chained = panelEl.getAnimations({ subtree: true });
            if (chained.length > 0) {
              await Promise.allSettled(chained.map((anim) => anim.finished));
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
              fixture.detectChanges();
              await fixture.whenStable();
            }
          }
        }
      };

      /**
       * Asserts that two DOMRects do not overlap beyond a 0.5px subpixel tolerance.
       *
       * @param {DOMRect} a - First bounding rectangle.
       * @param {DOMRect} b - Second bounding rectangle.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertRectsDisjoint = (a: DOMRect, b: DOMRect, label: string): void => {
        const intersects =
          a.left < b.right - 0.5 &&
          a.right > b.left + 0.5 &&
          a.top < b.bottom - 0.5 &&
          a.bottom > b.top + 0.5;
        expect(intersects, `${label} should not intersect`).toBe(false);
      };

      /**
       * Asserts that an inner DOMRect has positive dimensions and lies within an outer DOMRect.
       *
       * @param {DOMRect} inner - Inner element bounding rectangle.
       * @param {DOMRect} outer - Outer container bounding rectangle.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertContainedIn = (inner: DOMRect, outer: DOMRect, label: string): void => {
        expect(inner.width, `${label} width`).toBeGreaterThan(0);
        expect(inner.height, `${label} height`).toBeGreaterThan(0);
        expect(inner.left, `${label} left`).toBeGreaterThanOrEqual(outer.left - 0.5);
        expect(inner.right, `${label} right`).toBeLessThanOrEqual(outer.right + 0.5);
        expect(inner.top, `${label} top`).toBeGreaterThanOrEqual(outer.top - 0.5);
        expect(inner.bottom, `${label} bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
      };

      /**
       * Verifies that a button center is within the browser viewport and receives pointer hits via elementFromPoint.
       *
       * @param {HTMLButtonElement} btn - Target button element.
       * @param {boolean} allowScroll - Whether short-viewport scrolling is permitted before hit testing.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertPointerHit = (
        btn: HTMLButtonElement,
        allowScroll: boolean,
        label: string,
      ): void => {
        if (allowScroll) {
          btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          fixture.detectChanges();
        }
        const rect = btn.getBoundingClientRect();
        const cx = Math.floor(rect.left + rect.width / 2);
        const cy = Math.floor(rect.top + rect.height / 2);
        expect(cx, `${label} cx`).toBeGreaterThanOrEqual(0);
        expect(cx, `${label} cx < innerWidth`).toBeLessThan(window.innerWidth);
        expect(cy, `${label} cy`).toBeGreaterThanOrEqual(0);
        expect(cy, `${label} cy < innerHeight`).toBeLessThan(window.innerHeight);
        const hit = document.elementFromPoint(cx, cy);
        expect(hit, `${label} elementFromPoint`).toBeTruthy();
        if (hit) {
          expect(btn.contains(hit), `${label} contains hit`).toBe(true);
        }
      };

      const emptyCoords: PolygonCoordinates = [];
      const consumerConfigs: readonly {
        readonly isConfigured: boolean;
        readonly readOnly: boolean;
        readonly coords: PolygonCoordinates;
        readonly label: string;
      }[] = [
        {
          isConfigured: true,
          readOnly: true,
          coords: validPolygonCoords,
          label: 'configured-view',
        },
        {
          isConfigured: false,
          readOnly: false,
          coords: emptyCoords,
          label: 'no-geometry-toolbar',
        },
      ];

      /**
       * Verifies settled layout containment, non-intersection, readable legend body,
       * fixed header on scroll, and pointer hit targets for the active viewport and panel state.
       *
       * @param {object} step - Viewport and panel configuration under test.
       * @param {number} step.viewportWidth - Browser viewport width in CSS px.
       * @param {number} step.viewportHeight - Browser viewport height in CSS px.
       * @param {number} step.hostWidth - Host container width in CSS px.
       * @param {number} step.parentMinHeight - Parent wrapper min-height in CSS px.
       * @param {boolean} step.shortWindow - Whether window height is shorter than map height.
       * @param {boolean} step.panelOpen - Expected side panel open state.
       * @returns {Promise<void>} Resolves after all assertions complete.
       */
      const verifyStep = async (step: {
        readonly viewportWidth: number;
        readonly viewportHeight: number;
        readonly hostWidth: number;
        readonly parentMinHeight: number;
        readonly shortWindow: boolean;
        readonly panelOpen: boolean;
      }): Promise<void> => {
        await page.viewport(step.viewportWidth, step.viewportHeight);
        wrapper.style.width = `${step.hostWidth}px`;
        wrapper.style.minHeight = `${step.parentMinHeight}px`;
        hostEl.style.width = '100%';

        if (step.panelOpen) {
          component.openPanel();
        } else {
          component.closePanel();
        }
        await settlePanelLayout();

        for (const cfg of consumerConfigs) {
          componentRef.setInput('isConfigured', cfg.isConfigured);
          componentRef.setInput('readOnly', cfg.readOnly);
          componentRef.setInput('coordinates', cfg.coords);
          fixture.detectChanges();
          await fixture.whenStable();

          if (!component.isLegendOpen()) {
            component.onLegendToggleClick();
            fixture.detectChanges();
            await fixture.whenStable();
          }
          wrapper.scrollIntoView({ block: 'start', inline: 'nearest' });
          fixture.detectChanges();

          const mapCol = hostEl.querySelector('.map-column');
          const panelCol = hostEl.querySelector('.panel-column');
          const canvasContainer = hostEl.querySelector('.map-canvas-container');
          const rightRail = hostEl.querySelector('.map-right-controls-rail');
          const legendPanel = hostEl.querySelector('.map-legend-panel');
          const viewportControls = hostEl.querySelector('.map-viewport-controls');
          const layerControls = hostEl.querySelector('.map-layer-controls-dock');
          const legendToggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');

          expect(mapCol instanceof HTMLElement).toBe(true);
          expect(panelCol instanceof HTMLElement).toBe(true);
          expect(canvasContainer instanceof HTMLElement).toBe(true);
          expect(rightRail instanceof HTMLElement).toBe(true);
          expect(legendPanel instanceof HTMLElement).toBe(true);
          expect(viewportControls instanceof HTMLElement).toBe(true);
          expect(layerControls instanceof HTMLElement).toBe(true);
          expect(legendToggleBtn instanceof HTMLButtonElement).toBe(true);

          if (
            !(mapCol instanceof HTMLElement) ||
            !(panelCol instanceof HTMLElement) ||
            !(canvasContainer instanceof HTMLElement) ||
            !(rightRail instanceof HTMLElement) ||
            !(legendPanel instanceof HTMLElement) ||
            !(viewportControls instanceof HTMLElement) ||
            !(layerControls instanceof HTMLElement) ||
            !(legendToggleBtn instanceof HTMLButtonElement)
          ) {
            throw new Error('Expected map editor layout elements');
          }

          const closeBtn = legendPanel.querySelector('[data-testid="map-legend-close-btn"]');
          const itemsList = legendPanel.querySelector('.map-legend-items-list');
          expect(closeBtn instanceof HTMLButtonElement).toBe(true);
          expect(itemsList instanceof HTMLElement).toBe(true);
          if (!(closeBtn instanceof HTMLButtonElement) || !(itemsList instanceof HTMLElement)) {
            throw new Error('Expected legend close button and items list');
          }

          const mapColRect = mapCol.getBoundingClientRect();
          const panelRect = panelCol.getBoundingClientRect();
          const canvasRect = canvasContainer.getBoundingClientRect();
          const railRect = rightRail.getBoundingClientRect();
          const legendRect = legendPanel.getBoundingClientRect();
          const viewportRect = viewportControls.getBoundingClientRect();
          const layerRect = layerControls.getBoundingClientRect();
          const openerRect = legendToggleBtn.getBoundingClientRect();

          // Settled panel width and usable map width assertions
          if (!step.panelOpen) {
            expect(panelRect.width, `${step.viewportWidth}-${cfg.label}-closed-panel-width`).toBe(
              0,
            );
            expect(getComputedStyle(panelCol).display).toBe('none');
            expect(
              mapColRect.width,
              `${step.viewportWidth}-${cfg.label}-map-width-closed`,
            ).toBeGreaterThanOrEqual(step.hostWidth - 2);
          } else if (step.viewportWidth >= 1024) {
            expect(
              panelRect.width,
              `${step.viewportWidth}-${cfg.label}-open-panel-width`,
            ).toBeGreaterThanOrEqual(400);
            expect(
              mapColRect.width,
              `${step.viewportWidth}-${cfg.label}-map-width-open`,
            ).toBeGreaterThanOrEqual(step.hostWidth - 480 - 20);
          } else {
            expect(
              mapColRect.width,
              `${step.viewportWidth}-${cfg.label}-map-width-stacked`,
            ).toBeGreaterThanOrEqual(step.hostWidth - 2);
          }

          // Computed min-height must honor static non-inflated baseline minimums across all breakpoints
          const computedCanvasMinH = parseFloat(getComputedStyle(canvasContainer).minHeight);
          const computedColMinH = parseFloat(getComputedStyle(mapCol).minHeight);
          expect(computedCanvasMinH).toBeGreaterThanOrEqual(step.viewportWidth >= 640 ? 380 : 320);
          expect(computedColMinH).toBeGreaterThanOrEqual(
            step.viewportWidth >= 1024 ? 650 : step.viewportWidth >= 640 ? 420 : 350,
          );

          // Opener touch target >= 49px
          expect(legendToggleBtn.offsetWidth).toBeGreaterThanOrEqual(49);
          expect(legendToggleBtn.offsetHeight).toBeGreaterThanOrEqual(49);

          // Useful readable list body
          const listRect = itemsList.getBoundingClientRect();
          expect(listRect.height).toBeGreaterThan(0);
          expect(itemsList.clientHeight).toBeGreaterThan(0);

          // Actual map-bound containment BEFORE any scrollIntoView
          expect(canvasRect.height).toBeGreaterThanOrEqual(step.viewportWidth >= 640 ? 380 : 320);
          expect(rightRail.scrollHeight).toBeLessThanOrEqual(rightRail.clientHeight + 1);
          expect(canvasContainer.scrollHeight).toBeLessThanOrEqual(
            canvasContainer.clientHeight + 1,
          );
          expect(mapCol.scrollHeight).toBeLessThanOrEqual(mapCol.clientHeight + 1);

          assertContainedIn(railRect, canvasRect, `${step.viewportWidth}-${cfg.label}-rail`);
          assertContainedIn(
            viewportRect,
            canvasRect,
            `${step.viewportWidth}-${cfg.label}-controls`,
          );
          assertContainedIn(legendRect, canvasRect, `${step.viewportWidth}-${cfg.label}-legend`);
          assertContainedIn(openerRect, canvasRect, `${step.viewportWidth}-${cfg.label}-opener`);

          // Non-intersection invariants
          assertRectsDisjoint(
            legendRect,
            viewportRect,
            `${step.viewportWidth}-${cfg.label}-legend-vs-controls`,
          );
          assertRectsDisjoint(
            legendRect,
            openerRect,
            `${step.viewportWidth}-${cfg.label}-legend-vs-opener`,
          );
          assertRectsDisjoint(
            legendRect,
            layerRect,
            `${step.viewportWidth}-${cfg.label}-legend-vs-layer`,
          );

          if (!cfg.readOnly) {
            const toolbar = mapCol.querySelector('.map-action-toolbar');
            expect(toolbar instanceof HTMLElement).toBe(true);
            if (toolbar instanceof HTMLElement) {
              const toolbarRect = toolbar.getBoundingClientRect();
              assertContainedIn(
                toolbarRect,
                mapColRect,
                `${step.viewportWidth}-${cfg.label}-toolbar`,
              );
              assertRectsDisjoint(
                legendRect,
                toolbarRect,
                `${step.viewportWidth}-${cfg.label}-legend-vs-toolbar`,
              );
              assertRectsDisjoint(
                viewportRect,
                toolbarRect,
                `${step.viewportWidth}-${cfg.label}-controls-vs-toolbar`,
              );
            }
          }

          // Header stays fixed when list scrolls to end
          const closeRectBeforeScroll = closeBtn.getBoundingClientRect();
          itemsList.scrollTop = itemsList.scrollHeight;
          fixture.detectChanges();
          const closeRectAfterScroll = closeBtn.getBoundingClientRect();
          expect(
            Math.abs(closeRectAfterScroll.top - closeRectBeforeScroll.top),
          ).toBeLessThanOrEqual(1);

          // Pointer hit verification (without scrolling when map fits viewport)
          assertPointerHit(
            legendToggleBtn,
            step.shortWindow,
            `${step.viewportWidth}-${cfg.label}-opener`,
          );
          assertPointerHit(closeBtn, step.shortWindow, `${step.viewportWidth}-${cfg.label}-close`);
        }
      };

      try {
        componentRef.setInput('showLayerControlsDock', true);
        componentRef.setInput('title', 'Boundary Map Editor');

        // 1. sm/md 768x359 closed -> open
        await verifyStep({
          viewportWidth: 768,
          viewportHeight: 359,
          hostWidth: 429,
          parentMinHeight: 500,
          shortWindow: true,
          panelOpen: false,
        });
        await verifyStep({
          viewportWidth: 768,
          viewportHeight: 359,
          hostWidth: 429,
          parentMinHeight: 500,
          shortWindow: true,
          panelOpen: true,
        });

        // 2. narrow 500x700 with panel open
        await verifyStep({
          viewportWidth: 500,
          viewportHeight: 700,
          hostWidth: 448,
          parentMinHeight: 400,
          shortWindow: false,
          panelOpen: true,
        });

        // 3. Breakpoint transition from open panel at 500x700 to closed panel at desktop 1280x800
        await verifyStep({
          viewportWidth: 1280,
          viewportHeight: 800,
          hostWidth: 800,
          parentMinHeight: 650,
          shortWindow: false,
          panelOpen: false,
        });

        // 4. Native close and reopen verification at sm/short 768x359
        await page.viewport(768, 359);
        wrapper.style.width = '429px';
        wrapper.style.minHeight = '500px';
        componentRef.setInput('isConfigured', true);
        componentRef.setInput('readOnly', true);
        componentRef.setInput('coordinates', validPolygonCoords);
        component.closePanel();
        await settlePanelLayout();
        if (!component.isLegendOpen()) {
          component.onLegendToggleClick();
          fixture.detectChanges();
          await fixture.whenStable();
        }

        const closeBtn = hostEl.querySelector('[data-testid="map-legend-close-btn"]');
        const toggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        const canvasContainer = hostEl.querySelector('.map-canvas-container');
        expect(closeBtn instanceof HTMLButtonElement).toBe(true);
        expect(toggleBtn instanceof HTMLButtonElement).toBe(true);
        expect(canvasContainer instanceof HTMLElement).toBe(true);

        if (
          closeBtn instanceof HTMLButtonElement &&
          toggleBtn instanceof HTMLButtonElement &&
          canvasContainer instanceof HTMLElement
        ) {
          closeBtn.click();
          fixture.detectChanges();
          await fixture.whenStable();
          expect(component.isLegendOpen()).toBe(false);

          const closedCanvasRect = canvasContainer.getBoundingClientRect();
          const closedOpenerRect = toggleBtn.getBoundingClientRect();
          assertContainedIn(closedOpenerRect, closedCanvasRect, 'closed-opener-in-canvas');
          expect(toggleBtn.offsetWidth).toBeGreaterThanOrEqual(49);
          expect(toggleBtn.offsetHeight).toBeGreaterThanOrEqual(49);
          assertPointerHit(toggleBtn, true, 'closed-opener-hit');

          toggleBtn.click();
          fixture.detectChanges();
          await fixture.whenStable();
          expect(component.isLegendOpen()).toBe(true);
        }
      } finally {
        try {
          await page.viewport(originalViewportWidth, originalViewportHeight);
        } finally {
          window.scrollTo(originalScrollX, originalScrollY);
          if (originalParent) {
            if (originalNextSibling && originalNextSibling.parentElement === originalParent) {
              originalParent.insertBefore(hostEl, originalNextSibling);
            } else {
              originalParent.appendChild(hostEl);
            }
          } else if (document.body.contains(hostEl)) {
            document.body.removeChild(hostEl);
          }
          if (document.body.contains(wrapper)) {
            document.body.removeChild(wrapper);
          }
          hostEl.style.cssText = originalHostStyle;
          component.isLegendOpen.set(false);
          component.closePanel();
          fixture.detectChanges();
        }
      }
    });

    it('R57: should contain legend rail and controls within map bounds at desktop 1280 and 1920 with panel open and closed', async () => {
      const hostEl = fixture.nativeElement;
      expect(hostEl instanceof HTMLElement).toBe(true);
      if (!(hostEl instanceof HTMLElement)) {
        throw new Error('Expected hostEl to be HTMLElement');
      }

      const originalViewportWidth = window.innerWidth;
      const originalViewportHeight = window.innerHeight;
      const originalHostStyle = hostEl.style.cssText;
      const originalScrollX = window.scrollX;
      const originalScrollY = window.scrollY;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const wrapper = document.createElement('div');
      wrapper.style.display = 'flex';
      wrapper.style.flexDirection = 'column';
      document.body.appendChild(wrapper);
      wrapper.appendChild(hostEl);

      /**
       * Waits for Angular change detection, active CSS transitions on the panel column,
       * and the subsequent animation frame so transitionend handlers settle layout.
       *
       * @returns {Promise<void>} Resolves once layout and transitions have settled.
       */
      const settlePanelLayout = async (): Promise<void> => {
        fixture.detectChanges();
        await fixture.whenStable();
        const panelEl = hostEl.querySelector('.panel-column');
        if (panelEl instanceof HTMLElement) {
          void panelEl.offsetWidth;
          const animations = panelEl.getAnimations({ subtree: true });
          if (animations.length > 0) {
            await Promise.allSettled(animations.map((anim) => anim.finished));
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            fixture.detectChanges();
            await fixture.whenStable();
          }
        }
      };

      /**
       * Asserts that two DOMRects do not overlap beyond a 0.5px subpixel tolerance.
       *
       * @param {DOMRect} a - First bounding rectangle.
       * @param {DOMRect} b - Second bounding rectangle.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertRectsDisjoint = (a: DOMRect, b: DOMRect, label: string): void => {
        const intersects =
          a.left < b.right - 0.5 &&
          a.right > b.left + 0.5 &&
          a.top < b.bottom - 0.5 &&
          a.bottom > b.top + 0.5;
        expect(intersects, `${label} should not intersect`).toBe(false);
      };

      /**
       * Asserts that an inner DOMRect has positive dimensions and lies within an outer DOMRect.
       *
       * @param {DOMRect} inner - Inner element bounding rectangle.
       * @param {DOMRect} outer - Outer container bounding rectangle.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertContainedIn = (inner: DOMRect, outer: DOMRect, label: string): void => {
        expect(inner.width, `${label} width`).toBeGreaterThan(0);
        expect(inner.height, `${label} height`).toBeGreaterThan(0);
        expect(inner.left, `${label} left`).toBeGreaterThanOrEqual(outer.left - 0.5);
        expect(inner.right, `${label} right`).toBeLessThanOrEqual(outer.right + 0.5);
        expect(inner.top, `${label} top`).toBeGreaterThanOrEqual(outer.top - 0.5);
        expect(inner.bottom, `${label} bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
      };

      /**
       * Verifies that a button center is within the browser viewport and receives pointer hits via elementFromPoint.
       *
       * @param {HTMLButtonElement} btn - Target button element.
       * @param {string} label - Diagnostic label for assertion failure output.
       */
      const assertPointerHit = (btn: HTMLButtonElement, label: string): void => {
        const rect = btn.getBoundingClientRect();
        const cx = Math.floor(rect.left + rect.width / 2);
        const cy = Math.floor(rect.top + rect.height / 2);
        expect(cx, `${label} cx`).toBeGreaterThanOrEqual(0);
        expect(cx, `${label} cx < innerWidth`).toBeLessThan(window.innerWidth);
        expect(cy, `${label} cy`).toBeGreaterThanOrEqual(0);
        expect(cy, `${label} cy < innerHeight`).toBeLessThan(window.innerHeight);
        const hit = document.elementFromPoint(cx, cy);
        expect(hit, `${label} elementFromPoint`).toBeTruthy();
        if (hit) {
          expect(btn.contains(hit), `${label} contains hit`).toBe(true);
        }
      };

      const emptyCoords: PolygonCoordinates = [];
      const consumerConfigs: readonly {
        readonly isConfigured: boolean;
        readonly readOnly: boolean;
        readonly coords: PolygonCoordinates;
        readonly label: string;
      }[] = [
        {
          isConfigured: true,
          readOnly: true,
          coords: validPolygonCoords,
          label: 'configured-view',
        },
        {
          isConfigured: false,
          readOnly: false,
          coords: emptyCoords,
          label: 'no-geometry-toolbar',
        },
      ];

      try {
        componentRef.setInput('showLayerControlsDock', true);
        componentRef.setInput('title', 'Boundary Map Editor');

        const desktopSteps = [
          { viewportWidth: 1280, viewportHeight: 800, hostWidth: 800, panelOpen: false },
          { viewportWidth: 1920, viewportHeight: 897, hostWidth: 1600, panelOpen: false },
          { viewportWidth: 1920, viewportHeight: 897, hostWidth: 1600, panelOpen: true },
          { viewportWidth: 1280, viewportHeight: 800, hostWidth: 800, panelOpen: true },
          { viewportWidth: 1280, viewportHeight: 800, hostWidth: 800, panelOpen: false },
        ];

        for (const step of desktopSteps) {
          await page.viewport(step.viewportWidth, step.viewportHeight);
          wrapper.style.width = `${step.hostWidth}px`;
          wrapper.style.minHeight = '650px';
          hostEl.style.width = '100%';

          if (step.panelOpen) {
            component.openPanel();
          } else {
            component.closePanel();
          }
          await settlePanelLayout();

          for (const cfg of consumerConfigs) {
            componentRef.setInput('isConfigured', cfg.isConfigured);
            componentRef.setInput('readOnly', cfg.readOnly);
            componentRef.setInput('coordinates', cfg.coords);
            fixture.detectChanges();
            await fixture.whenStable();

            if (!component.isLegendOpen()) {
              component.onLegendToggleClick();
              fixture.detectChanges();
              await fixture.whenStable();
            }
            wrapper.scrollIntoView({ block: 'start', inline: 'nearest' });
            fixture.detectChanges();

            const mapCol = hostEl.querySelector('.map-column');
            const panelCol = hostEl.querySelector('.panel-column');
            const canvasContainer = hostEl.querySelector('.map-canvas-container');
            const rightRail = hostEl.querySelector('.map-right-controls-rail');
            const legendPanel = hostEl.querySelector('.map-legend-panel');
            const viewportControls = hostEl.querySelector('.map-viewport-controls');
            const layerControls = hostEl.querySelector('.map-layer-controls-dock');
            const legendToggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');

            expect(mapCol instanceof HTMLElement).toBe(true);
            expect(panelCol instanceof HTMLElement).toBe(true);
            expect(canvasContainer instanceof HTMLElement).toBe(true);
            expect(rightRail instanceof HTMLElement).toBe(true);
            expect(legendPanel instanceof HTMLElement).toBe(true);
            expect(viewportControls instanceof HTMLElement).toBe(true);
            expect(layerControls instanceof HTMLElement).toBe(true);
            expect(legendToggleBtn instanceof HTMLButtonElement).toBe(true);

            if (
              !(mapCol instanceof HTMLElement) ||
              !(panelCol instanceof HTMLElement) ||
              !(canvasContainer instanceof HTMLElement) ||
              !(rightRail instanceof HTMLElement) ||
              !(legendPanel instanceof HTMLElement) ||
              !(viewportControls instanceof HTMLElement) ||
              !(layerControls instanceof HTMLElement) ||
              !(legendToggleBtn instanceof HTMLButtonElement)
            ) {
              throw new Error('Expected desktop map editor layout elements');
            }

            const closeBtn = legendPanel.querySelector('[data-testid="map-legend-close-btn"]');
            const itemsList = legendPanel.querySelector('.map-legend-items-list');
            expect(closeBtn instanceof HTMLButtonElement).toBe(true);
            expect(itemsList instanceof HTMLElement).toBe(true);
            if (!(closeBtn instanceof HTMLButtonElement) || !(itemsList instanceof HTMLElement)) {
              throw new Error('Expected desktop legend close button and items list');
            }

            const mapColRect = mapCol.getBoundingClientRect();
            const panelRect = panelCol.getBoundingClientRect();
            const canvasRect = canvasContainer.getBoundingClientRect();
            const railRect = rightRail.getBoundingClientRect();
            const legendRect = legendPanel.getBoundingClientRect();
            const viewportRect = viewportControls.getBoundingClientRect();
            const layerRect = layerControls.getBoundingClientRect();
            const openerRect = legendToggleBtn.getBoundingClientRect();

            if (!step.panelOpen) {
              expect(panelRect.width).toBe(0);
              expect(getComputedStyle(panelCol).display).toBe('none');
              expect(mapColRect.width).toBeGreaterThanOrEqual(step.hostWidth - 2);
            } else {
              expect(panelRect.width).toBeGreaterThanOrEqual(400);
              expect(mapColRect.width).toBeGreaterThanOrEqual(step.hostWidth - 480 - 20);
            }

            expect(parseFloat(getComputedStyle(mapCol).minHeight)).toBeGreaterThanOrEqual(650);
            expect(canvasRect.height).toBeGreaterThanOrEqual(490);
            expect(itemsList.clientHeight).toBeGreaterThanOrEqual(120);
            expect(rightRail.scrollHeight).toBeLessThanOrEqual(rightRail.clientHeight + 1);

            assertContainedIn(railRect, canvasRect, `${step.viewportWidth}-${cfg.label}-rail`);
            assertContainedIn(
              viewportRect,
              canvasRect,
              `${step.viewportWidth}-${cfg.label}-controls`,
            );
            assertContainedIn(legendRect, canvasRect, `${step.viewportWidth}-${cfg.label}-legend`);
            assertContainedIn(openerRect, canvasRect, `${step.viewportWidth}-${cfg.label}-opener`);

            assertRectsDisjoint(
              legendRect,
              viewportRect,
              `${step.viewportWidth}-${cfg.label}-legend-vs-controls`,
            );
            assertRectsDisjoint(
              legendRect,
              openerRect,
              `${step.viewportWidth}-${cfg.label}-legend-vs-opener`,
            );
            assertRectsDisjoint(
              legendRect,
              layerRect,
              `${step.viewportWidth}-${cfg.label}-legend-vs-layer`,
            );

            if (!cfg.readOnly) {
              const toolbar = mapCol.querySelector('.map-action-toolbar');
              expect(toolbar instanceof HTMLElement).toBe(true);
              if (toolbar instanceof HTMLElement) {
                const toolbarRect = toolbar.getBoundingClientRect();
                assertContainedIn(
                  toolbarRect,
                  mapColRect,
                  `${step.viewportWidth}-${cfg.label}-toolbar`,
                );
                assertRectsDisjoint(
                  legendRect,
                  toolbarRect,
                  `${step.viewportWidth}-${cfg.label}-legend-vs-toolbar`,
                );
                assertRectsDisjoint(
                  viewportRect,
                  toolbarRect,
                  `${step.viewportWidth}-${cfg.label}-controls-vs-toolbar`,
                );
              }
            }

            const closeRectBeforeScroll = closeBtn.getBoundingClientRect();
            itemsList.scrollTop = itemsList.scrollHeight;
            fixture.detectChanges();
            const closeRectAfterScroll = closeBtn.getBoundingClientRect();
            expect(
              Math.abs(closeRectAfterScroll.top - closeRectBeforeScroll.top),
            ).toBeLessThanOrEqual(1);

            assertPointerHit(legendToggleBtn, `${step.viewportWidth}-${cfg.label}-opener`);
            assertPointerHit(closeBtn, `${step.viewportWidth}-${cfg.label}-close`);
          }
        }
      } finally {
        try {
          await page.viewport(originalViewportWidth, originalViewportHeight);
        } finally {
          window.scrollTo(originalScrollX, originalScrollY);
          if (originalParent) {
            if (originalNextSibling && originalNextSibling.parentElement === originalParent) {
              originalParent.insertBefore(hostEl, originalNextSibling);
            } else {
              originalParent.appendChild(hostEl);
            }
          } else if (document.body.contains(hostEl)) {
            document.body.removeChild(hostEl);
          }
          if (document.body.contains(wrapper)) {
            document.body.removeChild(wrapper);
          }
          hostEl.style.cssText = originalHostStyle;
          component.isLegendOpen.set(false);
          component.closePanel();
          fixture.detectChanges();
        }
      }
    });

    it('should toggle side panel state and transition classes on button click', () => {
      expect(component.isPanelOpen()).toBe(false);

      const panel = fixture.nativeElement.querySelector('.panel-column');
      expect(panel.classList.contains('panel-closed')).toBe(true);
      expect(panel.getAttribute('inert')).not.toBeNull();

      // Toggle panel open
      component.togglePanel();
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(panel.classList.contains('panel-open')).toBe(true);
      expect(panel.getAttribute('inert')).toBeNull();

      // Close panel
      component.closePanel();
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);
      expect(panel.classList.contains('panel-closed')).toBe(true);
      expect(panel.getAttribute('inert')).not.toBeNull();
    });

    it('R3-B: should filter out child bubbling transitionend events and only collapse panel when panel element itself finishes leave transition', () => {
      const panel = fixture.nativeElement.querySelector('.panel-column');
      const childEl = document.createElement('div');
      panel.appendChild(childEl);

      // Open panel
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(component.isPanelCollapsed()).toBe(false);

      // Initiate close
      component.closePanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);
      // isPanelCollapsed should NOT be true yet until transitionend on panel itself
      expect(component.isPanelCollapsed()).toBe(false);

      // 1. Simulating bubbling transitionend event from child element
      const bubblingEvent = new Event('transitionend', { bubbles: true });
      Object.defineProperty(bubblingEvent, 'propertyName', { value: 'opacity' });
      childEl.dispatchEvent(bubblingEvent);
      expect(component.isPanelCollapsed()).toBe(false);

      // 2. Simulating irrelevant property on panel itself
      const irrelevantEvent = new Event('transitionend');
      Object.defineProperty(irrelevantEvent, 'propertyName', { value: 'color' });
      panel.dispatchEvent(irrelevantEvent);
      expect(component.isPanelCollapsed()).toBe(false);

      // 3. Simulating valid property (width/max-height/opacity) directly on panel element
      const validEvent = new Event('transitionend');
      Object.defineProperty(validEvent, 'propertyName', { value: 'width' });
      panel.dispatchEvent(validEvent);
      expect(component.isPanelCollapsed()).toBe(true);

      panel.removeChild(childEl);
    });

    it('R4-A: should collapse panel and apply panel-collapsed-hidden when mobile leave transition completes on opacity', () => {
      const panel = fixture.nativeElement.querySelector('.panel-column');
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(component.isPanelCollapsed()).toBe(false);

      // Initiate close (leave animation)
      component.closePanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);
      // During leave transition, isPanelCollapsed is false so content is preserved
      expect(component.isPanelCollapsed()).toBe(false);
      expect(panel.classList.contains('panel-closed')).toBe(true);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(false);

      // Transitionend on opacity completes mobile leave
      const opacityEvent = new Event('transitionend');
      Object.defineProperty(opacityEvent, 'propertyName', { value: 'opacity' });
      panel.dispatchEvent(opacityEvent);
      fixture.detectChanges();

      expect(component.isPanelCollapsed()).toBe(true);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(true);
    });

    it('should perform singleclick hit-test within 14px tolerance on editable polygon to select ring and open panel', () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      component.setMode('view');
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);

      const map = Reflect.get(component, 'mapInstance');
      const source = Reflect.get(component, 'vectorSource');
      const feature = source.getFeatures()[0];

      // Mock forEachFeatureAtPixel to return the feature
      vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation((pixel, callback) => {
        if (typeof callback === 'function') {
          return callback(feature, Reflect.get(component, 'vectorLayer'));
        }
        return undefined;
      });

      const geom = feature.getGeometry();
      const ringCoords = geom.getCoordinates()[0];
      // Pick a point exactly on the first edge
      const edgePoint = ringCoords[0];

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: edgePoint,
        pixel: [100, 100],
      });
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.selectedRingIndex()).toBe(0);
    });

    it('should preserve pre-existing adjacent coincident pairs when a new vertex is inserted before them', () => {
      // Baseline polygon with a pre-existing duplicate pair [p1, p1]:
      // [p0, p1, p1, p2, p3, p0] -> 6 points
      const coordsWithDuplicate: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.77], // Pre-existing duplicate
          [106.69, 10.78],
          [106.68, 10.78],
          [106.68, 10.77],
        ],
      ];
      componentRef.setInput('coordinates', coordsWithDuplicate);
      component.setMode('modify');
      fixture.detectChanges();

      const emittedCoordsList: PolygonCoordinates[] = [];
      component.coordinatesChange.subscribe((c) => emittedCoordsList.push(c));

      const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
      modifyInteraction.dispatchEvent('modifystart');

      const source = Reflect.get(component, 'vectorSource');
      const feature = source.getFeatures()[0];
      const geom = feature.getGeometry();
      const coords = geom.getCoordinates();

      // Insert new vertex between p0 and p1: [p0, newPt, p1, p1, p2, p3, p0] -> 7 points
      const p0 = coords[0][0];
      const p1 = coords[0][1];
      const insertedPt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      coords[0].splice(1, 0, insertedPt);
      geom.setCoordinates(coords);

      modifyInteraction.dispatchEvent('modifyend');

      expect(emittedCoordsList.length).toBeGreaterThan(0);
      const latest = emittedCoordsList[emittedCoordsList.length - 1];
      const ring = latest[0];
      // Expected 7 positions because pre-existing duplicate pair was not erroneously collapsed!
      expect(ring.length).toBe(7);
    });

    it('R2-C: should preserve pre-existing coincident vertex pair when both vertices are moved together to a new position', () => {
      // Baseline polygon with a pre-existing duplicate pair [p1, p1]:
      // [p0, p1, p1, p2, p3, p0] -> 6 positions
      const coordsWithDuplicate: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.69, 10.77],
          [106.69, 10.77], // Pre-existing duplicate pair at index 1 and 2
          [106.69, 10.78],
          [106.68, 10.78],
          [106.68, 10.77],
        ],
      ];
      componentRef.setInput('coordinates', coordsWithDuplicate);
      component.setMode('modify');
      fixture.detectChanges();

      const emittedCoordsList: PolygonCoordinates[] = [];
      component.coordinatesChange.subscribe((c) => emittedCoordsList.push(c));

      const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
      modifyInteraction.dispatchEvent('modifystart');

      const source = Reflect.get(component, 'vectorSource');
      const feature = source.getFeatures()[0];
      const geom = feature.getGeometry();
      const coords = geom.getCoordinates();

      // Move both vertices of the duplicate pair (index 1 and 2) together by a delta
      const deltaX = 100;
      const deltaY = 100;
      coords[0][1] = [coords[0][1][0] + deltaX, coords[0][1][1] + deltaY];
      coords[0][2] = [coords[0][2][0] + deltaX, coords[0][2][1] + deltaY];
      geom.setCoordinates(coords);

      modifyInteraction.dispatchEvent('modifyend');

      expect(emittedCoordsList.length).toBeGreaterThan(0);
      const latest = emittedCoordsList[emittedCoordsList.length - 1];
      const ring = latest[0];
      // R2-C regression: Must remain 6 positions because pre-existing pair was moved together!
      expect(ring.length).toBe(6);
      expect(ring[1]).toEqual(ring[2]);
    });

    it('R2-D: should manage enter/leave lifecycle, collapsing height on transitionend and immediately on reduced motion', () => {
      expect(component.isPanelOpen()).toBe(false);
      expect(component.isPanelCollapsed()).toBe(true);

      const panel = fixture.nativeElement.querySelector('.panel-column');
      expect(panel.classList.contains('panel-closed')).toBe(true);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(true);

      // 1. Open panel
      component.openPanel();
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.isPanelCollapsed()).toBe(false);
      expect(panel.classList.contains('panel-open')).toBe(true);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(false);

      // 2. Close panel: starts leave transition (isPanelCollapsed remains false until transitionend)
      component.closePanel();
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);
      expect(panel.classList.contains('panel-closed')).toBe(true);
      // During leave transition, height is preserved so fade animation plays smoothly
      expect(component.isPanelCollapsed()).toBe(false);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(false);

      // 3. Trigger transitionend: completes leave lifecycle and collapses height
      component.onPanelTransitionEnd(
        new TransitionEvent('transitionend', { propertyName: 'width' }),
      );
      fixture.detectChanges();

      expect(component.isPanelCollapsed()).toBe(true);
      expect(panel.classList.contains('panel-collapsed-hidden')).toBe(true);
    });

    it('should update highlight layer on ring selection and clear highlight when contextEpoch resets', () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      component.setMode('view');
      fixture.detectChanges();

      const highlightSource = Reflect.get(component, 'highlightSource');
      expect(highlightSource.getFeatures().length).toBe(1); // Default ring 0 highlighted

      // Reset contextEpoch
      componentRef.setInput('contextEpoch', 99);
      fixture.detectChanges();

      // Highlight should be reset
      expect(component.selectedRingIndex()).toBe(0);
    });

    it('should handle Escape key to close panel and restore focus to zoom-in button', () => {
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      expect(fixture.nativeElement.querySelector('.map-panel-toggle')).toBeNull();
      expect(fixture.nativeElement.querySelector('.panel-top-bar button')).toBeNull();

      const zoomInBtn = component.zoomInBtn();
      expect(zoomInBtn).toBeDefined();
      if (!zoomInBtn) {
        throw new Error('Zoom-in button not found');
      }
      const focusSpy = vi.spyOn(zoomInBtn.nativeElement, 'focus');

      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      component.handleEscapeKey(escapeEvent);
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);
      expect(focusSpy).toHaveBeenCalled();
    });

    it('should not close side panel on Escape when a PrimeNG select/datepicker/multiselect overlay is open', () => {
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);

      const overlay = document.createElement('div');
      overlay.className = 'p-select-overlay';
      document.body.appendChild(overlay);
      try {
        const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
        component.handleEscapeKey(escapeEvent);
        fixture.detectChanges();
        expect(component.isPanelOpen()).toBe(true);
      } finally {
        overlay.remove();
      }
    });

    it('should update map size on panel transitionend', () => {
      const map = Reflect.get(component, 'mapInstance');
      const updateSizeSpy = vi.spyOn(map, 'updateSize');

      const transitionEvent = new TransitionEvent('transitionend', { propertyName: 'width' });
      component.onPanelTransitionEnd(transitionEvent);

      expect(updateSizeSpy).toHaveBeenCalled();
    });

    it('should not open panel on singleclick if hit test exceeds 14px or in non-view mode', () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      component.setMode('view');
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      // Miss click outside tolerance
      vi.spyOn(map, 'forEachFeatureAtPixel').mockReturnValue(undefined);

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [0, 0],
        pixel: [10, 10],
      });
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);

      // In modify mode, singleclick should not open panel
      component.setMode('modify');
      fixture.detectChanges();

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [100, 100],
        pixel: [100, 100],
      });
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);
    });
  });

  describe('Planting Row Mode Dispatch (entityType === "row")', () => {
    it('should attach rowLineController and delegate page rows when entityType is row', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('pageRows', [
        {
          id: 'test-row-1',
          zoneId: 'zone-1',
          rowName: 'Row One',
          coordinates: [
            [106.68, 10.77],
            [106.69, 10.78],
          ],
          rowVersion: 'v1',
        },
        {
          id: 'test-row-2',
          zoneId: 'zone-1',
          rowName: 'Row Two',
          coordinates: [
            [106.685, 10.775],
            [106.695, 10.785],
          ],
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      const pageSource = component.rowLineController.getPageRowsLayer().getSource();
      expect(pageSource?.getFeatures().length).toBe(2);
    });

    it('should delegate active draft updates and far positions to rowLineController', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowLineCoordinates', [
        [106.68, 10.77],
        [106.69, 10.78],
      ]);
      componentRef.setInput('canonicalVertices', [
        { id: 'v-0', lon: 106.68, lat: 10.77 },
        { id: 'v-1', lon: 106.69, lat: 10.78 },
      ]);
      componentRef.setInput('farPositions', [
        {
          positionId: 'pos-1',
          positionCode: 10,
          distanceMeters: 2.154,
          coordinates: [106.681, 10.771],
        },
      ]);
      fixture.detectChanges();

      const draftSource = component.rowLineController.getActiveDraftLayer().getSource();
      expect(draftSource?.getFeatures().length).toBe(1);

      const farSource = component.rowLineController.getFarPositionsOverlayLayer().getSource();
      expect(farSource?.getFeatures().length).toBe(1);
    });

    it('should emit rowSelect on singleclick via centralized top-hit selection', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('showRowsLayer', true);
      fixture.detectChanges();

      let selectedRowId: string | null = null;
      component.rowSelect.subscribe((id) => {
        selectedRowId = id;
      });

      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) {
        throw new Error('Expected mapInstance to be an instance of Map');
      }
      const map = mapCandidate;
      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const coordA = toLonLat([origin[0] + 90, origin[1] + 100]);
      const ptA: [number, number] = [coordA[0] ?? 0, coordA[1] ?? 0];
      const coordB = toLonLat([origin[0] + 110, origin[1] + 100]);
      const ptB: [number, number] = [coordB[0] ?? 0, coordB[1] ?? 0];

      component.rowLineController.updatePageRows(
        [
          {
            id: 'row-hit-123',
            zoneId: 'z1',
            rowName: 'Row 1',
            coordinates: [ptA, ptB],
            rowVersion: 'v1',
          },
        ],
        null,
      );

      const browserEvent = new PointerEvent('pointerdown');
      const clickEvent = new MapBrowserEvent('singleclick', map, browserEvent);
      clickEvent.coordinate = [origin[0] + 100, origin[1] + 100];
      clickEvent.pixel = [100, 100];
      map.dispatchEvent(clickEvent);

      expect(selectedRowId).toBe('row-hit-123');
    });

    it('should bypass polygon vectorLayer rendering when entityType is row', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const vectorSource = Reflect.get(component, 'vectorSource');
      // In row mode, polygon renderPolygonFeature is bypassed so vectorSource remains empty
      expect(vectorSource.getFeatures().length).toBe(0);
    });

    it('should call rowLineController.dispose when component is destroyed', () => {
      const disposeSpy = vi.spyOn(component.rowLineController, 'dispose');
      fixture.destroy();
      expect(disposeSpy).toHaveBeenCalled();
    });

    it('should refresh OpenLayers map size via refreshMapSize', () => {
      const map = Reflect.get(component, 'mapInstance');
      const updateSizeSpy = vi.spyOn(map, 'updateSize');
      component.refreshMapSize();
      expect(updateSizeSpy).toHaveBeenCalled();
    });
  });

  describe('Slice 2: MapEditor Seams, Dynamic Entity Transitions & Complete Zones', () => {
    const mockZones: ZoneDto[] = [
      {
        id: 'zone-alpha',
        orchardId: 'orchard-1',
        zoneName: 'Zone Alpha',
        zonePolygon: {
          type: 'Polygon',
          coordinates: [
            // Exterior ring
            [
              [106.68, 10.77],
              [106.7, 10.77],
              [106.7, 10.79],
              [106.68, 10.79],
              [106.68, 10.77],
            ],
            // Interior hole
            [
              [106.685, 10.775],
              [106.695, 10.775],
              [106.695, 10.785],
              [106.685, 10.785],
              [106.685, 10.775],
            ],
          ],
        },
        rowVersion: 'v1',
      },
      {
        id: 'zone-beta',
        orchardId: 'orchard-1',
        zoneName: 'Zone Beta',
        zonePolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [106.71, 10.77],
              [106.72, 10.77],
              [106.72, 10.78],
              [106.71, 10.78],
              [106.71, 10.77],
            ],
          ],
        },
        rowVersion: 'v1',
      },
    ];

    it('should maintain single Map and View identity across dynamic entity switches (boundary -> row -> zone -> row)', () => {
      const map = Reflect.get(component, 'mapInstance');
      const view = map.getView();
      const initialMap = map;
      const initialView = view;
      const initialCenter = view.getCenter();
      const initialZoom = view.getZoom();
      const initialRes = view.getResolution();
      const initialRot = view.getRotation();

      const fitSpy = vi.spyOn(view, 'fit');

      // Sequence: boundary -> row -> zone -> row -> boundary
      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();
      expect(Reflect.get(component, 'mapInstance')).toBe(initialMap);
      expect(map.getView()).toBe(initialView);
      expect(component.rowLineController.getActive()).toBe(false);

      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();
      expect(Reflect.get(component, 'mapInstance')).toBe(initialMap);
      expect(map.getView()).toBe(initialView);
      expect(component.rowLineController.getActive()).toBe(true);

      componentRef.setInput('entityType', 'zone');
      fixture.detectChanges();
      expect(Reflect.get(component, 'mapInstance')).toBe(initialMap);
      expect(map.getView()).toBe(initialView);
      expect(component.rowLineController.getActive()).toBe(false);

      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();
      expect(Reflect.get(component, 'mapInstance')).toBe(initialMap);
      expect(map.getView()).toBe(initialView);
      expect(component.rowLineController.getActive()).toBe(true);

      // Verify layer count did not leak
      expect(map.getLayers().getArray().length).toBe(13);

      // Verify View properties preserved
      expect(view.getCenter()).toEqual(initialCenter);
      expect(view.getZoom()).toBe(initialZoom);
      expect(view.getResolution()).toBe(initialRes);
      expect(view.getRotation()).toBe(initialRot);

      // Mode and entity transitions must not trigger view.fit
      expect(fitSpy).not.toHaveBeenCalled();
    });

    it('should force row controller interaction mode to view when readOnly is true and suppress draw/modify interactions', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('readOnly', true);
      componentRef.setInput('rowMode', 'modify');
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      const interactions = map.getInteractions().getArray();

      // In readOnly mode, no Draw or Modify interaction should exist on the map
      const hasDrawOrModify = interactions.some(
        (i: { constructor: { name: string } }) =>
          i.constructor.name === 'Draw' || i.constructor.name === 'Modify',
      );
      expect(hasDrawOrModify).toBe(false);

      // But row line controller is active in 'view' mode, allowing click row selection
      expect(component.rowLineController.getActive()).toBe(true);

      let selectedId: string | null = null;
      component.rowSelect.subscribe((id) => {
        selectedId = id;
      });

      const handleMapClickSpy = vi
        .spyOn(component.rowLineController, 'handleMapClick')
        .mockImplementation(() => {
          component.rowSelect.emit('row-readonly-1');
          return true;
        });

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.68, 10.77],
        pixel: [100, 100],
      });

      expect(handleMapClickSpy).toHaveBeenCalled();
      expect(selectedId).toBe('row-readonly-1');
    });

    it('should render completeZones with multiple rings/holes and update styles on selectedZoneId', () => {
      const source = component.getCompleteZonesSource();
      expect(source).toBeTruthy();
      expect(source?.getFeatures().length).toBe(0);

      // Legacy null check
      componentRef.setInput('completeZones', null);
      fixture.detectChanges();
      expect(source?.getFeatures().length).toBe(0);

      // Populate with 2 zones, one having a hole
      componentRef.setInput('completeZones', mockZones);
      fixture.detectChanges();

      const features = source?.getFeatures() ?? [];
      expect(features.length).toBe(2);

      const zoneAlpha = source?.getFeatureById('zone-alpha');
      expect(zoneAlpha).toBeTruthy();
      const geomAlpha = zoneAlpha?.getGeometry();
      expect(geomAlpha).toBeInstanceOf(Polygon);
      if (geomAlpha instanceof Polygon) {
        // Exterior + 1 interior hole = 2 linear rings
        expect(geomAlpha.getLinearRings().length).toBe(2);
      }

      const zoneBeta = source?.getFeatureById('zone-beta');
      expect(zoneBeta).toBeTruthy();

      // Check selection highlight trigger
      const layer = component.getCompleteZonesLayer();
      expect(layer).toBeDefined();
      if (!layer) {
        throw new Error('Expected completeZonesLayer');
      }
      const layerChangedSpy = vi.spyOn(layer, 'changed');
      componentRef.setInput('selectedZoneId', 'zone-alpha');
      fixture.detectChanges();

      expect(layerChangedSpy).toHaveBeenCalled();

      // Empty collection clears source
      componentRef.setInput('completeZones', []);
      fixture.detectChanges();
      expect(source?.getFeatures().length).toBe(0);
    });

    it('should prioritize active draft ring selection over complete zones via actual canvas renderer hit-test', () => {
      componentRef.setInput('entityType', 'zone');
      component.setMode('view');
      componentRef.setInput('completeZones', mockZones);
      fixture.detectChanges();

      let emittedZoneId: string | null = null;
      component.zoneSelect.subscribe((id) => {
        emittedZoneId = id;
      });

      const map = Reflect.get(component, 'mapInstance');
      const completeLayer = component.getCompleteZonesLayer();
      expect(completeLayer).toBeDefined();
      if (!completeLayer) {
        throw new Error('Expected completeZonesLayer');
      }

      // 1. Singleclick hitting a complete zone feature emits zoneSelect via centralized top-hit
      map.setSize([800, 600]);
      const initialZoneFeat = completeLayer.getSource()?.getFeatures()[0];
      expect(initialZoneFeat).toBeDefined();
      const initialZoneGeom = initialZoneFeat?.getGeometry();
      expect(initialZoneGeom).toBeInstanceOf(Polygon);
      if (!(initialZoneGeom instanceof Polygon)) {
        throw new Error('Expected Polygon geometry for complete zone');
      }
      map.getView().fit(initialZoneGeom.getExtent(), { size: [800, 600] });
      map.renderSync();

      const projectedTarget = initialZoneGeom.getCoordinates()[0][0];
      const targetPixel = map.getPixelFromCoordinate(projectedTarget);

      const clickEvent = new MapBrowserEvent('singleclick', map, new PointerEvent('pointerdown'));
      clickEvent.coordinate = projectedTarget;
      clickEvent.pixel = targetPixel;

      map.dispatchEvent(clickEvent);
      fixture.detectChanges();

      expect(emittedZoneId).toBe('zone-alpha');

      // 2. In boundary mode with multi-ring active draft, ring selection takes priority over complete zones
      emittedZoneId = null;
      component.selectedRingIndex.set(0);
      component.isPanelOpen.set(false);
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('readOnly', false);
      const multiRingCoords = [
        // Exterior ring
        [
          [106.68, 10.77],
          [106.7, 10.77],
          [106.7, 10.79],
          [106.68, 10.79],
          [106.68, 10.77],
        ],
        // Interior hole ring
        [
          [106.685, 10.775],
          [106.695, 10.775],
          [106.695, 10.785],
          [106.685, 10.785],
          [106.685, 10.775],
        ],
      ];
      componentRef.setInput('coordinates', multiRingCoords);
      fixture.detectChanges();

      const draftFeature = Reflect.get(component, 'vectorSource').getFeatures()[0];
      expect(draftFeature).toBeDefined();
      const draftGeom = draftFeature.getGeometry();
      expect(draftGeom).toBeInstanceOf(Polygon);
      if (!(draftGeom instanceof Polygon)) {
        throw new Error('Expected Polygon geometry');
      }

      map.getView().fit(draftGeom.getExtent(), { size: [800, 600] });
      map.renderSync();

      const ringPoint = draftGeom.getCoordinates()[1][0];
      const ringPixel = map.getPixelFromCoordinate(ringPoint);

      const ringClickEvent = new MapBrowserEvent(
        'singleclick',
        map,
        new PointerEvent('pointerdown'),
      );
      ringClickEvent.coordinate = ringPoint;
      ringClickEvent.pixel = ringPixel;

      map.dispatchEvent(ringClickEvent);
      fixture.detectChanges();

      // Priority went to ring selection and panel open, not zoneSelect
      expect(emittedZoneId).toBeNull();
      expect(component.selectedRingIndex()).toBe(1);
      expect(component.isPanelOpen()).toBe(true);
    });

    it('should emit zoneSelect on reference-hit in row view mode and suppress selection during active draw-line edit', () => {
      componentRef.setInput('entityType', 'zone');
      component.setMode('view');
      componentRef.setInput('completeZones', mockZones);
      fixture.detectChanges();

      let emittedZoneId: string | null = null;
      component.zoneSelect.subscribe((id) => {
        emittedZoneId = id;
      });

      const map = Reflect.get(component, 'mapInstance');
      const completeLayer = component.getCompleteZonesLayer();
      expect(completeLayer).toBeDefined();
      if (!completeLayer) {
        throw new Error('Expected completeZonesLayer');
      }

      const initialZoneFeat = completeLayer.getSource()?.getFeatures()[0];
      expect(initialZoneFeat).toBeDefined();
      const initialZoneGeom = initialZoneFeat?.getGeometry();
      expect(initialZoneGeom).toBeInstanceOf(Polygon);
      if (!(initialZoneGeom instanceof Polygon)) {
        throw new Error('Expected Polygon geometry for complete zone');
      }

      const projectedTarget = initialZoneGeom.getCoordinates()[0][0];

      // In row mode (view), singleclick hitting a zone feature emits zoneSelect (reference-hit per Section 68)
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('mode', 'view');
      componentRef.setInput('readOnly', false);
      fixture.detectChanges();

      // Establish real map size, view extent and render frame AFTER inputs/effects have settled
      map.setSize([800, 600]);
      map.getView().fit(initialZoneGeom.getExtent(), { size: [800, 600] });
      map.renderSync();

      const currentTargetPixel = map.getPixelFromCoordinate(projectedTarget);
      expect(currentTargetPixel).not.toBeNull();
      expect(Number.isFinite(currentTargetPixel[0])).toBe(true);
      expect(Number.isFinite(currentTargetPixel[1])).toBe(true);

      const coordFromPixel = map.getCoordinateFromPixel(currentTargetPixel);
      expect(coordFromPixel).not.toBeNull();
      expect(Math.abs(coordFromPixel[0] - projectedTarget[0])).toBeLessThan(1e-5);
      expect(Math.abs(coordFromPixel[1] - projectedTarget[1])).toBeLessThan(1e-5);

      const rowViewClickEvent = new MapBrowserEvent(
        'singleclick',
        map,
        new PointerEvent('pointerdown'),
      );
      rowViewClickEvent.coordinate = projectedTarget;
      rowViewClickEvent.pixel = currentTargetPixel;

      map.dispatchEvent(rowViewClickEvent);
      fixture.detectChanges();

      expect(emittedZoneId).toBe('zone-alpha');

      // In row non-view mode (e.g. draw-line), zone selection is suppressed
      emittedZoneId = null;
      componentRef.setInput('rowMode', 'draw-line');
      fixture.detectChanges();
      map.renderSync();

      const drawModePixel = map.getPixelFromCoordinate(projectedTarget);
      expect(drawModePixel).not.toBeNull();
      expect(Number.isFinite(drawModePixel[0])).toBe(true);
      expect(Number.isFinite(drawModePixel[1])).toBe(true);

      const rowDrawClickEvent = new MapBrowserEvent(
        'singleclick',
        map,
        new PointerEvent('pointerdown'),
      );
      rowDrawClickEvent.coordinate = projectedTarget;
      rowDrawClickEvent.pixel = drawModePixel;

      map.dispatchEvent(rowDrawClickEvent);
      fixture.detectChanges();

      expect(emittedZoneId).toBeNull();
    });
  });

  describe('Slice 2 Entity Transitions, Context Reset, and Lifecycle Seams', () => {
    it('should clear polygon vectorSource on transition to row and rehydrate when returning to boundary without mutating owner coordinates', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const vectorSource = Reflect.get(component, 'vectorSource');
      if (!vectorSource) {
        throw new Error('Expected vectorSource');
      }
      expect(vectorSource.getFeatures()).toHaveLength(1);

      let coordsEmitted = false;
      component.coordinatesChange.subscribe(() => {
        coordsEmitted = true;
      });

      // Switch to row
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      expect(vectorSource.getFeatures()).toHaveLength(0);
      expect(coordsEmitted).toBe(false);
      expect(component.rowLineController.getActive()).toBe(true);

      // Switch back to boundary
      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();

      expect(vectorSource.getFeatures()).toHaveLength(1);
      expect(component.rowLineController.getActive()).toBe(false);
    });

    it('should clear row draft, far positions, and page rows on transition to zone without emitting changes and rehydrate on return', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowLineCoordinates', [
        [106.68, 10.77],
        [106.69, 10.78],
      ]);
      componentRef.setInput('farPositions', [
        {
          positionId: 'far-1',
          positionCode: 1,
          distanceMeters: 4.2,
          coordinates: [106.685, 10.775],
        },
      ]);
      componentRef.setInput('pageRows', [
        {
          id: 'row-test-1',
          zoneId: 'zone-1',
          rowName: 'Row 01',
          coordinates: [
            [106.68, 10.77],
            [106.69, 10.78],
          ],
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      const draftLayer = component.rowLineController.getActiveDraftLayer();
      const farLayer = component.rowLineController.getFarPositionsOverlayLayer();
      const rowsLayer = component.rowLineController.getPageRowsLayer();

      expect(draftLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(farLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(1);

      let draftEmitted = false;
      component.rowDraftChange.subscribe(() => {
        draftEmitted = true;
      });
      let canonicalEmitted = false;
      component.canonicalUpdate.subscribe(() => {
        canonicalEmitted = true;
      });

      // Switch to zone
      componentRef.setInput('entityType', 'zone');
      fixture.detectChanges();

      expect(component.rowLineController.getActive()).toBe(false);
      expect(draftLayer.getSource()?.getFeatures()).toHaveLength(0);
      expect(farLayer.getSource()?.getFeatures()).toHaveLength(0);
      // Row transition retains passive page reference for reference rendering across workspace modes
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(draftEmitted).toBe(false);
      expect(canonicalEmitted).toBe(false);

      // Invalidation / context reset clears transient sources including pageRows
      component.rowLineController.resetContext();
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(0);

      // Switch back to row
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      expect(component.rowLineController.getActive()).toBe(true);
      expect(draftLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(farLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(1);
    });

    it('should reset selectedRingIndex when switching between boundary and zone entities', () => {
      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();

      componentRef.setInput('coordinates', validPolygonCoords);
      component.selectedRingIndex.set(1);
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(1);

      // The new entity starts with its exterior ring selected
      componentRef.setInput('entityType', 'zone');
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(0);
    });

    it('should invalidate active row draw callback and clear transient state on contextEpoch change', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowMode', 'draw-line');
      componentRef.setInput('contextEpoch', 10);
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      if (!(map instanceof Map)) {
        throw new Error('Expected Map instance');
      }
      const interactions = map.getInteractions().getArray();
      const drawInteraction = interactions.find((i) => i.constructor.name === 'Draw');
      if (!drawInteraction) {
        throw new Error('Expected Draw interaction');
      }

      let rowDraftEmitted = false;
      component.rowDraftChange.subscribe(() => {
        rowDraftEmitted = true;
      });

      // True context change: contextEpoch increments before fresh owner data arrives
      componentRef.setInput('contextEpoch', 11);
      fixture.detectChanges();

      // Stale drawend dispatch from previous context interaction
      const testFeature = new Feature({
        geometry: new LineString([
          [0, 0],
          [100, 100],
        ]),
      });
      drawInteraction.dispatchEvent(new DrawEvent('drawend', testFeature));

      expect(rowDraftEmitted).toBe(false);
      expect(
        component.rowLineController.getActiveDraftLayer().getSource()?.getFeatures(),
      ).toHaveLength(0);
    });

    it('should ignore stale polygon drawend callbacks after switching entity to row', () => {
      componentRef.setInput('entityType', 'boundary');
      component.setMode('draw-exterior');
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      if (!(map instanceof Map)) {
        throw new Error('Expected Map instance');
      }
      const interactions = map.getInteractions().getArray();
      const drawInteraction = interactions.find((i) => i.constructor.name === 'Draw');
      if (!drawInteraction) {
        throw new Error('Expected Draw interaction');
      }

      let coordsEmitted = false;
      component.coordinatesChange.subscribe(() => {
        coordsEmitted = true;
      });

      // Switch to row
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      const testFeature = new Feature({
        geometry: new Polygon([
          [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
          ],
        ]),
      });
      drawInteraction.dispatchEvent(new DrawEvent('drawend', testFeature));

      expect(coordsEmitted).toBe(false);
    });

    it('should attach row draw-line interaction correctly on initial render before first detectChanges', () => {
      const freshFixture = TestBed.createComponent(MapEditorComponent);
      const freshRef = freshFixture.componentRef;
      freshRef.setInput('entityType', 'row');
      freshRef.setInput('rowMode', 'draw-line');
      freshFixture.detectChanges();

      expect(freshFixture.componentInstance.rowLineController.getActive()).toBe(true);

      const freshMap = Reflect.get(freshFixture.componentInstance, 'mapInstance');
      if (!(freshMap instanceof Map)) {
        throw new Error('Expected Map instance');
      }
      const hasDraw = freshMap
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw');
      expect(hasDraw).toBe(true);

      freshFixture.destroy();
    });

    it('should preserve Map and View identity across repeated entity transition cycles without leaking layers or listeners', () => {
      const map = Reflect.get(component, 'mapInstance');
      if (!(map instanceof Map)) {
        throw new Error('Expected Map instance');
      }
      const view = map.getView();
      view.setCenter([106.7, 10.8]);
      view.setZoom(14);
      view.setRotation(0.5);

      const initialLayerCount = map.getLayers().getArray().length;

      // Run repeated cycles: boundary -> row -> zone -> row -> boundary
      const entities: ('boundary' | 'row' | 'zone')[] = [
        'row',
        'zone',
        'row',
        'boundary',
        'row',
        'zone',
        'row',
        'boundary',
      ];

      for (const ent of entities) {
        componentRef.setInput('entityType', ent);
        fixture.detectChanges();
      }

      const currentMap = Reflect.get(component, 'mapInstance');
      expect(currentMap).toBe(map);
      expect(currentMap.getView()).toBe(view);

      const center = view.getCenter();
      expect(center).toBeDefined();
      if (center) {
        expect(center[0]).toBeCloseTo(106.7, 5);
        expect(center[1]).toBeCloseTo(10.8, 5);
      }
      expect(view.getZoom()).toBe(14);
      expect(view.getRotation()).toBe(0.5);

      // Layer count should not accumulate across transitions
      expect(map.getLayers().getArray().length).toBe(initialLayerCount);
    });

    it('should execute active readonly row hit-testing via real controller without mocking handleMapClick', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) {
        throw new Error('Expected Map instance');
      }
      const map = mapCandidate;

      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const coordA = toLonLat([origin[0] + 90, origin[1] + 100]);
      const ptA: [number, number] = [coordA[0] ?? 0, coordA[1] ?? 0];
      const coordB = toLonLat([origin[0] + 110, origin[1] + 100]);
      const ptB: [number, number] = [coordB[0] ?? 0, coordB[1] ?? 0];

      componentRef.setInput('entityType', 'row');
      componentRef.setInput('readOnly', true);
      componentRef.setInput('showRowsLayer', true);
      componentRef.setInput('pageRows', [
        {
          id: 'readonly-row-hit',
          zoneId: 'z1',
          rowName: 'Readonly Row',
          coordinates: [ptA, ptB],
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      let selectedRowId: string | null = null;
      component.rowSelect.subscribe((id) => {
        selectedRowId = id;
      });

      const browserEvent = new PointerEvent('pointerdown');
      const clickEvent = new MapBrowserEvent('singleclick', map, browserEvent);
      clickEvent.coordinate = [origin[0] + 100, origin[1] + 100];
      clickEvent.pixel = [100, 100];
      map.dispatchEvent(clickEvent);

      expect(selectedRowId).toBe('readonly-row-hit');
    });

    it('should not clear context sources on selectedRingIndex changes, but actual contextEpoch change resets selection and clears sources', () => {
      const mockZone2: ZoneDto = {
        id: 'cz-2',
        orchardId: 'orchard-1',
        zoneName: 'Zone Two',
        zonePolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [106.68, 10.77],
              [106.7, 10.77],
              [106.7, 10.79],
              [106.68, 10.79],
              [106.68, 10.77],
            ],
          ],
        },
      };
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('completeZones', [mockZone2]);
      fixture.detectChanges();

      const czSource = Reflect.get(component, 'completeZonesSource');
      const vSource = Reflect.get(component, 'vectorSource');
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(vSource?.getFeatures()).toHaveLength(1);

      // Select a different ring
      component.selectedRingIndex.set(1);
      fixture.detectChanges();

      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(vSource?.getFeatures()).toHaveLength(1);

      // Now fire true contextEpoch change
      componentRef.setInput('contextEpoch', 99);
      fixture.detectChanges();

      // Context sources are cleared
      expect(czSource?.getFeatures()).toHaveLength(0);
      expect(vSource?.getFeatures()).toHaveLength(0);
      expect(component.selectedRingIndex()).toBe(0);
    });

    it('should cleanly restore row controller and active interactions on fresh row inputs after context reset in draw-line mode', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowMode', 'draw-line');
      componentRef.setInput('pageRows', [
        {
          id: 'row-pre',
          zoneId: 'z1',
          rowName: 'Pre Row',
          coordinates: [
            [106.68, 10.77],
            [106.69, 10.78],
          ],
          rowVersion: 'v1',
        },
      ]);
      componentRef.setInput('contextEpoch', 100);
      fixture.detectChanges();

      const mapInstance = Reflect.get(component, 'mapInstance');
      if (!(mapInstance instanceof Map)) {
        throw new Error('Expected mapInstance to be an instance of Map');
      }

      expect(
        component.rowLineController.getPageRowsLayer().getSource()?.getFeatures(),
      ).toHaveLength(1);

      const initialDraw = mapInstance
        .getInteractions()
        .getArray()
        .find((i): i is Draw => i instanceof Draw);
      if (!initialDraw) {
        throw new Error('Expected initial Draw interaction');
      }

      const emittedDrafts: LineStringCoordinates[] = [];
      component.rowDraftChange.subscribe((coords) => {
        emittedDrafts.push(coords);
      });

      // Trigger context reset
      componentRef.setInput('contextEpoch', 101);
      fixture.detectChanges();

      expect(
        component.rowLineController.getPageRowsLayer().getSource()?.getFeatures(),
      ).toHaveLength(0);

      // Stale callback from pre-epoch Draw interaction is ignored
      const staleFeature = new Feature({
        geometry: new LineString([fromLonLat([106.68, 10.77]), fromLonLat([106.69, 10.78])]),
      });
      initialDraw.dispatchEvent(new DrawEvent('drawend', staleFeature));
      expect(emittedDrafts).toHaveLength(0);

      // Fresh row inputs arrive from owner with unchanged draw-line mode
      componentRef.setInput('pageRows', [
        {
          id: 'row-fresh',
          zoneId: 'z1',
          rowName: 'Fresh Row',
          coordinates: [
            [106.681, 10.771],
            [106.691, 10.781],
          ],
          rowVersion: 'v2',
        },
      ]);
      fixture.detectChanges();

      const freshFeatures = component.rowLineController
        .getPageRowsLayer()
        .getSource()
        ?.getFeatures();
      expect(freshFeatures).toHaveLength(1);
      expect(freshFeatures?.[0].get('id')).toBe('row-fresh');

      // Current valid Draw interaction is active and emits fresh draft
      const currentDraw = mapInstance
        .getInteractions()
        .getArray()
        .find((i): i is Draw => i instanceof Draw);
      if (!currentDraw) {
        throw new Error('Expected current Draw interaction');
      }

      const freshDrawFeature = new Feature({
        geometry: new LineString([fromLonLat([106.685, 10.775]), fromLonLat([106.695, 10.785])]),
      });
      currentDraw.dispatchEvent(new DrawEvent('drawend', freshDrawFeature));
      expect(emittedDrafts).toHaveLength(1);
      const freshDraft = emittedDrafts[0];
      expect(freshDraft[0][0]).toBeCloseTo(106.685, 5);
      expect(freshDraft[0][1]).toBeCloseTo(10.775, 5);
    });

    it('should cleanly restore row controller and active modify interaction on fresh row inputs after context reset in modify mode', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowMode', 'modify');
      componentRef.setInput('rowLineCoordinates', [
        [106.68, 10.77],
        [106.69, 10.78],
      ]);
      componentRef.setInput('canonicalVertices', [
        { id: 'v-0', lon: 106.68, lat: 10.77 },
        { id: 'v-1', lon: 106.69, lat: 10.78 },
      ]);
      componentRef.setInput('contextEpoch', 200);
      fixture.detectChanges();

      const mapInstance = Reflect.get(component, 'mapInstance');
      if (!(mapInstance instanceof Map)) {
        throw new Error('Expected mapInstance to be an instance of Map');
      }

      expect(
        component.rowLineController.getActiveDraftLayer().getSource()?.getFeatures(),
      ).toHaveLength(1);

      const initialModify = mapInstance
        .getInteractions()
        .getArray()
        .find((i) => i.constructor.name === 'Modify');
      if (!initialModify) {
        throw new Error('Expected initial Modify interaction');
      }

      const emittedCanonical: CanonicalVertex[][] = [];
      component.canonicalUpdate.subscribe((verts) => {
        emittedCanonical.push(verts);
      });

      // Trigger context reset
      componentRef.setInput('contextEpoch', 201);
      fixture.detectChanges();

      expect(
        component.rowLineController.getActiveDraftLayer().getSource()?.getFeatures(),
      ).toHaveLength(0);

      // Stale modify callback from pre-epoch is ignored
      initialModify.dispatchEvent('modifystart');
      initialModify.dispatchEvent('modifyend');
      expect(emittedCanonical).toHaveLength(0);

      // Fresh row line inputs arrive in unchanged modify mode
      componentRef.setInput('rowLineCoordinates', [
        [106.682, 10.772],
        [106.692, 10.782],
      ]);
      componentRef.setInput('canonicalVertices', [
        { id: 'v-fresh-0', lon: 106.682, lat: 10.772 },
        { id: 'v-fresh-1', lon: 106.692, lat: 10.782 },
      ]);
      fixture.detectChanges();

      const draftFeatures = component.rowLineController
        .getActiveDraftLayer()
        .getSource()
        ?.getFeatures();
      expect(draftFeatures).toHaveLength(1);

      const currentModify = mapInstance
        .getInteractions()
        .getArray()
        .find((i) => i.constructor.name === 'Modify');
      if (!currentModify) {
        throw new Error('Expected current Modify interaction');
      }

      // Trigger valid modify on fresh draft
      const draftGeom = draftFeatures?.[0]?.getGeometry();
      if (!(draftGeom instanceof LineString)) {
        throw new Error('Expected draft geometry to be LineString');
      }
      currentModify.dispatchEvent('modifystart');
      const projected = draftGeom.getCoordinates();
      projected[0] = fromLonLat([106.683, 10.773]);
      draftGeom.setCoordinates(projected);
      currentModify.dispatchEvent('modifyend');

      expect(emittedCanonical).toHaveLength(1);
      const canonicalResult = emittedCanonical[0];
      expect(canonicalResult[0].id).toBe('v-fresh-0');
      expect(canonicalResult[0].lon).toBeCloseTo(106.683, 4);
      expect(canonicalResult[0].lat).toBeCloseTo(10.773, 4);
    });

    it('should initialize modify interaction properly when initial mode is modify with valid polygon coordinates', () => {
      const freshFixture = TestBed.createComponent(MapEditorComponent);
      const freshComp = freshFixture.componentInstance;
      const freshRef = freshFixture.componentRef;

      freshRef.setInput('entityType', 'boundary');
      freshRef.setInput('mode', 'modify');
      freshRef.setInput('coordinates', validPolygonCoords);
      freshFixture.detectChanges();

      const map = Reflect.get(freshComp, 'mapInstance');
      if (!map) {
        throw new Error('Expected mapInstance');
      }

      const hasModify = map
        .getInteractions()
        .getArray()
        .some((i: { constructor: { name: string } }) => i.constructor.name === 'Modify');
      expect(hasModify).toBe(true);

      freshFixture.destroy();
    });

    it('should force view mode on rowLineController when readOnly is true even if rowMode is draw-line', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('rowMode', 'draw-line');
      componentRef.setInput('readOnly', true);
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      if (!map) {
        throw new Error('Expected mapInstance');
      }

      const hasDraw = map
        .getInteractions()
        .getArray()
        .some((i: { constructor: { name: string } }) => i.constructor.name === 'Draw');
      expect(hasDraw).toBe(false);
    });
  });

  describe('Step J2: Layer Controls Dock, Controlled Visibility Pipeline & Legend', () => {
    it('should not render layer controls dock when showLayerControlsDock is false (default)', () => {
      expect(component.showLayerControlsDock()).toBe(false);
      const dock = fixture.nativeElement.querySelector('.map-layer-controls-dock');
      expect(dock).toBeNull();
    });

    it('should render layer controls dock with MultiSelect and legend button when showLayerControlsDock is true', () => {
      componentRef.setInput('showLayerControlsDock', true);
      fixture.detectChanges();

      const dock = fixture.nativeElement.querySelector('.map-layer-controls-dock');
      expect(dock).toBeTruthy();

      const multiSelect = dock.querySelector('p-multiselect');
      expect(multiSelect).toBeTruthy();
      expect(multiSelect.classList.contains('min-h-[49px]')).toBe(true);
      expect(multiSelect.classList.contains('min-w-[49px]')).toBe(true);

      const legendBtn =
        fixture.nativeElement.querySelector('[data-testid="map-legend-toggle-btn"]') ||
        fixture.nativeElement.querySelector('button[aria-label*="legend" i]') ||
        fixture.nativeElement.querySelector('button[aria-label*="chú giải" i]') ||
        dock.querySelector('button');
      expect(legendBtn).toBeTruthy();
      expect(legendBtn.classList.contains('min-w-14')).toBe(true);
      expect(legendBtn.classList.contains('min-h-14')).toBe(true);
    });

    it('should reactively apply layer visibility to boundary and zones background layers', () => {
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('backgroundCoordinates', validPolygonCoords);
      componentRef.setInput('backgroundZoneCoordinates', validPolygonCoords);
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const boundaryLayer = component.getBackgroundBoundaryLayer();
      const zoneLayer = component.getBackgroundZoneLayer();
      const completeZonesLayer = component.getCompleteZonesLayer();

      expect(boundaryLayer?.getVisible()).toBe(true);
      expect(zoneLayer?.getVisible()).toBe(true);
      expect(completeZonesLayer?.getVisible()).toBe(true);

      // Hide boundary layer
      componentRef.setInput('showBoundaryLayer', false);
      fixture.detectChanges();
      expect(boundaryLayer?.getVisible()).toBe(false);

      // Hide zones layer
      componentRef.setInput('showZonesLayer', false);
      fixture.detectChanges();
      expect(zoneLayer?.getVisible()).toBe(false);
      expect(completeZonesLayer?.getVisible()).toBe(false);

      // Restore both
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', true);
      fixture.detectChanges();
      expect(boundaryLayer?.getVisible()).toBe(true);
      expect(zoneLayer?.getVisible()).toBe(true);
      expect(completeZonesLayer?.getVisible()).toBe(true);
    });

    it('should force vectorLayer visible when active draft or non-view mode is active even if input is false', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('showBoundaryLayer', false);
      componentRef.setInput('hasActiveDraft', true);
      fixture.detectChanges();

      expect(component.effectivePolygonVisibility()).toBe(true);
      const vectorLayer = Reflect.get(component, 'vectorLayer');
      expect(vectorLayer?.getVisible()).toBe(true);

      // When draft is inactive and mode is view, can be hidden
      componentRef.setInput('hasActiveDraft', false);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      expect(component.effectivePolygonVisibility()).toBe(false);
      expect(vectorLayer?.getVisible()).toBe(false);
    });

    it('should clear highlight feature on vectorLayer hide and reconstruct it on re-show for selectedRingIndex', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'view');
      componentRef.setInput('hasActiveDraft', false);
      component.selectedRingIndex.set(0);
      fixture.detectChanges();

      const highlightLayer = Reflect.get(component, 'highlightLayer');
      const highlightSource = Reflect.get(component, 'highlightSource');
      expect(highlightLayer?.getVisible()).toBe(true);
      expect(highlightSource?.getFeatures().length).toBe(1);

      // Hide boundary layer
      componentRef.setInput('showBoundaryLayer', false);
      fixture.detectChanges();

      expect(highlightLayer?.getVisible()).toBe(false);
      expect(highlightSource?.getFeatures().length).toBe(0);
      // Selected ring index is preserved
      expect(component.selectedRingIndex()).toBe(0);

      // Re-show boundary layer
      componentRef.setInput('showBoundaryLayer', true);
      fixture.detectChanges();

      expect(highlightLayer?.getVisible()).toBe(true);
      expect(highlightSource?.getFeatures().length).toBe(1);
    });

    it('should suppress singleclick hit-test on completeZonesLayer when layer is hidden', () => {
      const mockZone: ZoneDto = {
        id: 'zone-hit-test-1',
        zoneName: 'Zone Hit Test',
        zonePolygon: {
          type: 'Polygon',
          coordinates: validPolygonCoords,
        },
      };
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('completeZones', [mockZone]);
      componentRef.setInput('showZonesLayer', false);
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      const completeLayer = component.getCompleteZonesLayer();
      expect(completeLayer?.getVisible()).toBe(false);

      const emittedZoneIds: string[] = [];
      component.zoneSelect.subscribe((id) => emittedZoneIds.push(id));

      const feature = component.getCompleteZonesSource()?.getFeatureById('zone-hit-test-1');
      vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation((_pixel, callback) => {
        if (typeof callback === 'function' && feature && completeLayer) {
          const geom = feature.getGeometry();
          if (geom instanceof SimpleGeometry) {
            return callback(feature, completeLayer, geom);
          }
        }
        return undefined;
      });

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.685, 10.775],
        pixel: [100, 100],
      });

      expect(emittedZoneIds).toHaveLength(0);
    });

    it('should auto-collapse legend when side panel opens, but opening legend does not close side panel', () => {
      componentRef.setInput('showLayerControlsDock', true);
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);

      // Open legend
      component.isLegendOpen.set(true);
      fixture.detectChanges();
      // Side panel must remain open
      expect(component.isPanelOpen()).toBe(true);
      expect(component.isLegendOpen()).toBe(true);

      // Close panel then re-open panel
      component.closePanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);

      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);
      // Opening panel auto-collapses legend
      expect(component.isLegendOpen()).toBe(false);
    });

    it('should style canonical selected zone with amber stroke and secondary outline in vectorLayer', () => {
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('selectedZoneId', 'zone-123');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const layer = component.getVectorLayer();
      expect(layer).toBeDefined();
      const styleFn = layer?.getStyleFunction();
      expect(styleFn).toBeDefined();

      const feature = layer?.getSource()?.getFeatures()[0];
      expect(feature).toBeDefined();
      if (!styleFn || !feature) {
        throw new Error('Expected styleFn and feature');
      }

      const styles = styleFn(feature, 1);
      const styleArr = getStylesArray(styles);
      expect(styleArr.length).toBeGreaterThanOrEqual(3);

      // Check fill style
      const fillStyle = styleArr.find((s) => s.getFill() && !s.getStroke());
      if (!fillStyle) {
        throw new Error('Expected fillStyle on selected zone');
      }
      const fill = fillStyle.getFill();
      if (!fill) {
        throw new Error('Expected fill on fillStyle');
      }
      expect(fill.getColor()).toBe('rgba(245, 158, 11, 0.22)');

      // Check secondary casing outline (satellite surface)
      const outlineStyle = styleArr.find(
        (s) => s.getStroke()?.getColor() === 'rgba(15, 23, 42, 0.85)',
      );
      if (!outlineStyle) {
        throw new Error('Expected outlineStyle on selected zone');
      }
      const outlineStroke = outlineStyle.getStroke();
      if (!outlineStroke) {
        throw new Error('Expected outlineStroke on outlineStyle');
      }
      expect(outlineStroke.getWidth()).toBe(6);

      // Check primary amber stroke
      const amberStyle = styleArr.find((s) => s.getStroke()?.getColor() === '#f59e0b');
      if (!amberStyle) {
        throw new Error('Expected amberStyle on selected zone');
      }
      const amberStroke = amberStyle.getStroke();
      if (!amberStroke) {
        throw new Error('Expected amberStroke on amberStyle');
      }
      expect(amberStroke.getWidth()).toBe(3.5);
    });

    it('should style boundary in vectorLayer with green solid 3px outer and dashed holes with contrast cues', () => {
      const polygonWithHole: PolygonCoordinates = [
        [
          [106.68, 10.77],
          [106.7, 10.77],
          [106.7, 10.79],
          [106.68, 10.79],
          [106.68, 10.77],
        ],
        [
          [106.685, 10.775],
          [106.695, 10.775],
          [106.695, 10.785],
          [106.685, 10.785],
          [106.685, 10.775],
        ],
      ];
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', polygonWithHole);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const layer = component.getVectorLayer();
      const styleFn = layer?.getStyleFunction();
      const feature = layer?.getSource()?.getFeatures()[0];
      if (!styleFn || !feature) {
        throw new Error('Expected styleFn and feature');
      }

      const styles = styleFn(feature, 1);
      const styleArr = getStylesArray(styles);
      expect(styleArr.length).toBeGreaterThanOrEqual(4);

      // Fill style
      const fillStyle = styleArr.find((s) => s.getFill() && !s.getStroke() && !s.getGeometry());
      if (!fillStyle) {
        throw new Error('Expected fillStyle on boundary');
      }
      const fill = fillStyle.getFill();
      if (!fill) {
        throw new Error('Expected fill on fillStyle');
      }
      expect(fill.getColor()).toBe('rgba(16, 185, 129, 0.12)');

      // Outer contrast outline
      const contrastStyle = styleArr.find(
        (s) => s.getStroke()?.getColor() === 'rgba(15, 23, 42, 0.85)',
      );
      if (!contrastStyle) {
        throw new Error('Expected surface-aware casing style on boundary outer');
      }
      const contrastStroke = contrastStyle.getStroke();
      if (!contrastStroke) {
        throw new Error('Expected contrastStroke on contrastStyle');
      }
      expect(contrastStroke.getWidth()).toBe(5.5);

      // Emerald view stroke
      const outerStrokeStyle = styleArr.find(
        (s) => s.getStroke()?.getColor() === '#10b981' && s.getStroke()?.getWidth() === 3,
      );
      if (!outerStrokeStyle) {
        throw new Error('Expected view #10b981 outerStrokeStyle on boundary');
      }
      expect(outerStrokeStyle).toBeDefined();

      // Hole interior cutout fill cue (satellite surface)
      const holeCueStyle = styleArr.find((s) => {
        const f = s.getFill();
        return f && f.getColor() === 'rgba(15, 23, 42, 0.65)';
      });
      if (!holeCueStyle) {
        throw new Error(
          'Expected holeCueStyle with rgba(15, 23, 42, 0.65) fill on satellite surface',
        );
      }
      expect(holeCueStyle).toBeDefined();
      const holeCueGeom = holeCueStyle.getGeometry();
      if (!(holeCueGeom instanceof Polygon)) {
        throw new Error('Expected holeCueGeom to be Polygon');
      }
      const featGeom = feature.getGeometry();
      if (!(featGeom instanceof Polygon)) {
        throw new Error('Expected featGeom to be Polygon');
      }
      const rings = featGeom.getLinearRings();
      expect(holeCueGeom.getCoordinates()[0]).toEqual(rings[1].getCoordinates());
      expect(holeCueGeom.getCoordinates()[0]).not.toEqual(rings[0].getCoordinates());

      // Hole dashed stroke (#f43f5e rose)
      const holeDashedStyle = styleArr.find(
        (s) =>
          s.getStroke()?.getColor() === '#f43f5e' &&
          s.getStroke()?.getWidth() === 2.5 &&
          Array.isArray(s.getStroke()?.getLineDash()),
      );
      if (!holeDashedStyle) {
        throw new Error('Expected holeDashedStyle (#f43f5e) on boundary hole');
      }
      expect(holeDashedStyle).toBeDefined();
    });

    it('should expose normal active vertex handles on polygon in edit mode distinct from manipulated vertex', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();

      const layer = component.getVectorLayer();
      const styleFn = layer?.getStyleFunction();
      const feature = layer?.getSource()?.getFeatures()[0];
      if (!styleFn || !feature) {
        throw new Error('Expected styleFn and feature');
      }

      const styles = styleFn(feature, 1);
      const styleArr = getStylesArray(styles);

      // Normal active vertex handles style on vectorLayer: CircleStyle with radius 5, magenta #d946ef fill, white stroke
      const vertexHandleStyle = styleArr.find((s) => {
        const img = s.getImage();
        return img instanceof CircleStyle && img.getRadius() === 5;
      });
      if (!vertexHandleStyle) {
        throw new Error('Expected vertexHandleStyle with CircleStyle radius 5');
      }
      const circle = vertexHandleStyle.getImage();
      if (!(circle instanceof CircleStyle)) {
        throw new Error('Expected circle to be CircleStyle');
      }
      const fill = circle.getFill();
      const stroke = circle.getStroke();
      if (!fill || !stroke) {
        throw new Error('Expected fill and stroke on circle');
      }
      expect(fill.getColor()).toBe('#d946ef');
      expect(stroke.getColor()).toBe('#ffffff');
      expect(stroke.getWidth()).toBe(2);
    });

    it('should not expose vertex handles on polygon in view mode', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const layer = component.getVectorLayer();
      const styleFn = layer?.getStyleFunction();
      const feature = layer?.getSource()?.getFeatures()[0];
      if (!styleFn || !feature) {
        throw new Error('Expected styleFn and feature');
      }

      const styles = styleFn(feature, 1);
      const styleArr = getStylesArray(styles);
      const vertexHandleStyle = styleArr.find((s) => s.getImage() !== null);
      expect(vertexHandleStyle).toBeUndefined();
    });

    it('should not expose vertex handles on polygon when readOnly is true', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('mode', 'modify');
      componentRef.setInput('readOnly', true);
      fixture.detectChanges();

      const layer = component.getVectorLayer();
      const styleFn = layer?.getStyleFunction();
      const feature = layer?.getSource()?.getFeatures()[0];
      if (!styleFn || !feature) {
        throw new Error('Expected styleFn and feature');
      }

      const styles = styleFn(feature, 1);
      const styleArr = getStylesArray(styles);
      const vertexHandleStyle = styleArr.find((s) => s.getImage() !== null);
      expect(vertexHandleStyle).toBeUndefined();
    });

    it('should style completeZonesLayer with amber stroke for selected and green for unselected', () => {
      componentRef.setInput('selectedZoneId', 'zone-sel');
      fixture.detectChanges();

      const layer = component.getCompleteZonesLayer();
      const styleFn = layer?.getStyleFunction();
      if (!styleFn) {
        throw new Error('Expected completeZonesLayer styleFn');
      }

      const featureSel = new Feature({
        geometry: new Polygon([
          [
            [106.68, 10.77],
            [106.69, 10.77],
            [106.69, 10.78],
            [106.68, 10.78],
            [106.68, 10.77],
          ],
        ]),
      });
      featureSel.setId('zone-sel');

      const featureUnsel = new Feature({
        geometry: new Polygon([
          [
            [106.68, 10.77],
            [106.69, 10.77],
            [106.69, 10.78],
            [106.68, 10.78],
            [106.68, 10.77],
          ],
        ]),
      });
      featureUnsel.setId('zone-other');

      const stylesSel = styleFn(featureSel, 1);
      const stylesUnsel = styleFn(featureUnsel, 1);
      const selArr = getStylesArray(stylesSel);
      const unselArr = getStylesArray(stylesUnsel);

      const selAmber = selArr.find((s) => s.getStroke()?.getColor() === '#f59e0b');
      if (!selAmber) {
        throw new Error('Expected selAmber');
      }
      const selStroke = selAmber.getStroke();
      if (!selStroke) {
        throw new Error('Expected selStroke');
      }
      expect(selStroke.getWidth()).toBe(3.5);

      const unselSky = unselArr.find((s) => s.getStroke()?.getColor() === '#0ea5e9');
      if (!unselSky) {
        throw new Error('Expected unselected sky-blue #0ea5e9 zone stroke');
      }
      const unselStroke = unselSky.getStroke();
      if (!unselStroke) {
        throw new Error('Expected unselStroke');
      }
      expect(unselStroke.getWidth()).toBe(2.5);
    });

    it('should style backgroundBoundaryLayer with solid green outer ring, dashed holes, and hole interior cue', () => {
      const polygonWithHole = new Polygon([
        [
          [106.68, 10.77],
          [106.7, 10.77],
          [106.7, 10.79],
          [106.68, 10.79],
          [106.68, 10.77],
        ],
        [
          [106.685, 10.775],
          [106.695, 10.775],
          [106.695, 10.785],
          [106.685, 10.785],
          [106.685, 10.775],
        ],
      ]);
      const feature = new Feature({ geometry: polygonWithHole });
      const layer = component.getBackgroundBoundaryLayer();
      const styleFn = layer?.getStyleFunction();
      if (!styleFn) {
        throw new Error('Expected styleFn');
      }

      const styles = styleFn(feature, 1);
      const arr = getStylesArray(styles);
      expect(arr.length).toBeGreaterThanOrEqual(3);

      const outer = arr.find(
        (s) => s.getStroke()?.getColor() === '#10b981' && !s.getStroke()?.getLineDash(),
      );
      if (!outer) {
        throw new Error('Expected emerald #10b981 outer stroke on background boundary');
      }
      const outerStroke = outer.getStroke();
      if (!outerStroke) {
        throw new Error('Expected outerStroke');
      }
      expect(outerStroke.getWidth()).toBe(2);

      // Hole interior cutout fill on background boundary (satellite surface, then light surface)
      const holeCue = arr.find((s) => {
        const f = s.getFill();
        return f && f.getColor() === 'rgba(15, 23, 42, 0.65)';
      });
      if (!holeCue) {
        throw new Error('Expected holeCue on background boundary hole');
      }
      expect(holeCue).toBeDefined();
      const cueGeom = holeCue.getGeometry();
      if (!(cueGeom instanceof Polygon)) {
        throw new Error('Expected cueGeom to be Polygon');
      }
      const bgRings = polygonWithHole.getLinearRings();
      expect(cueGeom.getCoordinates()[0]).toEqual(bgRings[1].getCoordinates());
      expect(cueGeom.getCoordinates()[0]).not.toEqual(bgRings[0].getCoordinates());

      const hole = arr.find(
        (s) =>
          s.getStroke()?.getColor() === '#f43f5e' && Array.isArray(s.getStroke()?.getLineDash()),
      );
      if (!hole) {
        throw new Error('Expected rose #f43f5e hole dashed stroke on background boundary');
      }
      const holeStroke = hole.getStroke();
      if (!holeStroke) {
        throw new Error('Expected holeStroke');
      }
      expect(holeStroke.getWidth()).toBe(2);

      // Verify switching off satellite tiles updates background cutout fill for Light surface
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const lightStyles = getStylesArray(styleFn(feature, 1));
      const lightCue = lightStyles.find(
        (s) => s.getFill()?.getColor() === 'rgba(255, 255, 255, 0.65)',
      );
      expect(lightCue).toBeDefined();
    });

    it('should apply has-action-toolbar class to controls stack when action toolbar is active', () => {
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();

      const stack = fixture.nativeElement.querySelector('.map-controls-stack');
      expect(stack).toBeTruthy();
      expect(stack?.classList.contains('has-action-toolbar')).toBe(true);

      // When readOnly is true, has-action-toolbar must be false
      componentRef.setInput('readOnly', true);
      fixture.detectChanges();
      expect(stack?.classList.contains('has-action-toolbar')).toBe(false);
    });

    it('should maintain usable canvas layout and adapt min-height when legend opens and closes', async () => {
      const hostEl = fixture.nativeElement;
      expect(hostEl instanceof HTMLElement).toBe(true);
      if (!(hostEl instanceof HTMLElement)) {
        throw new Error('Expected hostEl to be HTMLElement');
      }

      const mapCol = hostEl.querySelector('.map-column');
      const container = hostEl.querySelector('.map-canvas-container');
      expect(mapCol instanceof HTMLElement).toBe(true);
      expect(container instanceof HTMLElement).toBe(true);
      if (!(mapCol instanceof HTMLElement) || !(container instanceof HTMLElement)) {
        throw new Error('Expected mapCol and container to be HTMLElement');
      }

      const originalViewportWidth = window.innerWidth;
      const originalViewportHeight = window.innerHeight;
      const originalScrollX = window.scrollX;
      const originalScrollY = window.scrollY;
      const originalHostStyle = hostEl.style.cssText;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;
      if (!document.body.contains(hostEl)) {
        document.body.appendChild(hostEl);
      }

      try {
        await page.viewport(768, 359);
        hostEl.style.width = '429px';
        componentRef.setInput('showLayerControlsDock', true);
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(container.classList.contains('map-canvas-container')).toBe(true);
        expect(container.classList.contains('flex-1')).toBe(true);
        expect(container.classList.contains('h-full')).toBe(true);
        expect(container.classList.contains('shrink-0')).toBe(false);

        // When legend is closed at sm/md 768px:
        expect(container.classList.contains('has-legend-open')).toBe(false);
        expect(parseFloat(getComputedStyle(container).minHeight)).toBe(380);
        expect(parseFloat(getComputedStyle(mapCol).minHeight)).toBe(420);
        const closedRect = container.getBoundingClientRect();
        expect(closedRect.height).toBeGreaterThanOrEqual(380);

        // Open legend at sm/md 768px: legend operates as pure overlay without inflating container/column baseline minHeight
        component.isLegendOpen.set(true);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(container.classList.contains('has-legend-open')).toBe(true);
        expect(container.classList.contains('shrink-0')).toBe(false);
        expect(parseFloat(getComputedStyle(container).minHeight)).toBe(380);
        expect(parseFloat(getComputedStyle(mapCol).minHeight)).toBe(420);

        const openRect = container.getBoundingClientRect();
        expect(openRect.height).toBeGreaterThanOrEqual(380);

        const openerBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        expect(openerBtn instanceof HTMLButtonElement).toBe(true);
        if (openerBtn instanceof HTMLButtonElement) {
          const openerRect = openerBtn.getBoundingClientRect();
          expect(openerRect.bottom).toBeLessThanOrEqual(openRect.bottom + 0.5);
        }

        // Verify OL viewport child containment
        const olViewport = container.querySelector('.ol-viewport');
        expect(olViewport instanceof HTMLElement).toBe(true);
        if (olViewport instanceof HTMLElement) {
          expect(container.contains(olViewport)).toBe(true);
        }

        // Close legend: restores base usable canvas without replacing OL viewport instance
        component.isLegendOpen.set(false);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(container.classList.contains('has-legend-open')).toBe(false);
        expect(parseFloat(getComputedStyle(container).minHeight)).toBe(380);

        const restoredRect = container.getBoundingClientRect();
        expect(restoredRect.height).toBeGreaterThanOrEqual(380);
        expect(container.querySelector('.ol-viewport')).toBe(olViewport);
      } finally {
        try {
          await page.viewport(originalViewportWidth, originalViewportHeight);
        } finally {
          window.scrollTo(originalScrollX, originalScrollY);
          if (originalParent) {
            if (originalNextSibling && originalNextSibling.parentElement === originalParent) {
              originalParent.insertBefore(hostEl, originalNextSibling);
            } else {
              originalParent.appendChild(hostEl);
            }
          } else if (document.body.contains(hostEl)) {
            document.body.removeChild(hostEl);
          }
          hostEl.style.cssText = originalHostStyle;
          component.isLegendOpen.set(false);
          fixture.detectChanges();
        }
      }
    });

    it('should restore focus to legend toggle button on collapse only if focus was inside legend', () => {
      componentRef.setInput('showLayerControlsDock', true);
      component.isLegendOpen.set(true);
      fixture.detectChanges();

      const btn = component.legendToggleBtn()?.nativeElement;
      const legendPanel = component.legendPanel()?.nativeElement;
      expect(btn).toBeDefined();
      expect(legendPanel).toBeDefined();

      if (!btn || !legendPanel) {
        throw new Error('Expected legend elements');
      }

      // 1. Focus inside legend panel
      const closeBtn = legendPanel.querySelector('button');
      closeBtn?.focus();
      expect(document.activeElement).toBe(closeBtn);

      component.onLegendToggleClick();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(false);
      expect(document.activeElement).toBe(btn);

      // 2. Focus outside legend panel (e.g. an external input)
      const externalInput = document.createElement('input');
      document.body.appendChild(externalInput);
      externalInput.focus();
      expect(document.activeElement).toBe(externalInput);

      component.isLegendOpen.set(true);
      fixture.detectChanges();

      // Close legend via method while focus is on externalInput
      component.onLegendToggleClick();
      fixture.detectChanges();
      // External focus must NOT be stolen
      expect(document.activeElement).toBe(externalInput);

      document.body.removeChild(externalInput);
    });

    it('should render map viewport sizing chain hierarchy from host to viewport with flex-fill carrier classes', () => {
      const hostEl = fixture.nativeElement;
      const editorContainer = hostEl.querySelector('.map-editor-container');
      const mapCol = hostEl.querySelector('.map-column');
      const viewportWrapper = hostEl.querySelector('.viewport-wrapper');
      const canvasContainer = hostEl.querySelector('.map-canvas-container');
      const mapViewport = hostEl.querySelector('.map-viewport');

      expect(editorContainer).toBeTruthy();
      expect(mapCol).toBeTruthy();
      expect(viewportWrapper).toBeTruthy();
      expect(canvasContainer).toBeTruthy();
      expect(mapViewport).toBeTruthy();

      expect(hostEl.contains(editorContainer)).toBe(true);
      expect(editorContainer?.contains(mapCol)).toBe(true);
      expect(mapCol?.contains(viewportWrapper)).toBe(true);
      expect(viewportWrapper?.contains(canvasContainer)).toBe(true);
      expect(canvasContainer?.contains(mapViewport)).toBe(true);
      expect(mapViewport?.getAttribute('role')).toBe('region');

      // Non-vacuous sizing chain carrier assertions
      expect(editorContainer?.classList.contains('flex-1')).toBe(true);
      expect(editorContainer?.classList.contains('h-full')).toBe(true);
      expect(editorContainer?.classList.contains('min-h-0')).toBe(true);

      expect(mapCol?.classList.contains('flex-1')).toBe(true);
      expect(mapCol?.classList.contains('self-stretch')).toBe(true);
      expect(mapCol?.classList.contains('h-full')).toBe(true);
      expect(mapCol?.classList.contains('min-h-[350px]')).toBe(true);
      expect(mapCol?.classList.contains('sm:min-h-[420px]')).toBe(true);

      expect(viewportWrapper?.classList.contains('flex-1')).toBe(true);
      expect(viewportWrapper?.classList.contains('h-full')).toBe(true);
      expect(viewportWrapper?.classList.contains('flex-col')).toBe(true);

      expect(canvasContainer?.classList.contains('flex-1')).toBe(true);
      expect(canvasContainer?.classList.contains('h-full')).toBe(true);
      expect(canvasContainer?.classList.contains('min-h-[320px]')).toBe(true);
      expect(canvasContainer?.classList.contains('sm:min-h-[380px]')).toBe(true);
      expect(canvasContainer?.classList.contains('shrink-0')).toBe(false);

      expect(mapViewport?.classList.contains('flex-1')).toBe(true);
      expect(mapViewport?.classList.contains('h-full')).toBe(true);
      expect(mapViewport?.classList.contains('min-h-0')).toBe(true);
    });

    it('should establish flex formatting context on map-viewport and contain OpenLayers ol-viewport child', () => {
      const hostEl = fixture.nativeElement;
      const viewportEl = hostEl.querySelector('.map-viewport');
      expect(viewportEl instanceof HTMLElement).toBe(true);
      if (viewportEl instanceof HTMLElement) {
        expect(viewportEl.classList.contains('flex')).toBe(true);
        expect(viewportEl.classList.contains('flex-col')).toBe(true);
        expect(viewportEl.classList.contains('w-full')).toBe(true);
        expect(viewportEl.classList.contains('h-full')).toBe(true);
        expect(viewportEl.classList.contains('flex-1')).toBe(true);
        expect(viewportEl.classList.contains('min-h-0')).toBe(true);

        const olViewport = viewportEl.querySelector('.ol-viewport');
        expect(olViewport instanceof HTMLElement).toBe(true);
        if (olViewport instanceof HTMLElement) {
          expect(viewportEl.contains(olViewport)).toBe(true);
        }
      }
    });
  });

  describe('R22: OpenLayers Installed Vector Geometry Renderer Conformance', () => {
    const polygonWithHoleCoords: PolygonCoordinates = [
      [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.78],
        [106.68, 10.77],
      ],
      [
        [106.682, 10.772],
        [106.688, 10.772],
        [106.688, 10.778],
        [106.682, 10.778],
        [106.682, 10.772],
      ],
    ];

    interface StyleRenderVerification {
      geometryType: string;
      isImageStyle: boolean;
      builderTypes: string[];
      instructionCount: number;
    }

    /**
     * Verifies that the resolved geometry of a feature-style pair is supported by
     * OpenLayers GEOMETRY_RENDERERS (never LinearRing) and executes cleanly through
     * the installed renderFeature pipeline onto an active BuilderGroup without throwing.
     * Separates vector replay verification from Image/handle styles without fake builder keys.
     *
     * @param {Feature} feature - Target OpenLayers Feature.
     * @param {Style} style - Target OpenLayers Style.
     * @returns {StyleRenderVerification} Geometry metadata, image style flag, builder types, and draw instruction count.
     */
    function verifyFeatureStyleWithInstalledRenderer(
      feature: Feature,
      style: Style,
    ): StyleRenderVerification {
      const geomFn = style.getGeometryFunction();
      const geom = geomFn ? geomFn(feature) : feature.getGeometry();
      if (!geom) {
        throw new Error('Expected resolved geometry from style or feature');
      }
      const geomType = geom.getType();
      expect(geomType).not.toBe('LinearRing');
      expect([
        'Point',
        'LineString',
        'Polygon',
        'MultiPoint',
        'MultiLineString',
        'MultiPolygon',
        'GeometryCollection',
        'Circle',
      ]).toContain(geomType);

      // In jsdom test environment, HTMLCanvasElement.prototype.getContext('2d') is uninstalled,
      // which causes ImageBuilder rasterization for CircleStyle to throw.
      // Image/handle styles are inspected for geometry and style metadata separately without fake builder keys.
      if (style.getImage()) {
        return {
          geometryType: geomType,
          isImageStyle: true,
          builderTypes: [],
          instructionCount: 0,
        };
      }

      // Compute extent encompassing the resolved geometry with a positive buffer
      const [minX, minY, maxX, maxY] = geom.getExtent();
      const buffer = 1000;
      const renderExtent: [number, number, number, number] = [
        minX - buffer,
        minY - buffer,
        maxX + buffer,
        maxY + buffer,
      ];

      const builderGroup = new BuilderGroup(0.5, renderExtent, 1, 1);
      const noopTransform = vi.fn();
      expect(() => {
        renderFeature(builderGroup, feature, style, 0.25, noopTransform, undefined, false, 0);
      }).not.toThrow();

      const finished = builderGroup.finish();
      const builderTypes: string[] = [];
      let instructionCount = 0;
      for (const zKey of Object.keys(finished)) {
        const zBuilders = finished[zKey];
        for (const bType of Object.keys(zBuilders)) {
          builderTypes.push(bType);
          instructionCount += zBuilders[bType].instructions.length;
        }
      }

      return {
        geometryType: geomType,
        isImageStyle: false,
        builderTypes,
        instructionCount,
      };
    }

    it('should confirm OpenLayers installed vector renderer throws on raw LinearRing and succeeds on LineString', () => {
      const testPoly = new Polygon([
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
      ]);
      const rawRing = testPoly.getLinearRings()[0];
      const strokeStyleRaw = new Style({
        geometry: rawRing,
        stroke: new Stroke({ color: '#15803d', width: 2 }),
      });
      const groupRaw = new BuilderGroup(0.5, [-100, -100, 100, 100], 1, 1);
      const noopTransform = vi.fn();
      expect(() => {
        renderFeature(
          groupRaw,
          new Feature({ geometry: testPoly }),
          strokeStyleRaw,
          0.25,
          noopTransform,
        );
      }).toThrowError(/geometryRenderer is not a function/);

      const lineGeom = new LineString(rawRing.getCoordinates());
      const strokeStyleFixed = new Style({
        geometry: lineGeom,
        stroke: new Stroke({ color: '#15803d', width: 2 }),
      });
      const groupFixed = new BuilderGroup(0.5, [-100, -100, 100, 100], 1, 1);
      expect(() => {
        renderFeature(
          groupFixed,
          new Feature({ geometry: testPoly }),
          strokeStyleFixed,
          0.25,
          noopTransform,
        );
      }).not.toThrow();
      const finished = groupFixed.finish();
      const builderTypes: string[] = [];
      let instructionCount = 0;
      for (const zKey of Object.keys(finished)) {
        const zBuilders = finished[zKey];
        for (const bType of Object.keys(zBuilders)) {
          builderTypes.push(bType);
          instructionCount += zBuilders[bType].instructions.length;
        }
      }
      expect(builderTypes).toContain('LineString');
      expect(instructionCount).toBeGreaterThan(0);
    });

    it('should replay all background boundary styles through installed vector renderer without throwing', () => {
      componentRef.setInput('backgroundCoordinates', polygonWithHoleCoords);
      fixture.detectChanges();

      const bgLayer = component.getBackgroundBoundaryLayer();
      expect(bgLayer).toBeTruthy();
      const bgSource = bgLayer?.getSource();
      const features = bgSource?.getFeatures() ?? [];
      expect(features.length).toBe(1);

      const bgFeature = features[0];
      const styleFn = bgLayer?.getStyleFunction();
      expect(styleFn).toBeDefined();

      const styles = getStylesArray(styleFn?.(bgFeature, 1));
      // Exterior fill + 2 exterior strokes (casing+emerald) + hole cutout fill + 2 hole strokes (casing+rose) = 6 styles
      expect(styles.length).toBe(6);

      const results = styles.map((s) => verifyFeatureStyleWithInstalledRenderer(bgFeature, s));
      expect(results.map((r) => r.geometryType)).toEqual([
        'Polygon',
        'LineString',
        'LineString',
        'Polygon',
        'LineString',
        'LineString',
      ]);
      for (const r of results) {
        expect(r.isImageStyle).toBe(false);
        expect(r.builderTypes.length).toBeGreaterThan(0);
        expect(r.instructionCount).toBeGreaterThan(0);
      }
    });

    it('should replay all active boundary styles through installed vector renderer in view and edit modes', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', polygonWithHoleCoords);
      componentRef.setInput('mode', 'view');
      componentRef.setInput('readOnly', false);
      fixture.detectChanges();

      const vecLayer = component.getVectorLayer();
      expect(vecLayer).toBeTruthy();
      const vecFeature = vecLayer?.getSource()?.getFeatures()[0];
      if (!vecFeature) {
        throw new Error('Expected active boundary vector feature');
      }

      const styleFn = vecLayer?.getStyleFunction();
      expect(styleFn).toBeDefined();

      // View mode: exterior fill + 2 exterior strokes + hole fill cue + 2 hole dashed strokes = 6 styles
      const viewStyles = getStylesArray(styleFn?.(vecFeature, 1));
      expect(viewStyles.length).toBe(6);

      const viewResults = viewStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(vecFeature, s),
      );
      expect(viewResults.map((r) => r.geometryType)).toEqual([
        'Polygon',
        'LineString',
        'LineString',
        'Polygon',
        'LineString',
        'LineString',
      ]);
      for (const r of viewResults) {
        expect(r.isImageStyle).toBe(false);
        expect(r.builderTypes.length).toBeGreaterThan(0);
        expect(r.instructionCount).toBeGreaterThan(0);
      }

      // Edit / modify mode: adds vertex handles MultiPoint = 7 styles
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();

      const editFeature = vecLayer?.getSource()?.getFeatures()[0];
      if (!editFeature) {
        throw new Error('Expected active boundary vector feature in modify mode');
      }

      const editStyles = getStylesArray(styleFn?.(editFeature, 1));
      expect(editStyles.length).toBe(7);

      const editResults = editStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(editFeature, s),
      );
      // First 6 styles are vector outline/fill styles
      for (let i = 0; i < 6; i++) {
        expect(editResults[i].isImageStyle).toBe(false);
        expect(editResults[i].builderTypes.length).toBeGreaterThan(0);
        expect(editResults[i].instructionCount).toBeGreaterThan(0);
      }
      // 7th style is vertex handle image style
      expect(editResults[6].isImageStyle).toBe(true);
      expect(editResults[6].geometryType).toBe('MultiPoint');
      expect(editStyles[6].getImage()).toBeInstanceOf(CircleStyle);
    });

    it('should replay all active zone styles through installed vector renderer in view and edit modes', () => {
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('coordinates', polygonWithHoleCoords);
      componentRef.setInput('mode', 'view');
      componentRef.setInput('readOnly', false);
      fixture.detectChanges();

      const vecLayer = component.getVectorLayer();
      expect(vecLayer).toBeTruthy();
      const vecFeature = vecLayer?.getSource()?.getFeatures()[0];
      if (!vecFeature) {
        throw new Error('Expected active zone vector feature');
      }

      const styleFn = vecLayer?.getStyleFunction();
      expect(styleFn).toBeDefined();

      // View mode: zone fill + 2 exterior strokes + hole cutout fill + 2 hole dashed strokes = 6 styles
      const viewStyles = getStylesArray(styleFn?.(vecFeature, 1));
      expect(viewStyles.length).toBe(6);

      const viewResults = viewStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(vecFeature, s),
      );
      expect(viewResults.map((r) => r.geometryType)).toEqual([
        'Polygon',
        'LineString',
        'LineString',
        'Polygon',
        'LineString',
        'LineString',
      ]);
      for (const r of viewResults) {
        expect(r.isImageStyle).toBe(false);
        expect(r.builderTypes.length).toBeGreaterThan(0);
        expect(r.instructionCount).toBeGreaterThan(0);
      }

      // Edit mode: adds vertex handles MultiPoint = 7 styles
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();

      const editFeature = vecLayer?.getSource()?.getFeatures()[0];
      if (!editFeature) {
        throw new Error('Expected active zone vector feature in modify mode');
      }

      const editStyles = getStylesArray(styleFn?.(editFeature, 1));
      expect(editStyles.length).toBe(7);

      const editResults = editStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(editFeature, s),
      );
      // First 6 styles are vector outline/fill styles
      for (let i = 0; i < 6; i++) {
        expect(editResults[i].isImageStyle).toBe(false);
        expect(editResults[i].builderTypes.length).toBeGreaterThan(0);
        expect(editResults[i].instructionCount).toBeGreaterThan(0);
      }
      // 7th style is vertex handle image style
      expect(editResults[6].isImageStyle).toBe(true);
      expect(editResults[6].geometryType).toBe('MultiPoint');
      expect(editStyles[6].getImage()).toBeInstanceOf(CircleStyle);
    });

    it('should replay selected-ring highlight features through installed vector renderer on exterior and hole rings', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', polygonWithHoleCoords);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();

      const highlightLayer = Reflect.get(component, 'highlightLayer');
      if (!(highlightLayer instanceof VectorLayer)) {
        throw new Error('Expected highlightLayer to be an instance of VectorLayer');
      }
      const highlightSource = highlightLayer.getSource();
      if (!(highlightSource instanceof VectorSource)) {
        throw new Error('Expected highlightSource to be an instance of VectorSource');
      }

      const rawStyleFn = highlightLayer.getStyleFunction();
      const rawStyles = getStylesArray(rawStyleFn?.(new Feature(), 1));
      if (rawStyles.length === 0) {
        throw new Error('Expected highlight style array from style function');
      }
      const hlStyle = rawStyles[rawStyles.length - 1];

      // Exterior ring selection (index 0)
      component.selectedRingIndex.set(0);
      fixture.detectChanges();

      const hlFeatures0 = highlightSource.getFeatures();
      expect(hlFeatures0.length).toBe(1);
      const hlFeat0 = hlFeatures0[0];
      expect(hlFeat0.getGeometry()?.getType()).toBe('LineString');

      const res0 = verifyFeatureStyleWithInstalledRenderer(hlFeat0, hlStyle);
      expect(res0.geometryType).toBe('LineString');
      expect(res0.isImageStyle).toBe(false);
      expect(res0.builderTypes).toContain('LineString');
      expect(res0.instructionCount).toBeGreaterThan(0);

      // Hole ring selection (index 1)
      component.selectedRingIndex.set(1);
      fixture.detectChanges();

      const hlFeatures1 = highlightSource.getFeatures();
      expect(hlFeatures1.length).toBe(1);
      const hlFeat1 = hlFeatures1[0];
      expect(hlFeat1.getGeometry()?.getType()).toBe('LineString');

      const res1 = verifyFeatureStyleWithInstalledRenderer(hlFeat1, hlStyle);
      expect(res1.geometryType).toBe('LineString');
      expect(res1.isImageStyle).toBe(false);
      expect(res1.builderTypes).toContain('LineString');
      expect(res1.instructionCount).toBeGreaterThan(0);
    });
  });

  describe('Delta UX: MultiSelect Layer Controls, Hit Priority, and Hover Highlighting', () => {
    it('should render p-multiselect in .map-layer-controls-dock with touch target min-h-[49px] min-w-[49px]', () => {
      componentRef.setInput('showLayerControlsDock', true);
      fixture.detectChanges();

      const stack = fixture.nativeElement.querySelector('.map-controls-stack');
      expect(stack).toBeTruthy();
      expect(stack.classList.contains('top-2')).toBe(true);
      expect(stack.classList.contains('left-2')).toBe(true);
      expect(stack.classList.contains('z-20')).toBe(true);

      const dock = fixture.nativeElement.querySelector('.map-layer-controls-dock');
      expect(dock).toBeTruthy();

      const multiSelect = dock.querySelector('p-multiselect');
      expect(multiSelect).toBeTruthy();
      expect(multiSelect.classList.contains('min-h-[49px]')).toBe(true);
      expect(multiSelect.classList.contains('min-w-[49px]')).toBe(true);
    });

    it('should emit layer toggle events and update effective visibility when layers are toggled', () => {
      let boundaryToggled = false;
      let zonesToggled = false;
      let rowsToggled = false;
      component.boundaryLayerToggle.subscribe(() => {
        boundaryToggled = true;
      });
      component.zonesLayerToggle.subscribe(() => {
        zonesToggled = true;
      });
      component.rowsLayerToggle.subscribe(() => {
        rowsToggled = true;
      });

      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('showRowsLayer', true);
      fixture.detectChanges();

      expect(component.effectivePolygonVisibility()).toBe(true);
      expect(component.effectiveRowsVisibility()).toBe(true);

      // Deselect rows
      component.onSelectedLayersChange(['boundary', 'zones']);
      fixture.detectChanges();
      expect(rowsToggled).toBe(true);

      // Deselect all
      component.onSelectedLayersChange([]);
      fixture.detectChanges();
      expect(boundaryToggled).toBe(true);
      expect(zonesToggled).toBe(true);
    });

    it('should configure hoverHighlightLayer with multi-surface casing + #38bdf8 (3.5px) and no fill', () => {
      const hlLayer = component.getHoverHighlightLayer();
      expect(hlLayer).toBeTruthy();
      if (hlLayer) {
        expect(hlLayer.getZIndex()).toBe(100);

        const styleFn = hlLayer.getStyleFunction();
        expect(styleFn).toBeTruthy();
        const styles = getStylesArray(styleFn?.(new Feature(), 1));
        expect(styles.length).toBe(2);
        expect(styles[0]?.getStroke()?.getWidth()).toBe(6);
        const primaryStroke = styles[1]?.getStroke();
        expect(primaryStroke).toBeTruthy();
        expect(primaryStroke?.getColor()).toBe('#38bdf8');
        expect(primaryStroke?.getWidth()).toBe(3.5);
        expect(styles[1]?.getFill()).toBeNull();
      }
    });

    it('should keep MultiSelect disabled options hoverable for pTooltip and ignore clicks on disabled options', async () => {
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', false);
      componentRef.setInput('showRowsLayer', false);
      componentRef.setInput('isZoneToggleDisabled', true);
      componentRef.setInput('isRowToggleDisabled', true);
      componentRef.setInput(
        'zoneDisabledTooltip',
        'Vườn chưa có phân vùng, hãy tạo phân vùng trước',
      );
      componentRef.setInput(
        'rowDisabledTooltip',
        'Vườn chưa có luống cây, hãy tạo luống cây trước',
      );
      fixture.detectChanges();

      let zoneToggled = false;
      component.zonesLayerToggle.subscribe(() => {
        zoneToggled = true;
      });

      const msTrigger = fixture.nativeElement.querySelector(
        '[data-testid="map-layer-multiselect"] .p-multiselect-dropdown, [data-testid="map-layer-multiselect"]',
      );
      expect(msTrigger instanceof HTMLElement).toBe(true);
      if (msTrigger instanceof HTMLElement) {
        msTrigger.click();
      }
      fixture.detectChanges();
      await fixture.whenStable();

      const disabledItems = Array.from(
        document.querySelectorAll<HTMLElement>('.p-multiselect-option.p-disabled'),
      );
      expect(disabledItems.length).toBe(2);
      for (const li of disabledItems) {
        expect(li.classList.contains('!pointer-events-auto')).toBe(true);
        expect(li.classList.contains('!cursor-not-allowed')).toBe(true);
      }

      // Clicking disabled option must not toggle Zones layer
      disabledItems[0].click();
      fixture.detectChanges();
      expect(zoneToggled).toBe(false);

      // Hovering disabled item renders PrimeNG pTooltip text
      const disabledSpan = disabledItems[0].querySelector<HTMLElement>('span');
      expect(disabledSpan).toBeTruthy();
      disabledSpan?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 80));
      const tooltipEl = document.querySelector('.p-tooltip');
      expect(tooltipEl?.textContent).toContain('Vườn chưa có phân vùng, hãy tạo phân vùng trước');

      const msInput = fixture.nativeElement.querySelector('input#map-layer-multiselect');
      expect(msInput).toBeTruthy();
      expect(msInput?.getAttribute('name')).toBe('mapLayers');
      expect(msInput?.getAttribute('aria-labelledby')).toBe('map-layer-multiselect-label');
      expect(fixture.nativeElement.querySelector('#map-layer-multiselect-label')).toBeTruthy();
    });

    it('should render unified .panel-column in row entityType when showSidePanel is true and omit when false', () => {
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('showSidePanel', true);
      component.openPanel();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.panel-column')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.map-panel-toggle')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="map-panel-bridge-close-btn"]'),
      ).toBeTruthy();

      component.closePanel();
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[data-testid="map-panel-bridge-close-btn"]'),
      ).toBeNull();

      componentRef.setInput('showSidePanel', false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.panel-column')).toBeNull();
      expect(fixture.nativeElement.querySelector('.map-panel-toggle')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="map-panel-bridge-close-btn"]'),
      ).toBeNull();
    });

    it('should evaluate hit priority: Row > Zone > Boundary when multiple features overlap', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) throw new Error('Expected map instance');
      const map = mapCandidate;

      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const clickPixel = [100, 100];
      const toPt = (x: number, y: number): [number, number] => {
        const coord = toLonLat([origin[0] + x, origin[1] + y]);
        return [coord[0] ?? 0, coord[1] ?? 0];
      };

      // Set inputs first so effects populate sources cleanly
      const boundaryCoords = [
        [toPt(50, 50), toPt(200, 50), toPt(200, 200), toPt(50, 200), toPt(50, 50)],
      ];
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('showRowsLayer', true);
      componentRef.setInput('coordinates', boundaryCoords);
      componentRef.setInput('backgroundCoordinates', boundaryCoords);
      componentRef.setInput('completeZones', [
        {
          id: 'zone-42',
          orchardId: 'orchard-1',
          zoneName: 'Zone 42',
          zonePolygon: {
            type: 'Polygon',
            coordinates: [
              [toPt(80, 80), toPt(150, 80), toPt(150, 150), toPt(80, 150), toPt(80, 80)],
            ],
          },
          rowVersion: 'v1',
        },
      ]);
      componentRef.setInput('pageRows', [
        {
          id: 'row-99',
          zoneId: 'zone-42',
          rowName: 'Row 99',
          coordinates: [toPt(90, 100), toPt(110, 100)],
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      // Case A: Row layer visible & hit at [100, 100] (0px distance <= 8px) -> Priority 1: Row wins
      const topWithRow = component.findTopFeatureAtPixel(clickPixel);
      expect(topWithRow).toBeTruthy();
      expect(topWithRow?.type).toBe('row');
      expect(topWithRow?.id).toBe('row-99');

      // Case B: Row layer hidden -> Priority 2: Zone wins over Boundary
      componentRef.setInput('showRowsLayer', false);
      fixture.detectChanges();

      const topWithZone = component.findTopFeatureAtPixel(clickPixel);
      expect(topWithZone).toBeTruthy();
      expect(topWithZone?.type).toBe('zone');
      expect(topWithZone?.id).toBe('zone-42');

      // Case C: Zones layer hidden -> Priority 3: Fall-through to Boundary
      componentRef.setInput('showZonesLayer', false);
      fixture.detectChanges();

      const topWithBoundary = component.findTopFeatureAtPixel(clickPixel);
      expect(topWithBoundary).toBeTruthy();
      expect(topWithBoundary?.type).toBe('boundary');
    });

    it('should evaluate hit priority: Position > Row > Zone > Boundary and support position layer toggle + coordinate draft move', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) throw new Error('Expected map instance');
      const map = mapCandidate;

      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const clickPixel = [100, 100];
      const toPt = (x: number, y: number): [number, number] => {
        const coord = toLonLat([origin[0] + x, origin[1] + y]);
        return [coord[0] ?? 0, coord[1] ?? 0];
      };
      const pt = toPt(100, 100);

      componentRef.setInput('entityType', 'position');
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('showRowsLayer', true);
      componentRef.setInput('showPositionsLayer', true);
      componentRef.setInput('pageRows', [
        {
          id: 'row-99',
          zoneId: 'zone-42',
          rowName: 'Row 99',
          coordinates: [toPt(90, 100), toPt(110, 100)],
          rowVersion: 'v1',
        },
      ]);
      componentRef.setInput('positions', [
        {
          id: 'pos-7',
          positionCode: 7,
          hasPlant: false,
          coordinates: { longitude: pt[0], latitude: pt[1] },
          rowVersion: 'rv-7',
        },
      ]);
      fixture.detectChanges();

      const topHit = component.findTopFeatureAtPixel(clickPixel);
      expect(topHit?.type).toBe('position');
      expect(topHit?.id).toBe('pos-7');

      let posToggled = false;
      component.positionsLayerToggle.subscribe(() => {
        posToggled = true;
      });
      component.onSelectedLayersChange(['boundary', 'zones', 'rows']);
      expect(posToggled).toBe(true);

      const movedUpdates: [number, number][] = [];
      component.positionCoordinateDraftChange.subscribe(([lng, lat]) => {
        movedUpdates.push([lng, lat]);
      });
      componentRef.setInput('positionCoordinateDraft', {
        positionId: 'pos-7',
        positionCode: 7,
        coordinates: pt,
      });
      componentRef.setInput('isEditingPositionCoordinates', true);
      fixture.detectChanges();

      const nextCoord = [origin[0] + 125, origin[1] + 135];
      expect(component.positionController.handleMapClickMoveDraft(nextCoord)).toBe(true);
      expect(movedUpdates.length).toBe(1);
    });

    it('should fall through to boundary when click is inside a zone hole > 4px from edge', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) throw new Error('Expected map instance');
      const map = mapCandidate;

      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const clickPixel = [100, 100];
      const toPt = (x: number, y: number): [number, number] => {
        const coord = toLonLat([origin[0] + x, origin[1] + y]);
        return [coord[0] ?? 0, coord[1] ?? 0];
      };

      const boundaryCoords = [[toPt(0, 0), toPt(200, 0), toPt(200, 200), toPt(0, 200), toPt(0, 0)]];
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('showRowsLayer', false);
      componentRef.setInput('coordinates', boundaryCoords);
      componentRef.setInput('backgroundCoordinates', boundaryCoords);
      componentRef.setInput('completeZones', [
        {
          id: 'zone-hole-1',
          orchardId: 'orchard-1',
          zoneName: 'Zone Hole',
          zonePolygon: {
            type: 'Polygon',
            coordinates: [
              // Exterior ring
              [toPt(50, 50), toPt(150, 50), toPt(150, 150), toPt(50, 150), toPt(50, 50)],
              // Interior hole ring: [80, 80] to [120, 120]
              [toPt(80, 80), toPt(120, 80), toPt(120, 120), toPt(80, 120), toPt(80, 80)],
            ],
          },
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      // Click is at [100, 100]: inside hole ring, 20px from edge (> 4px).
      // Zone is NOT hit; falls through to Boundary enclosing [0, 0] to [200, 200].
      const topFeature = component.findTopFeatureAtPixel(clickPixel);
      expect(topFeature).toBeTruthy();
      expect(topFeature?.type).toBe('boundary');
    });

    it('should break ties for overlapping zones by smaller area first, then alphanumeric ID', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) throw new Error('Expected map instance');
      const map = mapCandidate;

      const origin = fromLonLat([106.0, 10.0]);
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord) => [
        coord[0] - origin[0],
        coord[1] - origin[1],
      ]);

      const clickPixel = [100, 100];
      const toPt = (x: number, y: number): [number, number] => {
        const coord = toLonLat([origin[0] + x, origin[1] + y]);
        return [coord[0] ?? 0, coord[1] ?? 0];
      };

      // Zone A (larger area: 100 x 100 = 10,000)
      // Zone B (smaller area: 20 x 20 = 400)
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('showRowsLayer', false);
      componentRef.setInput('completeZones', [
        {
          id: 'zone-large',
          orchardId: 'orchard-1',
          zoneName: 'Zone Large',
          zonePolygon: {
            type: 'Polygon',
            coordinates: [
              [toPt(50, 50), toPt(150, 50), toPt(150, 150), toPt(50, 150), toPt(50, 50)],
            ],
          },
          rowVersion: 'v1',
        },
        {
          id: 'zone-small',
          orchardId: 'orchard-1',
          zoneName: 'Zone Small',
          zonePolygon: {
            type: 'Polygon',
            coordinates: [
              [toPt(90, 90), toPt(110, 90), toPt(110, 110), toPt(90, 110), toPt(90, 90)],
            ],
          },
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      const winner = component.findTopFeatureAtPixel(clickPixel);
      expect(winner).toBeTruthy();
      expect(winner?.id).toBe('zone-small');
    });

    it('should suppress duplicate hover outlines and clean up highlight on pointerleave and movestart', () => {
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      const map = Reflect.get(component, 'mapInstance');
      if (!map) throw new Error('Expected map instance');

      const zoneGeom = new Polygon([
        [
          [106.68, 10.77],
          [106.7, 10.77],
          [106.7, 10.79],
          [106.68, 10.79],
          [106.68, 10.77],
        ],
      ]);

      // Same zone present in completeZonesSource AND vectorSource (duplicate representation)
      const featComplete = new Feature({ id: 'zone-dup', geometry: zoneGeom });
      const featVector = new Feature({ id: 'zone-dup', geometry: zoneGeom });

      const completeZonesSource = Reflect.get(component, 'completeZonesSource');
      completeZonesSource.addFeature(featComplete);
      const vectorSource = Reflect.get(component, 'vectorSource');
      vectorSource.addFeature(featVector);

      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('showZonesLayer', true);
      fixture.detectChanges();

      vi.spyOn(component, 'findTopFeatureAtPixel').mockReturnValue({
        type: 'zone',
        id: 'zone-dup',
        feature: featComplete,
      });

      // Simulate pointermove over feature
      const pointerEvent = { pixel: [100, 100], dragging: false };
      Reflect.get(component, 'handleMapPointerMove').call(component, pointerEvent);

      const hlSource = component.getHoverHighlightSource();
      expect(hlSource).toBeTruthy();
      // Exactly 1 outline feature in hover source (duplicate outline suppressed)
      expect(hlSource?.getFeatures().length).toBe(1);

      // Verify completeZonesLayer suppressed its own stroke during hover
      const completeLayer = component.getCompleteZonesLayer();
      const styleFn = completeLayer?.getStyleFunction();
      if (styleFn) {
        const renderedStyles = styleFn(featComplete, 1);
        const styles = Array.isArray(renderedStyles) ? renderedStyles : [renderedStyles];
        expect(styles.length).toBe(1);
        const firstStyle = styles[0];
        expect(firstStyle instanceof Style).toBe(true);
        if (firstStyle instanceof Style) {
          expect(firstStyle.getFill()).toBeTruthy();
          expect(firstStyle.getStroke()).toBeNull();
        }
      }

      // Movestart clears highlight
      map.dispatchEvent('movestart');
      expect(hlSource?.getFeatures().length).toBe(0);

      // Pointermove again
      Reflect.get(component, 'handleMapPointerMove').call(component, pointerEvent);
      expect(hlSource?.getFeatures().length).toBe(1);

      // Pointerleave on viewport clears highlight
      const viewportEl = map.getViewport();
      viewportEl.dispatchEvent(new Event('pointerleave'));
      expect(hlSource?.getFeatures().length).toBe(0);
    });

    it('should suppress inner hole duplicate strokes on underlying layer when hovered and preserve hole fill cue across Boundary and Zone layers', () => {
      const map = Reflect.get(component, 'mapInstance');
      if (!map) throw new Error('Expected map instance');

      const coordInsidePoly = [106.02, 10.02];
      const coordOutside = [105.0, 9.0];

      // Create a polygon with an exterior ring and a hole ring
      const polyWithHole = new Polygon([
        // Exterior
        [
          [106.0, 10.0],
          [106.2, 10.0],
          [106.2, 10.2],
          [106.0, 10.2],
          [106.0, 10.0],
        ],
        // Hole (inner ring)
        [
          [106.05, 10.05],
          [106.15, 10.05],
          [106.15, 10.15],
          [106.05, 10.15],
          [106.05, 10.05],
        ],
      ]);

      const hlSource = Reflect.get(component, 'hoverHighlightSource');
      expect(hlSource).toBeTruthy();

      // 1. BOUNDARY LAYER LIFECYCLE (vectorLayer)
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showBoundaryLayer', true);
      componentRef.setInput('showZonesLayer', false);
      componentRef.setInput('showRowsLayer', false);
      fixture.detectChanges();

      const boundaryFeature = new Feature({
        id: 'boundary-feat',
        geometry: polyWithHole,
      });
      const vectorSource = Reflect.get(component, 'vectorSource');
      vectorSource.clear();
      vectorSource.addFeature(boundaryFeature);

      const vectorLayer = Reflect.get(component, 'vectorLayer');
      expect(vectorLayer).toBeTruthy();
      const styleFnBoundary = vectorLayer.getStyleFunction();
      expect(styleFnBoundary).toBeTruthy();
      if (typeof styleFnBoundary !== 'function') {
        throw new Error('styleFnBoundary is not a function');
      }

      // 1.A. Unhovered: pointer outside geometry
      const getCoordSpy = vi.spyOn(map, 'getCoordinateFromPixel').mockReturnValue(coordOutside);
      component.handleMapPointerMove({ pixel: [0, 0] });
      expect(component['currentHoverWinner']).toBeNull();
      expect(hlSource.getFeatures().length).toBe(0);

      const unhoveredStylesB = styleFnBoundary(boundaryFeature, 1);
      const unhoveredArrB = Array.isArray(unhoveredStylesB) ? unhoveredStylesB : [unhoveredStylesB];
      const hasHoleStrokeUnhoveredB = unhoveredArrB.some(
        (s: unknown) =>
          s instanceof Style && s.getStroke() !== null && s.getStroke()?.getLineDash() !== null,
      );
      expect(hasHoleStrokeUnhoveredB).toBe(true);

      // 1.B. Hover-in: pointer over solid boundary geometry (outside hole)
      getCoordSpy.mockReturnValue(coordInsidePoly);
      component.handleMapPointerMove({ pixel: [100, 100] });

      expect(component['currentHoverWinner']).toBeTruthy();
      expect(component['currentHoverWinner']?.type).toBe('boundary');
      expect(hlSource.getFeatures().length).toBe(1);

      const hoveredStylesB = styleFnBoundary(boundaryFeature, 1);
      const hoveredArrB = Array.isArray(hoveredStylesB) ? hoveredStylesB : [hoveredStylesB];

      // Hole fill cue MUST remain present (satellite cutout rgba(15, 23, 42, 0.65))
      const hasHoleFillB = hoveredArrB.some(
        (s: unknown) => s instanceof Style && s.getFill()?.getColor() === 'rgba(15, 23, 42, 0.65)',
      );
      expect(hasHoleFillB).toBe(true);

      // Strokes on vectorLayer suppressed to prevent duplicate outline with hover layer
      const hasAnyStrokeHoveredB = hoveredArrB.some(
        (s: unknown) => s instanceof Style && s.getStroke() !== null,
      );
      expect(hasAnyStrokeHoveredB).toBe(false);

      // 1.C. Hover-out: pointer moves outside
      getCoordSpy.mockReturnValue(coordOutside);
      component.handleMapPointerMove({ pixel: [0, 0] });

      expect(component['currentHoverWinner']).toBeNull();
      expect(hlSource.getFeatures().length).toBe(0);

      const restoredStylesB = styleFnBoundary(boundaryFeature, 1);
      const restoredArrB = Array.isArray(restoredStylesB) ? restoredStylesB : [restoredStylesB];
      const hasHoleStrokeRestoredB = restoredArrB.some(
        (s: unknown) =>
          s instanceof Style && s.getStroke() !== null && s.getStroke()?.getLineDash() !== null,
      );
      expect(hasHoleStrokeRestoredB).toBe(true);

      // 2. ZONE LAYER LIFECYCLE (completeZonesLayer)
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showBoundaryLayer', false);
      componentRef.setInput('showZonesLayer', true);
      fixture.detectChanges();

      const zoneFeature = new Feature({
        id: 'zone-with-hole',
        geometry: polyWithHole.clone(),
      });
      const completeZonesSource = Reflect.get(component, 'completeZonesSource');
      completeZonesSource.clear();
      completeZonesSource.addFeature(zoneFeature);

      const completeZonesLayer = Reflect.get(component, 'completeZonesLayer');
      expect(completeZonesLayer).toBeTruthy();
      const styleFnZone = completeZonesLayer.getStyleFunction();
      expect(styleFnZone).toBeTruthy();
      if (typeof styleFnZone !== 'function') {
        throw new Error('styleFnZone is not a function');
      }

      // 2.A. Hover-in on zone
      getCoordSpy.mockReturnValue(coordInsidePoly);
      component.handleMapPointerMove({ pixel: [100, 100] });

      expect(component['currentHoverWinner']).toBeTruthy();
      expect(component['currentHoverWinner']?.type).toBe('zone');
      expect(component['currentHoverWinner']?.id).toBe('zone-with-hole');
      expect(hlSource.getFeatures().length).toBe(1);

      const hoveredStylesZ = styleFnZone(zoneFeature, 1);
      const hoveredArrZ = Array.isArray(hoveredStylesZ) ? hoveredStylesZ : [hoveredStylesZ];

      // Hole fill cue preserved (satellite cutout rgba(15, 23, 42, 0.65))
      const hasHoleFillZ = hoveredArrZ.some(
        (s: unknown) => s instanceof Style && s.getFill()?.getColor() === 'rgba(15, 23, 42, 0.65)',
      );
      expect(hasHoleFillZ).toBe(true);

      // Strokes on completeZonesLayer suppressed
      const hasAnyStrokeHoveredZ = hoveredArrZ.some(
        (s: unknown) => s instanceof Style && s.getStroke() !== null,
      );
      expect(hasAnyStrokeHoveredZ).toBe(false);

      // 2.B. Hover-out from zone
      getCoordSpy.mockReturnValue(coordOutside);
      component.handleMapPointerMove({ pixel: [0, 0] });

      expect(component['currentHoverWinner']).toBeNull();
      expect(hlSource.getFeatures().length).toBe(0);

      const restoredStylesZ = styleFnZone(zoneFeature, 1);
      const restoredArrZ = Array.isArray(restoredStylesZ) ? restoredStylesZ : [restoredStylesZ];
      const hasHoleStrokeRestoredZ = restoredArrZ.some(
        (s: unknown) =>
          s instanceof Style && s.getStroke() !== null && s.getStroke()?.getLineDash() !== null,
      );
      expect(hasHoleStrokeRestoredZ).toBe(true);
    });

    it('should emit boundarySelect on map click when Boundary is the top feature', () => {
      let boundarySelected = false;
      component.boundarySelect.subscribe(() => {
        boundarySelected = true;
      });

      const boundaryFeat = new Feature({
        id: 'boundary-hit',
        geometry: new Polygon([
          [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
          ],
        ]),
      });

      vi.spyOn(component, 'findTopFeatureAtPixel').mockReturnValue({
        type: 'boundary',
        feature: boundaryFeat,
      });

      const map = Reflect.get(component, 'mapInstance');
      map?.dispatchEvent({
        type: 'singleclick',
        pixel: [50, 50],
        coordinate: [5, 5],
      });

      expect(boundarySelected).toBe(true);
    });
  });

  describe('R58 Visual & Functional Repairs', () => {
    it('should not mark userHasInteracted on programmatic movestart and should auto-fit once map getSize() and geometry are ready', () => {
      const map = Reflect.get(component, 'mapInstance');
      if (!(map instanceof Map)) {
        throw new Error('Expected mapInstance to be an instance of Map');
      }
      const view = map.getView();
      const fitSpy = vi.spyOn(view, 'fit');
      const container = fixture.nativeElement.querySelector('.map-viewport');
      if (container) {
        Object.defineProperty(container, 'clientWidth', { configurable: true, value: 800 });
        Object.defineProperty(container, 'clientHeight', { configurable: true, value: 600 });
      }

      const getSizeSpy = vi.spyOn(map, 'getSize').mockReturnValue([0, 0]);
      vi.spyOn(map, 'updateSize').mockImplementation(() => undefined);

      componentRef.setInput('contextEpoch', 10);
      componentRef.setInput('isDataReady', true);
      componentRef.setInput('initialFitCoordinates', null);
      componentRef.setInput('coordinates', []);
      fixture.detectChanges();

      // Zero getSize() must prevent premature fit and must not lock lastFittedEpoch
      expect(fitSpy).not.toHaveBeenCalled();
      expect(Reflect.get(component, 'lastFittedEpoch')).toBeNull();

      // Non-interacting movestart must NOT block subsequent authoritative auto-fit
      vi.spyOn(view, 'getInteracting').mockReturnValue(false);
      map.dispatchEvent('movestart');
      expect(Reflect.get(component, 'userHasInteracted')).toBe(false);

      // Once positive getSize() and geometry arrive in the same epoch, fit effect triggers automatically
      getSizeSpy.mockReturnValue([800, 600]);
      componentRef.setInput('initialFitCoordinates', validPolygonCoords);
      fixture.detectChanges();

      expect(fitSpy).toHaveBeenCalledTimes(1);
      expect(Reflect.get(component, 'lastFittedEpoch')).toBe(10);

      // Interacting movestart DOES mark userHasInteracted
      vi.spyOn(view, 'getInteracting').mockReturnValue(true);
      map.dispatchEvent('movestart');
      expect(Reflect.get(component, 'userHasInteracted')).toBe(true);
    });

    it('should reset selectedRingIndex on selectedZoneId change and clamp to 0 when coordinates ring count shrinks', () => {
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('selectedZoneId', 'zone-1');
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      component.selectedRingIndex.set(1);
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(1);

      // Switching selectedZoneId must reset selectedRingIndex to 0
      componentRef.setInput('selectedZoneId', 'zone-2');
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(0);

      // Shrinking coordinates below selectedRingIndex must clamp back to 0
      component.selectedRingIndex.set(1);
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(1);

      componentRef.setInput('coordinates', [validPolygonCoords[0]]);
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(0);
    });

    it('should not render ring selection controls when ringCount is <= 1', () => {
      // 0 rings
      componentRef.setInput('coordinates', []);
      component.openPanel();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.panel-column [role="group"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="ring-select-btn-0"]')).toBeNull();

      // 1 ring (exterior only)
      componentRef.setInput('coordinates', [validPolygonCoords[0]]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.panel-column [role="group"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="ring-select-btn-0"]')).toBeNull();
    });

    it('should render accessible native button group for ring selection when ringCount > 1', async () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('readOnly', false);
      component.selectedRingIndex.set(0);
      component.openPanel();
      fixture.detectChanges();
      await fixture.whenStable();

      const groupEl = fixture.nativeElement.querySelector('[role="group"]');
      expect(groupEl).toBeTruthy();
      expect(groupEl?.getAttribute('aria-label')).toBeTruthy();

      const btn0 = fixture.nativeElement.querySelector('[data-testid="ring-select-btn-0"]');
      const btn1 = fixture.nativeElement.querySelector('[data-testid="ring-select-btn-1"]');
      expect(btn0).toBeTruthy();
      expect(btn1).toBeTruthy();

      expect(btn0?.getAttribute('aria-pressed')).toBe('true');
      expect(btn1?.getAttribute('aria-pressed')).toBe('false');

      // Exterior ring selected -> Delete Hole button not visible
      expect(fixture.nativeElement.querySelector('[data-testid="delete-hole-btn"]')).toBeNull();

      // Switch to hole ring
      btn1?.click();
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(1);
      expect(btn0?.getAttribute('aria-pressed')).toBe('false');
      expect(btn1?.getAttribute('aria-pressed')).toBe('true');

      // Delete Hole button now visible
      const deleteBtn = fixture.nativeElement.querySelector('[data-testid="delete-hole-btn"]');
      expect(deleteBtn).toBeTruthy();
    });

    it('should support native keyboard focus navigation and activation on ring buttons', async () => {
      componentRef.setInput('coordinates', validPolygonCoords);
      component.openPanel();
      fixture.detectChanges();

      const btn0: HTMLButtonElement | null = fixture.nativeElement.querySelector(
        '[data-testid="ring-select-btn-0"]',
      );
      const btn1: HTMLButtonElement | null = fixture.nativeElement.querySelector(
        '[data-testid="ring-select-btn-1"]',
      );
      expect(btn0).toBeTruthy();
      expect(btn1).toBeTruthy();

      // Native buttons must be naturally focusable with tabIndex === 0
      expect(btn0?.tabIndex).toBe(0);
      expect(btn1?.tabIndex).toBe(0);

      btn0?.focus();
      expect(document.activeElement).toBe(btn0);

      // Use userEvent.tab() to navigate to next ring button
      await userEvent.tab();
      expect(document.activeElement).toBe(btn1);

      // Press Enter to activate ring button 1
      await userEvent.keyboard('{Enter}');
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(1);

      // Tab back with Shift+Tab and press Space to activate ring button 0
      await userEvent.tab({ shift: true });
      expect(document.activeElement).toBe(btn0);

      await userEvent.keyboard(' ');
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(0);
    });

    it('NAV58 should preserve real row priority near a multi-ring exterior edge in view mode', () => {
      const mapCandidate = Reflect.get(component, 'mapInstance');
      if (!(mapCandidate instanceof Map)) throw new Error('Expected map');
      const map = mapCandidate;
      const origin = fromLonLat([106, 10]);
      const toPt = (x: number, y: number): [number, number] => {
        const p = toLonLat([origin[0] + x, origin[1] + y]);
        return [p[0], p[1]];
      };
      vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px: number[]) => [
        origin[0] + px[0],
        origin[1] + px[1],
      ]);
      vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((p: number[]) => [
        p[0] - origin[0],
        p[1] - origin[1],
      ]);
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('readOnly', true);
      componentRef.setInput('coordinates', [
        [toPt(0, 0), toPt(200, 0), toPt(200, 200), toPt(0, 200), toPt(0, 0)],
        [toPt(80, 80), toPt(120, 80), toPt(120, 120), toPt(80, 120), toPt(80, 80)],
      ]);
      componentRef.setInput('showRowsLayer', true);
      componentRef.setInput('pageRows', [
        {
          id: 'nav-row',
          zoneId: 'nav-zone',
          rowName: 'Row',
          coordinates: [toPt(5, 40), toPt(5, 80)],
          rowVersion: 'v1',
        },
      ]);
      component.mode.set('view');
      fixture.detectChanges();
      map.getView().setResolution(1);
      const pixel = [5, 60];
      const hit = component.findTopFeatureAtPixel(pixel);
      expect(hit?.type).toBe('row');
      expect(hit?.id).toBe('nav-row');
      const selected = vi.fn();
      component.rowSelect.subscribe(selected);
      const evt = new MapBrowserEvent('singleclick', map, new PointerEvent('pointerdown'));
      evt.coordinate = [origin[0] + 5, origin[1] + 60];
      evt.pixel = pixel;
      map.dispatchEvent(evt);
      fixture.detectChanges();
      expect(selected).toHaveBeenCalledWith('nav-row');
    });

    it('should select ring and highlight amber on map singleclick in view and modify modes with exact geometry and table sync', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      component.mode.set('view');
      component.openPanel();
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      map.getView().setResolution(1);
      const holeCoord = fromLonLat([106.69, 10.78]); // Inside interior hole ring
      const extCoord = fromLonLat([106.6805, 10.7705]); // Inside exterior ring, outside hole

      // 1. Single click inside hole in view mode
      const browserEvent = new PointerEvent('pointerdown');
      const holeClickEvent = new MapBrowserEvent('singleclick', map, browserEvent);
      holeClickEvent.coordinate = holeCoord;
      holeClickEvent.pixel = [100, 100];
      map.dispatchEvent(holeClickEvent);
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(1);
      expect(component.isPanelOpen()).toBe(true);
      expect(component.currentRingVertices()).toEqual(validPolygonCoords[1]);
      expect(component.displayRingVertices()).toEqual(validPolygonCoords[1].slice(0, 4));

      const highlightSource = Reflect.get(component, 'highlightSource');
      const highlightFeatures = highlightSource.getFeatures();
      expect(highlightFeatures.length).toBe(1);
      const geom1 = highlightFeatures[0].getGeometry();
      expect(geom1 instanceof LineString).toBe(true);
      if (geom1 instanceof LineString) {
        const expectedHoleCoords = validPolygonCoords[1].map((pt) => fromLonLat(pt));
        expect(geom1.getCoordinates()).toEqual(expectedHoleCoords);
      }

      // 2. Single click on exterior in view mode
      const extClickEvent = new MapBrowserEvent('singleclick', map, browserEvent);
      extClickEvent.coordinate = extCoord;
      extClickEvent.pixel = [20, 20];
      map.dispatchEvent(extClickEvent);
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(0);
      expect(component.currentRingVertices()).toEqual(validPolygonCoords[0]);
      expect(component.displayRingVertices()).toEqual(validPolygonCoords[0].slice(0, 4));
      const geom0 = highlightSource.getFeatures()[0]?.getGeometry();
      expect(geom0 instanceof LineString).toBe(true);
      if (geom0 instanceof LineString) {
        const expectedExtCoords = validPolygonCoords[0].map((pt) => fromLonLat(pt));
        expect(geom0.getCoordinates()).toEqual(expectedExtCoords);
      }

      // 3. Single click inside hole in modify mode (preserves current entity context)
      component.mode.set('modify');
      fixture.detectChanges();

      map.dispatchEvent(holeClickEvent);
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(1);
      expect(component.currentRingVertices()).toEqual(validPolygonCoords[1]);
      expect(component.displayRingVertices()).toEqual(validPolygonCoords[1].slice(0, 4));
    });

    it('should support readOnly inspection of multi-ring polygons without vertex modification actions', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('readOnly', true);
      component.openPanel();
      fixture.detectChanges();

      // Exterior ring selected by default
      expect(component.selectedRingIndex()).toBe(0);
      expect(fixture.nativeElement.querySelector('[data-testid="delete-hole-btn"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="ring-select-btn-0"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="ring-select-btn-1"]')).toBeTruthy();

      // Inspect hole ring (read-only mode)
      component.onRingSelectChange(1);
      fixture.detectChanges();

      expect(component.selectedRingIndex()).toBe(1);
      expect(component.currentRingVertices()).toEqual(validPolygonCoords[1]);
      expect(component.displayRingVertices()).toEqual(validPolygonCoords[1].slice(0, 4));

      // In readOnly mode, Delete Hole button must NOT be present
      expect(fixture.nativeElement.querySelector('[data-testid="delete-hole-btn"]')).toBeNull();

      // Calling deleteSelectedHole in readOnly mode is a safe no-op
      const coordsChangeSpy = vi.fn();
      component.coordinatesChange.subscribe(coordsChangeSpy);
      component.deleteSelectedHole();
      expect(coordsChangeSpy).not.toHaveBeenCalled();
      expect(component.selectedRingIndex()).toBe(1);
    });

    it('should delete selected hole ring, update coordinates, reset selectedRingIndex to 0 and remove delete button', () => {
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('coordinates', validPolygonCoords);
      componentRef.setInput('readOnly', false);
      component.openPanel();
      fixture.detectChanges();

      component.onRingSelectChange(1);
      fixture.detectChanges();
      expect(component.selectedRingIndex()).toBe(1);

      const deleteBtn = fixture.nativeElement.querySelector('[data-testid="delete-hole-btn"]');
      expect(deleteBtn).toBeTruthy();

      const coordsChangeSpy = vi.fn();
      component.coordinatesChange.subscribe(coordsChangeSpy);

      if (deleteBtn instanceof HTMLButtonElement) {
        deleteBtn.click();
        fixture.detectChanges();
      }

      expect(coordsChangeSpy).toHaveBeenCalledWith([validPolygonCoords[0]]);
      expect(component.selectedRingIndex()).toBe(0);
    });
  });

  describe('R61 Map Panel Transitions and Legend Positioning', () => {
    let originalViewportWidth: number;
    let originalViewportHeight: number;
    let originalScrollX: number;
    let originalScrollY: number;

    beforeEach(() => {
      originalViewportWidth = window.innerWidth;
      originalViewportHeight = window.innerHeight;
      originalScrollX = window.scrollX;
      originalScrollY = window.scrollY;
    });

    afterEach(async () => {
      await page.viewport(originalViewportWidth, originalViewportHeight);
      window.scrollTo(originalScrollX, originalScrollY);
    });

    /**
     * Asserts that two bounding rectangles are disjoint (do not intersect along any axis).
     *
     * @param {DOMRect} a - First DOMRect.
     * @param {DOMRect} b - Second DOMRect.
     * @returns {boolean} True if disjoint.
     */
    const isDisjoint = (a: DOMRect, b: DOMRect): boolean => {
      return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
    };

    interface TransitionGeometrySample {
      readonly timestamp: number;
      readonly docScrollHeight: number;
      readonly docClientHeight: number;
      readonly panelWidth: number;
      readonly panelOpacity: number;
      readonly mapHeight: number;
    }

    interface FaithfulShell {
      readonly layoutContainer: HTMLElement;
      readonly cleanup: () => void;
    }

    /**
     * Mounts component host into faithful shell ancestor chain matching app-layout and workspace.
     *
     * @param {HTMLElement} hostEl - Host element.
     * @returns {FaithfulShell} Shell and cleanup function.
     */
    const mountFaithfulShell = (hostEl: HTMLElement): FaithfulShell => {
      const originalHostStyle = hostEl.style.cssText;
      const originalParent = hostEl.parentElement;
      const originalNextSibling = hostEl.nextSibling;

      const layoutContainer = document.createElement('div');
      layoutContainer.className =
        'layout-container min-h-screen flex bg-surface-50 dark:bg-surface-950 text-color';
      layoutContainer.style.cssText =
        'min-height: 897px; display: flex; width: 100%; box-sizing: border-box;';

      const layoutMain = document.createElement('div');
      layoutMain.className = 'layout-main flex-1 flex flex-col min-w-0';
      layoutMain.style.cssText =
        'flex: 1 1 0%; display: flex; flex-direction: column; min-width: 0; box-sizing: border-box;';

      const topbar = document.createElement('header');
      topbar.className =
        'layout-header layout-topbar sticky top-0 z-20 shrink-0 border-b border-surface bg-surface-0';
      topbar.style.cssText = 'height: 70px; flex-shrink: 0; box-sizing: border-box;';

      const layoutContent = document.createElement('main');
      layoutContent.className = 'layout-content flex-1 p-3 sm:p-4 md:p-6 overflow-y-auto';
      layoutContent.style.cssText =
        'flex: 1 1 0%; padding: 24px; overflow-y: auto; box-sizing: border-box;';

      const workspaceHost = document.createElement('div');
      workspaceHost.className = 'app-orchard-map-workspace';
      workspaceHost.style.cssText =
        'height: 100%; display: flex; flex-direction: column; flex: 1 1 0%; box-sizing: border-box;';

      const workspaceContainer = document.createElement('div');
      workspaceContainer.className =
        'workspace-container isolate flex flex-col w-full h-full min-h-full flex-1 box-border p-2 sm:p-4';
      workspaceContainer.style.cssText =
        'display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 100%; flex: 1 1 0%; padding: 16px; box-sizing: border-box;';

      const workspaceMapSection = document.createElement('div');
      workspaceMapSection.className =
        'workspace-map-section flex flex-col w-full gap-4 flex-1 min-h-0 lg:flex-row lg:items-stretch lg:h-full';
      workspaceMapSection.style.cssText =
        'display: flex; flex-direction: row; align-items: stretch; height: 100%; width: 100%; min-height: 0; flex: 1 1 0%; gap: 16px; box-sizing: border-box;';

      const workspaceMapViewport = document.createElement('div');
      workspaceMapViewport.className =
        'workspace-map-viewport relative flex flex-col flex-1 lg:min-h-[650px] lg:h-full min-w-0 w-full min-h-[520px] h-auto';
      workspaceMapViewport.style.cssText =
        'position: relative; display: flex; flex-direction: column; flex: 1 1 0%; min-height: 650px; height: 100%; min-width: 0; width: 100%; box-sizing: border-box;';

      layoutContainer.appendChild(layoutMain);
      layoutMain.appendChild(topbar);
      layoutMain.appendChild(layoutContent);
      layoutContent.appendChild(workspaceHost);
      workspaceHost.appendChild(workspaceContainer);
      workspaceContainer.appendChild(workspaceMapSection);
      workspaceMapSection.appendChild(workspaceMapViewport);
      workspaceMapViewport.appendChild(hostEl);

      document.body.appendChild(layoutContainer);
      hostEl.style.cssText = ''; // Allow native host bindings to govern sizing

      // Mount faithful workspace presenter & action footer into panel slots to reflect true production payload
      const panelCol = hostEl.querySelector('.panel-column');
      const panelBody = hostEl.querySelector('.panel-body');
      let mockPresenter: HTMLElement | null = null;
      let mockFooter: HTMLElement | null = null;
      if (panelBody && panelCol) {
        mockPresenter = document.createElement('div');
        mockPresenter.setAttribute('editor-body', '');
        mockPresenter.className = 'flex flex-col gap-3 p-3 text-sm';
        mockPresenter.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-muted-color">Trạng thái</span>
            <span class="p-tag p-tag-success">Đã cấu hình</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 border border-surface rounded">
              <span class="text-muted-color block">Tổng số đỉnh</span>
              <span class="font-semibold text-sm block">35</span>
            </div>
            <div class="p-2 border border-surface rounded">
              <span class="text-muted-color block">Vùng loại trừ</span>
              <span class="font-semibold text-sm block">1</span>
            </div>
          </div>
          <div class="p-message p-message-info w-full shrink-0">
            <div class="flex items-center gap-2 text-xs">
              <span class="font-semibold">Chưa cấu hình ranh giới:</span>
              <span>Nhấp và kéo trên bản đồ hoặc thêm các đỉnh vào bảng bên dưới để cấu hình ranh giới.</span>
            </div>
          </div>
        `;
        panelBody.insertBefore(mockPresenter, panelBody.firstChild);

        mockFooter = document.createElement('div');
        mockFooter.setAttribute('editor-footer', '');
        mockFooter.className = 'p-3 border-t border-surface flex flex-wrap gap-2 shrink-0';
        mockFooter.innerHTML = `
          <button type="button" class="min-h-[49px] min-w-[49px] px-3.5 flex items-center justify-center gap-1.5 p-button p-button-secondary">
            <span>Chỉnh sửa ranh giới</span>
          </button>
          <button type="button" class="min-h-[49px] min-w-[49px] px-3.5 flex items-center justify-center gap-1.5 p-button p-button-primary">
            <span>Tạo vùng từ ranh giới</span>
          </button>
        `;
        const innerContainer = panelCol.querySelector('.panel-inner') ?? panelCol;
        innerContainer.appendChild(mockFooter);
      }

      const cleanup = () => {
        mockPresenter?.remove();
        mockFooter?.remove();
        layoutContainer.remove();
        if (originalParent) {
          if (originalNextSibling) {
            originalParent.insertBefore(hostEl, originalNextSibling);
          } else {
            originalParent.appendChild(hostEl);
          }
        }
        hostEl.style.cssText = originalHostStyle;
      };

      return { layoutContainer, cleanup };
    };

    /**
     * Samples DOM geometry during CSS transitions using native requestAnimationFrame until settled.
     * Arms sampling immediately prior to native interaction.
     *
     * @param {HTMLElement} panelEl - Side panel element.
     * @param {HTMLElement} mapEl - Map column element.
     * @param {number} [maxDurationMs=800] - Maximum sampling duration in ms.
     * @returns {{ samples: TransitionGeometrySample[]; settled: Promise<TransitionGeometrySample[]> }} Sampling controller.
     */
    const sampleTransitionsUntilSettled = (
      panelEl: HTMLElement,
      mapEl: HTMLElement,
      maxDurationMs = 800,
    ): {
      samples: TransitionGeometrySample[];
      settled: Promise<TransitionGeometrySample[]>;
    } => {
      const samples: TransitionGeometrySample[] = [];
      const start = performance.now();
      let lastWidth = -1;
      let lastOpacity = -1;
      let stableFrames = 0;
      let widthTransitionEnded = false;
      let opacityTransitionEnded = false;

      const onTransitionEnd = (e: TransitionEvent) => {
        if (e.target === panelEl) {
          if (e.propertyName === 'width' || e.propertyName === 'max-width') {
            widthTransitionEnded = true;
          }
          if (e.propertyName === 'opacity') {
            opacityTransitionEnded = true;
          }
        }
      };
      panelEl.addEventListener('transitionend', onTransitionEnd);

      const settled = new Promise<TransitionGeometrySample[]>((resolve) => {
        const step = (now: number) => {
          const docEl = document.documentElement;
          const panelRect = panelEl.getBoundingClientRect();
          const mapRect = mapEl.getBoundingClientRect();
          const panelStyle = getComputedStyle(panelEl);
          const currentWidth = panelRect.width;
          const currentOpacity = parseFloat(panelStyle.opacity) || 0;

          samples.push({
            timestamp: now - start,
            docScrollHeight: docEl.scrollHeight,
            docClientHeight: docEl.clientHeight,
            panelWidth: currentWidth,
            panelOpacity: currentOpacity,
            mapHeight: mapRect.height,
          });

          if (
            samples.length > 5 &&
            Math.abs(currentWidth - lastWidth) < 0.5 &&
            Math.abs(currentOpacity - lastOpacity) < 0.01
          ) {
            stableFrames++;
          } else {
            stableFrames = 0;
          }

          lastWidth = currentWidth;
          lastOpacity = currentOpacity;

          const elapsed = now - start;
          const isTimedOut = elapsed >= maxDurationMs;
          // Settled if both width and opacity completed transitions and stabilized, or hard bounded deadline reached
          const isSettled =
            (widthTransitionEnded && opacityTransitionEnded && stableFrames >= 2) ||
            (isTimedOut && stableFrames >= 2) ||
            elapsed >= maxDurationMs + 200; // Hard bounded stop: prevents indefinite RAF loop

          if (isSettled) {
            panelEl.removeEventListener('transitionend', onTransitionEnd);
            resolve(samples);
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      });

      return { samples, settled };
    };

    it('should eliminate transient document overflow and map height jumps during panel open/close transitions on desktop 1920x897', async () => {
      await page.viewport(1920, 897);
      const hostEl: HTMLElement = fixture.nativeElement;
      const shell = mountFaithfulShell(hostEl);

      try {
        if (component.isTilesEnabled()) {
          component.toggleTiles();
        }
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('coordinates', validPolygonCoords);
        component.closePanel();
        fixture.detectChanges();
        await fixture.whenStable();

        const mapCol = hostEl.querySelector('.map-column');
        const panelCol = hostEl.querySelector('.panel-column');
        const zoomInBtn = component.zoomInBtn()?.nativeElement;
        if (
          !(mapCol instanceof HTMLElement) ||
          !(panelCol instanceof HTMLElement) ||
          !(zoomInBtn instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected desktop layout elements');
        }
        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
        expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();

        // Baseline before open
        const baselineDocScrollH = document.documentElement.scrollHeight;
        const baselineDocClientH = document.documentElement.clientHeight;
        expect(baselineDocScrollH).toBeLessThanOrEqual(baselineDocClientH + 1);

        const baselineMapH = mapCol.getBoundingClientRect().height;
        expect(baselineMapH).toBeGreaterThan(600);

        // Arm RAF sampler BEFORE opening panel
        const openRun = sampleTransitionsUntilSettled(panelCol, mapCol, 2000);
        component.openPanel();
        fixture.detectChanges();
        const openSamples = await openRun.settled;
        expect(openSamples.length).toBeGreaterThan(5);

        // Each sampled transition state must keep the document and map at their baseline heights.
        for (const s of openSamples) {
          expect(
            s.docScrollHeight,
            `open frame at ${Math.round(s.timestamp)}ms docScrollHeight`,
          ).toBeLessThanOrEqual(s.docClientHeight + 1);
          expect(
            Math.abs(s.mapHeight - baselineMapH),
            `open frame at ${Math.round(s.timestamp)}ms mapHeight jump`,
          ).toBeLessThanOrEqual(2);
        }

        // Verify intermediate frames captured the 300ms CSS width AND opacity transition in opening direction
        const intermediateOpen = openSamples.filter(
          (s) =>
            s.panelWidth > 15 &&
            s.panelWidth < 400 &&
            s.panelOpacity > 0.05 &&
            s.panelOpacity < 0.95,
        );
        expect(intermediateOpen.length).toBeGreaterThan(0);
        expect(openSamples[0].panelWidth).toBeLessThan(
          openSamples[openSamples.length - 1].panelWidth,
        );
        expect(openSamples[openSamples.length - 1].panelWidth).toBeGreaterThanOrEqual(418);
        expect(openSamples[openSamples.length - 1].panelOpacity).toBeCloseTo(1, 1);

        const bridgeCloseBtn = hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]');
        if (!(bridgeCloseBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected circular bridge close button while panel is open');
        }

        // Now close the panel via the bridge button and verify the closing transition
        const closeRun = sampleTransitionsUntilSettled(panelCol, mapCol, 2000);
        await userEvent.click(bridgeCloseBtn);
        const closeSamples = await closeRun.settled;

        for (const s of closeSamples) {
          expect(
            s.docScrollHeight,
            `close frame at ${Math.round(s.timestamp)}ms docScrollHeight`,
          ).toBeLessThanOrEqual(s.docClientHeight + 1);
          expect(
            Math.abs(s.mapHeight - baselineMapH),
            `close frame at ${Math.round(s.timestamp)}ms mapHeight jump`,
          ).toBeLessThanOrEqual(2);
        }

        // Verify intermediate closing frames captured transition in closing direction
        const intermediateClose = closeSamples.filter(
          (s) =>
            s.panelWidth > 15 &&
            s.panelWidth < 400 &&
            s.panelOpacity > 0.05 &&
            s.panelOpacity < 0.95,
        );
        expect(intermediateClose.length).toBeGreaterThan(0);
        expect(closeSamples[0].panelWidth).toBeGreaterThan(
          closeSamples[closeSamples.length - 1].panelWidth,
        );
        expect(closeSamples[closeSamples.length - 1].panelWidth).toBeLessThanOrEqual(1);
        expect(closeSamples[closeSamples.length - 1].panelOpacity).toBeLessThanOrEqual(0.05);

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.isPanelOpen()).toBe(false);
        expect(component.isPanelCollapsed()).toBe(true);
        expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
        expect(document.activeElement).toBe(zoomInBtn);
      } finally {
        shell.cleanup();
      }
    });

    it('should preserve baseline scrollHeight without transient inflation on short desktop 1280x600', async () => {
      await page.viewport(1280, 600);
      const hostEl: HTMLElement = fixture.nativeElement;
      const shell = mountFaithfulShell(hostEl);

      try {
        if (component.isTilesEnabled()) {
          component.toggleTiles();
        }
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('coordinates', validPolygonCoords);
        component.closePanel();
        fixture.detectChanges();
        await fixture.whenStable();

        const mapCol = hostEl.querySelector('.map-column');
        const panelCol = hostEl.querySelector('.panel-column');
        if (!(mapCol instanceof HTMLElement) || !(panelCol instanceof HTMLElement)) {
          throw new Error('Expected short desktop elements');
        }

        const baselineScrollH = document.documentElement.scrollHeight;

        const openRun = sampleTransitionsUntilSettled(panelCol, mapCol, 2000);
        component.openPanel();
        fixture.detectChanges();
        const openSamples = await openRun.settled;

        for (const s of openSamples) {
          expect(
            Math.abs(s.docScrollHeight - baselineScrollH),
            `short desktop frame docScrollHeight inflation at ${Math.round(s.timestamp)}ms`,
          ).toBeLessThanOrEqual(1.5);
        }

        const bridgeCloseBtn = hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]');
        if (!(bridgeCloseBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected circular bridge close button on short desktop');
        }

        const closeRun = sampleTransitionsUntilSettled(panelCol, mapCol, 2000);
        await userEvent.click(bridgeCloseBtn);
        const closeSamples = await closeRun.settled;

        for (const s of closeSamples) {
          expect(
            Math.abs(s.docScrollHeight - baselineScrollH),
            `short desktop close frame docScrollHeight inflation at ${Math.round(s.timestamp)}ms`,
          ).toBeLessThanOrEqual(1.5);
        }
      } finally {
        shell.cleanup();
      }
    });

    it('should cleanly reverse panel transition when toggled rapidly mid-flight without synthetic completion', async () => {
      await page.viewport(1920, 897);
      const hostEl: HTMLElement = fixture.nativeElement;
      const shell = mountFaithfulShell(hostEl);

      try {
        if (component.isTilesEnabled()) {
          component.toggleTiles();
        }
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('coordinates', validPolygonCoords);
        component.closePanel();
        fixture.detectChanges();
        await fixture.whenStable();

        const mapCol = hostEl.querySelector('.map-column');
        const panelCol = hostEl.querySelector('.panel-column');
        const zoomInBtn = component.zoomInBtn()?.nativeElement;
        if (
          !(mapCol instanceof HTMLElement) ||
          !(panelCol instanceof HTMLElement) ||
          !(zoomInBtn instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected reversal test elements');
        }

        // Arm sampler before opening panel
        const reversalRun = sampleTransitionsUntilSettled(panelCol, mapCol, 2000);

        let observerRafId = 0;
        const earlyObserverPromise = new Promise<{ width: number; opacity: number }>(
          (resolve, reject) => {
            const observerStartTime = performance.now();
            const maxObserverWaitMs = 1200;

            /**
             * Inspects panel geometry on each animation frame until early transition bounds are reached.
             *
             * @param now - Timestamp supplied by requestAnimationFrame.
             */
            const checkEarlyTransitionWindow = (now: number): void => {
              try {
                const currentWidth = panelCol.getBoundingClientRect().width;
                const currentOpacity = parseFloat(getComputedStyle(panelCol).opacity) || 0;
                if (
                  currentWidth > 25 &&
                  currentWidth < 260 &&
                  currentOpacity > 0.05 &&
                  currentOpacity < 0.85
                ) {
                  resolve({ width: currentWidth, opacity: currentOpacity });
                  return;
                }
                if (now - observerStartTime > maxObserverWaitMs) {
                  reject(
                    new Error(
                      `Timed out waiting for early transition window: width=${currentWidth}, opacity=${currentOpacity} after ${maxObserverWaitMs}ms`,
                    ),
                  );
                  return;
                }
                observerRafId = requestAnimationFrame(checkEarlyTransitionWindow);
              } catch (err) {
                reject(err instanceof Error ? err : new Error(String(err)));
              }
            };

            observerRafId = requestAnimationFrame(checkEarlyTransitionWindow);
          },
        );

        let observedGeometry = { width: 0, opacity: 0 };
        try {
          component.openPanel();
          fixture.detectChanges();

          observedGeometry = await earlyObserverPromise;
        } finally {
          if (observerRafId !== 0) {
            cancelAnimationFrame(observerRafId);
            observerRafId = 0;
          }
        }

        // Check actual geometry immediately before requesting reverse and fail with contextual diagnostics if outside bounds
        const preReverseWidth = panelCol.getBoundingClientRect().width;
        const preReverseOpacity = parseFloat(getComputedStyle(panelCol).opacity) || 0;
        if (
          preReverseWidth <= 25 ||
          preReverseWidth >= 380 ||
          preReverseOpacity <= 0.05 ||
          preReverseOpacity >= 0.95
        ) {
          throw new Error(
            `Panel geometry outside intermediate bounds before reverse click: preReverseWidth=${preReverseWidth}, preReverseOpacity=${preReverseOpacity}, observedWidth=${observedGeometry.width}, observedOpacity=${observedGeometry.opacity}`,
          );
        }

        // Trigger native reverse click on bridge button mid-flight without awaiting animation stability
        const bridgeCloseBtn = hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]');
        if (!(bridgeCloseBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected circular bridge close button during reversal');
        }
        bridgeCloseBtn.click();
        fixture.detectChanges();

        const reversalSamples = await reversalRun.settled;

        expect(reversalSamples.length).toBeGreaterThan(5);
        for (const s of reversalSamples) {
          expect(s.docScrollHeight).toBeLessThanOrEqual(s.docClientHeight + 1);
        }

        // Peak width must be strictly intermediate (reversed before reaching full 418px)
        const peakWidth = Math.max(...reversalSamples.map((s) => s.panelWidth));
        expect(peakWidth).toBeGreaterThan(25);
        expect(peakWidth).toBeLessThan(418);

        // Final settled sample must collapse to closed width <= 2px
        const finalSample = reversalSamples[reversalSamples.length - 1];
        expect(finalSample.panelWidth).toBeLessThanOrEqual(2);

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.isPanelOpen()).toBe(false);
        expect(component.isPanelCollapsed()).toBe(true);
        expect(document.activeElement).toBe(zoomInBtn);
      } finally {
        shell.cleanup();
      }
    });

    it('should position Map Legend immediately adjacent to toggle button without layout inflation and allow pointer hits through empty rail space', async () => {
      await page.viewport(1280, 800);
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('coordinates', validPolygonCoords);
      component.closePanel();
      if (component.isLegendOpen()) {
        component.onLegendToggleClick();
      }
      fixture.detectChanges();
      await fixture.whenStable();

      const container = hostEl.querySelector('.map-editor-container');
      const mapCol = hostEl.querySelector('.map-column');
      const rightRail = hostEl.querySelector('.map-right-controls-rail');
      const zoomDock = hostEl.querySelector('.map-zoom-dock');
      const canvasContainer = hostEl.querySelector('.map-canvas-container');
      const legendToggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');

      if (
        !(container instanceof HTMLElement) ||
        !(mapCol instanceof HTMLElement) ||
        !(rightRail instanceof HTMLElement) ||
        !(zoomDock instanceof HTMLElement) ||
        !(canvasContainer instanceof HTMLElement) ||
        !(legendToggleBtn instanceof HTMLButtonElement)
      ) {
        throw new Error('Expected legend positioning elements');
      }

      const containerHeightClosed = container.getBoundingClientRect().height;
      const mapColHeightClosed = mapCol.getBoundingClientRect().height;

      // Toggle legend open
      legendToggleBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(true);

      const containerHeightOpen = container.getBoundingClientRect().height;
      const mapColHeightOpen = mapCol.getBoundingClientRect().height;

      // Pure overlay: no inflation of container or column
      expect(Math.abs(containerHeightOpen - containerHeightClosed)).toBeLessThanOrEqual(1);
      expect(Math.abs(mapColHeightOpen - mapColHeightClosed)).toBeLessThanOrEqual(1);

      const legendPanel = hostEl.querySelector('.map-legend-panel');
      if (!(legendPanel instanceof HTMLElement)) {
        throw new Error('Expected legendPanel to be HTMLElement');
      }

      const legendRect = legendPanel.getBoundingClientRect();
      const toggleRect = legendToggleBtn.getBoundingClientRect();
      const zoomRect = zoomDock.getBoundingClientRect();

      // Adjacent: gap between 0 and 12px
      const verticalGap = toggleRect.top - legendRect.bottom;
      expect(verticalGap).toBeGreaterThanOrEqual(0);
      expect(verticalGap).toBeLessThanOrEqual(12);

      // Top separation >= 4px from zoom dock
      expect(legendRect.top).toBeGreaterThanOrEqual(zoomRect.bottom + 4);

      // Opener touch target >= 49px
      expect(legendToggleBtn.offsetWidth).toBeGreaterThanOrEqual(49);
      expect(legendToggleBtn.offsetHeight).toBeGreaterThanOrEqual(49);

      // Pointer-events transparency: click in empty space between zoom dock and legend panel passes through to canvas
      const railRect = rightRail.getBoundingClientRect();
      const testX = Math.floor(railRect.left + 5);
      const testY = Math.floor(zoomRect.bottom + (legendRect.top - zoomRect.bottom) / 2);
      const hitElement = document.elementFromPoint(testX, testY);
      expect(hitElement).toBeTruthy();
      if (hitElement) {
        expect(legendPanel.contains(hitElement)).toBe(false);
        expect(hitElement === rightRail).toBe(false);
        expect(canvasContainer.contains(hitElement)).toBe(true);
      }
    });

    it('should support internal scrolling for legend items and restore focus to toggle button when closed', async () => {
      await page.viewport(390, 600);
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('coordinates', validPolygonCoords);
      component.closePanel();
      if (!component.isLegendOpen()) {
        component.onLegendToggleClick();
      }
      fixture.detectChanges();
      await fixture.whenStable();

      const legendPanel = hostEl.querySelector('.map-legend-panel');
      const itemsList = hostEl.querySelector('.map-legend-items-list');
      const closeBtn = hostEl.querySelector('[data-testid="map-legend-close-btn"]');
      const toggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');

      if (
        !(legendPanel instanceof HTMLElement) ||
        !(itemsList instanceof HTMLElement) ||
        !(closeBtn instanceof HTMLButtonElement) ||
        !(toggleBtn instanceof HTMLButtonElement)
      ) {
        throw new Error('Expected legend scroll elements');
      }

      // On constrained 390x600 rail, items list has internal scroll
      expect(itemsList.scrollHeight).toBeGreaterThan(itemsList.clientHeight);
      itemsList.scrollTop = 30;
      expect(itemsList.scrollTop).toBeGreaterThan(0);

      // Focus close button and click to close
      closeBtn.focus();
      expect(document.activeElement).toBe(closeBtn);

      closeBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(document.activeElement).toBe(toggleBtn);
    });

    it('should position attribution as floating glass pill inside canvas between bottom dock buttons with 0px dock shift and 4-edge AABB non-intersection across viewports', async () => {
      const testViewports = [
        { w: 1920, h: 897 },
        { w: 390, h: 844 },
        { w: 320, h: 568 },
      ];

      for (const vp of testViewports) {
        await page.viewport(vp.w, vp.h);
        const hostEl: HTMLElement = fixture.nativeElement;

        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('showLayerControlsDock', true);
        componentRef.setInput('coordinates', validPolygonCoords);
        if (component.isTilesEnabled()) {
          component.toggleTiles();
        }
        component.closePanel();
        if (component.isLegendOpen()) {
          component.onLegendToggleClick();
        }
        fixture.detectChanges();
        await fixture.whenStable();

        const tileBtnBefore = hostEl.querySelector('.map-tiles-dock button');
        const toggleBtnBefore = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        if (
          !(tileBtnBefore instanceof HTMLButtonElement) ||
          !(toggleBtnBefore instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected bottom dock buttons before tile toggle');
        }
        const tileRectOff = tileBtnBefore.getBoundingClientRect();
        const legendBtnRectOff = toggleBtnBefore.getBoundingClientRect();

        component.confirmTilePrivacy();
        await waitForTileLayerAttached();
        fixture.detectChanges();
        await fixture.whenStable();

        const attrEl = hostEl.querySelector('.map-attribution');
        const toggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        const tileBtn = hostEl.querySelector('.map-tiles-dock button');
        const canvasContainer = hostEl.querySelector('.map-canvas-container');

        if (
          !(attrEl instanceof HTMLElement) ||
          !(toggleBtn instanceof HTMLButtonElement) ||
          !(tileBtn instanceof HTMLButtonElement) ||
          !(canvasContainer instanceof HTMLElement)
        ) {
          throw new Error('Expected attribution test elements');
        }

        const attrRect = attrEl.getBoundingClientRect();
        const toggleRect = toggleBtn.getBoundingClientRect();
        const tileRect = tileBtn.getBoundingClientRect();
        const canvasRect = canvasContainer.getBoundingClientRect();

        // 0px movement of bottom dock buttons across toggleTiles()
        expect(Math.abs(tileRect.left - tileRectOff.left), `${vp.w}x${vp.h} tile left`).toBe(0);
        expect(Math.abs(tileRect.top - tileRectOff.top), `${vp.w}x${vp.h} tile top`).toBe(0);
        expect(
          Math.abs(toggleRect.left - legendBtnRectOff.left),
          `${vp.w}x${vp.h} legend toggle left`,
        ).toBe(0);
        expect(
          Math.abs(toggleRect.top - legendBtnRectOff.top),
          `${vp.w}x${vp.h} legend toggle top`,
        ).toBe(0);

        // Contained inside .map-canvas-container and disjoint from both bottom dock buttons
        expect(canvasContainer.contains(attrEl)).toBe(true);
        expect(attrRect.left).toBeGreaterThanOrEqual(canvasRect.left - 1);
        expect(attrRect.right).toBeLessThanOrEqual(canvasRect.right + 1);
        expect(attrRect.top).toBeGreaterThanOrEqual(canvasRect.top - 1);
        expect(attrRect.bottom).toBeLessThanOrEqual(canvasRect.bottom + 1);
        expect(
          isDisjoint(attrRect, tileRect),
          `attribution vs tile button disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);
        expect(
          isDisjoint(attrRect, toggleRect),
          `attribution vs legend toggle disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);

        // Links bounds, text wrapping, hit testing, and focus without external navigation
        const links = attrEl.querySelectorAll('a');
        expect(links.length).toBeGreaterThan(0);

        // Prevent real external navigation during click hit tests
        const preventNavigation = (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
        };
        attrEl.addEventListener('click', preventNavigation, true);

        try {
          for (const link of Array.from(links)) {
            expect(link.getAttribute('href')).toBeTruthy();
            const linkRect = link.getBoundingClientRect();
            expect(linkRect.width).toBeGreaterThan(0);
            expect(linkRect.height).toBeGreaterThan(0);
            expect(linkRect.left).toBeGreaterThanOrEqual(attrRect.left - 1);
            expect(linkRect.right).toBeLessThanOrEqual(attrRect.right + 1);
            expect(linkRect.top).toBeGreaterThanOrEqual(attrRect.top - 1);
            expect(linkRect.bottom).toBeLessThanOrEqual(attrRect.bottom + 1);

            // Native hit test (navigation intercepted and prevented)
            await userEvent.click(link);
            expect(document.activeElement).toBe(link);
          }
        } finally {
          attrEl.removeEventListener('click', preventNavigation, true);
        }

        // Now open legend and verify disjointness
        toggleBtn.click();
        fixture.detectChanges();
        await fixture.whenStable();

        const legendPanel = hostEl.querySelector('.map-legend-panel');
        if (!(legendPanel instanceof HTMLElement)) {
          throw new Error('Expected legendPanel in attribution test');
        }
        const legendRect = legendPanel.getBoundingClientRect();
        expect(
          isDisjoint(attrRect, legendRect),
          `attribution vs legend disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);
      }
    });

    it('Issue #64 r4: keeps segmented pill SelectButton toolbar disjoint from controls stack, viewport controls, and legend across 320x568..1920x897', async () => {
      const testViewports = [
        { w: 1920, h: 897 },
        { w: 1280, h: 800 },
        { w: 390, h: 844 },
        { w: 320, h: 568 },
      ];
      const hostEl: HTMLElement = fixture.nativeElement;

      for (const vp of testViewports) {
        await page.viewport(vp.w, vp.h);
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('showLayerControlsDock', true);
        componentRef.setInput('isConfigured', false);
        componentRef.setInput('readOnly', false);
        componentRef.setInput('coordinates', validPolygonCoords);
        componentRef.setInput('mode', 'draw-exterior');
        component.closePanel();
        if (!component.isLegendOpen()) {
          component.onLegendToggleClick();
        }
        fixture.detectChanges();
        await fixture.whenStable();

        const toolbar = hostEl.querySelector('.map-action-toolbar');
        const controlsStack = hostEl.querySelector('.map-controls-stack');
        const viewportControls = hostEl.querySelector('.map-viewport-controls');
        const legendPanel = hostEl.querySelector('.map-legend-panel');
        if (
          !(toolbar instanceof HTMLElement) ||
          !(controlsStack instanceof HTMLElement) ||
          !(viewportControls instanceof HTMLElement) ||
          !(legendPanel instanceof HTMLElement)
        ) {
          throw new Error(`Expected SelectButton geometry elements at ${vp.w}x${vp.h}`);
        }

        const toolbarRect = toolbar.getBoundingClientRect();
        const stackRect = controlsStack.getBoundingClientRect();
        const viewportRect = viewportControls.getBoundingClientRect();
        const legendRect = legendPanel.getBoundingClientRect();

        expect(
          isDisjoint(toolbarRect, stackRect),
          `toolbar vs controlsStack disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);
        expect(
          isDisjoint(toolbarRect, viewportRect),
          `toolbar vs viewportControls disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);
        expect(
          isDisjoint(toolbarRect, legendRect),
          `toolbar vs legendPanel disjoint at ${vp.w}x${vp.h}`,
        ).toBe(true);
      }
      component.isLegendOpen.set(false);
      componentRef.setInput('mode', 'view');
      fixture.detectChanges();
    });

    it('should support entity types boundary, zone, and row across responsive viewports and legend states', async () => {
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('showLayerControlsDock', true);

      const matrixViewports = [
        { w: 1920, h: 897 },
        { w: 1280, h: 600 },
        { w: 390, h: 844 },
        { w: 390, h: 600 },
        { w: 320, h: 568 },
      ];

      for (const vp of matrixViewports) {
        await page.viewport(vp.w, vp.h);

        // 1. Boundary mode
        componentRef.setInput('entityType', 'boundary');
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
        expect(hostEl.querySelector('.panel-top-bar button')).toBeNull();

        // 2. Zone mode
        componentRef.setInput('entityType', 'zone');
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();

        // 3. Row mode: unified collapsible side panel is rendered when showSidePanel=true, omitted when false
        componentRef.setInput('entityType', 'row');
        componentRef.setInput('showSidePanel', true);
        component.openPanel();
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
        expect(hostEl.querySelector('.panel-column')).toBeTruthy();
        expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeTruthy();

        component.closePanel();
        fixture.detectChanges();
        expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();

        componentRef.setInput('showSidePanel', false);
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
        expect(hostEl.querySelector('.panel-column')).toBeNull();
        expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
        componentRef.setInput('showSidePanel', true);
        fixture.detectChanges();

        const toggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        if (!(toggleBtn instanceof HTMLButtonElement)) {
          throw new Error('Expected legend toggle button in row mode');
        }

        if (!component.isLegendOpen()) {
          toggleBtn.click();
          fixture.detectChanges();
          await fixture.whenStable();
        }
        expect(component.isLegendOpen()).toBe(true);
        const legendPanel = hostEl.querySelector('.map-legend-panel');
        expect(legendPanel).toBeTruthy();

        toggleBtn.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.isLegendOpen()).toBe(false);
      }
    });

    it('should immediately set panel collapsed state in controller when prefers-reduced-motion is matched', () => {
      const origMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      try {
        component.closePanel();
        fixture.detectChanges();
        expect(component.isPanelOpen()).toBe(false);
        expect(component.isPanelCollapsed()).toBe(true);

        component.openPanel();
        fixture.detectChanges();
        expect(component.isPanelOpen()).toBe(true);
        expect(component.isPanelCollapsed()).toBe(false);

        component.closePanel();
        fixture.detectChanges();
        // Under reduced motion, isPanelCollapsed becomes true immediately without waiting for transitionend
        expect(component.isPanelOpen()).toBe(false);
        expect(component.isPanelCollapsed()).toBe(true);
      } finally {
        window.matchMedia = origMatchMedia;
      }
    });

    it('should prioritize closing legend over side panel on native Escape key press and restore focus', async () => {
      await page.viewport(1920, 897);
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('coordinates', validPolygonCoords);

      // Scenario A: Only legend open, focus inside legend (close button) -> Escape closes legend, focus restores to legend toggle button
      component.closePanel();
      if (!component.isLegendOpen()) {
        component.onLegendToggleClick();
      }
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(true);
      expect(component.isPanelOpen()).toBe(false);

      const legendCloseBtn = hostEl.querySelector<HTMLButtonElement>(
        '[data-testid="map-legend-close-btn"]',
      );
      const legendToggleBtn = hostEl.querySelector<HTMLButtonElement>(
        '[data-testid="map-legend-toggle-btn"]',
      );
      expect(legendCloseBtn).toBeTruthy();
      expect(legendToggleBtn).toBeTruthy();

      legendCloseBtn?.focus();
      expect(document.activeElement).toBe(legendCloseBtn);

      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.isPanelOpen()).toBe(false);
      expect(document.activeElement).toBe(legendToggleBtn);

      // Scenario B: Both panel and legend are open:
      // 1st Escape -> closes legend, panel remains open
      // 2nd Escape -> closes panel, focus restores to zoom-in button
      component.openPanel();
      fixture.detectChanges();
      await fixture.whenStable();

      component.onLegendToggleClick();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isPanelOpen()).toBe(true);
      expect(component.isLegendOpen()).toBe(true);

      const zoomInBtn = component.zoomInBtn()?.nativeElement;
      expect(zoomInBtn).toBeTruthy();
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeTruthy();

      // Re-query fresh close button rendered for Scenario B
      const freshLegendCloseBtn = hostEl.querySelector<HTMLButtonElement>(
        '[data-testid="map-legend-close-btn"]',
      );
      expect(freshLegendCloseBtn).toBeTruthy();

      // Focus inside legend close button
      freshLegendCloseBtn?.focus();
      expect(document.activeElement).toBe(freshLegendCloseBtn);

      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.isPanelOpen()).toBe(true);
      expect(document.activeElement).toBe(legendToggleBtn);

      // Second Escape while panel is open and legend is closed
      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.isPanelOpen()).toBe(false);
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
      expect(document.activeElement).toBe(zoomInBtn);

      // Scenario C: Focus directly on legend toggle opener when legend is open
      component.onLegendToggleClick();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.isLegendOpen()).toBe(true);

      legendToggleBtn?.focus();
      expect(document.activeElement).toBe(legendToggleBtn);

      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(document.activeElement).toBe(legendToggleBtn);

      // Scenario D: Invisible hit test - when legend is closed, legend panel transitions out as .legend-closing[inert] and unmounts from DOM
      const closingLegendPanel = hostEl.querySelector('.map-legend-panel');
      if (closingLegendPanel) {
        expect(closingLegendPanel.classList.contains('legend-closing')).toBe(true);
        expect(closingLegendPanel.hasAttribute('inert')).toBe(true);
        expect(closingLegendPanel.getAttribute('aria-hidden')).toBe('true');
      }
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-legend-panel')).toBeNull();
      });

      // Scenario E: Escape priority order (legend -> privacy dialog -> side panel)
      if (component.isTilesEnabled()) {
        component.toggleTiles();
        fixture.detectChanges();
      }
      component.openPanel();
      fixture.detectChanges();
      await fixture.whenStable();

      component.onLegendToggleClick();
      component.showTilePrivacyNotice.set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(true);
      expect(component.showTilePrivacyNotice()).toBe(true);
      expect(component.isPanelOpen()).toBe(true);

      legendToggleBtn?.focus();
      expect(document.activeElement).toBe(legendToggleBtn);

      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.showTilePrivacyNotice()).toBe(true);
      expect(component.isPanelOpen()).toBe(true);

      legendToggleBtn?.focus();
      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(component.isPanelOpen()).toBe(true);

      await userEvent.keyboard('{Escape}');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.isPanelOpen()).toBe(false);
    });

    it('should render map panel with real VI catalog strings without synthetic overrides and verify font-ready root styles', async () => {
      // Scoped actual catalog setup for real VI verification
      translate.setTranslation('vi', viCatalog, true);
      translate.use('vi');

      // Assert document.fonts.ready and root font size
      if (typeof document !== 'undefined' && 'fonts' in document) {
        await document.fonts.ready;
        const computedBody = window.getComputedStyle(document.body);
        expect(computedBody.fontSize).toBe('14px');
      }

      componentRef.setInput('coordinates', []);
      componentRef.setInput('entityType', 'boundary');
      component.openPanel();
      fixture.detectChanges();
      await fixture.whenStable();

      const hostEl: HTMLElement = fixture.nativeElement;
      const textContent = hostEl.textContent || '';
      const container = hostEl.querySelector('.map-editor-container');

      // Representative actual VI catalog assertions:
      // "Geometry Map" -> "Bản đồ hình học" (not synthetic "Bản đồ vườn")
      expect(container?.getAttribute('aria-label')).toBe(viCatalog['Geometry Map']);
      expect(viCatalog['Geometry Map']).toBe('Bản đồ hình học');

      expect(textContent).toContain(viCatalog['Boundary Details']);
      expect(viCatalog['Boundary Details']).toBe('Chi tiết ranh giới');
      expect(hostEl.querySelector('[data-testid="ring-vertex-list"]')).toBeNull();

      // Verify "Delete Hole" catalog value is "Xóa vùng loại trừ" (not synthetic "Xóa lỗ thủng này")
      expect(viCatalog['Delete Hole']).toBe('Xóa vùng loại trừ');

      // Legend renders clean 'Planting Rows' entry (never '(Current Page)')
      componentRef.setInput('showLayerControlsDock', true);
      component.isLegendOpen.set(true);
      fixture.detectChanges();
      const legendEl = hostEl.querySelector('.map-legend-panel');
      expect(legendEl?.textContent).toContain(viCatalog['Planting Rows']);
      expect(legendEl?.textContent).not.toContain('Current Page');
      expect(legendEl?.textContent).not.toContain('Trang hiện tại');
    });

    it('Issue #64 r5: keeps bottom dock wrappers transparent when ON across Light and Dark themes with 0px layout shift under real AppPreset', async () => {
      await page.viewport(1280, 800);
      fixture.destroy();
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [MapEditorComponent],
        providers: [
          provideTranslateService(),
          providePrimeNG({
            theme: {
              preset: AppPreset,
              options: {
                darkModeSelector: '.app-dark',
                cssLayer: { name: 'primeng', order: 'theme, base, primeng' },
              },
            },
          }),
        ],
      }).compileComponents();

      await TestBed.inject(ApplicationInitStatus).donePromise;
      TestBed.tick();
      const themedTranslate = TestBed.inject(TranslateService);
      themedTranslate.setTranslation('vi', viCatalog, true);
      themedTranslate.use('vi');

      const themedFixture = TestBed.createComponent(MapEditorComponent);
      const themedCmp = themedFixture.componentInstance;
      const themedRef = themedFixture.componentRef;
      const hostEl: HTMLElement = themedFixture.nativeElement;
      const rootEl = document.documentElement;
      const hadDark = rootEl.classList.contains('app-dark');

      try {
        themedRef.setInput('showLayerControlsDock', true);
        themedRef.setInput('coordinates', validPolygonCoords);
        themedFixture.detectChanges();
        await TestBed.inject(MapConfigService).ensureLoaded();
        await themedFixture.whenStable();
        themedFixture.detectChanges();

        if (themedCmp.isTilesEnabled()) {
          themedCmp.toggleTiles();
        }
        themedCmp.isLegendOpen.set(false);
        themedFixture.detectChanges();

        const tilesDock = hostEl.querySelector('.map-tiles-dock');
        const tileBtn = hostEl.querySelector('.map-tiles-dock button');
        const legendDock = hostEl.querySelector('.map-legend-toggle-dock');
        const legendBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
        if (
          !(tilesDock instanceof HTMLElement) ||
          !(tileBtn instanceof HTMLButtonElement) ||
          !(legendDock instanceof HTMLElement) ||
          !(legendBtn instanceof HTMLButtonElement)
        ) {
          throw new Error('Expected bottom dock controls');
        }

        const tilesDockRectOff = tilesDock.getBoundingClientRect();
        const tileBtnRectOff = tileBtn.getBoundingClientRect();
        const legendDockRectOff = legendDock.getBoundingClientRect();
        const legendBtnRectOff = legendBtn.getBoundingClientRect();

        for (const darkMode of [false, true]) {
          rootEl.classList.toggle('app-dark', darkMode);

          // OFF state: opaque themed dock surface background, no button shadow
          if (themedCmp.isTilesEnabled()) {
            themedCmp.toggleTiles();
          }
          if (themedCmp.isLegendOpen()) {
            themedCmp.isLegendOpen.set(false);
          }
          themedFixture.detectChanges();

          expect(getComputedStyle(tilesDock).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
          expect(getComputedStyle(legendDock).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
          expect(tileBtn.classList.contains('!rounded-lg')).toBe(true);
          expect(legendBtn.classList.contains('!rounded-lg')).toBe(true);
          expect(getComputedStyle(tileBtn).borderRadius).toBe('7px');
          expect(getComputedStyle(legendBtn).borderRadius).toBe('7px');

          // ON state: transparent dock wrapper (0 corner artifacts), primary green button + shadow, 0px shift
          themedCmp.confirmTilePrivacy();
          await vi.waitFor(() => {
            expect(themedCmp.isTilesEnabled()).toBe(true);
          });
          legendBtn.click();
          themedFixture.detectChanges();
          await themedFixture.whenStable();

          const hasVisibleShadow = (shadow: string): boolean =>
            shadow !== 'none' &&
            !/^((rgba\(0,\s*0,\s*0,\s*0\)\s+0px\s+0px\s+0px\s+0px)(,\s*)?)+$/.test(shadow.trim());

          expect(themedCmp.isTilesEnabled()).toBe(true);
          expect(themedCmp.isLegendOpen()).toBe(true);
          expect(getComputedStyle(tilesDock).backgroundColor).toBe('rgba(0, 0, 0, 0)');
          expect(hasVisibleShadow(getComputedStyle(tilesDock).boxShadow)).toBe(false);
          expect(getComputedStyle(legendDock).backgroundColor).toBe('rgba(0, 0, 0, 0)');
          expect(hasVisibleShadow(getComputedStyle(legendDock).boxShadow)).toBe(false);
          await vi.waitFor(() => {
            expect(getComputedStyle(tileBtn).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
            expect(getComputedStyle(legendBtn).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
          });
          expect(hasVisibleShadow(getComputedStyle(tileBtn).boxShadow)).toBe(true);
          expect(hasVisibleShadow(getComputedStyle(legendBtn).boxShadow)).toBe(true);
          expect(tileBtn.classList.contains('shadow-xs')).toBe(true);
          expect(legendBtn.classList.contains('shadow-xs')).toBe(true);

          const tilesDockRectOn = tilesDock.getBoundingClientRect();
          const tileBtnRectOn = tileBtn.getBoundingClientRect();
          const legendDockRectOn = legendDock.getBoundingClientRect();
          const legendBtnRectOn = legendBtn.getBoundingClientRect();

          expect(Math.abs(tilesDockRectOn.left - tilesDockRectOff.left)).toBe(0);
          expect(Math.abs(tilesDockRectOn.top - tilesDockRectOff.top)).toBe(0);
          expect(Math.abs(tilesDockRectOn.width - tilesDockRectOff.width)).toBe(0);
          expect(Math.abs(tilesDockRectOn.height - tilesDockRectOff.height)).toBe(0);
          expect(Math.abs(tileBtnRectOn.left - tileBtnRectOff.left)).toBe(0);
          expect(Math.abs(tileBtnRectOn.top - tileBtnRectOff.top)).toBe(0);

          expect(Math.abs(legendDockRectOn.left - legendDockRectOff.left)).toBe(0);
          expect(Math.abs(legendDockRectOn.top - legendDockRectOff.top)).toBe(0);
          expect(Math.abs(legendDockRectOn.width - legendDockRectOff.width)).toBe(0);
          expect(Math.abs(legendDockRectOn.height - legendDockRectOff.height)).toBe(0);
          expect(Math.abs(legendBtnRectOn.left - legendBtnRectOff.left)).toBe(0);
          expect(Math.abs(legendBtnRectOn.top - legendBtnRectOff.top)).toBe(0);
        }
      } finally {
        rootEl.classList.toggle('app-dark', hadDark);
        themedFixture.destroy();
      }
    });

    it('Issue #64 r5: animates .map-legend-panel open and close from bottom-right with inert .legend-closing exit frames, filters bubbling transitionend, and supports mid-flight reversal', async () => {
      await page.viewport(1280, 800);
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('showLayerControlsDock', true);
      componentRef.setInput('coordinates', validPolygonCoords);
      component.isLegendOpen.set(false);
      fixture.detectChanges();
      await fixture.whenStable();

      const toggleBtn = hostEl.querySelector('[data-testid="map-legend-toggle-btn"]');
      if (!(toggleBtn instanceof HTMLButtonElement)) {
        throw new Error('Expected legend toggle button');
      }

      // 1. Open legend -> origin-bottom-right + opacity/scale transition, never touches toggle button
      await userEvent.click(toggleBtn);
      fixture.detectChanges();

      const openPanel = hostEl.querySelector('.map-legend-panel');
      if (!(openPanel instanceof HTMLElement)) {
        throw new Error('Expected legend panel on open');
      }
      expect(component.isLegendOpen()).toBe(true);
      expect(component.isLegendClosing()).toBe(false);
      expect(openPanel.classList.contains('legend-open')).toBe(true);
      expect(openPanel.hasAttribute('inert')).toBe(false);
      expect(openPanel.getAttribute('aria-hidden')).toBeNull();

      const openStyle = getComputedStyle(openPanel);
      expect(openStyle.transitionDuration).not.toBe('0s');
      expect(openStyle.transitionProperty).toContain('opacity');
      expect(openStyle.transitionProperty).toContain('scale');
      expect(openStyle.pointerEvents).toBe('auto');

      const [originX, originY] = openStyle.transformOrigin.split(' ').map((v) => parseFloat(v));
      expect(Math.abs(originX - openPanel.offsetWidth)).toBeLessThanOrEqual(1);
      expect(Math.abs(originY - openPanel.offsetHeight)).toBeLessThanOrEqual(1);

      expect(
        toggleBtn.getBoundingClientRect().top - openPanel.getBoundingClientRect().bottom,
      ).toBeGreaterThanOrEqual(4);

      await vi.waitFor(() => {
        const s = getComputedStyle(openPanel);
        expect(parseFloat(s.opacity)).toBeCloseTo(1, 2);
      });

      // 2. Close legend -> stays mounted as .legend-closing[inert] while exiting, filters child transitionend, then unmounts
      await userEvent.click(toggleBtn);
      fixture.detectChanges();

      expect(component.isLegendOpen()).toBe(false);
      expect(component.isLegendClosing()).toBe(true);
      expect(component.isLegendRendered()).toBe(true);

      const closingPanel = hostEl.querySelector('.map-legend-panel');
      if (!(closingPanel instanceof HTMLElement)) {
        throw new Error('Expected .map-legend-panel to stay mounted during closing transition');
      }
      expect(closingPanel.classList.contains('legend-closing')).toBe(true);
      expect(closingPanel.classList.contains('legend-open')).toBe(false);
      expect(closingPanel.hasAttribute('inert')).toBe(true);
      expect(closingPanel.getAttribute('aria-hidden')).toBe('true');

      const closingStyle = getComputedStyle(closingPanel);
      expect(closingStyle.pointerEvents).toBe('none');
      expect(closingStyle.transitionDuration).not.toBe('0s');
      expect(
        toggleBtn.getBoundingClientRect().top - closingPanel.getBoundingClientRect().bottom,
      ).toBeGreaterThanOrEqual(4);

      // Bubbling transitionend from descendant must NOT prematurely unmount closing legend
      const childNode = closingPanel.querySelector('.map-legend-items-list');
      if (childNode instanceof HTMLElement) {
        const childEvent = new Event('transitionend', { bubbles: true });
        Object.defineProperty(childEvent, 'propertyName', { value: 'opacity' });
        childNode.dispatchEvent(childEvent);
        expect(component.isLegendClosing()).toBe(true);
      }

      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-legend-panel')).toBeNull();
        expect(component.isLegendClosing()).toBe(false);
      });

      // 3. Re-open cleanly and test mid-flight close -> open reversal
      await userEvent.click(toggleBtn);
      fixture.detectChanges();
      await vi.waitFor(() => {
        const p = hostEl.querySelector('.map-legend-panel');
        expect(p instanceof HTMLElement).toBe(true);
        if (p instanceof HTMLElement) {
          expect(parseFloat(getComputedStyle(p).opacity)).toBeCloseTo(1, 2);
        }
      });

      toggleBtn.click();
      fixture.detectChanges();
      expect(component.isLegendOpen()).toBe(false);
      expect(component.isLegendClosing()).toBe(true);

      // Wait one animation frame mid-flight, then click toggle to reverse back to open
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(component.isLegendClosing()).toBe(true);
      toggleBtn.click();
      fixture.detectChanges();

      expect(component.isLegendOpen()).toBe(true);
      expect(component.isLegendClosing()).toBe(false);
      expect(Reflect.get(component, 'legendCloseTimeoutId')).toBeNull();

      // Wait past the 220ms fallback window to verify stale timer never unmounts reopened panel
      await new Promise<void>((resolve) => setTimeout(resolve, 260));
      fixture.detectChanges();
      await fixture.whenStable();

      const reopenedPanel = hostEl.querySelector('.map-legend-panel');
      expect(reopenedPanel instanceof HTMLElement).toBe(true);
      if (reopenedPanel instanceof HTMLElement) {
        expect(reopenedPanel.classList.contains('legend-open')).toBe(true);
        expect(reopenedPanel.hasAttribute('inert')).toBe(false);
        expect(parseFloat(getComputedStyle(reopenedPanel).opacity)).toBeCloseTo(1, 2);
      }
    });

    it('Issue #64 r5: unmounts .map-legend-panel immediately (0ms) when prefers-reduced-motion: reduce is active and cleans up close timer on destroy', () => {
      const hostEl: HTMLElement = fixture.nativeElement;
      const origMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      try {
        componentRef.setInput('showLayerControlsDock', true);
        component.isLegendOpen.set(true);
        fixture.detectChanges();
        expect(hostEl.querySelector('.map-legend-panel')).toBeTruthy();

        component.isLegendOpen.set(false);
        fixture.detectChanges();

        expect(component.isLegendOpen()).toBe(false);
        expect(component.isLegendClosing()).toBe(false);
        expect(component.isLegendRendered()).toBe(false);
        expect(Reflect.get(component, 'legendCloseTimeoutId')).toBeNull();
        expect(hostEl.querySelector('.map-legend-panel')).toBeNull();
      } finally {
        window.matchMedia = origMatchMedia;
      }

      // Now verify ngOnDestroy clears active close timer when reduced-motion is off
      component.isLegendOpen.set(true);
      fixture.detectChanges();
      component.isLegendOpen.set(false);
      fixture.detectChanges();
      expect(Reflect.get(component, 'legendCloseTimeoutId')).not.toBeNull();

      fixture.destroy();
      expect(Reflect.get(component, 'legendCloseTimeoutId')).toBeNull();
    });

    it('should revoke satellite consent and detach tiles when AuthService.sessionEpoch increments', async () => {
      const mockAuthEpoch = signal(1);
      const mockAuth = {
        sessionEpoch: mockAuthEpoch.asReadonly(),
        currentRole: signal('OrchardOwner').asReadonly(),
        sessionState: signal('authenticated').asReadonly(),
      };
      fixture.destroy();

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [MapEditorComponent],
        providers: [provideTranslateService(), { provide: AuthService, useValue: mockAuth }],
      }).compileComponents();
      const authTranslate = TestBed.inject(TranslateService);
      authTranslate.setTranslation('vi', viCatalog, true);
      authTranslate.use('vi');

      const authFixture = TestBed.createComponent(MapEditorComponent);
      const authCmp = authFixture.componentInstance;
      authFixture.detectChanges();
      await TestBed.inject(MapConfigService).ensureLoaded();
      await authFixture.whenStable();
      authFixture.detectChanges();

      expect(authCmp.isTilesEnabled()).toBe(true);
      expect(authCmp.hasConsentedMaptilerSatellite()).toBe(true);

      mockAuthEpoch.set(2);
      authFixture.detectChanges();
      await authFixture.whenStable();

      expect(authCmp.hasConsentedMaptilerSatellite()).toBe(false);
      expect(authCmp.isTilesEnabled()).toBe(false);
      expect(Reflect.get(authCmp, 'tileLayer')).toBeNull();
      authFixture.destroy();
    });

    it('renders Planting Row Details in .panel-top-bar when entityType is row', () => {
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      const topBarTitle = fixture.nativeElement.querySelector('.panel-top-bar span');
      expect(topBarTitle).toBeTruthy();
      expect(topBarTitle?.textContent?.trim()).toBe(viCatalog['Planting Row Details']);
      expect(viCatalog['Planting Row Details']).toBe('Chi tiết luống cây');
    });

    it('r14: renders white .panel-top-bar with no close button, removes .map-panel-toggle, and places circular bridge close button in map/panel seam when open', async () => {
      await page.viewport(1280, 800);
      const hostEl: HTMLElement = fixture.nativeElement;
      const shell = mountFaithfulShell(hostEl);

      try {
        if (component.isTilesEnabled()) {
          component.toggleTiles();
        }
        componentRef.setInput('entityType', 'row');
        componentRef.setInput('showSidePanel', true);
        component.openPanel();
        fixture.detectChanges();
        await fixture.whenStable();

        // Transition settles panel width to full desktop width
        await vi.waitFor(
          () => {
            fixture.detectChanges();
            const col = hostEl.querySelector('.panel-column');
            expect(col instanceof HTMLElement).toBe(true);
            if (col instanceof HTMLElement) {
              expect(col.getBoundingClientRect().width).toBeGreaterThanOrEqual(415);
            }
          },
          { timeout: 1500 },
        );

        expect(hostEl.querySelector('.map-panel-toggle')).toBeNull();
        expect(hostEl.querySelector('.panel-top-bar button')).toBeNull();

        const topBar = hostEl.querySelector('.panel-top-bar');
        expect(topBar instanceof HTMLElement).toBe(true);
        if (topBar instanceof HTMLElement) {
          expect(topBar.classList.contains('bg-surface-0')).toBe(true);
          expect(topBar.classList.contains('bg-surface-50')).toBe(false);
          expect(getComputedStyle(topBar).backgroundColor).toBe('rgb(255, 255, 255)');
        }

        const mapCol = hostEl.querySelector('.map-column');
        const panelCol = hostEl.querySelector('.panel-column');
        const bridgeBtn = hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]');
        expect(mapCol instanceof HTMLElement).toBe(true);
        expect(panelCol instanceof HTMLElement).toBe(true);
        expect(bridgeBtn instanceof HTMLButtonElement).toBe(true);

        if (
          mapCol instanceof HTMLElement &&
          panelCol instanceof HTMLElement &&
          bridgeBtn instanceof HTMLButtonElement
        ) {
          const btnStyle = getComputedStyle(bridgeBtn);
          expect(parseFloat(btnStyle.borderTopLeftRadius)).toBeGreaterThanOrEqual(16);

          const mapRect = mapCol.getBoundingClientRect();
          const panelRect = panelCol.getBoundingClientRect();
          const btnRect = bridgeBtn.getBoundingClientRect();

          expect(btnRect.left).toBeLessThan(panelRect.left);
          expect(btnRect.right).toBeGreaterThan(mapRect.right);

          const btnCenterY = btnRect.top + btnRect.height / 2;
          const seamCenterY = (mapRect.top + mapRect.bottom) / 2;
          expect(Math.abs(btnCenterY - seamCenterY)).toBeLessThanOrEqual(4);

          await userEvent.click(bridgeBtn);
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.isPanelOpen()).toBe(false);
          expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
          expect(hostEl.querySelector('[data-testid="map-panel-bridge-open-btn"]')).toBeNull();
        }
      } finally {
        shell.cleanup();
      }
    });

    it('omits reopen bridge button when panel is closed and auto-opens panel on map interaction in edit mode', () => {
      const hostEl: HTMLElement = fixture.nativeElement;
      const singleRingCoords: PolygonCoordinates = [validPolygonCoords[0]];
      componentRef.setInput('entityType', 'boundary');
      componentRef.setInput('showSidePanel', true);
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', singleRingCoords);
      component.mode.set('modify');
      component.closePanel();
      fixture.detectChanges();

      expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeNull();
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-open-btn"]')).toBeNull();

      const modifyInteraction: unknown = Reflect.get(component, 'activeModifyInteraction');
      expect(modifyInteraction).toBeTruthy();
      if (
        typeof modifyInteraction === 'object' &&
        modifyInteraction !== null &&
        'dispatchEvent' in modifyInteraction &&
        typeof modifyInteraction.dispatchEvent === 'function'
      ) {
        modifyInteraction.dispatchEvent('modifyend');
      }
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(true);
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-open-btn"]')).toBeNull();
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeTruthy();

      component.closePanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(false);

      const map: unknown = Reflect.get(component, 'mapInstance');
      expect(map instanceof Map).toBe(true);
      if (map instanceof Map) {
        map.getView().setResolution(1);
        const clickEvt = new MapBrowserEvent('singleclick', map, new PointerEvent('pointerdown'));
        clickEvt.coordinate = fromLonLat([106.69, 10.78]);
        clickEvt.pixel = [100, 100];
        map.dispatchEvent(clickEvt);
        fixture.detectChanges();
      }

      expect(component.isPanelOpen()).toBe(true);
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-open-btn"]')).toBeNull();
      expect(hostEl.querySelector('[data-testid="map-panel-bridge-close-btn"]')).toBeTruthy();
    });

    it('renders planting row map toolbar actions in edit/create modes, emits vertex selection on map click, and hides Redraw Row when isConfigured', () => {
      const hostEl: HTMLElement = fixture.nativeElement;
      const finishSpy = vi.fn();
      const undoSpy = vi.fn();
      const deleteSpy = vi.fn();
      const selectSpy = vi.fn();
      const redrawSpy = vi.fn();
      const finishSub = component.rowFinishDraw.subscribe(finishSpy);
      const undoSub = component.rowUndo.subscribe(undoSpy);
      const deleteSub = component.rowDeleteVertex.subscribe(deleteSpy);
      const selectSub = component.rowVertexSelect.subscribe(selectSpy);
      const redrawSub = component.rowRedraw.subscribe(redrawSpy);

      try {
        componentRef.setInput('entityType', 'row');
        componentRef.setInput('readOnly', false);
        componentRef.setInput('isConfigured', false);
        componentRef.setInput('rowMode', 'draw-line');
        componentRef.setInput('canUndoRow', false);
        componentRef.setInput('canonicalVertices', []);
        componentRef.setInput('selectedRowVertexIndex', null);
        fixture.detectChanges();

        expect(hostEl.querySelector('.map-action-toolbar')).toBeTruthy();
        const finishBtn = hostEl.querySelector('[data-testid="map-row-finish-draw-btn"]');
        const undoBtnDraw = hostEl.querySelector('[data-testid="map-row-undo-btn"]');
        expect(finishBtn instanceof HTMLButtonElement).toBe(true);
        expect(undoBtnDraw instanceof HTMLButtonElement && undoBtnDraw.disabled).toBe(true);
        expect(hostEl.querySelector('[data-testid="map-row-delete-vertex-btn"]')).toBeNull();
        expect(hostEl.querySelector('[data-testid="map-row-redraw-btn"]')).toBeNull();

        if (finishBtn instanceof HTMLButtonElement) {
          finishBtn.click();
          fixture.detectChanges();
        }
        expect(finishSpy).toHaveBeenCalledTimes(1);

        const rowCoords: LineStringCoordinates = [
          [106.68, 10.77],
          [106.685, 10.775],
          [106.69, 10.78],
        ];
        const rowCanonical: CanonicalVertex[] = [
          { id: 'v-0', lon: 106.68, lat: 10.77 },
          { id: 'v-1', lon: 106.685, lat: 10.775 },
          { id: 'v-2', lon: 106.69, lat: 10.78 },
        ];
        componentRef.setInput('rowMode', 'modify');
        componentRef.setInput('canUndoRow', true);
        componentRef.setInput('rowLineCoordinates', rowCoords);
        componentRef.setInput('canonicalVertices', rowCanonical);
        fixture.detectChanges();

        expect(hostEl.querySelector('[data-testid="map-row-finish-draw-btn"]')).toBeNull();
        const undoBtn = hostEl.querySelector('[data-testid="map-row-undo-btn"]');
        const deleteBtnInitial = hostEl.querySelector('[data-testid="map-row-delete-vertex-btn"]');
        const redrawBtn = hostEl.querySelector('[data-testid="map-row-redraw-btn"]');
        expect(undoBtn instanceof HTMLButtonElement && !undoBtn.disabled).toBe(true);
        expect(deleteBtnInitial instanceof HTMLButtonElement && deleteBtnInitial.disabled).toBe(
          true,
        );
        expect(redrawBtn instanceof HTMLButtonElement).toBe(true);

        // Clicking directly near vertex #2 (index 1) emits rowVertexSelect(1)
        const map: unknown = Reflect.get(component, 'mapInstance');
        expect(map instanceof Map).toBe(true);
        if (map instanceof Map) {
          map.setSize([800, 600]);
          map.getView().setCenter(fromLonLat([106.685, 10.775]));
          map.getView().setResolution(1);
          map.renderSync();
          const vPixel = map.getPixelFromCoordinate(fromLonLat([106.685, 10.775]));
          expect(vPixel).toBeTruthy();
          if (vPixel) {
            const clickEvt = new MapBrowserEvent(
              'singleclick',
              map,
              new PointerEvent('pointerdown'),
            );
            clickEvt.coordinate = fromLonLat([106.685, 10.775]);
            clickEvt.pixel = vPixel;
            map.dispatchEvent(clickEvt);
            fixture.detectChanges();
          }
        }
        expect(selectSpy).toHaveBeenCalledWith(1);

        componentRef.setInput('selectedRowVertexIndex', 1);
        fixture.detectChanges();
        const deleteBtnSelected = hostEl.querySelector('[data-testid="map-row-delete-vertex-btn"]');
        expect(deleteBtnSelected instanceof HTMLButtonElement && !deleteBtnSelected.disabled).toBe(
          true,
        );
        expect(deleteBtnSelected?.textContent).toContain('#2');

        if (deleteBtnSelected instanceof HTMLButtonElement) {
          deleteBtnSelected.click();
        }
        if (undoBtn instanceof HTMLButtonElement) {
          undoBtn.click();
        }
        if (redrawBtn instanceof HTMLButtonElement) {
          redrawBtn.click();
        }
        expect(deleteSpy).toHaveBeenCalledWith(1);
        expect(undoSpy).toHaveBeenCalledTimes(1);
        expect(redrawSpy).toHaveBeenCalledTimes(1);

        componentRef.setInput('isConfigured', true);
        fixture.detectChanges();
        expect(hostEl.querySelector('[data-testid="map-row-redraw-btn"]')).toBeNull();
      } finally {
        finishSub.unsubscribe();
        undoSub.unsubscribe();
        deleteSub.unsubscribe();
        selectSub.unsubscribe();
        redrawSub.unsubscribe();
      }
    });

    it('B6 no-coordinates: hides polygon vertex list inside .panel-column when entityType is row or position and omits coordinate tables/inputs on boundary & zone', () => {
      const hostEl: HTMLElement = fixture.nativeElement;
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('readOnly', false);
      componentRef.setInput('coordinates', validPolygonCoords);
      component.openPanel();
      fixture.detectChanges();

      const panelColumn = hostEl.querySelector('.panel-column');
      expect(panelColumn).toBeTruthy();
      expect(panelColumn?.querySelector('[data-testid="ring-vertex-list"]')).toBeNull();
      expect(panelColumn?.querySelector('[data-testid="ring-vertex-count"]')).toBeNull();
      expect(panelColumn?.querySelector('table')).toBeNull();

      componentRef.setInput('entityType', 'position');
      fixture.detectChanges();
      expect(panelColumn?.querySelector('[data-testid="ring-vertex-list"]')).toBeNull();
      expect(panelColumn?.querySelector('table')).toBeNull();

      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();
      expect(panelColumn?.querySelector('[data-testid="ring-vertex-list"]')).toBeTruthy();
      expect(panelColumn?.querySelector('table')).toBeNull();
      expect(panelColumn?.querySelector('input[type="number"]')).toBeNull();
    });

    describe('Issue #64 r6: 2-Opt Ring Untangling & Self-Intersection Validation', () => {
      const starRing4326: LinearRing = [
        [106.6851, 10.7819],
        [106.6889, 10.7712],
        [106.6795, 10.7782],
        [106.6905, 10.7782],
        [106.6811, 10.7712],
        [106.6851, 10.7819],
      ];

      it('untangles a 5-pointed star on draw-exterior drawend for both boundary and zone and updates OpenLayers canvas + projectedBaseline', () => {
        for (const entity of ['boundary', 'zone'] as const) {
          componentRef.setInput('entityType', entity);
          componentRef.setInput('coordinates', []);
          component.setMode('draw-exterior');
          fixture.detectChanges();

          const map = Reflect.get(component, 'mapInstance');
          if (!(map instanceof Map)) {
            throw new Error('Expected Map instance');
          }
          const drawInteraction = map
            .getInteractions()
            .getArray()
            .find((i): i is Draw => i instanceof Draw);
          expect(drawInteraction).toBeTruthy();
          if (!drawInteraction) {
            throw new Error('Expected Draw interaction');
          }

          const emitted: PolygonCoordinates[] = [];
          const sub = component.coordinatesChange.subscribe((c) => emitted.push(c));

          const starProj = starRing4326.map((pt) => fromLonLat(pt));
          const drawnGeom = new Polygon([starProj]);
          const drawnFeature = new Feature({ geometry: drawnGeom });
          drawInteraction.dispatchEvent(new DrawEvent('drawend', drawnFeature));
          fixture.detectChanges();
          sub.unsubscribe();

          expect(emitted).toHaveLength(1);
          const untangledExterior = emitted[0][0];
          expect(untangledExterior).toHaveLength(6);
          expect(untangledExterior[0]).toEqual(untangledExterior[5]);
          expect(hasLinearRingSelfIntersection(untangledExterior)).toBe(false);
          expect(validateLinearRing(untangledExterior, false).isValid).toBe(true);

          // Canvas geometry & projectedBaseline must immediately reflect the untangled ring
          const canvasRing = drawnGeom.getCoordinates()[0];
          expect(canvasRing).toHaveLength(6);
          expect(canvasRing[0]).toEqual(canvasRing[5]);
          const canvas4326 = canvasRing.map((c) => toLonLat(c));
          expect(canvas4326[1][0]).toBeCloseTo(untangledExterior[1][0], 6);
          expect(canvas4326[1][1]).toBeCloseTo(untangledExterior[1][1], 6);
          expect(canvas4326[2][0]).toBeCloseTo(untangledExterior[2][0], 6);
          expect(canvas4326[2][1]).toBeCloseTo(untangledExterior[2][1], 6);

          const projectedBaseline: unknown = Reflect.get(component, 'projectedBaseline');
          expect(Array.isArray(projectedBaseline)).toBe(true);
          if (Array.isArray(projectedBaseline)) {
            expect(projectedBaseline[0]).toEqual(canvasRing);
          }
          expect(component.mode()).toBe('modify');
        }
      });

      it('untangles a bowtie hole on draw-hole drawend, renders untangled hole into vectorSource + projectedBaseline, and emits valid polygon', () => {
        const outerRing: LinearRing = [
          [106.68, 10.77],
          [106.7, 10.77],
          [106.7, 10.79],
          [106.68, 10.79],
          [106.68, 10.77],
        ];
        const bowtieHole4326: LinearRing = [
          [106.685, 10.775],
          [106.695, 10.785],
          [106.695, 10.775],
          [106.685, 10.785],
          [106.685, 10.775],
        ];

        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('coordinates', [outerRing]);
        component.setMode('draw-hole');
        fixture.detectChanges();

        const map = Reflect.get(component, 'mapInstance');
        if (!(map instanceof Map)) {
          throw new Error('Expected Map instance');
        }
        const drawInteraction = map
          .getInteractions()
          .getArray()
          .find((i): i is Draw => i instanceof Draw);
        if (!drawInteraction) {
          throw new Error('Expected draw-hole Draw interaction');
        }

        const emitted: PolygonCoordinates[] = [];
        const sub = component.coordinatesChange.subscribe((c) => emitted.push(c));

        const holeFeature = new Feature({
          geometry: new Polygon([bowtieHole4326.map((pt) => fromLonLat(pt))]),
        });
        drawInteraction.dispatchEvent(new DrawEvent('drawend', holeFeature));
        fixture.detectChanges();
        sub.unsubscribe();

        expect(emitted).toHaveLength(1);
        expect(emitted[0]).toHaveLength(2);
        expect(hasLinearRingSelfIntersection(emitted[0][1])).toBe(false);
        expect(validatePolygonCoordinates(emitted[0]).isValid).toBe(true);

        // renderPolygonFeature synchronized vectorSource & projectedBaseline immediately
        const source = Reflect.get(component, 'vectorSource');
        expect(source instanceof VectorSource).toBe(true);
        if (source instanceof VectorSource) {
          const features = source.getFeatures();
          expect(features).toHaveLength(1);
          const geom = features[0].getGeometry();
          expect(geom instanceof Polygon).toBe(true);
          if (geom instanceof Polygon) {
            const olRings = geom.getCoordinates();
            expect(olRings).toHaveLength(2);
            expect(olRings[1][0]).toEqual(olRings[1][4]);
          }
        }
        const projectedBaseline: unknown = Reflect.get(component, 'projectedBaseline');
        expect(Array.isArray(projectedBaseline)).toBe(true);
        if (Array.isArray(projectedBaseline)) {
          expect(projectedBaseline).toHaveLength(2);
        }
        expect(component.selectedRingIndex()).toBe(1);
        expect(component.mode()).toBe('modify');
      });

      it('untangles a crossing created by dragging a vertex across opposite edge during modifyend and keeps untouched canonical vertices bit-exact', () => {
        const baseQuad: PolygonCoordinates = [
          [
            [106.681234567, 10.771234567], // v0
            [106.691234567, 10.771234567], // v1
            [106.691234567, 10.781234567], // v2
            [106.681234567, 10.781234567], // v3
            [106.681234567, 10.771234567],
          ],
        ];
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('coordinates', baseQuad);
        component.setMode('modify');
        fixture.detectChanges();

        const emitted: PolygonCoordinates[] = [];
        const sub = component.coordinatesChange.subscribe((c) => emitted.push(c));

        const modifyInteraction = Reflect.get(component, 'activeModifyInteraction');
        modifyInteraction.dispatchEvent('modifystart');

        const source = Reflect.get(component, 'vectorSource');
        const geom = source.getFeatures()[0].getGeometry();
        const olCoords = geom.getCoordinates();

        // Drag v1 across the top-left edge [v2 -> v3] so edges [v0 -> v1] and [v2 -> v3] cross
        const crossedV1Proj = fromLonLat([106.6805, 10.786]);
        olCoords[0][1] = crossedV1Proj;
        geom.setCoordinates(olCoords);

        modifyInteraction.dispatchEvent('modifyend');
        fixture.detectChanges();
        sub.unsubscribe();

        expect(emitted).toHaveLength(1);
        const untangledRing = emitted[0][0];
        expect(untangledRing).toHaveLength(5);
        expect(hasLinearRingSelfIntersection(untangledRing)).toBe(false);
        expect(validateLinearRing(untangledRing, false).isValid).toBe(true);

        // Untouched canonical vertices remain bit-exact in the untangled ring
        expect(untangledRing.some((p) => p[0] === 106.681234567 && p[1] === 10.771234567)).toBe(
          true,
        );
        expect(untangledRing.some((p) => p[0] === 106.691234567 && p[1] === 10.781234567)).toBe(
          true,
        );
        expect(untangledRing.some((p) => p[0] === 106.681234567 && p[1] === 10.781234567)).toBe(
          true,
        );

        // Canvas feature & projectedBaseline were also updated to the untangled projection
        const updatedCanvasRing = geom.getCoordinates()[0];
        expect(updatedCanvasRing[0]).toEqual(updatedCanvasRing[4]);
        expect(Reflect.get(component, 'projectedBaseline')[0]).toEqual(updatedCanvasRing);
      });

      it('untangles self-crossing caused by removeVertex when remaining ring has >= 5 positions', () => {
        // Simple 5-vertex concave pentagon where removing vertex index 2 creates a crossing between edges
        const concaveFive: PolygonCoordinates = [
          [
            [106.68, 10.77],
            [106.69, 10.77],
            [106.692, 10.785],
            [106.678, 10.782],
            [106.686, 10.778],
            [106.68, 10.77],
          ],
        ];
        expect(hasLinearRingSelfIntersection(concaveFive[0])).toBe(false);

        componentRef.setInput('entityType', 'zone');
        componentRef.setInput('coordinates', concaveFive);
        componentRef.setInput('readOnly', false);
        fixture.detectChanges();

        const emitted: PolygonCoordinates[] = [];
        const sub = component.coordinatesChange.subscribe((c) => emitted.push(c));

        component.removeVertex(2);
        fixture.detectChanges();
        sub.unsubscribe();

        expect(emitted).toHaveLength(1);
        expect(emitted[0][0]).toHaveLength(5);
        expect(hasLinearRingSelfIntersection(emitted[0][0])).toBe(false);
        expect(validateLinearRing(emitted[0][0], false).isValid).toBe(true);
      });

      it('reports self-intersection without silent repair on server input (FE-SP-006)', () => {
        componentRef.setInput('entityType', 'boundary');
        componentRef.setInput('readOnly', false);
        // Server-loaded self-intersecting ring via coordinates input is NEVER silently untangled (FE-SP-006)
        componentRef.setInput('coordinates', [starRing4326]);
        fixture.detectChanges();
        expect(component.coordinates()[0]).toEqual(starRing4326);
        expect(component.validationResult().isValid).toBe(false);
        expect(component.validationResult().errors).toContain(
          'Exterior ring must not self-intersect.',
        );
      });

      it('renders updated legend swatches with Selected/Relocating Plant Position and applies snap + crosshair cursor during position relocation', () => {
        componentRef.setInput('showLayerControlsDock', true);
        componentRef.setInput('entityType', 'position');
        componentRef.setInput('readOnly', false);
        componentRef.setInput('isEditingPositionCoordinates', true);
        componentRef.setInput('activePositionRowGeometry', [
          [106.68, 10.77],
          [106.682, 10.77],
        ]);
        componentRef.setInput('snapPositionToRow', true);
        componentRef.setInput('positionCoordinateDraft', {
          positionId: 'pos-reloc-1',
          positionCode: 1,
          coordinates: [106.681, 10.77],
        });
        fixture.detectChanges();

        if (!component.isLegendOpen()) {
          component.onLegendToggleClick();
        }
        fixture.detectChanges();

        const hostEl = fixture.nativeElement;
        expect(hostEl instanceof HTMLElement).toBe(true);
        if (hostEl instanceof HTMLElement) {
          const legendText = hostEl.querySelector('.map-legend-panel')?.textContent ?? '';
          expect(legendText).not.toContain('Boundary Reference');
          expect(legendText).not.toContain('Tham chiếu ranh giới');
          expect(legendText).toContain('Vị trí cây đang chọn');
          expect(legendText).toContain('Vị trí cây đang di dời');
        }

        component.openPanel();
        fixture.detectChanges();
        const controlTooltips = fixture.debugElement
          .queryAll(By.directive(Tooltip))
          .filter((de) => de.nativeElement instanceof HTMLButtonElement);
        expect(controlTooltips.length).toBeGreaterThanOrEqual(6);
        for (const de of controlTooltips) {
          expect(de.injector.get(Tooltip).appendTo()).toBe('body');
        }
        component.closePanel();
        fixture.detectChanges();

        const emittedCoords: [number, number][] = [];
        const sub = component.positionCoordinateDraftChange.subscribe((coords) =>
          emittedCoords.push([coords[0], coords[1]]),
        );

        const map = Reflect.get(component, 'mapInstance');
        expect(map instanceof Map).toBe(true);
        if (map instanceof Map) {
          const clickProj = fromLonLat([106.6805, 10.771]);
          component.handleMapPointerMove({ pixel: [10, 10] });
          expect(['crosshair', 'grab']).toContain(map.getViewport()?.style.cursor);

          const moved = component.positionController.handleMapClickMoveDraft(clickProj);
          expect(moved).toBe(true);
          expect(emittedCoords.at(-1)?.[0]).toBeCloseTo(106.6805, 5);
          expect(emittedCoords.at(-1)?.[1]).toBeCloseTo(10.77, 5);

          componentRef.setInput('isEditingPositionCoordinates', false);
          fixture.detectChanges();
          expect(map.getViewport()?.style.cursor).toBe('');
        }
        sub.unsubscribe();
      });

      it('renders initial pageRows and visibility immediately on initMap in boundary mode', () => {
        fixture.destroy();
        const freshFixture = TestBed.createComponent(MapEditorComponent);
        const freshRef = freshFixture.componentRef;
        const freshCmp = freshFixture.componentInstance;

        freshRef.setInput('entityType', 'boundary');
        freshRef.setInput('showRowsLayer', true);
        freshRef.setInput('pageRows', [
          {
            id: 'row-init-boundary',
            zoneId: 'zone-init-1',
            rowName: 'Luống B1',
            coordinates: [
              [106.68, 10.77],
              [106.682, 10.77],
            ],
            rowVersion: 'VER-B1=',
          },
        ]);
        freshFixture.detectChanges();

        const rowsLayer = freshCmp.rowLineController.getPageRowsLayer();
        const features = rowsLayer.getSource()?.getFeatures() ?? [];
        expect(rowsLayer.getVisible()).toBe(true);
        expect(features).toHaveLength(1);
        expect(features[0].getId()).toBe('row-init-boundary');
        freshFixture.destroy();
      });

      it('renders initial pageRows and visibility immediately on initMap in zone mode', () => {
        fixture.destroy();
        const freshFixture = TestBed.createComponent(MapEditorComponent);
        const freshRef = freshFixture.componentRef;
        const freshCmp = freshFixture.componentInstance;

        freshRef.setInput('entityType', 'zone');
        freshRef.setInput('showRowsLayer', true);
        freshRef.setInput('selectedRowId', 'row-init-zone');
        freshRef.setInput('pageRows', [
          {
            id: 'row-init-zone',
            zoneId: 'zone-init-1',
            rowName: 'Luống Z1',
            coordinates: [
              [106.681, 10.771],
              [106.683, 10.771],
            ],
            rowVersion: 'VER-Z1=',
          },
        ]);
        freshFixture.detectChanges();

        const rowsLayer = freshCmp.rowLineController.getPageRowsLayer();
        const features = rowsLayer.getSource()?.getFeatures() ?? [];
        expect(rowsLayer.getVisible()).toBe(true);
        expect(features).toHaveLength(1);
        expect(features[0].getId()).toBe('row-init-zone');
        freshFixture.destroy();
      });

      it('shows row name via PrimeNG pTooltip on row hover and rich non-blocking p-popover on position hover while allowing click selection', async () => {
        fixture.destroy();
        const freshFixture = TestBed.createComponent(MapEditorComponent);
        const freshRef = freshFixture.componentRef;
        const freshCmp = freshFixture.componentInstance;

        const selectedPositions: string[] = [];
        freshCmp.positionSelect.subscribe((id) => selectedPositions.push(id));

        const hoverSummaryMap = new globalThis.Map<string, PositionHoverSummary>([
          [
            'pos-hover-1',
            {
              positionId: 'pos-hover-1',
              positionCode: 7,
              hasPlant: true,
              rowId: 'row-hover-1',
              rowName: 'Luống Cam 1',
              zoneName: 'Khu A',
              varietyName: 'Cam Sành',
              lifecycleStatus: 'Active',
              plantingDate: '2026-01-15',
              careAttentionCount: 2,
              unresolvedFindingCount: 1,
            },
          ],
        ]);

        freshRef.setInput('entityType', 'boundary');
        freshRef.setInput('mode', 'view');
        freshRef.setInput('readOnly', true);
        freshRef.setInput('showRowsLayer', true);
        freshRef.setInput('showPositionsLayer', true);
        freshRef.setInput('pageRows', [
          {
            id: 'row-hover-1',
            zoneId: 'zone-1',
            rowName: 'Luống Cam 1',
            coordinates: [
              [106.68, 10.77],
              [106.69, 10.77],
            ],
            rowVersion: 'v1',
          },
        ]);
        freshRef.setInput('positions', [
          {
            id: 'pos-hover-1',
            positionCode: 7,
            hasPlant: true,
            coordinates: { longitude: 106.685, latitude: 10.772 },
            rowVersion: 'v1',
          },
        ]);
        freshRef.setInput('positionHoverSummaries', hoverSummaryMap);
        freshFixture.detectChanges();

        const map: unknown = Reflect.get(freshCmp, 'mapInstance');
        expect(map instanceof Map).toBe(true);
        if (map instanceof Map) {
          map.setSize([800, 600]);
          map.getView().setCenter(fromLonLat([106.685, 10.771]));
          map.getView().setResolution(1);
          map.renderSync();

          // 1. Hover over the planting row shows PrimeNG pTooltip with rowName
          const rowPixel = map.getPixelFromCoordinate(fromLonLat([106.682, 10.77]));
          expect(rowPixel).toBeTruthy();
          if (rowPixel) {
            freshCmp.handleMapPointerMove({ pixel: rowPixel });
            freshFixture.detectChanges();
            const tooltipText = document.body.querySelector('.p-tooltip .p-tooltip-text');
            expect(tooltipText?.textContent?.trim()).toBe('Luống Cam 1');
          }

          // 2. Hover over the plant position switches to <p-popover> with rich plant summary & clears row tooltip
          const posPixel = map.getPixelFromCoordinate(fromLonLat([106.685, 10.772]));
          expect(posPixel).toBeTruthy();
          if (posPixel) {
            freshCmp.handleMapPointerMove({ pixel: posPixel });
            freshFixture.detectChanges();
            await Promise.resolve();
            freshFixture.detectChanges();

            const card = document.body.querySelector('[data-testid="map-position-hover-card"]');
            expect(card).toBeTruthy();
            expect(card?.textContent).toContain('#7');
            expect(card?.textContent).toContain('Luống Cam 1');
            expect(card?.textContent).toContain('Cam Sành');

            // 3. Clicking the hovered marker still emits positionSelect and dismisses hover overlays
            const clickEvt = new MapBrowserEvent(
              'singleclick',
              map,
              new PointerEvent('pointerdown'),
            );
            clickEvt.coordinate = fromLonLat([106.685, 10.772]);
            clickEvt.pixel = posPixel;
            map.dispatchEvent(clickEvt);
            freshFixture.detectChanges();
            expect(selectedPositions).toEqual(['pos-hover-1']);
          }
        }

        freshCmp.clearHighlight();
        freshFixture.detectChanges();
        freshFixture.destroy();
      });
    });
  });

  describe('Read-Only Clean Map Surface & Active Edit Overlay Suppression', () => {
    const sampleZones: ZoneDto[] = [
      {
        id: 'zone-1',
        orchardId: 'orchard-1',
        zoneName: 'Zone One',
        zonePolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [106.681, 10.771],
              [106.684, 10.771],
              [106.684, 10.774],
              [106.681, 10.774],
              [106.681, 10.771],
            ],
          ],
        },
        rowVersion: 'rv-1',
      },
      {
        id: 'zone-2',
        orchardId: 'orchard-1',
        zoneName: 'Zone Two',
        zonePolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [106.685, 10.771],
              [106.688, 10.771],
              [106.688, 10.774],
              [106.685, 10.774],
              [106.685, 10.771],
            ],
          ],
        },
        rowVersion: 'rv-2',
      },
    ];

    it('omits floating edit action buttons on the map across boundary, zone, and row when readOnly is true', () => {
      for (const entityType of ['boundary', 'zone', 'row'] as const) {
        for (const isConfigured of [false, true]) {
          componentRef.setInput('readOnly', true);
          componentRef.setInput('mode', 'view');
          componentRef.setInput('entityType', entityType);
          componentRef.setInput('isConfigured', isConfigured);
          fixture.detectChanges();

          expect(fixture.nativeElement.querySelector('.map-action-toolbar')).toBeNull();
          expect(
            fixture.nativeElement.querySelector('[data-testid="map-toolbar-quick-edit-btn"]'),
          ).toBeNull();
        }
      }
    });

    it('suppresses duplicate completeZonesLayer and single-ring highlightLayer overlays while actively editing a zone', () => {
      const firstZoneCoords = sampleZones[0].zonePolygon?.coordinates ?? [];
      componentRef.setInput('entityType', 'zone');
      componentRef.setInput('readOnly', false);
      componentRef.setInput('mode', 'modify');
      componentRef.setInput('showZonesLayer', true);
      componentRef.setInput('selectedZoneId', 'zone-1');
      componentRef.setInput('completeZones', sampleZones);
      componentRef.setInput('coordinates', firstZoneCoords);
      fixture.detectChanges();

      const czLayer = Reflect.get(component, 'completeZonesLayer');
      expect(czLayer).toBeInstanceOf(VectorLayer);
      if (czLayer instanceof VectorLayer) {
        const czStyleFn = czLayer.getStyleFunction();
        const czSource = czLayer.getSource();
        const zone1Feature = czSource?.getFeatureById('zone-1');
        const zone2Feature = czSource?.getFeatureById('zone-2');
        expect(zone1Feature).toBeTruthy();
        expect(zone2Feature).toBeTruthy();
        if (zone1Feature && zone2Feature) {
          const style1 = czStyleFn?.(zone1Feature, 1);
          const style2 = czStyleFn?.(zone2Feature, 1);
          expect(style1).toEqual([]);
          expect(getStylesArray(style2).length).toBeGreaterThan(0);
        }
      }

      const hlLayer = Reflect.get(component, 'highlightLayer');
      expect(hlLayer).toBeInstanceOf(VectorLayer);
      if (hlLayer instanceof VectorLayer) {
        const hlStyleFn = hlLayer.getStyleFunction();
        const singleRingFeature = new Feature({
          geometry: new Polygon([
            (firstZoneCoords[0] ?? []).map((pt) => fromLonLat([pt[0], pt[1]])),
          ]),
        });
        expect(hlStyleFn?.(singleRingFeature, 1)).toEqual([]);

        componentRef.setInput('readOnly', true);
        componentRef.setInput('mode', 'view');
        fixture.detectChanges();
        const viewStyle = hlStyleFn?.(singleRingFeature, 1);
        expect(getStylesArray(viewStyle).length).toBeGreaterThan(0);
      }
    });
  });
});

@Component({
  standalone: true,
  imports: [MapEditorComponent],
  template: `
    <app-map-editor [coordinates]="coords">
      <div editor-header id="test-header">Header Content</div>
      <div editor-body id="test-body">Body Content</div>
      <div editor-footer id="test-footer">Footer Content</div>
    </app-map-editor>
  `,
})
class TestSlotHostComponent {
  coords: PolygonCoordinates = [];
}
