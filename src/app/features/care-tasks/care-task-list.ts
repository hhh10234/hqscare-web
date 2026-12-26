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
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskType } from '@api/models/care-task-type';
import { CareTaskSummaryResponse as CareTaskSummaryDto } from '@api/models/care-task-summary-response';
import { AuthService } from '@core/auth/auth.service';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import {
  injectOrchardListQuery,
  queryDateRange,
  queryId,
  queryOption,
  queryValue,
} from '@core/orchard-context/utils/orchard-list-query.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterLiteralOption,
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
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { CareScheduleTimeline } from './components/care-schedule-timeline';
import { CareTaskCreate } from './components/care-task-create';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_SKELETON_ROWS,
  CARE_TASK_STATUS_FILTER_OPTIONS,
  CARE_TASK_TYPE_FILTER_OPTIONS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareTaskFilterState,
  CareTaskListViewState,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { CareTaskService } from './services/care-task.service';
import {
  formatCareTaskCalendarDate,
  hasActiveCareTaskFilters,
  resolveCareActionLabelKey,
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveExecutionMethodLabelKey,
  resolveTargetScopeLabelKey,
} from '@core/care-tasks/utils/care-task.util';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

const DEFAULT_FILTERS: CareTaskFilterState = {
  status: null,
  taskType: null,
  zoneId: null,
  cropSeasonId: null,
  fromDate: null,
  toDate: null,
  isOverdueOnly: false,
};

/**
 * Orchard care task schedule list container (`UC-051`).
 * Displays paginated routine and corrective care tasks with status, task type, zone,
 * crop season, execution date range (`fromDate <= toDate`), and overdue-only filters.
 */
