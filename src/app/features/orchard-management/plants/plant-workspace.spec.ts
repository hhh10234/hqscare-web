import { Location } from '@angular/common';
import { getDebugNode, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { PlantingRowLookupOption } from '@core/care-tasks/models/care-task.model';
import { ZoneLookupOption } from '@core/crop-seasons/models/crop-season.model';
import { PlantOrchardState, PlantSearchFilter } from './models/plant.model';
import {
  FruitTypeLookupOption,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { OrchardContextService } from '@core/orchard-context/services/orchard-context.service';
import { OrchardMapDeepLinkService } from '../orchard-map/services/orchard-map-deep-link.service';
import { PlantService } from './services/plant.service';
import { PlantWorkspace } from './plant-workspace';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_ID = '22222222-2222-4222-8222-222222222222';
const ROW_ID = '33333333-3333-4333-8333-333333333333';
const PLANT_ID = '44444444-4444-4444-8444-444444444444';
const POS_OCCUPIED_ID = '55555555-5555-4555-8555-555555555551';
const SEARCH_GUIDANCE = 'Enter a keyword or select a filter to find plants.';
const NO_MATCHES = 'No plants match the active filters';

describe('PlantWorkspace', () => {
  let fixture: ComponentFixture<PlantWorkspace>;
  let component: PlantWorkspace;
  let orchardState: ReturnType<typeof signal<PlantOrchardState>>;
  let orchardId: ReturnType<typeof signal<string | null>>;
  let zonesState: ReturnType<typeof signal<LookupCollectionState<ZoneLookupOption>>>;
  let fruitTypesState: ReturnType<typeof signal<LookupCollectionState<FruitTypeLookupOption>>>;
  let varietiesState: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let rowsState: ReturnType<typeof signal<LookupCollectionState<PlantingRowLookupOption>>>;
  let searchPlantsSpy: ReturnType<typeof vi.fn<PlantService['searchPlants']>>;
  let ensureZonesSpy: ReturnType<typeof vi.fn<PlantService['ensureZones']>>;
  let ensureFruitTypesSpy: ReturnType<typeof vi.fn<PlantService['ensureFruitTypes']>>;
  let ensureVarietiesSpy: ReturnType<typeof vi.fn<PlantService['ensureVarieties']>>;
  let loadPlantingRowsSpy: ReturnType<typeof vi.fn<PlantService['loadPlantingRows']>>;

  beforeEach(async () => {
    orchardState = signal<PlantOrchardState>('ready');
    orchardId = signal<string | null>(ORCHARD_ID);
    ensureZonesSpy = vi.fn<PlantService['ensureZones']>().mockResolvedValue(undefined);
    ensureFruitTypesSpy = vi.fn<PlantService['ensureFruitTypes']>().mockResolvedValue(undefined);
    ensureVarietiesSpy = vi.fn<PlantService['ensureVarieties']>().mockResolvedValue(undefined);
    searchPlantsSpy = vi.fn<PlantService['searchPlants']>().mockResolvedValue({
      ok: true,
      value: {
        truncated: true,
        items: [
          {
            id: PLANT_ID,
            zoneId: ZONE_ID,
            rowId: ROW_ID,
            positionId: POS_OCCUPIED_ID,
            positionCode: 12,
            varietyId: '66666666-6666-4666-8666-666666666666',
            varietyName: 'Ri6 Durian',
            rowName: 'Row 1',
            zoneName: 'Zone A',
            lifecycleStatus: 'Active',
            plantingDate: '2026-11-26',
            statusEffectiveDate: '2026-11-26',
            location: { type: 'Point', coordinates: [106, 10] },
          },
        ],
      },
    });
    const rows: PlantingRowLookupOption[] = [
      { id: ROW_ID, zoneId: ZONE_ID, name: 'Row 1', label: 'Row 1' },
    ];
    loadPlantingRowsSpy = vi.fn().mockResolvedValue({ ok: true, value: rows });

    zonesState = signal<LookupCollectionState<ZoneLookupOption>>({
      options: [{ id: ZONE_ID, name: 'Zone A', label: 'Zone A' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    fruitTypesState = signal<LookupCollectionState<FruitTypeLookupOption>>({
      options: [
        { id: 'ft-durian', name: 'Durian', label: 'Durian' },
        { id: 'ft-mango', name: 'Mango', label: 'Mango' },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    varietiesState = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: 'var-ri6',
          name: 'Ri6 Durian',
          fruitTypeId: 'ft-durian',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian',
        },
        {
          id: 'var-cat-loc',
          name: 'Xoài Cát Lộc',
          fruitTypeId: 'ft-mango',
          fruitTypeName: 'Mango',
          label: 'Xoài Cát Lộc',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    rowsState = signal<LookupCollectionState<PlantingRowLookupOption>>({
      options: rows,
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    await TestBed.configureTestingModule({
      imports: [PlantWorkspace],
      providers: [
        provideRouter([{ path: 'orchard-management/plants', component: PlantWorkspace }]),
        provideTranslateService(),
        OrchardMapDeepLinkService,
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1).asReadonly(),
          },
        },
        {
          provide: OrchardContextService,
          useValue: {
            orchardId: orchardId.asReadonly(),
          },
        },
        {
          provide: PlantService,
          useValue: {
            orchardState,
            orchardId,
            orchardName: signal('Orchard Alpha'),
            zones: zonesState,
            fruitTypes: fruitTypesState,
            varieties: varietiesState,
            rows: rowsState,
            init: vi.fn().mockResolvedValue(ORCHARD_ID),
            retryContext: vi.fn().mockResolvedValue(ORCHARD_ID),
            ensureZones: ensureZonesSpy,
            ensureFruitTypes: ensureFruitTypesSpy,
            ensureVarieties: ensureVarietiesSpy,
            reloadZones: vi.fn().mockResolvedValue(undefined),
            searchPlants: searchPlantsSpy,
            loadPlantingRows: loadPlantingRowsSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlantWorkspace);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('loads zone options on entry without searching and omits Inspect row positions section', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(ensureZonesSpy).toHaveBeenCalledTimes(1);
    expect(ensureFruitTypesSpy).toHaveBeenCalledTimes(1);
    expect(ensureVarietiesSpy).toHaveBeenCalledTimes(1);
    expect(searchPlantsSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(SEARCH_GUIDANCE);
    expect(fixture.nativeElement.textContent).not.toContain(NO_MATCHES);
    expect(fixture.nativeElement.textContent).not.toContain('Inspect row positions');
  });

  it('hydrates applied search and restores it through Back while retaining unrelated URL state', async () => {
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const initialUrl = `/orchard-management/plants?ZoneId=${ZONE_ID}&RowId=${ROW_ID}&LifecycleStatuses=Active&LifecycleStatuses=invalid&SearchTerm=Ri6&view=keep#results`;
    const harness = await RouterTestingHarness.create();
    const routed = await harness.navigateByUrl(initialUrl, PlantWorkspace);
    expect(searchPlantsSpy).toHaveBeenCalledExactlyOnceWith(
      { zoneId: ZONE_ID, rowId: ROW_ID, lifecycleStatuses: ['Active'], searchTerm: 'Ri6' },
      expect.any(Function),
    );
    expect(routed.searchForm.getRawValue()).toMatchObject({
      zoneId: ZONE_ID,
      rowId: ROW_ID,
      lifecycleStatuses: ['Active'],
      searchTerm: 'Ri6',
    });

    routed.searchForm.controls.searchTerm.setValue('Pomelo');
    expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
    await routed.applySearch();
    await harness.fixture.whenStable();
    const updated = router.parseUrl(router.url);
    expect(updated.queryParamMap.get('SearchTerm')).toBe('Pomelo');
    expect(updated.queryParamMap.get('view')).toBe('keep');
    expect(updated.fragment).toBe('results');
    expect(searchPlantsSpy).toHaveBeenCalledTimes(2);

    location.back();
    await vi.waitFor(() => expect(routed.searchForm.controls.searchTerm.value).toBe('Ri6'));
    expect(searchPlantsSpy).toHaveBeenCalledTimes(3);
    location.forward();
    await vi.waitFor(() => expect(routed.searchForm.controls.searchTerm.value).toBe('Pomelo'));
    expect(searchPlantsSpy).toHaveBeenCalledTimes(4);

    await harness.navigateByUrl(
      '/orchard-management/plants?ZoneId=invalid&SearchTerm=a&SearchTerm=b',
      PlantWorkspace,
    );
    expect(routed.searchForm.controls.searchTerm.value).toBe('');
    expect(routed.searchForm.controls.zoneId.value).toBeNull();
    expect(searchPlantsSpy).toHaveBeenCalledTimes(4);
  });

  it('does not search on empty or whitespace-only submit', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Expected plant workspace element');
    const searchForm = root.querySelector('form');
    expect(searchForm).not.toBeNull();
    searchForm?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    component.searchForm.controls.searchTerm.setValue('  \t  ');
    searchForm?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(searchPlantsSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(SEARCH_GUIDANCE);
    expect(component.hasSearched()).toBe(false);
  });

  it('searches with a trimmed keyword, renders results/truncation/detail links, and stages deep-link navigation to /orchard-management/orchard-map?mode=positions', async () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const deepLink = TestBed.inject(OrchardMapDeepLinkService);

    fixture.detectChanges();
    await fixture.whenStable();
    component.searchForm.controls.searchTerm.setValue('  Ri6  ');
    await component.applySearch();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(searchPlantsSpy).toHaveBeenCalledExactlyOnceWith(
      { zoneId: null, rowId: null, lifecycleStatuses: [], searchTerm: 'Ri6' },
      expect.any(Function),
    );
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('#12');
    expect(text).toContain('Zone A / Row 1');
    expect(text).toContain('Ri6 Durian');
    expect(text).toContain('26/11/2026');
    expect(text).toContain('Search results reached the maximum display limit');
    expect(text).not.toContain('Inspect row positions');

    const root: unknown = fixture.nativeElement;
    const detail =
      root instanceof HTMLElement
        ? root.querySelector<HTMLAnchorElement>('tbody a[href][aria-label="View details"]')
        : null;
    expect(detail?.getAttribute('href')).toBe(`/orchard-management/plants/${PLANT_ID}`);
    expect(detail?.tabIndex).toBe(0);
    expect(detail?.querySelector('[tabindex], button, a')).toBeNull();

    const registerBtn =
      root instanceof HTMLElement
        ? root.querySelector('[data-testid="plant-workspace-register-btn"]')
        : null;
    expect(registerBtn).toBeTruthy();
    await component.onOpenRegisterOnMap();
    expect(deepLink.consumeIntent()).toEqual({
      subView: 'register',
      zoneId: null,
      rowId: null,
      positionId: null,
      sessionEpoch: 1,
      orchardId: ORCHARD_ID,
    });
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { mode: 'positions' },
    });

    await component.onOpenPositionHistoryOnMap(POS_OCCUPIED_ID, ZONE_ID, ROW_ID);
    expect(deepLink.consumeIntent()).toEqual({
      subView: 'history',
      zoneId: ZONE_ID,
      rowId: ROW_ID,
      positionId: POS_OCCUPIED_ID,
      sessionEpoch: 1,
      orchardId: ORCHARD_ID,
    });
  });

  it.each<{ name: string; filter: Partial<PlantSearchFilter> }>([
    { name: 'zone', filter: { zoneId: ZONE_ID } },
    { name: 'row', filter: { rowId: ROW_ID } },
    { name: 'lifecycle status', filter: { lifecycleStatuses: ['Active'] } },
  ])(
    'searches by $name without a keyword and shows a distinct no-results state',
    async ({ filter }) => {
      searchPlantsSpy.mockResolvedValue({ ok: true, value: { items: [], truncated: false } });
      fixture.detectChanges();
      await fixture.whenStable();
      component.searchForm.patchValue({
        ...filter,
        lifecycleStatuses: [...(filter.lifecycleStatuses ?? [])],
        searchTerm: '  ',
      });
      await component.applySearch();
      await fixture.whenStable();

      expect(searchPlantsSpy).toHaveBeenCalledExactlyOnceWith(
        { zoneId: null, rowId: null, lifecycleStatuses: [], ...filter, searchTerm: '' },
        expect.any(Function),
      );
      const root: unknown = fixture.nativeElement;
      if (!(root instanceof HTMLElement)) throw new Error('Expected plant workspace element');
      expect(root.textContent).toContain(NO_MATCHES);
      expect(root.textContent).not.toContain(SEARCH_GUIDANCE);

      const clearFilters = Array.from(root.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Clear filters',
      );
      expect(clearFilters).toBeDefined();
      clearFilters?.click();
      await fixture.whenStable();

      expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
      expect(root.textContent).toContain(SEARCH_GUIDANCE);
      expect(root.textContent).not.toContain(NO_MATCHES);
    },
  );

  it('shows a real search failure and trace, then clears them on Reset without searching again', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { 'Trace ID: {{traceId}}': 'Trace ID: {{traceId}}' });
    translate.use('en');
    searchPlantsSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Submitted data is invalid.',
        traceId: 'trace-search',
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    component.searchForm.controls.searchTerm.setValue('pomelo');
    await component.applySearch();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Submitted data is invalid.');
    expect(fixture.nativeElement.textContent).not.toContain('trace-search');
    expect(fixture.nativeElement.textContent).not.toContain(NO_MATCHES);
    expect(fixture.nativeElement.textContent).not.toContain(SEARCH_GUIDANCE);

    component.resetSearch();
    await fixture.whenStable();

    expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
    expect(component.searchError()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('trace-search');
    expect(fixture.nativeElement.textContent).toContain(SEARCH_GUIDANCE);
  });

  it('ignores a search response that arrives after Reset, even without a replacement search', async () => {
    type SearchResult = Awaited<ReturnType<PlantService['searchPlants']>>;
    let resolveSearch: (result: SearchResult) => void = () => undefined;
    searchPlantsSpy.mockReturnValueOnce(
      new Promise<SearchResult>((resolve) => {
        resolveSearch = resolve;
      }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    component.searchForm.controls.searchTerm.setValue('pomelo');
    const pendingSearch = component.applySearch();
    const ownsSearch = searchPlantsSpy.mock.calls[0]?.[1];
    expect(ownsSearch?.()).toBe(true);
    expect(component.searchLoading()).toBe(true);
    await fixture.whenStable();

    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Expected plant workspace element');
    const reset = Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Reset',
    );
    expect(reset?.disabled).toBe(false);
    reset?.click();
    expect(ownsSearch?.()).toBe(false);
    expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
    expect(component.searchLoading()).toBe(false);

    resolveSearch({ ok: true, value: { items: [], truncated: true } });
    await pendingSearch;
    await fixture.whenStable();

    expect(component.hasSearched()).toBe(false);
    expect(component.searchTruncated()).toBe(false);
    expect(root.textContent).toContain(SEARCH_GUIDANCE);
    expect(root.textContent).not.toContain(NO_MATCHES);
  });

  it('submits the projected search form exactly once with its native submit button', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const keyword = root.querySelector<HTMLInputElement>('app-filter #plant-search-term');
    const submit = root.querySelector<HTMLButtonElement>('app-filter button[type="submit"]');
    if (!keyword || !submit) throw new Error('Projected plant search controls are missing');
    keyword.value = 'Mango';
    keyword.dispatchEvent(new Event('input', { bubbles: true }));
    submit.click();
    await fixture.whenStable();
    expect(searchPlantsSpy).toHaveBeenCalledTimes(1);
    expect(searchPlantsSpy.mock.calls[0]).toContainEqual(
      expect.objectContaining({ searchTerm: 'Mango' }),
    );
  });

  it('uses aria-labelledby spans for p-select filters and id/name attributes on p-multiselect without label[for] mismatches', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root: unknown = fixture.nativeElement;
    expect(root instanceof HTMLElement).toBe(true);
    if (!(root instanceof HTMLElement)) {
      return;
    }

    expect(root.querySelector('label[for="plant-search-zone"]')).toBeNull();
    expect(root.querySelector('label[for="plant-search-row"]')).toBeNull();
    expect(root.querySelector('#plant-search-zone-label')).toBeTruthy();
    expect(root.querySelector('#plant-search-row-label')).toBeTruthy();

    const zoneCombobox = root.querySelector('#plant-search-zone[role="combobox"]');
    const rowCombobox = root.querySelector('#plant-search-row[role="combobox"]');
    expect(zoneCombobox?.getAttribute('aria-labelledby')).toBe('plant-search-zone-label');
    expect(rowCombobox?.getAttribute('aria-labelledby')).toBe('plant-search-row-label');

    const statusInput = root.querySelector('input#plant-search-statuses');
    expect(statusInput).toBeTruthy();
    expect(statusInput?.getAttribute('name')).toBe('lifecycleStatuses');
    expect(statusInput?.getAttribute('aria-labelledby')).toBe('plant-search-statuses-label');
    expect(root.querySelector('#plant-search-statuses-label')).toBeTruthy();
  });

  it('falls back to loaded zone and row names in search table when DTO zoneName and rowName are empty', async () => {
    const emptyNameZoneId = '22222222-2222-4222-8222-222222222299';
    const emptyNameRowId = '33333333-3333-4333-8333-333333333399';
    zonesState.update((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: emptyNameZoneId,
          name: 'Trồng cam',
          label: 'Trồng cam',
        },
      ],
    }));
    rowsState.update((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: emptyNameRowId,
          zoneId: emptyNameZoneId,
          name: 'Cam lọa 1',
          label: 'Cam lọa 1',
        },
      ],
    }));
    searchPlantsSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        truncated: false,
        items: [
          {
            id: PLANT_ID,
            zoneId: emptyNameZoneId,
            rowId: emptyNameRowId,
            positionId: POS_OCCUPIED_ID,
            positionCode: 4,
            varietyId: '66666666-6666-4666-8666-666666666666',
            varietyName: 'Cam Sành',
            rowName: '',
            zoneName: '',
            lifecycleStatus: 'Active',
            plantingDate: '2026-11-26',
            statusEffectiveDate: '2026-11-26',
            location: { type: 'Point', coordinates: [106, 10] },
          },
        ],
      },
    });

    fixture.detectChanges();
    await fixture.whenStable();
    component.searchForm.controls.searchTerm.setValue('Cam');
    await component.applySearch();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('#4');
    expect(text).toContain('Trồng cam / Cam lọa 1');
    expect(text).not.toContain(' / \n');
  });

  it('updates searchForm zoneId, loads planting rows, and clears cleanly via onZonePickedFromMap', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const mapBtn = fixture.nativeElement.querySelector('[data-testid="plant-search-zone-map-btn"]');
    expect(mapBtn).not.toBeNull();

    component.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.searchForm.controls.zoneId.value).toBe(ZONE_ID);
    expect(component.selectedFilterZoneId()).toBe(ZONE_ID);
    expect(loadPlantingRowsSpy).toHaveBeenCalledWith(ZONE_ID, expect.any(Function));
    expect(component.searchForm.controls.rowId.enabled).toBe(true);

    component.onZonePickedFromMap(null);
    fixture.detectChanges();

    expect(component.searchForm.controls.zoneId.value).toBeNull();
    expect(component.searchForm.controls.rowId.disabled).toBe(true);
  });

  it('filters varieties by fruitTypeId, clears incompatible varietyId, searches with AND criteria, and navigates to spatial summary', async () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.fruitTypeOptions()).toHaveLength(2);
    expect(component.varietyOptions()).toHaveLength(2);

    component.searchForm.controls.varietyId.setValue('var-cat-loc');
    component.searchForm.controls.fruitTypeId.setValue('ft-durian');
    component.onSearchFruitTypeChange('ft-durian');
    fixture.detectChanges();

    expect(component.searchForm.controls.varietyId.value).toBeNull();
    expect(component.varietyOptions().map((v) => v.id)).toEqual(['var-ri6']);

    component.searchForm.controls.varietyId.setValue('var-ri6');
    await component.applySearch();

    expect(searchPlantsSpy).toHaveBeenCalledExactlyOnceWith(
      {
        zoneId: null,
        rowId: null,
        fruitTypeId: 'ft-durian',
        varietyId: 'var-ri6',
        lifecycleStatuses: [],
        searchTerm: '',
      },
      expect.any(Function),
    );

    const summaryBtn = fixture.nativeElement.querySelector(
      '[data-testid="plant-workspace-spatial-summary-btn"]',
    );
    expect(summaryBtn).toBeTruthy();
    await component.onOpenSpatialSummaryOnMap();
    expect(navSpy).toHaveBeenCalledWith(['/orchard-management/orchard-map'], {
      queryParams: { panel: 'summary' },
    });
  });

  it('collapses row filters without a zone while variety remains independently searchable', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#plant-search-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(component.searchForm.controls.varietyId.enabled).toBe(true);
    component.searchForm.controls.varietyId.setValue('var-ri6');
    await component.applySearch();
    expect(component.searchForm.controls.fruitTypeId.value).toBeNull();
    expect(searchPlantsSpy).toHaveBeenLastCalledWith(
      {
        zoneId: null,
        rowId: null,
        varietyId: 'var-ri6',
        lifecycleStatuses: [],
        searchTerm: '',
      },
      expect.any(Function),
    );
    component.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    expect(root.querySelector('#plant-search-row-fields')?.hasAttribute('inert')).toBe(false);
    component.searchForm.controls.rowId.setValue(ROW_ID);
    component.onZonePickedFromMap(ZONE_ID);
    expect(component.searchForm.controls.rowId.value).toBe(ROW_ID);
    component.searchForm.controls.rowId.markAsTouched();
    component.searchForm.controls.rowId.markAsDirty();
    const rowInput = root.querySelector<HTMLElement>('#plant-search-row');
    const rowHost = rowInput?.closest('p-select');
    const select = rowHost ? getDebugNode(rowHost)?.injector.get(Select) : undefined;
    expect(select).toBeInstanceOf(Select);
    const overlay = document.createElement('div');
    select?.overlayOptions?.onBeforeShow?.({ overlay });
    rowInput?.focus();
    component.onZonePickedFromMap(null);
    await fixture.whenStable();
    expect(document.activeElement?.id).toBe('plant-search-zone');
    expect(root.querySelector('#plant-search-row-fields')?.hasAttribute('inert')).toBe(true);
    expect(component.searchForm.controls.rowId.value).toBeNull();
    expect(component.searchForm.controls.rowId.pristine).toBe(true);
    expect(component.searchForm.controls.rowId.untouched).toBe(true);
    expect(component.searchForm.controls.varietyId.value).toBe('var-ri6');
    expect(overlay.hasAttribute('inert')).toBe(true);

    component.onZonePickedFromMap(ZONE_ID);
    await fixture.whenStable();
    expect(root.querySelector('#plant-search-row')).toBe(rowInput);

    const rowControl = component.searchForm.controls.rowId;
    // PrimeNG touches the CVA immediately before emitting onHide after the leave animation.
    rowControl.markAsTouched();
    select?.onHide.emit();
    expect(rowControl.value).toBeNull();
    expect(rowControl.pristine).toBe(true);
    expect(rowControl.untouched).toBe(true);

    rowInput?.focus();
    root.querySelector<HTMLElement>('#plant-search-zone')?.focus();
    expect(rowControl.touched).toBe(true);
    select?.onHide.emit();
    expect(rowControl.touched).toBe(true);
  });

  it('preserves an applied row-only URL until the user resets its filter', async () => {
    const harness = await RouterTestingHarness.create();
    const routed = await harness.navigateByUrl(
      '/orchard-management/plants?RowId=' + ROW_ID,
      PlantWorkspace,
    );
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement;
    expect(routed.searchForm.controls.zoneId.value).toBeNull();
    expect(routed.searchForm.controls.rowId.value).toBe(ROW_ID);
    expect(routed.searchForm.controls.rowId.enabled).toBe(true);
    expect(root?.querySelector('#plant-search-row-fields')?.hasAttribute('inert')).toBe(false);
    expect(searchPlantsSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ rowId: ROW_ID }),
      expect.any(Function),
    );
    routed.resetSearch();
    await harness.fixture.whenStable();
    expect(routed.searchForm.controls.rowId.value).toBeNull();
    expect(root?.querySelector('#plant-search-row-fields')?.hasAttribute('inert')).toBe(true);
  });

  it('discards row lookup failures from a zone cleared before they settle', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    type Result = Awaited<ReturnType<PlantService['loadPlantingRows']>>;
    let resolveRows: (result: Result) => void = () => undefined;
    loadPlantingRowsSpy.mockReturnValueOnce(
      new Promise<Result>((resolve) => {
        resolveRows = resolve;
      }),
    );
    component.onZonePickedFromMap(ZONE_ID);
    const ownsRows = loadPlantingRowsSpy.mock.calls[0]?.[1];
    expect(component.searchRowsLoading()).toBe(true);
    component.onZonePickedFromMap(null);
    expect(ownsRows?.()).toBe(false);
    resolveRows({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Submitted data is invalid.',
        fieldErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await fixture.whenStable();
    expect(component.searchRowsFailed()).toBe(false);
    expect(component.searchRowsLoading()).toBe(false);
    expect(component.searchRowOptions()).toEqual([]);
  });
});
