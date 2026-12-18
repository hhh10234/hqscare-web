import { inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import {
  WORKER_PORTAL_DEFAULT_PAGE_SIZE,
  WORKER_PORTAL_PAGING_MAX_OFFSET,
} from '../constants/worker-portal.constants';

export const WORKER_LIST_REGIONS = [
  'Resource',
  'Plant',
  'Progress',
  'CurrentPhoto',
  'History',
] as const;
export type WorkerListRegion = (typeof WORKER_LIST_REGIONS)[number];

/**
 * Connects workspace pagination to the public portal route.
 * @returns A writer that reports whether the current panel is inside a routed workspace.
 */
export function injectWorkerPageNavigation(): (
  region: WorkerListRegion,
  event: PageChangeEvent,
) => boolean {
  const router = inject(Router, { optional: true });
  const route = inject(ActivatedRoute, { optional: true });
  if (!router || !route || route === router.routerState.root) return () => false;

  return (region, event) => {
    const size = WORKER_PORTAL_DEFAULT_PAGE_SIZE;
    if (
      event.pageSize !== size ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex * size > WORKER_PORTAL_PAGING_MAX_OFFSET
    )
      return true;
    void router.navigate([], {
      relativeTo: route,
      queryParamsHandling: 'merge',
      queryParams: {
        [region + 'PageNumber']: event.pageIndex + 1,
        [region + 'PageSize']: size,
        token: null,
        invitationToken: null,
      },
    });
    return true;
  };
}
