import { describe, expect, it } from 'vitest';
import {
  buildMapTilerMetadataUrl,
  buildProbeTileUrl,
  extractTileTemplateExtension,
  isValidMapTilerMetadataUrl,
  isValidMapTilerTileTemplate,
  isValidMapTilerTileUrl,
  MAPTILER_COPYRIGHT_URL,
  OSM_COPYRIGHT_URL,
  parseSafeAttributionSegments,
  parseValidTileSize,
  validateTileJsonMetadata,
} from './maptiler-satellite.util';

describe('maptiler-satellite.util', () => {
  const fakeKey = 'test_fake_key_123';

  it('should strictly validate TileJSON metadata URLs', () => {
    const valid = buildMapTilerMetadataUrl(fakeKey);
    expect(valid).toBe(`https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}`);
    expect(isValidMapTilerMetadataUrl(valid, fakeKey)).toBe(true);
    expect(
      isValidMapTilerMetadataUrl(
        `https://api.maptiler.com:443/tiles/satellite-v2/tiles.json?key=${fakeKey}`,
        fakeKey,
      ),
    ).toBe(true);

    const invalidUrls = [
      `http://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}`,
      `https://evil.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}`,
      `https://api.maptiler.com:8443/tiles/satellite-v2/tiles.json?key=${fakeKey}`,
      `https://user:pass@api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}#frag`,
      `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}&key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${fakeKey}&extra=1`,
      `https://api.maptiler.com/tiles/satellite-v4/tiles.json?key=${fakeKey}`,
      'not-a-url',
    ];

    for (const url of invalidUrls) {
      expect(isValidMapTilerMetadataUrl(url, fakeKey), url).toBe(false);
    }
    expect(
      isValidMapTilerMetadataUrl(
        `https://api.maptiler.com/tiles/satellite-v4/tiles.json?key=${fakeKey}`,
        fakeKey,
      ),
    ).toBe(false);
    expect(isValidMapTilerMetadataUrl(valid, '')).toBe(false);
    expect(isValidMapTilerMetadataUrl(valid, 'other-key')).toBe(false);
  });

  it('should strictly validate tile templates and extract raster image extension', () => {
    for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
      const tpl = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.${ext}?key=${fakeKey}`;
      expect(isValidMapTilerTileTemplate(tpl, fakeKey)).toBe(true);
      expect(extractTileTemplateExtension(tpl, fakeKey)).toBe(ext);
    }

    const badTemplates = [
      `http://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.svg?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.pbf?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/0/0/0?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}&key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}&token=secret`,
      `https://user@api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}`,
      `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}#hash`,
    ];

    for (const tpl of badTemplates) {
      expect(isValidMapTilerTileTemplate(tpl, fakeKey), tpl).toBe(false);
    }
    expect(
      isValidMapTilerTileTemplate(
        `https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=${fakeKey}`,
        fakeKey,
      ),
    ).toBe(false);

    // Real MapTiler TileJSON extensionless template (/tiles/satellite-v2/{z}/{x}/{y}?key=...)
    const extensionlessTpl = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}?key=${fakeKey}`;
    expect(isValidMapTilerTileTemplate(extensionlessTpl, fakeKey)).toBe(true);
    expect(extractTileTemplateExtension(extensionlessTpl, fakeKey)).toBe('');
  });

  it('should enforce coordinate grid bounds, zoom range, and strict query rules on tile URLs', () => {
    const valid = `https://api.maptiler.com/tiles/satellite-v2/3/7/4.jpg?key=${fakeKey}`;
    expect(isValidMapTilerTileUrl(valid, fakeKey, 0, 20, 'jpg')).toBe(true);
    expect(
      isValidMapTilerTileUrl(
        buildProbeTileUrl(
          `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}`,
          2,
        ),
        fakeKey,
        2,
        18,
        'jpg',
      ),
    ).toBe(true);

    // Extensionless tile URLs must match expectedExtension='' and reject mismatched extensions
    const extensionlessTemplate = `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}?key=${fakeKey}`;
    const extensionlessProbe = buildProbeTileUrl(extensionlessTemplate, 0);
    expect(extensionlessProbe).toBe(
      `https://api.maptiler.com/tiles/satellite-v2/0/0/0?key=${fakeKey}`,
    );
    expect(isValidMapTilerTileUrl(extensionlessProbe, fakeKey, 0, 22, '')).toBe(true);
    expect(
      isValidMapTilerTileUrl(
        `https://api.maptiler.com/tiles/satellite-v2/2/1/1?key=${fakeKey}`,
        fakeKey,
        0,
        22,
        '',
      ),
    ).toBe(true);
    expect(
      isValidMapTilerTileUrl(
        `https://api.maptiler.com/tiles/satellite-v2/0/0/0.jpg?key=${fakeKey}`,
        fakeKey,
        0,
        22,
        '',
      ),
    ).toBe(false);
    expect(isValidMapTilerTileUrl(extensionlessProbe, fakeKey, 0, 22, 'jpg')).toBe(false);

    // Non-tileset style ID satellite-v4 must be rejected
    expect(
      isValidMapTilerTileUrl(
        `https://api.maptiler.com/tiles/satellite-v4/0/0/0.jpg?key=${fakeKey}`,
        fakeKey,
        0,
        20,
        'jpg',
      ),
    ).toBe(false);
    // Out of zoom range
    expect(isValidMapTilerTileUrl(valid, fakeKey, 4, 20, 'jpg')).toBe(false);
    expect(isValidMapTilerTileUrl(valid, fakeKey, 0, 2, 'jpg')).toBe(false);
    // Out of 2^z bounds (z=3 -> max coord 7)
    expect(
      isValidMapTilerTileUrl(
        `https://api.maptiler.com/tiles/satellite-v2/3/8/4.jpg?key=${fakeKey}`,
        fakeKey,
        0,
        20,
        'jpg',
      ),
    ).toBe(false);
    expect(
      isValidMapTilerTileUrl(
        `https://api.maptiler.com/tiles/satellite-v2/3/4/8.jpg?key=${fakeKey}`,
        fakeKey,
        0,
        20,
        'jpg',
      ),
    ).toBe(false);
    // Extension mismatch
    expect(isValidMapTilerTileUrl(valid, fakeKey, 0, 20, 'png')).toBe(false);
    // Duplicate key or extra param
    expect(isValidMapTilerTileUrl(`${valid}&key=${fakeKey}`, fakeKey, 0, 20, 'jpg')).toBe(false);
    expect(isValidMapTilerTileUrl(`${valid}&foo=bar`, fakeKey, 0, 20, 'jpg')).toBe(false);
  });

  it('should fail closed on missing or invalid TileJSON fields and never fallback minzoom/maxzoom', () => {
    const validMeta = {
      tiles: [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${fakeKey}`],
      minzoom: 0,
      maxzoom: 20,
      tileSize: 512,
      attribution: '<a href="https://www.maptiler.com/copyright/">© MapTiler</a>',
    };

    const parsed = validateTileJsonMetadata(validMeta, fakeKey);
    expect(parsed).toEqual({
      tileUrlTemplate: validMeta.tiles[0],
      extension: 'jpg',
      minzoom: 0,
      maxzoom: 20,
      tileSize: 512,
      attributionHtml: validMeta.attribution,
    });

    // Real MapTiler TileJSON payload with extensionless template + raster format='jpg' and omitted tileSize
    const realMapTilerMeta = {
      tiles: [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}?key=${fakeKey}`],
      minzoom: 0,
      maxzoom: 22,
      format: 'jpg',
      attribution:
        '<a href="https://www.maptiler.com/copyright/" target="_blank">&copy; MapTiler</a> ' +
        '<a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a>',
    };
    expect(validateTileJsonMetadata(realMapTilerMeta, fakeKey)).toEqual({
      tileUrlTemplate: realMapTilerMeta.tiles[0],
      extension: '',
      minzoom: 0,
      maxzoom: 22,
      tileSize: null,
      attributionHtml: realMapTilerMeta.attribution,
    });

    // Missing tileSize is allowed (null -> triggers runtime probe)
    const withoutTileSize = { ...validMeta, tileSize: undefined };
    expect(validateTileJsonMetadata(withoutTileSize, fakeKey)?.tileSize).toBeNull();

    // Array tileSize [256, 256] is valid
    expect(parseValidTileSize([256, 256])).toBe(256);
    expect(parseValidTileSize([512, 512])).toBe(512);
    expect(parseValidTileSize(128)).toBe('invalid');
    expect(parseValidTileSize([256, 512])).toBe('invalid');

    const invalidMetas: unknown[] = [
      null,
      [],
      { ...validMeta, tiles: [] },
      {
        ...validMeta,
        tiles: [`https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=${fakeKey}`],
      },
      // Extensionless template MUST fail closed if format is missing or non-raster
      { ...realMapTilerMeta, format: undefined },
      { ...realMapTilerMeta, format: 'pbf' },
      { ...realMapTilerMeta, format: 'quantized-mesh' },
      { ...realMapTilerMeta, format: '' },
      { ...realMapTilerMeta, format: 123 },
      // Explicit extension template MUST also fail closed if non-raster format is supplied
      { ...validMeta, format: 'pbf' },
      { ...validMeta, minzoom: undefined },
      { ...validMeta, maxzoom: undefined },
      { ...validMeta, minzoom: 5, maxzoom: 4 },
      { ...validMeta, minzoom: 0.5 },
      { ...validMeta, maxzoom: 25 },
      { ...validMeta, tileSize: 128 },
      { ...validMeta, attribution: '' },
      { ...validMeta, attribution: '   ' },
      { ...validMeta, attribution: '<script>alert(1)</script>' },
      { ...validMeta, attribution: 'a'.repeat(2001) },
    ];

    for (const bad of invalidMetas) {
      expect(validateTileJsonMetadata(bad, fakeKey)).toBeNull();
    }
    expect(
      validateTileJsonMetadata(
        {
          ...validMeta,
          tiles: [`https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=${fakeKey}`],
        },
        fakeKey,
      ),
    ).toBeNull();
  });

  it('should safely parse attribution HTML using DOMParser, strip XSS, and merge required links without duplicates', () => {
    const dirtyHtml =
      '<script>window.__xss=1</script><img src="https://evil.example/track.png" onerror="alert(1)">' +
      '<a href="javascript:alert(1)">BadJS</a> ' +
      '<a href="https://www.maptiler.com/copyright/" target="_blank">© MapTiler</a> ' +
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> ' +
      '<a href="https://www.maptiler.com/copyright">Duplicate MapTiler</a> ' +
      'Imagery data &copy; Provider';

    const segments = parseSafeAttributionSegments(dirtyHtml);
    expect(segments.length).toBeGreaterThan(0);

    const links = segments.filter((s) => s.kind === 'link');
    const hrefs = links.map((l) => l.href);
    expect(hrefs).toContain(MAPTILER_COPYRIGHT_URL);
    expect(hrefs).toContain(OSM_COPYRIGHT_URL);
    // No duplicate MapTiler copyright link
    expect(hrefs.filter((h) => h?.startsWith('https://www.maptiler.com/copyright')).length).toBe(1);
    // No javascript: link or script text
    expect(hrefs.some((h) => h?.startsWith('javascript:'))).toBe(false);
    const fullText = segments.map((s) => s.text).join(' ');
    expect(fullText).not.toContain('__xss');
    expect(fullText).toContain('BadJS');
    expect(fullText).toContain('Imagery data © Provider');
  });

  it('should always ensure MapTiler and OpenStreetMap required copyright links even when metadata omits them', () => {
    const segments = parseSafeAttributionSegments('Imagery provider');
    const hrefs = segments.filter((s) => s.kind === 'link').map((s) => s.href);
    expect(hrefs).toContain(MAPTILER_COPYRIGHT_URL);
    expect(hrefs).toContain(OSM_COPYRIGHT_URL);
    expect(segments.some((s) => s.kind === 'text' && s.text.includes('Imagery provider'))).toBe(
      true,
    );
  });
});
