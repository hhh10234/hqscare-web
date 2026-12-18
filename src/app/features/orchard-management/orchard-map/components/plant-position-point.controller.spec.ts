import Point from 'ol/geom/Point';
import Map from 'ol/Map';
import View from 'ol/View';
import { fromLonLat } from 'ol/proj';
import Style from 'ol/style/Style';
import { PlantPositionPointController } from './plant-position-point.controller';

/** Minimal ResizeObserver stub for OpenLayers Map initialization in jsdom. */
class MockResizeObserver {
  /** Starts observing an element. */
  observe(): void {
    // No-op in jsdom
  }

  /** Stops observing an element. */
  unobserve(): void {
    // No-op in jsdom
  }

  /** Disconnects all observed elements. */
  disconnect(): void {
    // No-op in jsdom
  }
}

describe('PlantPositionPointController', () => {
  let controller: PlantPositionPointController;
  let target: HTMLDivElement;
  let map: Map;

  beforeAll(() => {
    globalThis.ResizeObserver = MockResizeObserver;
  });

  beforeEach(() => {
    controller = new PlantPositionPointController();
    target = document.createElement('div');
    Object.defineProperty(target, 'clientWidth', { value: 600, configurable: true });
    Object.defineProperty(target, 'clientHeight', { value: 400, configurable: true });
    document.body.appendChild(target);

    map = new Map({
      target,
      view: new View({
        center: fromLonLat([106.68, 10.77]),
        zoom: 16,
      }),
    });
    map.setSize([600, 400]);
    const origin = fromLonLat([106.68, 10.77]);
    vi.spyOn(map, 'getCoordinateFromPixel').mockImplementation((px: number[]) => [
      origin[0] + px[0],
      origin[1] + px[1],
    ]);
    vi.spyOn(map, 'getPixelFromCoordinate').mockImplementation((coord: number[]) => [
      coord[0] - origin[0],
      coord[1] - origin[1],
    ]);
    controller.attach(map);
  });

  afterEach(() => {
    controller.dispose();
    map.setTarget(undefined);
    target.remove();
  });

  it('renders saved positions, preview positions, and hits closest saved point within tolerance', () => {
    controller.updatePositions(
      [
        {
          id: 'pos-1',
          positionCode: 1,
          hasPlant: false,
          coordinates: { longitude: 106.68, latitude: 10.77 },
          rowVersion: 'rv-1',
        },
        {
          id: 'pos-2',
          positionCode: 2,
          hasPlant: true,
          coordinates: { longitude: 106.685, latitude: 10.775 },
          rowVersion: 'rv-2',
        },
      ],
      'pos-1',
      [],
    );

    const savedFeatures = controller.getSavedPositionsLayer().getSource()?.getFeatures() ?? [];
    expect(savedFeatures.length).toBe(2);

    const pixel1 = map.getPixelFromCoordinate(fromLonLat([106.68, 10.77]));
    const hit = controller.findHitPositionFeature({ pixel: [pixel1[0] + 4, pixel1[1] - 3] });
    expect(hit).not.toBeNull();
    expect(hit?.get('id')).toBe('pos-1');

    const miss = controller.findHitPositionFeature({ pixel: [pixel1[0] + 50, pixel1[1] + 50] });
    expect(miss).toBeNull();

    controller.updatePreviewPositions([
      {
        positionCode: 3,
        coordinates: { longitude: 106.682, latitude: 10.772 },
        measureAlongRow: 2,
        expectedAction: 'Create',
        existingPositionId: null,
      },
    ]);
    expect(controller.getPreviewPositionsLayer().getSource()?.getFeatures().length).toBe(1);
  });

  it('updates coordinate draft via click-to-move and hides saved markers when visibility is off', () => {
    const updates: [number, number][] = [];
    controller.setOnDraftCoordinateChange(([lng, lat]) => updates.push([lng, lat]));

    controller.setCoordinateDraft(
      {
        positionId: 'pos-1',
        positionCode: 1,
        coordinates: [106.68, 10.77],
      },
      true,
    );

    expect(controller.getActiveDraftLayer().getSource()?.getFeatures().length).toBe(1);

    const movedProj = fromLonLat([106.6812345, 10.7712345]);
    const moved = controller.handleMapClickMoveDraft(movedProj);
    expect(moved).toBe(true);
    expect(updates.length).toBe(1);
    expect(updates[0][0]).toBeCloseTo(106.6812345, 5);
    expect(updates[0][1]).toBeCloseTo(10.7712345, 5);

    controller.setPositionsVisibility(false);
    expect(controller.getSavedPositionsLayer().getVisible()).toBe(false);
    expect(controller.getPreviewPositionsLayer().getVisible()).toBe(false);
    expect(controller.findHitPositionFeature({ pixel: [300, 200] })).toBeNull();
  });

  it('uses dark halo stroke (#0f172a) with light text (#f8fafc) on satellite surface and light halo (#ffffff) with dark text (#0f172a) on light surface', () => {
    controller.updatePositions(
      [
        {
          id: 'pos-sat',
          positionCode: 1,
          hasPlant: true,
          coordinates: { longitude: 106.68, latitude: 10.77 },
          rowVersion: 'rv-1',
        },
      ],
      'pos-sat',
      [],
    );
    controller.updatePreviewPositions([
      {
        positionCode: 2,
        coordinates: { longitude: 106.682, latitude: 10.772 },
        measureAlongRow: 1.5,
        expectedAction: 'Create',
        existingPositionId: null,
      },
    ]);

    const savedFeature = controller.getSavedPositionsLayer().getSource()?.getFeatures()[0];
    const previewFeature = controller.getPreviewPositionsLayer().getSource()?.getFeatures()[0];
    const savedStyleFn = controller.getSavedPositionsLayer().getStyleFunction();
    const previewStyleFn = controller.getPreviewPositionsLayer().getStyleFunction();
    expect(savedFeature).toBeDefined();
    expect(previewFeature).toBeDefined();
    expect(savedStyleFn).toBeDefined();
    expect(previewStyleFn).toBeDefined();
    if (!savedFeature || !previewFeature || !savedStyleFn || !previewStyleFn) {
      return;
    }

    const extractLabelColors = (
      rawStyle: Style | Style[] | void,
    ): { fill: unknown; stroke: unknown } => {
      const styleList = Array.isArray(rawStyle) ? rawStyle : rawStyle ? [rawStyle] : [];
      const textStyle = styleList.map((item) => item.getText()).find((txt) => Boolean(txt));
      return {
        fill: textStyle?.getFill()?.getColor(),
        stroke: textStyle?.getStroke()?.getColor(),
      };
    };

    controller.setSurface('satellite');
    expect(extractLabelColors(savedStyleFn(savedFeature, 1))).toEqual({
      fill: '#f8fafc',
      stroke: '#0f172a',
    });
    expect(extractLabelColors(previewStyleFn(previewFeature, 1))).toEqual({
      fill: '#f8fafc',
      stroke: '#0f172a',
    });

    controller.setSurface('light');
    expect(extractLabelColors(savedStyleFn(savedFeature, 1))).toEqual({
      fill: '#0f172a',
      stroke: '#ffffff',
    });
    expect(extractLabelColors(previewStyleFn(previewFeature, 1))).toEqual({
      fill: '#0f172a',
      stroke: '#ffffff',
    });
  });

  it('snaps click-to-move and live drag onto active row constraint while preserving draft feature instance', () => {
    const updates: [number, number][] = [];
    controller.setOnDraftCoordinateChange(([lng, lat]) => updates.push([lng, lat]));

    controller.setActiveRowConstraint(
      [
        [106.68, 10.77],
        [106.682, 10.77],
      ],
      true,
    );

    controller.setCoordinateDraft(
      {
        positionId: 'pos-snap',
        positionCode: 1,
        coordinates: [106.681, 10.77],
      },
      true,
    );

    const draftSource = controller.getActiveDraftLayer().getSource();
    const initialFeature = draftSource?.getFeatures()[0];
    expect(initialFeature).toBeDefined();

    // Updating draft coords for the same target preserves the Feature instance
    controller.setCoordinateDraft(
      {
        positionId: 'pos-snap',
        positionCode: 1,
        coordinates: [106.6815, 10.77],
      },
      true,
    );
    expect(draftSource?.getFeatures()[0]).toBe(initialFeature);

    // Click north of the east-west row snaps cleanly onto lat ~10.77
    const offRowClick = fromLonLat([106.6805, 10.771]);
    expect(controller.handleMapClickMoveDraft(offRowClick)).toBe(true);
    expect(updates.at(-1)?.[0]).toBeCloseTo(106.6805, 5);
    expect(updates.at(-1)?.[1]).toBeCloseTo(10.77, 5);

    // Live geometry mutation during Modify drag snaps back onto the row line
    const geom = initialFeature?.getGeometry();
    expect(geom instanceof Point).toBe(true);
    if (!(geom instanceof Point)) {
      return;
    }
    geom.setCoordinates(fromLonLat([106.6812, 10.7715]));
    expect(updates.at(-1)?.[0]).toBeCloseTo(106.6812, 5);
    expect(updates.at(-1)?.[1]).toBeCloseTo(10.77, 5);

    // Hover check within pixel tolerance around draft marker
    const currentCoords = geom.getCoordinates();
    const px = map.getPixelFromCoordinate(currentCoords);
    expect(controller.isPointNearActiveDraft([px[0] + 2, px[1] - 2])).toBe(true);
    expect(controller.isPointNearActiveDraft([px[0] + 40, px[1] + 40])).toBe(false);

    // Disabling snapToRow lets off-row clicks remain off-row
    controller.setActiveRowConstraint(
      [
        [106.68, 10.77],
        [106.682, 10.77],
      ],
      false,
    );
    expect(controller.handleMapClickMoveDraft(fromLonLat([106.6812, 10.7715]))).toBe(true);
    expect(updates.at(-1)?.[1]).toBeCloseTo(10.7715, 5);
  });
});
