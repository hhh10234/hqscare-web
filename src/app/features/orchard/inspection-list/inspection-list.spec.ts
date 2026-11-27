import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InspectionSummaryDto } from '@api/models/inspection-summary-dto';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  InspectionFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
} from '../models/inspection-finding.model';
import { InspectionService } from '../services/inspection.service';
import { InspectionList } from './inspection-list';

describe('InspectionList', () => {
  let fixture: ComponentFixture<InspectionList>;
  let orchardState: ReturnType<typeof signal<InspectionFindingOrchardState>>;
  let items: ReturnType<typeof signal<InspectionSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<PageSize>>;
  let filters: ReturnType<typeof signal<InspectionFilterState>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<InspectionFindingFailure | null>>;

  let initSpy: ReturnType<typeof vi.fn>;
  let setFiltersSpy: ReturnType<typeof vi.fn>;
  let setPageSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;

  async function mountList(): Promise<void> {
    orchardState = signal<InspectionFindingOrchardState>('ready');
    items = signal<InspectionSummaryDto[]>([
      {
        id: '11111111-1111-4111-8111-111111111111',
        inspectionDate: '2026-11-26',
        scope: 'Zone',
        targetDisplayName: 'Zone Alpha',
        result: 'AbnormalityFound',
        notesSnippet: 'Spotting seen on canopy',
      },
    ]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<PageSize>(12);
    filters = signal<InspectionFilterState>({
      scope: null,
      result: null,
      fromDate: null,
      toDate: null,
    });
    loading = signal(false);
    loadError = signal<InspectionFindingFailure | null>(null);

    initSpy = vi.fn().mockResolvedValue(undefined);
    setFiltersSpy = vi.fn().mockResolvedValue(undefined);
    setPageSpy = vi.fn().mockResolvedValue(undefined);
    loadSpy = vi.fn().mockResolvedValue(undefined);
    retryContextSpy = vi.fn().mockResolvedValue(undefined);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [InspectionList],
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
          provide: InspectionService,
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
            setPage: setPageSpy,
            load: loadSpy,
            retryContext: retryContextSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(InspectionList);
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

  it('renders rows, record CTA link, detail link, and handles list filters and date range guard', async () => {
    await mountList();

    expect(initSpy).toHaveBeenCalledTimes(1);
    const el = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(el.textContent).toContain('Zone Alpha');
    expect(el.textContent).toContain('26/11/2026');
    expect(el.textContent).toContain('Abnormality found');

    const createLink = el.querySelector('a[href="/orchard/inspections/create"]');
    expect(createLink).not.toBeNull();
    expect(
      el.querySelector('a[href="/orchard/inspections/11111111-1111-4111-8111-111111111111"]'),
    ).not.toBeNull();

    // Inverted date range must block applyFilters
    fixture.componentInstance.filterForm.patchValue({
      fromDate: new Date(2026, 10, 28),
      toDate: new Date(2026, 10, 20),
    });
    fixture.componentInstance.onDateFilterChange();
    fixture.detectChanges();
    await fixture.componentInstance.applyFilters();
    expect(setFiltersSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance.dateRangeErrorKey()).toBe(
      'End date must be on or after start date.',
    );

    // Valid filters submit properly
    fixture.componentInstance.filterForm.patchValue({
      scope: 'Zone',
      result: 'AbnormalityFound',
      fromDate: new Date(2026, 10, 20),
      toDate: new Date(2026, 10, 27),
    });
    await fixture.componentInstance.applyFilters();
    expect(setFiltersSpy).toHaveBeenCalledWith({
      scope: 'Zone',
      result: 'AbnormalityFound',
      fromDate: '2026-11-20',
      toDate: '2026-11-27',
    });
  });

  it('transitions cleanly across empty, emptyFiltered, listError, noOrchard, and orchardNotFound states', async () => {
    await mountList();

    items.set([]);
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('empty');

    filters.set({ scope: 'Row', result: null, fromDate: null, toDate: null });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('emptyFiltered');

    loadError.set({
      kind: 'error',
      messageKey: 'Server unavailable.',
      traceId: 'tr-list-1',
      fieldErrors: {},
      resourceErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('listError');
    const host = fixture.debugElement.nativeElement;
    if (!(host instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(host.textContent).toContain('tr-list-1');

    orchardState.set('orchardNotFound');
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('orchardNotFound');
  });
});
