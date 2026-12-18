import { DestroyRef, Directive, ElementRef, inject, Renderer2 } from '@angular/core';
import { Tooltip } from 'primeng/tooltip';

@Directive({
  selector: 'a[pTooltip][appCropNavigationTooltip]',
  host: {
    '(pointerenter)': 'onPointerEnter($event)',
    '(pointerleave)': 'hide()',
    '(pointerdown)': 'onPointerDown($event)',
    '(click)': 'hide()',
  },
})
export class CropNavigationTooltip {
  private readonly link = inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement;
  private readonly tooltip = inject(Tooltip, { self: true });
  private pressedWithTouch = false;

  constructor() {
    const unlisten = inject(Renderer2).listen(
      this.link,
      'focus',
      (event: FocusEvent) => {
        // Keep a tap's compatibility focus from opening the overlay before navigation.
        if (this.pressedWithTouch && !this.link.matches(':focus-visible')) {
          event.stopImmediatePropagation();
        }
      },
      { capture: true },
    );
    inject(DestroyRef).onDestroy(unlisten);
  }

  /**
   * Opens the tooltip on genuine mouse hover.
   * @param event - Pointer event for entry into the link.
   * @returns {void}
   */
  protected onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'mouse') {
      this.pressedWithTouch = false;
      this.tooltip.activate();
    }
  }

  /**
   * Closes the overlay before a direct touch or pen press can activate the link.
   * @param event - Pointer press on the link.
   * @returns {void}
   */
  protected onPointerDown(event: PointerEvent): void {
    this.pressedWithTouch = event.pointerType === 'touch' || event.pointerType === 'pen';
    if (this.pressedWithTouch) {
      this.hide();
    }
  }

  /**
   * Dismisses the tooltip at the end of hover or on link activation.
   * @returns {void}
   */
  protected hide(): void {
    this.tooltip.deactivate();
  }
}
