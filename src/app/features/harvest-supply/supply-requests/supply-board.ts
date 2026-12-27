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
  OrchardAllocationResponse as OrchardAllocationDto,
  OutputCommitmentDetailResponse as OutputCommitmentDetailDto,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
  SupplyRequestDetailResponse as SupplyRequestDetailDto,
  SupplyRequestItemResponse as SupplyRequestItemDto,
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
      readonly kind: 'revise' | 'withdraw' | 'reconfirm' | 'adjust';
      readonly item: SupplyItemOption;
      readonly commitment: OutputCommitmentDetailDto;
    };

/** Offer the owner is answering: an allocation or a supplementary request, accepted or declined. */
export type OfferAnswer =
  | {
      readonly kind: 'allocation';
      readonly decision: 'Accept' | 'Decline';
      readonly offer: OrchardAllocationDto;
    }
  | {
      readonly kind: 'supplementary';
      readonly decision: 'Accept' | 'Decline';
      readonly offer: SupplementaryRequestDetailDto;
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
  protected readonly allocations = signal<OrchardAllocationDto[]>([]);
  protected readonly supplementary = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly answer = signal<OfferAnswer | null>(null);
  /** The server asked to confirm commitments above the expected yield (MSG-132). */
  protected readonly confirmYield = signal(false);
  /** Failure of the accept or decline dialog, shown inside it. */
  protected readonly answerError = signal<FeatureError | null>(null);
  protected readonly answerReason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });

  /** Allocations of open contracts without an answer; one past its answer period stays until its delivery deadline. */
  protected readonly pendingAllocations = computed(() =>
    this.allocations().filter(
      (a) =>
        a.responseStatus === 'Pending' &&
        a.contractOpen !== false &&
        (!this.lapsed(a) || isOnOrBefore(a.deliveryDeadline, this.today)),
    ),
  );
  /** Open supplementary requests without an answer; the cooperative or the end of the contract closes them. */
  protected readonly pendingSupplementary = computed(() =>
    this.supplementary().filter(
      (r) =>
        r.responseStatus === 'Pending' &&
        r.status === 'Open' &&
        (!this.lapsed(r) || isOnOrBefore(r.deliveryDeadline, this.today)),
    ),
  );
  /** Accepted allocations keyed by supply request item: these commitments change only by adjustment request. */
  protected readonly acceptedAllocations = computed(() => {
    const map = new Map<string, OrchardAllocationDto>();
    for (const a of this.allocations())
      if (a.acceptedQuantity > 0) map.set(a.supplyRequestItemId, a);
    return map;
  });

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
      downgradedMemberPrice: item.downgradedMemberPrice,
      serviceFeePerUnit: item.serviceFeePerUnit,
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
      const [requests, commitments, allocations, supplementary] = await Promise.all([
        this.service.visibleRequests(),
        this.service.commitments(orchardId),
        this.service.allocations(orchardId),
        this.service.supplementaryRequests(),
      ]);
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.requests.set(requests);
      this.commitments.set(commitments);
      this.allocations.set(allocations);
      this.supplementary.set(supplementary.filter((r) => r.memberOrchardId === orchardId));
    } catch (error: unknown) {
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      if (error instanceof NoOrchardError) this.noOrchard.set(true);
      else this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Finds a contract item in the supply requests the owner sees.
   * @param contractItemId - Contract item UUID.
   * @returns {SupplyRequestItemDto | null} Item with its product, unit and price, or null when unknown.
   */
  protected contractItem(contractItemId: string): SupplyRequestItemDto | null {
    for (const request of this.requests()) {
      const item = request.items.find((i) => i.contractItemId === contractItemId);
      if (item) return item;
    }
    return null;
  }

  /**
   * Whether the owner can no longer answer an offer.
   * @param offer - Allocation or supplementary request awaiting an answer.
   * @returns {boolean} True after the last answer day.
   */
  protected lapsed(offer: { readonly responseDeadline?: string | null }): boolean {
    return !!offer.responseDeadline && !isOnOrBefore(offer.responseDeadline, this.today);
  }

  /**
   * Question of the withdraw dialog; it promises a second chance only while registration is open.
   * @param action - Withdraw action of the open dialog.
   * @returns {string} English i18n key.
   */
  protected withdrawQuestion(action: CommitmentAction): string {
    const request = this.requests().find((r) => r.items.some((i) => i.id === action.item.id));
    return request?.status !== 'Closed' &&
      !request?.registrationClosedAt &&
      this.canRespond(action.item.responseDeadline)
      ? 'Withdraw your commitment of {{qty}}? You can commit again before the deadline.'
      : 'Withdraw your commitment of {{qty}}? Registration has ended, so you cannot commit again. Your quota for this product is cancelled too.';
  }

  /**
   * Opens the accept or decline dialog of an offer.
   * @param answer - Offer and chosen decision.
   * @returns {void}
   */
  protected openAnswer(answer: OfferAnswer): void {
    this.answerReason.reset();
    this.answerError.set(null);
    this.answer.set(answer);
  }

  /**
   * Closes the answer dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected closeAnswer(visible: boolean): void {
    if (!visible && !this.saving()) this.answer.set(null);
  }

  /**
   * Sends the owner's answer; declining needs a reason.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async sendAnswer(): Promise<void> {
    const answer = this.answer();
    const orchardId = this.orchardId;
    if (!answer || !orchardId || this.saving()) return;
    const reason = this.answerReason.value.trim();
    if (this.answerReason.invalid || (answer.decision === 'Decline' && !reason)) {
      this.answerReason.markAsTouched();
      return;
    }
    this.saving.set(true);
    this.answerError.set(null);
    try {
      if (answer.kind === 'allocation')
        await this.service.respondToAllocation(orchardId, answer.offer.id, {
          action: answer.decision,
          reason: reason || null,
          rowVersion: answer.offer.rowVersion,
        });
      else
        await this.service.respondToSupplementary(orchardId, answer.offer.id, {
          action: answer.decision,
          reason: reason || null,
          rowVersion: answer.offer.rowVersion ?? '',
        });
      if (this.destroy.destroyed) return;
      this.answer.set(null);
      void this.modalToast.show({
        key: answer.decision === 'Accept' ? 'Offer accepted.' : 'Offer declined.',
        severity: 'success',
        owns: () => !this.destroy.destroyed,
      });
      await this.load();
    } catch (error: unknown) {
      if (this.destroy.destroyed) return;
      const failure = featureError(error);
      this.answerError.set(failure);
      if (failure?.conflict) await this.reloadAnswer(answer);
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }

  /**
   * Reloads the board and shows the current terms of the offer in the open dialog, so the owner answers what they read.
   * @param answer - Answer refused because the offer changed on the server.
   * @returns {Promise<void>} Completion of the reload.
   */
  private async reloadAnswer(answer: OfferAnswer): Promise<void> {
    await this.load();
    if (this.answer() !== answer) return;
    if (answer.kind === 'allocation') {
      const offer = this.pendingAllocations().find((a) => a.id === answer.offer.id);
      if (offer) this.answer.set({ ...answer, offer });
    } else {
      const offer = this.pendingSupplementary().find((r) => r.id === answer.offer.id);
      if (offer) this.answer.set({ ...answer, offer });
    }
  }

  /**
   * Opens the commitment dialog.
   * @param action - Submit, revise or withdraw with its item.
   * @returns {void}
   */
  protected open(action: CommitmentAction): void {
    this.modalAttempt++;
    this.confirmYield.set(false);
    const quantity =
      action.kind === 'submit' ? action.item.quantityNeeded : action.commitment.committedQuantity;
    // An orchard that can no longer deliver asks to lower its commitment to zero (UC-094).
    this.form.controls.quantity.setValidators([
      Validators.required,
      decimalValidator({ scale: 4, allowZero: action.kind === 'adjust' }),
    ]);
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
   * @param confirmAboveExpectedYield - True after the owner accepted going above the expected yield.
   * @returns {Promise<void>} Completion of the request.
   */
  protected async save(confirmAboveExpectedYield = false): Promise<void> {
    const action = this.action();
    const orchardId = this.orchardId;
    if (!action || !orchardId || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    const { quantity, notes, reason } = this.form.controls;
    if (action.kind !== 'withdraw' && (quantity.invalid || notes.invalid)) return;
    if (reason.invalid) return;
    if (action.kind === 'adjust' && !reason.value.trim()) return;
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
    this.confirmYield.set(false);
    try {
      if (action.kind === 'submit') {
        await this.service.submitCommitments(
          orchardId,
          [
            {
              supplyRequestItemId: action.item.id,
              quantity: parseDecimal(quantity.value),
              notes: notes.value.trim() || null,
              termsVersion: action.item.termsVersion,
            },
          ],
          confirmAboveExpectedYield,
        );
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
          confirmAboveExpectedYield,
        });
        void this.modalToast.show({
          key: 'Commitment revised.',
          severity: 'success',
          owns: ownsScope,
        });
      } else if (action.kind === 'adjust') {
        await this.service.requestAdjustment(orchardId, action.commitment.id, {
          requestedQuantity: parseDecimal(quantity.value),
          reason: reason.value.trim(),
          rowVersion: action.commitment.rowVersion,
        });
        void this.modalToast.show({
          key: 'Adjustment request sent.',
          severity: 'success',
          owns: ownsScope,
        });
      } else if (action.kind === 'reconfirm') {
        const next = parseDecimal(quantity.value);
        await this.service.reconfirmCommitment(orchardId, action.commitment.id, {
          termsVersion: action.item.termsVersion ?? action.commitment.currentTermsVersion,
          quantity: next === action.commitment.committedQuantity ? null : next,
          rowVersion: action.commitment.rowVersion,
          confirmAboveExpectedYield,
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
      if (
        extractProblemDetails(error)?.errorCode ===
        API_ERROR_CODES.OutputCommitment_AboveExpectedYield
      ) {
        this.confirmYield.set(true);
        return;
      }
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
