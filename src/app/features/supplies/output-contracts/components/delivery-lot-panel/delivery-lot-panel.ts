import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterChangePayload,
  FilterField,
} from '@shared/components/app-filter/models/filter.model';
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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { DeliveryLotDetailResponse as DeliveryLotDetailDto, DeliveryLotStatus } from '@api/models';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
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
  massBalanced,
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
    AppFilterComponent,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    PhiAssessment,
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    Message,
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
  private modalAttempt = 0;
  private sequence = 0;
  private inspectionSequence = 0;
  private detailSequence = 0;
  readonly context = input.required<ContractContext>();
  /** When true the panel is the inspection queue: only lots awaiting inspection are listed. */
  readonly queue = input(false);
  /** Emits after a lot has been inspected. */
  readonly changed = output<void>();
  protected readonly lots = signal<LotRow[]>([]);
  protected readonly status = signal<DeliveryLotStatus | null>(null);
  /** Status the list is loaded with: the queue always shows lots awaiting inspection. */
  protected readonly listStatus = computed<DeliveryLotStatus | null>(() =>
    this.queue() ? 'Delivered' : this.status(),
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
  protected readonly detailError = signal<FeatureError | null>(null);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly evidenceRoute = ROUTE_LINKS.cropSeasonPhiEvidence.router;
  protected readonly statusLabel = lotStatusLabel;
  protected readonly statusSeverity = lotStatusSeverity;
  protected readonly filterFields: readonly FilterField[] = [
    {
      key: 'status',
      inputId: 'lot-status',
      type: 'select',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      options: [
        { value: 'Delivered', labelKey: 'Awaiting inspection' },
        { value: 'Inspected', labelKey: 'Inspected' },
        { value: 'Cancelled', labelKey: 'Lot cancelled' },
      ],
    },
  ];

  /**
   * Applies a delivery status filter immediately.
   * @param change - Current filter values.
   */
  protected onStatusFilterChange({ values }: FilterChangePayload): void {
    const status = values['status'];
    this.status.set(
      status === 'Delivered' || status === 'Inspected' || status === 'Cancelled' ? status : null,
    );
  }

  protected readonly form = new FormGroup({
    acceptedQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: true })],
    }),
    rejectedQuantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: true })],
    }),
    qualityResult: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(500)],
    }),
    grade: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    rejectionReason: new FormControl('', {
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

  /** Whether accepted plus rejected equals the delivered quantity of the lot being inspected. */
  protected readonly balanced = computed(() => {
    const lot = this.inspecting();
    const value = this.formValue();
    if (!lot) return false;
    return massBalanced(
      lot.deliveredQuantity,
      parseDecimal(value.acceptedQuantity),
      parseDecimal(value.rejectedQuantity),
    );
  });

  /** Whether the dialog may be saved: a new inspection follows the PHI rule, a correction (no PHI check) needs an inspected lot. */
  protected readonly inspectionPermitted = computed(() => {
    const lot = this.inspecting();
    if (this.correcting()) return !!lot?.rowVersion && lot.status === 'Inspected';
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
      this.expanded.set(null);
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
          return lots.map((lot) => ({ ...lot, contractItemId: item.id }));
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
        latest.status !== 'Delivered'
      )
        return;
      const permitted = latest.phiAssessment?.permitsAcceptance === true;
      this.form.reset({
        acceptedQuantity: permitted ? String(latest.deliveredQuantity) : '0',
        rejectedQuantity: permitted ? '0' : String(latest.deliveredQuantity),
        qualityResult: '',
        grade: '',
        rejectionReason: '',
        correctionReason: '',
      });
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
      this.form.reset({
        acceptedQuantity: String(latest.acceptedQuantity ?? latest.deliveredQuantity),
        rejectedQuantity: String(latest.rejectedQuantity ?? 0),
        qualityResult: latest.qualityResult ?? '',
        grade: latest.grade ?? '',
        rejectionReason: latest.rejectionReason ?? '',
        correctionReason: '',
      });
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
   * Fills the rejected quantity so the two quantities add up to the delivered quantity.
   * @returns {void}
   */
  protected balanceRejected(): void {
    const lot = this.inspecting();
    const accepted = parseDecimal(this.form.controls.acceptedQuantity.value);
    if (!lot || accepted === null || accepted > lot.deliveredQuantity) return;
    const rest = Math.round((lot.deliveredQuantity - accepted) * 10_000) / 10_000;
    this.form.controls.rejectedQuantity.setValue(String(rest));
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
      grade: value.grade.trim() || null,
      rejectionReason: value.rejectionReason.trim() || null,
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
}
