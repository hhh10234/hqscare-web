import { DOCUMENT } from '@angular/common';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MapSearchPlantResponse as MapSearchPlantDto } from '@api/models/map-search-plant-response';
import { MapSearchPositionResponse as MapSearchPositionDto } from '@api/models/map-search-position-response';
import { MapSearchResultResponse as MapSearchResultDto } from '@api/models/map-search-result-response';
import { MapSearchRowResponse as MapSearchRowDto } from '@api/models/map-search-row-response';
import { MapSearchZoneResponse as MapSearchZoneDto } from '@api/models/map-search-zone-response';
import { OrchardObjectType } from '@api/models/orchard-object-type';
import { OrchardSpatialSummaryResponse as OrchardSpatialSummaryDto } from '@api/models/orchard-spatial-summary-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { SpatialLocateCriteriaResponse as SpatialLocateCriteriaDto } from '@api/models/spatial-locate-criteria-response';
import { ZoneResponse as ZoneDto } from '@api/models/zone-response';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';
import { ModalFocus } from '@shared/directives/modal-focus/modal-focus';
import { OverlayOptions } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule, MultiSelectPassThrough } from 'primeng/multiselect';
import { Select, SelectModule, SelectPassThrough } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS,
  PLANT_LIMITS,
} from '@app/features/orchard-management/plants/constants/plant.constants';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { Position2D } from '../models/orchard-geo.model';
import {
  OrchardMapObjectSearchFilter,
  SpatialExplorerFailure,
  SpatialExplorerTab,
  SpatialMapTargetEvent,
  SpatialSummaryFilter,
} from '../models/orchard-spatial-explorer.model';
import {
  FruitTypeLookupOption,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { OrchardSpatialExplorerService } from '../services/orchard-spatial-explorer.service';
import {
  extractLineStringPoints,
  extractPointLonLat,
  extractPolygonPoints,
  extractSearchResultPoints,
  hasAnyMapSearchCriterion,
  mapLocateCriteriaToSearchFilter,
  normalizeOptionalId,
  toZoneLookupOptionsFromZones,
} from '../utils/orchard-spatial-explorer.util';
import {
  formatPlantZoneRowLabel,
  resolvePlantLifecycleDisplay,
} from '@app/features/orchard-management/plants/utils/plant.util';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';

interface LabeledSelectOption<T> {
  readonly value: T;
  readonly label: string;
}

const OBJECT_TYPE_OPTIONS: readonly {
  readonly value: OrchardObjectType;
  readonly labelKey: string;
}[] = [
  { value: 'Zone', labelKey: 'Zones' },
  { value: 'Row', labelKey: 'Planting Rows' },
  { value: 'Position', labelKey: 'Plant Positions' },
  { value: 'Plant', labelKey: 'Plants' },
];

const SPATIAL_TRUNCATION_LABELS: Readonly<Record<OrchardObjectType, string>> = {
  Zone: 'Zones',
  Row: 'Planting Rows',
  Position: 'Plant Positions',
  Plant: 'Plants',
};

/**
 * Right-side drawer integrating `UC-044` Interactive Orchard Spatial Summary (`Locate` handoff)
 * and `UC-042` Multi-Object Map Search (`Zone`, `Row`, `Position`, `Plant`) without catalog codes.
 */
@Component({
  selector: 'app-orchard-spatial-explorer',
  imports: [
    AppFilterComponent,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    ButtonModule,
    Drawer,
    ModalFocus,
    InputTextModule,
    MessageModule,
    MultiSelectModule,
    SelectModule,
    SkeletonModule,
    TagModule,
    AppFormLabelComponent,
    ZoneMapPicker,
  ],
  templateUrl: './orchard-spatial-explorer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrchardSpatialExplorer {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly explorerService = inject(OrchardSpatialExplorerService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model<boolean>(false);
  readonly activeTab = model<SpatialExplorerTab>('summary');
  readonly orchardId = input.required<string | null>();
  readonly zones = input<readonly ZoneDto[]>([]);

  readonly locateTarget = output<SpatialMapTargetEvent>();
  readonly focusBounds = output<readonly Position2D[]>();

  readonly plantsBaseRoute = ROUTE_LINKS.orchardPlants.router;
  readonly searchTermMaxLength = PLANT_LIMITS.searchTermMaxLength;
  readonly skeletonRows = [1, 2, 3];

  readonly summaryZoneSelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'spatial-summary-zone-filter', name: 'spatialSummaryZoneFilter' } },
  };
  readonly summaryFruitTypeSelectPt: SelectPassThrough = {
    pcFilter: {
      root: { id: 'spatial-summary-fruit-type-filter', name: 'spatialSummaryFruitTypeFilter' },
    },
  };
  readonly summaryVarietySelectPt: SelectPassThrough = {
    pcFilter: {
      root: { id: 'spatial-summary-variety-filter', name: 'spatialSummaryVarietyFilter' },
    },
  };
  readonly searchZoneSelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'map-search-zone-filter', name: 'mapSearchZoneFilter' } },
  };
  readonly searchRowSelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'map-search-row-filter', name: 'mapSearchRowFilter' } },
  };
  readonly searchFruitTypeSelectPt: SelectPassThrough = {
    pcFilter: {
      root: { id: 'map-search-fruit-type-filter', name: 'mapSearchFruitTypeFilter' },
    },
  };
  readonly searchVarietySelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'map-search-variety-filter', name: 'mapSearchVarietyFilter' } },
  };
  readonly objectTypesMultiSelectPt: MultiSelectPassThrough = {
    pcHeaderCheckbox: {
      input: { id: 'map-search-object-types-select-all', name: 'mapSearchObjectTypesSelectAll' },
    },
    pcFilter: {
      root: { id: 'map-search-object-types-filter', name: 'mapSearchObjectTypesFilter' },
    },
    pcOptionCheckbox: {
      input: { name: 'mapSearchObjectTypesOption' },
    },
  };
  readonly statusesMultiSelectPt: MultiSelectPassThrough = {
    pcHeaderCheckbox: {
      input: { id: 'map-search-statuses-select-all', name: 'mapSearchStatusesSelectAll' },
    },
    pcFilter: {
      root: { id: 'map-search-statuses-filter', name: 'mapSearchStatusesFilter' },
    },
    pcOptionCheckbox: {
      input: { name: 'mapSearchStatusesOption' },
    },
  };

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private destroyed = false;
  private lastOrchardId: string | null = null;
  private loadedSummaryOrchardId: string | null = null;
  private summarySequence = 0;
  private searchSequence = 0;
  private searchRowsSequence = 0;

  readonly summaryForm = new FormGroup({
    zoneId: new FormControl<string | null>(null),
    fruitTypeId: new FormControl<string | null>(null),
    varietyId: new FormControl<string | null>(null),
  });

  readonly searchForm = new FormGroup({
    searchTerm: new FormControl<string>('', { nonNullable: true }),
    objectTypes: new FormControl<OrchardObjectType[]>([], { nonNullable: true }),
    zoneId: new FormControl<string | null>(null),
    rowId: new FormControl<string | null>({ value: null, disabled: true }),
    fruitTypeId: new FormControl<string | null>(null),
    varietyId: new FormControl<string | null>(null),
    lifecycleStatuses: new FormControl<PlantLifecycleStatus[]>([], { nonNullable: true }),
    isEmptyPosition: new FormControl<boolean | null>(null),
  });

  readonly selectedSummaryZoneId = toSignal(this.summaryForm.controls.zoneId.valueChanges, {
    initialValue: this.summaryForm.controls.zoneId.value,
  });
  readonly selectedSummaryFruitTypeId = toSignal(
    this.summaryForm.controls.fruitTypeId.valueChanges,
    { initialValue: this.summaryForm.controls.fruitTypeId.value },
  );
  protected readonly selectedSearchRowId = toSignal(this.searchForm.controls.rowId.valueChanges, {
    initialValue: this.searchForm.controls.rowId.value,
  });
  private rowLookupInteracted = false;
  private rowLookupOverlay?: HTMLElement;
  protected readonly rowLookupOverlayOptions: OverlayOptions = {
    /**
     * Captures the active panel so it can be made inert even when appended to the body.
     * @param event - PrimeNG overlay event containing the panel element.
     */
    onBeforeShow: (event) => {
      this.rowLookupOverlay = event?.overlay;
      this.rowLookupOverlay?.removeAttribute('inert');
    },
  };
  private readonly rowSelect = viewChild<Select>('rowSelect');
  private readonly zoneSelect = viewChild<Select>('zoneSelect');
  private readonly document = inject(DOCUMENT);

  readonly selectedSearchZoneId = toSignal(this.searchForm.controls.zoneId.valueChanges, {
    initialValue: this.searchForm.controls.zoneId.value,
  });
  readonly selectedSearchFruitTypeId = toSignal(this.searchForm.controls.fruitTypeId.valueChanges, {
    initialValue: this.searchForm.controls.fruitTypeId.value,
  });

  readonly summaryLoading = signal(false);
  readonly summary = signal<OrchardSpatialSummaryDto | null>(null);
  readonly summaryError = signal<SpatialExplorerFailure | null>(null);

  readonly searchLoading = signal(false);
  readonly searchResult = signal<MapSearchResultDto | null>(null);
  readonly searchError = signal<SpatialExplorerFailure | null>(null);
  readonly searchGuidanceError = signal<string | null>(null);
  readonly hasSearched = signal(false);

  readonly searchRowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly searchRowsLoading = signal(false);
  readonly searchRowsFailed = signal(false);

  readonly zoneOptions = computed<ZoneLookupOption[]>(() =>
    toZoneLookupOptionsFromZones(this.zones()),
  );
  readonly fruitTypeOptions = computed<FruitTypeLookupOption[]>(() => [
    ...this.explorerService.fruitTypes().options,
  ]);
  readonly fruitTypesLoading = computed<boolean>(() => this.explorerService.fruitTypes().loading);
  readonly varietiesLoading = computed<boolean>(() => this.explorerService.varieties().loading);

  readonly summaryVarietyOptions = computed<VarietyLookupOption[]>(() =>
    this.filterVarietiesByFruitType(this.selectedSummaryFruitTypeId()),
  );
  readonly searchVarietyOptions = computed<VarietyLookupOption[]>(() =>
    this.filterVarietiesByFruitType(this.selectedSearchFruitTypeId()),
  );

  readonly objectTypeOptions = computed<LabeledSelectOption<OrchardObjectType>[]>(() => {
    this.langTick();
    return OBJECT_TYPE_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  readonly lifecycleStatusOptions = computed<LabeledSelectOption<PlantLifecycleStatus>[]>(() => {
    this.langTick();
    return PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS.map((opt) => ({
      value: opt.value,
      label: this.translate.instant(opt.labelKey),
    }));
  });

  readonly occupancyOptions = computed<LabeledSelectOption<boolean>[]>(() => {
    this.langTick();
    return [
      { value: true, label: this.translate.instant('Empty positions only') },
      { value: false, label: this.translate.instant('Occupied positions only') },
    ];
  });

  readonly totalSearchMatchCount = computed<number>(() => {
    const res = this.searchResult();
    if (!res) {
      return 0;
    }
    return res.zones.length + res.rows.length + res.positions.length + res.plants.length;
  });

  readonly truncatedTypeLabelsText = computed<string>(() => {
    this.langTick();
    const res = this.searchResult();
    if (!res || res.truncatedTypes.length === 0) {
      return '';
    }
    return res.truncatedTypes
      .map((t) => this.translate.instant(SPATIAL_TRUNCATION_LABELS[t]))
      .join(', ');
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    this.summaryForm.controls.fruitTypeId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((fruitTypeId) => {
        this.clearIncompatibleVarietyControl(fruitTypeId, this.summaryForm.controls.varietyId);
      });

    this.searchForm.controls.fruitTypeId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((fruitTypeId) => {
        this.clearIncompatibleVarietyControl(fruitTypeId, this.searchForm.controls.varietyId);
      });

    effect(() => {
      const currentOrchardId = this.orchardId();
      if (currentOrchardId !== this.lastOrchardId) {
        this.lastOrchardId = currentOrchardId;
        untracked(() => {
          this.resetAllState();
        });
      }
    });

    effect(() => {
      const isOpen = this.visible();
      const currentOrchardId = this.orchardId();
      if (!isOpen || !currentOrchardId) {
        return;
      }
      untracked(() => {
        void this.explorerService.ensureCatalogLookups();
        if (
          this.loadedSummaryOrchardId !== currentOrchardId &&
          !this.summaryLoading() &&
          !this.summaryError()
        ) {
          void this.loadSummary();
        }
      });
    });
  }

  private readonly isOwned = (): boolean => !this.destroyed;

  /**
   * Filters catalog varieties by selected `fruitTypeId` while preserving options missing `fruitTypeId`.
   *
   * @param fruitTypeId - Selected fruit type UUID or null.
   * @returns {VarietyLookupOption[]} Filtered variety options.
   */
  private filterVarietiesByFruitType(
    fruitTypeId: string | null | undefined,
  ): VarietyLookupOption[] {
    const normalized = normalizeOptionalId(fruitTypeId);
    const options = this.explorerService.varieties().options;
    if (!normalized) {
      return [...options];
    }
    return options.filter((opt) => !opt.fruitTypeId || opt.fruitTypeId === normalized);
  }

  /**
   * Clears a companion variety control when the selected variety does not belong to `fruitTypeId`.
   *
   * @param fruitTypeId - Selected fruit type UUID or null.
   * @param varietyCtrl - Target variety FormControl to clear if mismatched.
   */
  private clearIncompatibleVarietyControl(
    fruitTypeId: string | null,
    varietyCtrl: FormControl<string | null>,
  ): void {
    const normalizedFruitTypeId = normalizeOptionalId(fruitTypeId);
    const selectedVarietyId = normalizeOptionalId(varietyCtrl.value);
    if (!normalizedFruitTypeId || !selectedVarietyId) {
      return;
    }
    const matches = this.explorerService
      .varieties()
      .options.some(
        (opt) =>
          opt.id === selectedVarietyId &&
          (!opt.fruitTypeId || opt.fruitTypeId === normalizedFruitTypeId),
      );
    if (!matches) {
      varietyCtrl.setValue(null);
    }
  }

  /** Resets summary and search state when the active orchard context changes. */
  private resetAllState(): void {
    this.summarySequence++;
    this.searchSequence++;
    this.searchRowsSequence++;
    this.loadedSummaryOrchardId = null;
    this.summaryLoading.set(false);
    this.summary.set(null);
    this.summaryError.set(null);
    this.summaryForm.reset({ zoneId: null, fruitTypeId: null, varietyId: null });
    this.resetSearch();
  }

  /** Switches the active explorer tab between `UC-044` summary and `UC-042` search. */
  switchTab(tab: SpatialExplorerTab): void {
    this.activeTab.set(tab);
  }

  /** Handles fruit type dropdown change on the Summary filter bar. */
  onSummaryFruitTypeChange(fruitTypeId: string | null): void {
    this.clearIncompatibleVarietyControl(fruitTypeId, this.summaryForm.controls.varietyId);
  }

  /** Handles zone selection from `<app-zone-map-picker>` on the Summary filter bar. */
  onSummaryZonePicked(zoneId: string | null): void {
    this.summaryForm.controls.zoneId.setValue(zoneId);
  }

  /** Applies Summary filters and requests `GET /api/orchards/{orchardId}/spatial-summary`. */
  async applySummaryFilters(): Promise<void> {
    await this.loadSummary();
  }

  /** Resets Summary filters to unfiltered orchard scope and reloads summary. */
  async resetSummaryFilters(): Promise<void> {
    this.summaryForm.reset({ zoneId: null, fruitTypeId: null, varietyId: null });
    await this.loadSummary();
  }

  /** Fetches the spatial summary using `summaryForm` filters and race/ownership guards. */
  async loadSummary(): Promise<void> {
    const targetOrchardId = this.orchardId();
    if (!targetOrchardId) {
      return;
    }
    const raw = this.summaryForm.getRawValue();
    const filter: SpatialSummaryFilter = {
      zoneId: normalizeOptionalId(raw.zoneId),
      fruitTypeId: normalizeOptionalId(raw.fruitTypeId),
      varietyId: normalizeOptionalId(raw.varietyId),
    };

    const ticket = ++this.summarySequence;
    const ownsRequest = (): boolean =>
      this.isOwned() && ticket === this.summarySequence && this.orchardId() === targetOrchardId;

    this.summaryLoading.set(true);
    this.summaryError.set(null);

    const res = await this.explorerService.loadSummary(targetOrchardId, filter, ownsRequest);
    if (!ownsRequest()) {
      return;
    }

    this.summaryLoading.set(false);
    if (res.ok) {
      this.loadedSummaryOrchardId = targetOrchardId;
      this.summary.set(res.value);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.summaryError.set(res.error);
    }
  }

  /**
   * Executes `Locate` handoff from a `UC-044` summary card/breakdown row (`AC44-05`):
   * maps `SpatialLocateCriteriaDto` verbatim into the Search form, switches to Search,
   * runs `orchardMapSearch`, and focuses the map viewport on matching geometries.
   *
   * @param criteria - Locate criteria attached to the clicked summary row/metric.
   */
  async onLocateCriteria(criteria: SpatialLocateCriteriaDto): Promise<void> {
    const mapped = mapLocateCriteriaToSearchFilter(criteria);
    this.searchGuidanceError.set(null);
    this.searchError.set(null);

    this.closeRowLookup();
    this.searchForm.reset({
      searchTerm: mapped.searchTerm,
      objectTypes: [...mapped.objectTypes],
      zoneId: mapped.zoneId,
      rowId: mapped.rowId,
      fruitTypeId: mapped.fruitTypeId,
      varietyId: mapped.varietyId,
      lifecycleStatuses: [...mapped.lifecycleStatuses],
      isEmptyPosition: mapped.isEmptyPosition,
    });

    if (mapped.zoneId) {
      this.searchForm.controls.rowId.enable({ emitEvent: false });
      void this.loadSearchRowsForZone(mapped.zoneId);
    } else {
      this.searchRowsSequence++;
      if (mapped.rowId) {
        this.searchForm.controls.rowId.enable({ emitEvent: false });
      } else {
        this.searchForm.controls.rowId.disable({ emitEvent: false });
      }
      this.searchRowOptions.set([]);
      this.searchRowsFailed.set(false);
      this.searchRowsLoading.set(false);
    }

    this.activeTab.set('search');
    await this.executeSearch(true);
  }

  /** Emits a boundary-configuration request so users can draw an orchard boundary (`!hasBoundary`). */
  onConfigureBoundary(): void {
    this.locateTarget.emit({ kind: 'configureBoundary' });
  }

  /** Handles fruit type dropdown change on the Search filter form. */
  onSearchFruitTypeChange(fruitTypeId: string | null): void {
    this.clearIncompatibleVarietyControl(fruitTypeId, this.searchForm.controls.varietyId);
  }

  /** Handles zone selection from `<app-zone-map-picker>` on the Search filter form. */
  onSearchZonePicked(zoneId: string | null): void {
    if (this.searchForm.controls.zoneId.value === zoneId) return;
    this.searchForm.controls.zoneId.setValue(zoneId);
    void this.onSearchZoneChange(zoneId);
  }

  /**
   * Resets the row filter and fetches the rows for the new search zone.
   * @param zoneId - Newly selected zone UUID or null.
   * @returns {Promise<void>} Completes once the lookup settles.
   */
  async onSearchZoneChange(zoneId: string | null): Promise<void> {
    this.closeRowLookup();
    this.searchForm.controls.rowId.reset(null);
    await this.loadSearchRowsForZone(zoneId);
  }

  /**
   * Loads row choices while retaining any row supplied by Locate.
   * @param zoneId - Selected zone UUID or null.
   * @returns {Promise<void>} Completes once the active lookup settles.
   */
  private async loadSearchRowsForZone(zoneId: string | null): Promise<void> {
    const normalizedZoneId = normalizeOptionalId(zoneId);
    const targetOrchardId = this.orchardId();
    const ticket = ++this.searchRowsSequence;

    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);

    if (!normalizedZoneId || !targetOrchardId) {
      this.searchForm.controls.rowId.disable({ emitEvent: false });
      this.searchRowsLoading.set(false);
      return;
    }

    this.searchForm.controls.rowId.enable({ emitEvent: false });
    this.searchRowsLoading.set(true);

    const ownsRows = (): boolean =>
      this.isOwned() && ticket === this.searchRowsSequence && this.orchardId() === targetOrchardId;

    const res = await this.explorerService.loadRowsForZone(
      targetOrchardId,
      normalizedZoneId,
      ownsRows,
    );
    if (!ownsRows()) {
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

  /** Submits the Search form (`UC-042`). */
  async applySearch(): Promise<void> {
    await this.executeSearch(true);
  }

  /** Records a fresh overlay or a user-initiated clear in the current row lookup. */
  protected onRowLookupInteraction(): void {
    this.rowLookupInteracted = true;
  }

  /** Records a blur outside the row Select, excluding focus moving into its filter. */
  protected onRowLookupBlur(): void {
    if (!this.rowSelect()?.overlayVisible) this.onRowLookupInteraction();
  }

  /** Clears the touch emitted by PrimeNG when a previous row overlay finishes leaving. */
  protected onRowLookupHide(): void {
    if (!this.rowLookupInteracted) this.searchForm.controls.rowId.markAsUntouched();
    if (!this.rowSelect()?.overlayVisible) this.rowLookupOverlay = undefined;
  }

  /** Closes the old row select and transfers focus before its form state is reset. */
  private closeRowLookup(): void {
    const row = this.rowSelect();
    if (row) {
      const activeElement = this.document.activeElement;
      const fields = this.document.getElementById('map-search-row-fields');
      const returnFocus =
        fields?.contains(activeElement) ||
        row.overlayVisible ||
        this.rowLookupOverlay?.contains(activeElement);
      row.hide(false);
      if (returnFocus) this.zoneSelect()?.focus();
      this.rowLookupOverlay?.setAttribute('inert', '');
    }
    // A blur caused by transferring focus belongs to the previous lookup.
    this.rowLookupInteracted = false;
  }

  /** Resets Search filters, guidance errors, and search results without firing HTTP requests. */
  resetSearch(): void {
    this.closeRowLookup();
    this.searchSequence++;
    this.searchRowsSequence++;
    this.searchForm.reset({
      searchTerm: '',
      objectTypes: [],
      zoneId: null,
      rowId: null,
      fruitTypeId: null,
      varietyId: null,
      lifecycleStatuses: [],
      isEmptyPosition: null,
    });
    this.searchForm.controls.rowId.disable({ emitEvent: false });
    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);
    this.searchRowsLoading.set(false);
    this.searchLoading.set(false);
    this.searchResult.set(null);
    this.searchError.set(null);
    this.searchGuidanceError.set(null);
    this.hasSearched.set(false);
  }

  /**
   * Executes `orchardMapSearch` when at least one valid search criterion is present (`OrchardMap.SearchTerm.Required`).
   *
   * @param emitFocus - When true and matches carry geometry points, emits `focusBounds` to frame the map.
   */
  async executeSearch(emitFocus = false): Promise<void> {
    const raw = this.searchForm.getRawValue();
    const filter: OrchardMapObjectSearchFilter = {
      searchTerm: raw.searchTerm.trim(),
      objectTypes: [...(raw.objectTypes ?? [])],
      zoneId: normalizeOptionalId(raw.zoneId),
      rowId: normalizeOptionalId(raw.rowId),
      fruitTypeId: normalizeOptionalId(raw.fruitTypeId),
      varietyId: normalizeOptionalId(raw.varietyId),
      lifecycleStatuses: [...(raw.lifecycleStatuses ?? [])],
      isEmptyPosition: typeof raw.isEmptyPosition === 'boolean' ? raw.isEmptyPosition : null,
    };

    if (!hasAnyMapSearchCriterion(filter)) {
      this.searchSequence++;
      this.searchLoading.set(false);
      this.searchResult.set(null);
      this.searchError.set(null);
      this.hasSearched.set(false);
      this.searchGuidanceError.set(
        'Enter a keyword or select at least one filter to search map objects.',
      );
      return;
    }

    const targetOrchardId = this.orchardId();
    if (!targetOrchardId) {
      return;
    }

    const ticket = ++this.searchSequence;
    const ownsSearch = (): boolean =>
      this.isOwned() && ticket === this.searchSequence && this.orchardId() === targetOrchardId;

    this.searchGuidanceError.set(null);
    this.searchLoading.set(true);
    this.searchError.set(null);

    const res = await this.explorerService.searchObjects(targetOrchardId, filter, ownsSearch);
    if (!ownsSearch()) {
      return;
    }

    this.searchLoading.set(false);
    if (res.ok) {
      this.hasSearched.set(true);
      this.searchResult.set(res.value);
      if (emitFocus) {
        const points = extractSearchResultPoints(res.value);
        if (points.length > 0) {
          this.focusBounds.emit(points);
        }
      }
      return;
    }

    if (res.error.kind !== 'discarded') {
      this.searchError.set(res.error);
      this.searchResult.set(null);
    }
  }

  /** Emits target selection for a matched zone (`UC-042`). */
  onSelectZoneResult(zone: MapSearchZoneDto): void {
    this.locateTarget.emit({
      kind: 'zone',
      zoneId: zone.id,
      points: extractPolygonPoints(zone.polygon),
    });
  }

  /** Emits target selection for a matched planting row (`UC-042`). */
  onSelectRowResult(row: MapSearchRowDto): void {
    this.locateTarget.emit({
      kind: 'row',
      zoneId: row.zoneId,
      rowId: row.id,
      points: extractLineStringPoints(row.line),
    });
  }

  /** Emits target selection for a matched plant position (`UC-042`). */
  onSelectPositionResult(position: MapSearchPositionDto): void {
    this.locateTarget.emit({
      kind: 'position',
      zoneId: position.zoneId,
      rowId: position.rowId,
      positionId: position.id,
      points: extractPointLonLat(position.location),
    });
  }

  /** Emits target selection for a matched plant's hosting position (`UC-042`). */
  onSelectPlantLocate(plant: MapSearchPlantDto): void {
    this.locateTarget.emit({
      kind: 'position',
      zoneId: plant.zoneId,
      rowId: plant.rowId,
      positionId: plant.positionId,
      points: extractPointLonLat(plant.location),
    });
  }

  /** Formats localized lifecycle status label & severity badge. */
  lifecycleDisplay(status: PlantLifecycleStatus | string) {
    return resolvePlantLifecycleDisplay(status);
  }

  /** Formats a `YYYY-MM-DD` date string without timezone shifts. */
  formatDate(value: string | null | undefined): string {
    return formatCalendarDateDisplay(value);
  }

  /** Formats zone and row display names without catalog codes. */
  formatZoneRow(zoneName: string | null | undefined, rowName: string | null | undefined): string {
    return formatPlantZoneRowLabel({ zoneName, rowName });
  }
}
