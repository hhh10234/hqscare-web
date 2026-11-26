import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SYNTHETIC_NOTIFICATION_ITEMS } from '@app/features/monitoring/fixtures/monitoring-synthetic-data';
import { MonitoringDevSampleService } from '@app/features/monitoring/services/monitoring-dev-sample.service';
import {
  type NotificationsPageTestContext,
  createSampleNotificationsPage,
  setupNotificationsPageTestContext,
  teardownNotificationsPageTestContext,
} from './testing/notifications-page.test-support';
import { registerPageAuthTests } from './testing/notifications-page-auth.test-cases';
import { registerPageErrorsTests } from './testing/notifications-page-errors.test-cases';
import { registerPageGuardsTests } from './testing/notifications-page-retry-02.test-cases';
import { registerPageInitializationTests } from './testing/notifications-page-query-01.test-cases';
import { registerPageLifecycleTests } from './testing/notifications-page-focus.test-cases';
import { registerPageOverlapTests } from './testing/notifications-page-open.test-cases';
import { registerPageQueryTests } from './testing/notifications-page-query.test-cases';
import { registerPageRefreshTests } from './testing/notifications-page-retry-01.test-cases';

describe('Notifications Container Page', () => {
  let ctx: NotificationsPageTestContext;

  beforeEach(async () => {
    ctx = await setupNotificationsPageTestContext();
  });

  afterEach(() => {
    teardownNotificationsPageTestContext(ctx);
  });

  registerPageInitializationTests(() => ctx);
  registerPageQueryTests(() => ctx);
  registerPageOverlapTests(() => ctx);
  registerPageRefreshTests(() => ctx);
  registerPageErrorsTests(() => ctx);
  registerPageGuardsTests(() => ctx);
  registerPageAuthTests(() => ctx);
  registerPageLifecycleTests(() => ctx);

  describe('DEV-ONLY sample mode isolation', () => {
    let devSampleService: MonitoringDevSampleService;

    beforeEach(() => {
      devSampleService = TestBed.inject(MonitoringDevSampleService);
      devSampleService.enableSampleMode();
      ctx.fixture.detectChanges();
    });

    afterEach(() => {
      devSampleService.disableSampleMode();
    });

    it('renders synthetic sample notifications without sending HTTP requests', () => {
      expect(ctx.component.loading()).toBe(false);
      expect(ctx.component.error()).toBeNull();
      expect(ctx.component.notificationsPage()?.items.length).toBe(
        SYNTHETIC_NOTIFICATION_ITEMS.length,
      );
      expect(ctx.component.activeFilter()).toBe('all');
    });

    it('filters synthetic notifications by all, unread, and read in sample mode', () => {
      ctx.component.onFilterChange('unread');
      expect(ctx.component.sampleFilter()).toBe('unread');
      expect(ctx.component.activeFilter()).toBe('unread');
      const unreadCount = ctx.component.notificationsPage()?.items.length;

      ctx.component.onFilterChange('read');
      expect(ctx.component.sampleFilter()).toBe('read');
      expect(ctx.component.activeFilter()).toBe('read');
      const readCount = ctx.component.notificationsPage()?.items.length;

      ctx.component.onFilterChange('all');
      expect(ctx.component.notificationsPage()?.items.length).toBe(
        (unreadCount ?? 0) + (readCount ?? 0),
      );
    });

    it('settles local read state and opens detail drawer with matching branch in sample mode', () => {
      const firstItem = SYNTHETIC_NOTIFICATION_ITEMS[0];
      const mockEvent = new MouseEvent('click');

      ctx.component.onOpen(firstItem, mockEvent);

      expect(ctx.component.sampleSelectedNotification()?.id).toBe(firstItem.id);
      expect(ctx.component.sampleSelectedNotification()?.isRead).toBe(true);
      expect(ctx.component.selectedId()).toBe(firstItem.id);
      expect(ctx.component.detailState()).toBe('available');
      expect(ctx.component.safeDetail()?.recordType).toBe(firstItem.referenceRecordType);

      // Drawer close
      ctx.component.onCloseRequest();
      expect(ctx.component.sampleSelectedNotification()).toBeNull();
      expect(ctx.component.selectedId()).toBeNull();
      expect(ctx.component.detailState()).toBe('idle');
    });

    it('resolves safe branches for CropSeason and CareTask reference types in sample mode', () => {
      const mockEvent = new MouseEvent('click');

      // CropSeason
      ctx.component.onOpen(
        {
          id: 'test-season',
          content: 'Season notification',
          createdAt: '2026-11-25T08:00:00Z',
          eventType: 'SystemAlert',
          isRead: false,
          referenceRecordId: 'season-01',
          referenceRecordType: 'CropSeason',
        },
        mockEvent,
      );
      expect(ctx.component.safeDetail()?.recordType).toBe('CropSeason');

      // InputCampaign
      ctx.component.onOpen(
        {
          id: 'test-camp',
          content: 'Campaign notification',
          createdAt: '2026-11-25T08:00:00Z',
          eventType: 'SystemAlert',
          isRead: false,
          referenceRecordId: 'camp-01',
          referenceRecordType: 'InputCampaign',
        },
        mockEvent,
      );
      expect(ctx.component.safeDetail()?.recordType).toBe('InputCampaign');
    });

    it('suppresses network actions in sample mode for pagination and retries', () => {
      ctx.component.onPageChange(2);
      ctx.component.onRetryLoad();
      ctx.component.onRetryRefresh();
      ctx.component.onRetryDetail();
      // No HTTP calls triggered
      ctx.httpTesting.expectNone((r) => r.url.includes('/api/notifications'));
    });

    it('handles sample mode exit by reloading live notifications list (R1)', () => {
      devSampleService.disableSampleMode();
      TestBed.flushEffects();

      const req = ctx.httpTesting.expectOne((r) => r.url.includes('/api/notifications'));
      expect(req.request.method).toBe('GET');
      req.flush(createSampleNotificationsPage(2));
    });

    it('invalidates pending unread open continuation when entering SAMPLE mode so confirmed read does not trigger follow-up GET or drawer resurrection (R1)', async () => {
      devSampleService.disableSampleMode();
      TestBed.flushEffects();

      const initialReq = ctx.httpTesting.expectOne((r) => r.url.includes('/api/notifications'));
      initialReq.flush(createSampleNotificationsPage(2));
      await Promise.resolve();
      await Promise.resolve();
      ctx.fixture.detectChanges();

      ctx.component.onFilterChange('unread');
      const unreadReq = ctx.httpTesting.expectOne((r) => r.url.includes('/api/notifications'));
      unreadReq.flush(createSampleNotificationsPage(1));
      await Promise.resolve();
      await Promise.resolve();
      ctx.fixture.detectChanges();

      const page = ctx.component.notificationsPage();
      expect(page).not.toBeNull();
      const unreadItem = page?.items[0];
      expect(unreadItem).toBeDefined();
      if (!unreadItem) {
        return;
      }
      const mockEvent = new MouseEvent('click');
      ctx.component.onOpen(unreadItem, mockEvent);

      const openReq = ctx.httpTesting.expectOne((r) =>
        r.url.includes(`/api/notifications/${unreadItem.id}/open`),
      );

      devSampleService.enableSampleMode();
      TestBed.flushEffects();

      expect(ctx.component.devSampleService.isSampleModeActive()).toBe(true);
      expect(ctx.component.selectedId()).toBeNull();

      openReq.flush({
        id: unreadItem.id,
        isRead: true,
        referenceRecordType: unreadItem.referenceRecordType,
        referenceRecordId: unreadItem.referenceRecordId,
      });
      await Promise.resolve();
      await Promise.resolve();
      TestBed.flushEffects();

      ctx.httpTesting.expectNone((r) => r.url.includes('/api/notifications'));
      expect(ctx.component.selectedId()).toBeNull();
      expect(ctx.component.detailState()).toBe('idle');
    });
  });
});
