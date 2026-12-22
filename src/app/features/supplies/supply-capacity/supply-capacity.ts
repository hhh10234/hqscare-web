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
  SupplyCapacityMonthResponse as SupplyCapacityMonthDto,
  SupplyCapacityResponse as SupplyCapacityDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { ContractLookups, EMPTY_LOOKUPS } from '../output-contracts/models/contract-lookups.model';
import { OutputContractsService } from '../output-contracts/services/output-contracts.service';

/** Longest period the server reads in one request, in months (UC-100). */
const MAX_MONTHS = 24;

/** Expected yield, commitments and deliveries of member orchards per month (UC-100). */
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
    Message,
    Select,
    Tag,
  ],
  templateUrl: './supply-capacity.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyCapacity {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  private readonly now = new Date();
  protected readonly lookups = signal<ContractLookups>(EMPTY_LOOKUPS);
  protected readonly result = signal<SupplyCapacityDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  /** Month whose orchards are shown. */
  protected readonly expanded = signal<string | null>(null);

  protected readonly form = new FormGroup({
    fruitTypeId: new FormControl<string | null>(null, Validators.required),
    varietyId: new FormControl<string | null>(null),
    from: new FormControl<Date | null>(
      new Date(this.now.getFullYear(), this.now.getMonth(), 1),
      Validators.required,
    ),
    to: new FormControl<Date | null>(
      new Date(this.now.getFullYear(), this.now.getMonth() + 5, 1),
      Validators.required,
    ),
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly fruitTypes = computed(() => this.lookups().fruitTypes.filter((f) => f.active));
  protected readonly varieties = computed(() =>
    this.lookups().varieties.filter((v) => v.active && v.parentId === this.value().fruitTypeId),
  );
  /** Whether the chosen period ends before it starts or is longer than the server accepts. */
  protected readonly periodInvalid = computed(() => {
    const { from, to } = this.value();
    if (!from || !to) return false;
    const months =
      (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() + 1;
    return months < 1 || months > MAX_MONTHS;
  });
  protected readonly months = computed(() => this.result()?.months ?? []);
  protected readonly expandedMonth = computed(
    () => this.months().find((m) => m.month === this.expanded()) ?? null,
  );

  constructor() {
    this.form.controls.fruitTypeId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.varietyId.reset(null));
    void this.loadLookups();
  }

  /**
   * Key of a month row.
   * @param row - Capacity of one month.
   * @returns {string} First day of the month.
   */
  protected readonly monthKey = (row: SupplyCapacityMonthDto): string => row.month;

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
   * Loads the capacity of the chosen fruit type and period.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async load(): Promise<void> {
    if (!this.lookups().fruitTypes.length) return this.loadLookups();
    this.form.markAllAsTouched();
    if (this.form.invalid || this.periodInvalid()) return;
    const { fruitTypeId, varietyId, from, to } = this.form.getRawValue();
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.service.supplyCapacity({
        fruitTypeId: fruitTypeId ?? undefined,
        varietyId: varietyId ?? undefined,
        from: formatLocalDate(from) ?? undefined,
        to: formatLocalDate(to) ?? undefined,
      });
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.expanded.set(null);
      this.result.set(result);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Shows or hides the orchards of one month.
   * @param month - First day of the month.
   * @returns {void}
   */
  protected toggle(month: string): void {
    this.expanded.update((current) => (current === month ? null : month));
  }
}
