import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CampaignDetailDto } from '@api/models/campaign-detail-dto';
import { CampaignItemBalanceDto } from '@api/models/campaign-item-balance-dto';
import { InputDemandDto } from '@api/models/input-demand-dto';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { merge, startWith } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { CooperativeCoordinationService } from '../services/cooperative-coordination.service';
import { CoordinationFilesService } from '../services/coordination-files.service';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { CoordinationFailure } from '../models/coordination-ui.model';
import { CoordinationRegion, ScopeSelection } from '../models/purchase-coordination.model';
import { coordinationFailure } from '../utils/coordination-error.util';
import { validCoordinationPage } from '../utils/coordination-page.util';
import { canConfirmPurchase, canSetAllocations } from '../utils/coordination-state.util';
import {
  defaultCoordinationQuery,
  readCoordinationQuery,
  coordinationUrlQuery,
} from '../utils/purchase-coordination-query.util';
import { purchaseCoordinationUrl } from '../utils/purchase-coordination-url.util';
import { campaignDetailUrl } from '../utils/campaign-url.util';
import {
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
} from '../utils/campaign-query.util';
import { CAMPAIGN_STATUS_LABELS } from '../constants/coordination-ui.constants';
import { CoordinationScopePicker } from '../components/coordination-scope-picker/coordination-scope-picker';

