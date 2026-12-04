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
import { FindingStatus } from '@api/models/finding-status';
import { FindingSummaryDto } from '@api/models/finding-summary-dto';
import { InspectionScope } from '@api/models/inspection-scope';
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
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  FINDING_STATUS_OPTIONS,
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_SKELETON_ROWS,
  INSPECTION_SCOPE_OPTIONS,
} from '../constants/inspection-finding.constants';
import {
  FindingListViewState,
  InspectionFindingTagSeverity,
} from '../models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import {
  applyFindingStatusFilterSelection,
  applyFindingUnresolvedFilterToggle,
  formatInspectionFindingDate,
  hasActiveFindingFilters,
  isInspectionFindingDateRangeValid,
  resolveFindingStatusDisplay,
  resolveInspectionScopeLabelKey,
} from '../utils/inspection-finding.util';

interface FilterSelectOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard abnormal findings list page (`UC-064` — `/orchard/findings`).
 * Supports status, unresolved-only, scope, and date-range filters while preventing the conflicting
 * `status === 'Resolved'` + `isUnresolved === true` combination (`Finding.StatusFilter.Conflicting`).
 */
@Component({
  selector: 'app-finding-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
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
  templateUrl: './finding-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindingList implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating abnormal findings list queries. */
  readonly service = inject(FindingService);
  /** Centralized route registry for create and detail navigation. */
  readonly registry = ROUTES_REGISTRY;
  /** Calendar bounds for PrimeNG DatePicker filters. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Fixed skeleton row indices during initial load. */
  readonly skeletonRows = INSPECTION_FINDING_SKELETON_ROWS;

  protected readonly headerWithNameKey = 'Abnormal findings — {{name}}';
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';
  protected readonly observationCountKey = '{{count}} observations';
  protected readonly findingRowKey = (row: FindingSummaryDto): string =>
    row.id ?? `${row.recordedDate ?? ''}-${row.targetDisplayName ?? ''}`;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;

  /** Filter date-range error key when `fromDate > toDate`. */
  readonly dateRangeErrorKey = signal<string | null>(null);

  readonly filterForm = this.fb.group({
    status: this.fb.control<FindingStatus | null>(null),
    isUnresolved: this.fb.control(false),
    affectedScope: this.fb.control<InspectionScope | null>(null),
    fromDate: this.fb.control<Date | null>(null),
    toDate: this.fb.control<Date | null>(null),
  });

  readonly statusOptions = computed<FilterSelectOption<FindingStatus>[]>(() => {
    this.langTick();
    return FINDING_STATUS_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  readonly scopeOptions = computed<FilterSelectOption<InspectionScope>[]>(() => {
    this.langTick();
    return INSPECTION_SCOPE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey) || opt.labelKey,
    }));
  });

  readonly columns = computed<readonly AppTableColumn<FindingSummaryDto>[]>(() => {
    this.langTick();
    return [
      { kind: 'custom', key: 'recordedDate', name: this.translate.instant('Recorded date') },
      { kind: 'custom', key: 'target', name: this.translate.instant('Target') },
      { kind: 'custom', key: 'description', name: this.translate.instant('Description') },
      { kind: 'custom', key: 'activity', name: this.translate.instant('Tracking') },
      { kind: 'custom', key: 'status', name: this.translate.instant('Status') },
      {
        kind: 'custom',
        key: 'actions',
        name: this.translate.instant('Actions'),
        align: 'end',
      },
    ];
  });

  readonly viewState = computed<FindingListViewState>(() => {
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
      return hasActiveFindingFilters(this.service.filters()) ? 'emptyFiltered' : 'empty';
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
   * Synchronizes filter controls when `status` changes so `'Resolved'` automatically clears `isUnresolved`.
   *
   * @param nextStatus - Selected `FindingStatus` or null.
   * @returns {void}
   */
  onStatusFilterChange(nextStatus: FindingStatus | null): void {
    const raw = this.filterForm.getRawValue();
    const resolved = applyFindingStatusFilterSelection(
      {
        status: raw.status,
        isUnresolved: raw.isUnresolved,
        affectedScope: raw.affectedScope,
        fromDate: null,
        toDate: null,
      },
      nextStatus,
    );
    if (resolved.isUnresolved !== raw.isUnresolved) {
      this.filterForm.controls.isUnresolved.setValue(resolved.isUnresolved, { emitEvent: false });
    }
  }

  /**
   * Synchronizes filter controls when `isUnresolved` toggles so checking it clears `'Resolved'`.
   *
   * @param checked - Checkbox boolean value.
   * @returns {void}
   */
  onUnresolvedFilterToggle(checked: boolean): void {
    const raw = this.filterForm.getRawValue();
    const resolved = applyFindingUnresolvedFilterToggle(
      {
        status: raw.status,
        isUnresolved: raw.isUnresolved,
        affectedScope: raw.affectedScope,
        fromDate: null,
        toDate: null,
      },
      checked,
    );
    if (resolved.status !== raw.status) {
      this.filterForm.controls.status.setValue(resolved.status, { emitEvent: false });
    }
  }

  /**
   * Re-evaluates `fromDate <= toDate` whenever either calendar date filter changes.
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
   * Validates filter bounds and triggers a fresh findings page query from index 0.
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
      status: raw.status,
      isUnresolved: raw.isUnresolved,
      affectedScope: raw.affectedScope,
      fromDate: raw.fromDate ? formatLocalDate(raw.fromDate) : null,
      toDate: raw.toDate ? formatLocalDate(raw.toDate) : null,
    });
  }

  /**
   * Resets all abnormal finding filters and reloads the unfiltered first page.
   *
   * @returns {Promise<void>} Completes once reset page loads.
   */
  async resetFilters(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    this.filterForm.reset({
      status: null,
      isUnresolved: false,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });
    this.dateRangeErrorKey.set(null);
    await this.service.setFilters({
      status: null,
      isUnresolved: false,
      affectedScope: null,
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
   * Retries orchard context resolution and reloads findings.
   *
   * @returns {void}
   */
  onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading the current findings page after an API failure.
   *
   * @returns {void}
   */
  onRetryList(): void {
    void this.service.load();
  }

  /**
   * Formats a backend calendar date (`YYYY-MM-DD`) to `dd/MM/yyyy`.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted calendar date string.
   */
  formatDate(dateStr: string | null | undefined): string {
    return formatInspectionFindingDate(dateStr);
  }

  /**
   * Resolves localized scope translation key for a finding row.
   *
   * @param scope - Affected scope token.
   * @returns {string} Localized translation key.
   */
  scopeLabelOf(scope: InspectionScope | string | null | undefined): string {
    return resolveInspectionScopeLabelKey(scope);
  }

  /**
   * Resolves localized label key and PrimeNG Tag severity for a finding status.
   *
   * @param status - Finding lifecycle status token.
   * @returns {{ labelKey: string; severity: InspectionFindingTagSeverity }} Display metadata.
   */
  statusDisplayOf(status: FindingStatus | string | null | undefined): {
    labelKey: string;
    severity: InspectionFindingTagSeverity;
  } {
    return resolveFindingStatusDisplay(status);
  }
}
