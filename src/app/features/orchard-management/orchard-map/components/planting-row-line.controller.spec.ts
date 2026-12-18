import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import Map from 'ol/Map';
import { fromLonLat, toLonLat } from 'ol/proj';
import View from 'ol/View';
import {
  CanonicalVertex,
  FarPlantPosition,
  LineStringCoordinates,
  RowItemModel,
} from '../models/orchard-geo.model';
import { PlantingRowLineController } from './planting-row-line.controller';

describe('PlantingRowLineController', () => {
  let controller: PlantingRowLineController;
  let map: Map;
  let targetDiv: HTMLDivElement;
  let originalResizeObserver: typeof globalThis.ResizeObserver;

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
    originalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver;
  });

  afterAll(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });

  beforeEach(() => {
    targetDiv = document.createElement('div');
    document.body.appendChild(targetDiv);
    map = new Map({
      target: targetDiv,
      view: new View({
        center: [0, 0],
        zoom: 2,
      }),
    });
    controller = new PlantingRowLineController();
    controller.attach(map);
  });

  afterEach(() => {
    controller.dispose();
    map.dispose();
    document.body.removeChild(targetDiv);
  });

  it('should attach all three vector layers to the map instance', () => {
    const layers = map.getLayers().getArray();
    expect(layers).toHaveLength(3);
  });

  it('should update page rows and render line features with row names', () => {
    const sampleRows: RowItemModel[] = [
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
    ];

    controller.updatePageRows(sampleRows, 'test-row-1');

    const pageRowsLayer = controller.getPageRowsLayer();
    const source = pageRowsLayer.getSource();
    expect(source?.getFeatures()).toHaveLength(2);

    const feature1 = source?.getFeatureById('test-row-1');
    expect(feature1?.get('rowName')).toBe(sampleRows[0].rowName);
    expect(feature1?.getGeometry()).toBeInstanceOf(LineString);
  });

  it('should update active draft geometry and canonical vertices', () => {
    const coords: LineStringCoordinates = [
      [106.68, 10.77],
      [106.685, 10.775],
      [106.69, 10.78],
    ];
    const canonical: CanonicalVertex[] = [
      { id: 'v-0', lon: 106.68, lat: 10.77 },
      { id: 'v-1', lon: 106.685, lat: 10.775 },
      { id: 'v-2', lon: 106.69, lat: 10.78 },
    ];

    controller.updateActiveDraft(coords, canonical);

    const draftLayer = controller.getActiveDraftLayer();
    const source = draftLayer.getSource();
    const features = source?.getFeatures() || [];
    expect(features).toHaveLength(1);
    expect(features[0].getGeometry()).toBeInstanceOf(LineString);
  });

  it('should update far positions overlay with formatted distance', () => {
    const farPositions: FarPlantPosition[] = [
      {
        positionId: 'pos-1',
        positionCode: 101,
        distanceMeters: 2.15432,
        coordinates: [106.681, 10.771],
      },
    ];

    controller.updateFarPositions(farPositions);

    const farLayer = controller.getFarPositionsOverlayLayer();
    const source = farLayer.getSource();
    const features = source?.getFeatures() || [];
    expect(features).toHaveLength(1);
    expect(features[0].getGeometry()).toBeInstanceOf(Point);
    expect(features[0].get('positionCode')).toBe(101);

    const farStyleFn = farLayer.getStyleFunction();
    const farStyles = farStyleFn?.(features[0], 1);
    const farStyleArr = Array.isArray(farStyles) ? farStyles : farStyles ? [farStyles] : [];
    expect(farStyleArr[0]?.getText()?.getText()).toBe('2.15 m');
  });

  it('should trigger row selection callback on handleMapClick when row feature is hit', () => {
    let selectedId: string | null = null;
    controller.setOnRowSelect((id) => {
      selectedId = id;
    });

    const origin = fromLonLat([106.0, 10.0]);
    vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px: number[]) => [
      origin[0] + px[0],
      origin[1] + px[1],
    ]);
    vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord: number[]) => [
      coord[0] - origin[0],
      coord[1] - origin[1],
    ]);

    const toPt = (x: number, y: number): [number, number] => {
      const coord = toLonLat([origin[0] + x, origin[1] + y]);
      return [coord[0] ?? 0, coord[1] ?? 0];
    };

    const sampleRows: RowItemModel[] = [
      {
        id: 'row-target',
        zoneId: 'zone-1',
        rowName: 'Target Row',
        coordinates: [toPt(90, 100), toPt(110, 100)],
        rowVersion: 'v1',
      },
    ];
    controller.updatePageRows(sampleRows, null);

    const mockEvt = {
      pixel: [100, 100],
    };

    const hit = controller.handleMapClick(mockEvt);
    expect(hit).toBe(true);
    expect(selectedId).toBe('row-target');
  });

  it('should clean up layers and interactions on dispose', () => {
    expect(map.getLayers().getArray()).toHaveLength(3);
    controller.dispose();
    expect(map.getLayers().getArray()).toHaveLength(0);
  });

  it('should switch interaction modes between view, draw-line, and modify', () => {
    controller.setInteractionMode('draw-line');
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw'),
    ).toBe(true);

    controller.setInteractionMode('modify');
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Modify'),
    ).toBe(true);

    controller.setInteractionMode('view');
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw'),
    ).toBe(false);
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Modify'),
    ).toBe(false);
  });

  it('should create canonical baseline when updateActiveDraft is called without canonicalVertices and rollback on vertex count mismatch during modifyend', () => {
    const coords: LineStringCoordinates = [
      [106.68, 10.77],
      [106.69, 10.78],
    ];
    controller.updateActiveDraft(coords);

    const draftSource = controller.getActiveDraftLayer().getSource();
    if (!draftSource) {
      throw new Error('Expected activeDraftLayer source');
    }
    const feature = draftSource.getFeatures()[0];
    const geom = feature.getGeometry();
    if (!(geom instanceof LineString)) {
      throw new Error('Expected LineString geometry');
    }
    const initialProjected = geom.getCoordinates().map((c) => [...c]);

    controller.setInteractionMode('modify');
    const modifyInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Modify');
    if (!modifyInteraction) {
      throw new Error('Expected Modify interaction');
    }

    modifyInteraction.dispatchEvent('modifystart');
    // Simulate unexpected 3-vertex geometry (count mismatch vs 2-vertex baseline)
    geom.setCoordinates([...initialProjected, [12000000, 1200000]]);
    modifyInteraction.dispatchEvent('modifyend');

    // Should roll back to 2-vertex baseline
    expect(geom.getCoordinates()).toHaveLength(2);
    expect(geom.getCoordinates()[0][0]).toBeCloseTo(initialProjected[0][0], 5);
  });

  it('should clear activeDraftSource if modifyend fires without a valid baseline', () => {
    const draftSource = controller.getActiveDraftLayer().getSource();
    if (!draftSource) {
      throw new Error('Expected activeDraftLayer source');
    }
    draftSource.addFeature(
      new Feature({
        geometry: new LineString([
          [0, 0],
          [100, 100],
        ]),
      }),
    );

    controller.setInteractionMode('modify');
    const modifyInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Modify');
    if (!modifyInteraction) {
      throw new Error('Expected Modify interaction');
    }

    modifyInteraction.dispatchEvent('modifyend');
    expect(draftSource.getFeatures()).toHaveLength(0);
  });

  it('should call finishDrawing on active Draw interaction when finishActiveDraw is invoked', () => {
    controller.setInteractionMode('draw-line');
    const drawInteraction = map
      .getInteractions()
      .getArray()
      .find((i): i is Draw => i instanceof Draw);
    if (!drawInteraction) {
      throw new Error('Expected Draw interaction');
    }

    const finishSpy = vi.spyOn(drawInteraction, 'finishDrawing');
    controller.finishActiveDraw();
    expect(finishSpy).toHaveBeenCalledOnce();
  });

  it('should deactivate controller, remove interactions, reset cursor, and suppress click selection', () => {
    controller.setInteractionMode('draw-line');
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw'),
    ).toBe(true);

    const viewport = map.getViewport();
    expect(viewport).toBeDefined();
    if (!viewport) {
      throw new Error('Viewport required');
    }
    viewport.style.cursor = 'crosshair';

    controller.setActive(false);
    expect(controller.getActive()).toBe(false);
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw'),
    ).toBe(false);
    expect(viewport.style.cursor).toBe('');

    let selectedId: string | null = null;
    controller.setOnRowSelect((id) => {
      selectedId = id;
    });
    const hit = controller.handleMapClick({ pixel: [100, 100] });
    expect(hit).toBe(false);
    expect(selectedId).toBeNull();
  });

  it('should invalidate stale drawend callback when mode changed or controller deactivated', () => {
    let draftResult: LineStringCoordinates | null = null;
    controller.setOnDraftChange((coords) => {
      draftResult = coords;
    });

    controller.setInteractionMode('draw-line');
    const drawInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Draw');
    expect(drawInteraction).toBeDefined();

    const testFeature = new Feature({
      geometry: new LineString([
        [0, 0],
        [100, 100],
      ]),
    });

    // Deactivate before drawend fires
    controller.setActive(false);

    drawInteraction?.dispatchEvent(new DrawEvent('drawend', testFeature));

    expect(draftResult).toBeNull();

    // Reactivate and switch mode to modify
    controller.setActive(true);
    controller.setInteractionMode('modify');

    drawInteraction?.dispatchEvent(new DrawEvent('drawend', testFeature));

    expect(draftResult).toBeNull();
  });

  it('should invalidate stale modify callbacks across activation toggles', () => {
    let canonicalResult: CanonicalVertex[] | null = null;
    controller.setOnCanonicalUpdate((vertices) => {
      canonicalResult = vertices;
    });

    const coords: LineStringCoordinates = [
      [106.68, 10.77],
      [106.69, 10.78],
    ];
    controller.updateActiveDraft(coords);
    controller.setInteractionMode('modify');

    const modifyInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Modify');
    expect(modifyInteraction).toBeDefined();

    modifyInteraction?.dispatchEvent('modifystart');

    // Deactivate before modifyend fires
    controller.setActive(false);

    modifyInteraction?.dispatchEvent('modifyend');
    expect(canonicalResult).toBeNull();
  });

  it('should clear transient sources and baselines on clearTransientSources and setActive(false)', () => {
    controller.updatePageRows(
      [
        {
          id: 'row-1',
          zoneId: 'z-1',
          rowName: 'Row 1',
          coordinates: [
            [106.68, 10.77],
            [106.69, 10.78],
          ],
          rowVersion: 'v1',
        },
      ],
      'row-1',
    );
    controller.updateActiveDraft([
      [106.68, 10.77],
      [106.69, 10.78],
    ]);
    controller.updateFarPositions([
      {
        positionId: 'pos-1',
        positionCode: 1,
        distanceMeters: 3.5,
        coordinates: [106.685, 10.775],
      },
    ]);

    expect(controller.getPageRowsLayer().getSource()?.getFeatures()).toHaveLength(1);
    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(1);
    expect(controller.getFarPositionsOverlayLayer().getSource()?.getFeatures()).toHaveLength(1);

    controller.clearTransientSources();

    expect(controller.getPageRowsLayer().getSource()?.getFeatures()).toHaveLength(0);
    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(0);
    expect(controller.getFarPositionsOverlayLayer().getSource()?.getFeatures()).toHaveLength(0);

    // Populate again and test setActive(false) clears sources
    controller.updateActiveDraft([
      [106.68, 10.77],
      [106.69, 10.78],
    ]);
    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(1);
    controller.setActive(false);
    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(0);
  });

  it('should reset context, increment generation, remove interactions, and clear transient sources', () => {
    let draftResult: LineStringCoordinates | null = null;
    controller.setOnDraftChange((coords) => {
      draftResult = coords;
    });

    controller.setInteractionMode('draw-line');
    const drawInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Draw');
    if (!drawInteraction) {
      throw new Error('Expected Draw interaction');
    }

    controller.updateActiveDraft([
      [106.68, 10.77],
      [106.69, 10.78],
    ]);
    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(1);

    controller.resetContext();

    expect(controller.getActiveDraftLayer().getSource()?.getFeatures()).toHaveLength(0);
    expect(
      map
        .getInteractions()
        .getArray()
        .some((i) => i.constructor.name === 'Draw'),
    ).toBe(false);

    // Stale draw interaction callback dispatch after resetContext must be ignored
    const testFeature = new Feature({
      geometry: new LineString([
        [0, 0],
        [100, 100],
      ]),
    });
    drawInteraction.dispatchEvent(new DrawEvent('drawend', testFeature));
    expect(draftResult).toBeNull();
  });

  it('should invalidate stale modify callbacks across resetContext and reactivation', () => {
    let canonicalResult: CanonicalVertex[] | null = null;
    controller.setOnCanonicalUpdate((vertices) => {
      canonicalResult = vertices;
    });

    const coords: LineStringCoordinates = [
      [106.68, 10.77],
      [106.69, 10.78],
    ];
    controller.updateActiveDraft(coords);
    controller.setInteractionMode('modify');

    const modifyInteraction = map
      .getInteractions()
      .getArray()
      .find((i) => i.constructor.name === 'Modify');
    if (!modifyInteraction) {
      throw new Error('Expected Modify interaction');
    }

    modifyInteraction.dispatchEvent('modifystart');

    // Reset context before modifyend
    controller.resetContext();

    modifyInteraction.dispatchEvent('modifyend');
    expect(canonicalResult).toBeNull();

    // Reactivate and verify stale callback from prior generation still ignored
    controller.setActive(true);
    modifyInteraction.dispatchEvent('modifyend');
    expect(canonicalResult).toBeNull();
  });

  it('should apply exact selected style with amber stroke and 4px width vs 2px slate unselected', () => {
    const sampleRows: RowItemModel[] = [
      {
        id: 'selected-row',
        zoneId: 'zone-1',
        rowName: 'Row One',
        coordinates: [
          [106.68, 10.77],
          [106.69, 10.78],
        ],
        rowVersion: 'v1',
      },
      {
        id: 'unselected-row',
        zoneId: 'zone-1',
        rowName: 'Row Two',
        coordinates: [
          [106.685, 10.775],
          [106.695, 10.785],
        ],
        rowVersion: 'v1',
      },
    ];

    controller.updatePageRows(sampleRows, 'selected-row');

    const layer = controller.getPageRowsLayer();
    const styleFn = layer.getStyleFunction();
    if (!styleFn) {
      throw new Error('Expected style function on pageRowsLayer');
    }

    const featureSel = layer.getSource()?.getFeatureById('selected-row');
    const featureUnsel = layer.getSource()?.getFeatureById('unselected-row');
    if (!featureSel || !featureUnsel) {
      throw new Error('Expected features in pageRowsLayer source');
    }

    const stylesSel = styleFn(featureSel, 1);
    const stylesUnsel = styleFn(featureUnsel, 1);
    if (!stylesSel || !stylesUnsel) {
      throw new Error('Expected styles returned from styleFn');
    }

    const styleArrSel = Array.isArray(stylesSel) ? stylesSel : [stylesSel];
    const styleArrUnsel = Array.isArray(stylesUnsel) ? stylesUnsel : [stylesUnsel];
    const casingSel = styleArrSel[0]?.getStroke();
    const coreSel = styleArrSel[1]?.getStroke();
    const casingUnsel = styleArrUnsel[0]?.getStroke();
    const coreUnsel = styleArrUnsel[1]?.getStroke();
    if (!casingSel || !coreSel || !casingUnsel || !coreUnsel) {
      throw new Error('Expected dual-stroke casing + core defined on style');
    }

    expect(coreSel.getColor()).toBe('#f59e0b');
    expect(coreSel.getWidth()).toBe(4);
    expect(casingSel.getWidth()).toBeGreaterThan(coreSel.getWidth() ?? 0);

    // Light surface unselected rows use deep sky blue #0284c7
    expect(coreUnsel.getColor()).toBe('#0284c7');
    expect(coreUnsel.getWidth()).toBe(2.5);

    // Satellite / dark surface unselected rows switch to bright yellow #fde047
    controller.setSurface('satellite');
    const satUnsel = styleFn(featureUnsel, 1);
    const satArr = Array.isArray(satUnsel) ? satUnsel : satUnsel ? [satUnsel] : [];
    expect(satArr[1]?.getStroke()?.getColor()).toBe('#fde047');

    controller.setSurface('dark');
    const darkUnsel = styleFn(featureUnsel, 1);
    const darkArr = Array.isArray(darkUnsel) ? darkUnsel : darkUnsel ? [darkUnsel] : [];
    expect(darkArr[1]?.getStroke()?.getColor()).toBe('#fde047');

    // Declutter enabled and static canvas line labels omitted (shown via hover tooltip instead)
    expect(Boolean(layer.getDeclutter())).toBe(true);
    expect(styleArrSel.every((s) => !s.getText())).toBe(true);
    expect(styleArrUnsel.every((s) => !s.getText())).toBe(true);
  });

  it('should toggle visibility across all three planting row layers synchronously', () => {
    expect(controller.getPageRowsLayer().getVisible()).toBe(true);
    expect(controller.getActiveDraftLayer().getVisible()).toBe(true);
    expect(controller.getFarPositionsOverlayLayer().getVisible()).toBe(true);

    controller.setRowsVisibility(false);

    expect(controller.getPageRowsLayer().getVisible()).toBe(false);
    expect(controller.getActiveDraftLayer().getVisible()).toBe(false);
    expect(controller.getFarPositionsOverlayLayer().getVisible()).toBe(false);

    controller.setRowsVisibility(true);

    expect(controller.getPageRowsLayer().getVisible()).toBe(true);
    expect(controller.getActiveDraftLayer().getVisible()).toBe(true);
    expect(controller.getFarPositionsOverlayLayer().getVisible()).toBe(true);
  });

  it('should suppress handleMapClick and row selection callback when pageRowsLayer is hidden', () => {
    let selectedRowId: string | null = null;
    controller.setOnRowSelect((id) => {
      selectedRowId = id;
    });

    const sampleRows: RowItemModel[] = [
      {
        id: 'row-hidden-test',
        zoneId: 'zone-1',
        rowName: 'Hidden Row',
        coordinates: [
          [106.68, 10.77],
          [106.69, 10.78],
        ],
        rowVersion: 'v1',
      },
    ];
    controller.updatePageRows(sampleRows, null);

    // Mock computePixelDistanceToLine to simulate hitting the row feature within 8px tolerance
    vi.spyOn(controller, 'computePixelDistanceToLine').mockReturnValue(3);

    // When rows layer is hidden
    controller.setRowsVisibility(false);
    const hitWhenHidden = controller.handleMapClick({ pixel: [100, 100] });

    expect(hitWhenHidden).toBe(false);
    expect(selectedRowId).toBeNull();

    // When rows layer is visible
    controller.setRowsVisibility(true);
    const hitWhenVisible = controller.handleMapClick({ pixel: [100, 100] });

    expect(hitWhenVisible).toBe(true);
    expect(selectedRowId).toBe('row-hidden-test');
  });

  it('should apply active draft styles with solid magenta #d946ef stroke, casing halo, and radius 5 handles', () => {
    controller.updateActiveDraft([
      [106.68, 10.77],
      [106.69, 10.78],
    ]);

    const layer = controller.getActiveDraftLayer();
    const styleFn = layer.getStyleFunction();
    if (!styleFn) {
      throw new Error('Expected style function on activeDraftLayer');
    }

    const feature = layer.getSource()?.getFeatures()[0];
    if (!feature) {
      throw new Error('Expected draft feature in activeDraftSource');
    }

    const styles = styleFn(feature, 1);
    if (!styles) {
      throw new Error('Expected styles returned from active draft styleFn');
    }

    const styleArr = Array.isArray(styles) ? styles : [styles];
    expect(styleArr.length).toBeGreaterThanOrEqual(4); // casing + magenta core line + 2 vertex handles

    // Casing then magenta line stroke
    const coreStroke = styleArr[1]?.getStroke();
    expect(coreStroke?.getColor()).toBe('#d946ef');
    expect(coreStroke?.getWidth()).toBe(3.5);

    // Subsequent styles are vertex handles (Point geometries)
    const handleStyle = styleArr[2];
    const circle = handleStyle?.getImage();
    expect(circle).toBeDefined();
  });

  it('should define LINE_HIT_TOLERANCE_PX as exactly 8 CSS pixels', () => {
    expect(PlantingRowLineController.LINE_HIT_TOLERANCE_PX).toBe(8);
  });

  it('should find closest hit row within 8px tolerance and apply stable tie-break', () => {
    map.setSize([800, 600]);

    const origin = fromLonLat([106.0, 10.0]);
    vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px: number[]) => [
      origin[0] + px[0],
      origin[1] + px[1],
    ]);
    vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord: number[]) => [
      coord[0] - origin[0],
      coord[1] - origin[1],
    ]);

    const toPt = (x: number, y: number): [number, number] => {
      const coord = toLonLat([origin[0] + x, origin[1] + y]);
      return [coord[0] ?? 0, coord[1] ?? 0];
    };

    // Add two parallel rows:
    // row-b at y = 100
    // row-a at y = 110
    const sampleRows: RowItemModel[] = [
      {
        id: 'row-b',
        zoneId: 'zone-1',
        rowName: 'Row B',
        coordinates: [toPt(100, 100), toPt(200, 100)],
        rowVersion: 'v1',
      },
      {
        id: 'row-a',
        zoneId: 'zone-1',
        rowName: 'Row A',
        coordinates: [toPt(100, 110), toPt(200, 110)],
        rowVersion: 'v1',
      },
    ];
    controller.updatePageRows(sampleRows, null);

    // Case 1: row-b is closer (3px) than row-a (7px), both <= 8px -> row-b wins
    let hit = controller.findHitRowFeature({ pixel: [150, 103] });
    expect(hit?.get('id')).toBe('row-b');

    // Case 2: row-a is closer (3px) than row-b (7px), both <= 8px -> row-a wins
    hit = controller.findHitRowFeature({ pixel: [150, 107] });
    expect(hit?.get('id')).toBe('row-a');

    // Case 3: Tied distance (|diff| = 0 < 0.5px) at y = 105 (5px to both) -> alphanumeric ID wins ('row-a' before 'row-b')
    hit = controller.findHitRowFeature({ pixel: [150, 105] });
    expect(hit?.get('id')).toBe('row-a');

    // Case 4: 8px tolerance inclusive test: click at [150, 118] (dist to row-a = 8px <= 8px, dist to row-b = 18px > 8px) -> row-a wins
    hit = controller.findHitRowFeature({ pixel: [150, 118] });
    expect(hit?.get('id')).toBe('row-a');

    // Case 5: Distance > 8px (outside tolerance): click at [150, 119] (dist to row-a = 9px > 8px, dist to row-b = 19px > 8px) -> returns null
    hit = controller.findHitRowFeature({ pixel: [150, 119] });
    expect(hit).toBeNull();
  });

  it('omits static canvas labels from page row styles while preserving rowName metadata for hover tooltips', () => {
    const rowWithoutCode: RowItemModel = {
      id: 'row-name-fallback',
      zoneId: 'zone-1',
      rowName: 'Cam lọa 1',
      coordinates: [
        [106.68, 10.77],
        [106.69, 10.78],
      ],
      rowVersion: 'v1',
    };
    controller.updatePageRows([rowWithoutCode], null);

    const layer = controller.getPageRowsLayer();
    const styleFn = layer.getStyleFunction();
    const feature = layer.getSource()?.getFeatureById('row-name-fallback');
    if (!styleFn || !feature) {
      throw new Error('Expected styleFn and fallback-label row feature');
    }

    expect(feature.get('rowName')).toBe('Cam lọa 1');
    const styles = styleFn(feature, 1);
    const styleArr = Array.isArray(styles) ? styles : styles ? [styles] : [];
    expect(styleArr.every((s) => !s.getText())).toBe(true);

    controller.setHoveredRowId('row-name-fallback');
    const hoverStyles = styleFn(feature, 1);
    const hoverArr = Array.isArray(hoverStyles) ? hoverStyles : hoverStyles ? [hoverStyles] : [];
    expect(hoverArr).toHaveLength(0);
  });

  it('tracks active draw point counts and undoes last point or aborts when 1 point remains', () => {
    const counts: number[] = [];
    controller.setOnDrawPointCountChange((count) => counts.push(count));
    controller.setInteractionMode('draw-line');

    const draw = map
      .getInteractions()
      .getArray()
      .find((interaction): interaction is Draw => interaction instanceof Draw);
    expect(draw).toBeDefined();
    if (!draw) {
      return;
    }

    // Before drawstart, undoLastDrawPoint is a no-op
    expect(controller.undoLastDrawPoint()).toBe(false);

    const sketchGeom = new LineString([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    const sketchFeature = new Feature({ geometry: sketchGeom });
    draw.dispatchEvent(new DrawEvent('drawstart', sketchFeature));
    expect(counts[counts.length - 1]).toBe(2);

    const removeLastSpy = vi.spyOn(draw, 'removeLastPoint').mockImplementation(() => {
      sketchGeom.setCoordinates([
        [0, 0],
        [2, 2],
      ]);
    });
    const abortSpy = vi.spyOn(draw, 'abortDrawing').mockImplementation(() => {
      draw.dispatchEvent(new DrawEvent('drawabort', sketchFeature));
    });

    // Undo second point -> drops to 1 placed point
    expect(controller.undoLastDrawPoint()).toBe(true);
    expect(removeLastSpy).toHaveBeenCalledTimes(1);
    expect(counts[counts.length - 1]).toBe(1);

    // Undo final remaining point -> aborts sketch and resets count to 0
    expect(controller.undoLastDrawPoint()).toBe(true);
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(counts[counts.length - 1]).toBe(0);
    expect(controller.undoLastDrawPoint()).toBe(false);
  });
});
