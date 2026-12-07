import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CareScheduleItemDto } from '@api/models/care-schedule-item-dto';
import { CareScheduleSummaryDto } from '@api/models/care-schedule-summary-dto';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { formatLocalDate, parseLocalDate } from '@shared/utils/calendar-date.util';
import { Button, ButtonDirective } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { merge, startWith, switchMap } from 'rxjs';
import {
  CARE_SCHEDULE_CARE_TYPE_OPTIONS,
  CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS,
  CARE_SCHEDULE_STATUS_OPTIONS,
  CARE_TASK_DATE_BOUNDS,
  CARE_TASK_SKELETON_ROWS,
} from '../constants/care-task.constants';
import {
  CareScheduleCareType,
  CareScheduleFilterState,
  CareScheduleOperationalStateToken,
  CareScheduleStatusToken,
  CareScheduleTimelineViewState,
  CropSeasonLookupOption,
  CropSeasonStageLookupOption,
} from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { CareTaskService } from '../services/care-task.service';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  buildCreateTaskQueryFromExpectedCare,
  formatCareTaskCalendarDate,
  hasActiveCareScheduleFilters,
  isExpectedCareScheduleItem,
  isFromDateOnOrBeforeToDate,
  resolveCareActionLabelKey,
  resolveCareScheduleStatusDisplay,
  resolveCareTaskTypeDisplay,
  resolveOperationalStateDisplay,
} from '../utils/care-task.util';

interface ScheduleFilterOption<T> {
  readonly value: T;
  readonly label: string;
}

const EMPTY_TRANSLATION_MAP: Readonly<Record<string, string>> = {};

/**
 * Consolidated orchard & seasonal care schedule timeline (`UC-051`).
 * Displays 6 operational summary metrics, seasonal plan availability banner,
 * multi-criteria schedule filters, `ExpectedCare` create links, `CareTask` detail links,
 * and dedicated handling for `503 CareSchedule.ConsistentReadUnavailable`.
 */
