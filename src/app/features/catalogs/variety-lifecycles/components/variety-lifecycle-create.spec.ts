import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { firstValueFrom } from 'rxjs';
import { onTestFinished } from 'vitest';
import { InventoryOrchardState } from '@core/inventory/models/inventory-item.model';
import {
  LifecycleSnapshotKeys,
  LookupCollectionState,
  VarietyLookupOption,
} from '@core/variety-lifecycles/models/variety-lifecycle.model';
import { VarietyLifecycleService } from '@core/variety-lifecycles/services/variety-lifecycle.service';
import { GrowthStageFormGroup } from '@core/variety-lifecycles/utils/variety-lifecycle.util';
import { VarietyLifecycleCreate } from './variety-lifecycle-create';

const VARIETY_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_ID = '55555555-5555-4555-8555-555555555555';
const ORCHARDS = [
  { id: 'orchard-a', orchardName: 'Vườn A' },
  { id: 'orchard-b', orchardName: 'Vườn B' },
];

describe('VarietyLifecycleCreate', () => {
  let fixture: ComponentFixture<VarietyLifecycleCreate>;
  let messageAddSpy: ReturnType<typeof vi.fn>;
  let createSpy: ReturnType<typeof vi.fn>;
  let getCurrentByVarietySpy: ReturnType<typeof vi.fn>;
  let orchardState: ReturnType<typeof signal<InventoryOrchardState>>;
  let varieties: ReturnType<typeof signal<LookupCollectionState<VarietyLookupOption>>>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 18, 45));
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

    await TestBed.configureTestingModule({
      imports: [VarietyLifecycleCreate],
      providers: [
        provideTranslateService(),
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
            orchardId: signal('orch-1'),
            loadProtocolProducts: vi.fn().mockResolvedValue([]),
            loadProtocolOrchards: vi.fn().mockResolvedValue(ORCHARDS),
            varieties,
            ensureOrchardReady: vi.fn().mockResolvedValue('orch-1'),
            ensureVarieties: vi.fn().mockResolvedValue(undefined),
            reloadVarieties: vi.fn().mockResolvedValue(undefined),
            create: createSpy,
            getWriteMode: vi
              .fn()
              .mockResolvedValue({ orchardScopesEnabled: false, legacyPublicationLocked: false }),
            previewPublication: vi.fn().mockResolvedValue({
              ok: true,
              value: {
                orchardScopesEnabled: false,
                impactToken: null,
                orchards: [],
                conflictingOrchardIds: [],
              },
            }),
            getCurrentByVariety: getCurrentByVarietySpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VarietyLifecycleCreate);
    fixture.componentRef.setInput('prefillVarietyId', VARIETY_ID);
    fixture.componentInstance['form'].controls.metadata.patchValue({
      protocolCode: 'VG-001',
      protocolName: 'Orchard care',
    });
  });

  it('hides scope dates and exclusions when the cooperative is in legacy mode', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('app-protocol-scope-fields')).toBeNull();
  });

  it('retains the scoped draft and blocks writes when the mode changes', async () => {
    const service = TestBed.inject(VarietyLifecycleService);
    vi.mocked(service.getWriteMode).mockResolvedValueOnce({
      orchardScopesEnabled: true,
      legacyPublicationLocked: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('app-protocol-scope-fields')).not.toBeNull();
    const component = fixture.componentInstance;
    const end = component['form'].controls.scope.controls.effectiveTo;
    end.setValue('2027-01-01');
    await component['loadWriteMode']();
    fixture.detectChanges();
    expect(component['modeFailed']()).toBe(true);
    expect(end.value).toBe('2027-01-01');
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('ignores a late mode response and fails closed on lookup error', async () => {
    const service = TestBed.inject(VarietyLifecycleService);
    type Mode = Awaited<ReturnType<typeof service.getWriteMode>>;
    let resolveMode!: (mode: Mode) => void;
    const pending = new Promise<Mode>((resolve) => {
      resolveMode = resolve;
    });
    vi.mocked(service.getWriteMode).mockReturnValueOnce(pending);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await component['loadWriteMode']();
    resolveMode({ orchardScopesEnabled: true, legacyPublicationLocked: false });
    await fixture.whenStable();
    expect(component['scopedMode']()).toBe(false);
    vi.mocked(service.getWriteMode).mockRejectedValueOnce(new Error('Unavailable'));
    await component['loadWriteMode']();
    expect(component['modeFailed']()).toBe(true);
    expect(component['scopedMode']()).toBeNull();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /**
   * Enters a date through the PrimeNG input, including the native paste path.
   * @param value - User-visible date text.
   * @param inputType - Whether the browser is inserting text by typing or pasting.
   * @returns {HTMLInputElement} Date input for accessibility assertions.
   */
  function enterEffectiveDate(value: string, inputType = 'insertFromPaste'): HTMLInputElement {
    const root: HTMLElement = fixture.nativeElement;
    const date = root.querySelector<HTMLInputElement>('#create-effectiveDate');
    if (!date) throw new Error('The effective date picker is missing');
    if (inputType === 'insertText') {
      date.dispatchEvent(new KeyboardEvent('keydown', { key: '7', bubbles: true }));
    }
    date.value = value;
    date.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    return date;
  }

  /**
   * Finds the stage editor's visible add action.
   * @returns {HTMLButtonElement} The button that inserts a growth stage.
   */
  function growthStageAddButton(): HTMLButtonElement {
    const root: HTMLElement = fixture.nativeElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      'app-variety-lifecycle-tree-editor button',
    );
    const add = Array.from(buttons).find(
      (button) => button.textContent?.trim() === 'Add growth stage',
    );
    if (!add) throw new Error('The add growth stage action is missing');
    return add;
  }

  /**
   * Adds a growth stage using the editor and fills its required names.
   * @param stageName - Name of the growth stage.
   * @param seasonalName - Name of its initial seasonal stage.
   * @returns {GrowthStageFormGroup} The newly completed stage group.
   */
  function completeStageTree(
    stageName = 'Vegetative stage',
    seasonalName = 'Early shoot',
  ): GrowthStageFormGroup {
    growthStageAddButton().click();
    const stage = fixture.componentInstance['stages'].at(0);
    stage.controls.stageName.setValue(stageName);
    stage.controls.seasonalStages.at(0).controls.stageName.setValue(seasonalName);
    return stage;
  }

  /**
   * Submits the visible form through its regular button.
   * @returns {Promise<void>} Resolves after the fixture settles.
   */
  async function clickSubmit(): Promise<void> {
    const root: HTMLElement = fixture.nativeElement;
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!submit) throw new Error('The create protocol submit button is missing');
    submit.click();
    await fixture.whenStable();
  }

  /**
   * Clicks a stage editor action identified by its accessible label or visible text.
   * @param container - Stage or seasonal card containing the action.
   * @param label - Accessible label or visible button text.
   * @returns {Promise<void>} Resolves when the next render is complete.
   */
  async function clickStageAction(container: Element, label: string): Promise<void> {
    const button = Array.from(container.querySelectorAll('button')).find(
      (candidate) =>
        candidate.getAttribute('aria-label') === label || candidate.textContent?.trim() === label,
    );
    if (!button) throw new Error(`The ${label} action is missing`);
    button.click();
    await fixture.whenStable();
  }

  /**
   * Enters a name through a visible stage field.
   * @param id - Name input ID derived from the card UID.
   * @param name - Stage name entered by the user.
   */
  function enterStageName(id: string, name: string): void {
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector<HTMLInputElement>(`input[id="${id}"]`);
    if (!input) throw new Error('The stage name input is missing');
    input.value = name;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('publishes only after a second click confirms the reviewed proposal', async () => {
    vi.mocked(TestBed.inject(VarietyLifecycleService).getWriteMode).mockResolvedValue({
      orchardScopesEnabled: true,
      legacyPublicationLocked: false,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    completeStageTree();
    const form = fixture.componentInstance['form'];
    form.controls.effectiveDate.setValue(new Date(2026, 10, 27));
    form.controls.metadata.patchValue({
      publishImmediately: true,
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
    const preview = vi.mocked(TestBed.inject(VarietyLifecycleService).previewPublication);
    preview.mockResolvedValue({
      ok: true,
      value: {
        orchardScopesEnabled: true,
        impactToken: 'confirmed-creation',
        conflictingOrchardIds: [],
        orchards: [],
      },
    });
    createSpy.mockResolvedValue({ ok: true, value: { id: CREATED_ID } });
    await fixture.whenStable();

    await clickSubmit();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(createSpy).not.toHaveBeenCalled();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Publication impact');

    await clickSubmit();
    expect(preview).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledOnce();
    expect(createSpy.mock.calls[0]?.[0]).toMatchObject({ impactToken: 'confirmed-creation' });
  });

  it('preselects the variety from the modal caller without marking the form dirty', async () => {
    const translate = TestBed.inject(TranslateService);
    const metadataKey = 'Protocol metadata';
    const metadataLabel = 'Thông tin quy trình';
    translate.setTranslation('vi', { [metadataKey]: metadataLabel });
    await firstValueFrom(translate.use('vi'));
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    expect(comp['form'].controls.varietyId.value).toBe(VARIETY_ID);
    expect(comp['form'].dirty).toBe(false);
    expect(comp.hasUnsavedChanges()).toBe(false);

    const root: HTMLElement = fixture.nativeElement;
    const metadataGroup = root.querySelector('#create-protocol-name')?.closest('fieldset');
    const legend = metadataGroup?.querySelector(':scope > legend');
    expect(legend?.textContent?.trim()).toBe(metadataLabel);
    expect(metadataGroup?.firstElementChild).toBe(legend);
    expect(root.querySelector('#create-varietyId')?.closest('fieldset')).toBe(metadataGroup);

    const metadataTitles = Array.from(
      root.querySelectorAll('legend, h1, h2, h3, h4, h5, h6'),
    ).filter((element) => {
      const text = element.textContent?.trim();
      return text === metadataLabel || text === metadataKey;
    });
    expect(metadataTitles).toEqual([legend]);
  });

  it('renders growth and seasonal inputs only after the user adds a growth stage', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const stages = fixture.componentInstance['stages'];
    const tree = root.querySelector('app-variety-lifecycle-tree-editor');
    if (!tree) throw new Error('The stage editor is missing');

    expect(stages.length).toBe(0);
    expect(tree.querySelector('input, textarea, select')).toBeNull();
    expect(tree.querySelector('[data-growth-stage-uid], [data-seasonal-stage-uid]')).toBeNull();
    expect(tree.querySelector('[data-care-action-uid]')).toBeNull();
    const addButtons = Array.from(tree.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Add growth stage',
    );
    expect(addButtons).toHaveLength(1);
    expect(tree.textContent).not.toContain(
      'No growth stages added yet. Add at least one growth stage.',
    );
    const [add] = addButtons;
    expect(add.disabled).toBe(false);

    add.click();
    await fixture.whenStable();
    expect(stages.length).toBe(1);
    expect(stages.at(0).getRawValue()).toMatchObject({
      stageOrder: 1,
      stageName: '',
      seasonalStages: [{ stageOrder: 1, stageName: '', careActions: [] }],
    });
    expect(tree.querySelectorAll('[data-growth-stage-uid]')).toHaveLength(1);
    expect(tree.querySelectorAll('[data-seasonal-stage-uid]')).toHaveLength(1);
    expect(tree.querySelector('[data-care-action-uid]')).toBeNull();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it('keeps numbered titles, names, UID and actions aligned with POST after deleting middle stages', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const stages = fixture.componentInstance['stages'];
    for (let i = 0; i < 3; i++) {
      growthStageAddButton().click();
      await fixture.whenStable();
    }
    const firstCard = root.querySelector<HTMLElement>('[data-growth-stage-uid]');
    if (!firstCard) throw new Error('The first growth card is missing');
    await clickStageAction(firstCard, 'Add seasonal stage');
    await clickStageAction(firstCard, 'Add seasonal stage');

    const firstSeasonals = stages.at(0).controls.seasonalStages;
    const retainedSeasonal = firstSeasonals.at(2);
    const retainedGrowth = stages.at(2);
    const retainedSeasonalUid = retainedSeasonal.controls.uid.value;
    const retainedGrowthUid = retainedGrowth.controls.uid.value;
    enterStageName(`seasonal-${retainedSeasonalUid}-name`, 'Retained season');
    enterStageName(`stage-${retainedGrowthUid}-name`, 'Retained growth');
    const retainedSeasonalCard = root.querySelector<HTMLElement>(
      `[data-seasonal-stage-uid="${retainedSeasonalUid}"]`,
    );
    if (!retainedSeasonalCard) throw new Error('The retained seasonal card is missing');
    await clickStageAction(retainedSeasonalCard, 'Add care action');
    const retainedAction = retainedSeasonal.controls.careActions.at(0);
    retainedAction.patchValue({ careType: 'Irrigate', cycleIntervalDays: 7 });

    const middleGrowth = root.querySelector<HTMLElement>(
      `[data-growth-stage-uid="${stages.at(1).controls.uid.value}"]`,
    );
    const middleSeasonal = root.querySelector<HTMLElement>(
      `[data-seasonal-stage-uid="${firstSeasonals.at(1).controls.uid.value}"]`,
    );
    if (!middleGrowth || !middleSeasonal) throw new Error('The middle stage cards are missing');
    await clickStageAction(middleGrowth, 'Remove growth stage');
    await clickStageAction(middleSeasonal, 'Remove seasonal stage');
    growthStageAddButton().click();
    await fixture.whenStable();
    await clickStageAction(firstCard, 'Add seasonal stage');

    expect(root.querySelector('input[id^="stage-"][id$="-order"]')).toBeNull();
    expect(root.querySelector('input[id^="seasonal-"][id$="-order"]')).toBeNull();
    expect(
      root.querySelector(`[data-growth-stage-uid="${retainedGrowthUid}"] h3`)?.textContent?.trim(),
    ).toBe('2. Retained growth');
    expect(retainedSeasonalCard.textContent).toContain('2. Retained season');
    expect(stages.at(1)).toBe(retainedGrowth);
    expect(firstSeasonals.at(1)).toBe(retainedSeasonal);
    expect(retainedSeasonal.controls.careActions.at(0)).toBe(retainedAction);

    for (const [index, stage] of stages.controls.entries()) {
      if (stage !== retainedGrowth) {
        enterStageName(`stage-${stage.controls.uid.value}-name`, `Growth ${index + 1}`);
      }
      for (const [position, seasonal] of stage.controls.seasonalStages.controls.entries()) {
        if (seasonal !== retainedSeasonal) {
          enterStageName(
            `seasonal-${seasonal.controls.uid.value}-name`,
            `Season ${index + 1}-${position + 1}`,
          );
        }
      }
    }
    await fixture.whenStable();
    expect(
      Array.from(root.querySelectorAll('[data-growth-stage-uid] h3'), (title) =>
        title.textContent?.trim(),
      ),
    ).toEqual(['1. Growth 1', '2. Retained growth', '3. Growth 3']);
    expect(retainedSeasonalCard.textContent).toContain('2. Retained season');
    expect(
      root.querySelector(`[data-growth-stage-uid="${retainedGrowthUid}"]`)?.textContent,
    ).toContain('1. Season 2-1');
    expect(
      retainedSeasonalCard.querySelector(
        `[data-care-action-uid="${retainedAction.controls.uid.value}"]`,
      )?.textContent,
    ).toContain('Irrigate');

    createSpy.mockResolvedValue({ ok: true, value: { id: CREATED_ID } });
    enterEffectiveDate('26/11/2026');
    await clickSubmit();

    expect(createSpy).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        stages: [
          expect.objectContaining({
            stageOrder: 1,
            stageName: 'Growth 1',
            seasonalStages: [
              expect.objectContaining({ stageOrder: 1, stageName: 'Season 1-1', careActions: [] }),
              expect.objectContaining({
                stageOrder: 2,
                stageName: 'Retained season',
                careActions: [
                  expect.objectContaining({ careType: 'Irrigate', cycleIntervalDays: 7 }),
                ],
              }),
              expect.objectContaining({ stageOrder: 3, stageName: 'Season 1-3', careActions: [] }),
            ],
          }),
          expect.objectContaining({
            stageOrder: 2,
            stageName: 'Retained growth',
            seasonalStages: [
              expect.objectContaining({ stageOrder: 1, stageName: 'Season 2-1', careActions: [] }),
            ],
          }),
          expect.objectContaining({
            stageOrder: 3,
            stageName: 'Growth 3',
            seasonalStages: [
              expect.objectContaining({ stageOrder: 1, stageName: 'Season 3-1', careActions: [] }),
            ],
          }),
        ],
      }),
      expect.objectContaining({
        stages: [
          expect.objectContaining({
            seasonalStages: [
              expect.anything(),
              expect.objectContaining({ uid: retainedSeasonalUid }),
              expect.anything(),
            ],
          }),
          expect.objectContaining({ uid: retainedGrowthUid }),
          expect.anything(),
        ],
      }),
      expect.any(Function),
    );
  });

  it.each([false, true])(
    'blocks an empty stage tree when publishImmediately is %s',
    async (publishImmediately) => {
      await fixture.whenStable();
      const form = fixture.componentInstance['form'];
      form.controls.metadata.patchValue({
        publishImmediately,
        approverTechnicalTitle: 'Agronomist',
        approverCredentialRef: 'CERT-2026',
      });
      enterEffectiveDate('26/11/2026');
      await fixture.whenStable();
      expect(form.valid).toBe(true);

      await clickSubmit();

      expect(createSpy).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).toContain('At least one growth stage is required.');
    },
  );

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
    expect(root.querySelector('#create-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      true,
    );

    scope.click();
    await fixture.whenStable();
    document
      .querySelector<HTMLElement>('[role="option"][aria-label="DesignatedOrchards"]')
      ?.click();
    await fixture.whenStable();

    const orchards = root.querySelector<HTMLInputElement>('#create-designated-orchards');
    if (!orchards) throw new Error('The designated orchard picker did not render');
    expect(document.activeElement).toBe(scope);
    expect(orchards.getAttribute('aria-labelledby')).toBe('create-designated-orchards-label');
    expect(orchards.closest('#create-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      false,
    );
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
    const first = document.querySelector<HTMLElement>('[role="option"][aria-label="Vườn A"]');
    const second = document.querySelector<HTMLElement>('[role="option"][aria-label="Vườn B"]');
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
    document
      .querySelector<HTMLElement>('[role="option"][aria-label="AllVarietyOrchards"]')
      ?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(scope);
    expect(root.querySelector('#create-designated-orchards-fields')?.hasAttribute('inert')).toBe(
      true,
    );
  });

  it('aligns scope beside the technical reference and renders the change summary in a separate row', async () => {
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    const reference = root.querySelector('#create-technical-reference');
    const scope = root.querySelector('#create-scope-type[role="combobox"]');
    const summary = root.querySelector<HTMLTextAreaElement>('textarea#create-change-summary');
    if (!reference || !scope || !summary)
      throw new Error('The protocol metadata fields are missing');

    const referenceCell = reference.parentElement;
    const scopeCell = referenceCell?.nextElementSibling;
    const metadataGrid = referenceCell?.parentElement;
    expect(scopeCell?.contains(scope)).toBe(true);
    expect(metadataGrid?.classList.contains('md:grid-cols-2')).toBe(true);
    expect(metadataGrid?.nextElementSibling).toBe(summary.parentElement);
    expect(summary.classList.contains('p-textarea')).toBe(true);
    expect(summary.classList.contains('w-full')).toBe(true);
    expect(summary.rows).toBeGreaterThan(1);
    expect(summary.labels?.[0]?.closest('app-form-label')).not.toBeNull();
    expect(summary.labels?.[0]?.textContent?.trim()).toBe('Change summary');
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

  it('disables yesterday in the calendar and lets the user select today and a future day', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const date = root.querySelector<HTMLInputElement>('#create-effectiveDate');
    if (!date) throw new Error('The effective date picker is missing');
    date.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();

    const yesterday = document.querySelector<HTMLElement>('[data-date="2026-10-25"]');
    const today = document.querySelector<HTMLElement>('[data-date="2026-10-26"]');
    const future = document.querySelector<HTMLElement>('[data-date="2026-10-27"]');
    if (!yesterday || !today || !future) throw new Error('Calendar days are missing');
    expect(yesterday.classList.contains('p-disabled')).toBe(true);
    expect(today.classList.contains('p-disabled')).toBe(false);
    expect(future.classList.contains('p-disabled')).toBe(false);

    yesterday.click();
    expect(date.value).toBe('');
    today.click();
    await fixture.whenStable();
    expect(date.value).toBe('26/11/2026');

    date.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    document.querySelector<HTMLElement>('[data-date="2026-10-27"]')?.click();
    await fixture.whenStable();
    expect(date.value).toBe('27/11/2026');
  });

  it.each([
    ['25/11/2026', 'Choose today or a future date.'],
    ['26.11.2026', 'Enter a valid date in dd/mm/yyyy format.'],
    ['31/11/2026', 'Enter a valid date in dd/mm/yyyy format.'],
  ])('blocks %s pasted over an accepted date', async (invalid, message) => {
    await fixture.whenStable();
    completeStageTree();
    createSpy.mockResolvedValue({ ok: true, value: { id: CREATED_ID } });
    enterEffectiveDate('27/11/2026', 'insertText');
    await fixture.whenStable();

    const date = enterEffectiveDate(invalid);
    await fixture.whenStable();
    await clickSubmit();

    const root: HTMLElement = fixture.nativeElement;
    expect(createSpy).not.toHaveBeenCalled();
    expect(root.querySelector('#create-effectiveDate-error')?.textContent?.trim()).toBe(message);
    expect(date.getAttribute('aria-invalid')).toBe('true');
    expect(date.getAttribute('aria-describedby')).toBe('create-effectiveDate-error');

    enterEffectiveDate('28/11/2026');
    await fixture.whenStable();
    expect(root.querySelector('#create-effectiveDate-error')).toBeNull();
  });

  it('rejects a previously valid date when submitting the same form after midnight', async () => {
    await fixture.whenStable();
    completeStageTree();
    createSpy.mockResolvedValue({ ok: true, value: { id: CREATED_ID } });
    enterEffectiveDate('26/11/2026');
    await fixture.whenStable();

    vi.setSystemTime(new Date(2026, 10, 27, 0, 1));
    await clickSubmit();

    const root: HTMLElement = fixture.nativeElement;
    expect(createSpy).not.toHaveBeenCalled();
    expect(root.querySelector('#create-effectiveDate-error')?.textContent?.trim()).toBe(
      'Choose today or a future date.',
    );
  });

  it('saves a draft after turning off immediate publication with empty approval fields', async () => {
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    enterEffectiveDate('26/11/2026');
    const root: HTMLElement = fixture.nativeElement;
    const summary = root.querySelector<HTMLTextAreaElement>('textarea#create-change-summary');
    if (!summary) throw new Error('The change summary textarea is missing');
    const summaryText = 'Update the first stage.\nAdd the technical reference.';
    summary.value = summaryText;
    summary.dispatchEvent(new Event('input', { bubbles: true }));
    comp['form'].controls.metadata.patchValue({ standardCode: 'Legacy', standardVersion: '2017' });
    const stage = completeStageTree();
    stage.controls.stageOrder.setValue(2);

    expect(comp.hasUnsavedChanges()).toBe(true);

    const checkbox = root.querySelector<HTMLInputElement>('#create-publish-immediately');
    if (!checkbox) throw new Error('The publication mode checkbox is missing');
    checkbox.click();
    await fixture.whenStable();
    expect(root.querySelector('#create-approver-title')?.getAttribute('aria-required')).toBe(
      'true',
    );
    expect(root.querySelector('#create-approver-credential')?.getAttribute('aria-required')).toBe(
      'true',
    );
    await clickSubmit();
    expect(createSpy).not.toHaveBeenCalled();

    checkbox.click();
    await fixture.whenStable();
    expect(root.querySelector('#create-approval-fields')?.hasAttribute('inert')).toBe(true);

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
    expect(commandArg).toMatchObject({
      effectiveDate: '2026-11-26',
      publishImmediately: false,
      approverTechnicalTitle: null,
      approverCredentialRef: null,
      standardCode: 'TCVN 11892-1:2026',
      standardVersion: '2026',
      changeSummary: summaryText,
    });
    expect(commandArg.expectedOrchardScopesEnabled).toBe(false);
    expect(commandArg).not.toHaveProperty('effectiveTo');
    expect(commandArg).not.toHaveProperty('reviewOn');
    expect(commandArg).not.toHaveProperty('excludedOrchardIds');
    expect(commandArg.varietyId).toBe(VARIETY_ID);
    expect(commandArg.stages[0]?.stageOrder).toBe(2);
    expect(messageAddSpy).toHaveBeenCalledTimes(1);
    expect(comp.hasUnsavedChanges()).toBe(false);
    expect(created).toHaveBeenCalledExactlyOnceWith(CREATED_ID);
  });

  it('requires both technical credentials before publishing and pins new publications to 2026', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const note = 'Applicable standard: TCVN 11892-1:2026';
    expect(root.textContent?.replace(/\s+/g, ' ').split(note)).toHaveLength(2);
    expect(root.querySelector('#create-standard-code, #create-standard-version')).toBeNull();
    const label = root.querySelector<HTMLLabelElement>(
      'app-form-label label[for="create-publish-immediately"]',
    );
    const checkbox = root.querySelector<HTMLInputElement>(
      'p-checkbox input[type="checkbox"]#create-publish-immediately',
    );
    if (!label || !checkbox) throw new Error('The publication mode checkbox or label is missing');

    const component = fixture.componentInstance;
    const metadata = component['form'].controls.metadata;
    expect(label.control).toBe(checkbox);
    expect(checkbox.checked).toBe(false);
    expect(metadata.controls.publishImmediately.value).toBe(false);
    const approvalFields = root.querySelector('#create-approval-fields');
    expect(approvalFields?.hasAttribute('inert')).toBe(true);

    label.click();
    await fixture.whenStable();
    expect(checkbox.checked).toBe(true);
    expect(metadata.controls.publishImmediately.value).toBe(true);
    expect(approvalFields?.hasAttribute('inert')).toBe(false);

    checkbox.click();
    await fixture.whenStable();
    expect(checkbox.checked).toBe(false);
    expect(metadata.controls.publishImmediately.value).toBe(false);
    expect(approvalFields?.hasAttribute('inert')).toBe(true);

    checkbox.click();
    await fixture.whenStable();
    expect(metadata.controls.publishImmediately.value).toBe(true);
    expect(approvalFields?.hasAttribute('inert')).toBe(false);
    expect(root.textContent?.replace(/\s+/g, ' ').split(note)).toHaveLength(2);
    expect(root.querySelector('#create-standard-code, #create-standard-version')).toBeNull();

    metadata.patchValue({
      standardCode: 'TCVN 11892-1:2017',
      standardVersion: '2017',
    });
    component['form'].controls.effectiveDate.setValue(new Date(2026, 10, 26));
    completeStageTree('Flowering', 'Early flower');

    await component['submit']();
    expect(createSpy).not.toHaveBeenCalled();

    metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
    createSpy.mockResolvedValueOnce({ ok: true, value: { id: CREATED_ID } });
    await component['submit']();

    expect(createSpy.mock.calls[0]?.[0]).toMatchObject({
      effectiveDate: '2026-11-26',
      publishImmediately: true,
      standardCode: 'TCVN 11892-1:2026',
      standardVersion: '2026',
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
  });

  it('keeps both approval inputs together through rapid publication mode changes', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const checkbox = root.querySelector<HTMLInputElement>('#create-publish-immediately');
    const group = root.querySelector('#create-approval-fields');
    const title = group?.querySelector<HTMLInputElement>('#create-approver-title');
    const credential = group?.querySelector<HTMLInputElement>('#create-approver-credential');
    if (!checkbox || !group || !title || !credential)
      throw new Error('The publication mode controls are missing');

    expect(group.hasAttribute('inert')).toBe(true);
    checkbox.click();
    await fixture.whenStable();
    title.value = 'Agronomist';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    credential.value = 'CERT-2026';
    credential.dispatchEvent(new Event('input', { bubbles: true }));

    checkbox.click();
    checkbox.click();
    await fixture.whenStable();

    expect(checkbox.checked).toBe(true);
    expect(group.hasAttribute('inert')).toBe(false);
    expect(group.querySelector('#create-approver-title')).toBe(title);
    expect(group.querySelector('#create-approver-credential')).toBe(credential);
    expect(title.value).toBe('Agronomist');
    expect(credential.value).toBe('CERT-2026');
  });

  it('resets only approval validation when changing publication mode', async () => {
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const form = component['form'];
    const { approverTechnicalTitle, approverCredentialRef, protocolName } =
      form.controls.metadata.controls;
    const root: HTMLElement = fixture.nativeElement;
    const checkbox = root.querySelector<HTMLInputElement>('#create-publish-immediately');
    const title = root.querySelector<HTMLInputElement>('#create-approver-title');
    const credential = root.querySelector<HTMLInputElement>('#create-approver-credential');
    if (!checkbox || !title || !credential) throw new Error('The approval fields are missing');
    const approvalSummary = 'Publication requires a technical title and credential reference.';

    form.controls.effectiveDate.setValue(new Date(2026, 10, 26));
    completeStageTree('Flowering', 'Early flower');

    expect(approverTechnicalTitle.disabled).toBe(true);
    expect(approverCredentialRef.disabled).toBe(true);
    expect(title.hasAttribute('aria-required')).toBe(false);
    expect(credential.hasAttribute('aria-required')).toBe(false);

    checkbox.click();
    await fixture.whenStable();
    title.value = 'Agronomist';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    credential.value = 'CERT-2026';
    credential.dispatchEvent(new Event('input', { bubbles: true }));
    createSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'validation',
        messageKey: 'Review the form.',
        rootFieldErrors: {
          approverTechnicalTitle: 'Title rejected.',
          approverCredentialRef: 'Credential rejected.',
          protocolName: 'Name rejected.',
        },
        nodeErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });
    await clickSubmit();
    expect(root.textContent).toContain('Title rejected.');
    expect(root.textContent).toContain('Credential rejected.');
    expect(root.textContent).toContain('Name rejected.');
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(credential.getAttribute('aria-invalid')).toBe('true');

    checkbox.click();
    await fixture.whenStable();
    expect(title.disabled).toBe(true);
    expect(credential.disabled).toBe(true);
    expect(title.hasAttribute('aria-required')).toBe(false);
    expect(credential.hasAttribute('aria-required')).toBe(false);
    expect(title.hasAttribute('aria-invalid')).toBe(false);
    expect(credential.hasAttribute('aria-invalid')).toBe(false);
    expect(component['failure']()?.rootFieldErrors).toEqual({ protocolName: 'Name rejected.' });
    expect(root.textContent).toContain('Name rejected.');
    protocolName.setValue('');
    expect(protocolName.invalid).toBe(true);
    protocolName.setValue('Orchard care');

    createSpy.mockResolvedValueOnce({ ok: true, value: { id: CREATED_ID } });
    await clickSubmit();
    expect(createSpy.mock.calls[1]?.[0]).toMatchObject({
      publishImmediately: false,
      approverTechnicalTitle: null,
      approverCredentialRef: null,
    });

    checkbox.click();
    await fixture.whenStable();
    expect(title.disabled).toBe(false);
    expect(credential.disabled).toBe(false);
    expect(title.value).toBe('Agronomist');
    expect(credential.value).toBe('CERT-2026');
    expect(title.getAttribute('aria-required')).toBe('true');
    expect(credential.getAttribute('aria-required')).toBe('true');
    expect(title.hasAttribute('aria-invalid')).toBe(false);
    expect(credential.hasAttribute('aria-invalid')).toBe(false);

    credential.value = '  ';
    credential.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(credential.getAttribute('aria-invalid')).toBe('true');
    await clickSubmit();
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain(approvalSummary);

    checkbox.click();
    await fixture.whenStable();
    expect(root.textContent).not.toContain(approvalSummary);
    checkbox.click();
    await fixture.whenStable();
    expect(credential.value).toBe('  ');
    expect(credential.hasAttribute('aria-invalid')).toBe(false);
    expect(root.textContent).not.toContain(approvalSummary);

    await clickSubmit();
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(credential.getAttribute('aria-invalid')).toBe('true');
    expect(root.textContent).toContain(approvalSummary);

    credential.value = 'CERT-2026';
    credential.dispatchEvent(new Event('input', { bubbles: true }));
    createSpy.mockResolvedValueOnce({ ok: true, value: { id: CREATED_ID } });
    await clickSubmit();
    expect(createSpy.mock.calls[2]?.[0]).toMatchObject({
      publishImmediately: true,
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
  });

  it('ignores approval errors from a submission made before the last mode change', async () => {
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const form = component['form'];
    const root: HTMLElement = fixture.nativeElement;
    const checkbox = root.querySelector<HTMLInputElement>('#create-publish-immediately');
    if (!checkbox) throw new Error('The publication mode checkbox is missing');

    checkbox.click();
    form.controls.effectiveDate.setValue(new Date(2026, 10, 26));
    form.controls.metadata.patchValue({
      approverTechnicalTitle: 'Agronomist',
      approverCredentialRef: 'CERT-2026',
    });
    completeStageTree('Flowering', 'Early flower');
    createSpy.mockImplementationOnce(async () => {
      checkbox.click();
      checkbox.click();
      return {
        ok: false,
        error: {
          kind: 'validation',
          messageKey: 'Review the form.',
          rootFieldErrors: {
            approverTechnicalTitle: 'Outdated title error.',
            protocolName: 'Name rejected.',
          },
          nodeErrors: {},
          unmappedErrors: [],
          uncertain: false,
        },
      };
    });

    await clickSubmit();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(checkbox.checked).toBe(true);
    expect(root.querySelector('#create-approver-title')?.hasAttribute('aria-invalid')).toBe(false);
    expect(component['failure']()?.rootFieldErrors).toEqual({ protocolName: 'Name rejected.' });
  });

  it('offers a keyboard-accessible link to the standard text beside the standard number', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const standardNumber = root.querySelector<HTMLAnchorElement>(
      'a[href*="tieuchuan.vsqi.gov.vn"]',
    );
    const links = standardNumber?.closest('p')?.querySelectorAll<HTMLAnchorElement>('a');
    expect(links).toHaveLength(2);
    expect(links?.[0]).toBe(standardNumber);
    const standardText = links?.[1];
    expect(standardText?.textContent.trim()).toBe('Read the standard text');
    expect(standardText?.getAttribute('href')).toBe(
      'https://hpap.vn/tai-lieu/trong-trot/tieu-chuan-quoc-gia-tcvn-11892-12026-thuc-hanh-nong-nghiep-tot-vietgap-106.html',
    );
    expect(standardText?.target).toBe('_blank');
    expect(standardText?.relList.contains('noopener')).toBe(true);
    expect(standardText?.relList.contains('noreferrer')).toBe(true);
    expect(standardText?.tabIndex).toBe(0);
  });

  it('links the official standard and describes the optional technical reference', async () => {
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const links = root.querySelectorAll<HTMLAnchorElement>('a[href*="tieuchuan.vsqi.gov.vn"]');
    expect(links).toHaveLength(1);
    const link = links[0];
    expect(link.textContent.trim()).toBe('TCVN 11892-1:2026');
    expect(link.getAttribute('href')).toBe(
      'https://tieuchuan.vsqi.gov.vn/tieuchuan/view?sohieu=TCVN+11892-1%3A2026',
    );
    expect(link.target).toBe('_blank');
    expect(link.relList.contains('noopener')).toBe(true);
    expect(link.relList.contains('noreferrer')).toBe(true);
    expect(link.tabIndex).toBe(0);

    const input = root.querySelector<HTMLInputElement>('#create-technical-reference');
    if (!input) throw new Error('The technical reference field is missing');
    const label = root.querySelector<HTMLLabelElement>('label[for="create-technical-reference"]');
    expect(label?.control).toBe(input);
    expect(input.required).toBe(false);
    expect(
      fixture.componentInstance['form'].controls.metadata.controls.technicalReference.valid,
    ).toBe(true);
    expect(input.placeholder).toContain('Example:');
    const helpId = input.getAttribute('aria-describedby');
    expect(helpId).toBe('create-technical-reference-help');
    expect(root.querySelector('#create-technical-reference-help')?.textContent).toContain(
      'used to define the stages, with the section or page.',
    );
  });

  it('surfaces 409 ActiveLifecycleAlreadyExists with shortcut to existing active version and maps 422 node errors', async () => {
    const openExisting = vi.fn();
    fixture.componentInstance.openExisting.subscribe(openExisting);
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    comp['form'].controls.effectiveDate.setValue(new Date(2026, 10, 26));
    const stage = completeStageTree('Flowering', 'Early flower');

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
    expect(openExisting).toHaveBeenCalledExactlyOnceWith(CREATED_ID);

    const stageUid = stage.controls.uid.value;
    createSpy.mockImplementationOnce(async (_body: unknown, snapshot: LifecycleSnapshotKeys) => {
      expect(snapshot.stages[0]?.uid).toBe(stageUid);
      return {
        ok: false,
        error: {
          kind: 'validation',
          messageKey: 'Submitted data is invalid. Review the highlighted fields.',
          rootFieldErrors: { changeSummary: 'The change summary is too long.' },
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

    const root: HTMLElement = fixture.nativeElement;
    const summary = root.querySelector<HTMLTextAreaElement>('textarea#create-change-summary');
    if (!summary) throw new Error('The change summary textarea is missing');
    expect(summary.getAttribute('aria-invalid')).toBe('true');
    expect(summary.getAttribute('aria-describedby')).toBe('create-change-summary-error');
    expect(root.querySelector('#create-change-summary-error')?.textContent?.trim()).toBe(
      'The change summary is too long.',
    );

    summary.value = 'Shorter summary.';
    summary.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(summary.getAttribute('aria-invalid')).toBeNull();
    expect(summary.getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#create-change-summary-error')).toBeNull();
  });

  it('keeps a dirty modal open on Stay and emits cancel on Discard', async () => {
    await fixture.whenStable();
    const comp = fixture.componentInstance;
    const cancelled = vi.fn();
    comp.cancelled.subscribe(cancelled);
    comp['form'].markAsDirty();
    expect(comp.hasUnsavedChanges()).toBe(true);

    const buttons = () => Array.from(document.querySelectorAll('button'));
    const cancel = buttons().find((button) => button.textContent?.trim() === 'Cancel');
    expect(cancel).toBeDefined();
    cancel?.click();
    await fixture.whenStable();
    expect(comp['discardVisible']()).toBe(true);
    buttons()
      .find((button) => button.textContent?.trim() === 'Stay on page')
      ?.click();
    await fixture.whenStable();
    expect(cancelled).not.toHaveBeenCalled();

    cancel?.click();
    await fixture.whenStable();
    buttons()
      .find((button) => button.textContent?.trim() === 'Discard and leave')
      ?.click();
    await fixture.whenStable();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(comp['discardVisible']()).toBe(false);
  });
});
