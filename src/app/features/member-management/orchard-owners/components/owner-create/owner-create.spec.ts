import { provideTranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import type { CreateOrchardOwnerResponse } from '@api/models';
import { OrchardOwnersService } from '@app/features/member-management/orchard-owners/services/orchard-owners.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { OwnerCreate } from './owner-create';

class CreateHarness extends OwnerCreate {
  readonly testing = {
    form: this.form,
    error: this.error,
    passwordRules: this.passwordRules,
    submit: this.submit.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

const createdId = '11111111-1111-4111-8111-111111111111';

describe('OwnerCreate (UC-006, owner first)', () => {
  const service = { create: vi.fn() };
  const showToast = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: OrchardOwnersService, useValue: service },
        { provide: ModalActionToastService, useValue: { show: showToast } },
      ],
    });
  });

  /**
   * Creates the page inside the test injector.
   * @returns {CreateHarness['testing']} Exposed protected members.
   */
  function open(): CreateHarness['testing'] {
    return TestBed.runInInjectionContext(() => new CreateHarness()).testing;
  }

  /**
   * Fills the form with a valid draft.
   * @param view - Harness members.
   * @returns {void}
   */
  function fill(view: Pick<CreateHarness['testing'], 'form'>): void {
    view.form.setValue({
      username: ' owner01 ',
      fullName: ' Nguyen Van A ',
      email: ' A@Example.com ',
      phoneNumber: ' 0912345678 ',
      initialPassword: 'Temp#1234',
    });
  }

  it('has exactly the five account fields and no orchard selection', () => {
    const view = open();
    expect(Object.keys(view.form.controls).sort()).toEqual(
      ['email', 'fullName', 'initialPassword', 'phoneNumber', 'username'].sort(),
    );
  });

  it('blocks submission while the form is invalid', async () => {
    const view = open();
    await view.submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(view.fieldError('username')).toBe('This field is required.');
  });

  it('sends five trimmed fields without orchardId and emits the new account to its host', async () => {
    const created = { id: createdId, orchardId: null };
    service.create.mockResolvedValue(created);
    const component = TestBed.runInInjectionContext(() => new CreateHarness());
    const completed = vi.fn();
    component.completed.subscribe(completed);
    const view = component.testing;
    fill(view);
    await view.submit();
    expect(service.create).toHaveBeenCalledWith({
      body: {
        username: 'owner01',
        fullName: 'Nguyen Van A',
        email: 'a@example.com',
        phoneNumber: '0912345678',
        initialPassword: 'Temp#1234',
      },
    });
    const body: unknown = service.create.mock.calls[0]?.[0];
    expect(JSON.stringify(body)).not.toContain('orchardId');
    expect(completed).toHaveBeenCalledExactlyOnceWith(created);
  });

  it.each([
    ['User.UsernameAlreadyExists', 'username'],
    ['User.EmailAlreadyExists', 'email'],
    ['User.PhoneNumberAlreadyExists', 'phoneNumber'],
  ] as const)('maps the duplicate %s to the %s field', async (errorCode, field) => {
    service.create.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { status: 409, errorCode } }),
    );
    const component = TestBed.runInInjectionContext(() => new CreateHarness());
    const completed = vi.fn();
    component.completed.subscribe(completed);
    const view = component.testing;
    fill(view);
    await view.submit();
    expect(view.fieldError(field)).toBeTruthy();
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(view.form.controls[field].value).not.toBe('');
    expect(completed).not.toHaveBeenCalled();
  });

  it('names the account and contact groups and keeps their controls inside', async () => {
    const fixture = TestBed.createComponent(OwnerCreate);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const groups = [...host.querySelectorAll('fieldset')];
    expect(
      groups.map((group) => group.querySelector(':scope > legend')?.textContent?.trim()),
    ).toEqual(['Sign-in account', 'Owner information']);
    expect(groups[0]?.querySelector('#owner-username')).toBeTruthy();
    expect(groups[0]?.querySelector('#owner-password')).toBeTruthy();
    expect(groups[1]?.querySelector('#owner-full-name')).toBeTruthy();
    expect(groups[1]?.querySelector('#owner-email')).toBeTruthy();
    expect(groups[1]?.querySelector('#owner-phone')).toBeTruthy();
  });

  it('shows a Common validation error at the exact field and toasts once for the unmapped part', async () => {
    const fixture = TestBed.createComponent(OwnerCreate);
    const component = fixture.componentInstance;
    fill({ form: component['form'] });
    service.create.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          title: 'raw-owner-title',
          detail: 'raw-owner-detail',
          traceId: 'owner-diagnostic-sentinel',
          validationErrors: [
            { field: 'username', code: 'Common.InvalidJsonFormat', message: 'raw-username' },
            { field: 'email', code: 'Unknown.Fixture', message: 'raw-email' },
            { field: 'owners[0].email', code: 'Unknown.Fixture', message: 'raw-index' },
            { field: '', code: 'Unknown.Fixture', message: 'raw-fieldless' },
          ],
        },
      }),
    );
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const form = host.querySelector('form');
    if (!form) throw new Error('Owner form missing');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(component['error']()?.traceId).toBe('owner-diagnostic-sentinel');
    expect(host.querySelector('#owner-username-error')?.textContent?.trim()).toBe(
      'Invalid JSON format.',
    );
    expect(host.querySelector('#owner-email-error')?.textContent).toContain(
      'Submitted data is invalid.',
    );
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'Submitted data is invalid.' }),
    );
    expect(JSON.stringify(showToast.mock.calls)).not.toContain('owner-diagnostic-sentinel');
    expect(host.innerHTML).not.toMatch(
      /owner-diagnostic-sentinel|raw-(owner|username|email|index|fieldless)|Unknown.Fixture/,
    );
    expect(host.querySelector('#owner-username')?.getAttribute('aria-describedby')).toBe(
      'owner-username-error',
    );

    component['form'].controls.username.setValue('');
    await fixture.whenStable();
    expect(host.querySelector('#owner-username-error')?.textContent).toContain(
      'This field is required.',
    );
    expect(component['error']()?.fields['username']).toBeUndefined();
    expect(host.querySelector('#owner-email-error')?.textContent).toContain(
      'Submitted data is invalid.',
    );
  });

  it('ignores a failure for an edited draft and allows a new submit', async () => {
    const view = open();
    fill(view);
    let rejectSave: ((error: HttpErrorResponse) => void) | undefined;
    service.create.mockReturnValueOnce(
      new Promise<never>((_resolve, reject) => {
        rejectSave = reject;
      }),
    );
    const submit = view.submit();
    view.form.controls.email.setValue('changed@example.com');
    rejectSave?.(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'User.EmailAlreadyExists' },
      }),
    );
    await submit;
    expect(view.error()).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
    expect(view.form.controls.email.value).toBe('changed@example.com');

    service.create.mockResolvedValueOnce({ id: createdId, orchardId: null });
    await view.submit();
    expect(service.create).toHaveBeenCalledTimes(2);
  });

  it('updates the password checklist as the user types', () => {
    const view = open();
    view.form.controls.initialPassword.setValue('Abc');
    const met = view
      .passwordRules()
      .filter((rule) => rule.met)
      .map((rule) => rule.key);
    expect(met).toEqual(['uppercase', 'lowercase']);
  });

  it.each([false, true])(
    'settles the discard prompt and restores focus only when staying (discard: %s)',
    async (discard) => {
      const fixture = TestBed.createComponent(OwnerCreate);
      const component = fixture.componentInstance;
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const username = host.querySelector<HTMLInputElement>('#owner-username');
      const email = host.querySelector<HTMLInputElement>('#owner-email');
      if (!username || !email) throw new Error('Owner inputs missing');
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.closeBlocked()).toBe(false);

      username.focus();
      expect(document.activeElement).toBe(username);
      username.value = 'owner-draft';
      username.dispatchEvent(new Event('input', { bubbles: true }));
      expect(component.hasUnsavedChanges()).toBe(true);

      const settled = vi.fn();
      void component.confirmDiscardChanges().then(settled);
      expect(component.discardOpen()).toBe(true);
      expect(component.closeBlocked()).toBe(true);
      // Exercise the decision and hide handlers without waiting for the overlay animation.
      email.focus();
      expect(document.activeElement).toBe(email);
      component['resolveDiscard'](discard);
      await Promise.resolve();
      expect(settled).toHaveBeenCalledExactlyOnceWith(discard);
      component['restoreDiscardFocus']();
      expect(component.discardOpen()).toBe(false);
      expect(component.closeBlocked()).toBe(false);
      expect(component['form'].controls.username.value).toBe('owner-draft');
      expect(document.activeElement).toBe(discard ? email : username);
    },
  );

  it('declines superseded and destroyed discard requests', async () => {
    const fixture = TestBed.createComponent(OwnerCreate);
    const component = fixture.componentInstance;
    const first = vi.fn();
    const latest = vi.fn();
    void component.confirmDiscardChanges().then(first);
    void component.confirmDiscardChanges().then(latest);
    await Promise.resolve();
    expect(first).toHaveBeenCalledExactlyOnceWith(false);
    expect(latest).not.toHaveBeenCalled();
    fixture.destroy();
    await Promise.resolve();
    expect(latest).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('blocks duplicate submit, cancellation and discard while saving', async () => {
    const fixture = TestBed.createComponent(OwnerCreate);
    const component = fixture.componentInstance;
    const cancelled = vi.fn();
    const completed = vi.fn();
    component.cancelled.subscribe(cancelled);
    component.completed.subscribe(completed);
    fill({ form: component['form'] });
    const created: CreateOrchardOwnerResponse = {
      id: createdId,
      username: 'owner01',
      fullName: 'Fixture Owner',
      email: 'a@example.com',
      phoneNumber: null,
      role: 'Owner',
      orchardId: null,
    };
    let completeSave: ((response: CreateOrchardOwnerResponse) => void) | undefined;
    service.create.mockReturnValueOnce(
      new Promise<CreateOrchardOwnerResponse>((resolve) => {
        completeSave = resolve;
      }),
    );
    await fixture.whenStable();

    const pending = component['submit']();
    expect(component['form'].pristine).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(component.closeBlocked()).toBe(true);
    await component['submit']();
    expect(service.create).toHaveBeenCalledTimes(1);
    component['onCancel']();
    expect(cancelled).not.toHaveBeenCalled();
    const discard = vi.fn();
    void component.confirmDiscardChanges().then(discard);
    expect(component.discardOpen()).toBe(false);
    await Promise.resolve();
    expect(discard).toHaveBeenCalledExactlyOnceWith(false);

    if (!completeSave) throw new Error('Save resolver missing');
    completeSave(created);
    await pending;
    expect(completed).toHaveBeenCalledExactlyOnceWith(created);
    expect(component.hasUnsavedChanges()).toBe(false);
    expect(component.closeBlocked()).toBe(false);
    component['onCancel']();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('exposes required field errors after an invalid submit through the form', async () => {
    const fixture = TestBed.createComponent(OwnerCreate);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const form = host.querySelector('form');
    const email = host.querySelector('#owner-email');
    if (!form || !email) throw new Error('Owner form or email input missing');
    expect(email.getAttribute('aria-invalid')).toBe('false');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(service.create).not.toHaveBeenCalled();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('owner-email-error');
    expect(host.querySelector('#owner-email-error')?.textContent).toContain(
      'This field is required.',
    );
    expect(showToast).not.toHaveBeenCalled();
  });

  it('keeps the draft after conflict and clears the error on a successful retry', async () => {
    const component = TestBed.runInInjectionContext(() => new CreateHarness());
    const view = component.testing;
    const completed = vi.fn();
    component.completed.subscribe(completed);
    fill(view);
    view.form.markAsDirty();
    const draft = view.form.getRawValue();
    const created = { id: createdId, orchardId: null };
    service.create
      .mockRejectedValueOnce(
        new HttpErrorResponse({ status: 409, error: { errorCode: 'User.EmailAlreadyExists' } }),
      )
      .mockResolvedValueOnce(created);

    await view.submit();
    expect(view.error()?.fields['email']).toBeTruthy();
    expect(view.form.getRawValue()).toEqual(draft);
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(component.closeBlocked()).toBe(false);
    expect(completed).not.toHaveBeenCalled();

    const retry = view.submit();
    expect(view.error()).toBeNull();
    await retry;
    expect(service.create).toHaveBeenCalledTimes(2);
    expect(service.create.mock.calls[1]).toEqual(service.create.mock.calls[0]);
    expect(completed).toHaveBeenCalledExactlyOnceWith(created);
    expect(view.form.controls.email.value).toBe('');
    expect(component.hasUnsavedChanges()).toBe(false);
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('uses a safe form toast for a validation path outside the owner form', async () => {
    const view = open();
    fill(view);
    service.create.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          status: 400,
          validationErrors: [{ field: 'owners[0].email', code: 'Common.InvalidJsonFormat' }],
        },
      }),
    );

    await view.submit();

    expect(view.error()?.fields).toEqual({});
    expect(view.fieldError('email')).toBeNull();
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'Submitted data is invalid.' }),
    );
  });

  it.each([true, false])(
    'restores focus after a delayed form-level 400 only in modal mode (embedded: %s)',
    async (embeddedModal) => {
      const fixture = TestBed.createComponent(OwnerCreate);
      const host: HTMLElement = fixture.nativeElement;
      host.setAttribute('role', 'dialog');
      host.setAttribute('aria-modal', 'true');
      fixture.componentRef.setInput('embeddedModal', embeddedModal);
      fill({ form: fixture.componentInstance['form'] });
      let rejectSave: ((error: HttpErrorResponse) => void) | undefined;
      const request = new Promise<never>((_resolve, reject) => {
        rejectSave = reject;
      });
      service.create.mockReturnValue(request);
      await fixture.whenStable();

      const button = host.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!button) throw new Error('Owner submit button missing');
      button.focus();
      expect(document.activeElement).toBe(button);
      button.click();
      await fixture.whenStable();

      expect(service.create).toHaveBeenCalledTimes(1);
      expect(button.disabled).toBe(true);
      // jsdom requires the element to be enabled to simulate the browser blur.
      button.disabled = false;
      button.blur();
      button.disabled = true;
      expect(document.activeElement).toBe(document.body);

      rejectSave?.(new HttpErrorResponse({ status: 400, error: { status: 400 } }));
      await request.catch(() => undefined);
      await fixture.whenStable();
      expect(button.disabled).toBe(false);
      expect(document.activeElement).toBe(embeddedModal ? button : document.body);
    },
  );
});
