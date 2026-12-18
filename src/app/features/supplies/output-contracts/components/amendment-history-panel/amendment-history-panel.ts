import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe, formatDate, formatNumber } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ContractAmendmentResponse as ContractAmendmentDto } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Message } from 'primeng/message';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  AmendmentChange,
  amendmentChanges,
  parseSnapshot,
  SnapshotItem,
} from '@app/features/supplies/output-contracts/utils/amendment-diff.util';
import {
  collectPages,
  contractItemLabel,
  labelOf,
  LOOKUP_PAGE_SIZE,
  shortLabelOf,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

/** One amendment with its parsed change lines. */
export interface AmendmentView {
  readonly amendment: ContractAmendmentDto;
  readonly changes: readonly AmendmentChange[];
}

/**
 * Lists the amendment history of a contract, newest first (UC-088).
 */
@Component({
  selector: 'app-amendment-history-panel',
  imports: [TranslatePipe, DatePipe, Message],
  templateUrl: './amendment-history-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmendmentHistoryPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  protected readonly amendments = signal<AmendmentView[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);

  constructor() {
    effect(() => {
      this.context();
      untracked(() => void this.load());
    });
  }

  /**
   * Loads every amendment of the contract.
   * @returns {Promise<void>} Completion of the requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const id = this.context().contractId;
    this.loading.set(true);
    this.error.set(null);
    try {
      const all = await collectPages((pageNumber) =>
        this.service.listAmendments({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.amendments.set(
        all.map((amendment) => {
          const before = parseSnapshot(amendment.previousValues);
          const after = parseSnapshot(amendment.newValues);
          return { amendment, changes: before && after ? amendmentChanges(before, after) : [] };
        }),
      );
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Names the contract item of a change line from its snapshot values.
   * @param item - Snapshot item.
   * @returns {string} Product label.
   */
  protected itemLabel(item: SnapshotItem): string {
    const lookups = this.context().lookups;
    const fruit = labelOf(lookups.fruitTypes, item.fruitTypeId);
    const variety = item.varietyId ? labelOf(lookups.varieties, item.varietyId) : null;
    const current = this.context().items.find((i) => i.id === item.id);
    return current
      ? contractItemLabel(current, lookups)
      : variety
        ? `${fruit} · ${variety}`
        : fruit;
  }

  /**
   * Renders the "before → after" part of a change line; added and removed items have none.
   * @param change - Change line.
   * @returns {string} Text starting with a colon, or empty.
   */
  protected values(change: AmendmentChange): string {
    if (change.label === 'Contract item added' || change.label === 'Contract item removed')
      return '';
    return `: ${this.format(change, change.before)} → ${this.format(change, change.after)}`;
  }

  /**
   * Formats a before or after value of a change line for display.
   * @param change - Change line.
   * @param value - Value to format.
   * @returns {string} Display text; a dash when empty.
   */
  protected format(change: AmendmentChange, value: string | number | null): string {
    if (value === null || value === '') return '—';
    const lookups = this.context().lookups;
    const unit = shortLabelOf(lookups.units, change.item?.unitId);
    if (typeof value === 'number') {
      const amount = formatNumber(value, this.locale, change.kind === 'price' ? '1.0-2' : '1.0-4');
      return change.kind === 'price' ? `${amount} VND/${unit}` : `${amount} ${unit}`;
    }
    if (change.kind === 'date') return formatDate(value, 'dd/MM/yyyy', this.locale);
    if (change.label === 'Fruit type') return labelOf(lookups.fruitTypes, value);
    if (change.label === 'Variety') return labelOf(lookups.varieties, value);
    if (change.label === 'Unit') return shortLabelOf(lookups.units, value);
    return value;
  }
}
