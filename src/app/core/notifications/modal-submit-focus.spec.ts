import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { trackModalSubmitFocus } from './modal-submit-focus';

@Component({
  template: `
    <div role="dialog" aria-modal="true">
      <span><button type="button">Save</button></span>
      <input />
    </div>
  `,
})
class FocusHost {}

describe('trackModalSubmitFocus', () => {
  it.each(['blur only', 'moved focus', 'Escape', 'closed dialog', 'field was focused'])(
    'restores focus only for uninterrupted submit blur (%s)',
    async (change) => {
      const fixture = TestBed.createComponent(FocusHost);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      const host = root.querySelector('span');
      const button = host?.querySelector('button');
      const field = root.querySelector('input');
      if (!host || !button || !field) throw new Error('Focus controls missing');

      (change === 'field was focused' ? field : button).focus();
      const focus = trackModalSubmitFocus(host, fixture.componentRef.injector);
      button.blur();
      button.disabled = true;
      if (change === 'moved focus' || change === 'field was focused') {
        field.focus();
        expect(document.activeElement).toBe(field);
        field.blur();
      }
      if (change === 'Escape') {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      if (change === 'closed dialog') root.querySelector('[role="dialog"]')?.remove();
      expect(document.activeElement).toBe(document.body);

      focus?.restore(() => true);
      focus?.finish();
      button.disabled = false;
      await fixture.whenStable();
      expect(document.activeElement).toBe(change === 'blur only' ? button : document.body);
    },
  );
});
