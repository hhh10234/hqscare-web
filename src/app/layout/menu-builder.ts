import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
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
  /** Whether this item is disabled due to missing route context (e.g. missing orchardId). */
  isMissingContext?: boolean;
  /** Accessible description element ID for missing context screen reader announcement. */
  descId?: string;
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

/**
 * Options for building contextual orchard navigation menu items.
 */
export interface ContextualOrchardMenuOptions {
  /** Validated UUID of the active orchard context, or null/undefined if missing. */
  orchardId?: string | null;
  /** Current role for navigation access checks; only OrchardOwner receives the orchard group. */
  userRole?: string | null;
  /** Scope identifier ('desktop' or 'mobile') for unique aria-describedby DOM IDs. */
  scope?: 'desktop' | 'mobile';
  /** Alternative alias for scope identifier. */
  idScope?: 'desktop' | 'mobile';
  /** Translation dictionary or resolver function for navigation labels. */
  navLabels: Record<string, string> | ((key: string) => string);
  /** Predicate determining if a route path is currently active. */
  isRouteActive?: (path: string) => boolean;
  /** Callback when an item is selected. */
  onItemSelect?: () => void;
  /** Set of expanded item IDs. */
  expandedItemIds?: ReadonlySet<string>;
  /** Callback when group expansion is toggled. */
  onToggleExpand?: (itemId: string) => void;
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
  const nodes: NavTreeNode[] = [];

