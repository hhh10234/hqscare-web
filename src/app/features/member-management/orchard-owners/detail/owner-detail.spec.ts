import { LanguageService } from '@core/i18n/language.service';
import { MessageService } from 'primeng/api';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { of } from 'rxjs';
import { OrchardOwnerResponse as OrchardOwnerDto } from '@api/models';
import { OrchardOwnersService } from '../services/orchard-owners.service';
import { OwnerDetail } from './owner-detail';

class DetailHarness extends OwnerDetail {
  readonly testing = {
    form: this.form,
    reason: this.reason,
    identityVerified: this.identityVerified,
    item: this.item,
    error: this.error,
    actionError: this.actionError,
    notice: this.notice,
    action: this.action,
    newEmail: this.newEmail,
    emailDialog: this.emailDialog,
    openEmailChange: this.openEmailChange.bind(this),
    requestEmailChange: this.requestEmailChange.bind(this),
    isLocked: this.isLocked,
    load: this.load.bind(this),
    save: this.save.bind(this),
    open: this.open.bind(this),
    confirm: this.confirm.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

const owner = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'owner01',
  fullName: 'Nguyen Van A',
  email: 'a@example.com',
  emailVerified: true,
  phoneNumber: '0912345678',
  role: 'OrchardOwner',
  isActive: true,
  effectiveStatus: 'Active',
  orchardId: '22222222-2222-4222-8222-222222222222',
  orchardName: 'Vuon A',
  orchardAddress: 'Xa A',
  createdAt: '2026-11-01T00:00:00Z',
  rowVersion: 'AAAAAAAAAAE=',
} satisfies OrchardOwnerDto;

/**
 * Builds a ProblemDetails HTTP error like the generated client throws.
 * @param status - HTTP status.
 * @param errorCode - Backend error code.
 * @returns {HttpErrorResponse} Error response.
 */
function problem(status: number, errorCode: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { status, errorCode, traceId: 't-1' } });
}

