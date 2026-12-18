const IDLE_MS = 3000;
const FADE_MS = 240;
const VISIBLE_ATTRIBUTE = 'data-app-scrollbar-visible';
const SIDEBAR_OVERFLOW_EVENT = 'app-sidebar-overflow';
const NATIVE_OVERFLOW = /^(auto|scroll|overlay)$/;
const TABLE_SCROLLPORT_SELECTOR = 'app-table .app-table-viewport';

interface ScrollbarState {
  timer?: number;
  fade?: Animation;
}

interface SidebarScrollGeometry {
  menu: HTMLElement;
  menuHeight: number;
  maximum: number;
  top: number;
  clampedTop?: number;
}

const sidebarScrollGeometry = new WeakMap<HTMLElement, SidebarScrollGeometry>();

/**
 * Reveals a sidebar scrollbar when the menu grows past the viewport and tracks native clamping.
 * @param scrollport - The native scrolling element for this menu.
 * @param menu - The element whose height follows group expansion and collapse.
 * @returns A function to stop observing this menu.
 */
export function observeSidebarScrollbar(scrollport: HTMLElement, menu: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') {
    return () => undefined;
  }

  const geometry: SidebarScrollGeometry = {
    menu,
    menuHeight: menu.getBoundingClientRect().height,
    maximum: scrollport.scrollHeight - scrollport.clientHeight,
    top: scrollport.scrollTop,
  };
  sidebarScrollGeometry.set(scrollport, geometry);
  const observer = new ResizeObserver(() => {
    const height = menu.getBoundingClientRect().height;
    const maximum = scrollport.scrollHeight - scrollport.clientHeight;
    const top = scrollport.scrollTop;
    const crossedIntoOverflow =
      geometry.menuHeight < height && geometry.maximum === 0 && maximum > 0;
    if (isSidebarScrollClamp(geometry, height, maximum, top)) {
      geometry.clampedTop = top;
    }
    geometry.maximum = maximum;
    geometry.top = top;
    geometry.menuHeight = height;

    if (crossedIntoOverflow) {
      scrollport.dispatchEvent(new Event(SIDEBAR_OVERFLOW_EVENT, { bubbles: true }));
    }
  });
  observer.observe(menu);
  observer.observe(scrollport);

  return () => {
    observer.disconnect();
    sidebarScrollGeometry.delete(scrollport);
  };
}

/**
 * Detects an upward scroll adjustment as the sidebar content or scroll range shrinks.
 * @param geometry - Last measured sidebar geometry.
 * @param menuHeight - Current menu height, including fractions of a CSS pixel.
 * @param maximum - Current vertical scroll range.
 * @param top - Current vertical scroll offset.
 * @returns Whether the offset decreased during the shrink.
 */
function isSidebarScrollClamp(
  geometry: SidebarScrollGeometry,
  menuHeight: number,
  maximum: number,
  top: number,
): boolean {
  return top < geometry.top && (menuHeight < geometry.menuHeight || maximum < geometry.maximum);
}

/**
 * Determines whether a scroll event on a sidebar represents actual scrolling or viewport clamping.
 * @param element - Sidebar scrollport delivering the scroll event.
 * @returns Whether the event should reveal the scrollbar.
 */
function shouldShowSidebarScrollbar(element: HTMLElement): boolean {
  const geometry = sidebarScrollGeometry.get(element);
  if (!geometry) {
    return true;
  }

  const maximum = element.scrollHeight - element.clientHeight;
  const top = element.scrollTop;
  const atClamp =
    top === geometry.clampedTop ||
    isSidebarScrollClamp(geometry, geometry.menu.getBoundingClientRect().height, maximum, top);
  geometry.top = top;
  // Chrome can deliver another scroll event for the same clamped offset.
  geometry.clampedTop = atClamp ? top : undefined;
  return maximum > 0 && !atClamp;
}

/**
 * Finds a scrollbar hit in either axis using the gap between the client area and the border.
 * @param element - Scrollport hit-tested by the browser.
 * @param x - Pointer X in viewport coordinates.
 * @param y - Pointer Y in viewport coordinates.
 * @returns {boolean} Whether the pointer is in an overflowing gutter.
 */
