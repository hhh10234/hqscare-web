import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, OnDestroy, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { Api } from '@api/api';
import { accountGetMyProfile } from '@api/fn/account/account-get-my-profile';
import { UserProfileResponse as UserProfileDto } from '@api/models/user-profile-response';
import { AuthService } from '@core/auth/auth.service';

/**
 * Singleton service providing read-only user profile data and lifecycle management.
 * Coordinates with AuthService to load profile data upon authenticated sessions,
 * deduplicates concurrent consumer requests, masks stale profile projections synchronously,
 * and cancels in-flight HTTP requests via Observable subscriptions across session transitions.
 */
@Injectable({
  providedIn: 'root',
})
export class ProfileService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);

  private readonly _rawProfile = signal<{ epoch: number; data: UserProfileDto } | null>(null);
  private readonly _loadingEpoch = signal<number | null>(null);
  private readonly _errorEpoch = signal<number | null>(null);

  private activeSub: Subscription | null = null;
  private attemptedEpoch: number | null = null;

  /**
   * Public readonly signal projecting current user profile data.
   * Synchronously masks data if the active session is not authenticated or if the profile belongs to a previous epoch.
   */
  readonly profile = computed<UserProfileDto | null>(() => {
    if (this.authService.sessionState() !== 'authenticated') {
      return null;
    }
    const currentEpoch = this.authService.sessionEpoch();
    const raw = this._rawProfile();
    return raw && raw.epoch === currentEpoch ? raw.data : null;
  });

  /**
   * Public readonly signal projecting current username.
   * Returns empty string if profile is not loaded or during loading/error states.
   */
  readonly username = computed<string>(() => {
    return this.profile()?.username ?? '';
  });

  /**
   * Public readonly signal projecting current user role.
   * Prioritizes non-empty profile role, falling back to AuthService.currentRole() when authenticated.
   */
  readonly role = computed<string | null>(() => {
    if (this.authService.sessionState() !== 'authenticated') {
      return null;
    }
    const profileRole = this.profile()?.role?.trim();
    return profileRole ? profileRole : this.authService.currentRole();
  });

  /**
   * Public readonly signal indicating whether a profile fetch is actively loading for the current session epoch.
   */
  readonly isLoading = computed<boolean>(() => {
    if (this.authService.sessionState() !== 'authenticated') {
      return false;
    }
    const currentEpoch = this.authService.sessionEpoch();
    return this._loadingEpoch() === currentEpoch;
  });

  /**
   * Public readonly signal indicating whether the profile fetch failed for the current session epoch.
   */
  readonly hasError = computed<boolean>(() => {
    if (this.authService.sessionState() !== 'authenticated') {
      return false;
    }
    const currentEpoch = this.authService.sessionEpoch();
    return this._errorEpoch() === currentEpoch;
  });

  constructor() {
    effect(() => {
      const state = this.authService.sessionState();
      const epoch = this.authService.sessionEpoch();

      untracked(() => {
        if (state !== 'authenticated') {
          this.cancelPendingRequest();
          this._rawProfile.set(null);
          this._loadingEpoch.set(null);
          this._errorEpoch.set(null);
          this.attemptedEpoch = null;
          return;
        }

        if (this.attemptedEpoch === epoch) {
          return;
        }

        this.fetchProfileForEpoch(epoch);
      });
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingRequest();
  }

  /**
   * Refetches the shared profile projection for the active session, e.g. after the user edits it.
   * Does nothing while the session is not authenticated.
   */
  reload(): void {
    if (this.authService.sessionState() !== 'authenticated') return;
    this.fetchProfileForEpoch(this.authService.sessionEpoch());
  }

  /**
   * Dispatches an HTTP request to fetch profile data for the specified target epoch.
   * Cancels any currently pending subscription before initiating a new request.
   *
   * @param {number} targetEpoch - The target session epoch identifier.
   */
  private fetchProfileForEpoch(targetEpoch: number): void {
    this.cancelPendingRequest();

    this.attemptedEpoch = targetEpoch;
    this._loadingEpoch.set(targetEpoch);
    this._errorEpoch.set(null);

    const obs = accountGetMyProfile(this.http, this.api.rootUrl);
    this.activeSub = obs.subscribe({
      next: (resp) => {
        if (
          this.authService.sessionEpoch() === targetEpoch &&
          this.authService.sessionState() === 'authenticated'
        ) {
          this.authService.setMustChangePassword?.(Boolean(resp.body?.mustChangePassword));
          this._rawProfile.set({ epoch: targetEpoch, data: resp.body });
          this._loadingEpoch.set(null);
        }
      },
      error: () => {
        if (
          this.authService.sessionEpoch() === targetEpoch &&
          this.authService.sessionState() === 'authenticated'
        ) {
          this._errorEpoch.set(targetEpoch);
          this._loadingEpoch.set(null);
        }
      },
    });
  }

  /**
   * Unsubscribes and cancels any active in-flight profile HTTP request.
   */
  private cancelPendingRequest(): void {
    if (this.activeSub) {
      this.activeSub.unsubscribe();
      this.activeSub = null;
    }
  }
}