@Component({
  selector: 'app-campaign-coordination',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    Message,
    Tag,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    CoordinationScopePicker,
  ],
  templateUrl: './campaign-coordination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignCoordination {
  private readonly translate = inject(TranslateService);
  private readonly translationRevision = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(startWith(null)),
  );
  private readonly service = inject(CooperativeCoordinationService);
  private readonly files = inject(CoordinationFilesService);
  private readonly campaigns = inject(InputCampaignsService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);
  private readonly epoch = this.auth.sessionEpoch();
  private destroyed = false;
  private generation = 0;
  private summaryGeneration = 0;
  private demandsGeneration = 0;
  private exportGeneration = 0;
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === 'CooperativeRepresentative',
  );
  protected readonly id = signal('');
  protected readonly campaign = signal<CampaignDetailDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly exporting = signal(false);
  protected readonly exportFailure = signal<CoordinationFailure | null>(null);
  protected readonly summary = signal<readonly CampaignItemBalanceDto[]>([]);
  protected readonly demands = signal<readonly InputDemandDto[]>([]);
  protected readonly summaryMetadata = signal<PaginationMetadata | null>(null);
  protected readonly demandMetadata = signal<PaginationMetadata | null>(null);
  protected readonly summaryLoading = signal(false);
  protected readonly demandLoading = signal(false);
  protected readonly summaryFailure = signal<CoordinationFailure | null>(null);
  protected readonly demandFailure = signal<CoordinationFailure | null>(null);
  protected readonly labelFailure = signal<CoordinationFailure | null>(null);
  protected readonly labels = signal<ReadonlyMap<string, CampaignItemBalanceDto>>(new Map());
  protected readonly summaryQuery = signal(defaultCoordinationQuery());
  protected readonly demandQuery = signal(defaultCoordinationQuery());
  protected readonly invalidQuery = signal(false);
  protected readonly context = signal(campaignUrlQuery(defaultCampaignQuery()));
  protected readonly picker = signal<{
    kind: 'campaignItem' | 'orchard';
    region: 'Summary' | 'Demand';
  } | null>(null);
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly detailUrl = computed(() => campaignDetailUrl(this.id()));
  protected readonly purchaseUrl = computed(() => purchaseCoordinationUrl(this.id(), 'purchase'));
  protected readonly allocationUrl = computed(() =>
    purchaseCoordinationUrl(this.id(), 'allocations'),
  );
  protected readonly canPurchase = computed(() => {
    const c = this.campaign();
    return !!c && canConfirmPurchase(c);
  });
  protected readonly canAllocate = computed(() => {
    const c = this.campaign();
    return !!c && canSetAllocations(c);
  });
  /** @returns {boolean} Whether a picker still belongs to the current session. */
  protected readonly ownsPicker = (): boolean => this.owns();
  protected readonly summaryColumns: readonly AppTableColumn<CampaignItemBalanceDto>[] = [
    { kind: 'data', field: 'productName', name: 'Input product' },
    { kind: 'data', field: 'unitName', name: 'Unit' },
    ...[
      'requestedTotal',
      'purchasedQuantity',
      'allocatedTotal',
      'unallocatedQuantity',
      'supplierReceivedTotal',
      'handedOverTotal',
      'confirmedReceivedTotal',
      'remainingSupplierStock',
    ].map(
      (key) =>
        ({
          kind: 'custom',
          key,
          name:
            key === 'requestedTotal'
              ? 'Requested quantity'
              : key === 'purchasedQuantity'
                ? 'Purchased quantity'
                : key === 'allocatedTotal'
                  ? 'Allocated quantity'
                  : key === 'unallocatedQuantity'
                    ? 'Unallocated quantity'
                    : key === 'supplierReceivedTotal'
                      ? 'Supplier received'
                      : key === 'handedOverTotal'
                        ? 'Handed over'
                        : key === 'confirmedReceivedTotal'
                          ? 'Confirmed received'
                          : 'Remaining supplier stock',
        }) satisfies AppTableColumn<CampaignItemBalanceDto>,
    ),
  ];
  protected readonly demandColumns: readonly AppTableColumn<InputDemandDto>[] = [
    { kind: 'data', field: 'orchardName', name: 'Orchard' },
    { kind: 'data', field: 'orchardCode', name: 'Orchard code' },
    { kind: 'custom', key: 'item', name: 'Input product' },
    {
      kind: 'data',
      field: 'requestedQuantity',
      name: 'Requested quantity',
      type: 'number',
      numberFormat: '1.0-4',
    },
    { kind: 'custom', key: 'allocated', name: 'Allocated quantity' },
  ];
  protected readonly translatedSummaryColumns = computed(() => {
    this.translationRevision();
    return this.summaryColumns.map((column) => ({
      ...column,
      name: this.translate.instant(column.name),
    }));
  });
  protected readonly translatedDemandColumns = computed(() => {
    this.translationRevision();
    return this.demandColumns.map((column) => ({
      ...column,
      name: this.translate.instant(column.name),
    }));
  });
  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
      ++this.summaryGeneration;
      ++this.demandsGeneration;
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.id.set(params.get('id') ?? '');
      ++this.exportGeneration;
      this.exporting.set(false);
      this.exportFailure.set(null);
      ++this.generation;
      ++this.summaryGeneration;
      ++this.demandsGeneration;
      this.campaign.set(null);
      this.labels.set(new Map());
      this.summary.set([]);
      this.demands.set([]);
      this.picker.set(null);
      void this.load();
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const summary = readCoordinationQuery(params, 'Summary'),
        demand = readCoordinationQuery(params, 'Demand'),
        context = readCampaignQuery(params);
      this.invalidQuery.set(!summary || !demand || !context);
      if (!summary || !demand || !context) {
        ++this.summaryGeneration;
        ++this.demandsGeneration;
        return;
      }
      this.summaryQuery.set(summary);
      this.demandQuery.set(demand);
      this.context.set(campaignUrlQuery(context));
      if (this.campaign()) void Promise.all([this.loadSummary(), this.loadDemands()]);
    });
  }
  /** @returns {boolean} Whether reads still belong to the original authenticated session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {Promise<void>} Resolves after one complete CSV response is downloaded or safely rejected. */
  protected async exportCsv(): Promise<void> {
    const campaign = this.campaign();
    if (
      !this.owns() ||
      this.exporting() ||
      this.loading() ||
      !campaign ||
      campaign.id !== this.id()
    )
      return;
    const id = this.id(),
      generation = ++this.exportGeneration;
    /** @returns {boolean} Whether this export still owns the same campaign and session. */
    const owns = () => this.owns() && id === this.id() && generation === this.exportGeneration;
    this.exporting.set(true);
    this.exportFailure.set(null);
    try {
      const response = await this.service.exportSummary(id, owns);
      if (owns()) this.files.download(response, 'text/csv', 'campaign-demand-summary.csv', owns);
    } catch (error: unknown) {
      if (owns()) this.exportFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.exporting.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after campaign context and independent region reads. */
  protected async load(): Promise<void> {
    if (!this.owns()) return;
    const generation = ++this.generation,
      id = this.id();
    /** @returns {boolean} Whether this context read still owns its route. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      if (!isRecordId(id)) throw new Error('Invalid campaign identifier');
      const result = await this.campaigns.detail(id, owns);
      if (!owns()) return;
      if (result.id !== id) throw new Error('Mismatched campaign identifier');
      this.campaign.set(result);
      if (!this.invalidQuery()) await Promise.all([this.loadSummary(), this.loadDemands()]);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after the independent summary page. */
  protected async loadSummary(): Promise<void> {
    if (!this.owns() || this.invalidQuery()) return;
    const generation = ++this.summaryGeneration,
      id = this.id(),
      query = this.summaryQuery();
    /** @returns {boolean} Whether this summary read still owns its applied filters. */
    const owns = () => this.owns() && id === this.id() && generation === this.summaryGeneration;
    this.summaryLoading.set(true);
    this.summaryFailure.set(null);
    this.summary.set([]);
    this.summaryMetadata.set(null);
    try {
      const page = await this.service.summary(id, query, owns);
      if (!owns()) return;
      if (!validCoordinationPage(page, query.pageNumber, query.pageSize))
        throw new Error('Invalid summary page');
      this.summary.set(page.items);
      this.summaryMetadata.set(page.metadata);
    } catch (error: unknown) {
      if (owns()) this.summaryFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.summaryLoading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after one demand page and up to four parallel item lookups. */
  protected async loadDemands(): Promise<void> {
    if (!this.owns() || this.invalidQuery()) return;
    const generation = ++this.demandsGeneration,
      id = this.id(),
      query = this.demandQuery();
    /** @returns {boolean} Whether this demand read still owns its filters and record. */
    const owns = () => this.owns() && id === this.id() && generation === this.demandsGeneration;
    this.demandLoading.set(true);
    this.demandFailure.set(null);
    this.labelFailure.set(null);
    this.demands.set([]);
    this.demandMetadata.set(null);
    try {
      const page = await this.service.demands(id, query, false, owns);
      if (!owns()) return;
      if (!validCoordinationPage(page, query.pageNumber, query.pageSize))
        throw new Error('Invalid demand page');
      this.demands.set(page.items);
      this.demandMetadata.set(page.metadata);
      const ids = [...new Set(page.items.map((row) => row.campaignItemId))].filter(
        (key) => !this.labels().has(key),
      );
      for (let offset = 0; offset < ids.length && owns(); offset += 4) {
        await Promise.all(
          ids.slice(offset, offset + 4).map(async (key) => {
            try {
              const label = await this.service.itemLabel(id, key, owns);
              if (owns()) this.labels.update((current) => new Map(current).set(key, label));
            } catch (error: unknown) {
              if (owns()) this.labelFailure.set(coordinationFailure(error));
            }
          }),
        );
      }
    } catch (error: unknown) {
      if (owns()) this.demandFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.demandLoading.set(false);
    }
  }
  /**
   * Navigates one region while preserving the other region and list context.
   * @param event - Shared paginator event.
   * @param region - Independent region.
   */
  protected paginate(event: PageChangeEvent, region: 'Summary' | 'Demand'): void {
    if (
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex * event.pageSize > 2147483647
    )
      return;
    const current = region === 'Summary' ? this.summaryQuery() : this.demandQuery();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: coordinationUrlQuery(
        {
          ...current,
          pageSize: event.pageSize,
          pageNumber: event.pageSize === current.pageSize ? event.pageIndex + 1 : 1,
        },
        region,
      ),
    });
  }
  /**
   * Applies a visible reference without dropping drafts or the other table's state.
   * @param selection - Exact reference selected in the owned picker.
   */
  protected selectScope(selection: ScopeSelection): void {
    const picker = this.picker();
    if (!picker || picker.kind !== selection.kind || !this.owns()) return;
    const current = picker.region === 'Summary' ? this.summaryQuery() : this.demandQuery();
    const next = {
      ...current,
      pageNumber: 1,
      ...(selection.kind === 'campaignItem'
        ? { campaignItemId: selection.value.id }
        : { targetOrchardId: selection.value.id }),
    };
    this.picker.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: coordinationUrlQuery(next, picker.region),
    });
  }
  /**
   * Resets one region or all malformed query state explicitly.
   * @param region - Region to reset, or both when the query is invalid.
   */
  protected reset(region: CoordinationRegion | 'all'): void {
    const queryParams =
      region === 'all'
        ? {
            ...campaignUrlQuery(defaultCampaignQuery()),
            ...coordinationUrlQuery(defaultCoordinationQuery(), 'Summary'),
            ...coordinationUrlQuery(defaultCoordinationQuery(), 'Demand'),
          }
        : coordinationUrlQuery(defaultCoordinationQuery(), region);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      ...(region === 'all' ? {} : { queryParamsHandling: 'merge' }),
    });
  }
}
