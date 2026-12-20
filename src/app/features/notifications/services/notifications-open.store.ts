import { computed, inject, Injectable, linkedSignal, OnDestroy, Signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import type { NotificationError } from '@core/monitoring/models/notification-error.model';
import type { DetailState, NotificationOpenTarget } from '../models/notification-open.model';
import { normalizeNotificationError } from '../utils/notification-error.util';
import type { ResolvedSafeBranch } from '../utils/notification-safe-branch.util';
import {
  createEnvelopeErrorOpenSnapshot,
  createIdleOpenSnapshot,
  createSuccessOpenSnapshot,
  isEnvelopeValid,
  type OpenSnapshot,
  projectOpenSafeBranch,
} from './notification-open-settle.util';

/**
 * Strongly typed discriminated union representing the outcome of an open notification request.
 */
export type OpenNotificationOutcome =
  | {
      readonly kind: 'success';
      readonly isRead: boolean;
      readonly target: ResolvedSafeBranch | null;
    }
  | { readonly kind: 'envelope-error'; readonly error: NotificationError }
  | { readonly kind: 'error'; readonly error: NotificationError }
  | { readonly kind: 'invalid-id' }
  | { readonly kind: 'discarded' }
  | { readonly kind: 'unauthorized' };

/**
 * Internal tracking structure representing a single in-flight open notification request.
 */
interface OpenFlight {
  readonly flightToken: object;
  readonly contextToken: object;
  readonly targetCopy: NotificationOpenTarget;
  latestSelectionGeneration: number;
  promise: Promise<OpenNotificationOutcome>;
}

@Injectable()
export class NotificationsOpenStore implements OnDestroy {
  private readonly _auth = inject(AuthService);

  private readonly _authTuple = computed(() => ({
    state: this._auth.sessionState(),
    role: this._auth.role(),
    epoch: this._auth.sessionEpoch(),
  }));

  private readonly _snapshot = linkedSignal<
    { state: string; role: string | null; epoch: number },
    OpenSnapshot
  >({
    source: () => this._authTuple(),
    computation: () => {
      this._flights.clear();
      return createIdleOpenSnapshot();
    },
  });

  private readonly _flights = new Map<string, OpenFlight>();
  private _selectionGeneration = 0;
  private _isDestroyed = false;

  readonly selectedId: Signal<string | null> = computed(() => {
    const snapshot = this._snapshot();
    return this.isAuthorized() ? snapshot.selectedId : null;
  });

  readonly detailState: Signal<DetailState> = computed(() => {
    const snapshot = this._snapshot();
    return this.isAuthorized() ? snapshot.detailState : 'idle';
  });

  readonly safeDetail: Signal<ResolvedSafeBranch | null> = computed(() => {
    const snapshot = this._snapshot();
    return this.isAuthorized() ? snapshot.safeDetail : null;
  });

  readonly openError: Signal<NotificationError | null> = computed(() => {
    const snapshot = this._snapshot();
    return this.isAuthorized() ? snapshot.openError : null;
  });

  readonly openLoading: Signal<boolean> = computed(() => {
    const snapshot = this._snapshot();
    return this.isAuthorized() ? snapshot.openLoading : false;
  });

  /**
   * Dispatches or shares an in-flight open notification request, updating selection and detail state.
   *
   * @param target - Open target descriptor containing the notification ID and metadata.
   * @param userQueryEpoch - The user query epoch active when open was initiated.
   * @param transport - Execution callback invoking the generated API POST method.
   * @param onConfirmedRead - Synchronous callback to confirm read acknowledgement on the query store.
   * @param onMembershipConfirmed - Synchronous callback notifying the revalidation coordinator.
   * @returns {Promise<OpenNotificationOutcome>} Promise resolving to the exact outcome.
   */
  open(
    target: NotificationOpenTarget | null | undefined,
    userQueryEpoch: number,
    transport: (targetCopy: NotificationOpenTarget) => Promise<unknown>,
    onConfirmedRead: (id: string, isRead: boolean) => void,
    onMembershipConfirmed: (
      requestUserQueryEpoch: number,
      originalIsRead: boolean,
      confirmedIsRead: boolean,
    ) => void,
  ): Promise<OpenNotificationOutcome> {
    if (this._isDestroyed) {
      return Promise.resolve({ kind: 'discarded' });
    }

    if (!this.isAuthorized()) {
      return Promise.resolve({ kind: 'unauthorized' });
    }

    if (!target || typeof target.id !== 'string' || target.id.trim() === '') {
      return Promise.resolve({ kind: 'invalid-id' });
    }

    const targetCopy: NotificationOpenTarget = {
      id: target.id,
      isRead: target.isRead,
      referenceRecordType: target.referenceRecordType,
      referenceRecordId: target.referenceRecordId,
    };

    const currentContext = this._snapshot().contextToken;
    const existing = this._flights.get(targetCopy.id);

    if (existing && existing.contextToken === currentContext) {
      this._selectionGeneration++;
      existing.latestSelectionGeneration = this._selectionGeneration;

      this._snapshot.set({
        ...this._snapshot(),
        selectedId: targetCopy.id,
        detailState: 'loading',
        safeDetail: null,
        openError: null,
        openLoading: true,
      });

      return existing.promise;
    }

    this._selectionGeneration++;
    const currentGen = this._selectionGeneration;
    const flightToken = {};

    this._snapshot.set({
      ...this._snapshot(),
      selectedId: targetCopy.id,
      detailState: 'loading',
      safeDetail: null,
      openError: null,
      openLoading: true,
    });

    let flightResolver: (outcome: OpenNotificationOutcome) => void = () => {
      throw new Error('Unassigned flightResolver');
    };
    const flightPromise = new Promise<OpenNotificationOutcome>((res) => {
      flightResolver = res;
    });

    const flight: OpenFlight = {
      flightToken,
      contextToken: currentContext,
      targetCopy,
      latestSelectionGeneration: currentGen,
      promise: flightPromise,
    };

    this._flights.set(targetCopy.id, flight);

    void (async (): Promise<void> => {
      let rawResult: unknown;
      try {
        rawResult = await transport(targetCopy);
      } catch (rawError: unknown) {
        flightResolver(this.settleOpenRawError(flight, rawError));
        return;
      } finally {
        const active = this._flights.get(targetCopy.id);
        if (
          active &&
          active.flightToken === flightToken &&
          active.contextToken === currentContext
        ) {
          this._flights.delete(targetCopy.id);
        }
      }

      flightResolver(
        this.settleOpenSuccess(
          flight,
          rawResult,
          userQueryEpoch,
          onConfirmedRead,
          onMembershipConfirmed,
        ),
      );
    })();

    return flightPromise;
  }

  /**
   * Clears the current active selection and resets detail state machines synchronously.
   */
  clearSelection(): void {
    if (this._isDestroyed) {
      return;
    }

    this._selectionGeneration++;
    this._snapshot.set({
      ...this._snapshot(),
      selectedId: null,
      detailState: 'idle',
      safeDetail: null,
      openError: null,
      openLoading: false,
    });
  }

  ngOnDestroy(): void {
    if (this._isDestroyed) {
      return;
    }

    this._isDestroyed = true;
    this._selectionGeneration++;
    this._flights.clear();
  }

  /**
   * Settles a successful open notification response, checking envelope validity and resolving safe detail.
   *
   * @param flight - The in-flight tracking structure.
   * @param response - OpenNotificationResultDto payload returned by the server.
   * @param userQueryEpoch - User query epoch captured at dispatch time.
   * @param onConfirmedRead - Callback to register read confirmation in query store.
   * @param onMembershipConfirmed - Callback to request bounded revalidation if membership changed.
   * @returns {OpenNotificationOutcome} The outcome discriminant and resolved payload.
   */
  private settleOpenSuccess(
    flight: OpenFlight,
    response: unknown,
    userQueryEpoch: number,
    onConfirmedRead: (id: string, isRead: boolean) => void,
    onMembershipConfirmed: (
      requestUserQueryEpoch: number,
      originalIsRead: boolean,
      confirmedIsRead: boolean,
    ) => void,
  ): OpenNotificationOutcome {
    if (this._isDestroyed || this._snapshot().contextToken !== flight.contextToken) {
      return { kind: 'discarded' };
    }

    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    const validEnvelope = isEnvelopeValid(response, flight.targetCopy.id);
    const isSelectionCurrent = this._selectionGeneration === flight.latestSelectionGeneration;

    if (!validEnvelope) {
      if (!isSelectionCurrent) {
        return { kind: 'discarded' };
      }

      const envelopeError: NotificationError = {
        kind: 'unknown',
      };

      this._snapshot.set(createEnvelopeErrorOpenSnapshot(this._snapshot(), envelopeError));
      return { kind: 'envelope-error', error: envelopeError };
    }

    onConfirmedRead(flight.targetCopy.id, response.isRead);

    let outcome: OpenNotificationOutcome;
    if (isSelectionCurrent) {
      const role = this._auth.role();
      const safeBranch = projectOpenSafeBranch(response, role, flight.targetCopy);
      this._snapshot.set(createSuccessOpenSnapshot(this._snapshot(), safeBranch));
      outcome = { kind: 'success', isRead: response.isRead, target: safeBranch };
    } else {
      outcome = { kind: 'discarded' };
    }

    if (response.isRead !== flight.targetCopy.isRead) {
      onMembershipConfirmed(userQueryEpoch, flight.targetCopy.isRead, response.isRead);
    }

    return outcome;
  }

  /**
   * Settles a raw error for an in-flight open notification, running error normalization only if current.
   *
   * @param flight - The in-flight tracking structure.
   * @param rawError - Unknown raw transport error.
   * @returns {OpenNotificationOutcome} The error outcome or discarded/unauthorized kind.
   */
  private settleOpenRawError(flight: OpenFlight, rawError: unknown): OpenNotificationOutcome {
    if (this._isDestroyed || this._snapshot().contextToken !== flight.contextToken) {
      return { kind: 'discarded' };
    }

    if (!this.isAuthorized()) {
      return { kind: 'unauthorized' };
    }

    if (this._selectionGeneration !== flight.latestSelectionGeneration) {
      return { kind: 'discarded' };
    }

    const error = normalizeNotificationError(rawError);
    if (error.kind === 'discarded') {
      this._snapshot.set({
        ...this._snapshot(),
        openLoading: false,
      });
      return { kind: 'discarded' };
    }

    this._snapshot.set({
      ...this._snapshot(),
      detailState: 'error',
      safeDetail: null,
      openError: error,
      openLoading: false,
    });

    return { kind: 'error', error };
  }

  /**
   * Evaluates whether the current auth session state and role are permitted to access notifications.
   *
   * @returns {boolean} True if authenticated under a permitted system role; otherwise false.
   */
  private isAuthorized(): boolean {
    const tuple = this._authTuple();
    const role = tuple.role;
    return (
      tuple.state === 'authenticated' &&
      role !== null &&
      SYSTEM_ROLES.some((allowed) => allowed === role)
    );
  }
}
