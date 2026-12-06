import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CropSeasonStatus } from '@api/models/crop-season-status';
import { CropSeasonSummaryDto } from '@api/models/crop-season-summary-dto';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppPaginationComponent } from '@shared/components/app-pagination/app-pagination';
import { PageChangeEvent } from '@shared/components/app-pagination/models/pagination.model';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { merge, startWith, switchMap } from 'rxjs';
import {
  CROP_SEASON_SKELETON_ROWS,
  CROP_SEASON_STATUS_FILTER_OPTIONS,
} from '../constants/crop-season.constants';
import { CropSeasonListViewState, ZoneLookupOption } from '../models/crop-season.model';
import { VarietyLookupOption } from '../models/variety-lifecycle.model';
import { CropSeasonService } from '../services/crop-season.service';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import {
  formatCropSeasonCalendarDate,
  resolveCropSeasonStatusDisplay,
} from '../utils/crop-season.util';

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

const STATUS_LABEL_KEYS = ['Season in progress', 'Season ended'] as const;

/**
 * Displays the orchard's crop seasons (`UC-047`) with zone, variety, and status filtering,
 * paginated table rows, care plan/stage indicators, and navigation to creation and details.
 */
@Component({
  selector: 'app-crop-season-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    Button,
    Message,
    Select,
    Skeleton,
    Tag,
    AppFormLabelComponent,
    AppTableComponent,
    AppTableCellDirective,
    AppPaginationComponent,
    ZoneMapPicker,
  ],
  templateUrl: './crop-season-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CropSeasonList implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly service = inject(CropSeasonService);
  private readonly translate = inject(TranslateService);

  protected readonly registry = ROUTES_REGISTRY;
  protected readonly skeletonRows = CROP_SEASON_SKELETON_ROWS;
  protected readonly traceIdKey = 'Trace ID: {{traceId}}';

  protected readonly filterForm = this.fb.group({
    zoneId: new FormControl<string | null>(null),
    varietyId: new FormControl<string | null>(null),
    status: new FormControl<CropSeasonStatus | null>(null),
  });

  /** Reactive zone ID synced from `filterForm.controls.zoneId` for companion map picker highlight. */
  protected readonly selectedFilterZoneId = toSignal(this.filterForm.controls.zoneId.valueChanges, {
    initialValue: this.filterForm.controls.zoneId.value,
  });

  /**
   * Updates the zone filter control when a zone is chosen or cleared via `<app-zone-map-picker>`.
   *
   * @param zoneId - Selected zone UUID or null to clear the filter.
   */
  protected onZonePickedFromMap(zoneId: string | null): void {
    this.filterForm.controls.zoneId.setValue(zoneId);
  }

  protected readonly listNameSignal = signal('crop seasons');

  /** Mutable zone options array compatible with PrimeNG Select `[options]`. */
  protected readonly zoneOptions = computed<ZoneLookupOption[]>(() => [
    ...this.service.zones().options,
  ]);

  /** Mutable variety options array compatible with PrimeNG Select `[options]`. */
  protected readonly varietyOptions = computed<VarietyLookupOption[]>(() => [
    ...this.service.varieties().options,
  ]);

  private readonly statusLabelDict = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      startWith(null),
      switchMap(() => this.translate.get([...STATUS_LABEL_KEYS])),
    ),
    { initialValue: {} },
  );

  /** Localized status filter options reactive to active translation updates. */
  protected readonly statusFilterOptions = computed<
    { readonly value: 'Active' | 'Closed'; readonly label: string }[]
  >(() => {
    const labels = this.statusLabelDict();
    return CROP_SEASON_STATUS_FILTER_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.labelFor(labels, opt.labelKey),
    }));
  });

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
      { kind: 'custom', name: this.labelFor(labels, 'Status'), key: 'status' },
      { kind: 'custom', name: this.labelFor(labels, 'Start date'), key: 'startDate' },
      { kind: 'custom', name: this.labelFor(labels, 'End date'), key: 'endDate' },
      { kind: 'custom', name: this.labelFor(labels, 'Care plan'), key: 'carePlan' },
      { kind: 'custom', name: this.labelFor(labels, 'Actions'), key: 'actions', align: 'end' },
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
      return 'loading';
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

  /**
   * Initializes orchard context, zone/variety lookups, and the initial crop seasons page.
   *
   * @returns {void}
   */
  ngOnInit(): void {
    void this.service.init();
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
   *
   * @returns {void}
   */
  protected onFilterApply(): void {
    const raw = this.filterForm.getRawValue();
    void this.service.setFilters({
      zoneId: raw.zoneId,
      varietyId: raw.varietyId,
      status: raw.status,
    });
  }

  /**
   * Resets all filter controls and reloads the unfiltered crop seasons list.
   *
   * @returns {void}
   */
  protected onFilterReset(): void {
    this.filterForm.reset({ zoneId: null, varietyId: null, status: null });
    void this.service.setFilters({ zoneId: null, varietyId: null, status: null });
  }

  /**
   * Forwards shared pagination updates to the service.
   *
   * @param event - Pagination change event.
   * @returns {void}
   */
  protected onPageChange(event: PageChangeEvent): void {
    void this.service.setPage(event);
  }

  /**
   * Retries orchard context initialization after a bootstrap error.
   *
   * @returns {void}
   */
  protected onRetryContext(): void {
    void this.service.retryContext();
  }

  /**
   * Retries loading the paginated crop seasons list following an API error.
   *
   * @returns {void}
   */
  protected onRetryLoad(): void {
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
