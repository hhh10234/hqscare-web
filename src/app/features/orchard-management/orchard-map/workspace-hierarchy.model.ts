/** Zone summary item displayed inside the Boundary panel drill-down list. */
export interface BoundaryZoneListItem {
  readonly id: string;
  readonly zoneName: string;
  readonly rowCount: number;
  readonly plantedCount: number;
}

/** Planting row summary item displayed inside the Zone panel drill-down list. */
export interface ZoneRowListItem {
  readonly id: string;
  readonly rowName: string;
  readonly positionCount: number;
  readonly plantedCount: number;
}

/** Physical plant position item displayed inside the Planting Row panel drill-down list. */
export interface RowPositionListItem {
  readonly id: string;
  readonly positionCode: number;
  readonly hasPlant: boolean;
  readonly varietyName?: string;
}

/** Confirmation summary for cascading bulk deletion of all zones in an orchard. */
export interface BulkDeleteZonesPreview {
  readonly zoneCount: number;
  readonly rowCount: number;
  readonly emptyPositionCount: number;
}

/** Confirmation summary for cascading bulk deletion of all planting rows in a zone. */
export interface BulkDeleteZoneRowsPreview {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly rowCount: number;
  readonly emptyPositionCount: number;
}

/** Confirmation summary for clearing all empty positions on a planting row. */
export interface BulkClearRowPositionsPreview {
  readonly zoneId: string;
  readonly rowId: string;
  readonly rowName: string;
  readonly rowVersion: string | null;
  readonly positionCount: number;
}
