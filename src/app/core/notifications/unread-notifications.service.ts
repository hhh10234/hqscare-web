import { HttpContext } from '@angular/common/http';
import { computed, effect, inject, Injectable, linkedSignal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Api } from '@api/api';
import { notificationsGetNotifications } from '@api/fn/notifications/notifications-get-notifications';
import { AuthService } from '@core/auth/auth.service';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { SYSTEM_ROLES } from '@core/routing/constants/roles.constants';
import { filter, map } from 'rxjs';

/** Number of unread notifications shown in the menu, read again on every other page. */
@Injectable({ providedIn: 'root' })
export class UnreadNotificationsService {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private sequence = 0;
  /** Page without its query, so that filters kept in the address do not ask again. */
  private readonly page = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url.split(/[?#]/)[0]),
    ),
  );
  private readonly total = linkedSignal<number, number>({
    source: () => this.auth.sessionEpoch(),
    computation: () => 0,
  });
  private readonly allowed = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      SYSTEM_ROLES.some((role) => role === this.auth.currentRole()),
  );

  readonly count = computed(() => (this.allowed() ? this.total() : 0));

  constructor() {
    effect(() => {
      this.auth.sessionEpoch();
      if (this.page() !== undefined && this.allowed()) untracked(() => void this.load());
    });
  }

  /**
   * Takes the total the inbox has just read, so the menu agrees with it at once.
   * @param total - Unread notifications across all pages.
   * @returns {void}
   */
  show(total: number): void {
    this.sequence++;
    this.total.set(total);
  }

  /**
   * Reads the unread total. The menu works without it, so a failure stays silent and the next page tries again.
   * @returns {Promise<void>} Completion of the request.
   */
  private async load(): Promise<void> {
    const ticket = ++this.sequence;
    const epoch = this.auth.sessionEpoch();
    try {
      const { metadata } = await this.api.invoke(
        notificationsGetNotifications,
        { pageNumber: 1, pageSize: 1, isRead: false },
        new HttpContext()
          .set(FEATURE_FORM_ERRORS, true)
          .set(FEATURE_REQUEST_OWNERSHIP, () => false),
      );
      if (ticket === this.sequence && epoch === this.auth.sessionEpoch())
        this.total.set(metadata.totalCount);
    } catch {
      // Keep the last total.
    }
  }
}
