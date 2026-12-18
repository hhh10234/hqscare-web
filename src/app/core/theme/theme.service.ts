import { Injectable, signal } from '@angular/core';
import { ThemeMode } from './models/theme.model';
import { isValidThemeMode } from './utils/theme.util';

const STORAGE_KEY = 'app.theme';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly theme = signal<ThemeMode>('system');
  readonly isDark = signal<boolean>(false);

  private mediaQueryList: MediaQueryList | null = null;
  /**
   * Responds to system color scheme changes when the current theme mode is set to 'system'.
   * @param event - The media query list event indicating dark mode match status.
   */
  private readonly mediaListener = (event: MediaQueryListEvent): void => {
    if (this.theme() === 'system') {
      this.updateEffectiveTheme(event.matches);
    }
  };

  /**
   * Initializes theme configuration from persistent storage and attaches system preference listeners.
   */
  init(): void {
    const saved = this.readStorage();
    this.setupMediaListener();
    this.applyTheme(saved);
  }

  /**
   * Updates the theme mode, saves the selection to local storage, and applies DOM classes.
   * @param mode - The desired theme mode ('light', 'dark', or 'system').
   */
  setTheme(mode: ThemeMode): void {
    const validMode: ThemeMode = isValidThemeMode(mode) ? mode : 'system';
    this.saveStorage(validMode);
    this.applyTheme(validMode);
  }

  /**
   * Toggles the current theme between light and dark modes based on effective dark state.
   */
  toggleTheme(): void {
    const nextMode: ThemeMode = this.isDark() ? 'light' : 'dark';
    this.setTheme(nextMode);
  }

  /**
   * Evaluates the effective darkness for the given mode and updates reactive theme signals and DOM classes.
   * @param mode - The theme mode to apply.
   */
  private applyTheme(mode: ThemeMode): void {
    this.theme.set(mode);

    const effectiveDark =
      mode === 'dark' ? true : mode === 'light' ? false : this.getSystemPreference();

    this.updateEffectiveTheme(effectiveDark);
  }

  /**
   * Synchronizes the effective dark mode state to the reactive signal and document root element class.
   * @param dark - Whether dark mode styling should be active.
   */
  private updateEffectiveTheme(dark: boolean): void {
    this.isDark.set(dark);
    if (typeof document !== 'undefined' && document.documentElement) {
      if (dark) {
        document.documentElement.classList.add('app-dark');
      } else {
        document.documentElement.classList.remove('app-dark');
      }
    }
  }

  /**
   * Queries the browser media query API to detect if the OS prefers dark color schemes.
   * @returns {boolean} True if the system prefers dark mode, otherwise false.
   */
  private getSystemPreference(): boolean {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      } catch {
        return false;
      }
    }
    return false;
  }

  /**
   * Binds an event listener to the prefers-color-scheme media query to track dynamic system theme changes.
   */
  private setupMediaListener(): void {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        this.mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
        if (typeof this.mediaQueryList.addEventListener === 'function') {
          this.mediaQueryList.addEventListener('change', this.mediaListener);
        }
      } catch {
        this.mediaQueryList = null;
      }
    }
  }

  /**
   * Retrieves the previously stored theme mode from local storage, falling back to 'system'.
   * @returns {ThemeMode} The stored theme mode or 'system' fallback if absent or invalid.
   */
  private readStorage(): ThemeMode {
    try {
      if (typeof localStorage !== 'undefined') {
        const value = localStorage.getItem(STORAGE_KEY);
        if (isValidThemeMode(value)) {
          return value;
        }
      }
    } catch {
      // Storage unavailable or blocked
    }
    return 'system';
  }

  /**
   * Persists the selected theme mode into local storage.
   * @param mode - The theme mode to store.
   */
  private saveStorage(mode: ThemeMode): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, mode);
      }
    } catch {
      // Storage unavailable or blocked
    }
  }
}
