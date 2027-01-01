import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ContractFulfillmentContributionResponse as ContractFulfillmentContributionDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Select } from 'primeng/select';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  shortLabelOf,
  LOOKUP_PAGE_SIZE,
  progressPercent,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

@Component({
  selector: 'app-contribution-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    FormsModule,
    Button,
    Message,
    ProgressBar,
    Select,
  ],
  templateUrl: './contribution-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContributionPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly rows = signal<ContractFulfillmentContributionDto[]>([]);
  /**
   * Identifies a contribution by its contract item and orchard.
   * @param row - Contribution displayed in the table.
   * @returns {string} Stable key for this item and orchard pair.
   */
  protected readonly contributionRowKey = (row: ContractFulfillmentContributionDto): string =>
    row.contractItemId + ':' + row.memberOrchardId;
  protected readonly itemId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly percent = progressPercent;

  /** Emits once translations are loaded and on language changes, so translated labels recompute. */
  private readonly translations = toSignal(this.translate.stream('All items'));
  /** Contract items the list can be narrowed to; null lists every item. */
  protected readonly itemOptions = computed(() => {
    this.translations();
    const { items, lookups } = this.context();
    return [
      { value: null, label: String(this.translate.instant('All items')) },
      ...items.map((item) => ({ value: item.id, label: contractItemLabel(item, lookups, items) })),
    ];
  });

  constructor() {
    effect(() => {
      this.context();
      this.itemId();
      untracked(() => void this.load());
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
      ctx.items,
    );
  }

  /**
   * Labels a unit.
   * @param unitId - Unit UUID.
   * @returns {string} Unit label.
   */
  protected unitLabel(unitId: string): string {
    return shortLabelOf(this.context().lookups.units, unitId);
  }

  /**
   * Loads every per-orchard contribution for the selected item filter.
   * @returns {Promise<void>} Completion of the list requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const id = this.context().contractId;
    const itemId = this.itemId() ?? undefined;
    this.loading.set(true);
    this.error.set(null);
    try {
      const rows = await collectPages((pageNumber) =>
        this.service.fulfillmentContributions({
          id,
          itemId,
          pageNumber,
          pageSize: LOOKUP_PAGE_SIZE,
        }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.rows.set(rows);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }
}
