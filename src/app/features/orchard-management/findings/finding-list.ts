import {
  injectOrchardListQuery,
  queryDateRange,
  queryOption,
  queryValue,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { normalizeFindingFilterState } from '../utils/inspection-finding.util';
import { FindingFilterState } from '../models/inspection-finding.model';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FindingStatus } from '@api/models/finding-status';
import { InspectionScope } from '@api/models/inspection-scope';
import { FindingSummaryResponse as FindingSummaryDto } from '@api/models/finding-summary-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterValues,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import {
  FINDING_STATUS_OPTIONS,
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_SKELETON_ROWS,
  INSPECTION_SCOPE_OPTIONS,
} from '../constants/inspection-finding.constants';
import { FindingCreate } from './components/finding-create';
import { FindingDetail } from './detail/finding-detail';
import {
  FindingListViewState,
  InspectionFindingTagSeverity,
} from '../models/inspection-finding.model';
import { FindingService } from './services/finding.service';
import {
  formatInspectionFindingDate,
  hasActiveFindingFilters,
  resolveFindingStatusDisplay,
  resolveInspectionScopeLabelKey,
} from '../utils/inspection-finding.util';

const DEFAULT_FILTERS: FindingFilterState = {
  status: null,
  affectedScope: null,
  isUnresolved: false,
  fromDate: null,
  toDate: null,
};

/**
 * Orchard abnormal findings list page (`UC-064` — `/orchard-management/findings`).
 * Supports status, unresolved-only, scope, and date-range filters while preventing the conflicting
 * `status === 'Resolved'` + `isUnresolved === true` combination (`Finding.StatusFilter.Conflicting`).
 */
