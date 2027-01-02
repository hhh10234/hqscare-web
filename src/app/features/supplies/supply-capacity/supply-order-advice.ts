import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Message } from 'primeng/message';
import { adviseOrder, AvailableRange, OrderAnswer, toTonnes } from './utils/supply-outlook.util';

const ANSWERS: Record<
  OrderAnswer,
  { severity: 'success' | 'warn' | 'error'; title: string; text: string; overbooked: string }
> = {
  enough: {
    severity: 'success',
    title: 'You can take it',
    text: 'Even a poor season covers this order.',
    overbooked: '',
  },
  risky: {
    severity: 'warn',
    title: 'Think it over',
    text: 'A poor season would leave you about {{qty}} tonnes short. Ask the orchards again before signing.',
    overbooked:
      'A poor season would leave you about {{qty}} tonnes short, earlier promises included. Ask the orchards again before signing.',
  },
  short: {
    severity: 'error',
    title: 'Better not',
    text: 'Even a good season would leave you about {{qty}} tonnes short.',
    overbooked:
      'Even a good season would leave you about {{qty}} tonnes short, earlier promises included.',
  },
};

/** Tells whether an order fits what the orchards can still give (GBR-164). Advice only: it never blocks a contract. */
@Component({
  selector: 'app-supply-order-advice',
  imports: [DecimalPipe, TranslatePipe, Message],
  template: `
    @let current = advice();
    <p-message [severity]="current.severity" size="small" role="status">
      <span class="font-semibold">{{ current.title | translate }}.</span>
      <span
        class="ms-1"
        [textContent]="current.text | translate: { qty: (current.missing | number: '1.0-1') }"
      ></span>
    </p-message>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyOrderAdvice {
  /** Ordered quantity in kilograms. */
  readonly neededKg = input.required<number>();
  /** What can still be promised by the delivery day. */
  readonly available = input.required<AvailableRange>();
  protected readonly advice = computed(() => {
    const { answer, missingKg, overbooked } = adviseOrder(this.neededKg(), this.available());
    const { severity, title, text, overbooked: withPromises } = ANSWERS[answer];
    return {
      severity,
      title,
      text: overbooked ? withPromises : text,
      missing: toTonnes(missingKg),
    };
  });
}
