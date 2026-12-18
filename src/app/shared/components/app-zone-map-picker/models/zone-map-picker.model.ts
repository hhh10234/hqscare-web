import { InjectionToken } from '@angular/core';

/**
 * Minimal structural GeoJSON polygon contract (`WGS84`) compatible with OpenAPI `GeoJsonPolygonDto`.
 */
export interface ZoneMapPolygonGeometry {
  /** GeoJSON geometry type (typically `'Polygon'`). */
  readonly type: string;
  /** Exterior and optional interior hole rings (`[lon, lat]`). */
  readonly coordinates: number[][][];
}

/**
 * Minimal selectable zone option contract accepted by `<app-zone-map-picker>`.
 * Compatible with both orchard `ZoneLookupOption` and monitoring `ZoneOption`.
 */
export interface ZoneMapPickerOption {
  /** Zone UUID. */
  readonly id: string;
  /** Primary zone display name. */
  readonly name: string;
  /** Optional formatted display label; falls back to `name` when omitted. */
  readonly label?: string;
}

/**
 * Structural zone metadata rendered inside `<app-zone-map-picker>` polygons and chips.
 */
export interface ZoneMapSnapshotZone {
  /** Zone UUID. */
  readonly id: string;
  /** Optional server-provided zone name. */
  readonly zoneName?: string;
  /** Optional GeoJSON polygon (`WGS84`). */
  readonly polygon?: ZoneMapPolygonGeometry | null;
  /** Optional count of attention care items. */
  readonly careAttentionCount?: number;
  /** Optional count of unresolved findings. */
  readonly unresolvedFindingCount?: number;
}

/**
 * Minimal orchard boundary and zone polygons snapshot consumed by `<app-zone-map-picker>`.
 */
export interface ZoneMapSnapshot {
  /** Active orchard display name. */
  readonly orchardName: string;
  /** Authoritative orchard boundary polygon or null when unconfigured. */
  readonly boundary: ZoneMapPolygonGeometry | null;
  /** Mapped orchard zones with GeoJSON polygons. */
  readonly zones: readonly ZoneMapSnapshotZone[];
}

/**
 * Discriminated load outcome returned by `ZoneMapSnapshotLoader.loadSnapshot`.
 */
export type ZoneMapLoadResult =
  | { readonly ok: true; readonly value: ZoneMapSnapshot }
  | { readonly ok: false; readonly errorKey: string; readonly discarded?: boolean };

export interface ZoneMapAttributionSegment {
  /** Stable unique rendering key. */
  readonly id: string;
  /** Segment kind determining text vs safe external link rendering. */
  readonly kind: 'text' | 'link';
  /** Plain text caption displayed to the user. */
  readonly text: string;
  /** Sanitized HTTPS anchor href when `kind === 'link'`, otherwise null. */
  readonly href: string | null;
}

/**
 * Runtime-validated MapTiler Satellite-v2 tile configuration and copyright attribution.
 */
export interface ZoneMapSatelliteTiles {
  /** Validated `{z}/{x}/{y}` raster tile URL template. */
  readonly tileUrlTemplate: string;
  /** Validated minimum integer zoom level. */
  readonly minzoom: number;
  /** Validated maximum integer zoom level. */
  readonly maxzoom: number;
  /** Square tile pixel size (`256` or `512`). */
  readonly tileSize: 256 | 512;
  /** Sanitized attribution segments rendered safely via Angular control flow. */
  readonly attributionSegments: readonly ZoneMapAttributionSegment[];
  /** Optional runtime URL allowlist guard invoked per tile request. */
  readonly validateTileUrl?: (src: string) => boolean;
}

/**
 * Port implemented by Core/Feature providers to supply orchard boundary and zone polygons
 * to the shared `<app-zone-map-picker>` component without violating layer boundaries.
 */
export interface ZoneMapSnapshotLoader {
  /**
   * Loads the orchard boundary and zone polygon snapshot.
   *
   * @param forceRefresh - True to bypass session-cached snapshots when retrying.
   */
  loadSnapshot(forceRefresh?: boolean): Promise<ZoneMapLoadResult>;

  /**
   * Optionally resolves runtime-validated MapTiler Satellite-v2 tile metadata and attribution
   * when local map configuration is present and valid; returns null otherwise.
   *
   * @param signal - Optional caller abort signal cancelling the metadata request when modal closes.
   */
  loadSatelliteTiles?(signal?: AbortSignal): Promise<ZoneMapSatelliteTiles | null>;
}

/**
 * Root-level injection token resolving the active `ZoneMapSnapshotLoader` implementation.
 */
export const ZONE_MAP_SNAPSHOT_LOADER = new InjectionToken<ZoneMapSnapshotLoader>(
  'ZONE_MAP_SNAPSHOT_LOADER',
);

/**
 * Normalized zone entry rendered both in the OpenLayers vector map and interactive chip strip.
 */
export interface ZoneMapPickerItem {
  /** Zone UUID. */
  readonly id: string;
  /** Zone display name. */
  readonly name: string;
  /** Formatted label displayed in tooltips, map polygon labels, and chips. */
  readonly label: string;
  /** Optional GeoJSON polygon (`WGS84`) attached from the orchard map snapshot. */
  readonly polygon: ZoneMapPolygonGeometry | null;
  /** True when `polygon` projects cleanly into a non-degenerate OpenLayers Web Mercator polygon. */
  readonly hasValidPolygon: boolean;
  /** Attention care item count surfaced on the map snapshot. */
  readonly careAttentionCount: number;
  /** Open finding count surfaced on the map snapshot. */
  readonly unresolvedFindingCount: number;
}
