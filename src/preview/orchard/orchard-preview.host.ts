import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { LanguageService } from '@core/i18n/language.service';
import { ThemeService } from '@core/theme/theme.service';
import { Sidebar } from '@layout/sidebar/sidebar';
import { TopBar } from '@layout/top-bar/top-bar';
import { TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Toast } from 'primeng/toast';
import { merge } from 'rxjs';
import { filter } from 'rxjs/operators';
import {
  getActiveScenario,
  PreviewScenario,
  resetFixtures,
  setActiveScenario,
  SYNTHETIC_ORCHARD_A,
  SYNTHETIC_ORCHARD_B,
} from './orchard-preview.fixtures';

/**
 * Shell host component for the synthetic desktop and mobile preview environment.
 * Composes real production TopBar and Sidebar components matching AppLayout shell structure.
 * Provides an unobtrusive, collapsed-by-default secondary control ribbon for switching synthetic orchards,
 * toggling feature sub-routes, simulating error scenarios, and resetting fixtures.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Toast, ButtonDirective, Sidebar, TopBar],
  template: `
    <div
      class="h-screen flex flex-col bg-surface-50 dark:bg-surface-950 text-color overflow-hidden"
    >
      <!-- Collapsible Secondary Preview Control Ribbon (Collapsed by default, does not replace TopBar) -->
      <header
        class="shrink-0 border-b border-surface bg-surface-0 dark:bg-surface-900 px-3 py-1 z-20 select-none"
      >
        <div class="flex items-center justify-between gap-2">
          <!-- Synthetic Mode Indicator -->
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-surface-100 text-color border border-surface"
            >
              Synthetic preview — no live API
            </span>
            <span class="text-xs font-medium text-muted-color truncate hidden sm:inline">
              UC-033/034 Preview Environment
            </span>
          </div>

          <!-- Ribbon Collapse / Expand Toggle -->
          <div class="flex items-center gap-2 shrink-0">
            <button
              pButton
              type="button"
              size="small"
              severity="secondary"
              [outlined]="true"
              class="text-xs py-1 px-2"
              (click)="toggleToolbar()"
              [title]="
                isToolbarCollapsed() ? 'Expand Preview Controls' : 'Collapse Preview Controls'
              "
              [attr.aria-expanded]="!isToolbarCollapsed()"
            >
              <i [class]="isToolbarCollapsed() ? 'pi pi-chevron-down' : 'pi pi-chevron-up'"></i>
              <span class="ml-1">
                {{ isToolbarCollapsed() ? 'Preview Controls' : 'Hide Controls' }}
              </span>
            </button>
          </div>
        </div>

        <!-- Expanded Preview Controls -->
        @if (!isToolbarCollapsed()) {
          <div
            class="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-surface"
          >
            <!-- Orchard Context Selector -->
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold text-muted-color me-1">Orchard:</span>
              <button
                pButton
                type="button"
                size="small"
                [severity]="activeOrchardId() === orchardA ? 'primary' : 'secondary'"
                [outlined]="activeOrchardId() !== orchardA"
                (click)="switchOrchard(orchardA)"
              >
                Orchard A (Configured)
              </button>
              <button
                pButton
                type="button"
                size="small"
                [severity]="activeOrchardId() === orchardB ? 'primary' : 'secondary'"
                [outlined]="activeOrchardId() !== orchardB"
                (click)="switchOrchard(orchardB)"
              >
                Orchard B (Empty)
              </button>
            </div>

            <!-- Feature Navigation -->
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold text-muted-color me-1">View:</span>
              <button
                pButton
                type="button"
                size="small"
                [severity]="activeFeature() === 'boundary' ? 'primary' : 'secondary'"
                [outlined]="activeFeature() !== 'boundary'"
                (click)="switchFeature('boundary')"
              >
                Boundary
              </button>
              <button
                pButton
                type="button"
                size="small"
                [severity]="activeFeature() === 'zones' ? 'primary' : 'secondary'"
                [outlined]="activeFeature() !== 'zones'"
                (click)="switchFeature('zones')"
              >
                Zones
              </button>
            </div>

            <!-- Scenario Simulation Selector -->
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-xs font-semibold text-muted-color me-1">Scenario:</span>
              <button
                pButton
                type="button"
                size="small"
                severity="info"
                [outlined]="currentScenario() !== 'NORMAL'"
                (click)="setScenario('NORMAL')"
              >
                Normal
              </button>
              <button
                pButton
                type="button"
                size="small"
                severity="warn"
                [outlined]="currentScenario() !== 'PENDING_SAVE'"
                (click)="setScenario('PENDING_SAVE')"
              >
                Delay 4s
              </button>
              <button
                pButton
                type="button"
                size="small"
                severity="danger"
                [outlined]="currentScenario() !== 'ERROR_400'"
                (click)="setScenario('ERROR_400')"
              >
                400
              </button>
              <button
                pButton
                type="button"
                size="small"
                severity="danger"
                [outlined]="currentScenario() !== 'ERROR_409'"
                (click)="setScenario('ERROR_409')"
              >
                409
              </button>
              <button
                pButton
                type="button"
                size="small"
                severity="danger"
                [outlined]="currentScenario() !== 'ERROR_500_UNKNOWN'"
                (click)="setScenario('ERROR_500_UNKNOWN')"
              >
                500
              </button>
            </div>

            <!-- Reset Fixture Button -->
            <div class="flex items-center gap-2">
              <button
                pButton
                type="button"
                size="small"
                severity="secondary"
                [outlined]="true"
                (click)="onReset()"
                title="Reset all in-memory synthetic data"
              >
                Reset State
              </button>
            </div>
          </div>
        }
      </header>

      <!-- App Shell Workspace: Sidebar + TopBar + Main Content -->
      <div class="layout-container flex-1 flex w-full min-h-0 overflow-hidden relative">
        <app-sidebar
          #sidebar
          [isMobileViewport]="isMobileViewport()"
          [isMobileDrawerOpen]="isMobileDrawerOpen()"
          [isDesktopSidebarCollapsed]="isDesktopSidebarCollapsed()"
          [routesRegistry]="routesRegistry"
          (mobileDrawerChange)="onMobileDrawerChange($event)"
          (mobileDrawerClosed)="onMobileDrawerClosed()"
          (logoutRequested)="onLogoutRequested()"
        />

        <div class="layout-main flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <app-top-bar
            #topBar
            [isMobileViewport]="isMobileViewport()"
            [isMobileDrawerOpen]="isMobileDrawerOpen()"
            [isDesktopSidebarCollapsed]="isDesktopSidebarCollapsed()"
            [currentRouteTitle]="currentRouteTitle()"
            (toggleSidebar)="onToggleSidebar()"
          />

          <!-- Main Outlet for Actual Feature Components -->
          <main
            class="layout-content flex-1 min-w-0 p-3 sm:p-4 md:p-6 flex flex-col h-full min-h-0 overflow-y-auto lg:overflow-hidden"
          >
            <p-toast />
            <router-outlet />
          </main>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardPreviewHostComponent {
  private readonly router = inject(Router);
  private readonly themeService = inject(ThemeService);
  private readonly languageService = inject(LanguageService);
  private readonly translateService = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('topBar')
  topBar?: TopBar;

  @ViewChild('sidebar')
  sidebar?: Sidebar;

  readonly routesRegistry = ROUTES_REGISTRY;
  readonly orchardA = SYNTHETIC_ORCHARD_A;
  readonly orchardB = SYNTHETIC_ORCHARD_B;

  readonly activeOrchardId = signal<string>(SYNTHETIC_ORCHARD_A);
  readonly activeFeature = signal<'boundary' | 'zones'>('boundary');
  readonly currentScenario = signal<PreviewScenario>(getActiveScenario());

  readonly isMobileDrawerOpen = signal<boolean>(false);
  readonly isDesktopSidebarCollapsed = signal<boolean>(false);
  readonly isMobileViewport = signal<boolean>(false);
  readonly isToolbarCollapsed = signal<boolean>(true);

  private readonly langChangeTrigger = toSignal(
    merge(this.translateService.onLangChange, this.translateService.onTranslationChange),
    { initialValue: null },
  );

  readonly currentTitleKey = signal<string | undefined>(this.getCurrentRouteTitleKey());

  readonly currentRouteTitle = computed<string>(() => {
    this.langChangeTrigger();
    const key = this.currentTitleKey();
    if (!key) {
      return '';
    }
    const translated = this.translateService.instant(key);
    return translated || key;
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.currentTitleKey.set(this.getCurrentRouteTitleKey());
        const url = event.urlAfterRedirects || event.url;
        if (url.includes(SYNTHETIC_ORCHARD_B)) {
          this.activeOrchardId.set(SYNTHETIC_ORCHARD_B);
        } else if (url.includes(SYNTHETIC_ORCHARD_A)) {
          this.activeOrchardId.set(SYNTHETIC_ORCHARD_A);
        }

        if (url.includes('/zones')) {
          this.activeFeature.set('zones');
        } else if (url.includes('/boundary')) {
          this.activeFeature.set('boundary');
        }

        if (this.isMobileDrawerOpen()) {
          this.closeMobileDrawer();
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

      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleBreakpointChange);
        this.destroyRef.onDestroy(() => {
          mediaQuery.removeEventListener('change', handleBreakpointChange);
        });
      }
    }
  }

  /**
   * Handles sidebar toggle event emitted by TopBar on mobile viewports.
   */
  onToggleSidebar(): void {
    if (this.isMobileViewport()) {
      if (this.isMobileDrawerOpen()) {
        this.closeMobileDrawer();
      } else {
        this.isMobileDrawerOpen.set(true);
      }
    }
  }

  /**
   * Syncs mobile drawer visibility state change.
   *
   * @param {boolean} open - Whether the drawer is open.
   */
  onMobileDrawerChange(open: boolean): void {
    this.isMobileDrawerOpen.set(open);
  }

  /**
   * Handles mobile drawer closed event and restores focus to TopBar toggle button.
   */
  onMobileDrawerClosed(): void {
    this.closeMobileDrawer();
    this.topBar?.focusToggleButton();
  }

  /**
   * Closes mobile drawer.
   */
  closeMobileDrawer(): void {
    if (this.isMobileDrawerOpen()) {
      this.isMobileDrawerOpen.set(false);
    }
  }

  /**
   * Handles logout requested from sidebar footer.
   */
  onLogoutRequested(): void {
    void this.router.navigateByUrl('/missing-context');
  }

  /**
   * Toggles the collapsible control banner.
   */
  toggleToolbar(): void {
    this.isToolbarCollapsed.update((v) => !v);
  }

  /**
   * Switches the active preview orchard context via router navigation.
   *
   * @param {string} orchardId - Target orchard UUID.
   */
  switchOrchard(orchardId: string): void {
    this.activeOrchardId.set(orchardId);
    void this.router.navigateByUrl(`/orchard/${this.activeFeature()}`);
  }

  /**
   * Switches between boundary and zones feature view via router navigation.
   *
   * @param {'boundary' | 'zones'} feature - Target feature sub-route.
   */
  switchFeature(feature: 'boundary' | 'zones'): void {
    this.activeFeature.set(feature);
    void this.router.navigateByUrl(`/orchard/${feature}`);
  }

  /**
   * Updates the active scenario simulation.
   *
   * @param {PreviewScenario} scenario - Target scenario mode.
   */
  setScenario(scenario: PreviewScenario): void {
    setActiveScenario(scenario);
    this.currentScenario.set(scenario);
  }

  /**
   * Resets all in-memory fixtures to pristine synthetic values and reloads the active route.
   */
  onReset(): void {
    const targetFeature = this.activeFeature();
    const targetUrl = `/orchard/${targetFeature}`;

    void this.router
      .navigateByUrl('/__reload__', { skipLocationChange: true })
      .then((navigated) => {
        if (navigated) {
          resetFixtures();
          this.setScenario('NORMAL');
          void this.router.navigateByUrl(targetUrl);
        }
      })
      .catch(() => {
        // Navigation error or aborted: preserve state
      });
  }

  /**
   * Traverses active router state snapshot to extract deepest primary route title key.
   *
   * @returns {string | undefined} Title key.
   */
  private getCurrentRouteTitleKey(): string | undefined {
    let current: ActivatedRouteSnapshot | null = this.router?.routerState?.snapshot?.root ?? null;
    if (!current) {
      return undefined;
    }
    let title: string | undefined = current.title;
    while (current.firstChild) {
      current = current.firstChild;
      if (current.outlet === 'primary') {
        title = current.title ?? title;
      }
    }
    return title;
  }

  /**
   * Toggles dark mode styling on document root.
   */
  toggleTheme(): void {
    const nextMode = this.themeService.isDark() ? 'light' : 'dark';
    this.themeService.setTheme(nextMode);
  }

  /**
   * Toggles language between Vietnamese and English.
   */
  toggleLang(): void {
    const nextLang = this.languageService.currentLang() === 'vi' ? 'en' : 'vi';
    this.languageService.setLanguage(nextLang);
  }
}
