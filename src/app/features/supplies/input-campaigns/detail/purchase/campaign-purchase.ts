import { modalCoordinationToastKey } from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { CAMPAIGN_STATUS_LABELS } from '@app/features/supplies/input-campaigns/constants/coordination-ui.constants';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostAttributeToken,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ConfirmPurchaseInput } from '@api/models/confirm-purchase-input';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { DatePicker } from 'primeng/datepicker';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { CooperativeCoordinationService } from '@app/features/supplies/input-campaigns/services/cooperative-coordination.service';
import {
  CommandState,
  CoordinationFailure,
} from '@app/features/supplies/input-campaigns/models/coordination-ui.model';
import {
  PurchaseRowForm,
  PurchaseSnapshot,
} from '@app/features/supplies/input-campaigns/models/purchase-coordination.model';
import { purchaseCommand } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-form.util';
import { purchaseCoordinationFailure } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-error.util';
import { purchaseCoordinationUrl } from '@app/features/supplies/input-campaigns/utils/purchase-coordination-url.util';
import { coordinationNumber } from '@app/features/supplies/input-campaigns/utils/coordination-number.util';
import { canConfirmPurchase } from '@app/features/supplies/input-campaigns/utils/coordination-state.util';
import { CoordinationDocuments } from '@app/features/supplies/input-campaigns/components/coordination-documents/coordination-documents';
import {
  validCoordinationPage,
  sameCoordinationSnapshot,
} from '@app/features/supplies/input-campaigns/utils/coordination-page.util';
import {
  campaignUrlQuery,
  defaultCampaignQuery,
  readCampaignQuery,
} from '@app/features/supplies/input-campaigns/utils/campaign-query.util';

