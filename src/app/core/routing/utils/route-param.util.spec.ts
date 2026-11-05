import { buildOrchardUrl, isValidUuid, parseOrchardId, UUID_REGEX } from './route-param.util';

describe('RouteParamUtil', () => {
  const validUuidV4 = 'a1b2c3d4-e5f6-4a1b-8c2d-1234567890ab';
  const validUuidUppercase = 'A1B2C3D4-E5F6-4A1B-8C2D-1234567890AB';
  const validUuidV1 = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

  describe('UUID_REGEX & isValidUuid', () => {
    it('should validate valid UUIDs across case variants and versions', () => {
      expect(UUID_REGEX.test(validUuidV4)).toBe(true);
      expect(UUID_REGEX.test(validUuidUppercase)).toBe(true);
      expect(UUID_REGEX.test(validUuidV1)).toBe(true);

      expect(isValidUuid(validUuidV4)).toBe(true);
      expect(isValidUuid(validUuidUppercase)).toBe(true);
      expect(isValidUuid(validUuidV1)).toBe(true);
    });

    it('should reject non-UUID values, empty strings, and malformed formats', () => {
      expect(isValidUuid('')).toBe(false);
      expect(isValidUuid('   ')).toBe(false);
      expect(isValidUuid(null)).toBe(false);
      expect(isValidUuid(undefined)).toBe(false);
      expect(isValidUuid(12345)).toBe(false);
      expect(isValidUuid({})).toBe(false);
      expect(isValidUuid('not-a-uuid')).toBe(false);
      expect(isValidUuid('a1b2c3d4-e5f6-4a1b-8c2d')).toBe(false); // too short
      expect(isValidUuid('a1b2c3d4-e5f6-4a1b-8c2d-1234567890ab-extra')).toBe(false); // too long
      expect(isValidUuid('g1b2c3d4-e5f6-4a1b-8c2d-1234567890ab')).toBe(false); // invalid hex char 'g'
    });
  });

  describe('parseOrchardId', () => {
    it('should parse and trim valid UUID parameter', () => {
      expect(parseOrchardId(validUuidV4)).toBe(validUuidV4);
      expect(parseOrchardId(`  ${validUuidV4}  `)).toBe(validUuidV4);
    });

    it('should throw when param is missing, null, undefined, or empty', () => {
      expect(() => parseOrchardId(null)).toThrow('Missing or empty orchardId route parameter.');
      expect(() => parseOrchardId(undefined)).toThrow(
        'Missing or empty orchardId route parameter.',
      );
      expect(() => parseOrchardId('')).toThrow('Missing or empty orchardId route parameter.');
      expect(() => parseOrchardId('   ')).toThrow('Missing or empty orchardId route parameter.');
    });

    it('should throw with path traversal error when param contains path separators or dot-dot', () => {
      expect(() => parseOrchardId(`${validUuidV4}/subpath`)).toThrow(
        'Path traversal sequence detected in orchardId.',
      );
      expect(() => parseOrchardId(`../${validUuidV4}`)).toThrow(
        'Path traversal sequence detected in orchardId.',
      );
      expect(() => parseOrchardId(`${validUuidV4}\\subpath`)).toThrow(
        'Path traversal sequence detected in orchardId.',
      );
    });

    it('should throw when param contains query or fragment delimiters', () => {
      expect(() => parseOrchardId(`${validUuidV4}?tab=zones`)).toThrow(
        'Query string or fragment delimiter detected in orchardId.',
      );
      expect(() => parseOrchardId(`${validUuidV4}#section`)).toThrow(
        'Query string or fragment delimiter detected in orchardId.',
      );
    });

    it('should throw invalid format error when param is not a valid UUID', () => {
      expect(() => parseOrchardId('orchard-123')).toThrow(
        'Invalid orchardId format: "orchard-123" is not a valid UUID.',
      );
    });
  });

  describe('buildOrchardUrl', () => {
    const boundaryTemplate = '/orchards/:orchardId/boundary';
    const zonesTemplate = '/orchards/:orchardId/zones';

    it('should substitute :orchardId with validated UUID in route template', () => {
      const url = buildOrchardUrl(boundaryTemplate, validUuidV4);
      expect(url).toBe(`/orchards/${validUuidV4}/boundary`);

      const zonesUrl = buildOrchardUrl(zonesTemplate, validUuidV4);
      expect(zonesUrl).toBe(`/orchards/${validUuidV4}/zones`);
    });

    it('should throw when template is empty or not containing :orchardId', () => {
      expect(() => buildOrchardUrl('', validUuidV4)).toThrow(
        'routeTemplate must be a non-empty string.',
      );
      expect(() => buildOrchardUrl('/home', validUuidV4)).toThrow(
        'Route template "/home" does not contain the ":orchardId" placeholder.',
      );
    });

    it('should propagate parseOrchardId errors when orchardId is invalid', () => {
      expect(() => buildOrchardUrl(boundaryTemplate, 'invalid-id')).toThrow(
        'Invalid orchardId format: "invalid-id" is not a valid UUID.',
      );
      expect(() => buildOrchardUrl(boundaryTemplate, '')).toThrow(
        'Missing or empty orchardId route parameter.',
      );
    });
  });
});
