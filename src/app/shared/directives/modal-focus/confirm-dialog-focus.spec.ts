import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TestBed } from '@angular/core/testing';
import { ConfirmationService, ConfirmEventType } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Dialog } from 'primeng/dialog';
import { ModalFocus } from './modal-focus';

@Directive({ selector: '[appOpenEarly]' })
class OpenEarly implements OnInit {
  readonly appOpenEarly = input.required<boolean>();
  private readonly service = inject(ConfirmationService);
  private readonly opener = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;

  ngOnInit(): void {
    if (this.appOpenEarly()) {
      this.opener.focus();
      this.service.confirm({ key: 'early', target: this.opener, message: 'Early confirmation' });
    }
  }
}

@Component({
  imports: [ConfirmDialog, ModalFocus, OpenEarly],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConfirmationService],
  template: `
    <button id="confirm-opener" [appOpenEarly]="early()">Open</button>
    <p-confirmdialog
      appModalFocus
      #earlyFocus="appModalFocus"
      key="early"
      header="Confirmation"
      appendTo="body"
      [appModalFocusPt]="pt()"
      [pt]="earlyFocus.confirmPt()"
    />
    <p-confirmdialog
      appModalFocus
      #headlessFocus="appModalFocus"
      key="headless"
      appendTo="body"
      [pt]="headlessFocus.confirmPt()"
      (onHide)="hidden($event)"
    >
      <ng-template #headless let-accept="onAccept" let-reject="onReject">
        <button id="headless-reject" (click)="reject()">Reject</button>
        <button id="headless-accept" (click)="accept()">Accept</button>
      </ng-template>
    </p-confirmdialog>
  `,
})
class ConfirmFixture {
  readonly early = input(true);
  readonly disabled = input(false);
  readonly service = inject(ConfirmationService);
  readonly shown = vi.fn();
  readonly rootInstance = vi.fn<(instance: unknown) => void>();
  readonly hidden = vi.fn();
  private readonly destroyRef = inject(DestroyRef);
  private observed: Dialog | null = null;

  /** Supplies caller sections and observes the child Dialog's actual enter completion. */
  readonly pt = computed(() => ({
    root: ({ instance }: { instance: unknown }) => {
      this.rootInstance(instance);
      if (instance instanceof Dialog && instance !== this.observed) {
        this.observed = instance;
        instance.onShow.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.shown());
      }
      return { title: undefined, 'data-test-shell': 'preserved' };
    },
    content: { 'data-test-content': 'preserved' },
    pcAcceptButton: { root: { 'data-test-action': 'preserved' } },
    motion: { disabled: this.disabled() },
  }));
}

/**
 * Waits for an attached, neutral ConfirmDialog shell.
 * @returns {Promise<HTMLElement>} The focused alertdialog.
 */
async function focusedConfirm(): Promise<HTMLElement> {
  return vi.waitFor(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active.getAttribute('role') !== 'alertdialog') {
      throw new Error('Expected focus on the alertdialog shell');
    }
    expect(active.tabIndex).toBe(-1);
    return active;
  });
}

