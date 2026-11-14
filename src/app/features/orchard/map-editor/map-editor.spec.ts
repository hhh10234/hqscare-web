import { Component, ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import SimpleGeometry from 'ol/geom/SimpleGeometry';
import ImageTile from 'ol/ImageTile';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { fromLonLat } from 'ol/proj';
import BuilderGroup from 'ol/render/canvas/BuilderGroup';
import { renderFeature } from 'ol/renderer/vector';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Stroke, Style } from 'ol/style';
import TileState from 'ol/TileState';
import { vi } from 'vitest';
import { ZoneDto } from '@api/models/zone-dto';
import {
  CanonicalVertex,
  LineStringCoordinates,
  PolygonCoordinates,
} from '../models/orchard-geo.model';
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
  let component: MapEditorComponent;
  let componentRef: ComponentRef<MapEditorComponent>;
  let fixture: ComponentFixture<MapEditorComponent>;
  let translate: TranslateService;
  let originalFetch: typeof globalThis.fetch;
  let fetchHistory: { url: string; init?: RequestInit }[] = [];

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

  beforeAll(() => {
    globalThis.ResizeObserver = MockResizeObserver;
  });

  beforeEach(async () => {
    fetchHistory = [];
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockImplementation((url: string | URL | Request, init?: RequestInit) => {
        const urlStr = typeof url === 'string' ? url : url.toString();
        fetchHistory.push({ url: urlStr, init });
        if (urlStr.startsWith('https://a.tile.opentopomap.org/')) {
          return Promise.resolve(
            new Response(new Blob(['fake-tile-data'], { type: 'image/png' }), {
              status: 200,
              headers: { 'Content-Type': 'image/png' },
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
    translate.setTranslation('vi', {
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
      Longitude: 'Kinh độ',
      Latitude: 'Vĩ độ',
      Actions: 'Thao tác',
      'No coordinates defined': 'Chưa có tọa độ',
      View: 'Xem',
      'Draw Boundary': 'Vẽ ranh giới',
      'Add Hole': 'Vẽ lỗ thủng',
      'Modify Vertices': 'Sửa điểm',
      'Toggle base map': 'Bật/tắt bản đồ nền',
      'Base map is enabled': 'Bản đồ nền đang bật',
      'Base map is disabled': 'Bản đồ nền đang tắt',
      'Base map controls': 'Điều khiển bản đồ nền',
      'Base Map Privacy Notice': 'Thông báo quyền riêng tư bản đồ nền',
      'The base map uses OpenTopoMap tile services. When enabled, your browser sends your IP address and viewport tile coordinates (X, Y, Z) to OpenTopoMap servers, disclosing your approximate viewing area. No garden polygons, zone names, orchard IDs, user profiles, or credentials are sent.':
        'Bản đồ nền sử dụng dịch vụ ô bản đồ OpenTopoMap. Khi bật, trình duyệt của bạn sẽ gửi địa chỉ IP và tọa độ ô bản đồ vùng xem (X, Y, Z) tới máy chủ OpenTopoMap, làm lộ vùng đang xem ước tính. Không có dữ liệu đa giác vườn, tên phân vùng, mã định danh vườn, hồ sơ người dùng hay thông tin xác thực nào được gửi đi.',
      'Only enable for non-sensitive locations.': 'Chỉ bật tại vị trí không nhạy cảm.',
      'Tile services are provided on a best-effort basis without service level guarantees or SLA. Log and IP retention policies are unverified. Upstream raster tiles are deprecated and transitioning to vector tiles. Do you want to enable the base map?':
        'Dịch vụ ô bản đồ được cung cấp trên cơ sở nỗ lực tối đa không có cam kết chất lượng dịch vụ hoặc SLA. Chính sách lưu giữ nhật ký và địa chỉ IP chưa được xác minh độc lập. Định dạng raster thượng nguồn đã ngừng phát triển và đang chuyển dịch sang vector tiles. Bạn có muốn kích hoạt bản đồ nền không?',
      'About OpenTopoMap': 'Giới thiệu OpenTopoMap',
      Credits: 'Ghi nhận đóng góp',
      Enable: 'Kích hoạt',
      Cancel: 'Hủy',
      'contributors,': 'người đóng góp,',
      'map style:': 'kiểu bản đồ:',
    });
    translate.use('vi');

    fixture = TestBed.createComponent(MapEditorComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    fixture.detectChanges();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    fixture.destroy();
  });

  it('should create and initialize in offline grid mode by default (isTilesEnabled=false)', () => {
    expect(component).toBeTruthy();
    expect(component.isTilesEnabled()).toBe(false);
    expect(component.hasConsentedTilePrivacy()).toBe(false);
    expect(component.showTilePrivacyNotice()).toBe(false);
    expect(component.mode()).toBe('view');
    expect(component.selectedRingIndex()).toBe(0);

    const viewport = fixture.nativeElement.querySelector('.map-viewport');
    expect(viewport.classList.contains('offline-grid')).toBe(true);

    const attribution = fixture.nativeElement.querySelector('.map-attribution');
    expect(attribution).toBeNull();
  });

  it('should not enable tiles via enableTiles input without explicit user consent', () => {
    componentRef.setInput('enableTiles', true);
    fixture.detectChanges();

    expect(component.isTilesEnabled()).toBe(false);
    expect(component.hasConsentedTilePrivacy()).toBe(false);
    const attribution = fixture.nativeElement.querySelector('.map-attribution');
    expect(attribution).toBeNull();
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

  it('should update coordinate via table and preserve polygon closure', () => {
    componentRef.setInput('coordinates', validPolygonCoords);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    // Update vertex 0 longitude
    const mockInput = document.createElement('input');
    mockInput.value = '106.681';
    const mockEvent = new Event('change');
    Object.defineProperty(mockEvent, 'target', { value: mockInput, writable: false });

    component.updateVertexCoordinate(0, 0, mockEvent);

    expect(emittedCoords).toBeTruthy();
    if (!emittedCoords) {
      throw new Error('Expected emittedCoords to be defined');
    }
    const updatedRing = emittedCoords[0];
    expect(updatedRing[0][0]).toBe(106.681);
    // Closure preservation: vertex 4 (last) must match vertex 0
    expect(updatedRing[4][0]).toBe(106.681);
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

  it('should open uncommitted keyboard buffer when starting keyboard ring on empty polygon without fabricating dummy geometry', () => {
    componentRef.setInput('coordinates', []);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    component.startKeyboardRing(0, false);
    fixture.detectChanges();

    // Buffer is open for user manual entry
    expect(component.keyboardBuffer()).not.toBeNull();
    expect(component.keyboardBuffer()?.isHole).toBe(false);
    expect(component.keyboardBuffer()?.ringIndex).toBe(0);

    // No fabricated coordinates are emitted to parent
    expect(emittedCoords).toBeUndefined();

    // Incomplete buffer cannot be committed
    component.commitKeyboardBuffer();
    expect(emittedCoords).toBeUndefined();
    expect(component.keyboardBuffer()?.errors.length).toBeGreaterThan(0);

    // Cancel closes buffer without emitting
    component.cancelKeyboardBuffer();
    expect(component.keyboardBuffer()).toBeNull();
    expect(emittedCoords).toBeUndefined();
  });

  it('should commit valid ring from keyboard buffer and emit coordinates', () => {
    componentRef.setInput('coordinates', []);
    fixture.detectChanges();

    let emittedCoords: PolygonCoordinates | undefined;
    component.coordinatesChange.subscribe((c) => (emittedCoords = c));

    component.startKeyboardRing(0, false);
    // Add 4 closed points to buffer
    component.keyboardBuffer.set({
      ringIndex: 0,
      isHole: false,
      vertices: [
        [106.68, 10.77],
        [106.69, 10.77],
        [106.69, 10.78],
        [106.68, 10.77],
      ],
      errors: [],
    });

    component.commitKeyboardBuffer();
    expect(emittedCoords).toBeDefined();
    expect(emittedCoords).toHaveLength(1);
    const firstRing = emittedCoords?.[0];
    expect(firstRing).toHaveLength(4);
    expect(component.keyboardBuffer()).toBeNull();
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

      // Verify template formatCoord helper safely handles invalid coordinates without throwing
      expect(component.formatCoord(null)).toBe('');
      expect(component.formatCoord(undefined)).toBe('');
      expect(component.formatCoord(NaN)).toBe('');
      expect(component.formatCoord(Infinity)).toBe('');
      expect(component.formatCoord(106.1234567)).toBe('106.123457');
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

      const buttons = toolbar.querySelectorAll('button');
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

      const buttons = toolbar.querySelectorAll('button');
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

  describe('Production OSM Base Map Integration & Lifecycle', () => {
    it('should open PrimeNG privacy notice dialog when toggle button is clicked and consent is false, keeping tiles OFF', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      expect(toggleBtn).toBeTruthy();
      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);

      toggleBtn.click();
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(true);
      expect(component.hasConsentedTilePrivacy()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      expect(dialogEl?.textContent).toMatch(
        /Base Map Privacy Notice|Thông báo quyền riêng tư bản đồ nền/,
      );
    });

    it('should cancel privacy notice on native Cancel button click without enabling tiles or dispatching network requests', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();
      expect(component.showTilePrivacyNotice()).toBe(true);

      const dialogButtons: HTMLButtonElement[] = Array.from(
        document.querySelectorAll('.p-dialog-footer button, .p-dialog button'),
      );
      const cancelBtn = dialogButtons.find(
        (btn) =>
          btn.textContent?.includes('Cancel') ||
          btn.textContent?.includes('Hủy') ||
          btn.classList.contains('p-button-secondary'),
      );
      expect(cancelBtn).toBeTruthy();

      cancelBtn?.click();
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.hasConsentedTilePrivacy()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);

      const viewport = fixture.nativeElement.querySelector('.map-viewport');
      expect(viewport.classList.contains('offline-grid')).toBe(true);
    });

    it('should confirm privacy notice on native Enable button click, attach TileLayer at index 0, render attribution, and preserve vector layers', () => {
      const mapInstance = Reflect.get(component, 'mapInstance');
      const initialLayers = mapInstance.getLayers().getArray();
      expect(initialLayers.length).toBe(8);

      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();

      const dialogButtons: HTMLButtonElement[] = Array.from(
        document.querySelectorAll('.p-dialog-footer button, .p-dialog button'),
      );
      const enableBtn = dialogButtons.find(
        (btn) =>
          btn.textContent?.includes('Enable') ||
          btn.textContent?.includes('Kích hoạt') ||
          btn.classList.contains('p-button-primary'),
      );
      expect(enableBtn).toBeTruthy();

      enableBtn?.click();
      fixture.detectChanges();

      expect(component.hasConsentedTilePrivacy()).toBe(true);
      expect(component.isTilesEnabled()).toBe(true);
      expect(component.showTilePrivacyNotice()).toBe(false);

      const updatedLayers = mapInstance.getLayers().getArray();
      expect(updatedLayers.length).toBe(9);
      expect(updatedLayers[0]).toBe(Reflect.get(component, 'tileLayer'));
      expect(updatedLayers[1]).toBe(component.getBackgroundBoundaryLayer());
      expect(updatedLayers[2]).toBe(component.getBackgroundZoneLayer());
      expect(updatedLayers[3]).toBe(Reflect.get(component, 'completeZonesLayer'));
      expect(updatedLayers[4]).toBe(Reflect.get(component, 'vectorLayer'));
      expect(updatedLayers[5]).toBe(Reflect.get(component, 'highlightLayer'));

      const viewport = fixture.nativeElement.querySelector('.map-viewport');
      expect(viewport.classList.contains('offline-grid')).toBe(false);

      const attribution = fixture.nativeElement.querySelector('.map-attribution');
      expect(attribution).toBeTruthy();
      expect(attribution.textContent).toContain('OpenStreetMap');
      expect(attribution.textContent).toContain('SRTM');
      expect(attribution.textContent).toContain('OpenTopoMap');
      expect(attribution.textContent).toContain('CC-BY-SA');
      expect(attribution.textContent).toContain('người đóng góp,');
      expect(attribution.textContent).toContain('kiểu bản đồ:');

      // Verify EN fallback renders English labels
      translate.use('en');
      fixture.detectChanges();
      const enAttribution = fixture.nativeElement.querySelector('.map-attribution');
      expect(enAttribution.textContent).toContain('contributors,');
      expect(enAttribution.textContent).toContain('map style:');

      // Restore VI for subsequent assertions
      translate.use('vi');
      fixture.detectChanges();

      const links: HTMLAnchorElement[] = Array.from(attribution.querySelectorAll('a'));
      const hrefs = links.map((l) => l.getAttribute('href'));
      expect(hrefs).toContain('https://www.openstreetmap.org/copyright');
      expect(hrefs).toContain('https://viewfinderpanoramas.org/');
      expect(hrefs).toContain('https://opentopomap.org');
      expect(hrefs).toContain('https://creativecommons.org/licenses/by-sa/3.0/');

      // Verify layout contract reserving space from both bottom-left toggle dock and right zoom dock (>= 49px targets)
      expect(attribution.classList.contains('left-20')).toBe(true);
      expect(attribution.classList.contains('right-20')).toBe(true);
      expect(attribution.classList.contains('bottom-1.5')).toBe(true);

      const toggleDockBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      expect(toggleDockBtn.classList.contains('min-w-14')).toBe(true);
      expect(toggleDockBtn.classList.contains('min-h-14')).toBe(true);

      const fitBtn = fixture.nativeElement.querySelector(
        '.map-zoom-dock button[icon="pi pi-expand"]',
      );
      expect(fitBtn).toBeTruthy();
      if (fitBtn instanceof HTMLElement) {
        expect(fitBtn.classList.contains('min-w-14')).toBe(true);
        expect(fitBtn.classList.contains('min-h-14')).toBe(true);
      }
    });

    it('should dismiss privacy notice on native Close (X) button click without enabling tiles', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();
      expect(component.showTilePrivacyNotice()).toBe(true);

      const closeBtn = document.querySelector(
        '.p-dialog-header-actions button, .p-dialog-close-button',
      );
      expect(closeBtn).toBeTruthy();

      if (closeBtn instanceof HTMLButtonElement) {
        closeBtn.click();
      }
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.hasConsentedTilePrivacy()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);
    });

    it('should dismiss privacy notice on Escape key press without enabling tiles', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();
      expect(component.showTilePrivacyNotice()).toBe(true);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(false);
      expect(component.hasConsentedTilePrivacy()).toBe(false);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);
    });

    it('should cleanly detach TileLayer by exact reference on toggle OFF without deleting vector or background layers', () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const mapInstance = Reflect.get(component, 'mapInstance');
      expect(mapInstance.getLayers().getArray().length).toBe(9);

      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click(); // toggles OFF
      fixture.detectChanges();

      expect(component.isTilesEnabled()).toBe(false);

      const currentLayers = mapInstance.getLayers().getArray();
      expect(currentLayers.length).toBe(8);
      expect(currentLayers[0]).toBe(component.getBackgroundBoundaryLayer());
      expect(currentLayers[1]).toBe(component.getBackgroundZoneLayer());
      expect(currentLayers[2]).toBe(Reflect.get(component, 'completeZonesLayer'));
      expect(currentLayers[3]).toBe(Reflect.get(component, 'vectorLayer'));
      expect(currentLayers[4]).toBe(Reflect.get(component, 'highlightLayer'));

      const viewport = fixture.nativeElement.querySelector('.map-viewport');
      expect(viewport.classList.contains('offline-grid')).toBe(true);

      const attribution = fixture.nativeElement.querySelector('.map-attribution');
      expect(attribution).toBeNull();
    });

    it('should settle in-flight loading tiles to EMPTY and decrement real OpenLayers TileQueue loading slots on toggle OFF', () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const map = Reflect.get(component, 'mapInstance');
      const tileQueue = Reflect.get(map, 'tileQueue_');
      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const tiles: ImageTile[] = [];
      for (let i = 0; i < 16; i++) {
        const tile = new ImageTile(
          [3, i, 0],
          TileState.IDLE,
          `https://a.tile.opentopomap.org/3/${i}/0.png`,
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

      const activeLoads: Set<unknown> = Reflect.get(component, 'activeTileLoads');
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

      // Toggling base map back ON should start a fresh generation with 0 loading tiles in queue
      toggleBtn.click();
      fixture.detectChanges();
      expect(component.isTilesEnabled()).toBe(true);
      expect(tileQueue.getTilesLoading()).toBe(0);
    });

    it('should catch AbortError without treating it as provider error or setting tileError', async () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() =>
          Promise.reject(new DOMException('The user aborted a request.', 'AbortError')),
        );

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/0/0/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(component.tileError()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should set tileError on HTTP error or network failure', async () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/0/0/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(component.tileError()).toBe(true);
      expect(mockTile.getState()).toBe(TileState.ERROR);
    });

    it('should discard stale tile fetch callbacks from older generations when rapidly toggled', async () => {
      let resolveFirstFetch!: (val: Response) => void;
      const firstFetchPromise = new Promise<Response>((resolve) => {
        resolveFirstFetch = resolve;
      });

      globalThis.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('0/0/0.png')) {
          return firstFetchPromise;
        }
        return Promise.resolve(new Response(new Blob(['fake-img'])));
      });

      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [0, 0, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/0/0/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      // Rapidly toggle OFF and ON (advancing generation)
      component.toggleTiles(); // OFF -> gen 2
      component.toggleTiles(); // ON -> gen 3
      fixture.detectChanges();

      // Now resolve the old generation fetch
      resolveFirstFetch(new Response(new Blob(['old-tile-img'])));
      await new Promise((r) => setTimeout(r, 10));

      expect(component.tileError()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should clean up all tile loaders, revoke object URLs, and settle tiles on ngOnDestroy', () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [1, 0, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/1/0/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      const activeLoads: Set<{ controller: AbortController }> = Reflect.get(
        component,
        'activeTileLoads',
      );
      expect(activeLoads.size).toBe(1);
      const load = Array.from(activeLoads)[0];
      expect(load.controller.signal.aborted).toBe(false);

      fixture.destroy();

      expect(load.controller.signal.aborted).toBe(true);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should create Blob Object URL and revoke it once image load listener completes', async () => {
      const createObjectURLSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:mock-tile-url');
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);

      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [2, 1, 1],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/2/1/1.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((r) => setTimeout(r, 10));
      expect(createObjectURLSpy).toHaveBeenCalled();

      // Trigger image load event
      const img = mockTile.getImage();
      expect(img).toBeInstanceOf(HTMLImageElement);
      if (img instanceof HTMLImageElement) {
        img.dispatchEvent(new Event('load'));
      }

      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-tile-url');
      createObjectURLSpy.mockRestore();
      revokeObjectURLSpy.mockRestore();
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

    it('should configure custom tile loader with anonymous crossOrigin and origin referrerPolicy', () => {
      component.confirmTilePrivacy();
      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [1, 1, 1],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/1/1/1.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      expect(fetchHistory.length).toBe(1);
      expect(fetchHistory[0].url).toBe('https://a.tile.opentopomap.org/1/1/1.png');
      expect(fetchHistory[0].init?.credentials).toBe('omit');
      expect(fetchHistory[0].init?.referrerPolicy).toBe('origin');
      expect(fetchHistory[0].init?.mode).toBe('cors');
    });

    it('should disclose in privacy notice that base map should only be enabled for non-sensitive locations', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      expect(dialogEl?.textContent).toMatch(
        /Only enable for non-sensitive locations\.|Chỉ bật tại vị trí không nhạy cảm\./,
      );
    });

    it('should unregister ImageTile internal listeners on toggle OFF so late image error or load does not mutate tile state from EMPTY to ERROR', async () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response(new Blob(['fake-png-data']))));

      const mockTile = new ImageTile(
        [3, 0, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/3/0/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      // Wait for fetch to complete and blob URL to be set on img.src
      await new Promise((r) => setTimeout(r, 10));

      const img = mockTile.getImage();
      expect(img).toBeInstanceOf(HTMLImageElement);

      // Now toggle OFF -> cancels and disposes active tile loads
      component.toggleTiles();
      fixture.detectChanges();

      expect(component.isTilesEnabled()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);

      // Simulate late error event dispatched to the old img
      if (img instanceof HTMLImageElement) {
        img.dispatchEvent(new Event('error'));
      }

      // Assert tile state remains EMPTY and is NOT mutated to ERROR
      expect(mockTile.getState()).toBe(TileState.EMPTY);
      expect(component.tileError()).toBe(false);

      // Simulate late load event dispatched to the old img
      if (img instanceof HTMLImageElement) {
        img.dispatchEvent(new Event('load'));
      }

      // Assert tile state remains EMPTY and is NOT mutated to LOADED
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should unregister ImageTile internal listeners on ngOnDestroy so late image error does not mutate tile state', async () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      globalThis.fetch = vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response(new Blob(['fake-png-data']))));

      const mockTile = new ImageTile(
        [3, 1, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/3/1/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      await new Promise((r) => setTimeout(r, 10));

      const img = mockTile.getImage();
      expect(img).toBeInstanceOf(HTMLImageElement);

      // Destroy component fixture
      fixture.destroy();

      expect(mockTile.getState()).toBe(TileState.EMPTY);

      // Late error on destroyed component's image element
      if (img instanceof HTMLImageElement) {
        img.dispatchEvent(new Event('error'));
      }

      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should discard late fetch error from previous generation without setting tileError', async () => {
      let rejectFirstFetch!: (err: Error) => void;
      const firstFetchPromise = new Promise<Response>((_, reject) => {
        rejectFirstFetch = reject;
      });

      globalThis.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('3/2/0.png')) {
          return firstFetchPromise;
        }
        return Promise.resolve(new Response(new Blob(['new-img'])));
      });

      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const mockTile = new ImageTile(
        [3, 2, 0],
        TileState.IDLE,
        'https://a.tile.opentopomap.org/3/2/0.png',
        { crossOrigin: 'anonymous', referrerPolicy: 'origin' },
        tileLoadFn,
      );
      mockTile.load();

      // Rapidly toggle OFF and ON (advancing generation)
      component.toggleTiles(); // OFF -> gen 2
      component.toggleTiles(); // ON -> gen 3
      fixture.detectChanges();

      // Now reject the old fetch with a late error
      rejectFirstFetch(new Error('Late network failure'));
      await new Promise((r) => setTimeout(r, 10));

      expect(component.tileError()).toBe(false);
      expect(mockTile.getState()).toBe(TileState.EMPTY);
    });

    it('should configure XYZ source with OpenTopoMap endpoint, maxZoom 17, and preserve View center/zoom without adding maxZoom 19', () => {
      const map = Reflect.get(component, 'mapInstance');
      const view = map.getView();
      const initialCenter = view.getCenter();
      const initialZoom = view.getZoom();

      // View must not have maxZoom configured (defaults to 28 in OpenLayers)
      expect(view.getMaxZoom()).toBeGreaterThanOrEqual(28);

      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      expect(tileLayer).toBeTruthy();
      const source = tileLayer.getSource();
      expect(source).toBeInstanceOf(XYZ);

      // Verify maxZoom 17 on XYZ source tilegrid
      const tileGrid = source.getTileGrid();
      expect(tileGrid).toBeTruthy();
      expect(tileGrid?.getMaxZoom()).toBe(17);

      // Verify endpoint template
      const urls = source.getUrls();
      expect(urls).toEqual(['https://a.tile.opentopomap.org/{z}/{x}/{y}.png']);

      // Verify View center, resolution, and zoom remain identical after enabling tiles
      expect(view.getCenter()).toEqual(initialCenter);
      expect(view.getZoom()).toBe(initialZoom);

      // Verify user zoom beyond level 17 (e.g. level 18 and 19) updates View resolution normally,
      // while XYZ source tilegrid clamps tile resolution level to maxZoom 17 (returning z = 17 for overzoom)
      view.setZoom(18);
      expect(view.getZoom()).toBe(18);
      const res18 = view.getResolution();
      expect(res18).toBeDefined();
      const tileZ18 = tileGrid?.getZForResolution(res18 ?? 1);
      expect(tileZ18).toBe(17);

      view.setZoom(19);
      expect(view.getZoom()).toBe(19);
      const res19 = view.getResolution();
      expect(res19).toBeDefined();
      const tileZ19 = tileGrid?.getZForResolution(res19 ?? 1);
      expect(tileZ19).toBe(17);

      // Clamped tile coordinates at overzoom level 18/19 produce valid maxZoom 17 tile URLs
      const tileCoordAt18 = tileGrid?.getTileCoordForCoordAndZ(
        initialCenter ?? [0, 0],
        tileZ18 ?? 17,
      );
      expect(tileCoordAt18?.[0]).toBe(17);
      const tileUrlFn = source.getTileUrlFunction();
      const resolvedUrl = tileUrlFn(tileCoordAt18 ?? [17, 0, 0], 1, view.getProjection());
      expect(resolvedUrl).toMatch(/^https:\/\/a\.tile\.opentopomap\.org\/17\/\d+\/\d+\.png$/);

      // Polygon geometry and draft coordinates remain completely unmodified by zooming
      expect(component.coordinates()).toEqual(validPolygonCoords);
    });

    it('should strictly reject URLs violating host guard, settling tile to EMPTY and disposing without network fetch', () => {
      component.confirmTilePrivacy();
      fixture.detectChanges();

      const tileLayer = Reflect.get(component, 'tileLayer');
      const source = tileLayer.getSource();
      const tileLoadFn = source.getTileLoadFunction();

      const invalidUrls = [
        'http://a.tile.opentopomap.org/0/0/0.png', // Non-https
        'https://b.tile.opentopomap.org/0/0/0.png', // Subdomain b
        'https://c.tile.opentopomap.org/0/0/0.png', // Subdomain c
        'https://tile.openstreetmap.org/0/0/0.png', // OSM fallback
        'https://a.tile.opentopomap.org.attacker.com/0/0/0.png', // Hostname prefix attack
        'https://user:pass@a.tile.opentopomap.org/0/0/0.png', // Userinfo/credentials
        'https://a.tile.opentopomap.org:8080/0/0/0.png', // Non-standard port
        'https://a.tile.opentopomap.org/invalid.png', // Non-matching path
        'https://a.tile.opentopomap.org/0/0/0.jpg', // Non-png extension
        'not-a-valid-url', // Malformed URL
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

        expect(mockTile.getState()).toBe(TileState.EMPTY);
        expect(fetchHistory.length).toBe(fetchCountBefore);
      }
    });

    it('should disclose OpenTopoMap details, unverified retention, no SLA, deprecated raster format, and navigate focus on Tab without closing', () => {
      const toggleBtn = fixture.nativeElement.querySelector('.map-tiles-dock button');
      toggleBtn.click();
      fixture.detectChanges();

      const dialogEl = document.querySelector('.p-dialog');
      expect(dialogEl).toBeTruthy();
      const text = dialogEl?.textContent ?? '';

      // Required disclosure elements
      expect(text).toContain('OpenTopoMap');
      expect(text).toMatch(/IP address|địa chỉ IP/);
      expect(text).toMatch(/viewport tile coordinates|tọa độ ô bản đồ vùng xem/);
      expect(text).toMatch(/approximate viewing area|vùng đang xem ước tính/);
      expect(text).toMatch(
        /Only enable for non-sensitive locations|Chỉ bật tại vị trí không nhạy cảm/,
      );
      expect(text).toMatch(/best-effort|nỗ lực tối đa/);
      expect(text).toMatch(/SLA|cam kết chất lượng/);
      expect(text).toMatch(/unverified|chưa được xác minh/);
      expect(text).toMatch(/deprecated|ngừng phát triển/);

      // Required HTTPS documentation and credits links
      const dialogLinks: HTMLAnchorElement[] = Array.from(dialogEl?.querySelectorAll('a') ?? []);
      const hrefs = dialogLinks.map((a) => a.getAttribute('href'));
      expect(hrefs).toContain('https://opentopomap.org/about');
      expect(hrefs).toContain('https://opentopomap.org/credits');

      // Tab navigation: pressing Tab moves focus within dialog without closing it
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      fixture.detectChanges();

      expect(component.showTilePrivacyNotice()).toBe(true);
      expect(component.isTilesEnabled()).toBe(false);
      expect(fetchHistory.length).toBe(0);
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

    it('should handle Escape key to close panel and restore focus to toggle button', () => {
      component.openPanel();
      fixture.detectChanges();
      expect(component.isPanelOpen()).toBe(true);

      const toggleBtn = component.panelToggleBtn();
      expect(toggleBtn).toBeDefined();
      if (!toggleBtn) {
        throw new Error('Toggle button not found');
      }
      const focusSpy = vi.spyOn(toggleBtn.nativeElement, 'focus');

      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      component.handleEscapeKey(escapeEvent);
      fixture.detectChanges();

      expect(component.isPanelOpen()).toBe(false);
      expect(focusSpy).toHaveBeenCalled();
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
          rowCode: 'ROW-01',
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
          rowCode: 'ROW-02',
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

    it('should delegate map singleclick to rowLineController and emit rowSelect', () => {
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      let selectedRowId: string | null = null;
      component.rowSelect.subscribe((id) => {
        selectedRowId = id;
      });

      const clickSpy = vi
        .spyOn(component.rowLineController, 'handleMapClick')
        .mockImplementation(() => {
          component.rowSelect.emit('row-hit-123');
          return true;
        });

      const map = Reflect.get(component, 'mapInstance');
      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.68, 10.77],
        pixel: [100, 100],
      });

      expect(clickSpy).toHaveBeenCalled();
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
        zoneCode: 'Z-01',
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
        zoneCode: 'Z-02',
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
      expect(map.getLayers().getArray().length).toBe(8);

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

    it('should select complete zone on singleclick in zone view mode and prioritize active draft over complete zones', () => {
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

      // 1. Singleclick hitting a complete zone feature emits zoneSelect
      const alphaFeature = component.getCompleteZonesSource()?.getFeatureById('zone-alpha');
      vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation((_pixel, callback) => {
        if (typeof callback === 'function' && alphaFeature) {
          return callback(alphaFeature, completeLayer);
        }
        return undefined;
      });

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.685, 10.775],
        pixel: [100, 100],
      });
      fixture.detectChanges();

      expect(emittedZoneId).toBe('zone-alpha');

      // 2. Active draft ring hit takes priority over complete zones
      emittedZoneId = null;
      componentRef.setInput('coordinates', validPolygonCoords);
      fixture.detectChanges();

      const draftFeature = Reflect.get(component, 'vectorSource').getFeatures()[0];
      const draftLayer = Reflect.get(component, 'vectorLayer');

      vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation(
        (_pixel: unknown, callback: unknown, options: unknown) => {
          if (
            options &&
            typeof options === 'object' &&
            'layerFilter' in options &&
            typeof options.layerFilter === 'function' &&
            options.layerFilter(draftLayer)
          ) {
            if (typeof callback === 'function') {
              return callback(draftFeature, draftLayer);
            }
          }
          return undefined;
        },
      );

      const draftGeom = draftFeature.getGeometry();
      expect(draftGeom).toBeInstanceOf(Polygon);
      if (!(draftGeom instanceof Polygon)) {
        throw new Error('Expected Polygon geometry');
      }
      const edgePoint = draftGeom.getCoordinates()[0][0];

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: edgePoint,
        pixel: [100, 100],
      });
      fixture.detectChanges();

      // Priority went to ring selection and panel open, not zoneSelect
      expect(emittedZoneId).toBeNull();
      expect(component.isPanelOpen()).toBe(true);

      // 3. In row mode, singleclick does not emit zoneSelect
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.685, 10.775],
        pixel: [100, 100],
      });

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
          rowCode: 'R01',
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
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(0);
      expect(draftEmitted).toBe(false);
      expect(canonicalEmitted).toBe(false);

      // Switch back to row
      componentRef.setInput('entityType', 'row');
      fixture.detectChanges();

      expect(component.rowLineController.getActive()).toBe(true);
      expect(draftLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(farLayer.getSource()?.getFeatures()).toHaveLength(1);
      expect(rowsLayer.getSource()?.getFeatures()).toHaveLength(1);
    });

    it('should reset keyboard buffer and selectedRingIndex when switching between boundary and zone entities', () => {
      componentRef.setInput('entityType', 'boundary');
      fixture.detectChanges();

      component.startKeyboardRing(0, false);
      expect(component.keyboardBuffer()).not.toBeNull();

      // Switch to zone: uncommitted keyboard buffer from boundary must be discarded
      componentRef.setInput('entityType', 'zone');
      fixture.detectChanges();

      expect(component.keyboardBuffer()).toBeNull();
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
      componentRef.setInput('entityType', 'row');
      componentRef.setInput('readOnly', true);
      componentRef.setInput('pageRows', [
        {
          id: 'readonly-row-hit',
          zoneId: 'z1',
          rowCode: 'RO-01',
          rowName: 'Readonly Row',
          coordinates: [
            [106.68, 10.77],
            [106.69, 10.78],
          ],
          rowVersion: 'v1',
        },
      ]);
      fixture.detectChanges();

      let selectedRowId: string | null = null;
      component.rowSelect.subscribe((id) => {
        selectedRowId = id;
      });

      const map = Reflect.get(component, 'mapInstance');
      if (!map) {
        throw new Error('Expected Map instance');
      }

      const pageRowsLayer = component.rowLineController.getPageRowsLayer();
      const hitFeature = new Feature({
        id: 'readonly-row-hit',
        geometry: new Point([0, 0]),
      });

      vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation(
        (pixel: unknown, callback: unknown) => {
          if (typeof callback === 'function') {
            return callback(hitFeature, pageRowsLayer, hitFeature.getGeometry());
          }
          return undefined;
        },
      );

      map.dispatchEvent({
        type: 'singleclick',
        coordinate: [106.685, 10.775],
        pixel: [100, 100],
      });

      expect(selectedRowId).toBe('readonly-row-hit');
    });

    it('should not reset context, refit, or clear completeZones when keyboard buffer opens, edits, commits, or cancels', () => {
      const mockZone: ZoneDto = {
        id: 'cz-1',
        orchardId: 'orchard-1',
        zoneCode: 'Z01',
        zoneName: 'Zone One',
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
      componentRef.setInput('completeZones', [mockZone]);
      fixture.detectChanges();

      const czSource = Reflect.get(component, 'completeZonesSource');
      expect(czSource?.getFeatures()).toHaveLength(1);

      const mapInstance = Reflect.get(component, 'mapInstance');
      if (!(mapInstance instanceof Map)) {
        throw new Error('Expected mapInstance to be an instance of Map');
      }

      const fitSpy = vi.spyOn(mapInstance.getView(), 'fit');
      const resetContextSpy = vi.spyOn(component.rowLineController, 'resetContext');

      // 1. Open keyboard buffer
      component.startKeyboardRing(0, false);
      fixture.detectChanges();

      expect(component.keyboardBuffer()).not.toBeNull();
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(resetContextSpy).not.toHaveBeenCalled();
      expect(fitSpy).not.toHaveBeenCalled();

      // 2. Edit coordinate via HTMLInputElement event and verify buffer values
      const inputLng = document.createElement('input');
      inputLng.value = '106.685';
      inputLng.addEventListener('input', (e) => component.updateBufferVertexCoordinate(1, 0, e));
      inputLng.dispatchEvent(new Event('input'));

      const inputLat = document.createElement('input');
      inputLat.value = '10.775';
      inputLat.addEventListener('input', (e) => component.updateBufferVertexCoordinate(1, 1, e));
      inputLat.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const buf = component.keyboardBuffer();
      expect(buf).not.toBeNull();
      expect(buf?.vertices[1][0]).toBeCloseTo(106.685, 5);
      expect(buf?.vertices[1][1]).toBeCloseTo(10.775, 5);
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(resetContextSpy).not.toHaveBeenCalled();
      expect(fitSpy).not.toHaveBeenCalled();

      // 3. Commit keyboard buffer
      const emittedCoords: PolygonCoordinates[] = [];
      component.coordinatesChange.subscribe((coords) => {
        emittedCoords.push(coords);
      });
      component.commitKeyboardBuffer();
      fixture.detectChanges();

      expect(component.keyboardBuffer()).toBeNull();
      expect(emittedCoords).toHaveLength(1);
      const committed = emittedCoords[0];
      expect(committed[0][1][0]).toBeCloseTo(106.685, 5);
      expect(committed[0][1][1]).toBeCloseTo(10.775, 5);
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(resetContextSpy).not.toHaveBeenCalled();
      expect(fitSpy).not.toHaveBeenCalled();

      // 4. Open and Cancel buffer
      component.startKeyboardRing(0, false);
      fixture.detectChanges();
      expect(component.keyboardBuffer()).not.toBeNull();

      component.cancelKeyboardBuffer();
      fixture.detectChanges();

      expect(component.keyboardBuffer()).toBeNull();
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(resetContextSpy).not.toHaveBeenCalled();
      expect(fitSpy).not.toHaveBeenCalled();
    });

    it('should not clear context sources on selectedRingIndex changes, but actual contextEpoch change cancels buffer and clears sources', () => {
      const mockZone2: ZoneDto = {
        id: 'cz-2',
        orchardId: 'orchard-1',
        zoneCode: 'Z02',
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

      // Open buffer and select different ring
      component.startKeyboardRing(1, true);
      component.selectedRingIndex.set(1);
      fixture.detectChanges();

      expect(component.keyboardBuffer()).not.toBeNull();
      expect(czSource?.getFeatures()).toHaveLength(1);
      expect(vSource?.getFeatures()).toHaveLength(1);

      // Now fire true contextEpoch change
      componentRef.setInput('contextEpoch', 99);
      fixture.detectChanges();

      // Keyboard buffer cancelled, sources cleared
      expect(component.keyboardBuffer()).toBeNull();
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
          rowCode: 'R-PRE',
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
          rowCode: 'R-FRESH',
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

    it('should render layer controls dock with touch target buttons when showLayerControlsDock is true', () => {
      componentRef.setInput('showLayerControlsDock', true);
      fixture.detectChanges();

      const dock = fixture.nativeElement.querySelector('.map-layer-controls-dock');
      expect(dock).toBeTruthy();
      const buttons = dock.querySelectorAll('button');
      expect(buttons.length).toBe(4);
      for (const btn of buttons) {
        expect(btn.classList.contains('min-w-14')).toBe(true);
        expect(btn.classList.contains('min-h-14')).toBe(true);
      }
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
        zoneCode: 'Z-HIT',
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
      expect(fill.getColor()).toBe('rgba(245, 158, 11, 0.2)');

      // Check secondary outline
      const outlineStyle = styleArr.find((s) => s.getStroke()?.getColor() === '#ffffff');
      if (!outlineStyle) {
        throw new Error('Expected outlineStyle on selected zone');
      }
      const outlineStroke = outlineStyle.getStroke();
      if (!outlineStroke) {
        throw new Error('Expected outlineStroke on outlineStyle');
      }
      expect(outlineStroke.getWidth()).toBe(5.5);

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
      expect(fill.getColor()).toBe('rgba(21, 128, 61, 0.15)');

      // Outer contrast outline
      const contrastStyle = styleArr.find((s) => s.getStroke()?.getColor() === '#ffffff');
      if (!contrastStyle) {
        throw new Error('Expected contrastStyle on boundary outer');
      }
      const contrastStroke = contrastStyle.getStroke();
      if (!contrastStroke) {
        throw new Error('Expected contrastStroke on contrastStyle');
      }
      expect(contrastStroke.getWidth()).toBe(5);

      // Outer solid green stroke
      const outerStrokeStyle = styleArr.find(
        (s) => s.getStroke()?.getColor() === '#15803d' && s.getStroke()?.getWidth() === 3,
      );
      if (!outerStrokeStyle) {
        throw new Error('Expected outerStrokeStyle on boundary');
      }
      expect(outerStrokeStyle).toBeDefined();

      // Hole interior fill cue
      const holeCueStyle = styleArr.find((s) => {
        const f = s.getFill();
        return f && f.getColor() === 'rgba(255, 255, 255, 0.55)';
      });
      if (!holeCueStyle) {
        throw new Error('Expected holeCueStyle with rgba(255, 255, 255, 0.55) fill');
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

      // Hole dashed stroke
      const holeDashedStyle = styleArr.find(
        (s) =>
          s.getStroke()?.getColor() === '#15803d' &&
          s.getStroke()?.getWidth() === 2 &&
          Array.isArray(s.getStroke()?.getLineDash()),
      );
      if (!holeDashedStyle) {
        throw new Error('Expected holeDashedStyle on boundary hole');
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

      // Normal active vertex handles style on vectorLayer: CircleStyle with radius 5, green fill, white stroke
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
      expect(fill.getColor()).toBe('#15803d');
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

      const unselGreen = unselArr.find((s) => s.getStroke()?.getColor() === '#16a34a');
      if (!unselGreen) {
        throw new Error('Expected unselGreen');
      }
      const unselStroke = unselGreen.getStroke();
      if (!unselStroke) {
        throw new Error('Expected unselStroke');
      }
      expect(unselStroke.getWidth()).toBe(2);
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
        (s) => s.getStroke()?.getColor() === '#15803d' && !s.getStroke()?.getLineDash(),
      );
      if (!outer) {
        throw new Error('Expected outer stroke on background boundary');
      }
      const outerStroke = outer.getStroke();
      if (!outerStroke) {
        throw new Error('Expected outerStroke');
      }
      expect(outerStroke.getWidth()).toBe(2);

      // Hole interior cue fill on background boundary
      const holeCue = arr.find((s) => {
        const f = s.getFill();
        return f && f.getColor() === 'rgba(255, 255, 255, 0.55)';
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
          s.getStroke()?.getColor() === '#15803d' && Array.isArray(s.getStroke()?.getLineDash()),
      );
      if (!hole) {
        throw new Error('Expected hole dashed stroke on background boundary');
      }
      const holeStroke = hole.getStroke();
      if (!holeStroke) {
        throw new Error('Expected holeStroke');
      }
      expect(holeStroke.getWidth()).toBe(2);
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

    it('should bind has-legend-open and responsive min-height classes to canvas container according to rendered legend open/close state', () => {
      const container = fixture.nativeElement.querySelector('.map-canvas-container');
      expect(container instanceof HTMLElement).toBe(true);
      if (container instanceof HTMLElement) {
        expect(container.classList.contains('map-canvas-container')).toBe(true);
        expect(container.classList.contains('flex-1')).toBe(true);
        expect(container.classList.contains('h-full')).toBe(true);
        expect(container.classList.contains('min-h-0')).toBe(true);
        expect(container.classList.contains('shrink-0')).toBe(false);

        // When legend is closed:
        expect(container.classList.contains('has-legend-open')).toBe(false);
        expect(container.classList.contains('min-h-[12rem]')).toBe(true);
        expect(container.classList.contains('sm:min-h-[16rem]')).toBe(true);
        expect(container.classList.contains('min-h-[20rem]')).toBe(false);
        expect(container.classList.contains('sm:min-h-[22rem]')).toBe(false);
        expect(container.classList.contains('h-56')).toBe(false);
        expect(container.classList.contains('sm:h-72')).toBe(false);

        // Open legend
        component.isLegendOpen.set(true);
        fixture.detectChanges();
        expect(container.classList.contains('has-legend-open')).toBe(true);
        expect(container.classList.contains('flex-1')).toBe(true);
        expect(container.classList.contains('h-full')).toBe(true);
        expect(container.classList.contains('min-h-0')).toBe(true);
        expect(container.classList.contains('shrink-0')).toBe(false);
        expect(container.classList.contains('min-h-[20rem]')).toBe(true);
        expect(container.classList.contains('sm:min-h-[22rem]')).toBe(true);
        expect(container.classList.contains('min-h-[12rem]')).toBe(false);
        expect(container.classList.contains('sm:min-h-[16rem]')).toBe(false);
        expect(container.classList.contains('h-96')).toBe(false);
        expect(container.classList.contains('sm:h-[26rem]')).toBe(false);

        // Close legend
        component.isLegendOpen.set(false);
        fixture.detectChanges();
        expect(container.classList.contains('has-legend-open')).toBe(false);
        expect(container.classList.contains('min-h-[12rem]')).toBe(true);
        expect(container.classList.contains('sm:min-h-[16rem]')).toBe(true);
        expect(container.classList.contains('min-h-[20rem]')).toBe(false);
        expect(container.classList.contains('sm:min-h-[22rem]')).toBe(false);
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

      expect(viewportWrapper?.classList.contains('flex-1')).toBe(true);
      expect(viewportWrapper?.classList.contains('h-full')).toBe(true);
      expect(viewportWrapper?.classList.contains('min-h-0')).toBe(true);
      expect(viewportWrapper?.classList.contains('flex-col')).toBe(true);

      expect(canvasContainer?.classList.contains('flex-1')).toBe(true);
      expect(canvasContainer?.classList.contains('h-full')).toBe(true);
      expect(canvasContainer?.classList.contains('min-h-0')).toBe(true);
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
      // Exterior fill (Polygon), exterior stroke (LineString), hole interior fill (Polygon), hole stroke (LineString)
      expect(styles.length).toBe(4);

      const results = styles.map((s) => verifyFeatureStyleWithInstalledRenderer(bgFeature, s));
      expect(results.map((r) => r.geometryType)).toEqual([
        'Polygon',
        'LineString',
        'Polygon',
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

      // View mode: zone amber fill + 2 exterior strokes + 1 hole dashed stroke = 4 styles
      const viewStyles = getStylesArray(styleFn?.(vecFeature, 1));
      expect(viewStyles.length).toBe(4);

      const viewResults = viewStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(vecFeature, s),
      );
      expect(viewResults.map((r) => r.geometryType)).toEqual([
        'Polygon',
        'LineString',
        'LineString',
        'LineString',
      ]);
      for (const r of viewResults) {
        expect(r.isImageStyle).toBe(false);
        expect(r.builderTypes.length).toBeGreaterThan(0);
        expect(r.instructionCount).toBeGreaterThan(0);
      }

      // Edit mode: adds vertex handles MultiPoint = 5 styles
      componentRef.setInput('mode', 'modify');
      fixture.detectChanges();

      const editFeature = vecLayer?.getSource()?.getFeatures()[0];
      if (!editFeature) {
        throw new Error('Expected active zone vector feature in modify mode');
      }

      const editStyles = getStylesArray(styleFn?.(editFeature, 1));
      expect(editStyles.length).toBe(5);

      const editResults = editStyles.map((s) =>
        verifyFeatureStyleWithInstalledRenderer(editFeature, s),
      );
      // First 4 styles are vector outline/fill styles
      for (let i = 0; i < 4; i++) {
        expect(editResults[i].isImageStyle).toBe(false);
        expect(editResults[i].builderTypes.length).toBeGreaterThan(0);
        expect(editResults[i].instructionCount).toBeGreaterThan(0);
      }
      // 5th style is vertex handle image style
      expect(editResults[4].isImageStyle).toBe(true);
      expect(editResults[4].geometryType).toBe('MultiPoint');
      expect(editStyles[4].getImage()).toBeInstanceOf(CircleStyle);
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

      const rawStyle = highlightLayer.getStyle();
      if (!(rawStyle instanceof Style)) {
        throw new Error('Expected highlight style to be an instance of Style');
      }
      const hlStyle = rawStyle;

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
