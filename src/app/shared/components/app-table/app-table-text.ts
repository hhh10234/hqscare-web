import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { PARENT_INSTANCE } from 'primeng/basecomponent';
import { ConnectedOverlayScrollHandler } from 'primeng/dom';
import { Tooltip, TooltipStyle } from 'primeng/tooltip';
import { AppTableTextSize } from './models/table.model';

/** Keeps table tooltips aligned on scroll and dismissible while focus is elsewhere. */
@Directive({
  selector: '[appTableTextTooltip]',
  providers: [
    TooltipStyle,
    { provide: Tooltip, useExisting: forwardRef(() => AppTableTextTooltip) },
    { provide: PARENT_INSTANCE, useExisting: forwardRef(() => AppTableTextTooltip) },
  ],
})
export class AppTableTextTooltip extends Tooltip {
  private readonly anchor = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private anchorScrollHandler?: ConnectedOverlayScrollHandler;
  private removeEscapeListener?: () => void;

  /** Bounds text before alignment and handles Escape before controls like tabs handle the key. */
  public override create(): void {
    super.create();
    const viewport = this.anchor.ownerDocument.defaultView;
    const viewportWidth = Math.min(
      this.anchor.ownerDocument.documentElement.clientWidth || viewport?.innerWidth || 0,
      viewport?.visualViewport?.width || Infinity,
    );
    if (viewportWidth > 0) {
      // Keep the text within the root's 50vw bound before PrimeNG measures and aligns it.
      this.renderer.setStyle(this.tooltipText, 'max-width', `min(18rem, ${viewportWidth / 2}px)`);
    }
    this.removeEscapeListener = this.renderer.listen(
      'document',
      'keydown.escape',
      (event: KeyboardEvent) => {
        const overlay: unknown = this.container;
        if (
          overlay instanceof HTMLElement &&
          overlay.isConnected &&
          overlay.style.display !== 'none'
        ) {
          event.preventDefault();
          event.stopPropagation();
          this.deactivate();
        }
      },
      {
        capture: true,
      },
    );
  }

  /** Releases the Escape listener whenever PrimeNG removes the tooltip. */
  public override remove(): void {
    this.removeEscapeListener?.();
    this.removeEscapeListener = undefined;
    super.remove();
  }

  /** Dismisses the tooltip when scrolling moves its anchor after it was positioned. */
  public override bindScrollListener(): void {
    const { left, top } = this.anchor.getBoundingClientRect();
    this.anchorScrollHandler = new ConnectedOverlayScrollHandler(this.anchor, () => {
      // Focus and hover can open the tooltip after the anchor moves but before scroll is dispatched.
      const position = this.anchor.getBoundingClientRect();
      if (position.left !== left || position.top !== top) {
        this.deactivate();
      }
    });
    this.anchorScrollHandler.bindScrollListener();
  }

  /** Releases the ancestor listeners when PrimeNG removes the tooltip. */
  public override unbindScrollListener(): void {
    this.anchorScrollHandler?.destroy();
    this.anchorScrollHandler = undefined;
  }
}

const TEXT_WIDTHS = {
  normal: 'max-w-[min(22rem,55vw)]',
  tag: 'align-middle max-w-[clamp(8rem,45vw,16rem)]',
  code: 'max-w-[min(20rem,70vw)]',
  name: 'max-w-[min(30rem,72vw)]',
  note: 'max-w-[min(36rem,75vw)]',
};

/** Displays table text within a bounded width and reveals it on overflow. */
@Component({
  selector: 'app-table-text',
  imports: [AppTableTextTooltip],
  template: `
    <span
      #label
      class="block truncate focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      data-app-table-text
      [class]="widths[size() ?? 'normal']"
      [attr.tabindex]="clipped() ? 0 : null"
      appTableTextTooltip
      [pTooltip]="value()"
      showOnEllipsis
      escape
      appendTo="body"
      tooltipEvent="both"
      tooltipPosition="top"
      [autoHide]="false"
      [hideOnEscape]="false"
      tooltipStyleClass="[overflow-wrap:anywhere]"
      >{{ value() }}</span
    >
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block min-w-0 max-w-full', '(click)': 'revealForTouch($event)' },
})
export class AppTableTextComponent {
  public readonly value = input.required<string>();
  public readonly size = input<AppTableTextSize>();

  protected readonly widths = TEXT_WIDTHS;
  protected readonly clipped = signal(false);
  private readonly label = viewChild.required<ElementRef<HTMLElement>>('label');
  private readonly tooltip = viewChild.required(AppTableTextTooltip);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterRenderEffect({
      read: () => {
        // A new value can change overflow even when the rendered box keeps the same size.
        this.value();
        this.measureOverflow();
      },
    });
    afterNextRender({
      read: () => {
        if (typeof ResizeObserver !== 'undefined') {
          const observer = new ResizeObserver(() => this.measureOverflow());
          observer.observe(this.label().nativeElement);
          destroyRef.onDestroy(() => observer.disconnect());
        }
      },
    });
  }

  /** Makes clipped plain text reachable without adding another tab stop inside a link or button. */
  private measureOverflow(): void {
    this.clipped.set(
      !this.label().nativeElement.closest('a[href], button') && this.tooltip().hasEllipsis(),
    );
  }

  /**
   * Keeps a tooltip open after PrimeNG handles the click synthesized by a tap.
   * @param event - The click bubbling from the text span.
   */
  protected revealForTouch(event: MouseEvent): void {
    const label = this.label().nativeElement;
    const tooltip = this.tooltip();
    if (
      'pointerType' in event &&
      event.pointerType === 'touch' &&
      event.target === label &&
      !label.closest('a[href], button') &&
      tooltip.hasEllipsis()
    ) {
      event.stopPropagation();
      tooltip.activate();
      tooltip.bindDocumentTouchListener();
    }
  }
}
