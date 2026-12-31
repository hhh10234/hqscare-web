import { CropSeasonDetailResponse } from '@api/models/crop-season-detail-response';
import { CropSeasonActions, SeasonIntent } from './components/crop-season-actions';
import {
  injectOrchardListQuery,
  queryId,
  queryOption,
} from '@core/orchard-context/utils/orchard-list-query.util';
import {
  afterRenderEffect,
  ElementRef,
  effect,
  untracked,
  linkedSignal,
  ChangeDetectionStrategy,
  Component,
  Directive,
  computed,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CropSeasonSummaryResponse as CropSeasonSummaryDto } from '@api/models/crop-season-summary-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { HasUnsavedChanges } from '@core/routing/dirty-navigation.guard';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import {
  FilterApplyPayload,
  FilterField,
  FilterLiteralOption,
} from '@shared/components/app-filter/models/filter.model';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { Button, ButtonDirective, ButtonIcon } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { merge, startWith, switchMap } from 'rxjs';
import {
  CROP_SEASON_SKELETON_ROWS,
  CROP_SEASON_STATUS_FILTER_OPTIONS,
} from '@core/crop-seasons/constants/crop-season.constants';
import { CropSeasonCreate } from './components/crop-season-create';
import {
  CropSeasonListViewState,
  ZoneLookupOption,
} from '@core/crop-seasons/models/crop-season.model';
import { CropSeasonListFilter, CropSeasonService } from './services/crop-season.service';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  formatCropSeasonCalendarDate,
  resolveCropSeasonStatusDisplay,
} from '@core/crop-seasons/utils/crop-season.util';

const COLUMN_KEYS = [
  'Season name',
  'Zone',
  'Variety',
  'Status',
  'Start date',
  'End date',
  'Care plan',
  'Actions',
] as const;

const DEFAULT_FILTERS: CropSeasonListFilter = { zoneId: null, varietyId: null, status: null };

/** Keep draft orchard and lookup changes local to the create dialog. */
@Directive({
  selector: '[appSeasonDraftContext]',
  providers: [CropSeasonService],
})
class SeasonDraftContext {}

/**
 * Displays the orchard's crop seasons (`UC-047`) with zone, variety, and status filtering,
 * paginated table rows, care plan/stage indicators, and navigation to creation and details.
 */
