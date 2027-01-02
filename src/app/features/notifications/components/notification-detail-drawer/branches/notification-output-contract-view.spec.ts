import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SafeOutputContractDetailResponse } from '@api/models';
import { createOutputContractBranch } from '@app/features/notifications/utils/testing/notification-output-contract.test-support';
import { OutputContractBranchView } from './notification-output-contract-view';
import {
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

describe('OutputContractBranchView per-item progress', () => {
  let fixture: ComponentFixture<OutputContractBranchView> | null = null;
  beforeEach(async () => {
    await setupBranchTestModule(OutputContractBranchView);
  });
  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /** Renders only the server-authorized contract projection.
   * @param payload - Generated contract payload with authoritative counters.
   * @returns Rendered branch root.
   */
  function render(payload: SafeOutputContractDetailResponse): HTMLElement {
    fixture = TestBed.createComponent(OutputContractBranchView);
    fixture.componentRef.setInput('branch', {
      recordType: 'OutputContract',
      recordId: payload.id,
      title: 'Contract',
      status: payload.status,
      payload,
    });
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('keeps surplus boxes separate from a shortfall in kilograms and preserves item requirements', () => {
    const root = render(createOutputContractBranch('contract-1'));
    expect(
      root.querySelector('[data-contract-item-count]')?.textContent?.replace(/\s+/g, ' '),
    ).toContain('1/2');
    const rows = root.querySelectorAll('[data-contract-progress-item]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('VietGAP');
    expect(rows[0].textContent).not.toContain('Grade:');
    expect(rows[0].textContent).toContain('kg');
    expect(rows[0].textContent).not.toContain('thùng');
    expect(rows[0].textContent).toContain('30/06/2026');
    expect(rows[1].textContent).toContain('Sealed boxes');
    expect(rows[1].textContent).not.toContain('Grade:');
    expect(rows[1].textContent).toContain('thùng');
    expect(rows[1].textContent).toMatch(/Shortfall quantity:\s*0/);
    expect(root.textContent).toContain(
      'Sufficient quantity does not mean the contract can be completed.',
    );
    expect(root.querySelector('button, a')).toBeNull();
    expect(root.querySelector('[data-contract-preview]')).toBeNull();
  });

  it('labels twenty rows as a preview and uses backend counters for the full twenty-one-item contract', () => {
    const payload = createOutputContractBranch('contract-preview');
    const item = payload.progress.items[0];
    payload.progress = {
      totalItemsCount: 21,
      fulfilledItemsCount: 7,
      items: Array.from({ length: 20 }, (_, index) => ({
        ...item,
        contractItemId: `item-${index}`,
      })),
    };
    const root = render(payload);
    expect(root.querySelectorAll('[data-contract-progress-item]').length).toBe(20);
    expect(root.querySelector('[data-contract-preview]')).not.toBeNull();
    expect(
      root.querySelector('[data-contract-item-count]')?.textContent?.replace(/\s+/g, ' '),
    ).toContain('7/21');
  });

  it('preserves an authoritative zero without inventing progress or rows', () => {
    const root = render(
      createOutputContractBranch('empty', {
        progress: { totalItemsCount: 0, fulfilledItemsCount: 0, items: [] },
      }),
    );
    expect(
      root.querySelector('[data-contract-item-count]')?.textContent?.replace(/\s+/g, ' '),
    ).toContain('0/0');
    expect(root.querySelectorAll('[data-contract-progress-item]').length).toBe(0);
    expect(root.querySelector('[data-contract-preview]')).toBeNull();
    expect(root.querySelector('button, a')).toBeNull();
  });
});
