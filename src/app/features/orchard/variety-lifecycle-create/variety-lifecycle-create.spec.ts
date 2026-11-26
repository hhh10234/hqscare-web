import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { InventoryOrchardState } from '../models/inventory-item.model';
import {
  InventoryItemLookupOption,
  LifecycleSnapshotKeys,
  LookupCollectionState,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { VarietyLifecycleCreate } from './variety-lifecycle-create';

const VARIETY_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_ID = '55555555-5555-4555-8555-555555555555';

describe('VarietyLifecycleCreate', () => {
  let fixture: ComponentFixture<VarietyLifecycleCreate>;
  let router: Router;
  let messageAddSpy: ReturnType<typeof vi.fn>;
  let createSpy: ReturnType<typeof vi.fn>;
  let getCurrentByVarietySpy: ReturnType<typeof vi.fn>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let inventoryItems: ReturnType<typeof signal<LookupCollectionState<InventoryItemLookupOption>>>;
  let queryParamMap: ReturnType<typeof convertToParamMap>;

  beforeEach(async () => {
    orchardState = signal<InventoryOrchardState>('ready');
    varieties = signal<LookupCollectionState<VarietyLookupOption>>({
      options: [
        {
          id: VARIETY_ID,
          name: 'Ri6 Durian',
          code: 'DR-6',
          fruitTypeName: 'Durian',
          label: 'Ri6 Durian (Durian)',
        },
      ],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });
    inventoryItems = signal<LookupCollectionState<InventoryItemLookupOption>>({
      options: [{ id: 'inv-1', name: 'NPK', stockUnitName: 'kg', label: 'NPK (kg)' }],
      loading: false,
      failed: false,
      truncated: false,
      loaded: true,
    });

    createSpy = vi.fn();
    getCurrentByVarietySpy = vi.fn();
    messageAddSpy = vi.fn();
    queryParamMap = convertToParamMap({ varietyId: VARIETY_ID });

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleCreate],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap } },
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
            varieties,
            inventoryItems,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            ensureInventoryItems: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            reloadInventoryItems: vi.fn().mockResolvedValue(undefined),
            create: createSpy,
            getCurrentByVariety: getCurrentByVarietySpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(VarietyLifecycleCreate);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('preselects valid ?varietyId query param without marking the form dirty', async () => {
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(comp['form'].controls.varietyId.value).toBe(VARIETY_ID);
    expect(comp['form'].dirty).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);
  });

  it('blocks submit when form or tree structure is invalid and reveals p-message validation errors', async () => {
    await fixture.whenStable();

    const submitBtn: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('button[type="submit"]');
    expect(submitBtn).toBeTruthy();
    submitBtn?.click();
    await fixture.whenStable();

    expect(createSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#create-effectiveDate-error')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Effective date is required.');
  });

  it('submits valid CreateVarietyLifecycleCommand with CalendarDate, navigates on success, and marks clean', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['form'].controls.effectiveDate.setValue(new Date(2026, 10, 26));
    const stage = comp['stages'].at(0);
    stage.controls.stageOrder.setValue(2);
    stage.controls.stageName.setValue('Vegetative stage');
    const seasonal = stage.controls.seasonalStages.at(0);
    seasonal.controls.stageOrder.setValue(1);
    seasonal.controls.stageName.setValue('Early shoot');
    comp['form'].markAsDirty();

    expect(comp.hasUnsavedChanges()).toBe(true);

    createSpy.mockResolvedValueOnce({
      ok: true,
      value: { id: CREATED_ID, version: 1, varietyId: VARIETY_ID, effectiveDate: '2026-11-26' },
    });

    const submitBtn: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('button[type="submit"]');
    submitBtn?.click();
    await fixture.whenStable();

    expect(createSpy).toHaveBeenCalledTimes(1);
    const commandArg = createSpy.mock.calls[0]?.[0];
    expect(commandArg.effectiveDate).toBe('2026-11-26');
    expect(commandArg.varietyId).toBe(VARIETY_ID);
    expect(commandArg.stages[0]?.stageOrder).toBe(2);
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(`/orchard/variety-lifecycles/${CREATED_ID}`);
  });

  it('surfaces 409 ActiveLifecycleAlreadyExists with shortcut to existing active version and maps 422 node errors', async () => {
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['form'].controls.effectiveDate.setValue(new Date(2026, 10, 26));
    const stage = comp['stages'].at(0);
    stage.controls.stageName.setValue('Flowering');
    stage.controls.seasonalStages.at(0).controls.stageName.setValue('Early flower');

    createSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'activeAlreadyExists',
        messageKey: 'An active lifecycle template already exists for this variety in the orchard.',
        traceId: 'trace-dup-409',
        rootFieldErrors: {},
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    await comp['submit']();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'An active lifecycle template already exists for this variety in the orchard.',
    );

    getCurrentByVarietySpy.mockResolvedValueOnce({
      ok: true,
      value: { id: CREATED_ID, isCurrent: true },
    });
    const openBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Open active version'));
    openBtn?.click();
    await fixture.whenStable();
    expect(navSpy).toHaveBeenCalledWith(`/orchard/variety-lifecycles/${CREATED_ID}`);

    const stageUid = stage.controls.uid.value;
    createSpy.mockImplementationOnce(async (_body: unknown, snapshot: LifecycleSnapshotKeys) => {
      expect(snapshot.stages[0]?.uid).toBe(stageUid);
      return {
        ok: false,
        error: {
          kind: 'validation',
          messageKey: 'Submitted data is invalid. Review the highlighted fields.',
          rootFieldErrors: {},
          nodeErrors: {
            [stageUid]: { stageName: 'Growth stage name must not exceed 100 characters.' },
          },
          unmappedErrors: [],
          uncertain: false,
        },
      };
    });

    await comp['submit']();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain(
      'Growth stage name must not exceed 100 characters.',
    );
  });

  it('opens and resolves discard confirmation dialog for dirtyNavigationGuard', async () => {
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    comp['form'].markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    const pending = comp.confirmDiscardChanges();
    await fixture.whenStable();
    expect(comp['discardVisible']()).toBe(true);

    comp['resolveDiscard'](true);
    await expect(pending).resolves.toBe(true);
    expect(comp['discardVisible']()).toBe(false);
  });
});
