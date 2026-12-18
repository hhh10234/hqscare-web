import {
  MapTilerTileSize,
  SafeAttributionSegment,
  ValidatedTileJsonMetadata,
} from '../models/maptiler-satellite.model';

/** MapTiler API host allowed for satellite metadata and tile requests. */
export const MAPTILER_HOST = 'api.maptiler.com';

/** Official TileJSON metadata pathname for MapTiler Satellite-v2 tileset. */
export const MAPTILER_SATELLITE_METADATA_PATH = '/tiles/satellite-v2/tiles.json';

/** Official MapTiler Satellite-v2 tile root path. */
export const MAPTILER_SATELLITE_BASE_PATH = '/tiles/satellite-v2/';

/** Maximum accepted response size (characters) for TileJSON metadata. */
export const MAPTILER_METADATA_MAX_CHARS = 65536;

/** Maximum accepted attribution metadata string length. */
export const MAPTILER_ATTRIBUTION_MAX_CHARS = 2000;

/** Upper zoom bound enforced on TileJSON minzoom/maxzoom validation. */
export const MAPTILER_MAX_ALLOWED_ZOOM = 24;

/** Required MapTiler copyright URL per MapTiler attribution guidelines. */
export const MAPTILER_COPYRIGHT_URL = 'https://www.maptiler.com/copyright/';

/** Required OpenStreetMap copyright URL per MapTiler attribution guidelines. */
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/** Official MapTiler homepage URL attached to the Free-plan logo link. */
export const MAPTILER_SITE_URL = 'https://www.maptiler.com/';

/** Official MapTiler privacy policy URL referenced in the privacy notice dialog. */
export const MAPTILER_PRIVACY_POLICY_URL = 'https://www.maptiler.com/privacy-policy/';

/** Single local static asset path for the mandatory MapTiler Free-plan logo. */
export const MAPTILER_LOGO_ASSET_PATH = '/assets/maptiler/maptiler-logo.svg';

const ALLOWED_RASTER_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp']);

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

/**
 * Intermediate segment collected while walking a parsed inert HTML DOM tree.
 */
interface RawAttributionSegment {
  readonly kind: 'text' | 'link';
  readonly text: string;
  readonly href: string | null;
}

/**
 * Checks whether a parsed URL strictly matches the single-key MapTiler query constraint.
 *
 * @param {URL} parsed - Parsed URL instance.
 * @param {string} expectedKey - Expected API key value.
 * @returns {boolean} True when the URL has strictly one query param 'key' equal to expectedKey.
 */
