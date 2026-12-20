import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { purchaseCoordinationUrl } from '../utils/purchase-coordination-url.util';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  injectListRouteQuery,
  readListPageIndex,
  readSingleListParam,
} from '@core/routing/utils/list-route-query';
import { isValidPageSize } from '@shared/components/app-pagination/utils/pagination.util';

import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs';
import { Tag } from 'primeng/tag';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { InputDemandsService } from '../services/input-demands.service';
import { CoordinationReferencesService } from '../services/coordination-references.service';
import { CommandState, CoordinationFailure } from '../models/coordination-ui.model';
import { coordinationFailure } from '../utils/coordination-error.util';
import { canEditDemand, canPublishCampaign } from '../utils/coordination-state.util';
import { CoordinationDocuments } from '../components/coordination-documents/coordination-documents';
import {
  readCampaignQuery,
  campaignUrlQuery,
  defaultCampaignQuery,
} from '../utils/campaign-query.util';
import {
  CAMPAIGN_MODE_LABELS,
  CAMPAIGN_STATUS_LABELS,
} from '../constants/coordination-ui.constants';
import { CampaignDemandEditor } from '../components/campaign-demand-editor/campaign-demand-editor';

@Component({
  selector: 'app-campaign-detail',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    DatePipe,
    DecimalPipe,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    Message,
    Dialog,
    Tag,
    AppPaginationComponent,
    CampaignDemandEditor,
    CoordinationDocuments,
  ],
  templateUrl: './campaign-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignDetail {
  private readonly campaigns = inject(InputCampaignsService);
  private readonly demands = inject(InputDemandsService);
  private readonly references = inject(CoordinationReferencesService);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);
  private readonly messages = inject(MessageService, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.role();
  private destroyed = false;
  private generation = 0;
  private itemsGeneration = 0;
  private mineGeneration = 0;
  private ownerGeneration = 0;
  private discardResolve: ((value: boolean) => void) | null = null;
  private readonly listRoute = injectListRouteQuery();
  private readonly editor = viewChild(CampaignDemandEditor);
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === this.role,
  );
  protected readonly isCooperative = this.role === 'CooperativeRepresentative';
  protected readonly isOwner = this.role === 'OrchardOwner';

  /**
   * Offers demand management in the materials table for orchard owners.
   * @param name - Translated demand column heading.
   * @returns {readonly AppTableColumn<CampaignItemDto>[]} The owner-only columns.
   */
  protected demandColumns(name: string): readonly AppTableColumn<CampaignItemDto>[] {
    return this.isOwner ? [{ kind: 'custom', key: 'demand', name }] : [];
  }

  protected readonly registry = ROUTE_LINKS;
  protected readonly backQuery = campaignUrlQuery(
    readCampaignQuery(this.route.snapshot.queryParamMap) ?? defaultCampaignQuery(),
  );
  protected readonly modes = CAMPAIGN_MODE_LABELS;
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly id = signal('');
  protected readonly coordinationUrl = computed(() =>
    purchaseCoordinationUrl(this.id(), 'coordination'),
  );
  protected readonly campaign = signal<CampaignDetailDto | null>(null);
  protected readonly items = signal<readonly CampaignItemDto[]>([]);
  protected readonly itemById = computed(
    () => new Map<string, CampaignItemDto>(this.items().map((item) => [item.id, item])),
  );
  protected readonly itemMetadata = signal<PaginationMetadata | null>(null);
  protected readonly itemPage = signal(1);
  protected readonly itemSize = signal<PageSize>(25);
  protected readonly loading = signal(false);
  protected readonly itemsLoading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly itemsFailure = signal<CoordinationFailure | null>(null);
  protected readonly ownerLoading = signal(false);
  protected readonly ownerFailure = signal<CoordinationFailure | null>(null);
  protected readonly orchard = signal<OrchardMapDto | null>(null);
  protected readonly noOrchard = computed(
    () => this.ownerFailure()?.code === API_ERROR_CODES.MemberOrchard_NotFoundForOwner,
  );
  protected readonly mine = signal<readonly InputDemandDto[]>([]);
  protected readonly mineMetadata = signal<PaginationMetadata | null>(null);
  protected readonly minePage = signal(1);
  protected readonly mineSize = signal<PageSize>(25);
  protected readonly mineLoading = signal(false);
  protected readonly mineFailure = signal<CoordinationFailure | null>(null);
  protected readonly selectedItem = signal<CampaignItemDto | null>(null);
  protected readonly state = signal<CommandState>('idle');
  protected readonly publishSnapshot = signal<CampaignDetailDto | null>(null);
  protected readonly latestPublish = signal<CampaignDetailDto | null>(null);
  protected readonly discardVisible = signal(false);
  protected readonly canPublish = computed(() => {
    const campaign = this.campaign();
    return (
      this.isCooperative &&
      !!campaign &&
      !!this.itemMetadata() &&
      canPublishCampaign(campaign, this.itemMetadata()?.totalCount ?? 0) &&
      this.state() !== 'saving' &&
      this.state() !== 'outcome-unknown' &&
      this.state() !== 'saved-awaiting-refresh' &&
      this.state() !== 'conflict'
    );
  });
  protected readonly canDemand = computed(() => {
    const campaign = this.campaign(),
      orchard = this.orchard();
    return this.isOwner && !!campaign && !!orchard && canEditDemand(campaign, orchard);
  });
  protected readonly registrationPending = computed(() => {
    const campaign = this.campaign();
    return (
      this.isOwner &&
      campaign?.effectiveStatus === 'Open' &&
      campaign.registrationStartDate !== null &&
      campaign.serverBusinessDate < campaign.registrationStartDate
    );
  });
  /** @returns {boolean} Whether the demand dialog still owns this route snapshot. */
  protected readonly ownsEditor = (): boolean => this.owns() && this.selectedItem() !== null;
  /** @returns {boolean} Whether the cooperative still owns this purchased campaign's document panel. */
  protected readonly ownsDocuments = (): boolean =>
    this.owns() && this.isCooperative && this.campaign()?.effectiveStatus === 'Purchased';

  constructor() {
    /**
     * Requests native browser confirmation when leaving would discard unresolved local state.
     * @param event - Native page-unload event.
     */
    const beforeUnload = (event: BeforeUnloadEvent): void => {
      if (this.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', beforeUnload);
    });
    this.listRoute.watch((params) => {
      const itemSize = Number(readSingleListParam(params, 'ItemPageSize'));
      const itemsSize = isValidPageSize(itemSize) ? itemSize : 25;
      const itemPage =
        readListPageIndex(readSingleListParam(params, 'ItemPageNumber'), itemsSize) + 1;
      if (itemPage !== this.itemPage() || itemsSize !== this.itemSize()) {
        this.itemPage.set(itemPage);
        this.itemSize.set(itemsSize);
        if (this.campaign() && this.route.snapshot.paramMap.get('id') === this.id())
          void this.loadItems();
      }
      if (!this.isOwner) return;
      const demandSize = Number(readSingleListParam(params, 'MinePageSize'));
      const mineSize = isValidPageSize(demandSize) ? demandSize : 25;
      const minePage =
        readListPageIndex(readSingleListParam(params, 'MinePageNumber'), mineSize) + 1;
      if (minePage !== this.minePage() || mineSize !== this.mineSize()) {
        this.minePage.set(minePage);
        this.mineSize.set(mineSize);
        if (this.orchard() && this.route.snapshot.paramMap.get('id') === this.id())
          void this.loadMine();
      }
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      ++this.generation;
      ++this.itemsGeneration;
      ++this.mineGeneration;
      ++this.ownerGeneration;
      this.selectedItem.set(null);
      this.publishSnapshot.set(null);
      this.latestPublish.set(null);
      this.state.set('idle');
      this.campaign.set(null);
      this.items.set([]);
      this.orchard.set(null);
      this.mine.set([]);
      this.itemMetadata.set(null);
      this.mineMetadata.set(null);
      this.id.set(params.get('id') ?? '');
      void this.load();
    });
  }
  /** @returns {boolean} Whether asynchronous work still belongs to the original authenticated session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** Displays registration success through the root toast after the active language is ready. */
  protected notifyDemandRegistered(): void {
    if (!this.owns()) return;
    const generation = this.generation,
      id = this.id();
    this.language
      .waitForSettlement()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((settlement) => {
        if (
          !this.owns() ||
          generation !== this.generation ||
          id !== this.id() ||
          settlement.status === 'all-failed'
        )
          return;
        this.messages?.add({
          severity: 'success',
          summary: this.translate.instant('Success'),
          detail: this.translate.instant('Demand registered successfully.'),
        });
      });
  }
  /** @returns {boolean} Whether navigating away risks losing a draft or unresolved outcome. */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      (!!this.editor()?.hasUnsavedChanges() ||
        this.state() === 'saving' ||
        this.state() === 'outcome-unknown')
    );
  }
  /** @returns {Promise<boolean>} Resolves after the navigation discard decision. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.state() === 'saving' || this.editor()?.isSaving()) return Promise.resolve(false);
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }
  /**
   * Settles a translated discard confirmation.
   * @param accept - Whether to discard local state.
   */
  protected discard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }
  /** @returns {Promise<void>} Resolves after fresh detail and independently loading its related regions. */
  protected async load(): Promise<void> {
    if (!this.owns() || this.state() === 'saving') return;
    const generation = ++this.generation,
      id = this.id();
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && generation === this.generation && this.id() === id;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.failure.set(null);
    if (!isRecordId(id)) {
      this.failure.set({
        key: 'Enter a valid record ID.',
        fields: {},
        rows: {},
        conflict: false,
        uncertain: false,
      });
      this.loading.set(false);
      return;
    }
    try {
      const campaign = await this.campaigns.detail(id, owns);
      if (!owns()) return;
      this.campaign.set(campaign);
      if (this.state() === 'saved-awaiting-refresh') this.state.set('synchronized');
      await Promise.all([this.loadItems(), this.isOwner ? this.loadOwner() : Promise.resolve()]);
    } catch (error: unknown) {
      if (owns()) {
        this.loadFailed.set(true);
        this.failure.set(coordinationFailure(error));
      }
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after loading a server item page without hiding other region failures. */
  protected async loadItems(): Promise<void> {
    const id = this.id(),
      generation = ++this.itemsGeneration;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && id === this.id() && generation === this.itemsGeneration;
    if (!owns()) return;
    this.itemsLoading.set(true);
    this.itemsFailure.set(null);
    this.items.set([]);
    this.itemMetadata.set(null);
    try {
      const result = await this.campaigns.items(id, this.itemPage(), this.itemSize(), owns);
      if (!owns()) return;
      this.items.set(result.items);
      this.itemMetadata.set(result.metadata);
    } catch (error: unknown) {
      if (owns()) this.itemsFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.itemsLoading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after JWT-scoped orchard metadata and a separate own-demand read. */
  protected async loadOwner(): Promise<void> {
    const id = this.id(),
      generation = ++this.ownerGeneration;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && id === this.id() && generation === this.ownerGeneration;
    if (!owns() || !this.isOwner) return;
    this.ownerLoading.set(true);
    this.ownerFailure.set(null);
    this.orchard.set(null);
    try {
      const owner = await this.references.owner(owns);
      if (!owns()) return;
      this.orchard.set(owner);
      await this.loadMine();
    } catch (error: unknown) {
      if (owns()) this.ownerFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.ownerLoading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after loading one independently paginated own-demand page. */
  protected async loadMine(): Promise<void> {
    const id = this.id(),
      generation = ++this.mineGeneration,
      orchard = this.orchard();
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && id === this.id() && generation === this.mineGeneration;
    if (!owns() || !this.isOwner || !orchard) return;
    this.mineLoading.set(true);
    this.mineFailure.set(null);
    this.mine.set([]);
    this.mineMetadata.set(null);
    try {
      const result = await this.demands.mine(
        {
          campaignId: id,
          pageNumber: this.minePage(),
          pageSize: this.mineSize(),
          targetOrchardId: orchard.orchardId,
        },
        owns,
      );
      if (!owns()) return;
      this.mine.set(result.items);
      this.mineMetadata.set(result.metadata);
    } catch (error: unknown) {
      if (owns()) this.mineFailure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.mineLoading.set(false);
    }
  }
  /**
   * Changes the selected region's server page.
   * @param event - Shared pagination event.
   * @param region - Item or own-demand region.
   */
  protected paginate(event: PageChangeEvent, region: 'items' | 'mine'): void {
    if (
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex * event.pageSize > 2147483647
    )
      return;
    if (!this.owns() || (region === 'mine' && !this.isOwner)) return;
    const namespace = region === 'items' ? 'Item' : 'Mine';
    const currentSize = region === 'items' ? this.itemSize() : this.mineSize();
    this.listRoute.update({
      [namespace + 'PageNumber']: event.pageSize === currentSize ? event.pageIndex + 1 : 1,
      [namespace + 'PageSize']: event.pageSize,
    });
  }
  /** @returns {Promise<void>} Resolves after obtaining the publication snapshot shown for confirmation. */
  protected async preparePublish(): Promise<void> {
    if (!this.owns() || !this.canPublish() || this.loading()) return;
    await this.load();
    if (this.owns() && this.canPublish() && !this.failure() && !this.itemsFailure())
      this.publishSnapshot.set(this.campaign());
  }
  /** Closes an unsent review while retaining the original snapshot after a failed command. */
  protected closePublishReview(): void {
    if (this.state() === 'idle') this.publishSnapshot.set(null);
  }
  /** @returns {Promise<void>} Resolves after one publication attempt, with no automatic write retry. */
  protected async publish(): Promise<void> {
    const snapshot = this.publishSnapshot();
    if (!this.owns() || !this.canPublish() || !snapshot) return;
    const id = this.id(),
      generation = this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && this.id() === id && this.generation === generation;
    this.state.set('saving');
    this.failure.set(null);
    try {
      await this.campaigns.publish(id, snapshot.version, owns);
      if (!owns()) return;
      this.publishSnapshot.set(null);
      this.state.set('saved-awaiting-refresh');
      await this.load();
    } catch (error: unknown) {
      if (owns()) {
        const failure = coordinationFailure(error);
        this.failure.set(failure);
        this.state.set(
          failure?.conflict ? 'conflict' : failure?.uncertain ? 'outcome-unknown' : 'idle',
        );
      }
    }
  }
  /** @returns {Promise<void>} Resolves after reading a separate campaign snapshot for comparison. */
  protected async comparePublish(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() === 'saving') return;
    const id = this.id(),
      generation = this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && this.id() === id && this.generation === generation;
    this.loading.set(true);
    try {
      const latest = await this.campaigns.detail(id, owns);
      if (owns()) this.latestPublish.set(latest);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** Accepts the displayed version for review without resending publication. */
  protected acceptPublish(): void {
    const latest = this.latestPublish();
    if (!latest || !this.owns()) return;
    this.campaign.set(latest);
    this.publishSnapshot.set(null);
    this.latestPublish.set(null);
    this.state.set('idle');
    this.failure.set(null);
  }
  /**
   * Opens an editor that independently refreshes exact demand and campaign context.
   * @param item - Visible campaign item.
   */
  protected editDemand(item: CampaignItemDto): void {
    if (this.owns() && this.canDemand() && this.items().includes(item)) this.selectedItem.set(item);
  }
}