describe('ModalFocus with PrimeNG ConfirmDialog', () => {
  it.each([false, true])(
    'keeps first-render and reopened focus neutral with motion disabled=%s',
    async (disabled) => {
      const fixture = TestBed.createComponent(ConfirmFixture);
      fixture.componentRef.setInput('disabled', disabled);
      const seen: EventTarget[] = [];
      /**
       * Records focus on the real alertdialog and any of its descendants.
       * @param event - The bubbling focus event.
       */
      const collect = (event: FocusEvent) => {
        const { target } = event;
        if (target instanceof Element && target.closest('[role="alertdialog"]')) {
          seen.push(target);
        }
      };
      document.addEventListener('focusin', collect);
      try {
        fixture.detectChanges();
        const { service, rootInstance, shown } = fixture.componentInstance;
        const shell = await focusedConfirm();
        expect(rootInstance).toHaveBeenCalledWith(expect.any(Dialog));
        const dialog = rootInstance.mock.lastCall?.[0];
        expect(dialog instanceof Dialog && dialog.container()).toBe(shell);
        expect(shell.parentElement?.parentElement).toBe(document.body);
        await vi.waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
        // Observe past PrimeNG's deferred focus, including a focus that only lasts briefly.
        await new Promise<void>((resolve) => setTimeout(resolve, 175));
        expect(seen).toEqual([shell]);
        expect(shell.getAttribute('aria-modal')).toBe('true');
        expect(shell.getAttribute('data-test-shell')).toBe('preserved');
        const label = shell.getAttribute('aria-labelledby');
        expect(label && document.getElementById(label)?.textContent).toContain('Confirmation');
        expect(shell.querySelector('[data-test-content="preserved"]')).not.toBeNull();
        expect(shell.querySelectorAll('[data-p-hidden-focusable="true"]')).toHaveLength(2);

        service.close();
        await vi.waitFor(() => expect(document.activeElement?.id).toBe('confirm-opener'));
        seen.length = 0;
        const accept = vi.fn();
        service.confirm({ key: 'early', message: 'Open again', accept });
        const reopened = await focusedConfirm();
        await vi.waitFor(() => expect(shown).toHaveBeenCalledTimes(2));
        await new Promise<void>((resolve) => setTimeout(resolve, 175));
        expect(seen).toEqual([reopened]);
        const acceptButton = reopened.querySelector<HTMLButtonElement>(
          '.p-confirmdialog-accept-button',
        );
        expect(acceptButton?.getAttribute('data-test-action')).toBe('preserved');
        acceptButton?.click();
        expect(accept).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(document.activeElement?.id).toBe('confirm-opener'));
      } finally {
        document.removeEventListener('focusin', collect);
      }
    },
  );

  it('routes keyed headless actions and Escape exactly once and restores the opener', async () => {
    const fixture = TestBed.createComponent(ConfirmFixture);
    fixture.componentRef.setInput('early', false);
    fixture.detectChanges();
    const { service, shown, hidden } = fixture.componentInstance;
    const opener = document.querySelector<HTMLElement>('#confirm-opener');
    opener?.focus();
    const accept = vi.fn();
    const reject = vi.fn();
    service.confirm({ key: 'headless', accept, reject });
    const shell = await focusedConfirm();
    shell.querySelector<HTMLButtonElement>('#headless-reject')?.click();
    expect(reject).toHaveBeenCalledOnce();
    expect(hidden).toHaveBeenLastCalledWith(ConfirmEventType.REJECT);
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));

    service.confirm({ key: 'headless', accept, reject });
    const reopened = await focusedConfirm();
    reopened.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        which: 27,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(accept).not.toHaveBeenCalled();
    expect(reject).toHaveBeenCalledTimes(2);
    expect(hidden.mock.calls).toEqual([[ConfirmEventType.REJECT], [ConfirmEventType.CANCEL]]);
    expect(shown).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));

    service.confirm({ key: 'headless', accept, reject });
    const final = await focusedConfirm();
    final.querySelector<HTMLButtonElement>('#headless-accept')?.click();
    expect(accept).toHaveBeenCalledOnce();
    expect(reject).toHaveBeenCalledTimes(2);
    expect(hidden).toHaveBeenLastCalledWith(ConfirmEventType.ACCEPT);
    expect(hidden).toHaveBeenCalledTimes(3);
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('keeps the original opener when a close and new request share a render', async () => {
    const fixture = TestBed.createComponent(ConfirmFixture);
    fixture.detectChanges();
    const { service } = fixture.componentInstance;
    await focusedConfirm();
    service.close();
    const accept = vi.fn();
    service.confirm({ key: 'early', message: 'Replacement request', accept });
    await vi.waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Replacement request'),
    );
    const replacement = await focusedConfirm();
    replacement.querySelector<HTMLButtonElement>('.p-confirmdialog-accept-button')?.click();
    expect(accept).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('confirm-opener'));
  });
});
