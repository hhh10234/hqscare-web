import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AccessResetService } from '../services/access-reset.service';
import { ResetAccess } from './reset-access';

class ResetHarness extends ResetAccess {
  readonly testing = {
    form: this.form,
    validLink: this.validLink,
    success: this.success,
    error: this.error,
    newPasswordError: this.newPasswordError.bind(this),
    submit: this.submit.bind(this),
  };
}

// Same shape as the backend link token: user id (N format) + 43 base64url characters.
const token = `${'a'.repeat(32)}.${'B'.repeat(43)}`;
const password = ' New#Pass123 ';

describe('ResetAccess (UC-009 public link page)', () => {
  const service = { confirm: vi.fn() };
  const actionToast = { show: vi.fn() };
  let router: Router;

  /**
   * Creates the page for a link with the given query token.
   * @param linkToken - Token in the opened link, or null when absent.
   * @returns {ResetHarness['testing']} Exposed protected members.
   */
  function open(linkToken: string | null): ResetHarness['testing'] {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ModalActionToastService, useValue: actionToast },
        { provide: AccessResetService, useValue: service },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(linkToken === null ? {} : { token: linkToken }),
            },
          },
        },
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    return TestBed.runInInjectionContext(() => new ResetHarness()).testing;
  }

  /**
   * Fills both password fields with the same value.
   * @param view - Harness members.
   * @param confirm - Confirmation value.
   * @returns {void}
   */
  function fill(view: ResetHarness['testing'], confirm = password): void {
    view.form.setValue({ newPassword: password, confirmPassword: confirm });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    service.confirm.mockResolvedValue(undefined);
  });

  it('accepts a well-formed link and removes the token from the address bar without submitting', () => {
    const view = open(token);
    expect(view.validLink()).toBe(true);
    expect(service.confirm).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { token: null }, replaceUrl: true }),
    );
  });

  it.each([null, '', 'not-a-token', `${'a'.repeat(32)}.short`])(
    'rejects a missing or malformed token %s without calling the API',
    async (linkToken) => {
      const view = open(linkToken);
      expect(view.validLink()).toBe(false);
      fill(view);
      await view.submit();
      expect(service.confirm).not.toHaveBeenCalled();
    },
  );

  it('does not submit when the confirmation differs', async () => {
    const view = open(token);
    fill(view, 'Other#Pass123');
    await view.submit();
    expect(service.confirm).not.toHaveBeenCalled();
    expect(view.error()?.key).toBe('Passwords do not match.');
  });

  it('sends the exact token and the untrimmed password once, then shows success', async () => {
    const view = open(token);
    fill(view);
    await view.submit();
    expect(service.confirm).toHaveBeenCalledWith(token, password);
    expect(view.success()).toBe(true);
    await view.submit();
    expect(service.confirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the link usable after a rejected password so the owner can retry', async () => {
    service.confirm
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 400,
          error: { status: 400, errorCode: 'Common.ValidationFailed', validationErrors: [] },
        }),
      )
      .mockResolvedValueOnce(undefined);
    const view = open(token);
    fill(view);
    await view.submit();
    expect(view.success()).toBe(false);
    expect(view.error()).not.toBeNull();
    fill(view);
    await view.submit();
    expect(service.confirm).toHaveBeenLastCalledWith(token, password);
    expect(view.success()).toBe(true);
  });

  it('shows a safe error for an invalid or used link', async () => {
    service.confirm.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { status: 400, errorCode: 'User.InvalidAccessResetToken' },
      }),
    );
    const view = open(token);
    fill(view);
    await view.submit();
    expect(view.success()).toBe(false);
    expect(view.error()?.key).toBeTruthy();
    expect(view.error()?.key).not.toContain(token);
  });

  it('shows one safe toast for mixed validation and clears only the edited password error', async () => {
    service.confirm.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          traceId: 'validation-trace',
          validationErrors: [
            { field: 'newPassword', code: 'Common.InvalidInputType' },
            { field: 'confirmPassword', code: 'Unknown.Code', message: 'raw-message-sentinel' },
          ],
        },
      }),
    );
    const view = open(token);
    fill(view);
    await view.submit();
    expect(view.newPasswordError()).toBe('Invalid input type.');
    expect(view.error()?.traceId).toBe('validation-trace');
    expect(actionToast.show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        key: 'The request could not be completed. Please try again.',
      }),
    );
    view.form.controls.confirmPassword.setValue('Other#Pass123');
    expect(view.newPasswordError()).toBe('Invalid input type.');
    view.form.controls.newPassword.setValue('');
    expect(view.newPasswordError()).toBe('New password is required.');
  });

  it('shows one conflict toast and keeps the current draft available for retry', async () => {
    service.confirm.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { errorCode: 'Common.ConcurrencyConflict', traceId: 'conflict-trace' },
      }),
    );
    const view = open(token);
    fill(view);
    await view.submit();
    expect(view.form.getRawValue()).toEqual({ newPassword: password, confirmPassword: password });
    expect(view.error()).toMatchObject({ status: 409, conflict: true, traceId: 'conflict-trace' });
    expect(actionToast.show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        key: 'Data conflict.',
      }),
    );
    await view.submit();
    expect(view.success()).toBe(true);
  });

  it('ignores validation returned after an in-flight edit', async () => {
    let rejectResponse: (error: HttpErrorResponse) => void = () => undefined;
    const response = new Promise<void>((_resolve, reject) => {
      rejectResponse = reject;
    });
    service.confirm.mockReturnValueOnce(response);
    const view = open(token);
    fill(view);
    const submission = view.submit();
    view.form.controls.newPassword.setValue('Other#Pass123');
    rejectResponse(new HttpErrorResponse({ status: 400 }));
    await submission;
    expect(view.error()).toBeNull();
    expect(actionToast.show).not.toHaveBeenCalled();
  });
});
