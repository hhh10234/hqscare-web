import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CreateCampaignInput } from '@api/models/create-campaign-input';
import { InputCampaignMode } from '@api/models/input-campaign-mode';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button, ButtonDirective } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';
import { Message } from 'primeng/message';
import { Dialog } from 'primeng/dialog';
import { formatLocalDate, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { InputCampaignsService } from '../services/input-campaigns.service';
import {
  CampaignDraftRow,
  CommandState,
  CoordinationFailure,
  ReferenceSelection,
} from '../models/coordination-ui.model';
import { campaignCreation } from '../utils/campaign-form.util';
import { campaignDetailUrl } from '../utils/campaign-url.util';
import { coordinationFailure } from '../utils/coordination-error.util';
import { coordinationNumber } from '../utils/coordination-number.util';
import { CAMPAIGN_MODE_LABELS } from '../constants/coordination-ui.constants';
import { CoordinationReferencePicker } from '../components/coordination-reference-picker/coordination-reference-picker';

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
  ],
  templateUrl: './campaign-create.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignCreate {
  private readonly service = inject(InputCampaignsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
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
  protected readonly registry = ROUTES_REGISTRY;
  protected readonly modes = CAMPAIGN_MODE_LABELS;
  protected readonly rows = signal<readonly CampaignDraftRow[]>([]);
  protected readonly state = signal<CommandState>('idle');
  protected readonly failure = signal<CoordinationFailure | null>(null);
  protected readonly attempted = signal(false);
  protected readonly review = signal<{ body: CreateCampaignInput; keys: readonly string[] } | null>(
    null,
  );
  protected readonly picker = signal<{ key: string; kind: 'product' | 'unit' } | null>(null);
  protected readonly confirmMode = signal<InputCampaignMode | null>(null);
  protected readonly discardVisible = signal(false);
  protected readonly createdUrl = signal<string | null>(null);
  protected readonly dirtyRows = signal(false);
  protected readonly today = signal(this.localToday());
  protected readonly form = new FormGroup(
    {
      campaignName: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(200)],
      }),
      supplierArrangement: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(250)],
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
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.review.set(null);
      this.failure.set(null);
    });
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
  /** Appends a stable local row within the server item limit. */
  protected addRow(): void {
    if (this.locked() || this.rows().length >= 100) return;
    this.rows.update((rows) => [
      ...rows,
      { key: `row-${++this.sequence}`, product: null, unit: null, price: '', offered: '' },
    ]);
    this.changed();
  }
  /**
   * Removes a local row without affecting any server resource.
   * @param key - Stable local row identifier.
   */
  protected removeRow(key: string): void {
    if (!this.locked()) {
      this.rows.update((rows) => rows.filter((row) => row.key !== key));
      this.changed();
    }
  }
  /** Invalidates the prior review after editing local row data. */
  private changed(): void {
    this.dirtyRows.set(true);
    this.review.set(null);
    this.failure.set(null);
  }
  /**
   * Updates raw decimal text without converting it through JavaScript numbers.
   * @param key - Stable local row identifier.
   * @param field - Editable decimal field.
   * @param event - Native input event.
   */
  protected editNumber(key: string, field: 'price' | 'offered', event: Event): void {
    if (this.locked() || !(event.target instanceof HTMLInputElement)) return;
    const value = event.target.value;
    this.rows.update((rows) =>
      rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
    this.changed();
  }
  /**
   * Opens the reference dialog for one stable local row.
   * @param key - Stable row identifier.
   * @param kind - Reference type.
   */
  protected openPicker(key: string, kind: 'product' | 'unit'): void {
    if (!this.locked() && this.owns()) this.picker.set({ key, kind });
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
    this.picker.set(null);
    this.changed();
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
    this.mode.set(value);
    this.changed();
  }
  /** Clears offered fields only after explicit mode-change confirmation. */
  protected acceptMode(): void {
    const mode = this.confirmMode();
    if (!mode || this.locked()) return;
    this.rows.update((rows) => rows.map((row) => ({ ...row, offered: '' })));
    this.mode.set(mode);
    this.modeControl.setValue(mode, { emitEvent: false });
    this.confirmMode.set(null);
    this.changed();
  }
  /**
   * Resolves decimal validation and submitted row errors by stable identifier.
   * @param row - Current draft row.
   * @param field - Editable numeric field.
   * @returns {string | null} Safe translated error key when invalid.
   */
  protected numberError(row: CampaignDraftRow, field: 'price' | 'offered'): string | null {
    const server =
      this.failure()?.rows[row.key]?.[field === 'price' ? 'estimatedUnitPrice' : 'offeredQuantity'];
    if (server) return server;
    if (!this.attempted()) return null;
    const result = coordinationNumber(
      row[field],
      this.inputLocale,
      field === 'price' ? 'price' : 'quantity',
    );
    return result.ok ? null : result.key;
  }
  /**
   * Resolves a calendar field error only after interaction or a submitted server rejection.
   * @param field - Calendar control to describe.
   * @returns {string | null} Translation key for the visible error, otherwise null.
   */
  protected dateErrorKey(
    field: 'registrationStartDate' | 'registrationDeadline' | 'expectedDeliveryDate',
  ): string | null {
    const control = this.form.controls[field];
    if (!control.touched && !control.dirty) return null;
    const server = this.failure()?.fields[field];
    if (server) return server;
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
    this.attempted.set(true);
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
      this.failure.set({
        key: 'Complete all fields, choose active references and use each product only once.',
        fields: {},
        rows: {},
        conflict: false,
        uncertain: false,
      });
      return;
    }
    this.failure.set(null);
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
      await this.router.navigateByUrl(url);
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
