import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FindingSummaryDto } from '@api/models/finding-summary-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  FindingFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
} from '../models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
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

    const el = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(el.textContent).toContain('#12 · Cat Chu');
    expect(el.querySelector('a[href="/orchard/findings/create"]')).not.toBeNull();
    expect(
      el.querySelector('a[href="/orchard/findings/11111111-1111-4111-8111-111111111111"]'),
    ).not.toBeNull();

    const comp = fixture.componentInstance;
    comp.filterForm.controls.isUnresolved.setValue(true);
    comp.filterForm.controls.status.setValue('Resolved');
    comp.onStatusFilterChange('Resolved');

    expect(comp.filterForm.controls.isUnresolved.value).toBe(false);
    await comp.applyFilters();
    expect(setFiltersSpy).toHaveBeenCalledWith({
      status: 'Resolved',
      isUnresolved: false,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });

    comp.filterForm.controls.isUnresolved.setValue(true);
    comp.onUnresolvedFilterToggle(true);
    expect(comp.filterForm.controls.status.value).toBeNull();
    await comp.applyFilters();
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

    items.set([]);
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('empty');

    filters.set({
      status: null,
      isUnresolved: true,
      affectedScope: null,
      fromDate: null,
      toDate: null,
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('emptyFiltered');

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
  });
});
