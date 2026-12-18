import { Position2D } from './orchard-geo.model';

/**
 * Active mode inside the Zone Auto-Layout / Copy-from-Version dialog.
 */
export type ZoneAutoLayoutTab = 'auto' | 'copy';

/**
 * Row orientation modes supported by the backend auto-layout engine.
 */
export type AutoLayoutDirectionMode = 'LongestZoneEdge' | 'ZoneEdgeIndex' | 'CustomBearing';

/**
 * Row density sizing modes supported by the backend auto-layout engine.
 */
export type AutoLayoutRowSizingMode = 'ByCount' | 'BySpacing';

/**
 * Plant position generation modes per generated planting row.
 */
export type AutoLayoutPositionSizingMode = 'None' | 'ByCountPerRow' | 'BySpacing';

/**
 * Geometric metadata for an exterior edge of a zone polygon.
 */
export interface ZoneExteriorEdgeOption {
  readonly index: number;
  readonly labelNumber: number;
  readonly start: Position2D;
  readonly end: Position2D;
  readonly lengthMeters: number;
  readonly bearingDegrees: number;
}

/**
 * Mutable/editable draft state for the zone auto-layout parameter form.
 */
export interface ZoneAutoLayoutFormDraft {
  readonly directionMode: AutoLayoutDirectionMode;
  readonly referenceEdgeIndex: number;
  readonly bearingDegrees: number | null;
  readonly rowSizingMode: AutoLayoutRowSizingMode;
  readonly rowCount: number | null;
  readonly rowSpacingMeters: number | null;
  readonly positionSizingMode: AutoLayoutPositionSizingMode;
  readonly positionsPerRow: number | null;
  readonly plantSpacingMeters: number | null;
  readonly boundaryMarginMeters: number | null;
  readonly rowNamePrefix: string;
}
