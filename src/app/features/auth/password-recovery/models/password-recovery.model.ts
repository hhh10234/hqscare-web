import { FormControl } from '@angular/forms';

/**
 * Transient one-time success notice ticket presented upon navigation to Login after successful password reset.
 */
export interface SuccessNoticeTicket {
  readonly ticketId: string;
  readonly targetRoute: string;
  readonly createdAt: number;
  readonly originEpoch: number;
  readonly summaryKey: string;
  readonly detailKey: string;
}

/**
 * In-flight mutation network lock descriptor tracking active HTTP request identity and generation.
 */
export interface ActiveMutationLock {
  readonly opId: number;
  readonly generation: number;
  readonly type: 'request' | 'confirm';
}

/**
 * Discriminated union outcome for password recovery service operations.
 */
export type RecoveryOperationResult =
  { status: 'success' } | { status: 'stale' } | { status: 'handled-error'; error: unknown };

/**
 * Strongly typed reactive form controls for the Forgot Password page.
 */
export interface ForgotPasswordFormGroup {
  email: FormControl<string>;
}

/**
 * Strongly typed reactive form controls for the Reset Password page.
 */
export interface ResetPasswordFormGroup {
  code: FormControl<string>;
  newPassword: FormControl<string>;
  confirmPassword: FormControl<string>;
}
