import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectNativeScrollbarFade } from './native-scrollbar-fade';

const visibleAttribute = 'data-app-scrollbar-visible';
const idleMs = 3000;

describe('native table scrollbar idle clamp', () => {
  let fixture: HTMLElement;
  let disconnect: () => void;
  let originalScrollingElement: PropertyDescriptor | undefined;
  let forcedColors: EventTarget & { matches: boolean };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    originalScrollingElement = Object.getOwnPropertyDescriptor(document, 'scrollingElement');
    Object.defineProperty(document, 'scrollingElement', {
      configurable: true,
      value: document.documentElement,
    });
    forcedColors = Object.assign(new EventTarget(), { matches: false });
    const reducedMotion = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal('matchMedia', (query: string) =>
      query === '(forced-colors: active)' ? forcedColors : reducedMotion,
    );
    fixture = document.createElement('div');
    document.body.append(fixture);
    disconnect = connectNativeScrollbarFade(document);
  });

  afterEach(() => {
    disconnect();
    fixture.remove();
    if (originalScrollingElement) {
      Object.defineProperty(document, 'scrollingElement', originalScrollingElement);
    } else {
      Reflect.deleteProperty(document, 'scrollingElement');
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /**
   * Creates a scrollport and models the synchronous native clamp when a gutter is removed.
   * @param hostName - Host that distinguishes app-table from other scrollports.
   * @param maxLeft - Maximum horizontal offset after the gutter is removed.
   * @param maxTop - Maximum vertical offset after the gutter is removed.
   * @returns {HTMLDivElement} The scrollport used to dispatch the subsequent scroll event.
   */
  function createScrollport(hostName: 'app-table' | 'div', maxLeft: number, maxTop: number) {
    const host = document.createElement(hostName);
    const scrollport = document.createElement('div');
    scrollport.className = 'app-table-viewport';
    host.append(scrollport);
    fixture.append(host);

    const removeAttribute = scrollport.removeAttribute.bind(scrollport);
    vi.spyOn(scrollport, 'removeAttribute').mockImplementation((name) => {
      const removesGutter = name === visibleAttribute && scrollport.hasAttribute(name);
      removeAttribute(name);
      if (removesGutter) {
        scrollport.scrollLeft = Math.min(scrollport.scrollLeft, maxLeft);
        scrollport.scrollTop = Math.min(scrollport.scrollTop, maxTop);
      }
    });

    return scrollport;
  }

  it.each([
    { axis: 'X', left: 177, top: 0, maxLeft: 170, maxTop: 0 },
    { axis: 'Y', left: 0, top: 1130, maxLeft: 0, maxTop: 1123 },
    { axis: 'XY', left: 177, top: 1130, maxLeft: 170, maxTop: 1123 },
  ])(
    'keeps the table hidden after a gutter clamp on $axis and reveals the next scroll',
    (sample) => {
      const table = createScrollport('app-table', sample.maxLeft, sample.maxTop);
      table.scrollLeft = sample.left;
      table.scrollTop = sample.top;
      table.dispatchEvent(new Event('scroll'));
      expect(table.hasAttribute(visibleAttribute)).toBe(true);

      vi.advanceTimersByTime(idleMs);
      expect(table.hasAttribute(visibleAttribute)).toBe(false);
      expect([table.scrollLeft, table.scrollTop]).toEqual([sample.maxLeft, sample.maxTop]);

      table.dispatchEvent(new Event('scroll'));
      expect(table.hasAttribute(visibleAttribute)).toBe(false);

      table.scrollLeft = Math.max(0, sample.maxLeft - 10);
      table.scrollTop = Math.max(0, sample.maxTop - 10);
      table.dispatchEvent(new Event('scroll'));
      expect(table.hasAttribute(visibleAttribute)).toBe(true);
    },
  );

  it('reveals an actual scroll that changes the position before the queued clamp event is delivered', () => {
    const table = createScrollport('app-table', 170, 1123);
    table.scrollLeft = 177;
    table.scrollTop = 1130;
    table.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(idleMs);

    table.scrollTop = 1110;
    table.dispatchEvent(new Event('scroll'));
    expect(table.hasAttribute(visibleAttribute)).toBe(true);
  });

  it('keeps listening when a table hides without clamping', () => {
    const table = createScrollport('app-table', 170, 1123);
    table.scrollTop = 400;
    table.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(idleMs);

    table.dispatchEvent(new Event('scroll'));
    expect(table.hasAttribute(visibleAttribute)).toBe(true);
  });

  it('keeps the existing behavior of scrollports outside app-table', () => {
    const scrollport = createScrollport('div', 170, 1123);
    scrollport.scrollLeft = 177;
    scrollport.scrollTop = 1130;
    scrollport.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(idleMs);

    scrollport.dispatchEvent(new Event('scroll'));
    expect(scrollport.hasAttribute(visibleAttribute)).toBe(true);
  });

  it('leaves visibility under native control in forced colors', () => {
    const table = createScrollport('app-table', 170, 1123);
    table.dispatchEvent(new Event('scroll'));
    expect(table.hasAttribute(visibleAttribute)).toBe(true);

    forcedColors.matches = true;
    forcedColors.dispatchEvent(new Event('change'));
    table.dispatchEvent(new Event('scroll'));
    expect(table.hasAttribute(visibleAttribute)).toBe(false);
  });
});
