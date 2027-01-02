import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  SupplyCapacityOrchardResponse,
  SupplyCapacityResponse as SupplyCapacityDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tooltip } from 'primeng/tooltip';
import { ContractLookups, EMPTY_LOOKUPS } from '../output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';
import { SupplyOrderAdvice } from './supply-order-advice';
import { AvailableRange, toTonnes } from './utils/supply-outlook.util';

/** Orchards without an estimate that are named before the rest is only counted. */
const MAX_NAMES = 5;

/** One month of the chart: quantities in tonnes and widths in percent of the longest bar. */
interface MonthBar {
  readonly month: string;
  readonly low: number;
  readonly high: number;
  readonly promised: number;
  readonly freeLow: number;
  readonly freeHigh: number;
  readonly lowWidth: number;
  readonly extraWidth: number;
  readonly promisedAt: number;
}

/** Answers "a buyer asks for more: can we take it?" from the orchards' estimates and the signed contracts (UC-100). */
@Component({
  selector: 'app-supply-capacity',
  imports: [
    AppTableComponent,
    AppTableCellDirective,
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    Button,
    DatePicker,
    InputText,
    Message,
    Select,
    SupplyOrderAdvice,
    Tooltip,
  ],
  templateUrl: './supply-capacity.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyCapacity {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly lookups = signal<ContractLookups>(EMPTY_LOOKUPS);
  protected readonly result = signal<SupplyCapacityDto | null>(null);
  /** Order the shown result answers; null when only the overview was asked for. */
  protected readonly order = signal<{ neededKg: number; available: AvailableRange } | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);

  protected readonly form = new FormGroup({
    fruitTypeId: new FormControl<string | null>(null, Validators.required),
    varietyId: new FormControl<string | null>(null),
    tonnes: new FormControl('', {
      nonNullable: true,
      validators: [decimalValidator({ scale: 3, allowZero: false })],
    }),
    month: new FormControl<Date | null>(null),
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly fruitTypes = computed(() => this.lookups().fruitTypes.filter((f) => f.active));
  protected readonly varieties = computed(() =>
    this.lookups().varieties.filter((v) => v.active && v.parentId === this.value().fruitTypeId),
  );
  /** Whether only one of quantity and month is filled in, which answers nothing. */
  protected readonly orderIncomplete = computed(() => {
    const { tonnes, month } = this.value();
    return !!tonnes?.trim() !== !!month;
  });
  protected readonly bars = computed<MonthBar[]>(() => {
    const months = this.result()?.months ?? [];
    const longest = Math.max(1, ...months.map((m) => Math.max(m.supplyHighKg, m.promisedKg)));
    return months.map((m) => ({
      month: m.month,
      low: toTonnes(m.supplyLowKg),
      high: toTonnes(m.supplyHighKg),
      promised: toTonnes(m.promisedKg),
      freeLow: toTonnes(m.availableLowKg),
      freeHigh: toTonnes(m.availableHighKg),
      lowWidth: (m.supplyLowKg / longest) * 100,
      extraWidth: ((m.supplyHighKg - m.supplyLowKg) / longest) * 100,
      promisedAt: (m.promisedKg / longest) * 100,
    }));
  });
  protected readonly orchards = computed(() => this.result()?.orchards ?? []);
  protected readonly overdue = computed(() => toTonnes(this.result()?.overdueKg ?? 0));
  /** Orchards to remind, with the rest of a long list only counted. */
  protected readonly missing = computed(() => {
    const names = (this.result()?.orchardsWithoutEstimate ?? []).map((o) => o.orchardName);
    return {
      names: names.slice(0, MAX_NAMES).join(', '),
      others: Math.max(0, names.length - MAX_NAMES),
    };
  });
  protected readonly tonnes = toTonnes;

  constructor() {
    this.form.controls.fruitTypeId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.varietyId.reset(null));
    void this.loadLookups();
  }

  /**
   * Key of an orchard row.
   * @param row - Orchard with an estimate.
   * @returns {string} Orchard UUID.
   */
  protected readonly orchardKey = (row: SupplyCapacityOrchardResponse): string =>
    row.memberOrchardId;

  /**
   * Loads the catalogs and shows the first fruit type at once.
   * @returns {Promise<void>} Completion of the lookup request.
   */
  protected async loadLookups(): Promise<void> {
    this.error.set(null);
    try {
      const lookups = await this.service.lookups();
      if (this.destroy.destroyed) return;
      this.lookups.set(lookups);
      const first = this.fruitTypes()[0];
      if (!first || this.form.controls.fruitTypeId.value) return;
      this.form.controls.fruitTypeId.setValue(first.id);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    }
  }

  /**
   * Loads the outlook of the chosen fruit type and, when an order is filled in, its answer.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async load(): Promise<void> {
    if (!this.lookups().fruitTypes.length) return this.loadLookups();
    this.form.markAllAsTouched();
    if (this.form.invalid || this.orderIncomplete()) return;
    const { fruitTypeId, varietyId, tonnes, month } = this.form.getRawValue();
    const neededKg = (parseDecimal(tonnes) ?? 0) * 1000;
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.service.supplyCapacity({
        fruitTypeId: fruitTypeId ?? undefined,
        varietyId: varietyId ?? undefined,
        // An order for a month may be delivered until its last day.
        deliverBy: month
          ? (formatLocalDate(new Date(month.getFullYear(), month.getMonth() + 1, 0)) ?? undefined)
          : undefined,
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.result.set(result);
      this.order.set(result.byDeadline ? { neededKg, available: result.byDeadline } : null);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }
}
