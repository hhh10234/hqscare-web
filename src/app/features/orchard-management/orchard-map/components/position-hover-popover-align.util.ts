/** Radius in CSS pixels matching the hovered plant position marker hit-test ring. */
export const POSITION_POPOVER_ANCHOR_RADIUS_PX = 10;

/** Minimum horizontal inset in CSS pixels from viewport edges when placing the hover popover. */
export const POPOVER_VIEWPORT_EDGE_PADDING_PX = 8;

/** Minimum horizontal inset in CSS pixels inside the popover inner box before hiding its arrow. */
export const POPOVER_MIN_ARROW_INSET_PX = 16;

/**
 * Aligns a PrimeNG hover popover horizontally centered over its anchor element while clamping
 * within viewport bounds and pointing its CSS border arrow directly at the anchor center.
 *
 * @param {HTMLElement} container - PrimeNG popover overlay container element.
 * @param {HTMLElement} anchorEl - Anchor element centered on the hovered plant position marker.
 * @returns {void}
 */
export function alignHoverPopoverToAnchor(container: HTMLElement, anchorEl: HTMLElement): void {
  const containerWidth = container.offsetWidth;
  if (containerWidth <= 0) {
    return;
  }

  const anchorRect = anchorEl.getBoundingClientRect();
  const targetCenterViewportX = anchorRect.left + anchorRect.width / 2;

  const docEl = container.ownerDocument.documentElement;
  const win = container.ownerDocument.defaultView;
  const viewportWidth = docEl.clientWidth || win?.innerWidth || containerWidth;
  const scrollX = win?.scrollX ?? docEl.scrollLeft ?? 0;

  const maxViewportLeft = Math.max(
    POPOVER_VIEWPORT_EDGE_PADDING_PX,
    viewportWidth - containerWidth - POPOVER_VIEWPORT_EDGE_PADDING_PX,
  );
  const desiredViewportLeft = Math.round(
    Math.min(
      Math.max(POPOVER_VIEWPORT_EDGE_PADDING_PX, targetCenterViewportX - containerWidth / 2),
      maxViewportLeft,
    ),
  );
  container.style.left = `${desiredViewportLeft + scrollX}px`;

  const computed = win ? win.getComputedStyle(container) : null;
  const parsedLeft = computed ? Number.parseFloat(computed.borderLeftWidth) : 0;
  const borderLeft = Number.isFinite(parsedLeft) ? parsedLeft : 0;
  const parsedRight = computed ? Number.parseFloat(computed.borderRightWidth) : 0;
  const borderRight = Number.isFinite(parsedRight) ? parsedRight : 0;

  const innerWidth = containerWidth - borderLeft - borderRight;
  const arrowLeft =
    Math.round((targetCenterViewportX - (desiredViewportLeft + borderLeft)) * 10) / 10;

  if (
    arrowLeft >= POPOVER_MIN_ARROW_INSET_PX &&
    arrowLeft <= innerWidth - POPOVER_MIN_ARROW_INSET_PX
  ) {
    container.removeAttribute('data-arrow-hidden');
    container.style.setProperty('--p-popover-arrow-offset', '0px');
    container.style.setProperty('--p-popover-arrow-left', `${arrowLeft}px`);
    const originY = container.classList.contains('p-popover-flipped') ? '100%' : '0%';
    container.style.transformOrigin = `${Math.round(arrowLeft)}px ${originY}`;
  } else {
    container.setAttribute('data-arrow-hidden', 'true');
  }
}
