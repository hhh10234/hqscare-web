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
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { MultiSelect, MultiSelectPassThrough } from 'primeng/multiselect';
import { Popover } from 'primeng/popover';
import { SelectButton, SelectButtonPassThrough } from 'primeng/selectbutton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import type { EventsKey } from 'ol/events.js';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import MultiPoint from 'ol/geom/MultiPoint';
import Point from 'ol/geom/Point';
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
import { PlantPositionListItemResponse as PlantPositionListItemDto } from '@api/models/plant-position-list-item-response';
import { PositionPreviewResponse as PositionPreviewDto } from '@api/models/position-preview-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { AuthService } from '@core/auth/auth.service';
import { MapConfigState } from '@core/config/map-config.model';
import { MapConfigService } from '@core/config/map-config.service';
import { ThemeService } from '@core/theme/theme.service';
import {
  CanonicalVertex,
  FarPlantPosition,
  GeometryValidationResult,
  LinearRing,
  LineStringCoordinates,
  MapInteractionMode,
  MapSurface,
  PolygonCoordinates,
  Position2D,
  PositionHoverSummary,
  RowItemModel,
  RowMapInteractionMode,
} from '../models/orchard-geo.model';
import { resolvePlantLifecycleDisplay } from '@app/features/orchard-management/plants/utils/plant.util';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import {
  calculateLineStringExtent,
  calculatePolygonExtent,
  deepCloneCoordinates,
  hasExtremeWebMercatorCoordinates,
  isStructurallyValidLineString,
  isStructurallyValidPolygon,
  untangleLinearRing,
  untangleLinearRingOrder,
  validatePolygonCoordinates,
} from '../utils/orchard-geo.util';
import {
  MapTilerTileSize,
  SafeAttributionSegment,
  ValidatedTileJsonMetadata,
} from './models/maptiler-satellite.model';
import { PlantingRowLineController } from './planting-row-line.controller';
import { OrchardReferenceBoundary } from '../models/orchard-reference-boundary.model';
import {
  PlantPositionPointController,
  PositionCoordinateDraft,
  PositionLonLat,
} from './plant-position-point.controller';
import {
  POSITION_POPOVER_ANCHOR_RADIUS_PX,
  alignHoverPopoverToAnchor,
} from './position-hover-popover-align.util';
import {
  MAPTILER_COPYRIGHT_URL,
  MAPTILER_LOGO_ASSET_PATH,
  MAPTILER_METADATA_MAX_CHARS,
  MAPTILER_PRIVACY_POLICY_URL,
  MAPTILER_SITE_URL,
  buildMapTilerMetadataUrl,
  buildProbeTileUrl,
  isValidMapTilerMetadataUrl,
  isValidMapTilerTileUrl,
  parseSafeAttributionSegments,
  validateTileJsonMetadata,
} from './utils/maptiler-satellite.util';

const MAPTILER_METADATA_TIMEOUT_MS = 5000;

/**
 * Selectable layer option rendered inside the MultiSelect layer controls dock.
 */
export interface MapLayerOption {
  label: string;
  value: 'boundary' | 'zones' | 'rows' | 'positions';
  disabled: boolean;
  disabledTooltip: string;
}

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

interface MapToolbarModeOption {
  readonly value: MapInteractionMode;
  readonly labelKey: string;
  readonly icon: string;
  readonly disabled: boolean;
}

/**
 * Lazy-loaded OpenLayers desktop map component supporting RFC 7946 Polygon geometry,
 * drawing exclusion holes, manipulating vertices, and managing polygon rings.
 */
