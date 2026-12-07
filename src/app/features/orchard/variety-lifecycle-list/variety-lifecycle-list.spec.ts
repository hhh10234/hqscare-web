import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { VarietyLifecycleSummaryDto } from '@api/models/variety-lifecycle-summary-dto';
import { AuthService } from '@core/auth/auth.service';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { onTestFinished } from 'vitest';
import { InventoryOrchardState } from '../models/inventory-item.model';
import {
  LookupCollectionState,
  VarietyLifecycleFailure,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { VarietyLifecycleList } from './variety-lifecycle-list';

const VARIETY_ID = '11111111-1111-4111-8111-111111111111';
const LIFECYCLE_ID = '22222222-2222-4222-8222-222222222222';

describe('VarietyLifecycleList', () => {
  let fixture: ComponentFixture<VarietyLifecycleList>;
  let router: Router;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let orchardName: ReturnType<typeof signal<string>>;
  let items: ReturnType<typeof signal<VarietyLifecycleSummaryDto[]>>;
  let totalCount: ReturnType<typeof signal<number>>;
  let pageIndex: ReturnType<typeof signal<number>>;
  let pageSize: ReturnType<typeof signal<12 | 25 | 50>>;
  let selectedVarietyId: ReturnType<typeof signal<string | null>>;
  let loading: ReturnType<typeof signal<boolean>>;
  let loadError: ReturnType<typeof signal<VarietyLifecycleFailure | null>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let initSpy: ReturnType<typeof vi.fn>;
  let setVarietyFilterSpy: ReturnType<typeof vi.fn>;
  let getCurrentByVarietySpy: ReturnType<typeof vi.fn>;
  let retryContextSpy: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.fn>;
  let currentRole: ReturnType<typeof signal<'OrchardOwner' | 'CooperativeRepresentative'>>;

  beforeEach(async () => {
    orchardState = signal<InventoryOrchardState>('ready');
    orchardName = signal('Sun Orchard');
    items = signal<VarietyLifecycleSummaryDto[]>([
      {
        id: LIFECYCLE_ID,
        varietyId: VARIETY_ID,
        varietyName: 'Ri6 Durian',
        fruitTypeName: 'Durian',
        currentVersion: 2,
        effectiveDate: '2026-11-20',
        stageCount: 4,
        rowVersion: 'rv-1',
      },
    ]);
    totalCount = signal(1);
    pageIndex = signal(0);
    pageSize = signal<12 | 25 | 50>(12);
    selectedVarietyId = signal<string | null>(null);
    loading = signal(false);
    loadError = signal<VarietyLifecycleFailure | null>(null);
    varieties = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VARIETY_ID,
          name: 'Ri6 Durian',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian (Durian)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    initSpy = vi.fn().mockResolvedValue(undefined);
    setVarietyFilterSpy = vi.fn().mockImplementation(async (val: string | null) => {
      selectedVarietyId.set(val);
    });
    getCurrentByVarietySpy = vi.fn();
    retryContextSpy = vi.fn().mockResolvedValue(undefined);
    loadSpy = vi.fn().mockResolvedValue(undefined);
    currentRole = signal('OrchardOwner');

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleList],
      providers: [
        provideRouter([]),
        provideTranslateService({
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole,
          },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardState,
            orchardName,
            items,
            totalCount,
            pageIndex,
            pageSize,
            selectedVarietyId,
            loading,
            loadError,
            varieties,
            init: initSpy,
            setVarietyFilter: setVarietyFilterSpy,
            setPage: vi.fn().mockResolvedValue(undefined),
            getCurrentByVariety: getCurrentByVarietySpy,
            retryContext: retryContextSpy,
            load: loadSpy,
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(VarietyLifecycleList);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('calls service.init() and renders lifecycle table rows with formatted calendar date and detail link', async () => {
    await fixture.whenStable();

    expect(initSpy).toHaveBeenCalledTimes(1);
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Variety lifecycles — Sun Orchard');
    expect(text).toContain('Ri6 Durian');
    expect(text).toContain('Durian');
    expect(text).toContain('v2');
    expect(text).toContain('20/11/2026');

    const detailAnchor: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href="/orchard/variety-lifecycles/${LIFECYCLE_ID}"]`,
    );
    expect(detailAnchor).toBeTruthy();
    expect(detailAnchor?.tabIndex).toBe(0);
  });

  it('applies and clears the cooperative status filter through its combobox', async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    currentRole.set('CooperativeRepresentative');
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const status = root.querySelector<HTMLElement>('#protocol-status-filter[role="combobox"]');
    const apply = [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Apply filter',
    );
    if (!status || !apply) throw new Error('Protocol status filter controls are missing');
    expect(status.getAttribute('aria-labelledby')).toBe('protocol-status-filter-label');
    expect(status.textContent?.trim()).toBe('All statuses');

    status.click();
    await fixture.whenStable();
    root.querySelector<HTMLElement>('[role="option"][aria-label="Draft"]')?.click();
    await fixture.whenStable();
    expect(setVarietyFilterSpy).not.toHaveBeenCalled();
    apply.click();
    await fixture.whenStable();
    expect(setVarietyFilterSpy).toHaveBeenLastCalledWith(null, 'Draft');

    status.click();
    await fixture.whenStable();
    root.querySelector<HTMLElement>('[role="option"][aria-label="All statuses"]')?.click();
    await fixture.whenStable();
    apply.click();
    await fixture.whenStable();
    expect(setVarietyFilterSpy).toHaveBeenLastCalledWith(null, null);
    expect(status.textContent?.trim()).toBe('All statuses');
  });

  it('renders context states (noOrchard, orchardNotFound, orchardError, listError, empty, emptyFiltered)', async () => {
    orchardState.set('noOrchard');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No orchard assigned yet');

    orchardState.set('orchardNotFound');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Orchard not found');

    orchardState.set('error');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load your orchard");

    orchardState.set('ready');
    loadError.set({
      kind: 'error',
      messageKey: 'Could not connect to server. Please check your network connection.',
      traceId: 'trace-list-1',
      rootFieldErrors: {},
      nodeErrors: {},
      unmappedErrors: [],
      uncertain: true,
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('trace-list-1');

    loadError.set(null);
    items.set([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No variety lifecycles yet');

    selectedVarietyId.set(VARIETY_ID);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      'No lifecycle templates match the selected variety',
    );
  });

  it('applies variety filter and resets back to all varieties', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['filterVarietyControl'].setValue(VARIETY_ID);
    comp['onVarietySelectionChange'](VARIETY_ID);
    await fixture.whenStable();

    const applyBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Apply filter'));
    applyBtn?.click();
    await fixture.whenStable();
    expect(setVarietyFilterSpy).toHaveBeenCalledWith(VARIETY_ID);

    const resetBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Reset'));
    resetBtn?.click();
    await fixture.whenStable();
    expect(setVarietyFilterSpy).toHaveBeenLastCalledWith(null);
  });

  it('navigates directly when Open current version finds an active lifecycle and gives read-only feedback on 404', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['filterVarietyControl'].setValue(VARIETY_ID);
    comp['onVarietySelectionChange'](VARIETY_ID);
    await fixture.whenStable();

    const openCurrentBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Open current version'));
    expect(openCurrentBtn).toBeTruthy();

    const detailDto: VarietyLifecycleDetailDto = { id: LIFECYCLE_ID, isCurrent: true };
    getCurrentByVarietySpy.mockResolvedValueOnce({ ok: true, value: detailDto });

    openCurrentBtn?.click();
    await fixture.whenStable();
    expect(navSpy).toHaveBeenCalledWith(`/orchard/variety-lifecycles/${LIFECYCLE_ID}`);

    getCurrentByVarietySpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'notFound',
        messageKey: 'Variety lifecycle template was not found.',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    openCurrentBtn?.click();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'This variety does not have an active lifecycle template yet.',
    );
    const createLink: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href*="varietyId=${VARIETY_ID}"]`,
    );
    expect(createLink).toBeNull();
  });
});
