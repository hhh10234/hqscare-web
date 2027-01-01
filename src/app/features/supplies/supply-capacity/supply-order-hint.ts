import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';
import { SupplyOrderAdvice } from './supply-order-advice';

/** Pause after a change before the server is asked, in milliseconds. */
const TYPING_PAUSE_MS = 400;

/** Advice under a contract item while it is being written (UC-023). Silent until the item is complete and has an answer. */
@Component({
  selector: 'app-supply-order-hint',
  imports: [SupplyOrderAdvice],
  template: `
    @if (quantityKg(); as neededKg) {
      @if (available(); as range) {
        <app-supply-order-advice [neededKg]="neededKg" [available]="range" />
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyOrderHint {
  private readonly service = inject(OutputContractsService);
  readonly fruitTypeId = input.required<string | null>();
  readonly varietyId = input.required<string | null>();
  /** Quantity in kilograms, or null while it cannot be converted. */
  readonly quantityKg = input.required<number | null>();
  /** Delivery deadline as an ISO date. */
  readonly deliverBy = input.required<string | null>();
  private readonly complete = computed(() => !!this.quantityKg());
  private readonly outlook = resource({
    params: () => {
      const fruitTypeId = this.fruitTypeId();
      const deliverBy = this.deliverBy();
      return fruitTypeId && deliverBy && this.complete()
        ? { fruitTypeId, varietyId: this.varietyId() ?? undefined, deliverBy }
        : undefined;
    },
    loader: async ({ params, abortSignal }) => {
      await new Promise((resolve) => setTimeout(resolve, TYPING_PAUSE_MS));
      if (abortSignal.aborted) return null;
      try {
        return await this.service.supplyCapacity(params);
      } catch {
        // Advice is optional: the contract can be written without it.
        return null;
      }
    },
  });
  protected readonly available = computed(() => this.outlook.value()?.byDeadline ?? null);
}
