import {
  AfterViewInit,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Avatar } from 'primeng/avatar';
import { Button, ButtonProps } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { PanelMenu } from 'primeng/panelmenu';
import { Tooltip } from 'primeng/tooltip';
import { filter, fromEvent, merge } from 'rxjs';
import { ProfileService } from '@core/profile/profile.service';
import { getRoleDisplayKey } from '@core/auth/utils/role-label.util';

import { analyzeActiveRoute, AppNavMenuItem, buildMenuItems } from '../menu-builder';

/**
 * State of the mobile Drawer lifecycle.
 */
type DrawerState = 'closed' | 'opening' | 'open' | 'closing';

/**
 * Context provided by PrimeNG PanelMenu PassThrough options for items and headers.
 */
export interface PanelMenuContext {
  /** The navigation item being rendered. */
  item?: AppNavMenuItem;
  /** Index of the item within its parent container. */
  index?: number;
  /** Whether the item is currently expanded. */
  active?: boolean;
  /** Whether the item currently has keyboard focus. */
  focused?: boolean;
  /** Whether the item is disabled. */
  disabled?: boolean;
}

/**
 * Options passed to PrimeNG PanelMenu link PassThrough callbacks.
 */
export interface PanelMenuLinkOptions {
  /** Render context including the current menu item. */
  context?: PanelMenuContext;
}

/**
 * Authoritative Design Tokens for PrimeNG PanelMenu.
 */
export interface PanelMenuDesignTokens {
  panel: {
    borderWidth: string;
    borderColor: string;
    borderRadius: string;
    padding: string;
  };
}

/**
 * Authoritative PassThrough configuration for PrimeNG PanelMenu.
 */
export interface PanelMenuPassThrough {
  root: { class: string };
  panel: { class: string };
  header: { class: string };
  headerContent: { class: string };
  headerLink: (options?: PanelMenuLinkOptions) => {
    'aria-current': string | null;
    'data-route-id'?: string;
  };
  headerlink: (options?: PanelMenuLinkOptions) => {
    'aria-current': string | null;
    'data-route-id'?: string;
  };
  item: { class: string };
  itemContent: { class: string };
  itemcontent: { class: string };
  itemLink: (options?: PanelMenuLinkOptions) => {
    'aria-current': string | null;
    'data-route-id'?: string;
    class: string;
  };
  itemlink: (options?: PanelMenuLinkOptions) => {
    'aria-current': string | null;
    'data-route-id'?: string;
    class: string;
  };
  submenuIcon: (options?: PanelMenuLinkOptions) => { class: string };
  submenuicon: (options?: PanelMenuLinkOptions) => { class: string };
}

/**
 * Builds authoritative borderless Design Tokens for PrimeNG PanelMenu.
 *
 * @returns {PanelMenuDesignTokens} Design Tokens configuration object.
 */
export function createPanelMenuDt(): PanelMenuDesignTokens {
  return {
    panel: {
      borderWidth: '0',
      borderColor: 'transparent',
      borderRadius: '0.375rem',
      padding: '0',
    },
  };
}

/**
 * Builds authoritative PassThrough configuration for PrimeNG PanelMenu.
 *
 * @param {string | undefined} activeId - The currently active route identifier.
 * @param {ReadonlySet<string>} ancestorIds - The ancestor route identifiers of the active route.
 * @returns {PanelMenuPassThrough} PassThrough configuration object.
 */
