import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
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
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AllocationPair,
  AllocationPreviewResponse as AllocationPreviewDto,
  ContractCommitmentItemSummaryResponse as ContractCommitmentItemSummaryDto,
  ContractFulfillmentContributionResponse as ContractFulfillmentContributionDto,
  OrchardCommitmentDetailResponse as OrchardCommitmentDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { ProgressBar } from 'primeng/progressbar';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  allocationWarningLabel,
  collectPages,
  contractItemLabel,
  labelOf,
  progressPercent,
  shortLabelOf,
  LOOKUP_PAGE_SIZE,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

/**
 * One editable allocation row: a supply request item for one orchard.
 */
export interface AllocationRow {
  readonly key: string;
  readonly supplyRequestItemId: string;
  readonly contractItemId: string;
  readonly memberOrchardId: string;
  readonly committed: number | null;
  /** Whether the orchard's commitment awaits reconfirmation of changed terms. */
  readonly needsReconfirmation: boolean;
  readonly control: FormControl<string>;
}

/** Part of the allocation workspace shown by the panel. */
export type AllocationSection = 'commitments' | 'plan';

@Component({
  selector: 'app-allocation-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    FormsModule,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Checkbox,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    ProgressBar,
    Select,
    Tag,
    Textarea,
  ],
  templateUrl: './allocation-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocationPanel {
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private modalAttempt = 0;
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  /** Which part of the workspace this panel shows: commitments received, or the allocation plan. */
  readonly section = input<AllocationSection>('plan');
  /** Emits after an allocation plan has been applied. */
  readonly changed = output<void>();
  protected readonly summary = signal<ContractCommitmentItemSummaryDto[]>([]);
  protected readonly commitments = signal<OrchardCommitmentDetailDto[]>([]);
  protected readonly contributions = signal<ContractFulfillmentContributionDto[]>([]);
  /** One card per contract item: commitment totals with that item's orchard commitments. */
  protected readonly commitmentCards = computed(() => {
    const commitments = this.commitments();
    return this.summary().map((row) => ({
      row,
      percent: progressPercent(row.totalCommitted, row.requiredQuantity),
      entries: commitments.filter((c) => c.contractItemId === row.contractItemId),
    }));
  });
  protected readonly supplyRequests = signal<SupplyRequestDetailDto[]>([]);
  protected readonly rows = signal<AllocationRow[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly preview = signal<AllocationPreviewDto | null>(null);
  protected readonly busy = signal(false);
  /** Rows whose new allocation is below what the orchard already delivered (MSG-86), by row key. */
  protected readonly belowDelivered = signal<ReadonlySet<string>>(new Set());
  protected readonly confirmBelowTarget = signal(false);
  protected readonly confirmAboveCommitment = signal(false);
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });
  protected readonly newItemId = signal<string | null>(null);
  protected readonly newOrchardId = signal<string | null>(null);
  protected readonly warningLabel = allocationWarningLabel;

  /** Published supply request items of this contract, offered when adding a row. */
  protected readonly requestItemOptions = computed(() =>
    this.supplyRequests()
      .filter((r) => r.status === 'Published')
      .flatMap((r) =>
        r.items.map((item) => ({
          id: item.id,
          contractItemId: item.contractItemId,
          label: `${r.requestCode} · ${this.itemLabel(item.contractItemId)}`,
        })),
      ),
  );

  /** Active orchards offered when adding a row. */
  protected readonly orchardOptions = computed(() =>
    this.context().lookups.orchards.filter((o) => o.active),
  );

  protected readonly hasBelowTarget = computed(
    () =>
      this.preview()?.warnings.some((w) => w.code === 'ContractAllocation.BelowTarget') ?? false,
  );
  protected readonly hasAboveCommitment = computed(
    () =>
      this.preview()?.warnings.some((w) => w.code === 'ContractAllocation.AboveCommitment') ??
      false,
  );

  constructor() {
    effect(() => {
      this.context();
      untracked(() => void this.load());
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string | null | undefined): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
    );
  }

  /**
   * Labels a unit of this contract's lookups.
   * @param unitId - Unit UUID.
   * @returns {string} Unit label.
   */
  protected unitLabel(unitId: string | null | undefined): string {
    return shortLabelOf(this.context().lookups.units, unitId);
  }

  /**
   * Labels a member orchard.
   * @param orchardId - Orchard UUID.
   * @returns {string} Orchard label.
   */
  protected orchardLabel(orchardId: string | null | undefined): string {
    return labelOf(this.context().lookups.orchards, orchardId);
  }

  /**
   * Current allocation of an orchard on a contract item, from the fulfillment read model.
   * @param contractItemId - Contract item UUID.
   * @param orchardId - Orchard UUID.
   * @returns {number} Allocated quantity, zero when none.
   */
  protected currentAllocation(contractItemId: string, orchardId: string): number {
    return (
      this.contributions().find(
        (c) => c.contractItemId === contractItemId && c.memberOrchardId === orchardId,
      )?.totalAllocated ?? 0
    );
  }

  /**
   * Loads commitment totals, commitments, current allocations and supply requests.
   * @returns {Promise<void>} Completion of all reads.
   */
  /**
   * Quantity the orchard has already delivered for a contract item: inspected lots by accepted
   * quantity plus lots still awaiting inspection (cancelled lots are not counted).
   * @param contractItemId - Contract item UUID.
   * @param orchardId - Member orchard UUID.
   * @returns {number} Delivered quantity read from the fulfillment progress.
   */
  protected deliveredQuantity(contractItemId: string, orchardId: string): number {
    const c = this.contributions().find(
      (x) => x.contractItemId === contractItemId && x.memberOrchardId === orchardId,
    );
    return c ? c.totalAccepted + c.pendingInspectionQuantity : 0;
  }

  /**
   * Marks the rows below the delivered quantity when the backend rejects the plan with MSG-86.
   * @param error - Error from preview or apply.
   * @returns {boolean} Whether the error was the below-delivered rule.
   */
  private markBelowDelivered(error: unknown): boolean {
    if (
      extractProblemDetails(error)?.errorCode !==
      API_ERROR_CODES.ContractAllocation_BelowDeliveredQuantity
    )
      return false;
    const keys = this.rows()
      .filter(
        (r) =>
          (parseDecimal(r.control.value) ?? 0) <
          this.deliveredQuantity(r.contractItemId, r.memberOrchardId),
      )
      .map((r) => r.key);
    this.belowDelivered.set(new Set(keys));
    return true;
  }

  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const id = this.context().contractId;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const [summary, commitments, contributions, requests] = await Promise.all([
        this.service.commitmentSummary({ id }),
        collectPages((pageNumber) =>
          this.service.listCommitments({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
        collectPages((pageNumber) =>
          this.service.fulfillmentContributions({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
        collectPages((pageNumber) =>
          this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.summary.set(summary.items);
      this.commitments.set(commitments);
      this.contributions.set(contributions);
      this.supplyRequests.set(requests.filter((r) => r.outputContractId === id));
      this.rows.set(
        commitments.map((c) =>
          this.row(
            c.supplyRequestItemId,
            c.contractItemId,
            c.memberOrchardId,
            c.committedQuantity,
            c.needsReconfirmation,
          ),
        ),
      );
      this.preview.set(null);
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
   * Builds an editable row prefilled with the current allocation, or the commitment when none.
   * @param supplyRequestItemId - Supply request item UUID.
   * @param contractItemId - Contract item UUID.
   * @param memberOrchardId - Orchard UUID.
   * @param committed - Committed quantity, or null when the orchard did not commit.
   * @param needsReconfirmation - Whether the commitment awaits reconfirmation of changed terms.
   * @returns {AllocationRow} Editable row.
   */
  private row(
    supplyRequestItemId: string,
    contractItemId: string,
    memberOrchardId: string,
    committed: number | null,
    needsReconfirmation = false,
  ): AllocationRow {
    const current = this.currentAllocation(contractItemId, memberOrchardId);
    const start = current > 0 ? current : (committed ?? 0);
    const control = new FormControl(String(start), {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: true })],
    });
    const key = `${supplyRequestItemId}:${memberOrchardId}`;
    control.valueChanges.subscribe(() => {
      this.preview.set(null);
      if (this.belowDelivered().has(key))
        this.belowDelivered.update((keys) => new Set([...keys].filter((k) => k !== key)));
    });
    return {
      key,
      supplyRequestItemId,
      contractItemId,
      memberOrchardId,
      committed,
      needsReconfirmation,
      control,
    };
  }

  /**
   * Adds an allocation row for an orchard that did not commit to the chosen item.
   * @returns {void}
   */
  protected addRow(): void {
    const itemId = this.newItemId();
    const orchardId = this.newOrchardId();
    const option = this.requestItemOptions().find((o) => o.id === itemId);
    if (!option || !orchardId) return;
    const key = `${option.id}:${orchardId}`;
    if (this.rows().some((r) => r.key === key)) return;
    this.rows.update((rows) => [
      ...rows,
      this.row(option.id, option.contractItemId, orchardId, null),
    ]);
    this.newOrchardId.set(null);
    this.preview.set(null);
  }

  /**
   * Collects the plan from the rows, or null when a quantity is invalid.
   * @returns {AllocationPair[] | null} Allocation pairs.
   */
  private pairs(): AllocationPair[] | null {
    const rows = this.rows();
    rows.forEach((r) => r.control.markAsTouched());
    if (!rows.length || rows.some((r) => r.control.invalid)) return null;
    return rows.map((r) => ({
      supplyRequestItemId: r.supplyRequestItemId,
      memberOrchardId: r.memberOrchardId,
      quantity: parseDecimal(r.control.value) ?? 0,
    }));
  }

  /**
   * Requests a server preview of the plan with its warnings.
   * @returns {Promise<void>} Completion of the preview request.
   */
  protected async runPreview(): Promise<void> {
    this.modalAttempt++;
    const pairs = this.pairs();
    if (!pairs || this.busy()) return;
    this.busy.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    this.belowDelivered.set(new Set());
    try {
      const preview = await this.service.previewAllocation({
        id: this.context().contractId,
        body: { pairs },
      });
      if (this.destroy.destroyed) return;
      this.confirmBelowTarget.set(false);
      this.confirmAboveCommitment.set(false);
      this.reason.reset();
      this.preview.set(preview);
    } catch (error: unknown) {
      if (this.destroy.destroyed) return;
      this.markBelowDelivered(error);
      this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.busy.set(false);
    }
  }

  /**
   * Applies the previewed plan with the confirmations the warnings require.
   * @returns {Promise<void>} Completion of the apply request.
   */
  protected async apply(): Promise<void> {
    const preview = this.preview();
    if (!preview || this.busy() || this.reason.invalid) return;
    if (this.hasBelowTarget() && !this.confirmBelowTarget()) return;
    if (this.hasAboveCommitment() && !this.confirmAboveCommitment()) return;
    const scope = this.context().contractId;
    const targetAtSubmit = this.preview();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.preview() === targetAtSubmit;
    this.busy.set(true);
    try {
      const result = await this.service.applyAllocation({
        id: this.context().contractId,
        body: {
          pairs: preview.pairs,
          snapshotToken: preview.snapshotToken,
          rowVersion: preview.rowVersion,
          confirmBelowTarget: this.confirmBelowTarget(),
          confirmAboveCommitment: this.confirmAboveCommitment(),
          reason: this.reason.value.trim() || null,
        },
      });
      if (!owns()) return;
      this.preview.set(null);
      void this.modalToast.show({
        key: result.changedCount
          ? 'Allocation applied.'
          : 'Allocation unchanged; nothing to apply.',
        severity: 'success',
        owns: ownsScope,
      });
      this.changed.emit();
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      if (this.markBelowDelivered(error)) {
        this.preview.set(null);
        this.error.set(featureError(error));
      } else {
        const failure = featureError(error);
        if (failure)
          void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
      }
    } finally {
      if (!this.destroy.destroyed) this.busy.set(false);
    }
  }

  /**
   * Closes the preview dialog unless a request is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closePreview(visible: boolean): void {
    if (!visible && !this.busy()) this.preview.set(null);
  }
}
