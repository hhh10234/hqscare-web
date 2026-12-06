import { ZoneMapAttributionSegment, ZoneMapSatelliteTiles } from '../models/zone-map-picker.model';

export const MAPTILER_LOGO_ASSET_PATH = '/assets/maptiler/maptiler-logo.svg';
export const MAPTILER_SITE_URL = 'https://www.maptiler.com/';

const MAPTILER_HOST = 'api.maptiler.com';
const MAPTILER_SATELLITE_METADATA_PATH = '/tiles/satellite-v2/tiles.json';
const MAPTILER_SATELLITE_BASE_PATH = '/tiles/satellite-v2/';
const MAPTILER_COPYRIGHT_URL = 'https://www.maptiler.com/copyright/';
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const MAX_ATTRIBUTION_CHARS = 2000;
const MAX_ALLOWED_ZOOM = 24;

const TILE_TEMPLATE_PREFIX_PATTERN =
  /^https:\/\/api\.maptiler\.com(?::443)?\/tiles\/satellite-v2\/\{z\}\/\{x\}\/\{y\}(?:\.(jpg|jpeg|png|webp))?$/;
const TILE_PATH_PATTERN = /^\/tiles\/satellite-v2\/(\d+)\/(\d+)\/(\d+)(?:\.(jpg|jpeg|png|webp))?$/;
const DISALLOWED_HTML_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'IMG',
  'LINK',
  'META',
  'BASE',
  'FORM',
  'INPUT',
  'BUTTON',
  'TEXTAREA',
  'SELECT',
  'TEMPLATE',
  'AUDIO',
  'VIDEO',
  'SOURCE',
  'CANVAS',
]);

interface RawAttributionSegment {
  readonly kind: 'text' | 'link';
  readonly text: string;
  readonly href: string | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasSingleMatchingApiKey(parsed: URL, expectedKey: string): boolean {
  if (!expectedKey) {
    return false;
  }
  const keys = Array.from(parsed.searchParams.keys());
  return (
    keys.length === 1 &&
    keys[0] === 'key' &&
    parsed.searchParams.getAll('key').length === 1 &&
    parsed.searchParams.get('key') === expectedKey
  );
}

function parseTileTemplateExtension(template: string, expectedKey: string): string | null {
  if (!expectedKey || !template || template.includes('#')) {
    return null;
  }
  const parts = template.split('?');
  if (parts.length !== 2) {
    return null;
  }
  const [basePart, queryPart] = parts;
  const prefixMatch = TILE_TEMPLATE_PREFIX_PATTERN.exec(basePart);
  if (!prefixMatch) {
    return null;
  }
  const extension = prefixMatch[1] ?? '';
  const suffix = extension ? `.${extension}` : '';
  let parsed: URL;
  try {
    parsed = new URL(
      `https://${MAPTILER_HOST}${MAPTILER_SATELLITE_BASE_PATH}0/0/0${suffix}?${queryPart}`,
    );
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== MAPTILER_HOST ||
    (parsed.port !== '' && parsed.port !== '443') ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.hash !== '' ||
    !hasSingleMatchingApiKey(parsed, expectedKey)
  ) {
    return null;
  }
  return extension;
}

function parseTileSize(rawTileSize: unknown): 256 | 512 | null {
  if (rawTileSize === undefined) {
    return 512;
  }
  if (rawTileSize === 256 || rawTileSize === 512) {
    return rawTileSize;
  }
  if (Array.isArray(rawTileSize) && rawTileSize.length === 2) {
    const first: unknown = rawTileSize[0];
    const second: unknown = rawTileSize[1];
    if (first === second && (first === 256 || first === 512)) {
      return first;
    }
  }
  return null;
}

function sanitizeHttpsHref(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    (parsed.port !== '' && parsed.port !== '443') ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return null;
  }
  return parsed.href;
}

function getCanonicalUrlKey(href: string): string {
  const parsed = new URL(href);
  return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
}

function collectSafeText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType === Node.ELEMENT_NODE && node instanceof Element) {
    if (DISALLOWED_HTML_TAGS.has(node.tagName.toUpperCase())) {
      return '';
    }
    let acc = '';
    for (const child of Array.from(node.childNodes)) {
      acc += collectSafeText(child);
    }
    return acc;
  }
  return '';
}

function collectRawAttributionSegments(node: Node, output: RawAttributionSegment[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? '').replace(/\s+/g, ' ');
    if (text.trim().length > 0) {
      output.push({ kind: 'text', text, href: null });
    }
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || !(node instanceof Element)) {
    return;
  }
  const tag = node.tagName.toUpperCase();
  if (DISALLOWED_HTML_TAGS.has(tag)) {
    return;
  }
  if (tag === 'A') {
    const text = collectSafeText(node).replace(/\s+/g, ' ').trim();
    if (!text) {
      return;
    }
    const href = sanitizeHttpsHref(node.getAttribute('href') ?? '');
    output.push(href ? { kind: 'link', text, href } : { kind: 'text', text, href: null });
    return;
  }
  for (const child of Array.from(node.childNodes)) {
    collectRawAttributionSegments(child, output);
  }
}

