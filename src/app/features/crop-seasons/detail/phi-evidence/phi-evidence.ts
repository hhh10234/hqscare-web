import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import {
  queryId,
  queryPositiveInteger,
  queryValue,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { DatePipe, DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  Injector,
  OnInit,
  Signal,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  DeliveryLotDetailResponse as DeliveryLotDetailDto,
  PhiEvidenceDetailResponse as PhiEvidenceDetailDto,
  PhiEvidenceInput,
  PhiEvidenceItemResponse as PhiEvidenceItemDto,
  PhiEvidenceKind,
} from '@api/models';
import { PhiAssessment } from '@core/components/phi-assessment/phi-assessment';
import { AuthService } from '@core/auth/auth.service';
import { WaiterTimeoutError } from '@core/auth/utils/auth-errors.util';
import { extractProblemDetails, HandledHttpError } from '@core/http/utils/http-error.util';
import { ModalActionToastService } from '@core/notifications/modal-action-toast.service';
import { featureError, FeatureError } from '@core/http/utils/form-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import {
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { combineLatest, filter, map, startWith, switchMap } from 'rxjs';
import { CropSeasonService } from '@app/features/crop-seasons/services/crop-season.service';
import {
  PhiEvidenceLookupSet,
  PhiEvidenceService,
} from '@app/features/crop-seasons/services/phi-evidence.service';

const KINDS: Record<PhiEvidenceKind, string> = {
  Application: 'Pesticide application',
  Coverage: 'Application history coverage',
  NonUse: 'Pesticide non-use',
  HarvestSubstitute: 'Harvest evidence for a legacy lot',
  PlannedHarvest: 'Planned harvest',
  LabelBasis: 'Pesticide label evidence',
  NonPesticideMaterial: 'Non-pesticide material',
};

@Component({
  selector: 'app-phi-evidence',
  // Isolate getById's request token from the parent season detail page.
  providers: [CropSeasonService],
  imports: [
    Button,
    DatePicker,
    DatePipe,
    Dialog,
    ModalFocus,
    FormsModule,
    InputText,
    Message,
    PhiAssessment,
    ReactiveFormsModule,
    RouterLink,
    Select,
    Tag,
    Textarea,
    TranslatePipe,
  ],
  templateUrl: './phi-evidence.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhiEvidence implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly modalToast = inject(ModalActionToastService);
  private mutationAttempt = 0;
  private readonly document = inject(DOCUMENT);
  private readonly kindPicker = viewChild<Select>('kindPicker');
  private readonly reiPicker = viewChild<Select>('reiPicker');
  private readonly lotPicker = viewChild<Select>('lotPicker');
  private readonly productPicker = viewChild<Select>('productPicker');
  private readonly taskResourcePicker = viewChild<Select>('taskResourcePicker');
  private readonly labelRevisionPicker = viewChild<Select>('labelRevisionPicker');
  private readonly endDatePicker = viewChild<DatePicker>('endDatePicker');
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly api = inject(PhiEvidenceService);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly location = inject(Location);
  private readonly translate = inject(TranslateService);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly role = this.auth.currentRole();
  private routeGeneration = 0;
  private listGeneration = 0;
  private detailGeneration = 0;

  protected readonly isOwner = this.role === 'OrchardOwner';
  protected readonly isRepresentative = this.role === 'CooperativeRepresentative';
  private readonly kinds = Object.keys(KINDS).filter(this.isKind);
  protected readonly kindOptions = toSignal(
    this.translate.onTranslationRefresh.pipe(
      startWith(undefined),
      switchMap(() => this.translate.get(this.kinds.map((kind) => KINDS[kind]))),
      map((translations: Record<string, unknown>) =>
        this.kinds.map((value) => {
          const key = KINDS[value];
          const label = translations[key];
          return { value, label: typeof label === 'string' ? label : key };
        }),
      ),
    ),
    { initialValue: [] },
  );
  protected readonly kindLabel = KINDS;
  protected readonly registry = ROUTE_LINKS;
  protected readonly id = signal<string | null>(null);
  protected readonly lotId = signal<string | null>(null);

  /** When true, hides standalone breadcrumb/header and accepts seasonIdInput/lotIdInput. */
  readonly embeddedModal = input(false);
  /** Target crop season UUID when rendered inside an embedded modal dialog. */
  readonly seasonIdInput = input<string | null>(null);
  readonly seasonStartInput = input<string | null | undefined>(null);
  /** Optional delivery lot UUID when opened for a specific lot in embedded modal mode. */
  readonly lotIdInput = input<string | null>(null);
  /** Emitted when the embedded view requests closing. */
  readonly closed = output<void>();
  protected readonly relatedLot = signal<DeliveryLotDetailDto | null>(null);
  protected readonly lotError = signal<FeatureError | null>(null);
  protected readonly page = signal(1);
  protected readonly more = signal(false);
  protected readonly totalCount = signal(0);
  protected readonly rows = signal<PhiEvidenceItemDto[]>([]);
  protected readonly showPagination = computed(
    () => this.rows().length > 0 || this.more() || (this.page() > 1 && this.totalCount() > 0),
  );
  protected readonly selected = signal<PhiEvidenceDetailDto | null>(null);
  protected readonly latest = computed(() =>
    this.selected()?.revisions.find(
      (revision) => revision.version === this.selected()?.evidence.currentVersion,
    ),
  );
  protected readonly loading = signal(false);
  protected readonly detailLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<FeatureError | null>(null);
  protected readonly detailError = signal<FeatureError | null>(null);
  protected readonly mutationError = signal<FeatureError | null>(null);
  protected readonly showValidationSummary = signal(false);
  protected readonly mode = signal<'submit' | 'correct' | null>(null);
  protected readonly reviewOpen = signal(false);
  protected readonly kind = signal<PhiEvidenceKind>('NonUse');
  protected readonly formTick = signal(0);
  protected readonly submitted = signal(false);
  protected readonly dateTouched = signal(false);
  protected readonly endDateTouched = signal(false);
  protected readonly lookupSet = signal<PhiEvidenceLookupSet>({
    products: [],
    lots: [],
    labelRevisions: [],
    taskResources: [],
  });
  protected readonly form = this.fb.group({
    deliveryLotId: new FormControl<string | null>('', { nonNullable: true }),
    inputProductId: new FormControl<string | null>('', { nonNullable: true }),
    taskResourceId: new FormControl<string | null>('', { nonNullable: true }),
    date: '',
    endDate: '',
    sourceReference: '',
    sourceContent: '',
    reason: '',
    labelEvidenceRevisionId: new FormControl<string | null>('', { nonNullable: true }),
    registrationCode: '',
    registrationVersion: '',
    applicationUse: '',
    applicationMethod: '',
    doseUnit: '',
    dose: new FormControl<number | null>(null),
    minimumDose: new FormControl<number | null>(null),
    maximumDose: new FormControl<number | null>(null),
    preHarvestIntervalDays: new FormControl<number | null>(null),
    reEntryApplies: new FormControl<boolean | null>(null),
    reEntryIntervalHours: new FormControl<number | null>(null),
  });
  protected readonly review = this.fb.group({
    verified: new FormControl<boolean | null>(null, Validators.required),
    reason: this.fb.control('', [Validators.required, Validators.maxLength(500)]),
  });
  protected readonly reEntryApplies = toSignal(this.form.controls.reEntryApplies.valueChanges, {
    initialValue: this.form.controls.reEntryApplies.value,
  });
  protected readonly draftDate = toSignal(this.form.controls.date.valueChanges, {
    initialValue: this.form.controls.date.value,
  });
  protected readonly draftEndDate = toSignal(this.form.controls.endDate.valueChanges, {
    initialValue: this.form.controls.endDate.value,
  });
  // Never write null back over a partial edit. Only complete dates and explicit clears
  // update the picker model. Validation always reads the unfiltered draft.
  protected readonly calendarDate = this.pickerModel(this.form.controls.date);
  protected readonly calendarEndDate = this.pickerModel(this.form.controls.endDate);
  private readonly draftLotId = toSignal(this.form.controls.deliveryLotId.valueChanges);
  private readonly today = signal(this.todayIso());
  private readonly loadedStart = signal<string | null>(null);
  private readonly seasonStart = computed(() => {
    const supplied = this.seasonStartInput();
    return isValidCalendarDateString(supplied) ? supplied : this.loadedStart();
  });
  private readonly harvest = computed(
    () => this.kind() === 'HarvestSubstitute' || this.kind() === 'PlannedHarvest',
  );
  protected readonly needsStart = computed(
    () => this.isOwner && !!this.mode() && this.harvest() && !this.seasonStart(),
  );
  protected readonly startLoading = signal(false);
  protected readonly startFailed = signal(false);
  private readonly deliveryDate = computed(() => {
    if (this.kind() !== 'HarvestSubstitute') return null;
    const id =
      this.mode() === 'correct'
        ? this.selected()?.evidence.deliveryLotId
        : this.draftLotId()?.trim();
    if (!id) return null;
    const listed = this.lookupSet().lots.find((lot) => lot.id === id)?.deliveryDate;
    if (isValidCalendarDateString(listed)) return listed;
    const related = this.relatedLot();
    return related?.id === id && isValidCalendarDateString(related.deliveryDate)
      ? related.deliveryDate
      : null;
  });
  private readonly dateLimits = computed(() => {
    const kind = this.kind();
    const range = kind === 'Coverage' || kind === 'NonUse';
    const end = this.draftEndDate();
    const start = this.draftDate();
    const delivery = this.deliveryDate();
    let max = kind === 'LabelBasis' || kind === 'PlannedHarvest' ? null : this.today();
    if (delivery && max && delivery < max) max = delivery;
    if ((range || kind === 'LabelBasis') && isValidCalendarDateString(end) && (!max || end < max)) {
      max = end;
    }
    return {
      min: this.harvest() ? this.seasonStart() : null,
      max,
      endMin: isValidCalendarDateString(start) ? start : null,
      endMax: range ? this.today() : null,
    };
  });
  protected readonly minDate = computed(() => parseLocalDate(this.dateLimits().min));
  protected readonly maxDate = computed(() => parseLocalDate(this.dateLimits().max));
  protected readonly minEndDate = computed(() => parseLocalDate(this.dateLimits().endMin));
  protected readonly maxEndDate = computed(() => parseLocalDate(this.dateLimits().endMax));
  protected readonly draftProductId = toSignal(this.form.controls.inputProductId.valueChanges, {
    initialValue: this.form.controls.inputProductId.value,
  });

  protected readonly productOptions = computed(() =>
    this.lookupSet().products.map((product) => {
      const details: string[] = [];
      if (product.registrationCode) {
        details.push(product.registrationCode);
      }
      if (product.preHarvestIntervalDays !== null) {
        details.push(`PHI ${product.preHarvestIntervalDays}d`);
      }
      return {
        value: product.id,
        label: details.length
          ? `${product.productName} (${details.join(' · ')})`
          : product.productName,
      };
    }),
  );

  private readonly selectedLotLabel = toSignal(
    this.translate.onTranslationRefresh.pipe(
      startWith(undefined),
      switchMap(() => this.translate.get('Selected delivery lot')),
      map((label: unknown) => (typeof label === 'string' ? label : 'Selected delivery lot')),
    ),
    { initialValue: 'Selected delivery lot' },
  );

  protected readonly lotOptions = computed(() => {
    const options = this.lookupSet().lots.map((lot) => ({
      value: lot.id,
      label: `${lot.lotCode} (${formatCalendarDateDisplay(lot.deliveryDate)})`,
    }));
    const id = this.lotId();
    if (id && !options.some((option) => option.value === id)) {
      const lot = this.relatedLot();
      options.unshift({
        value: id,
        label:
          lot?.id === id
            ? `${lot.lotCode} (${formatCalendarDateDisplay(lot.deliveryDate)})`
            : this.selectedLotLabel(),
      });
    }
    return options;
  });

  protected readonly labelRevisionOptions = computed(() => {
    const selectedProductId = this.draftProductId()?.trim() ?? '';
    const revisions = this.lookupSet().labelRevisions;
    const filtered =
      selectedProductId && revisions.some((rev) => rev.inputProductId === selectedProductId)
        ? revisions.filter((rev) => rev.inputProductId === selectedProductId)
        : revisions;
    const productNames = new Map(this.lookupSet().products.map((p) => [p.id, p.productName]));
    return filtered.map((rev) => {
      const productName = rev.inputProductId
        ? (productNames.get(rev.inputProductId) ?? rev.registrationCode ?? rev.id.slice(0, 8))
        : (rev.registrationCode ?? rev.id.slice(0, 8));
      const parts = [productName, `v${rev.version}`];
      if (rev.registrationVersion) {
        parts.push(rev.registrationVersion);
      }
      if (rev.preHarvestIntervalDays !== null) {
        parts.push(`PHI ${rev.preHarvestIntervalDays}d`);
      }
      return { value: rev.id, label: parts.join(' · ') };
    });
  });

  protected readonly taskResourceOptions = computed(() => {
    const productNames = new Map(this.lookupSet().products.map((p) => [p.id, p.productName]));
    return this.lookupSet().taskResources.map((res) => {
      const name = res.inputProductId
        ? (productNames.get(res.inputProductId) ?? res.id.slice(0, 8))
        : res.id.slice(0, 8);
      const dateStr = res.actualApplicationDate
        ? formatCalendarDateDisplay(res.actualApplicationDate)
        : '';
      const label = [name, dateStr, res.sourceReference ?? ''].filter(Boolean).join(' · ');
      return { value: res.id, label: label || res.id };
    });
  });

  constructor() {
    effect(() => {
      if (this.needsStart() && this.id()) {
        untracked(() => void this.loadSeasonStart());
      }
    });
    effect(() => {
      if (!this.embeddedModal()) {
        return;
      }
      const seasonId = this.seasonIdInput();
      const lotId = this.lotIdInput();
      untracked(() => {
        this.applyContextAndLoad(seasonId, lotId);
      });
    });
  }

  private readonly listQuery = injectListRouteQuery();

  /**
   * Applies a different evidence context and loads its selected page.
   * @param id - Crop season identifier.
   * @param lotId - Optional related lot identifier.
   * @param page - Requested page inside the current evidence context.
   * @returns {void}
   */
  private applyContextAndLoad(id: string | null, lotId: string | null, page = 1): void {
    this.routeGeneration++;
    this.loadedStart.set(null);
    this.startLoading.set(false);
    this.startFailed.set(false);
    this.lookupSet.set({ products: [], lots: [], labelRevisions: [], taskResources: [] });
    this.id.set(isValidUuid(id) ? id : null);
    this.lotId.set(isValidUuid(lotId) ? lotId : null);
    this.page.set(page);
    this.rows.set([]);
    this.selected.set(null);
    this.relatedLot.set(null);
    this.lotError.set(null);
    this.mode.set(null);
    this.reviewOpen.set(false);
    this.submitted.set(false);
    this.dateTouched.set(false);
    this.endDateTouched.set(false);
    this.saving.set(false);
    this.detailLoading.set(false);
    this.showValidationSummary.set(false);
    this.mutationError.set(null);
    this.detailError.set(null);
    void this.load();
    if (id && isValidUuid(id)) {
      void this.loadLookups(id);
    }
    if (lotId && isValidUuid(lotId)) {
      void this.refreshLot(lotId);
    }
  }

  ngOnInit(): void {
    this.form.events
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.formTick.update((n) => n + 1));
    for (const [field, control] of Object.entries(this.form.controls)) {
      const fieldControl: AbstractControl = control;
      fieldControl.valueChanges
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe(() => this.clearEvidenceFieldError(field));
    }
    this.form.controls.reEntryApplies.valueChanges
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((applies) => {
        if (applies === true) return;
        const hours = this.document.getElementById('phi-evidence-rei-hours-fields');
        if (hours?.contains(this.document.activeElement)) this.reiPicker()?.focus();
        this.form.controls.reEntryIntervalHours.reset();
      });
    this.form.controls.inputProductId.valueChanges
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((id) => {
        if (this.mode() !== 'submit' || this.kind() !== 'Application' || !id?.trim()) return;
        const revisionControl = this.form.controls.labelEvidenceRevisionId;
        const revision = this.lookupSet().labelRevisions.find(
          (row) => row.id === revisionControl.value,
        );
        if (revision?.inputProductId && revision.inputProductId !== id.trim()) {
          this.labelRevisionPicker()?.hide(false);
          revisionControl.reset();
        }
      });
    this.review.events
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.formTick.update((n) => n + 1));
    if (this.embeddedModal() || !this.route) {
      return;
    }
    let initial = true;
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(([params, query]) => {
        // The snapshot contains both updated values even when Angular emits the maps separately.
        const candidate = (this.route?.snapshot?.paramMap ?? params).get('id');
        const activeQuery = this.route?.snapshot?.queryParamMap ?? query;
        const id = isValidUuid(candidate) ? candidate.trim() : null;
        const lotId = queryId(activeQuery, 'lotId');
        const requestedPage = queryPositiveInteger(queryValue(activeQuery, 'PageNumber'), 1);
        const page = requestedPage <= Math.floor(2_147_483_647 / 12) ? requestedPage : 1;
        if (initial || this.id() !== id || this.lotId() !== lotId) {
          initial = false;
          this.applyContextAndLoad(id, lotId, page);
        } else if (this.page() !== page) {
          this.page.set(page);
          void this.load();
        }
      });
  }

  private async loadLookups(cropSeasonId: string): Promise<void> {
    if (typeof this.api.lookups !== 'function') {
      return;
    }
    const route = this.routeGeneration;
    const owns = (): boolean => this.owns(route);
    if (!owns()) {
      return;
    }
    try {
      const lookups = await this.api.lookups(cropSeasonId, owns);
      if (owns()) {
        this.lookupSet.set(lookups);
      }
    } catch {
      // Keep the selectors available with empty lists.
    }
  }

  /**
   * Reads the missing harvest bound once per season, without changing page loading or errors.
   * @returns {Promise<void>} Settles after the current lookup succeeds or becomes retryable.
   */
  protected async loadSeasonStart(): Promise<void> {
    const id = this.id();
    const route = this.routeGeneration;
    /** @returns {boolean} Whether this lookup still belongs to the active owner context. */
    const owns = (): boolean => this.owns(route) && this.id() === id;
    if (!id || !owns() || !this.needsStart() || this.startLoading()) return;
    this.startLoading.set(true);
    this.startFailed.set(false);
    try {
      const result = await this.injector.get(CropSeasonService).getById(id, owns);
      if (
        owns() &&
        result.ok &&
        (result.value.id === undefined || result.value.id === id) &&
        isValidCalendarDateString(result.value.startDate)
      ) {
        this.loadedStart.set(result.value.startDate);
      }
    } catch {
      // A failed lookup is recoverable from the evidence date field.
    } finally {
      if (owns()) {
        this.startLoading.set(false);
        this.startFailed.set(!this.seasonStart());
      }
    }
  }

  /**
   * Keeps incomplete typing out of PrimeNG's model-to-view formatting.
   * @param control - Calendar draft control.
   * @returns {Signal<Date | null>} Stable picker value until the next complete edit or clear.
   */
  private pickerModel(control: FormControl<string>): Signal<Date | null> {
    const value = toSignal(
      control.valueChanges.pipe(filter((text) => !text || isValidCalendarDateString(text))),
      { initialValue: control.value },
    );
    return computed(() => parseLocalDate(value()));
  }

  /** Refreshes the Vietnam calendar day when the dialog or a picker becomes active. */
  protected refreshToday(): void {
    this.today.set(this.todayIso());
  }

  /**
   * Accepts explicit selection and clear events independently of tentative ngModel changes.
   * @param field - Edited date field.
   * @param picked - Selected day or an explicit clear.
   */
  protected onCalendarDatePicked(field: 'date' | 'endDate', picked: Date | null): void {
    this.setDraftDate(field, formatLocalDate(picked) ?? '');
  }

  /**
   * Reads the native input even when PrimeNG skips parsing paste or mobile input.
   * @param field - Edited date field.
   * @param event - Bubbling input or picker blur event.
   */
  protected onCalendarDateInput(field: 'date' | 'endDate', event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    const raw = event.target.value;
    const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
    const value = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : raw;
    this.setDraftDate(field, value);
  }

  /**
   * Retains invalid nonempty input so an optional expiry cannot silently become absent.
   * @param field - Edited date field.
   * @param value - Calendar string, incomplete text or explicit empty value.
   */
  private setDraftDate(field: 'date' | 'endDate', value: string): void {
    this.refreshToday();
    const control = this.form.controls[field];
    if (control.value !== value) {
      control.setValue(value);
      control.markAsDirty();
    }
    if (field === 'date') this.dateTouched.set(true);
    else this.endDateTouched.set(true);
  }

  protected formatDisplayDate(isoDate: string | null | undefined): string {
    return formatCalendarDateDisplay(isoDate);
  }

  protected displayActor(actor: string | null | undefined): string | null {
    const trimmed = actor?.trim();
    if (!trimmed || isValidUuid(trimmed)) {
      return null;
    }
    return trimmed;
  }

  protected resolveLotName(lotId: string | null | undefined): string {
    if (!lotId) {
      return '—';
    }
    const found = this.lookupSet().lots.find((lot) => lot.id === lotId);
    return found ? `${found.lotCode} (${formatCalendarDateDisplay(found.deliveryDate)})` : lotId;
  }

  protected resolveProductName(productId: string | null | undefined): string {
    if (!productId) {
      return '—';
    }
    const found = this.lookupSet().products.find((product) => product.id === productId);
    return found
      ? found.registrationCode
        ? `${found.productName} (${found.registrationCode})`
        : found.productName
      : productId;
  }

  protected resolveTaskResourceName(taskResourceId: string | null | undefined): string {
    if (!taskResourceId) {
      return '—';
    }
    const found = this.taskResourceOptions().find((opt) => opt.value === taskResourceId);
    return found?.label ?? taskResourceId;
  }

  protected resolveLabelRevisionName(revisionId: string | null | undefined): string {
    if (!revisionId) {
      return '—';
    }
    const found = this.labelRevisionOptions().find((opt) => opt.value === revisionId);
    return found?.label ?? revisionId;
  }

  /**
   * Narrows a value to a supported evidence kind.
   * @param value - Candidate kind.
   * @returns {boolean} Whether the candidate is supported.
   */
  private isKind(value: string): value is PhiEvidenceKind {
    return Object.prototype.hasOwnProperty.call(KINDS, value);
  }

  /**
   * Checks whether the request still belongs to this role and season.
   * @param generation - Captured route generation.
   * @returns {boolean} Whether the request may affect the page.
   */
  private owns(generation: number): boolean {
    return (
      !this.destroy.destroyed &&
      generation === this.routeGeneration &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === this.role &&
      (this.isOwner || this.isRepresentative)
    );
  }

  /**
   * Moves one page in the evidence history.
   * @param delta - Signed one-page movement.
   */
  protected changePage(delta: number): void {
    if (this.loading() || this.page() + delta < 1 || (delta > 0 && !this.more())) return;
    const page = this.page() + delta;
    if (this.embeddedModal()) {
      this.page.set(page);
      void this.load();
    } else {
      this.listQuery.update({ PageNumber: page > 1 ? page : null });
    }
  }

  /**
   * Loads the visible evidence page for the current season.
   * @returns {Promise<void>} Completion of the current list read.
   */
  protected async load(): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const request = ++this.listGeneration;
    /** @returns {boolean} Whether the list response is still current. */
    const owns = (): boolean => this.owns(route) && request === this.listGeneration;
    if (!cropSeasonId || !owns()) return;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const result = await this.api.list(cropSeasonId, this.page(), owns);
      if (!owns()) return;
      this.rows.set(result.items);
      this.more.set(result.metadata.hasNextPage);
      this.totalCount.set(result.metadata.totalCount);
    } catch (error: unknown) {
      if (!owns()) return;
      if (
        error instanceof HandledHttpError &&
        (error.status === 0 ||
          error.status === 429 ||
          (error.status >= 500 && error.status < 600))
      ) {
        this.loadError.set({
          key: 'The list could not be loaded.',
          fields: {},
          conflict: false,
          status: error.status,
        });
      } else {
        this.loadError.set(featureError(error));
      }
    } finally {
      if (owns()) this.loading.set(false);
    }
  }

  /**
   * Opens an evidence record and resets the decision for the requested revision.
   * @param evidenceId - Selected evidence record.
   * @returns {Promise<void>} Completion of the current detail read.
   */
  protected async open(evidenceId: string): Promise<void> {
    this.selected.set(null);
    this.mode.set(null);
    this.reviewOpen.set(false);
    this.submitted.set(false);
    this.dateTouched.set(false);
    this.endDateTouched.set(false);
    this.showValidationSummary.set(false);
    this.mutationError.set(null);
    this.review.reset();
    await this.refreshDetail(evidenceId);
  }

  /**
   * Fetches the latest detail while discarding results from superseded selections.
   * @param evidenceId - Requested evidence record.
   * @returns {Promise<void>} Completion of the current detail read.
   */
  private async refreshDetail(evidenceId: string): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const request = ++this.detailGeneration;
    /** @returns {boolean} Whether the detail response is still current. */
    const owns = (): boolean => this.owns(route) && request === this.detailGeneration;
    if (!cropSeasonId || !owns()) return;
    this.detailLoading.set(true);
    this.detailError.set(null);
    try {
      const detail = await this.api.detail(cropSeasonId, evidenceId, owns);
      if (owns()) this.selected.set(detail);
    } catch (error: unknown) {
      if (owns()) this.detailError.set(featureError(error));
    } finally {
      if (owns()) this.detailLoading.set(false);
    }
  }

  /**
   * Reads the assessment of a lot affected by the current evidence scope.
   * @param lotId - Lot linked from its detail or the evidence document.
   * @returns {Promise<void>} Completion of the assessment read.
   */
  private async refreshLot(lotId: string): Promise<void> {
    const route = this.routeGeneration;
    /** @returns {boolean} Whether the returned lot still belongs to this page. */
    const owns = (): boolean => this.owns(route);
    const seasonId = this.id();
    if (!owns() || !seasonId) return;
    this.lotError.set(null);
    this.relatedLot.set(null);
    try {
      const result = await this.api.lot(lotId, owns);
      if (owns() && result.cropSeasonId === seasonId) this.relatedLot.set(result);
    } catch (error: unknown) {
      if (owns()) this.lotError.set(featureError(error));
    }
  }

  /**
   * Starts a new submission or initializes the owner draft from the active revision.
   * @param mode - Owner form operation.
   */
  protected edit(mode: 'submit' | 'correct'): void {
    if (!this.isOwner || this.saving() || this.detailLoading()) return;
    this.mutationError.set(null);
    ++this.mutationAttempt;
    this.showValidationSummary.set(false);
    this.submitted.set(false);
    this.dateTouched.set(false);
    this.endDateTouched.set(false);
    this.refreshToday();
    this.startFailed.set(false);
    this.form.reset();
    const detail = this.selected();
    const revision = this.latest();
    if (mode === 'correct') {
      if (!detail || !revision) return;
      this.kind.set(detail.evidence.kind);
      const { reEntryIntervalHours, ...fields } = revision;
      this.form.patchValue({
        ...fields,
        endDate: revision.endDate ?? '',
        registrationCode: revision.registrationCode ?? '',
        registrationVersion: revision.registrationVersion ?? '',
        applicationUse: revision.applicationUse ?? '',
        applicationMethod: revision.applicationMethod ?? '',
        doseUnit: revision.doseUnit ?? '',
        labelEvidenceRevisionId: revision.labelEvidenceRevisionId ?? '',
        reEntryIntervalHours,
        reEntryApplies:
          detail.evidence.kind === 'LabelBasis' && reEntryIntervalHours !== null ? true : null,
      });
    } else {
      this.kind.set(this.lotId() ? 'HarvestSubstitute' : 'NonUse');
      this.form.controls.deliveryLotId.setValue(this.lotId() ?? '');
    }
    this.mode.set(mode);
  }

  /**
   * Changes the draft evidence type.
   * @param value - Selected type.
   */
  protected changeKind(value: unknown): void {
    if (
      this.mode() !== 'submit' ||
      this.saving() ||
      typeof value !== 'string' ||
      !this.isKind(value) ||
      value === this.kind()
    )
      return;
    const previous = this.kind();
    this.closeEvidencePickers();
    this.refreshToday();
    this.kind.set(value);
    this.submitted.set(false);
    this.dateTouched.set(false);
    this.endDateTouched.set(false);
    this.mutationError.set(null);
    const controls = this.form.controls;
    const dependentFields = [
      'deliveryLotId',
      'inputProductId',
      'taskResourceId',
      'endDate',
      'labelEvidenceRevisionId',
      'dose',
      'applicationUse',
      'applicationMethod',
      'doseUnit',
      'registrationCode',
      'registrationVersion',
      'minimumDose',
      'maximumDose',
      'preHarvestIntervalDays',
      'reEntryApplies',
      'reEntryIntervalHours',
    ] as const;
    for (const field of dependentFields) {
      const control = controls[field];
      const dateMeaningChanged =
        field === 'endDate' && (previous === 'LabelBasis' || value === 'LabelBasis');
      if (!this.evidenceFieldApplies(field, value) || dateMeaningChanged) {
        if (field === 'endDate' && controls.endDate.value) {
          this.endDatePicker()?.clear();
          this.endDateTouched.set(false);
        }
        control.reset();
      } else if (field !== 'endDate') {
        control.markAsUntouched({ onlySelf: true });
        control.markAsPristine({ onlySelf: true });
      }
    }
    if (value === 'HarvestSubstitute' && !controls.deliveryLotId.value) {
      controls.deliveryLotId.reset(this.lotId() ?? '');
    }
  }

  /**
   * Opens the cooperative representative review modal for the displayed pending revision.
   */
  protected openReview(): void {
    if (!this.isRepresentative || this.saving() || this.detailLoading()) return;
    ++this.mutationAttempt;
    this.mutationError.set(null);
    this.showValidationSummary.set(false);
    this.review.reset({ verified: null, reason: '' });
    this.reviewOpen.set(true);
  }

  /**
   * Closes the cooperative review modal unless a save request is in flight.
   */
  protected closeReview(): void {
    if (!this.saving()) {
      ++this.mutationAttempt;
      this.reviewOpen.set(false);
    }
  }

  /**
   * Closes the editable draft.
   */
  protected cancel(): void {
    if (!this.saving()) {
      ++this.mutationAttempt;
      this.mode.set(null);
      this.submitted.set(false);
      this.dateTouched.set(false);
      this.endDateTouched.set(false);
    }
  }

  /**
   * Returns to the source page for a lot link.
   */
  protected back(): void {
    this.location.back();
  }

  /**
   * Submits an owner draft or records the cooperative's decision on the current version.
   * @returns {Promise<void>} Completion of the mutation and read-back.
   */
  protected async save(): Promise<void> {
    const cropSeasonId = this.id();
    const route = this.routeGeneration;
    const selected = this.selected();
    const mode = this.mode();
    /** @returns {boolean} Whether the mutation still owns this season's page. */
    const owns = (): boolean => this.owns(route);
    if (!cropSeasonId || !owns() || this.saving() || this.detailLoading()) return;
    const raw = this.evidenceValues();
    const decision = this.review.getRawValue();
    const kind = this.kind();
    const token = selected?.rowVersion;
    if (mode && (!this.isOwner || (mode === 'correct' && !token))) return;
    if (!mode) {
      if (!this.isRepresentative || !selected || selected.evidence.currentStatus !== 'Pending') {
        return;
      }
      this.review.markAllAsTouched();
      this.formTick.update((n) => n + 1);
      if (decision.verified === null || !decision.reason.trim() || this.review.invalid) {
        return;
      }
    }
    if (mode) this.refreshToday();
    const content = mode ? this.content() : null;
    if (mode && !content) {
      this.submitted.set(true);
      this.dateTouched.set(true);
      this.endDateTouched.set(true);
      this.form.markAllAsTouched();
      this.formTick.update((n) => n + 1);
      this.mutationError.set({
        key: 'Complete the required evidence fields and check their values.',
        fields: {},
        conflict: false,
      });
      this.showValidationSummary.set(true);
      return;
    }
    this.saving.set(true);
    const attempt = ++this.mutationAttempt;
    /** @returns Whether the action still owns the result after language settlement. */
    const ownsToast = (): boolean => owns() && attempt === this.mutationAttempt;
    this.showValidationSummary.set(false);
    this.mutationError.set(null);
    try {
      const mutation =
        mode === 'submit'
          ? await this.api.submit(
              cropSeasonId,
              {
                kind,
                content,
                deliveryLotId: kind === 'HarvestSubstitute' ? raw.deliveryLotId.trim() : null,
                inputProductId:
                  kind === 'Application' || kind === 'LabelBasis' || kind === 'NonPesticideMaterial'
                    ? raw.inputProductId.trim() || null
                    : null,
                taskResourceId:
                  kind === 'Application' || kind === 'NonPesticideMaterial'
                    ? raw.taskResourceId.trim() || null
                    : null,
              },
              owns,
            )
          : mode === 'correct' && selected
            ? await this.api.correct(
                cropSeasonId,
                selected.evidence.id,
                { content, rowVersion: token ?? null },
                owns,
              )
            : selected &&
              (await this.api.review(
                cropSeasonId,
                selected.evidence.id,
                {
                  version: selected.evidence.currentVersion,
                  verified: decision.verified,
                  reason: decision.reason.trim(),
                },
                owns,
              ));
      if (!owns()) return;
      this.mode.set(null);
      this.reviewOpen.set(false);
      this.review.reset();
      this.modalToast.show({ key: 'PHI evidence saved.', severity: 'success', owns: ownsToast });
      this.selected.set(null);
      const evidenceId = mutation?.id ?? selected?.evidence.id;
      const lotId = this.lotId() ?? selected?.evidence.deliveryLotId;
      await Promise.all([
        this.load(),
        this.loadLookups(cropSeasonId),
        evidenceId ? this.refreshDetail(evidenceId) : undefined,
        lotId ? this.refreshLot(lotId) : undefined,
      ]);
    } catch (error: unknown) {
      if (!owns()) return;
      const failure = error instanceof WaiterTimeoutError ? null : featureError(error);
      this.mutationError.set(failure);
      if (failure && !failure.conflict) {
        const unmapped = Object.entries(failure.fields).find(([field]) =>
          mode
            ? !Object.hasOwn(this.form.controls, field.replace(/^content\./, ''))
            : !Object.hasOwn(this.review.controls, field),
        )?.[1];
        const formValidation = extractProblemDetails(error)?.validationErrors?.some(
          ({ field, code }) => !field || !code || code.startsWith('Common.'),
        );
        if (formValidation || unmapped || !Object.keys(failure.fields).length) {
          this.modalToast.show({
            key: formValidation ? failure.key : (unmapped ?? failure.key),
            traceId: failure.traceId,
            owns: ownsToast,
          });
        }
      }
      if (failure?.conflict && selected) {
        this.selected.set(null);
        this.review.controls.verified.reset();
        await Promise.all([this.load(), this.refreshDetail(selected.evidence.id)]);
      }
    } finally {
      if (owns()) this.saving.set(false);
    }
  }

  /**
   * Resolves server feedback or the visible client validation key for a cooperative review field.
   * @param field - Review control (`verified` or `reason`).
   * @returns {string | null} Error translation key when visible.
   */
  protected reviewFieldError(field: 'verified' | 'reason'): string | null {
    const serverError = this.mutationError()?.fields[field];
    if (serverError) return serverError;
    const control = this.review.controls[field];
    if (!(control.touched || control.dirty)) return null;
    if (field === 'verified') {
      return control.value === null ? 'Choose a decision.' : null;
    }
    return !this.review.controls.reason.value.trim() ? 'This field is required.' : null;
  }

  /**
   * Indicates whether a field belongs to the active evidence draft.
   * @param field - Field being displayed or cleared.
   * @param kind - Evidence kind selected for the draft.
   * @returns {boolean} Whether the field belongs to this kind and mode.
   */
  private evidenceFieldApplies(
    field: keyof PhiEvidence['form']['controls'],
    kind: PhiEvidenceKind,
  ): boolean {
    const label = kind === 'LabelBasis';
    const application = kind === 'Application';
    const material = kind === 'NonPesticideMaterial';
    const submitting = this.mode() === 'submit';
    switch (field) {
      case 'deliveryLotId':
        return submitting && kind === 'HarvestSubstitute';
      case 'inputProductId':
        return submitting && (label || application || material);
      case 'taskResourceId':
        return submitting && (application || material);
      case 'endDate':
        return label || kind === 'Coverage' || kind === 'NonUse';
      case 'labelEvidenceRevisionId':
      case 'dose':
        return application;
      case 'applicationUse':
      case 'applicationMethod':
      case 'doseUnit':
        return label || application;
      case 'registrationCode':
      case 'registrationVersion':
      case 'minimumDose':
      case 'maximumDose':
      case 'preHarvestIntervalDays':
      case 'reEntryApplies':
        return label;
      case 'reEntryIntervalHours':
        return label && this.reEntryApplies() === true;
      default:
        return true;
    }
  }

  /**
   * Removes the mapped server error for a field after it has been edited or hidden.
   * @param field - Field whose previous value no longer applies.
   */
  private clearEvidenceFieldError(field: string): void {
    const failure = this.mutationError();
    const nested = 'content.' + field;
    if (!failure || (!failure.fields[field] && !failure.fields[nested])) return;
    const fields = { ...failure.fields };
    delete fields[field];
    delete fields[nested];
    this.mutationError.set({ ...failure, fields });
  }

  /**
   * Closes body-mounted pickers from the previous evidence kind and restores escaping focus.
   */
  private closeEvidencePickers(): void {
    const pickers = [
      this.lotPicker(),
      this.productPicker(),
      this.taskResourcePicker(),
      this.labelRevisionPicker(),
      this.reiPicker(),
    ];
    const endDate = this.endDatePicker();
    const active = this.document.activeElement?.closest('[id^="phi-evidence-"][id$="-fields"]');
    const ownsFocus =
      active || endDate?.overlayVisible || pickers.some((picker) => picker?.overlayVisible);
    for (const picker of pickers) if (picker?.overlayVisible) picker.hide(false);
    if (endDate?.overlayVisible) endDate.hideOverlay();
    if (ownsFocus) this.kindPicker()?.focus();
  }

  /**
   * Resolves visible validation error key for owner evidence form fields matching `content()`.
   * @param field - Form field name.
   * @returns {string | null} Error translation key when touched/submitted and invalid.
   */
  protected evidenceFieldError(field: keyof PhiEvidence['form']['controls']): string | null {
    if (!this.evidenceFieldApplies(field, this.kind())) return null;
    const serverFields = this.mutationError()?.fields;
    const serverError = serverFields?.[field] ?? serverFields?.['content.' + field];
    if (serverError) return serverError;
    if (field === 'date' && this.needsStart() && this.startFailed()) {
      return 'Could not load the crop season start date.';
    }
    const touched =
      field === 'date'
        ? this.dateTouched() || this.submitted() || this.form.controls.date.dirty
        : field === 'endDate'
          ? this.endDateTouched() || this.submitted() || this.form.controls.endDate.dirty
          : this.form.controls[field].touched ||
            this.form.controls[field].dirty ||
            this.submitted();
    if (!touched) return null;

    const raw = this.evidenceValues();
    const kind = this.kind();
    const submitting = this.mode() === 'submit';

    switch (field) {
      case 'deliveryLotId':
        return this.uuidError(
          raw.deliveryLotId,
          submitting && kind === 'HarvestSubstitute',
          'Choose a delivery lot.',
        );
      case 'inputProductId':
        return this.uuidError(
          raw.inputProductId,
          submitting && (kind === 'Application' || kind === 'LabelBasis'),
          'Choose an input product.',
          submitting &&
            (kind === 'Application' || kind === 'LabelBasis' || kind === 'NonPesticideMaterial'),
        );
      case 'taskResourceId':
        return this.uuidError(
          raw.taskResourceId,
          submitting && kind === 'NonPesticideMaterial',
          'Choose a task resource.',
          submitting && (kind === 'Application' || kind === 'NonPesticideMaterial'),
        );
      case 'date':
        return this.dateError();
      case 'endDate':
        return this.endDateError();
      case 'sourceReference':
        return !raw.sourceReference.trim() || raw.sourceReference.trim().length > 300
          ? 'This field is required.'
          : null;
      case 'labelEvidenceRevisionId':
        return kind === 'Application'
          ? this.uuidError(raw.labelEvidenceRevisionId, false, 'This field is required.')
          : null;
      case 'dose':
        return kind === 'Application' && raw.dose !== null && !validDose(raw.dose)
          ? 'Enter a valid positive value.'
          : null;
      case 'applicationUse':
      case 'applicationMethod':
      case 'doseUnit':
      case 'registrationCode':
      case 'registrationVersion':
        return kind === 'LabelBasis' && !String(raw[field]).trim()
          ? 'This field is required.'
          : null;
      case 'minimumDose':
        return kind === 'LabelBasis' && (raw.minimumDose === null || !validDose(raw.minimumDose))
          ? 'Enter a valid positive value.'
          : null;
      case 'maximumDose':
        if (kind !== 'LabelBasis') return null;
        if (raw.maximumDose === null || !validDose(raw.maximumDose)) {
          return 'Enter a valid positive value.';
        }
        return raw.minimumDose !== null && raw.minimumDose > raw.maximumDose
          ? 'Maximum dose must be at least the minimum dose.'
          : null;
      case 'preHarvestIntervalDays':
        return kind === 'LabelBasis' && !validInterval(raw.preHarvestIntervalDays)
          ? 'Enter a non-negative integer.'
          : null;
      case 'reEntryApplies':
        return kind === 'LabelBasis' && raw.reEntryApplies === null ? 'Choose a value.' : null;
      case 'reEntryIntervalHours':
        return kind === 'LabelBasis' &&
          raw.reEntryApplies === true &&
          !validInterval(raw.reEntryIntervalHours)
          ? 'Enter a non-negative integer.'
          : null;
      case 'sourceContent':
        return !raw.sourceContent.trim() || raw.sourceContent.trim().length > 8000
          ? 'This field is required.'
          : null;
      case 'reason':
        return !raw.reason.trim() || raw.reason.trim().length > 500
          ? 'This field is required.'
          : null;
      default:
        return null;
    }
  }

  /**
   * Normalize cleared selectors before validation and submission.
   * @returns Evidence fields with empty strings for missing links.
   */
  private evidenceValues() {
    const raw = this.form.getRawValue();
    return {
      ...raw,
      deliveryLotId: raw.deliveryLotId ?? '',
      inputProductId: raw.inputProductId ?? '',
      taskResourceId: raw.taskResourceId ?? '',
      labelEvidenceRevisionId: raw.labelEvidenceRevisionId ?? '',
    };
  }

  private uuidError(
    value: string,
    required: boolean,
    requiredKey: string,
    validateFormat = true,
  ): string | null {
    const trimmed = value.trim();
    if (!trimmed) return required ? requiredKey : null;
    return validateFormat && !isValidUuid(trimmed) ? 'Enter a valid UUID.' : null;
  }

  private readonly dateError = computed(() => {
    const date = this.draftDate();
    if (!date) return 'This field is required.';
    if (!isValidCalendarDateString(date)) return 'Enter a valid date in dd/mm/yyyy format.';
    const { min, max } = this.dateLimits();
    if (min && date < min) return 'The harvest date cannot be before the crop season start date.';
    if (max && date > max) {
      if (max === this.deliveryDate()) return 'Harvest date cannot be after the lot delivery date.';
      if (max === this.draftEndDate()) return 'Start date must be on or before end date.';
      return 'Evidence date cannot be in the future.';
    }
    return null;
  });

  private readonly endDateError = computed(() => {
    if (!this.evidenceFieldApplies('endDate', this.kind())) return null;
    const end = this.draftEndDate();
    if (!end) return this.kind() === 'LabelBasis' ? null : 'This field is required.';
    if (!isValidCalendarDateString(end)) return 'Enter a valid date in dd/mm/yyyy format.';
    const { endMin, endMax } = this.dateLimits();
    if (endMin && end < endMin) return 'End date must be on or after start date.';
    if (endMax && end > endMax) return 'Evidence end date cannot be in the future.';
    return null;
  });

  /**
   * Reads the business day independently of the browser time zone.
   * @returns {string} Vietnam calendar date in ISO order.
   */
  private todayIso(): string {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  /**
   * Validates and serializes evidence fields according to the selected kind.
   * @returns {PhiEvidenceInput | null} Wire content, or null when the draft is invalid.
   */
  private content(): PhiEvidenceInput | null {
    const raw = this.evidenceValues();
    const { date, endDate, reason, sourceReference, sourceContent } = raw;
    const kind = this.kind();
    const submitting = this.mode() === 'submit';
    const range = kind === 'Coverage' || kind === 'NonUse';
    const label = kind === 'LabelBasis';
    const application = kind === 'Application';
    const material = kind === 'NonPesticideMaterial';
    if (
      this.needsStart() ||
      this.dateError() ||
      this.endDateError() ||
      !reason.trim() ||
      reason.trim().length > 500 ||
      !sourceReference.trim() ||
      sourceReference.trim().length > 300 ||
      !sourceContent.trim() ||
      sourceContent.trim().length > 8000
    )
      return null;
    if (
      submitting &&
      ((kind === 'HarvestSubstitute' && !isValidUuid(raw.deliveryLotId.trim())) ||
        ((label || application || (material && raw.inputProductId.trim())) &&
          !isValidUuid(raw.inputProductId.trim())) ||
        ((material || (application && raw.taskResourceId.trim())) &&
          !isValidUuid(raw.taskResourceId.trim())))
    )
      return null;
    const content: PhiEvidenceInput = {
      date,
      endDate: range || label ? endDate || null : null,
      reason: reason.trim(),
      sourceReference: sourceReference.trim(),
      sourceContent: sourceContent.trim(),
    };
    if (label) {
      const {
        minimumDose,
        maximumDose,
        preHarvestIntervalDays,
        reEntryApplies,
        reEntryIntervalHours,
      } = raw;
      if (
        !raw.registrationCode.trim() ||
        !raw.registrationVersion.trim() ||
        !raw.applicationUse.trim() ||
        !raw.applicationMethod.trim() ||
        !raw.doseUnit.trim() ||
        minimumDose === null ||
        maximumDose === null ||
        !validDose(minimumDose) ||
        !validDose(maximumDose) ||
        minimumDose > maximumDose ||
        !validInterval(preHarvestIntervalDays) ||
        reEntryApplies === null ||
        (reEntryApplies && !validInterval(reEntryIntervalHours))
      )
        return null;
      return {
        ...content,
        registrationCode: raw.registrationCode.trim(),
        registrationVersion: raw.registrationVersion.trim(),
        applicationUse: raw.applicationUse.trim(),
        applicationMethod: raw.applicationMethod.trim(),
        doseUnit: raw.doseUnit.trim(),
        minimumDose,
        maximumDose,
        preHarvestIntervalDays,
        reEntryApplies,
        reEntryIntervalHours: reEntryApplies ? reEntryIntervalHours : null,
      };
    }
    if (!application) return content;
    const revisionId = raw.labelEvidenceRevisionId.trim();
    if ((revisionId && !isValidUuid(revisionId)) || (raw.dose !== null && !validDose(raw.dose)))
      return null;
    return {
      ...content,
      labelEvidenceRevisionId: revisionId || null,
      dose: raw.dose,
      doseUnit: raw.doseUnit.trim() || null,
      applicationUse: raw.applicationUse.trim() || null,
      applicationMethod: raw.applicationMethod.trim() || null,
    };
  }
}

/**
 * Checks that the value matches the evidence dose scale and supported range.
 * @param value - Entered dose.
 * @returns {boolean} Whether the dose can be serialized.
 */
function validDose(value: number): boolean {
  return value > 0 && value <= 99999999.9999 && /^\d+(\.\d{1,4})?$/.test(String(value));
}

/**
 * Checks an interval without treating a missing value as zero.
 * @param value - Entered number of days or hours.
 * @returns {boolean} Whether the value is a valid interval.
 */
function validInterval(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= 3650;
}
