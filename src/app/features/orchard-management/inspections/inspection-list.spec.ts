import { By } from '@angular/platform-browser';
import { AppFilterComponent } from '@shared/components/app-filter/app-filter';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InspectionSummaryResponse as InspectionSummaryDto } from '@api/models/inspection-summary-response';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { PageSize } from '@shared/components/app-pagination/models/pagination.model';
import {
  InspectionFilterState,
  InspectionFindingFailure,
  InspectionFindingOrchardState,
} from '../models/inspection-finding.model';
import { InspectionService } from './services/inspection.service';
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
            ensureOrchardReady: vi.fn().mockResolvedValue('orchard-1'),
            getById: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                id: '11111111-1111-4111-8111-111111111111',
                result: 'AbnormalityFound',
                scope: 'Zone',
                targetDisplayName: 'Zone Alpha',
                inspectionDate: '2026-11-26',
              },
            }),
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
    const el: HTMLElement = fixture.debugElement.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(el.textContent).toContain('Zone Alpha');
    expect(el.textContent).toContain('26/11/2026');
    expect(el.textContent).toContain('Abnormality found');

    const createBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Record Inspection'),
    );
    expect(createBtn).toBeDefined();
    const detailBtn = el.querySelector<HTMLButtonElement>(
      'tbody button[aria-label="View details"]',
    );
    expect(detailBtn?.querySelector('.pi-eye')).not.toBeNull();
    detailBtn?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.detailInspectionId()).toBe(
      '11111111-1111-4111-8111-111111111111',
    );
    fixture.componentInstance.detailInspectionId.set(null);
    fixture.detectChanges();

    const filter = fixture.debugElement
      .query(By.directive(AppFilterComponent))
      .injector.get(AppFilterComponent);
    // Inverted dates must block the shared Apply action.
    filter.form.patchValue({
      fromDate: new Date(2026, 10, 28),
      toDate: new Date(2026, 10, 20),
    });
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(setFiltersSpy).not.toHaveBeenCalled();
    expect(fixture.componentInstance.dateRangeErrorKey()).toBe(
      'End date must be on or after start date.',
    );

    // Valid filters submit properly
    filter.form.patchValue({
      scope: 'Zone',
      result: 'AbnormalityFound',
      fromDate: new Date(2026, 10, 20),
      toDate: new Date(2026, 10, 27),
    });
    el.querySelector<HTMLButtonElement>('app-filter button[type="submit"]')?.click();
    await fixture.whenStable();
    expect(setFiltersSpy).toHaveBeenCalledWith({
      scope: 'Zone',
      result: 'AbnormalityFound',
      fromDate: '2026-11-20',
      toDate: '2026-11-27',
    });
  });

  it('transitions cleanly across empty, emptyFiltered, listError, noOrchard, and orchardNotFound states', async () => {
    await mountList();

    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('app-table table');
    /**
     * Finds all creation buttons, including any duplicate outside the filter.
     * @returns {HTMLButtonElement[]} Matching buttons in the page.
     */
    const createButtons = (): HTMLButtonElement[] =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === 'Record Inspection',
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
    expect(table?.textContent).not.toContain('No field inspections recorded yet');

    loading.set(false);
    await fixture.whenStable();
    expect(fixture.componentInstance.viewState()).toBe('empty');
    expect(root.querySelector('app-table table')).toBe(table);
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No field inspections recorded yet',
    );
    expect(root.querySelector('app-pagination')).toBeNull();
    expect(createButtons()).toHaveLength(1);
    expect(createButtons()[0]?.closest('app-filter')).not.toBeNull();

    filters.set({ scope: 'Row', result: null, fromDate: null, toDate: null });
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('emptyFiltered');
    expect(table?.querySelector('tbody td[colspan]')?.textContent).toContain(
      'No field inspections match the active filters',
    );
    expect(createButtons()).toHaveLength(1);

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
    expect(root.textContent).toContain('Server unavailable.');
    expect(root.outerHTML).not.toContain('tr-list-1');
    expect(root.querySelector('app-table')).toBeNull();
    const host = fixture.debugElement.nativeElement;
    if (!(host instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    expect(host.outerHTML).not.toContain('tr-list-1');

    orchardState.set('orchardNotFound');
    fixture.detectChanges();
    expect(fixture.componentInstance.viewState()).toBe('orchardNotFound');
    expect(root.querySelector('app-table')).toBeNull();
    expect(createButtons()).toHaveLength(0);

    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(fixture.componentInstance.viewState()).toBe('noOrchard');
    expect(root.querySelector('app-table')).toBeNull();
  });
});
