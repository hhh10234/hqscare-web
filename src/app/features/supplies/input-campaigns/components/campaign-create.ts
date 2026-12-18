import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { CreateCampaignInput } from '@api/models/create-campaign-input';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { formatLocalDate, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { InputCampaignsService } from '../services/input-campaigns.service';
import {
  CampaignDraftRow,
  CommandState,
  CoordinationFailure,
  ReferenceSelection,
} from '../models/coordination-ui.model';
import {
  CAMPAIGN_TEXT_LIMITS,
  CampaignFieldError,
  CampaignRowField,
  campaignCreation,
  campaignTextError,
  validateCampaignRows,
} from '../utils/campaign-form.util';
import { campaignDetailUrl } from '../utils/campaign-url.util';
import { coordinationFailure } from '../utils/coordination-error.util';
import { CAMPAIGN_MODE_LABELS } from '../constants/coordination-ui.constants';
import { CoordinationReferencePicker } from './coordination-reference-picker/coordination-reference-picker';

const ROW_API_FIELDS = {
  product: 'inputProductId',
  unit: 'unitId',
  price: 'estimatedUnitPrice',
  offered: 'offeredQuantity',
} satisfies Record<CampaignRowField, string>;

const TEXT_ERRORS = {
  campaignName: {
    required: 'Please enter a round name.',
    maxlength: 'Enter a round name with at most 200 characters.',
  },
  supplierArrangement: {
    required: 'Please enter the supplier arrangement.',
    maxlength: 'Enter supplier arrangements with at most 250 characters.',
  },
  deliveryWindowNote: {
    maxlength: 'Enter a delivery window note with at most 500 characters.',
  },
  notes: {
    maxlength: 'Enter notes with at most 1000 characters.',
  },
};

/**
 * Adapts the payload text checks to a reactive form control.
 * @param limit - Maximum accepted length after trimming.
 * @returns {ValidatorFn} Angular validator reporting required and length errors.
 */
function campaignTextValidator(limit: number): ValidatorFn {
  return (control) => {
    const value: unknown = control.value;
    const error = campaignTextError(typeof value === 'string' ? value : '', limit);
    return error ? { [error]: true } : null;
  };
}

@Component({
  selector: 'app-campaign-create',
  imports: [
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    InputText,
    Textarea,
    DatePicker,
    Select,
    Message,
    Dialog,
    CoordinationReferencePicker,
    AppFormLabelComponent,
  ],
  templateUrl: './campaign-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignCreate implements HasUnsavedChanges {
  private readonly modeSelect = viewChild<Select>('modeSelect');
  private readonly body = viewChild<ElementRef<HTMLElement>>('campaignBody');
  private readonly injector = inject(Injector);
  private readonly service = inject(InputCampaignsService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);
  private readonly epoch = this.auth.sessionEpoch();
  private destroyed = false;
  private sequence = 0;
  private discardResolve: ((value: boolean) => void) | null = null;
  protected readonly inputLocale = this.language.currentLang();
  protected readonly sessionValid = computed(
    () =>
      this.auth.sessionState() === 'authenticated' &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.role() === 'CooperativeRepresentative',
  );
  protected readonly registry = ROUTE_LINKS;
  protected readonly modes = CAMPAIGN_MODE_LABELS;
  protected readonly rows = signal<readonly CampaignDraftRow[]>([]);
  protected readonly state = signal<CommandState>('idle');
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly draftError = signal<string | null>(null);
  private readonly touchedRows = signal<ReadonlyMap<string, ReadonlySet<CampaignRowField>>>(
    new Map(),
  );
  private readonly rowErrors = computed(
    () =>
      new Map(
        validateCampaignRows(this.rows(), this.mode(), this.inputLocale).map(({ key, errors }) => [
          key,
          errors,
        ]),
      ),
  );
  protected readonly review = signal<{ body: CreateCampaignInput; keys: readonly string[] } | null>(
    null,
  );
  protected readonly picker = signal<{ key: string; kind: 'product' | 'unit' } | null>(null);
  protected readonly confirmMode = signal<InputCampaignMode | null>(null);
  protected readonly discardVisible = signal(false);
  protected readonly createdUrl = signal<string | null>(null);
  protected readonly dirtyRows = signal(false);
  protected readonly today = signal(this.localToday());

  /** Applies the shared dialog layout when mounted by a modal host. */
  readonly embeddedModal = input(true);
  /** Emitted with the created campaign ID when submitted inside a modal dialog. */
  readonly completed = output<{ id: string }>();
  /** Emitted when the user cancels campaign creation inside a modal dialog. */
  readonly cancelled = output<void>();

  /** Requests cancellation through the dialog host. */
  protected onCancelClick(): void {
    if (!this.locked()) this.cancelled.emit();
  }
  protected readonly form = new FormGroup(
    {
      campaignName: new FormControl('', {
        nonNullable: true,
        validators: [campaignTextValidator(CAMPAIGN_TEXT_LIMITS.campaignName)],
      }),
      supplierArrangement: new FormControl('', {
        nonNullable: true,
        validators: [campaignTextValidator(CAMPAIGN_TEXT_LIMITS.supplierArrangement)],
      }),
      registrationDeadline: new FormControl<Date | null>(null, {
        validators: [Validators.required],
      }),
      registrationStartDate: new FormControl<Date | null>(null, {
        validators: [Validators.required],
      }),
      expectedDeliveryDate: new FormControl<Date | null>(null),
      deliveryWindowNote: new FormControl('', {
        nonNullable: true,
        validators: [Validators.maxLength(500)],
      }),
      notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1000)] }),
    },
    {
      validators: (group) => {
        const start: unknown = group.get('registrationStartDate')?.value;
        const deadline: unknown = group.get('registrationDeadline')?.value;
        const delivery: unknown = group.get('expectedDeliveryDate')?.value;
        const startDay = start instanceof Date ? formatLocalDate(start) : null;
        const deadlineDay = deadline instanceof Date ? formatLocalDate(deadline) : null;
        const deliveryDay = delivery instanceof Date ? formatLocalDate(delivery) : null;
        const today = formatLocalDate(this.localToday());
        const errors = {
          ...(today && startDay && startDay < today ? { pastStart: true } : {}),
          ...(today && deadlineDay && deadlineDay < today ? { pastDeadline: true } : {}),
          ...(today && deliveryDay && deliveryDay < today ? { pastDelivery: true } : {}),
          ...(deliveryDay && deadlineDay && deliveryDay < deadlineDay
            ? { deliveryBeforeDeadline: true }
            : {}),
          ...(!isValidCalendarDateString(startDay) ? { invalidStart: true } : {}),
          ...(!isValidCalendarDateString(deadlineDay) ? { invalidDeadline: true } : {}),
          ...(startDay && deadlineDay && startDay > deadlineDay ? { invalidPeriod: true } : {}),
          ...(delivery !== null && !isValidCalendarDateString(deliveryDay)
            ? { invalidDelivery: true }
            : {}),
        };
        return Object.keys(errors).length ? errors : null;
      },
    },
  );
  private readonly dateValues = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly latestStart = computed(() => {
    const value = this.dateValues().registrationDeadline;
    return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
  });
  protected readonly earliestDeadline = computed(() =>
    this.earliest(this.dateValues().registrationStartDate),
  );
  protected readonly earliestDelivery = computed(() =>
    this.earliest(this.dateValues().registrationDeadline),
  );

  /** @returns {Date} The current local calendar day at midnight, without UTC conversion. */
  private localToday(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  /**
   * Keeps a picker lower bound on or after the current local day.
   * @param candidate - Optional preceding calendar selection.
   * @returns {Date} The later valid bound.
   */
  private earliest(candidate: Date | null | undefined): Date {
    return candidate instanceof Date &&
      !Number.isNaN(candidate.getTime()) &&
      candidate > this.today()
      ? candidate
      : this.today();
  }
  /** Refreshes calendar constraints when opening a picker or confirming a draft. */
  protected refreshCalendar(): void {
    this.today.set(this.localToday());
    this.form.updateValueAndValidity({ emitEvent: false });
  }
  /** Closes a review without writing or losing the editable local draft. */
  protected closeReview(): void {
    if (!this.locked()) this.review.set(null);
  }
  protected readonly mode = signal<InputCampaignMode>('DemandCollection');
  protected readonly modeControl = new FormControl<InputCampaignMode>('DemandCollection', {
    nonNullable: true,
  });
  /** @returns {boolean} Whether an open picker still belongs to this writable draft. */
  protected readonly ownsPicker = (): boolean => this.owns() && !this.locked();
  protected readonly locked = computed(
    () =>
      this.state() === 'saving' ||
      this.state() === 'outcome-unknown' ||
      this.state() === 'saved-awaiting-refresh' ||
      this.state() === 'synchronized',
  );

  constructor() {
    this.addRow();
    this.dirtyRows.set(false);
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
      this.discardResolve?.(false);
      window.removeEventListener('beforeunload', beforeUnload);
    });
    for (const [field, control] of Object.entries(this.form.controls)) {
      const changes: Observable<unknown> = control.valueChanges;
      changes.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.invalidateReview();
        const failure = this.failure();
        if (!failure) return;
        const fields = { ...failure.fields };
        delete fields[field];
        this.keepMappedFailure(failure, fields, failure.rows);
      });
    }
    this.modeControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.changeMode(value);
      this.modeControl.setValue(this.mode(), { emitEvent: false });
    });
  }
  /** @returns {boolean} Whether this page still owns its original session. */
  private owns(): boolean {
    return !this.destroyed && this.sessionValid();
  }
  /** @returns {boolean} Whether abandoning this memory-only draft needs confirmation. */
  hasUnsavedChanges(): boolean {
    return (
      this.owns() &&
      (this.state() === 'saving' ||
        this.state() === 'outcome-unknown' ||
        (this.state() !== 'synchronized' && (this.form.dirty || this.dirtyRows())))
    );
  }
  /** @returns {Promise<boolean>} Resolves when the user accepts or cancels draft disposal. */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.state() === 'saving') return Promise.resolve(false);
    this.discardVisible.set(true);
    return new Promise((resolve) => {
      this.discardResolve?.(false);
      this.discardResolve = resolve;
    });
  }
  /**
   * Settles the pending navigation confirmation.
   * @param accept - Whether to discard the draft.
   */
  protected discard(accept: boolean): void {
    this.discardVisible.set(false);
    this.discardResolve?.(accept);
    this.discardResolve = null;
  }
  /**
   * Appends a stable local row within the server item limit.
   * @param reveal - Whether the user requested a visible new row.
   */
  protected addRow(reveal = false): void {
    if (this.locked() || this.rows().length >= 100) return;
    const key = `row-${++this.sequence}`;
    this.rows.update((rows) => [
      ...rows,
      { key, product: null, unit: null, price: '', offered: '' },
    ]);
    this.rowChanged(key);
    if (reveal) this.revealAfterRender(`#${key}-product`, true);
  }
  /**
   * Removes a local row and its validation state.
   * @param key - Stable local row identifier.
   */
  protected removeRow(key: string): void {
    if (this.locked()) return;
    this.touchedRows.update((rows) => {
      const next = new Map(rows);
      next.delete(key);
      return next;
    });
    this.rows.update((rows) => rows.filter((row) => row.key !== key));
    this.rowChanged(key);
  }

  /** Invalidates an old review and its local submission fallback after an edit. */
  private invalidateReview(): void {
    this.review.set(null);
    this.draftError.set(null);
  }

  /**
   * Keeps mapped server errors for fields that the user has not changed.
   * @param failure - Last safe command failure.
   * @param fields - Remaining form-level mappings.
   * @param rows - Remaining row-level mappings.
   */
  private keepMappedFailure(
    failure: CoordinationFailure,
    fields: CoordinationFailure['fields'],
    rows: CoordinationFailure['rows'],
  ): void {
    const mappedFields = { ...fields };
    delete mappedFields[''];
    this.failure.set(
      Object.keys(mappedFields).length || Object.keys(rows).length
        ? { ...failure, fields: mappedFields, rows }
        : null,
    );
  }

  /**
   * Clears only the edited row field's server error, or removes mappings for a deleted row.
   * @param key - Stable identifier of the row that changed.
   * @param field - Edited field, omitted when removing the row.
   */
  private rowChanged(key: string, field?: CampaignRowField): void {
    this.dirtyRows.set(true);
    this.invalidateReview();
    const failure = this.failure();
    if (!failure) return;
    const rows = { ...failure.rows };
    const errors = { ...rows[key] };
    if (field) delete errors[ROW_API_FIELDS[field]];
    if (field && Object.keys(errors).length) rows[key] = errors;
    else delete rows[key];
    this.keepMappedFailure(failure, failure.fields, rows);
  }

  /**
   * Reveals the rendered control and its linked message when both fit inside the modal body.
   * @param selector - Selector scoped to this draft's scrollable body.
   * @param wholeRow - Whether to include the newly added row when space permits.
   */
  private revealAfterRender(selector: string, wholeRow = false): void {
    if (!this.body()) return;
    afterNextRender(
      () => {
        const body = this.body()?.nativeElement;
        const target = body?.querySelector<HTMLElement>(selector);
        if (!body || !target) return;
        const viewport = body.getBoundingClientRect();
        const preferredPadding = 16;
        const control = target.getBoundingClientRect();
        let { top, bottom } = control;
        if (wholeRow) {
          const row = target.closest('fieldset')?.getBoundingClientRect();
          if (row && row.height <= viewport.height - 2 * preferredPadding) {
            ({ top, bottom } = row);
          }
        } else {
          const descriptionIds = target.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
          for (const id of descriptionIds) {
            const message = body.ownerDocument.getElementById(id);
            if (!message || !body.contains(message)) continue;
            const bounds = message.getBoundingClientRect();
            top = Math.min(top, bounds.top);
            bottom = Math.max(bottom, bounds.bottom);
          }
          if (bottom - top > viewport.height) ({ top, bottom } = control);
        }
        const padding = Math.min(
          preferredPadding,
          Math.max(0, (viewport.height - (bottom - top)) / 2),
        );
        if (top < viewport.top + padding) {
          body.scrollTop += top - viewport.top - padding;
        } else if (bottom > viewport.bottom - padding) {
          body.scrollTop += bottom - viewport.bottom + padding;
        }
        target.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /**
   * Updates raw decimal text without converting it through JavaScript numbers.
   * @param key - Stable local row identifier.
   * @param field - Editable decimal field.
   * @param event - Native input event.
   */
  protected editNumber(key: string, field: 'price' | 'offered', event: Event): void {
    if (this.locked() || !(event.target instanceof HTMLInputElement)) return;
    if (field === 'offered' && this.mode() !== 'QuantityLimitedOffer') return;
    const value = event.target.value;
    this.rows.update((rows) =>
      rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
    this.touchRowField(key, field);
    this.rowChanged(key, field);
  }
  /**
   * Opens the reference dialog for one stable local row.
   * @param key - Stable row identifier.
   * @param kind - Reference type.
   */
  protected openPicker(key: string, kind: 'product' | 'unit'): void {
    if (!this.locked() && this.owns()) this.picker.set({ key, kind });
  }
  /** Closes the reference dialog and validates the field whose picker was opened. */
  protected closePicker(): void {
    const target = this.picker();
    if (!target) return;
    this.picker.set(null);
    this.touchRowField(target.key, target.kind);
  }
  /**
   * Stores the generated reference selected for the currently open row.
   * @param selection - Discriminated generated product or unit.
   */
  protected selectReference(selection: ReferenceSelection): void {
    const target = this.picker();
    if (!target || target.kind !== selection.kind || !this.owns() || this.locked()) return;
    this.rows.update((rows) =>
      rows.map((row) =>
        row.key !== target.key
          ? row
          : selection.kind === 'product'
            ? { ...row, product: selection.value }
            : { ...row, unit: selection.value },
      ),
    );
    this.closePicker();
    this.rowChanged(target.key, target.kind);
  }
  /**
   * Requests confirmation before clearing offered quantities on a mode switch.
   * @param value - Candidate mode emitted by Select.
   */
  protected changeMode(value: unknown): void {
    if (
      this.locked() ||
      (value !== 'DemandCollection' && value !== 'QuantityLimitedOffer') ||
      value === this.mode()
    )
      return;
    if (value === 'DemandCollection' && this.rows().some((row) => row.offered.trim() !== '')) {
      this.confirmMode.set(value);
      return;
    }
    this.applyMode(value);
  }
  /** Clears offered fields only after explicit mode-change confirmation. */
  protected acceptMode(): void {
    const mode = this.confirmMode();
    if (!mode || this.locked()) return;
    this.rows.update((rows) => rows.map((row) => ({ ...row, offered: '' })));
    this.applyMode(mode);
    this.modeControl.setValue(mode, { emitEvent: false });
    this.confirmMode.set(null);
    this.modeSelect()?.focus();
  }

  /**
   * Switches campaign mode and resets validation of quantities that become irrelevant.
   * @param mode - Mode accepted by the user.
   */
  private applyMode(mode: InputCampaignMode): void {
    this.mode.set(mode);
    this.touchedRows.update(
      (rows) =>
        new Map(
          [...rows].map(([key, fields]) => [
            key,
            new Set([...fields].filter((field) => field !== 'offered')),
          ]),
        ),
    );
    this.dirtyRows.set(true);
    this.invalidateReview();
    const failure = this.failure();
    if (!failure) return;
    const fields = { ...failure.fields };
    delete fields['mode'];
    const rows: Record<string, Record<string, string>> = {};
    for (const [key, row] of Object.entries(failure.rows)) {
      const errors = { ...row };
      delete errors[ROW_API_FIELDS.offered];
      if (Object.keys(errors).length) rows[key] = errors;
    }
    this.keepMappedFailure(failure, fields, rows);
  }

  /**
   * Enables feedback for an individual row field after interaction.
   * @param key - Stable draft row identifier.
   * @param field - Field that the user visited or edited.
   */
  protected touchRowField(key: string, field: CampaignRowField): void {
    if (this.locked() || (field === 'offered' && this.mode() !== 'QuantityLimitedOffer')) return;
    this.touchedRows.update((rows) => {
      const fields = rows.get(key);
      return fields?.has(field)
        ? rows
        : new Map(rows).set(key, new Set([...(fields ?? []), field]));
    });
  }

  /**
   * Resolves client and server errors for a row field by its stable identifier.
   * @param key - Stable draft row identifier.
   * @param field - Row field currently displayed.
   * @returns {CampaignFieldError | null} Visible error with any translation parameter.
   */
  protected rowError(key: string, field: CampaignRowField): CampaignFieldError | null {
    if (field === 'offered' && this.mode() !== 'QuantityLimitedOffer') return null;
    const server = this.failure()?.rows[key]?.[ROW_API_FIELDS[field]];
    if (server) return { key: server };
    if (!this.touchedRows().get(key)?.has(field)) return null;
    return this.rowErrors().get(key)?.[field] ?? null;
  }

  /**
   * Resolves the required, length or mapped server error for a text control.
   * @param field - Text form control to describe.
   * @returns {string | null} Visible translation key for the control.
   */
  protected textError(field: keyof typeof TEXT_ERRORS): string | null {
    const server = this.failure()?.fields[field];
    if (server) return server;
    const control = this.form.controls[field];
    if (!control.touched && !control.dirty) return null;
    const messages = TEXT_ERRORS[field];
    if (control.hasError('required') && 'required' in messages) return messages.required;
    return control.hasError('maxlength') ? messages.maxlength : null;
  }
  /**
   * Resolves a calendar field error only after interaction or a submitted server rejection.
   * @param field - Calendar control to describe.
   * @returns {string | null} Translation key for the visible error, otherwise null.
   */
  protected dateErrorKey(
    field: 'registrationStartDate' | 'registrationDeadline' | 'expectedDeliveryDate',
  ): string | null {
    const server = this.failure()?.fields[field];
    if (server) return server;
    const control = this.form.controls[field];
    if (!control.touched && !control.dirty) return null;
    const past =
      field === 'registrationStartDate'
        ? 'pastStart'
        : field === 'registrationDeadline'
          ? 'pastDeadline'
          : 'pastDelivery';
    if (this.form.hasError(past)) return 'Choose today or a future date.';
    if (field === 'expectedDeliveryDate' && this.form.hasError('deliveryBeforeDeadline'))
      return 'Expected delivery must be on or after the registration deadline.';
    if (field === 'registrationStartDate') {
      if (control.hasError('required') || this.form.hasError('invalidStart'))
        return 'Choose a valid registration start date.';
      if (this.form.hasError('invalidPeriod'))
        return 'Registration must start on or before its deadline.';
    }
    if (
      field === 'registrationDeadline' &&
      (control.invalid || this.form.hasError('invalidDeadline'))
    )
      return 'Choose a valid registration deadline.';
    if (field === 'expectedDeliveryDate' && this.form.hasError('invalidDelivery'))
      return 'Choose a valid expected delivery date.';
    return null;
  }
  /** Validates all input and freezes exactly the payload shown in review. */
  protected prepareReview(): void {
    if (!this.owns() || this.locked()) return;
    this.refreshCalendar();
    this.failure.set(null);
    this.draftError.set(null);
    const fields = new Set<CampaignRowField>(['product', 'unit', 'price']);
    if (this.mode() === 'QuantityLimitedOffer') fields.add('offered');
    this.touchedRows.set(new Map(this.rows().map((row) => [row.key, fields])));
    this.form.markAllAsTouched();
    const values = this.form.getRawValue();
    const body = campaignCreation(
      {
        ...values,
        mode: this.mode(),
        registrationDeadline: formatLocalDate(values.registrationDeadline) ?? '',
        registrationStartDate: formatLocalDate(values.registrationStartDate) ?? '',
        expectedDeliveryDate: formatLocalDate(values.expectedDeliveryDate) ?? '',
      },
      this.rows(),
      this.inputLocale,
      formatLocalDate(this.today()) ?? '',
    );
    if (this.form.invalid || !body) {
      this.review.set(null);
      if (
        !this.form.invalid &&
        this.rows().length &&
        ![...this.rowErrors().values()].some((errors) => Object.keys(errors).length > 0)
      ) {
        this.draftError.set(
          'Complete all fields, choose active references and use each product only once.',
        );
      }
      this.revealAfterRender(
        'input[aria-invalid="true"], textarea[aria-invalid="true"], button[aria-invalid="true"], [role="combobox"][aria-invalid="true"], [data-campaign-empty]',
      );
      return;
    }
    this.review.set({ body, keys: this.rows().map((row) => row.key) });
  }
  /** @returns {Promise<void>} Resolves after one reviewed creation attempt, without automatic replay. */
  protected async submit(): Promise<void> {
    const snapshot = this.review();
    if (!this.owns() || this.locked() || !snapshot) return;
    this.refreshCalendar();
    if (this.form.invalid) {
      this.review.set(null);
      this.prepareReview();
      return;
    }
    this.state.set('saving');
    this.form.disable({ emitEvent: false });
    this.failure.set(null);
    try {
      const result = await this.service.create(snapshot.body, () => this.owns());
      if (!this.owns()) return;
      const url = campaignDetailUrl(result.id);
      if (!url) throw new Error('Invalid created resource identifier');
      this.createdUrl.set(url);
      this.state.set('saved-awaiting-refresh');
      await this.service.detail(result.id, () => this.owns());
      if (!this.owns()) return;
      this.state.set('synchronized');
      this.form.markAsPristine();
      this.dirtyRows.set(false);
      this.review.set(null);
      this.completed.emit({ id: result.id });
    } catch (error: unknown) {
      if (!this.owns()) return;
      const failure = coordinationFailure(error, snapshot.keys);
      this.failure.set(failure);
      this.review.set(null);
      if (this.createdUrl()) this.state.set('saved-awaiting-refresh');
      else this.state.set(failure?.uncertain ? 'outcome-unknown' : 'idle');
    } finally {
      if (this.owns() && !this.locked()) this.form.enable({ emitEvent: false });
    }
  }
}