function parseAttributionSegments(rawHtml: string): ZoneMapAttributionSegment[] {
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const rawSegments: RawAttributionSegment[] = [];
  for (const child of Array.from(doc.body.childNodes)) {
    collectRawAttributionSegments(child, rawSegments);
  }

  const seenLinkKeys = new Set<string>();
  const normalized: RawAttributionSegment[] = [];
  for (const seg of rawSegments) {
    if (seg.kind === 'link' && seg.href !== null) {
      const key = getCanonicalUrlKey(seg.href);
      if (seenLinkKeys.has(key)) {
        continue;
      }
      seenLinkKeys.add(key);
      normalized.push(seg);
    } else {
      const trimmed = seg.text.trim();
      if (!trimmed) {
        continue;
      }
      const prev = normalized[normalized.length - 1];
      if (prev && prev.kind === 'text') {
        normalized[normalized.length - 1] = {
          kind: 'text',
          text: `${prev.text} ${trimmed}`,
          href: null,
        };
      } else {
        normalized.push({ kind: 'text', text: trimmed, href: null });
      }
    }
  }

  const mapTilerKey = getCanonicalUrlKey(MAPTILER_COPYRIGHT_URL);
  const osmKey = getCanonicalUrlKey(OSM_COPYRIGHT_URL);
  const required: RawAttributionSegment[] = [];
  if (!seenLinkKeys.has(mapTilerKey)) {
    required.push({ kind: 'link', text: '© MapTiler', href: MAPTILER_COPYRIGHT_URL });
    seenLinkKeys.add(mapTilerKey);
  }
  if (!seenLinkKeys.has(osmKey)) {
    required.push({
      kind: 'link',
      text: '© OpenStreetMap contributors',
      href: OSM_COPYRIGHT_URL,
    });
    seenLinkKeys.add(osmKey);
  }

  return [...required, ...normalized].map((seg, index) => ({
    id: `${index}-${seg.kind}-${seg.href ?? seg.text}`,
    kind: seg.kind,
    text: seg.text,
    href: seg.href,
  }));
}

function isValidZoneMapTilerTileUrl(
  src: string,
  expectedKey: string,
  minzoom: number,
  maxzoom: number,
  expectedExtension: string,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(src);
  } catch {
    return false;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== MAPTILER_HOST ||
    (parsed.port !== '' && parsed.port !== '443') ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.hash !== '' ||
    !hasSingleMatchingApiKey(parsed, expectedKey)
  ) {
    return false;
  }
  const pathMatch = TILE_PATH_PATTERN.exec(parsed.pathname);
  if (!pathMatch || (pathMatch[4] ?? '') !== expectedExtension) {
    return false;
  }
  const z = Number(pathMatch[1]);
  const x = Number(pathMatch[2]);
  const y = Number(pathMatch[3]);
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return false;
  }
  if (z < minzoom || z > maxzoom) {
    return false;
  }
  const maxCoord = 2 ** z;
  return x >= 0 && x < maxCoord && y >= 0 && y < maxCoord;
}

/**
 * Builds the official MapTiler Satellite-v2 TileJSON metadata URL for the validated key.
 *
 * @param apiKey - Validated MapTiler API key.
 * @returns {string} HTTPS TileJSON URL.
 */
export function buildZoneMapTilerMetadataUrl(apiKey: string): string {
  return `https://${MAPTILER_HOST}${MAPTILER_SATELLITE_METADATA_PATH}?key=${encodeURIComponent(apiKey)}`;
}

/**
 * Validates raw parsed TileJSON metadata strictly and builds the `ZoneMapSatelliteTiles` descriptor.
 *
 * @param rawJson - Parsed TileJSON payload.
 * @param expectedKey - Expected configured MapTiler API key.
 * @returns {ZoneMapSatelliteTiles | null} Validated tile configuration or null when invalid.
 */
export function parseZoneMapSatelliteTileJson(
  rawJson: unknown,
  expectedKey: string,
): ZoneMapSatelliteTiles | null {
  if (!isPlainObject(rawJson)) {
    return null;
  }

  const rawTiles: unknown = Reflect.get(rawJson, 'tiles');
  if (!Array.isArray(rawTiles) || rawTiles.length === 0) {
    return null;
  }
  const firstTemplate: unknown = rawTiles[0];
  if (typeof firstTemplate !== 'string') {
    return null;
  }

  const extension = parseTileTemplateExtension(firstTemplate, expectedKey);
  if (extension === null) {
    return null;
  }

  const minzoom: unknown = Reflect.get(rawJson, 'minzoom');
  const maxzoom: unknown = Reflect.get(rawJson, 'maxzoom');
  if (
    typeof minzoom !== 'number' ||
    typeof maxzoom !== 'number' ||
    !Number.isInteger(minzoom) ||
    !Number.isInteger(maxzoom) ||
    minzoom < 0 ||
    maxzoom < minzoom ||
    maxzoom > MAX_ALLOWED_ZOOM
  ) {
    return null;
  }

  const tileSize = parseTileSize(Reflect.get(rawJson, 'tileSize'));
  if (tileSize === null) {
    return null;
  }

  const attribution: unknown = Reflect.get(rawJson, 'attribution');
  if (
    typeof attribution !== 'string' ||
    attribution.trim().length === 0 ||
    attribution.length > MAX_ATTRIBUTION_CHARS
  ) {
    return null;
  }

  return {
    tileUrlTemplate: firstTemplate,
    minzoom,
    maxzoom,
    tileSize,
    attributionSegments: parseAttributionSegments(attribution),
    validateTileUrl: (src: string) =>
      isValidZoneMapTilerTileUrl(src, expectedKey, minzoom, maxzoom, extension),
  };
}
