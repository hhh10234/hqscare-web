import { DefaultUrlSerializer } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { hasControlChar, sanitizeReturnUrl, validateReturnUrl } from './return-url.util';

describe('return-url.util', () => {
  describe('hasControlChar', () => {
    it('detects control characters 0-31 and 127', () => {
      expect(hasControlChar('normal string')).toBe(false);
      expect(hasControlChar('string\nwith newline')).toBe(true);
      expect(hasControlChar('string\twith tab')).toBe(true);
      expect(hasControlChar('string\x00with null')).toBe(true);
      expect(hasControlChar('string\x7fwith del')).toBe(true);
    });
  });

  describe('validateReturnUrl (20-case matrix & DefaultUrlSerializer validation)', () => {
    const serializer = new DefaultUrlSerializer();

    const cases: { input: string; expected: string; description: string }[] = [
      { input: '//evil.com', expected: '/', description: '1. scheme relative' },
      { input: '/%252F%252Fevil.com', expected: '/', description: '2. nested slash' },
      { input: '/%255Cevil.com', expected: '/', description: '3. nested backslash' },
      { input: '/%C0%AF', expected: '/', description: '4. malformed UTF-8 in path' },
      {
        input: '/demo?tab=1&sort=name#section2',
        expected: '/demo?tab=1&sort=name#section2',
        description: '5. safe query fragment',
      },
      {
        input: '/demo?filter=%2Ftest&page=2',
        expected: '/demo?filter=%2Ftest&page=2',
        description: '6. safe encoded query',
      },
      { input: '/%0Aevil', expected: '/', description: '7. encoded control char newline' },
      { input: '/%2509evil', expected: '/', description: '8. nested control char tab' },
      {
        input: '/demo?filter=a%26role%3DAdmin',
        expected: '/demo?filter=a%26role%3DAdmin',
        description: '9. query delimiter data preserved',
      },
      {
        input: '/%252525252F%252525252Fevil.com',
        expected: '/',
        description: '10. unresolved deep encoding exceeding 3 cycles',
      },
      {
        input: '/login;source=header',
        expected: '/',
        description: '11. auth route with matrix parameter',
      },
      {
        input: '/register;step=1',
        expected: '/',
        description: '12. register route with matrix parameter',
      },
      {
        input: '/demo?filter=%C0%AF',
        expected: '/',
        description: '13. malformed percent encoding in query string',
      },
      {
        input: '/(login)',
        expected: '/',
        description: '14. secondary outlet / grouped parens route bypass',
      },
      {
        input: '/(register)',
        expected: '/',
        description: '15. secondary outlet / grouped parens route bypass',
      },
      {
        input: '/auth',
        expected: '/',
        description: '16. auth prefix root',
      },
      {
        input: '/auth/login',
        expected: '/',
        description: '17. auth login subpath',
      },
      {
        input: '/auth/register',
        expected: '/',
        description: '18. auth register subpath',
      },
      {
        input: '/auth;source=header',
        expected: '/',
        description: '19. auth prefix with matrix parameter',
      },
      {
        input: '/(auth/login)',
        expected: '/',
        description: '20. grouped parens auth route bypass',
      },
    ];

    for (const testCase of cases) {
      it(`Case ${testCase.description}: validateReturnUrl("${testCase.input}") -> "${testCase.expected}"`, () => {
        const validated = validateReturnUrl(testCase.input);
        expect(validated).toBe(testCase.expected);

        // Verify DefaultUrlSerializer parsing without exception
        expect(() => {
          serializer.parse(validated);
        }).not.toThrow();
      });
    }

    it('returns "/" for non-string, null, undefined, or empty values', () => {
      expect(validateReturnUrl(null)).toBe('/');
      expect(validateReturnUrl(undefined)).toBe('/');
      expect(validateReturnUrl('')).toBe('/');
      expect(validateReturnUrl('   ')).toBe('/');
    });
  });

  describe('sanitizeReturnUrl', () => {
    it('returns null when validateReturnUrl resolves to "/"', () => {
      expect(sanitizeReturnUrl(null)).toBeNull();
      expect(sanitizeReturnUrl('//evil.com')).toBeNull();
      expect(sanitizeReturnUrl('/auth/login')).toBeNull();
      expect(sanitizeReturnUrl('/')).toBeNull();
    });

    it('returns sanitized path when valid and non-root', () => {
      expect(sanitizeReturnUrl('/demo')).toBe('/demo');
      expect(sanitizeReturnUrl('/demo?tab=1')).toBe('/demo?tab=1');
    });
  });
});
