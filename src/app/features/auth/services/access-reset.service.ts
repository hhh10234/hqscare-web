import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { authConfirmAccessReset } from '@api/fn/auth/auth-confirm-access-reset';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';

@Injectable({ providedIn: 'root' })
export class AccessResetService {
  private readonly api = inject(Api);
  /**
   * Redeems a mailbox link without ambient session credentials.
   * @param token - Opaque link token kept only in memory.
   * @param newPassword - Unchanged user-entered password.
   * @returns {Promise<void>} Completion of reset.
   */
  confirm(token: string, newPassword: string): Promise<void> {
    return this.api.invoke(
      authConfirmAccessReset,
      { body: { token, newPassword } },
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
}
