import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { VarietyLifecycleDetailDto } from '@api/models/variety-lifecycle-detail-dto';
import { VarietyLifecycleVersionDto } from '@api/models/variety-lifecycle-version-dto';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import { InventoryOrchardState } from '../models/inventory-item.model';
import {
  InventoryItemLookupOption,
  LookupCollectionState,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { VarietyLifecycleDetail } from './variety-lifecycle-detail';

const CURRENT_ID = '11111111-1111-4111-8111-111111111111';
const HISTORICAL_ID = '22222222-2222-4222-8222-222222222222';
const NEXT_VERSION_ID = '33333333-3333-4333-8333-333333333333';
const RETIRED_ITEM_ID = '99999999-9999-4999-8999-999999999999';

/**
 * Builds a complete VarietyLifecycleDetailDto fixture for current vs historical assertions.
 *
 * @param isCurrent - Whether this fixture represents the editable current version.
 * @returns {VarietyLifecycleDetailDto} Lifecycle detail DTO.
 */
function buildDetailFixture(isCurrent: boolean): VarietyLifecycleDetailDto {
  return {
    id: isCurrent ? CURRENT_ID : HISTORICAL_ID,
    memberOrchardId: 'orch-1',
    varietyId: 'var-1',
    varietyName: 'Xoài Cát Hòa Lộc',
    fruitTypeName: 'Xoài',
    version: isCurrent ? 2 : 1,
    isCurrent,
    effectiveDate: isCurrent ? '2026-11-20' : '2026-10-01',
    rowVersion: 'rv-current-token',
    stages: [
      {
        id: 'gs-1',
        stageOrder: 1,
        stageName: 'Flowering',
        technicalGuidance: 'Control humidity',
        seasonalStages: [
          {
            id: 'ss-1',
            stageOrder: 1,
            stageName: 'Pre-bloom',
            careActions: [
              {
                id: 'ca-1',
                careType: 'Foliar feed',
                recurrence: 'Recurring',
                cycleIntervalDays: 7,
                milestone: null,
                defaultInventoryItemId: RETIRED_ITEM_ID,
                defaultItemName: 'Legacy Boron',
                defaultQuantity: 1.5,
                unitCode: 'L',
                unitName: 'L',
                instructions: 'Spray evenly',
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('VarietyLifecycleDetail', () => {
  let fixture: ComponentFixture<VarietyLifecycleDetail>;
  let router: Router;
  let paramMap$: BehaviorSubject<ParamMap>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let inventoryItems: ReturnType<typeof signal<LookupCollectionState<InventoryItemLookupOption>>>;
  let getByIdSpy: ReturnType<typeof vi.fn>;
  let getVersionsSpy: ReturnType<typeof vi.fn>;
  let updateSpy: ReturnType<typeof vi.fn>;
  let messageAddSpy: ReturnType<typeof vi.fn>;

  const versionsFixture: VarietyLifecycleVersionDto[] = [
    {
      id: CURRENT_ID,
      version: 2,
      isCurrent: true,
      effectiveDate: '2026-11-20',
      createdAt: '2026-11-20T03:00:00Z',
    },
    {
      id: HISTORICAL_ID,
      version: 1,
      isCurrent: false,
      effectiveDate: '2026-10-01',
      createdAt: '2026-10-01T01:00:00Z',
    },
  ];

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ id: CURRENT_ID }));
    orchardState = signal<InventoryOrchardState>('ready');
    inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [
        { id: 'inv-active', name: 'Active NPK', stockUnitName: 'kg', label: 'Active NPK (kg)' },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    getByIdSpy = vi.fn().mockImplementation(async (id: string) => ({
      ok: true,
      value: buildDetailFixture(id === CURRENT_ID),
    }));
    getVersionsSpy = vi.fn().mockResolvedValue({ ok: true, value: versionsFixture });
    updateSpy = vi.fn();
    messageAddSpy = vi.fn();

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleDetail],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable() },
        },
        {
          provide: AuthService,
          useValue: {
            sessionEpoch: signal(1),
            sessionState: signal('authenticated'),
            currentRole: signal('OrchardOwner'),
          },
        },
        {
          provide: MessageService,
          useValue: { add: messageAddSpy },
        },
        {
          provide: VarietyLifecycleService,
          useValue: {
            orchardState,
            inventoryItems,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            reloadInventoryItems: vi.fn().mockResolvedValue(undefined),
            getById: getByIdSpy,
            getVersions: getVersionsSpy,
            update: updateSpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(VarietyLifecycleDetail);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('rejects malformed :id without invoking backend APIs', async () => {
    await fixture.whenStable();
    getByIdSpy.mockClear();
    getVersionsSpy.mockClear();

    paramMap$.next(convertToParamMap({ id: 'not-a-uuid' }));
    await fixture.whenStable();

    expect(getByIdSpy).not.toHaveBeenCalled();
    expect(getVersionsSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Invalid lifecycle template ID');
  });

  it('enforces strict read-only inspection on historical versions (isCurrent === false) with no Edit/Save DOM and current shortcut', async () => {
    paramMap$.next(convertToParamMap({ id: HISTORICAL_ID }));
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('This is a historical lifecycle version and is strictly read-only.');

    const goCurrentLink: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      `a[href="/orchard/variety-lifecycles/${CURRENT_ID}"]`,
    );
    expect(goCurrentLink).toBeTruthy();

    const editButtons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).filter(
      (b) =>
        b.textContent?.includes('Edit template') ||
        b.textContent?.includes('Save new version') ||
        b.textContent?.includes('Add growth stage'),
    );
    expect(editButtons).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('form')).toBeNull();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    await comp['submitUpdate']();
    expect(comp['editMode']()).toBe(false);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('allows entering edit on current version, merges retired inventory fallback, validates effectiveDate >= current, and navigates to new version ID on PUT success', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    const editBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Edit template'));
    expect(editBtn).toBeTruthy();

    editBtn?.click();
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(comp['editMode']()).toBe(true);
    expect(
      comp['mergedInventoryOptions']().some((opt) => opt.id === RETIRED_ITEM_ID && opt.retired),
    ).toBe(true);

    comp['editForm'].controls.effectiveDate.setValue(new Date(2026, 10, 10));
    comp['editForm'].controls.effectiveDate.markAsTouched();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#edit-effectiveDate-error')?.textContent).toContain(
      'New version effective date must be on or after the current version effective date.',
    );

    comp['editForm'].controls.effectiveDate.setValue(new Date(2026, 10, 28));
    comp['editForm'].controls.reason.setValue('Adjusted seasonal bloom cycle');
    comp['editForm'].markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    updateSpy.mockResolvedValueOnce({
      ok: true,
      value: {
        ...buildDetailFixture(true),
        id: NEXT_VERSION_ID,
        version: 3,
        effectiveDate: '2026-11-28',
      },
    });

    const saveBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button[type="submit"]'),
    ).find((b) => b.textContent?.includes('Save new version'));
    saveBtn?.click();
    await fixture.whenStable();

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const reqBody = updateSpy.mock.calls[0]?.[1];
    expect(reqBody.effectiveDate).toBe('2026-11-28');
    expect(reqBody.rowVersion).toBe('rv-current-token');
    expect(reqBody.reason).toBe('Adjusted seasonal bloom cycle');
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(`/orchard/variety-lifecycles/${NEXT_VERSION_ID}`);
  });

  it('handles 409 Common.ConcurrencyConflict with Reload vs Keep draft options', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    comp['editForm'].controls.reason.setValue('My pending change');
    comp['editForm'].markAsDirty();
    await fixture.whenStable();

    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'conflict',
        messageKey:
          'This lifecycle template was updated by another session. Reload the latest version before saving.',
        traceId: 'trace-409',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    await comp['submitUpdate']();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Reload latest version');
    expect(fixture.nativeElement.textContent).toContain('Keep draft');

    const keepBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Keep draft'));
    keepBtn?.click();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(true);
    expect(comp['editForm'].controls.reason.value).toBe('My pending change');

    getByIdSpy.mockClear();
    comp['reloadAfterConflict']();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(false);
    expect(getByIdSpy).toHaveBeenCalledWith(CURRENT_ID, expect.any(Function));
  });

  it('locks edit mode and reloads detail when PUT returns 409 CannotUpdateHistoricalVersion', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['enterEdit']();
    comp['editForm'].markAsDirty();
    await fixture.whenStable();

    updateSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'historicalReadOnly',
        messageKey: 'Historical lifecycle versions are read-only and cannot be updated.',
        traceId: 'trace-hist-lock',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    getByIdSpy.mockResolvedValueOnce({
      ok: true,
      value: buildDetailFixture(false),
    });

    await comp['submitUpdate']();
    await fixture.whenStable();

    expect(comp['editMode']()).toBe(false);
    expect(comp['isCurrentVersion']()).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Historical lifecycle versions are read-only and cannot be updated.',
    );
  });
});
