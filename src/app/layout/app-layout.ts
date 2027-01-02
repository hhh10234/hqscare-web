import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  signal,
  ViewChild,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRouteSnapshot,
  ChildrenOutletContexts,
  NavigationEnd,
  PRIMARY_OUTLET,
  Router,
  RouterOutlet,
} from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import {
  PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY,
  PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY,
} from '@core/http/constants/http-error.constants';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { ThemeService } from '@core/theme/theme.service';
import { TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { filter, merge } from 'rxjs';

import { Sidebar } from './sidebar/sidebar';
import { TopBar } from './top-bar/top-bar';
import { OrchardPicker } from './orchard-picker/orchard-picker';
import { SelectedOrchardContextService as OrchardContextService } from '@core/orchard-context/services/selected-orchard-context.service';

/**
 * Injection token providing the route registry for AppLayout navigation.
 * Defaults to the production ROUTES_REGISTRY.
 */
export const APP_ROUTES_REGISTRY = new InjectionToken<RouterChildModel>('APP_ROUTES_REGISTRY', {
  providedIn: 'root',
  factory: () => ROUTES_REGISTRY,
});

/**
 * Main application shell layout component.
 * Coordinates responsive layout state between TopBar header and Sidebar navigation,
 * and hosts the primary router outlet.
 */
@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, TopBar, Sidebar, OrchardPicker],
  templateUrl: './app-layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppLayout {
  protected readonly themeService = inject(ThemeService);
  protected readonly languageService = inject(LanguageService);
  protected readonly authService = inject(AuthService);
  protected readonly orchardContext = inject(OrchardContextService);
  protected readonly orchardWorkspaceKey = computed(() => [
    this.orchardContext.selectionRevision(),
  ]);
  protected readonly routesRegistry = inject(APP_ROUTES_REGISTRY);
  private readonly router = inject(Router);
  protected readonly usesSelectedOrchard = signal(this.isSelectedOrchardRoute());
  private readonly translateService = inject(TranslateService);
  private readonly messageService = inject(MessageService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly outletContexts = inject(ChildrenOutletContexts);

  @ViewChild('topBar')
  protected topBar?: TopBar;

  @ViewChild('sidebar')
  protected sidebar?: Sidebar;

  protected readonly isMobileDrawerOpen = signal(false);
  protected readonly isDesktopSidebarCollapsed = signal(false);
  protected readonly isMobileViewport = signal(false);

  private readonly langChangeTrigger = toSignal(
    merge(this.translateService.onLangChange, this.translateService.onTranslationChange),
    { initialValue: null },
  );

  protected readonly currentTitleKey = signal<string | undefined>(this.getCurrentRouteTitleKey());

  protected readonly currentRouteTitle = computed<string>(() => {
    this.langChangeTrigger();
    const key = this.currentTitleKey();
    if (!key) {
      return '';
    }
    const translated = this.translateService.instant(key);
    return translated || key;
  });

  constructor() {
    effect(() => {
      if (
        this.authService.sessionState() === 'authenticated' &&
        this.authService.currentRole() === 'OrchardOwner' &&
        this.usesSelectedOrchard()
      ) {
        untracked(() => {
          void this.orchardContext.ensureInitialized();
        });
      }
    });
    const unregister = this.orchardContext.registerSwitchGuard(() => this.confirmOrchardSwitch());
    this.destroyRef.onDestroy(unregister);
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.usesSelectedOrchard.set(this.isSelectedOrchardRoute());
        this.currentTitleKey.set(this.getCurrentRouteTitleKey());
        if (this.isMobileDrawerOpen()) {
          this.closeMobileDrawer();
        }
        const currentPath = (this.router.url || '').split(/[?#;]/)[0];
        if (
          this.authService.sessionState() === 'authenticated' &&
          (this.authService.mustChangePassword?.() ?? false) &&
          Boolean(currentPath) &&
          currentPath !== ROUTE_LINKS.profile.router
        ) {
          const summary =
            this.translateService.instant(PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY) ||
            PASSWORD_CHANGE_REQUIRED_SUMMARY_KEY;
          const detail =
            this.translateService.instant(PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY) ||
            PASSWORD_CHANGE_REQUIRED_MESSAGE_KEY;
          this.messageService?.add({ severity: 'warn', summary, detail });
          void this.router.navigate([ROUTE_LINKS.profile.router]);
        }
      });

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mediaQuery = window.matchMedia('(min-width: 48rem)');
      this.isMobileViewport.set(!mediaQuery.matches);

      const handleBreakpointChange = (e: MediaQueryListEvent | MediaQueryList): void => {
        const isMobile = !e.matches;
        this.isMobileViewport.set(isMobile);
        if (!isMobile && this.isMobileDrawerOpen()) {
          this.closeMobileDrawer();
        }
      };

      mediaQuery.addEventListener('change', handleBreakpointChange);
      this.destroyRef.onDestroy(() => {
        mediaQuery.removeEventListener('change', handleBreakpointChange);
      });
    }
  }

  /**
   * Limits orchard selection to the map and reporting workspaces.
   * @returns Whether the current URL belongs to FE03 or FE07.
   */
  private isSelectedOrchardRoute(): boolean {
    const path = (this.router.url || '').split(/[?#;]/)[0];
    return [
      ROUTE_LINKS.orchardMap.router,
      ROUTE_LINKS.overview.router,
      ROUTES_REGISTRY.monitoring.router,
    ].some((prefix) => path === prefix || path.startsWith(prefix + '/'));
  }

  /**
   * Delegates draft and pending-operation checks to every active routed workspace.
   * @returns {Promise<boolean>} Whether the current orchard can be discarded safely.
   */
  private async confirmOrchardSwitch(): Promise<boolean> {
    let context = this.outletContexts.getContext(PRIMARY_OUTLET);
    while (context) {
      const component: unknown = context.outlet?.isActivated ? context.outlet.component : null;
      if (typeof component === 'object' && component !== null) {
        if ('canTransition' in component && typeof component.canTransition === 'function') {
          if ((await component.canTransition()) !== true) {
            return false;
          }
        } else if (
          'hasUnsavedChanges' in component &&
          typeof component.hasUnsavedChanges === 'function' &&
          component.hasUnsavedChanges()
        ) {
          const confirmed =
            'confirmDiscardChanges' in component &&
            typeof component.confirmDiscardChanges === 'function'
              ? await component.confirmDiscardChanges()
              : typeof window !== 'undefined' &&
                window.confirm(
                  this.translateService.instant(
                    'You have unsaved changes. Discard them and switch orchards?',
                  ),
                );
          if (confirmed !== true) {
            return false;
          }
        }
      }
      context = context.children.getContext(PRIMARY_OUTLET);
    }
    return true;
  }

  /**
   * Handles sidebar toggle event emitted by TopBar on mobile viewports.
   * On desktop, the sidebar is permanently open and non-collapsible.
   *
   * @returns Void.
   */
  protected onToggleSidebar(): void {
    if (this.isMobileViewport()) {
      if (this.isMobileDrawerOpen()) {
        this.closeMobileDrawer();
      } else {
        this.isMobileDrawerOpen.set(true);
      }
    }
  }

  /**
   * Handles mobile drawer visibility changes emitted by Sidebar.
   *
   * @param {boolean} isOpen - The new drawer visibility.
   * @returns Void.
   */
  protected onMobileDrawerChange(isOpen: boolean): void {
    this.isMobileDrawerOpen.set(isOpen);
  }

  /**
   * Handles mobile drawer closed event emitted by Sidebar after overlay unmount.
   * Restores focus to the native toggle button inside TopBar.
   *
   * @returns Void.
   */
  protected onMobileDrawerClosed(): void {
    if (!this.isMobileDrawerOpen()) {
      this.topBar?.focusToggleButton();
    }
  }

  /**
   * Handles user logout requested from Sidebar navigation.
   *
   * @returns Void.
   */
  protected onLogoutRequested(): void {
    void this.authService.logout();
    this.closeMobileDrawer();
  }

  /**
   * Closes the mobile drawer.
   *
   * @returns Void.
   */
  protected closeMobileDrawer(): void {
    if (this.isMobileDrawerOpen()) {
      this.isMobileDrawerOpen.set(false);
    }
  }

  /**
   * Traverses the active router state snapshot to extract the deepest primary route's title key.
   *
   * @returns {string | undefined} The i18n title key or undefined if not specified.
   */
  private getCurrentRouteTitleKey(): string | undefined {
    let current: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    let title: string | undefined = current.title;
    while (current.firstChild) {
      current = current.firstChild;
      if (current.outlet === 'primary') {
        title = current.title ?? title;
      }
    }
    return title;
  }
}