describe('OwnerDetail (UC-007/008/009)', () => {
  const service = {
    get: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn(),
    unlock: vi.fn(),
    resetAccess: vi.fn(),
    requestEmailChange: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockResolvedValue(owner);
    service.update.mockResolvedValue(undefined);
    service.setStatus.mockResolvedValue(undefined);
    service.unlock.mockResolvedValue(undefined);
    service.resetAccess.mockResolvedValue(undefined);
    service.requestEmailChange.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: LanguageService,
          useValue: {
            waitForSettlement: () => of({ status: 'target-success', lang: 'en', requestId: 1 }),
          },
        },
        provideTranslateService({ lang: 'en' }),
        { provide: MissingTranslationHandler, useClass: AppMissingTranslationHandler },
        { provide: OrchardOwnersService, useValue: service },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: owner.id })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
      ],
    });
  });

  /**
   * Creates the harness and waits for the initial load.
   * @returns {Promise<DetailHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<DetailHarness['testing']> {
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    return view;
  }

  it('retries only the failed detail read and removes reload controls on success', async () => {
    service.get.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const fixture = TestBed.createComponent(OwnerDetail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const retry = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
    expect(retry).toBeDefined();
    retry?.click();
    await fixture.whenStable();
    expect(service.get).toHaveBeenCalledTimes(2);
    expect(service.get).toHaveBeenLastCalledWith({ id: owner.id });
    expect(service.update).not.toHaveBeenCalled();
    expect(root.querySelector('header, form')).not.toBeNull();
    expect(
      root.querySelector(
        'button .pi-refresh, button.pi-refresh, [aria-label*="Refresh" i], [title*="Refresh" i], [aria-label="Reload record"], [title="Reload record"]',
      ),
    ).toBeNull();
    expect(
      Array.from(root.querySelectorAll('button'), (button) => button.textContent?.trim()),
    ).not.toContainEqual(expect.stringMatching(/^(?:Refresh|Reload record|Retry)$/i));
  });

  it('shows an orchard count instead of claiming that a multi-orchard owner has no orchard', async () => {
    service.get.mockResolvedValue({
      ...owner,
      orchardCount: 2,
      orchardId: null,
      orchardName: null,
      orchardAddress: null,
    });
    const fixture = TestBed.createComponent(OwnerDetail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const linked = root.querySelector<HTMLInputElement>('#detail-orchard');
    expect(linked?.value).toBe('2 orchards');
    expect(root.querySelector('header')?.textContent).toContain('2 orchards');
    expect(root.querySelector('header')?.textContent).not.toContain('No linked orchard');
  });

  it('saves trimmed contact fields with the read version and reloads', async () => {
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.form.controls.fullName.setValue(' Nguyen Van B ');
    view.form.controls.fullName.markAsDirty();
    await view.save();
    expect(service.update).toHaveBeenCalledWith({
      id: owner.id,
      body: {
        fullName: 'Nguyen Van B',
        phoneNumber: '0912345678',
        rowVersion: owner.rowVersion,
      },
    });
    expect(view.notice()).toBe('Owner information saved.');
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
  });

  it('does not send an update when nothing changed', async () => {
    const view = await create();
    await view.save();
    expect(service.update).not.toHaveBeenCalled();
    expect(view.notice()).toBe('No changes to save.');
  });

  it('shows a duplicate phone error on the phone field', async () => {
    service.update.mockRejectedValue(problem(409, 'User.PhoneNumberAlreadyExists'));
    const view = await create();
    view.form.controls.phoneNumber.setValue('0999999999');
    view.form.controls.phoneNumber.markAsDirty();
    await view.save();
    expect(view.fieldError('phoneNumber')).toBe('This phone number is already in use.');
  });

  it('marks a stale version as a conflict', async () => {
    service.update.mockRejectedValue(problem(409, 'Common.ConcurrencyConflict'));
    const view = await create();
    view.form.controls.fullName.setValue('Changed');
    view.form.controls.fullName.markAsDirty();
    await view.save();
    expect(view.error()?.conflict).toBe(true);
  });

  it('requires a reason to deactivate and sends isActive false with the version', async () => {
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    const view = await create();
    view.open('deactivate');
    view.reason.setValue('   ');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue(' Left the cooperative ');
    await view.confirm();
    expect(service.setStatus).toHaveBeenCalledWith({
      id: owner.id,
      body: { isActive: false, rowVersion: owner.rowVersion, reason: 'Left the cooperative' },
    });
    expect(view.action()).toBeNull();
    expect(view.notice()).toBe('');
    expect(add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ severity: 'success', summary: 'Account deactivated.' }),
    );
  });

  it('requires a reason to activate and sends the trimmed reason', async () => {
    service.get.mockResolvedValue({ ...owner, isActive: false, effectiveStatus: 'Inactive' });
    const view = await create();
    view.open('activate');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue('   ');
    await view.confirm();
    expect(service.setStatus).not.toHaveBeenCalled();
    view.reason.setValue(' Audit passed ');
    await view.confirm();
    expect(service.setStatus).toHaveBeenCalledWith({
      id: owner.id,
      body: { isActive: true, rowVersion: owner.rowVersion, reason: 'Audit passed' },
    });
  });

  it('unlocks a locked account with a reason', async () => {
    service.get.mockResolvedValue({ ...owner, effectiveStatus: 'Locked' });
    const view = await create();
    expect(view.isLocked()).toBe(true);
    view.open('unlock');
    view.reason.setValue('Owner called the cooperative');
    await view.confirm();
    expect(service.unlock).toHaveBeenCalledWith({
      id: owner.id,
      body: { reason: 'Owner called the cooperative' },
    });
  });

  it('requires identity confirmation, then reports that a reset link was sent without any credential', async () => {
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.open('reset');
    view.reason.setValue('Forgot password');
    await view.confirm();
    expect(service.resetAccess).not.toHaveBeenCalled();
    view.identityVerified.setValue(true);
    await view.confirm();
    expect(service.resetAccess).toHaveBeenCalledWith({
      id: owner.id,
      body: { identityVerified: true, reason: 'Forgot password', rowVersion: owner.rowVersion },
    });
    expect(view.action()).toBeNull();
    expect(view.notice()).toBe('');
    expect(add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'A reset link has been sent to the verified contact email.',
      }),
    );
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
  });

  it('keeps the reset dialog open when the contact email is not verified', async () => {
    service.resetAccess.mockRejectedValue(problem(409, 'User.ContactEmailNotVerified'));
    const view = await create();
    view.open('reset');
    view.reason.setValue('Forgot password');
    view.identityVerified.setValue(true);
    await view.confirm();
    expect(view.action()).toBe('reset');
    expect(view.actionError()).not.toBeNull();
    expect(view.notice()).toBe('');
  });

  it('requests an email change by code and keeps the current email until the owner confirms', async () => {
    const add = vi.spyOn(TestBed.inject(MessageService), 'add');
    const view = await create();
    view.openEmailChange();
    await view.requestEmailChange();
    expect(service.requestEmailChange).not.toHaveBeenCalled();
    view.newEmail.setValue(' New@Example.COM ');
    view.reason.setValue(' Owner asked ');
    await view.requestEmailChange();
    expect(service.requestEmailChange).toHaveBeenCalledWith({
      id: owner.id,
      body: { email: 'new@example.com', reason: 'Owner asked', rowVersion: owner.rowVersion },
    });
    expect(view.emailDialog()).toBe(false);
    expect(view.item()?.email).toBe('a@example.com');
    expect(view.notice()).toBe('');
    expect(add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        severity: 'success',
        summary:
          'A code has been sent to the new email. The owner must confirm it in their profile.',
      }),
    );
  });

  it('closes the dialog and reloads when the state already changed on the server', async () => {
    service.setStatus.mockRejectedValue(problem(409, 'User.StatusAlreadySet'));
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.open('deactivate');
    view.reason.setValue('Reason');
    await view.confirm();
    expect(view.action()).toBeNull();
    expect(view.notice()).toBe('The account state has already changed. The latest data is shown.');
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
  });

  it('keeps the dialog open with an error for other failures', async () => {
    service.unlock.mockRejectedValue(problem(400, 'User.Reason.TooLong'));
    service.get.mockResolvedValue({ ...owner, effectiveStatus: 'Locked' });
    const view = await create();
    view.open('unlock');
    view.reason.setValue('x');
    await view.confirm();
    expect(view.action()).toBe('unlock');
    expect(view.actionError()?.key).toBe('This value is too long.');
  });

  it('blocks unlocking while contact edits are unsaved, so the reload cannot discard them', async () => {
    service.get.mockResolvedValue({ ...owner, effectiveStatus: 'Locked' });
    const fixture = TestBed.createComponent(OwnerDetail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const unlock = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Unlock account',
    );
    expect(unlock?.disabled).toBe(false);
    const fullName = fixture.componentInstance['form'].controls.fullName;
    fullName.setValue('Nguyen Van B');
    fullName.markAsDirty();
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(unlock?.disabled).toBe(true);
  });

  it('explains that resetting access emails a link instead of issuing a password', async () => {
    const fixture = TestBed.createComponent(OwnerDetail);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain(
      'Emails a one-time password reset link to the owner, signs them out everywhere and requires a new password.',
    );
    expect(root.textContent).not.toContain('temporary password');
  });

  it('rejects an invalid route ID without calling the API', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        paramMap: of(convertToParamMap({ id: 'not-an-id' })),
        queryParamMap: of(convertToParamMap({})),
      },
    });
    const view = TestBed.runInInjectionContext(() => new DetailHarness()).testing;
    await view.load();
    expect(service.get).not.toHaveBeenCalled();
    expect(view.error()?.key).toBe('Enter a valid record ID.');
  });
});
