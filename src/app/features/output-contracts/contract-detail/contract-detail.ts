import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { FulfillmentSummaryDto, OutputContractDetailDto } from '@api/models';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { ContractLookups, EMPTY_LOOKUPS } from '../models/contract-lookups.model';
import { ContractContext } from '../models/contract-context.model';
import { OutputContractsService } from '../services/output-contracts.service';
import {
  contractItemLabel,
  contractStatusLabel,
  contractStatusSeverity,
  shortLabelOf,
  progressPercent,
} from '../utils/contract-format.util';
import { SupplyRequestPanel } from '../components/supply-request-panel/supply-request-panel';
import { AllocationPanel } from '../components/allocation-panel/allocation-panel';
import { DeliveryLotPanel } from '../components/delivery-lot-panel/delivery-lot-panel';
import { SupplementaryPanel } from '../components/supplementary-panel/supplementary-panel';
import { ContributionPanel } from '../components/contribution-panel/contribution-panel';
import { AttachmentPanel } from '../components/attachment-panel/attachment-panel';
import {
  CompleteContractDialog,
  CompletionLine,
} from '../components/complete-contract-dialog/complete-contract-dialog';
import {
  CloseContractDialog,
  CloseContractMode,
} from '../components/close-contract-dialog/close-contract-dialog';
import { AmendContractDialog } from '../components/amend-contract-dialog/amend-contract-dialog';
import { AmendmentHistoryPanel } from '../components/amendment-history-panel/amendment-history-panel';

/** Tabs of the contract workspace, in display order. */
export type ContractTab =
  | 'overview'
  | 'supply'
  | 'commitments'
  | 'allocation'
  | 'lots'
  | 'inspection'
  | 'supplementary'
  | 'contributions'
  | 'attachments'
  | 'history';

/** One entry of the workspace tab list. */
interface WorkspaceTab {
  readonly value: ContractTab;
  /** Translation key of the label. */
  readonly label: string;
  /** Step number of the fulfillment flow, or null for reference tabs. */
  readonly step: number | null;
  /** Icon class of a reference tab. */
  readonly icon: string;
  /** Whether a separator precedes the tab (start of the reference group). */
  readonly groupStart: boolean;
}

/** Workspace tabs: the overview, the fulfillment steps in order, then reference records. */
const WORKSPACE_TABS: readonly WorkspaceTab[] = [
  {
    value: 'overview',
    label: 'Contract overview',
    step: null,
    icon: 'pi pi-home',
    groupStart: false,
  },
  { value: 'supply', label: 'Supply requests', step: 1, icon: '', groupStart: false },
  { value: 'commitments', label: 'Orchard commitments', step: 2, icon: '', groupStart: false },
  { value: 'allocation', label: 'Allocation plan', step: 3, icon: '', groupStart: false },
  { value: 'lots', label: 'Delivery lots', step: 4, icon: '', groupStart: false },
  { value: 'inspection', label: 'Quality inspection', step: 5, icon: '', groupStart: false },
  { value: 'supplementary', label: 'Supplementary requests', step: 6, icon: '', groupStart: false },
  {
    value: 'contributions',
    label: 'Orchard contributions',
    step: null,
    icon: 'pi pi-chart-bar',
    groupStart: true,
  },
  {
    value: 'attachments',
    label: 'Attachments',
    step: null,
    icon: 'pi pi-paperclip',
    groupStart: false,
  },
  {
    value: 'history',
    label: 'Amendment history',
    step: null,
    icon: 'pi pi-history',
    groupStart: false,
  },
];

