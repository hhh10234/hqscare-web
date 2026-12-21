import { DOCUMENT } from '@angular/common';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MapSearchPlantResponse as MapSearchPlantDto } from '@api/models/map-search-plant-response';
import { PlantLifecycleStatus } from '@api/models/plant-lifecycle-status';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { injectListRouteQuery } from '@core/routing/utils/list-route-query';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppFormLabelComponent } from '@shared/components/app-form-label/app-form-label';
import { AppTableComponent } from '@shared/components/app-table/app-table';
import { AppTableTextComponent } from '@shared/components/app-table/app-table-text';
import { AppTableCellDirective } from '@shared/components/app-table/directives/table-cell.directive';
import { AppTableColumn } from '@shared/components/app-table/models/table.model';
import { OverlayOptions } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule, MultiSelectPassThrough } from 'primeng/multiselect';
import { Select, SelectModule, SelectPassThrough } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import {
  PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS,
  PLANT_LIMITS,
  PLANT_SKELETON_ROWS,
} from './constants/plant.constants';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { PlantFailure, PlantSearchFilter } from './models/plant.model';
import {
  FruitTypeLookupOption,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { OrchardMapDeepLinkService } from '../orchard-map/services/orchard-map-deep-link.service';
import { PlantService } from './services/plant.service';
import { queryId, queryValue } from '@core/orchard-context/utils/orchard-list-query.util';
import {
  formatPlantZoneRowLabel,
  readOptionalStringField,
  resolvePlantLifecycleDisplay,
} from './utils/plant.util';
import { formatCalendarDateDisplay } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { ZoneMapPicker } from '@shared/components/app-zone-map-picker/zone-map-picker';

interface SelectLabeledOption<T> {
  readonly value: T;
  readonly label: string;
}

/**
 * Orchard plants workspace page (`/orchard-management/plants`).
 * Combines live plant search (`orchardMapSearch` scoped to `Plant`) with `truncatedTypes` alert
 * and deep-links into map positions (`UC-037`, `UC-043`, `UC-040`).
 */
@Component({
  selector: 'app-plant-workspace',
  imports: [
    Tooltip,
    AppFilterComponent,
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
    AppTableTextComponent,
    AppTableCellDirective,
    ZoneMapPicker,
  ],
  templateUrl: './plant-workspace.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlantWorkspace implements OnInit {
  protected readonly orchardMapUrl = ROUTE_LINKS.orchardMap.router;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searchQuery = injectListRouteQuery();
  private readonly isRouted = this.route !== this.router.routerState.root;
  private appliedSearch: PlantSearchFilter | undefined;
  private previousOrchardId: string | null = null;
  private readonly deepLinkService = inject(OrchardMapDeepLinkService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard context, lookups, and plant search. */
  readonly service = inject(PlantService);
  /** Centralized route paths for plant detail and map workspace positions. */
  readonly registry = ROUTE_LINKS;
  /** Fixed skeleton row placeholders shown while orchard bootstrap resolves. */
  readonly skeletonRows = PLANT_SKELETON_ROWS;
  /** Validation limits aligned with backend plant contracts. */
  readonly limits = PLANT_LIMITS;
  /** PassThrough attributes ensuring filter inputs inside PrimeNG Select overlays carry stable IDs and names. */
  readonly zoneSelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'plant-search-zone-filter', name: 'plantSearchZoneFilter' } },
  };
  readonly rowSelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'plant-search-row-filter', name: 'plantSearchRowFilter' } },
  };
  readonly fruitTypeSelectPt: SelectPassThrough = {
    pcFilter: {
      root: { id: 'plant-search-fruit-type-filter', name: 'plantSearchFruitTypeFilter' },
    },
  };
  readonly varietySelectPt: SelectPassThrough = {
    pcFilter: { root: { id: 'plant-search-variety-filter', name: 'plantSearchVarietyFilter' } },
  };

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
  private searchToken = 0;
  private rowLookupToken = 0;

  /** Plant search filter form controls mapped to `orchardMapSearch`. */
  readonly searchForm = new FormGroup({
    zoneId: new FormControl<string | null>(null),
    rowId: new FormControl<string | null>({ value: null, disabled: true }),
    fruitTypeId: new FormControl<string | null>(null),
    varietyId: new FormControl<string | null>(null),
    lifecycleStatuses: new FormControl<PlantLifecycleStatus[]>([], { nonNullable: true }),
    searchTerm: new FormControl<string>('', { nonNullable: true }),
  });

  /** Keeps the row filter available when the URL supplies a row without a zone. */
  protected readonly selectedFilterRowId = toSignal(this.searchForm.controls.rowId.valueChanges, {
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

  /** Reactive zone ID for the row filter and companion map picker highlight. */
  readonly selectedFilterZoneId = toSignal(this.searchForm.controls.zoneId.valueChanges, {
    initialValue: this.searchForm.controls.zoneId.value,
  });
  /** Reactive fruit type ID synced from `searchForm.controls.fruitTypeId` for cascading variety filter. */
  readonly selectedFilterFruitTypeId = toSignal(this.searchForm.controls.fruitTypeId.valueChanges, {
    initialValue: this.searchForm.controls.fruitTypeId.value,
  });

  readonly searchLoading = signal(false);
  readonly searchItems = signal<readonly MapSearchPlantDto[]>([]);
  readonly searchTruncated = signal(false);
  readonly searchError = signal<PlantFailure | null>(null);
  readonly hasSearched = signal(false);

  readonly searchRowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly searchRowsLoading = signal(false);
  readonly searchRowsFailed = signal(false);

  /** Canonical base routes for plant management child workflows. */
  readonly plantsBaseRoute = ROUTE_LINKS.orchardPlants.router;
  readonly mapRoute = ROUTE_LINKS.orchardMap.router;

  /** Mutable shallow copy of zone options bound to PrimeNG Select controls. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

  /** Mutable shallow copy of fruit type lookup options bound to PrimeNG Select controls. */
  readonly fruitTypeOptions = computed<FruitTypeLookupOption[]>(() => [
    ...this.getFruitTypesState().options,
  ]);

  /** Whether fruit types lookup request is currently in flight. */
  readonly fruitTypesLoading = computed<boolean>(() => this.getFruitTypesState().loading);

  /** Variety options filtered by the active fruit type selection (`AND` semantics). */
  readonly varietyOptions = computed<VarietyLookupOption[]>(() => {
    const selectedFruitTypeId = this.selectedFilterFruitTypeId()?.trim() || null;
    const allVarieties = this.getVarietiesState().options;
    if (!selectedFruitTypeId) {
      return [...allVarieties];
    }
    return allVarieties.filter(
      (opt) => !opt.fruitTypeId || opt.fruitTypeId === selectedFruitTypeId,
    );
  });

  /** Whether varieties lookup request is currently in flight. */
  readonly varietiesLoading = computed<boolean>(() => this.getVarietiesState().loading);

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

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    this.searchForm.controls.fruitTypeId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((fruitTypeId) => {
        this.clearIncompatibleVariety(fruitTypeId);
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
        const orchardChanged =
          this.previousOrchardId !== null && this.previousOrchardId !== orchardId;
        this.previousOrchardId = orchardId;
        this.initializedOrchardId = orchardId;
        untracked(() => {
          this.resetWorkspaceState();
          void this.service.ensureZones();
          if (typeof this.service.ensureFruitTypes === 'function') {
            void this.service.ensureFruitTypes();
          }
          if (typeof this.service.ensureVarieties === 'function') {
            void this.service.ensureVarieties();
          }
          if (orchardChanged && this.isRouted) {
            this.writeSearchQuery(this.readSearchForm(), true);
          } else if (this.appliedSearch) {
            this.restoreAppliedSearch(this.appliedSearch);
          }
        });
      }
    });
  }

  ngOnInit(): void {
    if (this.isRouted) {
      this.searchQuery.watch((params) => {
        const fruitTypeId = queryId(params, 'FruitTypeId');
        const varietyId = queryId(params, 'VarietyId');
        const statuses = params.getAll('LifecycleStatuses');
        const filter: PlantSearchFilter = {
          zoneId: queryId(params, 'ZoneId'),
          rowId: queryId(params, 'RowId'),
          ...(fruitTypeId ? { fruitTypeId } : {}),
          ...(varietyId ? { varietyId } : {}),
          lifecycleStatuses: PLANT_LIFECYCLE_STATUS_FILTER_OPTIONS.map(({ value }) => value).filter(
            (status) => statuses.includes(status),
          ),
          searchTerm: (queryValue(params, 'SearchTerm') ?? '')
            .trim()
            .slice(0, this.limits.searchTermMaxLength),
        };
        if (JSON.stringify(filter) === JSON.stringify(this.appliedSearch)) {
          return;
        }
        this.appliedSearch = filter;
        if (
          this.service.orchardState() === 'ready' &&
          this.initializedOrchardId === this.service.orchardId()
        ) {
          this.restoreAppliedSearch(filter);
        }
      });
    }
    void this.service.init();
  }

  /**
   * Checks whether this component instance remains mounted for deferred request ownership checks.
   *
   * @returns {boolean} True while component has not been destroyed.
   */
  private isOwned = (): boolean => !this.destroyed;

  /** Resets workspace search state when orchard context changes. */
  private resetWorkspaceState(): void {
    this.clearSearchForm();
  }

  /**
   * Restores applied filters and starts their request under the current orchard context.
   * @param filter - Validated search criteria from the active route.
   */
  private restoreAppliedSearch(filter: PlantSearchFilter): void {
    this.closeRowLookup();
    this.searchForm.reset({
      zoneId: filter.zoneId,
      rowId: filter.rowId,
      fruitTypeId: filter.fruitTypeId ?? null,
      varietyId: filter.varietyId ?? null,
      lifecycleStatuses: [...filter.lifecycleStatuses],
      searchTerm: filter.searchTerm,
    });
    void this.loadSearchRows(filter.zoneId);
    void this.search(filter);
  }

  /** Reads `service.fruitTypes()` safely when unit tests provide partial `PlantService` stubs. */
  private getFruitTypesState(): LookupCollectionState<FruitTypeLookupOption> {
    return typeof this.service.fruitTypes === 'function'
      ? this.service.fruitTypes()
      : { options: [], loading: false, failed: false, truncated: false, loaded: false };
  }

  /** Reads `service.varieties()` safely when unit tests provide partial `PlantService` stubs. */
  private getVarietiesState(): LookupCollectionState<VarietyLookupOption> {
    return typeof this.service.varieties === 'function'
      ? this.service.varieties()
      : { options: [], loading: false, failed: false, truncated: false, loaded: false };
  }

  /** Clears `varietyId` when it does not belong to the newly chosen fruit type. */
  private clearIncompatibleVariety(fruitTypeId: string | null): void {
    const normalizedFruitTypeId = fruitTypeId?.trim() || null;
    const selectedVarietyId = this.searchForm.controls.varietyId.value?.trim() || null;
    if (!normalizedFruitTypeId || !selectedVarietyId) {
      return;
    }
    const matches = this.getVarietiesState().options.some(
      (opt) =>
        opt.id === selectedVarietyId &&
        (!opt.fruitTypeId || opt.fruitTypeId === normalizedFruitTypeId),
    );
    if (!matches) {
      this.searchForm.controls.varietyId.setValue(null);
    }
  }

  /**
   * Handles fruit type selection changes in the search filter and clears an incompatible variety.
   *
   * @param fruitTypeId - Selected fruit type UUID or null.
   */
  onSearchFruitTypeChange(fruitTypeId: string | null): void {
    this.clearIncompatibleVariety(fruitTypeId);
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
   * Updates the search zone filter from the visual map picker modal and reloads dependent planting rows.
   *
   * @param zoneId - Selected zone UUID or null to clear the filter.
   */
  onZonePickedFromMap(zoneId: string | null): void {
    if (this.searchForm.controls.zoneId.value === zoneId) return;
    this.searchForm.controls.zoneId.setValue(zoneId);
    void this.onSearchZoneChange(zoneId);
  }

  /**
   * Handles zone selection changes in the plant search filter and reloads dependent planting rows.
   *
   * @param zoneId - Newly selected zone UUID or null.
   * @returns {Promise<void>} Completes once row lookup settles.
   */
  async onSearchZoneChange(zoneId: string | null): Promise<void> {
    this.closeRowLookup();
    this.searchForm.controls.rowId.reset(null);
    await this.loadSearchRows(zoneId);
  }

  /**
   * Loads row choices without clearing an applied selection restored from the URL.
   * @param zoneId - Zone supplying row choices.
   * @returns {Promise<void>} Completes once the active lookup settles.
   */
  private async loadSearchRows(zoneId: string | null): Promise<void> {
    const token = ++this.rowLookupToken;
    this.searchRowOptions.set([]);
    this.searchRowsFailed.set(false);
    if (!zoneId) {
      this.searchRowsLoading.set(false);
      if (this.searchForm.controls.rowId.value) {
        this.searchForm.controls.rowId.enable({ emitEvent: false });
      } else {
        this.searchForm.controls.rowId.disable({ emitEvent: false });
      }
      return;
    }

    this.searchForm.controls.rowId.enable({ emitEvent: false });
    this.searchRowsLoading.set(true);
    const res = await this.service.loadPlantingRows(
      zoneId,
      () => this.isOwned() && token === this.rowLookupToken,
    );
    if (!this.isOwned() || token !== this.rowLookupToken) {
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
   * @returns {Promise<void>} Completes once a local search settles or routing is requested.
   */
  async applySearch(): Promise<void> {
    const filter = this.readSearchForm();
    if (!this.isRouted) {
      await this.search(filter);
      return;
    }
    this.writeSearchQuery(filter);
  }

  /**
   * Writes only the applied search keys, replacing the current history entry when changing orchards.
   * @param filter - Normalized criteria for the active orchard.
   * @param replaceUrl - Whether to replace the current browser history entry.
   */
  private writeSearchQuery(filter: PlantSearchFilter, replaceUrl = false): void {
    this.searchQuery.update(
      {
        ZoneId: filter.zoneId,
        RowId: filter.rowId,
        FruitTypeId: filter.fruitTypeId ?? null,
        VarietyId: filter.varietyId ?? null,
        LifecycleStatuses: filter.lifecycleStatuses.length ? filter.lifecycleStatuses : null,
        SearchTerm: filter.searchTerm || null,
      },
      replaceUrl,
    );
  }

  /** Clears search criteria and returns to the search guidance without fetching plants. */
  resetSearch(): void {
    this.clearSearchForm();
    if (this.isRouted) {
      void this.applySearch();
    }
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
      const fields = this.document.getElementById('plant-search-row-fields');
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

  /** Clears controls and invalidates pending requests without writing to the route. */
  private clearSearchForm(): void {
    this.closeRowLookup();
    this.rowLookupToken++;
    this.searchForm.reset({
      zoneId: null,
      rowId: null,
      fruitTypeId: null,
      varietyId: null,
      lifecycleStatuses: [],
      searchTerm: '',
    });
    this.searchForm.controls.rowId.disable({ emitEvent: false });
    this.searchRowOptions.set([]);
    this.searchRowsLoading.set(false);
    this.searchRowsFailed.set(false);
    this.clearSearchResults();
  }

  /** Invalidates pending searches and removes the previous results, warning, and error. */
  private clearSearchResults(): void {
    this.searchToken++;
    this.searchLoading.set(false);
    this.searchItems.set([]);
    this.searchTruncated.set(false);
    this.searchError.set(null);
    this.hasSearched.set(false);
  }

  /**
   * Searches only when normalized form values supply at least one API criterion.
   *
   * @returns {Promise<void>} Completes after restoring guidance or settling the search.
   */
  async executeSearch(): Promise<void> {
    await this.search(this.appliedSearch ?? this.readSearchForm());
  }

  /**
   * Reads normalized search input at the time it is applied.
   * @returns {PlantSearchFilter} Current criteria.
   */
  private readSearchForm(): PlantSearchFilter {
    const raw = this.searchForm.getRawValue();
    const fruitTypeId = raw.fruitTypeId?.trim() || null;
    const varietyId = raw.varietyId?.trim() || null;
    return {
      zoneId: raw.zoneId?.trim() || null,
      rowId: raw.rowId?.trim() || null,
      ...(fruitTypeId ? { fruitTypeId } : {}),
      ...(varietyId ? { varietyId } : {}),
      lifecycleStatuses: [...(raw.lifecycleStatuses ?? [])],
      searchTerm: raw.searchTerm.trim(),
    };
  }

  /**
   * Loads results for the specified criteria while the current orchard owns the request.
   * @param filter - Criteria to submit to plant search.
   * @returns {Promise<void>} Completes when the request settles.
   */
  private async search(filter: PlantSearchFilter): Promise<void> {
    if (
      !filter.zoneId &&
      !filter.rowId &&
      !filter.fruitTypeId &&
      !filter.varietyId &&
      !filter.lifecycleStatuses.length &&
      !filter.searchTerm
    ) {
      this.clearSearchResults();
      return;
    }

    const orchardId = this.service.orchardId();
    if (!orchardId || this.service.orchardState() !== 'ready') {
      return;
    }
    const token = ++this.searchToken;

    /**
     * Checks that the current search still owns its results and HTTP error feedback.
     *
     * @returns {boolean} True until reset, replacement search, context change, or destroy.
     */
    const ownsSearch = (): boolean =>
      this.isOwned() &&
      token === this.searchToken &&
      this.service.orchardState() === 'ready' &&
      this.service.orchardId() === orchardId;

    this.searchLoading.set(true);
    this.searchError.set(null);

    const res = await this.service.searchPlants(filter, ownsSearch);
    if (!ownsSearch()) {
      return;
    }
    this.searchLoading.set(false);

    if (res.ok) {
      this.hasSearched.set(true);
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
   * Opens `/orchard-management/orchard-map?panel=summary` so the user can inspect interactive spatial summary breakdown (`UC-044`).
   *
   * @returns {Promise<void>} Completes once navigation finishes.
   */
  async onOpenSpatialSummaryOnMap(): Promise<void> {
    await this.router.navigate([this.mapRoute], {
      queryParams: { panel: 'summary' },
    });
  }

  /**
   * Stages a plant registration deep-link intent and navigates to `/orchard-management/orchard-map?mode=positions`.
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
   * Stages a position history deep-link intent and navigates to `/orchard-management/orchard-map?mode=positions`.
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
   * names when DTO name fields are empty.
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
      zoneName,
      rowName,
    });
  }
}
