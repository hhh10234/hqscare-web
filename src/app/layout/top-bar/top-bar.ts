import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ThemeService } from '@core/theme/theme.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { ToggleSwitch, ToggleSwitchChangeEvent } from 'primeng/toggleswitch';

/**
 * TopBar presentation and control component.
 * Owns the sidebar toggle button, brand text, current route title,
 * and global theme/language switch controls.
 */
@Component({
  selector: 'app-top-bar',
  imports: [Button, ToggleSwitch, FormsModule, TranslatePipe],
  templateUrl: './top-bar.html',
  styles: [':host { display: contents; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopBar {
  protected readonly themeService = inject(ThemeService);

  public readonly isMobileViewport = input<boolean>(false);
  public readonly isMobileDrawerOpen = input<boolean>(false);
  public readonly isDesktopSidebarCollapsed = input<boolean>(false);
  public readonly currentRouteTitle = input<string>('');

  public readonly toggleSidebar = output<void>();

  @ViewChild('toggleButton', { read: ElementRef })
  protected readonly toggleButtonHost?: ElementRef<HTMLElement>;

  protected readonly toggleButtonPt = computed(() => ({
    root: {
      'aria-expanded': String(this.isMobileDrawerOpen()),
      'aria-controls': 'app-mobile-drawer',
    },
  }));

  /**
   * Handles clicking the toggle button to emit sidebar toggle event.
   *
   * @returns Void.
   */
  protected onToggleClick(): void {
    this.toggleSidebar.emit();
  }

  /**
   * Handles toggling between light and dark themes via ToggleSwitch.
   *
   * @param {ToggleSwitchChangeEvent} event - The toggle switch change event containing the checked state.
   * @returns Void.
   */
  protected onThemeToggle(event: ToggleSwitchChangeEvent): void {
    this.themeService.setTheme(event.checked ? 'dark' : 'light');
  }

  /**
   * Focuses the native HTML button inside the sidebar toggle component if mounted and connected.
   *
   * @returns {boolean} True if the native button was successfully focused, false otherwise.
   */
  public focusToggleButton(): boolean {
    const btn = this.getNativeButton();
    if (btn && btn.isConnected && typeof document !== 'undefined' && document.contains(btn)) {
      btn.focus();
      return true;
    }
    return false;
  }

  /**
   * Retrieves the native HTMLButtonElement from the toggle button host element.
   *
   * @returns {HTMLButtonElement | null} The native button element, or null if unmounted.
   */
  private getNativeButton(): HTMLButtonElement | null {
    const host = this.toggleButtonHost?.nativeElement;
    if (!host) {
      return null;
    }
    if (host instanceof HTMLButtonElement) {
      return host;
    }
    const innerBtn = host.querySelector('button');
    if (innerBtn instanceof HTMLButtonElement) {
      return innerBtn;
    }
    return null;
  }
}
