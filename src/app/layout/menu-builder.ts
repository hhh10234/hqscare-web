import {
  OWNER_DETAIL_PARENT,
  OWNER_FOOTER_LINKS,
  OWNER_NAV_GROUPS,
  OWNER_QUICK_LINKS,
  OwnerRouteId,
} from './constants/owner-navigation.constants';
import { ROUTE_LINKS, ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { RouterChildModel, RouterItemModel } from '@core/routing/models/router-item.model';
import { hasRole } from '@core/routing/utils/role.util';
import { MenuItem } from 'primeng/api';

/**
 * Extended PrimeNG MenuItem representing an application navigation item with active routing metadata.
 */
export interface AppNavMenuItem extends MenuItem {
  /** Unique stable navigation identifier derived from route registry keys. */
  id?: string;
  /** Whether this menu item directly matches the currently active route URL. */
  isCurrentRoute?: boolean;
  /** Whether this menu item is an ancestor node leading to the currently active route item. */
  isAncestorActive?: boolean;
  /** Nested child navigation items. */
  items?: AppNavMenuItem[];
  /** Adapted target router destination for custom navigation templates. */
  targetRoute?: string;
  /** Whether this menu item is a child/nested item within a group or submenu. */
  isChild?: boolean;
}

/**
 * Result of analyzing the active route hierarchy within a route registry.
 */
export interface ActiveRouteAnalysis {
  /** The stable identifier of the single currently active menu item, or undefined if no item matches. */
  activeId: string | undefined;
  /** Set of ancestor identifiers leading to the currently active item along the tree hierarchy. */
  ancestorIds: Set<string>;
}

/** Session context used when computing navigation. */
interface NavigationOptions {
  userRole?: string | null;
  activeRouteItem?: RouterItemModel;
}

/**
 * Internal tree node representing a navigable item during hierarchical menu processing.
 */
interface NavTreeNode {
  /** Stable item identifier. */
  id: string;
  /** Original registry property key. */
  key: string;
  /** Reference to original route item configuration. */
  item: RouterItemModel;
  /** Router link destination, if navigable. */
  routerLink?: string;
  /** Chain of ancestor item IDs leading from root to this node. */
  pathFromRoot: string[];
  /** Child navigation tree nodes. */
  children: NavTreeNode[];
}

/**
 * Applies the session policy shared by the general and owner menus.
 * @param item - Registry metadata for the destination.
 * @param isAuthenticated - Whether the session is authenticated.
 * @param userRole - Role for the session.
 * @returns {boolean} Whether the session can see the destination.
 */
function isNavAllowed(
  item: RouterItemModel,
  isAuthenticated: boolean,
  userRole?: string | null,
): boolean {
  return !(
    (item.guestOnly && isAuthenticated) ||
    (item.protected && (!isAuthenticated || !hasRole(userRole, item.role)))
  );
}

/**
 * Checks whether the real application registry should use the owner-specific layout.
 * @param registry - Registry provided by the shell.
 * @param isAuthenticated - Whether the session is authenticated.
 * @param userRole - Role for the session.
 * @returns {boolean} Whether to use the owner navigation.
 */
export function usesOwnerNavigation(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  userRole?: string | null,
): boolean {
  return registry === ROUTES_REGISTRY && isAuthenticated && userRole === 'OrchardOwner';
}

/**
 * Creates the owner navigation tree, including the two destinations placed in the footer.
 * Only explicitly listed destinations are eligible for the displayInNav exception.
 * @param userRole - Authenticated owner role used to check route metadata.
 * @returns {NavTreeNode[]} Owner destinations in display order.
 */
function buildOwnerNavTree(userRole?: string | null): NavTreeNode[] {
  /**
   * Builds registry-backed leaves with stable IDs and sidebar labels and icons.
   * @param descriptors - Destinations assigned to the current section.
   * @param pathFromRoot - Group IDs above the destinations.
   * @returns {NavTreeNode[]} Visible leaf nodes.
   */
  const buildLinks = (
    descriptors: typeof OWNER_QUICK_LINKS,
    pathFromRoot: string[] = [],
  ): NavTreeNode[] =>
    descriptors.flatMap(({ id, routeId = id, icon, titleKey }) => {
      const item: RouterItemModel = ROUTE_LINKS[routeId];
      if (!item.router || !isNavAllowed(item, true, userRole)) {
        return [];
      }
      return [
        {
          id,
          key: id,
          item: { ...item, title: titleKey ?? item.title, icon: icon ?? item.icon },
          routerLink: item.router,
          pathFromRoot,
          children: [],
        },
      ];
    });

  const groups = OWNER_NAV_GROUPS.flatMap(({ id, icon, titleKey, links }) => {
    const children = buildLinks(links, [id]);
    if (!children.length) return [];
    return [{ id, key: id, item: { title: titleKey, icon }, pathFromRoot: [], children }];
  });
  return [...buildLinks(OWNER_QUICK_LINKS), ...groups, ...buildLinks(OWNER_FOOTER_LINKS)];
}

/**
 * Resolves list ancestry for an activated detail route that has no exact menu destination.
 * @param tree - Owner menu tree after applying the session policy.
 * @param activeRouteItem - Registry metadata on the activated route.
 * @param userRole - Role for the session.
 * @returns {Set<string>} Ancestor destination and its group when available.
 */
function findDetailAncestors(
  tree: NavTreeNode[],
  activeRouteItem: RouterItemModel | undefined,
  userRole: string | null | undefined,
): Set<string> {
  if (!activeRouteItem || !isNavAllowed(activeRouteItem, true, userRole)) {
    return new Set();
  }
  const parentId: OwnerRouteId | undefined = OWNER_DETAIL_PARENT.get(activeRouteItem);
  const parent = tree.flatMap((node) => [node, ...node.children]).find(({ id }) => id === parentId);
  return new Set(parent ? [...parent.pathFromRoot, parent.id] : []);
}

/**
 * Recursively filters and builds an internal tree of navigable navigation nodes from the route registry.
 *
 * @param {RouterChildModel} registry - The route definitions map for the current hierarchy level.
 * @param {boolean} isAuthenticated - Whether the user session is authenticated.
 * @param {string | null | undefined} userRole - Current authenticated role, if available.
 * @param {string[]} parentPath - The accumulated array of ancestor node IDs from the root.
 * @returns {NavTreeNode[]} An array of filtered navigation tree nodes.
 */
function buildNavTree(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  userRole: string | null | undefined,
  parentPath: string[] = [],
): NavTreeNode[] {
  // The production menu groups named destinations independently of the URL hierarchy.
  const routes = registry === ROUTES_REGISTRY ? ROUTE_LINKS : registry;
  const nodes: NavTreeNode[] = [];

  for (const [key, item] of Object.entries(routes)) {
    if (routes === ROUTE_LINKS && key === 'ownerInputProducts') continue;
    if (item.displayInNav === false || !isNavAllowed(item, isAuthenticated, userRole)) {
      continue;
    }

    const currentId = parentPath.length > 0 ? `${parentPath[parentPath.length - 1]}.${key}` : key;
    const currentPath = [...parentPath, currentId];
    const childNodes =
      routes !== ROUTE_LINKS && item.child
        ? buildNavTree(item.child, isAuthenticated, userRole, currentPath)
        : [];

    // Drop empty group (no router and no navigable children)
    if (!item.router && !childNodes.length) {
      continue;
    }

    nodes.push({
      id: currentId,
      key,
      item,
      routerLink: item.router,
      pathFromRoot: parentPath,
      children: childNodes,
    });
  }

  return nodes;
}

/**
 * Finds the most specific active navigation tree node matching the active route predicate.
 *
 * @param {NavTreeNode[]} nodes - The navigation tree nodes to inspect.
 * @param {(path: string) => boolean} isRouteActive - Predicate determining if a route path is currently active.
 * @returns {NavTreeNode | undefined} The most specific matching node, or undefined.
 */
function findActiveCandidate(
  nodes: NavTreeNode[],
  isRouteActive: (path: string) => boolean,
): NavTreeNode | undefined {
  let best: NavTreeNode | undefined;
  const traverse = (list: NavTreeNode[]) => {
    for (const node of list) {
      const link = node.routerLink;
      if (link && isRouteActive(link)) {
        const bLink = best?.routerLink;
        if (
          !best ||
          !bLink ||
          link.length > bLink.length ||
          (link.length === bLink.length && node.pathFromRoot.length > best.pathFromRoot.length)
        ) {
          best = node;
        }
      }
      if (node.children.length > 0) {
        traverse(node.children);
      }
    }
  };
  traverse(nodes);
  return best;
}

/**
 * Analyzes the active route within the filtered route hierarchy using the provided route matching predicate.
 * Selects at most one candidate as current-route and determines all strict tree ancestors.
 *
 * @param {NavTreeNode[]} tree - Pre-built navigation tree.
 * @param {(path: string) => boolean} isRouteActive - Predicate determining if a route path is currently active.
 * @returns {ActiveRouteAnalysis} The analysis result containing active ID and ancestor IDs.
 */
function analyzeActiveRouteFromTree(
  tree: NavTreeNode[],
  isRouteActive?: (path: string) => boolean,
): ActiveRouteAnalysis {
  const node = isRouteActive ? findActiveCandidate(tree, isRouteActive) : undefined;
  return { activeId: node?.id, ancestorIds: new Set<string>(node?.pathFromRoot) };
}

/**
 * Analyzes the active route within the filtered route hierarchy using the provided route matching predicate.
 * Selects at most one candidate as current-route and determines all strict tree ancestors.
 *
 * @param {RouterChildModel} registry - The route definitions map.
 * @param {boolean} isAuthenticated - Whether the current session is authenticated.
 * @param {(path: string) => boolean} isRouteActive - Predicate determining if a route path is currently active.
 * @param {string | null | undefined} userRole - Current authenticated role, if available.
 * @param activeRouteItem - Registry metadata on the activated route for owner detail ancestry.
 * @returns {ActiveRouteAnalysis} The analysis result containing active ID and ancestor IDs.
 */
export function analyzeActiveRoute(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  isRouteActive: (path: string) => boolean,
  userRole?: string | null,
  activeRouteItem?: RouterItemModel,
): ActiveRouteAnalysis {
  if (usesOwnerNavigation(registry, isAuthenticated, userRole)) {
    const tree = buildOwnerNavTree(userRole);
    const analysis = analyzeActiveRouteFromTree(tree, isRouteActive);
    if (!analysis.activeId) {
      analysis.ancestorIds = findDetailAncestors(tree, activeRouteItem, userRole);
    }
    return analysis;
  }

  return analyzeActiveRouteFromTree(
    buildNavTree(registry, isAuthenticated, userRole),
    isRouteActive,
  );
}

/**
 * Recursively converts navigation tree nodes into structured PrimeNG AppNavMenuItem objects with active and ancestor styling.
 *
 * @param {NavTreeNode[]} nodes - The navigation tree nodes to convert.
 * @param {Record<string, string> | ((key: string) => string)} navLabels - Translation dictionary or resolver function for navigation labels.
 * @param {string | undefined} activeNodeId - The ID of the currently active route item, or undefined if no route matches.
 * @param {ReadonlySet<string>} ancestorIdSet - The set of ancestor IDs leading to the currently active route item.
 * @param {ReadonlySet<string> | undefined} expandedItemIds - The set of item IDs that should be expanded in the UI.
 * @param {(() => void) | undefined} onItemSelect - Callback when an item is selected.
 * @param {((itemId: string) => void) | undefined} onToggleExpand - Callback when an item with children is toggled.
 * @param {boolean} [isChild=false] - Whether items in this level are rendered as child/nested items.
 * @returns {AppNavMenuItem[]} Structured PrimeNG menu items with active state and styling classes.
 */
function convertTreeToMenuItems(
  nodes: NavTreeNode[],
  navLabels: Record<string, string> | ((key: string) => string),
  activeNodeId: string | undefined,
  ancestorIdSet: ReadonlySet<string>,
  expandedItemIds: ReadonlySet<string> | undefined,
  onItemSelect?: () => void,
  onToggleExpand?: (itemId: string) => void,
  isChild = false,
): AppNavMenuItem[] {
  const items: AppNavMenuItem[] = [];

  for (const node of nodes) {
    const title = node.item.title || '';
    const label = title
      ? typeof navLabels === 'function'
        ? navLabels(title)
        : (navLabels[title] ?? navLabels[title.replace(/^nav\./, '')] ?? '')
      : '';

    const childItems = node.children.length
      ? convertTreeToMenuItems(
          node.children,
          navLabels,
          activeNodeId,
          ancestorIdSet,
          expandedItemIds,
          onItemSelect,
          onToggleExpand,
          true,
        )
      : undefined;

    const isCurrent = node.id === activeNodeId && !!node.routerLink;
    const isAncestor = !isCurrent && ancestorIdSet.has(node.id);

    // Expansion reconciliation: prioritize tracked UI expansion state, fallback to ancestor state
    const expanded = expandedItemIds !== undefined ? expandedItemIds.has(node.id) : isAncestor;

    items.push({
      id: node.id,
      label,
      icon: node.item.icon,
      isCurrentRoute: isCurrent,
      isAncestorActive: isAncestor,
      expanded,
      isChild,
      styleClass: `app-nav-item${isCurrent ? ' current-route' : isAncestor ? ' ancestor-active' : ''}`,
      items: childItems,
      routerLink: node.routerLink,
      routerLinkActiveOptions: node.routerLink === '/' ? { exact: true } : undefined,
      command:
        childItems || (node.routerLink && onItemSelect)
          ? () => {
              if (childItems) onToggleExpand?.(node.id);
              if (node.routerLink) onItemSelect?.();
            }
          : undefined,
    });
  }

  return items;
}

/**
 * Cooperative representative group descriptors applied to named route destinations.
 */
export const COOPERATIVE_NAV_GROUPS = [
  {
    id: 'vietgapGovernance',
    titleKey: 'VietGAP Governance',
    icon: 'pi pi-verified',
    childIds: [
      'cooperativeVarietyLifecycles',
      'orchardCropSeasons',
      'cooperativeProtocolExceptions',
      'cooperativeProtocolCompliance',
    ],
  },
  {
    id: 'memberManagement',
    titleKey: 'Member Management',
    icon: 'pi pi-users',
    childIds: ['orchards', 'orchardOwners'],
  },
  {
    id: 'supplyAndOutput',
    titleKey: 'Supply & Output Coordination',
    icon: 'pi pi-truck',
    childIds: ['inputCampaigns', 'supplyCapacity', 'outputContracts'],
  },
  {
    id: 'catalogManagement',
    titleKey: 'Shared Catalogs',
    icon: 'pi pi-list',
    childIds: ['crops', 'units', 'inputProducts'],
  },
] as const;

/**
 * Lookup mapping cooperative child route IDs to their parent navigation group ID.
 */
export const COOPERATIVE_CHILD_GROUP_MAP: ReadonlyMap<string, string> = new Map(
  COOPERATIVE_NAV_GROUPS.flatMap((group) => group.childIds.map((childId) => [childId, group.id])),
);

/**
 * Organizes named route destinations into domain groups for `CooperativeRepresentative`.
 *
 * @param {AppNavMenuItem[]} items - Flat converted menu items from `ROUTE_LINKS`.
 * @param {Record<string, string> | ((key: string) => string)} navLabels - Label dictionary or translator.
 * @param {ReadonlySet<string> | undefined} expandedItemIds - Expanded group IDs from sidebar UI state.
 * @param {((itemId: string) => void) | undefined} onToggleExpand - Callback when group expansion is toggled.
 * @returns {AppNavMenuItem[]} Grouped cooperative menu items.
 */
function buildCooperativeGroupedMenuItems(
  items: AppNavMenuItem[],
  navLabels: Record<string, string> | ((key: string) => string),
  expandedItemIds?: ReadonlySet<string>,
  onToggleExpand?: (itemId: string) => void,
): AppNavMenuItem[] {
  const resolveLabel = (key: string): string =>
    typeof navLabels === 'function' ? navLabels(key) : (navLabels[key] ?? key);

  const byId = new Map<string, AppNavMenuItem>();
  for (const item of items) {
    if (item.id) {
      byId.set(item.id, item);
    }
  }

  const ordered: AppNavMenuItem[] = [];
  const pushDirect = (id: string): void => {
    const item = byId.get(id);
    if (item) {
      ordered.push(item);
    }
  };

  pushDirect('overview');

  for (const group of COOPERATIVE_NAV_GROUPS) {
    const children: AppNavMenuItem[] = [];
    for (const childId of group.childIds) {
      const child = byId.get(childId);
      if (child) {
        children.push({ ...child, isChild: true });
      }
    }
    if (children.length === 0) {
      continue;
    }
    const isAncestorActive = children.some(
      (child) => child.isCurrentRoute || child.isAncestorActive,
    );
    const expanded =
      expandedItemIds !== undefined ? expandedItemIds.has(group.id) : isAncestorActive;
    ordered.push({
      id: group.id,
      label: resolveLabel(group.titleKey),
      icon: group.icon,
      isCurrentRoute: false,
      isAncestorActive,
      expanded,
      isChild: false,
      styleClass: `app-nav-item${isAncestorActive ? ' ancestor-active' : ''}`,
      items: children,
      command: () => onToggleExpand?.(group.id),
    });
  }

  pushDirect('profile');
  pushDirect('notifications');

  // Append any remaining non-grouped items safely without dropping custom links.
  const placedIds = new Set<string>([
    'overview',
    'profile',
    'notifications',
    ...COOPERATIVE_CHILD_GROUP_MAP.keys(),
  ]);
  for (const item of items) {
    if (!item.id || !placedIds.has(item.id)) {
      ordered.push(item);
    }
  }

  return ordered;
}

/**
 * Recursively builds PrimeNG AppNavMenuItem navigation nodes from a route registry model.
 * Filters items using navigation visibility, session authentication, and the guard's role policy.
 * Evaluates active and ancestor route states according to route hierarchy.
 *
 * @param {RouterChildModel} registry - The hierarchical route definitions map to convert into navigation items.
 * @param {Record<string, string> | ((key: string) => string)} navLabels - Pre-translated navigation label dictionary or translator function.
 * @param {boolean} isAuthenticated - Whether the current user session is authenticated.
 * @param {(() => void) | undefined} onLogout - Optional callback function triggered when the user clicks the logout item.
 * @param {(() => void) | undefined} onItemSelect - Optional callback function triggered when any navigable item (or logout) is selected.
 * @param {((path: string) => boolean) | undefined} isRouteActive - Optional predicate determining if a route path is currently active.
 * @param {ReadonlySet<string> | undefined} expandedItemIds - Optional set of item IDs that should be expanded in the UI.
 * @param {((itemId: string) => void) | undefined} onToggleExpand - Optional callback when an item with children is toggled.
 * @param options - Current session and activated route metadata.
 * @returns {AppNavMenuItem[]} The array of structured PrimeNG menu items ready for navigation rendering.
 */
export function buildMenuItems(
  registry: RouterChildModel,
  navLabels: Record<string, string> | ((key: string) => string),
  isAuthenticated = false,
  onLogout?: () => void,
  onItemSelect?: () => void,
  isRouteActive?: (path: string) => boolean,
  expandedItemIds?: ReadonlySet<string>,
  onToggleExpand?: (itemId: string) => void,
  options?: NavigationOptions,
): AppNavMenuItem[] {
  const userRole = options?.userRole;
  const isOwner = usesOwnerNavigation(registry, isAuthenticated, userRole);
  const tree = isOwner
    ? buildOwnerNavTree(userRole)
    : buildNavTree(registry, isAuthenticated, userRole);
  const analysis = analyzeActiveRouteFromTree(tree, isRouteActive);
  if (isOwner && !analysis.activeId) {
    analysis.ancestorIds = findDetailAncestors(tree, options?.activeRouteItem, userRole);
  }

  const rawItems = convertTreeToMenuItems(
    tree,
    navLabels,
    analysis.activeId,
    analysis.ancestorIds,
    expandedItemIds,
    onItemSelect,
    onToggleExpand,
  );

  const items =
    isAuthenticated &&
    options?.userRole === 'CooperativeRepresentative' &&
    registry === ROUTES_REGISTRY
      ? buildCooperativeGroupedMenuItems(rawItems, navLabels, expandedItemIds, onToggleExpand)
      : rawItems;

  if (isAuthenticated && onLogout) {
    const logoutLabel =
      typeof navLabels === 'function' ? navLabels('Logout') : (navLabels['Logout'] ?? '');
    items.push({
      id: 'logout',
      label: logoutLabel,
      icon: 'pi pi-sign-out',
      styleClass: 'app-nav-item',
      command: () => {
        onLogout();
        onItemSelect?.();
      },
    });
  }

  return items;
}
