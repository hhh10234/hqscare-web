import { inject, Injectable, isDevMode, linkedSignal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

/**
 * Service managing DEV-ONLY Sample Mode for UC-083 to UC-087 Monitoring screens.
 * Ensures synthetic preview data is only available in development environments.
 * Sample Mode provides transparent banners, never executes mutations, and can be toggled off
 * immediately to revert to live backend data.
 * Bound to the current authentication epoch so logout or session change resets sample mode (R4).
 */
@Injectable({
  providedIn: 'root',
})
export class MonitoringDevSampleService {
  private readonly authService = inject(AuthService);

  /**
   * True if Angular application is running in development mode.
   */
  readonly isDev = isDevMode();

  /**
   * Active state of sample mode, bound to auth epoch via linkedSignal.
   */
  readonly isSampleModeActive = linkedSignal<number, boolean>({
    source: () => this.authService.sessionEpoch(),
    computation: () => false,
  });

  /**
   * Toggles sample mode on/off.
   */
  toggleSampleMode(): void {
    if (this.isDev) {
      this.isSampleModeActive.update((active) => !active);
    }
  }

  /**
   * Enables sample mode.
   */
  enableSampleMode(): void {
    if (this.isDev) {
      this.isSampleModeActive.set(true);
    }
  }

  /**
   * Disables sample mode and returns to live API mode.
   */
  disableSampleMode(): void {
    this.isSampleModeActive.set(false);
  }
}
