import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  untracked,
  ViewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { SITE_IDENTITY } from '@core/constants/site-identity.constants';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel } from '@core/routing/models/router-item.model';
import { TranslateService } from '@ngx-translate/core';
import { Avatar } from 'primeng/avatar';
import { Button, ButtonProps } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { PanelMenu } from 'primeng/panelmenu';
import { filter, fromEvent, merge } from 'rxjs';
import { ProfileService } from '@core/profile/profile.service';
import { getRoleDisplayKey } from '@core/auth/utils/role-label.util';

import {
  analyzeActiveRoute,
  AppNavMenuItem,
  buildMenuItems,
  ORCHARD_CHILD_DESCRIPTORS,
} from '../menu-builder';

/**
 * State of the mobile Drawer lifecycle.
 */
type DrawerState = 'closed' | 'opening' | 'open' | 'closing';

const EXACT_MATCH = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
} as const;

const TRANSPARENT_BG = 'border-none bg-transparent';
const ROUNDED_ITEM_PT = { class: `${TRANSPARENT_BG} rounded-md` };
const TRANSPARENT_PT = { class: TRANSPARENT_BG };

/**
 * Context options passed into PrimeNG PanelMenu PassThrough callbacks.
 */
export interface PanelMenuPassThroughOption {
  context?: {
    item?: {
      id?: string;
      routerLink?: string;
    };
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
  headerLink: (options?: PanelMenuPassThroughOption) => {
    'aria-current': string | null;
    'data-route-id'?: string;
  };
  headerlink: (options?: PanelMenuPassThroughOption) => {
    'aria-current': string | null;
    'data-route-id'?: string;
  };
  item: { class: string };
  itemContent: { class: string };
  itemcontent: { class: string };
  itemLink: (options?: PanelMenuPassThroughOption) => {
    'aria-current': string | null;
    'data-route-id'?: string;
    class: string;
  };
  itemlink: (options?: PanelMenuPassThroughOption) => {
    'aria-current': string | null;
    'data-route-id'?: string;
    class: string;
  };
  submenuIcon: (options?: PanelMenuPassThroughOption) => { class: string };
  submenuicon: (options?: PanelMenuPassThroughOption) => { class: string };
  headerIcon: (options?: PanelMenuPassThroughOption) => { class: string };
  itemIcon: (options?: PanelMenuPassThroughOption) => { class: string };
}

/**
 * Authoritative PassThrough configuration factory for PrimeNG PanelMenu.
 *
 * @param {string | undefined} activeId - The currently active route identifier.
 * @param {ReadonlySet<string>} [ancestorIds] - The ancestor route identifiers of the active route.
 * @returns {PanelMenuPassThrough} PassThrough configuration object.
 */
export function createPanelMenuPt(
  activeId?: string,
  ancestorIds?: ReadonlySet<string>,
): PanelMenuPassThrough {
  const isCur = (o?: { context?: { item?: { id?: string; routerLink?: string } } }): boolean =>
    !!activeId && !!o?.context?.item?.routerLink && o?.context?.item?.id === activeId;
  const linkFn = (o?: { context?: { item?: { id?: string; routerLink?: string } } }) => ({
    'aria-current': isCur(o) ? 'page' : null,
    'data-route-id': o?.context?.item?.id,
    class: 'focus-visible:ring-2 focus-visible:ring-primary',
  });
  const iconFn = (o?: { context?: { item?: { id?: string } } }) => {
    const id = o?.context?.item?.id;
    return {
      class: isCur(o)
        ? 'text-primary-contrast'
        : id && ancestorIds?.has(id)
          ? 'text-primary'
          : 'text-surface-500',
    };
  };
  const submenuFn = (o?: { context?: { item?: { id?: string } } }) => ({
    class: `order-last ms-auto ${iconFn(o).class}`,
  });
  return {
    root: { class: `${TRANSPARENT_BG} w-full` },
    panel: { class: `${TRANSPARENT_BG} mb-1` },
    header: {
      class: `${TRANSPARENT_BG} rounded-md focus-visible:ring-2 focus-visible:ring-primary`,
    },
    headerContent: ROUNDED_ITEM_PT,
    item: TRANSPARENT_PT,
    itemContent: ROUNDED_ITEM_PT,
    itemcontent: ROUNDED_ITEM_PT,
    headerLink: linkFn,
    headerlink: linkFn,
    itemLink: linkFn,
    itemlink: linkFn,
    submenuIcon: submenuFn,
    submenuicon: submenuFn,
    headerIcon: iconFn,
    itemIcon: iconFn,
  };
}

const DRAWER_PT = {
  mask: { 'aria-hidden': 'true' },
  header: { class: 'p-4 border-b border-surface flex items-center justify-between min-h-14' },
  content: { class: 'p-0 overflow-y-auto' },
  footer: { class: 'p-0 border-t border-surface' },
  root: {
    id: 'app-mobile-drawer',
    'aria-modal': 'true',
  },
};

const ITEM_LINK_BASE =
  'p-panelmenu-item-link flex items-center gap-2 w-full rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * Sidebar navigation component.
 * Owns desktop sidebar navigation, mobile navigation drawer,
 * menu building logic, and accessibility aria-current reconciliation.
 */
@Component({
  selector: 'app-sidebar',
  imports: [PanelMenu, Drawer, Button, Avatar, RouterLink, NgTemplateOutlet],
  templateUrl: './sidebar.html',
  styles: [':host { display: contents; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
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

  /**
   * Tracks the currently active orchard UUID (null for ID-less owner routes).
   */
  public readonly currentOrchardId = signal<string | null>(null);

  private readonly routeAnalysis = computed(() => {
    this.currentUrl();
    return analyzeActiveRoute(
      this.routesRegistry(),
      this.authService.sessionState() === 'authenticated',
      (path) => this.isRouteActive(path),
      this.authService.currentRole(),
    );
  });

  public readonly currentActiveRouteId = computed<string | undefined>(() => {
    return (
      this.routeAnalysis().activeId ??
      (this.authService.currentRole() === 'OrchardOwner'
        ? ORCHARD_CHILD_DESCRIPTORS.find(([id]) =>
            this.isRouteActive(ROUTES_REGISTRY[id].router),
          )?.[0]
        : undefined)
    );
  });

  public readonly ancestorRouteIds = computed<ReadonlySet<string>>(() => {
    const fromRegistry = this.routeAnalysis().ancestorIds;
    const active = this.currentActiveRouteId();
    return ORCHARD_CHILD_DESCRIPTORS.some(([id]) => id === active)
      ? new Set([...fromRegistry, 'orchardManagement'])
      : fromRegistry;
  });

  private drawerState: DrawerState = 'closed';
  private closeGeneration = 0;
  private lastCompletedGeneration = 0;
  public isReopenPending = false;
  public closeCompletionObserver?: MutationObserver;

  /**
   * Internal effective visibility signal bound directly to PrimeNG Drawer.
   * Decouples parent open intent from underlying PrimeNG Drawer lifecycle to prevent
   * modality teardown race conditions during reopen.
   */
  public readonly effectiveDrawerVisible = signal<boolean>(false);

  private readonly langChange$ = merge(
    this.translateService.onLangChange,
    this.translateService.onTranslationChange,
  );
  private readonly langChangeTrigger = toSignal(this.langChange$, { initialValue: null });

  /**
   * Resolves a localized string key using TranslateService and tracks language change events.
   *
   * @param {string} key - Translation key to resolve.
   * @returns {string} The translated string.
   */
  private instant(key: string): string {
    this.langChangeTrigger();
    return this.translateService.instant(key);
  }

  protected mobileDrawerAriaLabel(): string {
    return this.instant('Mobile navigation drawer');
  }
  protected desktopSidebarAriaLabel(): string {
    return this.instant('Sidebar navigation');
  }
  public drawerCloseAriaLabel(): string {
    return this.instant('Close navigation drawer');
  }
  public logoutLabel(): string {
    return this.instant('Log out');
  }

  public readonly isAuthenticated = computed<boolean>(
    () => this.authService.sessionState() === 'authenticated',
  );

  public readonly avatarLabel = computed<string>(() => {
    const name =
      this.profileService.profile()?.fullName?.trim() || this.profileService.username().trim();
    return name
      ? (
          [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)][0]
            ?.segment ?? ''
        ).toLocaleUpperCase()
      : '';
  });

  public readonly avatarIcon = computed<string | undefined>(() =>
    this.avatarLabel() ? undefined : 'pi pi-user',
  );

  public readonly displayName = computed<string>(() =>
    this.profileService.hasError()
      ? this.instant('Account')
      : this.profileService.profile()?.fullName?.trim() || this.profileService.username(),
  );

  public readonly displayRole = computed<string>(() => {
    const key = getRoleDisplayKey(this.profileService.role());
    return key ? this.instant(key) : '';
  });

  /**
   * Emits the logout request event to trigger authentication sign-out
   * and requests dismissal of the mobile drawer if open.
   */
  public onLogoutClick(): void {
    this.logoutRequested.emit();
    this.requestCloseDrawer();
  }

  protected readonly drawerPt = DRAWER_PT;

  public readonly drawerCloseButtonProps = computed<ButtonProps>(() => ({
    severity: 'secondary',
    text: true,
    rounded: true,
    styleClass: 'min-w-14 min-h-14',
    ariaLabel: this.drawerCloseAriaLabel(),
    onClick: () => this.requestCloseDrawer(),
  }));

  public readonly panelMenuDt = signal({
    panel: {
      borderWidth: '0',
      borderColor: 'transparent',
      borderRadius: '0.375rem',
      padding: '0',
    },
  });

  public readonly panelMenuPt = computed(() =>
    createPanelMenuPt(this.currentActiveRouteId(), this.ancestorRouteIds()),
  );

  /**
   * Synchronizes aria-current state across navigation anchors.
   * Maintained for backwards compatibility with test harnesses and consumers.
   */
  public syncAriaCurrent(): void {
    // Handled declaratively via template bindings
  }

  private getMenuItems(scope: 'desktop' | 'mobile', onItemSelect?: () => void): AppNavMenuItem[] {
    this.langChangeTrigger();
    const isAuth = this.authService.sessionState() === 'authenticated';
    const role = this.authService.currentRole();
    this.authService.sessionEpoch();
    this.currentUrl();
    const orchardId = this.currentOrchardId();

    return buildMenuItems(
      this.routesRegistry(),
      (key: string) => this.translateService.instant(key),
      isAuth,
      undefined,
      onItemSelect,
      (path) => this.isRouteActive(path),
      untracked(() => this.expandedItemIds()),
      (id) => this.toggleExpandItem(id),
      {
        orchardId,
        userRole: role,
        scope,
      },
    );
  }

  /**
   * Desktop navigation menu items, incorporating contextual orchard management items for OrchardOwner.
   */
  public readonly desktopMenuItems = computed<AppNavMenuItem[]>(() =>
    this.getMenuItems('desktop', () => this.requestCloseDrawer()),
  );

  /**
   * Mobile navigation menu items, incorporating contextual orchard management items with automatic drawer closing.
   */
  public readonly mobileMenuItems = computed<AppNavMenuItem[]>(() =>
    this.getMenuItems('mobile', () => this.requestCloseDrawer()),
  );

  /**
   * Adapts navigation menu items for PrimeNG PanelMenu.
   * To prevent PrimeNG 21.1.10 root template from rendering duplicate native anchors
   * on root items that have routerLink, root items have their destination placed
   * on targetRoute while routerLink is cleared on the model object passed to PanelMenu.
   * All items (root, child, nested) have their targetRoute populated recursively.
   *
   * @param {AppNavMenuItem[]} items - Input menu items to adapt.
   * @returns {AppNavMenuItem[]} Adapted items preventing duplicate native link rendering.
   */
  private adaptItemsForPanelMenu(items: AppNavMenuItem[]): AppNavMenuItem[] {
    const adapt = (item: AppNavMenuItem, isRoot: boolean): AppNavMenuItem => ({
      ...item,
      targetRoute: item.targetRoute || item.routerLink,
      routerLink: isRoot ? undefined : item.routerLink,
      isChild: !isRoot,
      expanded: item.items?.length ? item.expanded : false,
      items: item.items?.map((c) => adapt(c, false)),
    });
    return items.map((item) => adapt(item, true));
  }

  /**
   * Desktop menu items specifically adapted for PrimeNG PanelMenu model binding.
   */
  public readonly panelDesktopMenuItems = computed<AppNavMenuItem[]>(() =>
    this.adaptItemsForPanelMenu(this.desktopMenuItems()),
  );

  /**
   * Mobile menu items specifically adapted for PrimeNG PanelMenu model binding.
   */
  public readonly panelMobileMenuItems = computed<AppNavMenuItem[]>(() =>
    this.adaptItemsForPanelMenu(this.mobileMenuItems()),
  );

  /**
   * Primary menu items signal maintaining compatibility with consumers and unit tests.
   */
  public readonly menuItems = this.desktopMenuItems;

  /**
   * Computed accessor for the contextual orchard management group item, if visible.
   */
  public readonly contextualOrchardItems = computed<AppNavMenuItem | undefined>(() =>
    this.desktopMenuItems().find((item) => item.id === 'orchardManagement'),
  );

  /**
   * Handles user click on a navigation menu item link.
   * Stops event propagation on leaf items to prevent PrimeNG's header container from
   * erroneously expanding an empty collapsible region on non-group items, and requests
   * mobile drawer dismissal only when a navigable leaf item is selected.
   * Pure group items (with children) preserve event bubbling for PrimeNG header toggle
   * and leave the mobile drawer open so users can view and select child items.
   *
   * @param {MouseEvent} [event] - The click event.
   * @param {AppNavMenuItem} [item] - The menu item clicked.
   * @returns {void}
   */
  protected onItemClick(event?: MouseEvent, item?: AppNavMenuItem): void {
    const isGroup = !!item?.items?.length;
    if (!isGroup) {
      event?.stopPropagation();
      if (this.isMobileDrawerOpen()) {
        this.requestCloseDrawer();
      }
    }
  }

  /**
   * Resolves CSS classes applied to a navigation menu item link based on routing state and nesting depth.
   * Root links apply px-3.5 py-2.5; child links apply ps-8 pe-3.5 py-2.5 for touch-friendly padding.
   *
   * @param {AppNavMenuItem} item - The menu item being styled.
   * @returns {string} CSS class string for the item link.
   */
  public getItemClass(item: AppNavMenuItem): string {
    const padding = item.isChild ? 'ps-8 pe-3.5 py-2.5' : 'px-3.5 py-2.5';
    const state = item.isCurrentRoute
      ? 'bg-primary text-primary-contrast font-semibold shadow-xs'
      : item.isAncestorActive
        ? 'bg-primary-50 text-primary dark:bg-primary-950 dark:text-primary-300 font-medium'
        : 'text-color hover:bg-surface-100 dark:hover:bg-surface-800';
    return `${ITEM_LINK_BASE} ${padding} ${state}`;
  }

  /**
   * Resolves CSS classes applied to a navigation menu item icon based on active state.
   *
   * @param {AppNavMenuItem} item - The menu item containing the icon.
   * @returns {string} CSS class string for the icon element.
   */
  protected getItemIconClass(item: AppNavMenuItem): string {
    const color = item.isCurrentRoute
      ? '!text-primary-contrast dark:!text-inherit'
      : item.isAncestorActive
        ? 'text-primary dark:text-primary-300'
        : 'text-surface-500 dark:text-surface-400';
    return `p-panelmenu-item-icon shrink-0 ${item.icon} ${color}`;
  }

  /**
   * Resolves chevron icon name according to expanded state.
   *
   * @param {AppNavMenuItem} item - The menu item containing the submenu.
   * @returns {string} Chevron icon identifier.
   */
  protected getChevronIcon(item: AppNavMenuItem): string {
    return item.expanded ? 'chevron-down' : 'chevron-right';
  }

  /**
   * Resolves CSS classes applied to a navigation submenu chevron icon based on expanded state.
   *
   * @param {AppNavMenuItem} item - The menu item containing the submenu.
   * @returns {string} CSS class string for the submenu icon.
   */
  protected getSubmenuIconClass(item: AppNavMenuItem): string {
    return `p-panelmenu-submenu-icon pi order-last ms-auto text-xs shrink-0 pi-${this.getChevronIcon(item)}`;
  }

  constructor() {
    effect(() => {
      const ancestors = this.ancestorRouteIds();
      if (ancestors.size > 0) {
        this.expandedItemIds.update((currentSet) => {
          for (const id of ancestors) {
            if (!currentSet.has(id)) {
              return new Set([...currentSet, ...ancestors]);
            }
          }
          return currentSet;
        });
      }
    });

    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e instanceof NavigationEnd) {
        this.currentUrl.set(this.router.url);
        if (this.isMobileDrawerOpen()) {
          this.requestCloseDrawer();
        }
      }
    });

