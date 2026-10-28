import { describe, it, expect } from 'vitest';
import { SITE_IDENTITY } from './site-identity.constants';

describe('SITE_IDENTITY constant', () => {
  it('should define immutable site identity properties', () => {
    expect(SITE_IDENTITY.title).toBe('HQSCare');
    expect(SITE_IDENTITY.logo).toBe('/logos/logo-full.svg');
    expect(SITE_IDENTITY.logoShort).toBe('/logos/logo-short.svg');
    expect(SITE_IDENTITY.favicon).toBe('logos/logo-short.svg');
  });

  it('should be frozen at runtime', () => {
    expect(Object.isFrozen(SITE_IDENTITY)).toBe(true);
  });

  it('should derive logoShort and favicon consistently from the same asset path', () => {
    expect(SITE_IDENTITY.logoShort).toBe(`/${SITE_IDENTITY.favicon}`);
  });
});
