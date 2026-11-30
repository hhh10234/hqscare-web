import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import {
  resolveWorkerPortalLabelKey,
  WORKER_PORTAL_REJOIN_STATUS_KEYS,
} from '../constants/worker-portal.constants';
import { WorkerPortalFacadeService } from '../services/worker-portal-facade.service';

/**
 * Rejoin approval polling & single-flight redemption screen (`UC-056` Recovery, `FE-WP-008`).
 */
@Component({
  selector: 'app-worker-recovery-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Message, Tag, TranslatePipe],
  templateUrl: './worker-recovery-panel.html',
})
export class WorkerRecoveryPanel {
  protected readonly facade = inject(WorkerPortalFacadeService);

  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly cooldownKey = 'Retry in {{seconds}}s';
  protected readonly requestIdKey = 'Request ID: {{requestId}}';
  protected readonly receiptKey = 'Admission receipt: {{receipt}}';

  /** Semantic translation key for current rejoin status (`WorkerPortal.RejoinStatus.*`). */
  protected readonly statusLabelKey = computed<string>(() => {
    const status = this.facade.session.recoveryPrincipal()?.status;
    return resolveWorkerPortalLabelKey(
      WORKER_PORTAL_REJOIN_STATUS_KEYS,
      status,
      'WorkerPortal.RejoinStatus.Pending',
    );
  });

  /** PrimeNG Tag severity derived from rejoin request status. */
  protected readonly statusSeverity = computed<
    'success' | 'warn' | 'danger' | 'info' | 'secondary' | 'contrast'
  >(() => {
    const status = this.facade.session.recoveryPrincipal()?.status;
    if (status === 'Approved' || status === 'Redeemed') {
      return 'success';
    }
    if (status === 'Denied' || status === 'Expired') {
      return 'danger';
    }
    return 'warn';
  });

  /** Label for the manual check / verification action button respecting active `429` cooldown. */
  protected readonly checkButtonLabelKey = computed<string>(() => {
    if (this.facade.recoveryCommitUnknown() !== null) {
      return 'Verify approval status';
    }
    if (this.facade.recoveryCooldownSeconds() > 0) {
      return this.cooldownKey;
    }
    return 'Check approval status';
  });

  /**
   * Triggers a manual rejoin status check when not rate-limited or in-flight.
   *
   * @returns {Promise<void>}
   */
  protected async onCheckStatus(): Promise<void> {
    await this.facade.manualCheckRecoveryStatus();
  }
}
