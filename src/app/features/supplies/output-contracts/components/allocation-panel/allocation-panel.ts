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
  CommitmentAdjustmentResponse as CommitmentAdjustmentDto,
  ContractAllocationResponse as ContractAllocationDto,
  ContractCommitmentItemSummaryResponse as ContractCommitmentItemSummaryDto,
  OrchardCommitmentDetailResponse as OrchardCommitmentDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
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

/**
 * Key of a quota: one orchard has one quota per supply request item.
 * @param pair - Supply request item and orchard.
 * @returns {string} Key shared by quotas and plan rows.
 */
function allocationKey(
  pair: Pick<AllocationRow, 'supplyRequestItemId' | 'memberOrchardId'>,
): string {
  return `${pair.supplyRequestItemId}:${pair.memberOrchardId}`;
}

/**
 * Whether a quota still says something: a quantity is offered, or the orchard declined it.
 * @param allocation - Quota of the contract.
 * @returns {boolean} False for a quota that was set back to zero.
 */
function isShown(allocation: ContractAllocationDto): boolean {
  return allocation.allocatedQuantity > 0 || allocation.responseStatus === 'Declined';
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
  /** Asks the workspace to open the supply requests, the step this panel depends on. */
  readonly supplyRequestsOpened = output<void>();
  protected readonly summary = signal<ContractCommitmentItemSummaryDto[]>([]);
  protected readonly commitments = signal<OrchardCommitmentDetailDto[]>([]);
  /** Quotas of the contract keyed by supply request item and orchard. */
  protected readonly allocations = signal<ReadonlyMap<string, ContractAllocationDto>>(new Map());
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
  /** True once the supply requests of this contract have been read. */
  protected readonly loaded = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  /** Failure of the close-registration or decision dialog, shown inside it. */
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly preview = signal<AllocationPreviewDto | null>(null);
  /** Pairs the open preview was made for; applying must send exactly these, not the whole plan. */
  private previewed: AllocationPair[] = [];
  protected readonly busy = signal(false);
  /** Rows whose new allocation is below what the orchard already delivered (MSG-86), by row key. */
  protected readonly belowDelivered = signal<ReadonlySet<string>>(new Set());
  protected readonly confirmBelowTarget = signal(false);
  protected readonly confirmAboveCommitment = signal(false);
  protected readonly confirmAboveTarget = signal(false);
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });
  /** Commitment adjustment requests of this contract (UC-094). */
  protected readonly adjustments = signal<CommitmentAdjustmentDto[]>([]);
  /** Supply request whose registration is being closed, or null. */
  protected readonly closing = signal<SupplyRequestDetailDto | null>(null);
  /** Adjustment request being decided, with the chosen decision. */
  protected readonly deciding = signal<{
    readonly adjustment: CommitmentAdjustmentDto;
    readonly decision: 'Approve' | 'Reject';
  } | null>(null);
  protected readonly decisionNote = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });
  /** Published supply requests of this contract, to close their registration before allocating. */
  protected readonly openRequests = computed(() =>
    this.supplyRequests().filter((r) => r.status === 'Published'),
  );
  /** Whether the orchards were never asked: nothing can be committed or allocated before that. */
  protected readonly notAskedYet = computed(
    () =>
      this.loaded() &&
      this.context().open &&
      !this.rows().length &&
      this.supplyRequests().every((r) => r.status === 'Draft'),
  );
  /** Whether some published supply request still takes commitments. */
  protected readonly registrationOpen = computed(() =>
    this.openRequests().some((r) => !r.registrationClosedAt),
  );
  protected readonly newItemId = signal<string | null>(null);
  protected readonly newOrchardId = signal<string | null>(null);
  protected readonly warningLabel = allocationWarningLabel;

  /**
   * Labels an adjustment request that no longer waits for a decision.
   * @param status - Status of the request.
   * @returns {string} Label key.
   */
  protected adjustmentLabel(status: string): string {
    if (status === 'Approved') return 'Approved';
    return status === 'Cancelled' ? 'No longer needed' : 'Not approved';
  }

  /** Whether rows need their request code, because the contract was asked for in several requests. */
  protected readonly severalRequests = computed(
    () => this.supplyRequests().filter((r) => r.status !== 'Draft').length > 1,
  );
  /** Published supply request items of this contract, offered when adding a row. */
  protected readonly requestItemOptions = computed(() =>
    this.supplyRequests()
      .filter((r) => r.status !== 'Draft')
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
  /** The cooperative pays for what it allocates, so more than the buyer takes is confirmed on its own (GBR-146). */
  protected readonly hasAboveTarget = computed(
    () =>
      this.preview()?.warnings.some((w) => w.code === 'ContractAllocation.AboveTarget') ?? false,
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
      ctx.items,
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
   * Finds the quota behind a plan row; the same item may be asked for in several supply requests.
   * @param row - Supply request item and orchard.
   * @returns {ContractAllocationDto | undefined} Quota, or undefined when nothing was allocated yet.
   */
  protected allocation(
    row: Pick<AllocationRow, 'supplyRequestItemId' | 'memberOrchardId'>,
  ): ContractAllocationDto | undefined {
    return this.allocations().get(allocationKey(row));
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
        (r) => (parseDecimal(r.control.value) ?? 0) < (this.allocation(r)?.deliveredQuantity ?? 0),
      )
      .map((r) => r.key);
    this.belowDelivered.set(new Set(keys));
    return true;
  }

  /**
   * Quota whose answer is worth showing: something is offered, or the orchard declined it.
   * @param row - Supply request item and orchard.
   * @returns {ContractAllocationDto | undefined} Quota with the orchard's answer.
   */
  protected response(
    row: Pick<AllocationRow, 'supplyRequestItemId' | 'memberOrchardId'>,
  ): ContractAllocationDto | undefined {
    const allocation = this.allocation(row);
    return allocation && isShown(allocation) ? allocation : undefined;
  }

  /**
   * Labels the supply request item of an adjustment request.
   * @param supplyRequestItemId - Supply request item UUID.
   * @returns {string} Request code and product.
   */
  protected requestItemLabel(supplyRequestItemId: string): string {
    for (const r of this.supplyRequests()) {
      const item = r.items.find((i) => i.id === supplyRequestItemId);
      if (item) return `${r.requestCode} · ${this.itemLabel(item.contractItemId)}`;
    }
    return '—';
  }

  /**
   * Code of the supply request a plan row belongs to.
   * @param supplyRequestItemId - Supply request item UUID.
   * @returns {string} Request code, or a dash when unknown.
   */
  protected requestCode(supplyRequestItemId: string): string {
    return (
      this.supplyRequests().find((r) => r.items.some((i) => i.id === supplyRequestItemId))
        ?.requestCode ?? '—'
    );
  }

  /**
   * Loads commitment totals, commitments, current allocations, supply requests and adjustment requests.
   * @returns {Promise<void>} Completion of all reads.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const id = this.context().contractId;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    try {
      const [summary, commitments, allocations, requests, adjustments] = await Promise.all([
        this.service.commitmentSummary({ id }),
        collectPages((pageNumber) =>
          this.service.listCommitments({ id, pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
        this.service.contractAllocations(id),
        collectPages((pageNumber) =>
          this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
        ),
        this.service.adjustments(id),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.summary.set(summary.items);
      this.commitments.set(commitments);
      this.allocations.set(new Map(allocations.map((a) => [allocationKey(a), a])));
      this.supplyRequests.set(requests.filter((r) => r.outputContractId === id));
      this.loaded.set(true);
      this.adjustments.set(adjustments);
      const committed = new Set(commitments.map(allocationKey));
      this.rows.set([
        ...commitments.map((c) => this.row(c, c.committedQuantity, c.needsReconfirmation)),
        // A quota may exist without a commitment: allocated directly, or the commitment was withdrawn.
        ...allocations
          .filter((a) => isShown(a) && !committed.has(allocationKey(a)))
          .map((a) => this.row(a, null)),
      ]);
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
   * Builds an editable row prefilled with the current quota, or with the commitment when nothing is allocated yet.
   * @param pair - Supply request item, contract item and orchard of the row.
   * @param committed - Committed quantity; null for an orchard without a commitment.
   * @param needsReconfirmation - Whether the commitment follows older terms.
   * @returns {AllocationRow} Row bound to its own control.
   */
  private row(
    pair: Pick<AllocationRow, 'supplyRequestItemId' | 'contractItemId' | 'memberOrchardId'>,
    committed: number | null,
    needsReconfirmation = false,
  ): AllocationRow {
    const { supplyRequestItemId, contractItemId, memberOrchardId } = pair;
    const allocation = this.allocation(pair);
    const current = allocation?.allocatedQuantity ?? 0;
    // An orchard that declined keeps its current allocation; the commitment is no longer a sensible default.
    const declined = allocation?.responseStatus === 'Declined';
    const start =
      current > 0 || declined || this.isInactive(memberOrchardId) ? current : (committed ?? 0);
    const unitId = this.context().items.find((i) => i.id === contractItemId)?.unitId;
    const control = new FormControl(String(start), {
      nonNullable: true,
      validators: [Validators.required, quantityValidator(() => this.unitLabel(unitId), true)],
    });
    const key = allocationKey(pair);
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
    const key = allocationKey({ supplyRequestItemId: option.id, memberOrchardId: orchardId });
    if (this.rows().some((r) => r.key === key)) return;
    this.rows.update((rows) => [
      ...rows,
      this.row(
        {
          supplyRequestItemId: option.id,
          contractItemId: option.contractItemId,
          memberOrchardId: orchardId,
        },
        null,
      ),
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
    const pairs = rows
      .map((r) => ({
        supplyRequestItemId: r.supplyRequestItemId,
        memberOrchardId: r.memberOrchardId,
        quantity: parseDecimal(r.control.value) ?? 0,
      }))
      // The server refuses a plan that names an inactive orchard, so its unchanged quota is left out.
      .filter(
        (pair) =>
          !this.isInactive(pair.memberOrchardId) ||
          pair.quantity !== (this.allocation(pair)?.allocatedQuantity ?? 0),
      );
    return pairs.length ? pairs : null;
  }

  /**
   * Whether an orchard was deactivated since it committed.
   * @param orchardId - Orchard UUID.
   * @returns {boolean} True only for an orchard known to be inactive.
   */
  private isInactive(orchardId: string): boolean {
    return this.context().lookups.orchards.some((o) => o.id === orchardId && !o.active);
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
      this.confirmAboveTarget.set(false);
      this.reason.reset();
      this.previewed = pairs;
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
    if (this.hasAboveTarget() && !this.confirmAboveTarget()) return;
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
          pairs: this.previewed,
          snapshotToken: preview.snapshotToken,
          rowVersion: preview.rowVersion,
          confirmBelowTarget: this.confirmBelowTarget(),
          confirmAboveCommitment: this.confirmAboveCommitment(),
          confirmAboveTarget: this.confirmAboveTarget(),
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
   * Closes commitment registration of the supply request in the confirmation dialog (UC-091).
   * @returns {Promise<void>} Completion of the request.
   */
  protected async confirmClose(): Promise<void> {
    const request = this.closing();
    if (!request || this.busy()) return;
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      await this.service.closeRegistration(request.id, request.rowVersion);
      if (this.destroy.destroyed) return;
      this.closing.set(null);
      this.announce('Registration closed. You can now allocate this request.');
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.busy.set(false);
    }
  }

  /**
   * Opens the close-registration confirmation.
   * @param request - Published supply request.
   * @returns {void}
   */
  protected askClose(request: SupplyRequestDetailDto): void {
    this.dialogError.set(null);
    this.closing.set(request);
  }

  /**
   * Opens the decision dialog of an adjustment request.
   * @param adjustment - Pending adjustment request.
   * @param decision - Approve or reject.
   * @returns {void}
   */
  protected askDecision(adjustment: CommitmentAdjustmentDto, decision: 'Approve' | 'Reject'): void {
    this.decisionNote.reset();
    this.dialogError.set(null);
    this.deciding.set({ adjustment, decision });
  }

  /**
   * Sends the decision of the open adjustment dialog; a rejection needs a note.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async decide(): Promise<void> {
    const current = this.deciding();
    if (!current || this.busy()) return;
    const note = this.decisionNote.value.trim();
    if (this.decisionNote.invalid || (current.decision === 'Reject' && !note)) {
      this.decisionNote.markAsTouched();
      return;
    }
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      await this.service.decideAdjustment(current.adjustment.id, {
        decision: current.decision,
        note: note || null,
        rowVersion: current.adjustment.rowVersion,
      });
      if (this.destroy.destroyed) return;
      this.deciding.set(null);
      this.announce(
        current.decision === 'Approve' ? 'Adjustment approved.' : 'Adjustment rejected.',
      );
      this.changed.emit();
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.busy.set(false);
    }
  }

  /**
   * Closes the close-registration or decision dialog unless a request is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closeDialogs(visible: boolean): void {
    if (visible || this.busy()) return;
    this.closing.set(null);
    this.deciding.set(null);
  }

  /**
   * Closes the preview dialog unless a request is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closePreview(visible: boolean): void {
    if (!visible && !this.busy()) this.preview.set(null);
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
