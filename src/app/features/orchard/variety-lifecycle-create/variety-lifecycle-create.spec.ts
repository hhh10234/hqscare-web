import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { onTestFinished } from 'vitest';
import { InventoryOrchardState } from '../models/inventory-item.model';
import {
  LifecycleSnapshotKeys,
  LookupCollectionState,
  VarietyLookupOption,
} from '../models/variety-lifecycle.model';
import { VarietyLifecycleService } from '../services/variety-lifecycle.service';
import { VarietyLifecycleCreate } from './variety-lifecycle-create';

const VARIETY_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_ID = '55555555-5555-4555-8555-555555555555';
const ORCHARDS = [
  { id: 'orchard-a', orchardName: 'Vườn A' },
  { id: 'orchard-b', orchardName: 'Vườn B' },
];

describe('VarietyLifecycleCreate', () => {
  let fixture: ComponentFixture<VarietyLifecycleCreate>;
  let router: Router;
  let messageAddSpy: ReturnType<typeof vi.fn>;
  let createSpy: ReturnType<typeof vi.fn>;
  let getCurrentByVarietySpy: ReturnType<typeof vi.fn>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;
  let queryParamMap: ReturnType<typeof convertToParamMap>;

  beforeEach(async () => {
    orchardState = signal<InventoryOrchardState>('ready');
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
            currentRole: signal('CooperativeRepresentative'),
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
            loadProtocolProducts: vi.fn().mockResolvedValue([]),
            loadProtocolOrchards: vi.fn().mockResolvedValue(ORCHARDS),
            varieties,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            create: createSpy,
            getCurrentByVariety: getCurrentByVarietySpy,
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(VarietyLifecycleCreate);
    fixture.componentInstance['form'].controls.metadata.patchValue({
      protocolCode: 'VG-001',
      protocolName: 'Orchard care',
    });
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

  it('shows the orchard picker as scope changes, focuses it on failure, and keeps orchard IDs as an array', async () => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });
    }
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const scope = root.querySelector<HTMLElement>('#create-scope-type[role="combobox"]');
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!scope || !submit) throw new Error('Create protocol controls are missing');
    expect(scope.getAttribute('aria-labelledby')).toBe('create-scope-type-label');
    expect(root.querySelector('#create-designated-orchards')).toBeNull();

    scope.click();
    await fixture.whenStable();
    root.querySelector<HTMLElement>('[role="option"][aria-label="DesignatedOrchards"]')?.click();
    await fixture.whenStable();

    const orchards = root.querySelector<HTMLInputElement>('#create-designated-orchards');
    if (!orchards) throw new Error('The designated orchard picker did not render');
    expect(document.activeElement).toBe(scope);
    expect(orchards.getAttribute('aria-labelledby')).toBe('create-designated-orchards-label');
    expect(orchards.getAttribute('aria-required')).toBe('true');
    expect(orchards.getAttribute('aria-invalid')).toBeNull();

    submit.click();
    await fixture.whenStable();
    expect(createSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(orchards);
    expect(orchards.getAttribute('aria-describedby')).toBe('create-orchards-error');
    expect(orchards.getAttribute('aria-invalid')).toBe('true');

    orchards.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }),
    );
    await fixture.whenStable();
    const first = root.querySelector<HTMLElement>('[role="option"][aria-label="Vườn A"]');
    const second = root.querySelector<HTMLElement>('[role="option"][aria-label="Vườn B"]');
    if (!first || !second) throw new Error('Orchard options are missing');
    first.click();
    second.click();
    await fixture.whenStable();

    const control =
      fixture.componentInstance['form'].controls.metadata.controls.designatedOrchardIds;
    expect(control.value).toEqual(['orchard-a', 'orchard-b']);
    expect(orchards.getAttribute('aria-invalid')).toBeNull();
    expect(root.querySelector('#create-orchards-error')).toBeNull();

    first.click();
    second.click();
    await fixture.whenStable();
    expect(control.value).toEqual([]);
    expect(orchards.getAttribute('aria-invalid')).toBe('true');

    orchards.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    scope.click();
    await fixture.whenStable();
    root.querySelector<HTMLElement>('[role="option"][aria-label="AllVarietyOrchards"]')?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(scope);
    expect(root.querySelector('#create-designated-orchards')).toBeNull();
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
    expect(navSpy).toHaveBeenCalledWith(`/variety-lifecycles/${CREATED_ID}`);
  });

  it('requires both technical credentials before publishing and pins new publications to 2026', async () => {
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const metadata = component['form'].controls.metadata;
    metadata.patchValue({
      publishImmediately: true,
      standardCode: 'TCVN 11892-1:2017',
      standardVersion: '2017',
    });
    component['form'].controls.effectiveDate.setValue(new Date(2026, 10, 26));
    const stage = component['stages'].at(0);
    stage.controls.stageName.setValue('Flowering');
    stage.controls.seasonalStages.at(0).controls.stageName.setValue('Early flower');

    await component['submit']();
    expect(createSpy).not.toHaveBeenCalled();

    metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
    createSpy.mockResolvedValueOnce({ ok: true, value: { id: CREATED_ID } });
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await component['submit']();

    expect(createSpy.mock.calls[0]?.[0]).toMatchObject({
      publishImmediately: true,
      standardCode: 'TCVN 11892-1:2026',
      standardVersion: '2026',
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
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
    expect(navSpy).toHaveBeenCalledWith(`/variety-lifecycles/${CREATED_ID}`);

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
