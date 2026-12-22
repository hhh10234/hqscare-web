import { modalCoordinationToastKey } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { CAMPAIGN_STATUS_LABELS } from '@app/features/supplies/input-campaigns/constants/coordination-ui.constants';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostAttributeToken,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormRecord, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CampaignItemBalanceResponse as CampaignItemBalanceDto } from '@api/models/campaign-item-balance-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { PaginationMetadata } from '@api/models/pagination-metadata';
import { SetAllocationsInput } from '@api/models/set-allocations-input';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import {
  AllocationDraft,
  AllocationSnapshot,
  CoordinationQuery,
  ScopeSelection,
} from '@app/features/supplies/input-campaigns/models/purchase-coordination.model';
import {
  CommandState,
  CoordinationFailure,
} from '@app/features/supplies/input-campaigns/models/coordination-ui.model';
import { allocationCommand } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-form.util';
import { purchaseCoordinationFailure } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-error.util';
import { purchaseCoordinationUrl } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-url.util';
import {
  defaultCoordinationQuery,
  readCoordinationQuery,
  coordinationUrlQuery,
} from '@app/features/supplies/input-campaigns/utils/purchase-coordination-query.util';
import {
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
} from '@app/features/supplies/input-campaigns/utils/campaign-query.util';
import { coordinationNumber } from '@app/features/supplies/input-campaigns/utils/coordination-number.util';
import { validCoordinationPage } from '@app/features/supplies/input-campaigns/utils/coordination-page.util';
import { canSetAllocations } from '@app/features/supplies/input-campaigns/utils/coordination-state.util';
import { CoordinationScopePicker } from '@app/features/supplies/input-campaigns/components/coordination-scope-picker/coordination-scope-picker';

