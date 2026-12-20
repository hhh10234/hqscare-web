import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ConfirmPasswordResetRequest as ConfirmPasswordResetCommand } from '@api/models/confirm-password-reset-request';
import { authConfirmPasswordReset } from '@api/fn/auth/auth-confirm-password-reset';
import { authRequestPasswordReset } from '@api/fn/auth/auth-request-password-reset';
import { AuthService } from '@core/auth/auth.service';
import { RESET_REQUEST_OWNERSHIP } from '@core/constants/http-context.constants';
import {
  HandledHttpError,
  isProblemDetails,
  parseRetryAfterHeader,
  ValidationErrors,
} from '@core/http/utils/http-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { environment } from '@env/environment';
import { filter, firstValueFrom } from 'rxjs';
import {
  DEFAULT_COOLDOWN_SECONDS,
  NOTICE_TICKET_TTL_MS,
} from '../constants/password-recovery.constants';
import {
  ActiveMutationLock,
  RecoveryOperationResult,
  SuccessNoticeTicket,
} from '../models/password-recovery.model';

/**
 * Root service coordinating the password recovery lifecycle, in-memory recovery context,
 * mutation locking, countdown timer deadlines, Q5 durable latch, and one-time notice tickets.
 */
@Injectable({
  providedIn: 'root',
})
export class PasswordRecoveryService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  /** Durable Q5 latch indicating connection/server uncertainty on confirm, requiring a fresh code. */
  readonly requiresNewCode = signal<boolean>(false);

  /** Active in-flight network mutation indicator for submit/resend loading states. */
  readonly isPendingMutation = signal<boolean>(false);

  /** Epoch timestamp deadline for Request and Resend cooldown (Group 1). */
  readonly cooldownDeadline = signal<number>(0);

  /** Epoch timestamp deadline for Confirm submission rate limit (Group 2). */
  readonly confirmCooldownDeadline = signal<number>(0);

  /** Reactive high-frequency timestamp updated by countdown interval or window focus. */
  readonly currentTimestamp = signal<number>(Date.now());

  /** Transient in-memory email recorded upon HTTP 202 receipt. */
  readonly recoveryEmail = signal<string | null>(null);

  /** Monotonically increasing context generation invalidated on external navigation, checking, or epoch change. */
  readonly activeContextGeneration = signal<number>(0);

  /** Active page lease identity held by currently mounted Forgot or Reset component. */
  readonly activePageLeaseId = signal<string | null>(null);

  /** Committed session epoch acknowledged by service after state transitions. */
  readonly committedSessionEpoch = signal<number>(this.authService.currentEpoch);

  /** Current active operation identifier. */
  readonly currentOperationId = signal<number>(0);

  /** Remaining seconds until Group 1 cooldown expires. */
  readonly remainingCooldownSeconds = computed<number>(() => {
    const diff = Math.ceil((this.cooldownDeadline() - this.currentTimestamp()) / 1000);
    return diff > 0 ? diff : 0;
  });

  /** Remaining seconds until Group 2 confirm rate limit cooldown expires. */
  readonly remainingConfirmCooldownSeconds = computed<number>(() => {
    const diff = Math.ceil((this.confirmCooldownDeadline() - this.currentTimestamp()) / 1000);
    return diff > 0 ? diff : 0;
  });

  private activeMutationLock: ActiveMutationLock | null = null;
  private successTicket: SuccessNoticeTicket | null = null;
  private timerIntervalId: ReturnType<typeof setInterval> | null = null;
  private opCounter = 0;
  private activeSessionEpoch: number = this.authService.currentEpoch;

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((event) => {
        const url = event.urlAfterRedirects;
        const isRecovery =
          url.startsWith('/auth/forgot-password') || url.startsWith('/auth/reset-password');
        const isLogin = url.startsWith('/auth/login');
        if (!isRecovery && !isLogin) {
          this.clearContext();
        } else if (!isRecovery) {
          this.resetRecoveryState();
        }
      });

    effect(() => {
      const state = this.authService.sessionState();
      const epoch = this.authService.sessionEpoch();

      // 1. Session Epoch thay đổi:
      if (epoch !== this.activeSessionEpoch) {
        this.activeSessionEpoch = epoch;
        this.clearContext();

        if (state === 'authenticated') {
          this.committedSessionEpoch.set(epoch);
          this.leaveRecoveryIfRouteActive();
          return;
        }

        if (state === 'checking') {
          return;
        }

        if (state === 'anonymous') {
          this.committedSessionEpoch.set(epoch);
          if (this.isCurrentlyOnResetPage()) {
            this.navigateToForgotIfRecoveryRouteActive();
          }
          return;
        }
      }

      // 2. Chuyển sang checking trong CÙNG epoch:
      if (state === 'checking') {
        this.activeContextGeneration.update((g) => g + 1);
        this.activePageLeaseId.set(null);
        return;
      }

      // 3. Chuyển sang authenticated trong CÙNG epoch:
      if (state === 'authenticated') {
        this.clearContext();
        this.committedSessionEpoch.set(epoch);
        this.leaveRecoveryIfRouteActive();
        return;
      }

      // 4. Settled anonymous (sau checking):
      if (state === 'anonymous') {
        if (this.isCurrentlyOnResetPage() && this.recoveryEmail() === null) {
          this.activePageLeaseId.set(null);
          this.committedSessionEpoch.set(epoch);
          this.navigateToForgotIfRecoveryRouteActive();
          return;
        }

        this.committedSessionEpoch.set(epoch);
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', () => this.refreshTimestamp());
      document.addEventListener('visibilitychange', () => this.refreshTimestamp());
    }
  }

  /**
   * Refreshes the internal reactive timestamp to current system time.
   */
  private refreshTimestamp(): void {
    this.currentTimestamp.set(Date.now());
  }

  /**
   * Starts the 1-second tick interval timer if at least one cooldown deadline is active.
   */
  private ensureTimerRunning(): void {
    if (this.timerIntervalId !== null) {
      return;
    }
    this.timerIntervalId = setInterval(() => {
      const now = Date.now();
      this.currentTimestamp.set(now);
      if (this.cooldownDeadline() <= now && this.confirmCooldownDeadline() <= now) {
        this.stopTimer();
      }
    }, 1000);
  }

  /**
   * Stops the tick interval timer.
   */
  private stopTimer(): void {
    if (this.timerIntervalId !== null) {
      clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
  }

  /**
   * Checks whether the current active browser URL belongs to the reset password route.
   *
   * @returns {boolean} True if on the reset password route, false otherwise.
   */
  private isCurrentlyOnResetPage(): boolean {
    return this.router.url.includes(ROUTE_LINKS.resetPassword.router);
  }

  /**
   * Sends a newly authenticated user from an active recovery route to the overview.
   */
  private leaveRecoveryIfRouteActive(): void {
    const currentUrl = this.router.url;
    const isRecoveryRoute =
      currentUrl.includes(ROUTE_LINKS.forgotPassword.router) ||
      currentUrl.includes(ROUTE_LINKS.resetPassword.router);
    if (isRecoveryRoute && this.router.getCurrentNavigation() === null) {
      void this.router.navigate([ROUTE_LINKS.overview.router]);
    }
  }

  /**
   * Navigates from reset password to forgot password if recovery context was lost and no competing navigation is underway.
   */
  private navigateToForgotIfRecoveryRouteActive(): void {
    const currentUrl = this.router.url;
    const isResetRoute = currentUrl.includes(ROUTE_LINKS.resetPassword.router);
    if (isResetRoute && this.router.getCurrentNavigation() === null) {
      void this.router.navigate([ROUTE_LINKS.forgotPassword.router]);
    }
  }

  /**
   * Registers a page lease identity when a recovery component mounts, enforcing two-way validation handshake.
   *
   * @param leaseId - The component-generated unique mount identity string.
   * @param expectedEpoch - The session epoch observed by the component.
   * @param page - The page type ('forgot' | 'reset').
   * @returns {boolean} True if the lease is granted, false otherwise.
   */
  registerPageLease(leaseId: string, expectedEpoch: number, page: 'forgot' | 'reset'): boolean {
    if (
      this.committedSessionEpoch() !== expectedEpoch ||
      expectedEpoch !== this.authService.sessionEpoch() ||
      this.authService.sessionState() !== 'anonymous'
    ) {
      return false;
    }

    if (page === 'reset' && this.recoveryEmail() === null) {
      this.activePageLeaseId.set(null);
      this.navigateToForgotIfRecoveryRouteActive();
      return false;
    }

    this.activePageLeaseId.set(leaseId);
    return true;
  }

  /**
   * Unregisters a page lease identity when a recovery component unmounts.
   *
   * @param leaseId - The lease identity string to unregister, or null.
   */
  unregisterPageLease(leaseId: string | null): void {
    if (leaseId !== null && this.activePageLeaseId() === leaseId) {
      this.activePageLeaseId.set(null);
    }
  }

  /**
   * Checks whether a provided lease identity matches the active granted page lease and current anonymous state.
   *
   * @param leaseId - The component-held lease identity string, or null.
   * @returns {boolean} True if the lease is currently valid and active, false otherwise.
   */
  hasValidLease(leaseId: string | null): boolean {
    if (leaseId === null) {
      return false;
    }
    return (
      this.activePageLeaseId() === leaseId &&
      this.authService.sessionState() === 'anonymous' &&
      this.committedSessionEpoch() === this.authService.sessionEpoch()
    );
  }

  /**
   * Increments the context generation and revokes current lease, rendering in-flight responses stale.
   */
  invalidateContext(): void {
    this.activeContextGeneration.update((g) => g + 1);
    this.activePageLeaseId.set(null);
  }

  /**
   * Resets active inputs, countdown deadlines, and latch state while preserving any generated success notice ticket.
   */
  private resetRecoveryState(): void {
    this.recoveryEmail.set(null);
    this.cooldownDeadline.set(0);
    this.confirmCooldownDeadline.set(0);
    this.requiresNewCode.set(false);
    this.stopTimer();
    this.invalidateContext();
  }

  /**
   * Resets all recovery context state, email, deadlines, and tickets while preserving active network lock.
   */
  clearContext(): void {
    this.successTicket = null;
    this.resetRecoveryState();
  }

  /**
   * Validates whether an operation snapshot matches the active context, lease, generation, and session.
   *
   * @param opId - The operation identifier.
   * @param leaseId - The caller component lease identity.
   * @param gen - The context generation recorded at operation launch.
   * @param epoch - The session epoch recorded at operation launch.
   * @returns {boolean} True if the operation is current and authorized to modify UI/state, otherwise false.
   */
  isOperationCurrent(opId: number, leaseId: string, gen: number, epoch: number): boolean {
    return (
      opId === this.currentOperationId() &&
      leaseId === this.activePageLeaseId() &&
      gen === this.activeContextGeneration() &&
      epoch === this.authService.currentEpoch &&
      this.authService.sessionState() === 'anonymous'
    );
  }

  /**
   * Dispatches a request to initiate password recovery by sending a reset code to the specified email.
   *
   * @param email - The user's account email address.
   * @param leaseId - The caller component lease identity.
   * @returns {Promise<RecoveryOperationResult>} A Promise resolving to success, stale, or handled-error.
   */
  async requestPasswordReset(email: string, leaseId: string): Promise<RecoveryOperationResult> {
    if (this.activePageLeaseId() !== leaseId) {
      return { status: 'stale' };
    }
    if (this.remainingCooldownSeconds() > 0) {
      return { status: 'handled-error', error: new Error('Cooldown active') };
    }
    if (this.activeMutationLock !== null) {
      return { status: 'stale' };
    }
    if (this.authService.sessionState() !== 'anonymous') {
      return { status: 'stale' };
    }

    const opId = ++this.opCounter;
    this.currentOperationId.set(opId);
    const capturedGen = this.activeContextGeneration();
    const capturedEpoch = this.authService.currentEpoch;

    this.activeMutationLock = { opId, generation: capturedGen, type: 'request' };
    this.isPendingMutation.set(true);

    const context = new HttpContext().set(RESET_REQUEST_OWNERSHIP, () =>
      this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch),
    );

    try {
      await firstValueFrom(
        authRequestPasswordReset(this.http, environment.apiBaseUrl, { body: { email } }, context),
      );

      if (!this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch)) {
        return { status: 'stale' };
      }

      this.recoveryEmail.set(email);
      this.requiresNewCode.set(false);
      const newDeadline = Date.now() + DEFAULT_COOLDOWN_SECONDS * 1000;
      this.cooldownDeadline.set(newDeadline);
      this.currentTimestamp.set(Date.now());
      this.ensureTimerRunning();
      return { status: 'success' };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch)) {
        return { status: 'stale' };
      }

      let retryAfter: number | null | undefined = null;
      if (err instanceof HandledHttpError && err.status === 429) {
        retryAfter = err.retryAfter;
      } else if (err instanceof HttpErrorResponse && err.status === 429) {
        retryAfter = parseRetryAfterHeader(err.headers.get('Retry-After'));
      }

      if (retryAfter !== null && retryAfter !== undefined) {
        const candidate = Date.now() + retryAfter * 1000;
        const existing = this.cooldownDeadline();
        this.cooldownDeadline.set(Math.max(existing, candidate));
        this.currentTimestamp.set(Date.now());
        this.ensureTimerRunning();
      }

      return { status: 'handled-error', error: err };
    } finally {
      if (this.activeMutationLock?.opId === opId) {
        this.activeMutationLock = null;
        this.isPendingMutation.set(false);
      }
    }
  }

  /**
   * Dispatches a confirmation request with the reset code and new password.
   *
   * @param command - The confirmation parameters including code, email, and new password.
   * @param leaseId - The caller component lease identity.
   * @returns {Promise<RecoveryOperationResult>} A Promise resolving to success, stale, or handled-error.
   */
  async confirmPasswordReset(
    command: ConfirmPasswordResetCommand,
    leaseId: string,
  ): Promise<RecoveryOperationResult> {
    if (this.activePageLeaseId() !== leaseId) {
      return { status: 'stale' };
    }
    if (this.requiresNewCode()) {
      return { status: 'handled-error', error: new Error('Requires new code') };
    }
    if (this.remainingConfirmCooldownSeconds() > 0) {
      return { status: 'handled-error', error: new Error('Confirm cooldown active') };
    }
    if (this.activeMutationLock !== null) {
      return { status: 'stale' };
    }
    if (this.authService.sessionState() !== 'anonymous') {
      return { status: 'stale' };
    }

    const opId = ++this.opCounter;
    this.currentOperationId.set(opId);
    const capturedGen = this.activeContextGeneration();
    const capturedEpoch = this.authService.currentEpoch;

    this.activeMutationLock = { opId, generation: capturedGen, type: 'confirm' };
    this.isPendingMutation.set(true);

    const context = new HttpContext().set(RESET_REQUEST_OWNERSHIP, () =>
      this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch),
    );

    try {
      await firstValueFrom(
        authConfirmPasswordReset(this.http, environment.apiBaseUrl, { body: command }, context),
      );

      if (!this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch)) {
        return { status: 'stale' };
      }

      const ticket: SuccessNoticeTicket = {
        ticketId: 'ticket-' + Date.now(),
        targetRoute: ROUTE_LINKS.login.router,
        createdAt: Date.now(),
        originEpoch: capturedEpoch,
        summaryKey: 'Password Reset Successful',
        detailKey:
          'Your password has been reset successfully. Prior sessions have been revoked. Please sign in with your username and new password.',
      };
      this.successTicket = ticket;
      this.resetRecoveryState();
      return { status: 'success' };
    } catch (err: unknown) {
      if (!this.isOperationCurrent(opId, leaseId, capturedGen, capturedEpoch)) {
        return { status: 'stale' };
      }

      const status =
        err instanceof HandledHttpError
          ? err.status
          : err instanceof HttpErrorResponse
            ? err.status
            : isProblemDetails(err)
              ? err.status
              : null;

      if (status === 429) {
        let retryAfter: number | null | undefined = null;
        if (err instanceof HandledHttpError) {
          retryAfter = err.retryAfter;
        } else if (err instanceof HttpErrorResponse) {
          retryAfter = parseRetryAfterHeader(err.headers.get('Retry-After'));
        }

        if (typeof retryAfter === 'number' && retryAfter >= 0 && retryAfter <= 300) {
          const candidate = Date.now() + retryAfter * 1000;
          const existing = this.confirmCooldownDeadline();
          this.confirmCooldownDeadline.set(Math.max(existing, candidate));
          this.currentTimestamp.set(Date.now());
          this.ensureTimerRunning();
        }
        return { status: 'handled-error', error: err };
      }

      if (isProblemDetails(err) && err.status === 401) {
        return { status: 'handled-error', error: err };
      }

      if (err instanceof ValidationErrors || (isProblemDetails(err) && err.status === 400)) {
        return { status: 'handled-error', error: err };
      }

      // Q5: Network / 409 / 5xx error on confirm activates durable latch
      this.requiresNewCode.set(true);
      return { status: 'handled-error', error: err };
    } finally {
      if (this.activeMutationLock?.opId === opId) {
        this.activeMutationLock = null;
        this.isPendingMutation.set(false);
      }
    }
  }

  /**
   * Consumes and clears the one-time success notice ticket if still valid within TTL.
   *
   * @returns {SuccessNoticeTicket | null} The unexpired success notice ticket, or null.
   */
  consumeSuccessNotice(): SuccessNoticeTicket | null {
    const ticket = this.successTicket;
    this.successTicket = null;
    if (!ticket) {
      return null;
    }
    if (Date.now() - ticket.createdAt > NOTICE_TICKET_TTL_MS) {
      return null;
    }
    return ticket;
  }
}