    this.langChange$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncExpandedStateFromDom();
    });

    if (typeof document !== 'undefined') {
      fromEvent<KeyboardEvent>(document, 'keydown')
        .pipe(
          filter((e) => e.key === 'ArrowLeft' || e.key === 'ArrowRight'),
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
              const li = target.closest('li.p-panelmenu-item');
              if (event.key === 'ArrowLeft') {
                this.expandedItemIds.update((current) => {
                  if (current.has(routeId)) {
                    const next = new Set(current);
                    next.delete(routeId);
                    return next;
                  }
                  return current;
                });
                if (li) {
                  li.setAttribute('aria-expanded', 'false');
                }
              } else if (event.key === 'ArrowRight') {
                if (li) {
                  li.setAttribute('aria-expanded', 'true');
                }
              }
            }
          }
        });
    }

    effect(() => {
      const isOpen = this.isMobileDrawerOpen();
      if (!isOpen) {
        this.isReopenPending = false;
        if (this.drawerState === 'open' || this.drawerState === 'opening') {
          this.effectiveDrawerVisible.set(false);
          this.initiateCloseCompletion();
        }
      } else {
        if (this.drawerState === 'closing') {
          this.isReopenPending = true;
        } else if (this.drawerState === 'closed') {
          this.isReopenPending = false;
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
      this.drawerState = 'closed';
      this.isReopenPending = false;
    });
  }

  /**
   * Synchronizes user expanded state from live DOM aria-expanded state.
   * Scopes queries strictly to the active navigation container.
   */
  public syncExpandedStateFromDom(): void {
    const scope = this.isMobileDrawerOpen() ? 'mobile' : 'desktop';
    const activeNav = this.elRef.nativeElement?.querySelector<HTMLElement>(
      `nav[data-layout-nav="${scope}"]`,
    );
    if (!activeNav) return;
    const navElements = activeNav.querySelectorAll<HTMLElement>('[aria-expanded]');
    if (navElements.length === 0) return;
    let changed = false;
    const nextSet = new Set(this.expandedItemIds());
    for (const el of navElements) {
      const id = (
        el.closest('[data-route-id]') || el.querySelector('[data-route-id]')
      )?.getAttribute('data-route-id');
      if (!id) continue;
      const isExpanded = el.getAttribute('aria-expanded') === 'true';
      if (isExpanded !== nextSet.has(id)) {
        if (isExpanded) {
          nextSet.add(id);
        } else {
          nextSet.delete(id);
        }
        changed = true;
      }
    }
    if (changed) this.expandedItemIds.set(nextSet);
  }

  /**
   * Evaluates whether a route path matches the currently active URL path exactly.
   * Ignores query parameters, fragments, and matrix parameters.
   *
   * @param {string} routerPath - The router path to evaluate.
   * @returns {boolean} True if the route path is exactly active.
   */
  public isRouteActive(routerPath: string): boolean {
    return this.router.isActive(routerPath, EXACT_MATCH);
  }

  /**
   * Toggles the user expansion state of a menu item by ID.
   * Reconciles with live DOM aria-expanded state to resolve split-state between keyboard and pointer navigation.
   *
   * @param {string} itemId - The stable ID of the item to expand or collapse.
   * @returns Void.
   */
  public toggleExpandItem(itemId: string): void {
    const navScope = this.isMobileDrawerOpen() ? 'mobile' : 'desktop';
    const el = this.elRef.nativeElement?.querySelector<HTMLElement>(
      `nav[data-layout-nav="${navScope}"] [data-route-id="${itemId}"]`,
    );
    const expEl = el?.closest<HTMLElement>('[aria-expanded]');
    const isExpandedInDom = expEl?.getAttribute('aria-expanded');
    const currentlyExpanded = isExpandedInDom
      ? isExpandedInDom === 'true'
      : this.expandedItemIds().has(itemId);

    if (expEl) {
      expEl.setAttribute('aria-expanded', currentlyExpanded ? 'false' : 'true');
    }

    this.expandedItemIds.update((currentSet) => {
      const nextSet = new Set(currentSet);
      if (currentlyExpanded) {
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
    const focusable = this.drawerHost?.nativeElement?.querySelector<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusable?.isConnected) focusable.focus();
  }

  /**
   * Handles drawer visible change event emitted by PrimeNG Drawer.
   *
   * @param {boolean} visible - The new visibility state.
   */
  public onDrawerVisibleChange(visible: boolean): void {
    if (!visible) this.requestCloseDrawer();
  }

  /**
   * Handles global Escape key to close the mobile navigation drawer when open.
   */
  @HostListener('document:keydown.escape')
  public onEscapeKey(): void {
    if (this.isMobileDrawerOpen()) {
      this.requestCloseDrawer();
    }
  }

  /**
   * Handles drawer hide event emitted by PrimeNG Drawer (e.g., on Escape key, backdrop click, or close button).
   */
  public onDrawerHide(): void {
    this.requestCloseDrawer();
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
    this.isReopenPending = false;
    this.effectiveDrawerVisible.set(false);
    this.mobileDrawerChange.emit(false);
    this.initiateCloseCompletion();
  }

  /**
   * Finalizes the drawer closing sequence if the generation token matches and transitions state.
   * Emits mobileDrawerClosed when closing settles, or reopens if a reopen request was pending.
   *
   * @param {number} gen - The close generation token to reconcile.
   * @returns Void.
   */
  private finishCloseSequence(gen: number): void {
    if (
      this.closeGeneration === gen &&
      this.drawerState === 'closing' &&
      this.lastCompletedGeneration !== gen
    ) {
      this.lastCompletedGeneration = gen;
      if (this.isReopenPending || this.isMobileDrawerOpen()) {
        this.isReopenPending = false;
        this.drawerState = 'open';
        this.effectiveDrawerVisible.set(true);
      } else {
        this.drawerState = 'closed';
        this.mobileDrawerClosed.emit();
      }
    }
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
      this.finishCloseSequence(currentGen);
      return;
    }

    if (typeof MutationObserver !== 'undefined' && host) {
      this.closeCompletionObserver = new MutationObserver(() => {
        if (!host.querySelector('[role="complementary"]')) {
          this.cancelCloseCompletionObserver();
          this.finishCloseSequence(currentGen);
        }
      });
      this.closeCompletionObserver.observe(host, { childList: true, subtree: true });
    }
  }

  /**
   * Cancels any pending close completion MutationObserver.
   *
   * @returns Void.
   */
  public cancelCloseCompletionObserver(): void {
    this.closeCompletionObserver?.disconnect();
    this.closeCompletionObserver = undefined;
  }
}