@Component({
  selector: 'app-map-editor',
  standalone: true,
  imports: [
    TranslatePipe,
    ButtonDirective,
    Message,
    MultiSelect,
    SelectButton,
    Tag,
    FormsModule,
    Tooltip,
    Popover,
    Dialog,
    ModalFocus,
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
  readonly panelBridgeCloseBtn = viewChild<ElementRef<HTMLButtonElement>>('panelBridgeCloseBtn');
  readonly zoomInBtn = viewChild<ElementRef<HTMLButtonElement>>('zoomInBtn');
  readonly tileToggleBtn = viewChild<ElementRef<HTMLButtonElement>>('tileToggleBtn');
  readonly legendToggleBtn = viewChild<ElementRef<HTMLButtonElement>>('legendToggleBtn');
  readonly legendPanel = viewChild<ElementRef<HTMLDivElement>>('legendPanel');
  readonly panelColumn = viewChild<ElementRef<HTMLDivElement>>('panelColumn');
  readonly rowTooltipAnchor = viewChild<ElementRef<HTMLDivElement>>('rowTooltipAnchor');
  readonly rowHoverTooltip = viewChild('rowTooltipAnchor', { read: Tooltip });
  readonly positionPopoverAnchor = viewChild<ElementRef<HTMLDivElement>>('positionPopoverAnchor');
  readonly positionHoverPopover = viewChild<Popover>('positionHoverPopover');
  private readonly translate = inject(TranslateService);
  private readonly mapConfigService = inject(MapConfigService);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly themeService = inject(ThemeService, { optional: true });

  // Inputs & Model
  readonly coordinates = input<PolygonCoordinates>([]);
  readonly showsTotalVertexCount = input(false);
  readonly backgroundCoordinates = input<PolygonCoordinates | null>(null);
  readonly mode = model<MapInteractionMode>('view');
  readonly readOnly = input<boolean>(false);
  readonly isConfigured = input<boolean>(false);
  readonly entityType = input<'boundary' | 'zone' | 'row' | 'position'>('boundary');
  readonly backgroundZoneCoordinates = input<PolygonCoordinates | null>(null);
  readonly referenceBoundaries = input<readonly OrchardReferenceBoundary[]>([]);
  readonly referenceBoundariesLoading = input(false);
  readonly referenceBoundariesFailed = input(false);
  readonly pageRows = input<readonly RowItemModel[]>([]);
  readonly selectedRowId = input<string | null>(null);
  readonly rowLineCoordinates = input<LineStringCoordinates | null>(null);
  readonly canonicalVertices = input<readonly CanonicalVertex[]>([]);
  readonly farPositions = input<readonly FarPlantPosition[]>([]);
  readonly rowMode = input<RowMapInteractionMode>('view');
  readonly canUndoRow = input<boolean>(false);
  readonly selectedRowVertexIndex = input<number | null>(null);
  readonly positions = input<readonly PlantPositionListItemDto[]>([]);
  readonly positionHoverSummaries = input<ReadonlyMap<string, PositionHoverSummary>>(
    new globalThis.Map<string, PositionHoverSummary>(),
  );
  readonly selectedPositionId = input<string | null>(null);
  readonly multiSelectedPositionIds = input<readonly string[]>([]);
  readonly previewPositions = input<readonly PositionPreviewDto[]>([]);
  readonly positionCoordinateDraft = input<PositionCoordinateDraft | null>(null);
  readonly isEditingPositionCoordinates = input<boolean>(false);
  readonly activePositionRowGeometry = input<LineStringCoordinates | null>(null);
  readonly snapPositionToRow = input<boolean>(true);
  readonly enableTiles = input<boolean>(false);
  readonly title = input<string>('');
  readonly panelTitle = input<string>('');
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
  readonly showPositionsLayer = input<boolean>(true);
  readonly showLayerControlsDock = input<boolean>(false);
  readonly isBoundaryToggleDisabled = input<boolean>(false);
  readonly isZoneToggleDisabled = input<boolean>(false);
  readonly isRowToggleDisabled = input<boolean>(false);
  readonly isPositionToggleDisabled = input<boolean>(false);
  readonly boundaryDisabledTooltip = input<string>('');
  readonly zoneDisabledTooltip = input<string>('');
  readonly rowDisabledTooltip = input<string>('');
  readonly positionDisabledTooltip = input<string>('');
  readonly boundaryLockDescriptionId = input<string>('');
  readonly zoneLockDescriptionId = input<string>('');
  readonly rowLockDescriptionId = input<string>('');
  readonly positionLockDescriptionId = input<string>('');
  readonly showSidePanel = input<boolean>(true);
  readonly isLegendOpen = model<boolean>(false);

  // Outputs
  readonly coordinatesChange = output<PolygonCoordinates>();
  readonly validationChange = output<GeometryValidationResult>();
  readonly zoneSelect = output<string>();
  readonly rowSelect = output<string>();
  readonly positionSelect = output<string>();
  readonly positionCoordinateDraftChange = output<PositionLonLat>();
  readonly rowDraftChange = output<LineStringCoordinates>();
  readonly canonicalUpdate = output<CanonicalVertex[]>();
  readonly rowFinishDraw = output<void>();
  readonly rowUndo = output<void>();
  readonly rowDeleteVertex = output<number>();
  readonly rowVertexSelect = output<number | null>();
  readonly rowRedraw = output<void>();
  readonly boundaryLayerToggle = output<void>();
  readonly zonesLayerToggle = output<void>();
  readonly rowsLayerToggle = output<void>();
  readonly positionsLayerToggle = output<void>();
  readonly boundarySelect = output<void>();

  // Planting Row Line Controller & Plant Position Point Controller
  readonly rowLineController = new PlantingRowLineController();
  readonly positionController = new PlantPositionPointController();

  // State signals
  readonly selectedRingIndex = signal<number>(0);
  readonly isTilesEnabled = signal<boolean>(false);
  readonly showTilePrivacyNotice = signal<boolean>(false);
  readonly hasConsentedMaptilerSatellite = signal<boolean>(false);
  readonly tileError = signal<boolean>(false);
  readonly showTileConfigBanner = signal<boolean>(false);
  readonly verifiedSatelliteAttribution = signal<SafeAttributionSegment[]>([]);
  readonly isLegendClosing = signal<boolean>(false);
  readonly isLegendRendered = computed<boolean>(
    () => this.isLegendOpen() || this.isLegendClosing(),
  );
  readonly hoveredRowTooltipText = signal<string>('');
  readonly hoveredRowPixel = signal<readonly [number, number] | null>(null);
  readonly hoveredPositionSummary = signal<PositionHoverSummary | null>(null);
  readonly hoveredPositionPixel = signal<readonly [number, number] | null>(null);
  readonly hoveredPositionLifecycle = computed(() => {
    const status = this.hoveredPositionSummary()?.lifecycleStatus;
    return status ? resolvePlantLifecycleDisplay(status) : null;
  });
  readonly hoveredPositionLocation = computed<string>(() => {
    const info = this.hoveredPositionSummary();
    if (!info) {
      return '';
    }
    return [info.zoneName, info.rowName].filter((part) => part.trim().length > 0).join(' · ');
  });
  readonly hoveredPositionDateText = computed<string>(() => {
    const raw = this.hoveredPositionSummary()?.plantingDate;
    return raw ? formatCalendarDateDisplay(raw) : '';
  });
  readonly activeRowDrawPointCount = signal<number>(0);
  readonly canUndoRowToolbar = computed<boolean>(
    () =>
      this.canUndoRow() || (this.rowMode() === 'draw-line' && this.activeRowDrawPointCount() > 0),
  );

  readonly mapConfigState = this.mapConfigService.configState;
  readonly isMapKeyConfigured = this.mapConfigService.isKeyConfigured;
  readonly mapSurface = computed<MapSurface>(() => {
    if (this.isTilesEnabled()) {
      return 'satellite';
    }
    if (this.themeService) {
      return this.themeService.isDark() ? 'dark' : 'light';
    }
    return typeof document !== 'undefined' &&
      document.documentElement.classList.contains('app-dark')
      ? 'dark'
      : 'light';
  });
  readonly layerMultiSelectPt: MultiSelectPassThrough = {
    pcHeaderCheckbox: {
      input: { id: 'map-layer-select-all', name: 'mapLayerSelectAll' },
    },
    pcFilter: {
      root: { id: 'map-layer-filter', name: 'mapLayerFilter' },
    },
    pcOptionCheckbox: {
      input: { name: 'mapLayerOption' },
    },
    option: (options) => {
      const candidate: unknown = options;
      if (typeof candidate === 'object' && candidate !== null && 'context' in candidate) {
        const ctx: unknown = candidate.context;
        if (typeof ctx === 'object' && ctx !== null && 'disabled' in ctx && ctx.disabled === true) {
          return { class: '!pointer-events-auto !cursor-not-allowed' };
        }
      }
      return {};
    },
  };
  readonly tileConfigBannerMessageKey = computed<string>(() => {
    const state = this.mapConfigState();
    if (state === 'invalid') {
      return 'Local map configuration file is invalid. Check public/config/map-config.json against public/config/map-config.json.example; vector editing remains fully functional.';
    }
    if (state === 'error') {
      return 'Unable to load local map configuration. Retry configuration or continue editing geometry without the satellite base map.';
    }
    return 'MapTiler API key is not configured locally. Add your localhost-restricted key in public/config/map-config.json to enable the satellite base map; vector drawing and editing remain fully functional.';
  });

  protected readonly mapTilerLogoSrc = MAPTILER_LOGO_ASSET_PATH;
  protected readonly mapTilerSiteUrl = MAPTILER_SITE_URL;
  protected readonly mapTilerPrivacyUrl = MAPTILER_PRIVACY_POLICY_URL;
  protected readonly mapTilerCopyrightUrl = MAPTILER_COPYRIGHT_URL;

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

  readonly effectivePositionsVisibility = computed<boolean>(() => {
    return this.isEditingPositionCoordinates() || this.showPositionsLayer();
  });

  readonly hasActionToolbar = computed<boolean>(() => {
    if (this.readOnly()) {
      return false;
    }
    if (this.entityType() === 'boundary' || this.entityType() === 'zone') {
      return true;
    }
    if (this.entityType() === 'row') {
      return this.rowMode() !== 'view';
    }
    return false;
  });

  readonly configureActionLabel = computed<string>(() => {
    return this.entityType() === 'zone' ? 'Draw Zone' : 'Configure Boundary';
  });

  readonly editActionLabel = computed<string>(() => {
    if (this.entityType() === 'zone') {
      return 'Edit Zone';
    }
    if (this.entityType() === 'row') {
      return 'Edit Planting Row';
    }
    return 'Edit Boundary';
  });

  readonly drawActionLabel = computed<string>(() => {
    if (this.entityType() === 'zone') {
      return this.ringCount() > 0 ? 'Redraw Zone' : 'Draw Zone';
    }
    return this.ringCount() > 0 ? 'Redraw Outer Boundary' : 'Draw Boundary';
  });

  readonly toolbarModeOptions = computed<MapToolbarModeOption[]>(() => {
    if (this.isConfigured()) {
      const disableGeometryActions = this.ringCount() === 0;
      return [
        {
          value: 'modify',
          labelKey: 'Modify Vertices',
          icon: 'pi pi-arrows-alt',
          disabled: disableGeometryActions,
        },
        {
          value: 'draw-hole',
          labelKey: 'Add Hole',
          icon: 'pi pi-minus-circle',
          disabled: disableGeometryActions,
        },
      ];
    }
    const options: MapToolbarModeOption[] = [
      {
        value: 'draw-exterior',
        labelKey: this.drawActionLabel(),
        icon: this.ringCount() > 0 ? 'pi pi-refresh' : 'pi pi-pencil',
        disabled: false,
      },
    ];
    if (this.ringCount() > 0) {
      options.push(
        {
          value: 'modify',
          labelKey: 'Modify Vertices',
          icon: 'pi pi-arrows-alt',
          disabled: false,
        },
        {
          value: 'draw-hole',
          labelKey: 'Add Hole',
          icon: 'pi pi-minus-circle',
          disabled: false,
        },
      );
    }
    return options;
  });

  readonly toolbarSelectButtonPt: SelectButtonPassThrough = {
    root: {
      class: 'flex items-center gap-0.5 rounded-md',
    },
    pcToggleButton: {
      root: (options) => {
        const checked = this.isToolbarToggleChecked(options);
        const disabled = this.isToolbarToggleDisabled(options);
        return {
          class: checked
            ? 'min-h-[49px] rounded-md border-0 p-0 whitespace-nowrap transition-colors duration-150 bg-primary text-primary-contrast shadow-xs'
            : disabled
              ? 'min-h-[49px] rounded-md border-0 p-0 whitespace-nowrap transition-colors duration-150 bg-transparent text-muted-color opacity-60 cursor-not-allowed'
              : 'min-h-[49px] rounded-md border-0 p-0 whitespace-nowrap transition-colors duration-150 bg-transparent text-color hover:bg-surface-100 dark:hover:bg-surface-800',
        };
      },
      content: {
        class:
          'min-h-[49px] rounded-md bg-transparent shadow-none px-2.5 py-2 inline-flex items-center gap-1.5 text-sm font-medium leading-tight',
      },
    },
  };

  // Computed state
  readonly isDraftActive = computed<boolean>(() => {
    const explicit = this.hasActiveDraft();
    if (typeof explicit === 'boolean') {
      return explicit;
    }
    if (this.entityType() === 'zone') {
      return true;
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
   * Lists the vertices in the currently selected ring.
   * If the ring is a closed polygon linear ring [A, B, C, A], hides the duplicate closing position [A]
   * from the vertex list while preserving closure in the model and payload.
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
    type: 'position' | 'row' | 'zone' | 'boundary';
    id?: string;
    feature: Feature;
  } | null = null;
  private referenceBoundarySource: VectorSource | null = null;
  private referenceBoundaryLayer: VectorLayer<VectorSource> | null = null;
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
  private isDestroyed = false;
  private activeMetadataController: AbortController | null = null;
  private activeProbeImage: HTMLImageElement | null = null;
  private activeProbeObjectUrl: string | null = null;
  private activeProbeLoadListener: (() => void) | null = null;
  private activeProbeErrorListener: (() => void) | null = null;
  private lastObservedConfigEpoch: number | null = null;
  private lastSettledHasConfiguredKey = false;
  private pendingKeyRotationRevocation = false;
  private lastObservedAuthEpoch: number | null = this.authService
    ? this.authService.sessionEpoch()
    : null;
  private userManuallyToggledTiles = false;
  private wasLegendOpen = false;
  private legendCloseTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private positionPopoverAlignRafId: number | null = null;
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
  private previousEntity: 'boundary' | 'zone' | 'row' | 'position' | null = null;
  private previousZoneId: string | null | undefined = undefined;
  private hasPositionEditCursor = false;

  constructor() {
    this.rowLineController.setOnRowSelect((rowId) => {
      this.rowSelect.emit(rowId);
    });
    this.rowLineController.setOnDraftChange((coords) => {
      this.rowDraftChange.emit(coords);
      if (this.showSidePanel() && !this.isPanelOpen()) {
        this.openPanel();
      }
    });
    this.rowLineController.setOnCanonicalUpdate((vertices) => {
      this.canonicalUpdate.emit(vertices);
      if (this.showSidePanel() && !this.isPanelOpen()) {
        this.openPanel();
      }
    });
    this.rowLineController.setOnDrawPointCountChange((count) => {
      this.activeRowDrawPointCount.set(count);
    });
    this.positionController.setOnDraftCoordinateChange(([lng, lat]) => {
      this.positionCoordinateDraftChange.emit([lng, lat]);
    });
    this.positionController.setOnDraftInteractionEnd(() => {
      if (this.showSidePanel() && !this.isPanelOpen()) {
        this.openPanel();
      }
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
        if (this.vectorSource) {
          this.vectorSource.clear();
        }

        this.rowLineController.resetContext();
        this.positionController.updatePositions([], null, []);
        this.positionController.updatePreviewPositions([]);
        this.positionController.setCoordinateDraft(null, false);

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
        } else if (this.entityType() === 'position') {
          this.rowLineController.setActive(false);
        } else {
          if (!this.readOnly()) {
            this.updateInteractions(this.mode());
          }
        }
      });
    });

    // React to selectedRingIndex changes to update edge selection highlight
    effect(() => {
      if (this.entityType() !== 'boundary' && this.entityType() !== 'zone') {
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
      if (this.entityType() !== 'boundary' && this.entityType() !== 'zone') {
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

    effect(() => {
      this.referenceBoundaries();
      this.referenceBoundariesLoading();
      untracked(() => {
        this.renderReferenceBoundaries();
        this.tryAuthoritativeFit();
      });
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
        } else if (entity === 'position') {
          this.rowLineController.setActive(false);
          this.rowLineController.clearDraftSources();
          if (isEntitySwitch) {
            this.clearInteractions();
            if (this.vectorSource) {
              this.vectorSource.clear();
            }
            this.preEditDraft = [];
            this.preEditProjected = [];
            this.projectedBaseline = [];
            this.selectedRingIndex.set(0);
            this.updateHighlightFeature(null);
          }
        } else {
          this.rowLineController.setActive(false);
          this.rowLineController.clearDraftSources();

          if (isEntitySwitch) {
            this.clearInteractions();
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
          } else {
            this.updateInteractions(currentMode);
          }
        }
        this.completeZonesLayer?.changed();
        this.highlightLayer?.changed();
        this.vectorLayer?.changed();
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
      const selectedIdx = this.selectedRowVertexIndex();
      const entity = this.entityType();
      if (entity === 'row') {
        untracked(() => {
          this.rowLineController.updateActiveDraft(coords, canonical);
          this.rowLineController.setSelectedVertexIndex(selectedIdx);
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

    // React to plant position inputs (`UC-036` / `UC-037` / `UC-043`)
    effect(() => {
      const positions = this.positions();
      const selectedId = this.selectedPositionId();
      const multiIds = this.multiSelectedPositionIds();
      untracked(() => {
        this.clearHighlight();
        this.positionController.updatePositions(positions, selectedId, multiIds);
      });
    });

    effect(() => {
      const preview = this.previewPositions();
      untracked(() => {
        this.positionController.updatePreviewPositions(preview);
      });
    });

    effect(() => {
      const draft = this.positionCoordinateDraft();
      const editing = !this.readOnly() && this.isEditingPositionCoordinates();
      const rowGeom = this.activePositionRowGeometry();
      const snapToRow = this.snapPositionToRow();
      untracked(() => {
        this.positionController.setActiveRowConstraint(rowGeom, snapToRow);
        this.positionController.setCoordinateDraft(draft, editing);
        this.updatePositionEditCursor();
      });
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

    // React to isLegendOpen changes to coordinate enter/exit transition lifecycle
    effect(() => {
      const open = this.isLegendOpen();
      if (open) {
        this.wasLegendOpen = true;
        this.clearLegendCloseTimer();
        untracked(() => {
          this.isLegendClosing.set(false);
        });
      } else if (this.wasLegendOpen) {
        this.wasLegendOpen = false;
        this.clearLegendCloseTimer();
        if (this.prefersReducedMotion()) {
          untracked(() => {
            this.isLegendClosing.set(false);
          });
        } else {
          untracked(() => {
            this.isLegendClosing.set(true);
          });
          this.legendCloseTimeoutId = setTimeout(() => {
            this.legendCloseTimeoutId = null;
            if (!this.isDestroyed && !this.isLegendOpen()) {
              this.isLegendClosing.set(false);
            }
          }, 220);
        }
      }
    });

    // Single effective visibility pipeline effect across layers
    effect(() => {
      const showBoundary = this.showBoundaryLayer();
      const showZones = this.showZonesLayer();
      const effPolygon = this.effectivePolygonVisibility();
      const effRows = this.effectiveRowsVisibility();
      const effPositions = this.effectivePositionsVisibility();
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
      this.positionController.setPositionsVisibility(effPositions);
    });

    // Auto-enable satellite tiles when config arrives loaded (without manual OFF override) and revoke on epoch rotation
    effect(() => {
      const currentEpoch = this.mapConfigService.configEpoch();
      const currentState = this.mapConfigService.configState();
      const hasKey = this.mapConfigService.isKeyConfigured();

      untracked(() => {
        if (this.isDestroyed) {
          return;
        }
        if (currentState === 'loaded' && this.showTileConfigBanner()) {
          this.showTileConfigBanner.set(false);
        }
        if (this.lastObservedConfigEpoch === null) {
          this.lastObservedConfigEpoch = currentEpoch;
          this.lastSettledHasConfiguredKey = currentState === 'loaded' && hasKey;
          if (
            currentState === 'loaded' &&
            hasKey &&
            !this.userManuallyToggledTiles &&
            !this.isTilesEnabled()
          ) {
            this.enableSatelliteBasemapWithoutDialog();
          }
          return;
        }
        if (currentEpoch !== this.lastObservedConfigEpoch) {
          this.lastObservedConfigEpoch = currentEpoch;
          if (currentState === 'loading') {
            this.pendingKeyRotationRevocation = true;
            this.lastSettledHasConfiguredKey = false;
            this.revokeSatelliteConsentAndCleanup();
            return;
          }
          const wasKeyConfiguredOrRotating =
            this.pendingKeyRotationRevocation ||
            this.lastSettledHasConfiguredKey ||
            this.hasConsentedMaptilerSatellite();
          this.pendingKeyRotationRevocation = false;
          this.lastSettledHasConfiguredKey = currentState === 'loaded' && hasKey;
          if (wasKeyConfiguredOrRotating) {
            this.revokeSatelliteConsentAndCleanup();
          } else if (
            currentState === 'loaded' &&
            hasKey &&
            !this.userManuallyToggledTiles &&
            !this.isTilesEnabled()
          ) {
            this.enableSatelliteBasemapWithoutDialog();
          }
        }
      });
    });

    // React to auth sessionEpoch changes when AuthService is present
    const authServiceRef = this.authService;
    if (authServiceRef) {
      effect(() => {
        const authEpoch = authServiceRef.sessionEpoch();
        untracked(() => {
          if (this.isDestroyed) {
            return;
          }
          if (this.lastObservedAuthEpoch === null) {
            this.lastObservedAuthEpoch = authEpoch;
            return;
          }
          if (authEpoch !== this.lastObservedAuthEpoch) {
            this.lastObservedAuthEpoch = authEpoch;
            this.revokeSatelliteConsentAndCleanup();
          }
        });
      });
    }

    // Refresh vector layer styles and row controller whenever active map surface changes (Satellite / Light / Dark)
    effect(() => {
      const surface = this.mapSurface();
      untracked(() => {
        this.rowLineController.setSurface(surface);
        this.positionController.setSurface(surface);
        this.referenceBoundaryLayer?.changed();
        this.backgroundBoundaryLayer?.changed();
        this.backgroundZoneLayer?.changed();
        this.completeZonesLayer?.changed();
        this.vectorLayer?.changed();
        this.highlightLayer?.changed();
        this.hoverHighlightLayer?.changed();
      });
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
    if (!this.isDestroyed) {
      void this.initializeBasemapConfig();
    }
  }

  /**
   * Loads runtime map configuration after view initialization and auto-enables satellite tiles
   * when a configured API key settles and the user has not manually toggled tiles off.
   *
   * @returns {Promise<void>} Resolves once initial basemap configuration check completes.
   */
  private async initializeBasemapConfig(): Promise<void> {
    const snapshot = await this.mapConfigService.ensureLoaded();
    if (this.isDestroyed) {
      return;
    }
    const configured = snapshot.state === 'loaded' && this.mapConfigService.isKeyConfigured();
    this.lastObservedConfigEpoch = this.mapConfigService.configEpoch();
    this.lastSettledHasConfiguredKey = configured;
    this.pendingKeyRotationRevocation = false;
    if (configured && !this.userManuallyToggledTiles && !this.isTilesEnabled()) {
      this.enableSatelliteBasemapWithoutDialog();
    }
  }

  ngOnDestroy(): void {
    this.clearLegendCloseTimer();
    this.cancelPositionPopoverAlignRaf();
    this.disposeMap();
  }

  /**
   * Clears any pending legend close fallback timer.
   */
  private clearLegendCloseTimer(): void {
    if (this.legendCloseTimeoutId !== null) {
      clearTimeout(this.legendCloseTimeoutId);
      this.legendCloseTimeoutId = null;
    }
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
    const bridgeEl = this.panelBridgeCloseBtn()?.nativeElement;
    if (
      forceRestore ||
      (panelEl && active && panelEl.contains(active)) ||
      (bridgeEl && active === bridgeEl)
    ) {
      (this.zoomInBtn()?.nativeElement ?? this.mapContainer()?.nativeElement)?.focus();
    }
  }

  /**
   * Options available in the MultiSelect layer visibility control.
   */
  public readonly layerOptions = computed<MapLayerOption[]>(() => [
    {
      label: this.translate.instant('Boundary'),
      value: 'boundary',
      disabled: this.isBoundaryToggleDisabled(),
      disabledTooltip: this.isBoundaryToggleDisabled() ? this.boundaryDisabledTooltip() : '',
    },
    {
      label: this.translate.instant('Zones'),
      value: 'zones',
      disabled: this.isZoneToggleDisabled(),
      disabledTooltip: this.isZoneToggleDisabled() ? this.zoneDisabledTooltip() : '',
    },
    {
      label: this.translate.instant('Planting Rows'),
      value: 'rows',
      disabled: this.isRowToggleDisabled(),
      disabledTooltip: this.isRowToggleDisabled() ? this.rowDisabledTooltip() : '',
    },
    {
      label: this.translate.instant('Plant Positions'),
      value: 'positions',
      disabled: this.isPositionToggleDisabled(),
      disabledTooltip: this.isPositionToggleDisabled() ? this.positionDisabledTooltip() : '',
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
    if (this.showPositionsLayer()) {
      list.push('positions');
    }
    return list;
  });

  /**
   * Handles layer selection changes from the MultiSelect component, keeping disabled layers
   * pinned to their current state (ON for active edit-lock, OFF for empty-data disable).
   *
   * @param {string[]} values - Array of selected layer values.
   */
  public onSelectedLayersChange(values: string[]): void {
    const nextBoundary = this.isBoundaryToggleDisabled()
      ? this.showBoundaryLayer()
      : values.includes('boundary');
    const nextZones = this.isZoneToggleDisabled()
      ? this.showZonesLayer()
      : values.includes('zones');
    const nextRows = this.isRowToggleDisabled() ? this.showRowsLayer() : values.includes('rows');
    const nextPositions = this.isPositionToggleDisabled()
      ? this.showPositionsLayer()
      : values.includes('positions');

    if (this.showBoundaryLayer() !== nextBoundary) {
      this.boundaryLayerToggle.emit();
    }
    if (this.showZonesLayer() !== nextZones) {
      this.zonesLayerToggle.emit();
    }
    if (this.showRowsLayer() !== nextRows) {
      this.rowsLayerToggle.emit();
    }
    if (this.showPositionsLayer() !== nextPositions) {
      this.positionsLayerToggle.emit();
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
   * Completes the map legend exit lifecycle once its opacity, transform, or scale transition finishes.
   * Ignores bubbling events from descendant nodes and avoids unmounting if re-opened mid-flight.
   *
   * @param {TransitionEvent} event - Transition event emitted by the legend panel.
   */
  onLegendTransitionEnd(event: TransitionEvent): void {
    if (event.target !== event.currentTarget || this.isLegendOpen()) {
      return;
    }
    const prop = event.propertyName;
    if (prop === 'opacity' || prop === 'transform' || prop === 'scale') {
      this.clearLegendCloseTimer();
      this.isLegendClosing.set(false);
    }
  }

  /**
   * Handles Escape key press with deterministic overlay priority:
   * legend -> privacy notice dialog -> side panel.
   *
   * @param {Event} event - Keyboard event.
   */
  @HostListener('keydown.escape', ['$event'])
  handleEscapeKey(event: Event): void {
    if (
      typeof document !== 'undefined' &&
      document.querySelector('.p-select-overlay, .p-datepicker-panel, .p-multiselect-overlay') !==
        null
    ) {
      return;
    }
    if (this.isLegendOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.onLegendToggleClick();
      return;
    }
    if (this.showTilePrivacyNotice()) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelTilePrivacy();
      return;
    }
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
        view.fit(olExtent, { padding: this.getFitPadding(), maxZoom: 18, duration: 0 });
      }
    } else if (rowCoords && isStructurallyValidLineString(rowCoords) && rowCoords.length >= 2) {
      const extent = calculateLineStringExtent(rowCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: this.getFitPadding(), maxZoom: 18, duration: 0 });
      }
    } else {
      if (this.referenceBoundariesLoading()) return;
      const extent = this.referenceBoundarySource?.getExtent();
      if (extent && extent.every(Number.isFinite)) {
        view.fit(extent, { padding: this.getFitPadding(), maxZoom: 18, duration: 0 });
      } else {
        view.setCenter(fromLonLat([106.68, 10.77]));
        view.setZoom(12);
      }
    }

    this.lastFittedEpoch = currentEpoch;
  }

  /**
   * Resolves OpenLayers fit padding so planting row and position workflows leave right-side
   * clearance for the floating zoom and layer controls dock.
   *
   * @returns {[number, number, number, number]} `[top, right, bottom, left]` pixel padding.
   */
  private getFitPadding(): [number, number, number, number] {
    return this.entityType() === 'row' || this.entityType() === 'position'
      ? [48, 84, 48, 48]
      : [40, 40, 40, 40];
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
   * Handles mode selection updates emitted by the segmented pill SelectButton.
   *
   * @param {unknown} nextMode - Selected mode value emitted from PrimeNG SelectButton.
   */
  onToolbarModeChange(nextMode: unknown): void {
    if (
      nextMode === 'view' ||
      nextMode === 'draw-exterior' ||
      nextMode === 'draw-hole' ||
      nextMode === 'modify'
    ) {
      this.setMode(nextMode);
    }
  }

  /**
   * Finishes the active planting row draw sketch from the floating map toolbar.
   *
   * @returns {void}
   */
  onRowToolbarFinishDraw(): void {
    if (this.readOnly()) {
      return;
    }
    this.finishActiveDraw();
    this.rowFinishDraw.emit();
  }

  /**
   * Triggers undo for planting row vertex modifications from the map toolbar.
   *
   * @returns {void}
   */
  onRowToolbarUndo(): void {
    if (this.readOnly()) {
      return;
    }
    if (this.rowMode() === 'draw-line' && this.rowLineController.undoLastDrawPoint()) {
      return;
    }
    if (!this.canUndoRow()) {
      return;
    }
    this.rowUndo.emit();
  }

  /**
   * Deletes the currently selected planting row vertex when > 2 vertices remain.
   *
   * @returns {void}
   */
  onRowToolbarDeleteVertex(): void {
    const idx = this.selectedRowVertexIndex();
    if (this.readOnly() || idx === null || this.canonicalVertices().length <= 2) {
      return;
    }
    this.rowDeleteVertex.emit(idx);
  }

  /**
   * Restarts planting row drawing from scratch when creating a new row.
   *
   * @returns {void}
   */
  onRowToolbarRedraw(): void {
    if (this.readOnly() || this.isConfigured()) {
      return;
    }
    this.rowRedraw.emit();
  }

  /**
   * Checks whether a PrimeNG ToggleButton PassThrough context represents a checked option.
   *
   * @param {unknown} options - PrimeNG PassThrough callback context.
   * @returns {boolean} True when the toggle button instance is currently selected.
   */
  private isToolbarToggleChecked(options: unknown): boolean {
    if (typeof options !== 'object' || options === null || !('instance' in options)) {
      return false;
    }
    const inst: unknown = options.instance;
    if (typeof inst !== 'object' || inst === null || !('checked' in inst)) {
      return false;
    }
    return inst.checked === true;
  }

  /**
   * Checks whether a PrimeNG ToggleButton PassThrough context represents a disabled option.
   *
   * @param {unknown} options - PrimeNG PassThrough callback context.
   * @returns {boolean} True when the toggle button instance is disabled.
   */
  private isToolbarToggleDisabled(options: unknown): boolean {
    if (typeof options !== 'object' || options === null || !('instance' in options)) {
      return false;
    }
    const inst: unknown = options.instance;
    if (typeof inst !== 'object' || inst === null || !('$disabled' in inst)) {
      return false;
    }
    const disabledMember: unknown = inst.$disabled;
    if (typeof disabledMember === 'function') {
      return disabledMember.call(inst) === true;
    }
    return disabledMember === true;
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
   * Toggles the MapTiler Satellite raster base tile layer.
   * Ensures local runtime configuration is settled; when key configuration is absent/invalid/error,
   * displays the non-blocking configuration banner with Retry while keeping tiles OFF and vector tools active.
   * When configured without prior session consent, opens the privacy notice dialog.
   *
   * @returns {Promise<void> | void} Promise if waiting on initial config settlement, otherwise void.
   */
  /**
   * Enables satellite basemap directly once MapConfig is loaded and valid without opening
   * a per-session privacy confirmation popup.
   */
  private enableSatelliteBasemapWithoutDialog(): void {
    if (
      this.isDestroyed ||
      this.mapConfigService.configState() !== 'loaded' ||
      !this.mapConfigService.isKeyConfigured()
    ) {
      return;
    }
    this.showTileConfigBanner.set(false);
    this.tileError.set(false);
    this.hasConsentedMaptilerSatellite.set(true);
    this.showTilePrivacyNotice.set(false);
    this.isTilesEnabled.set(true);
    this.lastObservedConfigEpoch = this.mapConfigService.configEpoch();
    this.updateTileLayer(true);
  }

  /**
   * Toggles the satellite base map layer after runtime MapTiler config validation.
   * Tracks explicit user manual toggles during the session.
   *
   * @returns {Promise<void> | void} Promise if waiting on initial config settlement, otherwise void.
   */
  toggleTiles(): Promise<void> | void {
    if (this.isDestroyed) {
      return;
    }
    this.userManuallyToggledTiles = true;
    if (this.isTilesEnabled()) {
      this.isTilesEnabled.set(false);
      this.verifiedSatelliteAttribution.set([]);
      this.updateTileLayer(false);
      return;
    }
    const state = this.mapConfigService.configState();
    if (state === 'idle' || state === 'loading') {
      return this.completeToggleAfterConfigLoad();
    }
    this.applyEnableTileBranch(state);
  }

  /**
   * Awaits single-flight runtime config loading before evaluating tile activation or config error UX.
   *
   * @returns {Promise<void>} Resolves once the toggle branch has settled.
   */
  private async completeToggleAfterConfigLoad(): Promise<void> {
    const snapshot = await this.mapConfigService.ensureLoaded();
    if (this.isDestroyed || this.isTilesEnabled()) {
      return;
    }
    this.applyEnableTileBranch(snapshot.state);
  }

  /**
   * Evaluates whether satellite basemap activation may proceed or should show config status banner.
   *
   * @param {MapConfigState} state - Resolved MapConfigService state.
   */
  private applyEnableTileBranch(state: MapConfigState): void {
    if (state !== 'loaded' || !this.mapConfigService.isKeyConfigured()) {
      this.showTilePrivacyNotice.set(false);
      this.isTilesEnabled.set(false);
      this.showTileConfigBanner.set(true);
      return;
    }
    this.enableSatelliteBasemapWithoutDialog();
  }

  /**
   * Reloads local runtime map configuration explicitly on user retry and turns tiles ON when valid.
   *
   * @returns {Promise<void>} Resolves once reload completes or component is destroyed.
   */
  async retryMapConfig(): Promise<void> {
    if (this.isDestroyed) {
      return;
    }
    const snapshot = await this.mapConfigService.reload();
    if (this.isDestroyed) {
      return;
    }
    const configured = snapshot.state === 'loaded' && this.mapConfigService.isKeyConfigured();
    this.pendingKeyRotationRevocation = false;
    this.lastObservedConfigEpoch = this.mapConfigService.configEpoch();
    this.lastSettledHasConfiguredKey = configured;
    if (configured) {
      this.userManuallyToggledTiles = false;
      this.enableSatelliteBasemapWithoutDialog();
    } else {
      this.showTileConfigBanner.set(true);
    }
  }

  /**
   * Confirms the base map privacy notice, records maptiler-satellite-v1 session consent,
   * and enables the satellite tile layer when a valid API key is loaded.
   */
  confirmTilePrivacy(): void {
    if (this.isDestroyed || !this.mapConfigService.isKeyConfigured()) {
      this.hasConsentedMaptilerSatellite.set(false);
      this.showTilePrivacyNotice.set(false);
      this.isTilesEnabled.set(false);
      this.showTileConfigBanner.set(true);
      this.tileToggleBtn()?.nativeElement?.focus();
      return;
    }
    this.showTileConfigBanner.set(false);
    this.tileError.set(false);
    this.hasConsentedMaptilerSatellite.set(true);
    this.showTilePrivacyNotice.set(false);
    this.isTilesEnabled.set(true);
    this.updateTileLayer(true);
    this.tileToggleBtn()?.nativeElement?.focus();
  }

  /**
   * Handles visibility changes from the base map privacy notice dialog (e.g. Escape or close icon).
   *
   * @param {boolean} visible - Whether the dialog is visible.
   */
  onTilePrivacyVisibleChange(visible: boolean): void {
    if (!visible) {
      this.cancelTilePrivacy();
    } else if (!this.isDestroyed) {
      this.showTilePrivacyNotice.set(true);
    }
  }

  /**
   * Handles PrimeNG dialog onHide idempotently without stealing focus if already dismissed or revoked.
   */
  onTilePrivacyDialogHide(): void {
    if (!this.showTilePrivacyNotice()) {
      return;
    }
    this.cancelTilePrivacy();
  }

  /**
   * Cancels or dismisses the base map privacy notice without enabling tiles.
   * Restores keyboard focus to the base map trigger button.
   */
  cancelTilePrivacy(): void {
    this.showTilePrivacyNotice.set(false);
    if (!this.hasConsentedMaptilerSatellite()) {
      this.isTilesEnabled.set(false);
      this.verifiedSatelliteAttribution.set([]);
      this.updateTileLayer(false);
    }
    this.tileToggleBtn()?.nativeElement?.focus();
  }

  /**
   * Revokes MapTiler satellite session consent, closes any open privacy dialog, disables tiles,
   * clears attribution, and cancels all pending metadata, probe, and tile requests.
   */
  private revokeSatelliteConsentAndCleanup(): void {
    this.userManuallyToggledTiles = false;
    this.hasConsentedMaptilerSatellite.set(false);
    this.showTilePrivacyNotice.set(false);
    this.isTilesEnabled.set(false);
    this.tileError.set(false);
    this.verifiedSatelliteAttribution.set([]);
    this.cleanupTileResources();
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
        view.fit(olExtent, { padding: this.getFitPadding(), maxZoom: 18, duration: 300 });
      }
    } else if (rowCoords && isStructurallyValidLineString(rowCoords) && rowCoords.length >= 2) {
      const extent = calculateLineStringExtent(rowCoords);
      if (extent) {
        const min3857 = fromLonLat([extent[0], extent[1]]);
        const max3857 = fromLonLat([extent[2], extent[3]]);
        const olExtent = [min3857[0], min3857[1], max3857[0], max3857[1]];
        view.fit(olExtent, { padding: this.getFitPadding(), maxZoom: 18, duration: 300 });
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
   * Focuses the map viewport smoothly onto the given WGS84 `[longitude, latitude]` coordinates
   * (e.g. from Spatial Summary Locate or Map Search results).
   *
   * @param {readonly Position2D[]} points - Valid WGS84 `[longitude, latitude]` points to frame.
   */
  focusLonLatBounds(points: readonly Position2D[]): void {
    const view = this.mapInstance?.getView();
    if (!view || points.length === 0) {
      return;
    }
    const valid = points.filter(
      (pt) =>
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1]) &&
        pt[0] >= -180 &&
        pt[0] <= 180 &&
        pt[1] >= -85 &&
        pt[1] <= 85,
    );
    if (valid.length === 0) {
      return;
    }

    this.userHasInteracted = true;
    let minLon = valid[0][0];
    let maxLon = valid[0][0];
    let minLat = valid[0][1];
    let maxLat = valid[0][1];
    for (const [lon, lat] of valid) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    if (Math.abs(maxLon - minLon) < 1e-7 && Math.abs(maxLat - minLat) < 1e-7) {
      view.animate({
        center: fromLonLat([minLon, minLat]),
        zoom: Math.max(view.getZoom() ?? 18, 18),
        duration: 300,
      });
      return;
    }

    const min3857 = fromLonLat([minLon, minLat]);
    const max3857 = fromLonLat([maxLon, maxLat]);
    view.fit([min3857[0], min3857[1], max3857[0], max3857[1]], {
      padding: this.getFitPadding(),
      maxZoom: 19,
      duration: 300,
    });
  }

  /**
   * Appends a vertex to the currently selected ring before the closing point.
   */
  addVertexToSelectedRing(): void {
    if (this.readOnly() || this.entityType() === 'row') {
      return;
    }
    const current = this.coordinates();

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
   * Removes a vertex from the selected ring, ensuring minimum 4 points (3 vertices + closure) remain,
   * and uncrosses resulting rings with at least 5 positions via 2-Opt.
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

    if (ring.length >= 5) {
      nextCoords[ringIdx] = untangleLinearRing(ring);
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

  /**
   * Resolves the dual-stroke casing halo color for the active map surface.
   *
   * @param {MapSurface} surface - Current visual rendering surface.
   * @returns {string} Casing stroke color.
   */
  private getSurfaceCasingColor(surface: MapSurface): string {
    return surface === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(15, 23, 42, 0.85)';
  }

  /**
   * Resolves the exclusion hole interior cutout fill color for the active map surface.
   *
   * @param {MapSurface} surface - Current visual rendering surface.
   * @returns {string} Surface-aware hole cutout fill color.
   */
  private getHoleCutoutFillColor(surface: MapSurface): string {
    return surface === 'light' ? 'rgba(255, 255, 255, 0.65)' : 'rgba(15, 23, 42, 0.65)';
  }

  private initMap(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container) {
      return;
    }

    this.referenceBoundarySource = new VectorSource();
    this.referenceBoundaryLayer = new VectorLayer({
      source: this.referenceBoundarySource,
      style: () => [
        new Style({
          stroke: new Stroke({ color: this.getSurfaceCasingColor(this.mapSurface()), width: 5 }),
        }),
        new Style({
          stroke: new Stroke({
            color: this.mapSurface() === 'light' ? '#475569' : '#e2e8f0',
            width: 2,
            lineDash: [8, 6],
          }),
        }),
      ],
    });

    this.backgroundBoundarySource = new VectorSource();
    this.backgroundBoundaryLayer = new VectorLayer({
      source: this.backgroundBoundarySource,
      style: (feature) => {
        const isHovered = this.currentHoverWinner?.type === 'boundary';
        const surface = this.mapSurface();
        const casingColor = this.getSurfaceCasingColor(surface);
        const holeFillColor = this.getHoleCutoutFillColor(surface);
        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rings = geom.getLinearRings();
          if (rings.length === 0) {
            return [];
          }
          const styles: Style[] = [
            new Style({
              fill: new Fill({
                color: 'rgba(16, 185, 129, 0.05)',
              }),
            }),
          ];
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: casingColor,
                  width: 4.5,
                }),
              }),
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: '#10b981',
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
                  color: holeFillColor,
                }),
              }),
            );
            if (!isHovered) {
              styles.push(
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: casingColor,
                    width: 4,
                    lineDash: [6, 4],
                  }),
                }),
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#f43f5e',
                    width: 2,
                    lineDash: [6, 4],
                  }),
                }),
              );
            }
          }
          return styles;
        }
        if (isHovered) {
          return new Style({
            fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
          });
        }
        return [
          new Style({
            stroke: new Stroke({ color: casingColor, width: 4.5 }),
          }),
          new Style({
            fill: new Fill({ color: 'rgba(16, 185, 129, 0.05)' }),
            stroke: new Stroke({ color: '#10b981', width: 2 }),
          }),
        ];
      },
    });

    this.backgroundZoneSource = new VectorSource();
    this.backgroundZoneLayer = new VectorLayer({
      source: this.backgroundZoneSource,
      style: () => {
        const casingColor = this.getSurfaceCasingColor(this.mapSurface());
        return [
          new Style({
            stroke: new Stroke({
              color: casingColor,
              width: 4,
              lineDash: [6, 4],
            }),
          }),
          new Style({
            fill: new Fill({
              color: 'rgba(14, 165, 233, 0.08)',
            }),
            stroke: new Stroke({
              color: '#0ea5e9',
              width: 2,
              lineDash: [6, 4],
            }),
          }),
        ];
      },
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
        if (
          isSelected &&
          this.entityType() === 'zone' &&
          !this.readOnly() &&
          this.mode() !== 'view'
        ) {
          return [];
        }
        const surface = this.mapSurface();
        const casingColor = this.getSurfaceCasingColor(surface);
        const holeFillColor = this.getHoleCutoutFillColor(surface);

        const geom = feature.getGeometry();
        if (geom instanceof Polygon) {
          const rings = geom.getLinearRings();
          if (rings.length > 1) {
            const styles: Style[] = [];
            const fillColor = isSelected ? 'rgba(245, 158, 11, 0.22)' : 'rgba(14, 165, 233, 0.12)';
            styles.push(new Style({ fill: new Fill({ color: fillColor }) }));
            if (!isHovered) {
              if (isSelected) {
                styles.push(
                  new Style({
                    geometry: new LineString(rings[0].getCoordinates()),
                    stroke: new Stroke({ color: casingColor, width: 6 }),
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
                    stroke: new Stroke({ color: casingColor, width: 4.5 }),
                  }),
                  new Style({
                    geometry: new LineString(rings[0].getCoordinates()),
                    stroke: new Stroke({ color: '#0ea5e9', width: 2.5 }),
                  }),
                );
              }
            }
            for (let i = 1; i < rings.length; i++) {
              styles.push(
                new Style({
                  geometry: new Polygon([rings[i].getCoordinates()]),
                  fill: new Fill({ color: holeFillColor }),
                }),
              );
              if (!isHovered) {
                styles.push(
                  new Style({
                    geometry: new LineString(rings[i].getCoordinates()),
                    stroke: new Stroke({
                      color: casingColor,
                      width: 4,
                      lineDash: [6, 4],
                    }),
                  }),
                  new Style({
                    geometry: new LineString(rings[i].getCoordinates()),
                    stroke: new Stroke({
                      color: '#f43f5e',
                      width: 2,
                      lineDash: [6, 4],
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
                color: 'rgba(245, 158, 11, 0.22)',
              }),
            });
          }
          return [
            new Style({
              stroke: new Stroke({
                color: casingColor,
                width: 6,
              }),
            }),
            new Style({
              fill: new Fill({
                color: 'rgba(245, 158, 11, 0.22)',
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
              color: 'rgba(14, 165, 233, 0.12)',
            }),
          });
        }
        return [
          new Style({
            stroke: new Stroke({
              color: casingColor,
              width: 4.5,
            }),
          }),
          new Style({
            fill: new Fill({
              color: 'rgba(14, 165, 233, 0.12)',
            }),
            stroke: new Stroke({
              color: '#0ea5e9',
              width: 2.5,
            }),
          }),
        ];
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
        const surface = this.mapSurface();
        const casingColor = this.getSurfaceCasingColor(surface);
        const holeFillColor = this.getHoleCutoutFillColor(surface);
        const styles: Style[] = [];

        if (isZone) {
          const isHovered =
            this.currentHoverWinner?.type === 'zone' &&
            (this.selectedZoneId() === this.currentHoverWinner.id ||
              feature === this.currentHoverWinner.feature);
          const strokePrimary = isEditMode ? '#d946ef' : '#f59e0b';
          const fillZone = isEditMode ? 'rgba(217, 70, 239, 0.14)' : 'rgba(245, 158, 11, 0.22)';
          styles.push(
            new Style({
              fill: new Fill({
                color: fillZone,
              }),
            }),
          );
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: casingColor,
                  width: 6,
                }),
              }),
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: strokePrimary,
                  width: 3.5,
                }),
              }),
            );
            for (let i = 1; i < rings.length; i++) {
              styles.push(
                new Style({
                  geometry: new Polygon([rings[i].getCoordinates()]),
                  fill: new Fill({ color: holeFillColor }),
                }),
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: casingColor,
                    width: 4,
                    lineDash: [6, 4],
                  }),
                }),
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#f43f5e',
                    width: 2.5,
                    lineDash: [6, 4],
                  }),
                }),
              );
            }
          }
        } else {
          const isHovered = this.currentHoverWinner?.type === 'boundary';
          const boundaryPrimary = isEditMode ? '#d946ef' : '#10b981';
          const boundaryFill = isEditMode ? 'rgba(217, 70, 239, 0.14)' : 'rgba(16, 185, 129, 0.12)';
          styles.push(
            new Style({
              fill: new Fill({
                color: boundaryFill,
              }),
            }),
          );
          if (!isHovered) {
            styles.push(
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: casingColor,
                  width: 5.5,
                }),
              }),
              new Style({
                geometry: new LineString(rings[0].getCoordinates()),
                stroke: new Stroke({
                  color: boundaryPrimary,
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
                  color: holeFillColor,
                }),
              }),
            );
            if (!isHovered) {
              styles.push(
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: casingColor,
                    width: 4.5,
                    lineDash: [6, 4],
                  }),
                }),
                new Style({
                  geometry: new LineString(rings[i].getCoordinates()),
                  stroke: new Stroke({
                    color: '#f43f5e',
                    width: 2.5,
                    lineDash: [6, 4],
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
                fill: new Fill({ color: '#d946ef' }),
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
      style: () => {
        if (!this.readOnly() && this.mode() !== 'view' && this.ringCount() <= 1) {
          return [];
        }
        return [
          new Style({
            stroke: new Stroke({
              color: this.getSurfaceCasingColor(this.mapSurface()),
              width: 7,
            }),
          }),
          new Style({
            stroke: new Stroke({
              color: '#f59e0b', // Amber selection highlight
              width: 4.5,
            }),
          }),
        ];
      },
    });

    this.hoverHighlightSource = new VectorSource();
    this.hoverHighlightLayer = new VectorLayer({
      source: this.hoverHighlightSource,
      style: () => [
        new Style({
          stroke: new Stroke({
            color: this.getSurfaceCasingColor(this.mapSurface()),
            width: 6,
          }),
        }),
        new Style({
          stroke: new Stroke({
            color: '#38bdf8', // Sky-400 multi-surface hover highlight
            width: 3.5,
          }),
        }),
      ],
      zIndex: 100,
    });

    const layers = [];
    layers.push(this.referenceBoundaryLayer);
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
    this.positionController.setPositionsVisibility(this.effectivePositionsVisibility());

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
        this.updatePositionEditCursor();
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
      if (this.activeDrawInteraction) {
        return;
      }
      if (!this.mapInstance) {
        return;
      }

      if (this.entityType() === 'row' && this.rowMode() !== 'view') {
        this.rowLineController.handleMapClick(evt);
        if (this.rowMode() === 'modify' && evt.pixel) {
          const hitVertexIdx = this.rowLineController.findHitActiveDraftVertexIndex({
            pixel: evt.pixel,
          });
          if (hitVertexIdx !== null) {
            this.rowVertexSelect.emit(hitVertexIdx);
            if (this.showSidePanel() && !this.isPanelOpen()) {
              this.openPanel();
            }
            return;
          }
          if (
            this.showSidePanel() &&
            !this.isPanelOpen() &&
            this.rowLineController.isHitActiveDraft({ pixel: evt.pixel })
          ) {
            this.openPanel();
          }
        }
        return;
      }

      if (
        this.entityType() === 'position' &&
        !this.readOnly() &&
        this.isEditingPositionCoordinates()
      ) {
        if (evt.coordinate && this.positionController.handleMapClickMoveDraft(evt.coordinate)) {
          if (this.showSidePanel() && !this.isPanelOpen()) {
            this.openPanel();
          }
          return;
        }
      }

      if (this.mode() !== 'view' && this.mode() !== 'modify') {
        return;
      }

      const pixel = evt.pixel;
      const coord = evt.coordinate;
      if (!pixel || !coord) {
        return;
      }

      this.hideHoverOverlays();

      // Priority 1: In view mode, Plant Position (~10px) > Planting Row (8px) > Zone > Boundary
      const topHit = this.mode() === 'view' ? this.findTopFeatureAtPixel(pixel) : null;
      if (topHit?.type === 'position' && topHit.id) {
        this.positionSelect.emit(topHit.id);
        return;
      }
      if (topHit?.type === 'row' && topHit.id) {
        this.rowSelect.emit(topHit.id);
        return;
      }

      let nearestRingIndex: number | null = null;
      const currentCoords = this.coordinates();

      // Multi-ring polygon inspection and selection (supports both view and modify modes)
      if (
        (this.entityType() === 'boundary' || this.entityType() === 'zone') &&
        this.vectorLayer &&
        this.vectorLayer.getVisible() &&
        currentCoords &&
        (currentCoords.length > 1 || (this.mode() === 'modify' && currentCoords.length > 0))
      ) {
        const features = this.vectorSource?.getFeatures();
        if (features && features.length > 0) {
          const geom = features[0].getGeometry();
          if (geom instanceof Polygon) {
            const linearRings = geom.getLinearRings();
            const view = this.mapInstance?.getView();
            const resolution = view?.getResolution() ?? 1;

            // 1. Hole-first check (index 1..n): interior containment or edge proximity within 14px
            let minHoleDistance = Infinity;
            for (let i = 1; i < linearRings.length; i++) {
              const ring = linearRings[i];
              const holePoly = new Polygon([ring.getCoordinates()]);
              if (holePoly.intersectsCoordinate(coord)) {
                nearestRingIndex = i;
                break;
              }
              const closestPoint = ring.getClosestPoint(coord);
              const distProj = Math.hypot(coord[0] - closestPoint[0], coord[1] - closestPoint[1]);
              const distPx = distProj / resolution;

              if (distPx <= 14 && distPx < minHoleDistance) {
                minHoleDistance = distPx;
                nearestRingIndex = i;
              }
            }

            // If a hole was not hit, check if click in view mode hit a foreign zone (Priority 2)
            if (
              nearestRingIndex === null &&
              this.mode() === 'view' &&
              topHit?.type === 'zone' &&
              topHit.id &&
              (this.entityType() !== 'zone' || topHit.id !== this.selectedZoneId())
            ) {
              this.zoneSelect.emit(topHit.id);
              return;
            }

            // 2. Exterior ring check (index 0): edge proximity or containment if no higher-priority feature hit
            if (nearestRingIndex === null && linearRings.length > 0) {
              const extRing = linearRings[0];
              const closestPoint = extRing.getClosestPoint(coord);
              const distProj = Math.hypot(coord[0] - closestPoint[0], coord[1] - closestPoint[1]);
              const distPx = distProj / resolution;

              if (distPx <= 14) {
                nearestRingIndex = 0;
              } else {
                const extPoly = new Polygon([extRing.getCoordinates()]);
                if (extPoly.intersectsCoordinate(coord)) {
                  if (
                    !topHit ||
                    topHit.type === 'boundary' ||
                    (topHit.type === 'zone' &&
                      this.entityType() === 'zone' &&
                      topHit.id === this.selectedZoneId())
                  ) {
                    nearestRingIndex = 0;
                  }
                }
              }
            }
          }
        }

        if (nearestRingIndex !== null) {
          this.selectedRingIndex.set(nearestRingIndex);
          this.openPanel();
          return;
        }
      }

      // Unified Multi-Layer Map Selection Fall-Through (view mode only, preserving modify-mode context)
      if (this.mode() === 'view' && topHit) {
        if (topHit.type === 'zone' && topHit.id) {
          this.zoneSelect.emit(topHit.id);
          return;
        }
        if (topHit.type === 'boundary') {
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

    if (this.isTilesEnabled() && this.hasConsentedMaptilerSatellite()) {
      this.updateTileLayer(true);
    }

    // Attach row line and plant position controllers once for ALL initial entities
    this.rowLineController.setSurface(this.mapSurface());
    this.rowLineController.attach(this.mapInstance);
    this.rowLineController.setRowsVisibility(this.effectiveRowsVisibility());
    this.rowLineController.updatePageRows(this.pageRows(), this.selectedRowId());
    this.positionController.setSurface(this.mapSurface());
    this.positionController.attach(this.mapInstance);
    this.positionController.setPositionsVisibility(this.effectivePositionsVisibility());
    this.positionController.updatePositions(
      this.positions(),
      this.selectedPositionId(),
      this.multiSelectedPositionIds(),
    );
    this.positionController.updatePreviewPositions(this.previewPositions());
    this.positionController.setActiveRowConstraint(
      this.activePositionRowGeometry(),
      this.snapPositionToRow(),
    );
    this.positionController.setCoordinateDraft(
      this.positionCoordinateDraft(),
      !this.readOnly() && this.isEditingPositionCoordinates(),
    );
    this.updatePositionEditCursor();

    this.renderBackgroundFeatures();
    this.renderReferenceBoundaries();
    this.renderCompleteZones();

    if (this.entityType() === 'row') {
      this.rowLineController.setActive(true);
      this.rowLineController.updateActiveDraft(this.rowLineCoordinates(), this.canonicalVertices());
      this.rowLineController.setSelectedVertexIndex(this.selectedRowVertexIndex());
      this.rowLineController.updateFarPositions(this.farPositions());
      const effectiveRowMode = this.readOnly() ? 'view' : this.rowMode();
      this.rowLineController.setInteractionMode(effectiveRowMode);
      this.tryAuthoritativeFit();
    } else if (this.entityType() === 'position') {
      this.rowLineController.setActive(false);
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

  /** Renders outlines in a separate source excluded from all editing and entity hit-testing. */
  private renderReferenceBoundaries(): void {
    this.referenceBoundarySource?.clear();
    for (const outline of this.referenceBoundaries()) {
      if (
        !isStructurallyValidPolygon(outline.coordinates) ||
        outline.coordinates[0].length < 4 ||
        hasExtremeWebMercatorCoordinates(outline.coordinates)
      )
        continue;
      const geometry = new Polygon(deepCloneCoordinates(outline.coordinates));
      geometry.transform('EPSG:4326', 'EPSG:3857');
      this.referenceBoundarySource?.addFeature(
        new Feature({ geometry, orchardId: outline.orchardId }),
      );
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

    if (
      this.readOnly() ||
      this.entityType() === 'row' ||
      this.entityType() === 'position' ||
      currentMode === 'view'
    ) {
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

            const untangled = untangleLinearRingOrder(exteriorRing4326);
            if (untangled.changed && rawOlCoords[0].length === untangled.order.length + 1) {
              const untangledProj: number[][] = untangled.order.map((idx) => [
                rawOlCoords[0][idx][0],
                rawOlCoords[0][idx][1],
              ]);
              if (untangledProj.length > 0) {
                untangledProj.push([untangledProj[0][0], untangledProj[0][1]]);
              }
              geom.setCoordinates([untangledProj]);
              this.projectedBaseline = [untangledProj.map((pt) => [pt[0], pt[1]])];
              this.preEditProjected = [untangledProj.map((pt) => [pt[0], pt[1]])];
            } else {
              this.projectedBaseline = rawOlCoords.map((ring) => ring.map((pt) => [pt[0], pt[1]]));
            }

            for (const existing of this.vectorSource?.getFeatures() ?? []) {
              if (existing !== feature) {
                this.vectorSource?.removeFeature(existing);
              }
            }
            this.selectedRingIndex.set(0);
            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit([untangled.ring]);
            this.setMode('modify');
            if (this.showSidePanel() && !this.isPanelOpen()) {
              this.openPanel();
            }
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

            const untangledHole = untangleLinearRingOrder(holeRing4326);
            const nextCoords = deepCloneCoordinates(this.coordinates());
            if (nextCoords.length > 0) {
              nextCoords.push(untangledHole.ring);
              this.isInternalMapUpdate = true;
              this.selectedRingIndex.set(nextCoords.length - 1);
              this.renderPolygonFeature(nextCoords);
              this.coordinatesChange.emit(nextCoords);
              this.setMode('modify');
              if (this.showSidePanel() && !this.isPanelOpen()) {
                this.openPanel();
              }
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

                const untangled = untangleLinearRingOrder(collapsedWgs84Ring);
                let finalProjRing = collapsedProjRing;
                if (untangled.changed && collapsedProjRing.length === untangled.order.length + 1) {
                  finalProjRing = untangled.order.map((idx) => [
                    collapsedProjRing[idx][0],
                    collapsedProjRing[idx][1],
                  ]);
                  if (finalProjRing.length > 0) {
                    finalProjRing.push([finalProjRing[0][0], finalProjRing[0][1]]);
                  }
                }

                resultProj.push(finalProjRing);
                result4326.push(untangled.ring);
              } else {
                const ring4326: LinearRing = modRing.map((c) => {
                  const lonLat = toLonLat(c);
                  return [lonLat[0], lonLat[1]];
                });
                if (ring4326.length > 1) {
                  ring4326[ring4326.length - 1] = [ring4326[0][0], ring4326[0][1]];
                }
                const untangled = untangleLinearRingOrder(ring4326);
                let finalProjRing = modRing;
                if (untangled.changed && modRing.length === untangled.order.length + 1) {
                  finalProjRing = untangled.order.map((idx) => [modRing[idx][0], modRing[idx][1]]);
                  if (finalProjRing.length > 0) {
                    finalProjRing.push([finalProjRing[0][0], finalProjRing[0][1]]);
                  }
                }
                resultProj.push(finalProjRing);
                result4326.push(untangled.ring);
              }
            }

            if (shouldRollback) {
              if (this.preEditProjected.length > 0) {
                geom.setCoordinates(this.preEditProjected);
              }
              return;
            }

            // Synchronize canvas feature geometry and baseline with untangled/collapsed projected coordinates
            geom.setCoordinates(resultProj);
            this.projectedBaseline = resultProj.map((ring) => ring.map((pt) => [pt[0], pt[1]]));
            this.preEditProjected = resultProj.map((ring) => ring.map((pt) => [pt[0], pt[1]]));

            this.isInternalMapUpdate = true;
            this.coordinatesChange.emit(result4326);
            if (this.showSidePanel() && !this.isPanelOpen()) {
              this.openPanel();
            }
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
   * @param {boolean} [forceErrorState=false] - Force ERROR even if OpenLayers marked LOADED before dimension rejection.
   * @returns {void}
   */
  private settleAndDisposeTileLoad(
    load: ActiveTileLoad,
    markError: boolean,
    forceErrorState = false,
  ): void {
    try {
      load.controller.abort();
    } catch {
      // Ignore abort errors
    }

    if (markError) {
      if (
        forceErrorState ||
        (load.tile.getState() !== TileState.LOADED && load.tile.getState() !== TileState.ERROR)
      ) {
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
   * Aborts and clears any active TileJSON tileSize probe image, listeners, and Object URL.
   */
  private cleanupActiveProbe(): void {
    if (this.activeProbeImage) {
      if (this.activeProbeLoadListener) {
        this.activeProbeImage.removeEventListener('load', this.activeProbeLoadListener);
        this.activeProbeLoadListener = null;
      }
      if (this.activeProbeErrorListener) {
        this.activeProbeImage.removeEventListener('error', this.activeProbeErrorListener);
        this.activeProbeErrorListener = null;
      }
      this.activeProbeImage.src = '';
      this.activeProbeImage = null;
    }

    if (this.activeProbeObjectUrl) {
      try {
        URL.revokeObjectURL(this.activeProbeObjectUrl);
      } catch {
        // Ignore revocation errors
      }
      this.activeProbeObjectUrl = null;
    }
  }

  /**
   * Cleans up all tile metadata/probe/tile loaders, settles pending tiles to EMPTY via OpenLayers public API,
   * revokes active object URLs, detaches image event listeners, unlistens source error events,
   * and detaches the tile layer by exact reference without disturbing vector layers.
   */
  private cleanupTileResources(): void {
    this.tileGeneration++;

    if (this.activeMetadataController) {
      try {
        this.activeMetadataController.abort();
      } catch {
        // Ignore abort errors
      }
      this.activeMetadataController = null;
    }
    this.cleanupActiveProbe();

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
   * Returns true when the given tile generation remains active, un-destroyed, consented, and bound to apiKey.
   *
   * @param {number} generation - Captured tile generation counter.
   * @param {string} apiKey - Captured MapTiler API key.
   * @returns {boolean} True when async tile work belongs to the live layer generation.
   */
  private isActiveTileGeneration(generation: number, apiKey: string): boolean {
    return (
      !this.isDestroyed &&
      this.tileGeneration === generation &&
      this.isTilesEnabled() &&
      this.hasConsentedMaptilerSatellite() &&
      this.mapConfigService.configState() === 'loaded' &&
      this.mapConfigService.apiKey() === apiKey
    );
  }

  /**
   * Checks whether an unknown error represents an intentional AbortError cancellation.
   *
   * @param {unknown} err - Caught rejection value.
   * @returns {boolean} True when err is an AbortError.
   */
  private isAbortError(err: unknown): boolean {
    return (
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError')
    );
  }

  /**
   * Disposes and transitions a non-started OpenLayers tile safely to EMPTY without throwing.
   *
   * @param {unknown} tile - Candidate OpenLayers tile instance.
   */
  private disposeUnloadedTileToEmpty(tile: unknown): void {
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
  }

  /**
   * Probes exactly one root tile (z=minzoom, x=0, y=0) when TileJSON omits tileSize,
   * decoding the image safely to verify natural square dimensions (256x256 or 512x512).
   *
   * @param {ValidatedTileJsonMetadata} metadata - Validated TileJSON metadata.
   * @param {string} apiKey - Configured MapTiler API key.
   * @param {number} currentGeneration - Active tile generation counter.
   * @param {AbortController} controller - Shared cancellable metadata controller.
   * @returns {Promise<MapTilerTileSize | null | 'aborted'>} Verified tile size, null on fail-closed error, or 'aborted'.
   */
  private async probeTileDimensions(
    metadata: ValidatedTileJsonMetadata,
    apiKey: string,
    currentGeneration: number,
    controller: AbortController,
  ): Promise<MapTilerTileSize | null | 'aborted'> {
    const probeUrl = buildProbeTileUrl(metadata.tileUrlTemplate, metadata.minzoom);
    if (
      !isValidMapTilerTileUrl(
        probeUrl,
        apiKey,
        metadata.minzoom,
        metadata.maxzoom,
        metadata.extension,
      )
    ) {
      return null;
    }

    const response = await window.fetch(probeUrl, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
      mode: 'cors',
      redirect: 'error',
      referrerPolicy: 'origin',
    });

    if (controller.signal.aborted || !this.isActiveTileGeneration(currentGeneration, apiKey)) {
      return 'aborted';
    }
    if (!response.ok) {
      return null;
    }

    const blob = await response.blob();
    if (controller.signal.aborted || !this.isActiveTileGeneration(currentGeneration, apiKey)) {
      return 'aborted';
    }

    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    this.cleanupActiveProbe();
    this.activeProbeObjectUrl = objectUrl;
    this.activeProbeImage = img;

    return new Promise<MapTilerTileSize | null | 'aborted'>((resolve) => {
      let settled = false;
      const finish = (result: MapTilerTileSize | null | 'aborted'): void => {
        if (settled) {
          return;
        }
        settled = true;
        controller.signal.removeEventListener('abort', onAbort);
        this.cleanupActiveProbe();
        resolve(result);
      };

      const onAbort = (): void => {
        finish('aborted');
      };

      const onLoad = (): void => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (w === h && (w === 256 || w === 512)) {
          finish(w);
        } else {
          finish(null);
        }
      };

      const onError = (): void => {
        finish(null);
      };

      this.activeProbeLoadListener = onLoad;
      this.activeProbeErrorListener = onError;
      controller.signal.addEventListener('abort', onAbort, { once: true });
      img.addEventListener('load', onLoad, { once: true });
      img.addEventListener('error', onError, { once: true });
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'origin';
      img.src = objectUrl;
    });
  }

  /**
   * Fetches and strictly validates MapTiler Satellite-v2 TileJSON metadata and tileSize post-consent,
   * attaching the XYZ layer only when every check succeeds (fail-closed otherwise).
   *
   * @param {number} currentGeneration - Active tile generation counter.
   * @param {string} apiKey - Validated MapTiler API key.
   * @returns {Promise<void>} Resolves once metadata verification and attachment settle.
   */
  private async loadSatelliteMetadataAndAttachLayer(
    currentGeneration: number,
    apiKey: string,
  ): Promise<void> {
    const metadataUrl = buildMapTilerMetadataUrl(apiKey);
    if (!isValidMapTilerMetadataUrl(metadataUrl, apiKey)) {
      if (this.isActiveTileGeneration(currentGeneration, apiKey)) {
        this.tileError.set(true);
      }
      return;
    }

    const controller = new AbortController();
    this.activeMetadataController = controller;
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, MAPTILER_METADATA_TIMEOUT_MS);

    try {
      const response = await window.fetch(metadataUrl, {
        method: 'GET',
        signal: controller.signal,
        credentials: 'omit',
        mode: 'cors',
        redirect: 'error',
        referrerPolicy: 'origin',
      });

      if (!this.isActiveTileGeneration(currentGeneration, apiKey)) {
        return;
      }

      if (!response.ok) {
        this.tileError.set(true);
        return;
      }

      const rawContentLength = response.headers.get('Content-Length');
      if (rawContentLength !== null && rawContentLength.trim().length > 0) {
        const trimmedLen = rawContentLength.trim();
        if (!/^\d+$/.test(trimmedLen) || Number(trimmedLen) > MAPTILER_METADATA_MAX_CHARS) {
          this.tileError.set(true);
          return;
        }
      }

      const rawText = await response.text();
      if (!this.isActiveTileGeneration(currentGeneration, apiKey)) {
        return;
      }

      if (rawText.length > MAPTILER_METADATA_MAX_CHARS) {
        this.tileError.set(true);
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        this.tileError.set(true);
        return;
      }

      const metadata = validateTileJsonMetadata(parsedJson, apiKey);
      if (!metadata) {
        this.tileError.set(true);
        return;
      }

      let verifiedTileSize: MapTilerTileSize | null = metadata.tileSize;
      if (verifiedTileSize === null) {
        const probed = await this.probeTileDimensions(
          metadata,
          apiKey,
          currentGeneration,
          controller,
        );
        if (!this.isActiveTileGeneration(currentGeneration, apiKey) || probed === 'aborted') {
          return;
        }
        if (probed === null) {
          this.tileError.set(true);
          return;
        }
        verifiedTileSize = probed;
      }

      this.attachVerifiedSatelliteLayer(metadata, verifiedTileSize, apiKey, currentGeneration);
    } catch (err: unknown) {
      if (
        !this.isActiveTileGeneration(currentGeneration, apiKey) ||
        controller.signal.aborted ||
        this.isAbortError(err)
      ) {
        return;
      }
      this.tileError.set(true);
    } finally {
      clearTimeout(timeoutId);
      if (this.activeMetadataController === controller) {
        this.activeMetadataController = null;
      }
    }
  }

  /**
   * Attaches the verified MapTiler Satellite-v2 XYZ layer at index 0 underneath vector layers
   * with strict per-tile URL validation, AbortController cancellation, and runtime dimension checks.
   *
   * @param {ValidatedTileJsonMetadata} metadata - Validated TileJSON metadata.
   * @param {MapTilerTileSize} verifiedTileSize - Verified square tile dimension (256 or 512).
   * @param {string} apiKey - Validated MapTiler API key.
   * @param {number} currentGeneration - Active tile generation counter.
   */
  private attachVerifiedSatelliteLayer(
    metadata: ValidatedTileJsonMetadata,
    verifiedTileSize: MapTilerTileSize,
    apiKey: string,
    currentGeneration: number,
  ): void {
    if (!this.mapInstance || !this.isActiveTileGeneration(currentGeneration, apiKey)) {
      return;
    }

    const safeSegments = parseSafeAttributionSegments(metadata.attributionHtml);
    this.verifiedSatelliteAttribution.set(safeSegments);

    // Fetch sets the Origin header automatically for CORS requests; referrerPolicy: 'origin'
    // limits the Referer header to the app origin (e.g. http://localhost:4200/) without leaking paths.
    const satelliteSource = new XYZ({
      url: metadata.tileUrlTemplate,
      minZoom: metadata.minzoom,
      maxZoom: metadata.maxzoom,
      tileSize: verifiedTileSize,
      crossOrigin: 'anonymous',
      referrerPolicy: 'origin',
    });

    this.tileSourceErrorKey = satelliteSource.on('tileloaderror', () => {
      if (this.isActiveTileGeneration(currentGeneration, apiKey)) {
        this.tileError.set(true);
      }
    });

    satelliteSource.setTileLoadFunction((tile, src) => {
      if (!this.isActiveTileGeneration(currentGeneration, apiKey)) {
        this.disposeUnloadedTileToEmpty(tile);
        return;
      }

      if (
        !isValidMapTilerTileUrl(src, apiKey, metadata.minzoom, metadata.maxzoom, metadata.extension)
      ) {
        this.disposeUnloadedTileToEmpty(tile);
        return;
      }

      if (!(tile instanceof ImageTile)) {
        return;
      }
      const img = tile.getImage();
      if (!(img instanceof HTMLImageElement)) {
        this.disposeUnloadedTileToEmpty(tile);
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

      window
        .fetch(src, {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'origin',
          mode: 'cors',
          redirect: 'error',
        })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Tile HTTP error ${response.status}`);
          }
          return response.blob();
        })
        .then((blob) => {
          if (!this.isActiveTileGeneration(currentGeneration, apiKey)) {
            this.activeTileLoads.delete(loadRecord);
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          loadRecord.objectUrl = objectUrl;

          const onLoad = () => {
            const isCurrent = this.isActiveTileGeneration(currentGeneration, apiKey);
            const isDimensionValid =
              img.naturalWidth === verifiedTileSize && img.naturalHeight === verifiedTileSize;
            this.activeTileLoads.delete(loadRecord);

            if (!isDimensionValid) {
              this.settleAndDisposeTileLoad(loadRecord, isCurrent, true);
              if (isCurrent) {
                this.tileError.set(true);
              }
              return;
            }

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
            const isCurrent = this.isActiveTileGeneration(currentGeneration, apiKey);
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
          const isAborted = controller.signal.aborted || this.isAbortError(err);
          const isCurrent = this.isActiveTileGeneration(currentGeneration, apiKey);

          if (isAborted || !isCurrent) {
            this.settleAndDisposeTileLoad(loadRecord, false);
            return;
          }

          this.settleAndDisposeTileLoad(loadRecord, true);
          this.tileError.set(true);
        });
    });

    this.tileLayer = new TileLayer({
      source: satelliteSource,
    });

    // Insert tile layer beneath background and vector layers (at index 0)
    this.mapInstance.getLayers().insertAt(0, this.tileLayer);
  }

  /**
   * Updates the satellite tile layer state on the map instance.
   * Enforces consent and loaded API key before initiating metadata verification.
   *
   * @param {boolean} enabled - Whether base map tiles should be active.
   */
  private updateTileLayer(enabled: boolean): void {
    if (!this.mapInstance || this.isDestroyed) {
      return;
    }

    if (!enabled) {
      this.verifiedSatelliteAttribution.set([]);
      this.cleanupTileResources();
      return;
    }

    const apiKey = this.mapConfigService.apiKey();
    if (
      !this.hasConsentedMaptilerSatellite() ||
      this.mapConfigService.configState() !== 'loaded' ||
      apiKey.length === 0
    ) {
      this.isTilesEnabled.set(false);
      this.verifiedSatelliteAttribution.set([]);
      this.cleanupTileResources();
      return;
    }

    // Prevent duplicate layer attachments
    if (this.tileLayer && this.mapInstance.getLayers().getArray().includes(this.tileLayer)) {
      return;
    }

    // Clean up any existing resources before creating a new generation
    this.cleanupTileResources();
    this.verifiedSatelliteAttribution.set([]);

    const currentGeneration = this.tileGeneration;
    void this.loadSatelliteMetadataAndAttachLayer(currentGeneration, apiKey);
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
    this.isDestroyed = true;
    this.hideHoverOverlays();
    this.clearInteractions();
    this.cleanupTileResources();
    this.rowLineController.dispose();
    this.positionController.dispose();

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
        if (this.hasPositionEditCursor) {
          viewport.style.cursor = '';
          this.hasPositionEditCursor = false;
        }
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
    this.referenceBoundarySource?.clear();
    this.referenceBoundarySource = null;
    this.referenceBoundaryLayer = null;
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
    this.clearHighlightInternal(false);
  }

  /**
   * Clears active hover state, optionally preserving the plant position hover popover when
   * transitioning directly between two plant position markers.
   *
   * @param {boolean} [preservePositionPopover=false] - Whether to keep the active position popover mounted.
   * @returns {void}
   */
  private clearHighlightInternal(preservePositionPopover = false): void {
    this.hideHoverOverlays(preservePositionPopover);
    if (this.hoverHighlightSource) {
      this.hoverHighlightSource.clear();
    }
    const prevWinner = this.currentHoverWinner;
    this.currentHoverWinner = null;
    this.currentHoverFeature = null;

    if (prevWinner) {
      if (prevWinner.type === 'position') {
        this.positionController.setHoveredPositionId(null);
      } else if (prevWinner.type === 'row') {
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
   * following strict priority: Plant Position (~10px tolerance) > Row (8px tolerance) >
   * Zone (Polygon interior with hole-edge tolerance) > Boundary (Polygon fall-through).
   *
   * Tie-break rules:
   * - Point (positions): smaller CSS pixel distance, then positionCode, then alphanumeric ID.
   * - LineString (rows): smaller CSS pixel distance, then alphanumeric ID.
   * - Polygon (zones/boundary): smaller area, then alphanumeric ID.
   *
   * @param {number[]} pixel - Coordinates [x, y] in CSS pixels.
   * @returns {{ type: 'position' | 'row' | 'zone' | 'boundary'; id?: string; feature: Feature } | null} Hit target or null.
   */
  public findTopFeatureAtPixel(pixel: number[]): {
    type: 'position' | 'row' | 'zone' | 'boundary';
    id?: string;
    feature: Feature;
  } | null {
    if (!this.mapInstance) {
      return null;
    }

    // 0. Plant Positions (Priority 0: Position > Row > Zone > Boundary)
    if (this.effectivePositionsVisibility()) {
      const positionFeature = this.positionController.findHitPositionFeature({ pixel });
      if (positionFeature) {
        const rawId = positionFeature.get('id') ?? positionFeature.getId();
        return {
          type: 'position',
          id: rawId !== undefined && rawId !== null ? String(rawId) : undefined,
          feature: positionFeature,
        };
      }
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
   * Synchronizes the OpenLayers map viewport cursor during active plant coordinate relocation.
   *
   * @param {number[]} [pixel] - Optional current pointer CSS `[x, y]` coordinate pair.
   * @returns {void}
   */
  private updatePositionEditCursor(pixel?: number[]): void {
    if (!this.mapInstance) {
      return;
    }
    const viewport = this.mapInstance.getViewport();
    if (!viewport) {
      return;
    }
    const isRelocating =
      this.entityType() === 'position' && !this.readOnly() && this.isEditingPositionCoordinates();
    if (!isRelocating) {
      if (this.hasPositionEditCursor) {
        viewport.style.cursor = '';
        this.hasPositionEditCursor = false;
      }
      return;
    }
    viewport.style.cursor =
      pixel && this.positionController.isPointNearActiveDraft(pixel) ? 'grab' : 'crosshair';
    this.hasPositionEditCursor = true;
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
    this.updatePositionEditCursor(evt.pixel);
    if (
      this.mode() !== 'view' ||
      (this.entityType() === 'row' && this.rowMode() !== 'view') ||
      (this.entityType() === 'position' && this.isEditingPositionCoordinates())
    ) {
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
      if (hit.type === 'row') {
        this.updateRowHoverTooltipPosition(evt.pixel);
      }
      return;
    }

    this.clearHighlightInternal(hit.type === 'position' && Boolean(hit.id));
    this.currentHoverWinner = hit;
    this.currentHoverFeature = hit.feature;

    if (hit.type === 'position' && hit.id) {
      this.positionController.setHoveredPositionId(hit.id);
      this.showPositionHoverPopover(hit.id, hit.feature, evt.pixel);
      return;
    }
    if (hit.type === 'row' && hit.id) {
      this.rowLineController.setHoveredRowId(hit.id);
      this.showRowHoverTooltip(hit.feature, evt.pixel);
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

  /**
   * Cancels any pending requestAnimationFrame callback queued for aligning the position hover popover.
   *
   * @returns {void}
   */
  private cancelPositionPopoverAlignRaf(): void {
    if (this.positionPopoverAlignRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.positionPopoverAlignRafId);
    }
    this.positionPopoverAlignRafId = null;
  }

  /**
   * Aligns the visible plant position hover popover and centers its arrow apex onto the hovered marker.
   *
   * @returns {void}
   */
  public alignPositionHoverPopover(): void {
    const pop = this.positionHoverPopover();
    const anchorEl = this.positionPopoverAnchor()?.nativeElement;
    if (!pop || !anchorEl || this.isDestroyed || !this.hoveredPositionSummary()) {
      return;
    }
    if (pop.container instanceof HTMLElement) {
      pop.container.classList.remove('p-popover-flipped');
      pop.container.removeAttribute('data-p-popover-flipped');
    }
    pop.align();
    if (pop.container instanceof HTMLElement) {
      alignHoverPopoverToAnchor(pop.container, anchorEl);
    }
  }

  /**
   * Hides active row hover tooltip and optionally the plant position hover popover cleanly.
   *
   * @param {boolean} [preservePositionPopover=false] - Whether to keep the active position popover mounted.
   * @returns {void}
   */
  private hideHoverOverlays(preservePositionPopover = false): void {
    this.hoveredRowTooltipText.set('');
    this.hoveredRowPixel.set(null);
    const tip = this.rowHoverTooltip();
    tip?.setOption({ tooltipLabel: '' });
    tip?.deactivate();
    if (!preservePositionPopover) {
      this.cancelPositionPopoverAlignRaf();
      this.hoveredPositionSummary.set(null);
      this.hoveredPositionPixel.set(null);
      this.positionHoverPopover()?.hide();
    }
  }

  /**
   * Synchronizes an invisible 1x1 hover overlay anchor to exact OpenLayers viewport pixel coordinates.
   *
   * @param {HTMLElement | undefined} anchorEl - Floating 1x1 anchor element inside canvas container.
   * @param {readonly [number, number]} pixel - Pixel coordinates [x, y] relative to map viewport.
   */
  private syncHoverAnchorCoordinates(
    anchorEl: HTMLElement | undefined,
    pixel: readonly [number, number],
  ): void {
    if (anchorEl) {
      anchorEl.style.left = `${pixel[0]}px`;
      anchorEl.style.top = `${pixel[1]}px`;
    }
  }

  /**
   * Updates the active planting row tooltip anchor position while moving across the same row.
   *
   * @param {number[]} pixel - Current pointer pixel coordinates [x, y].
   */
  private updateRowHoverTooltipPosition(pixel: number[]): void {
    if (pixel.length < 2 || !this.hoveredRowTooltipText()) {
      return;
    }
    const coords: readonly [number, number] = [pixel[0], pixel[1]];
    this.hoveredRowPixel.set(coords);
    this.syncHoverAnchorCoordinates(this.rowTooltipAnchor()?.nativeElement, coords);
    const tip = this.rowHoverTooltip();
    if (tip?.active && tip.container) {
      tip.align();
    }
  }

  /**
   * Shows the floating PrimeNG tooltip displaying the hovered planting row's name.
   *
   * @param {Feature} feature - Winning hovered row feature.
   * @param {number[]} pixel - Current pointer pixel coordinates [x, y].
   */
  private showRowHoverTooltip(feature: Feature, pixel: number[]): void {
    const rawName: unknown = feature.get('rowName');
    const rowName = typeof rawName === 'string' ? rawName.trim() : '';
    if (!rowName || pixel.length < 2) {
      return;
    }
    const coords: readonly [number, number] = [pixel[0], pixel[1]];
    this.hoveredRowTooltipText.set(rowName);
    this.hoveredRowPixel.set(coords);
    this.syncHoverAnchorCoordinates(this.rowTooltipAnchor()?.nativeElement, coords);
    const tip = this.rowHoverTooltip();
    if (tip) {
      tip.setOption({ tooltipLabel: rowName });
      if (tip.active && tip.container) {
        tip.updateText();
        tip.align();
      } else {
        tip.activate();
      }
    }
  }

  /**
   * Displays the read-only PrimeNG hover popover anchored to the hovered plant position dot.
   *
   * @param {string} positionId - Hovered plant position UUID.
   * @param {Feature} feature - OpenLayers Point feature for the hovered position.
   * @param {number[]} fallbackPixel - Pointer pixel fallback when map projection is unavailable.
   */
  private showPositionHoverPopover(
    positionId: string,
    feature: Feature,
    fallbackPixel: number[],
  ): void {
    const geom = feature.getGeometry();
    const projectedPixel =
      geom instanceof Point && this.mapInstance
        ? (this.mapInstance.getPixelFromCoordinate(geom.getCoordinates()) ?? fallbackPixel)
        : fallbackPixel;
    if (projectedPixel.length < 2) {
      return;
    }
    const coords: readonly [number, number] = [projectedPixel[0], projectedPixel[1]];
    const summary: PositionHoverSummary = this.positionHoverSummaries().get(positionId) ?? {
      positionId,
      positionCode: Number(feature.get('positionCode') ?? 0),
      hasPlant: Boolean(feature.get('hasPlant')),
      rowId: '',
      rowName: '',
      zoneName: '',
      careAttentionCount: 0,
      unresolvedFindingCount: 0,
    };
    this.hoveredPositionSummary.set(summary);
    this.hoveredPositionPixel.set(coords);
    const anchorEl = this.positionPopoverAnchor()?.nativeElement;
    this.syncHoverAnchorCoordinates(anchorEl, [
      coords[0] - POSITION_POPOVER_ANCHOR_RADIUS_PX,
      coords[1] - POSITION_POPOVER_ANCHOR_RADIUS_PX,
    ]);
    const pop = this.positionHoverPopover();
    if (pop && anchorEl) {
      pop.show(null, anchorEl);
      if (pop.container instanceof HTMLElement) {
        this.alignPositionHoverPopover();
      }
      queueMicrotask(() => {
        if (!this.isDestroyed && this.hoveredPositionSummary()?.positionId === positionId) {
          this.alignPositionHoverPopover();
        }
      });
      if (typeof requestAnimationFrame === 'function') {
        this.cancelPositionPopoverAlignRaf();
        this.positionPopoverAlignRafId = requestAnimationFrame(() => {
          this.positionPopoverAlignRafId = null;
          if (!this.isDestroyed && this.hoveredPositionSummary()?.positionId === positionId) {
            this.alignPositionHoverPopover();
          }
        });
      }
    }
  }
}
