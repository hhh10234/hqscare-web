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
import { SetExpectedYieldRequest } from '@api/models/set-expected-yield-request';
import { YieldHistoryResponse } from '@api/models/yield-history-response';
import { YieldOutlook } from '@api/models/yield-outlook';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { CropSeasonService } from '../services/crop-season.service';
import { previewYieldRange } from '../utils/yield-range.util';

const OUTLOOKS: readonly { value: YieldOutlook; key: string }[] = [
  { value: 'Less', key: 'Less' },
  { value: 'Same', key: 'Like last season' },
  { value: 'More', key: 'More' },
];

/** Yield estimate of an active season. The cooperative sees only its range when it plans contracts (UC-100). */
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
    SelectButton,
  ],
  templateUrl: './crop-season-expected-yield.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonExpectedYield {
  private readonly service = inject(CropSeasonService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly translate = inject(TranslateService);
  private attempt = 0;
  readonly season = input.required<CropSeasonDetailDto>();
  /** Whether the signed-in owner may change the season. */
  readonly editable = input(false);
  /** Emits after the estimate changed, so the page reloads the season. */
  readonly saved = output<void>();

  protected readonly visible = signal(false);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** What earlier seasons of the zone and variety gave; null until it is loaded. */
  protected readonly history = signal<YieldHistoryResponse | null>(null);
  protected readonly canEdit = computed(() => this.editable() && this.season().status === 'Active');
  protected readonly minDate = computed(() => parseLocalDate(this.season().startDate));
  /** Emits once translations are loaded and on language changes, so the choices recompute. */
  private readonly translations = toSignal(this.translate.stream('Less'));
  protected readonly outlooks = computed(() => {
    this.translations();
    return OUTLOOKS.map(({ value, key }) => ({
      value,
      label: String(this.translate.instant(key)),
    }));
  });

  protected readonly form = new FormGroup({
    outlook: new FormControl<YieldOutlook>('Same', { nonNullable: true }),
    previousYieldKg: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 2, allowZero: false })],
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
  /** Range the cooperative will see; null until there is a previous yield to start from. */
  protected readonly preview = computed(() => {
    const { outlook, previousYieldKg } = this.value();
    const history = this.history();
    const previous = history?.averageKg ?? parseDecimal(previousYieldKg);
    return history && outlook && previous
      ? previewYieldRange(previous, outlook, history.marginPercent)
      : null;
  });

  /**
   * Opens the dialog with the current estimate, or with what the earlier seasons suggest.
   * @returns {Promise<void>} Completion of the history request.
   */
  protected async open(): Promise<void> {
    const season = this.season();
    if (!season.id) return;
    const attempt = ++this.attempt;
    /** @returns Whether this dialog is still the one that asked. */
    const owns = (): boolean => !this.destroy.destroyed && this.attempt === attempt;
    this.form.reset({
      outlook: season.yieldOutlook ?? 'Same',
      previousYieldKg: season.previousYieldKg ? String(season.previousYieldKg) : '',
      harvestFrom: parseLocalDate(season.expectedHarvestFrom),
      harvestTo: parseLocalDate(season.expectedHarvestTo),
    });
    this.history.set(null);
    this.error.set(null);
    this.loading.set(true);
    this.visible.set(true);
    const result = await this.service.getYieldHistory(season.id, owns);
    if (!owns()) return;
    this.loading.set(false);
    if (!result.ok) {
      if (result.error.kind !== 'discarded') this.error.set(result.error.messageKey);
      return;
    }
    const history = result.value;
    this.history.set(history);
    if (history.averageKg) this.form.controls.previousYieldKg.setValue(String(history.averageKg));
    if (!season.expectedHarvestFrom) {
      this.form.patchValue({
        harvestFrom: parseLocalDate(history.suggestedHarvestFrom),
        harvestTo: parseLocalDate(history.suggestedHarvestTo),
      });
    }
  }

  /**
   * Closes the dialog unless a request is running.
   * @param visible - Requested visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (visible || this.saving()) return;
    this.attempt++;
    this.visible.set(false);
  }

  /**
   * Sends the estimate to the cooperative.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (!this.history() || this.form.invalid || this.periodInvalid()) return;
    const { outlook, previousYieldKg, harvestFrom, harvestTo } = this.form.getRawValue();
    await this.send({
      outlook,
      previousYieldKg: parseDecimal(previousYieldKg),
      harvestFrom: formatLocalDate(harvestFrom),
      harvestTo: formatLocalDate(harvestTo),
    });
  }

  /**
   * Takes the estimate back.
   * @returns {Promise<void>} Completion of the request.
   */
  protected clear(): Promise<void> {
    return this.send({ outlook: null, previousYieldKg: null, harvestFrom: null, harvestTo: null });
  }

  /**
   * Sends the estimate; its values are set or removed together.
   * @param values - Estimate, or nulls to remove it.
   * @returns {Promise<void>} Completion of the request.
   */
  private async send(values: Omit<SetExpectedYieldRequest, 'rowVersion'>): Promise<void> {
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
      this.modalToast.show({
        key: values.outlook ? 'Estimate sent to the cooperative.' : 'Estimate removed.',
        severity: 'success',
        owns,
      });
      this.saved.emit();
    } else if (!result.handledGlobally && result.error.kind !== 'discarded') {
      this.error.set(result.error.messageKey);
    }
  }
}
