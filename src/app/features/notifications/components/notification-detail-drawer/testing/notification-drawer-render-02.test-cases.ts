import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import {
  createCareTaskBranch,
  createExpectedCareBranch,
} from '@app/testing/notification-safe-fixtures.test-support';
import { LanguageService } from '@core/i18n/language.service';
import type { DrawerTestContext } from './notification-drawer.test-support';

/**
 * Registers safe branch projection, B2 privacy enforcement, and locale formatting test cases.
 *
 * @param getContext - Lazy accessor returning the active DrawerTestContext.
 */
export function registerDrawerProjectionTests(getContext: () => DrawerTestContext): void {
  describe('9 Safe Branches and B2 Privacy Projection', () => {
    it('renders CareTask branch with DateOnly executionDate', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-1');
      host.safeDetail.set({
        recordType: 'CareTask',
        recordId: 'task-1',
        status: 'Completed',
        title: 'Weeding Apple Trees',
        payload: createCareTaskBranch('task-1', {
          taskName: 'Weeding Apple Trees',
          executionDate: '2026-11-09T08:00:00Z',
          priority: 'High',
          status: 'Completed',
          materialsCount: 3,
          totalLaborCost: 450000,
        }),
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Weeding Apple Trees');
      expect(text).toContain('High');
      expect(text).toContain('09/11/2026');
      expect(text).toContain('450.000');
    });

    it('renders CropSeason branch with DateOnly and recorded vs estimated financial distinctions', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-2');
      host.safeDetail.set({
        recordType: 'CropSeason',
        recordId: 'season-1',
        status: 'Active',
        title: 'Durian Season 2026',
        payload: {
          id: 'season-1',
          seasonName: 'Durian Season 2026',
          zoneId: 'zone-1',
          zoneName: 'North Zone',
          startDate: '2026-03-01',
          endDate: '2026-09-30',
          status: 'Active',
          totalRecordedLaborCost: 12000000,
          totalVerifiedConsumableCost: 8500000,
          totalDirectExpenses: 20500000,
          totalActualYieldKg: 4500,
          estimatedOperationalCost: 22000000,
          estimatedMargin: 15000000,
          hasUnknownCost: true,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTasksCount: 2,
          costAttributionStatus: 'Partial',
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Durian Season 2026');
      expect(text).toContain('North Zone');
      expect(text).toContain('01/03/2026');
      expect(text).toContain('30/09/2026');
      expect(text).toContain('12.000.000');
      expect(text).toContain('8.500.000');
      expect(text).toContain('20.500.000');
      expect(text).toContain('4.500 kg');
      expect(text).toContain('22.000.000');
      expect(text).toContain('15.000.000');
      expect(text).toContain('Financial Warning');
      expect(text).toContain('Partial');
      expect(text).toContain('2 tasks with unrecorded labor cost');
    });

    it('renders CropSeason with optional estimated metrics absent', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-2-b');
      host.safeDetail.set({
        recordType: 'CropSeason',
        recordId: 'season-2',
        status: 'Active',
        title: 'Durian Season 2026',
        payload: {
          id: 'season-2',
          seasonName: 'Durian Season 2026',
          zoneId: 'zone-1',
          zoneName: null,
          startDate: '2026-03-01',
          endDate: null,
          status: 'Active',
          totalRecordedLaborCost: 0,
          totalVerifiedConsumableCost: 0,
          totalDirectExpenses: 0,
          totalActualYieldKg: 0,
          estimatedOperationalCost: null,
          estimatedMargin: null,
          hasUnknownCost: false,
          hasUnrecordedLaborCost: false,
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Durian Season 2026');
      expect(text).toContain('—');
      expect(text).toContain('0 kg');
      expect(text).not.toContain('Estimated Financial Metrics');
      expect(text).not.toContain('Financial Warning');
    });

    it('renders ExpectedCare branch with DateOnly expectedDate', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-3');
      host.safeDetail.set({
        recordType: 'ExpectedCare',
        recordId: 'care-1',
        status: 'Pending',
        title: 'Watering Plan',
        payload: {
          id: 'care-1',
          complianceStatus: 'Planned',
          dueWindowStart: '2026-11-14',
          dueWindowEnd: '2026-11-16',
          enforcementLevel: 'Mandatory',
          occurrenceNumber: 1,
          linkedCareTaskId: null,
          linkedCareTaskStatus: null,
          careType: 'Watering',
          cropSeasonId: 'season-1',
          expectedDate: '2026-11-15',
          stageName: 'Flowering',
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Watering');
      expect(text).toContain('Flowering');
      expect(text).toContain('15/11/2026');
    });

    it('uses authoritative ExpectedCare compliance in the parent header without leaking outer enums', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-obligation-header');
      host.safeDetail.set({
        recordType: 'ExpectedCare',
        recordId: 'care-header',
        status: 'UnknownOuterStatus',
        title: 'Existing care obligation',
        payload: createExpectedCareBranch('care-header', {
          complianceStatus: 'ExceptionApproved',
        }),
      });
      fixture.detectChanges();

      const title = Array.from(document.querySelectorAll('h3')).find(
        (heading) => heading.textContent?.trim() === 'Existing care obligation',
      );
      const header = title?.parentElement;
      expect(header?.textContent).toContain('Care exception approved, not verified');
      expect(header?.textContent).not.toContain('UnknownOuterStatus');
      expect(header?.textContent).not.toContain('Care obligation verified');
    });

    it('renders Finding branch with DateOnly observationDate', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-4');
      host.safeDetail.set({
        recordType: 'Finding',
        recordId: 'find-1',
        status: 'Open',
        title: 'Aphid Infestation',
        payload: {
          id: 'find-1',
          description: 'Aphids observed on leaves',
          affectedScope: 'Zone 1 Row 2',
          observationDate: '2026-11-09',
          status: 'Open',
          notes: 'Spraying required',
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Aphids observed on leaves');
      expect(text).toContain('Zone 1 Row 2');
      expect(text).toContain('09/11/2026');
      expect(text).toContain('Spraying required');
    });

    it('renders InputCampaign branch with DateOnly and all 6 distinct quantities per material', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-5');
      host.safeDetail.set({
        recordType: 'InputCampaign',
        recordId: 'camp-1',
        status: 'Active',
        title: 'Spring Fertilizer Campaign',
        payload: {
          id: 'camp-1',
          campaignName: 'Spring Fertilizer Campaign',
          itemsCount: 2,
          startDate: '2026-02-01',
          endDate: '2026-03-01',
          status: 'Active',
          items: [
            {
              campaignItemId: 'item-1',
              productName: 'Organic Compost',
              unitName: 'bag',
              requestedQuantity: 100,
              allocatedQuantity: 80,
              purchasedQuantity: 80,
              supplierReceivedQuantity: 80,
              handedOverQuantity: 70,
              confirmedReceivedQuantity: 70,
            },
            {
              campaignItemId: 'item-2',
              productName: 'NPK Fertilizer',
              unitName: 'kg',
              requestedQuantity: 500,
              allocatedQuantity: 500,
              purchasedQuantity: 450,
              supplierReceivedQuantity: 450,
              handedOverQuantity: 400,
              confirmedReceivedQuantity: 400,
            },
          ],
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Spring Fertilizer Campaign');
      expect(text).toContain('01/02/2026');
      expect(text).toContain('01/03/2026');
      expect(text).toContain('Organic Compost (bag)');
      expect(text).toContain('NPK Fertilizer (kg)');
      expect(text).toContain('Requested');
      expect(text).toContain('Allocated');
      expect(text).toContain('Purchased');
      expect(text).toContain('Supplier Received');
      expect(text).toContain('Handed Over');
      expect(text).toContain('Confirmed Received');
      expect(text).toContain('100');
      expect(text).toContain('500');
    });

    it('renders InventoryItem branch with reservedQuantity and null placeholder', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-6');
      host.safeDetail.set({
        recordType: 'InventoryItem',
        recordId: 'inv-1',
        status: 'Available',
        title: 'NPK 16-16-8',
        payload: {
          id: 'inv-1',
          itemName: 'NPK 16-16-8',
          itemType: 'Fertilizer',
          availableQuantity: 500,
          onHandQuantity: 600,
          reservedQuantity: 100,
          unitName: 'kg',
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('NPK 16-16-8');
      expect(text).toContain('500 kg');
      expect(text).toContain('600 kg');
      expect(text).toContain('100 kg');
    });

    it('renders InventoryItem with null unitName showing neutral placeholder', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-6-b');
      host.safeDetail.set({
        recordType: 'InventoryItem',
        recordId: 'inv-2',
        status: 'Available',
        title: 'Pruning Shears',
        payload: {
          id: 'inv-2',
          itemName: 'Pruning Shears',
          itemType: 'Tool',
          availableQuantity: 5,
          onHandQuantity: 5,
          reservedQuantity: 0,
          unitName: null,
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Pruning Shears');
      expect(text).toContain('5 —');
      expect(text).toContain('0 —');
    });

    it('renders contract metadata and authoritative item counts without private or aggregate fields', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-7');
      host.safeDetail.set({
        recordType: 'OutputContract',
        recordId: 'contract-1',
        status: 'Signed',
        title: 'Contract CTR-2026-001',
        payload: {
          id: 'contract-1',
          contractCode: 'CTR-2026-001',
          deliveryDeadline: '2026-12-31',
          status: 'Signed',
          progress: { totalItemsCount: 2, fulfilledItemsCount: 1, items: [] },
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('contract-1');
      expect(text).toContain('CTR-2026-001');
      expect(text).toContain('Signed');
      expect(text).toContain('31/12/2026');

      // Privacy checks: no composite quantities, buyerName, or validUntil in DOM
      expect(text).not.toContain('totalQuantity');
      expect(text).not.toContain('acceptedQuantity');
      expect(text).not.toContain('buyerName');
      expect(text).not.toContain('validUntil');
      expect(document.body.querySelector('[data-contract-item-count]')?.textContent).toMatch(
        /1\/2/,
      );
      expect(document.body.querySelector('[data-contract-preview]')).not.toBeNull();
      expect(document.body.querySelector('a[href*="contract-1"]')).toBeNull();
    });

    it('renders SeasonProductionSummary branch', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-8');
      host.safeDetail.set({
        recordType: 'SeasonProductionSummary',
        recordId: 'summary-1',
        status: 'Published',
        title: 'Durian 2026 Summary',
        payload: {
          id: 'summary-1',
          cropSeasonId: 'season-1',
          seasonName: 'Durian 2026',
          publishedAt: '2026-10-01T08:00:00Z',
          totalYieldKg: 12500,
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('Durian 2026');
      expect(text).toContain('12.500 kg');
    });

    it('renders SupplementaryRequest branch', () => {
      const { fixture, host } = getContext();
      host.selectedId.set('notif-9');
      host.safeDetail.set({
        recordType: 'SupplementaryRequest',
        recordId: 'req-1',
        status: 'Approved',
        title: 'Supplementary Request SUP-001',
        payload: {
          id: 'req-1',
          requestCode: 'SUP-001',
          additionalQuantity: 200,
          memberOrchardId: 'orchard-1',
          reason: 'Underestimated fertilizer demand',
          status: 'Approved',
        },
      });
      fixture.detectChanges();

      const text = document.body.textContent ?? '';
      expect(text).toContain('SUP-001');
      expect(text).toContain('200');
      expect(text).toContain('Underestimated fertilizer demand');
    });

    it('renders translated enums and unrecorded labor count with 0 preserved across LanguageService change', () => {
      const { fixture, host } = getContext();
      const langService = TestBed.inject(LanguageService);

      host.selectedId.set('notif-i18n');
      host.safeDetail.set({
        recordType: 'CropSeason',
        recordId: 'season-i18n',
        status: 'Completed',
        title: 'Durian Season',
        payload: {
          id: 'season-i18n',
          seasonName: 'Durian Season',
          zoneId: 'zone-1',
          zoneName: 'North Zone',
          startDate: '2026-03-01',
          endDate: '2026-09-30',
          status: 'Completed',
          totalRecordedLaborCost: 1000000,
          totalVerifiedConsumableCost: 500000,
          totalDirectExpenses: 1500000,
          totalActualYieldKg: 1000,
          estimatedOperationalCost: 2000000,
          estimatedMargin: 1000000,
          hasUnknownCost: true,
          hasUnrecordedLaborCost: true,
          unrecordedLaborTasksCount: 0,
          costAttributionStatus: 'Partial',
        },
      });
      fixture.detectChanges();

      // In Vietnamese mode via actual LanguageService pipeline
      langService.setLanguage('vi');
      fixture.detectChanges();
      expect(langService.currentLang()).toBe('vi');
      expect(langService.lastSettlement()?.status).toBe('target-success');

      let text = document.body.textContent ?? '';
      expect(text).toContain('Đã hoàn thành');
      expect(text).toContain('Cảnh báo tài chính');
      expect(text).toContain('Một phần');
      expect(text).toContain('0 công việc chưa ghi nhận chi phí nhân công');
      expect(text).toContain('Có chi phí chưa xác định');

      // In English mode via actual LanguageService pipeline with en.json fallback
      langService.setLanguage('en');
      fixture.detectChanges();
      expect(langService.currentLang()).toBe('en');
      expect(langService.lastSettlement()?.status).toBe('target-success');

      text = document.body.textContent ?? '';
      expect(text).toContain('Completed');
      expect(text).toContain('Financial Warning');
      expect(text).toContain('Partial');
      expect(text).toContain('0 tasks with unrecorded labor cost');
      expect(text).toContain('Has unknown cost');
    });
  });

  describe('locale formatting', () => {
    it('formats numbers reactively preserving numeric 0', () => {
      const { getDrawerInstance } = getContext();
      const langService = TestBed.inject(LanguageService);
      langService.setLanguage('vi');

      const drawer = getDrawerInstance();
      expect(drawer.formatNumber(1500000)).toBe('1.500.000');
      expect(drawer.formatNumber(0)).toBe('0');
      expect(drawer.formatNumber(null)).toBe('—');
      expect(drawer.formatNumber(undefined)).toBe('—');

      langService.setLanguage('en');
      expect(drawer.formatNumber(1500000)).toBe('1,500,000');
      expect(drawer.formatNumber(0)).toBe('0');
    });

    it('formats DateOnly wire days without timezone shifts', () => {
      const { getDrawerInstance } = getContext();
      const drawer = getDrawerInstance();
      expect(drawer.formatDateOnly(null)).toBe('—');
      expect(drawer.formatDateOnly(undefined)).toBe('—');
      expect(drawer.formatDateOnly('')).toBe('—');
      expect(drawer.formatDateOnly('2026-11-09')).toBe('09/11/2026');
      expect(drawer.formatDateOnly('2026-12-31')).toBe('31/12/2026');
      expect(drawer.formatDateOnly('2026-01-01T23:59:59+07:00')).toBe('01/01/2026');
    });

    it('formats ISO DateTime timestamps to +07:00 localized display', () => {
      const { getDrawerInstance } = getContext();
      const drawer = getDrawerInstance();
      expect(drawer.formatDateTime(null)).toBe('—');
      expect(drawer.formatDateTime(undefined)).toBe('—');
      expect(drawer.formatDateTime('invalid-date')).toBe('invalid-date');
      const formatted = drawer.formatDateTime('2026-11-09T10:30:00Z');
      expect(formatted).toContain('/2026');
    });
  });
}
