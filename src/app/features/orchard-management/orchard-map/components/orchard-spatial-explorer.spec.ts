import { getDebugNode, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MapSearchResultResponse as MapSearchResultDto } from '@api/models/map-search-result-response';
import { OrchardSpatialSummaryResponse as OrchardSpatialSummaryDto } from '@api/models/orchard-spatial-summary-response';
import { provideTranslateService } from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { SpatialMapTargetEvent } from '../models/orchard-spatial-explorer.model';
import {
  FruitTypeLookupOption,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { OrchardSpatialExplorerService } from '../services/orchard-spatial-explorer.service';
import { OrchardSpatialExplorer } from './orchard-spatial-explorer';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const FT_DURIAN_ID = '44444444-4444-4444-8444-444444444441';
const FT_MANGO_ID = '44444444-4444-4444-8444-444444444442';
const VAR_RI6_ID = '55555555-5555-4555-8555-555555555551';
const VAR_CAT_LOC_ID = '55555555-5555-4555-8555-555555555552';

const SAMPLE_SUMMARY: OrchardSpatialSummaryDto = {
  orchardId: ORCHARD_ID,
  orchardName: 'Orchard Alpha',
  hasBoundary: true,
  hasSpatialData: true,
  filterApplied: { zoneId: null, fruitTypeId: FT_DURIAN_ID, varietyId: VAR_RI6_ID },
  physicalMetrics: {
    totalZones: 2,
    totalPlantingRows: 5,
    totalTreePositions: 40,
    physicalOccupiedPositions: 30,
    physicalEmptyPositions: 10,
    physicalOccupancyRatePercentage: 75,
    emptyPositionsLocateCriteria: {
      zoneId: null,
      rowId: null,
      fruitTypeId: null,
      varietyId: null,
      isEmptyPosition: true,
      lifecycleStatuses: [],
      objectTypes: ['Position'],
    },
  },
  filteredPlantMetrics: {
    matchingActivePlantsCount: 24,
    matchingPlantsLifecycleBreakdown: {
      activeCount: 24,
      deadCount: 2,
      removedCount: 1,
      endedCount: 3,
      totalHistoricalPlantsCount: 27,
      deadPlantsLocateCriteria: {
        zoneId: null,
        rowId: null,
        fruitTypeId: FT_DURIAN_ID,
        varietyId: VAR_RI6_ID,
        isEmptyPosition: false,
        lifecycleStatuses: ['Dead'],
        objectTypes: ['Plant'],
      },
      removedPlantsLocateCriteria: {
        zoneId: null,
        rowId: null,
        fruitTypeId: FT_DURIAN_ID,
        varietyId: VAR_RI6_ID,
        isEmptyPosition: false,
        lifecycleStatuses: ['Removed'],
        objectTypes: ['Plant'],
      },
      endedPlantsLocateCriteria: {
        zoneId: null,
        rowId: null,
        fruitTypeId: FT_DURIAN_ID,
        varietyId: VAR_RI6_ID,
        isEmptyPosition: false,
        lifecycleStatuses: ['Ended'],
        objectTypes: ['Plant'],
      },
    },
  },
  fruitTypeBreakdown: [
    {
      fruitTypeId: FT_DURIAN_ID,
      fruitTypeName: 'Durian',
      varietyCount: 1,
      activePlantCount: 24,
      percentageOfActivePlants: 100,
      locateCriteria: {
        zoneId: null,
        rowId: null,
        fruitTypeId: FT_DURIAN_ID,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: ['Active'],
        objectTypes: ['Plant'],
      },
    },
  ],
  varietyBreakdown: [
    {
      varietyId: VAR_RI6_ID,
      varietyName: 'Ri6 Durian',
      fruitTypeId: FT_DURIAN_ID,
      fruitTypeName: 'Durian',
      activePlantCount: 24,
      percentageOfActivePlants: 100,
      locateCriteria: {
        zoneId: null,
        rowId: null,
        fruitTypeId: FT_DURIAN_ID,
        varietyId: VAR_RI6_ID,
        isEmptyPosition: null,
        lifecycleStatuses: ['Active'],
        objectTypes: ['Plant'],
      },
    },
  ],
  zoneBreakdown: [
    {
      zoneId: ZONE_ID,
      zoneName: 'Zone Alpha',
      rowCount: 3,
      totalPositions: 20,
      occupiedPositions: 15,
      emptyPositions: 5,
      activePlantCount: 15,
      locateCriteria: {
        zoneId: ZONE_ID,
        rowId: null,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Zone', 'Row', 'Position', 'Plant'],
      },
    },
  ],
  rowBreakdown: [
    {
      rowId: ROW_ID,
      rowName: 'Row 1',
      zoneId: ZONE_ID,
      zoneName: 'Zone Alpha',
      totalPositions: 10,
      occupiedPositions: 8,
      emptyPositions: 2,
      activePlantCount: 8,
      locateCriteria: {
        zoneId: ZONE_ID,
        rowId: ROW_ID,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Row', 'Position', 'Plant'],
      },
    },
  ],
  totalFruitTypesInScope: 1,
  totalVarietiesInScope: 1,
  totalZonesInScope: 1,
  totalRowsInScope: 1,
  isFruitTypeBreakdownTruncated: false,
  isVarietyBreakdownTruncated: false,
  isZoneBreakdownTruncated: false,
  isRowBreakdownTruncated: false,
};

const SAMPLE_SEARCH_RESULT: MapSearchResultDto = {
  hasBoundary: true,
  truncatedTypes: [],
  zones: [
    {
      id: ZONE_ID,
      zoneName: 'Zone Alpha',
      polygon: {
        type: 'Polygon',
        coordinates: [
          [
            [106.6, 10.7],
            [106.61, 10.71],
          ],
        ],
      },
    },
  ],
  rows: [],
  positions: [],
  plants: [],
};

describe('OrchardSpatialExplorer', () => {
  let fixture: ComponentFixture<OrchardSpatialExplorer>;
  let component: OrchardSpatialExplorer;
  let loadSummarySpy: ReturnType<typeof vi.fn<OrchardSpatialExplorerService['loadSummary']>>;
  let searchObjectsSpy: ReturnType<typeof vi.fn<OrchardSpatialExplorerService['searchObjects']>>;
  let loadRowsSpy: ReturnType<typeof vi.fn<OrchardSpatialExplorerService['loadRowsForZone']>>;
  let ensureLookupsSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    ensureLookupsSpy = vi.fn().mockResolvedValue(undefined);
    loadSummarySpy = vi.fn().mockResolvedValue({ ok: true, value: SAMPLE_SUMMARY });
    searchObjectsSpy = vi.fn().mockResolvedValue({ ok: true, value: SAMPLE_SEARCH_RESULT });
    loadRowsSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: [
        { id: ROW_ID, zoneId: ZONE_ID, name: 'Row 1', label: 'Row 1' },
      ] satisfies PlantingRowLookupOption[],
    });

    const fruitTypesSignal = signal<LookupCollectionState<FruitTypeLookupOption>>({
      options: [
        { id: FT_DURIAN_ID, name: 'Durian', label: 'Durian' },
        { id: FT_MANGO_ID, name: 'Mango', label: 'Mango' },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    const varietiesSignal = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VAR_RI6_ID,
          name: 'Ri6 Durian',
          fruitTypeId: FT_DURIAN_ID,
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian',
        },
        {
          id: VAR_CAT_LOC_ID,
          name: 'Xoài Cát Lộc',
          fruitTypeId: FT_MANGO_ID,
          fruitTypeName: 'Mango',
          label: 'Xoài Cát Lộc',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    await TestBed.configureTestingModule({
      imports: [OrchardSpatialExplorer],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: OrchardSpatialExplorerService,
          useValue: {
            fruitTypes: fruitTypesSignal.asReadonly(),
            varieties: varietiesSignal.asReadonly(),
            ensureCatalogLookups: ensureLookupsSpy,
            loadSummary: loadSummarySpy,
            searchObjects: searchObjectsSpy,
            loadRowsForZone: loadRowsSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrchardSpatialExplorer);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('orchardId', ORCHARD_ID);
    fixture.componentRef.setInput('zones', [{ id: ZONE_ID, zoneName: 'Zone Alpha' }]);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('loads catalog lookups and summary only once opened and filters varieties by fruitTypeId', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    expect(ensureLookupsSpy).not.toHaveBeenCalled();
    expect(loadSummarySpy).not.toHaveBeenCalled();

    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(ensureLookupsSpy).toHaveBeenCalledTimes(1);
    expect(loadSummarySpy).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[data-testid="spatial-locate-dead-plants"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="spatial-locate-removed-plants"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="spatial-locate-ended-plants"]')).toBeNull();

    component.summaryForm.controls.varietyId.setValue(VAR_CAT_LOC_ID);
    component.summaryForm.controls.fruitTypeId.setValue(FT_DURIAN_ID);
    fixture.detectChanges();

    expect(component.summaryForm.controls.varietyId.value).toBeNull();
    expect(component.summaryVarietyOptions().map((v) => v.id)).toEqual([VAR_RI6_ID]);
  });

  it('hands off Locate verbatim from SpatialLocateCriteriaDto without leaking summary fruitTypeId/varietyId onto physical Zone locate (AC44-05)', async () => {
    const emittedTargets: SpatialMapTargetEvent[] = [];
    component.locateTarget.subscribe((ev) => emittedTargets.push(ev));

    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    // User filtered Summary by FruitType/Variety before clicking Locate on Zone breakdown
    component.summaryForm.controls.fruitTypeId.setValue(FT_DURIAN_ID);
    component.summaryForm.controls.varietyId.setValue(VAR_RI6_ID);
    await component.applySummaryFilters();
    fixture.detectChanges();

    const focusSpy = vi.fn();
    component.focusBounds.subscribe(focusSpy);

    const locateZoneBtn = document.body.querySelector(
      `[data-testid="spatial-locate-zone-${ZONE_ID}"]`,
    );
    expect(locateZoneBtn).toBeTruthy();
    if (locateZoneBtn instanceof HTMLElement) {
      locateZoneBtn.click();
    }
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.activeTab()).toBe('search');
    expect(component.searchForm.controls.fruitTypeId.value).toBeNull();
    expect(component.searchForm.controls.varietyId.value).toBeNull();
    expect(searchObjectsSpy).toHaveBeenLastCalledWith(
      ORCHARD_ID,
      {
        searchTerm: '',
        zoneId: ZONE_ID,
        rowId: null,
        fruitTypeId: null,
        varietyId: null,
        isEmptyPosition: null,
        lifecycleStatuses: [],
        objectTypes: ['Zone', 'Row', 'Position', 'Plant'],
      },
      expect.any(Function),
    );
    expect(focusSpy).toHaveBeenCalledWith([
      [106.6, 10.7],
      [106.61, 10.71],
    ]);

    const locateResultBtn = document.body.querySelector(
      `[data-testid="map-search-locate-zone-${ZONE_ID}"]`,
    );
    expect(locateResultBtn).toBeTruthy();
    if (locateResultBtn instanceof HTMLElement) {
      locateResultBtn.click();
    }
    expect(emittedTargets).toEqual([
      {
        kind: 'zone',
        zoneId: ZONE_ID,
        points: [
          [106.6, 10.7],
          [106.61, 10.71],
        ],
      },
    ]);
  });

  it('prevents calling orchardMapSearch when only objectTypes are set and displays validation guidance', async () => {
    component.visible.set(true);
    component.activeTab.set('search');
    fixture.detectChanges();
    await fixture.whenStable();

    component.searchForm.controls.objectTypes.setValue(['Zone']);
    await component.applySearch();
    fixture.detectChanges();

    expect(searchObjectsSpy).not.toHaveBeenCalled();
    expect(component.searchGuidanceError()).toBe(
      'Enter a keyword or select at least one filter to search map objects.',
    );
  });

  it('toggles active-tab primary fill symmetrically when switching between Search and Summary', async () => {
    component.activeTab.set('search');
    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const summaryTab = document.body.querySelector('[data-testid="spatial-explorer-tab-summary"]');
    const searchTab = document.body.querySelector('[data-testid="spatial-explorer-tab-search"]');
    expect(summaryTab instanceof HTMLButtonElement).toBe(true);
    expect(searchTab instanceof HTMLButtonElement).toBe(true);
    if (!(summaryTab instanceof HTMLButtonElement) || !(searchTab instanceof HTMLButtonElement)) {
      return;
    }

    expect(searchTab.getAttribute('aria-selected')).toBe('true');
    expect(searchTab.classList.contains('bg-primary')).toBe(true);
    expect(searchTab.classList.contains('p-button-text')).toBe(false);
    expect(summaryTab.getAttribute('aria-selected')).toBe('false');
    expect(summaryTab.classList.contains('bg-transparent')).toBe(true);

    summaryTab.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(summaryTab.getAttribute('aria-selected')).toBe('true');
    expect(summaryTab.classList.contains('bg-primary')).toBe(true);
    expect(summaryTab.classList.contains('p-button-text')).toBe(false);
    expect(searchTab.getAttribute('aria-selected')).toBe('false');
    expect(searchTab.classList.contains('bg-transparent')).toBe(true);
    expect(searchTab.classList.contains('bg-primary')).toBe(false);

    searchTab.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(searchTab.getAttribute('aria-selected')).toBe('true');
    expect(searchTab.classList.contains('bg-primary')).toBe(true);
    expect(searchTab.classList.contains('p-button-text')).toBe(false);
    expect(summaryTab.getAttribute('aria-selected')).toBe('false');
    expect(summaryTab.classList.contains('bg-transparent')).toBe(true);
    expect(summaryTab.classList.contains('bg-primary')).toBe(false);
  });

  it('opens and clears zone rows from the map without requiring fruit type for variety', async () => {
    component.visible.set(true);
    component.activeTab.set('search');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.body.querySelector('#map-search-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(component.searchForm.controls.varietyId.enabled).toBe(true);
    component.searchForm.controls.varietyId.setValue(VAR_RI6_ID);
    await component.applySearch();
    expect(searchObjectsSpy).toHaveBeenLastCalledWith(
      ORCHARD_ID,
      expect.objectContaining({
        fruitTypeId: null,
        varietyId: VAR_RI6_ID,
      }),
      expect.any(Function),
    );
    component.onSearchZonePicked(ZONE_ID);
    await fixture.whenStable();
    expect(document.body.querySelector('#map-search-row-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    component.searchForm.controls.rowId.setValue(ROW_ID);
    component.onSearchZonePicked(ZONE_ID);
    expect(component.searchForm.controls.rowId.value).toBe(ROW_ID);
    component.searchForm.controls.rowId.markAsTouched();
    component.searchForm.controls.rowId.markAsDirty();
    const rowInput = document.body.querySelector<HTMLElement>('#map-search-row');
    const rowHost = rowInput?.closest('p-select');
    const select = rowHost ? getDebugNode(rowHost)?.injector.get(Select) : undefined;
    expect(select).toBeInstanceOf(Select);
    const overlay = document.createElement('div');
    select?.overlayOptions?.onBeforeShow?.({ overlay });
    rowInput?.focus();
    expect(document.activeElement?.id).toBe('map-search-row');
    component.onSearchZonePicked(null);
    await fixture.whenStable();
    expect(document.activeElement?.id).toBe('map-search-zone');
    expect(document.body.querySelector('#map-search-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(component.searchForm.controls.rowId.value).toBeNull();
    expect(component.searchForm.controls.rowId.pristine).toBe(true);
    expect(component.searchForm.controls.rowId.untouched).toBe(true);
    expect(component.searchForm.controls.varietyId.value).toBe(VAR_RI6_ID);
    expect(overlay.hasAttribute('inert')).toBe(true);

    component.onSearchZonePicked(ZONE_ID);
    await fixture.whenStable();
    expect(document.body.querySelector('#map-search-row')).toBe(rowInput);

    const rowControl = component.searchForm.controls.rowId;
    // PrimeNG touches the CVA immediately before emitting onHide after the leave animation.
    rowControl.markAsTouched();
    select?.onHide.emit();
    expect(rowControl.value).toBeNull();
    expect(rowControl.pristine).toBe(true);
    expect(rowControl.untouched).toBe(true);

    rowInput?.focus();
    document.body.querySelector<HTMLElement>('#map-search-zone')?.focus();
    expect(rowControl.touched).toBe(true);
    select?.onHide.emit();
    expect(rowControl.touched).toBe(true);
  });

  it('keeps a row-only Locate context visible and clears it on Reset', async () => {
    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    await component.onLocateCriteria({
      zoneId: null,
      rowId: ROW_ID,
      varietyId: null,
      isEmptyPosition: null,
      lifecycleStatuses: [],
      objectTypes: ['Row'],
    });
    await fixture.whenStable();
    expect(component.searchForm.controls.rowId.value).toBe(ROW_ID);
    expect(component.searchForm.controls.rowId.enabled).toBe(true);
    expect(document.body.querySelector('#map-search-row-fields')?.hasAttribute('inert')).toBe(
      false,
    );
    component.resetSearch();
    await fixture.whenStable();
    expect(document.body.querySelector('#map-search-row-fields')?.hasAttribute('inert')).toBe(true);
  });

  it('keeps new row choices when an older zone response arrives last', async () => {
    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    type Result = Awaited<ReturnType<OrchardSpatialExplorerService['loadRowsForZone']>>;
    let resolveOld: (result: Result) => void = () => undefined;
    loadRowsSpy.mockReturnValueOnce(
      new Promise<Result>((resolve) => {
        resolveOld = resolve;
      }),
    );
    component.onSearchZonePicked(ZONE_ID);
    const ownsOld = loadRowsSpy.mock.calls[0]?.[2];
    const nextZone = '22222222-2222-4222-8222-222222222299';
    component.onSearchZonePicked(nextZone);
    await fixture.whenStable();
    expect(ownsOld?.()).toBe(false);
    resolveOld({ ok: true, value: [] });
    await fixture.whenStable();
    expect(component.searchRowOptions().map((row) => row.id)).toEqual([ROW_ID]);
    expect(component.searchRowsLoading()).toBe(false);
    expect(component.searchRowsFailed()).toBe(false);
  });
});