@Component({
  selector: 'app-contract-detail',
  imports: [
    TranslatePipe,
    RouterLink,
    DecimalPipe,
    DatePipe,
    Button,
    Message,
    ProgressBar,
    Tag,
    Tooltip,
    SupplyRequestPanel,
    AllocationPanel,
    DeliveryLotPanel,
    SupplementaryPanel,
    ContributionPanel,
    AttachmentPanel,
    CompleteContractDialog,
    CloseContractDialog,
    AmendContractDialog,
    AmendmentHistoryPanel,
  ],
  templateUrl: './contract-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly contractId = signal<string | null>(null);
  protected readonly contract = signal<OutputContractDetailDto | null>(null);
  protected readonly summary = signal<FulfillmentSummaryDto | null>(null);
  protected readonly lookups = signal<ContractLookups>(EMPTY_LOOKUPS);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly tab = signal<ContractTab>('overview');
  protected readonly completing = signal(false);
  protected readonly closing = signal(false);
  protected readonly closeMode = signal<CloseContractMode>('closeShort');
  protected readonly amending = signal(false);
  /** Number of amendments; the history tab only appears once the contract has been amended. */
  protected readonly amendmentCount = signal(0);
  /** Tabs shown in the workspace; the history tab only once the contract has been amended. */
  protected readonly tabs = computed(() =>
    WORKSPACE_TABS.filter((t) => t.value !== 'history' || this.amendmentCount() > 0),
  );
  protected readonly statusLabel = contractStatusLabel;
  protected readonly statusSeverity = contractStatusSeverity;
  protected readonly percent = progressPercent;

  /** Context shared by every workspace panel; null until the contract has loaded. */
  protected readonly context = computed<ContractContext | null>(() => {
    const contract = this.contract();
    const id = this.contractId();
    if (!contract || !id) return null;
    return {
      contractId: id,
      open: contract.status === 'Open',
      items: contract.items ?? [],
      lookups: this.lookups(),
    };
  });

  /** Summary rows joined with their contract item labels. */
  protected readonly progressRows = computed(() => {
    const contract = this.contract();
    const lookups = this.lookups();
    return (this.summary()?.items ?? []).map((row) => {
      const item = contract?.items?.find((i) => i.id === row.contractItemId);
      return {
        ...row,
        label: contractItemLabel(item, lookups),
        unit: shortLabelOf(lookups.units, row.unitId),
        price: item?.agreedUnitPrice ?? null,
      };
    });
  });

  /** Whether any lot was recorded for the contract; such a contract can only be closed short (GBR-121). */
  protected readonly hasDeliveries = computed(() =>
    this.progressRows().some((row) => row.totalDelivered > 0 || row.pendingInspectionQuantity > 0),
  );

  /** Whether a lot still awaits inspection, flagged on the inspection tab. */
  protected readonly hasPendingInspection = computed(() =>
    this.progressRows().some((row) => row.pendingInspectionQuantity > 0),
  );

  /** Contract items with their accepted totals, for the completion form. */
  protected readonly completionLines = computed<CompletionLine[]>(() =>
    this.progressRows().map((row) => ({
      contractItemId: row.contractItemId,
      label: row.label,
      unit: row.unit,
      required: row.requiredQuantity,
      accepted: row.totalAccepted,
      pending: row.pendingInspectionQuantity,
    })),
  );

  /** Accepted quantity per contract item, the floor of an amended required quantity (MSG-96). */
  protected readonly acceptedByItem = computed<Record<string, number>>(() =>
    Object.fromEntries(
      (this.summary()?.items ?? []).map((row) => [row.contractItemId, row.totalAccepted]),
    ),
  );

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('id') ?? '';
      if (!isRecordId(id)) {
        this.contractId.set(null);
        this.error.set({ key: 'Requested resource not found.', fields: {}, conflict: false });
        return;
      }
      this.contractId.set(id);
      void this.load();
    });
    void this.loadLookups();
  }

  /**
   * Loads the contract and its fulfillment summary, ignoring superseded responses.
   * @returns {Promise<void>} Completion of both requests.
   */
  protected async load(): Promise<void> {
    const id = this.contractId();
    if (!id) return;
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [contract, summary, amendments] = await Promise.all([
        this.service.getContract({ id }),
        this.service.fulfillmentSummary({ id }),
        this.service.listAmendments({ id, pageNumber: 1, pageSize: 1 }),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.contract.set(contract);
      this.summary.set(summary);
      this.amendmentCount.set(amendments.metadata.totalCount);
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Shows the completed contract returned by the server, then reloads progress.
   * @param detail - Completed contract.
   * @returns {void}
   */
  protected onCompleted(detail: OutputContractDetailDto): void {
    this.contract.set(detail);
    void this.load();
  }

  /**
   * Opens the close dialog in the given mode.
   * @param mode - Close short or cancel.
   * @returns {void}
   */
  protected openClose(mode: CloseContractMode): void {
    this.completing.set(false);
    this.closeMode.set(mode);
    this.closing.set(true);
  }

  /**
   * Reloads only the progress summary after a panel changed fulfillment data.
   * @returns {Promise<void>} Completion of the summary request.
   */
  protected async refreshSummary(): Promise<void> {
    const id = this.contractId();
    if (!id) return;
    try {
      const summary = await this.service.fulfillmentSummary({ id });
      if (!this.destroy.destroyed && id === this.contractId()) this.summary.set(summary);
    } catch {
      // The panel already reported its own success; a stale summary is refreshed on next load.
    }
  }

  /**
   * Loads catalogs and orchards used to label rows.
   * @returns {Promise<void>} Completion of the lookup request.
   */
  private async loadLookups(): Promise<void> {
    try {
      const lookups = await this.service.lookups();
      if (!this.destroy.destroyed) this.lookups.set(lookups);
    } catch {
      // Rows fall back to a dash when a label is unknown.
    }
  }

  /**
   * Switches the workspace tab.
   * @param value - Tab to show.
   * @returns {void}
   */
  protected selectTab(value: ContractTab): void {
    this.tab.set(value);
  }

  /**
   * Moves between tabs with the arrow, Home and End keys (WAI-ARIA tabs pattern).
   * @param event - Key event on a tab.
   * @returns {void}
   */
  protected onTabKey(event: KeyboardEvent): void {
    const tabs = this.tabs();
    const index = tabs.findIndex((t) => t.value === this.tab());
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length];
    if (!next) return;
    this.tab.set(next.value);
    document.getElementById(`contract-tab-${next.value}`)?.focus();
  }
}
