import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  linkedSignal,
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
import { UnreadNotificationsService } from '@core/notifications/unread-notifications.service';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel, RouterItemModel } from '@core/routing/models/router-item.model';
import { observeSidebarScrollbar } from '@core/theme/native-scrollbar-fade';
import { TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Avatar } from 'primeng/avatar';
import { Badge } from 'primeng/badge';
import { ButtonDirective, ButtonProps } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { PanelMenu } from 'primeng/panelmenu';
import { Tooltip } from 'primeng/tooltip';
import { filter, fromEvent, merge } from 'rxjs';
import { ProfileService } from '@core/profile/profile.service';
import { getRoleDisplayKey } from '@core/auth/utils/role-label.util';

import { OWNER_NAV_GROUPS, OWNER_QUICK_LINKS } from '../constants/owner-navigation.constants';
import {
  analyzeActiveRoute,
  AppNavMenuItem,
  buildMenuItems,
  COOPERATIVE_CHILD_GROUP_MAP,
  usesOwnerNavigation,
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
// Give each child row its leading gap inside the collapsible list.
const CHILD_LIST_PT = { class: 'flex flex-col p-0 [&>li]:mt-[2px]' };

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
  contentWrapper: { class: string };
  rootList: { class: string };
  submenu: { class: string };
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
 * @param activeId - The current route identifier or its live signal.
 * @param ancestorIds - The ancestor route identifiers or their live signal.
 * @returns {PanelMenuPassThrough} PassThrough configuration object.
 */
export function createPanelMenuPt(
  activeId?: string | (() => string | undefined),
  ancestorIds?: ReadonlySet<string> | (() => ReadonlySet<string>),
): PanelMenuPassThrough {
  const isCur = (o?: PanelMenuPassThroughOption): boolean => {
    const id = typeof activeId === 'function' ? activeId() : activeId;
    return !!id && !!o?.context?.item?.routerLink && o?.context?.item?.id === id;
  };
  const linkFn = (o?: { context?: { item?: { id?: string; routerLink?: string } } }) => ({
    'aria-current': isCur(o) ? 'page' : null,
    'data-route-id': o?.context?.item?.id,
    class: 'focus-visible:ring-2 focus-visible:ring-primary',
  });
  const iconFn = (o?: { context?: { item?: { id?: string } } }) => {
    const id = o?.context?.item?.id;
    const ancestors = typeof ancestorIds === 'function' ? ancestorIds() : ancestorIds;
    return {
      class: isCur(o)
        ? 'text-primary-contrast'
        : id && ancestors?.has(id)
          ? 'text-primary'
          : 'text-surface-500',
    };
  };
  const submenuFn = (o?: { context?: { item?: { id?: string } } }) => ({
    class: `order-last ms-auto ${iconFn(o).class}`,
  });
  return {
    root: { class: `${TRANSPARENT_BG} gap-[2px]` },
    panel: { class: `${TRANSPARENT_BG} p-0` },
    header: {
      class: `${TRANSPARENT_BG} rounded-md focus-visible:ring-2 focus-visible:ring-primary`,
    },
    headerContent: ROUNDED_ITEM_PT,
    contentWrapper: { class: 'min-w-0' },
    rootList: CHILD_LIST_PT,
    submenu: CHILD_LIST_PT,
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
  content: { class: 'app-sidebar-scrollport p-0 overflow-y-auto' },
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
  imports: [
    PanelMenu,
    Drawer,
    ModalFocus,
    ButtonDirective,
    Avatar,
    Badge,
    Tooltip,
    RouterLink,
    NgTemplateOutlet,
  ],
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
  protected readonly unread = inject(UnreadNotificationsService).count;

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

  protected readonly hoveredOverflowingLabel = signal<HTMLElement | null>(null);
  protected readonly siteIdentity = SITE_IDENTITY;
  protected readonly currentUrl = signal(this.router.url);
  public readonly expandedItemIds = signal<Set<string>>(new Set<string>());

  private readonly ownerPageUrl = signal(this.router.url);
  protected readonly hasOwnerNavigation = computed(() =>
    usesOwnerNavigation(
      this.routesRegistry(),
      this.isAuthenticated(),
      this.authService.currentRole(),
    ),
  );

  /**
   * Finds the deepest primary outlet with its own registry route metadata.
   * @returns {RouterItemModel | undefined} The metadata from the route reached after redirects.
   */
  private getActivatedRouteItem(): RouterItemModel | undefined {
    let route = this.router.routerState.snapshot.root;
    let routeItem: RouterItemModel | undefined;
    while (route) {
      routeItem = route.routeConfig?.data?.['routeItem'] ?? routeItem;
      const next = route.children.find((child) => child.outlet === 'primary');
      if (!next) break;
      route = next;
    }
    return routeItem;
  }

  private readonly routeAnalysis = computed(() => {
    this.currentUrl();
    return analyzeActiveRoute(
      this.routesRegistry(),
      this.isAuthenticated(),
      (path) => this.isRouteActive(path),
      this.authService.currentRole(),
      this.hasOwnerNavigation() ? this.getActivatedRouteItem() : undefined,
    );
  });

  public readonly currentActiveRouteId = computed(() => this.routeAnalysis().activeId);

  public readonly ancestorRouteIds = computed<ReadonlySet<string>>(() => {
    const fromRegistry = this.routeAnalysis().ancestorIds;
    const active = this.currentActiveRouteId();
    if (
      active &&
      this.routesRegistry() === ROUTES_REGISTRY &&
      this.authService.currentRole() === 'CooperativeRepresentative'
    ) {
      const coopGroupId = COOPERATIVE_CHILD_GROUP_MAP.get(active);
      if (coopGroupId) {
        return new Set([...fromRegistry, coopGroupId]);
      }
    }
    return fromRegistry;
  });

  private drawerState: DrawerState = 'closed';
  private closeGeneration = 0;
  private lastCompletedGeneration = 0;
  public isReopenPending = false;
  public closeCompletionObserver?: MutationObserver;
  private drawerScrollTop = 0;
  private stopObservingDrawerScrollbar?: () => void;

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
   * @param params - Values of the placeholders in the text.
   * @returns {string} The translated string.
   */
  private instant(key: string, params?: Record<string, unknown>): string {
    this.langChangeTrigger();
    return this.translateService.instant(key, params);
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
  /**
   * Reads the unread count out to screen readers, which would otherwise hear a bare number.
   * @param count - Unread notifications.
   * @returns {string} Localized text.
   */
  protected unreadLabel(count: number): string {
    return this.instant('{{count}} unread notifications', { count });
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

  // Keep the PassThrough input stable: changes cause PrimeNG to recreate its processed rows.
  public readonly panelMenuPt = signal(
    createPanelMenuPt(this.currentActiveRouteId, this.ancestorRouteIds),
  ).asReadonly();

  /**
   * Synchronizes aria-current state across navigation anchors.
   * Maintained for backwards compatibility with test harnesses and consumers.
   */
  public syncAriaCurrent(): void {
    // Handled declaratively via template bindings
  }

  /**
   * Builds the navigation model for the current session, language, route and expanded groups.
   * @returns Navigation items for that surface.
   */
  private getMenuItems(): AppNavMenuItem[] {
    this.langChangeTrigger();
    const isAuth = this.authService.sessionState() === 'authenticated';
    const role = this.authService.currentRole();
    this.authService.sessionEpoch();
    this.currentUrl();

    return buildMenuItems(
      this.routesRegistry(),
      (key: string) => this.translateService.instant(key),
      isAuth,
      undefined,
      () => this.closeDrawerForNavigation(),
      (path) => this.isRouteActive(path),
      this.expandedItemIds(),
      (id) => this.toggleExpandItem(id),
      {
        userRole: role,
        activeRouteItem: this.hasOwnerNavigation() ? this.getActivatedRouteItem() : undefined,
      },
    );
  }

  public readonly menuItems = computed(() => this.getMenuItems());

  private readonly panelItems = computed(() => {
    const items = this.menuItems();
    return this.hasOwnerNavigation() ? items.filter((item) => item.items?.length) : items;
  });

  /**
   * Finds the account destinations from the session-filtered owner menu for a surface.
   * @returns {{ notifications: AppNavMenuItem | undefined; profile: AppNavMenuItem | undefined }} Destinations placed below the scrollport.
   */
  private getOwnerFooter(): {
    notifications: AppNavMenuItem | undefined;
    profile: AppNavMenuItem | undefined;
  } {
    const items = this.hasOwnerNavigation() ? this.menuItems() : [];
    return {
      notifications: items.find(({ id }) => id === 'notifications'),
      profile: items.find(({ id }) => id === 'profile'),
    };
  }

  protected readonly ownerFooter = computed(() => this.getOwnerFooter());

  protected readonly ownerQuickLinks = computed(() =>
    this.hasOwnerNavigation()
      ? this.menuItems().filter(({ id }) => OWNER_QUICK_LINKS.some((link) => link.id === id))
      : [],
  );

  /**
   * Provides the localized accessible name for the avatar and account link.
   * @returns {string} Accessible profile link name.
   */
  protected ownerProfileLinkLabel(): string {
    return this.instant('My profile');
  }

  /**
   * Adapts navigation menu items for PrimeNG PanelMenu.
   * To prevent PrimeNG 21.1.10 root template from rendering duplicate native anchors
   * on root items that have routerLink, root items have their destination placed
   * on targetRoute while routerLink is cleared on the model object passed to PanelMenu.
   * All items (root, child, nested) have their targetRoute populated recursively.
   *
   * @param {AppNavMenuItem[]} items - Input menu items to adapt.
   * @param previous - Items already mounted by PrimeNG and tracked by object identity.
   * @param isRoot - Whether these items are rendered as PanelMenu headers.
   * @returns Adapted items that retain DOM identity across route changes.
   */
  private adaptItemsForPanelMenu(
    items: AppNavMenuItem[],
    previous: AppNavMenuItem[] = [],
    isRoot = true,
  ): AppNavMenuItem[] {
    const previousById = new Map(previous.map((item) => [item.id, item]));
    let changed = previous.length !== items.length;
    const adapted = items.map((item, index) => {
      const existing = previousById.get(item.id);
      const children =
        item.items && this.adaptItemsForPanelMenu(item.items, existing?.items, false);
      const expanded = item.items?.length ? item.expanded : false;
      changed ||=
        existing !== previous[index] ||
        !existing ||
        existing.expanded !== expanded ||
        existing.items !== children;

      // The nested list caches processed items until its input array changes. Preserve that array
      // on route-only updates so PrimeNG retains its rows and the browser retains focus and scroll.
      return Object.assign(existing ?? {}, item, {
        targetRoute: item.targetRoute || item.routerLink,
        routerLink: isRoot ? undefined : item.routerLink,
        isChild: !isRoot,
        expanded,
        items: children,
      });
    });
    return isRoot || changed ? adapted : previous;
  }

  /**
   * Desktop menu items specifically adapted for PrimeNG PanelMenu model binding.
   */
  public readonly panelDesktopMenuItems = linkedSignal<AppNavMenuItem[], AppNavMenuItem[]>({
    source: this.panelItems,
    computation: (items, previous) => this.adaptItemsForPanelMenu(items, previous?.value),
  }).asReadonly();

  /**
   * Mobile menu items specifically adapted for PrimeNG PanelMenu model binding.
   */
  public readonly panelMobileMenuItems = linkedSignal<AppNavMenuItem[], AppNavMenuItem[]>({
    source: this.panelItems,
    computation: (items, previous) => this.adaptItemsForPanelMenu(items, previous?.value),
  }).asReadonly();

  /**
   * Tracks the clipped label of the hovered row so it can supply the tooltip content.
   * @param label - The element that renders the single-line label.
   */
  protected updateHoveredLabel(label: HTMLElement): void {
    this.hoveredOverflowingLabel.set(label.scrollWidth > label.clientWidth ? label : null);
  }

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
      if (
        !this.hasOwnerNavigation() ||
        !event ||
        (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey)
      ) {
        this.closeDrawerForNavigation();
      }
    }
  }

  /**
   * Lets Enter activate a focused child link through the browser instead of the tree's virtual focus.
   * @param event - Key event from the link itself.
   * @param item - The focused menu item.
   */
  protected onItemEnter(event: Event, item: AppNavMenuItem): void {
    if (item.isChild && item.targetRoute && !item.items?.length) {
      event.stopPropagation();
    }
  }

  /**
   * Indicates whether a rendered item links to the current route.
   * @param item - Menu item rendered by the custom item template.
   * @returns Whether the link represents the current page.
   */
  protected isCurrentItem(item: AppNavMenuItem): boolean {
    return !!(item.targetRoute || item.routerLink) && item.id === this.currentActiveRouteId();
  }

  /**
   * Indicates whether a rendered group is an ancestor of the current route.
   * @param item - Menu item rendered by the custom item template.
   * @returns Whether the group contains the current page.
   */
  private isAncestorItem(item: AppNavMenuItem): boolean {
    return !!item.id && this.ancestorRouteIds().has(item.id);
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
    const state = this.isCurrentItem(item)
      ? 'bg-primary text-primary-contrast font-semibold shadow-xs'
      : this.isAncestorItem(item)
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
    const color = this.isCurrentItem(item)
      ? '!text-primary-contrast dark:!text-inherit'
      : this.isAncestorItem(item)
        ? 'text-primary dark:text-primary-300'
        : 'text-surface-500 dark:text-surface-400';
    return `p-panelmenu-item-icon shrink-0 ${item.icon} ${color}`;
  }

  constructor() {
    effect(() => {
      if (this.hasOwnerNavigation()) {
        // A query or fragment update must not undo a manual collapse on the current page.
        this.ownerPageUrl();
        const ancestors = untracked(this.ancestorRouteIds);
        const group = OWNER_NAV_GROUPS.find(({ id }) => ancestors.has(id));
        if (group) {
          this.expandedItemIds.update((current) =>
            current.has(group.id) ? current : new Set([...current, group.id]),
          );
        }
      } else {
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
      }
    });

    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e instanceof NavigationEnd) {
        if (!this.router.isActive(this.ownerPageUrl(), EXACT_MATCH)) {
          this.ownerPageUrl.set(this.router.url);
        }
        this.currentUrl.set(this.router.url);
        this.closeDrawerForNavigation();
      }
    });

    afterNextRender(() => {
      const scrollport = this.elRef.nativeElement.querySelector<HTMLElement>(
        'nav[data-layout-nav="desktop"]',
      );
      const menu = scrollport?.querySelector<HTMLElement>('p-panelmenu');
      if (scrollport && menu) {
        this.destroyRef.onDestroy(observeSidebarScrollbar(scrollport, menu));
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
              if (this.hasOwnerNavigation() && OWNER_NAV_GROUPS.some(({ id }) => id === routeId)) {
                event.preventDefault();
                this.expandedItemIds.update((current) => {
                  const next = new Set(current);
                  if (event.key === 'ArrowRight') {
                    next.add(routeId);
                  } else {
                    next.delete(routeId);
                  }
                  return next;
                });
                return;
              }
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
      this.stopObservingDrawerScrollbar?.();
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
   * Matches the active URL path or the crop catalog entry on the variety page.
   * Ignores query parameters, fragments, and matrix parameters.
   *
   * @param {string} routerPath - The router path to evaluate.
   * @returns {boolean} Whether the link represents the active page.
   */
  public isRouteActive(routerPath: string): boolean {
    return (
      this.router.isActive(routerPath, EXACT_MATCH) ||
      (routerPath === ROUTE_LINKS.crops.router &&
        this.getActivatedRouteItem() === ROUTE_LINKS.cropVarieties)
    );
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
   * Restores the mobile menu scroll position and observes its scrollport when the drawer opens.
   *
   * @returns Void.
   */
  public onDrawerShow(): void {
    this.drawerState = 'open';
    this.cancelCloseCompletionObserver();
    const host = this.drawerHost?.nativeElement;
    const scrollport = host?.querySelector<HTMLElement>('.app-sidebar-scrollport');
    const menu = scrollport?.querySelector<HTMLElement>('p-panelmenu');
    if (scrollport && menu) {
      scrollport.scrollTop = this.drawerScrollTop;
      this.drawerScrollTop = 0;
      this.stopObservingDrawerScrollbar?.();
      this.stopObservingDrawerScrollbar = observeSidebarScrollbar(scrollport, menu);
    }
  }

  /**
   * Saves the open drawer's scroll position before dismissing it for navigation.
   */
  private closeDrawerForNavigation(): void {
    if (
      !this.isMobileDrawerOpen() ||
      this.drawerState === 'closing' ||
      this.drawerState === 'closed'
    ) {
      return;
    }
    const scrollport =
      this.drawerHost?.nativeElement.querySelector<HTMLElement>('.app-sidebar-scrollport');
    this.drawerScrollTop = scrollport?.scrollTop ?? 0;
    this.requestCloseDrawer();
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
      this.stopObservingDrawerScrollbar?.();
      this.stopObservingDrawerScrollbar = undefined;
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
