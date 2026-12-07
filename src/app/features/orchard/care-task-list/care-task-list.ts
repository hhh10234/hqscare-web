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
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CareTaskStatus } from '@api/models/care-task-status';
import { CareTaskSummaryDto } from '@api/models/care-task-summary-dto';
import { CareTaskType } from '@api/models/care-task-type';
import { AuthService } from '@core/auth/auth.service';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isValidUuid } from '@core/routing/utils/route-param.util';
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
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { CareScheduleTimeline } from '../care-schedule-timeline/care-schedule-timeline';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_SKELETON_ROWS,
  CARE_TASK_STATUS_FILTER_OPTIONS,
  CARE_TASK_TYPE_FILTER_OPTIONS,
} from '../constants/care-task.constants';
import {
  CareTaskFilterState,
  CareTaskListViewState,
  CropSeasonLookupOption,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { CareTaskService } from '../services/care-task.service';
import {
  formatCareTaskCalendarDate,
  hasActiveCareTaskFilters,
  isFromDateOnOrBeforeToDate,
  resolveCareActionLabelKey,
  resolveCareTaskStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveExecutionMethodLabelKey,
  resolveTargetScopeLabelKey,
} from '../utils/care-task.util';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard care task schedule list container (`UC-051`).
 * Displays paginated routine and corrective care tasks with status, task type, zone,
 * crop season, execution date range (`fromDate <= toDate`), and overdue-only filters.
 */
@Component({
  selector: 'app-care-task-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    SelectModule,
    SelectButtonModule,
    DatePickerModule,
    CheckboxModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    AppFormLabelComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    CareScheduleTimeline,
    ZoneMapPicker,
  ],
  templateUrl: './care-task-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareTaskList implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service managing paginated care task schedule state and orchard lookups. */
  readonly service = inject(CareTaskService);
  /** Centralized route registry for schedule, create, and detail links. */
  readonly registry = ROUTES_REGISTRY;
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
  private initialCropSeasonId: string | null = null;
  private listInitialized = false;
  private timelineInitialized = false;
  private destroyed = false;

  /** Shallow mutable translated view-mode options for PrimeNG SelectButton (`UC-051`). */
  readonly viewModeOptions = computed<SelectLabeledOption<'list' | 'timeline'>[]>(() => {
    this.langTick();
    return [
      { value: 'list', label: this.translate.instant('Task list') },
      { value: 'timeline', label: this.translate.instant('Schedule timeline') },
    ];
  });

  /** Reactive filter controls mapped cleanly to `CareTaskFilterState`. */
  readonly filterForm = new FormGroup({
    status: new FormControl<CareTaskStatus | null>(null),
    taskType: new FormControl<CareTaskType | null>(null),
    zoneId: new FormControl<string | null>(null),
    cropSeasonId: new FormControl<string | null>(null),
    fromDate: new FormControl<Date | null>(null),
    toDate: new FormControl<Date | null>(null),
    isOverdueOnly: new FormControl<boolean>(false, { nonNullable: true }),
  });

  /** Reactive zone ID synced from `filterForm.controls.zoneId` for companion map picker highlight. */
  readonly selectedFilterZoneId = toSignal(this.filterForm.controls.zoneId.valueChanges, {
    initialValue: this.filterForm.controls.zoneId.value,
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
      return 'loading';
    }
    if (this.service.loadError() !== null) {
      return 'listError';
    }
    if (this.service.items().length === 0) {
      return hasActiveCareTaskFilters(this.service.filters()) ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  /** Shallow mutable translated status options for PrimeNG Select. */
  readonly statusOptions = computed<SelectLabeledOption<CareTaskStatus>[]>(() => {
    this.langTick();
    return CARE_TASK_STATUS_FILTER_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Shallow mutable translated task type options for PrimeNG Select. */
  readonly taskTypeOptions = computed<SelectLabeledOption<CareTaskType>[]>(() => {
    this.langTick();
    return CARE_TASK_TYPE_FILTER_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Shallow mutable zone lookup options for PrimeNG Select. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Shallow mutable crop season lookup options for PrimeNG Select. */
  readonly cropSeasonOptions = computed<CropSeasonLookupOption[]>(() => [
    ...this.service.allCropSeasons().options,
  ]);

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
      const pending = rows.filter((row) => row.status === 'PendingScheduling');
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

  ngOnInit(): void {
    const viewParam = this.route.snapshot.queryParamMap.get('view');
    const rawSeasonParam = this.route.snapshot.queryParamMap.get('cropSeasonId');
    const rawStageParam = this.route.snapshot.queryParamMap.get('stageId');

    const validSeason = isValidUuid(rawSeasonParam) ? rawSeasonParam.trim() : null;
    const validStage = validSeason && isValidUuid(rawStageParam) ? rawStageParam.trim() : null;

    if (viewParam === 'timeline') {
      this.activeView.set('timeline');
      this.viewModeControl.setValue('timeline', { emitEvent: false });
      this.initialTimelineCropSeasonId.set(validSeason);
      this.initialTimelineStageId.set(validStage);
      this.timelineInitialized = true;
      void this.service.initCareSchedule({
        cropSeasonId: validSeason,
        stageId: validStage,
      });
      return;
    }

    this.listInitialized = true;
    if (validSeason) {
      this.initialCropSeasonId = validSeason;
      this.filterForm.controls.cropSeasonId.setValue(validSeason);
      void this.service.init({ cropSeasonId: validSeason });
      return;
    }

    void this.service.init();
  }

  /**
   * Switches between the Care Task List and consolidated Care Schedule Timeline (`UC-051`),
   * updating the `?view=` URL query parameter and lazily initializing the target view.
   *
   * @param nextView - Requested view mode (`'list'` or `'timeline'`).
   * @returns {void}
   */
  onViewModeChange(nextView: 'list' | 'timeline' | null | undefined): void {
    if (!nextView || nextView === this.activeView()) {
      return;
    }

    this.activeView.set(nextView);
    this.viewModeControl.setValue(nextView, { emitEvent: false });

    void this.router.navigate([this.registry.orchardCareTasks.router], {
      queryParams: { view: nextView === 'timeline' ? 'timeline' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    if (nextView === 'timeline' && !this.timelineInitialized) {
      this.timelineInitialized = true;
      const seededSeason = this.initialCropSeasonId ?? this.service.filters().cropSeasonId ?? null;
      const seededStage = seededSeason ? this.initialTimelineStageId() : null;
      this.initialTimelineCropSeasonId.set(seededSeason);
      void this.service.initCareSchedule({
        cropSeasonId: seededSeason,
        stageId: seededStage,
      });
    } else if (nextView === 'list' && !this.listInitialized) {
      this.listInitialized = true;
      const seededSeason = this.initialTimelineCropSeasonId();
      if (seededSeason) {
        this.initialCropSeasonId = seededSeason;
        this.filterForm.controls.cropSeasonId.setValue(seededSeason);
        void this.service.init({ cropSeasonId: seededSeason });
      } else {
        void this.service.init();
      }
    }
  }

  /**
   * Validates the date range and applies active schedule filters to reload page 0.
   *
   * @returns {Promise<void>} Resolves once list refresh settles.
   */
  async applyFilters(): Promise<void> {
    const raw = this.filterForm.getRawValue();
    if (!isFromDateOnOrBeforeToDate(raw.fromDate, raw.toDate)) {
      this.dateRangeErrorKey.set('Start date must be on or before end date.');
      return;
    }

    this.dateRangeErrorKey.set(null);
    const nextFilters: CareTaskFilterState = {
      status: raw.status,
      taskType: raw.taskType,
      zoneId: raw.zoneId,
      cropSeasonId: raw.cropSeasonId,
      fromDate: formatLocalDate(raw.fromDate),
      toDate: formatLocalDate(raw.toDate),
      isOverdueOnly: raw.isOverdueOnly,
    };
    await this.service.setFilters(nextFilters);
  }

  /**
   * Clears any inline date range error message when the user edits `fromDate` or `toDate`.
   *
   * @returns {void}
   */
  onDateFilterChange(): void {
    if (this.dateRangeErrorKey() !== null) {
      const { fromDate, toDate } = this.filterForm.getRawValue();
      if (isFromDateOnOrBeforeToDate(fromDate, toDate)) {
        this.dateRangeErrorKey.set(null);
      }
    }
  }

  /**
   * Updates the zone filter control when a zone is chosen or cleared from the map picker modal.
   *
   * @param zoneId - Selected zone UUID or null to clear the zone filter.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    this.filterForm.controls.zoneId.setValue(zoneId);
  }

  /**
   * Resets all schedule filters back to defaults and reloads the first page.
   *
   * @returns {Promise<void>} Resolves once unfiltered tasks finish loading.
   */
  async resetFilters(): Promise<void> {
    this.dateRangeErrorKey.set(null);
    this.filterForm.reset({
      status: null,
      taskType: null,
      zoneId: null,
      cropSeasonId: null,
      fromDate: null,
      toDate: null,
      isOverdueOnly: false,
    });
    await this.service.setFilters({
      status: null,
      taskType: null,
      zoneId: null,
      cropSeasonId: null,
      fromDate: null,
      toDate: null,
      isOverdueOnly: false,
    });
  }

  /**
   * Handles page navigation and page size changes from `app-pagination`.
   *
   * @param event - Pagination change event payload.
   * @returns {Promise<void>} Resolves once requested page loads.
   */
  async onPageChange(event: PageChangeEvent): Promise<void> {
    await this.service.setPage(event);
  }

  /**
   * Retries orchard context resolution and task list loading after a bootstrap failure.
   *
   * @returns {Promise<void>} Resolves once retry completes.
   */
  async onRetryContext(): Promise<void> {
    if (this.initialCropSeasonId) {
      await this.service.retryContext({ cropSeasonId: this.initialCropSeasonId });
      return;
    }
    await this.service.retryContext();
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
