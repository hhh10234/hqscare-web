import { beforeEach } from 'vitest';

/**
 * Supplies the static media-query API missing from jsdom for browser components.
 * Tests for responsive or theme changes can replace it with their own eventful mock.
 * @param query - CSS media query requested by the component.
 * @returns {MediaQueryList} A non-matching media query with the standard listener methods.
 */
function createMediaQueryList(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  };
}

beforeEach(() => {
  // A plain function survives resetAllMocks; each test can still spy on or replace it.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: createMediaQueryList,
  });
});