export function createPanelMenuPt(
  activeId: string | undefined,
  ancestorIds: ReadonlySet<string>,
): PanelMenuPassThrough {
  return {
    root: {
      class: 'border-0 border-none bg-transparent',
    },
    panel: {
      class: 'border-0 border-none bg-transparent mb-1',
    },
    header: {
      class:
        'border-0 border-none bg-transparent rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors',
    },
    headerContent: {
      class: 'border-0 border-none bg-transparent rounded-md',
    },
    headerLink: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      return {
        'aria-current': isCurrent ? 'page' : null,
        'data-route-id': item?.id,
      };
    },
    headerlink: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      return {
        'aria-current': isCurrent ? 'page' : null,
        'data-route-id': item?.id,
      };
    },
    item: {
      class: 'border-0 border-none bg-transparent',
    },
    itemContent: {
      class: 'border-0 border-none bg-transparent rounded-md',
    },
    itemcontent: {
      class: 'border-0 border-none bg-transparent rounded-md',
    },
    itemLink: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      return {
        'aria-current': isCurrent ? 'page' : null,
        'data-route-id': item?.id,
        class:
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors',
      };
    },
    itemlink: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      return {
        'aria-current': isCurrent ? 'page' : null,
        'data-route-id': item?.id,
        class:
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors',
      };
    },
    submenuIcon: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      const isAncestor = !!item?.id && ancestorIds.has(item.id);
      return {
        class: isCurrent
          ? 'text-primary-contrast'
          : isAncestor
            ? 'text-primary dark:text-primary-300'
            : 'text-surface-500 dark:text-surface-400',
      };
    },
    submenuicon: (options?: PanelMenuLinkOptions) => {
      const item = options?.context?.item;
      const isCurrent = !!activeId && !!item?.routerLink && item?.id === activeId;
      const isAncestor = !!item?.id && ancestorIds.has(item.id);
      return {
        class: isCurrent
          ? 'text-primary-contrast'
          : isAncestor
            ? 'text-primary dark:text-primary-300'
            : 'text-surface-500 dark:text-surface-400',
      };
    },
  };
}

/**
 * Sidebar navigation component.
 * Owns desktop sidebar navigation, mobile navigation drawer,
 * menu building logic, and accessibility aria-current reconciliation.
 */
