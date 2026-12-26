import { CampaignFulfillment } from './fulfillment/campaign-fulfillment';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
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
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Textarea } from 'primeng/textarea';
import { CampaignCreate } from '../components/campaign-create';
import { InputProductsService } from '../services/input-products.service';
import { CampaignFulfillmentService } from '../services/campaign-fulfillment.service';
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
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import {
  PageChangeEvent,
  PageSize,
} from '@shared/components/app-pagination/models/pagination.model';
import { InputCampaignsService } from '../services/input-campaigns.service';
import { InputDemandsService } from '../services/input-demands.service';
import { CoordinationReferencesService } from '../services/coordination-references.service';
import { CommandState, CoordinationFailure } from '../models/coordination-ui.model';
import { coordinationFailure, modalCoordinationToastKey } from '../utils/coordination-error.util';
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
    CampaignFulfillment,
    CampaignCreate,
    ReactiveFormsModule,
    Textarea,
    Tooltip,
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
    ModalFocus,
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
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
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
  private readonly fulfillment = viewChild(CampaignFulfillment);
  protected readonly showDeliveries = signal(false);
  /** Checks the mounted campaign and current role.
   * @returns {boolean} Whether fulfillment requests can still update this view.
   */
  protected readonly ownsFulfillment = (): boolean =>
    this.owns() &&
    !this.loading() &&
    !this.loadFailed() &&
    this.campaign()?.id === this.id() &&
    (this.isCooperative || (this.isOwner && !!this.orchard()));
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
    return this.isOwner && this.campaign()?.effectiveStatus !== 'Cancelled'
      ? [{ kind: 'custom', key: 'demand', name }]
      : [];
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
      !this.preparing() &&
      !this.pending() &&
      !this.draft() &&
      !this.loadFailed() &&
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

  private readonly router = inject(Router);
  private readonly products = inject(InputProductsService);
  private readonly pages = inject(CampaignFulfillmentService);
  private readonly draftEditor = viewChild(CampaignCreate);
  protected readonly draft = signal<ReturnType<CampaignCreate['draft']>>(null);
  protected readonly pending = signal<'delete' | 'close' | 'cancel' | null>(null);
  protected readonly preparing = signal(false);
  protected readonly reason = new FormControl('', { nonNullable: true });
  private readonly reasonInput = viewChild<ElementRef<HTMLTextAreaElement>>('reasonInput');
  protected readonly labels = {
    delete: 'Delete draft round',
    close: 'Close registration early',
    cancel: 'Cancel purchase round',
  };
  protected readonly consequences = {
    delete: 'This deletes the draft and all its materials.',
    close: 'Orchards will no longer be able to register or change demand.',
    cancel: 'The round will be cancelled and cannot proceed to purchase.',
  };
  protected readonly available = computed(
    () =>
      this.owns() &&
      this.isCooperative &&
      !this.loading() &&
      !this.loadFailed() &&
      !this.preparing() &&
      !this.pending() &&
      !this.draft() &&
      !this.publishSnapshot() &&
      (this.state() === 'idle' || this.state() === 'synchronized'),
  );

  /**
   * Checks both persisted and date-adjusted status before offering or sending a command.
   * @param action - Requested operation.
   * @param round - Current server snapshot.
   * @returns {boolean} Whether the cooperative may proceed.
   */
  protected allowed(
    action: 'edit' | 'delete' | 'close' | 'cancel',
    round: CampaignDetailDto,
  ): boolean {
    if (!this.owns() || !this.isCooperative || round.id !== this.id() || !round.version)
      return false;
    const { storedStatus, effectiveStatus } = round;
    if (action === 'edit' || action === 'delete')
      return storedStatus === 'Draft' && effectiveStatus === 'Draft';
    if (action === 'close') return storedStatus === 'Open' && effectiveStatus === 'Open';
    return (
      (storedStatus === 'Open' || storedStatus === 'RegistrationClosed') &&
      (effectiveStatus === 'Open' || effectiveStatus === 'RegistrationClosed')
    );
  }

  /** @returns {Promise<void>} Resolves when the full draft and reference catalogs are ready. */
  protected async editDraft(): Promise<void> {
    const round = this.campaign(),
      generation = this.generation;
    if (!round || !this.available() || !this.allowed('edit', round)) return;
    /** @returns {boolean} Whether this draft still belongs to the mounted round. */
    const owns = () => this.owns() && generation === this.generation && this.campaign() === round;
    this.preparing.set(true);
    this.failure.set(null);
    try {
      const [source, products, units] = await Promise.all([
        this.campaigns.draftSource(round.id, owns),
        this.pages.collect(
          (page) => this.products.list({ PageNumber: page, PageSize: 25 }, owns),
          owns,
        ),
        this.pages.collect(
          (page) => this.references.units({ PageNumber: page, PageSize: 25 }, owns, true),
          owns,
        ),
      ]);
      if (owns()) this.draft.set({ ...source, products, units });
    } catch (error) {
      if (owns()) {
        this.failure.set(coordinationFailure(error));
        this.loadFailed.set(true);
      }
    } finally {
      if (owns()) this.preparing.set(false);
    }
  }

  /** @returns {Promise<void>} Resolves after preserving or discarding the current draft. */
  protected async closeDraft(): Promise<void> {
    const editor = this.draftEditor();
    if (!editor || editor.saving()) return;
    if (editor.hasUnsavedChanges() && !(await editor.confirmDiscardChanges())) return;
    if (this.owns() && editor === this.draftEditor() && !editor.saving()) {
      this.draft.set(null);
      await this.load();
    }
  }

  /** Refreshes detail and material pages after a successful edit or transition. */
  protected refreshRound(): void {
    this.draft.set(null);
    this.pending.set(null);
    this.itemMetadata.set(null);
    this.state.set('saved-awaiting-refresh');
    void this.load();
  }

  /**
   * Opens confirmation for the displayed round.
   * @param action - Operation to review.
   */
  protected reviewChange(action: 'delete' | 'close' | 'cancel'): void {
    const round = this.campaign();
    if (!round || !this.available() || !this.allowed(action, round)) return;
    this.reason.reset();
    this.pending.set(action);
  }

  /** @returns {Promise<void>} Resolves after one guarded command and the resulting navigation or refresh. */
  protected async confirmChange(): Promise<void> {
    const action = this.pending(),
      round = this.campaign(),
      generation = this.generation;
    if (
      !action ||
      !round ||
      !this.allowed(action, round) ||
      this.state() === 'saving' ||
      this.loadFailed() ||
      this.loading()
    )
      return;
    const reason = this.reason.value.trim();
    if (action !== 'delete' && !reason) {
      this.reason.markAsTouched();
      this.reason.setErrors({ message: 'This field is required.' });
      this.reasonInput()?.nativeElement.focus();
      return;
    }
    /** @returns {boolean} Whether this response still belongs to the reviewed round. */
    const owns = () => this.owns() && generation === this.generation && this.campaign() === round;
    this.state.set('saving');
    this.failure.set(null);
    try {
      const latest = await this.campaigns.detail(round.id, owns);
      if (!owns()) return;
      if (
        !this.allowed(action, latest) ||
        latest.version !== round.version ||
        latest.effectiveStatus !== round.effectiveStatus
      ) {
        this.pending.set(null);
        this.state.set('idle');
        this.modalToast.show({ key: 'Reload the round before trying again.', owns });
        this.loadFailed.set(true);
        return;
      }
      await this.campaigns.transition(action, round, reason, owns);
      if (!owns()) return;
      if (action === 'delete') {
        this.pending.set(null);
        this.state.set('idle');
        this.campaign.set(null);
        await this.router.navigate([this.registry.inputCampaigns.router], {
          queryParams: this.backQuery,
          replaceUrl: true,
        });
      } else {
        if (action === 'close') this.campaign.set(null);
        this.refreshRound();
      }
    } catch (error) {
      if (!owns()) return;
      this.state.set('idle');
      const failure = coordinationFailure(error);
      if (!failure) return;
      const field = action !== 'delete' && failure.status === 400 && failure.fields['reason'];
      if (field) {
        this.reason.markAsTouched();
        this.reason.setErrors({ message: field });
        this.reasonInput()?.nativeElement.focus();
      }
      const key = modalCoordinationToastKey(error, failure, field ? ['reason'] : []);
      if (key) this.modalToast.show({ key, owns });
      if (failure.status !== 400) {
        this.pending.set(null);
        this.loadFailed.set(true);
      }
    }
  }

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
      this.draft.set(null);
      this.pending.set(null);
      this.preparing.set(false);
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
      this.showDeliveries.set(false);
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
      (!!this.draftEditor()?.hasUnsavedChanges() ||
        !!this.fulfillment()?.editing() ||
        !!this.editor()?.hasUnsavedChanges() ||
        this.state() === 'saving' ||
        this.state() === 'outcome-unknown')
    );
  }
  /** @returns {Promise<boolean>} Resolves after the navigation discard decision. */
  confirmDiscardChanges(): Promise<boolean> {
    const draft = this.draftEditor();
    if (draft?.hasUnsavedChanges()) return draft.confirmDiscardChanges();
    if (this.state() === 'saving' || this.editor()?.isSaving() || this.fulfillment()?.saving())
      return Promise.resolve(false);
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
    if (!this.available() || !this.canPublish()) return;
    this.state.set('idle');
    this.notificationAttempt++;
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
    if (
      !this.owns() ||
      !this.canPublish() ||
      !snapshot ||
      !snapshot.version ||
      snapshot.id !== this.id() ||
      snapshot.version !== this.campaign()?.version
    )
      return;
    const id = this.id(),
      generation = this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && this.id() === id && this.generation === generation;
    const notificationAttempt = ++this.notificationAttempt;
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
        if (failure && !failure.uncertain) {
          const key = modalCoordinationToastKey(error, failure, []);
          this.failure.set({ ...failure, modalPresented: true });
          if (key)
            this.modalToast.show({
              key,
              traceId: failure.traceId,
              owns: () => owns() && notificationAttempt === this.notificationAttempt,
            });
        } else {
          this.failure.set(failure);
        }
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
    void this.loadItems();
  }
  /**
   * Opens an editor that independently refreshes exact demand and campaign context.
   * @param item - Visible campaign item.
   */
  protected editDemand(item: CampaignItemDto): void {
    if (this.owns() && this.canDemand() && this.items().includes(item)) this.selectedItem.set(item);
  }
}
