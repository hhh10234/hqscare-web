import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe, formatDate, formatNumber } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  CropSeasonSummaryDto,
  DeliveryLotDetailDto,
  SupplementaryRequestDetailDto,
} from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import {
  lotStatusLabel,
  lotStatusSeverity,
  SupplyItemOption,
  supplyItemOptions,
} from '../utils/supply-format.util';

@Component({
  selector: 'app-my-delivery-lots',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
  ],
  templateUrl: './my-delivery-lots.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyDeliveryLots {
  private readonly service = inject(OutputSupplyService);
  private readonly destroy = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly locale = inject(LOCALE_ID);
  private sequence = 0;
  private orchardId: string | null = null;
  protected readonly lots = signal<DeliveryLotDetailDto[]>([]);
  protected readonly items = signal<SupplyItemOption[]>([]);
  protected readonly seasons = signal<CropSeasonSummaryDto[]>([]);
  protected readonly supplementary = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly noOrchard = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly saving = signal(false);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly expanded = signal<string | null>(null);
  protected readonly statusLabel = lotStatusLabel;
  protected readonly statusSeverity = lotStatusSeverity;
  protected readonly today = new Date();

  protected readonly form = new FormGroup({
    lotCode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(50)],
    }),
    supplyRequestItemId: new FormControl<string | null>(null, Validators.required),
    supplementaryRequestId: new FormControl<string | null>(null),
    cropSeasonId: new FormControl<string | null>(null, Validators.required),
    deliveryDate: new FormControl<Date | null>(new Date(), Validators.required),
    deliveredQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
    }),
    deliveryInformation: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(1000)],
    }),
  });

  private readonly selectedItemId = toSignal(this.form.controls.supplyRequestItemId.valueChanges, {
    initialValue: null,
  });

  /** Emits once translations are loaded and on language changes, so translated labels recompute. */
  private readonly translations = toSignal(this.translate.stream('Supplementary request'));

  /**
   * Open supplementary requests that match the contract item of the chosen supply item. Each option
   * carries a translated `label`, which the select also uses as the option's accessible name.
   */
  protected readonly supplementaryOptions = computed(() => {
    this.translations();
    const item = this.items().find((i) => i.id === this.selectedItemId());
    if (!item) return [];
    return this.supplementary()
      .filter((s) => s.status === 'Open' && s.contractItemId === item.contractItemId)
      .map((s) => ({
        id: s.id,
        label: String(
          this.translate.instant('Supplementary {{qty}} by {{date}}', {
            qty: formatNumber(s.additionalQuantity, this.locale, '1.0-4'),
            date: formatDate(s.deliveryDeadline, 'dd/MM/yyyy', this.locale),
          }),
        ),
      }));
  });

  /** Crop seasons labelled with their zone. */
  protected readonly seasonOptions = computed(() =>
    this.seasons()
      .filter(
        (s): s is CropSeasonSummaryDto & { id: string; zoneId: string } => !!s.id && !!s.zoneId,
      )
      .map((s) => ({
        id: s.id,
        zoneId: s.zoneId,
        label: `${s.seasonName ?? '—'} · ${s.zoneName ?? '—'}${s.varietyName ? ` · ${s.varietyName}` : ''}`,
      })),
  );

  constructor() {
    this.form.controls.supplyRequestItemId.valueChanges.subscribe(() =>
      this.form.controls.supplementaryRequestId.setValue(null),
    );
    void this.load();
  }

  /**
   * Labels the supply request item a lot delivers.
   * @param supplyRequestItemId - Supply request item UUID.
   * @returns {string} Request code with criteria, or a dash.
   */
  protected itemLabel(supplyRequestItemId: string): string {
    return this.items().find((i) => i.id === supplyRequestItemId)?.label ?? '—';
  }

  /**
   * Loads lots, published request items, crop seasons and supplementary requests.
   * @returns {Promise<void>} Completion of the reads.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.noOrchard.set(false);
    try {
      const orchardId = this.orchardId ?? (await this.service.orchardId());
      this.orchardId = orchardId;
      const [lots, requests, seasons, supplementary] = await Promise.all([
        this.service.deliveryLots(orchardId),
        this.service.publishedRequests(),
        this.service.cropSeasons(orchardId),
        this.service.supplementaryRequests(),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.lots.set(
        [...lots].sort((a, b) =>
          a.deliveredAt < b.deliveredAt ? 1 : a.deliveredAt > b.deliveredAt ? -1 : 0,
        ),
      );
      this.items.set(supplyItemOptions(requests));
      this.seasons.set(seasons);
      this.supplementary.set(supplementary);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Toggles the detail row of a lot.
   * @param id - Lot UUID.
   * @returns {void}
   */
  protected toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  /**
   * Opens the new lot dialog.
   * @returns {void}
   */
  protected create(): void {
    this.form.reset({ deliveryDate: new Date() });
    this.dialogError.set(null);
    this.notice.set(null);
    this.creating.set(true);
  }

  /**
   * Closes the dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.creating.set(false);
  }

  /**
   * Records the new delivery lot.
   * @returns {Promise<void>} Completion of the create request.
   */
  protected async save(): Promise<void> {
    const orchardId = this.orchardId;
    if (!orchardId || this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const season = this.seasonOptions().find((s) => s.id === value.cropSeasonId);
    if (!season || !value.supplyRequestItemId) return;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      const created = await this.service.createDeliveryLot(orchardId, {
        lotCode: value.lotCode.trim(),
        supplyRequestItemId: value.supplyRequestItemId,
        cropSeasonId: season.id,
        zoneId: season.zoneId,
        harvestRecordId: null,
        supplementaryRequestId: value.supplementaryRequestId,
        deliveryDate: formatLocalDate(value.deliveryDate),
        deliveredQuantity: parseDecimal(value.deliveredQuantity),
        deliveryInformation: value.deliveryInformation.trim(),
      });
      if (this.destroy.destroyed) return;
      this.creating.set(false);
      this.notice.set(created.lotCode);
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
