import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CropSeasonDetailResponse as CropSeasonDetailDto } from '@api/models/crop-season-detail-response';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { CropSeasonService } from '../services/crop-season.service';

/** Expected yield of an active season, which the cooperative plans contracts with (UC-100). */
@Component({
  selector: 'app-crop-season-expected-yield',
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    ModalFocus,
  ],
  templateUrl: './crop-season-expected-yield.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonExpectedYield {
  private readonly service = inject(CropSeasonService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  readonly season = input.required<CropSeasonDetailDto>();
  /** Whether the signed-in owner may change the season. */
  readonly editable = input(false);
  /** Emits after the expected yield changed, so the page reloads the season. */
  readonly saved = output<void>();

  protected readonly visible = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canEdit = computed(() => this.editable() && this.season().status === 'Active');
  protected readonly minDate = computed(() => parseLocalDate(this.season().startDate));
  protected readonly maxDate = computed(() => parseLocalDate(this.season().endDate));

  protected readonly form = new FormGroup({
    expectedYieldKg: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
    }),
    harvestFrom: new FormControl<Date | null>(null, Validators.required),
    harvestTo: new FormControl<Date | null>(null, Validators.required),
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  /** Whether the harvest ends before it starts. */
  protected readonly periodInvalid = computed(() => {
    const { harvestFrom, harvestTo } = this.value();
    return !!harvestFrom && !!harvestTo && harvestTo < harvestFrom;
  });

  /**
   * Opens the dialog with the current values.
   * @returns {void}
   */
  protected open(): void {
    const season = this.season();
    this.form.reset({
      expectedYieldKg:
        season.expectedYieldKg === null || season.expectedYieldKg === undefined
          ? ''
          : String(season.expectedYieldKg),
      harvestFrom: parseLocalDate(season.expectedHarvestFrom),
      harvestTo: parseLocalDate(season.expectedHarvestTo),
    });
    this.error.set(null);
    this.visible.set(true);
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.visible.set(false);
  }

  /**
   * Saves the entered yield and harvest period.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.periodInvalid()) return;
    const { expectedYieldKg, harvestFrom, harvestTo } = this.form.getRawValue();
    await this.send({
      expectedYieldKg: parseDecimal(expectedYieldKg),
      harvestFrom: formatLocalDate(harvestFrom),
      harvestTo: formatLocalDate(harvestTo),
    });
  }

  /**
   * Removes the expected yield of the season.
   * @returns {Promise<void>} Completion of the request.
   */
  protected clear(): Promise<void> {
    return this.send({ expectedYieldKg: null, harvestFrom: null, harvestTo: null });
  }

  /**
   * Sends the expected yield; the three values are set or removed together.
   * @param values - Yield in kilograms and the harvest period.
   * @param values.expectedYieldKg - Expected yield, or null to remove it.
   * @param values.harvestFrom - First harvest day.
   * @param values.harvestTo - Last harvest day.
   * @returns {Promise<void>} Completion of the request.
   */
  private async send(values: {
    expectedYieldKg: number | null;
    harvestFrom: string | null;
    harvestTo: string | null;
  }): Promise<void> {
    const { id, rowVersion } = this.season();
    if (!id || !rowVersion || this.saving()) return;
    /** @returns Whether the page still shows the season that was edited. */
    const owns = (): boolean => !this.destroy.destroyed && this.season().id === id;
    this.saving.set(true);
    this.error.set(null);
    const result = await this.service.setExpectedYield(id, { ...values, rowVersion }, owns);
    if (this.destroy.destroyed) return;
    this.saving.set(false);
    if (!owns()) return;
    if (result.ok) {
      this.visible.set(false);
      this.modalToast.show({ key: 'Expected yield saved.', severity: 'success', owns });
      this.saved.emit();
    } else if (!result.handledGlobally && result.error.kind !== 'discarded') {
      this.error.set(result.error.messageKey);
    }
  }
}
