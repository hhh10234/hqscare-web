import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { createExpectedCareBranch } from '@app/testing/notification-safe-fixtures.test-support';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { ExpectedCareBranchView } from './notification-expected-care-view';
import {
  getFieldRowValue,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type ExpectedCareBranch = Extract<ResolvedSafeBranch, { recordType: 'ExpectedCare' }>;

describe('ExpectedCareBranchView', () => {
  let fixture: ComponentFixture<ExpectedCareBranchView> | null = null;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    await setupBranchTestModule(ExpectedCareBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed ExpectedCare resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: ExpectedCareBranch): HTMLElement {
    fixture = TestBed.createComponent(ExpectedCareBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders both inclusive bounds and opens the same pending task with one tab stop', () => {
    const taskId = '11111111-1111-4111-8111-111111111111';
    const root = createView({
      recordType: 'ExpectedCare',
      recordId: 'care-window',
      status: 'Due',
      title: 'Care',
      payload: createExpectedCareBranch('care-window', {
        dueWindowStart: '2026-12-20',
        dueWindowEnd: '2026-12-22',
        occurrenceNumber: 3,
        complianceStatus: 'ExceptionApproved',
        linkedCareTaskId: taskId,
        linkedCareTaskStatus: 'PendingScheduling',
      }),
    });
    expect(root.textContent).toContain('20/12/2026 – 22/12/2026');
    expect(root.textContent).toContain('Both due-window dates are included.');
    expect(root.textContent).toContain('Care exception approved, not verified');
    expect(root.textContent).toContain(
      'This task has no execution date. Arrange the existing task.',
    );
    expect(root.textContent).not.toContain('season-101');
    expect(root.textContent).not.toContain('PendingScheduling');
    const link = root.querySelector<HTMLAnchorElement>('a.data-obligation-task-link');
    expect(link?.getAttribute('href')).toBe(
      ROUTE_LINKS.orchardCareTaskDetail.router.replace(':id', taskId),
    );
    expect(link?.textContent).toContain('Arrange existing care task');
    expect(link?.tabIndex).toBe(0);
    expect(
      [...root.querySelectorAll<HTMLElement>('a, button, [tabindex]')].filter(
        (el) => el.tabIndex >= 0,
      ),
    ).toHaveLength(1);
  });

  it.each([
    { id: null, status: 'PendingScheduling' },
    { id: 'invalid', status: 'PendingScheduling' },
    { id: '11111111-1111-4111-8111-111111111111', status: 'Cancelled' },
  ])('does not offer navigation for unavailable linked task %j', ({ id, status }) => {
    const root = createView({
      recordType: 'ExpectedCare',
      recordId: 'care-window',
      status: 'Due',
      title: 'Care',
      payload: createExpectedCareBranch('care-window', {
        linkedCareTaskId: id,
        linkedCareTaskStatus: status,
      }),
    });
    expect(root.querySelector('a')).toBeNull();
    expect(root.textContent).not.toContain('Arrange existing care task');
  });

  it('renders exact stageName in field row when populated with non-null value', () => {
    const branch: ExpectedCareBranch = {
      recordType: 'ExpectedCare',
      recordId: 'care-201',
      status: 'Scheduled',
      title: 'Pruning Apple Trees',
      payload: {
        id: 'care-201',
        complianceStatus: 'Planned',
        dueWindowStart: '2026-11-30',
        dueWindowEnd: '2026-12-02',
        enforcementLevel: 'Mandatory',
        occurrenceNumber: 1,
        linkedCareTaskId: null,
        linkedCareTaskStatus: null,
        careType: 'Pruning',
        cropSeasonId: 'season-1',
        expectedDate: '2026-12-01',
        stageName: 'Fruit Set Stage',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Care Type')).toBe('Pruning');
    expect(getFieldRowValue(root, 'Stage')).toBe('Fruit Set Stage');
    expect(getFieldRowValue(root, 'Expected Date')).toBe('01/12/2026');
  });

  it('renders fallback dash in stage field row when stageName is null', () => {
    const branch: ExpectedCareBranch = {
      recordType: 'ExpectedCare',
      recordId: 'care-202',
      status: 'Pending',
      title: 'Pest Inspection',
      payload: {
        id: 'care-202',
        complianceStatus: 'Planned',
        dueWindowStart: '2026-12-14',
        dueWindowEnd: '2026-12-16',
        enforcementLevel: 'Mandatory',
        occurrenceNumber: 1,
        linkedCareTaskId: null,
        linkedCareTaskStatus: null,
        careType: 'PestInspection',
        cropSeasonId: 'season-2',
        expectedDate: '2026-12-15T00:00:00Z',
        stageName: null,
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Stage')).toBe('—');
    expect(getFieldRowValue(root, 'Care Type')).toBe('PestInspection');
    expect(getFieldRowValue(root, 'Expected Date')).toBe('15/12/2026');
  });
});
