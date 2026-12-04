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
import { RouterLink } from '@angular/router';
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
import { MultiSelectModule } from 'primeng/multiselect';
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
import { PlantFailure, PlantRowPositionsSnapshot, PlantSearchFilter } from '../models/plant.model';
import { PlantService } from '../services/plant.service';
import { resolvePlantLifecycleDisplay } from '../utils/plant.util';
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
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Feature service coordinating orchard context, lookups, search, and position snapshots. */
  readonly service = inject(PlantService);
  /** Centralized route paths for plant registration, position history, detail, and map configuration. */
  readonly registry = ROUTES_REGISTRY;
  /** Fixed skeleton row placeholders shown while orchard bootstrap resolves. */
  readonly skeletonRows = PLANT_SKELETON_ROWS;
  /** Validation limits aligned with backend plant contracts. */
  readonly limits = PLANT_LIMITS;

  private readonly langTick = toSignal(this.translate.onLangChange, { initialValue: null });
  private initializedOrchardId: string | null = null;
  private destroyed = false;
  private searchToken = 0;

  /** Plant search filter form controls mapped to `orchardMapSearch`. */
  readonly searchForm = new FormGroup({
    zoneId: new FormControl<string | null>(null),
    rowId: new FormControl<string | null>({ value: null, disabled: true }),
    lifecycleStatuses: new FormControl<PlantLifecycleStatus[]>([], { nonNullable: true }),
    searchTerm: new FormControl<string>('', { nonNullable: true }),
  });

  /** Physical position inspector controls mapped to `plantPositionsGetPositions`. */
  readonly inspectorForm = new FormGroup({
    zoneId: new FormControl<string | null>(null),
    rowId: new FormControl<string | null>({ value: null, disabled: true }),
  });

  readonly searchLoading = signal(false);
  readonly searchItems = signal<readonly MapSearchPlantDto[]>([]);
  readonly searchTruncated = signal(false);
  readonly searchError = signal<PlantFailure | null>(null);
  readonly hasSearched = signal(false);

  readonly searchRowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly searchRowsLoading = signal(false);
  readonly searchRowsFailed = signal(false);

  readonly inspectorRowOptions = signal<PlantingRowLookupOption[]>([]);
  readonly inspectorRowsLoading = signal(false);
  readonly inspectorRowsFailed = signal(false);

  readonly positionsLoading = signal(false);
  readonly positionsError = signal<PlantFailure | null>(null);
  readonly positionsSnapshot = signal<PlantRowPositionsSnapshot | null>(null);
  readonly inspectedZoneId = signal<string | null>(null);
  readonly inspectedRowId = signal<string | null>(null);

  /** Canonical base routes for plant management child workflows. */
  readonly plantsBaseRoute = ROUTES_REGISTRY.orchardPlants.router;
  readonly registerRoute = ROUTES_REGISTRY.orchardPlantRegister.router;
  readonly positionBaseRoute = `${ROUTES_REGISTRY.orchardPlants.router}/positions`;
  readonly mapRoute = ROUTES_REGISTRY.orchardMap.router;

  /** Mutable shallow copy of zone options bound to PrimeNG Select controls. */
  readonly zoneOptions = computed<ZoneLookupOption[]>(() => [...this.service.zones().options]);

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

  /** Resets workspace search and inspector state when orchard context changes. */
  private resetWorkspaceState(): void {
    this.resetSearch();
    this.inspectorForm.reset({
      zoneId: null,
      rowId: null,
    });
    this.inspectorForm.controls.rowId.disable({ emitEvent: false });
    this.inspectorRowOptions.set([]);
    this.inspectorRowsFailed.set(false);
    this.positionsSnapshot.set(null);
    this.positionsError.set(null);
    this.inspectedZoneId.set(null);
    this.inspectedRowId.set(null);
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

  /** Clears search criteria and returns to the search guidance without fetching plants. */
  resetSearch(): void {
    this.searchForm.reset({
      zoneId: null,
      rowId: null,
      lifecycleStatuses: [],
      searchTerm: '',
    });
    this.searchForm.controls.rowId.disable({ emitEvent: false });
    this.searchRowOptions.set([]);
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
    const raw = this.searchForm.getRawValue();
    const filter: PlantSearchFilter = {
      zoneId: raw.zoneId?.trim() || null,
      rowId: raw.rowId?.trim() || null,
      lifecycleStatuses: [...raw.lifecycleStatuses],
      searchTerm: raw.searchTerm.trim(),
    };

    if (!filter.zoneId && !filter.rowId && !filter.lifecycleStatuses.length && !filter.searchTerm) {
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
   * Handles zone selection changes in the row position inspector and loads available rows.
   *
   * @param zoneId - Newly selected zone UUID or null.
   * @returns {Promise<void>} Completes once row options finish loading.
   */
  async onInspectorZoneChange(zoneId: string | null): Promise<void> {
    this.inspectorForm.controls.rowId.setValue(null);
    this.inspectorRowOptions.set([]);
    this.inspectorRowsFailed.set(false);
    this.positionsSnapshot.set(null);
    this.positionsError.set(null);
    this.inspectedZoneId.set(zoneId);
    this.inspectedRowId.set(null);

    if (!zoneId) {
      this.inspectorForm.controls.rowId.disable({ emitEvent: false });
      return;
    }

    this.inspectorForm.controls.rowId.enable({ emitEvent: false });
    this.inspectorRowsLoading.set(true);
    const res = await this.service.loadPlantingRows(zoneId, this.isOwned);
    if (!this.isOwned()) {
      return;
    }
    this.inspectorRowsLoading.set(false);
    if (res.ok) {
      this.inspectorRowOptions.set([...res.value]);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.inspectorRowsFailed.set(true);
    }
  }

  /**
   * Handles planting row selection changes in the inspector and fetches configured physical positions.
   *
   * @param rowId - Selected planting row UUID or null.
   * @returns {Promise<void>} Completes once position snapshot settles.
   */
  async onInspectorRowChange(rowId: string | null): Promise<void> {
    const zoneId = this.inspectorForm.controls.zoneId.value;
    this.inspectedZoneId.set(zoneId);
    this.inspectedRowId.set(rowId);
    this.positionsSnapshot.set(null);
    this.positionsError.set(null);

    if (!zoneId || !rowId) {
      return;
    }

    await this.loadInspectorPositions(zoneId, rowId);
  }

  /**
   * Reloads physical positions for the currently selected inspector zone and row.
   *
   * @returns {Promise<void>} Completes once positions reload.
   */
  async reloadInspectorPositions(): Promise<void> {
    const zoneId = this.inspectedZoneId();
    const rowId = this.inspectedRowId();
    if (!zoneId || !rowId) {
      return;
    }
    await this.loadInspectorPositions(zoneId, rowId);
  }

  /**
   * Fetches physical positions for a zone + row pair into inspector state.
   *
   * @param zoneId - Selected zone UUID.
   * @param rowId - Selected planting row UUID.
   * @returns {Promise<void>} Completes once snapshot state updates.
   */
  private async loadInspectorPositions(zoneId: string, rowId: string): Promise<void> {
    this.positionsLoading.set(true);
    this.positionsError.set(null);
    const res = await this.service.loadRowPositions(zoneId, rowId, this.isOwned);
    if (!this.isOwned()) {
      return;
    }
    this.positionsLoading.set(false);
    if (res.ok) {
      this.positionsSnapshot.set(res.value);
      return;
    }
    if (res.error.kind !== 'discarded') {
      this.positionsError.set(res.error);
    }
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
}