@Component({
  selector: 'app-care-schedule-timeline',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    ButtonDirective,
    DatePicker,
    Message,
    MultiSelect,
    Select,
    Skeleton,
    Tag,
    AppFormLabelComponent,
    AppPaginationComponent,
    ZoneMapPicker,
  ],
  templateUrl: './care-schedule-timeline.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareScheduleTimeline {
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly service = inject(CareTaskService);

  readonly initialCropSeasonId = input<string | null>(null);
  readonly initialStageId = input<string | null>(null);

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly actionLabelKey = resolveCareActionLabelKey;
  protected readonly skeletonRows = CARE_TASK_SKELETON_ROWS;
  protected readonly dateBounds = CARE_TASK_DATE_BOUNDS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly dateRangeErrorKey = signal<string | null>(null);
  protected readonly selectedSeasonId = signal<string | null>(null);

  private destroyed = false;
  private syncedFilterKey = '';

  private readonly filterTranslations = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() =>
        this.translate.get([
          ...CARE_SCHEDULE_CARE_TYPE_OPTIONS.map((opt) => opt.labelKey),
          ...CARE_SCHEDULE_STATUS_OPTIONS.map((opt) => opt.labelKey),
          ...CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS.map((opt) => opt.labelKey),
        ]),
      ),
    ),
    { initialValue: EMPTY_TRANSLATION_MAP },
  );

  /** Shallow mutable translated care-type options for PrimeNG Select. */
  protected readonly careTypeOptions = computed<ScheduleFilterOption<CareScheduleCareType>[]>(
    () => {
      const labels = this.filterTranslations();
      return CARE_SCHEDULE_CARE_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: labels[opt.labelKey] || opt.labelKey,
      }));
    },
  );

  /** Shallow mutable translated status options for PrimeNG MultiSelect. */
  protected readonly statusOptions = computed<ScheduleFilterOption<CareScheduleStatusToken>[]>(
    () => {
      const labels = this.filterTranslations();
      return CARE_SCHEDULE_STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: labels[opt.labelKey] || opt.labelKey,
      }));
    },
  );

  /** Shallow mutable translated operational-state options for PrimeNG MultiSelect. */
  protected readonly operationalStateOptions = computed<
    ScheduleFilterOption<CareScheduleOperationalStateToken>[]
  >(() => {
    const labels = this.filterTranslations();
    return CARE_SCHEDULE_OPERATIONAL_STATE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: labels[opt.labelKey] || opt.labelKey,
    }));
  });

  /** Shallow mutable orchard zones for timeline filtering. */
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => [
    ...this.service.zones().options,
  ]);

  /** Shallow mutable crop seasons for timeline filtering. */
  protected readonly cropSeasonOptions = computed<CropSeasonLookupOption[]>(() => [
    ...this.service.allCropSeasons().options,
  ]);

  /** Shallow mutable seasonal stages loaded for the chosen crop season filter. */
  protected readonly stageOptions = computed<CropSeasonStageLookupOption[]>(() => [
    ...this.service.scheduleStages(),
  ]);

  /** Reactive filter form mapped cleanly to `CareScheduleFilterState`. */
  protected readonly scheduleForm = new FormGroup({
    cropSeasonId: new FormControl<string | null>(null),
    stageId: new FormControl<string | null>({ value: null, disabled: true }),
    zoneId: new FormControl<string | null>(null),
    careType: new FormControl<CareScheduleCareType | null>(null),
    statuses: new FormControl<CareScheduleStatusToken[]>([], { nonNullable: true }),
    operationalStates: new FormControl<CareScheduleOperationalStateToken[]>([], {
      nonNullable: true,
    }),
    fromDate: new FormControl<Date | null>(null),
    toDate: new FormControl<Date | null>(null),
  });

  /** Reactive zone ID synced from `scheduleForm.controls.zoneId` for companion map picker highlight. */
  protected readonly selectedFilterZoneId = toSignal(
    this.scheduleForm.controls.zoneId.valueChanges,
    {
      initialValue: this.scheduleForm.controls.zoneId.value,
    },
  );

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
   * Handles crop season filter changes, clearing stale stage selection and loading stages for that season.
   *
   * @param seasonId - Selected crop season UUID or null.
   * @returns {Promise<void>} Completes once stage lookup finishes.
   */
  protected async onCropSeasonFilterChange(seasonId: string | null): Promise<void> {
    this.selectedSeasonId.set(seasonId);
    const stageCtrl = this.scheduleForm.controls.stageId;
    stageCtrl.setValue(null, { emitEvent: false });
    if (seasonId) {
      stageCtrl.enable({ emitEvent: false });
    } else {
      stageCtrl.disable({ emitEvent: false });
    }
    await this.service.loadScheduleStages(seasonId);
  }

  /**
   * Clears inline date-range validation errors when `fromDate` or `toDate` becomes valid.
   *
   * @returns {void}
   */
  protected onDateFilterChange(): void {
    if (this.dateRangeErrorKey() !== null) {
      const { fromDate, toDate } = this.scheduleForm.getRawValue();
      if (isFromDateOnOrBeforeToDate(fromDate, toDate)) {
        this.dateRangeErrorKey.set(null);
      }
    }
  }

  /**
   * Updates the timeline zone filter control when a zone is chosen or cleared from the map picker.
   *
   * @param zoneId - Selected zone UUID or null to clear the zone filter.
   */
  protected onZonePickedFromMap(zoneId: string | null): void {
    this.scheduleForm.controls.zoneId.setValue(zoneId);
  }

  /**
   * Validates `fromDate <= toDate` and dispatches updated filters to `CareTaskService.setScheduleFilters`.
   *
   * @returns {Promise<void>} Completes once filtered timeline page 0 loads.
   */
  protected async applyFilters(): Promise<void> {
    const raw = this.scheduleForm.getRawValue();
    if (!isFromDateOnOrBeforeToDate(raw.fromDate, raw.toDate)) {
      this.dateRangeErrorKey.set('Start date must be on or before end date.');
      return;
    }
    this.dateRangeErrorKey.set(null);

    const nextFilters: CareScheduleFilterState = {
      cropSeasonId: raw.cropSeasonId,
      zoneId: raw.zoneId,
      stageId: raw.cropSeasonId ? raw.stageId : null,
      careType: raw.careType,
      statuses: [...raw.statuses],
      operationalStates: [...raw.operationalStates],
      fromDate: formatLocalDate(raw.fromDate),
      toDate: formatLocalDate(raw.toDate),
    };
    this.syncedFilterKey = JSON.stringify(nextFilters);
    await this.service.setScheduleFilters(nextFilters);
  }

  /**
   * Resets all timeline filters to empty defaults and reloads the orchard-wide care schedule (`UC-051`).
   *
   * @returns {Promise<void>} Completes once default schedule page 0 loads.
   */
  protected async resetFilters(): Promise<void> {
    this.dateRangeErrorKey.set(null);
    this.selectedSeasonId.set(null);
    this.scheduleForm.controls.stageId.disable({ emitEvent: false });
    this.scheduleForm.reset({
      cropSeasonId: null,
      stageId: null,
      zoneId: null,
      careType: null,
      statuses: [],
      operationalStates: [],
      fromDate: null,
      toDate: null,
    });
    const cleared: CareScheduleFilterState = {
      cropSeasonId: null,
      zoneId: null,
      stageId: null,
      careType: null,
      statuses: [],
      operationalStates: [],
      fromDate: null,
      toDate: null,
    };
    this.syncedFilterKey = JSON.stringify(cleared);
    await this.service.loadScheduleStages(null);
    await this.service.setScheduleFilters(cleared);
  }

  /**
   * Handles pagination transitions from `app-pagination` for the timeline list.
   *
   * @param event - Pagination change payload (`pageIndex`, `pageSize`).
   * @returns {Promise<void>} Completes once requested page settles.
   */
  protected async onPageChange(event: PageChangeEvent): Promise<void> {
    await this.service.setSchedulePage(event);
  }

  /**
   * Retries orchard context resolution and Care Schedule timeline bootstrap after an error.
   *
   * @returns {Promise<void>} Completes once retry settles.
   */
  protected async onRetryContext(): Promise<void> {
    const seasonId = this.initialCropSeasonId();
    const stageId = seasonId ? this.initialStageId() : null;
    await this.service.retryCareScheduleContext({ cropSeasonId: seasonId, stageId });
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

  /**
   * Builds query params for creating a routine care task from an `ExpectedCare` timeline item.
   *
   * @param item - ExpectedCare timeline entry DTO.
   * @returns {Record<string, string>} Router query params for `/orchard/care-tasks/create`.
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
   * Synchronizes filter form controls from `CareTaskService.scheduleFilters()` without emitting events.
   *
   * @param filters - Service filter state snapshot.
   * @returns {void}
   */
  private syncFormFromFilters(filters: CareScheduleFilterState): void {
    this.selectedSeasonId.set(filters.cropSeasonId);
    const stageCtrl = this.scheduleForm.controls.stageId;
    if (filters.cropSeasonId) {
      stageCtrl.enable({ emitEvent: false });
    } else {
      stageCtrl.disable({ emitEvent: false });
    }
    this.scheduleForm.patchValue(
      {
        cropSeasonId: filters.cropSeasonId,
        stageId: filters.stageId,
        zoneId: filters.zoneId,
        careType: filters.careType,
        statuses: [...filters.statuses],
        operationalStates: [...filters.operationalStates],
        fromDate: parseLocalDate(filters.fromDate),
        toDate: parseLocalDate(filters.toDate),
      },
      { emitEvent: false },
    );
  }
}
