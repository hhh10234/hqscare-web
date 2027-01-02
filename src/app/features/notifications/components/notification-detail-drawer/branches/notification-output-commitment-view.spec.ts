import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { OutputCommitmentBranchView } from './notification-output-commitment-view';
import {
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

describe('OutputCommitmentBranchView', () => {
  let fixture: ComponentFixture<OutputCommitmentBranchView> | null = null;
  beforeEach(async () => {
    await setupBranchTestModule(OutputCommitmentBranchView);
  });
  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  it.each([
    ['Active', null, '[data-commitment-active]'],
    ['Withdrawn', '2026-12-22T08:00:00Z', '[data-commitment-withdrawn]'],
    ['FutureStatus', null, null],
    ['Active', '2026-12-22T08:00:00Z', null],
  ])(
    'renders %s read-only without leaking identifiers or inventing units',
    (status, deletedAt, selector) => {
      const branch: Extract<ResolvedSafeBranch, { recordType: 'OutputCommitment' }> = {
        recordType: 'OutputCommitment',
        recordId: 'private-id',
        title: 'Output commitment',
        status,
        payload: {
          id: 'private-id',
          memberOrchardId: 'private-orchard',
          supplyRequestItemId: 'private-request',
          contractItemId: 'private-item',
          unitId: 'private-unit',
          committedQuantity: 0,
          commitmentDate: '2026-12-20',
          deletedAt,
        },
      };
      fixture = TestBed.createComponent(OutputCommitmentBranchView);
      fixture.componentRef.setInput('branch', branch);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.textContent).toContain('Committed quantity: 0');
      expect(root.textContent).toContain('20/12/2026');
      expect(root.textContent).toContain('Quantity unit is not provided in this detail.');
      expect(root.textContent).not.toMatch(/private-|\bkg\b|FutureStatus/);
      expect(root.querySelector('button, a, input')).toBeNull();
      if (selector) expect(root.querySelector(selector)).not.toBeNull();
      else expect(root.textContent).toContain('Commitment status unavailable');
      if (status === 'Withdrawn') {
        expect(root.querySelector('[data-commitment-active]')).toBeNull();
        expect(root.textContent).toContain('22/12/2026');
      }
    },
  );
});
