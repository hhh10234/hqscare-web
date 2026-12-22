import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CampaignDetailResponse as CampaignDetailDto } from '@api/models/campaign-detail-response';
import { CampaignItemResponse as CampaignItemDto } from '@api/models/campaign-item-response';
import { InputDemandResponse as InputDemandDto } from '@api/models/input-demand-response';
import { OrchardMapResponse as OrchardMapDto } from '@api/models/orchard-map-response';
import { LanguageService } from '@core/i18n/language.service';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Dialog } from 'primeng/dialog';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { Message } from 'primeng/message';
import { InputCampaignsService } from '@app/features/supplies/input-campaigns/services/input-campaigns.service';
import { InputDemandsService } from '@app/features/supplies/input-campaigns/services/input-demands.service';
import { CoordinationReferencesService } from '@app/features/supplies/input-campaigns/services/coordination-references.service';
import {
  CommandState,
  CoordinationFailure,
} from '@app/features/supplies/input-campaigns/models/coordination-ui.model';
import {
  coordinationNumber,
  coordinationNumberText,
} from '@app/features/supplies/input-campaigns/utils/coordination-number.util';
import {
  coordinationFailure,
  modalCoordinationToastKey,
} from '@app/features/supplies/input-campaigns/utils/coordination-error.util';
import { canEditDemand } from '@app/features/supplies/input-campaigns/utils/coordination-state.util';

