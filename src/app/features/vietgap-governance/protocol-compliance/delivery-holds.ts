import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { DeliveryHoldResponse as HoldDto } from '@api/models/delivery-hold-response';
import { AuthService } from '@core/auth/auth.service';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe } from '@ngx-translate/core';
import { ProtocolComplianceService } from './services/protocol-compliance.service';

@Component({
  selector: 'app-delivery-holds',
  imports: [ReactiveFormsModule, TranslatePipe],
  templateUrl: './delivery-holds.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryHolds implements OnInit {
  readonly seasonId = input.required<string>();
  private readonly auth = inject(AuthService);
  private readonly service = inject(ProtocolComplianceService);
  private readonly destroy = inject(DestroyRef);
  private readonly epoch = this.auth.sessionEpoch();
  private requestId = crypto.randomUUID();
  private submittedReason = '';
  private submittedVerifier = '';
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(500)],
  });
  protected readonly verifier = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  protected readonly rows = signal<readonly HoldDto[]>([]);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly loaded = signal(false);

  ngOnInit(): void {
    void this.refresh();
  }

  protected owns(): boolean {
    return (
      !this.destroy.destroyed &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === 'CooperativeRepresentative'
    );
  }

  protected valid(): boolean {
    return (
      this.reason.valid && !!this.reason.value.trim() && isValidUuid(this.verifier.value.trim())
    );
  }

  protected async refresh(): Promise<void> {
    if (this.busy() || !this.owns()) return;
    this.busy.set(true);
    this.failed.set(false);
    const season = this.seasonId();
    const owns = (): boolean => this.owns() && season === this.seasonId();
    try {
      const rows = await this.service.holds(season, owns);
      if (owns()) {
        this.rows.set(rows);
        this.loaded.set(true);
      }
    } catch {
      if (owns()) this.failed.set(true);
    } finally {
      if (owns()) this.busy.set(false);
    }
  }

  protected async decide(row?: HoldDto, reference?: string): Promise<void> {
    if (!this.owns() || !this.loaded() || this.busy()) return;
    const reason = this.reason.value.trim();
    const verifier = this.verifier.value.trim();
    const evidence = reference?.trim();
    if (row ? !row.canRelease || !evidence || evidence.length > 500 : !this.valid()) return;
    if (!row && (this.submittedReason !== reason || this.submittedVerifier !== verifier)) {
      this.requestId = crypto.randomUUID();
      this.submittedReason = reason;
      this.submittedVerifier = verifier;
    }
    const season = this.seasonId();
    const owns = (): boolean => this.owns() && season === this.seasonId();
    this.busy.set(true);
    this.failed.set(false);
    try {
      const result = await this.service.decideHold(
        season,
        {
          requestId: row?.requestId ?? this.requestId,
          assignedVerifierId: row ? null : verifier,
          reason: row ? null : reason,
          releaseReference: row ? (evidence ?? null) : null,
        },
        owns,
      );
      if (!owns()) return;
      this.rows.update((rows) => [
        result,
        ...rows.filter((item) => item.requestId !== result.requestId),
      ]);
      if (!row) {
        this.reason.reset();
        this.verifier.reset();
        this.requestId = crypto.randomUUID();
      }
    } catch {
      if (owns()) this.failed.set(true);
    } finally {
      if (owns()) this.busy.set(false);
    }
  }
}
