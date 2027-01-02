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
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { OrchardProtocolComplianceDetailResponse as OrchardProtocolComplianceDetailDto } from '@api/models/orchard-protocol-compliance-detail-response';
import { ProtocolComplianceReportResponse as ProtocolComplianceReportDto } from '@api/models/protocol-compliance-report-response';
import { OrchardProtocolComplianceSummaryResponse as OrchardProtocolComplianceSummaryDto } from '@api/models/orchard-protocol-compliance-summary-response';
import { MandatoryCareOccurrenceResponse as MandatoryCareOccurrenceDto } from '@api/models/mandatory-care-occurrence-response';
import { UpcomingMandatoryCareItemResponse as UpcomingMandatoryCareItemDto } from '@api/models/upcoming-mandatory-care-item-response';
import { ProtocolAdoptionReportItemResponse as ProtocolAdoptionReportItemDto } from '@api/models/protocol-adoption-report-item-response';
import { ProtocolDeviationSummaryItemResponse as ProtocolDeviationSummaryItemDto } from '@api/models/protocol-deviation-summary-item-response';
import { PhiWarningReportItemResponse as PhiWarningReportItemDto } from '@api/models/phi-warning-report-item-response';
import { AuthService } from '@core/auth/auth.service';
import { featureError } from '@core/http/utils/form-error.util';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterLiteralOption,
  FilterOption,
} from '@shared/components/app-filter/models/filter.model';
import {
  getNumberFilterValue,
  getStringFilterValue,
} from '@shared/components/app-filter/utils/filter.util';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { CALENDAR_DATE_REGEX, isValidCalendarDateString } from '@shared/utils/calendar-date.util';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { combineLatest } from 'rxjs';
import { ProtocolComplianceService } from './services/protocol-compliance.service';
import { ProtocolRule } from '../protocol-rule/protocol-rule';
import { SeasonOperations } from '@core/crop-seasons/operations/season-operations';
import { DeliveryHolds } from './delivery-holds';
import { EmbeddedPhiEvidence } from '@core/crop-seasons/embedded/embedded-phi-evidence';
import { isReadableDeviation } from './deviations/deviation-context.util';

const MAX_LOOKAHEAD_DAYS = 2147483647;
const STANDARD_CARE_ACTIONS = ['Watering', 'Fertilizing', 'Fertilization', 'Pruning', 'Pesticide'];

interface ReportFilters extends Record<string, string | number | null> {
  readonly varietyId: string | null;
  readonly varietyLifecycleId: string | null;
  readonly memberOrchardId: string | null;
  readonly seasonStatus: CropSeasonStatus | null;
  readonly lookaheadDays: number;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
}

