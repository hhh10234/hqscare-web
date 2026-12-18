import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, type Mock, vi } from 'vitest';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AuthService } from '@core/auth/auth.service';
import type { SessionState } from '@core/auth/models/auth.model';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationFilter } from '@app/features/notifications/models/notification-query.model';
import { LoadRequestTicket, NotificationsLoadStore } from '../notifications-load.store';

/**
 * Expected snapshot shape of the six public load store selectors.
 */
export interface ExpectedPublicState {
  readonly notificationsPage: PaginatedListOfNotificationDto | null;
  readonly loading: boolean;
  readonly error: NotificationError | null;
  readonly filter: NotificationFilter;
  readonly pageNumber: number;
  readonly pageSize: number;
}

/**
 * Baseline idle state for public store assertions.
 */
export const IDLE_PUBLIC_STATE: ExpectedPublicState = {
  notificationsPage: null,
  loading: false,
  error: null,
  filter: 'All',
  pageNumber: 1,
  pageSize: 20,
};

/**
 * Creates a minimal paginated notification list DTO adhering to generated PR33 contract.
 *
 * @param notificationId - Optional identifier for the single notification item.
 * @returns {PaginatedListOfNotificationDto} A fresh PaginatedListOfNotificationDto instance.
 */
export function createSamplePage(notificationId = 'notif-1'): PaginatedListOfNotificationDto {
  return {
    items: [
      {
        id: notificationId,
        content: 'Sample content',
        createdAt: '2026-11-08T00:00:00Z',
        eventType: 'QualityAlert',
        isRead: false,
        referenceRecordId: 'rec-1',
        referenceRecordType: 'Harvest',
      },
    ],
    metadata: {
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  };
}

/**
 * Asserts all six public store selectors against a complete expected state.
 *
 * @param store - The store instance under test.
 * @param overrides - Partial overrides against IDLE_PUBLIC_STATE.
 * @param expectedPageRef - Optional exact reference identity to assert with toBe.
 */
export function expectFullPublicState(
  store: NotificationsLoadStore,
  overrides: Partial<ExpectedPublicState> = {},
  expectedPageRef?: PaginatedListOfNotificationDto | null,
): void {
  const actual: ExpectedPublicState = {
    notificationsPage: store.notificationsPage(),
    loading: store.loading(),
    error: store.error(),
    filter: store.filter(),
    pageNumber: store.pageNumber(),
    pageSize: store.pageSize(),
  };
  expect(actual).toStrictEqual({ ...IDLE_PUBLIC_STATE, ...overrides });
  if (expectedPageRef !== undefined) {
    expect(store.notificationsPage()).toBe(expectedPageRef);
  }
}

/**
 * Executes a typed settlement action against the store for ticket invalidation tests.
 *
 * @param store - Target store instance.
 * @param ticket - Request ticket to settle.
 * @param action - Settlement action ('success' | 'error').
 * @param page - Sample page for success.
 * @param error - Sample normalized error.
 * @param spy - Optional callback spy to monitor normalizer invocation.
 * @returns {string} The settlement outcome discriminant string.
 */
export function settleTicket(
  store: NotificationsLoadStore,
  ticket: LoadRequestTicket,
  action: 'success' | 'error',
  page: PaginatedListOfNotificationDto,
  error: NotificationError,
  spy?: Mock<(raw: unknown) => NotificationError>,
): string {
  if (action === 'success') {
    return store.settleSuccess(ticket, page);
  }
  const normalizeFn = spy ?? vi.fn<(raw: unknown) => NotificationError>().mockReturnValue(error);
  const res = store.settleRawError(ticket, new Error('raw'), normalizeFn);
  return res.kind;
}

/**
 * Lazy test context interface for NotificationsLoadStore test suites.
 */
export interface LoadStoreTestContext {
  sessionStateSignal: WritableSignal<SessionState>;
  sessionStateGetter: ReturnType<typeof vi.fn>;
  roleSignal: WritableSignal<string | null>;
  sessionEpochSignal: WritableSignal<number>;
  store: NotificationsLoadStore;
}

/**
 * Sets up a fresh NotificationsLoadStore test context with configured TestBed providers.
 *
 * @returns {LoadStoreTestContext} Fresh test context instance.
 */
export function setupLoadStoreTestContext(): LoadStoreTestContext {
  const sessionStateSignal = signal<SessionState>('authenticated');
  const sessionStateGetter = vi.fn(() => sessionStateSignal());
  const roleSignal = signal<string | null>('OrchardOwner');
  const sessionEpochSignal = signal<number>(1);

  TestBed.configureTestingModule({
    providers: [
      {
        provide: AuthService,
        useValue: {
          sessionState: sessionStateGetter,
          role: roleSignal,
          sessionEpoch: sessionEpochSignal,
        },
      },
      NotificationsLoadStore,
    ],
  });

  const store = TestBed.inject(NotificationsLoadStore);

  return {
    sessionStateSignal,
    sessionStateGetter,
    roleSignal,
    sessionEpochSignal,
    store,
  };
}
