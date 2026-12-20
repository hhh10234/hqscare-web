import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, vi } from 'vitest';
import { Api } from '@api/api';
import type { PaginatedListOfNotificationResponse as PaginatedListOfNotificationDto } from '@api/models/paginated-list-of-notification-response';
import { AuthService } from '@core/auth/auth.service';
import type { SessionState } from '@core/auth/models/auth.model';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { NotificationFilter } from '@app/features/notifications/models/notification-query.model';
import { NotificationsGetService } from '../notifications-get.service';
import { NotificationsLoadStore } from '../notifications-load.store';
import { NotificationsOpenStore } from '../notifications-open.store';

/**
 * Deferred Promise utility pairing a Promise with explicit resolve/reject controls.
 */
export interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason?: unknown): void;
}

/**
 * Expected values for all six public selectors when asserting public service state.
 */
export interface ExpectedPublicState {
  readonly page?: PaginatedListOfNotificationDto | null;
  readonly loading?: boolean;
  readonly error?: NotificationError | null;
  readonly filter?: NotificationFilter;
  readonly pageNumber?: number;
  readonly pageSize?: number;
}

/**
 * Standard test context for NotificationsGetService using mocked Api transport.
 */
export interface GetServiceTestContext {
  sessionStateSignal: WritableSignal<SessionState>;
  roleSignal: WritableSignal<string | null>;
  sessionEpochSignal: WritableSignal<number>;
  sessionStateReads: () => number;
  roleReads: () => number;
  sessionEpochReads: () => number;
  resetReadCounts: () => void;
  invokeMock: ReturnType<typeof vi.fn>;
  service: NotificationsGetService;
}

/**
 * Http backend test context using HttpTestingController for live client verification.
 */
export interface GetServiceHttpBackendContext {
  httpTestingController: HttpTestingController;
  realHttpService: NotificationsGetService;
}

/**
 * Creates an unresolved deferred Promise instance.
 *
 * @returns {Deferred<T>} Object containing the promise and settlement callbacks.
 */
export function createDeferred<T>(): Deferred<T> {
  let resolver: (v: T) => void = () => {
    throw new Error('Unassigned resolver');
  };
  let rejecter: (r?: unknown) => void = () => {
    throw new Error('Unassigned rejecter');
  };
  const promise = new Promise<T>((res, rej) => {
    resolver = res;
    rejecter = rej;
  });
  return {
    promise,
    resolve: (v) => resolver(v),
    reject: (r) => rejecter(r),
  };
}

/**
 * Resolves or rejects a deferred instance based on action discriminant.
 *
 * @param deferred - The deferred instance to settle.
 * @param action - Resolution or rejection discriminant.
 * @param value - Value used when resolving.
 * @param error - Reason used when rejecting.
 */
export function settleDeferred<T>(
  deferred: Deferred<T>,
  action: 'resolve' | 'reject',
  value: T,
  error: unknown = new Error('simulated transport error'),
): void {
  if (action === 'resolve') {
    deferred.resolve(value);
  } else {
    deferred.reject(error);
  }
}

/**
 * Extracts notification ID from transport invocation parameters safely without type assertion.
 *
 * @param params - Unknown parameters passed to transport callback.
 * @returns {string} Extracted ID or fallback default.
 */
export function extractNotificationId(params: unknown): string {
  if (
    typeof params === 'object' &&
    params !== null &&
    'id' in params &&
    typeof params.id === 'string'
  ) {
    return params.id;
  }
  return 'u-1';
}

/**
 * Constructs a sample paginated notification list DTO for test verification.
 *
 * @param notificationId - Unique identifier for the single notification item.
 * @returns {PaginatedListOfNotificationDto} Sample DTO structure matching backend schema.
 */