@Component({
  selector: 'app-crop-season-list',
  host: { class: 'min-w-0 max-w-full' },
  imports: [
    CropSeasonActions,
    ButtonIcon,
    Tooltip,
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
    AppTableComponent,
    AppTableTextComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    ZoneMapPicker,
    CropSeasonCreate,
    SeasonDraftContext,
  ],
  templateUrl: './crop-season-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonList implements OnInit, HasUnsavedChanges {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  protected readonly service = inject(CropSeasonService);
  private readonly translate = inject(TranslateService);

  protected readonly registry = ROUTE_LINKS;
  protected readonly skeletonRows = CROP_SEASON_SKELETON_ROWS;

  protected readonly filterInitialValues = signal({ ...DEFAULT_FILTERS });
  protected readonly zoneFilterControl = new FormControl<string | null>(null);
  protected readonly selectedFilterZoneId = toSignal(this.zoneFilterControl.valueChanges, {
    initialValue: null,
  });

  protected readonly filterFields = computed<readonly FilterField[]>(() => {
    const options = this.service
      .varieties()
      .options.map(({ id, label }): FilterLiteralOption<string> => ({
        value: id,
        label,
        labelKey: '',
      }));
    const selectedId = this.filterInitialValues().varietyId;
    if (selectedId && !options.some(({ value }) => value === selectedId)) {
      options.push({ value: selectedId, label: selectedId, labelKey: '' });
    }
    return [
      {
        type: 'select',
        key: 'varietyId',
        inputId: 'cs-filter-variety',
        labelKey: 'Filter by variety',
        allLabelKey: 'All varieties',
        options: options,
        searchable: true,
        loading: this.service.varieties().loading,
      },
      {
        type: 'select',
        key: 'status',
        inputId: 'cs-filter-status',
        labelKey: 'Status',
        allLabelKey: 'All statuses',
        options: CROP_SEASON_STATUS_FILTER_OPTIONS,
      },
    ];
  });

  /**
   * Updates the zone filter control when a zone is chosen or cleared via `<app-zone-map-picker>`.
   *
   * @param zoneId - Selected zone UUID or null to clear the filter.
   */
  protected onZonePickedFromMap(zoneId: string | null): void {
    this.zoneFilterControl.setValue(zoneId);
  }

  protected readonly listNameSignal = signal('crop seasons');
  protected readonly createModalOpen = signal(false);
  private readonly actions = viewChild(CropSeasonActions);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly page = computed(() => {
    const actions = this.actions();
    const orchard = this.service.orchardId?.();
    if (
      !actions?.canManage() ||
      !orchard ||
      this.service.loading() ||
      this.service.loadError() ||
      this.service.orchardState() !== 'ready'
    )
      return null;
    return { orchard, rows: this.service.items(), actions };
  });
  protected readonly previews = linkedSignal({
    source: this.page,
    computation: () => new Map<CropSeasonSummaryDto, CropSeasonDetailResponse>(),
  });
  private pump: (() => void) | null = null;

  constructor() {
    effect(() => {
      if (this.service.previewAvailable?.()) untracked(() => this.pump?.());
    });
    afterRenderEffect((cleanup) => {
      const page = this.page();
      if (!page || typeof IntersectionObserver === 'undefined') return;
      const rows = new Map(
        page.rows.filter((row) => page.actions.eligible(row)).map((row) => [row.id, row]),
      );
      const visible = new Set<CropSeasonSummaryDto>();
      const requested = new Set<CropSeasonSummaryDto>();
      /** @returns {boolean} Whether this observer still owns the mounted page. */
      const current = (): boolean => this.pump === drain && this.page() === page;
      /** Starts only visible work and retains occupied slots across page changes. */
      const drain = (): void => {
        if (!current()) return;
        for (const row of visible) {
          if (!this.service.previewAvailable()) break;
          if (!row.id || requested.has(row) || !page.actions.eligible(row)) continue;
          requested.add(row);
          void this.service
            .previewActions(row.id, current)
            .then((item) => {
              if (current() && item && page.actions.rights(row, item)) {
                this.previews.update((previous) => new Map(previous).set(row, item));
              }
            })
            .finally(() => this.pump?.());
        }
      };
      this.pump = drain;
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const row = rows.get(entry.target.getAttribute('data-season-actions') ?? '');
            if (!row) continue;
            if (entry.isIntersecting && entry.intersectionRatio > 0) visible.add(row);
            else visible.delete(row);
          }
          drain();
        },
        { threshold: 0.01 },
      );
      this.host.nativeElement
        .querySelectorAll('[data-season-actions]')
        .forEach((cell) => observer.observe(cell));
      cleanup(() => {
        observer.disconnect();
        this.pump = null;
      });
    });
  }

  /**
   * Rejects actions from a replaced page or an overlapping creation dialog.
   * @param row - Invoking summary.
   * @param intent - Selected operation.
   * @param trigger - Native invoking button.
   */
  protected openAction(
    row: CropSeasonSummaryDto,
    intent: SeasonIntent,
    trigger: EventTarget | null,
  ): void {
    const page = this.page();
    if (!page || !page.rows.includes(row)) return;
    void page.actions.open(
      row,
      intent,
      this.previews().get(row) ?? null,
      trigger,
      () => this.page() === page && !this.createModalOpen(),
    );
  }

  private readonly createComp = viewChild(CropSeasonCreate);

  /** Mutable zone options array compatible with PrimeNG Select `[options]`. */
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => [
    ...this.service.zones().options,
  ]);

  private readonly columnLabels = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...COLUMN_KEYS])),
    ),
    { initialValue: {} },
  );

  /** Table column definitions reactive to active translation updates. */
  protected readonly columns = computed<readonly AppTableColumn<CropSeasonSummaryDto>[]>(() => {
    const labels = this.columnLabels();
    return [
      { kind: 'custom', name: this.labelFor(labels, 'Season name'), key: 'seasonName' },
      { kind: 'custom', name: this.labelFor(labels, 'Zone'), key: 'zoneName' },
      { kind: 'custom', name: this.labelFor(labels, 'Variety'), key: 'varietyName' },
      { kind: 'custom', name: this.labelFor(labels, 'Status'), key: 'status', width: '9rem' },
      { kind: 'custom', name: this.labelFor(labels, 'Start date'), key: 'startDate' },
      { kind: 'custom', name: this.labelFor(labels, 'End date'), key: 'endDate' },
      { kind: 'custom', name: this.labelFor(labels, 'Care plan'), key: 'carePlan' },
      { kind: 'custom', name: this.labelFor(labels, 'Actions'), key: 'actions', width: '15rem' },
    ];
  });

  /** Composite view state balancing orchard bootstrap, errors, active filters, and rows. */
  protected readonly viewState = computed<CropSeasonListViewState>(() => {
    const orchard = this.service.orchardState();
    if (orchard === 'loading' || orchard === 'idle') {
      return 'loading';
    }
    if (orchard === 'noOrchard') {
      return 'noOrchard';
    }
    if (orchard === 'orchardNotFound') {
      return 'orchardNotFound';
    }
    if (orchard === 'error') {
      return 'orchardError';
    }
    if (this.service.loadError() !== null) {
      return 'listError';
    }
    if (this.service.loading() && this.service.items().length === 0) {
      return 'data';
    }
    if (this.service.items().length === 0) {
      const hasFilter =
        this.service.zoneFilter() !== null ||
        this.service.varietyFilter() !== null ||
        this.service.statusFilter() !== null;
      return hasFilter ? 'emptyFiltered' : 'empty';
    }
    return 'data';
  });

  private readonly listQuery = injectOrchardListQuery<CropSeasonListFilter>(
    (params) => ({
      ...(this.service.technical() && queryId(params, 'MemberOrchardId')
        ? { orchardId: queryId(params, 'MemberOrchardId') }
        : {}),
      zoneId: queryId(params, 'ZoneId'),
      varietyId: queryId(params, 'VarietyId'),
      status: queryOption(params, 'Status', ['Active', 'Closed', 'Cancelled']),
    }),
    (filter) => ({
      MemberOrchardId: filter.orchardId ?? null,
      ZoneId: filter.zoneId,
      VarietyId: filter.varietyId,
      Status: filter.status,
    }),
  );

  /**
   * Initializes orchard context, zone/variety lookups, and the initial crop seasons page.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    this.listQuery.watch(({ filter, page }, initial, filterChanged) => {
      if (filterChanged) {
        this.filterInitialValues.set(filter);
        this.zoneFilterControl.setValue(filter.zoneId);
      }
      if (
        initial ||
        (this.service.technical() &&
          (filter.orchardId ?? null) !== (this.service.orchardId?.() ?? null))
      ) {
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
   * Computes a stable unique row key for shared table rendering.
   *
   * @param row - Crop season summary DTO.
   * @returns {string} Crop season UUID or fallback label.
   */
  protected readonly rowKeyFn = (row: CropSeasonSummaryDto): string =>
    row.id ?? `${row.zoneId ?? ''}-${row.seasonName ?? ''}`;

  /**
   * Formats a backend `YYYY-MM-DD` calendar date string without timezone shifts.
   *
   * @param dateStr - Backend calendar date string.
   * @returns {string} Formatted `dd/MM/yyyy` text or `'—'`.
   */
  protected formatCalendarDate(dateStr: string | null | undefined): string {
    return formatCropSeasonCalendarDate(dateStr);
  }

  /**
   * Resolves localized label key and PrimeNG Tag severity for a crop season status.
   *
   * @param status - Raw crop season status string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Tag display props.
   */
  protected statusTag(status: string | null | undefined) {
    return resolveCropSeasonStatusDisplay(status);
  }

  /**
   * Builds the internal detail URL for a crop season row when its ID is a valid UUID.
   *
   * @param id - Candidate crop season UUID.
   * @returns {string | null} Detail route path or null if invalid.
   */
  protected detailRoute(id: string | null | undefined): string | null {
    if (!id || !isRecordId(id)) {
      return null;
    }
    return this.registry.orchardCropSeasonDetail.router.replace(':id', encodeURIComponent(id));
  }

  /**
   * Applies zone, variety, and status filters to the crop seasons query.
   * @param event - Values submitted by the shared filter.
   */
  protected onFilterApply({ values }: FilterApplyPayload): void {
    this.listQuery.applyFilter({
      orchardId: this.service.technical() ? this.service.orchardId?.() : null,
      zoneId: this.zoneFilterControl.value,
      varietyId: typeof values['varietyId'] === 'string' ? values['varietyId'] : null,
      status:
        CROP_SEASON_STATUS_FILTER_OPTIONS.find(({ value }) => value === values['status'])?.value ??
        null,
    });
  }

  /** Changes list scope and clears filters belonging to the previous orchard.
   * @param id The selected orchard, or empty for the cooperative overview.
   */
  protected filterOrchard(id: string): void {
    this.listQuery.applyFilter({ ...DEFAULT_FILTERS, orchardId: id || null });
  }

  /**
   * Resets all filter controls and reloads the unfiltered crop seasons list.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.filterInitialValues.set({ ...DEFAULT_FILTERS });
    this.zoneFilterControl.setValue(null);
    this.listQuery.applyFilter(DEFAULT_FILTERS);
  }

  /**
   * Forwards shared pagination updates to the service.
   *
   * @param event - Pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    this.listQuery.selectPage(event, this.service.pageSize());
  }

  /**
   * Retries orchard context initialization after a bootstrap error.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    const current = this.listQuery.current();
    void this.service.retryContext(current?.filter, current?.page);
  }

  /**
   * Retries loading the paginated crop seasons list following an API error.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
    void this.service.load();
  }

  /** Opens the Create Crop Season modal dialog. */
  protected openCreateModal(): void {
    this.createModalOpen.set(true);
  }

  /**
   * Reports unsaved changes or an active submission in the displayed form.
   * @returns Whether router deactivation needs to be checked.
   */
  hasUnsavedChanges(): boolean {
    return !!this.actions()?.hasUnsavedChanges() || !!this.createComp()?.hasUnsavedChanges();
  }

  /**
   * Delegates navigation confirmation to the active draft form.
   * @returns Whether the user may leave the current view.
   */
  confirmDiscardChanges(): Promise<boolean> {
    if (this.actions()?.hasUnsavedChanges()) return Promise.resolve(false);
    return this.hasUnsavedChanges()
      ? (this.createComp()?.confirmDiscardChanges() ?? Promise.resolve(true))
      : Promise.resolve(true);
  }

  /** Prompts for discard confirmation if dirty, then closes the Create Crop Season modal. */
  protected async requestCloseCreateModal(): Promise<void> {
    const comp = this.createComp();
    if (comp && comp.hasUnsavedChanges() && !(await comp.confirmDiscardChanges())) {
      return;
    }
    this.createModalOpen.set(false);
  }

  /** Closes the Create Crop Season modal and reloads the crop seasons list. */
  protected onSeasonCreated(): void {
    this.createModalOpen.set(false);
    void this.service.load();
  }

  /**
   * Retries loading orchard zones for the zone filter dropdown.
   *
   * @returns {void}
   */
  protected onRetryZones(): void {
    void this.service.reloadZones();
  }

  /**
   * Retries loading active varieties for the variety filter dropdown.
   *
   * @returns {void}
   */
  protected onRetryVarieties(): void {
    void this.service.reloadVarieties();
  }

  /**
   * Safely extracts a translated label from a dictionary object with English key fallback.
   *
   * @param labels - Emitted translation dictionary.
   * @param key - English translation key.
   * @returns {string} Localized label text.
   */
  private labelFor(labels: unknown, key: string): string {
    if (typeof labels === 'object' && labels !== null && !Array.isArray(labels)) {
      const value = Object.getOwnPropertyDescriptor(labels, key)?.value;
      if (typeof value === 'string') {
        return value;
      }
    }
    return key;
  }
}
