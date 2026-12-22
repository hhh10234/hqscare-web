import {
  injectOrchardListQuery,
  queryDateRange,
  queryId,
  queryOption,
} from '@core/orchard-context/utils/orchard-list-query.util';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CareScheduleItemResponse as CareScheduleItemDto } from '@api/models/care-schedule-item-response';
import { CareScheduleSummaryResponse as CareScheduleSummaryDto } from '@api/models/care-schedule-summary-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { TranslatePipe } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterChangePayload,
  FilterField,
  FilterLiteralOption,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { formatLocalDate } from '@shared/utils/calendar-date.util';
import { Button, ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { CareTaskCreate } from './care-task-create';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import {
  CARE_SCHEDULE_CARE_TYPE_OPTIONS,
  CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS,
  CARE_SCHEDULE_STATUS_OPTIONS,
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_SKELETON_ROWS,
} from '@core/care-tasks/constants/care-task.constants';
import {
  CareScheduleFilterState,
  CareScheduleTimelineViewState,
} from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { CareTaskService } from '../services/care-task.service';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  buildCreateTaskQueryFromExpectedCare,
  formatCareTaskCalendarDate,
  hasActiveCareScheduleFilters,
  isExpectedCareScheduleItem,
  resolveCareActionLabelKey,
  resolveCareScheduleStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveOperationalStateDisplay,
} from '@core/care-tasks/utils/care-task.util';

const DEFAULT_FILTERS: CareScheduleFilterState = {
  cropSeasonId: null,
  zoneId: null,
  stageId: null,
  careType: null,
  statuses: [],
  operationalStates: [],
  fromDate: null,
  toDate: null,
};

/**
 * Consolidated orchard & seasonal care schedule timeline (`UC-051`).
 * Displays 6 operational summary metrics, seasonal plan availability banner,
 * multi-criteria schedule filters, `ExpectedCare` create links, `CareTask` detail links,
 * and dedicated handling for `503 CareSchedule.ConsistentReadUnavailable`.
 */
