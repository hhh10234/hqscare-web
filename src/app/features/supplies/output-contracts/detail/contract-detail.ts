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
import {
  FulfillmentSummaryResponse as FulfillmentSummaryDto,
  OutputContractDetailResponse as OutputContractDetailDto,
} from '@api/models';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { Tag } from 'primeng/tag';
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
  'supply' | 'allocation' | 'lots' | 'supplementary' | 'contributions' | 'attachments' | 'history';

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
    Tabs,
    TabList,
    Tab,
    TabPanels,
    TabPanel,
    Tag,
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
  protected readonly registry = ROUTE_LINKS;
  protected readonly contractId = signal<string | null>(null);
  protected readonly contract = signal<OutputContractDetailDto | null>(null);
  protected readonly summary = signal<FulfillmentSummaryDto | null>(null);
  protected readonly lookups = signal<ContractLookups>(EMPTY_LOOKUPS);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly tab = signal<ContractTab>('supply');
  protected readonly completing = signal(false);
  protected readonly closing = signal(false);
  protected readonly closeMode = signal<CloseContractMode>('closeShort');
  protected readonly amending = signal(false);
  /** Number of amendments; the history tab only appears once the contract has been amended. */
  protected readonly amendmentCount = signal(0);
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
   * Switches the workspace tab from the PrimeNG tab value.
   * @param value - Selected tab value.
   * @returns {void}
   */
  protected selectTab(value: string | number | undefined): void {
    const tabs: ContractTab[] = [
      'supply',
      'allocation',
      'lots',
      'supplementary',
      'contributions',
      'attachments',
      'history',
    ];
    const next = tabs.find((t) => t === value);
    if (next) this.tab.set(next);
  }
}