function containsGutter(element: HTMLElement, x: number, y: number): boolean {
  const { clientWidth, clientHeight, clientLeft, clientTop, offsetWidth, offsetHeight } = element;
  const overflowX = element.scrollWidth > clientWidth;
  const overflowY = element.scrollHeight > clientHeight;
  if ((!overflowX && !overflowY) || (offsetWidth <= clientWidth && offsetHeight <= clientHeight)) {
    return false;
  }

  const rect = element.getBoundingClientRect();
  if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
    return false;
  }
  const localX = ((x - rect.left) / rect.width) * offsetWidth;
  const localY = ((y - rect.top) / rect.height) * offsetHeight;
  const inClientX = localX >= clientLeft && localX < clientLeft + clientWidth;
  const inClientY = localY >= clientTop && localY < clientTop + clientHeight;
  if ((inClientX && inClientY) || (!inClientX && !inClientY)) {
    return false;
  }

  const style = getComputedStyle(element);
  const left = Number.parseFloat(style.borderLeftWidth);
  const right = offsetWidth - Number.parseFloat(style.borderRightWidth);
  const bottom = offsetHeight - Number.parseFloat(style.borderBottomWidth);
  const inVerticalGutter =
    style.direction === 'rtl'
      ? localX >= left && localX < clientLeft
      : localX >= clientLeft + clientWidth && localX < right;
  return (
    (overflowY && inClientY && inVerticalGutter && NATIVE_OVERFLOW.test(style.overflowY)) ||
    (overflowX &&
      inClientX &&
      localY >= clientTop + clientHeight &&
      localY < bottom &&
      NATIVE_OVERFLOW.test(style.overflowX))
  );
}

/**
 * Keeps native scrollbars discoverable during interaction and fades their paint when idle.
 * @param documentRef - Document containing the application and its scrollports.
 * @returns {() => void} Removes listeners and clears pending work.
 */
