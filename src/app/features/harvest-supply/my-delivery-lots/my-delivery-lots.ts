import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { PhiAssessment } from '@core/components/phi-assessment/phi-assessment';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe, formatDate, formatNumber } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  CropSeasonSummaryResponse as CropSeasonSummaryDto,
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  HarvestRecordResponse as HarvestRecordDto,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
} from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import {
  isOnOrBefore,
  lotStatusLabel,
  lotStatusSeverity,
  massUnitFactor,
  REASON_VALIDATORS,
  SupplyItemOption,
  SupplyItemQuota,
  supplyItemOptions,
} from '../utils/supply-format.util';

@Component({
  selector: 'app-my-delivery-lots',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    PhiAssessment,
    RouterLink,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
    Tooltip,
  ],
  templateUrl: './my-delivery-lots.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyDeliveryLots {
  private readonly service = inject(OutputSupplyService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private modalAttempt = 0;
  private readonly translate = inject(TranslateService);
  private readonly locale = inject(LOCALE_ID);
  private sequence = 0;
  private harvestSequence = 0;
  private detailSequence = 0;
  private orchardId: string | null = null;
  protected readonly lots = signal<DeliveryLotDetailDto[]>([]);
  protected readonly items = signal<SupplyItemOption[]>([]);
  /**
   * Accepted quotas by supply request item. A quota of an ended contract takes no more lots, so it is
   * left out (UC-028 step 2).
   */
  protected readonly quotas = signal<ReadonlyMap<string, SupplyItemQuota>>(new Map());
  protected readonly seasons = signal<CropSeasonSummaryDto[]>([]);
  protected readonly supplementary = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly noOrchard = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly creating = signal(false);
  /** Lot being edited; null while creating a new lot. */
  protected readonly editing = signal<DeliveryLotDetailDto | null>(null);
  protected readonly cancelling = signal<DeliveryLotDetailDto | null>(null);
  /** Lot whose weighing the owner disputes. */
  protected readonly disputing = signal<DeliveryLotDetailDto | null>(null);
  /** Set when the backend asks to confirm a delivery above the orchard allocation (MSG-88). */
  protected readonly confirmAbove = signal(false);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly detail = signal<DeliveryLotDetailDto | null>(null);
  protected readonly detailError = signal<FeatureError | null>(null);
  protected readonly harvests = signal<HarvestRecordDto[]>([]);
  protected readonly harvestLoading = signal(false);
  protected readonly harvestError = signal(false);
  protected readonly expanded = signal<string | null>(null);
  protected readonly expandedLot = computed(() =>
    this.lots().find((lot) => lot.id === this.expanded()),
  );
  protected readonly statusLabel = lotStatusLabel;
  protected readonly statusSeverity = lotStatusSeverity;
  protected readonly evidenceRoute = ROUTE_LINKS.cropSeasonPhiEvidence.router;
  /** Midnight, because the date picker hides a date later than its latest one, even by a second. */
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));

  protected readonly form = new FormGroup({
    lotCode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(50)],
    }),
    supplyRequestItemId: new FormControl<string | null>(null, Validators.required),
    supplementaryRequestId: new FormControl<string | null>(null),
    cropSeasonId: new FormControl<string | null>(null, Validators.required),
    harvestRecordId: new FormControl<string | null>(null, Validators.required),
    deliveryDate: new FormControl<Date | null>(this.today, Validators.required),
    deliveredQuantity: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        quantityValidator((control) =>
          this.unitOf(control.parent?.get('supplyRequestItemId')?.value),
        ),
      ],
    }),
    deliveryInformation: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(1000)],
    }),
    deliveryTripReference: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(50)],
    }),
    reason: new FormControl(
      { value: '', disabled: true },
      { nonNullable: true, validators: REASON_VALIDATORS },
    ),
  });

  protected readonly disputeReason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(500), Validators.pattern(/\S/)],
  });
  protected readonly cancelReason = new FormControl('', {
    nonNullable: true,
    validators: REASON_VALIDATORS,
  });

  private readonly itemSelect = viewChild<Select>('itemSelect');
  private readonly seasonSelect = viewChild<Select>('seasonSelect');
  private readonly supplementarySelect = viewChild<Select>('supplementarySelect');
  private readonly harvestSelect = viewChild<Select>('harvestSelect');
  protected readonly selectedSeasonId = toSignal(this.form.controls.cropSeasonId.valueChanges, {
    initialValue: this.form.controls.cropSeasonId.value,
  });
  private readonly harvestId = toSignal(this.form.controls.harvestRecordId.valueChanges, {
    initialValue: null,
  });
  protected readonly selectedHarvest = computed(() =>
    this.harvests().find((record) => record.id === this.harvestId()),
  );
  private readonly deliveryDate = toSignal(this.form.controls.deliveryDate.valueChanges, {
    initialValue: this.form.controls.deliveryDate.value,
  });
  private readonly supplementaryId = toSignal(
    this.form.controls.supplementaryRequestId.valueChanges,
    { initialValue: null },
  );
  private readonly selectedItemId = toSignal(this.form.controls.supplyRequestItemId.valueChanges, {
    initialValue: null,
  });
  private readonly quantityText = toSignal(this.form.controls.deliveredQuantity.valueChanges, {
    initialValue: '',
  });

  /** Kilograms per unit of the chosen item, or null when it is not measured by mass. */
  private readonly itemKgFactor = computed(() =>
    massUnitFactor(this.items().find((i) => i.id === this.selectedItemId())?.unitCode),
  );

  /** The chosen item is not in kg, quintals or tonnes, so no harvest record can back it. */
  protected readonly harvestUnitMismatch = computed(() => {
    const item = this.items().find((i) => i.id === this.selectedItemId());
    return !!item?.unitCode && this.itemKgFactor() === null;
  });

  protected readonly harvestOptions = computed(() => {
    this.translations();
    const disabled = this.harvestUnitMismatch();
    return this.harvests().map((record) => {
      const remaining =
        record.remainingQuantityKg === undefined
          ? ''
          : ` · ${String(this.translate.instant('remaining'))} ${formatNumber(record.remainingQuantityKg, this.locale, '1.0-4')} kg`;
      return {
        id: record.id,
        label: `${formatDate(record.harvestDate, 'dd/MM/yyyy', this.locale)} · ${formatNumber(record.enteredQuantity, this.locale, '1.0-4')} ${record.measurementUnitCode}${remaining}`,
        disabled,
      };
    });
  });

  /**
   * Kilograms of the selected harvest still free for this lot: what remains, plus the lot's own
   * quantity when editing it. Null when there is nothing to check.
   */
  private readonly harvestAvailableKg = computed(() => {
    const harvest = this.selectedHarvest();
    const factor = this.itemKgFactor();
    if (!harvest || factor === null || harvest.remainingQuantityKg === undefined) return null;
    const lot = this.editing();
    const own = lot && lot.harvestRecordId === harvest.id ? lot.deliveredQuantity * factor : 0;
    return harvest.remainingQuantityKg + own;
  });

  /** Most the lot may carry from the selected harvest, in the item unit. */
  protected readonly harvestAvailable = computed(() => {
    const available = this.harvestAvailableKg();
    const factor = this.itemKgFactor();
    return available === null || factor === null ? null : available / factor;
  });

  /** Typed quantity is more than the selected harvest has left. */
  protected readonly quantityExceedsHarvest = computed(() => {
    const available = this.harvestAvailableKg();
    const factor = this.itemKgFactor();
    const quantity = parseDecimal(this.quantityText());
    if (available === null || factor === null || quantity === null) return false;
    const lot = this.editing();
    if (lot && quantity <= lot.deliveredQuantity) return false;
    return quantity * factor > available;
  });

  /** Whether saving is known to fail: more than the harvest has left, or a harvest not cleared for delivery. */
  protected readonly saveBlocked = computed(
    () =>
      this.quantityExceedsHarvest() ||
      (!this.editing() && this.selectedHarvest()?.phiAssessment?.permitsDelivery !== true),
  );

  /** Emits once translations are loaded and on language changes, so translated labels recompute. */
  private readonly translations = toSignal(this.translate.stream('Supplementary request'));

  /**
   * Items the orchard may deliver for: an accepted quota or an accepted supplementary request that
   * is still open. A lot being edited keeps its own item.
   */
  protected readonly deliverableItems = computed(() => {
    const quotas = this.quotas();
    const extra = new Set(
      this.supplementary()
        .filter((s) => this.deliverable(s))
        .map((s) => s.contractItemId),
    );
    const editedId = this.editing()?.supplyRequestItemId;
    return this.items().filter(
      (item) => quotas.has(item.id) || extra.has(item.contractItemId) || item.id === editedId,
    );
  });

  /**
   * Day the cooperative asked for: of the chosen supplementary request, otherwise of the item. Both
   * sides agree on the actual day outside the system, so a later delivery is only pointed out.
   */
  protected readonly deliveryDeadline = computed(() => {
    const extra = this.supplementary().find((s) => s.id === this.supplementaryId());
    const item = this.items().find((i) => i.id === this.selectedItemId());
    return extra?.deliveryDeadline ?? item?.deliveryDeadline ?? null;
  });

  /** The typed delivery date is later than the day the cooperative asked for. */
  protected readonly afterDeadline = computed(() => {
    const deadline = this.deliveryDeadline();
    const date = formatLocalDate(this.deliveryDate());
    return !!deadline && !!date && date > deadline;
  });

  /** Quota of the chosen item with its unit; null before a choice or without a quota. */
  protected readonly selectedQuota = computed(() => {
    const item = this.items().find((i) => i.id === this.selectedItemId());
    const quota = item && this.quotas().get(item.id);
    return quota ? { ...quota, unitCode: item.unitCode ?? '' } : null;
  });

  /**
   * Accepted supplementary requests that match the contract item of the chosen supply item. Each option
   * carries a translated `label`, which the select also uses as the option's accessible name.
   */
  protected readonly supplementaryOptions = computed(() => {
    this.translations();
    const item = this.items().find((i) => i.id === this.selectedItemId());
    if (!item) return [];
    return this.supplementary()
      .filter((s) => this.deliverable(s) && s.contractItemId === item.contractItemId)
      .map((s) => ({
        id: s.id,
        label: String(
          this.translate.instant('Supplementary {{qty}} by {{date}}', {
            qty: `${formatNumber(s.additionalQuantity, this.locale, '1.0-4')} ${item.unitCode ?? ''}`.trim(),
            date: formatDate(s.deliveryDeadline, 'dd/MM/yyyy', this.locale),
          }),
        ),
      }));
  });

  /** Crop seasons labelled with their zone: active ones first, closed ones marked, cancelled ones left out. */
  protected readonly seasonOptions = computed(() => {
    this.translations();
    return this.seasons()
      .filter(
        (s): s is CropSeasonSummaryDto & { id: string; zoneId: string } =>
          !!s.id && !!s.zoneId && s.status !== 'Cancelled',
      )
      .sort((a, b) => Number(a.status === 'Closed') - Number(b.status === 'Closed'))
      .map((s) => ({
        id: s.id,
        zoneId: s.zoneId,
        label: `${s.seasonName ?? '—'} · ${s.zoneName ?? '—'}${s.varietyName ? ` · ${s.varietyName}` : ''}${s.status === 'Closed' ? ` · ${String(this.translate.instant('Season closed'))}` : ''}`,
      }));
  });

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    this.form.controls.supplyRequestItemId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.form.controls.deliveredQuantity.updateValueAndValidity();
      const picker = this.supplementarySelect();
      const focused =
        picker?.overlayVisible || picker?.el.nativeElement.contains(document.activeElement);
      picker?.hide();
      if (focused) this.itemSelect()?.focus();
      this.form.controls.supplementaryRequestId.reset(null);
      this.dialogError.set(null);
    });
    this.form.controls.deliveredQuantity.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.confirmAbove.set(false));
    this.form.controls.cropSeasonId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.dialogError.set(null);
      void this.loadHarvests();
    });
    void this.load();
  }

  /**
   * Whether a lot can still be recorded for a supplementary request (UC-028, step 1.1).
   * @param request - Supplementary request of the orchard.
   * @returns {boolean} True for an accepted, open request until its delivery deadline.
   */
  private deliverable(request: SupplementaryRequestDetailDto): boolean {
    return (
      request.status === 'Open' &&
      request.responseStatus === 'Accepted' &&
      isOnOrBefore(request.deliveryDeadline, this.today)
    );
  }

  /**
   * Reads the unit of a supply item.
   * @param id - Supply request item UUID, or null while nothing is chosen.
   * @returns {string | undefined} Unit code, or undefined while nothing is chosen.
   */
  private unitOf(id: string | null | undefined): string | undefined {
    return id ? this.items().find((item) => item.id === id)?.unitCode : undefined;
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
      const [lots, requests, seasons, supplementary, allocations] = await Promise.all([
        this.service.deliveryLots(orchardId),
        this.service.visibleRequests(),
        this.service.cropSeasons(orchardId),
        this.service.supplementaryRequests(),
        this.service.allocations(orchardId),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.lots.set(
        [...lots].sort((a, b) =>
          a.deliveredAt < b.deliveredAt ? 1 : a.deliveredAt > b.deliveredAt ? -1 : 0,
        ),
      );
      this.items.set(supplyItemOptions(requests));
      this.quotas.set(
        new Map(
          allocations
            .filter((a) => a.acceptedQuantity > 0 && a.contractOpen !== false)
            .map((a) => [
              a.supplyRequestItemId,
              {
                quota: a.acceptedQuantity,
                delivered: a.deliveredQuantity ?? 0,
                accepted: a.inspectedAcceptedQuantity ?? 0,
              },
            ]),
        ),
      );
      this.seasons.set(seasons);
      this.supplementary.set(supplementary);
      if (this.expanded() !== null) {
        const id = this.expandedLot()?.id ?? null;
        this.expanded.set(id);
        void this.readLotDetail(id);
      }
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Shows or hides the detail row for a lot.
   * @param id - Lot UUID.
   * @returns {Promise<void>} Completion of any detail read.
   */
  protected async toggle(id: string): Promise<void> {
    this.expanded.update((current) => (current === id ? null : id));
    await this.readLotDetail(this.expanded());
  }

  /**
   * Reads the detail for the selected lot and discards responses to superseded requests.
   * @param id - Selected lot UUID, or null when collapsed.
   * @returns {Promise<void>} Completion of any detail read.
   */
  private async readLotDetail(id: string | null): Promise<void> {
    const ticket = ++this.detailSequence;
    this.detail.set(null);
    this.detailError.set(null);
    if (id === null) return;
    try {
      const detail = await this.service.deliveryLot(id);
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.detail.set(detail);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence)
        this.detailError.set(featureError(error));
    }
  }

  /**
   * Refreshes server assessments for the selected harvest origin.
   * @param retain - Keeps the selected identifier if it still belongs to the origin.
   * @returns {Promise<void>} Current origin records have settled.
   */
  protected async loadHarvests(retain = false): Promise<void> {
    const ticket = ++this.harvestSequence;
    const season = this.seasonOptions().find(
      (item) => item.id === this.form.controls.cropSeasonId.value,
    );
    const harvest = this.form.controls.harvestRecordId;
    const selected = harvest.value;
    const picker = this.harvestSelect();
    const focused =
      picker?.overlayVisible || picker?.el.nativeElement.contains(document.activeElement);
    picker?.hide();
    if (focused) this.seasonSelect()?.focus();
    if (retain) harvest.setValue(null);
    else harvest.reset(null);
    this.harvests.set([]);
    this.harvestError.set(false);
    this.harvestLoading.set(!!season);
    if (!season) return;
    try {
      const records = await this.service.harvests(season.id, season.zoneId);
      if (this.destroy.destroyed || ticket !== this.harvestSequence) return;
      this.harvests.set(records);
      if (retain && records.some((record) => record.id === selected))
        this.form.controls.harvestRecordId.setValue(selected);
    } catch {
      if (!this.destroy.destroyed && ticket === this.harvestSequence) this.harvestError.set(true);
    } finally {
      if (!this.destroy.destroyed && ticket === this.harvestSequence)
        this.harvestLoading.set(false);
    }
  }

  /**
   * Opens the new lot dialog.
   * @returns {void}
   */
  protected create(): void {
    this.modalAttempt++;
    this.form.reset({ deliveryDate: this.today });
    this.setEditMode(false);
    this.editing.set(null);
    this.openDialog();
  }

  /**
   * Opens the form for a lot still awaiting inspection; only delivery details can change.
   * @param lot - Lot in Delivered status.
   * @returns {void}
   */
  protected edit(lot: DeliveryLotDetailDto): void {
    this.modalAttempt++;
    this.form.reset({
      lotCode: lot.lotCode,
      supplyRequestItemId: lot.supplyRequestItemId,
      supplementaryRequestId: lot.supplementaryRequestId,
      cropSeasonId: lot.cropSeasonId,
      harvestRecordId: lot.harvestRecordId,
      deliveryDate: parseLocalDate(lot.deliveryDate),
      deliveredQuantity: String(lot.deliveredQuantity),
      deliveryInformation: lot.deliveryInformation,
      deliveryTripReference: lot.deliveryTripReference ?? '',
      reason: '',
    });
    this.setEditMode(true);
    this.editing.set(lot);
    this.openDialog();
  }

  /**
   * Locks the fields an edit cannot change and requires a reason while editing.
   * @param editing - Whether the form edits an existing lot.
   * @returns {void}
   */
  private setEditMode(editing: boolean): void {
    const {
      lotCode,
      supplyRequestItemId,
      supplementaryRequestId,
      cropSeasonId,
      harvestRecordId,
      reason,
    } = this.form.controls;
    for (const control of [
      lotCode,
      supplyRequestItemId,
      supplementaryRequestId,
      cropSeasonId,
      harvestRecordId,
    ]) {
      if (editing) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    }
    if (editing) reason.enable();
    else reason.disable();
  }

  /**
   * Shows the lot dialog with a clean error and confirmation state.
   * @returns {void}
   */
  private openDialog(): void {
    this.confirmAbove.set(false);
    this.dialogError.set(null);
    this.creating.set(true);
  }

  /**
   * Closes the dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) {
      this.harvestSequence++;
      this.supplementarySelect()?.hide();
      this.harvestSelect()?.hide();
      this.harvestLoading.set(false);
      this.creating.set(false);
    }
  }

  /**
   * Agrees with the cooperative's weighing of a received lot.
   * @param lot - Lot in Received status.
   * @returns {Promise<void>} Completion of the response request.
   */
  protected async acknowledgeReceipt(lot: DeliveryLotDetailDto): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.service.respondToReceipt(lot.id, {
        action: 'Acknowledge',
        rowVersion: lot.rowVersion,
      });
      if (this.destroy.destroyed) return;
      void this.modalToast.show({
        key: 'You agreed with the weighing.',
        severity: 'success',
        owns: () => !this.destroy.destroyed,
      });
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Opens the dispute dialog of a received lot.
   * @param lot - Lot in Received status.
   * @returns {void}
   */
  protected openDispute(lot: DeliveryLotDetailDto): void {
    this.disputeReason.reset('');
    this.dialogError.set(null);
    this.disputing.set(lot);
  }

  /**
   * Sends the owner's dispute of the weighing with its reason.
   * @returns {Promise<void>} Completion of the response request.
   */
  protected async disputeReceipt(): Promise<void> {
    const lot = this.disputing();
    if (!lot || this.saving()) return;
    this.disputeReason.markAsTouched();
    if (this.disputeReason.invalid) return;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.respondToReceipt(lot.id, {
        action: 'Dispute',
        reason: this.disputeReason.value.trim(),
        rowVersion: lot.rowVersion,
      });
      if (this.destroy.destroyed) return;
      this.disputing.set(null);
      void this.modalToast.show({
        key: 'Your dispute was sent to the cooperative.',
        severity: 'success',
        owns: () => !this.destroy.destroyed,
      });
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Opens the cancel dialog of a lot still awaiting inspection.
   * @param lot - Lot in Delivered status.
   * @returns {void}
   */
  protected openCancel(lot: DeliveryLotDetailDto): void {
    this.modalAttempt++;
    this.cancelReason.reset('');
    this.dialogError.set(null);
    this.cancelling.set(lot);
  }

  /**
   * Cancels the chosen lot with its reason.
   * @returns {Promise<void>} Completion of the cancel request.
   */
  protected async cancelLot(): Promise<void> {
    const lot = this.cancelling();
    if (!lot || this.saving()) return;
    this.cancelReason.markAsTouched();
    if (this.cancelReason.invalid) return;
    const scope = this.orchardId;
    const targetAtSubmit = this.cancelling();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.orchardId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.cancelling() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      await this.service.cancelDeliveryLot(lot.id, {
        reason: this.cancelReason.value.trim(),
        rowVersion: lot.rowVersion,
      });
      if (!owns()) return;
      this.cancelling.set(null);
      void this.modalToast.show({
        key: 'Delivery lot cancelled.',
        severity: 'success',
        owns: ownsScope,
      });
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Records a new lot or saves the edited one.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    const orchardId = this.orchardId;
    if (!orchardId || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid || this.quantityExceedsHarvest()) return;
    if (!this.editing() && this.harvestUnitMismatch()) return;
    const value = this.form.getRawValue();
    const confirmAboveAllocation = this.confirmAbove();
    const trip = value.deliveryTripReference.trim() || null;
    const lot = this.editing();
    if (lot) {
      await this.run(async () => {
        await this.service.updateDeliveryLot(lot.id, {
          deliveryDate: formatLocalDate(value.deliveryDate),
          deliveredQuantity: parseDecimal(value.deliveredQuantity),
          deliveryInformation: value.deliveryInformation.trim(),
          deliveryTripReference: trip,
          reason: value.reason.trim(),
          rowVersion: lot.rowVersion,
          confirmAboveAllocation,
        });
        return 'Delivery lot updated.';
      });
      return;
    }
    const season = this.seasonOptions().find((s) => s.id === value.cropSeasonId);
    const supplyRequestItemId = value.supplyRequestItemId;
    const harvest = this.selectedHarvest();
    if (
      !season ||
      !supplyRequestItemId ||
      harvest?.phiAssessment?.permitsDelivery !== true ||
      harvest.cropSeasonId !== season.id ||
      harvest.zoneId !== season.zoneId
    )
      return;
    await this.run(async () => {
      const created = await this.service.createDeliveryLot(orchardId, {
        lotCode: value.lotCode.trim(),
        supplyRequestItemId,
        cropSeasonId: season.id,
        zoneId: season.zoneId,
        harvestRecordId: harvest.id,
        supplementaryRequestId: value.supplementaryRequestId,
        deliveryDate: formatLocalDate(value.deliveryDate),
        deliveredQuantity: parseDecimal(value.deliveredQuantity),
        deliveryInformation: value.deliveryInformation.trim(),
        deliveryTripReference: trip,
        confirmAboveAllocation,
      });
      return String(
        this.translate.instant(
          'Delivery lot {{code}} recorded. It now waits for weighing at the cooperative.',
          {
            code: created.lotCode,
          },
        ),
      );
    });
  }

  /**
   * Sends a lot request; asks for confirmation instead of failing when it exceeds the allocation.
   * @param send - Request to send; resolves to the success notice.
   * @returns {Promise<void>} Completion of the request and reload.
   */
  private async run(send: () => Promise<string>): Promise<void> {
    const scope = this.orchardId;
    const targetAtSubmit = this.creating();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.orchardId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.creating() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    try {
      const notice = await send();
      if (!owns()) return;
      this.creating.set(false);
      void this.modalToast.show({ key: notice, severity: 'success', owns: ownsScope });
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      if (
        extractProblemDetails(error)?.errorCode ===
        API_ERROR_CODES.DeliveryLot_AllocationExceededConfirmationRequired
      ) {
        this.confirmAbove.set(true);
        return;
      }
      const failure = featureError(error);
      const code = extractProblemDetails(error)?.errorCode;
      const needsRecovery =
        failure?.conflict ||
        code === API_ERROR_CODES.DeliveryLot_PhiViolation ||
        code === API_ERROR_CODES.DeliveryLot_PhiEvidenceInsufficient;
      if (needsRecovery) this.dialogError.set(failure);
      else if (failure && owns())
        void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
      if (
        !this.editing() &&
        (failure?.conflict ||
          code === API_ERROR_CODES.DeliveryLot_PhiViolation ||
          code === API_ERROR_CODES.DeliveryLot_PhiEvidenceInsufficient)
      )
        await this.loadHarvests(true);
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