@Component({
  selector: 'app-campaign-purchase',
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    DatePicker,
    Message,
    Dialog,
    ModalFocus,
    CoordinationDocuments,
  ],
  templateUrl: './campaign-purchase.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignPurchase {
  private readonly service = inject(CooperativeCoordinationService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly embeddedAttr = inject(new HostAttributeToken('data-embedded-modal'), {
    optional: true,
  });
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;

  /** When true, reads `campaignIdInput` and hides standalone back/header navigation. */
  readonly embeddedModal = input(false);
  /** Target campaign UUID when launched inside the coordination modal. */
  readonly campaignIdInput = input<string | null>(null);
  /** Emitted once purchase confirmation completes and synchronizes on the server. */
  readonly synchronized = output<void>();
  /** Emitted when the user closes the purchase confirmation modal. */
  readonly closed = output<void>();
  protected readonly language = inject(LanguageService);
  protected readonly statuses = CAMPAIGN_STATUS_LABELS;
  protected readonly canConfirmPurchase = canConfirmPurchase;
  protected readonly inputLocale = this.language.currentLang();
  private readonly epoch = this.auth.sessionEpoch();
  private destroyed = false;
  private generation = 0;
  private readonly formRevision = signal(0);
  /** @returns {boolean} Whether this purchased campaign remains owned by the current cooperative session. */
  protected readonly ownsDocuments = (): boolean =>
    this.owns() && this.snapshot()?.campaign.effectiveStatus === 'Purchased';
  private discardResolve: ((value: boolean) => void) | null = null;
  protected readonly id = signal('');
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === 'CooperativeRepresentative',
  );
  protected readonly backUrl = computed(() => purchaseCoordinationUrl(this.id(), 'coordination'));
  protected readonly allocationUrl = computed(() =>
    purchaseCoordinationUrl(this.id(), 'allocations'),
  );
  protected readonly context = campaignUrlQuery(
    (this.route ? readCampaignQuery(this.route.snapshot.queryParamMap) : null) ??
      defaultCampaignQuery(),
  );
  protected readonly snapshot = signal<PurchaseSnapshot | null>(null);
  protected readonly latest = signal<PurchaseSnapshot | null>(null);
  protected readonly review = signal<ConfirmPurchaseInput | null>(null);
  protected readonly state = signal<CommandState>('idle');
  private readonly purchaseBody = viewChild<ElementRef<HTMLElement>>('purchaseBody');
  protected readonly savedModal = computed(
    () =>
      this.embeddedModal() &&
      (this.state() === 'saved-awaiting-refresh' || this.state() === 'synchronized'),
  );
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly loading = signal(false);
  protected readonly attempted = signal(false);
  protected readonly discardVisible = signal(false);
  protected readonly form = new FormGroup({ items: new FormArray<PurchaseRowForm>([]) });
  protected readonly locked = computed(
    () =>
      this.loading() ||
      this.state() === 'saving' ||
      this.state() === 'saved-awaiting-refresh' ||
      this.state() === 'synchronized' ||
      this.state() === 'conflict' ||
      this.state() === 'outcome-unknown',
  );
  constructor() {
    afterRenderEffect(() => {
      if (!this.savedModal()) return;
      const body = this.purchaseBody()?.nativeElement;
      // Reveal both the pending message and the result of each reload.
      this.loading();
      if (body) body.scrollTop = 0;
    });
    /**
     * Warns before losing a local draft or unresolved write outcome.
     * @param event - Native unload request.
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
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.formRevision.update((value) => value + 1);
      this.review.set(null);
      if (this.state() === 'idle') this.failure.set(null);
    });
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const nextId = this.campaignIdInput() ?? '';
      untracked(() => {
        ++this.generation;
        this.loading.set(false);
        this.form.enable({ emitEvent: false });
        this.id.set(nextId);
        this.snapshot.set(null);
        this.latest.set(null);
        this.review.set(null);
        this.form.controls.items.clear({ emitEvent: false });
        this.form.markAsPristine();
        this.state.set('idle');
        if (nextId) {
          void this.load();
        }
      });
    });
    if (this.embeddedAttr !== 'true') {
      this.route?.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
        if (this.embeddedModal()) {
          return;
        }
        ++this.generation;
        this.loading.set(false);
        this.form.enable({ emitEvent: false });
        this.id.set(params.get('id') ?? '');
        this.snapshot.set(null);
        this.latest.set(null);
        this.review.set(null);
        this.form.controls.items.clear({ emitEvent: false });
        this.form.markAsPristine();
        this.state.set('idle');
        void this.load();
      });
    }
  }

  /** Prompts for discard confirmation when dirty, then emits `closed` inside a modal. */
  protected async onCloseClick(): Promise<void> {
    if (this.state() === 'saving') {
      return;
    }
    if (!this.hasUnsavedChanges() || (await this.confirmDiscardChanges())) {
      this.closed.emit();
    }
  }
  /** @returns {boolean} Whether this page still owns its original authenticated session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {boolean} Whether navigation could discard unsaved or unresolved work. */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      (this.state() === 'saving' ||
        this.state() === 'outcome-unknown' ||
        this.state() === 'conflict' ||
        (this.form.dirty && this.state() !== 'synchronized'))
    );
  }
  /** @returns {Promise<boolean>} Resolves after an explicit translated discard decision. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.state() === 'saving') return Promise.resolve(false);
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }
  /**
   * Settles the pending navigation decision without affecting command state.
   * @param accept - Whether to discard this mounted page.
   */
  protected discard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }
  /**
   * Creates blank editable controls for every authoritative item, preserving input on later comparisons.
   * @param snapshot - Complete initial purchase snapshot.
   */
  private initialize(snapshot: PurchaseSnapshot): void {
    this.snapshot.set(snapshot);
    this.form.controls.items.clear({ emitEvent: false });
    for (const item of snapshot.items)
      this.form.controls.items.push(
        new FormGroup({
          campaignItemId: new FormControl(item.id, { nonNullable: true }),
          purchasedQuantity: new FormControl('', { nonNullable: true }),
          unitPrice: new FormControl('', { nonNullable: true }),
          supplierReference: new FormControl('', { nonNullable: true }),
          expectedDeliveryDate: new FormControl<Date | null>(null),
        }),
        { emitEvent: false },
      );
    this.form.markAsPristine();
  }
  /** @returns {Promise<void>} Resolves after loading a complete eligible initial snapshot. */
  protected async load(): Promise<void> {
    if (!this.owns() || this.loading() || this.form.dirty || this.state() !== 'idle') return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether this load still owns its original route. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      if (!isRecordId(id)) throw new Error('Invalid campaign identifier');
      const snapshot = await this.service.loadPurchaseSnapshot(id, owns);
      if (owns()) this.initialize(snapshot);
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Reports local decimal or exact submitted-row errors without reordering their IDs.
   * @param row - Current typed item form.
   * @param field - Editable field.
   * @returns {string | null} Safe translation key or valid marker.
   */
  protected fieldError(
    row: PurchaseRowForm,
    field: 'purchasedQuantity' | 'unitPrice' | 'supplierReference' | 'expectedDeliveryDate',
  ): string | null {
    this.formRevision();
    const server = this.failure()?.rows[row.controls.campaignItemId.value]?.[field];
    if (server) return server;
    if (!this.attempted()) return null;
    if (field === 'unitPrice' || field === 'purchasedQuantity') {
      const result = coordinationNumber(
        row.controls[field].value,
        this.inputLocale,
        field === 'unitPrice' ? 'price' : 'nonnegativeQuantity',
      );
      return result.ok ? null : result.key;
    }
    if (field === 'supplierReference') {
      const text = row.controls.supplierReference.value.trim();
      return !text
        ? 'This field is required.'
        : text.length > 100
          ? 'This value is too long.'
          : null;
    }
    return formatLocalDate(row.controls.expectedDeliveryDate.value)
      ? null
      : 'This field is required.';
  }
  /** @returns {Promise<void>} Resolves after revalidating the complete authority envelope before review. */
  protected async prepareReview(): Promise<void> {
    const original = this.snapshot();
    if (!this.owns() || this.locked() || !original) return;
    this.notificationAttempt++;
    this.attempted.set(true);
    this.form.markAllAsTouched();
    const body = purchaseCommand(
      this.form.getRawValue().items,
      original.items.map((item) => item.id),
      original.campaign.version,
      this.inputLocale,
    );
    if (!body) {
      this.failure.set({
        key: 'Complete every purchase row before reviewing.',
        fields: {},
        rows: {},
        conflict: false,
        uncertain: false,
      });
      return;
    }
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether this preparation still owns its record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.form.disable({ emitEvent: false });
    this.failure.set(null);
    try {
      const latest = await this.service.loadPurchaseSnapshot(id, owns);
      if (!owns()) return;
      if (
        !sameCoordinationSnapshot(original.campaign, latest.campaign) ||
        original.items.length !== latest.items.length ||
        original.items.some(
          (item) =>
            !latest.items.some((value) => value.id === item.id && value.unitId === item.unitId),
        )
      ) {
        this.latest.set(latest);
        this.state.set('conflict');
        return;
      }
      this.snapshot.set(latest);
      this.review.set(structuredClone(body));
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error));
    } finally {
      if (owns()) {
        this.loading.set(false);
        if (this.state() === 'idle') this.form.enable({ emitEvent: false });
      }
    }
  }
  /** Closes a review without losing its editable values. */
  protected closeReview(): void {
    if (this.state() === 'idle') this.review.set(null);
  }
  /** @returns {Promise<void>} Resolves after one reviewed command and read-only synchronization. */
  protected async submit(): Promise<void> {
    const body = this.review(),
      original = this.snapshot();
    if (
      !this.owns() ||
      this.locked() ||
      !body ||
      !original ||
      !canConfirmPurchase(original.campaign)
    )
      return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether this write still belongs to its mounted record/session. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    const notificationAttempt = ++this.notificationAttempt;
    this.state.set('saving');
    this.form.disable({ emitEvent: false });
    this.failure.set(null);
    try {
      await this.service.confirmPurchase(id, structuredClone(body), owns);
      if (!owns()) return;
      this.state.set('saved-awaiting-refresh');
      if (this.embeddedModal()) this.form.markAsPristine();
      this.review.set(null);
      await this.refreshSaved();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = purchaseCoordinationFailure(
        error,
        body.items?.map((item) => item.campaignItemId) ?? [],
      );
      const presentation = failure?.conflict
        ? {
            ...failure,
            key: 'This purchase round changed while you were reviewing. Your entries are kept on this page. Review the latest state before confirming again.',
          }
        : failure;
      if (presentation && !presentation.uncertain && !presentation.conflict) {
        const key = modalCoordinationToastKey(error, presentation, []);
        this.failure.set({ ...presentation, modalPresented: true });
        if (key)
          this.modalToast.show({
            key,
            traceId: presentation.traceId,
            owns: () => owns() && notificationAttempt === this.notificationAttempt,
          });
      } else {
        this.failure.set(presentation);
      }
      this.state.set(
        failure?.conflict ? 'conflict' : failure?.uncertain ? 'outcome-unknown' : 'idle',
      );
      this.review.set(null);
      if (failure?.conflict) {
        this.latest.set(null);
        await this.compare(presentation);
      }
    } finally {
      if (owns() && this.state() === 'idle') this.form.enable({ emitEvent: false });
    }
  }
  /** @returns {Promise<void>} Resolves after GET-only synchronization; never repeats the successful POST. */
  protected async refreshSaved(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() !== 'saved-awaiting-refresh') return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether these reads still belong to the saved command's mounted page. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(null);
    try {
      // The saved modal reports read failures inline while ownership still guards each read.
      const ownsToast = this.embeddedModal() ? () => false : owns;
      const snapshot = await this.service.loadPurchaseSnapshot(id, owns, false, ownsToast);
      if (!owns()) return;
      if (
        snapshot.campaign.effectiveStatus !== 'Purchased' ||
        snapshot.campaign.storedStatus !== 'Purchased'
      )
        throw new Error('Purchase not yet synchronized');
      const allocations = await this.service.demands(
        id,
        { pageNumber: 1, pageSize: 25, campaignItemId: '', targetOrchardId: '' },
        true,
        owns,
        ownsToast,
      );
      if (!owns()) return;
      if (!validCoordinationPage(allocations, 1, 25)) throw new Error('Invalid allocation result');
      this.latest.set(snapshot);
      this.state.set('synchronized');
      this.form.markAsPristine();
      if (this.embeddedModal()) {
        this.synchronized.emit();
      }
    } catch (error: unknown) {
      if (owns() && !this.embeddedModal()) this.failure.set(purchaseCoordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Loads comparison data without accepting its token or resending the purchase.
   * @param retainedFailure - Original conflict presentation and trace to keep during automatic reads.
   * @returns {Promise<void>} Resolves after read-only comparison while retaining the original draft and token.
   */
  protected async compare(retainedFailure: CoordinationFailure | null = null): Promise<void> {
    if (
      !this.owns() ||
      this.loading() ||
      (this.state() !== 'conflict' && this.state() !== 'outcome-unknown')
    )
      return;
    const generation = this.generation,
      id = this.id();
    /** @returns {boolean} Whether the comparison still owns its original record. */
    const owns = () => this.owns() && generation === this.generation && id === this.id();
    this.loading.set(true);
    this.failure.set(retainedFailure);
    try {
      const latest = await this.service.loadPurchaseSnapshot(id, owns, false);
      if (owns()) this.latest.set(latest);
    } catch (error: unknown) {
      if (owns()) this.failure.set(purchaseCoordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /** Explicitly accepts the displayed authority for a new review, without replaying a write. */
  protected acceptLatest(): void {
    const latest = this.latest(),
      original = this.snapshot();
    if (
      !this.owns() ||
      this.loading() ||
      !latest ||
      !original ||
      !canConfirmPurchase(latest.campaign) ||
      latest.items.length !== original.items.length ||
      !original.items.every((item) =>
        latest.items.some((value) => value.id === item.id && value.unitId === item.unitId),
      )
    )
      return;
    this.snapshot.set(latest);
    this.latest.set(null);
    this.review.set(null);
    this.state.set('idle');
    this.failure.set(null);
    this.form.enable({ emitEvent: false });
  }
}
