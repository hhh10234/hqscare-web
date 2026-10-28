import { RouterChildModel, RouterItemModel } from '@core/routing/models/router-item.model';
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
  /** Scoped CSS classes applied to the anchor link element. */
  linkClass?: string;
  /** Nested child navigation items. */
  items?: AppNavMenuItem[];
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
 * Recursively filters and builds an internal tree of navigable navigation nodes from the route registry.
 *
 * @param {RouterChildModel} registry - The route definitions map for the current hierarchy level.
 * @param {boolean} isAuthenticated - Whether the user session is authenticated.
 * @param {string[]} parentPath - The accumulated array of ancestor node IDs from the root.
 * @returns {NavTreeNode[]} An array of filtered navigation tree nodes.
 */
function buildNavTree(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  parentPath: string[] = [],
): NavTreeNode[] {
  const nodes: NavTreeNode[] = [];

  for (const [key, item] of Object.entries(registry)) {
    if (item.displayInNav === false) {
      continue;
    }
    if (item.guestOnly && isAuthenticated) {
      continue;
    }
    if (item.protected && !isAuthenticated) {
      continue;
    }

    const currentId = parentPath.length > 0 ? `${parentPath[parentPath.length - 1]}.${key}` : key;
    const currentPath = [...parentPath, currentId];

    const childNodes =
      item.child && Object.keys(item.child).length > 0
        ? buildNavTree(item.child, isAuthenticated, currentPath)
        : [];

    const hasNavigableChildren = childNodes.length > 0;

    // Drop empty group (no router and no navigable children)
    if (!item.router && !hasNavigableChildren) {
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
 * Flattens the navigation tree into a linear list of nodes that have router links.
 *
 * @param {NavTreeNode[]} nodes - The navigation tree nodes to inspect.
 * @returns {NavTreeNode[]} A list of navigable leaf and parent nodes with router links.
 */
function collectNavigableNodes(nodes: NavTreeNode[]): NavTreeNode[] {
  const result: NavTreeNode[] = [];
  for (const node of nodes) {
    if (node.routerLink) {
      result.push(node);
    }
    if (node.children.length > 0) {
      result.push(...collectNavigableNodes(node.children));
    }
  }
  return result;
}

/**
 * Analyzes the active route within the filtered route hierarchy using the provided route matching predicate.
 * Selects at most one candidate as current-route and determines all strict tree ancestors.
 *
 * @param {RouterChildModel} registry - The route definitions map.
 * @param {boolean} isAuthenticated - Whether the current session is authenticated.
 * @param {(path: string) => boolean} isRouteActive - Predicate determining if a route path is currently active.
 * @returns {ActiveRouteAnalysis} The analysis result containing active ID and ancestor IDs.
 */
export function analyzeActiveRoute(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  isRouteActive: (path: string) => boolean,
): ActiveRouteAnalysis {
  const tree = buildNavTree(registry, isAuthenticated);
  const navigableNodes = collectNavigableNodes(tree);

  const candidates = navigableNodes.filter((node) =>
    node.routerLink ? isRouteActive(node.routerLink) : false,
  );

  if (candidates.length === 0) {
    return { activeId: undefined, ancestorIds: new Set<string>() };
  }

  // Select the single most specific matching candidate (deepest path or longest route)
  const activeNode = candidates.reduce((best, curr) => {
    const bestLen = best.routerLink ? best.routerLink.length : 0;
    const currLen = curr.routerLink ? curr.routerLink.length : 0;
    if (currLen > bestLen) {
      return curr;
    }
    if (currLen === bestLen && curr.pathFromRoot.length > best.pathFromRoot.length) {
      return curr;
    }
    return best;
  }, candidates[0]);

  return {
    activeId: activeNode.id,
    ancestorIds: new Set<string>(activeNode.pathFromRoot),
  };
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
): AppNavMenuItem[] {
  const items: AppNavMenuItem[] = [];

  for (const node of nodes) {
    const title = node.item.title || '';
    const label = title
      ? typeof navLabels === 'function'
        ? navLabels(title)
        : (navLabels[title] ?? navLabels[title.replace(/^nav\./, '')] ?? '')
      : '';

    const hasChildren = node.children.length > 0;
    const childItems = hasChildren
      ? convertTreeToMenuItems(
          node.children,
          navLabels,
          activeNodeId,
          ancestorIdSet,
          expandedItemIds,
          onItemSelect,
          onToggleExpand,
        )
      : undefined;

    const isCurrent = activeNodeId !== undefined && node.id === activeNodeId && !!node.routerLink;
    const isAncestor = !isCurrent && ancestorIdSet.has(node.id);

    // Expansion reconciliation: prioritize tracked UI expansion state, fallback to ancestor state
    const expanded = expandedItemIds !== undefined ? expandedItemIds.has(node.id) : isAncestor;

    // Scoped styling classes
    let linkClass =
      'text-color hover:bg-surface-100 dark:hover:bg-surface-800 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors';
    let iconClass = 'text-surface-500 dark:text-surface-400';
    let styleClass = 'app-nav-item';

    if (isCurrent) {
      linkClass =
        'bg-primary text-primary-contrast font-semibold rounded-md shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors';
      iconClass = 'text-primary-contrast';
      styleClass = 'app-nav-item current-route';
    } else if (isAncestor) {
      linkClass =
        'bg-primary-50 text-primary dark:bg-primary-950/40 dark:text-primary-300 font-medium rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 transition-colors';
      iconClass = 'text-primary dark:text-primary-300';
      styleClass = 'app-nav-item ancestor-active';
    }

    const menuItem: AppNavMenuItem = {
      id: node.id,
      label,
      icon: node.item.icon,
      isCurrentRoute: isCurrent,
      isAncestorActive: isAncestor,
      expanded,
      styleClass,
      linkClass,
      iconClass,
      items: childItems,
    };

    if (node.routerLink) {
      menuItem.routerLink = node.routerLink;
      if (node.routerLink === '/') {
        menuItem.routerLinkActiveOptions = { exact: true };
      }
    }

    if ((hasChildren && onToggleExpand) || (node.routerLink && onItemSelect)) {
      menuItem.command = () => {
        if (hasChildren && onToggleExpand) {
          onToggleExpand(node.id);
        }
        if (node.routerLink && onItemSelect) {
          onItemSelect();
        }
      };
    }

    items.push(menuItem);
  }

  return items;
}

/**
 * Recursively builds PrimeNG AppNavMenuItem navigation nodes from a route registry model.
 * Filters items based on navigation visibility (displayInNav) and session authentication state (guestOnly, protected).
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
): AppNavMenuItem[] {
  const tree = buildNavTree(registry, isAuthenticated);

  let activeId: string | undefined;
  let ancestorIds = new Set<string>();

  if (isRouteActive) {
    const analysis = analyzeActiveRoute(registry, isAuthenticated, isRouteActive);
    activeId = analysis.activeId;
    ancestorIds = analysis.ancestorIds;
  }

  const items = convertTreeToMenuItems(
    tree,
    navLabels,
    activeId,
    ancestorIds,
    expandedItemIds,
    onItemSelect,
    onToggleExpand,
  );

  if (isAuthenticated && onLogout) {
    const logoutLabel =
      typeof navLabels === 'function'
        ? navLabels('Logout')
        : (navLabels['Logout'] ?? navLabels['logout'] ?? '');
    items.push({
      id: 'logout',
      label: logoutLabel,
      icon: 'pi pi-sign-out',
      styleClass: 'app-nav-item',
      iconClass: 'text-surface-500 dark:text-surface-400',
      command: () => {
        onLogout();
        onItemSelect?.();
      },
    });
  }

  return items;
}
