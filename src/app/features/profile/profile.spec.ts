import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { UserProfileResponse as UserProfileDto } from '@api/models';
import { AuthService } from '@core/auth/auth.service';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ProfileService } from '@core/profile/profile.service';
import { MyAccountService } from './services/my-account.service';
import { Profile } from './profile';

class ProfileHarness extends Profile {
  readonly testing = {
    personal: this.personal,
    password: this.password,
    email: this.email,
    profile: this.profile,
    personalError: this.personalError,
    personalNotice: this.personalNotice,
    passwordChanged: this.passwordChanged,
    emailStep: this.emailStep,
    emailNotice: this.emailNotice,
    mustChangePassword: this.mustChangePassword,
    load: this.load.bind(this),
    savePersonal: this.savePersonal.bind(this),
    changePassword: this.changePassword.bind(this),
    signInAgain: this.signInAgain.bind(this),
    startEmailChange: this.startEmailChange.bind(this),
    requestEmailCode: this.requestEmailCode.bind(this),
    confirmEmail: this.confirmEmail.bind(this),
    verificationCode: this.verificationCode,
    verificationRequested: this.verificationRequested,
    verificationError: this.verificationError,
    requestVerification: this.requestVerification.bind(this),
    confirmVerification: this.confirmVerification.bind(this),
    confirmExistingEmailCode: this.confirmExistingEmailCode.bind(this),
    fieldError: this.fieldError.bind(this),
  };
}

const owner = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'owner01',
  email: 'a@example.com',
  emailVerified: false,
  fullName: 'Nguyen Van A',
  phoneNumber: '0912345678',
  role: 'OrchardOwner',
  rowVersion: 'AAAAAAAAAAE=',
  mustChangePassword: false,
  orchardId: '22222222-2222-4222-8222-222222222222',
  orchardName: 'Vuon A',
  orchardAddress: 'Xa A',
} satisfies UserProfileDto;

const representative = {
  ...owner,
  username: 'rep01',
  role: 'CooperativeRepresentative',
  phoneNumber: null,
  orchardId: null,
  orchardName: null,
  orchardAddress: null,
} satisfies UserProfileDto;

