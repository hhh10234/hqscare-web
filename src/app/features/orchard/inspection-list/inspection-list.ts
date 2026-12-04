import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import { InspectionSummaryDto } from '@api/models/inspection-summary-dto';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_SKELETON_ROWS,
  INSPECTION_OUTCOME_OPTIONS,
  INSPECTION_SCOPE_OPTIONS,
} from '../constants/inspection-finding.constants';
import {
  InspectionFindingTagSeverity,
  InspectionListViewState,
} from '../models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import {
  formatInspectionFindingDate,
  hasActiveInspectionFilters,
  isInspectionFindingDateRangeValid,
  resolveInspectionOutcomeDisplay,
  resolveInspectionScopeLabelKey,
} from '../utils/inspection-finding.util';

interface FilterSelectOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard owner field inspections list page (`UC-063` — `/orchard/inspections`).
 * Supports pagination, target scope / outcome / date range filtering (`fromDate <= toDate`),
 * and direct navigation to record a new inspection or view inspection details.
 */
@Component({
  selector: 'app-inspection-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppFormLabelComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
  ],
  templateUrl: './inspection-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectionList implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard inspections and list state. */
  readonly service = inject(InspectionService);
  /** Centralized route registry for record and detail links. */
  readonly registry = ROUTES_REGISTRY;
  /** DatePicker calendar bounds. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Fixed skeleton row count during initial list load. */
  readonly skeletonRows = INSPECTION_FINDING_SKELETON_ROWS;

  /** Template-safe i18n keys containing interpolation placeholders. */
  protected readonly headerWithNameKey = 'Field inspections — {{name}}';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly inspectionRowKey = (row: InspectionSummaryDto): string =>
    row.id ?? `${row.inspectionDate ?? ''}-${row.targetDisplayName ?? ''}`;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;

  /** Reactive filter validation error key when `fromDate > toDate`. */
  readonly dateRangeErrorKey = signal<string | null>(null);

  readonly filterForm = this.fb.group({
    scope: this.fb.control<InspectionScope | null>(null),
    result: this.fb.control<InspectionOutcome | null>(null),
    fromDate: this.fb.control<Date | null>(null),
    toDate: this.fb.control<Date | null>(null),
  });

  readonly scopeOptions = computed<FilterSelectOption<InspectionScope>[]>(() => {
    this.langTick();
    return INSPECTION_SCOPE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  readonly outcomeOptions = computed<FilterSelectOption<InspectionOutcome>[]>(() => {
    this.langTick();
    return INSPECTION_OUTCOME_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  readonly columns = computed<readonly AppTableColumn<InspectionSummaryDto>[]>(() => {
    this.langTick();
    return [
      { kind: 'custom', key: 'inspectionDate', name: this.translate.instant('Inspection date') },
      { kind: 'custom', key: 'target', name: this.translate.instant('Target') },
      { kind: 'custom', key: 'result', name: this.translate.instant('Result') },
      { kind: 'custom', key: 'notesSnippet', name: this.translate.instant('Notes') },
      {
        kind: 'custom',
        key: 'actions',
        name: this.translate.instant('Actions'),
        align: 'end',
      },
    ];
  });

  readonly viewState = computed<InspectionListViewState>(() => {
    const orchardState = this.service.orchardState();
    if (orchardState === 'idle' || orchardState === 'loading') {
      return 'loading';
    }
    if (orchardState === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchardState === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchardState === 'error') {
      return 'orchardError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'loading';
    }
    if (this.service.loadError() !== null) {
      return 'listError';
    }
    if (this.service.items().length === 0) {
      return hasActiveInspectionFilters(this.service.filters()) ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
  }

  ngOnInit(): void {
    void this.service.init();
  }

  /**
   * Re-checks `fromDate <= toDate` whenever either calendar date filter changes.
   *
   * @returns {void}
   */
  onDateFilterChange(): void {
    const { fromDate, toDate } = this.filterForm.getRawValue();
    this.dateRangeErrorKey.set(
      isInspectionFindingDateRangeValid(fromDate, toDate)
        ? null
        : 'End date must be on or after start date.',
    );
  }

  /**
   * Validates filter date range and triggers a fresh inspection query from page 0.
   *
   * @returns {Promise<void>} Completes once filtered page loading finishes.
   */
  async applyFilters(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    const raw = this.filterForm.getRawValue();
    if (!isInspectionFindingDateRangeValid(raw.fromDate, raw.toDate)) {
      this.dateRangeErrorKey.set('End date must be on or after start date.');
      return;
    }
    this.dateRangeErrorKey.set(null);
    await this.service.setFilters({
      scope: raw.scope,
      result: raw.result,
      fromDate: raw.fromDate ? formatLocalDate(raw.fromDate) : null,
      toDate: raw.toDate ? formatLocalDate(raw.toDate) : null,
    });
  }

  /**
   * Clears all inspection filters and reloads the unfiltered first page.
   *
   * @returns {Promise<void>} Completes once reset page loads.
   */
  async resetFilters(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    this.filterForm.reset({
      scope: null,
      result: null,
      fromDate: null,
      toDate: null,
    });
    this.dateRangeErrorKey.set(null);
    await this.service.setFilters({
      scope: null,
      result: null,
      fromDate: null,
      toDate: null,
    });
  }

  /**
   * Handles pagination change events emitted by `<app-pagination>`.
   *
   * @param event - Zero-based pagination update event.
   * @returns {void}
   */
  onPageChange(event: PageChangeEvent): void {
    void this.service.setPage(event);
  }

  /**
   * Retries orchard context resolution and reloads the inspection list.
   *
   * @returns {void}
   */
  onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading the current inspections page after an API error.
   *
   * @returns {void}
   */
  onRetryList(): void {
    void this.service.load();
  }

  /**
   * Formats a backend calendar date (`YYYY-MM-DD`) to `dd/MM/yyyy` for table display.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted calendar date string.
   */
  formatDate(dateStr: string | null | undefined): string {
    return formatInspectionFindingDate(dateStr);
  }

  /**
   * Resolves localized scope translation key for an inspection row.
   *
   * @param scope - Inspection scope token.
   * @returns {string} Localized English translation key.
   */
  scopeLabelOf(scope: InspectionScope | string | null | undefined): string {
    return resolveInspectionScopeLabelKey(scope);
  }

  /**
   * Resolves localized label key and PrimeNG severity for an inspection outcome tag.
   *
   * @param result - Inspection outcome token.
   * @returns {{ labelKey: string; severity: InspectionFindingTagSeverity }} Display metadata.
   */
  outcomeDisplayOf(result: InspectionOutcome | string | null | undefined): {
    labelKey: string;
    severity: InspectionFindingTagSeverity;
  } {
    return resolveInspectionOutcomeDisplay(result);
  }
}
