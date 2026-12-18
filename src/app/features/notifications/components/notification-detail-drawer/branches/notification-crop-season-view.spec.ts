import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ResolvedSafeBranch } from '@app/features/notifications/models/notification-safe-branch.model';
import { CropSeasonBranchView } from './notification-crop-season-view';
import {
  getFieldRowValue,
  queryFieldRow,
  queryFinancialWarningContainer,
  querySectionHeading,
  setupBranchTestModule,
  teardownBranchTestBed,
} from './testing/notification-branch-view.test-support';

type CropSeasonBranch = Extract<ResolvedSafeBranch, { recordType: 'CropSeason' }>;

describe('CropSeasonBranchView', () => {
  let fixture: ComponentFixture<CropSeasonBranchView> | null = null;

  beforeEach(async () => {
    await setupBranchTestModule(CropSeasonBranchView);
  });

  afterEach(() => {
    teardownBranchTestBed(fixture);
    fixture = null;
  });

  /**
   * Helper to create the component under test and bind input before first change detection.
   *
   * @param branch - Typed CropSeason resolved branch payload.
   * @returns {HTMLElement} Native root element of the rendered view.
   */
  function createView(branch: CropSeasonBranch): HTMLElement {
    fixture = TestBed.createComponent(CropSeasonBranchView);
    fixture.componentRef.setInput('branch', branch);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  describe('Zone Fallback and Numeric Zero Preservation', () => {
    it('renders exact zone name and preserves numeric zeros in recorded metrics', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-701',
        status: 'Active',
        title: 'Durian Season 2026',
        payload: {
          id: 'season-701',
          seasonName: 'Durian Season 2026',
          zoneId: 'zone-1',
          zoneName: 'North Zone A',
          startDate: '2026-03-01',
          endDate: '2026-09-30',
          status: 'Active',
          totalRecordedLaborCost: 0,
          totalVerifiedConsumableCost: 0,
          totalDirectExpenses: 0,
          totalActualYieldKg: 0,
        },
      };

      const root = createView(branch);

      expect(getFieldRowValue(root, 'Season Name')).toBe('Durian Season 2026');
      expect(getFieldRowValue(root, 'Zone')).toBe('North Zone A');
      expect(getFieldRowValue(root, 'Start Date')).toBe('01/03/2026');
      expect(getFieldRowValue(root, 'End Date')).toBe('30/09/2026');
      expect(getFieldRowValue(root, 'Recorded Labor Cost')).toBe('0');
      expect(getFieldRowValue(root, 'Verified Consumable Cost')).toBe('0');
      expect(getFieldRowValue(root, 'Direct Expenses')).toBe('0');
      expect(getFieldRowValue(root, 'Actual Yield')).toBe('0 kg');
    });

    it('renders fallback dash in zone field row when zoneName is null', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-702',
        status: 'Active',
        title: 'Unassigned Zone Season',
        payload: {
          id: 'season-702',
          seasonName: 'Unassigned Zone Season',
          zoneId: 'zone-none',
          zoneName: null,
          startDate: '2026-04-01',
          endDate: '2026-10-31',
          status: 'Active',
        },
      };

      const root = createView(branch);

      expect(getFieldRowValue(root, 'Zone')).toBe('—');
    });
  });

  describe('Estimated Financial Metrics Section', () => {
    it('hides estimated metrics section when both operational cost and margin are null or undefined', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-703',
        status: 'Active',
        title: 'No Estimates Season',
        payload: {
          id: 'season-703',
          seasonName: 'No Estimates Season',
          zoneId: 'zone-1',
          zoneName: 'South Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          estimatedOperationalCost: null,
          estimatedMargin: null,
        },
      };

      const root = createView(branch);

      expect(querySectionHeading(root, 'Estimated Financial Metrics')).toBeNull();
      expect(queryFieldRow(root, 'Estimated Operational Cost')).toBeNull();
      expect(queryFieldRow(root, 'Estimated Margin')).toBeNull();
    });

    it('renders estimated metrics with only operational cost present (preserving 0) while margin is null', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-704',
        status: 'Active',
        title: 'Operational Cost Only Season',
        payload: {
          id: 'season-704',
          seasonName: 'Operational Cost Only Season',
          zoneId: 'zone-1',
          zoneName: 'East Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          estimatedOperationalCost: 0,
          estimatedMargin: null,
        },
      };

      const root = createView(branch);

      expect(querySectionHeading(root, 'Estimated Financial Metrics')).not.toBeNull();
      expect(getFieldRowValue(root, 'Estimated Operational Cost')).toBe('0');
      expect(queryFieldRow(root, 'Estimated Margin')).toBeNull();
    });

    it('renders estimated metrics with only margin present (preserving 0) while operational cost is undefined', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-705',
        status: 'Active',
        title: 'Margin Only Season',
        payload: {
          id: 'season-705',
          seasonName: 'Margin Only Season',
          zoneId: 'zone-1',
          zoneName: 'West Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          estimatedMargin: 0,
        },
      };

      const root = createView(branch);

      expect(querySectionHeading(root, 'Estimated Financial Metrics')).not.toBeNull();
      expect(getFieldRowValue(root, 'Estimated Margin')).toBe('0');
      expect(queryFieldRow(root, 'Estimated Operational Cost')).toBeNull();
    });

    it('renders both estimated metrics when both are populated with positive values', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-706',
        status: 'Active',
        title: 'Full Estimates Season',
        payload: {
          id: 'season-706',
          seasonName: 'Full Estimates Season',
          zoneId: 'zone-1',
          zoneName: 'Central Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          estimatedOperationalCost: 22000000,
          estimatedMargin: 15000000,
        },
      };

      const root = createView(branch);

      expect(querySectionHeading(root, 'Estimated Financial Metrics')).not.toBeNull();
      expect(getFieldRowValue(root, 'Estimated Operational Cost')).toBe('22.000.000');
      expect(getFieldRowValue(root, 'Estimated Margin')).toBe('15.000.000');
    });
  });

  describe('Financial Warnings Section', () => {
    it('omits financial warning container when neither warning flag is active', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-707',
        status: 'Active',
        title: 'Safe Financial Season',
        payload: {
          id: 'season-707',
          seasonName: 'Safe Financial Season',
          zoneId: 'zone-1',
          zoneName: 'Clean Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
        },
      };

      const root = createView(branch);

      expect(queryFinancialWarningContainer(root)).toBeNull();
    });

    it('renders complete financial warning box with cost attribution status, unrecorded labor count, and unknown cost', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-708',
        status: 'Active',
        title: 'Full Warning Season',
        payload: {
          id: 'season-708',
          seasonName: 'Full Warning Season',
          zoneId: 'zone-1',
          zoneName: 'Warning Zone',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          hasUnknownCost: true,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTasksCount: 2,
          costAttributionStatus: 'Partial',
        },
      };

      const root = createView(branch);

      const warningContainer = queryFinancialWarningContainer(root);
      expect(warningContainer).not.toBeNull();

      const warningText = warningContainer?.textContent ?? '';
      expect(warningText).toContain('Financial Warning');
      expect(warningText.replace(/\s+/g, ' ')).toContain('Cost attribution status: Partial');
      expect(warningText).toContain('2 tasks with unrecorded labor cost');
      expect(warningText).toContain('Has unknown cost');
    });

    it('renders financial warning with only hasUnknownCost active, omitting attribution status and labor count', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-709',
        status: 'Active',
        title: 'Unknown Cost Only Season',
        payload: {
          id: 'season-709',
          seasonName: 'Unknown Cost Only Season',
          zoneId: 'zone-1',
          zoneName: 'Zone Beta',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          hasUnknownCost: true,
          hasUnrecordedLaborCost: false,
          costAttributionStatus: null,
        },
      };

      const root = createView(branch);

      const warningContainer = queryFinancialWarningContainer(root);
      expect(warningContainer).not.toBeNull();

      const warningText = warningContainer?.textContent ?? '';
      expect(warningText).toContain('Has unknown cost');
      expect(warningText).not.toContain('Cost attribution status');
      expect(warningText).not.toContain('tasks with unrecorded labor cost');
    });

    it('renders financial warning with unrecorded labor count equal to zero', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-710',
        status: 'Active',
        title: 'Zero Unrecorded Labor Season',
        payload: {
          id: 'season-710',
          seasonName: 'Zero Unrecorded Labor Season',
          zoneId: 'zone-1',
          zoneName: 'Zone Gamma',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          hasUnknownCost: false,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTasksCount: 0,
        },
      };

      const root = createView(branch);

      const warningContainer = queryFinancialWarningContainer(root);
      expect(warningContainer).not.toBeNull();

      const warningText = warningContainer?.textContent ?? '';
      expect(warningText).toContain('0 tasks with unrecorded labor cost');
      expect(warningText).not.toContain('Has unknown cost');
    });

    it('omits unrecorded labor count subrow when hasUnrecordedLaborCost is true but unrecordedLaborTasksCount is undefined', () => {
      const branch: CropSeasonBranch = {
        recordType: 'CropSeason',
        recordId: 'season-711',
        status: 'Active',
        title: 'Undefined Count Warning Season',
        payload: {
          id: 'season-711',
          seasonName: 'Undefined Count Warning Season',
          zoneId: 'zone-1',
          zoneName: 'Zone Delta',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          status: 'Active',
          hasUnknownCost: true,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTasksCount: undefined,
        },
      };

      const root = createView(branch);

      const warningContainer = queryFinancialWarningContainer(root);
      expect(warningContainer).not.toBeNull();

      const warningText = warningContainer?.textContent ?? '';
      expect(warningText).toContain('Has unknown cost');
      expect(warningText).not.toContain('tasks with unrecorded labor cost');
    });
  });
});
