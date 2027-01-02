import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, DatePipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MenuItem } from 'primeng/api';
import { Menu } from 'primeng/menu';
import { SelectButton } from 'primeng/selectbutton';
import { Tab, TabList, Tabs } from 'primeng/tabs';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  FulfillmentSummaryResponse as FulfillmentSummaryDto,
  OutputContractDetailResponse as OutputContractDetailDto,
} from '@api/models';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { INCOMPLETE_LIST_MESSAGE } from '@core/http/constants/http-error.constants';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { IncompleteListError } from '@core/http/utils/http-error.util';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { ProgressBar } from 'primeng/progressbar';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { ContractLookups, EMPTY_LOOKUPS } from '../models/contract-lookups.model';
import { ContractContext } from '../models/contract-context.model';
import { OutputContractsService } from '../services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  contractStatusLabel,
  contractStatusSeverity,
  LOOKUP_PAGE_SIZE,
  needsSupplyRequestUpdate,
  shortLabelOf,
  progressPercent,
  termsChangedItemIds,
} from '../utils/contract-format.util';
import { SupplyRequestPanel } from '../components/supply-request-panel/supply-request-panel';
import { AllocationPanel } from '../components/allocation-panel/allocation-panel';
import { DeliveryLotPanel } from '../components/delivery-lot-panel/delivery-lot-panel';
import { SupplementaryPanel } from '../components/supplementary-panel/supplementary-panel';
import { ShipmentPanel } from '../components/shipment-panel/shipment-panel';
import { SettlementPanel } from '../components/settlement-panel/settlement-panel';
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
  | 'supply'
  | 'commitments'
  | 'allocation'
  | 'lots'
  | 'inspection'
  | 'supplementary'
  | 'shipments'
  | 'settlement'
  | 'records';

/** Reference records grouped under the records tab. */
export type ContractRecord = 'contributions' | 'attachments' | 'history';

/** One entry of the workspace tab bar. */
interface WorkspaceTab {
  readonly value: ContractTab;
  /** Translation key of the short label. */
  readonly label: string;
  /** Step number of the fulfillment flow, or null for the records tab. */
  readonly step: number | null;
}

