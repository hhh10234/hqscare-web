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
import { Router, RouterLink } from '@angular/router';
import { MapSearchPlantDto } from '@api/models/map-search-plant-dto';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { ROUTES_REGISTRY } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule, MultiSelectPassThrough } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS,
  PLANT_LIMITS,
  PLANT_SKELETON_ROWS,
} from '../constants/plant.constants';
import { PlantingRowLookupOption } from '../models/care-task.model';
import { ZoneLookupOption } from '../models/crop-season.model';
import { PlantFailure, PlantSearchFilter } from '../models/plant.model';
import { OrchardMapDeepLinkService } from '../services/orchard-map-deep-link.service';
import { PlantService } from '../services/plant.service';
import {
  formatPlantZoneRowLabel,
  readOptionalStringField,
  resolvePlantLifecycleDisplay,
} from '../utils/plant.util';
import { formatCalendarDateDisplay } from '../utils/variety-lifecycle.util';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard plants workspace page (`/orchard/plants`).
 * Combines live plant search (`orchardMapSearch` scoped to `Plant`) with `truncatedTypes` alert
 * and a Zone -> Row physical position inspector (`plantPositionsGetPositions`) linking directly
 * into registration (`UC-037`) and position history / replacement (`UC-043`, `UC-040`).
 */