@Component({
  selector: 'app-campaign-allocations',
  imports: [
    AppFilterComponent,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Textarea,
    Dialog,
    ModalFocus,
    Message,
    AppPaginationComponent,
    CoordinationScopePicker,
  ],
  templateUrl: './campaign-allocations.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignAllocations implements HasUnsavedChanges {
  private readonly service = inject(CooperativeCoordinationService);
  private readonly campaigns = inject(InputCampaignsService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly embeddedAttr = inject(new HostAttributeToken('data-embedded-modal'), {
    optional: true,
  });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;

  /** When true, hides standalone header/back navigation and keeps filters inside the modal. */
  readonly embeddedModal = input(false);
  /** Target campaign UUID when rendered inside the coordination modal. */
  readonly campaignIdInput = input<string | null>(null);
  /** Emitted once allocations are saved and synchronized on the server. */
  readonly synchronized = output<void>();
  /** Emitted when the embedded modal requests closing. */
  readonly closed = output<void>();
  protected readonly language = inject(LanguageService);
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly inputLocale = this.language.currentLang();
  private readonly epoch = this.auth.sessionEpoch();
  private destroyed = false;
  private generation = 0;
  private readonly formRevision = signal(0);
  private pageGeneration = 0;
  private discardResolve: ((value: boolean) => void) | null = null;
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === 'CooperativeRepresentative',
  );
  protected readonly id = signal('');
  protected readonly campaign = signal<CampaignDetailDto | null>(null);
  protected readonly demands = signal<readonly InputDemandDto[]>([]);
  protected readonly metadata = signal<PaginationMetadata | null>(null);
  protected readonly labels = signal<ReadonlyMap<string, CampaignItemBalanceDto>>(new Map());
  protected readonly drafts = signal<ReadonlyMap<string, AllocationDraft>>(new Map());
  protected readonly values = new FormRecord<FormControl<string>>({});
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly query = signal(defaultCoordinationQuery());
  protected readonly context = signal(campaignUrlQuery(defaultCampaignQuery()));
  protected readonly invalidQuery = signal(false);
  protected readonly loading = signal(false);
  protected readonly pageLoading = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly pageFailure = signal<CoordinationFailure | null>(null);
  protected readonly labelFailure = signal<CoordinationFailure | null>(null);
  protected readonly state = signal<CommandState>('idle');
  protected readonly review = signal<SetAllocationsInput | null>(null);
  protected readonly latest = signal<AllocationSnapshot | null>(null);
  protected readonly submitted = signal<readonly InputDemandDto[]>([]);
  protected readonly attempted = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly removeTarget = signal<string | 'all' | null>(null);
  protected readonly picker = signal<'campaignItem' | 'orchard' | null>(null);
  protected readonly backUrl = computed(() => purchaseCoordinationUrl(this.id(), 'coordination'));
  protected readonly draftRows = computed(() => [...this.drafts().values()]);
  protected readonly reasonRequired = computed(() =>
    this.draftRows().some((row) => row.original.allocatedQuantity !== null),
  );
  protected readonly locked = computed(
    () =>
      this.loading() ||
      this.state() === 'saving' ||
      this.state() === 'conflict' ||
      this.state() === 'outcome-unknown' ||
      this.state() === 'saved-awaiting-refresh',
  );
  protected readonly editable = computed(() => {
    const c = this.campaign();
    return !!c && canSetAllocations(c);
  });
  /** @returns {boolean} Whether an open picker still belongs to its mounted page. */
  protected readonly ownsPicker = (): boolean => this.owns() && !this.locked();
  constructor() {
    /**
     * Warns before losing local edits or an unresolved command.
     * @param event - Native browser unload request.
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
      ++this.pageGeneration;
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', beforeUnload);
    });
    this.values.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.formRevision.update((value) => value + 1);
      this.review.set(null);
      if (this.state() === 'idle' || this.state() === 'synchronized') {
        this.state.set('idle');
        this.failure.set(null);
      }
    });
    this.reason.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.formRevision.update((value) => value + 1);
      this.review.set(null);
      if (this.state() === 'synchronized') this.state.set('idle');
    });
    if (this.embeddedAttr !== 'true') {
      this.route?.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        this.applyCampaignContext(params.get('id') ?? '');
      });
      this.route?.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        const query = readCoordinationQuery(params, 'Allocation'),
          context = readCampaignQuery(params);
        this.invalidQuery.set(!query || !context);
        if (!query || !context) {
          ++this.pageGeneration;
          return;
        }
        this.query.set(query);
        this.context.set(campaignUrlQuery(context));
        if (this.campaign()) void this.loadPage();
      });
    }
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const cid = this.campaignIdInput() ?? '';
      untracked(() => {
        this.query.set(defaultCoordinationQuery());
        this.invalidQuery.set(false);
        this.applyCampaignContext(cid);
      });
    });
  }

  private applyCampaignContext(nextId: string): void {
    ++this.generation;
    ++this.pageGeneration;
    this.loading.set(false);
    this.pageLoading.set(false);
    this.values.enable({ emitEvent: false });
    this.reason.enable({ emitEvent: false });
    this.id.set(nextId);
    this.campaign.set(null);
    this.labels.set(new Map());
    this.demands.set([]);
    this.metadata.set(null);
    this.drafts.set(new Map());
    for (const key of Object.keys(this.values.controls))
      this.values.removeControl(key, { emitEvent: false });
    this.reason.reset('', { emitEvent: false });
    this.latest.set(null);
    this.review.set(null);
    this.submitted.set([]);
    this.state.set('idle');
    this.picker.set(null);
    void this.load();
  }
  /** @returns {boolean} Whether asynchronous work still belongs to the original HTX session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {boolean} Whether navigating away could lose edits or an unresolved outcome. */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      (this.drafts().size > 0 ||
        this.reason.dirty ||
        this.state() === 'saving' ||
        this.state() === 'outcome-unknown')
    );
  }
  /** @returns {Promise<boolean>} Resolves after the translated discard decision. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.state() === 'saving') return Promise.resolve(false);
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }
  /**
   * Settles route navigation without silently disposing drafts on filter changes.
   * @param accept - Whether navigation may discard the page.
   */
  protected discard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }
  /** @returns {Promise<void>} Resolves after initial campaign context and a separate paged projection. */
  protected async load(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() === 'saving') return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether the context read still owns its mounted route. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      if (!isRecordId(id)) throw new Error('Invalid campaign identifier');
      const campaign = await this.campaigns.detail(id, owns);
      if (!owns()) return;
      if (campaign.id !== id) throw new Error('Mismatched campaign identifier');
      this.campaign.set(campaign);
      if (!this.invalidQuery()) await this.loadPage();
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error, [], 'allocation'));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after a page and bounded label reads, retaining every selected draft. */
  protected async loadPage(): Promise<void> {
    if (!this.owns() || this.invalidQuery() || this.state() === 'saving') return;
    const generation = ++this.pageGeneration,
      id = this.id(),
      query = this.query();
    /** @returns {boolean} Whether this page read still owns its applied filters. */
    const owns = () => this.owns() && id === this.id() && generation === this.pageGeneration;
    this.pageLoading.set(true);
    this.pageFailure.set(null);
    this.labelFailure.set(null);
    this.demands.set([]);
    this.metadata.set(null);
    try {
      const page = await this.service.demands(id, query, true, owns);
      if (!owns()) return;
      if (!validCoordinationPage(page, query.pageNumber, query.pageSize))
        throw new Error('Invalid allocation page');
      this.demands.set(page.items);
      this.metadata.set(page.metadata);
      const ids = [...new Set(page.items.map((row) => row.campaignItemId))].filter(
        (key) => !this.labels().has(key),
      );
      for (let offset = 0; offset < ids.length && owns(); offset += 4)
        await Promise.all(
          ids.slice(offset, offset + 4).map(async (key) => {
            try {
              const label = await this.service.itemLabel(id, key, owns);
              if (owns()) this.labels.update((current) => new Map(current).set(key, label));
            } catch (error: unknown) {
              if (owns()) this.labelFailure.set(purchaseCoordinationFailure(error));
            }
          }),
        );
    } catch (error: unknown) {
      if (owns()) this.pageFailure.set(purchaseCoordinationFailure(error, [], 'allocation'));
    } finally {
      if (owns()) this.pageLoading.set(false);
    }
  }
  /**
   * Selects an exact visible active demand with a blank explicit-edit control.
   * @param row - Visible generated demand record.
   */
  protected edit(row: InputDemandDto): void {
    const label = this.labels().get(row.campaignItemId);
    if (
      !this.owns() ||
      this.locked() ||
      !this.editable() ||
      !this.demands().includes(row) ||
      row.requestedQuantity <= 0 ||
      !label ||
      this.drafts().has(row.id)
    )
      return;
    this.drafts.update((current) =>
      new Map(current).set(row.id, {
        original: structuredClone(row),
        productName: label.productName,
        unitName: label.unitName,
      }),
    );
    this.values.addControl(row.id, new FormControl('', { nonNullable: true }));
    this.review.set(null);
    this.state.set('idle');
  }
  /**
   * Removes selected draft rows only after a separate translated confirmation.
   * @param accept - Whether to discard the displayed target.
   */
  protected remove(accept: boolean): void {
    const target = this.removeTarget();
    this.removeTarget.set(null);
    if (!accept || !target || this.locked()) return;
    const keys = target === 'all' ? [...this.drafts().keys()] : [target];
    for (const key of keys) this.values.removeControl(key);
    this.drafts.update((current) => new Map([...current].filter(([key]) => !keys.includes(key))));
    this.review.set(null);
  }
  /**
   * Returns local decimal validation or a stable submitted-row error.
   * @param id - Draft demand identifier.
   * @returns {string | null} Safe translated error key.
   */
  protected numberError(id: string): string | null {
    this.formRevision();
    const server = this.failure()?.rows[id]?.['allocatedQuantity'];
    if (server) return server;
    if (!this.attempted()) return null;
    const value = coordinationNumber(
      this.values.controls[id]?.value ?? '',
      this.inputLocale,
      'nonnegativeQuantity',
    );
    return value.ok ? null : value.key;
  }
  /** @returns {Promise<void>} Resolves after verifying all selected exact records and preparing an immutable review. */
  protected async prepareReview(): Promise<void> {
    const campaign = this.campaign();
    if (!this.owns() || this.locked() || !campaign || !this.editable()) return;
    this.notificationAttempt++;
    this.attempted.set(true);
    const originals = this.draftRows().map((row) => row.original);
    const body = allocationCommand(
      originals.map((row) => ({
        demandId: row.id,
        allocatedQuantity: this.values.controls[row.id]?.value ?? '',
      })),
      this.reasonRequired() ? this.reason.value : '',
      campaign.version,
      this.inputLocale,
      this.reasonRequired(),
    );
    if (!body) {
      this.failure.set({
        key: this.reasonRequired()
          ? 'Select one to 100 rows, enter exact nonnegative quantities and provide a reason of at most 500 characters.'
          : 'Select one to 100 rows and enter exact nonnegative quantities.',
        fields: {},
        rows: {},
        conflict: false,
        uncertain: false,
      });
      return;
    }
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether the selected-row review still owns its mounted record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.values.disable({ emitEvent: false });
    this.reason.disable({ emitEvent: false });
    this.failure.set(null);
    try {
      const latest = await this.service.loadAllocationReview(id, originals, owns);
      if (!owns()) return;
      const changed =
        latest.campaign.version !== campaign.version ||
        originals.some((original) => {
          const row = latest.demands.find((value) => value.id === original.id);
          return (
            !row ||
            row.version !== original.version ||
            row.requestedQuantity !== original.requestedQuantity ||
            row.allocatedQuantity !== original.allocatedQuantity
          );
        });
      if (changed) {
        this.latest.set(latest);
        this.state.set('conflict');
        return;
      }
      this.review.set(structuredClone(body));
      this.latest.set(null);
    } catch (error: unknown) {
      if (owns())
        this.failure.set(
          purchaseCoordinationFailure(
            error,
            originals.map((row) => row.id),
            'allocation',
          ),
        );
    } finally {
      if (owns()) {
        this.loading.set(false);
        if (this.state() === 'idle') {
          this.values.enable({ emitEvent: false });
          this.reason.enable({ emitEvent: false });
        }
      }
    }
  }
  /** Closes an unsent review without modifying the original draft or reason. */
  protected closeReview(): void {
    if (this.state() === 'idle') this.review.set(null);
  }
  /** @returns {Promise<void>} Resolves after one reviewed patch followed only by read synchronization. */
  protected async submit(): Promise<void> {
    const body = this.review();
    if (!this.owns() || this.locked() || !body || !this.editable()) return;
    const generation = this.generation,
      id = this.id(),
      originals = this.draftRows().map((row) => row.original);
    /** @returns {boolean} Whether this write still owns its original mounted session and record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    const notificationAttempt = ++this.notificationAttempt;
    this.state.set('saving');
    this.values.disable({ emitEvent: false });
    this.reason.disable({ emitEvent: false });
    this.failure.set(null);
    this.submitted.set(originals);
    try {
      await this.service.setAllocations(id, structuredClone(body), owns);
      if (!owns()) return;
      this.state.set('saved-awaiting-refresh');
      this.review.set(null);
      await this.refreshSaved();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = purchaseCoordinationFailure(
        error,
        body.allocations?.map((row) => row.demandId) ?? [],
        'allocation',
      );
      if (failure && !failure.uncertain && !failure.conflict) {
        const key = modalCoordinationToastKey(error, failure, ['reason']);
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
      this.review.set(null);
    } finally {
      if (owns() && this.state() === 'idle') {
        this.values.enable({ emitEvent: false });
        this.reason.enable({ emitEvent: false });
      }
    }
  }
  /** @returns {Promise<void>} Resolves after refreshing exact saved rows and related summaries, never repeating PUT. */
  protected async refreshSaved(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() !== 'saved-awaiting-refresh') return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether saved-state reads still own their original record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      const latest = await this.service.loadAllocationReview(id, this.submitted(), owns);
      if (!owns()) return;
      for (const key of new Set(latest.demands.map((row) => row.campaignItemId))) {
        await this.service.itemLabel(id, key, owns);
        if (!owns()) return;
      }
      this.latest.set(latest);
      this.campaign.set(latest.campaign);
      for (const key of Object.keys(this.values.controls))
        this.values.removeControl(key, { emitEvent: false });
      this.drafts.set(new Map());
      this.reason.reset('', { emitEvent: false });
      this.values.enable({ emitEvent: false });
      this.reason.enable({ emitEvent: false });
      this.state.set('synchronized');
      this.synchronized.emit();
      await this.loadPage();
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error, [], 'allocation'));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after a separate latest-state comparison without replacing original tokens. */
  protected async compare(): Promise<void> {
    if (
      !this.owns() ||
      this.loading() ||
      (this.state() !== 'conflict' && this.state() !== 'outcome-unknown')
    )
      return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether this comparison still owns its mounted record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      const latest = await this.service.loadAllocationReview(
        id,
        this.draftRows().map((row) => row.original),
        owns,
      );
      if (owns()) this.latest.set(latest);
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error, [], 'allocation'));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** Accepts displayed records as new originals while preserving explicitly entered quantities and reason. */
  protected acceptLatest(): void {
    const latest = this.latest();
    if (!this.owns() || this.loading() || !latest || !canSetAllocations(latest.campaign)) return;
    const next = new Map(this.drafts());
    for (const row of latest.demands) {
      const previous = next.get(row.id);
      if (!previous) return;
      next.set(row.id, { ...previous, original: structuredClone(row) });
    }
    this.drafts.set(next);
    this.campaign.set(latest.campaign);
    this.latest.set(null);
    this.review.set(null);
    this.state.set('idle');
    this.failure.set(null);
    this.values.enable({ emitEvent: false });
    this.reason.enable({ emitEvent: false });
  }
  /**
   * Applies region paging while preserving every draft and the campaign-list context.
   * @param event - Shared pagination event.
   */
  protected paginate(event: PageChangeEvent): void {
    if (
      this.state() === 'saving' ||
      (event.pageSize !== 12 && event.pageSize !== 25 && event.pageSize !== 50) ||
      !Number.isSafeInteger(event.pageIndex) ||
      event.pageIndex < 0 ||
      event.pageIndex * event.pageSize > 2147483647
    )
      return;
    const current = this.query();
    const nextQuery: CoordinationQuery = {
      ...current,
      pageSize: event.pageSize,
      pageNumber: event.pageSize === current.pageSize ? event.pageIndex + 1 : 1,
    };
    if (this.embeddedModal()) {
      this.query.set(nextQuery);
      void this.loadPage();
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: coordinationUrlQuery(nextQuery, 'Allocation'),
    });
  }
  /**
   * Applies one exact reference to the allocation projection without discarding edits.
   * @param selection - Visible picker reference.
   */
  protected selectScope(selection: ScopeSelection): void {
    if (!this.owns() || this.locked() || this.picker() !== selection.kind) return;
    const nextQuery = {
      ...this.query(),
      pageNumber: 1,
      ...(selection.kind === 'campaignItem'
        ? { campaignItemId: selection.value.id }
        : { targetOrchardId: selection.value.id }),
    };
    this.picker.set(null);
    if (this.embeddedModal()) {
      this.query.set(nextQuery);
      void this.loadPage();
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: coordinationUrlQuery(nextQuery, 'Allocation'),
    });
  }
  /** Resets filters explicitly, retaining memory-only draft rows. */
  protected reset(): void {
    if (this.state() === 'saving') return;
    if (this.embeddedModal()) {
      this.query.set(defaultCoordinationQuery());
      void this.loadPage();
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        AllocationPageNumber: null,
        AllocationPageSize: null,
        AllocationCampaignItemId: null,
        AllocationTargetOrchardId: null,
      },
    });
  }
}
