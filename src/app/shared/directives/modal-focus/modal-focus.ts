import { DOCUMENT } from '@angular/common';
import {
  afterEveryRender,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  DestroyRef,
  Directive,
  type DoCheck,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  Renderer2,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { CommonPassThrough, PassThroughContext } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { Drawer } from 'primeng/drawer';
import type { ConfirmDialogPassThroughOptions } from 'primeng/types/confirmdialog';
import type { DialogPassThroughOptions } from 'primeng/types/dialog';

type ConfirmFocusPt = ConfirmDialogPassThroughOptions &
  Pick<DialogPassThroughOptions, 'motion'> &
  CommonPassThrough;

interface FocusSession {
  activeAtOpen: Element | null;
  opener: HTMLElement | null;
  root: HTMLElement | null;
  stopListening?: () => void;
}

interface ModalStack {
  order: number;
  open: Set<FocusSession>;
}

interface ClosingSession {
  session: FocusSession;
  order: number;
}

const modalStacks = new WeakMap<Document, ModalStack>();
const tabbableSelector =
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [contenteditable], [tabindex]';

@Directive({ selector: '[appModalFocus]', exportAs: 'appModalFocus' })
export class ModalFocus implements DoCheck {
  readonly appModalFocus = input(false, { transform: booleanAttribute });
  readonly appModalFocusPt = input<ConfirmFocusPt | null>();
  readonly appModalFocusRestore = input(true);
  readonly appModalFocusFallback = input<HTMLElement | null>(null);

  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly environment = inject(EnvironmentInjector);
  private readonly dialog = inject(Dialog, { self: true, optional: true });
  private readonly drawer = inject(Drawer, { self: true, optional: true });
  private readonly confirm = inject(ConfirmDialog, { self: true, optional: true });
  private readonly drawerRoot = signal<HTMLElement | null>(null);
  private readonly session = signal<FocusSession | null>(null);
  private readonly stack = modalStacks.get(this.document) ?? {
    order: 0,
    open: new Set<FocusSession>(),
  };
  private confirmDialog: Dialog | null = null;
  private closing: ClosingSession | null = null;

  /**
   * Composes the caller's PT sections with the inner Dialog's root callback.
   */
  readonly confirmPt = computed(() => {
    const pt = this.appModalFocusPt();
    return {
      ...pt,
      root: (context: PassThroughContext) => {
        if (context.instance instanceof Dialog) {
          context.instance.focusOnShow = false;
          // PrimeNG calls this while rendering. Read the instance after that render.
          this.confirmDialog = context.instance;
        }
        return (typeof pt?.root === 'function' ? pt.root(context) : pt?.root) ?? {};
      },
    };
  });

  constructor() {
    modalStacks.set(this.document, this.stack);
    this.drawer?.onShow.pipe(takeUntilDestroyed()).subscribe(() => {
      this.drawerRoot.set(this.drawer?.container ?? null);
    });
    this.confirm?.onHide.pipe(takeUntilDestroyed()).subscribe(() => this.endSession());
    if (!this.confirm) {
      afterRenderEffect({ mixedReadWrite: () => this.focusShell() });
    }
    afterEveryRender({
      mixedReadWrite: () => {
        if (this.confirm) {
          this.focusShell();
        }
        if (this.closing && this.restore(this.closing)) {
          this.closing = null;
        }
      },
    });
    inject(DestroyRef).onDestroy(() => {
      this.endSession();
      const closing = this.closing;
      this.closing = null;
      this.confirmDialog = null;
      if (closing) {
        afterNextRender(
          { mixedReadWrite: () => this.restore(closing) },
          { injector: this.environment },
        );
      }
    });
  }

  ngDoCheck(): void {
    const open = this.confirm
      ? this.confirm.modal && this.confirm.visible === true
      : this.appModalFocus() && (this.dialog?.modal ?? this.drawer?.modal ?? true);
    if (!open) {
      this.endSession();
      return;
    }
    if (this.session()) {
      return;
    }
    const activeAtOpen = this.document.activeElement;
    const target: unknown = this.confirm?.confirmation?.target;
    const opener = target instanceof HTMLElement ? target : activeAtOpen;
    const closing = this.closing?.session;
    const session: FocusSession = {
      activeAtOpen,
      opener: closing?.root?.contains(opener)
        ? closing.opener
        : opener instanceof HTMLElement && opener !== this.document.body
          ? opener
          : null,
      root: null,
    };
    this.stack.order++;
    this.closing = null;
    this.stack.open.add(session);
    this.session.set(session);
  }

  /** Releases this opening and waits for the shell to leave before restoring focus. */
  private endSession(): void {
    const session = this.session();
    if (session) {
      const wasTop = this.top() === session;
      this.stack.open.delete(session);
      this.session.set(null);
      session.stopListening?.();
      if (wasTop && session.root && this.appModalFocusRestore()) {
        this.closing = { session, order: this.stack.order };
      }
    }
  }

  /** Focuses the connected shell once while this opening still owns initial focus. */
  private focusShell(): void {
    const session = this.session();
    if (!session || session.root) {
      return;
    }
    const dialog = this.dialog ?? this.confirmDialog;
    const root = dialog
      ? dialog.container()
      : this.drawer
        ? this.drawerRoot()
        : this.confirm
          ? null
          : this.host.nativeElement;
    if (
      !root?.isConnected ||
      (dialog && !dialog.visible) ||
      (this.drawer && (!this.drawer.visible || root !== this.drawer.container))
    ) {
      return;
    }
    session.root = root;
    this.renderer.setAttribute(root, 'tabindex', '-1');
    if (dialog?.focusTrap ?? true) {
      session.stopListening = this.renderer.listen(root, 'keydown', (event: KeyboardEvent) => {
        if (
          event.key === 'Tab' &&
          !event.defaultPrevented &&
          event.target === root &&
          this.top() === session
        ) {
          this.enterTrap(root, event);
        }
      });
    }
    const active = this.document.activeElement;
    if (
      this.top() === session &&
      (active === session.activeAtOpen ||
        (active === this.document.body && !session.activeAtOpen?.isConnected))
    ) {
      root.focus({ preventScroll: true });
    }
  }

  /**
   * Moves into the existing trap from the shell, or holds focus while it has no controls.
   * @param root - The shell currently holding focus.
   * @param event - The Tab key event originating at the shell.
   */
  private enterTrap(root: HTMLElement, event: KeyboardEvent): void {
    const candidates = [...root.querySelectorAll<HTMLElement>(tabbableSelector)]
      .filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled, [data-p-hidden-focusable="true"]') &&
          !element.closest('[hidden], [inert]') &&
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility === 'visible',
      )
      .sort((first, second) => (first.tabIndex || Infinity) - (second.tabIndex || Infinity));
    event.preventDefault();
    (event.shiftKey ? candidates.at(-1) : candidates[0])?.focus();
  }

  /**
   * Restores focus when the old shell has left and no newer interaction owns it.
   * @param closing - The closing session and the opening order at close.
   * @returns {boolean} Whether the pending restoration is settled.
   */
  private restore(closing: ClosingSession): boolean {
    const { session, order } = closing;
    const root = session.root;
    if (!root || this.stack.order !== order) {
      return true;
    }
    if (root.isConnected && !root.hidden && getComputedStyle(root).display !== 'none') {
      return false;
    }
    const active = this.document.activeElement;
    if (active !== this.document.body && active !== null && !root.contains(active)) {
      return true;
    }
    const parent = this.top()?.root;
    for (const target of [session.opener, this.appModalFocusFallback(), parent]) {
      if (
        target?.isConnected &&
        (!parent || parent.contains(target)) &&
        !target.matches(':disabled') &&
        !target.closest('[hidden], [inert]')
      ) {
        target.focus({ preventScroll: true });
        if (this.document.activeElement === target) {
          break;
        }
      }
    }
    return true;
  }

  /**
   * Finds the most recently opened modal that still owns a session.
   * @returns {FocusSession | undefined} The top modal's opening, if any.
   */
  private top(): FocusSession | undefined {
    return [...this.stack.open].at(-1);
  }
}