function hasStrictSingleApiKeyQuery(parsed: URL, expectedKey: string): boolean {
  if (expectedKey.length === 0) {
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

/**
 * Builds the TileJSON metadata endpoint URL for MapTiler Satellite-v2.
 *
 * @param {string} apiKey - Validated MapTiler API key.
 * @returns {string} HTTPS TileJSON metadata URL.
 */
export function buildMapTilerMetadataUrl(apiKey: string): string {
  return `https://${MAPTILER_HOST}${MAPTILER_SATELLITE_METADATA_PATH}?key=${encodeURIComponent(apiKey)}`;
}

/**
 * Validates that a metadata URL strictly targets the official MapTiler Satellite-v2 TileJSON endpoint
 * without credentials, non-standard ports, fragments, extra query parameters, or duplicate keys.
 *
 * @param {string} rawUrl - Candidate metadata URL.
 * @param {string} expectedKey - Expected configured API key.
 * @returns {boolean} True if valid; false otherwise.
 */
export function isValidMapTilerMetadataUrl(rawUrl: string, expectedKey: string): boolean {
  if (!expectedKey) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  return (
    parsed.protocol === 'https:' &&
    parsed.hostname === MAPTILER_HOST &&
    (parsed.port === '' || parsed.port === '443') &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.hash === '' &&
    parsed.pathname === MAPTILER_SATELLITE_METADATA_PATH &&
    hasStrictSingleApiKeyQuery(parsed, expectedKey)
  );
}

/**
 * Validates a TileJSON tile URL template for MapTiler Satellite-v2 and extracts its raster file extension.
 * Enforces exact placeholder structure {z}/{x}/{y}, optional allowed raster image extension
 * (empty string for extensionless templates), HTTPS host/port, no credentials/hash,
 * and strictly the single matching key query parameter.
 *
 * @param {string} template - Candidate tile template returned by TileJSON.
 * @param {string} expectedKey - Expected configured API key.
 * @returns {string | null} Validated lowercase file extension (or '' when extensionless), or null when invalid.
 */
export function extractTileTemplateExtension(template: string, expectedKey: string): string | null {
  if (!expectedKey || typeof template !== 'string' || template.includes('#')) {
    return null;
  }

  const querySplit = template.split('?');
  if (querySplit.length !== 2) {
    return null;
  }

  const [basePart, queryPart] = querySplit;
  const prefixMatch = TILE_TEMPLATE_PREFIX_PATTERN.exec(basePart);
  if (!prefixMatch) {
    return null;
  }

  const extension = prefixMatch[1] ?? '';
  const suffix = extension ? `.${extension}` : '';
  const probeUrl = `https://${MAPTILER_HOST}${MAPTILER_SATELLITE_BASE_PATH}0/0/0${suffix}?${queryPart}`;

  let parsed: URL;
  try {
    parsed = new URL(probeUrl);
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
    !hasStrictSingleApiKeyQuery(parsed, expectedKey)
  ) {
    return null;
  }

  return extension;
}

/**
 * Validates that a tile URL template matches the strict MapTiler Satellite-v2 contract.
 *
 * @param {string} template - Candidate tile URL template.
 * @param {string} expectedKey - Expected configured API key.
 * @returns {boolean} True when template is valid.
 */
export function isValidMapTilerTileTemplate(template: string, expectedKey: string): boolean {
  return extractTileTemplateExtension(template, expectedKey) !== null;
}

/**
 * Builds a single root tile URL (z=minzoom, x=0, y=0) from a validated template for tileSize probing.
 *
 * @param {string} validatedTemplate - Validated TileJSON tile URL template.
 * @param {number} minzoom - Validated integer minimum zoom level.
 * @returns {string} Concrete probe tile URL.
 */
export function buildProbeTileUrl(validatedTemplate: string, minzoom: number): string {
  return validatedTemplate.replace('{z}', String(minzoom)).replace('{x}', '0').replace('{y}', '0');
}

/**
 * Validates a concrete MapTiler Satellite-v2 tile request URL against host, query, zoom range,
 * coordinate grid bounds (0 <= x,y < 2^z), and optional expected file extension.
 *
 * @param {string} src - Concrete tile request URL.
 * @param {string} expectedKey - Expected configured API key.
 * @param {number} minzoom - Validated integer minimum zoom level.
 * @param {number} maxzoom - Validated integer maximum zoom level.
 * @param {string} [expectedExtension] - Optional expected image extension from TileJSON ('' for extensionless).
 * @returns {boolean} True when the tile URL passes every security and bounds check.
 */
export function isValidMapTilerTileUrl(
  src: string,
  expectedKey: string,
  minzoom: number,
  maxzoom: number,
  expectedExtension?: string,
): boolean {
  if (
    !expectedKey ||
    !Number.isInteger(minzoom) ||
    !Number.isInteger(maxzoom) ||
    minzoom < 0 ||
    maxzoom < minzoom ||
    maxzoom > MAPTILER_MAX_ALLOWED_ZOOM
  ) {
    return false;
  }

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
    !hasStrictSingleApiKeyQuery(parsed, expectedKey)
  ) {
    return false;
  }

  const pathMatch = TILE_PATH_PATTERN.exec(parsed.pathname);
  if (!pathMatch) {
    return false;
  }

  const extension = pathMatch[4] ?? '';
  if (expectedExtension !== undefined && extension !== expectedExtension) {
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
 * Validates the optional tileSize field from TileJSON.
 * Returns null when omitted (requiring a tile probe), 256/512 when valid, or 'invalid' otherwise.
 *
 * @param {unknown} rawTileSize - Raw tileSize property from parsed TileJSON.
 * @returns {MapTilerTileSize | null | 'invalid'} Parsed square size, null if absent, or 'invalid'.
 */
export function parseValidTileSize(rawTileSize: unknown): MapTilerTileSize | null | 'invalid' {
  if (rawTileSize === undefined) {
    return null;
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
  return 'invalid';
}

/**
 * Validates and extracts a strict HTTPS URL string suitable for attribution anchor href.
 * Rejects non-HTTPS schemes (http, javascript, data), non-standard ports, and credentials.
 *
 * @param {string} rawHref - Candidate href attribute value.
 * @returns {string | null} Normalized HTTPS URL string or null if unsafe.
 */
function sanitizeHttpsAttributionHref(rawHref: string): string | null {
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

/**
 * Computes a normalized canonical comparison key for deduplicating HTTPS copyright links.
 *
 * @param {string} href - Validated HTTPS URL string.
 * @returns {string} Canonical host + pathname without trailing slashes.
 */
function getCanonicalUrlKey(href: string): string {
  const parsed = new URL(href);
  const normalizedPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
  return `${parsed.hostname.toLowerCase()}${normalizedPath}`;
}

/**
 * Extracts normalized plain text from an inert DOM element while skipping disallowed tags.
 *
 * @param {Node} node - DOM node inside an anchor element.
 * @returns {string} Concatenated safe text content.
 */
function collectSafePlainText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType === Node.ELEMENT_NODE && node instanceof Element) {
    if (DISALLOWED_HTML_TAGS.has(node.tagName.toUpperCase())) {
      return '';
    }
    let result = '';
    for (const child of Array.from(node.childNodes)) {
      result += collectSafePlainText(child);
    }
    return result;
  }
  return '';
}

/**
 * Recursively walks an inert DOMParser body subtree, collecting plain text segments and
 * strictly HTTPS-validated anchor links while discarding executable or embedded elements.
 *
 * @param {Node} node - Current DOM node to visit.
 * @param {RawAttributionSegment[]} output - Mutable array collecting safe segments.
 */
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
    const visibleText = collectSafePlainText(node).replace(/\s+/g, ' ').trim();
    if (!visibleText) {
      return;
    }
    const rawHref = node.getAttribute('href') ?? '';
    const safeHref = sanitizeHttpsAttributionHref(rawHref);
    if (safeHref !== null) {
      output.push({ kind: 'link', text: visibleText, href: safeHref });
    } else {
      output.push({ kind: 'text', text: visibleText, href: null });
    }
    return;
  }

  for (const child of Array.from(node.childNodes)) {
    collectRawAttributionSegments(child, output);
  }
}

/**
 * Parses a raw HTML attribution string via DOMParser in an inert HTML document and extracts
 * safe attribution segments before merging required copyright links.
 *
 * @param {string} rawHtml - Raw attribution string from TileJSON metadata.
 * @returns {RawAttributionSegment[]} Safe parsed segments extracted directly from rawHtml.
 */
function extractSafeMetadataSegments(rawHtml: string): RawAttributionSegment[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const collected: RawAttributionSegment[] = [];
  for (const child of Array.from(doc.body.childNodes)) {
    collectRawAttributionSegments(child, collected);
  }
  return collected;
}

/**
 * Parses raw TileJSON attribution HTML safely using DOMParser (never innerHTML) and merges
 * required MapTiler and OpenStreetMap copyright links without duplicates.
 *
 * @param {string} rawHtml - Attribution HTML string returned by TileJSON metadata.
 * @returns {SafeAttributionSegment[]} Ordered, deduplicated segments ready for Angular @for rendering.
 */
export function parseSafeAttributionSegments(rawHtml: string): SafeAttributionSegment[] {
  const metadataSegments = extractSafeMetadataSegments(rawHtml);
  const mapTilerKey = getCanonicalUrlKey(MAPTILER_COPYRIGHT_URL);
  const osmKey = getCanonicalUrlKey(OSM_COPYRIGHT_URL);

  const seenLinkKeys = new Set<string>();
  const normalized: RawAttributionSegment[] = [];

  for (const seg of metadataSegments) {
    if (seg.kind === 'link' && seg.href !== null) {
      const canonicalKey = getCanonicalUrlKey(seg.href);
      if (seenLinkKeys.has(canonicalKey)) {
        continue;
      }
      seenLinkKeys.add(canonicalKey);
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

  const requiredSegments: RawAttributionSegment[] = [];
  if (!seenLinkKeys.has(mapTilerKey)) {
    requiredSegments.push({
      kind: 'link',
      text: '© MapTiler',
      href: MAPTILER_COPYRIGHT_URL,
    });
    seenLinkKeys.add(mapTilerKey);
  }
  if (!seenLinkKeys.has(osmKey)) {
    requiredSegments.push({
      kind: 'link',
      text: '© OpenStreetMap contributors',
      href: OSM_COPYRIGHT_URL,
    });
    seenLinkKeys.add(osmKey);
  }

  const combined = [...requiredSegments, ...normalized];
  return combined.map((seg, index) => ({
    id: `${index}-${seg.kind}-${seg.href ?? seg.text}`,
    kind: seg.kind,
    text: seg.text,
    href: seg.href,
  }));
}

/**
 * Validates raw parsed TileJSON metadata strictly in fail-closed mode.
 * Never invents missing zoom bounds, falls back on defaults, or accepts malformed templates/attributions/formats.
 *
 * @param {unknown} rawJson - Parsed TileJSON payload.
 * @param {string} expectedKey - Expected configured API key.
 * @returns {ValidatedTileJsonMetadata | null} Validated metadata object or null when invalid.
 */
export function validateTileJsonMetadata(
  rawJson: unknown,
  expectedKey: string,
): ValidatedTileJsonMetadata | null {
  if (typeof rawJson !== 'object' || rawJson === null || Array.isArray(rawJson)) {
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

  const extension = extractTileTemplateExtension(firstTemplate, expectedKey);
  if (extension === null) {
    return null;
  }

  const rawFormat: unknown = Reflect.get(rawJson, 'format');
  const isValidRasterFormat =
    typeof rawFormat === 'string' && ALLOWED_RASTER_FORMATS.has(rawFormat.toLowerCase());
  if (extension === '' ? !isValidRasterFormat : rawFormat !== undefined && !isValidRasterFormat) {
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
    maxzoom > MAPTILER_MAX_ALLOWED_ZOOM
  ) {
    return null;
  }

  const attribution: unknown = Reflect.get(rawJson, 'attribution');
  if (
    typeof attribution !== 'string' ||
    attribution.trim().length === 0 ||
    attribution.length > MAPTILER_ATTRIBUTION_MAX_CHARS
  ) {
    return null;
  }

  if (extractSafeMetadataSegments(attribution).length === 0) {
    return null;
  }

  const parsedTileSize = parseValidTileSize(Reflect.get(rawJson, 'tileSize'));
  if (parsedTileSize === 'invalid') {
    return null;
  }

  return {
    tileUrlTemplate: firstTemplate,
    extension,
    minzoom,
    maxzoom,
    tileSize: parsedTileSize,
    attributionHtml: attribution,
  };
}
