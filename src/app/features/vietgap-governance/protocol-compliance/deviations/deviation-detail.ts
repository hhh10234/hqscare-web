import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, convertToParamMap, ParamMap, RouterLink } from '@angular/router';
import { ProtocolDeviationSummaryItemResponse } from '@api/models/protocol-deviation-summary-item-response';
import { AuthService } from '@core/auth/auth.service';
import { featureError } from '@core/http/utils/form-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Message } from 'primeng/message';
import { combineLatest } from 'rxjs';
import { ProtocolComplianceService } from '../services/protocol-compliance.service';
import {
  deviationBackQuery,
  isDeviationId,
  isReadableDeviation,
  sameDeviationId,
  validDeviationContext,
} from './deviation-context.util';
import { deviationFacts } from './deviation-presentation.util';

@Component({
  selector: 'app-protocol-deviation-detail',
  imports: [RouterLink, TranslatePipe, Message],
  templateUrl: './deviation-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolDeviationDetail {
  private readonly api = inject(ProtocolComplianceService);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private epoch = this.auth.sessionEpoch();
  private role = this.auth.currentRole();
  private generation = 0;
  private readonly adjustmentId = signal<string | null>(null);
  private readonly query = signal<ParamMap>(convertToParamMap({}));
  private readonly data = signal<ProtocolDeviationSummaryItemResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly available = computed(() => this.owns());
  protected readonly detail = computed(() => (this.owns() ? this.data() : null));
  protected readonly facts = computed(() => {
    const detail = this.detail();
    return detail ? deviationFacts(detail) : [];
  });
  protected readonly backQuery = computed(() => deviationBackQuery(this.query()));
  protected readonly backPath = computed(() => {
    const source = this.query().get('sourceOrchardId');
    return isDeviationId(source)
      ? ROUTE_LINKS.orchardProtocolCompliance.router.replace(
          ':orchardId',
          encodeURIComponent(source),
        )
      : ROUTE_LINKS.cooperativeProtocolCompliance.router;
  });

  /** Tracks direct navigation, reload and session changes without retaining stale detail. */
  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed())
      .subscribe(([params, query]) => {
        this.adjustmentId.set(params.get('adjustmentId'));
        this.query.set(query);
        void this.load();
      });
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const role = this.auth.currentRole();
      if (epoch === this.epoch && role === this.role) return;
      untracked(() => {
        this.epoch = epoch;
        this.role = role;
        this.generation++;
        this.data.set(null);
        this.error.set(null);
        this.loading.set(false);
        if (role === 'CooperativeRepresentative') void this.load();
      });
    });
  }

  /**
   * Requires the mounted cooperative session that owns the current request.
   * @returns Whether technical detail may be displayed.
   */
  private owns(): boolean {
    return (
      !this.destroy.destroyed &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === 'CooperativeRepresentative'
    );
  }

  /**
   * Reads the exact adjustment and discards stale success, failure and settlement callbacks.
   * @returns Completion of this read attempt, including unavailable state.
   */
  protected async load(): Promise<void> {
    const generation = ++this.generation;
    this.data.set(null);
    this.error.set(null);
    this.loading.set(false);
    if (!this.owns()) return;
    const id = this.adjustmentId();
    const query = this.query();
    if (!isDeviationId(id) || !validDeviationContext(query)) {
      this.error.set('This adjustment is unavailable.');
      return;
    }
    const epoch = this.epoch;
    /** @returns Whether this exact request still owns the mounted cooperative page. */
    const owns = (): boolean =>
      this.owns() && epoch === this.epoch && generation === this.generation;
    this.loading.set(true);
    try {
      const detail = await this.api.deviation(id, owns);
      if (!owns()) return;
      const season = query.get('expectedSeasonId');
      const orchard = query.get('expectedOrchardId');
      const source = query.get('sourceOrchardId');
      if (
        !isReadableDeviation(detail) ||
        !sameDeviationId(detail.adjustmentId, id) ||
        (season !== null && !sameDeviationId(detail.cropSeasonId, season)) ||
        (orchard !== null && !sameDeviationId(detail.memberOrchardId, orchard)) ||
        (source !== null && !sameDeviationId(detail.memberOrchardId, source))
      ) {
        this.error.set('This adjustment is unavailable.');
        return;
      }
      this.data.set(detail);
    } catch (error: unknown) {
      if (owns()) {
        this.error.set(featureError(error)?.key ?? "Couldn't load adjustment details.");
      }
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
}
