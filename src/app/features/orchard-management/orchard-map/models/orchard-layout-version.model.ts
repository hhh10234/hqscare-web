/**
 * Exact backend wire values stored for `OrchardLayoutVersion.SourceType`.
 */
export type LayoutVersionSourceType = 'Manual' | 'AutoBeforeRelocate' | 'CropSeasonClosed';

/**
 * Filter option for orchard layout version history source types.
 */
export type LayoutVersionSourceFilter = 'All' | LayoutVersionSourceType;

/**
 * Active interactive selection inside the Orchard Layout Version Inspector.
 */
export type LayoutVersionInspectorSelection =
  | { readonly kind: 'zone'; readonly zoneId: string }
  | { readonly kind: 'row'; readonly zoneId: string; readonly rowId: string }
  | {
      readonly kind: 'position';
      readonly zoneId: string;
      readonly rowId: string;
      readonly positionId: string;
    }
  | null;

/**
 * Cross-dialog intent for copying a versioned zone layout into a live empty zone.
 */
export interface CopyVersionZoneLayoutIntent {
  readonly versionId: string;
  readonly versionName: string;
  readonly sourceZoneId: string;
  readonly sourceZoneName: string;
}
