import { MessageService } from 'primeng/api';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  MissingTranslationHandler,
  type MissingTranslationHandlerParams,
  provideTranslateService,
} from '@ngx-translate/core';
import type { NotificationResponse as NotificationDto } from '@api/models/notification-response';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { vi } from 'vitest';
import { AuthService } from '@core/auth/auth.service';
import type { SessionState } from '@core/auth/models/auth.model';
import { NotificationDeleteService } from '../services/notification-delete.service';
import { Notifications } from '../notifications';

export class TestMissingTranslationHandler implements MissingTranslationHandler {
  /**
   * Handles missing translation keys in test scenarios by returning the key verbatim.
   *
   * @param {MissingTranslationHandlerParams} params - Contextual parameters for the missing key.
   * @returns {string} The raw translation key.
   */
  handle(params: MissingTranslationHandlerParams): string {
    return params.key;
  }
}

/**
 * Creates a mock paginated notifications envelope with sample notification items.
 *
 * @param {number} [itemsCount=1] - Number of items to generate.
 * @param {number} [pageNumber=1] - Current 1-based page number.
 * @param {number} [totalPages=1] - Total available pages.
 * @returns {PaginatedListOfNotificationDto} Paginated notification DTO structure.
 */
export function createSampleNotificationsPage(
  itemsCount = 1,
  pageNumber = 1,
  totalPages = 1,
): PaginatedListOfNotificationDto {
  const items: NotificationDto[] = [];
  for (let i = 1; i <= itemsCount; i++) {
    items.push({
      id: `notif-${i}`,
      content: `Notification message ${i}`,
      createdAt: '2026-11-09T08:00:00Z',
      eventType: 'SystemAlert',
      isRead: false,
      referenceRecordId: `ref-${i}`,
      referenceRecordType: 'CareTask',
    });
  }

  return {
    items,
    metadata: {
      pageNumber,
      pageSize: 20,
      totalCount: itemsCount,
      totalPages,
      hasPreviousPage: pageNumber > 1,
      hasNextPage: pageNumber < totalPages,
    },
  };
}

export interface NotificationsPageTestContext {
  fixture: ComponentFixture<Notifications>;
  component: Notifications;
  httpTesting: HttpTestingController;
  sessionStateSignal: WritableSignal<SessionState>;
  roleSignal: WritableSignal<string | null>;
  sessionEpochSignal: WritableSignal<number>;
}

/**
 * Sets up a clean testbed and context for Notifications container page testing.
 *
 * @returns {Promise<NotificationsPageTestContext>} Resolved container page test context.
 */
export async function setupNotificationsPageTestContext(): Promise<NotificationsPageTestContext> {
  const sessionStateSignal = signal<SessionState>('authenticated');
  const roleSignal = signal<string | null>('OrchardOwner');
  const sessionEpochSignal = signal<number>(1);

  const authStub = {
    sessionState: computed(() => sessionStateSignal()),
    role: computed(() => roleSignal()),
    sessionEpoch: computed(() => sessionEpochSignal()),
  };

  await TestBed.configureTestingModule({
    imports: [Notifications],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      MessageService,
      provideTranslateService({
        missingTranslationHandler: {
          provide: MissingTranslationHandler,
          useClass: TestMissingTranslationHandler,
        },
      }),
      { provide: AuthService, useValue: authStub },
      { provide: NotificationDeleteService, useValue: { unreadTotal: async () => 0 } },
      MessageService,
    ],
  }).compileComponents();

  const httpTesting = TestBed.inject(HttpTestingController);
  vi.spyOn(TestBed.inject(NotificationDeleteService), 'unreadTotal').mockResolvedValue(0);
  const fixture = TestBed.createComponent(Notifications);
  const component = fixture.componentInstance;
  document.body.appendChild(fixture.nativeElement);

  return {
    fixture,
    component,
    httpTesting,
    sessionStateSignal,
    roleSignal,
    sessionEpochSignal,
  };
}

/**
 * Tears down the test context, verifying pending HTTP calls and removing residual DOM nodes.
 *
 * @param {NotificationsPageTestContext} ctx - Test context to clean up.
 */
export function teardownNotificationsPageTestContext(ctx: NotificationsPageTestContext): void {
  ctx.httpTesting.verify();
  ctx.fixture.nativeElement.remove();
  const stray = document.body.querySelectorAll(
    '[class*="app-notif-detail-drawer-container-"], [style*="--app-notif-detail-mask-id"]',
  );
  stray.forEach((el) => el.remove());
  TestBed.resetTestingModule();
}
