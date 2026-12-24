import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  OutputCommitmentDetailResponse as OutputCommitmentDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
} from '@api/models';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { NoOrchardError, OutputSupplyService } from '../services/output-supply.service';
import { isOnOrBefore, productLabel, SupplyItemOption } from '../utils/supply-format.util';

/** What the commitment dialog is doing. */
export type CommitmentAction =
  | { readonly kind: 'submit'; readonly item: SupplyItemOption }
  | {
      readonly kind: 'revise' | 'withdraw' | 'reconfirm';
      readonly item: SupplyItemOption;
      readonly commitment: OutputCommitmentDetailDto;
    };

@Component({
  selector: 'app-supply-board',
  imports: [
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Tag,
    Textarea,
  ],
  templateUrl: './supply-board.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyBoard {
  private readonly service = inject(OutputSupplyService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private modalAttempt = 0;
  private sequence = 0;
  private orchardId: string | null = null;
  protected readonly requests = signal<SupplyRequestDetailDto[]>([]);
  protected readonly commitments = signal<OutputCommitmentDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly noOrchard = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly action = signal<CommitmentAction | null>(null);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly today = new Date();

  protected readonly form = new FormGroup({
    quantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
    }),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  /** Active (not withdrawn) commitments keyed by supply request item. */
  protected readonly activeCommitments = computed(() => {
    const map = new Map<string, OutputCommitmentDetailDto>();
    for (const c of this.commitments()) if (!c.deletedAt) map.set(c.supplyRequestItemId, c);
    return map;
  });

  /** Published requests, plus closed ones this orchard has committed to (so the owner sees they closed). */
  protected readonly shownRequests = computed(() => {
    const mine = this.activeCommitments();
    return this.requests().filter(
      (r) => r.status !== 'Closed' || r.items.some((item) => mine.has(item.id)),
    );
  });

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    void this.load();
  }

  /** Catalog label of an item, for the template. */
  protected readonly productLabel = productLabel;

  /**
   * Builds the option shown in dialogs for a supply request item.
   * @param request - Parent supply request.
   * @param index - Item index inside the request.
   * @returns {SupplyItemOption | null} Option, or null when the index is out of range.
   */
  protected option(request: SupplyRequestDetailDto, index: number): SupplyItemOption | null {
    const item = request.items[index];
    if (!item) return null;
    return {
      id: item.id,
      contractItemId: item.contractItemId,
      requestCode: request.requestCode,
      quantityNeeded: item.quantityNeeded,
      qualityCriteria: item.qualityCriteria,
      responseDeadline: item.responseDeadline,
      deliveryDeadline: item.deliveryDeadline,
      product: productLabel(item),
      grade: item.grade,
      label: request.requestCode,
      unitCode: item.unitCode,
      memberPurchasePrice: item.memberPurchasePrice,
      termsVersion: item.termsVersion,
    };
  }

  /**
   * Whether commitments can still be changed for an item.
   * @param responseDeadline - Item response deadline.
   * @returns {boolean} True on or before the deadline.
   */
  protected canRespond(responseDeadline: string): boolean {
    return isOnOrBefore(responseDeadline, this.today);
  }

  /**
   * Loads published supply requests and the owner's commitments.
   * @returns {Promise<void>} Completion of the reads.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.noOrchard.set(false);
    try {
      const orchardId = this.orchardId ?? (await this.service.orchardId());
      this.orchardId = orchardId;
      const [requests, commitments] = await Promise.all([
        this.service.visibleRequests(),
        this.service.commitments(orchardId),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.requests.set(requests);
      this.commitments.set(commitments);
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Opens the commitment dialog.
   * @param action - Submit, revise or withdraw with its item.
   * @returns {void}
   */
  protected open(action: CommitmentAction): void {
    this.modalAttempt++;
    const quantity =
      action.kind === 'submit' ? action.item.quantityNeeded : action.commitment.committedQuantity;
    this.form.reset({
      quantity: String(quantity),
      notes: action.kind === 'submit' ? '' : (action.commitment.notes ?? ''),
      reason: '',
    });
    this.action.set(action);
  }

  /**
   * Closes the dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.action.set(null);
  }

  /**
   * Sends the submit, revise or withdraw request of the open dialog.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(): Promise<void> {
    const action = this.action();
    const orchardId = this.orchardId;
    if (!action || !orchardId || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    const { quantity, notes, reason } = this.form.controls;
    if (action.kind !== 'withdraw' && (quantity.invalid || notes.invalid)) return;
    if (reason.invalid) return;
    const scope = this.orchardId;
    const targetAtSubmit = this.action();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.orchardId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.action() === targetAtSubmit;
    this.saving.set(true);
    try {
      if (action.kind === 'submit') {
        await this.service.submitCommitments(orchardId, [
          {
            supplyRequestItemId: action.item.id,
            quantity: parseDecimal(quantity.value),
            notes: notes.value.trim() || null,
            termsVersion: action.item.termsVersion,
          },
        ]);
        void this.modalToast.show({
          key: 'Commitment submitted.',
          severity: 'success',
          owns: ownsScope,
        });
      } else if (action.kind === 'revise') {
        await this.service.reviseCommitment(orchardId, action.commitment.id, {
          quantity: parseDecimal(quantity.value),
          notes: notes.value.trim() || null,
          reason: reason.value.trim() || null,
          rowVersion: action.commitment.rowVersion,
          termsVersion: action.item.termsVersion,
        });
        void this.modalToast.show({
          key: 'Commitment revised.',
          severity: 'success',
          owns: ownsScope,
        });
      } else if (action.kind === 'reconfirm') {
        const next = parseDecimal(quantity.value);
        await this.service.reconfirmCommitment(orchardId, action.commitment.id, {
          termsVersion: action.item.termsVersion ?? action.commitment.currentTermsVersion,
          quantity: next === action.commitment.committedQuantity ? null : next,
          rowVersion: action.commitment.rowVersion,
        });
        void this.modalToast.show({
          key: 'New terms confirmed.',
          severity: 'success',
          owns: ownsScope,
        });
      } else {
        await this.service.withdrawCommitment(
          orchardId,
          action.commitment.id,
          reason.value.trim() || null,
          action.commitment.rowVersion,
        );
        void this.modalToast.show({
          key: 'Commitment withdrawn.',
          severity: 'success',
          owns: ownsScope,
        });
      }
      if (this.destroy.destroyed) return;
      this.action.set(null);
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (extractProblemDetails(error)?.errorCode === API_ERROR_CODES.OutputCommitment_TermsChanged)
        await this.reloadOpenItem(action);
      if (failure)
        void this.modalToast.show({
          key: failure.key,
          traceId: failure.traceId,
          owns: ownsScope,
        });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Reloads the board and points the open dialog at the item's current terms.
   * @param action - Dialog action whose terms changed on the server.
   * @returns {Promise<void>} Completion of the reload.
   */
  private async reloadOpenItem(action: CommitmentAction): Promise<void> {
    await this.load();
    for (const request of this.requests()) {
      const index = request.items.findIndex((item) => item.id === action.item.id);
      const item = index >= 0 ? this.option(request, index) : null;
      if (!item) continue;
      const commitment =
        action.kind === 'submit' ? undefined : this.activeCommitments().get(item.id);
      if (action.kind === 'submit') this.action.set({ kind: 'submit', item });
      else this.action.set({ ...action, item, commitment: commitment ?? action.commitment });
      return;
    }
  }
}