  for (const [key, item] of Object.entries(registry)) {
    if (
      item.displayInNav === false ||
      (item.guestOnly && isAuthenticated) ||
      (item.protected && (!isAuthenticated || !hasRole(userRole, item.role)))
    ) {
      continue;
    }

    const currentId = parentPath.length > 0 ? `${parentPath[parentPath.length - 1]}.${key}` : key;
    const currentPath = [...parentPath, currentId];
    const childNodes = item.child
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
 * @returns {ActiveRouteAnalysis} The analysis result containing active ID and ancestor IDs.
 */
export function analyzeActiveRoute(
  registry: RouterChildModel,
  isAuthenticated: boolean,
  isRouteActive: (path: string) => boolean,
  userRole?: string | null,
): ActiveRouteAnalysis {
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
 * Cooperative representative group descriptors applied to `ROUTES_REGISTRY` top-level items.
 */
export const COOPERATIVE_NAV_GROUPS = [
  {
    id: 'vietgapGovernance',
    titleKey: 'VietGAP Governance',
    icon: 'pi pi-verified',
    childIds: [
      'cooperativeVarietyLifecycles',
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
    childIds: ['inputCampaigns', 'outputContracts'],
  },
  {
    id: 'catalogManagement',
    titleKey: 'Shared Catalogs',
    icon: 'pi pi-list',
    childIds: ['fruitTypes', 'varieties', 'units', 'inputProducts'],
  },
] as const;

/**
 * Lookup mapping cooperative child route IDs to their parent navigation group ID.
 */
export const COOPERATIVE_CHILD_GROUP_MAP: ReadonlyMap<string, string> = new Map(
  COOPERATIVE_NAV_GROUPS.flatMap((group) => group.childIds.map((childId) => [childId, group.id])),
);

/**
 * Organizes flat `ROUTES_REGISTRY` items into domain groups for `CooperativeRepresentative`.
 *
 * @param {AppNavMenuItem[]} items - Flat converted menu items from `ROUTES_REGISTRY`.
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

  pushDirect('home');
  pushDirect('monitoringCooperative');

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
    'home',
    'monitoringCooperative',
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
 * Static descriptors for the OrchardOwner contextual navigation group.
 */
export const ORCHARD_CHILD_DESCRIPTORS = [
  ['monitoringOwner', 'chart-line'],
  ['monitoringCompare', 'sliders-h'],
  ['monitoringProductionSummary', 'file'],
  ['orchardMap', 'map'],
  ['orchardInventoryItems', 'warehouse'],
  ['orchardLaborCosts', 'wallet'],
  ['orchardOperationalExpenses', 'receipt'],
  ['orchardCostSummary', 'chart-bar'],
  ['orchardMaterialConsumption', 'chart-pie'],
  ['orchardHarvestGrades', 'tags'],
  ['orchardHarvests', 'box'],
  ['orchardSeasonResults', 'chart-line'],
  ['orchardVarietyLifecycles', 'sitemap'],
  ['orchardCropSeasons', 'calendar'],
  ['orchardCareTasks', 'check-square'],
  ['orchardPlants', 'sun'],
  ['orchardInspections', 'search'],
  ['orchardFindings', 'exclamation-triangle'],
] as const;

/**
 * Builds the contextual "Orchard Management" navigation group.
 * Strictly checks that userRole is 'OrchardOwner'; returns undefined for other roles or anonymous users.
 * Renders static links to Monitoring (UC-083/084/086), Orchard Map Workspace (UC-033/034/035), Orchard Inventory (UC-068),
 * Labor Costs (UC-074), Operational Expenses (UC-075), Operational Cost Summary (UC-076),
 * Material Consumption (UC-077), Harvest Grades (UC-078), Harvests (UC-079), Season Results (UC-082), Variety Lifecycles (UC-045/046), Crop Seasons (UC-047/048/087),
 * Care Tasks (UC-051..055), Plants (UC-037..040/043), Field Inspections (UC-063), and Abnormal Findings (UC-064..066)
 * from the route registry.
 *
 * @param {ContextualOrchardMenuOptions} options - Options configuring the contextual menu.
 * @returns {AppNavMenuItem | undefined} The orchard group menu item, or undefined if not OrchardOwner.
 */
export function buildContextualOrchardMenuItems(
  options: ContextualOrchardMenuOptions,
): AppNavMenuItem | undefined {
  if (options.userRole !== 'OrchardOwner') {
    return undefined;
  }

  const nav = options.navLabels;
  const resolve = (key: string): string =>
    typeof nav === 'function' ? nav(key) : (nav[key] ?? key);

  const groupId = 'orchardManagement';
  const navCls = 'app-nav-item';
  let isAncestorActive = false;
  const items: AppNavMenuItem[] = ORCHARD_CHILD_DESCRIPTORS.map(([id, icon]) => {
    const route = ROUTES_REGISTRY[id];
    const isActive = !!options.isRouteActive?.(route.router);
    isAncestorActive ||= isActive;
    return {
      id,
      label: resolve(route.title),
      icon: `pi pi-${icon}`,
      routerLink: route.router,
      isCurrentRoute: isActive,
      isMissingContext: false,
      isChild: true,
      styleClass: isActive ? `${navCls} current-route` : navCls,
      command: () => options.onItemSelect?.(),
    };
  });

  return {
    id: groupId,
    label: resolve('Orchard Management'),
    icon: 'pi pi-map',
    isAncestorActive,
    expanded: options.expandedItemIds ? options.expandedItemIds.has(groupId) : isAncestorActive,
    styleClass: isAncestorActive ? `${navCls} ancestor-active` : navCls,
    items,
    command: () => options.onToggleExpand?.(groupId),
  };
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
 * @param {Omit<ContextualOrchardMenuOptions, 'navLabels' | 'isRouteActive' | 'onItemSelect' | 'expandedItemIds' | 'onToggleExpand'> | undefined} orchardOptions - Current role for all navigation filtering and optional orchard context.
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
  orchardOptions?: Omit<
    ContextualOrchardMenuOptions,
    'navLabels' | 'isRouteActive' | 'onItemSelect' | 'expandedItemIds' | 'onToggleExpand'
  >,
): AppNavMenuItem[] {
  const tree = buildNavTree(registry, isAuthenticated, orchardOptions?.userRole ?? null);
  const analysis = analyzeActiveRouteFromTree(tree, isRouteActive);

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
    orchardOptions?.userRole === 'CooperativeRepresentative' &&
    registry === ROUTES_REGISTRY
      ? buildCooperativeGroupedMenuItems(rawItems, navLabels, expandedItemIds, onToggleExpand)
      : rawItems;

  if (isAuthenticated && orchardOptions?.userRole === 'OrchardOwner') {
    const orchardGroup = buildContextualOrchardMenuItems({
      ...orchardOptions,
      navLabels,
      isRouteActive,
      onItemSelect,
      expandedItemIds,
      onToggleExpand,
    });
    if (orchardGroup) items.push(orchardGroup);
  }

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