@Component({
  selector: 'app-finding-list',
  imports: [
    Tooltip,
    AppFilterComponent,
    ReactiveFormsModule,
    TranslatePipe,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    ModalFocus,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    FindingCreate,
    FindingDetail,
  ],
  templateUrl: './finding-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindingList implements OnInit, HasUnsavedChanges {
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating abnormal findings list queries. */
  readonly service = inject(FindingService);
  /** Centralized route registry for create and detail navigation. */
  readonly registry = ROUTE_LINKS;
  /** Calendar bounds for PrimeNG DatePicker filters. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Fixed skeleton row indices during initial load. */
  readonly skeletonRows = INSPECTION_FINDING_SKELETON_ROWS;

  protected readonly headerWithNameKey = 'Abnormal findings — {{name}}';
  protected readonly observationCountKey = '{{count}} observations';
  protected readonly findingRowKey = (row: FindingSummaryDto): string =>
    row.id ?? `${row.recordedDate ?? ''}-${row.targetDisplayName ?? ''}`;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;

  /** Filter date-range error key when `fromDate > toDate`. */
  readonly dateRangeErrorKey = signal<string | null>(null);
  readonly createModalOpen = signal(false);
  readonly detailFindingId = signal<string | null>(null);
  private readonly createComp = viewChild(FindingCreate);
  private readonly detailComp = viewChild(FindingDetail);

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });
  protected readonly unresolvedFilterControl = new FormControl(false, { nonNullable: true });
  private readonly filterPanel = viewChild(AppFilterComponent);
  protected readonly filterFields = computed<readonly FilterField[]>(() => [
    {
      type: 'select',
      key: 'status',
      inputId: 'finding-filter-status',
      labelKey: 'Status',
      allLabelKey: 'All statuses',
      options: FINDING_STATUS_OPTIONS,
    },
    {
      type: 'select',
      key: 'affectedScope',
      inputId: 'finding-filter-scope',
      labelKey: 'Scope',
      allLabelKey: 'All scopes',
      options: INSPECTION_SCOPE_OPTIONS,
    },
    {
      type: 'date',
      key: 'fromDate',
      inputId: 'finding-filter-from-date',
      labelKey: 'From date',
      placeholderKey: 'Select start date',
      minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
      maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
    },
    {
      type: 'date',
      key: 'toDate',
      inputId: 'finding-filter-to-date',
      labelKey: 'To date',
      placeholderKey: 'Select end date',
      minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
      maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
    },
  ]);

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
      return 'data';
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

  private readonly listQuery = injectOrchardListQuery<FindingFilterState>(
    (params) => ({
      ...normalizeFindingFilterState({
        status: queryOption(
          params,
          'Status',
          FINDING_STATUS_OPTIONS.map((option) => option.value),
        ),
        isUnresolved: queryValue(params, 'IsUnresolved') === 'true',
        affectedScope: queryOption(
          params,
          'AffectedScope',
          INSPECTION_SCOPE_OPTIONS.map((option) => option.value),
        ),
        ...queryDateRange(params),
      }),
    }),
    (filter) => ({
      Status: filter.status,
      IsUnresolved: filter.isUnresolved ? 'true' : null,
      AffectedScope: filter.affectedScope,
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
    }),
  );

  ngOnInit(): void {
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (filterChanged) {
        this.filterInitialValues.set(filter);
        this.unresolvedFilterControl.setValue(filter.isUnresolved);
        this.dateRangeErrorKey.set(null);
      }
      if (initial) {
        void this.service.init(filter, page);
      } else if (filterChanged) {
        if (page.pageIndex === 0 && page.pageSize === this.service.pageSize()) {
          void this.service.setFilters(filter);
        } else {
          void this.service.setFilters(filter, page);
        }
      } else {
        void this.service.setPage(page);
      }
    });
  }

  /**
   * Clears a conflicting resolved status when the user enables the unresolved filter.
   * @param checked - Whether the unresolved checkbox is selected.
   */
  protected onUnresolvedFilterToggle(checked: boolean): void {
    const status = this.filterPanel()?.form.controls['status'];
    if (checked && status && (status.value === 'Resolved' || status.value === 'Cancelled'))
      status.setValue(null);
  }

  /**
   * Updates dependent controls and the date-range message as the draft changes.
   * @param values - Draft values emitted by the shared filter.
   */
  protected onFilterDraftChange(values: FilterValues): void {
    if (values['status'] === 'Resolved' || values['status'] === 'Cancelled')
      this.unresolvedFilterControl.setValue(false);

    const from = typeof values['fromDate'] === 'string' ? values['fromDate'] : null;
    const to = typeof values['toDate'] === 'string' ? values['toDate'] : null;
    this.dateRangeErrorKey.set(
      from && to && from > to ? 'End date must be on or after start date.' : null,
    );
  }

  /**
   * Applies a validated filter and loads the first page.
   * @param event - Values submitted by the shared filter.
   */
  protected applyFilters({ values }: FilterApplyPayload): void {
    if (this.destroyed) return;
    this.onFilterDraftChange(values);
    if (this.dateRangeErrorKey()) return;
    this.listQuery.applyFilter({
      status: FINDING_STATUS_OPTIONS.find(({ value }) => value === values['status'])?.value ?? null,
      isUnresolved: this.unresolvedFilterControl.value,
      affectedScope:
        INSPECTION_SCOPE_OPTIONS.find(({ value }) => value === values['affectedScope'])?.value ??
        null,
      fromDate: typeof values['fromDate'] === 'string' ? values['fromDate'] : null,
      toDate: typeof values['toDate'] === 'string' ? values['toDate'] : null,
    });
  }

  /**
   * Clears all filters and reloads the first page.
   */
  protected resetFilters(): void {
    if (this.destroyed) return;
    this.filterInitialValues.set({ ...DEFAULT_FILTERS });
    this.unresolvedFilterControl.setValue(false);
    this.dateRangeErrorKey.set(null);
    this.listQuery.applyFilter(DEFAULT_FILTERS);
  }

  /**
   * Handles pagination change events emitted by `<app-pagination>`.
   *
   * @param event - Zero-based pagination update event.
   * @returns {void}
   */
  onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /**
   * Retries orchard context resolution and reloads findings.
   *
   * @returns {void}
   */
  onRetryContext(): void {
    const current = this.listQuery.current();
    void this.service.retryContext(current?.filter, current?.page);
  }

  /**
   * Retries loading the current findings page after an API failure.
   *
   * @returns {void}
   */
  onRetryList(): void {
    void this.service.load();
  }

  /** Opens the Report Finding modal dialog. */
  openCreateModal(): void {
    this.createModalOpen.set(true);
  }

  /**
   * Reports unsaved changes or an active submission in the displayed form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return [this.createComp(), this.detailComp()].some((child) => child?.hasUnsavedChanges());
  }

  /**
   * Delegates navigation confirmation to the active draft form.
   * @returns Whether the user may leave the current view.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return (
      [this.createComp(), this.detailComp()]
        .find((child) => child?.hasUnsavedChanges())
        ?.confirmDiscardChanges() ?? Promise.resolve(true)
    );
  }

  /** Requests closing the Report Finding modal after unsaved-draft confirmation. */
  async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /** Closes the Report Finding modal and reloads the findings list after save. */
  onFindingCreated(): void {
    this.createModalOpen.set(false);
    void this.service.load();
  }

  /** Opens the Finding Detail modal dialog for a finding row. */
  openDetailModal(id: string | null | undefined): void {
    if (id) {
      this.detailFindingId.set(id);
    }
  }

  /** Requests closing the Finding Detail modal after checking unsaved edits. */
  async requestCloseDetailModal(): Promise<void> {
    const comp = this.detailComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.detailFindingId.set(null);
  }

  /** Refreshes the findings list when observations/resolution update inside the modal. */
  onFindingUpdated(): void {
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
