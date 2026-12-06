import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

interface ParsedErrorDescriptor {
  readonly key: string;
  readonly params?: Record<string, string | number>;
}

/**
 * Impure pipe that formats raw geometric validation errors into catalog-based localized messages.
 * Maps exact validation patterns from orchard-geo.util into stable English-as-key catalog entries
 * with named interpolation parameters for geometry indexes.
 */
@Pipe({
  name: 'formatGeometryError',
  standalone: true,
  pure: false,
})
export class GeometryErrorFormatPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  /**
   * Transforms a raw validation error string into a localized, user-friendly message.
   *
   * @param {string | null | undefined} error - Raw error string from geometry validation.
   * @returns {string} Localized message from the i18n catalog or a generic geometry validation message.
   */
  public transform(error: string | null | undefined): string {
    if (!error || typeof error !== 'string') {
      return '';
    }

    const descriptor = this.resolveErrorDescriptor(error.trim());
    if (descriptor) {
      let translated = this.translate.instant(descriptor.key, descriptor.params);

      // Ensure parameters are interpolated even if the key fell back to English text template
      if (descriptor.params) {
        for (const [k, v] of Object.entries(descriptor.params)) {
          translated = translated.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
        }
      }

      return translated;
    }

    return this.translate.instant('Geometry validation failed.');
  }

  /**
   * Matches raw validator error strings against known exact patterns from orchard-geo.util.
   *
   * @param {string} error - Trimmed raw error string.
   * @returns {ParsedErrorDescriptor | null} Catalog key and interpolation parameters, or null if unknown.
   */
  private resolveErrorDescriptor(error: string): ParsedErrorDescriptor | null {
    if (
      error === 'Polygon coordinates must contain at least one exterior linear ring.' ||
      error === 'LineString must contain at least 2 positions.' ||
      error === 'LineString must contain at least 2 distinct positions.' ||
      error === 'Planting row line must not self-intersect or fold back on itself.' ||
      error === 'Planting row intersects or overlaps another row in this zone.'
    ) {
      return { key: error };
    }

    const rowOverlapMatch = error.match(
      /^Planting row intersects or overlaps existing row "(.+)"\.$/,
    );
    if (rowOverlapMatch) {
      return {
        key: 'Planting row intersects or overlaps existing row "{{rowName}}".',
        params: { rowName: rowOverlapMatch[1] },
      };
    }

    const linePosition = error.match(/^LineString position at index (\d+) (.*)$/);
    if (linePosition) {
      const params = { posIndex: linePosition[1] };
      const issue = linePosition[2];
      if (issue === 'must be a 2D coordinate pair [lng, lat].') {
        return { key: 'Row position at index {{posIndex}} must be a 2D coordinate pair.', params };
      }
      if (issue === 'contains non-finite numerical coordinates.') {
        return {
          key: 'Row position at index {{posIndex}} contains non-finite numerical coordinates.',
          params,
        };
      }
      if (/^longitude .* is outside valid WGS84 range \[-180, 180\]\.$/.test(issue)) {
        return { key: 'Row position at index {{posIndex}} has an out-of-range longitude.', params };
      }
      if (/^latitude .* is outside valid WGS84 range \[-90, 90\]\.$/.test(issue)) {
        return { key: 'Row position at index {{posIndex}} has an out-of-range latitude.', params };
      }
    }

    // 1. Hole indexed errors
    const holeMatch = error.match(/^Hole\s*#(\d+):\s*(.*)$/i);
    if (holeMatch) {
      const ringIndex = holeMatch[1];
      const inner = holeMatch[2].trim();
      return this.resolveHoleInnerDescriptor(ringIndex, inner);
    }

    // 2. Exterior ring errors
    if (
      error ===
      'Exterior ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).'
    ) {
      return {
        key: 'Exterior ring requires at least 3 distinct vertices and must be closed.',
      };
    }
    if (
      error === 'Exterior ring must be closed: the first and last positions must be identical.' ||
      error === 'Exterior ring must be closed (first and last coordinates must be equal).'
    ) {
      return {
        key: 'Exterior ring must be closed: the first and last positions must be identical.',
      };
    }
    if (error === 'Exterior ring must contain at least 3 distinct vertices before closing.') {
      return {
        key: 'Exterior ring must contain at least 3 distinct vertices before closing.',
      };
    }
    if (error === 'Exterior ring must not self-intersect.') {
      return {
        key: 'Exterior ring must not self-intersect.',
      };
    }
    if (
      error === 'Exterior ring must not be empty.' ||
      error === 'Linear ring must be a non-empty array of coordinates.'
    ) {
      return { key: 'Exterior ring must not be empty.' };
    }

    const extPos2DMatch = error.match(
      /^Exterior ring position at index (\d+) must be a 2D coordinate pair \[lng, lat\]\.$/,
    );
    if (extPos2DMatch) {
      return {
        key: 'Exterior ring position at index {{posIndex}} must be a 2D coordinate pair.',
        params: { posIndex: extPos2DMatch[1] },
      };
    }

    const extPosFiniteMatch = error.match(
      /^Exterior ring position at index (\d+) contains non-finite numerical coordinates\.$/,
    );
    if (extPosFiniteMatch) {
      return {
        key: 'Exterior ring position at index {{posIndex}} contains non-finite numerical coordinates.',
        params: { posIndex: extPosFiniteMatch[1] },
      };
    }

    const extPosLngMatch = error.match(
      /^Exterior ring position at index (\d+) longitude .*? is outside valid WGS84 range \[-180, 180\]\.$/,
    );
    if (extPosLngMatch) {
      return {
        key: 'Exterior ring position at index {{posIndex}} has an out-of-range longitude.',
        params: { posIndex: extPosLngMatch[1] },
      };
    }

    const extPosLatMatch = error.match(
      /^Exterior ring position at index (\d+) latitude .*? is outside valid WGS84 range \[-90, 90\]\.$/,
    );
    if (extPosLatMatch) {
      return {
        key: 'Exterior ring position at index {{posIndex}} has an out-of-range latitude.',
        params: { posIndex: extPosLatMatch[1] },
      };
    }

    return null;
  }

  /**
   * Resolves the inner error of a Hole #N error string into a catalog descriptor.
   *
   * @param {string} ringIndex - Index of the hole.
   * @param {string} inner - Inner error message.
   * @returns {ParsedErrorDescriptor | null} Catalog key and interpolation parameters, or null if unknown.
   */
  private resolveHoleInnerDescriptor(
    ringIndex: string,
    inner: string,
  ): ParsedErrorDescriptor | null {
    if (
      inner ===
      'Hole ring must contain at least 4 positions (at least 3 distinct vertices plus closing vertex).'
    ) {
      return {
        key: 'Hole #{{ringIndex}} requires at least 3 distinct vertices and must be closed.',
        params: { ringIndex },
      };
    }
    if (
      inner === 'Hole ring must be closed: the first and last positions must be identical.' ||
      inner === 'Hole ring must be closed (first and last coordinates must be equal).'
    ) {
      return {
        key: 'Hole #{{ringIndex}} must be closed: the first and last positions must be identical.',
        params: { ringIndex },
      };
    }
    if (inner === 'Hole ring must contain at least 3 distinct vertices before closing.') {
      return {
        key: 'Hole #{{ringIndex}} must contain at least 3 distinct vertices before closing.',
        params: { ringIndex },
      };
    }
    if (inner === 'Hole ring must not self-intersect.') {
      return {
        key: 'Hole #{{ringIndex}} must not self-intersect.',
        params: { ringIndex },
      };
    }
    if (
      inner === 'Hole ring must not be empty.' ||
      inner === 'Linear ring must be a non-empty array of coordinates.'
    ) {
      return {
        key: 'Hole #{{ringIndex}} must not be empty.',
        params: { ringIndex },
      };
    }

    const holePos2DMatch = inner.match(
      /^Hole ring position at index (\d+) must be a 2D coordinate pair \[lng, lat\]\.$/,
    );
    if (holePos2DMatch) {
      return {
        key: 'Hole #{{ringIndex}} position at index {{posIndex}} must be a 2D coordinate pair.',
        params: { ringIndex, posIndex: holePos2DMatch[1] },
      };
    }

    const holePosFiniteMatch = inner.match(
      /^Hole ring position at index (\d+) contains non-finite numerical coordinates\.$/,
    );
    if (holePosFiniteMatch) {
      return {
        key: 'Hole #{{ringIndex}} position at index {{posIndex}} contains non-finite numerical coordinates.',
        params: { ringIndex, posIndex: holePosFiniteMatch[1] },
      };
    }

    const holePosLngMatch = inner.match(
      /^Hole ring position at index (\d+) longitude .*? is outside valid WGS84 range \[-180, 180\]\.$/,
    );
    if (holePosLngMatch) {
      return {
        key: 'Hole #{{ringIndex}} position at index {{posIndex}} has an out-of-range longitude.',
        params: {
          ringIndex,
          posIndex: holePosLngMatch[1],
        },
      };
    }

    const holePosLatMatch = inner.match(
      /^Hole ring position at index (\d+) latitude .*? is outside valid WGS84 range \[-90, 90\]\.$/,
    );
    if (holePosLatMatch) {
      return {
        key: 'Hole #{{ringIndex}} position at index {{posIndex}} has an out-of-range latitude.',
        params: {
          ringIndex,
          posIndex: holePosLatMatch[1],
        },
      };
    }

    return null;
  }
}
