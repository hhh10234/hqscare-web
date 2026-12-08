import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { OrchardProtocolComplianceDetailDto } from '@api/models/orchard-protocol-compliance-detail-dto';
import { ProtocolComplianceReportDto } from '@api/models/protocol-compliance-report-dto';
import { AuthService } from '@core/auth/auth.service';
import { featureError } from '@core/http/utils/form-error.util';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  CALENDAR_DATE_REGEX,
  formatLocalDate,
  isValidCalendarDateString,
  parseLocalDate,
} from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { combineLatest } from 'rxjs';
import { ProtocolComplianceService } from '@app/features/monitoring/services/protocol-compliance.service';

const STANDARD_CARE_ACTIONS = ['Watering', 'Fertilizing', 'Fertilization', 'Pruning', 'Pesticide'];

@Component({
  selector: 'app-protocol-compliance',
  templateUrl: './protocol-compliance.html',
  imports: [
    Button,
    DatePicker,
    DatePipe,
    DecimalPipe,
    InputText,
    Message,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    Select,
    Tag,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolCompliance implements OnInit {
  private readonly api = inject(ProtocolComplianceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private epoch = this.auth.sessionEpoch();
  private generation = 0;

  protected readonly reportPath = ROUTES_REGISTRY.cooperativeProtocolCompliance.router;
  protected readonly dashboardPath = ROUTES_REGISTRY.monitoringCooperative.router;
  protected readonly knownVerifiedKey = 'Verified {{verified}} of {{due}} known due occurrences';
  protected readonly approvedOccurrenceExceptionsKey =
    'Approved occurrence exceptions: {{exceptions}}';
  protected readonly lookaheadSubtitleKey = 'Obligations due or upcoming in {{days}} days';
  protected readonly orchardId = signal<string | null>(null);
  protected readonly query = signal<Record<string, string | number | null>>({});
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly periodError = signal<string | null>(null);
  protected readonly datePickerPt = computed(() => ({
    pcInputText: {
      root: {
        'aria-invalid': this.periodError() ? 'true' : null,
        'aria-describedby': this.periodError() ? 'compliance-period-error' : null,
      },
    },
  }));
  protected readonly filterError = signal(false);
  private readonly reportData = signal<ProtocolComplianceReportDto | null>(null);
  private readonly orchardData = signal<OrchardProtocolComplianceDetailDto | null>(null);
  protected readonly report = computed(() => (this.owns() ? this.reportData() : null));
  protected readonly drillDownQuery = computed(() => {
    const query = this.query();
    const report = this.report();
    if (!report || query['periodStart'] || query['periodEnd']) return query;
    return { ...query, periodStart: report.periodStart, periodEnd: report.periodEnd };
  });
  protected readonly orchard = computed(() => (this.owns() ? this.orchardData() : null));
  protected readonly varieties = signal<readonly { id: string; label: string }[]>([]);
  protected readonly orchards = signal<readonly { id: string; label: string }[]>([]);
  private readonly seasonStatuses: readonly CropSeasonStatus[] = ['Active', 'Closed'];
  private readonly translate = inject(TranslateService);
  private readonly careActionLabels = this.translate.translate(STANDARD_CARE_ACTIONS);
  private readonly optionLabels = this.translate.translate([
    'All statuses',
    'All varieties',
    'All orchards',
    ...this.seasonStatuses,
  ]);
  protected readonly seasonStatusOptions = computed(() => [
    { value: null, label: this.optionLabel('All statuses') },
    ...this.seasonStatuses.map((value) => ({ value, label: this.optionLabel(value) })),
  ]);
  protected readonly varietyOptions = computed(() => [
    { value: null, label: this.optionLabel('All varieties') },
    ...this.varieties().map((option) => ({ value: option.id, label: option.label })),
  ]);
  protected readonly orchardOptions = computed(() => [
    { value: null, label: this.optionLabel('All orchards') },
    ...this.orchards().map((option) => ({ value: option.id, label: option.label })),
  ]);
  protected readonly form = new FormGroup({
    varietyId: new FormControl<string | null>(null),
    memberOrchardId: new FormControl<string | null>(null),
    seasonStatus: new FormControl<CropSeasonStatus | null>(null),
    periodStart: new FormControl<Date | string | null>(null),
    periodEnd: new FormControl<Date | string | null>(null),
    lookaheadDays: new FormControl<number>(7, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(0),
        Validators.max(2147483647),
        Validators.pattern(/^\d+$/),
      ],
    }),
  });

  protected readonly careItems = computed(
    () => this.orchard()?.mandatoryCareItems ?? this.report()?.upcomingMandatoryCareItems ?? [],
  );
  protected readonly adoptions = computed(
    () => this.orchard()?.adoptions ?? this.report()?.adoptions ?? [],
  );
  protected readonly deviations = computed(
    () => this.orchard()?.deviations ?? this.report()?.deviations ?? [],
  );
  protected readonly phiWarnings = computed(
    () => this.orchard()?.phiWarnings ?? this.report()?.phiWarnings ?? [],
  );

  constructor() {
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const role = this.auth.currentRole();
      if (epoch === this.epoch) return;
      this.epoch = epoch;
      untracked(() => {
        this.reportData.set(null);
        this.orchardData.set(null);
        this.orchards.set([]);
        this.varieties.set([]);
        if (role === 'CooperativeRepresentative') {
          void this.load();
          void this.loadFilterOptions();
        }
      });
    });
  }

  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(([params, query]) => {
        this.readFilters(query);
        this.orchardId.set(params.get('orchardId'));
        void this.load();
      });
    void this.loadFilterOptions();
  }

  /**
   * Resolves an option label from the current translation dictionary.
   * @param key - Option label key.
   * @returns {string} Translated label or its English text.
   */
  private optionLabel(key: string): string {
    const label = this.optionLabels()[key];
    return typeof label === 'string' ? label : key;
  }

  /**
   * Checks whether data belongs to the active cooperative session.
   * @returns {boolean} Whether current data and messages may be displayed.
   */
  private owns(): boolean {
    return (
      !this.destroy.destroyed &&
      this.auth.sessionEpoch() === this.epoch &&
      this.auth.currentRole() === 'CooperativeRepresentative'
    );
  }

  /**
   * Restores valid filters from the current link.
   * @param params - Current route query parameters.
   */
  private readFilters(params: ParamMap): void {
    const varietyId = params.get('varietyId');
    const memberOrchardId = params.get('memberOrchardId');
    const rawStatus = params.get('seasonStatus');
    const seasonStatus: CropSeasonStatus | null =
      rawStatus === 'Active' || rawStatus === 'Closed' ? rawStatus : null;
    const rawDays = params.get('lookaheadDays');
    const days = rawDays !== null && /^\d+$/.test(rawDays) ? Number(rawDays) : 7;
    const periodStart = params.get('periodStart') || null;
    const periodEnd = params.get('periodEnd') || null;
    const values = {
      varietyId: isValidUuid(varietyId) ? varietyId : null,
      memberOrchardId: isValidUuid(memberOrchardId) ? memberOrchardId : null,
      seasonStatus,
      lookaheadDays: days <= 2147483647 ? days : 7,
    };
    this.form.reset({
      ...values,
      periodStart: parseLocalDate(periodStart) ?? periodStart,
      periodEnd: parseLocalDate(periodEnd) ?? periodEnd,
    });
    this.query.set({ ...values, periodStart, periodEnd });
  }

  /**
   * Applies filter changes to the URL for reload and drill-down links.
   */
  protected applyFilters(): void {
    if (this.form.invalid) return;
    const values = this.form.getRawValue();
    const periodStart = this.dateForRequest(values.periodStart);
    const periodEnd = this.dateForRequest(values.periodEnd);
    const failure = validateReportPeriod(periodStart, periodEnd);
    this.periodError.set(failure);
    if (failure) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        ...values,
        periodStart: periodStart || null,
        periodEnd: periodEnd || null,
      },
    });
  }

  /**
   * Loads the dropdown options within the current cooperative.
   * @returns {Promise<void>} Options are available or a retry is visible.
   */
  protected async loadFilterOptions(): Promise<void> {
    const epoch = this.epoch;
    /** @returns {boolean} Whether this lookup belongs to the current cooperative. */
    const owns = (): boolean => this.owns() && this.epoch === epoch;
    this.filterError.set(false);
    try {
      const options = await this.api.filters(owns);
      if (owns()) {
        this.varieties.set(options.varieties);
        this.orchards.set(options.orchards);
      }
    } catch {
      if (owns()) this.filterError.set(true);
    }
  }

  /**
   * Refreshes the correct report and guards against out-of-order responses.
   * @returns {Promise<void>} Current request settled.
   */
  protected async load(): Promise<void> {
    if (!this.owns()) return;
    const generation = ++this.generation;
    const epoch = this.epoch;
    /** @returns {boolean} Whether this request still owns the report. */
    const owns = (): boolean =>
      this.owns() && epoch === this.epoch && generation === this.generation;
    this.periodError.set(null);
    this.reportData.set(null);
    this.orchardData.set(null);
    this.error.set(null);
    this.loading.set(true);
    const orchardId = this.orchardId();
    if (orchardId !== null && !isValidUuid(orchardId)) {
      this.error.set('Enter a valid record ID.');
      this.loading.set(false);
      return;
    }
    const values = this.form.getRawValue();
    const { varietyId, memberOrchardId, lookaheadDays, seasonStatus } = values;
    const periodStart = this.dateForRequest(values.periodStart);
    const periodEnd = this.dateForRequest(values.periodEnd);
    const failure = validateReportPeriod(periodStart, periodEnd);
    this.periodError.set(failure);
    if (failure) {
      this.loading.set(false);
      return;
    }
    const filter = {
      lookaheadDays: lookaheadDays ?? 7,
      seasonStatus: seasonStatus ?? undefined,
      periodStart: periodStart || undefined,
      periodEnd: periodEnd || undefined,
    };
    try {
      if (orchardId) {
        const detail = await this.api.orchard({ ...filter, orchardId }, owns);
        if (owns()) this.orchardData.set(detail);
      } else {
        const report = await this.api.report(
          {
            ...filter,
            varietyId: varietyId ?? undefined,
            memberOrchardId: memberOrchardId ?? undefined,
          },
          owns,
        );
        if (owns()) this.reportData.set(report);
      }
    } catch (error: unknown) {
      if (owns())
        this.error.set(featureError(error)?.key ?? "Couldn't load the VietGAP compliance report.");
    } finally {
      if (owns()) this.loading.set(false);
    }
  }

  /**
   * Synchronizes the editable picker text, including pasted input, before the form submits.
   * @param boundary - Filter field receiving the input.
   * @param event - Input event from the date picker text field.
   */
  protected updateDateInput(boundary: 'periodStart' | 'periodEnd', event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    const control = this.form.controls[boundary];
    const text = event.target.value.trim();
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    const parsed = match ? parseLocalDate(`${match[3]}-${match[2]}-${match[1]}`) : null;
    if (text && !parsed) {
      control.setValue(text, { emitModelToViewChange: false });
    } else if (this.dateForRequest(control.value) !== this.dateForRequest(parsed)) {
      control.setValue(parsed);
    }
    control.markAsDirty();
  }

  /**
   * Converts a DatePicker value to a DateOnly API boundary.
   * @param value - Date, empty value or unparsed input.
   * @returns ISO calendar date, an empty string for an open boundary or null for invalid input.
   */
  private dateForRequest(value: Date | string | null): string | null {
    if (value === null) return '';
    return value instanceof Date ? formatLocalDate(value) : null;
  }

  /**
   * Displays a DateOnly value without converting it to a timestamp.
   * @param value - ISO calendar date supplied by the report.
   * @returns Calendar date as day/month/year, or an em dash for missing data.
   */
  protected displayDate(value: string | null | undefined): string {
    if (!value || !CALENDAR_DATE_REGEX.test(value)) return '—';
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }

  /**
   * Localizes recognized care-type names and preserves custom action names.
   * @param name - Care-type name supplied by the report.
   * @returns The visible care action name.
   */
  protected careActionName(name: string | null | undefined): string {
    const key = name?.trim();
    if (!key) return '—';
    if (!STANDARD_CARE_ACTIONS.includes(key)) return name ?? '—';
    const label = this.careActionLabels()[key];
    return typeof label === 'string' ? label : key;
  }

  /**
   * Rejects missing names and identifiers in a display-name field.
   * @param name - Name supplied by the report.
   * @param id - Associated user identifier supplied by the report.
   * @returns The human-readable name or null if unavailable.
   */
  protected displayName(name: string | null | undefined, id: string | undefined): string | null {
    const label = name?.trim();
    return label && !isValidUuid(label) && label !== id ? label : null;
  }

  /**
   * Builds a safe evidence link for a crop season in the report.
   * @param cropSeasonId - Crop season identifier from technical report data.
   * @returns {string | null} Evidence route when the identifier is valid.
   */
  protected evidenceLink(cropSeasonId: string | null | undefined): string | null {
    if (!isValidUuid(cropSeasonId)) return null;
    return ROUTES_REGISTRY.cropSeasonPhiEvidence.router.replace(':id', cropSeasonId);
  }

  protected isTechnicalUuid(value: string | null | undefined): boolean {
    return isValidUuid(value);
  }

  protected localizePhiWarning(details: string | null | undefined): string {
    const raw = details?.trim();
    if (!raw) {
      return '—';
    }
    const match = /\bearliest safe harvest date\b.*?(\d{4}-\d{2}-\d{2})/i.exec(raw);
    if (match?.[1]) {
      return this.translate.instant('PHI warning: earliest safe harvest date {{date}}', {
        date: this.displayDate(match[1]),
      });
    }
    return raw;
  }

  /**
   * Builds the drill-down link using the existing report filters.
   * @param orchardId - Orchard UUID from the report.
   * @returns {string | null} Internal detail path when the identifier is valid.
   */
  protected orchardLink(orchardId: string): string | null {
    if (!isValidUuid(orchardId)) return null;
    return ROUTES_REGISTRY.orchardProtocolCompliance.router.replace(
      ':orchardId',
      encodeURIComponent(orchardId),
    );
  }
}

/**
 * Validates the optional inclusive date range without converting either DateOnly boundary.
 * @param start - Start date or an empty boundary.
 * @param end - End date or an empty boundary.
 * @returns {string | null} Translation key when either boundary is invalid.
 */
export function validateReportPeriod(start: string | null, end: string | null): string | null {
  if (
    (start !== '' && !isValidCalendarDateString(start)) ||
    (end !== '' && !isValidCalendarDateString(end))
  )
    return 'Enter a valid report date.';
  return start && end && end < start ? 'Report end date must be on or after the start date.' : null;
}