@Component({
  selector: 'app-care-schedule-timeline',
  imports: [
    AppFilterComponent,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    Dialog,
    ModalFocus,
    Message,
    Select,
    Skeleton,
    Tag,
    AppPaginationComponent,
    CareTaskCreate,
    ZoneMapPicker,
  ],
  templateUrl: './care-schedule-timeline.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareScheduleTimeline implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly destroyRef = inject(DestroyRef);
  protected readonly service = inject(CareTaskService);

  readonly urlManaged = input(false);
  readonly initialCropSeasonId = input<string | null>(null);
  readonly initialStageId = input<string | null>(null);

  protected readonly registry = ROUTE_LINKS;
  protected readonly actionLabelKey = resolveCareActionLabelKey;
  protected readonly skeletonRows = CARE_TASK_SKELETON_ROWS;
  protected readonly dateBounds = CARE_TASK_DATE_BOUNDS;

  protected readonly dateRangeErrorKey = signal<string | null>(null);
  protected readonly selectedSeasonId = signal<string | null>(null);

  private destroyed = false;
  private syncedFilterKey = '';

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });
  private readonly filterPanel = viewChild(AppFilterComponent);
  protected readonly zoneFilterControl = new FormControl<string | null>(null);
  protected readonly selectedFilterZoneId = toSignal(this.zoneFilterControl.valueChanges, {
    initialValue: null,
  });
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => [
    ...this.service.zones().options,
  ]);

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const initial = this.filterInitialValues();
    const selectedSeasonId = this.selectedSeasonId();
    const seasons = this.lookupOptions(this.service.allCropSeasons().options, initial.cropSeasonId);
    const stages = selectedSeasonId
      ? this.lookupOptions(
          this.service.scheduleStages(),
          selectedSeasonId === initial.cropSeasonId ? initial.stageId : null,
        )
      : [];
    return [
      {
        type: 'select',
        key: 'cropSeasonId',
        inputId: 'schedule-filter-season',
        labelKey: 'Crop season',
        allLabelKey: 'All crop seasons',
        options: seasons,
        loading: this.service.allCropSeasons().loading,
        searchable: true,
      },
      {
        type: 'select',
        key: 'stageId',
        inputId: 'schedule-filter-stage',
        labelKey: 'Crop season stage',
        allLabelKey: 'All seasonal stages',
        options: stages,
        loading: this.service.scheduleStagesLoading(),
        disabled: !selectedSeasonId,
        placeholderKey: selectedSeasonId ? 'All seasonal stages' : 'Select a crop season first',
      },
      {
        type: 'select',
        key: 'careType',
        inputId: 'schedule-filter-care-type',
        labelKey: 'Care type',
        allLabelKey: 'All care types',
        options: CARE_SCHEDULE_CARE_TYPE_OPTIONS,
      },
      {
        type: 'multi-select',
        key: 'statuses',
        inputId: 'schedule-filter-statuses',
        labelKey: 'Status',
        placeholderKey: 'All statuses',
        options: CARE_SCHEDULE_STATUS_OPTIONS,
      },
      {
        type: 'multi-select',
        key: 'operationalStates',
        inputId: 'schedule-filter-op-states',
        labelKey: 'Operational state',
        placeholderKey: 'All operational states',
        options: CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS,
      },
      {
        type: 'date',
        key: 'fromDate',
        inputId: 'schedule-filter-from',
        labelKey: 'From date',
        placeholderKey: 'Select start date',
        minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
        maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
      },
      {
        type: 'date',
        key: 'toDate',
        inputId: 'schedule-filter-to',
        labelKey: 'To date',
        placeholderKey: 'Select end date',
        minDate: formatLocalDate(this.dateBounds.min) ?? undefined,
        maxDate: formatLocalDate(this.dateBounds.max) ?? undefined,
      },
    ];
  });

  /** Composite view state including dedicated `'consistentReadUnavailable'` for HTTP 503. */
  protected readonly viewState = computed<CareScheduleTimelineViewState>(() => {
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

    const scheduleErr = this.service.scheduleError();
    if (scheduleErr?.kind === 'consistentReadUnavailable') {
      return 'consistentReadUnavailable';
    }
    const data = this.service.scheduleData();
    if (this.service.scheduleLoading() && data === null) {
      return 'loading';
    }
    if (scheduleErr !== null) {
      return 'scheduleError';
    }
    if (data === null) {
      return 'loading';
    }
    const items = data.pagedTimeline?.items ?? [];
    if (items.length === 0) {
      return hasActiveCareScheduleFilters(this.service.scheduleFilters())
        ? 'emptyFiltered'
        : 'empty';
    }
    return 'data';
  });

  /** True when active schedule filters exclude all items so reset guidance displays. */
  protected readonly hasActiveFilters = computed<boolean>(() =>
    hasActiveCareScheduleFilters(this.service.scheduleFilters()),
  );

  /** Normalized summary metrics extracted from `CareScheduleResponseDto.summaryMetrics`. */
  protected readonly summaryMetrics = computed<CareScheduleSummaryDto>(() => {
    return (
      this.service.scheduleData()?.summaryMetrics ?? {
        totalItems: 0,
        overdueCount: 0,
        dueCount: 0,
        waitingVerificationCount: 0,
        completedVerifiedCount: 0,
        plannedCount: 0,
      }
    );
  });

  /** Current page items from `CareScheduleResponseDto.pagedTimeline.items`. */
  protected readonly timelineItems = computed<readonly CareScheduleItemDto[]>(
    () => this.service.scheduleData()?.pagedTimeline?.items ?? [],
  );

  /** Total matching timeline record count from backend pagination metadata. */
  protected readonly totalItemsCount = computed<number>(
    () => this.service.scheduleData()?.pagedTimeline?.metadata?.totalCount ?? 0,
  );

  private readonly listQuery = injectOrchardListQuery<CareScheduleFilterState>(
    (params) => {
      const cropSeasonId = params.has('TimelineCropSeasonId')
        ? queryId(params, 'TimelineCropSeasonId')
        : queryId(params, 'cropSeasonId');
      const stageKey = params.has('TimelineStageId') ? 'TimelineStageId' : 'stageId';
      return {
        cropSeasonId,
        stageId: cropSeasonId ? queryId(params, stageKey) : null,
        zoneId: queryId(params, 'TimelineZoneId'),
        careType: queryOption(
          params,
          'TimelineCareType',
          CARE_SCHEDULE_CARE_TYPE_OPTIONS.map((opt) => opt.value),
        ),
        statuses: CARE_SCHEDULE_STATUS_OPTIONS.map((opt) => opt.value).filter((value) =>
          params.getAll('TimelineStatus').includes(value),
        ),
        operationalStates: CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS.map((opt) => opt.value).filter(
          (value) => params.getAll('TimelineOperationalState').includes(value),
        ),
        ...queryDateRange(params, 'TimelineFromDate', 'TimelineToDate'),
      };
    },
    (filter) => ({
      TimelineCropSeasonId: filter.cropSeasonId ?? '',
      TimelineStageId: filter.stageId ?? '',
      TimelineZoneId: filter.zoneId,
      TimelineCareType: filter.careType,
      TimelineStatus: filter.statuses.length ? filter.statuses : null,
      TimelineOperationalState: filter.operationalStates.length ? filter.operationalStates : null,
      TimelineFromDate: filter.fromDate,
      TimelineToDate: filter.toDate,
    }),
    'Timeline',
  );

  ngOnInit(): void {
    if (!this.urlManaged()) return;
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (initial) {
        void this.service.initCareSchedule(filter, page);
      } else if (filterChanged) {
        this.dateRangeErrorKey.set(null);
        if (this.selectedSeasonId() !== filter.cropSeasonId)
          void this.service.loadScheduleStages(filter.cropSeasonId);
        void this.service.setScheduleFilters(filter, page);
      } else {
        void this.service.setSchedulePage(page);
      }
    });
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    effect(() => {
      const filters = this.service.scheduleFilters();
      const key = JSON.stringify(filters);
      untracked(() => {
        if (this.destroyed || key === this.syncedFilterKey) {
          return;
        }
        this.syncedFilterKey = key;
        this.syncFormFromFilters(filters);
      });
    });
  }

  /**
   * Clears the previous stage and loads stages as soon as the draft season changes.
   * @param event - Current draft values and shared form interaction state.
   */
  protected onFilterDraftChange({ values, dirty }: FilterChangePayload): void {
    if (!dirty) return;
    const seasonId = typeof values['cropSeasonId'] === 'string' ? values['cropSeasonId'] : null;
    if (seasonId !== this.selectedSeasonId()) {
      this.selectedSeasonId.set(seasonId);
      this.filterPanel()?.form.controls['stageId']?.setValue(null, { emitEvent: false });
      void this.service.loadScheduleStages(seasonId);
    }

    const { fromDate, toDate } = values;
    if (typeof fromDate !== 'string' || typeof toDate !== 'string' || fromDate <= toDate) {
      this.dateRangeErrorKey.set(null);
    }
  }

  /**
   * Updates the timeline zone filter control when a zone is chosen or cleared from the map picker.
   * @param zoneId - Selected zone UUID or null to clear the zone filter.
   */
  protected onZonePickedFromMap(zoneId: string | null): void {
    this.zoneFilterControl.setValue(zoneId);
  }

  /**
   * Validates the date range and applies the draft to the timeline.
   * @param event - Values submitted by the shared filter.
   * @returns {Promise<void>} Completes once the timeline query is dispatched.
   */
  protected async applyFilters({ values }: FilterApplyPayload): Promise<void> {
    const fromDate = typeof values['fromDate'] === 'string' ? values['fromDate'] : null;
    const toDate = typeof values['toDate'] === 'string' ? values['toDate'] : null;
    if (fromDate && toDate && fromDate > toDate) {
      this.dateRangeErrorKey.set('Start date must be on or before end date.');
      return;
    }
    this.dateRangeErrorKey.set(null);

    const cropSeasonId = typeof values['cropSeasonId'] === 'string' ? values['cropSeasonId'] : null;
    const { statuses, operationalStates } = values;
    const nextFilters: CareScheduleFilterState = {
      cropSeasonId,
      zoneId: this.zoneFilterControl.value,
      stageId: cropSeasonId && typeof values['stageId'] === 'string' ? values['stageId'] : null,
      careType:
        CARE_SCHEDULE_CARE_TYPE_OPTIONS.find(({ value }) => value === values['careType'])?.value ??
        null,
      statuses: Array.isArray(statuses)
        ? statuses.flatMap((selected) => {
            const option = CARE_SCHEDULE_STATUS_OPTIONS.find(({ value }) => value === selected);
            return option ? [option.value] : [];
          })
        : [],
      operationalStates: Array.isArray(operationalStates)
        ? operationalStates.flatMap((selected) => {
            const option = CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS.find(
              ({ value }) => value === selected,
            );
            return option ? [option.value] : [];
          })
        : [],
      fromDate,
      toDate,
    };
    this.syncedFilterKey = JSON.stringify(nextFilters);
    if (this.urlManaged()) this.listQuery.applyFilter(nextFilters);
    else await this.service.setScheduleFilters(nextFilters);
  }

  /**
   * Resets all timeline filters to empty defaults and reloads the orchard-wide care schedule (`UC-051`).
   *
   * @returns {Promise<void>} Completes once default schedule page 0 loads.
   */
  protected async resetFilters(): Promise<void> {
    this.dateRangeErrorKey.set(null);
    const cleared = { ...DEFAULT_FILTERS };
    this.syncFormFromFilters(cleared);
    this.syncedFilterKey = JSON.stringify(cleared);
    await this.service.loadScheduleStages(null);
    if (this.urlManaged()) this.listQuery.applyFilter(cleared);
    else await this.service.setScheduleFilters(cleared);
  }

  /**
   * Handles pagination transitions from `app-pagination` for the timeline list.
   *
   * @param event - Pagination change payload (`pageIndex`, `pageSize`).
   * @returns {Promise<void>} Completes once requested page settles.
   */
  protected async onPageChange(event: PageChangeEvent): Promise<void> {
    if (this.urlManaged()) this.listQuery.selectPage(event, this.service.schedulePageSize());
    else await this.service.setSchedulePage(event);
  }

  /**
   * Retries orchard context resolution and Care Schedule timeline bootstrap after an error.
   *
   * @returns {Promise<void>} Completes once retry settles.
   */
  protected async onRetryContext(): Promise<void> {
    const current = this.listQuery.current();
    const seasonId = this.initialCropSeasonId();
    const stageId = seasonId ? this.initialStageId() : null;
    await this.service.retryCareScheduleContext(
      current?.filter ?? { cropSeasonId: seasonId, stageId },
      current?.page,
    );
  }

  /**
   * Retries loading the Care Schedule timeline after HTTP `503 ConsistentReadUnavailable` or general errors.
   *
   * @returns {Promise<void>} Completes once timeline reload settles.
   */
  protected async onRetrySchedule(): Promise<void> {
    await this.service.loadCareSchedule();
  }

  /**
   * Formats a backend `YYYY-MM-DD` calendar date string without timezone shift.
   *
   * @param dateValue - Calendar date string or null/undefined.
   * @returns {string} Formatted `dd/MM/yyyy` string or `'—'`.
   */
  protected formatDate(dateValue: string | null | undefined): string {
    return formatCareTaskCalendarDate(dateValue);
  }

  /**
   * Determines whether a timeline row is an uninstantiated `ExpectedCare` entry (`UC-051`).
   *
   * @param item - Timeline item DTO.
   * @returns {boolean} True when row should offer task creation instead of detail navigation.
   */
  protected isExpectedCare(item: CareScheduleItemDto): boolean {
    return isExpectedCareScheduleItem(item);
  }

  /**
   * Resolves a localized type badge key for an `ExpectedCare` milestone or `CareTask` entry.
   *
   * @param item - Timeline item DTO.
   * @returns {string} Localized translation key (`Expected milestone`, `Routine care`, `Corrective care`, or `Care task`).
   */
  protected itemKindLabelKey(item: CareScheduleItemDto): string {
    if (isExpectedCareScheduleItem(item)) {
      return 'Expected milestone';
    }
    if (item.taskType === 'RoutineCare' || item.taskType === 'Corrective') {
      return resolveCareTaskTypeDisplay(item.taskType).labelKey;
    }
    return 'Care task';
  }

  protected readonly scheduleModalParams = signal<Readonly<Record<string, string>> | null>(null);
  private readonly createComp = viewChild(CareTaskCreate);

  /** Opens the Create Care Task modal prefilled from an ExpectedCare milestone item. */
  protected openScheduleTaskModal(item: CareScheduleItemDto): void {
    this.scheduleModalParams.set(this.createTaskQueryParams(item));
  }

  /**
   * Reports unsaved changes or an active submission in the displayed form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return this.scheduleModalParams() !== null && (this.createComp()?.hasUnsavedChanges() ?? false);
  }

  /**
   * Delegates navigation confirmation to the active draft form.
   * @returns Whether the user may leave the current view.
   */
  confirmDiscardChanges(): Promise<boolean> {
    return this.hasUnsavedChanges()
      ? (this.createComp()?.confirmDiscardChanges() ?? Promise.resolve(true))
      : Promise.resolve(true);
  }

  /**
   * Checks the draft before closing the scheduled task modal.
   * @returns Whether the form was closed.
   */
  async requestCloseScheduleModal(): Promise<boolean> {
    if (!(await this.confirmDiscardChanges())) {
      return false;
    }
    this.scheduleModalParams.set(null);
    return true;
  }

  /** Closes the scheduled task modal and refreshes the Care Schedule timeline. */
  protected onTaskScheduled(): void {
    this.scheduleModalParams.set(null);
    void this.service.loadCareSchedule();
  }

  /**
   * Builds the task form prefill for a routine care milestone.
   * @param item - Expected care timeline entry.
   * @returns The existing season, stage and expected care identifiers.
   */
  protected createTaskQueryParams(item: CareScheduleItemDto): Record<string, string> {
    return buildCreateTaskQueryFromExpectedCare(item);
  }

  /**
   * Resolves localized status Tag metadata for a timeline item.
   *
   * @param status - Raw timeline item status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Tag display props.
   */
  protected statusDisplayOf(status: string | null | undefined) {
    return resolveCareScheduleStatusDisplay(status);
  }

  /**
   * Resolves localized operational state Tag metadata for a timeline item.
   *
   * @param state - Raw operational state (`WaitingVerification | Overdue | Due | Normal`).
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Tag display props.
   */
  protected operationalDisplayOf(state: string | null | undefined) {
    return resolveOperationalStateDisplay(state);
  }

  /**
   * Restores the shared and map filter controls to the committed timeline query.
   * @param filters - Current service filters.
   */
  private syncFormFromFilters(filters: CareScheduleFilterState): void {
    this.selectedSeasonId.set(filters.cropSeasonId);
    this.filterInitialValues.set(filters);
    this.zoneFilterControl.setValue(filters.zoneId);
  }

  /**
   * Maps loaded options and retains a deep-linked value while its lookup is unavailable.
   * @param lookup - Loaded season or stage options.
   * @param currentId - Committed record ID.
   * @returns {FilterLiteralOption<string>[]} Available options and the committed selection.
   */
  private lookupOptions(
    lookup: readonly { id: string; label: string }[],
    currentId: string | null,
  ): FilterLiteralOption<string>[] {
    const options = lookup.map(({ id, label }): FilterLiteralOption<string> => ({
      value: id,
      label,
      labelKey: '',
    }));
    if (currentId && !options.some(({ value }) => value === currentId)) {
      options.push({ value: currentId, label: currentId, labelKey: '' });
    }
    return options;
  }
}
