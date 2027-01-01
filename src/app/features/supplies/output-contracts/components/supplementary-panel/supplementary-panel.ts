import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { extractProblemDetails } from '@core/http/utils/http-error.util';
import { AuthService } from '@core/auth/auth.service';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  FulfillmentSummaryResponse as FulfillmentSummaryDto,
  SupplementaryRequestDetailResponse as SupplementaryRequestDetailDto,
} from '@api/models';
import {
  controlError,
  FeatureError,
  featureError,
  resolveValidationControl,
} from '@core/http/utils/form-error.util';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { parseDecimal } from '@shared/utils/decimal-field.util';
import { quantityValidator } from '@shared/utils/supply-quantity.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { Tooltip } from 'primeng/tooltip';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  labelOf,
  LOOKUP_PAGE_SIZE,
  shortLabelOf,
  StatusSeverity,
  supplementaryResponseLabel,
  supplementaryResponseSeverity,
  supplementaryStatusLabel,
  supplementaryStatusSeverity,
} from '@app/features/supplies/output-contracts/utils/contract-format.util';

type RecipientForm = FormGroup<{
  memberOrchardId: FormControl<string | null>;
  additionalQuantity: FormControl<string>;
}>;

@Component({
  selector: 'app-supplementary-panel',
  imports: [
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    TranslatePipe,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    DatePicker,
    Dialog,
    ModalFocus,
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
    Tooltip,
  ],
  templateUrl: './supplementary-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplementaryPanel {
  protected readonly supplementaryLabel = supplementaryStatusLabel;
  protected readonly supplementarySeverity = supplementaryStatusSeverity;
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly modalToast = inject(ModalActionToastService);
  private modalAttempt = 0;
  private sequence = 0;
  private readonly localToday = formatLocalDate(new Date()) ?? '';
  readonly context = input.required<ContractContext>();
  protected readonly contractExpiry = computed(() => parseLocalDate(this.context().expiryDate));
  /** Fulfillment summary used to find short items. */
  readonly summary = input<FulfillmentSummaryDto | null>(null);
  protected readonly requests = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly target = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly hoveredAction = signal<Button | null>(null);
  protected readonly formTick = signal(0);
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));

  private readonly auth = inject(AuthService);
  private readonly epoch = this.auth.sessionEpoch();
  protected readonly selected = signal<SupplementaryRequestDetailDto | null>(null);
  protected readonly closing = signal(false);
  protected readonly stale = signal(false);
  protected readonly controlError = controlError;
  /** Contract item of the request being changed. */
  private changing: string | null = null;
  protected readonly change = new FormGroup({
    additionalQuantity: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        quantityValidator(() => this.itemUnit(this.changing)),
      ],
    }),
    deliveryDeadline: new FormControl('', { nonNullable: true, validators: Validators.required }),
    responseInformation: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)],
    }),
    notes: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: (control) => {
        const raw: unknown = control.value;
        const reason = typeof raw === 'string' ? raw.trim() : '';
        if (!reason) return { required: true };
        return reason.length > 500 ? { maxlength: true } : null;
      },
    }),
  });
  protected readonly changeFields = [
    { name: 'additionalQuantity', label: 'Additional quantity' },
    { name: 'deliveryDeadline', label: 'Deliver by' },
    { name: 'responseInformation', label: 'Response information' },
    { name: 'notes', label: 'Notes' },
    { name: 'reason', label: 'Reason for this change' },
  ] as const;

  /**
   * Checks the session, contract and request before displaying or sending a change.
   * @param row - Request from the current list.
   * @param close - Whether the operation is closure.
   * @returns {boolean} Whether the action is available.
   */
  protected eligible(row: SupplementaryRequestDetailDto, close: boolean): boolean {
    const ctx = this.context();
    return (
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.sessionState() === 'authenticated' &&
      this.auth.currentRole() === 'CooperativeRepresentative' &&
      ctx.open &&
      !this.loading() &&
      !this.error() &&
      isRecordId(ctx.contractId) &&
      row.outputContractId === ctx.contractId &&
      isRecordId(row.id) &&
      ctx.items.some((item) => item.id === row.contractItemId) &&
      row.status === 'Open' &&
      !row.closedAt &&
      /^[A-Za-z0-9+/]{10}[AEIMQUYcgkosw048]=$/.test(row.rowVersion ?? '') &&
      (close || row.hasDeliveryLots === false)
    );
  }

  /**
   * Starts a version-bound confirmation for one orchard.
   * @param row - Displayed request.
   * @param close - Whether to hide correction fields.
   */
  protected beginChange(row: SupplementaryRequestDetailDto, close: boolean): void {
    if (this.saving() || !this.eligible(row, close)) return;
    this.changing = row.contractItemId;
    this.change.reset({
      additionalQuantity: String(row.additionalQuantity),
      deliveryDeadline: row.deliveryDeadline,
      responseInformation: row.responseInformation,
      notes: row.notes ?? '',
      reason: '',
    });
    for (const field of this.changeFields) {
      if (field.name === 'reason') continue;
      const control = this.change.controls[field.name];
      if (close) control.disable();
      else control.enable();
    }
    this.stale.set(false);
    this.closing.set(close);
    this.selected.set(row);
  }

  /** Returns focus in display order after editable fields are unlocked. */
  private focusChangeError(): void {
    const row = this.selected();
    afterNextRender(
      () => {
        if (!row || this.selected() !== row || this.saving() || this.stale()) return;
        const field = this.changeFields.find(({ name }) => this.change.controls[name].invalid);
        if (field) document.getElementById('sup-change-' + field.name)?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Dismisses the confirmation and refreshes stale requests. */
  protected cancelChange(): void {
    if (this.saving()) return;
    this.selected.set(null);
    if (this.stale()) void this.load();
  }

  /**
   * Confirms one correction or closure and refreshes both server views.
   * @returns {Promise<void>} Settles after the write and refresh.
   */
  protected async submitChange(): Promise<void> {
    const row = this.selected();
    const close = this.closing();
    if (
      !row?.rowVersion ||
      this.saving() ||
      this.stale() ||
      !this.eligible(row, close) ||
      !this.requests().includes(row)
    )
      return;
    this.change.markAllAsTouched();
    const value = this.change.getRawValue();
    const quantity = parseDecimal(value.additionalQuantity);
    if (
      !close &&
      this.change.controls.deliveryDeadline.valid &&
      value.deliveryDeadline < (formatLocalDate(new Date()) ?? '')
    ) {
      this.change.controls.deliveryDeadline.setErrors({ past: true });
    }
    if (this.change.invalid || (!close && quantity === null)) {
      this.focusChangeError();
      return;
    }
    const ctx = this.context();
    const params = { contractId: ctx.contractId, id: row.id };
    const body = { expectedVersion: row.rowVersion, reason: value.reason.trim() };
    /** @returns {boolean} Whether the original workspace still owns this action. */
    const owns = (): boolean =>
      !this.destroy.destroyed &&
      this.context() === ctx &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === 'CooperativeRepresentative';
    this.saving.set(true);
    try {
      if (close) {
        await this.service.closeSupplementary({ ...params, body });
      } else if (quantity !== null) {
        await this.service.correctSupplementary({
          ...params,
          body: {
            ...body,
            additionalQuantity: quantity,
            deliveryDeadline: value.deliveryDeadline,
            responseInformation: value.responseInformation.trim(),
            notes: value.notes.trim() || null,
          },
        });
      }
      if (!owns()) return;
      this.selected.set(null);
      this.modalToast.show({
        key: close ? 'Supplementary request closed.' : 'Supplementary request corrected.',
        severity: 'success',
        owns,
      });
      const refresh = this.load();
      const ticket = this.sequence;
      const [detail] = await Promise.all([this.service.getSupplementary(row.id), refresh]);
      if (
        owns() &&
        ticket === this.sequence &&
        detail.id === row.id &&
        detail.outputContractId === ctx.contractId &&
        detail.contractItemId === row.contractItemId
      ) {
        this.requests.update((rows) => rows.map((r) => (r.id === row.id ? detail : r)));
      }
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error, {
        [API_ERROR_CODES.SupplementaryRequest_QuantityExceedsRemaining]: 'additionalQuantity',
      });
      if (!failure) return;
      if (!this.selected()) {
        this.modalToast.show({
          key: 'Your change was saved. Reload the latest state before continuing.',
          owns,
        });
        return;
      }
      const fields = Object.entries(failure.fields);
      let toast = !fields.length || failure.hasUnmapped || failure.status !== 400;
      if (failure.status === 400) {
        for (const [field, key] of fields) {
          const nestedQuantity = field.toLowerCase() === 'correction.additionalquantity';
          if (nestedQuantity && failure.fields['additionalQuantity']) continue;
          const path = nestedQuantity ? 'additionalQuantity' : field;
          const control = resolveValidationControl(this.change, path);
          if (control) control.setErrors({ server: key });
          else toast = true;
        }
      }
      this.stale.set(
        failure.status !== 400 || failure.conflict || !!failure.fields['expectedVersion'],
      );
      if (!this.stale() && this.change.invalid) this.focusChangeError();
      if (toast) {
        const code = extractProblemDetails(error)?.errorCode;
        const key =
          code === API_ERROR_CODES.SupplementaryRequest_EditHasDeliveries
            ? 'This request has delivery lots and can no longer be edited.'
            : failure.key;
        this.modalToast.show({ key, owns });
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected readonly form = new FormGroup({
    deliveryDeadline: new FormControl<Date | null>(null, Validators.required),
    responseInformation: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(500)],
    }),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    recipients: new FormArray<RecipientForm>([]),
  });

  /** Items of this contract with their remaining shortage. */
  protected readonly items = computed(() => {
    const summary = this.summary()?.items ?? [];
    return this.context().items.map((item) => {
      const row = summary.find((s) => s.contractItemId === item.id);
      return {
        id: item.id,
        label: this.itemLabel(item.id),
        unit: labelOf(this.context().lookups.units, item.unitId),
        remaining: row?.remainingQuantity ?? item.requiredQuantity,
        accepted: row?.totalAccepted ?? 0,
        required: item.requiredQuantity,
      };
    });
  });

  /** Active orchards offered as recipients. */
  protected readonly orchardOptions = computed(() =>
    this.context().lookups.orchards.filter((o) => o.active),
  );

  constructor() {
    this.form.events.pipe(takeUntilDestroyed()).subscribe(() => this.formTick.update((n) => n + 1));
    effect(() => {
      this.context();
      this.selected.set(null);
      untracked(() => void this.load());
    });
  }

  /**
   * Labels a contract item of this contract.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Product label.
   */
  protected itemLabel(contractItemId: string | null): string {
    const ctx = this.context();
    return contractItemLabel(
      ctx.items.find((i) => i.id === contractItemId),
      ctx.lookups,
      ctx.items,
    );
  }

  /**
   * Translation key of the orchard's answer.
   * @param request - Supplementary request.
   * @returns {string} English i18n key.
   */
  protected responseLabel(request: SupplementaryRequestDetailDto): string {
    return supplementaryResponseLabel(request, this.localToday);
  }

  /**
   * Tag severity of the orchard's answer.
   * @param request - Supplementary request.
   * @returns {StatusSeverity} Badge severity.
   */
  protected responseSeverity(request: SupplementaryRequestDetailDto): StatusSeverity {
    return supplementaryResponseSeverity(this.responseLabel(request));
  }

  /**
   * Labels a member orchard.
   * @param orchardId - Orchard UUID.
   * @returns {string} Orchard label.
   */
  protected orchardLabel(orchardId: string): string {
    return labelOf(this.context().lookups.orchards, orchardId);
  }

  /**
   * Loads every supplementary request and keeps the ones for this contract's items.
   * @returns {Promise<void>} Completion of the list requests.
   */
  protected async load(): Promise<void> {
    const ticket = ++this.sequence;
    const itemIds = new Set(this.context().items.map((i) => i.id));
    this.loading.set(true);
    this.error.set(null);
    try {
      const all = await collectPages((pageNumber) =>
        this.service.listSupplementaryRequests({ pageNumber, pageSize: LOOKUP_PAGE_SIZE }),
      );
      if (this.destroy.destroyed || ticket !== this.sequence) return;
      this.requests.set(all.filter((r) => itemIds.has(r.contractItemId)));
    } catch (error: unknown) {
      if (!this.destroy.destroyed && ticket === this.sequence) this.error.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed && ticket === this.sequence) this.loading.set(false);
    }
  }

  /**
   * Reads the unit of a contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {string} Unit code.
   */
  private itemUnit(contractItemId: string | null): string {
    if (!contractItemId) return '';
    const { items, lookups } = this.context();
    return shortLabelOf(lookups.units, items.find((i) => i.id === contractItemId)?.unitId);
  }

  /**
   * Appends an empty recipient row.
   * @returns {void}
   */
  protected addRecipient(): void {
    this.form.controls.recipients.push(
      new FormGroup({
        memberOrchardId: new FormControl<string | null>(null, Validators.required),
        additionalQuantity: new FormControl('', {
          nonNullable: true,
          validators: [Validators.required, quantityValidator(() => this.itemUnit(this.target()))],
        }),
      }),
    );
  }

  /**
   * Removes a recipient row while keeping at least one.
   * @param index - Row index.
   * @returns {void}
   */
  protected removeRecipient(index: number): void {
    if (this.form.controls.recipients.length > 1) this.form.controls.recipients.removeAt(index);
  }

  /**
   * Opens the request dialog for a short contract item.
   * @param contractItemId - Contract item UUID.
   * @returns {void}
   */
  protected open(contractItemId: string): void {
    this.modalAttempt++;
    this.form.reset();
    this.form.controls.recipients.clear();
    this.target.set(contractItemId);
    this.addRecipient();
  }

  /**
   * Closes the dialog unless a save is in flight.
   * @param visible - New dialog visibility.
   * @returns {void}
   */
  protected close(visible: boolean): void {
    if (!visible && !this.saving()) this.target.set(null);
  }

  /**
   * Whether two recipient rows name the same orchard.
   * @returns {boolean} True when an orchard is chosen more than once.
   */
  protected hasDuplicateRecipient(): boolean {
    const ids = this.form.controls.recipients.controls
      .map((r) => r.controls.memberOrchardId.value)
      .filter((id): id is string => !!id);
    return new Set(ids).size !== ids.length;
  }

  /**
   * Issues the supplementary requests for the chosen item.
   * @returns {Promise<void>} Completion of the create request.
   */
  protected async save(): Promise<void> {
    const itemId = this.target();
    if (!itemId || this.saving()) return;
    this.form.markAllAsTouched();
    this.formTick.update((n) => n + 1);
    if (this.form.invalid || this.hasDuplicateRecipient()) return;
    const value = this.form.getRawValue();
    const scope = this.context().contractId;
    const targetAtSubmit = this.target();
    const attempt = ++this.modalAttempt;
    const ownsSession = this.service.captureMutationScope?.();
    /** @returns Whether this operation still belongs to the active modal scope. */
    const ownsScope = (): boolean =>
      !this.destroy.destroyed &&
      this.modalAttempt === attempt &&
      (ownsSession?.() ?? true) &&
      this.context().contractId === scope;
    /** @returns Whether this failure still belongs to the open modal. */
    const owns = (): boolean => ownsScope() && this.target() === targetAtSubmit;
    this.saving.set(true);
    try {
      const result = await this.service.createSupplementaryRequests({
        id: this.context().contractId,
        itemId,
        body: {
          recipients: value.recipients.map((r) => ({
            memberOrchardId: r.memberOrchardId ?? '',
            additionalQuantity: parseDecimal(r.additionalQuantity),
          })),
          deliveryDeadline: formatLocalDate(value.deliveryDeadline),
          responseInformation: value.responseInformation.trim(),
          notes: value.notes.trim() || null,
        },
      });
      if (this.destroy.destroyed) return;
      this.target.set(null);
      void this.modalToast.show({
        key:
          result.items.length === 1
            ? 'Supplementary request sent to 1 orchard.'
            : 'Supplementary requests sent to the selected orchards.',
        severity: 'success',
        owns: ownsScope,
      });
      await this.load();
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = featureError(error);
      if (failure) void this.modalToast.show({ key: failure.key, traceId: failure.traceId, owns });
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