export function connectNativeScrollbarFade(documentRef: Document): () => void {
  const view = documentRef.defaultView;
  const scrollingElement = documentRef.scrollingElement;
  if (!view?.matchMedia || !scrollingElement) {
    return () => undefined;
  }

  const windowRef = view;
  const viewport = scrollingElement;
  const forcedColors = windowRef.matchMedia('(forced-colors: active)');
  const reducedMotion = windowRef.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const states = new Map<Element, ScrollbarState>();
  const tableGutterClamps = new WeakMap<Element, { left: number; top: number }>();
  let hovered: Element | null = null;
  let pressed: Element | null = null;

  /**
   * Clears pending idle work for a visible scrollbar.
   * @param state - State of the visible scrollbar.
   */
  function clearPending(state: ScrollbarState): void {
    windowRef.clearTimeout(state.timer);
    state.fade?.cancel();
    state.timer = undefined;
    state.fade = undefined;
  }

  /**
   * Hides the scrollbar and captures any offset clamped by removing a table gutter.
   * @param element - Scrollport whose idle phase is complete.
   * @param state - State associated with this scrollport.
   */
  function hide(element: Element, state: ScrollbarState): void {
    const table =
      element instanceof HTMLElement &&
      element.isConnected &&
      element.matches(TABLE_SCROLLPORT_SELECTOR) &&
      !forcedColors.matches
        ? element
        : null;
    const beforeLeft = table?.scrollLeft;
    const beforeTop = table?.scrollTop;

    states.delete(element);
    element.removeAttribute(VISIBLE_ATTRIBUTE);
    clearPending(state);

    if (table) {
      const { scrollLeft, scrollTop } = table;
      if (scrollLeft !== beforeLeft || scrollTop !== beforeTop) {
        tableGutterClamps.set(table, { left: scrollLeft, top: scrollTop });
      }
    }
  }

  /**
   * Consumes a pending table clamp without suppressing a scroll to a different position.
   * @param element - Scrollport delivering the scroll event.
   * @returns {boolean} Whether this event matches the position clamped during hide.
   */
  function consumeTableGutterClamp(element: HTMLElement): boolean {
    const clamp = tableGutterClamps.get(element);
    if (!clamp) {
      return false;
    }
    tableGutterClamps.delete(element);
    return element.scrollLeft === clamp.left && element.scrollTop === clamp.top;
  }

  /**
   * Restores full opacity and starts the idle interval when the pointer is no longer holding it.
   * @param element - Scrollport affected by activity or a released pointer.
   */
  function show(element: Element): void {
    if (forcedColors.matches) {
      return;
    }

    tableGutterClamps.delete(element);
    let state = states.get(element);
    if (state) {
      clearPending(state);
    } else {
      state = {};
      states.set(element, state);
      element.setAttribute(VISIBLE_ATTRIBUTE, '');
    }
    if (element === hovered || element === pressed) {
      return;
    }

    const activeState = state;
    activeState.timer = windowRef.setTimeout(() => {
      if (reducedMotion.matches || !element.isConnected || typeof element.animate !== 'function') {
        hide(element, activeState);
        return;
      }

      // Animate only the registered paint value, leaving the scrollport's own transitions intact.
      const fade = element.animate(
        [{ '--app-scrollbar-opacity': '1' }, { '--app-scrollbar-opacity': '0' }],
        { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' },
      );
      activeState.fade = fade;
      fade.onfinish = () => hide(element, activeState);
    }, IDLE_MS);
  }

  /**
   * Finds the gutter hit by the native pointer without scanning unrelated scrollports.
   * @param event - Pointer event from the browser.
   * @returns {Element | null} The hovered scrollport, if any.
   */
  function gutterAt(event: PointerEvent): Element | null {
    if (forcedColors.matches || event.pointerType === 'touch') {
      return null;
    }
    const { target, clientX: x, clientY: y } = event;
    if (target instanceof HTMLElement && target !== viewport && containsGutter(target, x, y)) {
      return target;
    }

    const { clientWidth, clientHeight } = viewport;
    const inWindow = x >= 0 && x < windowRef.innerWidth && y >= 0 && y < windowRef.innerHeight;
    const overVertical =
      x >= clientWidth && y < clientHeight && viewport.scrollHeight > clientHeight;
    const overHorizontal =
      y >= clientHeight && x < clientWidth && viewport.scrollWidth > clientWidth;
    return inWindow && (overVertical || overHorizontal) ? viewport : null;
  }

  /**
   * Transfers the hover hold and restarts idle for the scrollport the pointer left.
   * @param next - Gutter currently under the pointer, or null.
   */
  function updateHover(next: Element | null): void {
    if (next === hovered) {
      return;
    }
    const previous = hovered;
    hovered = next;
    if (previous) {
      show(previous);
    }
    if (next) {
      show(next);
    }
  }

  /**
   * Releases the drag hold after pointer up, cancellation or window blur.
   */
  function release(): void {
    const previous = pressed;
    pressed = null;
    if (previous) {
      show(previous);
    }
  }

  /**
   * Reveals the innermost scrollport for a wheel gesture, even at its scroll boundary.
   * @param event - Wheel gesture captured before the browser's default scroll.
   */
  function onWheel(event: WheelEvent): void {
    if (event.ctrlKey || forcedColors.matches) {
      return;
    }
    const horizontal = event.deltaX !== 0 || (event.shiftKey && event.deltaY !== 0);
    const vertical = !event.shiftKey && event.deltaY !== 0;

    for (const element of event.composedPath()) {
      if (!(element instanceof Element)) {
        continue;
      }
      const canScrollX = horizontal && element.scrollWidth > element.clientWidth;
      const canScrollY = vertical && element.scrollHeight > element.clientHeight;
      if (canScrollX || canScrollY) {
        const { overflowX, overflowY } = windowRef.getComputedStyle(element);
        if (
          element === viewport ||
          (canScrollX && NATIVE_OVERFLOW.test(overflowX)) ||
          (canScrollY && NATIVE_OVERFLOW.test(overflowY))
        ) {
          show(element);
          return;
        }
      }
    }
  }

  const options = { capture: true, passive: true, signal: listeners.signal };
  windowRef.addEventListener(
    'scroll',
    (event) => {
      if (event.target === documentRef) {
        show(viewport);
      } else if (
        event.target instanceof Element &&
        (!(event.target instanceof HTMLElement) ||
          (!consumeTableGutterClamp(event.target) && shouldShowSidebarScrollbar(event.target)))
      ) {
        show(event.target);
      }
    },
    options,
  );
  windowRef.addEventListener(
    SIDEBAR_OVERFLOW_EVENT,
    (event) => {
      if (event.target instanceof HTMLElement && sidebarScrollGeometry.has(event.target)) {
        show(event.target);
      }
    },
    options,
  );
  windowRef.addEventListener('wheel', onWheel, options);
  windowRef.addEventListener(
    'pointermove',
    (event) => {
      updateHover(gutterAt(event));
      if (event.buttons === 0 && pressed) {
        release();
      }
    },
    options,
  );
  windowRef.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button === 0 && event.isPrimary) {
        const gutter = gutterAt(event);
        updateHover(gutter);
        pressed = gutter;
      }
    },
    options,
  );
  windowRef.addEventListener(
    'pointerup',
    (event) => {
      if (event.button === 0 && event.isPrimary) {
        updateHover(gutterAt(event));
        release();
      }
    },
    options,
  );
  windowRef.addEventListener(
    'pointercancel',
    () => {
      updateHover(null);
      release();
    },
    options,
  );
  windowRef.addEventListener(
    'pointerout',
    (event) => {
      if (event.relatedTarget === null) {
        updateHover(null);
      }
    },
    options,
  );
  windowRef.addEventListener(
    'blur',
    () => {
      updateHover(null);
      release();
    },
    { signal: listeners.signal },
  );
  forcedColors.addEventListener(
    'change',
    () => {
      hovered = null;
      pressed = null;
      states.forEach((state, element) => hide(element, state));
    },
    { signal: listeners.signal },
  );
  reducedMotion.addEventListener(
    'change',
    () => {
      if (reducedMotion.matches) {
        states.forEach((state, element) => {
          if (state.fade) {
            hide(element, state);
          }
        });
      }
    },
    { signal: listeners.signal },
  );

  return () => {
    listeners.abort();
    states.forEach((state, element) => hide(element, state));
  };
}
