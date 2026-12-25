import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OrchardSupplyContributionResponse as OrchardSupplyContributionDto,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  UnitResponse as UnitDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Tag } from 'primeng/tag';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import {
  SupplyItemOption,
  StatusSeverity,
  supplementaryResponseLabel,
  supplementaryResponseSeverity,
  supplementaryStatusLabel,
  supplementaryStatusSeverity,
  supplyItemOptions,
} from '../utils/supply-format.util';

@Component({
  selector: 'app-my-contributions',
  imports: [TranslatePipe, DatePipe, DecimalPipe, Button, Message, ProgressBar, Tag],
  templateUrl: './my-contributions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyContributions {
  private readonly service = inject(OutputSupplyService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  private readonly today = formatLocalDate(new Date()) ?? '';
  protected readonly rows = signal<OrchardSupplyContributionDto[]>([]);
  protected readonly supplementary = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly items = signal<SupplyItemOption[]>([]);
  protected readonly units = signal<UnitDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly noOrchard = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly supplementaryLabel = supplementaryStatusLabel;
  protected readonly supplementarySeverity = supplementaryStatusSeverity;

  constructor() {
    void this.load();
  }

  /**
   * Labels a contract item through the published supply request items that reference it.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Request code with criteria, or a dash.
   */
  protected itemLabel(contractItemId: string): string {
    return this.items().find((i) => i.contractItemId === contractItemId)?.label ?? '—';
  }

  /**
   * Labels a unit.
   * @param unitId - Unit UUID.
   * @returns {string} Unit name, or an empty string when unknown.
   */
  protected unitLabel(unitId: string): string {
    return this.units().find((u) => u.id === unitId)?.code ?? '';
  }

  /**
   * Computes accepted progress against the allocated quota.
   * @param row - Contribution row.
   * @returns {number} Whole percentage between 0 and 100.
   */
  protected percent(row: OrchardSupplyContributionDto): number {
    if (row.totalAllocated <= 0) return 0;
    return Math.max(0, Math.min(100, Math.floor((row.totalAccepted / row.totalAllocated) * 100)));
  }

  /**
   * Translation key of the orchard's answer.
   * @param request - Supplementary request.
   * @returns {string} English i18n key.
   */
  protected responseLabel(request: SupplementaryRequestDetailDto): string {
    return supplementaryResponseLabel(request, this.today);
  }

  /**
   * Tag severity of the orchard's answer.
   * @param request - Supplementary request.
   * @returns {StatusSeverity} Badge severity.
   */
  protected responseSeverity(request: SupplementaryRequestDetailDto): StatusSeverity {
    return supplementaryResponseSeverity(this.responseLabel(request));
  }

  /**
   * Loads contribution totals, supplementary requests, request items and units.
   * @returns {Promise<void>} Completion of the reads.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.noOrchard.set(false);
    try {
      const orchardId = await this.service.orchardId();
      const [rows, supplementary, requests, units] = await Promise.all([
        this.service.contributions(orchardId),
        this.service.supplementaryRequests(),
        this.service.visibleRequests(),
        this.service.units(),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(rows);
      this.supplementary.set(supplementary.filter((s) => s.memberOrchardId === orchardId));
      this.items.set(supplyItemOptions(requests));
      this.units.set(units);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }
}
