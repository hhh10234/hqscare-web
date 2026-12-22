/**
 * Validated square tile pixel dimension supported for MapTiler Satellite raster tiles.
 */
export type MapTilerTileSize = 256 | 512;

/**
 * Runtime-validated TileJSON metadata required before constructing a MapTiler XYZ layer.
 */
export interface ValidatedTileJsonMetadata {
  readonly tileUrlTemplate: string;
  readonly extension: string;
  readonly minzoom: number;
  readonly maxzoom: number;
  readonly tileSize: MapTilerTileSize | null;
  readonly attributionHtml: string;
}

/**
 * Sanitized attribution segment rendered safely via Angular control flow without innerHTML.
 */
export interface SafeAttributionSegment {
  readonly id: string;
  readonly kind: 'text' | 'link';
  readonly text: string;
  readonly href: string | null;
}