export function createSamplePage(notificationId = 'notif-1'): PaginatedListOfNotificationDto {
  return {
    items: [
      {
        id: notificationId,
        content: 'Sample notification content',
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
 * Asserts all six public Signal selectors on the service match expected values,
 * applying idle defaults for unprovided selectors and verifying exact reference
 * identity for populated non-null page states.
 *
 * @param svc - The NotificationsGetService instance under test.
 * @param overrides - Optional overrides for individual selectors.
 */
export function assertPublicState(
  svc: NotificationsGetService,
  overrides: ExpectedPublicState = {},
): void {
  const expected = {
    page: overrides.page !== undefined ? overrides.page : null,
    loading: overrides.loading !== undefined ? overrides.loading : false,
    error: overrides.error !== undefined ? overrides.error : null,
    filter: overrides.filter !== undefined ? overrides.filter : 'All',
    pageNumber: overrides.pageNumber !== undefined ? overrides.pageNumber : 1,
    pageSize: overrides.pageSize !== undefined ? overrides.pageSize : 20,
  };

  expect(svc.notificationsPage()).toStrictEqual(expected.page);
  if (expected.page !== null && overrides.page !== undefined && overrides.page !== null) {
    expect(svc.notificationsPage()).toBe(overrides.page);
  }
  expect(svc.loading()).toBe(expected.loading);
  expect(svc.error()).toStrictEqual(expected.error);
  expect(svc.filter()).toBe(expected.filter);
  expect(svc.pageNumber()).toBe(expected.pageNumber);
  expect(svc.pageSize()).toBe(expected.pageSize);
}

/**
 * Sets up standard test context for NotificationsGetService with mocked Api transport.
 *
 * @returns {GetServiceTestContext} Test suite context.
 */
export function setupGetServiceStandardContext(): GetServiceTestContext {
  let sessionStateReads = 0;
  let roleReads = 0;
  let sessionEpochReads = 0;

  const sessionStateSignal = signal<SessionState>('authenticated');
  const roleSignal = signal<string | null>('OrchardOwner');
  const sessionEpochSignal = signal<number>(1);
  const invokeMock = vi.fn();

  const instrumentedAuthService = {
    sessionState: computed(() => {
      sessionStateReads++;
      return sessionStateSignal();
    }),
    role: computed(() => {
      roleReads++;
      return roleSignal();
    }),
    sessionEpoch: computed(() => {
      sessionEpochReads++;
      return sessionEpochSignal();
    }),
  };

  TestBed.configureTestingModule({
    providers: [
      {
        provide: AuthService,
        useValue: instrumentedAuthService,
      },
      {
        provide: Api,
        useValue: {
          invoke: invokeMock,
        },
      },
      NotificationsLoadStore,
      NotificationsOpenStore,
      NotificationsGetService,
    ],
  });

  const service = TestBed.inject(NotificationsGetService);

  return {
    sessionStateSignal,
    roleSignal,
    sessionEpochSignal,
    sessionStateReads: () => sessionStateReads,
    roleReads: () => roleReads,
    sessionEpochReads: () => sessionEpochReads,
    resetReadCounts: () => {
      sessionStateReads = 0;
      roleReads = 0;
      sessionEpochReads = 0;
    },
    invokeMock,
    service,
  };
}

/**
 * Sets up Http backend test context using HttpTestingController for live client verification.
 *
 * @returns {GetServiceHttpBackendContext} HTTP test suite context.
 */
export function setupGetServiceHttpBackendContext(): GetServiceHttpBackendContext {
  TestBed.resetTestingModule();

  const authState: SessionState = 'authenticated';
  const mockAuth = {
    sessionState: computed(() => authState),
    role: computed(() => 'OrchardOwner'),
    sessionEpoch: computed(() => 1),
  };

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: mockAuth },
      Api,
      NotificationsLoadStore,
      NotificationsOpenStore,
      NotificationsGetService,
    ],
  });

  const httpTestingController = TestBed.inject(HttpTestingController);
  const realHttpService = TestBed.inject(NotificationsGetService);

  return {
    httpTestingController,
    realHttpService,
  };
}
