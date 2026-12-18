import {
  POPOVER_MIN_ARROW_INSET_PX,
  POPOVER_VIEWPORT_EDGE_PADDING_PX,
  POSITION_POPOVER_ANCHOR_RADIUS_PX,
  alignHoverPopoverToAnchor,
} from './position-hover-popover-align.util';

/** Builds a complete DOMRect object for bounding-client measurements in jsdom tests. */
function createDomRect(left: number, width: number, top = 200, height = 20): DOMRect {
  return {
    x: left,
    y: top,
    width,
    height,
    top,
    right: left + width,
    bottom: top + height,
    left,
    toJSON: () => ({ x: left, y: top, width, height }),
  };
}

describe('alignHoverPopoverToAnchor', () => {
  let container: HTMLDivElement;
  let anchorEl: HTMLDivElement;
  let originalClientWidthDescriptor: PropertyDescriptor | undefined;
  let originalScrollXDescriptor: PropertyDescriptor | undefined;

  /** Configures mocked viewport clientWidth and horizontal scroll offset on the active document/window. */
  function mockViewport(viewportWidth: number, scrollX = 0): void {
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      get: () => viewportWidth,
    });
    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => scrollX,
    });
  }

  /** Configures mocked offsetWidth and border widths on the popover container element. */
  function mockPopoverBox(offsetWidth: number, borderWidthPx = 1): void {
    Object.defineProperty(container, 'offsetWidth', {
      configurable: true,
      get: () => offsetWidth,
    });
    container.style.borderStyle = 'solid';
    container.style.borderLeftWidth = `${borderWidthPx}px`;
    container.style.borderRightWidth = `${borderWidthPx}px`;
  }

  beforeEach(() => {
    originalClientWidthDescriptor = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'clientWidth',
    );
    originalScrollXDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollX');

    container = document.createElement('div');
    anchorEl = document.createElement('div');
    document.body.appendChild(container);
    document.body.appendChild(anchorEl);
    mockViewport(800, 0);
  });

  afterEach(() => {
    container.remove();
    anchorEl.remove();

    if (originalClientWidthDescriptor) {
      Object.defineProperty(document.documentElement, 'clientWidth', originalClientWidthDescriptor);
    }
    if (originalScrollXDescriptor) {
      Object.defineProperty(window, 'scrollX', originalScrollXDescriptor);
    }
    vi.restoreAllMocks();
  });

  it('exposes expected anchor radius and inset constants', () => {
    expect(POSITION_POPOVER_ANCHOR_RADIUS_PX).toBe(10);
    expect(POPOVER_VIEWPORT_EDGE_PADDING_PX).toBe(8);
    expect(POPOVER_MIN_ARROW_INSET_PX).toBe(16);
  });

  it('centers the popover horizontally and points the arrow apex directly at the marker center', () => {
    mockPopoverBox(240, 1);
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(340, 20));

    alignHoverPopoverToAnchor(container, anchorEl);

    expect(container.style.left).toBe('230px');
    expect(container.style.getPropertyValue('--p-popover-arrow-offset')).toBe('0px');
    expect(container.style.getPropertyValue('--p-popover-arrow-left')).toBe('119px');
    expect(container.getAttribute('data-arrow-hidden')).toBeNull();
    expect(container.style.transformOrigin).toBe('119px 0%');
  });

  it('clamps near the left viewport edge while keeping the arrow aligned to the marker center', () => {
    mockPopoverBox(240, 1);
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(30, 20));

    alignHoverPopoverToAnchor(container, anchorEl);

    expect(container.style.left).toBe('8px');
    expect(container.style.getPropertyValue('--p-popover-arrow-offset')).toBe('0px');
    expect(container.style.getPropertyValue('--p-popover-arrow-left')).toBe('31px');
    expect(container.getAttribute('data-arrow-hidden')).toBeNull();
    expect(container.style.transformOrigin).toBe('31px 0%');
  });

  it('clamps near the right viewport edge while keeping the arrow aligned to the marker center', () => {
    mockPopoverBox(240, 1);
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(750, 20));

    alignHoverPopoverToAnchor(container, anchorEl);

    expect(container.style.left).toBe('552px');
    expect(container.style.getPropertyValue('--p-popover-arrow-offset')).toBe('0px');
    expect(container.style.getPropertyValue('--p-popover-arrow-left')).toBe('207px');
    expect(container.getAttribute('data-arrow-hidden')).toBeNull();
    expect(container.style.transformOrigin).toBe('207px 0%');
  });

  it('hides the arrow near extreme left/right viewport edges and restores it when back inside bounds', () => {
    mockPopoverBox(240, 1);
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(5, 20));

    alignHoverPopoverToAnchor(container, anchorEl);
    expect(container.getAttribute('data-arrow-hidden')).toBe('true');

    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(775, 20));
    alignHoverPopoverToAnchor(container, anchorEl);
    expect(container.getAttribute('data-arrow-hidden')).toBe('true');

    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(340, 20));
    alignHoverPopoverToAnchor(container, anchorEl);
    expect(container.getAttribute('data-arrow-hidden')).toBeNull();
    expect(container.style.getPropertyValue('--p-popover-arrow-left')).toBe('119px');
  });

  it('accounts for horizontal scroll offset and uses 100% Y transformOrigin when flipped above', () => {
    mockViewport(800, 100);
    mockPopoverBox(240, 1);
    container.classList.add('p-popover-flipped');
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(340, 20));

    alignHoverPopoverToAnchor(container, anchorEl);

    expect(container.style.left).toBe('330px');
    expect(container.style.transformOrigin).toBe('119px 100%');
  });

  it('no-ops cleanly when container layout width is unavailable (e.g. unmeasured DOM)', () => {
    mockPopoverBox(0, 1);
    container.style.left = '99px';
    vi.spyOn(anchorEl, 'getBoundingClientRect').mockReturnValue(createDomRect(340, 20));

    alignHoverPopoverToAnchor(container, anchorEl);

    expect(container.style.left).toBe('99px');
    expect(container.getAttribute('data-arrow-hidden')).toBeNull();
  });
});
