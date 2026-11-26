import { computed, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import type { SessionState } from '@core/auth/models/auth.model';
import { NotificationsOpenStore } from '../notifications-open.store';

/**
 * Deferred Promise helper.
 */
export interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason?: unknown): void;
}

/**
 * Creates a deferred Promise with external resolve and reject handles.
 *
 * @returns {Deferred<T>} A Deferred wrapper containing promise, resolve, and reject.
 */
export function createDeferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {
    throw new Error('Unassigned resolve');
  };
  let reject: (reason?: unknown) => void = () => {
    throw new Error('Unassigned reject');
  };
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Lazy test context interface for NotificationsOpenStore test suites.
 */
export interface OpenStoreTestContext {
  sessionStateSignal: WritableSignal<SessionState>;
  roleSignal: WritableSignal<string | null>;
  sessionEpochSignal: WritableSignal<number>;
  store: NotificationsOpenStore;
}

/**
 * Sets up a fresh NotificationsOpenStore test context with configured TestBed providers.
 *
 * @returns {OpenStoreTestContext} Fresh test context instance.
 */
export function setupOpenStoreTestContext(): OpenStoreTestContext {
  const sessionStateSignal = signal<SessionState>('authenticated');
  const roleSignal = signal<string | null>('OrchardOwner');
  const sessionEpochSignal = signal<number>(1);

  const mockAuthService = {
    sessionState: computed(() => sessionStateSignal()),
    role: computed(() => roleSignal()),
    sessionEpoch: computed(() => sessionEpochSignal()),
  };

  TestBed.configureTestingModule({
    providers: [
      {
        provide: AuthService,
        useValue: mockAuthService,
      },
      NotificationsOpenStore,
    ],
  });

  const store = TestBed.inject(NotificationsOpenStore);

  return {
    sessionStateSignal,
    roleSignal,
    sessionEpochSignal,
    store,
  };
}