describe('Profile (UC-005)', () => {
  const service = {
    get: vi.fn(),
    update: vi.fn(),
    changePassword: vi.fn(),
    requestEmailChange: vi.fn(),
    confirmEmailChange: vi.fn(),
    requestVerification: vi.fn(),
    confirmVerification: vi.fn(),
  };
  const shared = { reload: vi.fn() };
  const auth = { logout: vi.fn() };
  const toast = { show: vi.fn() };
  let router: Router;

  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockResolvedValue(owner);
    service.update.mockResolvedValue(undefined);
    service.changePassword.mockResolvedValue(undefined);
    service.requestEmailChange.mockResolvedValue(undefined);
    service.confirmEmailChange.mockResolvedValue(undefined);
    service.requestVerification.mockResolvedValue(undefined);
    service.confirmVerification.mockResolvedValue(undefined);
    auth.logout.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: MyAccountService, useValue: service },
        { provide: ProfileService, useValue: shared },
        { provide: AuthService, useValue: auth },
        { provide: ModalActionToastService, useValue: toast },
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  /**
   * Creates the harness and waits for the profile to load.
   * @returns {Promise<ProfileHarness['testing']>} Exposed protected members.
   */
  async function create(): Promise<ProfileHarness['testing']> {
    const view = TestBed.runInInjectionContext(() => new ProfileHarness()).testing;
    await view.load();
    return view;
  }

  it('requires a phone number for orchard owners', async () => {
    const view = await create();
    view.personal.controls.phoneNumber.setValue(' ');
    view.personal.controls.phoneNumber.markAsDirty();
    await view.savePersonal();
    expect(service.update).not.toHaveBeenCalled();
    expect(view.fieldError('personal', 'phoneNumber')).toBe('This field is required.');
  });

  it('lets a representative clear the phone number, sending null', async () => {
    service.get.mockResolvedValue({ ...representative, phoneNumber: '0912345678' });
    const view = await create();
    view.personal.controls.phoneNumber.setValue('  ');
    view.personal.controls.phoneNumber.markAsDirty();
    await view.savePersonal();
    expect(service.update).toHaveBeenCalledWith({
      body: { fullName: 'Nguyen Van A', phoneNumber: null, rowVersion: owner.rowVersion },
    });
  });

  it('saves, reloads the version and refreshes the shared sidebar profile', async () => {
    const view = await create();
    const reads = service.get.mock.calls.length;
    view.personal.controls.fullName.setValue(' Nguyen Van B ');
    view.personal.controls.fullName.markAsDirty();
    await view.savePersonal();
    expect(service.update).toHaveBeenCalledWith({
      body: { fullName: 'Nguyen Van B', phoneNumber: '0912345678', rowVersion: owner.rowVersion },
    });
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
    expect(shared.reload).toHaveBeenCalledTimes(1);
    expect(view.personalNotice()).toBe('Your profile has been updated.');
  });

  it('reports a version conflict', async () => {
    service.update.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { status: 409, errorCode: 'Common.ConcurrencyConflict' },
      }),
    );
    const view = await create();
    view.personal.controls.fullName.setValue('Changed');
    view.personal.controls.fullName.markAsDirty();
    await view.savePersonal();
    expect(view.personalError()?.conflict).toBe(true);
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(view.personal.controls.fullName.value).toBe('Changed');
    expect(shared.reload).not.toHaveBeenCalled();
  });

  it('keeps other profile field errors after an edit and notifies once for unmapped validation', async () => {
    const view = await create();
    const { fullName, phoneNumber } = view.personal.controls;
    fullName.setValue('Changed');
    fullName.markAsDirty();
    service.update.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          traceId: 'fixture-private-profile-trace',
          validationErrors: [
            { field: 'fullName', code: 'Common.InvalidInput' },
            { field: 'phoneNumber', code: 'Common.InvalidInputType' },
            { field: 'rowVersion', code: 'Common.InvalidInput' },
          ],
        },
      }),
    );
    await view.savePersonal();

    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(view.personalError()?.traceId).toBe('fixture-private-profile-trace');
    expect(view.fieldError('personal', 'fullName')).toBeTruthy();
    expect(view.fieldError('personal', 'phoneNumber')).toBeTruthy();
    expect(view.personalError()?.fields['rowVersion']).toBeUndefined();

    phoneNumber.setValue('');
    expect(view.fieldError('personal', 'phoneNumber')).toBe('This field is required.');
    expect(view.personalError()?.fields['phoneNumber']).toBeUndefined();
    expect(view.fieldError('personal', 'fullName')).toBeTruthy();
  });

  it('flags mismatched confirmation and does not call the API', async () => {
    const view = await create();
    view.password.setValue({
      currentPassword: 'Old#12345',
      newPassword: 'New#12345',
      confirmPassword: 'New#1234x',
    });
    view.password.markAllAsTouched();
    await view.changePassword();
    expect(service.changePassword).not.toHaveBeenCalled();
    expect(view.fieldError('password', 'confirmPassword')).toBe('Passwords do not match.');
  });

  it('changes the password, then signs out for a fresh sign-in', async () => {
    const view = await create();
    view.password.setValue({
      currentPassword: 'Old#12345',
      newPassword: 'New#12345',
      confirmPassword: 'New#12345',
    });
    await view.changePassword();
    expect(service.changePassword).toHaveBeenCalledWith({
      body: { currentPassword: 'Old#12345', newPassword: 'New#12345' },
    });
    expect(view.passwordChanged()).toBe(true);
    await view.signInAgain();
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/auth/login');
  });

  it('shows a wrong current password on its field', async () => {
    service.changePassword.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { status: 400, errorCode: 'User.InvalidCurrentPassword' },
      }),
    );
    const view = await create();
    view.password.setValue({
      currentPassword: 'Wrong#123',
      newPassword: 'New#12345',
      confirmPassword: 'New#12345',
    });
    await view.changePassword();
    expect(view.fieldError('password', 'currentPassword')).toBe(
      'The current password is incorrect.',
    );
  });

  it('exposes the temporary-password state', async () => {
    service.get.mockResolvedValue({ ...owner, mustChangePassword: true });
    const view = await create();
    expect(view.mustChangePassword()).toBe(true);
  });

  it('runs the recovery email flow: request a code, then confirm it', async () => {
    const view = await create();
    view.startEmailChange();
    view.email.controls.email.setValue(' New@Example.com ');
    await view.requestEmailCode();
    expect(service.requestEmailChange).toHaveBeenCalledWith({
      body: { email: 'new@example.com', rowVersion: owner.rowVersion },
    });
    expect(view.emailStep()).toBe('confirm');
    view.email.controls.code.setValue('12a456');
    await view.confirmEmail();
    expect(service.confirmEmailChange).not.toHaveBeenCalled();
    view.email.controls.code.setValue('123456');
    await view.confirmEmail();
    expect(service.confirmEmailChange).toHaveBeenCalledWith({
      body: { email: 'new@example.com', code: '123456', rowVersion: owner.rowVersion },
    });
    expect(view.emailStep()).toBe('idle');
    expect(view.emailNotice()).toBe('Your recovery email has been changed.');
    expect(shared.reload).toHaveBeenCalledTimes(1);
  });

  it('verifies the current email with only the read version, then reloads the profile', async () => {
    const view = await create();
    await view.requestVerification();
    expect(service.requestVerification).toHaveBeenCalledWith(owner.rowVersion);
    expect(service.requestEmailChange).not.toHaveBeenCalled();
    expect(view.verificationRequested()).toBe(true);
    view.verificationCode.setValue('12345');
    await view.confirmVerification();
    expect(service.confirmVerification).not.toHaveBeenCalled();
    const reads = service.get.mock.calls.length;
    view.verificationCode.setValue('123456');
    await view.confirmVerification();
    expect(service.confirmVerification).toHaveBeenCalledWith('123456', owner.rowVersion);
    expect(service.get).toHaveBeenCalledTimes(reads + 1);
    expect(shared.reload).toHaveBeenCalledTimes(1);
    expect(view.verificationRequested()).toBe(false);
  });

  it('keeps the verification step open with the server error when the code is wrong', async () => {
    service.confirmVerification.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { status: 400, errorCode: 'User.InvalidEmailVerificationCode' },
      }),
    );
    const view = await create();
    await view.requestVerification();
    view.verificationCode.setValue('123456');
    await view.confirmVerification();
    expect(view.verificationError()).not.toBeNull();
    expect(view.verificationRequested()).toBe(true);
  });

  it('confirms a code sent by the cooperative without requesting a new one', async () => {
    const view = await create();
    view.confirmExistingEmailCode();
    expect(view.emailStep()).toBe('confirm');
    view.email.controls.email.setValue('new@example.com');
    view.email.controls.code.setValue('654321');
    await view.confirmEmail();
    expect(service.requestEmailChange).not.toHaveBeenCalled();
    expect(service.confirmEmailChange).toHaveBeenCalledWith({
      body: { email: 'new@example.com', code: '654321', rowVersion: owner.rowVersion },
    });
  });

  describe('after another session changed the profile', () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: { status: 409, errorCode: 'Common.ConcurrencyConflict' },
    });
    const latest = { ...owner, rowVersion: 'AAAAAAAAAAI=' };

    /**
     * Renders the page and returns its element with a finder for buttons by label.
     * @returns Component instance, page element and button finder.
     */
    async function render() {
      const fixture = TestBed.createComponent(Profile);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      /**
       * Finds a rendered button by its exact label.
       * @param label - Visible button text.
       * @returns {HTMLButtonElement | undefined} The button, when rendered.
       */
      const button = (label: string): HTMLButtonElement | undefined =>
        Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
      /**
       * Clicks a rendered button and waits for the page to settle.
       * @param label - Visible button text.
       * @returns {Promise<void>} Stable page.
       */
      const click = async (label: string): Promise<void> => {
        const target = button(label);
        if (!target) throw new Error(`Missing button: ${label}`);
        target.click();
        await fixture.whenStable();
      };
      return { fixture, page: fixture.componentInstance, button, click };
    }

    it('loads the latest version while verifying the current email, then asks for a new code', async () => {
      const { page, button, click } = await render();
      await click('Verify current email');
      page['verificationCode'].setValue('123456');
      service.confirmVerification.mockRejectedValueOnce(conflict);
      await click('Confirm email verification');
      expect(button('Load latest version')).toBeDefined();

      service.get.mockResolvedValue(latest);
      await click('Load latest version');
      expect(button('Load latest version')).toBeUndefined();
      expect(button('Confirm email verification')).toBeUndefined();
      expect(page['verificationCode'].value).toBe('');
      await click('Verify current email');
      expect(service.requestVerification).toHaveBeenLastCalledWith(latest.rowVersion);
    });

    it('loads the latest version while changing the email and sends a new code to the same address', async () => {
      const { page, button } = await render();
      page['startEmailChange']();
      page['email'].controls.email.setValue('new@example.com');
      await page['requestEmailCode']();
      page['email'].controls.code.setValue('654321');
      service.confirmEmailChange.mockRejectedValueOnce(conflict);
      await page['confirmEmail']();
      await vi.waitFor(() => expect(button('Load latest version')).toBeDefined());

      service.get.mockResolvedValue(latest);
      button('Load latest version')?.click();
      await vi.waitFor(() => expect(button('Load latest version')).toBeUndefined());
      expect(page['emailStep']()).toBe('request');
      expect(page['email'].getRawValue()).toEqual({ email: 'new@example.com', code: '' });
      await page['requestEmailCode']();
      expect(service.requestEmailChange).toHaveBeenLastCalledWith({
        body: { email: 'new@example.com', rowVersion: latest.rowVersion },
      });
    });

    it('keeps a code sent by the cooperative, which stays valid for the latest version', async () => {
      const { page, button } = await render();
      page['confirmExistingEmailCode']();
      page['email'].setValue({ email: 'new@example.com', code: '654321' });
      service.confirmEmailChange.mockRejectedValueOnce(conflict);
      await page['confirmEmail']();
      await vi.waitFor(() => expect(button('Load latest version')).toBeDefined());

      service.get.mockResolvedValue(latest);
      button('Load latest version')?.click();
      await vi.waitFor(() => expect(button('Load latest version')).toBeUndefined());
      expect(page['emailStep']()).toBe('confirm');
      await page['confirmEmail']();
      expect(service.confirmEmailChange).toHaveBeenLastCalledWith({
        body: { email: 'new@example.com', code: '654321', rowVersion: latest.rowVersion },
      });
    });
  });
});
