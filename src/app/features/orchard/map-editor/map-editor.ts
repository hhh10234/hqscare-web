import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  model,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import type { EventsKey } from 'ol/events.js';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import MultiPoint from 'ol/geom/MultiPoint';
import Polygon from 'ol/geom/Polygon';
import ImageTile from 'ol/ImageTile';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import Map from 'ol/Map';
import { unByKey } from 'ol/Observable.js';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style } from 'ol/style';
import TileState from 'ol/TileState';
import View from 'ol/View';
import { ZoneDto } from '@api/models/zone-dto';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  LinearRing,
  LineStringCoordinates,
  MapInteractionMode,
  PolygonCoordinates,
  Position2D,
  RowItemModel,
  RowMapInteractionMode,
  toPosition2D,
} from '../models/orchard-geo.model';
import {
  calculateLineStringExtent,
  calculatePolygonExtent,
  deepCloneCoordinates,
  hasExtremeWebMercatorCoordinates,
  isStructurallyValidLineString,
  isStructurallyValidPolygon,
  validateLinearRing,
  validatePolygonCoordinates,
} from '../utils/orchard-geo.util';
import { GeometryErrorFormatPipe } from '../workspace/geometry-error-format.pipe';
import { PlantingRowLineController } from './planting-row-line.controller';

/**
 * Interface representing a selectable ring in the polygon (exterior or hole).
 */
export interface RingOption {
  index: number;
  label: string;
  isHole: boolean;
  vertexCount: number;
}

/**
 * Dedicated keyboard editing buffer for exterior and hole rings.
 * Allows entering and adjusting coordinates with explicit commit/cancel,
 * eliminating fabricated dummy coordinates.
 */
export interface KeyboardRingBuffer {
  ringIndex: number;
  isHole: boolean;
  vertices: Position2D[];
  errors: string[];
}

/**
 * Tracks an active tile load lifecycle, coordinating network cancellation,
 * DOM image event listeners, Blob Object URL revocation, and OpenLayers tile settlement.
 */
interface ActiveTileLoad {
  readonly generation: number;
  readonly tile: ImageTile;
  readonly controller: AbortController;
  img: HTMLImageElement | null;
  objectUrl: string | null;
  imgLoadListener: (() => void) | null;
  imgErrorListener: (() => void) | null;
}

/**
 * Aligns modified ring vertices to baseline projected vertices using dynamic programming sequence alignment.
 * Preserves the identity of vertices that were moved together or moved individually,
 * distinguishing pre-existing duplicate pairs from newly introduced coincident vertices.
 *
 * @param {number[][]} modRing - Current modified ring vertices in projected coordinates.
 * @param {number[][]} baseProjRing - Baseline ring vertices before editing.
 * @returns {Array<number | null>} Array matching modRing length where each entry is the matched baseline index or null.
 */
export function alignRingVertices(
  modRing: number[][],
  baseProjRing: number[][],
): (number | null)[] {
  const m = modRing.length;
  const n = baseProjRing.length;
  if (m === 0) {
    return [];
  }
  if (n === 0) {
    return new Array<null>(m).fill(null);
  }

  const GAP_PENALTY = -2;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  const backtrack: ('diag' | 'up' | 'left')[][] = Array.from({ length: m + 1 }, () =>
    new Array<'diag' | 'up' | 'left'>(n + 1).fill('up'),
  );

  for (let i = 1; i <= m; i++) {
    dp[i][0] = i * GAP_PENALTY;
    backtrack[i][0] = 'up';
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = j * GAP_PENALTY;
    backtrack[0][j] = 'left';
  }

  for (let i = 1; i <= m; i++) {
    const mPt = modRing[i - 1];
    for (let j = 1; j <= n; j++) {
      const bPt = baseProjRing[j - 1];
      const isExact = Math.abs(mPt[0] - bPt[0]) < 1e-6 && Math.abs(mPt[1] - bPt[1]) < 1e-6;

      const isModCoincident =
        i > 1 &&
        Math.abs(mPt[0] - modRing[i - 2][0]) < 1e-7 &&
        Math.abs(mPt[1] - modRing[i - 2][1]) < 1e-7;
      const isBaseCoincident =
        j > 1 &&
        Math.abs(bPt[0] - baseProjRing[j - 2][0]) < 1e-7 &&
        Math.abs(bPt[1] - baseProjRing[j - 2][1]) < 1e-7;

      let matchScore: number;
      if (isExact) {
        matchScore = 10;
      } else if (isModCoincident && isBaseCoincident) {
        matchScore = 8;
      } else {
        matchScore = 1;
      }

      const diagScore = dp[i - 1][j - 1] + matchScore;
      const upScore = dp[i - 1][j] + GAP_PENALTY;
      const leftScore = dp[i][j - 1] + GAP_PENALTY;

      if (diagScore >= upScore && diagScore >= leftScore) {
        dp[i][j] = diagScore;
        backtrack[i][j] = 'diag';
      } else if (upScore >= leftScore) {
        dp[i][j] = upScore;
        backtrack[i][j] = 'up';
      } else {
        dp[i][j] = leftScore;
        backtrack[i][j] = 'left';
      }
    }
  }

  const result: (number | null)[] = new Array<null>(m).fill(null);
  let curI = m;
  let curJ = n;

  while (curI > 0 || curJ > 0) {
    if (curI > 0 && curJ > 0 && backtrack[curI][curJ] === 'diag') {
      result[curI - 1] = curJ - 1;
      curI--;
      curJ--;
    } else if (curI > 0 && (curJ === 0 || backtrack[curI][curJ] === 'up')) {
      result[curI - 1] = null;
      curI--;
    } else {
      curJ--;
    }
  }

  return result;
}

/**
 * Deduplicates adjacent and closing coincident pairs in a modified linear ring that became
 * coincident as a direct result of an edit, while preserving pre-existing coincident pairs
 * and untouched canonical coordinates bit-exact.
 *
 * @param {number[][]} modRing - Modified projected coordinates from OpenLayers geometry.
 * @param {number[][]} baseProjRing - Baseline projected coordinates before edit.
 * @param {Position2D[]} canonRing - Baseline canonical WGS84 coordinates before edit.
 * @returns {{ collapsedProjRing: number[][]; collapsedWgs84Ring: LinearRing; distinctCount: number }} Deduplicated ring representations and distinct vertex count.
 */
export function deduplicateChangedCoincidentRing(
  modRing: number[][],
  baseProjRing: number[][],
  canonRing: Position2D[],
): { collapsedProjRing: number[][]; collapsedWgs84Ring: LinearRing; distinctCount: number } {
  if (modRing.length === 0) {
    return { collapsedProjRing: [], collapsedWgs84Ring: [], distinctCount: 0 };
  }

  // 1. Identify which adjacent pairs in baseProjRing were already coincident
  const preExistingAdjacentCoincident: { p1: number[]; p2: number[] }[] = [];
  for (let j = 0; j < baseProjRing.length - 1; j++) {
    const b1 = baseProjRing[j];
    const b2 = baseProjRing[j + 1];
    if (Math.abs(b1[0] - b2[0]) < 1e-7 && Math.abs(b1[1] - b2[1]) < 1e-7) {
      preExistingAdjacentCoincident.push({ p1: b1, p2: b2 });
    }
  }

  // 2. Align modified ring vertices to baseline vertices to preserve moved coincident pair identities
  const modToBase = alignRingVertices(modRing, baseProjRing);

  const isPreExistingPair = (
    prevModIdx: number,
    currModIdx: number,
    p1: number[],
    p2: number[],
  ): boolean => {
    // Check 1: Did coordinates match an untouched pre-existing coincident pair?
    const coordMatch = preExistingAdjacentCoincident.some(
      (pair) =>
        Math.abs(pair.p1[0] - p1[0]) < 1e-6 &&
        Math.abs(pair.p1[1] - p1[1]) < 1e-6 &&
        Math.abs(pair.p2[0] - p2[0]) < 1e-6 &&
        Math.abs(pair.p2[1] - p2[1]) < 1e-6,
    );
    if (coordMatch) {
      return true;
    }

    // Check 2: Through sequence alignment, were the two vertices adjacent and coincident in baseProjRing?
    const baseIdx1 = modToBase[prevModIdx];
    const baseIdx2 = modToBase[currModIdx];
    if (
      baseIdx1 !== null &&
      baseIdx2 !== null &&
      baseIdx1 !== undefined &&
      baseIdx2 !== undefined
    ) {
      const isAdjacentInBase = Math.abs(baseIdx1 - baseIdx2) === 1;
      if (isAdjacentInBase) {
        const bp1 = baseProjRing[baseIdx1];
        const bp2 = baseProjRing[baseIdx2];
        if (bp1 && bp2 && Math.abs(bp1[0] - bp2[0]) < 1e-7 && Math.abs(bp1[1] - bp2[1]) < 1e-7) {
          return true;
        }
      }
    }

    return false;
  };

  const isUntouchedBase = (p: number[]): boolean => {
    return baseProjRing.some(
      (bp) => Math.abs(p[0] - bp[0]) < 1e-6 && Math.abs(p[1] - bp[1]) < 1e-6,
    );
  };

  // 3. Collapse newly coincident adjacent pairs
  const collapsed: number[][] = [];
  const collapsedSourceIndices: number[] = [];

  for (let i = 0; i < modRing.length; i++) {
    const pt = modRing[i];
    if (collapsed.length === 0) {
      collapsed.push(pt);
      collapsedSourceIndices.push(i);
      continue;
    }

    const prevPt = collapsed[collapsed.length - 1];
    const prevModIdx = collapsedSourceIndices[collapsedSourceIndices.length - 1];
    const isCoincident = Math.abs(pt[0] - prevPt[0]) < 1e-7 && Math.abs(pt[1] - prevPt[1]) < 1e-7;

    if (isCoincident) {
      if (isPreExistingPair(prevModIdx, i, prevPt, pt)) {
        collapsed.push(pt);
        collapsedSourceIndices.push(i);
      } else {
        const currentUntouched = isUntouchedBase(pt);
        const prevUntouched = isUntouchedBase(prevPt);
        if (currentUntouched && !prevUntouched) {
          collapsed[collapsed.length - 1] = pt;
          collapsedSourceIndices[collapsedSourceIndices.length - 1] = i;
        }
      }
    } else {
      collapsed.push(pt);
      collapsedSourceIndices.push(i);
    }
  }

  // 4. Ensure closing point matches first point bit-exact
  if (collapsed.length > 1) {
    collapsed[collapsed.length - 1] = [collapsed[0][0], collapsed[0][1]];
  }

  // 5. Check closing coincidence: penultimate point vs first point
  if (collapsed.length > 2) {
    const penult = collapsed[collapsed.length - 2];
    const penultModIdx = collapsedSourceIndices[collapsed.length - 2];
    const first = collapsed[0];
    const firstModIdx = collapsedSourceIndices[0];
    const isClosingCoincident =
      Math.abs(penult[0] - first[0]) < 1e-7 && Math.abs(penult[1] - first[1]) < 1e-7;

    if (isClosingCoincident) {
      const basePenultIdx = modToBase[penultModIdx];
      const baseFirstIdx = modToBase[firstModIdx];
      let wasPreExistingClosing = false;

      if (
        basePenultIdx !== null &&
        baseFirstIdx !== null &&
        basePenultIdx !== undefined &&
        baseFirstIdx !== undefined
      ) {
        const bp = baseProjRing[basePenultIdx];
        const bf = baseProjRing[baseFirstIdx];
        if (bp && bf && Math.abs(bp[0] - bf[0]) < 1e-7 && Math.abs(bp[1] - bf[1]) < 1e-7) {
          wasPreExistingClosing = true;
        }
      }

      if (!wasPreExistingClosing) {
        const basePenult = baseProjRing.length > 2 ? baseProjRing[baseProjRing.length - 2] : null;
        const baseFirst = baseProjRing.length > 0 ? baseProjRing[0] : null;
        wasPreExistingClosing =
          basePenult !== null &&
          baseFirst !== null &&
          Math.abs(basePenult[0] - penult[0]) < 1e-6 &&
          Math.abs(basePenult[1] - penult[1]) < 1e-6 &&
          Math.abs(baseFirst[0] - first[0]) < 1e-6 &&
          Math.abs(baseFirst[1] - first[1]) < 1e-6 &&
          Math.abs(basePenult[0] - baseFirst[0]) < 1e-7 &&
          Math.abs(basePenult[1] - baseFirst[1]) < 1e-7;
      }

      if (!wasPreExistingClosing) {
        collapsed.splice(collapsed.length - 2, 1);
        collapsedSourceIndices.splice(collapsed.length - 2, 1);
      }
    }
  }

  // 6. Count distinct vertices (excluding closure) using spatial distance without lossy toFixed
  const distinctPoints: number[][] = [];
  const countLimit = collapsed.length > 1 ? collapsed.length - 1 : collapsed.length;
  for (let i = 0; i < countLimit; i++) {
    const p = collapsed[i];
    const exists = distinctPoints.some((dp) => Math.hypot(p[0] - dp[0], p[1] - dp[1]) < 1e-7);
    if (!exists) {
      distinctPoints.push(p);
    }
  }

  // 7. Map to WGS84 preserving untouched canonical coordinates bit-exact
  const wgs84Ring: LinearRing = [];
  const baseCount = Math.min(baseProjRing.length, canonRing.length);

  for (let i = 0; i < collapsed.length; i++) {
    if (i === collapsed.length - 1 && wgs84Ring.length > 0) {
      wgs84Ring.push([wgs84Ring[0][0], wgs84Ring[0][1]]);
      continue;
    }

    const modPt = collapsed[i];
    const srcModIdx = collapsedSourceIndices[i];
    const alignedBaseIdx = srcModIdx !== undefined ? modToBase[srcModIdx] : null;

    let matchedCanonPt: Position2D | null = null;

    if (
      alignedBaseIdx !== null &&
      alignedBaseIdx !== undefined &&
      alignedBaseIdx < canonRing.length
    ) {
      const bp = baseProjRing[alignedBaseIdx];
      if (bp && Math.abs(modPt[0] - bp[0]) < 1e-6 && Math.abs(modPt[1] - bp[1]) < 1e-6) {
        matchedCanonPt = canonRing[alignedBaseIdx];
      }
    }

    if (!matchedCanonPt) {
      for (let b = 0; b < baseCount - 1; b++) {
        const bp = baseProjRing[b];
        if (Math.abs(modPt[0] - bp[0]) < 1e-6 && Math.abs(modPt[1] - bp[1]) < 1e-6) {
          matchedCanonPt = canonRing[b];
          break;
        }
      }
    }

    if (matchedCanonPt) {
      wgs84Ring.push([matchedCanonPt[0], matchedCanonPt[1]]);
    } else {
      const lonLat = toLonLat(modPt);
      wgs84Ring.push([lonLat[0], lonLat[1]]);
    }
  }

  if (wgs84Ring.length > 1) {
    wgs84Ring[wgs84Ring.length - 1] = [wgs84Ring[0][0], wgs84Ring[0][1]];
  }

  return {
    collapsedProjRing: collapsed,
    collapsedWgs84Ring: wgs84Ring,
    distinctCount: distinctPoints.length,
  };
}

