import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { PhiAssessment } from '@core/components/phi-assessment/phi-assessment';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { RouterLink } from '@angular/router';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { DeliveryLotDetailResponse as DeliveryLotDetailDto, DeliveryLotStatus } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  labelOf,
  shortLabelOf,
  LOOKUP_PAGE_SIZE,
  lotStatusLabel,
  lotStatusSeverity,
  REASON_VALIDATORS,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';
import {
  dispositionBalanced,
  inspectedBase,
  massBalanced,
  needsWeighingNote,
  permitsLotInspection,
} from '@app/features/supplies/output-contracts/utils/inspection.util';

/** Lot row joined with the contract item it delivers. */
export interface LotRow extends DeliveryLotDetailDto {
  readonly contractItemId: string;
}

@Component({
  selector: 'app-delivery-lot-panel',
  imports: [
    Tooltip,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    PhiAssessment,
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
  ],
  templateUrl: './delivery-lot-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryLotPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private readonly translate = inject(TranslateService);
  private modalAttempt = 0;
  private sequence = 0;
  private inspectionSequence = 0;
  private detailSequence = 0;
  private receiptSequence = 0;
  /** Substandard purchase price of each supply request item of this contract, loaded on first inspection. */
  private downgradedPrices: Map<string, number | null> | null = null;
  readonly context = input.required<ContractContext>();
  /** When true the panel is the receiving and inspection queue: only lots awaiting receipt or inspection are listed. */
  readonly queue = input(false);
  /** Emits after a lot has been inspected. */
  readonly changed = output<void>();
  protected readonly lots = signal<LotRow[]>([]);
  protected readonly status = signal<DeliveryLotStatus | null>(null);
  /** Status the list is loaded with: the queue loads every status and keeps lots awaiting receipt or inspection. */
  protected readonly listStatus = computed<DeliveryLotStatus | null>(() =>
    this.queue() ? null : this.status(),
  );
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly expanded = signal<string | null>(null);
  protected readonly expandedLot = computed(() =>
    this.lots().find((lot) => lot.id === this.expanded()),
  );
  protected readonly inspecting = signal<DeliveryLotDetailDto | null>(null);
  /** True when the dialog corrects an earlier inspection instead of recording a new one. */
  protected readonly correcting = signal(false);
  protected readonly detail = signal<DeliveryLotDetailDto | null>(null);
  /** Lot whose weighing is being recorded or corrected. */
  protected readonly receiving = signal<DeliveryLotDetailDto | null>(null);
  /** True when the receipt dialog corrects an earlier weighing. */
  protected readonly correctingReceipt = signal(false);
  /** Whether the item of the lot being inspected has a substandard purchase price. */
  protected readonly hasDowngradedPrice = signal(false);
  protected readonly detailError = signal<FeatureError | null>(null);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly evidenceRoute = ROUTE_LINKS.cropSeasonPhiEvidence.router;
  protected readonly statusLabel = lotStatusLabel;
  protected readonly statusSeverity = lotStatusSeverity;
  /** Emits once translations are loaded and on language changes, so translated labels recompute. */
  private readonly translations = toSignal(this.translate.stream('All statuses'));
  /** Statuses the list can be narrowed to; null lists every lot. */
  protected readonly statusOptions = computed(() => {
    this.translations();
    return [
      { value: null, key: 'All statuses' },
      ...(['Delivered', 'Received', 'Inspected', 'Cancelled'] as const).map((value) => ({
        value,
        key: lotStatusLabel(value),
      })),
    ].map(({ value, key }) => ({ value, label: String(this.translate.instant(key)) }));
  });

  /** Unit of the lot whose form is open. */
  private formUnit = '';
  protected readonly form = new FormGroup({
    acceptedQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, quantityValidator(() => this.formUnit, true)],
    }),
    rejectedQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, quantityValidator(() => this.formUnit, true)],
    }),
    qualityResult: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(500)],
    }),
    rejectionReason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    downgradedQuantity: new FormControl('0', {
      nonNullable: true,
      validators: [quantityValidator(() => this.formUnit, true)],
    }),
    returnedQuantity: new FormControl('0', {
      nonNullable: true,
      validators: [quantityValidator(() => this.formUnit, true)],
    }),
    destroyedQuantity: new FormControl('0', {
      nonNullable: true,
      validators: [quantityValidator(() => this.formUnit, true)],
    }),
    destructionReason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    correctionReason: new FormControl(
      { value: '', disabled: true },
      { nonNullable: true, validators: REASON_VALIDATORS },
    ),
  });

  /** Weighing form of the receipt dialog (AMENDMENT-v0.7 §A2). */
  protected readonly receiptForm = new FormGroup({
    receivedQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, quantityValidator(() => this.formUnit)],
    }),
    weighingNote: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    correctionReason: new FormControl(
      { value: '', disabled: true },
      { nonNullable: true, validators: REASON_VALIDATORS },
    ),
  });

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  private readonly receiptValue = toSignal(this.receiptForm.valueChanges, {
    initialValue: this.receiptForm.getRawValue(),
  });

  /** Quantity the inspection splits: the weighed quantity, or the declared one for lots inspected before weighing existed. */
  protected readonly inspectionBase = computed(() => {
    const lot = this.inspecting();
    return lot ? inspectedBase(lot) : 0;
  });

  /** Whether accepted plus rejected equals the weighed quantity of the lot being inspected. */
  protected readonly balanced = computed(() => {
    const lot = this.inspecting();
    const value = this.formValue();
    if (!lot) return false;
    return massBalanced(
      inspectedBase(lot),
      parseDecimal(value.acceptedQuantity),
      parseDecimal(value.rejectedQuantity),
    );
  });

  /** Whether the downgraded, returned and destroyed parts add up to the rejected quantity. */
  protected readonly dispositionOk = computed(() => {
    const value = this.formValue();
    const rejected = parseDecimal(value.rejectedQuantity) ?? 0;
    if (rejected <= 0) return true;
    return dispositionBalanced(
      rejected,
      parseDecimal(value.downgradedQuantity),
      parseDecimal(value.returnedQuantity),
      parseDecimal(value.destroyedQuantity),
    );
  });

  /** Why the entered quantities cannot be recorded yet, shown next to the button; null once they match. */
  protected readonly quantityHint = computed(() => {
    if (!this.balanced()) return 'Accepted plus rejected must equal the {{qty}} weighed.';
    return this.dispositionOk() ? null : 'The three parts must add up to the rejected quantity.';
  });

  /** Whether part of the rejected quantity is destroyed, so a destruction reason is required. */
  protected readonly needsDestructionReason = computed(
    () =>
      (parseDecimal(this.formValue().rejectedQuantity) ?? 0) > 0 &&
      (parseDecimal(this.formValue().destroyedQuantity) ?? 0) > 0,
  );

  /** Whether the weighed quantity differs from the declared one by more than 5%, so a note is required. */
  protected readonly needsNote = computed(() => {
    const lot = this.receiving();
    const received = parseDecimal(this.receiptValue().receivedQuantity);
    return !!lot && received !== null && needsWeighingNote(lot.deliveredQuantity, received);
  });

  /** Declared minus weighed quantity while the receipt form is valid. */
  protected readonly draftShrinkage = computed(() => {
    const lot = this.receiving();
    const received = parseDecimal(this.receiptValue().receivedQuantity);
    if (!lot || received === null) return null;
    return Math.round((lot.deliveredQuantity - received) * 10_000) / 10_000;
  });

  /** Whether the dialog may be saved: a new inspection follows the PHI rule, a correction (no PHI check) needs an inspected lot. */
  protected readonly inspectionPermitted = computed(() => {
    const lot = this.inspecting();
    if (this.correcting()) return !!lot?.rowVersion && lot.status === 'Inspected';
    // Lots inspected before weighing existed are corrected against the declared quantity; new ones need a weighing.
    return permitsLotInspection(lot, parseDecimal(this.formValue().acceptedQuantity));
  });

  /** Whether the entered rejected quantity is above zero, so a reason is required. */
  protected readonly needsReason = computed(
    () => (parseDecimal(this.formValue().rejectedQuantity) ?? 0) > 0,
  );

  protected readonly reasonInvalid = computed(() => {
    this.formTick();
    return (
      this.needsReason() &&
      (this.form.controls.rejectionReason.touched || this.form.controls.rejectionReason.dirty) &&
      !this.formValue().rejectionReason?.trim()
    );
  });

  constructor() {
    let required = false;
    this.form.controls.rejectedQuantity.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((quantity) => {
        const nextRequired = (parseDecimal(quantity) ?? 0) > 0;
        if (nextRequired !== required) {
          required = nextRequired;
          this.form.controls.rejectionReason.markAsUntouched();
          this.form.controls.rejectionReason.markAsPristine();
          this.dialogError.set(null);
        }
      });
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    effect(() => {
      this.context();
      this.listStatus();
      this.inspectionSequence++;
      this.detailSequence++;
      this.inspecting.set(null);
      this.receiving.set(null);
      this.expanded.set(null);
      this.downgradedPrices = null;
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
   * Labels a member orchard.
   * @param orchardId - Orchard UUID.
   * @returns {string} Orchard label.
   */
  protected orchardLabel(orchardId: string): string {
    return labelOf(this.context().lookups.orchards, orchardId);
  }

  /**
   * Labels the unit of a contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit label.
   */
  protected unitLabel(contractItemId: string): string {
    const ctx = this.context();
    return shortLabelOf(ctx.lookups.units, ctx.items.find((i) => i.id === contractItemId)?.unitId);
  }

  /**
   * Reads the unit of a listed lot.
   * @param lotId - Lot UUID.
   * @returns {string} Unit code, or an empty text when the lot is no longer listed.
   */
  private unitOfLot(lotId: string): string {
    const row = this.lots().find((lot) => lot.id === lotId);
    return row ? this.unitLabel(row.contractItemId) : '';
  }

  /**
   * Loads every lot of every contract item for the selected status.
   * @returns {Promise<void>} Completion of the list requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const items = this.context().items;
    const status = this.listStatus() ?? undefined;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const perItem = await Promise.all(
        items.map(async (item) => {
          const lots = await collectPages((pageNumber) =>
            this.service.listDeliveryLots({
              itemId: item.id,
              status,
              pageNumber,
              pageSize: LOOKUP_PAGE_SIZE,
            }),
          );
          return lots
            .filter(
              (lot) => !this.queue() || lot.status === 'Delivered' || lot.status === 'Received',
            )
            .map((lot) => ({ ...lot, contractItemId: item.id }));
        }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.lots.set(
        perItem
          .flat()
          .sort((a, b) =>
            a.deliveredAt < b.deliveredAt ? 1 : a.deliveredAt > b.deliveredAt ? -1 : 0,
          ),
      );
      if (this.expanded() !== null) {
        const id = this.expandedLot()?.id ?? null;
        this.expanded.set(id);
        void this.readLotDetail(id);
      }
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) {
        this.loadFailed.set(true);
        this.error.set(featureError(error));
      }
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
      const detail = await this.service.getDeliveryLot({ id });
      if (!this.destroy.destroyed && ticket === this.detailSequence) this.detail.set(detail);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.detailSequence)
        this.detailError.set(featureError(error));
    }
  }

  /**
   * Opens the inspection dialog with the latest version of the lot.
   * @param lot - Lot awaiting inspection.
   * @returns {Promise<void>} Completion of the detail read.
   */
  protected async startInspection(lot: DeliveryLotDetailDto): Promise<void> {
    this.modalAttempt++;
    this.dialogError.set(null);
    const ticket = ++this.inspectionSequence;
    try {
      const latest = await this.service.getDeliveryLot({ id: lot.id });
      if (
        this.destroy.destroyed ||
        ticket !== this.inspectionSequence ||
        latest.status !== 'Received'
      )
        return;
      const hasPrice = await this.itemHasDowngradedPrice(latest.supplyRequestItemId);
      if (this.destroy.destroyed || ticket !== this.inspectionSequence) return;
      const permitted = latest.phiAssessment?.permitsAcceptance === true;
      const base = String(inspectedBase(latest));
      this.formUnit = this.unitOfLot(lot.id);
      this.form.reset({
        acceptedQuantity: permitted ? base : '0',
        rejectedQuantity: permitted ? '0' : base,
        qualityResult: '',
        rejectionReason: '',
        downgradedQuantity: '0',
        returnedQuantity: permitted ? '0' : base,
        destroyedQuantity: '0',
        destructionReason: '',
        correctionReason: '',
      });
      this.hasDowngradedPrice.set(hasPrice);
      this.form.controls.correctionReason.disable();
      this.correcting.set(false);
      this.inspecting.set(latest);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    }
  }

  /**
   * Opens the inspection form prefilled with the current result of an inspected lot (UC-029 Alt 11.1).
   * @param lot - Inspected lot of an open contract.
   * @returns {Promise<void>} Completion of the lot reload.
   */
  protected async startCorrection(lot: DeliveryLotDetailDto): Promise<void> {
    this.modalAttempt++;
    this.dialogError.set(null);
    const ticket = ++this.inspectionSequence;
    try {
      const latest = await this.service.getDeliveryLot({ id: lot.id });
      if (
        this.destroy.destroyed ||
        ticket !== this.inspectionSequence ||
        latest.status !== 'Inspected'
      )
        return;
      const hasPrice = await this.itemHasDowngradedPrice(latest.supplyRequestItemId);
      if (this.destroy.destroyed || ticket !== this.inspectionSequence) return;
      const rejected = latest.rejectedQuantity ?? 0;
      const legacy =
        rejected > 0 &&
        latest.downgradedQuantity == null &&
        latest.returnedQuantity == null &&
        latest.destroyedQuantity == null;
      this.formUnit = this.unitOfLot(lot.id);
      this.form.reset({
        acceptedQuantity: String(latest.acceptedQuantity ?? inspectedBase(latest)),
        rejectedQuantity: String(rejected),
        qualityResult: latest.qualityResult ?? '',
        rejectionReason: latest.rejectionReason ?? '',
        downgradedQuantity: String(latest.downgradedQuantity ?? 0),
        returnedQuantity: String(legacy ? rejected : (latest.returnedQuantity ?? 0)),
        destroyedQuantity: String(latest.destroyedQuantity ?? 0),
        destructionReason: latest.destructionReason ?? '',
        correctionReason: '',
      });
      this.hasDowngradedPrice.set(hasPrice);
      this.form.controls.correctionReason.enable();
      this.correcting.set(true);
      this.inspecting.set(latest);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) {
        this.loadFailed.set(false);
        this.error.set(featureError(error));
      }
    }
  }

  /**
   * Fills the rejected quantity so the two quantities add up to the weighed quantity, and
   * puts the whole rejected quantity under "returned to the orchard" until the user splits it.
   * @returns {void}
   */
  protected balanceRejected(): void {
    const lot = this.inspecting();
    const accepted = parseDecimal(this.form.controls.acceptedQuantity.value);
    if (!lot || accepted === null || accepted > inspectedBase(lot)) return;
    const rest = Math.round((inspectedBase(lot) - accepted) * 10_000) / 10_000;
    this.form.controls.rejectedQuantity.setValue(String(rest));
    this.form.patchValue({
      downgradedQuantity: '0',
      returnedQuantity: String(rest),
      destroyedQuantity: '0',
    });
  }

  /**
   * Reads whether the supply request item of a lot has a substandard purchase price.
   * @param supplyRequestItemId - Supply request item UUID of the lot.
   * @returns {Promise<boolean>} True when the item has a substandard purchase price.
   */
  private async itemHasDowngradedPrice(supplyRequestItemId: string): Promise<boolean> {
    if (!this.downgradedPrices) {
      const contractId = this.context().contractId;
      const requests = await collectPages((pageNumber) =>
        this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      this.downgradedPrices = new Map(
        requests
          .filter((r) => r.outputContractId === contractId)
          .flatMap((r) => r.items.map((i) => [i.id, i.downgradedMemberPrice ?? null] as const)),
      );
    }
    return (this.downgradedPrices.get(supplyRequestItemId) ?? null) !== null;
  }

  /**
   * Opens the receipt dialog to weigh a lot awaiting receipt, or to correct the weighing of a received lot.
   * @param lot - Lot awaiting receipt or inspection.
   * @param correct - True to correct an earlier weighing.
   * @returns {Promise<void>} Completion of the lot reload.
   */
  protected async startReceipt(lot: DeliveryLotDetailDto, correct = false): Promise<void> {
    this.dialogError.set(null);
    const ticket = ++this.receiptSequence;
    try {
      const latest = await this.service.getDeliveryLot({ id: lot.id });
      if (
        this.destroy.destroyed ||
        ticket !== this.receiptSequence ||
        latest.status !== (correct ? 'Received' : 'Delivered')
      )
        return;
      this.formUnit = this.unitOfLot(lot.id);
      this.receiptForm.reset({
        receivedQuantity: String(latest.receivedQuantity ?? latest.deliveredQuantity),
        weighingNote: latest.weighingNote ?? '',
        correctionReason: '',
      });
      if (correct) this.receiptForm.controls.correctionReason.enable();
      else this.receiptForm.controls.correctionReason.disable();
      this.correctingReceipt.set(correct);
      this.receiving.set(latest);
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.error.set(featureError(error));
    }
  }

  /**
   * Closes the receipt dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closeReceipt(visible: boolean): void {
    if (!visible && !this.saving()) this.receiving.set(null);
  }

  /**
   * Saves the weighing, or its correction, after the client-side note check.
   * @returns {Promise<void>} Completion of the receipt request.
   */
  protected async receive(): Promise<void> {
    const lot = this.receiving();
    if (!lot || this.saving()) return;
    this.receiptForm.markAllAsTouched();
    const value = this.receiptForm.getRawValue();
    if (this.receiptForm.invalid) return;
    if (this.needsNote() && !value.weighingNote.trim()) return;
    const ticket = this.receiptSequence;
    const correct = this.correctingReceipt();
    this.saving.set(true);
    this.dialogError.set(null);
    const body = {
      rowVersion: lot.rowVersion,
      receivedQuantity: parseDecimal(value.receivedQuantity),
      weighingNote: value.weighingNote.trim() || null,
    };
    try {
      if (correct)
        await this.service.correctReceipt({
          id: lot.id,
          body: { ...body, reason: value.correctionReason.trim() },
        });
      else await this.service.receiveDeliveryLot({ id: lot.id, body });
      if (this.destroy.destroyed || ticket !== this.receiptSequence) return;
      this.receiving.set(null);
      this.announce(correct ? 'Weighing corrected.' : 'Lot received.');
      this.changed.emit();
      await this.load();
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.receiptSequence) return;
      const failure = featureError(error);
      this.dialogError.set(failure);
      if (failure?.conflict) {
        try {
          const latest = await this.service.getDeliveryLot({ id: lot.id });
          if (!this.destroy.destroyed && ticket === this.receiptSequence)
            this.receiving.set(latest);
        } catch {
          // Keep the draft visible.
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Closes the inspection dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closeInspection(visible: boolean): void {
    if (!visible && !this.saving()) this.inspecting.set(null);
  }

  /**
   * Submits the inspection after the client-side mass and reason checks.
   * @returns {Promise<void>} Completion of the inspect request.
   */
  protected async inspect(): Promise<void> {
    const lot = this.inspecting();
    if (!lot || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    const value = this.form.getRawValue();
    if (this.form.invalid || !this.balanced() || !this.inspectionPermitted()) return;
    if (this.needsReason() && !value.rejectionReason.trim()) return;
    if (!this.dispositionOk()) return;
    if (this.needsDestructionReason() && !value.destructionReason.trim()) return;
    const ticket = this.inspectionSequence;
    const scope = this.context().contractId;
    const targetAtSubmit = this.inspecting();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.inspecting() === targetAtSubmit;
    this.saving.set(true);
    this.dialogError.set(null);
    const body = {
      rowVersion: lot.rowVersion,
      acceptedQuantity: parseDecimal(value.acceptedQuantity),
      rejectedQuantity: parseDecimal(value.rejectedQuantity),
      qualityResult: value.qualityResult.trim(),
      rejectionReason: value.rejectionReason.trim() || null,
      ...(this.needsReason()
        ? {
            downgradedQuantity: parseDecimal(value.downgradedQuantity) ?? 0,
            returnedQuantity: parseDecimal(value.returnedQuantity) ?? 0,
            destroyedQuantity: parseDecimal(value.destroyedQuantity) ?? 0,
            destructionReason: value.destructionReason.trim() || null,
          }
        : {}),
    };
    const correcting = this.correcting();
    try {
      if (correcting)
        await this.service.correctInspection({
          id: lot.id,
          body: { ...body, reason: value.correctionReason.trim() },
        });
      else await this.service.inspectDeliveryLot({ id: lot.id, body });
      if (!owns() || ticket !== this.inspectionSequence) return;
      this.inspecting.set(null);
      void this.modalToast.show({
        key: correcting ? 'Inspection result corrected.' : 'Inspection recorded.',
        severity: 'success',
        owns: ownsScope,
      });
      this.changed.emit();
      await this.load();
    } catch (error: unknown) {
      if (!owns() || ticket !== this.inspectionSequence) return;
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
        failure?.conflict ||
        code === API_ERROR_CODES.DeliveryLot_PhiViolation ||
        code === API_ERROR_CODES.DeliveryLot_PhiEvidenceInsufficient
      ) {
        this.inspecting.set({ ...lot, rowVersion: '' });
        try {
          const latest = await this.service.getDeliveryLot({ id: lot.id });
          if (ownsScope() && ticket === this.inspectionSequence) this.inspecting.set(latest);
        } catch {
          // Keep the draft visible with the stale token removed.
        }
      }
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Announces a finished action as a success toast.
   * @param key - Translation key of the message.
   * @returns {void}
   */
  private announce(key: string): void {
    this.modalToast.show({ key, severity: 'success', owns: () => !this.destroy.destroyed });
  }
}
