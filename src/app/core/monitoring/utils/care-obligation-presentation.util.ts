import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';

/**
 * Presents server compliance facts without treating an unknown state as verified.
 * @param status - Compliance status returned by the server.
 * @returns {string} Translation key with a neutral fallback.
 */
export function careObligationStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'Planned':
      return 'Care obligation planned';
    case 'TaskScheduled':
      return 'Care task scheduled';
    case 'InProgress':
      return 'Care obligation in progress';
    case 'Verified':
      return 'Care obligation verified';
    case 'ExceptionPending':
      return 'Care exception awaiting review';
    case 'ExceptionApproved':
      return 'Care exception approved, not verified';
    default:
      return 'Care obligation status unavailable';
  }
}

/**
 * Names the required level without exposing an unknown wire value.
 * @param level - Enforcement level returned by the server.
 * @returns {string} Translation key for the level or its absence.
 */
export function careObligationLevelLabel(level: string | null | undefined): string {
  return level === 'Mandatory' || level === 'Recommended' || level === 'Advisory'
    ? level
    : 'Care requirement level unavailable';
}

/**
 * Links only a valid existing task with a recognized, non-cancelled state.
 * Authorization and scheduling permission remain the destination workflow's responsibility.
 * @param id - Exact task identifier linked by the server to this occurrence.
 * @param status - Linked task status returned by the server.
 * @returns {string | null} Registered owner route, or no action for unsafe/missing context.
 */
export function careObligationTaskRoute(
  id: string | null | undefined,
  status: string | null | undefined,
): string | null {
  if (
    !isValidUuid(id) ||
    id !== id.trim() ||
    id === '00000000-0000-0000-0000-000000000000' ||
    !status ||
    !['PendingScheduling', 'Scheduled', 'InProgress', 'Completed', 'Verified'].includes(status)
  )
    return null;
  return ROUTE_LINKS.orchardCareTaskDetail.router.replace(':id', encodeURIComponent(id));
}

/**
 * Distinguishes arranging the existing undated task from opening a scheduled task.
 * @param status - Linked task status returned by the server.
 * @returns {string} Translation key for an action shown only with a valid task route.
 */
export function careObligationTaskAction(status: string | null | undefined): string {
  return status === 'PendingScheduling' ? 'Arrange existing care task' : 'Open care task';
}