@Component({
  selector: 'app-sidebar',
  imports: [PanelMenu, Drawer, Button, Avatar, Tooltip, TranslatePipe],
  templateUrl: './sidebar.html',
  styles: [':host { display: contents; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar implements AfterViewInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translateService = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elRef: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly profileService = inject(ProfileService);

  public readonly isMobileViewport = input<boolean>(false);
  public readonly isMobileDrawerOpen = input<boolean>(false);
  public readonly isDesktopSidebarCollapsed = input<boolean>(false);
  public readonly routesRegistry = input.required<RouterChildModel>();

  public readonly mobileDrawerChange = output<boolean>();
  public readonly mobileDrawerClosed = output<void>();
  public readonly logoutRequested = output<void>();

  @ViewChild('drawerRef', { read: ElementRef })
  public drawerHost?: ElementRef<HTMLElement>;

  @ViewChild('drawerRef')
  public drawerComponent?: Drawer;

  protected readonly siteIdentity = SITE_IDENTITY;
  protected readonly currentUrl = signal(this.router.url);
  public readonly expandedItemIds = signal<Set<string>>(new Set<string>());

  private readonly routeAnalysis = computed(() => {
    this.currentUrl();
    return analyzeActiveRoute(
      this.routesRegistry(),
      this.authService.sessionState() === 'authenticated',
      (path) => this.isRouteActive(path),
    );
  });

  public readonly currentActiveRouteId = computed(() => this.routeAnalysis().activeId);
  public readonly ancestorRouteIds = computed(() => this.routeAnalysis().ancestorIds);

  private drawerState: DrawerState = 'closed';
  private closeGeneration = 0;
  private lastCompletedGeneration = 0;
  private reopenPending = false;
  private _closeCompletionObserver?: MutationObserver;
  private ariaCurrentObserver?: MutationObserver;

  /**
   * Retrieves the active MutationObserver for close completion (used for inspection / testing).
   */
  public get closeCompletionObserver(): MutationObserver | undefined {
    return this._closeCompletionObserver;
  }

  /**
   * Indicates whether a drawer reopen request is pending completion of unmount for the closing overlay.
   *
   * @returns {boolean} True if reopen intent is held pending unmount.
   */
  public get isReopenPending(): boolean {
    return this.reopenPending;
  }

  /**
   * Internal effective visibility signal bound directly to PrimeNG Drawer.
   * Decouples parent open intent from underlying PrimeNG Drawer lifecycle to prevent
   * modality teardown race conditions during reopen.
   */
  public readonly effectiveDrawerVisible = signal<boolean>(false);

  private readonly langChangeTrigger = toSignal(
    merge(this.translateService.onLangChange, this.translateService.onTranslationChange),
    { initialValue: null },
  );

  private readonly mobileDrawerAriaLabel = toSignal(
    this.translateService.stream('Mobile navigation drawer'),
    { initialValue: '' },
  );

  public readonly drawerCloseAriaLabel = toSignal(
    this.translateService.stream('Close navigation drawer'),
    { initialValue: '' },
  );

  public readonly isAuthenticated = computed<boolean>(
    () => this.authService.sessionState() === 'authenticated',
  );

  public readonly avatarLabel = computed<string>(() => {
    const profile = this.profileService.profile();
    const fullName = profile?.fullName?.trim();
    if (fullName) {
      return this.getFirstGraphemeUpper(fullName);
    }
    const username = this.profileService.username().trim();
    return username ? this.getFirstGraphemeUpper(username) : '';
  });

  /**
   * Extracts the first visual grapheme cluster from a string and converts it to uppercase.
   * Handles multi-byte Unicode surrogate pairs (e.g. astral plane characters) and
   * combining character sequences (e.g. acute accents) without truncation.
   *
   * @param {string} value - The input text from which to extract the initial grapheme.
   * @returns {string} The uppercase first grapheme cluster, or an empty string if input is blank.
   */
  private getFirstGraphemeUpper(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      return '';
    }
    if (typeof Intl?.Segmenter === 'function') {
      for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
        trimmed,
      )) {
        return segment.toLocaleUpperCase();
      }
    }
    return (Array.from(trimmed)[0] ?? '').toLocaleUpperCase();
  }

  public readonly displayName = computed<string>(() => {
    this.langChangeTrigger();
    if (this.profileService.hasError()) {
      return this.translateService.instant('Account');
    }
    const profile = this.profileService.profile();
    const trimmedFullName = profile?.fullName?.trim();
    if (trimmedFullName) {
      return trimmedFullName;
    }
    return this.profileService.username();
  });

  public readonly displayRole = computed<string>(() => {
    this.langChangeTrigger();
    const rawRole = this.profileService.role();
    const key = getRoleDisplayKey(rawRole);
    if (!key) {
      return '';
    }
    return this.translateService.instant(key);
  });

  public readonly logoutLabel = computed<string>(() => {
    this.langChangeTrigger();
    return this.translateService.instant('Log out');
  });

  /**
   * Emits the logout request event to trigger authentication sign-out
   * and requests dismissal of the mobile drawer if open.
   */
  public onLogoutClick(): void {
    this.logoutRequested.emit();
    this.requestCloseDrawer();
  }

  protected readonly drawerPt = computed(() => ({
    root: {
      id: 'app-mobile-drawer',
      'aria-label': this.mobileDrawerAriaLabel(),
      'aria-modal': 'true',
    },
    mask: {
      'aria-hidden': 'true',
    },
    header: {
      class: 'p-4 border-b border-surface flex items-center justify-between min-h-[56px]',
    },
    content: {
      class: 'p-0 overflow-y-auto',
    },
    footer: {
      class: 'p-0 border-t border-surface',
    },
  }));

  public readonly drawerCloseButtonProps = computed<ButtonProps>(() => ({
    severity: 'secondary',
    text: true,
    rounded: true,
    styleClass: 'min-w-[44px] min-h-[44px]',
    ariaLabel: this.drawerCloseAriaLabel(),
    onClick: () => {
      this.requestCloseDrawer();
    },
  }));

  public readonly panelMenuDt = computed<PanelMenuDesignTokens>(() => createPanelMenuDt());

  public readonly panelMenuPt = computed<PanelMenuPassThrough>(() => {
    return createPanelMenuPt(this.currentActiveRouteId(), this.ancestorRouteIds());
  });

  public readonly menuItems = computed<AppNavMenuItem[]>(() => {
    this.langChangeTrigger();
    const isAuth = this.authService.sessionState() === 'authenticated';
    this.currentUrl();

    return buildMenuItems(
      this.routesRegistry(),
      (key: string) => this.translateService.instant(key),
      isAuth,
      undefined,
      () => {
        this.requestCloseDrawer();
      },
      (path) => this.isRouteActive(path),
      this.expandedItemIds(),
      (id) => {
        this.toggleExpandItem(id);
      },
    );
  });

  constructor() {
    effect(() => {
      const ancestors = this.ancestorRouteIds();
      if (ancestors.size > 0) {
        this.expandedItemIds.update((currentSet) => {
          let hasNew = false;
          for (const id of ancestors) {
            if (!currentSet.has(id)) {
              hasNew = true;
              break;
            }
          }
          if (!hasNew) {
            return currentSet;
          }
          const nextSet = new Set(currentSet);
          for (const id of ancestors) {
            nextSet.add(id);
          }
          return nextSet;
        });
      }
    });

    afterRenderEffect(() => {
      this.syncAriaCurrent();
    });

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.currentUrl.set(this.router.url);
        if (this.isMobileDrawerOpen()) {
          this.requestCloseDrawer();
        }
      });

    merge(this.translateService.onLangChange, this.translateService.onTranslationChange)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.syncExpandedStateFromDom();
      });

    if (typeof document !== 'undefined') {
      fromEvent<KeyboardEvent>(document, 'keydown')
        .pipe(
          filter((e) => e.key === 'Escape' || e.code === 'Escape'),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => {
          if (this.isMobileDrawerOpen()) {
            this.requestCloseDrawer();
          }
        });

      fromEvent<KeyboardEvent>(document, 'keydown')
        .pipe(
          filter((e) => e.key === 'ArrowLeft'),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((event) => {
          const target = event.target;
          const host = this.elRef.nativeElement;
          if (
            target instanceof HTMLElement &&
            host.contains(target) &&
            target.closest('nav[data-layout-nav]')
          ) {
            const routeId =
              target.getAttribute('data-route-id') ||
              target.closest('[data-route-id]')?.getAttribute('data-route-id') ||
              target.querySelector('[data-route-id]')?.getAttribute('data-route-id');
            if (routeId) {
              this.expandedItemIds.update((current) => {
                if (current.has(routeId)) {
                  const next = new Set(current);
                  next.delete(routeId);
                  return next;
                }
                return current;
              });
            }
          }
        });
    }

    effect(() => {
      const isOpen = this.isMobileDrawerOpen();
      if (!isOpen) {
        this.reopenPending = false;
        if (this.drawerState === 'open' || this.drawerState === 'opening') {
          this.effectiveDrawerVisible.set(false);
          this.initiateCloseCompletion();
        }
      } else {
        if (this.drawerState === 'closing') {
          this.reopenPending = true;
        } else if (this.drawerState === 'closed') {
          this.reopenPending = false;
          this.closeGeneration++;
          this.cancelCloseCompletionObserver();
          this.drawerState = 'open';
          this.effectiveDrawerVisible.set(true);
        }
      }
    });

    this.destroyRef.onDestroy(() => {
      this.closeGeneration++;
      this.cancelCloseCompletionObserver();
      this.cancelAriaCurrentObserver();
      this.drawerState = 'closed';
      this.reopenPending = false;
    });
  }

  /**
   * Lifecycle hook invoked after Angular initializes component views.
   * Starts observation of aria-current attributes and performs initial reconciliation.
   */
  public ngAfterViewInit(): void {
    this.setupAriaCurrentObserver();
    this.syncAriaCurrent();
  }

  /**
   * Sets up a MutationObserver to ensure aria-current="page" is maintained on active links when DOM changes.
   * Strictly scopes inspection and mutations to navigation menus owned by Sidebar.
   */
  private setupAriaCurrentObserver(): void {
    if (typeof MutationObserver === 'undefined') {
      return;
    }
    const host = this.elRef.nativeElement;
    if (!host) {
      return;
    }
    this.ariaCurrentObserver = new MutationObserver((mutations) => {
      let shouldSyncCurrent = false;
      for (const m of mutations) {
        if (m.type === 'childList') {
          const target = m.target;
          if (target instanceof HTMLElement && target.closest('nav[data-layout-nav]')) {
            shouldSyncCurrent = true;
            break;
          }
        }
        if (m.type === 'attributes') {
          if (m.attributeName === 'aria-current') {
            const target = m.target;
            if (target instanceof HTMLAnchorElement) {
              if (!target.closest('nav[data-layout-nav]')) {
                continue;
              }
              const routeId = target.getAttribute('data-route-id');
              if (!routeId) {
                continue;
              }
              const activeId = this.currentActiveRouteId();
              const isCurrent = activeId !== undefined && routeId === activeId;
              if (isCurrent) {
                if (target.getAttribute('aria-current') !== 'page') {
                  target.setAttribute('aria-current', 'page');
                }
              } else {
                if (target.hasAttribute('aria-current')) {
                  target.removeAttribute('aria-current');
                }
              }
            }
          }
        }
      }
      if (shouldSyncCurrent) {
        this.syncAriaCurrent();
      }
    });

    this.ariaCurrentObserver.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current'],
    });
  }

  /**
   * Synchronizes user expanded state from live DOM aria-expanded state.
   * Scopes queries strictly to the active navigation container.
   */
  public syncExpandedStateFromDom(): void {
    const host = this.elRef.nativeElement;
    if (!host) {
      return;
    }

    const activeNav = this.isMobileDrawerOpen()
      ? host.querySelector<HTMLElement>('nav[data-layout-nav="mobile"]')
      : host.querySelector<HTMLElement>('nav[data-layout-nav="desktop"]');

    if (!activeNav) {
      return;
    }

    const navElements = activeNav.querySelectorAll<HTMLElement>('[aria-expanded]');
    if (navElements.length === 0) {
      return;
    }
    let changed = false;
    const currentSet = this.expandedItemIds();
    const nextSet = new Set(currentSet);

    for (const el of navElements) {
      const id =
        el.getAttribute('data-route-id') ||
        el.querySelector('[data-route-id]')?.getAttribute('data-route-id') ||
        el.closest('[data-route-id]')?.getAttribute('data-route-id');
      if (!id) {
        continue;
      }
      const isExpanded = el.getAttribute('aria-expanded') === 'true';
      if (isExpanded && !nextSet.has(id)) {
        nextSet.add(id);
        changed = true;
      } else if (!isExpanded && nextSet.has(id)) {
        nextSet.delete(id);
        changed = true;
      }
    }

    if (changed) {
      this.expandedItemIds.set(nextSet);
    }
  }

  /**
   * Disconnects the MutationObserver watching aria-current attributes.
   */
  private cancelAriaCurrentObserver(): void {
    if (this.ariaCurrentObserver) {
      this.ariaCurrentObserver.disconnect();
      this.ariaCurrentObserver = undefined;
    }
  }

  /**
   * Synchronizes aria-current="page" strictly on layout navigation menu anchors matching the active route ID.
   * Completely avoids querying or altering any anchors in routed page content.
   */
  public syncAriaCurrent(): void {
    const activeId = this.currentActiveRouteId();
    const host = this.elRef.nativeElement;
    if (!host) {
      return;
    }
    const navAnchors = host.querySelectorAll<HTMLAnchorElement>(
      'nav[data-layout-nav] a[data-route-id]',
    );
    for (const el of navAnchors) {
      const routeId = el.getAttribute('data-route-id');
      const isCurrent = activeId !== undefined && routeId === activeId;
      if (isCurrent) {
        if (el.getAttribute('aria-current') !== 'page') {
          el.setAttribute('aria-current', 'page');
        }
      } else {
        if (el.hasAttribute('aria-current')) {
          el.removeAttribute('aria-current');
        }
      }
    }
  }

  /**
   * Evaluates whether a route path matches the currently active URL path exactly.
   * Ignores query parameters, fragments, and matrix parameters.
   *
   * @param {string} routerPath - The router path to evaluate.
   * @returns {boolean} True if the route path is exactly active.
   */
  public isRouteActive(routerPath: string): boolean {
    return this.router.isActive(routerPath, {
      paths: 'exact',
      queryParams: 'ignored',
      fragment: 'ignored',
      matrixParams: 'ignored',
    });
  }

  /**
   * Toggles the user expansion state of a menu item by ID.
   * Reconciles with live DOM aria-expanded state to resolve split-state between keyboard and pointer navigation.
   *
   * @param {string} itemId - The stable ID of the item to expand or collapse.
   * @returns Void.
   */
  public toggleExpandItem(itemId: string): void {
    const host = this.elRef.nativeElement;
    const activeNav = this.isMobileDrawerOpen()
      ? host?.querySelector<HTMLElement>('nav[data-layout-nav="mobile"]')
      : host?.querySelector<HTMLElement>('nav[data-layout-nav="desktop"]');

    let isExpandedInDom: boolean | null = null;
    if (activeNav) {
      const el = activeNav.querySelector<HTMLElement>(`[data-route-id="${itemId}"]`);
      const expEl =
        el?.getAttribute('aria-expanded') !== null
          ? el
          : el?.closest<HTMLElement>('[aria-expanded]');
      if (expEl && expEl.hasAttribute('aria-expanded')) {
        isExpandedInDom = expEl.getAttribute('aria-expanded') === 'true';
      }
    }

    this.expandedItemIds.update((currentSet) => {
      const nextSet = new Set(currentSet);
      const isCurrentlyExpanded =
        isExpandedInDom !== null ? isExpandedInDom : currentSet.has(itemId);
      if (isCurrentlyExpanded) {
        nextSet.delete(itemId);
      } else {
        nextSet.add(itemId);
      }
      return nextSet;
    });
  }

  /**
   * Moves keyboard focus to the first focusable element inside the drawer overlay upon display.
   * Ensures PrimeNG focus trap engages without focus escaping to outer controls.
   *
   * @returns Void.
   */
  public onDrawerShow(): void {
    this.drawerState = 'open';
    this.cancelCloseCompletionObserver();
    const host = this.drawerHost?.nativeElement;
    if (!host) {
      return;
    }
    const overlay = host.querySelector('[role="complementary"]') ?? host.querySelector('.p-drawer');
    if (overlay instanceof HTMLElement) {
      const focusable = overlay.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable && focusable.isConnected) {
        focusable.focus();
      }
    }
  }

  /**
   * Handles drawer visible change event emitted by PrimeNG Drawer.
   *
   * @param {boolean} visible - The new visibility state.
   */
  public onDrawerVisibleChange(visible: boolean): void {
    if (!visible) {
      if (this.drawerState === 'closing' || this.drawerState === 'closed') {
        return;
      }
      this.reopenPending = false;
      this.effectiveDrawerVisible.set(false);
      this.mobileDrawerChange.emit(false);
      this.initiateCloseCompletion();
    }
  }

  /**
   * Handles drawer hide event emitted by PrimeNG Drawer (e.g., on Escape key, backdrop click, or close button).
   */
  public onDrawerHide(): void {
    if (this.drawerState === 'closing' || this.drawerState === 'closed') {
      return;
    }
    this.reopenPending = false;
    this.effectiveDrawerVisible.set(false);
    this.mobileDrawerChange.emit(false);
    this.initiateCloseCompletion();
  }

  /**
   * Requests closing the mobile navigation drawer.
   *
   * @returns Void.
   */
  public requestCloseDrawer(): void {
    if (this.drawerState === 'closing' || this.drawerState === 'closed') {
      return;
    }
    this.reopenPending = false;
    this.effectiveDrawerVisible.set(false);
    this.mobileDrawerChange.emit(false);
    this.initiateCloseCompletion();
  }

  /**
   * Initiates close completion sequence with generation guard.
   * Observes the drawer container until the overlay [role="complementary"] is completely unmounted.
   *
   * @returns Void.
   */
  public initiateCloseCompletion(): void {
    if (this.drawerState === 'closing' || this.drawerState === 'closed') {
      return;
    }
    this.drawerState = 'closing';
    this.closeGeneration++;
    const currentGen = this.closeGeneration;
    this.cancelCloseCompletionObserver();

    const host = this.drawerHost?.nativeElement;
    const overlay = host?.querySelector('[role="complementary"]');

    if (!overlay) {
      if (
        this.closeGeneration === currentGen &&
        this.drawerState === 'closing' &&
        this.lastCompletedGeneration !== currentGen
      ) {
        this.lastCompletedGeneration = currentGen;
        if (this.reopenPending || this.isMobileDrawerOpen()) {
          this.reopenPending = false;
          this.drawerState = 'open';
          this.effectiveDrawerVisible.set(true);
        } else {
          this.drawerState = 'closed';
          this.mobileDrawerClosed.emit();
        }
      }
      return;
    }

    if (typeof MutationObserver !== 'undefined' && host) {
      this._closeCompletionObserver = new MutationObserver(() => {
        const stillPresent = host.querySelector('[role="complementary"]');
        if (!stillPresent) {
          this.cancelCloseCompletionObserver();
          if (
            this.closeGeneration === currentGen &&
            this.drawerState === 'closing' &&
            this.lastCompletedGeneration !== currentGen
          ) {
            this.lastCompletedGeneration = currentGen;
            if (this.reopenPending || this.isMobileDrawerOpen()) {
              this.reopenPending = false;
              this.drawerState = 'open';
              this.effectiveDrawerVisible.set(true);
            } else {
              this.drawerState = 'closed';
              this.mobileDrawerClosed.emit();
            }
          }
        }
      });
      this._closeCompletionObserver.observe(host, { childList: true, subtree: true });
    }
  }

  /**
   * Cancels any pending close completion MutationObserver.
   *
   * @returns Void.
   */
  public cancelCloseCompletionObserver(): void {
    if (this._closeCompletionObserver) {
      this._closeCompletionObserver.disconnect();
      this._closeCompletionObserver = undefined;
    }
  }
}