/** Workspace tabs: the fulfillment steps in order, then the reference records. */
const WORKSPACE_TABS: readonly WorkspaceTab[] = [
  { value: 'supply', label: 'Requests', step: 1 },
  { value: 'commitments', label: 'Commitments', step: 2 },
  { value: 'allocation', label: 'Allocation', step: 3 },
  { value: 'lots', label: 'Lots', step: 4 },
  { value: 'inspection', label: 'Receiving and inspection', step: 5 },
  { value: 'supplementary', label: 'Supplementary', step: 6 },
  { value: 'shipments', label: 'Buyer shipments', step: 7 },
  { value: 'settlement', label: 'Orchard settlement', step: 8 },
  { value: 'records', label: 'Records', step: null },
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
    FormsModule,
    Menu,
    SelectButton,
    Tabs,
    TabList,
    Tab,
    Tag,
    Tooltip,
    SupplyRequestPanel,
    AllocationPanel,
    DeliveryLotPanel,
    SupplementaryPanel,
    ShipmentPanel,
    SettlementPanel,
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
  private readonly translate = inject(TranslateService);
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
  /** Whether a catalog has more rows than the page reads, so row labels are missing. */
  protected readonly lookupsIncomplete = signal(false);
  protected readonly incompleteListMessage = INCOMPLETE_LIST_MESSAGE;
  protected readonly tab = signal<ContractTab>('supply');
  protected readonly record = signal<ContractRecord>('contributions');
  protected readonly completing = signal(false);
  protected readonly closing = signal(false);
  protected readonly closeMode = signal<CloseContractMode>('closeShort');
  protected readonly amending = signal(false);
  /** Number of amendments; the history tab only appears once the contract has been amended. */
  protected readonly amendmentCount = signal(0);
  /** Shown after an amendment changed terms of items that published supply requests carry. */
  protected readonly supplyRequestReminder = signal(false);
  protected readonly tabs = WORKSPACE_TABS;
  /** Emits once translations are loaded and on language changes, so translated labels recompute. */
  private readonly translations = toSignal(this.translate.stream('Records'));
  /** Records shown under the records tab; amendment history only once the contract was amended. */
  protected readonly recordOptions = computed(() => {
    this.translations();
    const options: { value: ContractRecord; key: string }[] = [
      { value: 'contributions', key: 'Contributions' },
      { value: 'attachments', key: 'Attachments' },
    ];
    if (this.amendmentCount() > 0) options.push({ value: 'history', key: 'Amendment history' });
    return options.map((o) => ({ value: o.value, label: String(this.translate.instant(o.key)) }));
  });
  /** Less frequent contract actions, kept in the overflow menu. */
  protected readonly moreActions = computed<MenuItem[]>(() => {
    this.translations();
    const t = (key: string): string => String(this.translate.instant(key));
    const items: MenuItem[] = [];
    if (this.contract()?.status === 'Open' && this.context()) {
      items.push(
        {
          label: t('Close contract short'),
          icon: 'pi pi-flag',
          disabled: this.loading() || !this.progressRows().length,
          command: () => this.openClose('closeShort'),
        },
        {
          label: t('Cancel contract'),
          icon: 'pi pi-ban',
          disabled: this.loading() || this.hasDeliveries(),
          title: this.hasDeliveries()
            ? t('A contract with delivery lots can only be closed short.')
            : '',
          command: () => this.openClose('cancel'),
        },
        { separator: true },
      );
    }
    items.push({
      label: t('Refresh'),
      icon: 'pi pi-refresh',
      disabled: this.loading(),
      command: () => void this.load(),
    });
    return items;
  });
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
      ended: contract.status === 'Completed' || contract.status === 'ClosedShort',
      expiryDate: contract.expiryDate ?? null,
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
        label: contractItemLabel(item, lookups, contract?.items),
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

  /** Contract items with their net shipped totals, for the completion and closing forms. */
  protected readonly completionLines = computed<CompletionLine[]>(() =>
    this.progressRows().map((row) => ({
      contractItemId: row.contractItemId,
      label: row.label,
      unit: row.unit,
      required: row.requiredQuantity,
      tolerance: row.tolerancePercent ?? 0,
      shipped: (row.totalShipped ?? 0) - (row.totalReturned ?? 0),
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
      this.clear();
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
   * Drops the contract shown so far and any read still running for it, so another address never
   * shows its data.
   * @returns {void}
   */
  private clear(): void {
    this.sequence++;
    this.contract.set(null);
    this.summary.set(null);
    this.amendmentCount.set(0);
    this.supplyRequestReminder.set(false);
    this.completing.set(false);
    this.closing.set(false);
    this.amending.set(false);
    this.loading.set(false);
    this.error.set(null);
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
   * Shows the amended contract and reminds the cooperative to review supply requests that carry
   * items whose criteria or required quantity changed (they do not follow automatically).
   * @param detail - Amended contract.
   * @returns {Promise<void>} Completion of the reminder check.
   */
  protected async onAmended(detail: OutputContractDetailDto): Promise<void> {
    const changed = termsChangedItemIds(this.contract()?.items ?? [], detail.items ?? []);
    this.onCompleted(detail);
    this.supplyRequestReminder.set(false);
    if (!changed.size || !detail.id) return;
    try {
      const requests = await collectPages((pageNumber) =>
        this.service.listSupplyRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || detail.id !== this.contractId()) return;
      this.supplyRequestReminder.set(needsSupplyRequestUpdate(changed, detail.id, requests));
    } catch {
      // The reminder is a hint only; the amendment itself already succeeded.
    }
  }

  /**
   * Opens the supply requests tab from the amendment reminder.
   * @returns {void}
   */
  protected openSupplyRequests(): void {
    this.supplyRequestReminder.set(false);
    this.tab.set('supply');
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
   * Reloads the contract with the progress summary after a shipment or a return, because the
   * delivery schedule on the contract shows how much of each delivery was shipped.
   * @returns {Promise<void>} Completion of both requests.
   */
  protected async refreshDelivery(): Promise<void> {
    const id = this.contractId();
    if (!id) return;
    try {
      const [contract, summary] = await Promise.all([
        this.service.getContract({ id }),
        this.service.fulfillmentSummary({ id }),
      ]);
      if (this.destroy.destroyed || id !== this.contractId()) return;
      this.contract.set(contract);
      this.summary.set(summary);
    } catch {
      // The panel already reported its own success; stale progress is refreshed on next load.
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
    } catch (error: unknown) {
      // Rows fall back to a dash when a label is unknown.
      if (!this.destroy.destroyed) this.lookupsIncomplete.set(error instanceof IncompleteListError);
    }
  }

  /**
   * Switches the workspace tab from the PrimeNG tab value.
   * @param value - Selected tab value.
   * @returns {void}
   */
  protected selectTab(value: string | number | undefined): void {
    const next = WORKSPACE_TABS.find((t) => t.value === value);
    if (next) this.tab.set(next.value);
  }
}