/**
 * Lazy-loaded OpenLayers desktop map component supporting RFC 7946 Polygon geometry,
 * exclusion holes drawing, vertex manipulation, and full keyboard-accessible coordinate table editing.
 */
@Component({
  selector: 'app-map-editor',
  standalone: true,
  imports: [
    TranslatePipe,
    ButtonDirective,
    InputText,
    Message,
    MultiSelect,
    Select,
    Tag,
    FormsModule,
    Tooltip,
    Dialog,
    GeometryErrorFormatPipe,
  ],
  templateUrl: './map-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'w-full flex-1 flex flex-col lg:min-h-[650px] lg:h-full',
    '[class.min-h-0]': '!isLegendOpen()',
    '[class.h-full]': '!isLegendOpen()',
    '[class.h-auto]': 'isLegendOpen()',
  },
})
export class MapEditorComponent implements AfterViewInit, OnDestroy {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapElement');
  readonly panelToggleBtn = viewChild<ElementRef<HTMLButtonElement>>('panelToggleBtn');
  readonly legendToggleBtn = viewChild<ElementRef<HTMLButtonElement>>('legendToggleBtn');
  readonly legendPanel = viewChild<ElementRef<HTMLDivElement>>('legendPanel');
  readonly panelColumn = viewChild<ElementRef<HTMLDivElement>>('panelColumn');
  private readonly translate = inject(TranslateService);

  // Inputs & Model
  readonly coordinates = input<PolygonCoordinates>([]);
  readonly backgroundCoordinates = input<PolygonCoordinates | null>(null);
  readonly showCoordinates = input<boolean>(true);
  readonly mode = model<MapInteractionMode>('view');
  readonly readOnly = input<boolean>(false);
  readonly isConfigured = input<boolean>(false);
  readonly entityType = input<'boundary' | 'zone' | 'row'>('boundary');
  readonly backgroundZoneCoordinates = input<PolygonCoordinates | null>(null);
  readonly pageRows = input<readonly RowItemModel[]>([]);
  readonly selectedRowId = input<string | null>(null);
  readonly rowLineCoordinates = input<LineStringCoordinates | null>(null);
  readonly canonicalVertices = input<readonly CanonicalVertex[]>([]);
  readonly farPositions = input<readonly FarPlantPosition[]>([]);
  readonly rowMode = input<RowMapInteractionMode>('view');
  readonly enableTiles = input<boolean>(false);
  readonly title = input<string>('');
  readonly hasActiveDraft = input<boolean | undefined>(undefined);
  readonly isPanelOpen = model<boolean>(false);
  readonly isPanelCollapsed = signal<boolean>(!this.isPanelOpen());
  readonly contextEpoch = input<number>(0);
  readonly isDataReady = input<boolean>(false);
  readonly initialFitCoordinates = input<PolygonCoordinates | null>(null);
  readonly completeZones = input<readonly ZoneDto[] | null>(null);
  readonly selectedZoneId = input<string | null>(null);

  // Controlled Layer Visibilities and Toggle Locks
  readonly showBoundaryLayer = input<boolean>(true);
  readonly showZonesLayer = input<boolean>(true);
  readonly showRowsLayer = input<boolean>(true);
  readonly showLayerControlsDock = input<boolean>(false);
  readonly isBoundaryToggleDisabled = input<boolean>(false);
  readonly isZoneToggleDisabled = input<boolean>(false);
  readonly isRowToggleDisabled = input<boolean>(false);
  readonly boundaryLockDescriptionId = input<string>('');
  readonly zoneLockDescriptionId = input<string>('');
  readonly rowLockDescriptionId = input<string>('');
  readonly isLegendOpen = model<boolean>(false);

  // Outputs
  readonly coordinatesChange = output<PolygonCoordinates>();
  readonly validationChange = output<GeometryValidationResult>();
  readonly zoneSelect = output<string>();
  readonly rowSelect = output<string>();
  readonly rowDraftChange = output<LineStringCoordinates>();
  readonly canonicalUpdate = output<CanonicalVertex[]>();
  readonly boundaryLayerToggle = output<void>();
  readonly zonesLayerToggle = output<void>();
  readonly rowsLayerToggle = output<void>();
  readonly boundarySelect = output<void>();

  // Planting Row Line Controller
  readonly rowLineController = new PlantingRowLineController();

  // State signals
  readonly selectedRingIndex = signal<number>(0);
  readonly isTilesEnabled = signal<boolean>(false);
  readonly showTilePrivacyNotice = signal<boolean>(false);
  readonly hasConsentedTilePrivacy = signal<boolean>(false);
  readonly tileError = signal<boolean>(false);
  readonly keyboardBuffer = signal<KeyboardRingBuffer | null>(null);

  // Active Edit Predicates & Effective Visibility Pipeline
  readonly isEditingPolygon = computed<boolean>(() => {
    return (
      (this.entityType() === 'boundary' || this.entityType() === 'zone') &&
      (this.mode() !== 'view' || this.hasActiveDraft() === true)
    );
  });

  readonly isEditingRow = computed<boolean>(() => {
    return (
      this.entityType() === 'row' && (this.rowMode() !== 'view' || this.hasActiveDraft() === true)
    );
  });

  readonly effectivePolygonVisibility = computed<boolean>(() => {
    if (this.entityType() === 'boundary') {
      return this.isEditingPolygon() || this.showBoundaryLayer();
    } else if (this.entityType() === 'zone') {
      return this.isEditingPolygon() || this.showZonesLayer();
    }
    return true;
  });

  readonly effectiveRowsVisibility = computed<boolean>(() => {
    return this.isEditingRow() || this.showRowsLayer();
  });

  readonly hasActionToolbar = computed<boolean>(() => {
    return !this.readOnly() && this.entityType() !== 'row';
  });

