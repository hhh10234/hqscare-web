import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationSkipped, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { WorkerJoinPanel } from './worker-join-panel/worker-join-panel';
import { WorkerRecoveryPanel } from './worker-recovery-panel/worker-recovery-panel';
import { WorkerTaskWorkspace } from './worker-task-workspace/worker-task-workspace';
import { WorkerPortalFacadeService } from './services/worker-portal-facade.service';
import { extractAndScrubWorkerPortalToken } from './utils/worker-portal-jwt.util';

/**
 * Standalone entry shell for the isolated Worker Portal (`/worker-portal`) outside `AppLayout` (`FE-WP-001`..`FE-WP-006`).
 * Coordinates phase screens (`Entry/Bootstrap`, `Join`, `Recovery`, `TaskWorkspace`, `Invalid`, `Expired`) without exposing tokens or IDs in the URL.
 */
@Component({
  selector: 'app-worker-portal-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Message,
    Skeleton,
    Tag,
    TranslatePipe,
    WorkerJoinPanel,
    WorkerRecoveryPanel,
    WorkerTaskWorkspace,
  ],
  templateUrl: './worker-portal-shell.html',
})
export class WorkerPortalShell implements OnInit {
  protected readonly facade = inject(WorkerPortalFacadeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router, { optional: true });
  private lastHandledHash = '';

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly remainingTimeKey = 'Session expires in {{time}}';

  /** Formatted remaining duration (`HH:mm:ss` or `mm:ss`) derived from `session.remainingSeconds`. */
  protected readonly formattedRemaining = computed<string | null>(() => {
    const totalSeconds = this.facade.session.remainingSeconds();
    if (totalSeconds === null || totalSeconds < 0) {
      return null;
    }
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n: number): string => String(n).padStart(2, '0');
    return hours > 0
      ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`;
  });

  /** Localized phase badge key displayed in the compact header bar. */
  protected readonly phaseBadgeKey = computed<string>(() => {
    const phase = this.facade.session.phase();
    if (phase === 'join') {
      return 'WorkerPortal.Phase.Join';
    }
    if (phase === 'recovery') {
      return 'WorkerPortal.Phase.Recovery';
    }
    if (phase === 'task') {
      return 'WorkerPortal.Phase.Task';
    }
    if (phase === 'expired') {
      return 'WorkerPortal.Phase.Expired';
    }
    return 'WorkerPortal.Phase.Entry';
  });

  /** Indicates whether an active Worker principal (`join | recovery | task`) is loaded. */
  protected readonly hasActiveSession = computed<boolean>(() => {
    const phase = this.facade.session.phase();
    return phase === 'join' || phase === 'recovery' || phase === 'task';
  });

  /**
   * Initializes the Worker Portal immediately by extracting and scrubbing `#token=` from URL before any HTTP call,
   * re-initializes on same-route `#token=` `hashchange` or `Router` navigations, and re-scrubs fragments if Angular Router restores `#token=` after `NavigationEnd`/`NavigationSkipped`.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    this.lastHandledHash = typeof window !== 'undefined' ? window.location.hash : '';
    void this.facade.initializeFromWindow();

    if (typeof window !== 'undefined') {
      const onHashChange = (): void => {
        if (window.location.hash.length > 0) {
          this.lastHandledHash = window.location.hash;
          void this.facade.initializeFromWindow();
        }
      };
      window.addEventListener('hashchange', onHashChange);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('hashchange', onHashChange);
        this.lastHandledHash = '';
      });
    } else {
      this.destroyRef.onDestroy(() => {
        this.lastHandledHash = '';
      });
    }

    this.router?.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (!(event instanceof NavigationEnd || event instanceof NavigationSkipped)) {
        return;
      }
      if (
        typeof window !== 'undefined' &&
        (window.location.hash.length > 0 || window.location.search.includes('token='))
      ) {
        if (window.location.hash === this.lastHandledHash) {
          extractAndScrubWorkerPortalToken(window);
          return;
        }
        this.lastHandledHash = window.location.hash;
        void this.facade.initializeFromWindow();
      }
    });
  }

  /**
   * Clears all Worker session state and revokes held object URLs safely (`FE-WP-004`).
   *
   * @returns {void}
   */
  protected onExitPortal(): void {
    this.facade.exitPortal();
  }
}