@Component({
  selector: 'app-campaign-demand-editor',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    TranslatePipe,
    Dialog,
    ModalFocus,
    Button,
    InputText,
    Textarea,
    Message,
  ],
  templateUrl: './campaign-demand-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignDemandEditor implements OnInit {
  readonly campaignId = input.required<string>();
  readonly item = input.required<CampaignItemDto>();
  readonly owner = input.required<() => boolean>();
  readonly closed = output<void>();
  readonly saved = output<void>();
  readonly registered = output<void>();
  private readonly campaigns = inject(InputCampaignsService);
  private readonly demands = inject(InputDemandsService);
  private readonly references = inject(CoordinationReferencesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private notificationAttempt = 0;
  protected readonly language = inject(LanguageService);
  protected readonly inputLocale = this.language.currentLang();
  private destroyed = false;
  private initialCampaignId = '';
  private initialItemId = '';
  private generation = 0;
  protected readonly loading = signal(false);
  protected readonly ready = signal(false);
  protected readonly state = signal<CommandState>('idle');
  protected readonly campaign = signal<CampaignDetailDto | null>(null);
  protected readonly orchard = signal<OrchardMapDto | null>(null);
  protected readonly snapshot = signal<InputDemandDto | null>(null);
  protected readonly latest = signal<InputDemandDto | null>(null);
  protected readonly latestLoaded = signal(false);
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly withdrawing = signal(false);
  protected readonly editing = signal(false);
  protected readonly closeConfirm = signal(false);
  protected readonly attempted = signal(false);
  protected readonly form = new FormGroup({
    quantity: new FormControl('', { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });
  protected readonly eligible = computed(() => {
    const c = this.campaign(),
      o = this.orchard();
    return !!c && !!o && canEditDemand(c, o);
  });
  protected readonly blocked = computed(
    () =>
      !this.ready() ||
      !this.eligible() ||
      this.loading() ||
      this.state() === 'saving' ||
      this.state() === 'saved-awaiting-refresh' ||
      this.state() === 'outcome-unknown' ||
      this.state() === 'conflict',
  );
  protected readonly quantityError = computed(() => {
    const server = this.failure()?.fields['requestedQuantity'];
    if (server) return server;
    return null;
  });
  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
    });
  }
  ngOnInit(): void {
    this.initialCampaignId = this.campaignId();
    this.initialItemId = this.item().id;
    void this.loadInitial();
  }
  /** @returns {boolean} Whether this editor still owns the current page and session. */
  private owns(): boolean {
    return (
      !this.destroyed &&
      this.owner()() &&
      this.campaignId() === this.initialCampaignId &&
      this.item().id === this.initialItemId
    );
  }
  /** @returns {boolean} Whether closing would lose a draft or an unresolved command outcome. */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      (this.form.dirty ||
        this.state() === 'saving' ||
        this.state() === 'outcome-unknown' ||
        this.state() === 'conflict')
    );
  }
  /** @returns {boolean} Whether navigation must wait for the active write to settle. */
  isSaving(): boolean {
    return this.state() === 'saving';
  }
  /** @returns {Promise<void>} Resolves after reading fresh campaign, owner and exact demand snapshots. */
  protected async loadInitial(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() !== 'idle') return;
    const generation = ++this.generation;
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns() && generation === this.generation;
    this.loading.set(true);
    this.ready.set(false);
    this.failure.set(null);
    try {
      const [campaign, orchard] = await Promise.all([
        this.campaigns.detail(this.campaignId(), owns),
        this.references.owner(owns),
      ]);
      if (!owns()) return;
      this.campaign.set(campaign);
      this.orchard.set(orchard);
      const demand = await this.demands.find(
        this.campaignId(),
        this.item().id,
        orchard.orchardId,
        owns,
      );
      if (!owns()) return;
      this.snapshot.set(demand);
      this.editing.set(false);
      this.form.reset({
        quantity: demand ? coordinationNumberText(demand.requestedQuantity, this.inputLocale) : '',
        reason: '',
      });
      this.ready.set(true);
    } catch (error: unknown) {
      if (owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (owns()) this.loading.set(false);
    }
  }
  /**
   * Opens update or withdrawal controls without discarding the user's entered reason.
   * @param withdraw - Whether to show the dedicated withdrawal action.
   */
  protected chooseAction(withdraw: boolean): void {
    if (!this.blocked()) {
      this.withdrawing.set(withdraw);
      this.editing.set(true);
    }
  }
  /** @returns {Promise<void>} Resolves after one explicit demand command and its presentation transition. */
  protected async submit(): Promise<void> {
    if (!this.owns() || this.blocked() || (this.snapshot() !== null && !this.editing())) return;
    this.attempted.set(true);
    const orchard = this.orchard(),
      snapshot = this.snapshot();
    const quantity = coordinationNumber(
      this.form.controls.quantity.value,
      this.inputLocale,
      'quantity',
    );
    const reason = this.form.controls.reason.value.trim();
    if (
      !orchard ||
      (!this.withdrawing() && !quantity.ok) ||
      (snapshot && (!reason || reason.length > 500)) ||
      (this.withdrawing() && !snapshot)
    ) {
      this.failure.set({
        key:
          !this.withdrawing() && !quantity.ok
            ? quantity.key
            : 'Enter a reason with at most 500 characters.',
        fields: {},
        rows: {},
        conflict: false,
        uncertain: false,
      });
      return;
    }
    const notificationAttempt = ++this.notificationAttempt;
    this.state.set('saving');
    this.form.disable({ emitEvent: false });
    this.failure.set(null);
    /** @returns {boolean} Whether this request still owns its mounted record and session. */
    const owns = () => this.owns();
    try {
      if (snapshot && this.withdrawing())
        await this.demands.withdraw(
          this.campaignId(),
          snapshot.id,
          { expectedVersion: snapshot.version, reason },
          owns,
        );
      else if (snapshot && quantity.ok)
        await this.demands.update(
          this.campaignId(),
          snapshot.id,
          { expectedVersion: snapshot.version, reason, requestedQuantity: quantity.value },
          owns,
        );
      else if (quantity.ok)
        await this.demands.register(
          this.campaignId(),
          {
            campaignItemId: this.item().id,
            targetOrchardId: orchard.orchardId,
            requestedQuantity: quantity.value,
          },
          owns,
        );
      if (!owns()) return;
      this.state.set('saved-awaiting-refresh');
      this.form.markAsPristine();
      if (!snapshot) {
        this.saved.emit();
        this.registered.emit();
        this.close();
        return;
      }
      await this.refreshAfterSave();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = coordinationFailure(error);
      if (failure && !failure.uncertain) {
        const editable = snapshot ? ['requestedQuantity', 'reason'] : ['requestedQuantity'];
        const key = modalCoordinationToastKey(error, failure, editable);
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
        failure?.conflict || failure?.code === API_ERROR_CODES.InputDemand_DemandAlreadySubmitted
          ? 'conflict'
          : failure?.uncertain
            ? 'outcome-unknown'
            : 'idle',
      );
    } finally {
      if (owns() && !this.blocked()) this.form.enable({ emitEvent: false });
    }
  }
  /** @returns {Promise<void>} Resolves after retrying only reads for an already successful write. */
  protected async refreshAfterSave(): Promise<void> {
    if (!this.owns() || this.loading()) return;
    const orchard = this.orchard();
    if (!orchard) return;
    this.loading.set(true);
    try {
      const [campaign, demand] = await Promise.all([
        this.campaigns.detail(this.campaignId(), () => this.owns()),
        this.demands.find(this.campaignId(), this.item().id, orchard.orchardId, () => this.owns()),
      ]);
      if (!this.owns()) return;
      this.campaign.set(campaign);
      this.snapshot.set(demand);
      this.withdrawing.set(false);
      this.editing.set(false);
      this.form.reset({
        quantity: demand ? coordinationNumberText(demand.requestedQuantity, this.inputLocale) : '',
        reason: '',
      });
      this.state.set('synchronized');
      this.form.enable({ emitEvent: false });
      this.saved.emit();
    } catch (error: unknown) {
      if (this.owns()) {
        this.failure.set(coordinationFailure(error));
        this.state.set('saved-awaiting-refresh');
      }
    } finally {
      if (this.owns()) this.loading.set(false);
    }
  }
  /** @returns {Promise<void>} Resolves after loading comparison data without replacing the reviewed token or draft. */
  protected async compareLatest(): Promise<void> {
    if (!this.owns() || this.loading() || this.state() === 'saving') return;
    const orchard = this.orchard();
    if (!orchard) return;
    this.loading.set(true);
    this.latestLoaded.set(false);
    try {
      const [campaign, latest, owner] = await Promise.all([
        this.campaigns.detail(this.campaignId(), () => this.owns()),
        this.demands.find(this.campaignId(), this.item().id, orchard.orchardId, () => this.owns()),
        this.references.owner(() => this.owns()),
      ]);
      if (!this.owns()) return;
      if (owner.orchardId !== orchard.orchardId) throw new Error('Owner context changed');
      this.campaign.set(campaign);
      this.orchard.set(owner);
      this.latest.set(latest);
      this.latestLoaded.set(true);
    } catch (error: unknown) {
      if (this.owns()) this.failure.set(coordinationFailure(error));
    } finally {
      if (this.owns()) this.loading.set(false);
    }
  }
  /** Accepts the separately displayed current snapshot without automatically sending another write. */
  protected acceptLatest(): void {
    if (!this.owns() || !this.latestLoaded() || !this.eligible() || this.loading()) return;
    this.snapshot.set(this.latest());
    this.latestLoaded.set(false);
    this.withdrawing.set(false);
    this.editing.set(false);
    this.state.set('idle');
    this.failure.set(null);
    this.form.enable({ emitEvent: false });
  }
  /** Asks before discarding dirty input or an unresolved outcome. */
  protected requestClose(): void {
    if (this.state() === 'saving') return;
    if (this.hasUnsavedChanges()) this.closeConfirm.set(true);
    else this.close();
  }
  /** Invalidates all pending presentation before closing this editor. */
  protected close(): void {
    this.destroyed = true;
    ++this.generation;
    this.closed.emit();
  }
}
