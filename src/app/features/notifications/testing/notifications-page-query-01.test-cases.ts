import { TestBed } from '@angular/core/testing';
import { MissingTranslationHandler, TranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { LanguageService } from '@core/i18n/language.service';
import {
  createSampleNotificationsPage,
  type NotificationsPageTestContext,
} from './notifications-page.test-support';

interface FsModule {
  readFileSync: (path: string, encoding: string) => string;
}

interface PathModule {
  resolve: (...paths: string[]) => string;
}

interface NodeRequire {
  (id: 'fs'): FsModule;
  (id: 'path'): PathModule;
}

declare const require: NodeRequire;
declare const process: { cwd: () => string };

const fs = require('fs');
const path = require('path');

/**
 * Loads the actual Vietnamese translation catalog from public/i18n/vi.json.
 *
 * @returns {Record<string, string>} Key-value map of string translation entries.
 */
function loadActualViCatalog(): Record<string, string> {
  const fullPath = path.resolve(process.cwd(), 'public/i18n/vi.json');
  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  const result: Record<string, string> = {};
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
  }
  return result;
}

/**
 * Registers initialization, event type mapping, and date formatting test cases for Notifications page.
 *
 * @param {() => NotificationsPageTestContext} getContext - Lazy accessor returning the active NotificationsPageTestContext.
 */
