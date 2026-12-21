import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from 'primeng/dialog';
import { Drawer } from 'primeng/drawer';
import { ModalFocus } from './modal-focus';

@Component({
  imports: [Dialog, Drawer, ModalFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showOpener()) {
      <button id="opener">Open</button>
    }
    <button id="fallback" #fallback>Fallback</button>
    <p-drawer
      [appModalFocus]="drawer()"
      [modal]="modalDrawer()"
      [(visible)]="drawer"
      [appModalFocusFallback]="fallback"
      appendTo="body"
      [motionOptions]="motion"
      [showCloseIcon]="false"
      [closeOnEscape]="drawerEscape()"
    >
      <button id="drawer-action">Drawer action</button>
    </p-drawer>
    @if (showDialog()) {
      <p-dialog
        [appModalFocus]="dialog()"
        [modal]="true"
        [(visible)]="dialog"
        [appModalFocusFallback]="fallback"
        [focusOnShow]="false"
        [closable]="closable()"
        [motionOptions]="motion"
        [maskMotionOptions]="motion"
        appendTo="body"
      >
        @if (ready()) {
          <input id="field" />
          <input id="last" type="button" value="Last" />
        }
      </p-dialog>
    }
  `,
})
class ModalFixture {
  readonly showOpener = signal(true);
  readonly showDialog = signal(true);
  readonly modalDrawer = signal(true);
  readonly drawer = signal(false);
  readonly dialog = signal(false);
  readonly ready = signal(false);
  readonly closable = signal(false);
  readonly drawerEscape = signal(true);
  readonly motion = { disabled: true };
}

/**
 * Mounts a real Drawer and Dialog with their PrimeNG focus traps.
 * @returns {ComponentFixture<ModalFixture>} The mounted fixture.
 */
function mount() {
  const fixture = TestBed.createComponent(ModalFixture);
  fixture.detectChanges();
  return fixture;
}

/**
 * Waits for the real overlay shell to receive focus.
 * @param selector - Selector for the rendered overlay shell.
 * @returns {Promise<HTMLElement>} The focused shell.
 */
async function focusedShell(selector: string): Promise<HTMLElement> {
  return vi.waitFor(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.matches(selector)) {
      throw new Error(`Expected focus on ${selector}`);
    }
    expect(active.tabIndex).toBe(-1);
    expect(
      selector === '.p-drawer' ? active.parentElement : active.parentElement?.parentElement,
    ).toBe(document.body);
    return active;
  });
}

describe('ModalFocus with PrimeNG Dialog and Drawer', () => {
  it('focuses a moved Dialog once per opening and keeps focus across async content', async () => {
    const fixture = mount();
    const { dialog, ready } = fixture.componentInstance;
    const opener = document.querySelector<HTMLElement>('#opener');
    opener?.focus();
    dialog.set(true);
    const shell = await focusedShell('.p-dialog');
    const emptyTab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true });
    shell.dispatchEvent(emptyTab);
    expect(emptyTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(shell);

    ready.set(true);
    await fixture.whenStable();
    expect(document.activeElement).toBe(shell);
    const field = shell.querySelector<HTMLElement>('#field');
    const last = shell.querySelector<HTMLElement>('#last');
    if (!field || !last) {
      throw new Error('Expected Dialog controls');
    }
    // jsdom needs layout data for the native tabbable check.
    const rect = new DOMRect(0, 0, 20, 20);
    const rects = Object.assign([rect], { item: () => rect });
    vi.spyOn(field, 'getClientRects').mockReturnValue(rects);
    vi.spyOn(last, 'getClientRects').mockReturnValue(rects);
    shell.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(field);
    shell.focus();
    shell.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(last);
    const sentinels = shell.querySelectorAll<HTMLElement>('[data-p-hidden-focusable="true"]');
    expect(sentinels).toHaveLength(2);
    // Simulate reaching PrimeNG's sentinels from the boundary controls.
    // Both controls are inputs because jsdom can reorder PrimeNG's combined selector by tag.
    for (const sentinel of sentinels) {
      expect(getComputedStyle(sentinel).display).not.toBe('none');
      expect(getComputedStyle(sentinel).visibility).not.toBe('hidden');
    }
    sentinels[1]?.focus();
    expect(document.activeElement).toBe(field);
    sentinels[0]?.focus();
    expect(document.activeElement).toBe(last);
    await fixture.whenStable();
    expect(document.activeElement).toBe(last);

    dialog.set(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
    dialog.set(true);
    await focusedShell('.p-dialog');
  });

  it('returns a nested Dialog to its Drawer and the Drawer to its fallback', async () => {
    const fixture = mount();
    const { closable, dialog, drawer, drawerEscape, showOpener } = fixture.componentInstance;
    closable.set(true);
    // Nested Drawer owners control dismissal because PrimeNG binds a document Escape listener.
    drawerEscape.set(false);
    document.querySelector<HTMLElement>('#opener')?.focus();
    drawer.set(true);
    const shell = await focusedShell('.p-drawer');
    const action = shell.querySelector<HTMLElement>('#drawer-action');
    expect(shell.querySelectorAll('[data-p-hidden-focusable="true"]')).toHaveLength(2);
    action?.focus();
    dialog.set(true);
    const child = await focusedShell('.p-dialog');
    child.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', which: 27, bubbles: true }),
    );
    await vi.waitFor(() => expect(document.activeElement).toBe(action));
    expect(dialog()).toBe(false);
    expect(drawer()).toBe(true);
    showOpener.set(false);
    drawer.set(false);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('fallback'));
    drawerEscape.set(true);
    drawer.set(true);
    const reopened = await focusedShell('.p-drawer');
    reopened.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', which: 27, bubbles: true }),
    );
    expect(drawer()).toBe(false);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('fallback'));
  });

  it('leaves nonmodal Drawer focus and independent user focus alone', async () => {
    const fixture = mount();
    const { dialog, drawer, modalDrawer } = fixture.componentInstance;
    const opener = document.querySelector<HTMLElement>('#opener');
    opener?.focus();
    modalDrawer.set(false);
    drawer.set(true);
    await vi.waitFor(() => expect(document.querySelector('.p-drawer')).not.toBeNull());
    expect(document.activeElement).toBe(opener);
    dialog.set(true);
    await focusedShell('.p-dialog');
    const fallback = document.querySelector<HTMLElement>('#fallback');
    fallback?.focus();
    dialog.set(false);
    await vi.waitFor(() => expect(document.querySelector('.p-dialog')).toBeNull());
    expect(document.activeElement).toBe(fallback);
  });

  it('restores after destroying an open host and starts fresh when it is recreated', async () => {
    const fixture = mount();
    const { dialog, drawer, showDialog } = fixture.componentInstance;
    const opener = document.querySelector<HTMLElement>('#opener');
    opener?.focus();
    dialog.set(true);
    const previous = await focusedShell('.p-dialog');
    showDialog.set(false);
    await vi.waitFor(() => {
      expect(previous.isConnected).toBe(false);
      expect(document.activeElement).toBe(opener);
    });
    drawer.set(true);
    const parent = await focusedShell('.p-drawer');
    showDialog.set(true);
    const replacement = await focusedShell('.p-dialog');
    expect(replacement).not.toBe(previous);
    dialog.set(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(parent));
  });
});