@Component({
  selector: 'app-care-task-list',
  imports: [
    Tooltip,
    AppFilterComponent,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    DialogModule,
    ModalFocus,
    SelectModule,
    SelectButtonModule,
    CheckboxModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    CareScheduleTimeline,
    CareTaskCreate,
    ZoneMapPicker,
  ],
  templateUrl: './care-task-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskList implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service managing paginated care task schedule state and orchard lookups. */
  readonly service = inject(CareTaskService);
  /** Centralized route registry for schedule, create, and detail links. */
  readonly registry = ROUTE_LINKS;
  /** Fixed skeleton row indices rendered while initial orchard/task data loads. */
  readonly skeletonRows = CARE_TASK_SKELETON_ROWS;
  /** Allowed date picker bounds for schedule range filters. */
  readonly dateBounds = CARE_TASK_DATE_BOUNDS;

  /** Inline cross-field validation error shown when `fromDate > toDate`. */
  readonly dateRangeErrorKey = signal<string | null>(null);
  /** Active display mode toggling between paginated Task List and consolidated Schedule Timeline (`UC-051`). */
  readonly activeView = signal<'list' | 'timeline'>('list');
  /** Optional crop season UUID passed via `?cropSeasonId=` when entering timeline mode directly. */
  readonly initialTimelineCropSeasonId = signal<string | null>(null);
  /** Optional seasonal stage UUID passed via `?stageId=` when entering timeline mode directly. */
  readonly initialTimelineStageId = signal<string | null>(null);
  readonly createModalOpen = signal(false);
  private readonly createComp = viewChild(CareTaskCreate);
  private readonly timeline = viewChild(CareScheduleTimeline);

  readonly viewModeControl = new FormControl<'list' | 'timeline'>('list', { nonNullable: true });

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  protected readonly actionLabelKey = resolveCareActionLabelKey;
  protected readonly isOwner = computed(
    () =>
      this.auth.sessionState() === 'authenticated' && this.auth.currentRole() === 'OrchardOwner',
  );
  private readonly pendingNames = signal<{
    orchardId: string;
    rows: readonly CareTaskSummaryDto[];
    names: ReadonlyMap<string, string>;
  } | null>(null);
  protected readonly currentPendingNames = computed(() => {
    const result = this.pendingNames();
    return result?.orchardId === this.service.orchardId() && result?.rows === this.service.items()
      ? result.names
      : null;
  });
  private destroyed = false;

  /** Shallow mutable translated view-mode options for PrimeNG SelectButton (`UC-051`). */
  readonly viewModeOptions = computed<SelectLabeledOption<'list' | 'timeline'>[]>(() => {
    this.langTick();
    return [
      { value: 'list', label: this.translate.instant('Task list') },
      { value: 'timeline', label: this.translate.instant('Schedule timeline') },
    ];
  });

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });
  protected readonly zoneFilterControl = new FormControl<string | null>(null);
  protected readonly selectedFilterZoneId = toSignal(this.zoneFilterControl.valueChanges, {
    initialValue: null,
  });
  protected readonly overdueFilterControl = new FormControl(false, { nonNullable: true });

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const options = this.service
      .allCropSeasons()
      .options.map(({ id, label }): FilterLiteralOption<string> => ({
        value: id,
        label,
        labelKey: '',
      }));
    const selectedId = this.filterInitialValues().cropSeasonId;
    if (selectedId && !options.some(({ value }) => value === selectedId)) {
      options.push({ value: selectedId, label: selectedId, labelKey: '' });
    }
    return [
      {
        type: 'select',
        key: 'status',
        inputId: 'care-task-filter-status',
        labelKey: 'Status',
        allLabelKey: 'All statuses',
        options: CARE_TASK_STATUS_FILTER_OPTIONS,
      },
      {
        type: 'select',
        key: 'taskType',
        inputId: 'care-task-filter-type',
        labelKey: 'Task type',
        allLabelKey: 'All task types',
        options: CARE_TASK_TYPE_FILTER_OPTIONS,
      },
      {
        type: 'select',
        key: 'cropSeasonId',
        inputId: 'care-task-filter-season',
        labelKey: 'Crop season',
        allLabelKey: 'All crop seasons',
        options: options,
        searchable: true,
        loading: this.service.allCropSeasons().loading,
      },
      {
        type: 'date',
        key: 'fromDate',
        inputId: 'care-task-filter-from-date',
        labelKey: 'From date',
        placeholderKey: 'Select start date',
        minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
        maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
      },
      {
        type: 'date',
        key: 'toDate',
        inputId: 'care-task-filter-to-date',
        labelKey: 'To date',
        placeholderKey: 'Select end date',
        minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
        maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
      },
    ];
  });

  /** Composite page view state covering all 8 loading, error, empty, and data conditions. */
  readonly viewState = computed<CareTaskListViewState>(() => {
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
      return hasActiveCareTaskFilters(this.service.filters()) ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  /** Shallow mutable zone lookup options for PrimeNG Select. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Shallow mutable crop season lookup options for PrimeNG Select. */
  /** Table columns localized dynamically on active language changes. */
  readonly columns = computed<AppTableColumn<CareTaskSummaryDto>[]>(() => {
    this.langTick();
    return [
      {
        kind: 'custom',
        key: 'executionDate',
        name: this.translate.instant('Execution date'),
      },
      {
        kind: 'custom',
        key: 'task',
        name: this.translate.instant('Task'),
      },
      {
        kind: 'custom',
        key: 'target',
        name: this.translate.instant('Target'),
      },
      {
        kind: 'custom',
        key: 'executionMethod',
        name: this.translate.instant('Execution method'),
      },
      {
        kind: 'custom',
        key: 'plannedResourceCount',
        name: this.translate.instant('Planned resources'),
        align: 'end',
      },
      {
        kind: 'custom',
        key: 'status',
        name: this.translate.instant('Status'),
      },
      {
        kind: 'custom',
        key: 'actions',
        name: this.translate.instant('Actions'),
        align: 'end',
      },
    ];
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    effect(() => {
      if (this.service.orchardState() === 'ready' && !this.destroyed) {
        untracked(() => {
          void this.service.ensureZones();
          void this.service.ensureAllCropSeasons();
        });
      }
    });

    effect((onCleanup) => {
      if (this.activeView() !== 'list' || this.viewState() !== 'data' || !this.isOwner()) {
        return;
      }
      const orchardId = this.service.orchardId();
      const rows = this.service.items();
      const pending = rows.filter(
        (row) => row.status === 'PendingScheduling' && !this.linkedActionName(row),
      );
      if (!orchardId || pending.length === 0) {
        return;
      }

      let active = true;
      /**
       * Checks whether this lookup still belongs to the rendered list.
       * @returns {boolean} Whether the list, orchard and session still match.
       */
      const owns = (): boolean =>
        active &&
        this.activeView() === 'list' &&
        this.isOwner() &&
        this.service.orchardId() === orchardId &&
        this.service.items() === rows;
      onCleanup(() => {
        active = false;
      });
      untracked(() => {
        void this.service.getPendingTaskNames(pending, owns).then((names) => {
          if (owns()) {
            this.pendingNames.set({ orchardId, rows, names });
          }
        });
      });
    });
  }

  private readonly viewQuery = injectListRouteQuery();

  private readonly listQuery = injectOrchardListQuery<CareTaskFilterState>(
    (params) => ({
      status: queryOption(
        params,
        'Status',
        CARE_TASK_STATUS_FILTER_OPTIONS.map((opt) => opt.value),
      ),
      taskType: queryOption(
        params,
        'TaskType',
        CARE_TASK_TYPE_FILTER_OPTIONS.map((opt) => opt.value),
      ),
      zoneId: queryId(params, 'ZoneId'),
      cropSeasonId: params.has('CropSeasonId')
        ? queryId(params, 'CropSeasonId')
        : queryId(params, 'cropSeasonId'),
      ...queryDateRange(params),
      isOverdueOnly: queryValue(params, 'IsOverdueOnly') === 'true',
    }),
    (filter) => ({
      Status: filter.status,
      TaskType: filter.taskType,
      ZoneId: filter.zoneId,
      CropSeasonId: filter.cropSeasonId ?? '',
      FromDate: filter.fromDate,
      ToDate: filter.toDate,
      IsOverdueOnly: filter.isOverdueOnly ? 'true' : null,
    }),
    '',
    (params) => queryValue(params, 'view') !== 'timeline',
  );

  ngOnInit(): void {
    this.viewQuery.watch((params) => {
      const view = queryValue(params, 'view') === 'timeline' ? 'timeline' : 'list';
      this.activeView.set(view);
      this.viewModeControl.setValue(view, { emitEvent: false });
    });
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (filterChanged) {
        this.filterInitialValues.set(filter);
        this.zoneFilterControl.setValue(filter.zoneId);
        this.overdueFilterControl.setValue(filter.isOverdueOnly);
        this.dateRangeErrorKey.set(null);
      }
      if (initial) {
        void this.service.init(filter, page);
      } else if (filterChanged) {
        void this.service.setFilters(filter, page);
      } else {
        void this.service.setPage(page);
      }
    });
  }

  /**
   * Selects the care task list or consolidated schedule timeline in the URL.
   * @param nextView - Requested view, if selected.
   * @returns Completes after checking the timeline draft before updating the query.
   */
  async onViewModeChange(nextView: 'list' | 'timeline' | null | undefined): Promise<void> {
    const currentView = this.activeView();
    if (!nextView || nextView === currentView) {
      this.viewModeControl.setValue(currentView, { emitEvent: false });
      return;
    }

    const timeline = this.timeline();
    if (timeline?.hasUnsavedChanges() && !(await timeline.requestCloseScheduleModal())) {
      // Restore the selection after confirmation so the toggle receives the model change.
      this.viewModeControl.setValue(this.activeView(), { emitEvent: false });
      return;
    }
    if (this.activeView() === currentView) {
      this.viewQuery.update({ view: nextView === 'timeline' ? 'timeline' : null });
    }
  }

  /**
   * Validates the date range and applies active schedule filters to reload page 0.
   * @param event - Values submitted by the shared filter.
   */
  protected applyFilters({ values }: FilterApplyPayload): void {
    const fromDate = typeof values['fromDate'] === 'string' ? values['fromDate'] : null;
    const toDate = typeof values['toDate'] === 'string' ? values['toDate'] : null;
    if (fromDate && toDate && fromDate > toDate) {
      this.dateRangeErrorKey.set('Start date must be on or before end date.');
      return;
    }
    this.dateRangeErrorKey.set(null);
    this.listQuery.applyFilter({
      status:
        CARE_TASK_STATUS_FILTER_OPTIONS.find(({ value }) => value === values['status'])?.value ??
        null,
      taskType:
        CARE_TASK_TYPE_FILTER_OPTIONS.find(({ value }) => value === values['taskType'])?.value ??
        null,
      zoneId: this.zoneFilterControl.value,
      cropSeasonId: typeof values['cropSeasonId'] === 'string' ? values['cropSeasonId'] : null,
      fromDate,
      toDate,
      isOverdueOnly: this.overdueFilterControl.value,
    });
  }

  /**
   * Clears the date-range message once either date is cleared or the range is ordered.
   * @param values - Draft values emitted by the shared filter.
   */
  protected onFilterDraftChange(values: FilterValues): void {
    const { fromDate, toDate } = values;
    if (typeof fromDate !== 'string' || typeof toDate !== 'string' || fromDate <= toDate) {
      this.dateRangeErrorKey.set(null);
    }
  }

  /**
   * Updates the zone filter control when a zone is chosen or cleared from the map picker modal.
   *
   * @param zoneId - Selected zone UUID or null to clear the zone filter.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    this.zoneFilterControl.setValue(zoneId);
  }

  /**
   * Resets all schedule filters and reloads the first page.
   */
  protected resetFilters(): void {
    this.dateRangeErrorKey.set(null);
    this.filterInitialValues.set({ ...DEFAULT_FILTERS });
    this.zoneFilterControl.setValue(null);
    this.overdueFilterControl.setValue(false);
    this.listQuery.applyFilter(DEFAULT_FILTERS);
  }

  /**
   * Handles page navigation and page size changes from `app-pagination`.
   *
   * @param event - Pagination change event payload.
   * @returns {Promise<void>} Resolves once requested page loads.
   */
  async onPageChange(event: PageChangeEvent): Promise<void> {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /**
   * Retries orchard context resolution and task list loading after a bootstrap failure.
   *
   * @returns {Promise<void>} Resolves once retry completes.
   */
  async onRetryContext(): Promise<void> {
    const current = this.listQuery.current();
    await this.service.retryContext(current?.filter, current?.page);
  }

  /**
   * Retries loading the paginated care task list after an API failure.
   *
   * @returns {Promise<void>} Resolves once reload finishes.
   */
  async onRetryList(): Promise<void> {
    await this.service.load();
  }

  /**
   * Retries loading orchard zones for the zone filter selector.
   *
   * @returns {Promise<void>} Resolves once zone lookup reload settles.
   */
  async onRetryZones(): Promise<void> {
    await this.service.reloadZones();
  }

  /**
   * Retries loading crop seasons for the crop season filter selector.
   *
   * @returns {Promise<void>} Resolves once crop season lookup reload settles.
   */
  async onRetryCropSeasons(): Promise<void> {
    await this.service.reloadAllCropSeasons();
  }

  /** Opens the Create Care Task modal dialog. */
  openCreateModal(): void {
    this.createModalOpen.set(true);
  }

  /**
   * Reports unsaved changes or an active submission in the displayed form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return [this.createComp(), this.timeline()].some((child) => child?.hasUnsavedChanges());
  }

  /**
   * Delegates navigation confirmation to the active draft form.
   * @returns Whether the user may leave the current view.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return (
      [this.createComp(), this.timeline()]
        .find((child) => child?.hasUnsavedChanges())
        ?.confirmDiscardChanges() ?? Promise.resolve(true)
    );
  }

  /** Prompts for discard confirmation if dirty, then closes the Create Care Task modal. */
  async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /** Closes the Create Care Task modal and refreshes the active view (list or timeline). */
  onCareTaskCreated(): void {
    this.createModalOpen.set(false);
    if (this.activeView() === 'timeline') {
      void this.service.loadCareSchedule();
    } else {
      void this.service.load();
    }
  }

  /**
   * Preserves the original action name for linked routine tasks in any status.
   * @param row - Task summary supplied by the server.
   * @returns {string | null} Original name or null when fallback is needed.
   */
  protected linkedActionName(row: CareTaskSummaryDto): string | null {
    return row.taskType === 'RoutineCare' && row.expectedCareId && row.careActionName?.trim()
      ? row.careActionName
      : null;
  }

  /**
   * Formats a backend `YYYY-MM-DD` calendar date string without host timezone shift.
   *
   * @param dateValue - Calendar date string or absent date from `CareTaskSummaryDto`.
   * @returns {string} Formatted `dd/MM/yyyy` string or `'—'`.
   */
  formatDate(dateValue: string | null | undefined): string {
    return formatCareTaskCalendarDate(dateValue);
  }

  /**
   * Resolves status Tag metadata (`labelKey` + PrimeNG `severity`) for a care task row.
   *
   * @param status - Care task status enum string.
   * @returns {{ labelKey: string; severity: string }} Localized label key and severity.
   */
  statusDisplayOf(status: CareTaskStatus) {
    return resolveCareTaskStatusDisplay(status);
  }

  /**
   * Resolves task type Tag metadata (`labelKey` + PrimeNG `severity`) for a care task row.
   *
   * @param taskType - Care task type enum string.
   * @returns {{ labelKey: string; severity: string }} Localized label key and severity.
   */
  typeDisplayOf(taskType: CareTaskType) {
    return resolveCareTaskTypeDisplay(taskType);
  }

  /**
   * Resolves localized execution method translation key for a care task row.
   *
   * @param row - Summary DTO row.
   * @returns {string} Translation key.
   */
  methodLabelOf(row: CareTaskSummaryDto): string {
    return resolveExecutionMethodLabelKey(row.executionMethod);
  }

  /**
   * Resolves localized target scope translation key for a care task row.
   *
   * @param row - Summary DTO row.
   * @returns {string} Translation key.
   */
  targetScopeLabelOf(row: CareTaskSummaryDto): string {
    return resolveTargetScopeLabelKey(row.targetScope);
  }
}