@Component({
  selector: 'app-plant-workspace',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    InputTextModule,
    MessageModule,
    MultiSelectModule,
    SelectModule,
    SkeletonModule,
    TagModule,
    AppFormLabelComponent,
    AppTableComponent,
    AppTableCellDirective,
  ],
  templateUrl: './plant-workspace.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlantWorkspace implements OnInit {
  private readonly router = inject(Router);
  private readonly deepLinkService = inject(OrchardMapDeepLinkService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard context, lookups, and plant search. */
  readonly service = inject(PlantService);
  /** Centralized route paths for plant detail and map workspace positions. */
  readonly registry = ROUTES_REGISTRY;
  /** Fixed skeleton row placeholders shown while orchard bootstrap resolves. */
  readonly skeletonRows = PLANT_SKELETON_ROWS;
  /** Validation limits aligned with backend plant contracts. */
  readonly limits = PLANT_LIMITS;
  /** PassThrough attributes ensuring inner MultiSelect overlay controls carry stable IDs and names. */
  readonly statusMultiSelectPt: MultiSelectPassThrough = {
    pcHeaderCheckbox: {
      input: { id: 'plant-search-statuses-select-all', name: 'plantSearchStatusesSelectAll' },
    },
    pcFilter: {
      root: { id: 'plant-search-statuses-filter', name: 'plantSearchStatusesFilter' },
    },
    pcOptionCheckbox: {
      input: { name: 'plantSearchStatusesOption' },
    },
  };

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private initializedOrchardId: string | null = null;
  private destroyed = false;

  /** Plant search filter form controls mapped to `orchardMapSearch`. */
  readonly searchForm = new FormGroup({
    zoneId: new FormControl<string | null>(null),
    rowId: new FormControl<string | null>({ value: null, disabled: true }),
    lifecycleStatuses: new FormControl<PlantLifecycleStatus[]>([], { nonNullable: true }),
    searchTerm: new FormControl<string>('', { nonNullable: true }),
  });

  readonly searchLoading = signal(false);
  readonly searchItems = signal<readonly MapSearchPlantDto[]>([]);
  readonly searchTruncated = signal(false);
  readonly searchError = signal<PlantFailure | null>(null);
  readonly hasSearched = signal(false);
  readonly activeSearchFilter = signal<PlantSearchFilter>({
    zoneId: null,
    rowId: null,
    lifecycleStatuses: [],
    searchTerm: '',
  });

  readonly searchRowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly searchRowsLoading = signal(false);
  readonly searchRowsFailed = signal(false);

  /** Canonical base routes for plant management child workflows. */
  readonly plantsBaseRoute = ROUTES_REGISTRY.orchardPlants.router;
  readonly mapRoute = ROUTES_REGISTRY.orchardMap.router;

  /** Mutable shallow copy of zone options bound to PrimeNG Select controls. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Lookup map from zone UUID to zone display name for empty-code fallbacks. */
  readonly zoneNameMap = computed<ReadonlyMap<string, string>>(() => {
    const map = new Map<string, string>();
    for (const opt of this.service.zones().options) {
      if (opt.name.trim().length > 0) {
        map.set(opt.id, opt.name.trim());
      }
    }
    return map;
  });

  /** Lookup map from planting row UUID to row display name across loaded row lookup lists. */
  readonly rowNameMap = computed<ReadonlyMap<string, string>>(() => {
    const map = new Map<string, string>();
    for (const opt of [...this.service.rows().options, ...this.searchRowOptions()]) {
      if (opt.name.trim().length > 0) {
        map.set(opt.id, opt.name.trim());
      }
    }
    return map;
  });

  /** Mutable translated lifecycle status filter options for PrimeNG MultiSelect. */
  readonly lifecycleStatusOptions = computed<SelectLabeledOption<PlantLifecycleStatus>[]>(() => {
    this.langTick();
    return PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  /** Localized column definitions for the plant search results table. */
  readonly columns = computed<AppTableColumn<MapSearchPlantDto>[]>(() => {
    this.langTick();
    return [
      {
        kind: 'custom',
        key: 'position',
        name: this.translate.instant('Position'),
      },
      {
        kind: 'custom',
        key: 'variety',
        name: this.translate.instant('Variety'),
      },
      {
        kind: 'custom',
        key: 'plantingDate',
        name: this.translate.instant('Planting date'),
      },
      {
        kind: 'custom',
        key: 'lifecycleStatus',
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

  /** Mutable shallow copy of matched search results passed to `app-table`. */
  readonly searchTableRows = computed<MapSearchPlantDto[]>(() => [...this.searchItems()]);

  /** True when at least one search criterion is currently active. */
  readonly hasActiveSearchCriteria = computed<boolean>(() => {
    const f = this.activeSearchFilter();
    return (
      f.zoneId !== null ||
      f.rowId !== null ||
      f.lifecycleStatuses.length > 0 ||
      f.searchTerm.trim().length > 0
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    effect(() => {
      const state = this.service.orchardState();
      const orchardId = this.service.orchardId();
      if (state !== 'ready' || !orchardId) {
        if (state !== 'ready') {
          this.initializedOrchardId = null;
          untracked(() => {
            this.resetWorkspaceState();
          });
        }
        return;
      }

      if (this.initializedOrchardId !== orchardId && !this.destroyed) {
        this.initializedOrchardId = orchardId;
        untracked(() => {
          this.resetWorkspaceState();
          void this.service.ensureZones();
          void this.executeSearch();
        });
      }
    });
  }

  ngOnInit(): void {
    void this.service.init();
  }

  /**
   * Checks whether this component instance remains mounted for deferred request ownership checks.
   *
   * @returns {boolean} True while component has not been destroyed.
   */
  private isOwned = (): boolean => !this.destroyed;

  /**
   * Resets workspace search state when orchard context changes.
   *
   * @returns {void}
   */
  private resetWorkspaceState(): void {
    this.searchForm.reset({
      zoneId: null,
      rowId: null,
      lifecycleStatuses: [],
      searchTerm: '',
    });
    this.searchForm.controls.rowId.disable({ emitEvent: false });
    this.searchItems.set([]);
    this.searchTruncated.set(false);
    this.searchError.set(null);
    this.hasSearched.set(false);
    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);
  }

  /**
   * Retries resolving orchard owner context after a bootstrap failure.
   *
   * @returns {Promise<void>} Completes once context retry settles.
   */
  async onRetryContext(): Promise<void> {
    await this.service.retryContext();
  }

  /**
   * Retries loading orchard zones after a zone lookup failure.
   *
   * @returns {Promise<void>} Completes once zone lookup retry settles.
   */
  async onRetryZones(): Promise<void> {
    await this.service.reloadZones();
  }

  /**
   * Handles zone selection changes in the plant search filter and reloads dependent planting rows.
   *
   * @param zoneId - Newly selected zone UUID or null.
   * @returns {Promise<void>} Completes once row lookup settles.
   */
  async onSearchZoneChange(zoneId: string | null): Promise<void> {
    this.searchForm.controls.rowId.setValue(null);
    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);
    if (!zoneId) {
      this.searchForm.controls.rowId.disable({ emitEvent: false });
      return;
    }

    this.searchForm.controls.rowId.enable({ emitEvent: false });
    this.searchRowsLoading.set(true);
    const res = await this.service.loadPlantingRows(zoneId, this.isOwned);
    if (!this.isOwned()) {
      return;
    }
    this.searchRowsLoading.set(false);
    if (res.ok) {
      this.searchRowOptions.set([...res.value]);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.searchRowsFailed.set(true);
    }
  }

  /**
   * Submits search filters to `orchardMapSearch` scoped to `Plant` records.
   *
   * @returns {Promise<void>} Completes once search results settle.
   */
  async applySearch(): Promise<void> {
    await this.executeSearch();
  }

  /**
   * Resets all plant search criteria and reloads the unfiltered orchard plant list.
   *
   * @returns {Promise<void>} Completes once reset search finishes.
   */
  async resetSearch(): Promise<void> {
    this.searchForm.reset({
      zoneId: null,
      rowId: null,
      lifecycleStatuses: [],
      searchTerm: '',
    });
    this.searchForm.controls.rowId.disable({ emitEvent: false });
    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);
    await this.executeSearch();
  }

  /**
   * Executes `PlantService.searchPlants` using current normalized search form values.
   *
   * @returns {Promise<void>} Completes once result state updates.
   */
  async executeSearch(): Promise<void> {
    const raw = this.searchForm.getRawValue();
    const filter: PlantSearchFilter = {
      zoneId: raw.zoneId,
      rowId: raw.rowId,
      lifecycleStatuses: [...raw.lifecycleStatuses],
      searchTerm: raw.searchTerm.trim(),
    };

    this.activeSearchFilter.set(filter);
    this.searchLoading.set(true);
    this.searchError.set(null);

    const res = await this.service.searchPlants(filter, this.isOwned);
    if (!this.isOwned()) {
      return;
    }
    this.searchLoading.set(false);
    this.hasSearched.set(true);

    if (res.ok) {
      this.searchItems.set([...res.value.items]);
      this.searchTruncated.set(res.value.truncated);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.searchError.set(res.error);
      this.searchItems.set([]);
      this.searchTruncated.set(false);
    }
  }

  /**
   * Stages a plant registration deep-link intent and navigates to `/orchard/map?mode=positions`.
   *
   * @returns {Promise<void>} Completes once navigation finishes.
   */
  async onOpenRegisterOnMap(): Promise<void> {
    const f = this.searchForm.getRawValue();
    this.deepLinkService.setIntent({
      subView: 'register',
      zoneId: f.zoneId,
      rowId: f.rowId,
    });
    await this.router.navigate([this.mapRoute], {
      queryParams: { mode: 'positions' },
    });
  }

  /**
   * Stages a position history deep-link intent and navigates to `/orchard/map?mode=positions`.
   *
   * @param {string} positionId - Plant position UUID.
   * @param {string | null} [zoneId] - Optional parent zone UUID.
   * @param {string | null} [rowId] - Optional parent planting row UUID.
   * @returns {Promise<void>} Completes once navigation finishes.
   */
  async onOpenPositionHistoryOnMap(
    positionId: string,
    zoneId?: string | null,
    rowId?: string | null,
  ): Promise<void> {
    this.deepLinkService.setIntent({
      subView: 'history',
      zoneId: zoneId ?? null,
      rowId: rowId ?? null,
      positionId,
    });
    await this.router.navigate([this.mapRoute], {
      queryParams: { mode: 'positions' },
    });
  }

  /**
   * Resolves localized lifecycle display label key and tag severity for a plant status.
   *
   * @param status - Plant lifecycle status enum string.
   * @returns {{ labelKey: string; severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast' }} Display tuple.
   */
  lifecycleDisplay(status: PlantLifecycleStatus | string): {
    labelKey: string;
    severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger' | 'contrast';
  } {
    return resolvePlantLifecycleDisplay(status);
  }

  /**
   * Formats a `YYYY-MM-DD` calendar date string for UI presentation.
   *
   * @param value - ISO calendar date string or null/undefined.
   * @returns {string} Formatted date (`DD/MM/YYYY`) or `—`.
   */
  formatDate(value: string | null | undefined): string {
    return formatCalendarDateDisplay(value);
  }

  /**
   * Formats a plant search result's zone and planting row summary, falling back to loaded lookup
   * names or optional DTO name fields when `zoneCode`/`rowCode` are empty.
   *
   * @param row - Plant search row DTO.
   * @returns {string} Formatted `zone / row` label or `''` when unavailable.
   */
  formatRowZoneRow(row: MapSearchPlantDto): string {
    const zoneName =
      readOptionalStringField(row, 'zoneName') || this.zoneNameMap().get(row.zoneId) || '';
    const rowName =
      readOptionalStringField(row, 'rowName') || this.rowNameMap().get(row.rowId) || '';
    return formatPlantZoneRowLabel({
      zoneCode: row.zoneCode,
      rowCode: row.rowCode,
      zoneName,
      rowName,
    });
  }
}
