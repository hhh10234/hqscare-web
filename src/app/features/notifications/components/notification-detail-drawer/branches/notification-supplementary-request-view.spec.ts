import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { SupplementaryRequestBranchView } from './notification-supplementary-request-view';
import {
  getFieldRowValue,
  queryFieldRow,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type SupplementaryRequestBranch = Extract<
  ResolvedSafeBranch,
  { recordType: 'SupplementaryRequest' }
>;

describe('SupplementaryRequestBranchView', () => {
  let fixture: ComponentFixture<SupplementaryRequestBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(SupplementaryRequestBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed SupplementaryRequest resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: SupplementaryRequestBranch): HTMLElement {
    fixture = TestBed.createComponent(SupplementaryRequestBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders exact reason in field row when populated with non-null text', () => {
    const branch: SupplementaryRequestBranch = {
      recordType: 'SupplementaryRequest',
      recordId: 'req-401',
      status: 'Submitted',
      title: 'Additional Fertilizer Request',
      payload: {
        id: 'req-401',
        requestCode: 'SR-2026-001',
        additionalQuantity: 150,
        memberOrchardId: 'orchard-7',
        status: 'Submitted',
        reason: 'Heavy rainfall washed away initial topsoil fertilizer batch',
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Request Code')).toBe('SR-2026-001');
    expect(getFieldRowValue(root, 'Additional Quantity')).toBe('150');
    expect(getFieldRowValue(root, 'Reason')).toBe(
      'Heavy rainfall washed away initial topsoil fertilizer batch',
    );
  });

  it('omits reason field row entirely when reason is null', () => {
    const branch: SupplementaryRequestBranch = {
      recordType: 'SupplementaryRequest',
      recordId: 'req-402',
      status: 'Approved',
      title: 'Pesticide Resupply',
      payload: {
        id: 'req-402',
        requestCode: 'SR-2026-002',
        additionalQuantity: 25,
        memberOrchardId: 'orchard-8',
        status: 'Approved',
        reason: null,
      },
    };

    const root = createView(branch);

    expect(getFieldRowValue(root, 'Request Code')).toBe('SR-2026-002');
    expect(getFieldRowValue(root, 'Additional Quantity')).toBe('25');
    expect(queryFieldRow(root, 'Reason')).toBeNull();
  });
});
