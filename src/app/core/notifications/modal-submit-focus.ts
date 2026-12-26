import { afterNextRender, DestroyRef, Injector } from '@angular/core';

interface ModalSubmitFocus {
  readonly restore: (owns: () => boolean) => void;
  readonly finish: () => void;
}

/**
 * Tracks focus on a modal's native submit button across a write that disables it.
 * @param host - Element wrapping this form's submit button.
 * @param injector - Component injector governing the lifetime of the write and render callback.
 * @returns {ModalSubmitFocus | undefined} A focus tracker if the button owned focus at submission.
 */
export function trackModalSubmitFocus(
  host: HTMLElement | undefined,
  injector: Injector,
): ModalSubmitFocus | undefined {
  const button = host?.querySelector('button');
  const dialog = button?.closest('[role="dialog"][aria-modal="true"]');
  if (!button || !dialog || button.ownerDocument.activeElement !== button) return undefined;

  const document = button.ownerDocument;
  const events = new AbortController();
  const unregisterDestroy = injector.get(DestroyRef).onDestroy(() => events.abort());
  const options = { capture: true, signal: events.signal };
  document.addEventListener('focusin', () => events.abort(), options);
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') events.abort();
    },
    options,
  );

  let owns: (() => boolean) | undefined;
  return {
    restore: (isCurrent) => {
      owns = isCurrent;
    },
    finish: () => {
      if (!owns || events.signal.aborted) {
        events.abort();
        unregisterDestroy();
        return;
      }

      afterNextRender(
        {
          mixedReadWrite: () => {
            const uninterrupted = !events.signal.aborted;
            events.abort();
            unregisterDestroy();
            if (
              uninterrupted &&
              owns?.() &&
              document.activeElement === document.body &&
              button.isConnected &&
              !button.disabled &&
              button.closest('[role="dialog"][aria-modal="true"]') === dialog &&
              !button.closest('[hidden], [inert], [aria-hidden="true"]')
            ) {
              button.focus({ preventScroll: true });
            }
          },
        },
        { injector },
      );
    },
  };
}
