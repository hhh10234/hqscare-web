import {
  injectOrchardListQuery,
  queryDateRange,
  queryOption,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { InspectionFilterState } from '../models/inspection-finding.model';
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
import { InspectionOutcome } from '@api/models/inspection-outcome';
import { InspectionScope } from '@api/models/inspection-scope';
import { InspectionSummaryResponse as InspectionSummaryDto } from '@api/models/inspection-summary-response';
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
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import {
  INSPECTION_FINDING_DATE_BOUNDS,
  INSPECTION_FINDING_SKELETON_ROWS,
  INSPECTION_OUTCOME_OPTIONS,
  INSPECTION_SCOPE_OPTIONS,
} from '../constants/inspection-finding.constants';
import { FindingCreate } from '../findings/components/finding-create';
import { InspectionCreate } from './components/inspection-create';
import { InspectionDetail } from './detail/inspection-detail';
import {
  InspectionFindingTagSeverity,
  InspectionListViewState,
} from '../models/inspection-finding.model';
import { InspectionService } from './services/inspection.service';
import {
  formatInspectionFindingDate,
  hasActiveInspectionFilters,
  resolveInspectionOutcomeDisplay,
  resolveInspectionScopeLabelKey,
} from '../utils/inspection-finding.util';

const DEFAULT_FILTERS: InspectionFilterState = {
  scope: null,
  result: null,
  fromDate: null,
  toDate: null,
};

/**
 * Orchard owner field inspections list page (`UC-063` — `/orchard-management/inspections`).
 * Supports pagination, target scope / outcome / date range filtering (`fromDate <= toDate`),
 * and direct navigation to record a new inspection or view inspection details.
 */
@Component({
  selector: 'app-inspection-list',
  imports: [
    Tooltip,
    AppFilterComponent,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    InspectionCreate,
    InspectionDetail,
    FindingCreate,
  ],
  templateUrl: './inspection-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectionList implements OnInit, HasUnsavedChanges {
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard inspections and list state. */
  readonly service = inject(InspectionService);
  /** Centralized route registry for record and detail links. */
  readonly registry = ROUTE_LINKS;
  /** DatePicker calendar bounds. */
  readonly dateBounds = INSPECTION_FINDING_DATE_BOUNDS;
  /** Fixed skeleton row count during initial list load. */
  readonly skeletonRows = INSPECTION_FINDING_SKELETON_ROWS;

  /** Template-safe i18n keys containing interpolation placeholders. */
  protected readonly headerWithNameKey = 'Field inspections — {{name}}';
  protected readonly inspectionRowKey = (row: InspectionSummaryDto): string =>
    row.id ?? `${row.inspectionDate ?? ''}-${row.targetDisplayName ?? ''}`;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;

  /** Reactive filter validation error key when `fromDate > toDate`. */
  readonly dateRangeErrorKey = signal<string | null>(null);
  readonly createModalOpen = signal(false);
  readonly detailInspectionId = signal<string | null>(null);
  readonly findingModalPrefill = signal<Readonly<Record<string, string>> | null>(null);
  private readonly createComp = viewChild(InspectionCreate);
  private readonly findingComp = viewChild(FindingCreate);
  protected readonly inspectionDetail = viewChild(InspectionDetail);

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });
  protected readonly filterFields = computed<readonly FilterField[]>(() => [
    {
      type: 'select',
      key: 'scope',
      inputId: 'inspection-filter-scope',
      labelKey: 'Scope',
      allLabelKey: 'All scopes',
      options: INSPECTION_SCOPE_OPTIONS,
    },
    {
      type: 'select',
      key: 'result',
      inputId: 'inspection-filter-result',
      labelKey: 'Result',
      allLabelKey: 'All results',
      options: INSPECTION_OUTCOME_OPTIONS,
    },
    {
      type: 'date',
      key: 'fromDate',
      inputId: 'inspection-filter-from-date',
      labelKey: 'From date',
      placeholderKey: 'Select start date',
      minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
      maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
    },
    {
      type: 'date',
      key: 'toDate',
      inputId: 'inspection-filter-to-date',
      labelKey: 'To date',
      placeholderKey: 'Select end date',
      minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
      maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
    },
  ]);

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
      return 'data';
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

  private readonly listQuery = injectOrchardListQuery<InspectionFilterState>(
    (params) => ({
      scope: queryOption(
        params,
        'Scope',
        INSPECTION_SCOPE_OPTIONS.map((option) => option.value),
      ),
      result: queryOption(
        params,
        'Result',
        INSPECTION_OUTCOME_OPTIONS.map((option) => option.value),
      ),
      ...queryDateRange(params),
    }),
    (filter) => ({
      Scope: filter.scope,
      Result: filter.result,
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
    }),
  );

  ngOnInit(): void {
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (filterChanged) {
        this.filterInitialValues.set(filter);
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
   * Updates dependent controls and the date-range message as the draft changes.
   * @param values - Draft values emitted by the shared filter.
   */
  protected onFilterDraftChange(values: FilterValues): void {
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
      scope: INSPECTION_SCOPE_OPTIONS.find(({ value }) => value === values['scope'])?.value ?? null,
      result:
        INSPECTION_OUTCOME_OPTIONS.find(({ value }) => value === values['result'])?.value ?? null,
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
   * Retries orchard context resolution and reloads the inspection list.
   *
   * @returns {void}
   */
  onRetryContext(): void {
    const current = this.listQuery.current();
    void this.service.retryContext(current?.filter, current?.page);
  }

  /**
   * Retries loading the current inspections page after an API error.
   *
   * @returns {void}
   */
  onRetryList(): void {
    void this.service.load();
  }

  /** Opens the Record Inspection modal dialog. */
  openCreateModal(): void {
    this.createModalOpen.set(true);
  }

  /**
   * Reports unsaved changes or an active submission in the displayed form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return [this.findingComp(), this.createComp(), this.inspectionDetail()].some((child) =>
      child?.hasUnsavedChanges(),
    );
  }

  /**
   * Delegates navigation confirmation to the active draft form.
   * @returns Whether the user may leave the current view.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return (
      [this.findingComp(), this.createComp(), this.inspectionDetail()]
        .find((child) => child?.hasUnsavedChanges())
        ?.confirmDiscardChanges() ?? Promise.resolve(true)
    );
  }

  /** Requests closing the Record Inspection modal after unsaved-draft confirmation. */
  async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /** Refreshes the list after recording an inspection and opens its detail modal. */
  onInspectionCreated(created: { id?: string | null }): void {
    this.createModalOpen.set(false);
    void this.service.load();
    if (created.id) {
      this.detailInspectionId.set(created.id);
    }
  }

  /** Opens the Inspection Details modal dialog for `id`. */
  openDetailModal(id: string | null | undefined): void {
    if (id) {
      this.detailInspectionId.set(id);
    }
  }

  /** Transitions from an AbnormalityFound inspection modal directly into the Finding modal. */
  openReportFindingFromDetail(params: Record<string, string>): void {
    this.detailInspectionId.set(null);
    this.findingModalPrefill.set(params);
  }

  /** Requests closing the Report Finding modal after unsaved-draft confirmation. */
  async requestCloseFindingModal(): Promise<void> {
    const comp = this.findingComp();
    if (comp && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.findingModalPrefill.set(null);
  }

  /** Closes the Report Finding modal after successful escalation. */
  onFindingCreated(): void {
    this.findingModalPrefill.set(null);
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