  readonly configureActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Draw Zone' : 'Configure Boundary';
  });

  readonly editActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Edit Zone' : 'Edit Boundary';
  });

  readonly drawActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Draw Zone' : 'Draw Boundary';
  });

  // Computed state
  readonly isDraftActive = computed<boolean>(() => {
    const explicit = this.hasActiveDraft();
    if (typeof explicit === 'boolean') {
      return explicit;
    }
    if (this.entityType() === 'zone') {
      return this.showCoordinates();
    }
    return (
      this.isConfigured() ||
      (Array.isArray(this.coordinates()) && this.coordinates().length > 0) ||
      !this.readOnly()
    );
  });

  readonly validationResult = computed<GeometryValidationResult>(() => {
    return validatePolygonCoordinates(this.coordinates());
  });

  readonly shouldShowValidation = computed<GeometryValidationResult | null>(() => {
    if (this.ringCount() === 0 && !this.isDraftActive()) {
      return null;
    }
    return this.validationResult();
  });

  readonly hasExtremeCoordinates = computed<boolean>(() => {
    return hasExtremeWebMercatorCoordinates(this.coordinates());
  });

  readonly ringCount = computed<number>(() => {
    const coords = this.coordinates();
    return Array.isArray(coords) ? coords.length : 0;
  });

  readonly ringOptions = computed<RingOption[]>(() => {
    const coords = this.coordinates();
    if (!Array.isArray(coords) || coords.length === 0) {
      return [];
    }
    return coords.map((ring, idx) => ({
      index: idx,
      label:
        idx === 0
          ? this.translate.instant('Exterior Ring') || 'Exterior Ring'
          : `${this.translate.instant('Hole') || 'Hole'} #${idx}`,
      isHole: idx > 0,
      vertexCount: Array.isArray(ring) ? ring.length : 0,
    }));
  });

  readonly currentRingVertices = computed<Position2D[]>(() => {
    const coords = this.coordinates();
    const ringIdx = this.selectedRingIndex();
    if (Array.isArray(coords) && coords.length > ringIdx && Array.isArray(coords[ringIdx])) {
      return coords[ringIdx];
    }
    return [];
  });

  /**
   * Computed display vertices for the currently selected ring in the table.
   * If the ring is a closed polygon linear ring [A, B, C, A], hides the duplicate closing position [A]
   * from the display table while preserving full closure in the underlying model and payload.
   */
  readonly displayRingVertices = computed<Position2D[]>(() => {
    const rawRing = this.currentRingVertices();
    if (
      Array.isArray(rawRing) &&
      rawRing.length >= 4 &&
      rawRing[0] &&
      rawRing[rawRing.length - 1] &&
      rawRing[0][0] === rawRing[rawRing.length - 1][0] &&
      rawRing[0][1] === rawRing[rawRing.length - 1][1]
    ) {
      return rawRing.slice(0, rawRing.length - 1);
    }
    return rawRing;
  });

  /**
   * Safely formats numerical coordinate values without throwing TypeError on raw null/undefined.
   *
   * @param val - Coordinate value of unknown type.
   * @returns {string} Formatted coordinate string or empty string.
   */
  formatCoord(val: unknown): string {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val.toFixed(6);
    }
    return '';
  }

  public static readonly HOLE_EDGE_TOLERANCE_PX = 4;

  // OpenLayers instance references
  private mapInstance: Map | null = null;
  private vectorSource: VectorSource | null = null;
  private vectorLayer: VectorLayer<VectorSource> | null = null;
  private highlightSource: VectorSource | null = null;
  private highlightLayer: VectorLayer<VectorSource> | null = null;
  private hoverHighlightSource: VectorSource | null = null;
  private hoverHighlightLayer: VectorLayer<VectorSource> | null = null;
  private currentHoverFeature: Feature | null = null;
  private currentHoverWinner: {
    type: 'row' | 'zone' | 'boundary';
    id?: string;
    feature: Feature;
  } | null = null;
  private backgroundBoundarySource: VectorSource | null = null;
  private backgroundBoundaryLayer: VectorLayer<VectorSource> | null = null;
  private backgroundZoneSource: VectorSource | null = null;
  private backgroundZoneLayer: VectorLayer<VectorSource> | null = null;
  private completeZonesSource: VectorSource | null = null;
  private completeZonesLayer: VectorLayer<VectorSource> | null = null;
  private tileLayer: TileLayer<XYZ> | null = null;
  private tileGeneration = 0;
  private readonly activeTileLoads = new Set<ActiveTileLoad>();
  private tileSourceErrorKey: EventsKey | null = null;
  private activeDrawInteraction: Draw | null = null;
  private activeModifyInteraction: Modify | null = null;
  private activeSnapInteraction: Snap | null = null;
  private isInternalMapUpdate = false;
  private projectedBaseline: number[][][] = [];
  private lastFittedEpoch: number | null = null;
  private userHasInteracted = false;
  private resizeObserver: ResizeObserver | null = null;
  private moveStartKey: EventsKey | null = null;
  private pointerMoveKey: EventsKey | null = null;
  private pointerDragKey: EventsKey | null = null;
  private viewportWheelHandler: ((event: WheelEvent) => void) | null = null;
  private viewportPointerDownHandler: ((event: PointerEvent) => void) | null = null;
  private viewportPointerLeaveHandler: (() => void) | null = null;
  private viewportKeyDownHandler: ((event: KeyboardEvent) => void) | null = null;
  private singleClickKey: EventsKey | null = null;
  private preEditDraft: PolygonCoordinates = [];
  private preEditProjected: number[][][] = [];
  private polygonInteractionGeneration = 0;
  private previousEntity: 'boundary' | 'zone' | 'row' | null = null;
  private previousZoneId: string | null | undefined = undefined;

  constructor() {
    this.rowLineController.setOnRowSelect((rowId) => {
      this.rowSelect.emit(rowId);
    });
    this.rowLineController.setOnDraftChange((coords) => {
      this.rowDraftChange.emit(coords);
    });
    this.rowLineController.setOnCanonicalUpdate((vertices) => {
      this.canonicalUpdate.emit(vertices);
    });

    // Reset user interaction, invalidates interactions, and clears transient geometry on context epoch changes
    effect(() => {
      this.contextEpoch();

      untracked(() => {
        this.userHasInteracted = false;
        this.lastFittedEpoch = null;
        this.selectedRingIndex.set(0);

        this.clearInteractions();
        this.preEditDraft = [];
        this.preEditProjected = [];
        this.projectedBaseline = [];
        if (this.keyboardBuffer() !== null) {
          this.keyboardBuffer.set(null);
        }
        if (this.vectorSource) {
          this.vectorSource.clear();
        }

        this.rowLineController.resetContext();

        this.updateHighlightFeature(null);
        this.clearHighlight();
        if (this.completeZonesSource) {
          this.completeZonesSource.clear();
        }
        this.tryAuthoritativeFit();

        // Restore active entity interaction for unchanged mode
        if (this.entityType() === 'row') {
          const effectiveRowMode = this.readOnly() ? 'view' : this.rowMode();
          this.rowLineController.setInteractionMode(effectiveRowMode);
        } else {
          if (!this.readOnly()) {
            this.updateInteractions(this.mode());
          }
        }
      });
    });

    // React to selectedRingIndex changes to update edge selection highlight
    effect(() => {
      if (this.entityType() === 'row') {
        return;
      }
      const ringIdx = this.selectedRingIndex();
      this.updateHighlightFeature(ringIdx);
    });

    // Attempt authoritative fit when data becomes ready or geometry arrives for the active epoch
    effect(() => {
      const ready = this.isDataReady();
      this.initialFitCoordinates();
      this.coordinates();
      this.backgroundCoordinates();
      this.backgroundZoneCoordinates();
      this.rowLineCoordinates();
      if (ready) {
        untracked(() => {
          this.tryAuthoritativeFit();
        });
      }
    });

    // React to legend toggle to update map size on layout changes
    effect(() => {
      this.isLegendOpen();
      untracked(() => {
        this.mapInstance?.updateSize();
      });
    });

    // React to coordinates input changes, clamp ring index, and update map feature
    effect(() => {
      if (this.entityType() === 'row') {
        return;
      }
      const coords = this.coordinates();
      const val = this.validationResult();
      this.validationChange.emit(val);

      untracked(() => {
        if (this.selectedRingIndex() > 0 && this.selectedRingIndex() >= coords.length) {
          this.selectedRingIndex.set(0);
        }
        if (!this.isInternalMapUpdate) {
          this.renderPolygonFeature(coords);
        }
      });
    });

    // React to backgroundCoordinates / backgroundZoneCoordinates input changes and update read-only reference features
    effect(() => {
      this.backgroundCoordinates();
      this.backgroundZoneCoordinates();
      this.renderBackgroundFeatures();
    });

    // React to completeZones input changes and render vector features
    effect(() => {
      this.completeZones();
      this.renderCompleteZones();
    });

    // React to selectedZoneId input changes, reset selectedRingIndex on zone change, and update completeZones layer styling
    effect(() => {
      const currentZoneId = this.selectedZoneId();
      if (this.previousZoneId === undefined) {
        this.previousZoneId = currentZoneId;
      } else if (this.previousZoneId !== currentZoneId) {
        this.previousZoneId = currentZoneId;
        untracked(() => {
          this.selectedRingIndex.set(0);
        });
      }
      if (this.completeZonesLayer) {
        this.completeZonesLayer.changed();
      }
    });

    // React to entityType, mode, and readOnly changes and update active interactions
    effect(() => {
      const entity = this.entityType();
      const isReadOnly = this.readOnly();
      const currentMode = this.mode();
      const currentRowMode = this.rowMode();

      untracked(() => {
        const prevEntity = this.previousEntity;
        this.previousEntity = entity;

        const isEntitySwitch = prevEntity !== null && prevEntity !== entity;

        if (entity === 'row') {
          if (isEntitySwitch) {
            this.clearInteractions();
            if (this.vectorSource) {
              this.vectorSource.clear();
            }
            this.preEditDraft = [];
            this.preEditProjected = [];
            this.projectedBaseline = [];
            if (this.keyboardBuffer() !== null) {
              this.keyboardBuffer.set(null);
            }
            this.selectedRingIndex.set(0);
            this.updateHighlightFeature(null);

            this.rowLineController.setActive(true);
            this.rowLineController.updatePageRows(this.pageRows(), this.selectedRowId());
            this.rowLineController.updateActiveDraft(
              this.rowLineCoordinates(),
              this.canonicalVertices(),
            );
            this.rowLineController.updateFarPositions(this.farPositions());
          } else {
            this.rowLineController.setActive(true);
          }

          const effectiveRowMode = isReadOnly ? 'view' : currentRowMode;
          this.rowLineController.setInteractionMode(effectiveRowMode);
        } else {
          this.rowLineController.setActive(false);
          this.rowLineController.clearDraftSources();

          if (isEntitySwitch) {
            this.clearInteractions();
            if (this.keyboardBuffer() !== null) {
              this.keyboardBuffer.set(null);
            }
            this.selectedRingIndex.set(0);
            this.updateHighlightFeature(null);
            this.preEditDraft = [];
            this.preEditProjected = [];
            this.projectedBaseline = [];
            this.renderPolygonFeature(this.coordinates());
            this.updateHighlightFeature(this.selectedRingIndex());
          }

          if (isReadOnly) {
            this.clearInteractions();
            if (this.keyboardBuffer() !== null) {
              this.keyboardBuffer.set(null);
            }
          } else {
            this.updateInteractions(currentMode);
          }
        }
      });
    });

    // React to row inputs - keep page rows updated for passive reference rendering across all modes
    effect(() => {
      const rows = this.pageRows();
      const selId = this.selectedRowId();
      untracked(() => {
        this.clearHighlight();
        this.rowLineController.updatePageRows(rows, selId);
      });
    });

    effect(() => {
      const coords = this.rowLineCoordinates();
      const canonical = this.canonicalVertices();
      const entity = this.entityType();
      if (entity === 'row') {
        untracked(() => {
          this.rowLineController.updateActiveDraft(coords, canonical);
        });
      }
    });

    effect(() => {
      const far = this.farPositions();
      const entity = this.entityType();
      if (entity === 'row') {
        untracked(() => {
          this.rowLineController.updateFarPositions(far);
        });
      }
    });

    // React to isPanelOpen changes to coordinate collapsed layout state
    effect(() => {
      const open = this.isPanelOpen();
      if (open) {
        if (untracked(() => this.isLegendOpen())) {
          this.isLegendOpen.set(false);
          this.restoreLegendFocusIfInside();
        }
        this.isPanelCollapsed.set(false);
      } else if (this.prefersReducedMotion()) {
        this.isPanelCollapsed.set(true);
      }
    });

    // Single effective visibility pipeline effect across layers
    effect(() => {
      const showBoundary = this.showBoundaryLayer();
      const showZones = this.showZonesLayer();
      const effPolygon = this.effectivePolygonVisibility();
      const effRows = this.effectiveRowsVisibility();
      const ringIdx = this.selectedRingIndex();

      this.clearHighlight();

      if (this.backgroundBoundaryLayer) {
        this.backgroundBoundaryLayer.setVisible(showBoundary);
      }
      if (this.backgroundZoneLayer) {
        this.backgroundZoneLayer.setVisible(showZones);
      }
      if (this.completeZonesLayer) {
        this.completeZonesLayer.setVisible(showZones);
      }
      if (this.vectorLayer) {
        this.vectorLayer.setVisible(effPolygon);
      }
      if (this.highlightLayer) {
        this.highlightLayer.setVisible(effPolygon);
        if (effPolygon) {
          this.updateHighlightFeature(ringIdx);
        } else if (this.highlightSource) {
          this.highlightSource.clear();
        }
      }
      this.rowLineController.setRowsVisibility(effRows);
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.disposeMap();
  }

  /**
   * Checks whether reduced motion is preferred by user system settings.
   *
   * @returns {boolean} True if prefers-reduced-motion is active.
   */
  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Opens the side panel.
   */
  openPanel(): void {
    if (this.isPanelOpen()) {
      return;
    }
    if (this.isLegendOpen()) {
      this.isLegendOpen.set(false);
      this.restoreLegendFocusIfInside();
    }
    this.isPanelCollapsed.set(false);
    this.isPanelOpen.set(true);
    if (this.prefersReducedMotion()) {
      this.mapInstance?.updateSize();
    }
  }

  /**
   * Closes the side panel.
   *
   * @param {boolean} [forceRestore=false] - Whether this close was triggered directly by user action.
   */
  closePanel(forceRestore = false): void {
    if (!this.isPanelOpen()) {
      return;
    }
    this.isPanelOpen.set(false);
    if (this.prefersReducedMotion()) {
      this.isPanelCollapsed.set(true);
      this.mapInstance?.updateSize();
    }
    this.restoreFocusIfInsidePanel(forceRestore);
  }

  private restoreFocusIfInsidePanel(forceRestore = false): void {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const panelEl = this.panelColumn()?.nativeElement;
    if (forceRestore || (panelEl && active && panelEl.contains(active))) {
      this.panelToggleBtn()?.nativeElement?.focus();
    }
  }

  /**
   * Options available in the MultiSelect layer visibility control.
   */
  public readonly layerOptions = computed(() => [
    {
      label: this.translate.instant('Boundary'),
      value: 'boundary',
      disabled: this.isBoundaryToggleDisabled(),
    },
    {
      label: this.translate.instant('Zones'),
      value: 'zones',
      disabled: this.isZoneToggleDisabled(),
    },
    {
      label: this.translate.instant('Planting Rows'),
      value: 'rows',
      disabled: this.isRowToggleDisabled(),
    },
  ]);

  /**
   * Currently active selected layer values for the MultiSelect control.
   */
  public readonly selectedLayers = computed(() => {
    const list: string[] = [];
    if (this.showBoundaryLayer()) {
      list.push('boundary');
    }
    if (this.showZonesLayer()) {
      list.push('zones');
    }
    if (this.showRowsLayer()) {
      list.push('rows');
    }
    return list;
  });

  /**
   * Handles layer selection changes from the MultiSelect component.
   *
   * @param {string[]} values - Array of selected layer values.
   */
  public onSelectedLayersChange(values: string[]): void {
    const nextBoundary = values.includes('boundary') || this.isBoundaryToggleDisabled();
    const nextZones = values.includes('zones') || this.isZoneToggleDisabled();
    const nextRows = values.includes('rows') || this.isRowToggleDisabled();

    if (this.showBoundaryLayer() !== nextBoundary) {
      this.boundaryLayerToggle.emit();
    }
    if (this.showZonesLayer() !== nextZones) {
      this.zonesLayerToggle.emit();
    }
    if (this.showRowsLayer() !== nextRows) {
      this.rowsLayerToggle.emit();
    }
    this.clearHighlight();
  }

  /**
   * Handles user click on boundary layer toggle button.
   *
   * @param {Event} [event] - Optional mouse or keyboard event.
   */
  public onBoundaryToggleClick(event?: Event): void {
    event?.stopPropagation();
    if (this.isBoundaryToggleDisabled()) {
      return;
    }
    this.boundaryLayerToggle.emit();
  }

  /**
   * Handles user click on zones layer toggle button.
   *
   * @param {Event} [event] - Optional mouse or keyboard event.
   */
  public onZonesToggleClick(event?: Event): void {
    event?.stopPropagation();
    if (this.isZoneToggleDisabled()) {
      return;
    }
    this.zonesLayerToggle.emit();
  }

  /**
   * Handles user click on planting rows layer toggle button.
   *
   * @param {Event} [event] - Optional mouse or keyboard event.
   */
  public onRowsToggleClick(event?: Event): void {
    event?.stopPropagation();
    if (this.isRowToggleDisabled()) {
      return;
    }
    this.rowsLayerToggle.emit();
  }

  /**
   * Handles user click on map legend toggle button.
   *
   * @param {Event} [event] - Optional mouse or keyboard event.
   */
  public onLegendToggleClick(event?: Event): void {
    event?.stopPropagation();
    const nextState = !this.isLegendOpen();
    this.isLegendOpen.set(nextState);
    if (!nextState) {
      this.restoreLegendFocusIfInside();
    }
  }

  private restoreLegendFocusIfInside(): void {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const legendEl = this.legendPanel()?.nativeElement;
    if (legendEl && active && legendEl.contains(active)) {
      this.legendToggleBtn()?.nativeElement?.focus();
    }
  }

  /**
   * Toggles the side panel between open and closed states.
   */
  togglePanel(): void {
    if (this.isPanelOpen()) {
      this.closePanel(true);
    } else {
      this.openPanel();
    }
  }

  /**
   * Refreshes the underlying OpenLayers map viewport size after layout or panel transitions.
   */
  refreshMapSize(): void {
    this.mapInstance?.updateSize();
  }

  /**
   * Handles transitionend event on the panel column to update map size and manage focus.
   * Strictly filters out events bubbling up from child elements and handles both desktop and mobile properties.
   *
   * @param {TransitionEvent} event - Transition event.
   */
  onPanelTransitionEnd(event: TransitionEvent): void {
    if (event.target !== event.currentTarget) {
      return;
    }
    const prop = event.propertyName;
    if (prop === 'width' || prop === 'opacity' || prop === 'max-height') {
      if (!this.isPanelOpen()) {
        this.isPanelCollapsed.set(true);
      }
      this.mapInstance?.updateSize();
    }
  }

  /**
   * Handles Escape key press to close the side panel and restore focus to toggle button.
   *
   * @param {Event} event - Keyboard event.
   */
  @HostListener('keydown.escape', ['$event'])
  handleEscapeKey(event: Event): void {
    if (this.isPanelOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel(true);
    }
  }

  /**
   * Attempts authoritative initial fit once per context epoch when container has positive dimensions
   * and user has not interacted (panned or zoomed).
   */
  tryAuthoritativeFit(): void {
    if (!this.mapInstance) {
      return;
    }
    const container = this.mapContainer()?.nativeElement;
    if (!container || container.clientWidth <= 0 || container.clientHeight <= 0) {
      return;
    }

    const currentEpoch = this.contextEpoch();
    if (this.lastFittedEpoch === currentEpoch) {
      return;
    }

    if (!this.isDataReady()) {
      return;
    }

    this.mapInstance.updateSize();
    const size = this.mapInstance.getSize();
    if (!size || size[0] <= 0 || size[1] <= 0) {
      return;
    }

    if (this.userHasInteracted) {
      this.lastFittedEpoch = currentEpoch;
      return;
    }

    const view = this.mapInstance.getView();
    if (!view || this.hasExtremeCoordinates()) {
      return;
    }

    const initialCoords = this.initialFitCoordinates();
    const coords = this.coordinates();
    const bgCoords = this.backgroundCoordinates();
    const zoneCoords = this.backgroundZoneCoordinates();
    const rowCoords = this.rowLineCoordinates();

    const targetCoords =
      initialCoords &&
      isStructurallyValidPolygon(initialCoords) &&
      initialCoords.length > 0 &&
      initialCoords[0].length >= 3
        ? initialCoords
        : isStructurallyValidPolygon(coords) && coords.length > 0 && coords[0].length >= 3
          ? coords
          : zoneCoords &&
              isStructurallyValidPolygon(zoneCoords) &&
              zoneCoords.length > 0 &&
              zoneCoords[0].length >= 3
            ? zoneCoords
            : bgCoords &&
                isStructurallyValidPolygon(bgCoords) &&
                bgCoords.length > 0 &&
                bgCoords[0].length >= 3
              ? bgCoords
              : null;

    if (targetCoords) {
      const extent = calculatePolygonExtent(targetCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 0 });
      }
    } else if (rowCoords && isStructurallyValidLineString(rowCoords) && rowCoords.length >= 2) {
      const extent = calculateLineStringExtent(rowCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 0 });
      }
    } else {
      view.setCenter(fromLonLat([106.68, 10.77]));
      view.setZoom(12);
    }

    this.lastFittedEpoch = currentEpoch;
  }

  /**
   * Sets the active map interaction mode.
   *
   * @param {MapInteractionMode} newMode - Target interaction mode.
   */
  setMode(newMode: MapInteractionMode): void {
    if (this.readOnly()) {
      return;
    }
    this.mode.set(newMode);
  }

  /**
   * Handles selection changes in the ring dropdown.
   *
   * @param {number | Event} val - Selected ring index or selection change event.
   */
  onRingSelectChange(val: number | Event): void {
    if (typeof val === 'number') {
      this.selectedRingIndex.set(val);
      return;
    }
    if (val instanceof Event && val.target instanceof HTMLSelectElement) {
      this.selectedRingIndex.set(Number(val.target.value));
    }
  }

  /**
   * Toggles the OpenTopoMap raster base tile layer.
   * If the user has not yet consented to the privacy disclosure, opens the privacy notice dialog.
   *
   * @returns {void}
   */
  toggleTiles(): void {
    if (this.isTilesEnabled()) {
      this.isTilesEnabled.set(false);
      this.updateTileLayer(false);
    } else {
      if (this.hasConsentedTilePrivacy()) {
        this.isTilesEnabled.set(true);
        this.updateTileLayer(true);
      } else {
        this.showTilePrivacyNotice.set(true);
      }
    }
  }

  /**
   * Confirms the base map privacy notice, records session consent, and enables the tile layer.
   *
   * @returns {void}
   */
  confirmTilePrivacy(): void {
    this.hasConsentedTilePrivacy.set(true);
    this.showTilePrivacyNotice.set(false);
    this.isTilesEnabled.set(true);
    this.updateTileLayer(true);
  }

  /**
   * Cancels or dismisses the base map privacy notice without enabling tiles.
   *
   * @returns {void}
   */
  cancelTilePrivacy(): void {
    this.showTilePrivacyNotice.set(false);
    if (!this.hasConsentedTilePrivacy()) {
      this.isTilesEnabled.set(false);
      this.updateTileLayer(false);
    }
  }

  /**
   * Zooms in the map view by one resolution level.
   */
  zoomIn(): void {
    this.userHasInteracted = true;
    const view = this.mapInstance?.getView();
    if (view) {
      const currentZoom = view.getZoom() ?? 10;
      view.animate({ zoom: currentZoom + 1, duration: 200 });
    }
  }

  /**
   * Zooms out the map view by one resolution level.
   */
  zoomOut(): void {
    this.userHasInteracted = true;
    const view = this.mapInstance?.getView();
    if (view) {
      const currentZoom = view.getZoom() ?? 10;
      view.animate({ zoom: Math.max(1, currentZoom - 1), duration: 200 });
    }
  }

  /**
   * Fits the map viewport to the extent of the current polygon coordinates or background coordinates,
   * or resets to default extent if coordinates are empty.
   */
  fitExtent(): void {
    const view = this.mapInstance?.getView();
    if (!view || this.hasExtremeCoordinates()) {
      return;
    }

    const coords = this.coordinates();
    const bgCoords = this.backgroundCoordinates();
    const zoneCoords = this.backgroundZoneCoordinates();
    const rowCoords = this.rowLineCoordinates();

    const targetCoords =
      isStructurallyValidPolygon(coords) && coords.length > 0 && coords[0].length >= 3
        ? coords
        : zoneCoords &&
            isStructurallyValidPolygon(zoneCoords) &&
            zoneCoords.length > 0 &&
            zoneCoords[0].length >= 3
          ? zoneCoords
          : bgCoords &&
              isStructurallyValidPolygon(bgCoords) &&
              bgCoords.length > 0 &&
              bgCoords[0].length >= 3
            ? bgCoords
            : null;

    if (targetCoords) {
      const extent = calculatePolygonExtent(targetCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 300 });
      }
    } else if (rowCoords && isStructurallyValidLineString(rowCoords) && rowCoords.length >= 2) {
      const extent = calculateLineStringExtent(rowCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 300 });
      }
    } else {
      // Default to Southern Vietnam coordinates
      view.animate({
        center: fromLonLat([106.68, 10.77]),
        zoom: 12,
        duration: 300,
      });
    }
  }

  /**
   * Updates a single coordinate value (longitude or latitude) of a vertex in the selected ring.
   * Maintains polygon closure if modifying first or last vertex.
   *
   * @param {number} vertexIndex - 0-based index of vertex.
   * @param {0 | 1} coordIndex - 0 for Longitude, 1 for Latitude.
   * @param {Event} event - HTML input change event.
   */
  updateVertexCoordinate(vertexIndex: number, coordIndex: 0 | 1, event: Event): void {
    if (this.readOnly()) {
      return;
    }
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const newVal = parseFloat(event.target.value);
    if (isNaN(newVal)) {
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || !nextCoords[ringIdx][vertexIndex]) {
      return;
    }

    nextCoords[ringIdx][vertexIndex][coordIndex] = newVal;

    // Preserve closure: if first vertex is changed, update last vertex too
    if (vertexIndex === 0 && nextCoords[ringIdx].length > 1) {
      nextCoords[ringIdx][nextCoords[ringIdx].length - 1][coordIndex] = newVal;
    } else if (vertexIndex === nextCoords[ringIdx].length - 1 && nextCoords[ringIdx].length > 1) {
      nextCoords[ringIdx][0][coordIndex] = newVal;
    }

    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Appends a vertex to the currently selected ring before the closing point.
   * If polygon is empty, activates the dedicated keyboard editing buffer without injecting dummy coordinates.
   */
  addVertexToSelectedRing(): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const current = this.coordinates();
    if (current.length === 0 || !current[0] || current[0].length === 0) {
      // Empty polygon: start dedicated keyboard creation buffer without injecting fabricated coordinates
      this.startKeyboardRing(0, false);
      return;
    }

    const nextCoords = deepCloneCoordinates(current);
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || nextCoords[ringIdx].length < 2) {
      return;
    }

    const ring = nextCoords[ringIdx];
    // Interpolate midpoint between penultimate and last point
    const p1 = ring[ring.length - 2];
    const p2 = ring[ring.length - 1];
    const newPoint: Position2D = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];

    ring.splice(ring.length - 1, 0, newPoint);
    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Starts a dedicated keyboard ring editing buffer for exterior or hole rings.
   *
   * @param {number} ringIndex - Index of ring to edit, or -1 to add a new hole ring.
   * @param {boolean} isHole - Whether the ring is an interior exclusion hole.
   */
  startKeyboardRing(ringIndex: number, isHole: boolean): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const coords = this.coordinates();
    let initialVertices: Position2D[] = [];
    if (ringIndex >= 0 && coords.length > ringIndex && Array.isArray(coords[ringIndex])) {
      initialVertices = coords[ringIndex].map((p) => toPosition2D(p[0], p[1]));
    }
    this.keyboardBuffer.set({
      ringIndex,
      isHole,
      vertices: initialVertices,
      errors: [],
    });
  }

  /**
   * Adds a new vertex entry to the uncommitted keyboard buffer.
   */
  addBufferVertex(): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }
    const verts: Position2D[] = buf.vertices.map((v) => toPosition2D(v[0], v[1]));
    if (verts.length > 0) {
      const last = verts[verts.length - 1];
      verts.push([last[0], last[1]]);
    } else {
      verts.push([0, 0]);
    }
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Updates a single coordinate value of a vertex in the keyboard buffer.
   *
   * @param {number} vertexIndex - 0-based index in buffer.
   * @param {0 | 1} coordIndex - 0 for Lng, 1 for Lat.
   * @param {Event} event - HTML input change event.
   */
  updateBufferVertexCoordinate(vertexIndex: number, coordIndex: 0 | 1, event: Event): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf || !(event.target instanceof HTMLInputElement)) {
      return;
    }
    const newVal = parseFloat(event.target.value);
    if (isNaN(newVal)) {
      return;
    }
    const verts: Position2D[] = buf.vertices.map((v) => toPosition2D(v[0], v[1]));
    if (verts[vertexIndex]) {
      verts[vertexIndex][coordIndex] = newVal;
      // Auto-close if first or last modified and ring has at least 2 points
      if (vertexIndex === 0 && verts.length > 1) {
        verts[verts.length - 1][coordIndex] = newVal;
      } else if (vertexIndex === verts.length - 1 && verts.length > 1) {
        verts[0][coordIndex] = newVal;
      }
    }
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Removes a vertex from the keyboard buffer.
   *
   * @param {number} vertexIndex - Index to remove.
   */
  removeBufferVertex(vertexIndex: number): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }
    const verts = buf.vertices.filter((_, idx) => idx !== vertexIndex);
    this.keyboardBuffer.set({
      ...buf,
      vertices: verts,
      errors: [],
    });
  }

  /**
   * Validates and commits the keyboard buffer to canonical polygon coordinates.
   */
  commitKeyboardBuffer(): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const buf = this.keyboardBuffer();
    if (!buf) {
      return;
    }

    const valResult = validateLinearRing(buf.vertices, buf.isHole);
    if (!valResult.isValid) {
      const holeNumber = buf.ringIndex > 0 ? buf.ringIndex : Math.max(1, this.coordinates().length);
      const formattedErrors = buf.isHole
        ? valResult.errors.map((err) =>
            /^Hole\s*#\d+:/i.test(err) ? err : `Hole #${holeNumber}: ${err}`,
          )
        : valResult.errors;
      this.keyboardBuffer.set({
        ...buf,
        errors: formattedErrors,
      });
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    if (buf.ringIndex === 0) {
      if (nextCoords.length === 0) {
        nextCoords.push(buf.vertices);
      } else {
        nextCoords[0] = buf.vertices;
      }
      this.selectedRingIndex.set(0);
    } else if (buf.ringIndex === -1) {
      nextCoords.push(buf.vertices);
      this.selectedRingIndex.set(nextCoords.length - 1);
    } else if (buf.ringIndex > 0 && nextCoords.length > buf.ringIndex) {
      nextCoords[buf.ringIndex] = buf.vertices;
    }

    this.coordinatesChange.emit(nextCoords);
    this.keyboardBuffer.set(null);
  }

  /**
   * Cancels and discards the keyboard buffer without making any modifications.
   */
  cancelKeyboardBuffer(): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    this.keyboardBuffer.set(null);
  }

  /**
   * Removes a vertex from the selected ring, ensuring minimum 4 points (3 vertices + closure) remain.
   *
   * @param {number} vertexIndex - Index of vertex to remove.
   */
  removeVertex(vertexIndex: number): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const nextCoords = deepCloneCoordinates(this.coordinates());
    const ringIdx = this.selectedRingIndex();
    if (!nextCoords[ringIdx] || nextCoords[ringIdx].length <= 3) {
      return;
    }

    const ring = nextCoords[ringIdx];
    if (vertexIndex === 0) {
      ring.shift();
      // Update new closing point to match new first point
      ring[ring.length - 1] = [ring[0][0], ring[0][1]];
    } else if (vertexIndex === ring.length - 1) {
      ring.pop();
      ring[ring.length - 1] = [ring[0][0], ring[0][1]];
    } else {
      ring.splice(vertexIndex, 1);
    }

    this.coordinatesChange.emit(nextCoords);
  }

  /**
   * Deletes the currently selected interior hole ring.
   */
  deleteSelectedHole(): void {
    if (this.readOnly()) {
      return;
    }
    const ringIdx = this.selectedRingIndex();
    if (ringIdx <= 0) {
      return;
    }

    const nextCoords = deepCloneCoordinates(this.coordinates());
    if (nextCoords.length > ringIdx) {
      nextCoords.splice(ringIdx, 1);
      this.selectedRingIndex.set(0);
      this.coordinatesChange.emit(nextCoords);
    }
  }

  private initMap(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container) {
      return;
    }

    this.backgroundBoundarySource = new VectorSource();
    this.backgroundBoundaryLayer = new VectorLayer({
      source: this.backgroundBoundarySource,
      style: (feature) => {
        const isHovered = this.currentHoverWinner?.type === 'boundary';
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rings = geom.getLinearRings();
          if (rings.length === 0) {
            return [];
          }
          const styles: Style[] = [
            new Style({
              fill: new Fill({
                color: 'rgba(21, 128, 61, 0.05)',
              }),
            }),
          ];
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#15803d',
                  width: 2,
                }),
              }),
            );
          }
          for (let i = 1; i < rings.length; i++) {
            styles.push(
              new Style({
                geometry: new Polygon([rings[i].getCoordinates()]),
                fill: new Fill({
                  color: 'rgba(255, 255, 255, 0.55)',
                }),
              }),
            );
            if (!isHovered) {
              styles.push(
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#15803d',
                    width: 2,
                    lineDash: [4, 4],
                  }),
                }),
              );
            }
          }
          return styles;
        }
        if (isHovered) {
          return new Style({
            fill: new Fill({ color: 'rgba(21, 128, 61, 0.05)' }),
          });
        }
        return new Style({
          fill: new Fill({ color: 'rgba(21, 128, 61, 0.05)' }),
          stroke: new Stroke({ color: '#15803d', width: 2 }),
        });
      },
    });

    this.backgroundZoneSource = new VectorSource();
    this.backgroundZoneLayer = new VectorLayer({
      source: this.backgroundZoneSource,
      style: new Style({
        fill: new Fill({
          color: 'rgba(22, 163, 74, 0.05)',
        }),
        stroke: new Stroke({
          color: '#16a34a',
          width: 2,
          lineDash: [4, 4],
        }),
      }),
    });

    this.completeZonesSource = new VectorSource();
    this.completeZonesLayer = new VectorLayer({
      source: this.completeZonesSource,
      style: (feature) => {
        const id = feature.getId() ?? feature.get('id');
        const isHovered =
          this.currentHoverWinner?.type === 'zone' &&
          (id === this.currentHoverWinner.id || feature === this.currentHoverWinner.feature);
        const isSelected = Boolean(this.selectedZoneId() && id === this.selectedZoneId());

        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rings = geom.getLinearRings();
          if (rings.length > 1) {
            const styles: Style[] = [];
            const fillColor = isSelected ? 'rgba(245, 158, 11, 0.2)' : 'rgba(22, 163, 74, 0.12)';
            styles.push(new Style({ fill: new Fill({ color: fillColor }) }));
            if (!isHovered) {
              if (isSelected) {
                styles.push(
                  new Style({
                    geometry: new LineString(rings[0].getCoordinates()),
                    stroke: new Stroke({ color: '#ffffff', width: 5.5 }),
                  }),
                  new Style({
                    geometry: new LineString(rings[0].getCoordinates()),
                    stroke: new Stroke({ color: '#f59e0b', width: 3.5 }),
                  }),
                );
              } else {
                styles.push(
                  new Style({
                    geometry: new LineString(rings[0].getCoordinates()),
                    stroke: new Stroke({ color: '#16a34a', width: 2 }),
                  }),
                );
              }
            }
            for (let i = 1; i < rings.length; i++) {
              styles.push(
                new Style({
                  geometry: new Polygon([rings[i].getCoordinates()]),
                  fill: new Fill({ color: 'rgba(255, 255, 255, 0.55)' }),
                }),
              );
              if (!isHovered) {
                styles.push(
                  new Style({
                    geometry: new LineString(rings[i].getCoordinates()),
                    stroke: new Stroke({
                      color: isSelected ? '#f59e0b' : '#16a34a',
                      width: 2,
                      lineDash: [4, 4],
                    }),
                  }),
                );
              }
            }
            return styles;
          }
        }

        if (isSelected) {
          if (isHovered) {
            return new Style({
              fill: new Fill({
                color: 'rgba(245, 158, 11, 0.2)',
              }),
            });
          }
          return [
            new Style({
              stroke: new Stroke({
                color: '#ffffff',
                width: 5.5,
              }),
            }),
            new Style({
              fill: new Fill({
                color: 'rgba(245, 158, 11, 0.2)',
              }),
              stroke: new Stroke({
                color: '#f59e0b',
                width: 3.5,
              }),
            }),
          ];
        }
        if (isHovered) {
          return new Style({
            fill: new Fill({
              color: 'rgba(22, 163, 74, 0.12)',
            }),
          });
        }
        return new Style({
          fill: new Fill({
            color: 'rgba(22, 163, 74, 0.12)',
          }),
          stroke: new Stroke({
            color: '#16a34a',
            width: 2,
          }),
        });
      },
    });

    this.vectorSource = new VectorSource();
    this.vectorLayer = new VectorLayer({
      source: this.vectorSource,
      style: (feature) => {
        const geom = feature.getGeometry();
        if (!(geom instanceof Polygon)) {
          return [];
        }
        const rings = geom.getLinearRings();
        if (rings.length === 0) {
          return [];
        }

        const isZone = this.entityType() === 'zone' || Boolean(this.selectedZoneId());
        const isEditMode = this.mode() !== 'view' && !this.readOnly();
        const styles: Style[] = [];

        if (isZone) {
          const isHovered =
            this.currentHoverWinner?.type === 'zone' &&
            (this.selectedZoneId() === this.currentHoverWinner.id ||
              feature === this.currentHoverWinner.feature);
          styles.push(
            new Style({
              fill: new Fill({
                color: 'rgba(245, 158, 11, 0.2)',
              }),
            }),
          );
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#ffffff',
                  width: 5.5,
                }),
              }),
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#f59e0b',
                  width: 3.5,
                }),
              }),
            );
            for (let i = 1; i < rings.length; i++) {
              styles.push(
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#f59e0b',
                    width: 2,
                    lineDash: [4, 4],
                  }),
                }),
              );
            }
          }
        } else {
          const isHovered = this.currentHoverWinner?.type === 'boundary';
          styles.push(
            new Style({
              fill: new Fill({
                color: 'rgba(21, 128, 61, 0.15)',
              }),
            }),
          );
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#ffffff',
                  width: 5,
                }),
              }),
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#15803d',
                  width: 3,
                }),
              }),
            );
          }
          for (let i = 1; i < rings.length; i++) {
            styles.push(
              new Style({
                geometry: new Polygon([rings[i].getCoordinates()]),
                fill: new Fill({
                  color: 'rgba(255, 255, 255, 0.55)',
                }),
              }),
            );
            if (!isHovered) {
              styles.push(
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: 'rgba(255, 255, 255, 0.8)',
                    width: 3,
                    lineDash: [4, 4],
                  }),
                }),
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#15803d',
                    width: 2,
                    lineDash: [4, 4],
                  }),
                }),
              );
            }
          }
        }

        // Active vertex handles: ONLY when in edit/modify/draw mode, NOT in view mode
        if (isEditMode) {
          styles.push(
            new Style({
              geometry: (f) => {
                const g = f.getGeometry();
                if (g instanceof Polygon) {
                  return new MultiPoint(g.getCoordinates().flat());
                }
                return undefined;
              },
              image: new CircleStyle({
                radius: 5,
                fill: new Fill({ color: '#15803d' }),
                stroke: new Stroke({ color: '#ffffff', width: 2 }),
              }),
            }),
          );
        }

        return styles;
      },
    });

    this.highlightSource = new VectorSource();
    this.highlightLayer = new VectorLayer({
      source: this.highlightSource,
      style: new Style({
        stroke: new Stroke({
          color: '#f59e0b', // Amber selection highlight
          width: 4.5,
        }),
      }),
    });

    this.hoverHighlightSource = new VectorSource();
    this.hoverHighlightLayer = new VectorLayer({
      source: this.hoverHighlightSource,
      style: new Style({
        stroke: new Stroke({
          color: '#f97316', // Tailwind orange-500
          width: 3.5,
        }),
      }),
      zIndex: 100,
    });

    const layers = [];
    layers.push(this.backgroundBoundaryLayer);
    layers.push(this.backgroundZoneLayer);
    layers.push(this.completeZonesLayer);
    layers.push(this.vectorLayer);
    layers.push(this.highlightLayer);
    layers.push(this.hoverHighlightLayer);

    this.mapInstance = new Map({
      target: container,
      layers,
      view: new View({
        center: fromLonLat([106.68, 10.77]),
        zoom: 12,
      }),
      controls: [], // We provide fully accessible custom controls
    });

    // Apply unified initial visibility pipeline
    this.backgroundBoundaryLayer.setVisible(this.showBoundaryLayer());
    this.backgroundZoneLayer.setVisible(this.showZonesLayer());
    this.completeZonesLayer.setVisible(this.showZonesLayer());
    this.vectorLayer.setVisible(this.effectivePolygonVisibility());
    this.highlightLayer.setVisible(this.effectivePolygonVisibility());
    this.rowLineController.setRowsVisibility(this.effectiveRowsVisibility());

    this.pointerDragKey = this.mapInstance.on('pointerdrag', () => {
      this.userHasInteracted = true;
    });

    this.moveStartKey = this.mapInstance.on('movestart', () => {
      if (this.mapInstance?.getView().getInteracting() === true) {
        this.userHasInteracted = true;
      }
      this.clearHighlight();
    });

    this.pointerMoveKey = this.mapInstance.on('pointermove', (evt) => {
      this.handleMapPointerMove(evt);
    });

    const viewport = this.mapInstance.getViewport();
    if (viewport) {
      this.viewportWheelHandler = () => {
        this.userHasInteracted = true;
      };
      this.viewportPointerDownHandler = () => {
        this.userHasInteracted = true;
      };
      this.viewportPointerLeaveHandler = () => {
        this.clearHighlight();
      };
      this.viewportKeyDownHandler = () => {
        this.userHasInteracted = true;
      };
      viewport.addEventListener('wheel', this.viewportWheelHandler, { passive: true });
      viewport.addEventListener('pointerdown', this.viewportPointerDownHandler, { passive: true });
      viewport.addEventListener('pointerleave', this.viewportPointerLeaveHandler);
      viewport.addEventListener('keydown', this.viewportKeyDownHandler, { passive: true });
    }

    this.singleClickKey = this.mapInstance.on('singleclick', (evt) => {
      if (this.mode() !== 'view' || (this.entityType() === 'row' && this.rowMode() !== 'view')) {
        if (this.entityType() === 'row') {
          this.rowLineController.handleMapClick(evt);
        }
        return;
      }
      if (this.keyboardBuffer() !== null) {
        return;
      }
      if (!this.mapInstance) {
        return;
      }

      const pixel = evt.pixel;
      const coord = evt.coordinate;
      if (!pixel || !coord) {
        return;
      }

      let nearestRingIndex: number | null = null;
      let minDistance = Infinity;
      const currentCoords = this.coordinates();

      // Active draft / rings in vectorLayer take priority when coordinates are present, vectorLayer is visible, and not readOnly
      if (
        this.entityType() === 'boundary' &&
        !this.readOnly() &&
        this.vectorLayer &&
        this.vectorLayer.getVisible() &&
        currentCoords &&
        currentCoords.length > 1
      ) {
        this.mapInstance.forEachFeatureAtPixel(
          pixel,
          (feature, layer) => {
            if (layer !== this.vectorLayer) {
              return undefined;
            }
            const geom = feature.getGeometry();
            if (geom instanceof Polygon) {
              const linearRings = geom.getLinearRings();
              const view = this.mapInstance?.getView();
              const resolution = view?.getResolution() ?? 1;

              for (let i = 0; i < linearRings.length; i++) {
                const ring = linearRings[i];
                const closestPoint = ring.getClosestPoint(coord);
                const dx = coord[0] - closestPoint[0];
                const dy = coord[1] - closestPoint[1];
                const distProj = Math.hypot(dx, dy);
                const distPx = distProj / resolution;

                if (distPx <= 14 && distPx < minDistance) {
                  minDistance = distPx;
                  nearestRingIndex = i;
                }
              }
            }
            return undefined;
          },
          {
            layerFilter: (l) => l === this.vectorLayer,
            hitTolerance: 14,
          },
        );

        if (nearestRingIndex !== null) {
          this.selectedRingIndex.set(nearestRingIndex);
          this.isPanelOpen.set(true);
          return;
        }
      }

      // Unified Multi-Layer Map Selection Hit-Test
      const hit = this.findTopFeatureAtPixel(pixel);
      if (hit) {
        if (hit.type === 'row' && hit.id) {
          this.rowSelect.emit(hit.id);
          return;
        }
        if (hit.type === 'zone' && hit.id) {
          this.zoneSelect.emit(hit.id);
          return;
        }
        if (hit.type === 'boundary') {
          this.boundarySelect.emit();
          return;
        }
      }
    });

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0 && this.mapInstance) {
          this.mapInstance.updateSize();
          this.tryAuthoritativeFit();
        }
      }
    });
    this.resizeObserver.observe(container);

    if (this.isTilesEnabled()) {
      this.updateTileLayer(true);
    }

    // Attach row line controller once for ALL initial entities
    this.rowLineController.attach(this.mapInstance);

    this.renderBackgroundFeatures();
    this.renderCompleteZones();

    if (this.entityType() === 'row') {
      this.rowLineController.setActive(true);
      this.rowLineController.updatePageRows(this.pageRows(), this.selectedRowId());
      this.rowLineController.updateActiveDraft(this.rowLineCoordinates(), this.canonicalVertices());
      this.rowLineController.updateFarPositions(this.farPositions());
      const effectiveRowMode = this.readOnly() ? 'view' : this.rowMode();
      this.rowLineController.setInteractionMode(effectiveRowMode);
      this.tryAuthoritativeFit();
    } else {
      this.rowLineController.setActive(false);
      this.renderPolygonFeature(this.coordinates());
      this.tryAuthoritativeFit();
      if (!this.readOnly()) {
        this.updateInteractions(this.mode());
      }
    }
  }

  private renderBackgroundFeatures(): void {
    this.clearHighlight();
    if (this.backgroundBoundarySource) {
      this.backgroundBoundarySource.clear();
      const bgCoords = this.backgroundCoordinates();
      if (
        bgCoords &&
        isStructurallyValidPolygon(bgCoords) &&
        bgCoords.length > 0 &&
        bgCoords[0].length >= 3 &&
        !hasExtremeWebMercatorCoordinates(bgCoords)
      ) {
        const olCoords = bgCoords.map((ring) => ring.map((pt) => fromLonLat(pt)));
        const polyGeom = new Polygon(olCoords);
        const feature = new Feature({
          geometry: polyGeom,
        });
        this.backgroundBoundarySource.addFeature(feature);
      }
    }

    if (this.backgroundZoneSource) {
      this.backgroundZoneSource.clear();
      const zoneCoords = this.backgroundZoneCoordinates();
      if (
        zoneCoords &&
        isStructurallyValidPolygon(zoneCoords) &&
        zoneCoords.length > 0 &&
        zoneCoords[0].length >= 3 &&
        !hasExtremeWebMercatorCoordinates(zoneCoords)
      ) {
        const olCoords = zoneCoords.map((ring) => ring.map((pt) => fromLonLat(pt)));
        const polyGeom = new Polygon(olCoords);
        const feature = new Feature({
          geometry: polyGeom,
        });
        this.backgroundZoneSource.addFeature(feature);
      }
    }
  }

  /**
   * Renders additive complete zones collection on the completeZonesSource.
   * If completeZones is null or empty, the source is cleared.
   * Features use ZoneDto.id as feature ID and geometry from zone.zonePolygon?.coordinates.
   *
   * @returns {void}
   */
  private renderCompleteZones(): void {
    this.clearHighlight();
    if (!this.completeZonesSource) {
      return;
    }

    this.completeZonesSource.clear();

    const zones = this.completeZones();
    if (!zones || zones.length === 0) {
      return;
    }

    for (const zone of zones) {
      if (!zone || typeof zone.id !== 'string') {
        continue;
      }
      const coords = zone.zonePolygon?.coordinates;
      if (
        !coords ||
        !isStructurallyValidPolygon(coords) ||
        coords.length === 0 ||
        coords[0].length < 3 ||
        hasExtremeWebMercatorCoordinates(coords)
      ) {
        continue;
      }

      const olCoords = coords.map((ring) => ring.map((pt) => fromLonLat(pt)));
      const polyGeom = new Polygon(olCoords);
      const feature = new Feature({
        geometry: polyGeom,
        id: zone.id,
        zoneCode: zone.zoneCode,
        zoneName: zone.zoneName,
      });
      feature.setId(zone.id);
      this.completeZonesSource.addFeature(feature);
    }
  }

  private renderPolygonFeature(coordinates: PolygonCoordinates): void {
    this.clearHighlight();
    if (!this.vectorSource) {
      return;
    }

    this.vectorSource.clear();

    if (
      !isStructurallyValidPolygon(coordinates) ||
      coordinates.length === 0 ||
      coordinates[0].length < 3 ||
      untracked(() => this.hasExtremeCoordinates())
    ) {
      this.projectedBaseline = [];
      this.preEditProjected = [];
      this.preEditDraft = [];
      this.updateHighlightFeature(null);
      return;
    }

    // Convert coordinates from EPSG:4326 to EPSG:3857 for OpenLayers
    const olCoords = coordinates.map((ring) => ring.map((pt) => fromLonLat(pt)));
    this.projectedBaseline = olCoords;
    this.preEditProjected = olCoords.map((ring) => ring.map((pt) => [pt[0], pt[1]]));
    this.preEditDraft = deepCloneCoordinates(coordinates);

    const polyGeom = new Polygon(olCoords);
    const featureProps: Record<string, unknown> = {
      geometry: polyGeom,
    };
    const zoneId = this.entityType() === 'zone' ? (this.selectedZoneId() ?? undefined) : undefined;
    if (zoneId) {
      featureProps['id'] = zoneId;
    }
    const feature = new Feature(featureProps);
    if (zoneId) {
      feature.setId(zoneId);
    }

    this.vectorSource.addFeature(feature);
    untracked(() => {
      this.updateHighlightFeature(this.selectedRingIndex());
    });
  }

  private updateHighlightFeature(ringIndex: number | null): void {
    if (!this.highlightSource) {
      return;
    }
    this.highlightSource.clear();
    if (ringIndex === null || ringIndex < 0) {
      return;
    }
    const features = this.vectorSource?.getFeatures();
    if (!features || features.length === 0) {
      return;
    }
    const geom = features[0].getGeometry();
    if (!(geom instanceof Polygon)) {
      return;
    }
    const linearRings = geom.getLinearRings();
    if (ringIndex >= linearRings.length) {
      return;
    }
    const targetRing = linearRings[ringIndex];
    const hlFeature = new Feature({
      geometry: new LineString(targetRing.getCoordinates()),
    });
    this.highlightSource.addFeature(hlFeature);
  }

  /**
   * Removes active polygon draw, modify, and snap interactions from the map instance
   * and increments the polygon interaction generation token.
   *
   * @returns {void}
   */
  private clearInteractions(): void {
    this.polygonInteractionGeneration++;
    if (!this.mapInstance) {
      return;
    }
    if (this.activeDrawInteraction) {
      this.mapInstance.removeInteraction(this.activeDrawInteraction);
      this.activeDrawInteraction = null;
    }
    if (this.activeModifyInteraction) {
      this.mapInstance.removeInteraction(this.activeModifyInteraction);
      this.activeModifyInteraction = null;
    }
    if (this.activeSnapInteraction) {
      this.mapInstance.removeInteraction(this.activeSnapInteraction);
      this.activeSnapInteraction = null;
    }
  }

  /**
   * Updates polygon map interactions based on current edit mode and activation state.
   *
   * @param {MapInteractionMode} currentMode - Target map interaction mode.
   * @returns {void}
   */
  private updateInteractions(currentMode: MapInteractionMode): void {
    if (!this.mapInstance || !this.vectorSource) {
      return;
    }

    // Clear existing interactions
    this.clearInteractions();
    this.clearHighlight();

    if (this.readOnly() || this.entityType() === 'row' || currentMode === 'view') {
      return;
    }

    const currentGeneration = this.polygonInteractionGeneration;
    const currentEntity = this.entityType();
    const currentEpoch = this.contextEpoch();

    if (currentMode === 'draw-exterior') {
      const draw = new Draw({
        source: this.vectorSource,
        type: 'Polygon',
      });
      this.activeDrawInteraction = draw;

      draw.on('drawend', (evt: DrawEvent) => {
        if (
          this.readOnly() ||
          this.polygonInteractionGeneration !== currentGeneration ||
          this.activeDrawInteraction !== draw ||
          this.entityType() !== currentEntity ||
          this.contextEpoch() !== currentEpoch
        ) {
          return;
        }
        const feature = evt.feature;
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rawOlCoords = geom.getCoordinates();
          if (rawOlCoords.length > 0) {
            const exteriorRing4326: LinearRing = rawOlCoords[0].map((c) => {
              const lonLat = toLonLat(c);
              const p: Position2D = [lonLat[0], lonLat[1]];
              return p;
            });
            if (exteriorRing4326.length > 1) {
              exteriorRing4326[exteriorRing4326.length - 1] = [
                exteriorRing4326[0][0],
                exteriorRing4326[0][1],
              ];
            }

            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit([exteriorRing4326]);
            this.setMode('view');
            this.isInternalMapUpdate = false;
          }
        }
      });

      this.mapInstance.addInteraction(this.activeDrawInteraction);
    } else if (currentMode === 'draw-hole') {
      // Drawing interior exclusion hole
      const draw = new Draw({
        type: 'Polygon',
      });
      this.activeDrawInteraction = draw;

      draw.on('drawend', (evt: DrawEvent) => {
        if (
          this.readOnly() ||
          this.polygonInteractionGeneration !== currentGeneration ||
          this.activeDrawInteraction !== draw ||
          this.entityType() !== currentEntity ||
          this.contextEpoch() !== currentEpoch
        ) {
          return;
        }
        const feature = evt.feature;
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rawOlCoords = geom.getCoordinates();
          if (rawOlCoords.length > 0) {
            const holeRing4326: LinearRing = rawOlCoords[0].map((c) => {
              const lonLat = toLonLat(c);
              const p: Position2D = [lonLat[0], lonLat[1]];
              return p;
            });
            if (holeRing4326.length > 1) {
              holeRing4326[holeRing4326.length - 1] = [holeRing4326[0][0], holeRing4326[0][1]];
            }

            const nextCoords = deepCloneCoordinates(this.coordinates());
            if (nextCoords.length > 0) {
              nextCoords.push(holeRing4326);
              this.isInternalMapUpdate = true;
              this.coordinatesChange.emit(nextCoords);
              this.selectedRingIndex.set(nextCoords.length - 1);
              this.setMode('view');
              this.isInternalMapUpdate = false;
            }
          }
        }
      });

      this.mapInstance.addInteraction(this.activeDrawInteraction);
    } else if (currentMode === 'modify') {
      const modify = new Modify({
        source: this.vectorSource,
        style: new Style({
          image: new CircleStyle({
            radius: 6,
            fill: new Fill({ color: '#f59e0b' }),
            stroke: new Stroke({ color: '#ffffff', width: 2 }),
          }),
        }),
      });
      this.activeModifyInteraction = modify;

      modify.on('modifystart', () => {
        if (
          this.readOnly() ||
          this.polygonInteractionGeneration !== currentGeneration ||
          this.activeModifyInteraction !== modify ||
          this.entityType() !== currentEntity ||
          this.contextEpoch() !== currentEpoch
        ) {
          return;
        }
        this.preEditDraft = deepCloneCoordinates(this.coordinates());
        const features = this.vectorSource?.getFeatures();
        if (features && features.length > 0) {
          const geom = features[0].getGeometry();
          if (geom instanceof Polygon) {
            this.preEditProjected = geom
              .getCoordinates()
              .map((ring) => ring.map((pt) => [pt[0], pt[1]]));
          }
        }
      });

      modify.on('modifyend', () => {
        if (
          this.readOnly() ||
          this.polygonInteractionGeneration !== currentGeneration ||
          this.activeModifyInteraction !== modify ||
          this.entityType() !== currentEntity ||
          this.contextEpoch() !== currentEpoch
        ) {
          return;
        }
        const features = this.vectorSource?.getFeatures();
        if (features && features.length > 0) {
          const geom = features[0].getGeometry();
          if (geom instanceof Polygon) {
            const modifiedOlCoords = geom.getCoordinates();
            const canonicalCoords = this.coordinates();
            const result4326: PolygonCoordinates = [];
            const resultProj: number[][][] = [];
            let shouldRollback = false;

            for (let r = 0; r < modifiedOlCoords.length; r++) {
              const modRing = modifiedOlCoords[r];
              const baseProjRing = this.preEditProjected[r] ?? this.projectedBaseline[r];
              const canonRing = canonicalCoords[r];

              if (baseProjRing && canonRing && baseProjRing.length > 0 && canonRing.length > 0) {
                const { collapsedProjRing, collapsedWgs84Ring, distinctCount } =
                  deduplicateChangedCoincidentRing(modRing, baseProjRing, canonRing);

                if (distinctCount < 3) {
                  shouldRollback = true;
                  break;
                }

                resultProj.push(collapsedProjRing);
                result4326.push(collapsedWgs84Ring);
              } else {
                const ring4326: LinearRing = modRing.map((c) => {
                  const lonLat = toLonLat(c);
                  return [lonLat[0], lonLat[1]];
                });
                if (ring4326.length > 1) {
                  ring4326[ring4326.length - 1] = [ring4326[0][0], ring4326[0][1]];
                }
                resultProj.push(modRing);
                result4326.push(ring4326);
              }
            }

            if (shouldRollback) {
              if (this.preEditProjected.length > 0) {
                geom.setCoordinates(this.preEditProjected);
              }
              return;
            }

            // Synchronize canvas feature geometry with collapsed projected coordinates
            geom.setCoordinates(resultProj);

            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit(result4326);
            this.isInternalMapUpdate = false;
          }
        }
      });

      this.activeSnapInteraction = new Snap({
        source: this.vectorSource,
      });

      this.mapInstance.addInteraction(this.activeModifyInteraction);
      this.mapInstance.addInteraction(this.activeSnapInteraction);
    }
  }

  /**
   * Settles an active tile load record by aborting its controller, disposing the tile
   * via OpenLayers public lifecycle to unregister internal listenImage handlers and transition
   * state to EMPTY (or ERROR for genuine errors), removing custom listeners, clearing image source,
   * and revoking object URLs.
   *
   * @param {ActiveTileLoad} load - The active tile load record to settle.
   * @param {boolean} markError - True to transition tile to ERROR state; false to transition to EMPTY state.
   * @returns {void}
   */
  private settleAndDisposeTileLoad(load: ActiveTileLoad, markError: boolean): void {
    try {
      load.controller.abort();
    } catch {
      // Ignore abort errors
    }

    if (markError) {
      if (load.tile.getState() !== TileState.LOADED && load.tile.getState() !== TileState.ERROR) {
        load.tile.setState(TileState.ERROR);
      }
    } else {
      // Dispose tile first via OpenLayers public lifecycle to unregister its internal listenImage handler
      // and transition state to TileState.EMPTY before clearing image source or revoking URLs.
      if (typeof load.tile.dispose === 'function') {
        try {
          load.tile.dispose();
        } catch {
          // Ignore dispose errors
        }
      }
      if (
        load.tile.getState() !== TileState.LOADED &&
        load.tile.getState() !== TileState.ERROR &&
        load.tile.getState() !== TileState.EMPTY
      ) {
        load.tile.setState(TileState.EMPTY);
      }
    }

    if (load.img) {
      if (load.imgLoadListener) {
        load.img.removeEventListener('load', load.imgLoadListener);
        load.imgLoadListener = null;
      }
      if (load.imgErrorListener) {
        load.img.removeEventListener('error', load.imgErrorListener);
        load.imgErrorListener = null;
      }
      load.img.src = '';
      load.img = null;
    }

    if (load.objectUrl) {
      try {
        URL.revokeObjectURL(load.objectUrl);
      } catch {
        // Ignore revocation errors
      }
      load.objectUrl = null;
    }
  }

  /**
   * Cleans up all tile loaders, settles pending tiles to EMPTY via OpenLayers public API,
   * revokes active object URLs, detaches image event listeners, unlistens source error events,
   * and detaches the tile layer by exact reference without disturbing vector layers.
   *
   * @returns {void}
   */
  private cleanupTileResources(): void {
    this.tileGeneration++;

    if (this.tileSourceErrorKey) {
      unByKey(this.tileSourceErrorKey);
      this.tileSourceErrorKey = null;
    }

    for (const load of this.activeTileLoads) {
      this.settleAndDisposeTileLoad(load, false);
    }
    this.activeTileLoads.clear();

    if (this.mapInstance && this.tileLayer) {
      const layers = this.mapInstance.getLayers().getArray();
      if (layers.includes(this.tileLayer)) {
        this.mapInstance.removeLayer(this.tileLayer);
      }
    }

    if (this.tileLayer) {
      const source = this.tileLayer.getSource();
      if (source) {
        source.clear();
        source.dispose();
      }
      this.tileLayer.dispose();
      this.tileLayer = null;
    }
  }

  /**
   * Validates that a tile request URL strictly matches the approved OpenTopoMap HTTPS endpoint.
   * Ensures protocol is https:, hostname is strictly a.tile.opentopomap.org, standard port (empty or 443),
   * no credentials/username/password, and pathname strictly follows the numeric /{z}/{x}/{y}.png pattern.
   *
   * @param {string} src - The URL string to validate.
   * @returns {boolean} True if the URL is valid and approved; false otherwise.
   */
  private isValidOpenTopoMapUrl(src: string): boolean {
    try {
      const parsed = new URL(src);
      if (parsed.protocol !== 'https:') {
        return false;
      }
      if (parsed.hostname !== 'a.tile.opentopomap.org') {
        return false;
      }
      if (parsed.port !== '' && parsed.port !== '443') {
        return false;
      }
      if (parsed.username !== '' || parsed.password !== '') {
        return false;
      }
      const pathPattern = /^\/\d+\/\d+\/\d+\.png$/;
      return pathPattern.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  /**
   * Updates the tile layer state on the map instance.
   * When enabled, creates an OpenTopoMap XYZ raster layer with fetch-based AbortController support
   * and inserts it at index 0 (underneath vector layers).
   * When disabled, cleanly detaches and disposes the layer.
   *
   * @param {boolean} enabled - Whether base map tiles should be active.
   * @returns {void}
   */
  private updateTileLayer(enabled: boolean): void {
    if (!this.mapInstance) {
      return;
    }

    if (!enabled) {
      this.cleanupTileResources();
      return;
    }

    // Prevent duplicate layer attachments
    if (this.tileLayer && this.mapInstance.getLayers().getArray().includes(this.tileLayer)) {
      return;
    }

    // Clean up any existing resources before creating a new generation
    this.cleanupTileResources();

    const currentGeneration = this.tileGeneration;
    const opentopoSource = new XYZ({
      url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
      maxZoom: 17,
      crossOrigin: 'anonymous',
      referrerPolicy: 'origin',
      attributions: [
        'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, <a href="https://viewfinderpanoramas.org/" target="_blank" rel="noopener noreferrer">SRTM</a>',
        'Map style: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>)',
      ],
    });

    this.tileSourceErrorKey = opentopoSource.on('tileloaderror', () => {
      if (this.tileGeneration === currentGeneration && this.isTilesEnabled()) {
        this.tileError.set(true);
      }
    });

    // Custom loader utilizing fetch with AbortController for cancelable network requests
    opentopoSource.setTileLoadFunction((tile, src) => {
      if (this.tileGeneration !== currentGeneration || !this.isTilesEnabled()) {
        if (
          tile instanceof ImageTile &&
          tile.getState() !== TileState.LOADED &&
          tile.getState() !== TileState.ERROR
        ) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      if (!this.isValidOpenTopoMapUrl(src)) {
        if (
          tile instanceof ImageTile &&
          tile.getState() !== TileState.LOADED &&
          tile.getState() !== TileState.ERROR
        ) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      if (!(tile instanceof ImageTile)) {
        return;
      }
      const img = tile.getImage();
      if (!(img instanceof HTMLImageElement)) {
        if (tile.getState() !== TileState.LOADED && tile.getState() !== TileState.ERROR) {
          if (typeof tile.dispose === 'function') {
            try {
              tile.dispose();
            } catch {
              // Ignore dispose errors
            }
          }
          if (tile.getState() !== TileState.EMPTY) {
            tile.setState(TileState.EMPTY);
          }
        }
        return;
      }

      const controller = new AbortController();
      const loadRecord: ActiveTileLoad = {
        generation: currentGeneration,
        tile,
        controller,
        img,
        objectUrl: null,
        imgLoadListener: null,
        imgErrorListener: null,
      };
      this.activeTileLoads.add(loadRecord);

      fetch(src, {
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'origin',
        mode: 'cors',
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Tile HTTP error ${response.status}`);
          }
          return response.blob();
        })
        .then((blob) => {
          if (this.tileGeneration !== currentGeneration || !this.isTilesEnabled()) {
            this.activeTileLoads.delete(loadRecord);
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          loadRecord.objectUrl = objectUrl;

          const onLoad = () => {
            this.activeTileLoads.delete(loadRecord);
            if (loadRecord.imgLoadListener && loadRecord.img) {
              loadRecord.img.removeEventListener('load', loadRecord.imgLoadListener);
            }
            if (loadRecord.imgErrorListener && loadRecord.img) {
              loadRecord.img.removeEventListener('error', loadRecord.imgErrorListener);
            }
            loadRecord.imgLoadListener = null;
            loadRecord.imgErrorListener = null;
            if (loadRecord.objectUrl) {
              URL.revokeObjectURL(loadRecord.objectUrl);
              loadRecord.objectUrl = null;
            }
          };

          const onError = () => {
            this.activeTileLoads.delete(loadRecord);
            const isCurrent = this.tileGeneration === currentGeneration && this.isTilesEnabled();
            this.settleAndDisposeTileLoad(loadRecord, isCurrent);
            if (isCurrent) {
              this.tileError.set(true);
            }
          };

          loadRecord.imgLoadListener = onLoad;
          loadRecord.imgErrorListener = onError;

          img.addEventListener('load', onLoad);
          img.addEventListener('error', onError);
          img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'origin';
          img.src = objectUrl;
        })
        .catch((err: unknown) => {
          this.activeTileLoads.delete(loadRecord);
          const isAborted =
            controller.signal.aborted ||
            (err instanceof DOMException && err.name === 'AbortError') ||
            (err instanceof Error && err.name === 'AbortError');
          const isCurrent = this.tileGeneration === currentGeneration && this.isTilesEnabled();

          if (isAborted || !isCurrent) {
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }

          this.settleAndDisposeTileLoad(loadRecord, true);
          this.tileError.set(true);
        });
    });

    this.tileLayer = new TileLayer({
      source: opentopoSource,
    });

    // Insert tile layer beneath background and vector layers (at index 0)
    this.mapInstance.getLayers().insertAt(0, this.tileLayer);
  }

  /**
   * Finishes in-progress OpenLayers line drawing interaction on the row controller.
   *
   * @returns {void}
   */
  public finishActiveDraw(): void {
    this.rowLineController.finishActiveDraw();
  }

  /**
   * Disposes of map interactions, base tile resources, vector layers, and the OpenLayers map instance.
   *
   * @returns {void}
   */
  private disposeMap(): void {
    this.clearInteractions();
    this.cleanupTileResources();
    this.rowLineController.dispose();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.moveStartKey) {
      unByKey(this.moveStartKey);
      this.moveStartKey = null;
    }
    if (this.pointerMoveKey) {
      unByKey(this.pointerMoveKey);
      this.pointerMoveKey = null;
    }
    if (this.pointerDragKey) {
      unByKey(this.pointerDragKey);
      this.pointerDragKey = null;
    }
    if (this.singleClickKey) {
      unByKey(this.singleClickKey);
      this.singleClickKey = null;
    }

    if (this.mapInstance) {
      const viewport = this.mapInstance.getViewport();
      if (viewport) {
        if (this.viewportWheelHandler) {
          viewport.removeEventListener('wheel', this.viewportWheelHandler);
          this.viewportWheelHandler = null;
        }
        if (this.viewportPointerDownHandler) {
          viewport.removeEventListener('pointerdown', this.viewportPointerDownHandler);
          this.viewportPointerDownHandler = null;
        }
        if (this.viewportPointerLeaveHandler) {
          viewport.removeEventListener('pointerleave', this.viewportPointerLeaveHandler);
          this.viewportPointerLeaveHandler = null;
        }
        if (this.viewportKeyDownHandler) {
          viewport.removeEventListener('keydown', this.viewportKeyDownHandler);
          this.viewportKeyDownHandler = null;
        }
      }
      this.mapInstance.setTarget(undefined);
      this.mapInstance.dispose();
      this.mapInstance = null;
    }
    if (this.backgroundBoundarySource) {
      this.backgroundBoundarySource.clear();
      this.backgroundBoundarySource = null;
    }
    this.backgroundBoundaryLayer = null;
    if (this.backgroundZoneSource) {
      this.backgroundZoneSource.clear();
      this.backgroundZoneSource = null;
    }
    this.backgroundZoneLayer = null;
    if (this.highlightSource) {
      this.highlightSource.clear();
      this.highlightSource = null;
    }
    this.highlightLayer = null;
    if (this.hoverHighlightSource) {
      this.hoverHighlightSource.clear();
      this.hoverHighlightSource = null;
    }
    this.hoverHighlightLayer = null;
    this.currentHoverFeature = null;
    if (this.completeZonesSource) {
      this.completeZonesSource.clear();
      this.completeZonesSource = null;
    }
    this.completeZonesLayer = null;
    this.vectorSource = null;
    this.vectorLayer = null;
  }

  /**
   * Returns the vector layer displaying boundary reference features.
   *
   * @returns {VectorLayer<VectorSource> | null} Boundary reference vector layer or null.
   */
  public getBackgroundBoundaryLayer(): VectorLayer<VectorSource> | null {
    return this.backgroundBoundaryLayer;
  }

  /**
   * Returns the vector layer displaying zone reference features.
   *
   * @returns {VectorLayer<VectorSource> | null} Zone reference vector layer or null.
   */
  public getBackgroundZoneLayer(): VectorLayer<VectorSource> | null {
    return this.backgroundZoneLayer;
  }

  /**
   * Returns the vector layer displaying complete reference zones.
   *
   * @returns {VectorLayer<VectorSource> | null} Complete zones vector layer or null.
   */
  public getCompleteZonesLayer(): VectorLayer<VectorSource> | null {
    return this.completeZonesLayer;
  }

  /**
   * Returns the vector source holding complete reference zones features.
   *
   * @returns {VectorSource | null} Complete zones vector source or null.
   */
  public getCompleteZonesSource(): VectorSource | null {
    return this.completeZonesSource;
  }

  /**
   * Returns the vector layer used for active polygon rendering.
   *
   * @returns {VectorLayer<VectorSource> | null} Vector layer or null if unmounted.
   */
  public getVectorLayer(): VectorLayer<VectorSource> | null {
    return this.vectorLayer;
  }

  /**
   * Returns the vector layer displaying hover highlight features.
   *
   * @returns {VectorLayer<VectorSource> | null} Hover highlight vector layer or null if unmounted.
   */
  public getHoverHighlightLayer(): VectorLayer<VectorSource> | null {
    return this.hoverHighlightLayer;
  }

  /**
   * Returns the vector source holding hover highlight features.
   *
   * @returns {VectorSource | null} Hover highlight vector source or null.
   */
  public getHoverHighlightSource(): VectorSource | null {
    return this.hoverHighlightSource;
  }

  /**
   * Clears the active hover highlight feature from the hoverHighlightSource.
   *
   * @returns {void}
   */
  public clearHighlight(): void {
    if (this.hoverHighlightSource) {
      this.hoverHighlightSource.clear();
    }
    const prevWinner = this.currentHoverWinner;
    this.currentHoverWinner = null;
    this.currentHoverFeature = null;

    if (prevWinner) {
      if (prevWinner.type === 'row') {
        this.rowLineController.setHoveredRowId(null);
      } else if (prevWinner.type === 'zone') {
        if (this.completeZonesLayer) {
          this.completeZonesLayer.changed();
        }
        if (this.vectorLayer && this.entityType() === 'zone') {
          this.vectorLayer.changed();
        }
      } else if (prevWinner.type === 'boundary') {
        if (this.backgroundBoundaryLayer) {
          this.backgroundBoundaryLayer.changed();
        }
        if (this.vectorLayer && this.entityType() === 'boundary') {
          this.vectorLayer.changed();
        }
      }
    }
  }

  /**
   * Evaluates feature hit-testing at the given pixel across multi-layer hierarchy
   * following strict priority: Row (8px tolerance) > Zone (Polygon interior with
   * hole-edge tolerance) > Boundary (Polygon fall-through).
   *
   * Tie-break rules:
   * - LineString (rows): smaller CSS pixel distance, then alphanumeric ID.
   * - Polygon (zones/boundary): smaller area, then alphanumeric ID.
   *
   * @param {number[]} pixel - Coordinates [x, y] in CSS pixels.
   * @returns {{ type: 'row' | 'zone' | 'boundary'; id?: string; feature: Feature } | null} Hit target or null.
   */
  public findTopFeatureAtPixel(pixel: number[]): {
    type: 'row' | 'zone' | 'boundary';
    id?: string;
    feature: Feature;
  } | null {
    if (!this.mapInstance) {
      return null;
    }

    // 1. Planting Row (Priority 1: Row > Zone > Boundary)
    if (this.effectiveRowsVisibility()) {
      const rowFeature = this.rowLineController.findHitRowFeature({ pixel });
      if (rowFeature) {
        const rawId = rowFeature.get('id') ?? rowFeature.getId();
        return {
          type: 'row',
          id: rawId !== undefined && rawId !== null ? String(rawId) : undefined,
          feature: rowFeature,
        };
      }
    }

    const mapCoord = this.mapInstance.getCoordinateFromPixel(pixel);

    // 2. Zone Polygons (Priority 2: Zone > Boundary)
    const zonesVisible =
      this.showZonesLayer() || (this.entityType() === 'zone' && this.isEditingPolygon());
    if (zonesVisible) {
      const candidateZoneFeatures: Feature[] = [];
      const seenZoneIds = new Set<string>();

      // Collect from completeZonesSource (reference source)
      if (this.completeZonesSource) {
        for (const feat of this.completeZonesSource.getFeatures()) {
          const rawId = String(feat.get('id') ?? feat.getId() ?? '');
          if (rawId && !seenZoneIds.has(rawId)) {
            seenZoneIds.add(rawId);
            candidateZoneFeatures.push(feat);
          } else if (!rawId) {
            candidateZoneFeatures.push(feat);
          }
        }
      }

      // Collect from vectorSource if entityType is zone (active draft/selected)
      if (this.entityType() === 'zone' && this.vectorSource) {
        for (const feat of this.vectorSource.getFeatures()) {
          const rawId = String(feat.get('id') ?? feat.getId() ?? this.selectedZoneId() ?? '');
          if (rawId && !seenZoneIds.has(rawId)) {
            seenZoneIds.add(rawId);
            candidateZoneFeatures.push(feat);
          } else if (!rawId && !candidateZoneFeatures.includes(feat)) {
            candidateZoneFeatures.push(feat);
          }
        }
      }

      const matchingZones: { feature: Feature; area: number; id: string }[] = [];

      for (const feat of candidateZoneFeatures) {
        const geom = feat.getGeometry();
        if (geom instanceof Polygon && mapCoord) {
          const isHit = this.isCoordinateHittingPolygon(geom, mapCoord, pixel);
          if (isHit) {
            const area = geom.getArea();
            const rawId = String(
              feat.get('id') ??
                feat.getId() ??
                (this.entityType() === 'zone' ? (this.selectedZoneId() ?? '') : ''),
            );
            matchingZones.push({ feature: feat, area, id: rawId });
          }
        }
      }

      if (matchingZones.length > 0) {
        matchingZones.sort((a, b) => {
          const diff = a.area - b.area;
          if (Math.abs(diff) >= 0.001) {
            return diff;
          }
          if (a.id && !b.id) {
            return -1;
          }
          if (!a.id && b.id) {
            return 1;
          }
          return a.id.localeCompare(b.id);
        });

        const winner = matchingZones[0];
        return {
          type: 'zone',
          id: winner.id || undefined,
          feature: winner.feature,
        };
      }
    }

    // 3. Boundary Polygon (Priority 3: Fall-through when no row or zone is hit)
    const boundaryVisible =
      this.showBoundaryLayer() || (this.entityType() === 'boundary' && this.isEditingPolygon());
    if (boundaryVisible) {
      let boundaryFeature: Feature | null = null;

      if (this.entityType() === 'boundary' && this.vectorSource) {
        const features = this.vectorSource.getFeatures();
        if (features.length > 0) {
          boundaryFeature = features[0];
        }
      } else if (this.backgroundBoundarySource) {
        const features = this.backgroundBoundarySource.getFeatures();
        if (features.length > 0) {
          boundaryFeature = features[0];
        }
      }

      if (boundaryFeature && mapCoord) {
        const geom = boundaryFeature.getGeometry();
        if (geom instanceof Polygon) {
          const isHit = this.isCoordinateHittingPolygon(geom, mapCoord, pixel);
          if (isHit) {
            return {
              type: 'boundary',
              feature: boundaryFeature,
            };
          }
        }
      }
    }

    return null;
  }

  /**
   * Determines if a map coordinate hits a polygon, accounting for interior holes
   * and HOLE_EDGE_TOLERANCE_PX (4 CSS pixels). Points inside hole interiors (> 4px)
   * return false to allow fall-through to underlying layers.
   *
   * @param {Polygon} geom - OpenLayers polygon geometry.
   * @param {number[]} mapCoord - Coordinate in map projection.
   * @param {number[]} clickPixel - Screen coordinate in CSS pixels.
   * @returns {boolean} True if coordinate hits the polygon; false otherwise.
   */
  private isCoordinateHittingPolygon(
    geom: Polygon,
    mapCoord: number[],
    clickPixel: number[],
  ): boolean {
    if (geom.intersectsCoordinate(mapCoord)) {
      return true;
    }

    const linearRings = geom.getLinearRings();
    if (linearRings.length <= 1) {
      return false;
    }

    // Check if coordinate is inside the exterior ring
    const exteriorPoly = new Polygon([linearRings[0].getCoordinates()]);
    if (!exteriorPoly.intersectsCoordinate(mapCoord)) {
      return false;
    }

    // Inside exterior ring, but intersectsCoordinate returned false -> point is in a hole
    for (let i = 1; i < linearRings.length; i++) {
      const holeRing = linearRings[i];
      const holePoly = new Polygon([holeRing.getCoordinates()]);
      if (holePoly.intersectsCoordinate(mapCoord)) {
        if (!this.mapInstance) {
          return false;
        }
        const closestPoint = holeRing.getClosestPoint(mapCoord);
        const closestPixel = this.mapInstance.getPixelFromCoordinate(closestPoint);
        if (closestPixel) {
          const distPx = Math.hypot(
            clickPixel[0] - closestPixel[0],
            clickPixel[1] - closestPixel[1],
          );
          if (distPx <= MapEditorComponent.HOLE_EDGE_TOLERANCE_PX) {
            return true;
          }
        }
        return false;
      }
    }

    return false;
  }

  /**
   * Handles map pointermove events to render a single winning orange stroke hover highlight
   * across layers (Row > Zone > Boundary) while preserving polygon fill color and opacity 100%.
   *
   * @param {{ pixel: number[] }} evt - Map event containing pixel coordinates.
   * @returns {void}
   */
  public handleMapPointerMove(evt: { pixel: number[] }): void {
    if (!this.mapInstance) {
      return;
    }
    if (this.mode() !== 'view' || (this.entityType() === 'row' && this.rowMode() !== 'view')) {
      this.clearHighlight();
      return;
    }

    const hit = this.findTopFeatureAtPixel(evt.pixel);
    if (!hit) {
      this.clearHighlight();
      return;
    }

    if (
      this.currentHoverWinner &&
      this.currentHoverWinner.type === hit.type &&
      this.currentHoverWinner.id === hit.id &&
      this.currentHoverWinner.feature === hit.feature
    ) {
      return;
    }

    this.clearHighlight();
    this.currentHoverWinner = hit;
    this.currentHoverFeature = hit.feature;

    if (hit.type === 'row' && hit.id) {
      this.rowLineController.setHoveredRowId(hit.id);
    } else if (hit.type === 'zone') {
      if (this.completeZonesLayer) {
        this.completeZonesLayer.changed();
      }
      if (this.vectorLayer && this.entityType() === 'zone') {
        this.vectorLayer.changed();
      }
    } else if (hit.type === 'boundary') {
      if (this.backgroundBoundaryLayer) {
        this.backgroundBoundaryLayer.changed();
      }
      if (this.vectorLayer && this.entityType() === 'boundary') {
        this.vectorLayer.changed();
      }
    }

    const geom = hit.feature.getGeometry();
    if (geom && this.hoverHighlightSource) {
      const highlightClone = new Feature({
        geometry: geom.clone(),
      });
      this.hoverHighlightSource.addFeature(highlightClone);
    }
  }
}
