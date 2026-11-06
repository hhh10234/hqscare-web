import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import Draw from 'ol/interaction/Draw';
import Map from 'ol/Map';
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

  it('should update page rows and render line features with rowCode', () => {
    const sampleRows: RowItemModel[] = [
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
    ];

    controller.updatePageRows(sampleRows, 'test-row-1');

    const pageRowsLayer = controller.getPageRowsLayer();
    const source = pageRowsLayer.getSource();
    expect(source?.getFeatures()).toHaveLength(2);

    const feature1 = source?.getFeatureById('test-row-1');
    expect(feature1?.get('rowCode')).toBe('ROW-01');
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
  });

  it('should trigger row selection callback on handleMapClick when row feature is hit', () => {
    let selectedId: string | null = null;
    controller.setOnRowSelect((id) => {
      selectedId = id;
    });

    const sampleRows: RowItemModel[] = [
      {
        id: 'row-target',
        zoneId: 'zone-1',
        rowCode: 'R-01',
        rowName: 'Target Row',
        coordinates: [
          [0, 0],
          [1, 1],
        ],
        rowVersion: 'v1',
      },
    ];
    controller.updatePageRows(sampleRows, null);

    // Mock forEachFeatureAtPixel to simulate hitting row-target
    vi.spyOn(map, 'forEachFeatureAtPixel').mockImplementation((pixel, callback) => {
      const pageRowsLayer = controller.getPageRowsLayer();
      const geom = new Point([0, 0]);
      const feature = new Feature({ id: 'row-target', geometry: geom });
      if (typeof callback === 'function') {
        return callback(feature, pageRowsLayer, geom);
      }
      return feature;
    });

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
});
