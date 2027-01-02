import { describe, expect, it } from 'vitest';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import {
  careObligationStatusLabel,
  careObligationLevelLabel,
  careObligationTaskRoute,
  careObligationTaskAction,
} from './care-obligation-presentation.util';

const TASK_ID = '11111111-1111-4111-8111-111111111111';

describe('care obligation presentation', () => {
  it('keeps approved exceptions distinct from verified work and unknown states neutral', () => {
    expect(careObligationStatusLabel('Verified')).toBe('Care obligation verified');
    expect(careObligationStatusLabel('ExceptionApproved')).toBe(
      'Care exception approved, not verified',
    );
    expect(careObligationStatusLabel('FutureStatus')).toBe('Care obligation status unavailable');
    expect(careObligationStatusLabel(null)).toBe('Care obligation status unavailable');
    expect(careObligationLevelLabel('Mandatory')).toBe('Mandatory');
    expect(careObligationLevelLabel('FutureLevel')).toBe('Care requirement level unavailable');
  });

  it('uses the exact linked UUID and preserves existing scheduling navigation', () => {
    expect(careObligationTaskRoute(TASK_ID, 'PendingScheduling')).toBe(
      ROUTE_LINKS.orchardCareTaskDetail.router.replace(':id', TASK_ID),
    );
    expect(careObligationTaskAction('PendingScheduling')).toBe('Arrange existing care task');
    for (const status of ['Scheduled', 'InProgress', 'Completed', 'Verified']) {
      expect(careObligationTaskRoute(TASK_ID, status)).toBe(
        ROUTE_LINKS.orchardCareTaskDetail.router.replace(':id', TASK_ID),
      );
      expect(careObligationTaskAction(status)).toBe('Open care task');
    }
  });

  it('does not link missing, malformed or cancelled tasks or unknown task states', () => {
    for (const id of [null, undefined, '', 'not-a-uuid', '00000000-0000-0000-0000-000000000000']) {
      expect(careObligationTaskRoute(id, 'PendingScheduling')).toBeNull();
    }
    for (const status of [null, undefined, '', 'Cancelled', 'FutureStatus']) {
      expect(careObligationTaskRoute(TASK_ID, status)).toBeNull();
    }
  });
});