export function registerPageInitializationTests(
  getContext: () => NotificationsPageTestContext,
): void {
  describe('page initialization and formatting', () => {
    it('TC-01: initializes page, sends 1 wire GET and displays skeleton before flushing items', async () => {
      const { fixture, httpTesting } = getContext();
      fixture.detectChanges();

      // Verify wire GET was dispatched
      const req = httpTesting.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
      );
      expect(req.request.params.get('pageNumber')).toBe('1');
      expect(req.request.params.get('pageSize')).toBe('20');
      expect(req.request.params.has('isRead')).toBe(false);

      // Skeleton is visible while loading
      const skeleton = fixture.nativeElement.querySelector('[role="status"][aria-busy="true"]');
      expect(skeleton).toBeTruthy();

      req.flush(createSampleNotificationsPage(2));
      await Promise.resolve();
      await Promise.resolve();
      fixture.detectChanges();

      // Skeletons removed, notifications list rendered with mapped event types
      const list = fixture.nativeElement.querySelector('#notificationsListContainer');
      expect(list).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain('Notification message 1');
      expect(fixture.nativeElement.textContent).toContain('Notification message 2');
      expect(fixture.nativeElement.textContent).toContain('System Alert');
    });

    it('TC-01b: discriminates known/intentionally mapped event types from unmapped raw strings and collision candidates in vi and en', async () => {
      const { fixture, component, httpTesting } = getContext();
      const translateService = TestBed.inject(TranslateService);
      const languageService = TestBed.inject(LanguageService);

      const actualVi = loadActualViCatalog();
      translateService.setTranslation('vi', actualVi, true);
      translateService.setTranslation('en', {}, true);
      languageService.setLanguage('vi');
      translateService.use('vi');

      const appHandler = TestBed.runInInjectionContext(() => new AppMissingTranslationHandler());
      const existingHandler = TestBed.inject(MissingTranslationHandler);
      const existingHandleSpy = vi
        .spyOn(existingHandler, 'handle')
        .mockImplementation((params) => appHandler.handle(params));
      const appHandleSpy = vi.spyOn(appHandler, 'handle');
      const warnSpy = vi.spyOn(console, 'warn');

      try {
        fixture.detectChanges();

        const req = httpTesting.expectOne(
          (r) => r.method === 'GET' && r.url.includes('/api/notifications'),
        );

        const customEnvelope: PaginatedListOfNotificationDto = {
          items: [
            {
              id: 'notif-1',
              content: 'Message 1',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'SystemAlert',
              isRead: false,
              referenceRecordId: 'ref-1',
              referenceRecordType: 'CareTask',
            },
            {
              id: 'notif-2',
              content: 'Message 2',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'CareTaskDue',
              isRead: false,
              referenceRecordId: 'ref-2',
              referenceRecordType: 'CareTask',
            },
            {
              id: 'notif-3',
              content: 'Message 3',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'SummaryPublished',
              isRead: false,
              referenceRecordId: 'ref-3',
              referenceRecordType: 'SeasonProductionSummary',
            },
            {
              id: 'notif-4',
              content: 'Message 4',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'CareTaskOverdue',
              isRead: false,
              referenceRecordId: 'ref-4',
              referenceRecordType: 'CareTask',
            },
            {
              id: 'notif-5',
              content: 'Message 5',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'CropSeasonStatusChanged',
              isRead: false,
              referenceRecordId: 'ref-5',
              referenceRecordType: 'CropSeason',
            },
            {
              id: 'notif-6',
              content: 'Message 6',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'Pending',
              isRead: false,
              referenceRecordId: 'ref-6',
              referenceRecordType: 'CareTask',
            },
            {
              id: 'notif-7',
              content: 'Message 7',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'Revenue',
              isRead: false,
              referenceRecordId: 'ref-7',
              referenceRecordType: 'SeasonProductionSummary',
            },
            {
              id: 'notif-8',
              content: 'Message 8',
              createdAt: '2026-11-09T08:00:00Z',
              eventType: 'Active',
              isRead: false,
              referenceRecordId: 'ref-8',
              referenceRecordType: 'CropSeason',
            },
          ],
          metadata: {
            pageNumber: 1,
            pageSize: 20,
            totalCount: 8,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        };

        req.flush(customEnvelope);
        await Promise.resolve();
        await Promise.resolve();
        fixture.detectChanges();

        const textVi = fixture.nativeElement.textContent ?? '';

        // In Vietnamese:
        // Known/intentionally mapped labels are translated via vi.json
        expect(textVi).toContain('Cảnh báo hệ thống');
        expect(textVi).toContain('Việc chăm sóc đến hạn');
        expect(textVi).toContain('Báo cáo đã xuất bản');
        expect(textVi).toContain('Việc chăm sóc quá hạn');

        // Unmapped raw string bypasses TranslatePipe without missing key warning (asserted before collision)
        expect(textVi).toContain('CropSeasonStatusChanged');
        expect(appHandleSpy).not.toHaveBeenCalledWith(
          expect.objectContaining({ key: 'CropSeasonStatusChanged' }),
        );
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('CropSeasonStatusChanged'),
        );

        // Collision strings bypass TranslatePipe and retain literal text rather than false semantic translations
        expect(textVi).toContain('Pending');
        expect(textVi).not.toContain('Chờ nghiệm thu');
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Pending' }));
        expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('Pending'));

        expect(textVi).toContain('Revenue');
        expect(textVi).not.toContain('Doanh thu');
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Revenue' }));
        expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('Revenue'));

        expect(textVi).toContain('Active');
        expect(textVi).not.toContain('Đang theo dõi');
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Active' }));
        expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('Active'));

        // Switch to English through LanguageService + TranslateService
        languageService.setLanguage('en');
        translateService.use('en');
        await Promise.resolve();
        await Promise.resolve();
        fixture.detectChanges();

        const textEn = fixture.nativeElement.textContent ?? '';

        // In English:
        // Known/intentionally mapped labels render their English source keys
        expect(textEn).toContain('System Alert');
        expect(textEn).toContain('CareTaskDue');
        expect(textEn).toContain('SummaryPublished');
        expect(textEn).toContain('CareTaskOverdue');

        // Raw strings continue to render literally in English
        expect(textEn).toContain('CropSeasonStatusChanged');
        expect(textEn).toContain('Pending');
        expect(textEn).toContain('Revenue');
        expect(textEn).toContain('Active');

        // Event-specific unmapped keys must not have been handled as missing keys
        expect(appHandleSpy).not.toHaveBeenCalledWith(
          expect.objectContaining({ key: 'CropSeasonStatusChanged' }),
        );
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Pending' }));
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Revenue' }));
        expect(appHandleSpy).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Active' }));

        // Verify component predicate method
        expect(component.isEventTypeNameMapped('SystemAlert')).toBe(true);
        expect(component.isEventTypeNameMapped('CareTaskDue')).toBe(true);
        expect(component.isEventTypeNameMapped('SummaryPublished')).toBe(true);
        expect(component.isEventTypeNameMapped('CareTaskOverdue')).toBe(true);
        expect(component.isEventTypeNameMapped('CropSeasonStatusChanged')).toBe(false);
        expect(component.isEventTypeNameMapped('Pending')).toBe(false);
        expect(component.isEventTypeNameMapped('Revenue')).toBe(false);
        expect(component.isEventTypeNameMapped('Active')).toBe(false);
        expect(component.isEventTypeNameMapped(null)).toBe(false);
      } finally {
        existingHandleSpy.mockRestore();
        appHandleSpy.mockRestore();
        warnSpy.mockRestore();
      }
    });

    it('safely maps event types including prototype property names and unknown strings', () => {
      const { component } = getContext();
      expect(component.getEventTypeName(null)).toBe('');
      expect(component.getEventTypeName(undefined)).toBe('');
      expect(component.getEventTypeName('')).toBe('');
      expect(component.getEventTypeName('SystemAlert')).toBe('System Alert');
      expect(component.getEventTypeName('CareTaskAssigned')).toBe('Care Task Assigned');
      expect(component.getEventTypeName('CareTaskUpdated')).toBe('Care Task Updated');
      expect(component.getEventTypeName('CampaignPublished')).toBe('Campaign Published');
      expect(component.getEventTypeName('FindingReported')).toBe('Finding Reported');
      expect(component.getEventTypeName('ContractUpdated')).toBe('Contract Updated');
      // Preserved catalog aliases
      expect(component.getEventTypeName('CareTaskOverdue')).toBe('CareTaskOverdue');
      expect(component.getEventTypeName('CareTaskDue')).toBe('CareTaskDue');
      expect(component.getEventTypeName('SummaryPublished')).toBe('SummaryPublished');
      // Prototype names must not crash or resolve prototype methods
      expect(component.getEventTypeName('toString')).toBe('toString');
      expect(component.getEventTypeName('constructor')).toBe('constructor');
      expect(component.getEventTypeName('UnknownCustomType')).toBe('UnknownCustomType');
    });

    it('formats date time with fallback for empty and invalid values', () => {
      const { component } = getContext();
      expect(component.formatDateTime(null)).toBe('—');
      expect(component.formatDateTime(undefined)).toBe('—');
      expect(component.formatDateTime('')).toBe('—');
      expect(component.formatDateTime('invalid-iso-date')).toBe('invalid-iso-date');
      const formatted = component.formatDateTime('2026-11-09T08:00:00Z');
      expect(formatted).toContain('2026');
    });
  });
}
