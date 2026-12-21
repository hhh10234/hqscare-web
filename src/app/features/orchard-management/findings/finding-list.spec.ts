import { By } from '@angular/platform-browser';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FindingSummaryResponse as FindingSummaryDto } from '@api/models/finding-summary-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  FindingFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
} from '../models/inspection-finding.model';
import { FindingService } from './services/finding.service';
import { FindingList } from './finding-list';

describe('FindingList', () => {
  let fixture: ComponentFixture<FindingList>;
  let orchardState: ReturnType<typeof signal<InspectionFindingOrchardState>>;
  let items: ReturnType<typeof signal<FindingSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<PageSize>>;
  let filters: ReturnType<typeof signal<FindingFilterState>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<InspectionFindingFailure | null>>;

  let initSpy: ReturnType<typeof vi.fn>;
  let setFiltersSpy: ReturnType<typeof vi.fn>;

  async function mountList(): Promise<void> {
    orchardState = signal<InspectionFindingOrchardState>('ready');
    items = signal<FindingSummaryDto[]>([
      {
        id: '11111111-1111-4111-8111-111111111111',
        recordedDate: '2026-11-26',
        affectedScope: 'Plant',
        targetDisplayName: '#12 · Cat Chu',
        descriptionSnippet: 'Leaf curling detected',
        status: 'OpenMonitoring',
        observationCount: 2,
        hasLinkedCorrectiveTasks: true,
      },
    ]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<PageSize>(12);
    filters = signal<FindingFilterState>({
      status: null,
      isUnresolved: false,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });
    loading = signal(false);
    loadError = signal<InspectionFindingFailure | null>(null);

    initSpy = vi.fn().mockResolvedValue(undefined);
    setFiltersSpy = vi.fn().mockResolvedValue(undefined);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FindingList],
      providers: [
        provideRouter([]),
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: FindingService,
          useValue: {
            orchardState,
            orchardName: signal('Orchard Alpha'),
            items,
            totalCount,
            pageIndex,
            pageSize,
            filters,
            loading,
            loadError,
            init: initSpy,
            setFilters: setFiltersSpy,
            setPage: vi.fn().mockResolvedValue(undefined),
            load: vi.fn().mockResolvedValue(undefined),
            retryContext: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(FindingList);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('prevents conflicting status=Resolved and isUnresolved=true filter combination and renders finding links', async () => {
    await mountList();

    const el: HTMLElement = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(el.textContent).toContain('#12 · Cat Chu');
    expect(
      Array.from(el.querySelectorAll('button')).some((b) =>
        b.textContent?.includes('Report Finding'),
      ),
    ).toBe(true);
    expect(el.querySelector('tbody button[aria-label="View details"] .pi-eye')).not.toBeNull();

    const comp = fixture.componentInstance;
    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    const unresolved = el.querySelector<HTMLInputElement>('#finding-filter-unresolved');
    expect(unresolved).not.toBeNull();
    unresolved?.click();
    filter.form.controls['status']?.setValue('Resolved');

    expect(comp['unresolvedFilterControl'].value).toBe(false);
    el.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenCalledWith({
      status: 'Resolved',
      isUnresolved: false,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });

    unresolved?.click();
    expect(filter.form.controls['status']?.value).toBeNull();
    el.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenLastCalledWith({
      status: null,
      isUnresolved: true,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });
  });

  it('transitions cleanly across empty, emptyFiltered, listError, and orchardNotFound states', async () => {
    await mountList();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    /**
     * Finds all creation buttons, including any duplicate outside the filter.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === 'Report Finding',
      );
    expect(table).not.toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();
    expect(createButtons()[0]?.type).toBe('button');

    items.set([]);
    totalCount.set(0);
    loading.set(true);
    await fixture.whenStable();
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody p-skeleton')).not.toBeNull();
    expect(table?.textContent).not.toContain('No abnormal findings reported yet');

    loading.set(false);
    await fixture.whenStable();
    expect(fixture.componentInstance.viewState()).toBe('empty');
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No abnormal findings reported yet',
    );
    expect(root.querySelector('app-pagination')).toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();

    filters.set({
      status: null,
      isUnresolved: true,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('emptyFiltered');
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No abnormal findings match the active filters',
    );
    expect(createButtons()).toHaveLength(1);

    loadError.set({
      kind: 'error',
      messageKey: 'Load failed',
      traceId: 'tr-f1',
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('listError');
    expect(root.textContent).toContain('Load failed');
    expect(root.outerHTML).not.toContain('tr-f1');
    expect(root.querySelector('app-table')).toBeNull();

    orchardState.set('orchardNotFound');
    await fixture.whenStable();
    expect(fixture.componentInstance.viewState()).toBe('orchardNotFound');
    expect(root.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);
  });
});
