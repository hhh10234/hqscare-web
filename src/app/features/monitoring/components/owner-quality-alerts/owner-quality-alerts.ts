import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Message } from 'primeng/message';

/**
 * Presentational dumb component rendering operational data quality alerts.
 * Surfaces warnings for unknown operational costs, unrecorded labor tasks,
 * inconsistent cost attribution, and inventory shortages based on server flags.
 */
@Component({
  selector: 'app-owner-quality-alerts',
  imports: [TranslatePipe, Message],
  templateUrl: './owner-quality-alerts.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerQualityAlerts {
  /**
   * True when one or more seasons has indeterminate operational cost or margin.
   */
  readonly hasUnknownCost = input<boolean>(false);

  /**
   * True when unrecorded labor tasks are present in current operational cycles.
   */
  readonly hasUnrecordedLaborCost = input<boolean>(false);

  /**
   * The count of tasks with unrecorded labor costs.
   */
  readonly unrecordedLaborTasksCount = input<number>(0);

  /**
   * The server-provided cost attribution status string.
   */
  readonly costAttributionStatus = input<string | null | undefined>(null);

  /**
   * Number of items currently flagged as inventory shortages.
   */
  readonly inventoryShortagesCount = input<number>(0);

  /**
   * True when cost attribution status matches the published InconsistentAttribution constant.
   */
  readonly isInconsistentAttribution = computed<boolean>(
    () => this.costAttributionStatus() === 'InconsistentAttribution',
  );

  /**
   * True when at least one data quality alert condition is active.
   */
  readonly hasActiveAlerts = computed<boolean>(
    () =>
      this.hasUnknownCost() ||
      this.hasUnrecordedLaborCost() ||
      this.isInconsistentAttribution() ||
      this.inventoryShortagesCount() > 0,
  );
}
