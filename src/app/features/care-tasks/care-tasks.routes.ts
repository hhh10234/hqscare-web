import { ActivatedRouteSnapshot, Route } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { dirtyNavigationGuard } from '@core/routing/dirty-navigation.guard';
import { excludeRetiredFormId } from '@core/routing/retired-form-id.guard';
import { routeFor } from '@core/routing/route-for';
import { queryValue } from '@core/orchard-context/utils/orchard-list-query.util';

/**
 * Rechecks the list's guards when the URL switches views or its route segments change.
 * @param current - The active care task list route.
 * @param next - The requested care task list route.
 * @returns {boolean} Whether the change can replace the active view or route parameters.
 */
function shouldCheckCareTaskListGuards(
  current: ActivatedRouteSnapshot,
  next: ActivatedRouteSnapshot,
): boolean {
  const wasTimeline = queryValue(current.queryParamMap, 'view') === 'timeline';
  const isTimeline = queryValue(next.queryParamMap, 'view') === 'timeline';
  const currentSegments = current.parent?.url ?? current.url;
  const nextSegments = next.parent?.url ?? next.url;
  return (
    wasTimeline !== isTimeline ||
    currentSegments.length !== nextSegments.length ||
    currentSegments.some((segment, index) => {
      const nextSegment = nextSegments[index];
      const keys = segment.parameterMap.keys;
      return (
        segment.path !== nextSegment.path ||
        keys.length !== nextSegment.parameterMap.keys.length ||
        keys.some((key) => segment.parameterMap.get(key) !== nextSegment.parameterMap.get(key))
      );
    })
  );
}

export const CARE_TASKS_ROUTE: Route = {
  path: ROUTE_LINKS.orchardCareTasks.path,
  children: [
    {
      ...routeFor(ROUTE_LINKS.orchardCareTasks, {
        index: true,
        loadComponent: () => import('./care-task-list').then((m) => m.CareTaskList),
        canDeactivate: [dirtyNavigationGuard],
      }),
      runGuardsAndResolvers: shouldCheckCareTaskListGuards,
    },
    {
      ...routeFor(ROUTE_LINKS.orchardCareTaskDetail, {
        loadComponent: () => import('./detail/care-task-detail').then((m) => m.CareTaskDetail),
        canDeactivate: [dirtyNavigationGuard],
      }),
      canMatch: [excludeRetiredFormId('create')],
    },
  ],
};
