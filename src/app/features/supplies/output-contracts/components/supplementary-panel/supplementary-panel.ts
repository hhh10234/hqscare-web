import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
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
import { FeatureError, featureError } from '@core/http/utils/form-error.util';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { decimalValidator, parseDecimal } from '@shared/utils/decimal-field.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { ContractContext } from '@app/features/supplies/output-contracts/models/contract-context.model';
import { OutputContractsService } from '@app/features/supplies/output-contracts/services/output-contracts.service';
import {
  collectPages,
  contractItemLabel,
  labelOf,
  LOOKUP_PAGE_SIZE,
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
    InputText,
    Message,
    Select,
    Tag,
    Textarea,
  ],
  templateUrl: './supplementary-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplementaryPanel {
  protected readonly supplementaryLabel = supplementaryStatusLabel;
  protected readonly supplementarySeverity = supplementaryStatusSeverity;
  private readonly service = inject(OutputContractsService);
  private readonly destroy = inject(DestroyRef);
  private sequence = 0;
  readonly context = input.required<ContractContext>();
  /** Fulfillment summary used to find short items. */
  readonly summary = input<FulfillmentSummaryDto | null>(null);
  protected readonly requests = signal<SupplementaryRequestDetailDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<FeatureError | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly target = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formTick = signal(0);
  protected readonly dialogError = signal<FeatureError | null>(null);
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));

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
    );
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
   * Appends an empty recipient row.
   * @returns {void}
   */
  protected addRecipient(): void {
    this.form.controls.recipients.push(
      new FormGroup({
        memberOrchardId: new FormControl<string | null>(null, Validators.required),
        additionalQuantity: new FormControl('', {
          nonNullable: true,
          validators: [Validators.required, decimalValidator({ scale: 4, allowZero: false })],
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
    this.form.reset();
    this.form.controls.recipients.clear();
    this.addRecipient();
    this.dialogError.set(null);
    this.notice.set(null);
    this.target.set(contractItemId);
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
    this.saving.set(true);
    this.dialogError.set(null);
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
      this.notice.set(
        result.items.length === 1
          ? 'Supplementary request sent to 1 orchard.'
          : 'Supplementary requests sent to the selected orchards.',
      );
      await this.load();
    } catch (error: unknown) {
      if (!this.destroy.destroyed) this.dialogError.set(featureError(error));
    } finally {
      if (!this.destroy.destroyed) this.saving.set(false);
    }
  }
}
