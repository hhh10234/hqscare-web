import { accountRequestEmailVerification } from '@api/fn/account/account-request-email-verification';
import { accountConfirmEmailVerification } from '@api/fn/account/account-confirm-email-verification';
import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import { UserProfileResponse as UserProfileDto } from '@api/models';
import { accountGetMyProfile } from '@api/fn/account/account-get-my-profile';
import {
  accountUpdateProfile,
  AccountUpdateProfile$Params,
} from '@api/fn/account/account-update-profile';
import {
  accountChangePassword,
  AccountChangePassword$Params,
} from '@api/fn/account/account-change-password';
import {
  accountRequestRecoveryEmailChange,
  AccountRequestRecoveryEmailChange$Params,
} from '@api/fn/account/account-request-recovery-email-change';
import {
  accountConfirmRecoveryEmailChange,
  AccountConfirmRecoveryEmailChange$Params,
} from '@api/fn/account/account-confirm-recovery-email-change';

/**
 * Feature gateway for the signed-in user's own account (UC-005).
 */
@Injectable({ providedIn: 'root' })
export class MyAccountService {
  private readonly api = inject(Api);
  /**
   * Sends a code to the authenticated user's current email.
   * @param rowVersion - Current profile version.
   * @returns {Promise<void>} Completion of the request.
   */
  requestVerification(rowVersion: string): Promise<void> {
    return this.api.invoke(
      accountRequestEmailVerification,
      { body: { rowVersion } },
      this.context(),
    );
  }
  /**
   * Verifies the current mailbox using its separate challenge.
   * @param code - Six-digit code.
   * @param rowVersion - Current profile version.
   * @returns {Promise<void>} Completion of verification.
   */
  confirmVerification(code: string, rowVersion: string): Promise<void> {
    return this.api.invoke(
      accountConfirmEmailVerification,
      { body: { code, rowVersion } },
      this.context(),
    );
  }

  /**
   * Creates a context that lets the feature render validation errors itself.
   * @returns {HttpContext} Context flagged for feature-level form errors.
   */
  private context(): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true);
  }

  /**
   * Reads the current profile including its concurrency token.
   * @returns {Promise<UserProfileDto>} Current profile.
   */
  get(): Promise<UserProfileDto> {
    return this.api.invoke(accountGetMyProfile, undefined, this.context());
  }

  /**
   * Updates full name and phone number.
   * @param params - Update command with row version.
   * @returns {Promise<void>} Resolves when saved.
   */
  update(params: AccountUpdateProfile$Params): Promise<void> {
    return this.api.invoke(accountUpdateProfile, params, this.context());
  }

  /**
   * Changes the password; the backend revokes existing sessions on success.
   * @param params - Current and new password.
   * @returns {Promise<void>} Resolves when changed.
   */
  changePassword(params: AccountChangePassword$Params): Promise<void> {
    return this.api.invoke(accountChangePassword, params, this.context());
  }

  /**
   * Sends a verification code to a new recovery email address.
   * @param params - New email and row version.
   * @returns {Promise<void>} Resolves when the code was sent.
   */
  requestEmailChange(params: AccountRequestRecoveryEmailChange$Params): Promise<void> {
    return this.api.invoke(accountRequestRecoveryEmailChange, params, this.context());
  }

  /**
   * Confirms the new recovery email with the received code.
   * @param params - Email, six-digit code and row version.
   * @returns {Promise<void>} Resolves when the email changed.
   */
  confirmEmailChange(params: AccountConfirmRecoveryEmailChange$Params): Promise<void> {
    return this.api.invoke(accountConfirmRecoveryEmailChange, params, this.context());
  }
}