@Component({
  selector: 'app-protocol-compliance',
  templateUrl: './protocol-compliance.html',
  imports: [
    AppFilterComponent,
    AppTableCellDirective,
    AppTableComponent,
    AppTableTextComponent,
    ProtocolRule,
    Button,
    DatePipe,
    DecimalPipe,
    Dialog,
    ModalFocus,
    Message,
    NgTemplateOutlet,
    SeasonOperations,
    DeliveryHolds,
    EmbeddedPhiEvidence,
    RouterLink,
    Tag,
    Tooltip,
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
  private lookupGeneration = 0;
  private readonly invalidFilterId = signal(false);
  private phiEvidenceTrigger: HTMLButtonElement | null = null;
  protected readonly phiEvidenceSeasonId = signal<string | null>(null);

  protected readonly reportPath = ROUTE_LINKS.cooperativeProtocolCompliance.router;
  protected readonly dashboardPath = ROUTE_LINKS.overview.router;
  protected readonly knownVerifiedKey = 'Verified {{verified}} of {{due}} known due occurrences';
  protected readonly approvedOccurrenceExceptionsKey =
    'Approved occurrence exceptions: {{exceptions}}';
  protected readonly lookaheadSubtitleKey = 'Obligations due or upcoming in {{days}} days';
  protected readonly orchardId = signal<string | null>(null);
  protected readonly query = signal<ReportFilters>({
    varietyId: null,
    varietyLifecycleId: null,
    memberOrchardId: null,
    seasonStatus: null,
    lookaheadDays: 7,
    periodStart: null,
    periodEnd: null,
  });
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly periodError = signal<string | null>(null);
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
  protected readonly lifecycles = signal<readonly { id: string; label: string }[]>([]);
  private readonly seasonStatuses: readonly CropSeasonStatus[] = ['Active', 'Closed'];
  private readonly translate = inject(TranslateService);
  private readonly careActionLabels = this.translate.translate(STANDARD_CARE_ACTIONS);
  protected readonly tableLocale = computed(() => this.translate.currentLang() ?? 'vi');
  private readonly tableLabels = this.translate.translate([
    'Orchard',
    'Owner',
    'Mandatory care completion rate',
    'Overdue mandatory care',
    'Pending exceptions',
    'Active PHI warnings',
    'Occurrence number',
    'Planned date',
    'Due date',
    'Status',
    'Verified at',
    'Traceability',
    'Crop season',
    'Care action',
    'Assigned owner',
    'Due window',
    'Protocol',
    'Variety',
    'Assigned on',
    'Acknowledged on',
    'Deviation classification',
    'Original rule',
    'Adjusted rule',
    'Reason',
    'Harvest date',
    'VietGAP pre-harvest interval warning',
  ]);
  protected readonly summaryColumns = computed<
    readonly AppTableColumn<OrchardProtocolComplianceSummaryDto>[]
  >(() => [
    {
      kind: 'custom',
      key: 'orchard',
      name: this.columnName('Orchard'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'owner',
      name: this.columnName('Owner'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'rate',
      name: this.columnName('Mandatory care completion rate'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'data',
      field: 'overdueMandatoryItemsCount',
      name: this.columnName('Overdue mandatory care'),
      type: 'number',
    },
    {
      kind: 'data',
      field: 'pendingExceptionsCount',
      name: this.columnName('Pending exceptions'),
      type: 'number',
    },
    {
      kind: 'data',
      field: 'phiWarningsCount',
      name: this.columnName('Active PHI warnings'),
      type: 'number',
    },
  ]);
  protected readonly occurrenceColumns = computed<
    readonly AppTableColumn<MandatoryCareOccurrenceDto>[]
  >(() => [
    {
      kind: 'custom',
      key: 'occurrence',
      name: this.columnName('Occurrence number'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'plannedDate',
      name: this.columnName('Planned date'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'dueDate',
      name: this.columnName('Due date'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'status',
      name: this.columnName('Status'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'verifiedAt',
      name: this.columnName('Verified at'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'traceability',
      name: this.columnName('Traceability'),
      bodyClass: 'whitespace-pre-line',
    },
  ]);
  protected readonly careColumns = computed<
    readonly AppTableColumn<UpcomingMandatoryCareItemDto>[]
  >(() => [
    { kind: 'data', field: 'orchardName', textSize: 'name', name: this.columnName('Orchard') },
    {
      kind: 'custom',
      key: 'season',
      name: this.columnName('Crop season'),
      class: 'min-w-72',
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'action',
      name: this.columnName('Care action'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'owner',
      name: this.columnName('Assigned owner'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'dueWindow',
      name: this.columnName('Due window'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'status',
      name: this.columnName('Status'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'traceability',
      name: this.columnName('Traceability'),
      bodyClass: 'whitespace-pre-line',
    },
  ]);
  protected readonly adoptionColumns = computed<
    readonly AppTableColumn<ProtocolAdoptionReportItemDto>[]
  >(() => [
    { kind: 'data', field: 'orchardName', textSize: 'name', name: this.columnName('Orchard') },
    {
      kind: 'custom',
      key: 'protocol',
      name: this.columnName('Protocol'),
      class: 'min-w-72',
      bodyClass: 'whitespace-pre-line',
    },
    { kind: 'data', field: 'varietyName', textSize: 'name', name: this.columnName('Variety') },
    {
      kind: 'custom',
      key: 'status',
      name: this.columnName('Status'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'assignedDate',
      name: this.columnName('Assigned on'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'acknowledgedDate',
      name: this.columnName('Acknowledged on'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'traceability',
      name: this.columnName('Traceability'),
      bodyClass: 'whitespace-pre-line',
    },
  ]);
  protected readonly deviationColumns = computed<
    readonly AppTableColumn<ProtocolDeviationSummaryItemDto>[]
  >(() => [
    { kind: 'data', field: 'orchardName', textSize: 'name', name: this.columnName('Orchard') },
    {
      kind: 'custom',
      key: 'action',
      name: this.columnName('Care action'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'classification',
      name: this.columnName('Deviation classification'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'status',
      name: this.columnName('Status'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'originalRule',
      name: this.columnName('Original rule'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'adjustedRule',
      name: this.columnName('Adjusted rule'),
      bodyClass: 'whitespace-pre-line',
    },
    {
      kind: 'custom',
      key: 'reason',
      name: this.columnName('Reason'),
      bodyClass: 'whitespace-pre-line',
    },
  ]);
  protected readonly phiColumns = computed<readonly AppTableColumn<PhiWarningReportItemDto>[]>(
    () => [
      { kind: 'data', field: 'orchardName', textSize: 'name', name: this.columnName('Orchard') },
      {
        kind: 'custom',
        key: 'season',
        name: this.columnName('Crop season'),
        bodyClass: 'whitespace-pre-line',
      },
      {
        kind: 'custom',
        key: 'harvestDate',
        name: this.columnName('Harvest date'),
        bodyClass: 'whitespace-pre-line',
      },
      {
        kind: 'custom',
        key: 'warning',
        name: this.columnName('VietGAP pre-harvest interval warning'),
        bodyClass: 'whitespace-pre-line',
      },
    ],
  );
  /**
   * Uses the occurrence number within its expected-care series as the row key.
   * @param row - Occurrence supplied by the orchard report.
   * @returns A stable row key.
   */
  protected readonly occurrenceRowKey = (row: MandatoryCareOccurrenceDto): string =>
    row.expectedCareId + ':' + row.occurrenceNumber;

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const externalErrorId = this.periodError() ? 'compliance-period-error' : undefined;
    const dateOptions = { invalidDateMessageKey: 'Enter a valid report date.', externalErrorId };
    const common: readonly FilterField[] = [
      {
        type: 'select',
        key: 'varietyId',
        inputId: 'compliance-variety',
        labelKey: 'Variety',
        allLabelKey: 'All varieties',
        options: this.reportOptions(this.varieties(), this.query().varietyId),
      },
      {
        type: 'select',
        key: 'varietyLifecycleId',
        inputId: 'compliance-lifecycle',
        labelKey: 'Protocol version',
        allLabelKey: 'All protocol versions',
        options: this.reportOptions(this.lifecycles(), this.query().varietyLifecycleId),
      },
      {
        type: 'select',
        key: 'seasonStatus',
        inputId: 'compliance-season-status',
        labelKey: 'Season status',
        allLabelKey: 'All statuses',
        options: this.seasonStatuses.map((value) => ({ value, labelKey: value })),
      },
      {
        type: 'number',
        key: 'lookaheadDays',
        inputId: 'compliance-lookahead',
        labelKey: 'Lookahead (days)',
        placeholderKey: '0',
        defaultValue: 7,
        min: 0,
        max: MAX_LOOKAHEAD_DAYS,
        integerOnly: true,
        required: true,
        nativeInput: true,
      },
      {
        type: 'date',
        key: 'periodStart',
        inputId: 'compliance-period-start',
        labelKey: 'Report start date',
        placeholderKey: 'Select start date',
        ...dateOptions,
      },
      {
        type: 'date',
        key: 'periodEnd',
        inputId: 'compliance-period-end',
        labelKey: 'Report end date',
        placeholderKey: 'Select end date',
        ...dateOptions,
      },
    ];
    if (this.orchardId()) return common;
    return [
      {
        type: 'select',
        key: 'memberOrchardId',
        inputId: 'compliance-orchard',
        labelKey: 'Orchard',
        allLabelKey: 'All orchards',
        options: this.reportOptions(this.orchards(), this.query().memberOrchardId),
      },
      ...common,
    ];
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
        this.closePhiEvidence();
        this.reportData.set(null);
        this.orchardData.set(null);
        this.orchards.set([]);
        this.varieties.set([]);
        this.lifecycles.set([]);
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
   * Resolves a table heading from the current translation dictionary.
   * @param key - Table heading label key.
   * @returns {string} Translated label or its English text.
   */
  private columnName(key: string): string {
    const label = this.tableLabels()[key];
    return typeof label === 'string' ? label : key;
  }

  /**
   * Supplies literal API labels and retains a valid linked selection while lookups load.
   * @param items - Options available in the active cooperative.
   * @param selectedId - Committed selection from the current link.
   * @returns Options that preserve the selected identifier without displaying it.
   */
  private reportOptions(
    items: readonly { id: string; label: string }[],
    selectedId: string | null,
  ): readonly (FilterLiteralOption<string> | FilterOption<string>)[] {
    const options: (FilterLiteralOption<string> | FilterOption<string>)[] = items.map(
      ({ id, label }) => ({ value: id, label, labelKey: '' }),
    );
    if (selectedId && !items.some(({ id }) => id === selectedId)) {
      options.push({ value: selectedId, labelKey: 'Name unavailable' });
    }
    return options;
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
    const varietyLifecycleId = params.get('varietyLifecycleId');
    const memberOrchardId = params.get('memberOrchardId');
    this.invalidFilterId.set(
      [varietyId, varietyLifecycleId, memberOrchardId].some(
        (id) => id !== null && id !== '' && !isValidUuid(id),
      ),
    );
    const rawStatus = params.get('seasonStatus');
    const seasonStatus: CropSeasonStatus | null =
      rawStatus === 'Active' || rawStatus === 'Closed' ? rawStatus : null;
    const rawDays = params.get('lookaheadDays');
    const days = rawDays !== null && /^\d+$/.test(rawDays) ? Number(rawDays) : 7;
    const periodStart = params.get('periodStart') || null;
    const periodEnd = params.get('periodEnd') || null;
    const values = {
      varietyId: isValidUuid(varietyId) ? varietyId : null,
      varietyLifecycleId: isValidUuid(varietyLifecycleId) ? varietyLifecycleId : null,
      memberOrchardId: isValidUuid(memberOrchardId) ? memberOrchardId : null,
      seasonStatus,
      lookaheadDays: days <= MAX_LOOKAHEAD_DAYS ? days : 7,
    };
    this.query.set({ ...values, periodStart, periodEnd });
  }

  /**
   * Applies filter changes to the URL for reload and drill-down links.
   * @param payload - Validated draft submitted by the shared filter.
   */
  protected applyFilters({ values }: FilterApplyPayload): void {
    const periodStart = getStringFilterValue(values, 'periodStart', '');
    const periodEnd = getStringFilterValue(values, 'periodEnd', '');
    const failure = validateReportPeriod(periodStart, periodEnd);
    this.periodError.set(failure);
    if (failure) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        varietyId: getStringFilterValue(values, 'varietyId'),
        memberOrchardId: this.orchardId()
          ? this.query().memberOrchardId
          : getStringFilterValue(values, 'memberOrchardId'),
        varietyLifecycleId: getStringFilterValue(values, 'varietyLifecycleId'),
        seasonStatus: getStringFilterValue(values, 'seasonStatus'),
        lookaheadDays: getNumberFilterValue(values, 'lookaheadDays', 7),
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
    const generation = ++this.lookupGeneration;
    /** @returns {boolean} Whether this lookup belongs to the current cooperative and request. */
    const owns = (): boolean =>
      this.owns() && this.epoch === epoch && generation === this.lookupGeneration;
    this.filterError.set(false);
    await Promise.all([
      this.api.filters(owns).then(
        (options) => {
          if (!owns()) return;
          this.varieties.set(options.varieties);
          this.orchards.set(options.orchards);
        },
        () => {
          if (owns()) this.filterError.set(true);
        },
      ),
      this.api.lifecycleOptions(owns).then(
        (lifecycles) => {
          if (owns()) this.lifecycles.set(lifecycles);
        },
        () => {
          if (owns()) this.filterError.set(true);
        },
      ),
    ]);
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
    if (this.invalidFilterId() || (orchardId !== null && !isValidUuid(orchardId))) {
      this.error.set('Enter a valid record ID.');
      this.loading.set(false);
      return;
    }
    const values = this.query();
    const { varietyId, varietyLifecycleId, memberOrchardId, lookaheadDays, seasonStatus } = values;
    const periodStart = values.periodStart ?? '';
    const periodEnd = values.periodEnd ?? '';
    const failure = validateReportPeriod(periodStart, periodEnd);
    this.periodError.set(failure);
    if (failure) {
      this.loading.set(false);
      return;
    }
    const filter = {
      varietyId: varietyId ?? undefined,
      varietyLifecycleId: varietyLifecycleId ?? undefined,
      lookaheadDays,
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
   * Opens the evidence dialog for a season in the active report session.
   * @param cropSeasonId - Crop season identifier from technical report data.
   * @param trigger - Button that should regain focus when the dialog closes.
   */
  protected openPhiEvidence(
    cropSeasonId: string | null | undefined,
    trigger: HTMLButtonElement,
  ): void {
    if (!this.owns() || !isValidUuid(cropSeasonId)) return;
    this.phiEvidenceTrigger = trigger;
    this.phiEvidenceSeasonId.set(cropSeasonId);
  }

  /** Closes the evidence dialog without updating the report route or filters. */
  protected closePhiEvidence(): void {
    this.phiEvidenceSeasonId.set(null);
  }

  /** Returns keyboard focus to the report button without scrolling the report. */
  protected restorePhiEvidenceFocus(): void {
    this.phiEvidenceTrigger?.focus({ preventScroll: true });
    this.phiEvidenceTrigger = null;
  }

  protected isTechnicalUuid(value: string | null | undefined): boolean {
    return isValidUuid(value);
  }

  /**
   * Chooses warning copy without interpreting an unknown assessment as safe.
   * @param status - Assessment status returned by the server.
   * @returns {string} A translation key for the warning's explicit meaning.
   */
  protected phiStatusLabel(status: string | null | undefined): string {
    return status === 'Violation'
      ? 'Pre-harvest interval violation'
      : status === 'InsufficientEvidence'
        ? 'Insufficient pre-harvest interval evidence'
        : 'Pre-harvest interval assessment unavailable';
  }

  /**
   * Maps server reason codes to understandable text without exposing enum identifiers.
   * @param reason - Reason code returned by the server.
   * @returns {string} A localized-label key, including a neutral fallback for future codes.
   */
  protected phiReasonLabel(reason: string): string {
    const labels: Readonly<Record<string, string>> = {
      HarvestBeforeSafeDate: 'Harvest occurred before the safe date',
      MissingHarvestEvidence: 'Harvest evidence is missing',
      MissingApplicationDate: 'Application date is missing',
      MissingLabelBasis: 'Product label evidence is missing',
      IncompleteApplicationHistory: 'Application history is incomplete',
      ConflictingNonUseEvidence: 'Non-use evidence conflicts with application records',
      UnverifiedApplicationEvidence: 'Application evidence has not been verified',
      ConflictingHarvestEvidence: 'Harvest evidence is inconsistent',
      ConflictingLabelBasis: 'Product label evidence is inconsistent',
    };
    return labels[reason] ?? 'Further evidence review is required';
  }

  /**
   * Links only a fully identified supported adjustment to its read-only detail.
   * @param item - Technical row supplied by the current report.
   * @returns Registry-derived exact detail path or no link for malformed context.
   */
  protected deviationLink(item: ProtocolDeviationSummaryItemDto): string | null {
    return isReadableDeviation(item)
      ? ROUTE_LINKS.protocolDeviationDetail.router.replace(
          ':adjustmentId',
          encodeURIComponent(item.adjustmentId),
        )
      : null;
  }

  /**
   * Carries stable report filters and exact row identity through detail reload and back navigation.
   * @param item - Technical row selected from the current report.
   * @returns Report filters with bounded expected and source orchard context.
   */
  protected deviationQuery(
    item: ProtocolDeviationSummaryItemDto,
  ): Record<string, string | number | null> {
    const query = this.drillDownQuery();
    const orchard = this.orchard();
    return {
      ...query,
      ...(orchard && !query.periodStart && !query.periodEnd
        ? { periodStart: orchard.periodStart, periodEnd: orchard.periodEnd }
        : {}),
      sourceOrchardId: this.orchardId(),
      expectedSeasonId: item.cropSeasonId,
      expectedOrchardId: item.memberOrchardId,
    };
  }

  /**
   * Builds the drill-down link using the existing report filters.
   * @param orchardId - Orchard UUID from the report.
   * @returns {string | null} Internal detail path when the identifier is valid.
   */
  protected orchardLink(orchardId: string): string | null {
    if (!isValidUuid(orchardId)) return null;
    return ROUTE_LINKS.orchardProtocolCompliance.router.replace(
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
